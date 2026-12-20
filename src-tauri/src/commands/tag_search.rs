use crate::db::DbState;
use crate::error::{AppError, AppResult};
use chrono::Utc;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use tauri::State;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Tag {
    pub id: String,
    pub name: String,
    pub color_token: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchHit {
    pub entity_type: String, // "item" | "entry"
    pub entity_id: String,
    pub item_id: String,
    pub item_title: String,
    pub category_id: String,
    pub snippet: String,
}

pub fn create_tag_db(conn: &Connection, name: &str, color_token: Option<&str>) -> AppResult<Tag> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation("标签名称不能为空".into()));
    }
    if let Ok(existing) = conn.query_row(
        "SELECT id, name, color_token, created_at FROM tags WHERE name = ?1",
        params![trimmed],
        |r| {
            Ok(Tag {
                id: r.get(0)?,
                name: r.get(1)?,
                color_token: r.get(2)?,
                created_at: r.get(3)?,
            })
        },
    ) {
        return Ok(existing);
    }

    let id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    let token = color_token.unwrap_or("neutral");
    conn.execute(
        "INSERT INTO tags (id, name, color_token, created_at) VALUES (?1, ?2, ?3, ?4)",
        params![id, trimmed, token, now],
    )?;

    Ok(Tag {
        id,
        name: trimmed.to_string(),
        color_token: token.to_string(),
        created_at: now,
    })
}

pub fn set_item_tags_db(
    conn: &mut Connection,
    item_id: &str,
    tag_ids: &[String],
) -> AppResult<()> {
    let tx = conn.transaction()?;
    tx.execute("DELETE FROM item_tags WHERE item_id = ?1", params![item_id])?;
    for tid in tag_ids {
        tx.execute(
            "INSERT OR IGNORE INTO item_tags (item_id, tag_id) VALUES (?1, ?2)",
            params![item_id, tid],
        )?;
    }
    tx.commit()?;
    Ok(())
}

/// 全局模糊检索：支持多关键词（空格分词 AND 匹配）、拼音模糊匹配（sort_key）与中英文正文检索
pub fn global_search_db(conn: &Connection, query: &str, limit: i64) -> AppResult<Vec<SearchHit>> {
    let tokens: Vec<String> = query
        .split_whitespace()
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty())
        .collect();
    if tokens.is_empty() {
        return Ok(Vec::new());
    }
    let lim = limit.clamp(1, 100) as usize;

    let mut scored: Vec<(i32, SearchHit)> = Vec::new();

    // 1. 检索作品档案（仅匹配标题、原名、拼音 sort_key、创作者/导演/制作方与标签，不再匹配宽泛简介）
    let mut istmt = conn.prepare(
        "SELECT i.id, i.title, COALESCE(i.original_title, ''), i.sort_key, i.category_id,
                COALESCE(i.creators, '[]'),
                COALESCE((
                    SELECT GROUP_CONCAT(t.name, ' ')
                    FROM item_tags it
                    JOIN tags t ON t.id = it.tag_id
                    WHERE it.item_id = i.id
                ), '')
         FROM items i",
    )?;
    let item_rows = istmt.query_map([], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, String>(3)?,
            r.get::<_, String>(4)?,
            r.get::<_, String>(5)?,
            r.get::<_, String>(6)?,
        ))
    })?;

    for row in item_rows {
        let (id, title, orig, sort_key, category_id, creators_json, tag_names) = row?;
        let title_l = title.to_lowercase();
        let orig_l = orig.to_lowercase();
        let pinyin_compact = sort_key.replace(' ', "");
        let creator_names: Vec<String> =
            serde_json::from_str::<Vec<serde_json::Value>>(&creators_json)
                .unwrap_or_default()
                .into_iter()
                .filter_map(|v| v.get("name").and_then(|n| n.as_str()).map(str::to_string))
                .collect();
        let creators_joined = creator_names.join(" / ");
        let creators_l = creators_joined.to_lowercase();
        let tags_l = tag_names.to_lowercase();

        let all_match = tokens.iter().all(|tok| {
            title_l.contains(tok)
                || orig_l.contains(tok)
                || sort_key.contains(tok)
                || pinyin_compact.contains(tok)
                || creators_l.contains(tok)
                || tags_l.contains(tok)
        });
        if all_match {
            let mut score = 10;
            if tokens.len() == 1 && title_l == tokens[0] {
                score += 100;
            } else if tokens.iter().all(|t| title_l.contains(t) || orig_l.contains(t)) {
                score += 55;
            } else if tokens.iter().all(|t| creators_l.contains(t)) {
                score += 45;
            } else if tokens.iter().all(|t| pinyin_compact.contains(t)) {
                score += 35;
            }
            let snippet = if !creators_joined.is_empty() {
                format!("创作者：{creators_joined}")
            } else if !orig.is_empty() {
                orig
            } else {
                title.clone()
            };
            scored.push((
                score,
                SearchHit {
                    entity_type: "item".into(),
                    entity_id: id.clone(),
                    item_id: id,
                    item_title: title,
                    category_id,
                    snippet,
                },
            ));
        }
    }

    // 2. 检索历史感受正文与标题（跨作品名 + 感受正文联合多词模糊命中）
    let mut estmt = conn.prepare(
        "SELECT e.id, e.item_id, i.title, i.sort_key, i.category_id, COALESCE(e.title, ''), e.content_plain
         FROM entries e
         JOIN items i ON i.id = e.item_id",
    )?;
    let entry_rows = estmt.query_map([], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, String>(3)?,
            r.get::<_, String>(4)?,
            r.get::<_, String>(5)?,
            r.get::<_, String>(6)?,
        ))
    })?;

    for row in entry_rows {
        let (eid, item_id, item_title, sort_key, category_id, etitle, plain) = row?;
        let combined = format!(
            "{} {} {} {} {}",
            item_title.to_lowercase(),
            sort_key.replace(' ', ""),
            etitle.to_lowercase(),
            plain.to_lowercase(),
            sort_key
        );
        if tokens.iter().all(|tok| combined.contains(tok)) {
            let body_hit = tokens
                .iter()
                .any(|tok| plain.to_lowercase().contains(tok) || etitle.to_lowercase().contains(tok));
            if body_hit {
                scored.push((
                    30,
                    SearchHit {
                        entity_type: "entry".into(),
                        entity_id: eid,
                        item_id,
                        item_title: item_title.clone(),
                        category_id,
                        snippet: if !plain.is_empty() {
                            plain.chars().take(140).collect()
                        } else if !etitle.is_empty() {
                            etitle
                        } else {
                            item_title
                        },
                    },
                ));
            }
        }
    }

    scored.sort_by(|a, b| b.0.cmp(&a.0));
    Ok(scored.into_iter().take(lim).map(|(_, hit)| hit).collect())
}

#[tauri::command]
pub fn list_tags(state: State<'_, DbState>) -> AppResult<Vec<Tag>> {
    let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    let mut stmt =
        conn.prepare("SELECT id, name, color_token, created_at FROM tags ORDER BY name ASC")?;
    let rows = stmt.query_map([], |r| {
        Ok(Tag {
            id: r.get(0)?,
            name: r.get(1)?,
            color_token: r.get(2)?,
            created_at: r.get(3)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

#[tauri::command]
pub fn create_tag(
    state: State<'_, DbState>,
    name: String,
    color_token: Option<String>,
) -> AppResult<Tag> {
    let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    create_tag_db(&conn, &name, color_token.as_deref())
}

#[tauri::command]
pub fn delete_tag(state: State<'_, DbState>, id: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    conn.execute("DELETE FROM tags WHERE id = ?1", params![id])?;
    Ok(())
}

#[tauri::command]
pub fn list_item_tags(state: State<'_, DbState>, item_id: String) -> AppResult<Vec<Tag>> {
    let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    let mut stmt = conn.prepare(
        "SELECT t.id, t.name, t.color_token, t.created_at
         FROM tags t
         JOIN item_tags it ON it.tag_id = t.id
         WHERE it.item_id = ?1
         ORDER BY t.name ASC",
    )?;
    let rows = stmt.query_map(params![item_id], |r| {
        Ok(Tag {
            id: r.get(0)?,
            name: r.get(1)?,
            color_token: r.get(2)?,
            created_at: r.get(3)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

#[tauri::command]
pub fn set_item_tags(
    state: State<'_, DbState>,
    item_id: String,
    tag_ids: Vec<String>,
) -> AppResult<()> {
    let mut conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    set_item_tags_db(&mut conn, &item_id, &tag_ids)
}

#[tauri::command]
pub fn global_search(
    state: State<'_, DbState>,
    query: String,
    limit: Option<i64>,
) -> AppResult<Vec<SearchHit>> {
    let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    global_search_db(&conn, &query, limit.unwrap_or(40))
}

#[tauri::command]
pub fn delete_category(state: State<'_, DbState>, id: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    let is_builtin: bool = conn
        .query_row(
            "SELECT is_builtin FROM categories WHERE id = ?1",
            params![id],
            |r| Ok(r.get::<_, i64>(0)? != 0),
        )
        .map_err(|_| AppError::NotFound("分类不存在".into()))?;
    if is_builtin {
        return Err(AppError::Conflict("内置分类不可删除，可在设置中隐藏".into()));
    }
    let count: i64 = conn.query_row(
        "SELECT COUNT(1) FROM items WHERE category_id = ?1",
        params![id],
        |r| r.get(0),
    )?;
    if count > 0 {
        return Err(AppError::Conflict("该分类下仍有记录，请先清理后再删除".into()));
    }
    conn.execute("DELETE FROM categories WHERE id = ?1", params![id])?;
    Ok(())
}
