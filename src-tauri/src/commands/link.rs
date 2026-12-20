use crate::db::DbState;
use crate::error::{AppError, AppResult};
use chrono::Utc;
use rusqlite::{params, Connection};
use serde::Serialize;
use tauri::State;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemLinkView {
    pub id: String,
    pub other_item_id: String,
    pub other_title: String,
    pub other_category_id: String,
    pub direction: String,   // "outgoing" | "incoming"
    pub link_source: String, // "inline" | "manual"
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemSummary {
    pub id: String,
    pub title: String,
    pub category_id: String,
}

pub fn add_manual_link_db(
    conn: &Connection,
    source_item_id: &str,
    target_item_id: &str,
) -> AppResult<()> {
    if source_item_id == target_item_id {
        return Err(AppError::Validation("不能关联条目自身".into()));
    }
    let id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "INSERT OR IGNORE INTO item_links (
            id, source_item_id, source_entry_id, target_item_id, link_source, created_at
        ) VALUES (?1, ?2, NULL, ?3, 'manual', ?4)",
        params![id, source_item_id, target_item_id, now],
    )?;
    Ok(())
}

pub fn remove_manual_link_db(
    conn: &Connection,
    source_item_id: &str,
    target_item_id: &str,
) -> AppResult<()> {
    conn.execute(
        "DELETE FROM item_links
         WHERE link_source = 'manual'
           AND ((source_item_id = ?1 AND target_item_id = ?2)
             OR (source_item_id = ?2 AND target_item_id = ?1))",
        params![source_item_id, target_item_id],
    )?;
    Ok(())
}

pub fn list_item_links_db(conn: &Connection, item_id: &str) -> AppResult<Vec<ItemLinkView>> {
    let mut stmt = conn.prepare(
        "SELECT l.id, i.id, i.title, i.category_id, 'outgoing' AS direction, l.link_source
         FROM item_links l
         JOIN items i ON i.id = l.target_item_id
         WHERE l.source_item_id = ?1
         UNION ALL
         SELECT l.id, i.id, i.title, i.category_id, 'incoming' AS direction, l.link_source
         FROM item_links l
         JOIN items i ON i.id = l.source_item_id
         WHERE l.target_item_id = ?1
         ORDER BY link_source DESC, direction ASC",
    )?;
    let rows = stmt.query_map(params![item_id], |r| {
        Ok(ItemLinkView {
            id: r.get(0)?,
            other_item_id: r.get(1)?,
            other_title: r.get(2)?,
            other_category_id: r.get(3)?,
            direction: r.get(4)?,
            link_source: r.get(5)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

#[tauri::command]
pub fn list_item_links(state: State<'_, DbState>, item_id: String) -> AppResult<Vec<ItemLinkView>> {
    let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    list_item_links_db(&conn, &item_id)
}

#[tauri::command]
pub fn add_manual_link(
    state: State<'_, DbState>,
    source_item_id: String,
    target_item_id: String,
) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    add_manual_link_db(&conn, &source_item_id, &target_item_id)
}

#[tauri::command]
pub fn remove_manual_link(
    state: State<'_, DbState>,
    source_item_id: String,
    target_item_id: String,
) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    remove_manual_link_db(&conn, &source_item_id, &target_item_id)
}

#[tauri::command]
pub fn list_all_item_summaries(state: State<'_, DbState>) -> AppResult<Vec<ItemSummary>> {
    let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    let mut stmt =
        conn.prepare("SELECT id, title, category_id FROM items ORDER BY updated_at DESC LIMIT 500")?;
    let rows = stmt.query_map([], |r| {
        Ok(ItemSummary {
            id: r.get(0)?,
            title: r.get(1)?,
            category_id: r.get(2)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}
