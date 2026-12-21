use crate::commands::item::fetch_item_by_id;
use crate::db::models::{
    CreateEntryInput, CreateLogRecordInput, Entry, LogRecordResult, UpdateEntryInput,
};
use crate::db::DbState;
use crate::error::{AppError, AppResult};
use crate::utils::text::{
    build_sort_key, extract_inline_link_ids, markdown_to_plain, normalize_title,
    validate_and_round_rating,
};
use chrono::Utc;
use rusqlite::{params, Connection};
use tauri::State;
use uuid::Uuid;

fn row_to_entry(row: &rusqlite::Row<'_>) -> rusqlite::Result<Entry> {
    Ok(Entry {
        id: row.get(0)?,
        item_id: row.get(1)?,
        parent_entry_id: row.get(2)?,
        entry_type: row.get(3)?,
        round_number: row.get(4)?,
        title: row.get(5)?,
        content_md: row.get(6)?,
        content_plain: row.get(7)?,
        rating: row.get(8)?,
        progress_label: row.get(9)?,
        occurred_on: row.get(10)?,
        ended_on: row.get(11)?,
        date_precision: row.get(12)?,
        created_at: row.get(13)?,
        updated_at: row.get(14)?,
    })
}

fn fetch_entry_by_id(conn: &Connection, id: &str) -> AppResult<Entry> {
    conn.query_row(
        "SELECT id, item_id, parent_entry_id, entry_type, round_number, title, content_md, content_plain,
                rating, progress_label, occurred_on, ended_on, date_precision, created_at, updated_at
         FROM entries WHERE id = ?1",
        params![id],
        row_to_entry,
    )
    .map_err(|_| AppError::NotFound("记录不存在".into()))
}

fn validate_entry_type(entry_type: &str) -> AppResult<()> {
    if matches!(entry_type, "full_round" | "progress_note" | "log_entry") {
        Ok(())
    } else {
        Err(AppError::Validation("无效的记录类型".into()))
    }
}

fn validate_date_precision(precision: &str) -> AppResult<()> {
    if matches!(precision, "day" | "month" | "year") {
        Ok(())
    } else {
        Err(AppError::Validation("无效的日期精度".into()))
    }
}

/// 校验完整轮次的日期区间与单进行中轮次硬约束：
/// 1. 结束日期不得早于开始日期
/// 2. 存在未结束（ended_on IS NULL）的完整轮次时，禁止开启新的完整轮次
/// 3. 已结束轮次之间不得区间重叠（允许同一天结束并开启新一轮，或电影同日多刷）
fn validate_full_round_intervals(
    tx: &Connection,
    item_id: &str,
    exclude_entry_id: Option<&str>,
    start: &str,
    end: Option<&str>,
) -> AppResult<()> {
    if let Some(e) = end {
        if e < start {
            return Err(AppError::Validation("结束日期不能早于开始日期".into()));
        }
    }

    let mut stmt = tx.prepare(
        "SELECT id, round_number, occurred_on, ended_on
         FROM entries
         WHERE item_id = ?1 AND entry_type = 'full_round'
         ORDER BY occurred_on ASC, created_at ASC",
    )?;
    let existing: Vec<(String, Option<i64>, String, Option<String>)> = stmt
        .query_map(params![item_id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    for (idx, (ex_id, rn, ex_start, ex_end)) in existing.iter().enumerate() {
        if exclude_entry_id == Some(ex_id.as_str()) {
            continue;
        }
        let round_label = rn.unwrap_or((idx + 1) as i64);
        match (end, ex_end.as_deref()) {
            (_, None) => {
                return Err(AppError::Conflict(format!(
                    "第 {round_label} 次品鉴尚未结束，请先为其设置结束日期后再开启新一轮"
                )));
            }
            (None, Some(other_end)) => {
                if ex_start.as_str() > start {
                    return Err(AppError::Conflict(
                        "进行中的轮次不能早于已记录的后续轮次，请先补填结束日期".into(),
                    ));
                }
                if other_end > start {
                    return Err(AppError::Conflict(format!(
                        "新轮次开始日期不能早于第 {round_label} 次品鉴的结束日期（{other_end}）"
                    )));
                }
            }
            (Some(cand_end), Some(other_end)) => {
                if start < other_end && ex_start.as_str() < cand_end {
                    return Err(AppError::Conflict(format!(
                        "日期区间与第 {round_label} 次品鉴（{ex_start} ~ {other_end}）重叠，请在前一轮结束后再开启新一轮"
                    )));
                }
            }
        }
    }

    Ok(())
}

/// 按时间正序重排完整轮次序号（补录早期记录或删除轮次后始终保持第 1..N 次有序）
fn renumber_full_rounds(tx: &Connection, item_id: &str) -> AppResult<()> {
    tx.execute(
        "UPDATE entries SET round_number = NULL
         WHERE item_id = ?1 AND entry_type != 'full_round'",
        params![item_id],
    )?;

    let mut stmt = tx.prepare(
        "SELECT id FROM entries
         WHERE item_id = ?1 AND entry_type = 'full_round'
         ORDER BY occurred_on ASC, created_at ASC",
    )?;
    let ids: Vec<String> = stmt
        .query_map(params![item_id], |r| r.get(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    for (idx, entry_id) in ids.iter().enumerate() {
        tx.execute(
            "UPDATE entries SET round_number = ?1 WHERE id = ?2",
            params![(idx + 1) as i64, entry_id],
        )?;
    }
    Ok(())
}

/// 事务内重算条目的品鉴次数、最近已评分轮次、最高分、均分与最新发生日期
pub fn recompute_item_aggregates(tx: &Connection, item_id: &str, now: &str) -> AppResult<()> {
    renumber_full_rounds(tx, item_id)?;

    let completed_count: i64 = tx.query_row(
        "SELECT COUNT(1) FROM entries
         WHERE item_id = ?1 AND entry_type = 'full_round' AND ended_on IS NOT NULL",
        params![item_id],
        |r| r.get(0),
    )?;

    // 精确定义：最近一次「已评分」的完整轮次（或日志模式启用评分时的 log_entry），避免未评分轮次覆盖有效评分
    let latest_rating: Option<f64> = tx
        .query_row(
            "SELECT rating FROM entries
             WHERE item_id = ?1 AND entry_type IN ('full_round', 'log_entry') AND rating IS NOT NULL
             ORDER BY occurred_on DESC, created_at DESC
             LIMIT 1",
            params![item_id],
            |r| r.get(0),
        )
        .ok();

    let (max_rating, avg_rating): (Option<f64>, Option<f64>) = tx.query_row(
        "SELECT MAX(rating), ROUND(AVG(rating), 1)
         FROM entries
         WHERE item_id = ?1 AND entry_type IN ('full_round', 'log_entry') AND rating IS NOT NULL",
        params![item_id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;

    let last_occurred_on: Option<String> = tx
        .query_row(
            "SELECT COALESCE(ended_on, occurred_on) FROM entries
             WHERE item_id = ?1
             ORDER BY COALESCE(ended_on, occurred_on) DESC, created_at DESC
             LIMIT 1",
            params![item_id],
            |r| r.get(0),
        )
        .ok();

    tx.execute(
        "UPDATE items
         SET completed_count = ?1, latest_rating = ?2, max_rating = ?3,
             avg_rating = ?4, last_occurred_on = ?5, updated_at = ?6
         WHERE id = ?7",
        params![
            completed_count,
            latest_rating,
            max_rating,
            avg_rating,
            last_occurred_on,
            now,
            item_id
        ],
    )?;

    Ok(())
}

/// 同步正文 inline 双向引用，不影响详情页 manual 手动关联
fn sync_inline_links(
    tx: &Connection,
    source_item_id: &str,
    source_entry_id: &str,
    content_md: &str,
    now: &str,
) -> AppResult<()> {
    tx.execute(
        "DELETE FROM item_links WHERE link_source = 'inline' AND source_entry_id = ?1",
        params![source_entry_id],
    )?;

    for target_id in extract_inline_link_ids(content_md) {
        if target_id == source_item_id {
            continue;
        }
        let target_exists: i64 = tx.query_row(
            "SELECT COUNT(1) FROM items WHERE id = ?1",
            params![target_id],
            |r| r.get(0),
        )?;
        if target_exists > 0 {
            let link_id = Uuid::new_v4().to_string();
            tx.execute(
                "INSERT OR IGNORE INTO item_links (
                    id, source_item_id, source_entry_id, target_item_id, link_source, created_at
                ) VALUES (?1, ?2, ?3, ?4, 'inline', ?5)",
                params![link_id, source_item_id, source_entry_id, target_id, now],
            )?;
        }
    }
    Ok(())
}

pub fn create_entry_db(conn: &mut Connection, input: CreateEntryInput) -> AppResult<Entry> {
    validate_entry_type(&input.entry_type)?;
    let precision = input.date_precision.unwrap_or_else(|| "day".into());
    validate_date_precision(&precision)?;
    let start_str = input.occurred_on.trim();
    if start_str.is_empty() {
        return Err(AppError::Validation("发生日期不能为空".into()));
    }
    let ended_str = if input.entry_type == "full_round" {
        input
            .ended_on
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string)
    } else {
        None
    };
    let rating = validate_and_round_rating(input.rating).map_err(AppError::Validation)?;
    let content_plain = markdown_to_plain(&input.content_md);

    let tx = conn.transaction()?;
    // 校验目标条目存在
    let _ = fetch_item_by_id(&tx, &input.item_id)?;
    let parent_entry_id = if input.entry_type == "progress_note" {
        if let Some(pid) = input
            .parent_entry_id
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            let parent = fetch_entry_by_id(&tx, pid)?;
            if parent.item_id != input.item_id || parent.entry_type != "full_round" {
                return Err(AppError::Validation("过程随记只能归属同一条目下的完整轮次".into()));
            }
            Some(pid.to_string())
        } else {
            None
        }
    } else {
        None
    };
    if input.entry_type == "full_round" {
        validate_full_round_intervals(&tx, &input.item_id, None, start_str, ended_str.as_deref())?;
    }

    let id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();

    tx.execute(
        "INSERT INTO entries (
            id, item_id, parent_entry_id, entry_type, round_number, title, content_md, content_plain,
            rating, progress_label, occurred_on, ended_on, date_precision, created_at, updated_at
        ) VALUES (?1, ?2, ?3, ?4, NULL, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?13)",
        params![
            id,
            input.item_id,
            parent_entry_id,
            input.entry_type,
            input.title,
            input.content_md,
            content_plain,
            rating,
            input.progress_label,
            start_str,
            ended_str,
            precision,
            now
        ],
    )?;

    tx.execute(
        "INSERT INTO search_fts (entity_type, entity_id, item_id, title, body)
         VALUES ('entry', ?1, ?2, ?3, ?4)",
        params![
            id,
            input.item_id,
            input.title.as_deref().unwrap_or(""),
            content_plain
        ],
    )?;

    sync_inline_links(&tx, &input.item_id, &id, &input.content_md, &now)?;
    recompute_item_aggregates(&tx, &input.item_id, &now)?;

    let created = fetch_entry_by_id(&tx, &id)?;
    tx.commit()?;
    Ok(created)
}

pub fn update_entry_db(conn: &mut Connection, input: UpdateEntryInput) -> AppResult<Entry> {
    validate_entry_type(&input.entry_type)?;
    validate_date_precision(&input.date_precision)?;
    let start_str = input.occurred_on.trim();
    if start_str.is_empty() {
        return Err(AppError::Validation("发生日期不能为空".into()));
    }
    let ended_str = if input.entry_type == "full_round" {
        input
            .ended_on
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string)
    } else {
        None
    };
    let rating = validate_and_round_rating(input.rating).map_err(AppError::Validation)?;
    let content_plain = markdown_to_plain(&input.content_md);

    let tx = conn.transaction()?;
    let existing = fetch_entry_by_id(&tx, &input.id)?;
    let parent_entry_id = if input.entry_type == "progress_note" {
        if let Some(pid) = input
            .parent_entry_id
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            if pid == input.id {
                return Err(AppError::Validation("记录不能归属自身".into()));
            }
            let parent = fetch_entry_by_id(&tx, pid)?;
            if parent.item_id != existing.item_id || parent.entry_type != "full_round" {
                return Err(AppError::Validation("过程随记只能归属同一条目下的完整轮次".into()));
            }
            Some(pid.to_string())
        } else {
            None
        }
    } else {
        None
    };
    if input.entry_type == "full_round" {
        validate_full_round_intervals(
            &tx,
            &existing.item_id,
            Some(&input.id),
            start_str,
            ended_str.as_deref(),
        )?;
    }
    let now = Utc::now().to_rfc3339();

    tx.execute(
        "UPDATE entries
         SET parent_entry_id = ?1, entry_type = ?2, title = ?3, content_md = ?4, content_plain = ?5,
             rating = ?6, progress_label = ?7, occurred_on = ?8, ended_on = ?9,
             date_precision = ?10, updated_at = ?11
         WHERE id = ?12",
        params![
            parent_entry_id,
            input.entry_type,
            input.title,
            input.content_md,
            content_plain,
            rating,
            input.progress_label,
            start_str,
            ended_str,
            input.date_precision,
            now,
            input.id
        ],
    )?;

    tx.execute(
        "DELETE FROM search_fts WHERE entity_type = 'entry' AND entity_id = ?1",
        params![input.id],
    )?;
    tx.execute(
        "INSERT INTO search_fts (entity_type, entity_id, item_id, title, body)
         VALUES ('entry', ?1, ?2, ?3, ?4)",
        params![
            input.id,
            existing.item_id,
            input.title.as_deref().unwrap_or(""),
            content_plain
        ],
    )?;

    // 日志模式下，如果该条目是唯一 log_entry，顺带保持外层 item.title 与 synopsis 同步
    if input.entry_type == "log_entry" {
        if let Some(ref next_title) = input.title {
            let trimmed = next_title.trim();
            if !trimmed.is_empty() {
                let sort_key = build_sort_key(trimmed);
                let norm = normalize_title(trimmed);
                tx.execute(
                    "UPDATE items SET title = ?1, sort_key = ?2, normalized_title = ?3, synopsis = ?4, updated_at = ?5
                     WHERE id = ?6",
                    params![trimmed, sort_key, norm, content_plain, now, existing.item_id],
                )?;
                tx.execute(
                    "DELETE FROM search_fts WHERE entity_type = 'item' AND entity_id = ?1",
                    params![existing.item_id],
                )?;
                tx.execute(
                    "INSERT INTO search_fts (entity_type, entity_id, item_id, title, body)
                     VALUES ('item', ?1, ?1, ?2, ?3)",
                    params![existing.item_id, trimmed, content_plain],
                )?;
            }
        }
    }

    sync_inline_links(&tx, &existing.item_id, &input.id, &input.content_md, &now)?;
    recompute_item_aggregates(&tx, &existing.item_id, &now)?;

    let updated = fetch_entry_by_id(&tx, &input.id)?;
    tx.commit()?;
    Ok(updated)
}

pub fn delete_entry_db(conn: &mut Connection, id: &str) -> AppResult<()> {
    let tx = conn.transaction()?;
    let existing = fetch_entry_by_id(&tx, id)?;
    let now = Utc::now().to_rfc3339();

    // 若删除的是父轮次，安全解绑下属过程随记（保留随记不级联丢失）
    tx.execute(
        "UPDATE entries SET parent_entry_id = NULL WHERE parent_entry_id = ?1",
        params![id],
    )?;
    tx.execute(
        "DELETE FROM search_fts WHERE entity_type = 'entry' AND entity_id = ?1",
        params![id],
    )?;
    tx.execute("DELETE FROM entries WHERE id = ?1", params![id])?;

    crate::commands::media::recompute_all_media_ref_counts(&tx)?;
    recompute_item_aggregates(&tx, &existing.item_id, &now)?;
    tx.commit()?;
    Ok(())
}

/// 日志模式单层快速录入：一次事务同时写入外层 item 与唯一 log_entry
pub fn create_log_record_db(
    conn: &mut Connection,
    input: CreateLogRecordInput,
) -> AppResult<LogRecordResult> {
    let title = input.title.trim();
    if title.is_empty() {
        return Err(AppError::Validation("日志标题不能为空".into()));
    }
    let precision = input.date_precision.unwrap_or_else(|| "day".into());
    validate_date_precision(&precision)?;
    if input.occurred_on.trim().is_empty() {
        return Err(AppError::Validation("发生日期不能为空".into()));
    }
    let rating = validate_and_round_rating(input.rating).map_err(AppError::Validation)?;
    let content_plain = markdown_to_plain(&input.content_md);

    let tx = conn.transaction()?;
    let item_id = Uuid::new_v4().to_string();
    let entry_id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    let sort_key = build_sort_key(title);
    let norm = normalize_title(title);

    tx.execute(
        "INSERT INTO items (
            id, category_id, title, original_title, sort_key, normalized_title,
            status, synopsis, creators, extra_metadata, last_occurred_on,
            created_at, updated_at
        ) VALUES (?1, ?2, ?3, NULL, ?4, ?5, 'completed', ?6, '[]', '{}', ?7, ?8, ?8)",
        params![
            item_id,
            input.category_id,
            title,
            sort_key,
            norm,
            content_plain,
            input.occurred_on.trim(),
            now
        ],
    )?;

    tx.execute(
        "INSERT INTO entries (
            id, item_id, entry_type, round_number, title, content_md, content_plain,
            rating, progress_label, occurred_on, date_precision, created_at, updated_at
        ) VALUES (?1, ?2, 'log_entry', NULL, ?3, ?4, ?5, ?6, NULL, ?7, ?8, ?9, ?9)",
        params![
            entry_id,
            item_id,
            title,
            input.content_md,
            content_plain,
            rating,
            input.occurred_on.trim(),
            precision,
            now
        ],
    )?;

    tx.execute(
        "INSERT INTO search_fts (entity_type, entity_id, item_id, title, body)
         VALUES ('entry', ?1, ?2, ?3, ?4)",
        params![entry_id, item_id, title, content_plain],
    )?;

    sync_inline_links(&tx, &item_id, &entry_id, &input.content_md, &now)?;
    recompute_item_aggregates(&tx, &item_id, &now)?;

    let item = fetch_item_by_id(&tx, &item_id)?;
    let entry = fetch_entry_by_id(&tx, &entry_id)?;
    tx.commit()?;
    Ok(LogRecordResult { item, entry })
}

#[tauri::command]
pub fn list_entries(state: State<'_, DbState>, item_id: String) -> AppResult<Vec<Entry>> {
    let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    let mut stmt = conn.prepare(
        "SELECT id, item_id, parent_entry_id, entry_type, round_number, title, content_md, content_plain,
                rating, progress_label, occurred_on, ended_on, date_precision, created_at, updated_at
         FROM entries
         WHERE item_id = ?1
         ORDER BY occurred_on DESC, created_at DESC",
    )?;
    let rows = stmt.query_map(params![item_id], row_to_entry)?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

#[tauri::command]
pub fn create_entry(state: State<'_, DbState>, input: CreateEntryInput) -> AppResult<Entry> {
    let mut conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    create_entry_db(&mut conn, input)
}

#[tauri::command]
pub fn update_entry(state: State<'_, DbState>, input: UpdateEntryInput) -> AppResult<Entry> {
    let mut conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    update_entry_db(&mut conn, input)
}

#[tauri::command]
pub fn delete_entry(state: State<'_, DbState>, id: String) -> AppResult<()> {
    let mut conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    delete_entry_db(&mut conn, &id)
}

#[tauri::command]
pub fn create_log_record(
    state: State<'_, DbState>,
    input: CreateLogRecordInput,
) -> AppResult<LogRecordResult> {
    let mut conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    create_log_record_db(&mut conn, input)
}
