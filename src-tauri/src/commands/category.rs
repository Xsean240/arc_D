use crate::db::models::{Category, CreateCategoryInput, UpdateCategoryInput};
use crate::db::DbState;
use crate::error::{AppError, AppResult};
use chrono::Utc;
use rusqlite::params;
use tauri::State;
use uuid::Uuid;

fn row_to_category(row: &rusqlite::Row<'_>) -> rusqlite::Result<Category> {
    Ok(Category {
        id: row.get(0)?,
        name: row.get(1)?,
        slug: row.get(2)?,
        icon: row.get(3)?,
        is_builtin: row.get::<_, i64>(4)? != 0,
        record_mode: row.get(5)?,
        enable_rating: row.get::<_, i64>(6)? != 0,
        enable_count: row.get::<_, i64>(7)? != 0,
        enable_metadata: row.get::<_, i64>(8)? != 0,
        default_view: row.get(9)?,
        cover_aspect_ratio: row.get(10)?,
        sort_order: row.get(11)?,
        is_hidden: row.get::<_, i64>(12)? != 0,
        created_at: row.get(13)?,
        updated_at: row.get(14)?,
    })
}

#[tauri::command]
pub fn list_categories(state: State<'_, DbState>, include_hidden: bool) -> AppResult<Vec<Category>> {
    let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    let sql = if include_hidden {
        "SELECT id, name, slug, icon, is_builtin, record_mode, enable_rating, enable_count,
                enable_metadata, default_view, cover_aspect_ratio, sort_order, is_hidden,
                created_at, updated_at
         FROM categories ORDER BY sort_order ASC, created_at ASC"
    } else {
        "SELECT id, name, slug, icon, is_builtin, record_mode, enable_rating, enable_count,
                enable_metadata, default_view, cover_aspect_ratio, sort_order, is_hidden,
                created_at, updated_at
         FROM categories WHERE is_hidden = 0 ORDER BY sort_order ASC, created_at ASC"
    };

    let mut stmt = conn.prepare(sql)?;
    let rows = stmt.query_map([], row_to_category)?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

#[tauri::command]
pub fn create_category(state: State<'_, DbState>, input: CreateCategoryInput) -> AppResult<Category> {
    let name = input.name.trim();
    if name.is_empty() {
        return Err(AppError::Validation("分类名称不能为空".into()));
    }
    if input.record_mode != "archive" && input.record_mode != "log" {
        return Err(AppError::Validation("记录模式必须为 archive 或 log".into()));
    }

    let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    let next_order: i64 = conn
        .query_row("SELECT COALESCE(MAX(sort_order), 0) + 1 FROM categories", [], |r| r.get(0))?;

    let id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    let icon = input.icon.unwrap_or_else(|| "folder".into());
    let default_view = input.default_view.unwrap_or_else(|| {
        if input.record_mode == "log" { "list".into() } else { "grid".into() }
    });
    let aspect = input.cover_aspect_ratio.unwrap_or_else(|| {
        if input.record_mode == "log" { "1:1".into() } else { "2:3".into() }
    });

    conn.execute(
        "INSERT INTO categories (
            id, name, slug, icon, is_builtin, record_mode,
            enable_rating, enable_count, enable_metadata,
            default_view, cover_aspect_ratio, sort_order, is_hidden,
            created_at, updated_at
        ) VALUES (?1, ?2, NULL, ?3, 0, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 0, ?11, ?11)",
        params![
            id,
            name,
            icon,
            input.record_mode,
            input.enable_rating as i64,
            input.enable_count as i64,
            input.enable_metadata as i64,
            default_view,
            aspect,
            next_order,
            now
        ],
    )?;

    let cat = conn.query_row(
        "SELECT id, name, slug, icon, is_builtin, record_mode, enable_rating, enable_count,
                enable_metadata, default_view, cover_aspect_ratio, sort_order, is_hidden,
                created_at, updated_at
         FROM categories WHERE id = ?1",
        params![id],
        row_to_category,
    )?;
    Ok(cat)
}

#[tauri::command]
pub fn update_category(state: State<'_, DbState>, input: UpdateCategoryInput) -> AppResult<Category> {
    let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    let existing = conn
        .query_row(
            "SELECT id, name, slug, icon, is_builtin, record_mode, enable_rating, enable_count,
                    enable_metadata, default_view, cover_aspect_ratio, sort_order, is_hidden,
                    created_at, updated_at
             FROM categories WHERE id = ?1",
            params![input.id],
            row_to_category,
        )
        .map_err(|_| AppError::NotFound("分类不存在".into()))?;

    // 防错约束：记录模式创建后锁定，仅空分类可修改或允许 log -> archive 单向升级
    let next_mode = if let Some(requested_mode) = input.record_mode {
        if requested_mode != "archive" && requested_mode != "log" {
            return Err(AppError::Validation("无效的记录模式".into()));
        }
        if requested_mode != existing.record_mode {
            let item_count: i64 = conn.query_row(
                "SELECT COUNT(1) FROM items WHERE category_id = ?1",
                params![existing.id],
                |r| r.get(0),
            )?;
            let is_one_way_upgrade = existing.record_mode == "log" && requested_mode == "archive";
            if item_count > 0 && !is_one_way_upgrade {
                return Err(AppError::Conflict(
                    "该分类下已有记录，不支持从档案模式降级为日志模式".into(),
                ));
            }
        }
        requested_mode
    } else {
        existing.record_mode
    };

    let next_name = match input.name {
        Some(raw) => {
            let trimmed = raw.trim().to_string();
            if trimmed.is_empty() {
                return Err(AppError::Validation("分类名称不能为空".into()));
            }
            trimmed
        }
        None => existing.name,
    };
    let next_view = match input.default_view {
        Some(v) if v == "grid" || v == "list" => v,
        Some(_) => return Err(AppError::Validation("默认视图必须为 grid 或 list".into())),
        None => existing.default_view,
    };

    let now = Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE categories
         SET name = ?1, icon = ?2, record_mode = ?3,
             enable_rating = ?4, enable_count = ?5, enable_metadata = ?6,
             default_view = ?7, cover_aspect_ratio = ?8, is_hidden = ?9,
             updated_at = ?10
         WHERE id = ?11",
        params![
            next_name,
            input.icon.unwrap_or(existing.icon),
            next_mode,
            input.enable_rating.unwrap_or(existing.enable_rating) as i64,
            input.enable_count.unwrap_or(existing.enable_count) as i64,
            input.enable_metadata.unwrap_or(existing.enable_metadata) as i64,
            next_view,
            input.cover_aspect_ratio.unwrap_or(existing.cover_aspect_ratio),
            input.is_hidden.unwrap_or(existing.is_hidden) as i64,
            now,
            existing.id
        ],
    )?;

    let updated = conn.query_row(
        "SELECT id, name, slug, icon, is_builtin, record_mode, enable_rating, enable_count,
                enable_metadata, default_view, cover_aspect_ratio, sort_order, is_hidden,
                created_at, updated_at
         FROM categories WHERE id = ?1",
        params![existing.id],
        row_to_category,
    )?;
    Ok(updated)
}
