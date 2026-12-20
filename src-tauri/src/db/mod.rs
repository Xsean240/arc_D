pub mod models;

use crate::error::AppResult;
use rusqlite::Connection;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

pub const CURRENT_SCHEMA_VERSION: u32 = 4;
const INIT_SQL: &str = include_str!("../../migrations/0001_init.sql");

pub struct DbState {
    pub conn: Mutex<Connection>,
    pub db_path: PathBuf,
    pub media_dir: PathBuf,
}

impl DbState {
    pub fn init(app_data_dir: &Path) -> AppResult<Self> {
        std::fs::create_dir_all(app_data_dir)?;
        let media_dir = app_data_dir.join("media");
        std::fs::create_dir_all(media_dir.join("originals"))?;
        std::fs::create_dir_all(media_dir.join("thumbs"))?;

        let db_path = app_data_dir.join("arecord.sqlite3");
        let conn = Connection::open(&db_path)?;

        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "foreign_keys", "ON")?;
        conn.pragma_update(None, "busy_timeout", 5000)?;

        run_migrations(&conn)?;

        Ok(Self {
            conn: Mutex::new(conn),
            db_path,
            media_dir,
        })
    }
}

fn ensure_column(conn: &Connection, table: &str, col: &str, col_def: &str) -> AppResult<()> {
    let mut stmt = conn.prepare(&format!("PRAGMA table_info({table})"))?;
    let exists = stmt
        .query_map([], |r| r.get::<_, String>(1))?
        .filter_map(|r| r.ok())
        .any(|name| name == col);
    if !exists {
        conn.execute(&format!("ALTER TABLE {table} ADD COLUMN {col} {col_def}"), [])?;
    }
    Ok(())
}

pub fn run_migrations(conn: &Connection) -> AppResult<()> {
    conn.execute_batch(INIT_SQL)?;
    // v1 -> v2 幂等增量迁移：为旧库补齐远程封面与信息源追溯字段
    ensure_column(conn, "items", "cover_url", "TEXT")?;
    ensure_column(conn, "items", "provider_name", "TEXT")?;
    ensure_column(conn, "items", "source_url", "TEXT")?;
    // v2 -> v3/v4 幂等迁移：内置分类细分为电影/剧集并补齐音乐与演出，entries 增加轮次结束日期 ended_on 与父轮次 parent_entry_id
    ensure_column(conn, "entries", "ended_on", "TEXT")?;
    ensure_column(conn, "entries", "parent_entry_id", "TEXT")?;
    conn.execute(
        "UPDATE categories SET name = '电影' WHERE id = 'cat-movie' AND name = '影视'",
        [],
    )?;
    conn.execute(
        "INSERT INTO app_meta (key, value, updated_at) VALUES ('schema_version', ?1, datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        rusqlite::params![CURRENT_SCHEMA_VERSION.to_string()],
    )?;
    Ok(())
}
