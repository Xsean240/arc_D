use crate::db::models::{
    CreateItemInput, DedupCandidate, Item, ItemQuery, UpdateItemInput,
};
use crate::db::DbState;
use crate::error::{AppError, AppResult};
use crate::utils::text::{build_sort_key, normalize_title};
use chrono::Utc;
use rusqlite::{params, Connection};
use tauri::State;
use uuid::Uuid;

pub const ITEM_SELECT_COLUMNS: &str = "
    i.id, i.category_id, i.title, i.original_title, i.sort_key, i.status,
    i.cover_asset_id, i.cover_url, i.synopsis, i.release_date, i.release_year,
    i.creators, i.extra_metadata, i.provider_id, i.provider_name, i.external_id, i.source_url,
    i.completed_count, i.latest_rating, i.max_rating, i.avg_rating,
    i.last_occurred_on, i.created_at, i.updated_at,
    COALESCE((SELECT GROUP_CONCAT(it.tag_id, ',') FROM item_tags it WHERE it.item_id = i.id), '') AS tag_ids_csv,
    EXISTS(SELECT 1 FROM entries e WHERE e.item_id = i.id AND e.entry_type = 'full_round' AND e.ended_on IS NULL) AS has_ongoing_round
";

pub fn validate_status(status: &str) -> AppResult<()> {
    if matches!(
        status,
        "wishlist" | "in_progress" | "completed" | "on_hold" | "dropped"
    ) {
        Ok(())
    } else {
        Err(AppError::Validation("无效的状态标签".into()))
    }
}

pub fn sanitize_external_url(url: Option<&str>) -> AppResult<Option<String>> {
    match url.map(str::trim).filter(|s| !s.is_empty()) {
        None => Ok(None),
        Some(raw) => {
            if raw.starts_with("https://") || raw.starts_with("http://") {
                Ok(Some(raw.to_string()))
            } else {
                Err(AppError::Validation("外部链接必须以 http:// 或 https:// 开头".into()))
            }
        }
    }
}

pub fn row_to_item(row: &rusqlite::Row<'_>) -> rusqlite::Result<Item> {
    let creators_raw: String = row.get(11)?;
    let extra_raw: String = row.get(12)?;
    let tag_ids_csv: String = row.get(24)?;
    let tag_ids: Vec<String> = tag_ids_csv
        .split(',')
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(String::from)
        .collect();
    let has_ongoing_round = row.get::<_, i64>(25)? != 0;
    Ok(Item {
        id: row.get(0)?,
        category_id: row.get(1)?,
        title: row.get(2)?,
        original_title: row.get(3)?,
        sort_key: row.get(4)?,
        status: row.get(5)?,
        cover_asset_id: row.get(6)?,
        cover_url: row.get(7)?,
        synopsis: row.get(8)?,
        release_date: row.get(9)?,
        release_year: row.get(10)?,
        creators: serde_json::from_str(&creators_raw).unwrap_or_else(|_| serde_json::json!([])),
        extra_metadata: serde_json::from_str(&extra_raw).unwrap_or_else(|_| serde_json::json!({})),
        provider_id: row.get(13)?,
        provider_name: row.get(14)?,
        external_id: row.get(15)?,
        source_url: row.get(16)?,
        completed_count: row.get(17)?,
        latest_rating: row.get(18)?,
        max_rating: row.get(19)?,
        avg_rating: row.get(20)?,
        last_occurred_on: row.get(21)?,
        tag_ids,
        has_ongoing_round,
        created_at: row.get(22)?,
        updated_at: row.get(23)?,
    })
}

pub fn fetch_item_by_id(conn: &Connection, id: &str) -> AppResult<Item> {
    let sql = format!("SELECT {ITEM_SELECT_COLUMNS} FROM items i WHERE i.id = ?1");
    conn.query_row(&sql, params![id], row_to_item)
        .map_err(|_| AppError::NotFound("条目不存在".into()))
}

pub fn check_duplicate_items_db(
    conn: &Connection,
    category_id: &str,
    title: &str,
    release_year: Option<i64>,
    provider_id: Option<&str>,
    external_id: Option<&str>,
) -> AppResult<Vec<DedupCandidate>> {
    let mut results = Vec::new();

    if let (Some(pid), Some(eid)) = (provider_id, external_id) {
        let mut stmt = conn.prepare(
            "SELECT id, title, release_year, completed_count
             FROM items
             WHERE category_id = ?1 AND provider_id = ?2 AND external_id = ?3
             LIMIT 5",
        )?;
        let rows = stmt.query_map(params![category_id, pid, eid], |r| {
            Ok(DedupCandidate {
                item_id: r.get(0)?,
                title: r.get(1)?,
                release_year: r.get(2)?,
                completed_count: r.get(3)?,
                match_reason: "external_id".into(),
            })
        })?;
        for row in rows {
            results.push(row?);
        }
    }

    if results.is_empty() {
        let norm = normalize_title(title);
        if !norm.is_empty() {
            let mut stmt = conn.prepare(
                "SELECT id, title, release_year, completed_count
                 FROM items
                 WHERE category_id = ?1
                   AND normalized_title = ?2
                   AND (?3 IS NULL OR release_year IS NULL OR release_year = ?3)
                 LIMIT 5",
            )?;
            let rows = stmt.query_map(params![category_id, norm, release_year], |r| {
                Ok(DedupCandidate {
                    item_id: r.get(0)?,
                    title: r.get(1)?,
                    release_year: r.get(2)?,
                    completed_count: r.get(3)?,
                    match_reason: "title_year".into(),
                })
            })?;
            for row in rows {
                results.push(row?);
            }
        }
    }

    Ok(results)
}

pub fn create_item_db(conn: &mut Connection, input: CreateItemInput) -> AppResult<Item> {
    let title = input.title.trim();
    if title.is_empty() {
        return Err(AppError::Validation("标题不能为空".into()));
    }
    let status = input.status.unwrap_or_else(|| "wishlist".into());
    validate_status(&status)?;
    let cover_url = sanitize_external_url(input.cover_url.as_deref())?;
    let source_url = sanitize_external_url(input.source_url.as_deref())?;

    let id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    let sort_key = build_sort_key(title);
    let norm = normalize_title(title);
    let creators = serde_json::to_string(&input.creators.unwrap_or_else(|| serde_json::json!([])))?;
    let extra = serde_json::to_string(&input.extra_metadata.unwrap_or_else(|| serde_json::json!({})))?;

    let tx = conn.transaction()?;
    tx.execute(
        "INSERT INTO items (
            id, category_id, title, original_title, sort_key, normalized_title,
            status, cover_asset_id, cover_url, synopsis, release_date, release_year,
            creators, extra_metadata, provider_id, provider_name, external_id, source_url,
            created_at, updated_at
        ) VALUES (
            ?1, ?2, ?3, ?4, ?5, ?6,
            ?7, ?8, ?9, ?10, ?11, ?12,
            ?13, ?14, ?15, ?16, ?17, ?18,
            ?19, ?19
        )",
        params![
            id,
            input.category_id,
            title,
            input.original_title,
            sort_key,
            norm,
            status,
            input.cover_asset_id,
            cover_url,
            input.synopsis,
            input.release_date,
            input.release_year,
            creators,
            extra,
            input.provider_id,
            input.provider_name,
            input.external_id,
            source_url,
            now
        ],
    )?;

    tx.execute(
        "INSERT INTO search_fts (entity_type, entity_id, item_id, title, body)
         VALUES ('item', ?1, ?1, ?2, ?3)",
        params![id, title, input.synopsis.as_deref().unwrap_or("")],
    )?;
    if input.cover_asset_id.is_some() {
        crate::commands::media::recompute_all_media_ref_counts(&tx)?;
    }

    let item = fetch_item_by_id(&tx, &id)?;
    tx.commit()?;
    Ok(item)
}

pub fn update_item_db(conn: &mut Connection, input: UpdateItemInput) -> AppResult<Item> {
    let title = input.title.trim();
    if title.is_empty() {
        return Err(AppError::Validation("标题不能为空".into()));
    }
    validate_status(&input.status)?;
    let cover_url = sanitize_external_url(input.cover_url.as_deref())?;
    let source_url = sanitize_external_url(input.source_url.as_deref())?;

    let tx = conn.transaction()?;
    let existing = fetch_item_by_id(&tx, &input.id)?;

    let now = Utc::now().to_rfc3339();
    let sort_key = build_sort_key(title);
    let norm = normalize_title(title);
    let creators = serde_json::to_string(&input.creators.unwrap_or(existing.creators))?;
    let extra = serde_json::to_string(&input.extra_metadata.unwrap_or(existing.extra_metadata))?;

    tx.execute(
        "UPDATE items
         SET title = ?1, original_title = ?2, sort_key = ?3, normalized_title = ?4,
             status = ?5, cover_url = ?6, synopsis = ?7, release_date = ?8, release_year = ?9,
             creators = ?10, extra_metadata = ?11, provider_name = ?12, source_url = ?13,
             updated_at = ?14
         WHERE id = ?15",
        params![
            title,
            input.original_title,
            sort_key,
            norm,
            input.status,
            cover_url,
            input.synopsis,
            input.release_date,
            input.release_year,
            creators,
            extra,
            input.provider_name.or(existing.provider_name),
            source_url,
            now,
            input.id
        ],
    )?;

    tx.execute(
        "DELETE FROM search_fts WHERE entity_type = 'item' AND entity_id = ?1",
        params![input.id],
    )?;
    tx.execute(
        "INSERT INTO search_fts (entity_type, entity_id, item_id, title, body)
         VALUES ('item', ?1, ?1, ?2, ?3)",
        params![input.id, title, input.synopsis.as_deref().unwrap_or("")],
    )?;

    let updated = fetch_item_by_id(&tx, &input.id)?;
    tx.commit()?;
    Ok(updated)
}

pub fn update_item_status_db(conn: &Connection, id: &str, status: &str) -> AppResult<Item> {
    validate_status(status)?;
    let now = Utc::now().to_rfc3339();
    let affected = conn.execute(
        "UPDATE items SET status = ?1, updated_at = ?2 WHERE id = ?3",
        params![status, now, id],
    )?;
    if affected == 0 {
        return Err(AppError::NotFound("条目不存在".into()));
    }
    fetch_item_by_id(conn, id)
}

pub fn delete_item_db(conn: &mut Connection, id: &str) -> AppResult<()> {
    let tx = conn.transaction()?;
    tx.execute("DELETE FROM search_fts WHERE item_id = ?1", params![id])?;
    let affected = tx.execute("DELETE FROM items WHERE id = ?1", params![id])?;
    if affected == 0 {
        return Err(AppError::NotFound("条目不存在".into()));
    }
    crate::commands::media::recompute_all_media_ref_counts(&tx)?;
    tx.commit()?;
    Ok(())
}

#[tauri::command]
pub fn get_item(state: State<'_, DbState>, id: String) -> AppResult<Item> {
    let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    fetch_item_by_id(&conn, &id)
}

#[tauri::command]
pub fn check_duplicate_items(
    state: State<'_, DbState>,
    category_id: String,
    title: String,
    release_year: Option<i64>,
    provider_id: Option<String>,
    external_id: Option<String>,
) -> AppResult<Vec<DedupCandidate>> {
    let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    check_duplicate_items_db(
        &conn,
        &category_id,
        &title,
        release_year,
        provider_id.as_deref(),
        external_id.as_deref(),
    )
}

#[tauri::command]
pub fn list_items(state: State<'_, DbState>, query: ItemQuery) -> AppResult<Vec<Item>> {
    let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;

    let enable_rating: bool = conn
        .query_row(
            "SELECT enable_rating FROM categories WHERE id = ?1",
            params![query.category_id],
            |r| Ok(r.get::<_, i64>(0)? != 0),
        )
        .map_err(|_| AppError::NotFound("分类不存在".into()))?;

    let dir = match query.sort_dir.as_deref() {
        Some("asc") => "ASC",
        _ => "DESC",
    };

    let rating_col = match query.rating_metric.as_deref() {
        Some("max") => "i.max_rating",
        Some("avg") => "i.avg_rating",
        _ => "i.latest_rating",
    };

    let order_clause = match query.sort_by.as_deref() {
        Some("alpha") => format!("i.sort_key {dir}, i.created_at DESC"),
        Some("count") => format!("i.completed_count {dir}, i.updated_at DESC"),
        Some("rating") if enable_rating => format!(
            "({rating_col} IS NULL) ASC, {rating_col} {dir}, i.updated_at DESC"
        ),
        _ => format!("(COALESCE(i.last_occurred_on, i.created_at)) {dir}, i.updated_at DESC"),
    };

    let limit = query.limit.unwrap_or(100).clamp(1, 500);
    let offset = query.offset.unwrap_or(0).max(0);

    let sql = format!(
        "SELECT {ITEM_SELECT_COLUMNS}
         FROM items i
         WHERE i.category_id = ?1
           AND (?2 IS NULL OR i.status = ?2)
           AND (?3 IS NULL OR EXISTS (
               SELECT 1 FROM item_tags it WHERE it.item_id = i.id AND it.tag_id = ?3
           ))
         ORDER BY {order_clause}
         LIMIT ?4 OFFSET ?5"
    );

    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(
        params![query.category_id, query.status, query.tag_id, limit, offset],
        row_to_item,
    )?;

    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

#[tauri::command]
pub fn create_item(state: State<'_, DbState>, input: CreateItemInput) -> AppResult<Item> {
    let mut conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    create_item_db(&mut conn, input)
}

#[tauri::command]
pub fn update_item(state: State<'_, DbState>, input: UpdateItemInput) -> AppResult<Item> {
    let mut conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    update_item_db(&mut conn, input)
}

#[tauri::command]
pub fn update_item_status(
    state: State<'_, DbState>,
    id: String,
    status: String,
) -> AppResult<Item> {
    let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    update_item_status_db(&conn, &id, &status)
}

#[tauri::command]
pub fn delete_item(state: State<'_, DbState>, id: String) -> AppResult<()> {
    let mut conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    delete_item_db(&mut conn, &id)
}
