use crate::db::{run_migrations, DbState, CURRENT_SCHEMA_VERSION};
use crate::error::{AppError, AppResult};
use base64::Engine;
use chrono::Utc;
use rusqlite::{backup::Backup, Connection};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs::File;
use std::io::{Read, Write};
use std::path::Path;
use std::time::Duration;
use tauri::State;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupManifest {
    pub schema_version: u32,
    pub app_version: String,
    pub created_at: String,
    pub db_sha256: String,
    pub asset_count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupResult {
    pub file_path: String,
    pub manifest: BackupManifest,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportedZipPayload {
    pub filename: String,
    pub data_base64: String,
    pub manifest: BackupManifest,
}

fn open_configured_db(db_path: &Path) -> AppResult<Connection> {
    let conn = Connection::open(db_path)?;
    conn.pragma_update(None, "journal_mode", "WAL")?;
    conn.pragma_update(None, "foreign_keys", "ON")?;
    conn.pragma_update(None, "busy_timeout", 5000)?;
    Ok(conn)
}

fn remove_wal_sidecars(db_path: &Path) {
    let base = db_path.to_string_lossy();
    let _ = std::fs::remove_file(format!("{base}-wal"));
    let _ = std::fs::remove_file(format!("{base}-shm"));
}

fn sha256_file(path: &Path) -> AppResult<String> {
    let mut file = File::open(path)?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 8192];
    loop {
        let n = file.read(&mut buf)?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(hex::encode(hasher.finalize()))
}

/// 生成一致性 SQLite 快照并打包为 .arecord.zip（附带 manifest.json 与 SHA-256 校验）
pub fn create_backup_zip_db(
    conn: &Connection,
    media_dir: &Path,
    dest_zip: &Path,
) -> AppResult<BackupResult> {
    let staging = dest_zip
        .parent()
        .unwrap_or_else(|| Path::new("."))
        .join(format!(".arecord_backup_tmp_{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&staging)?;
    let snapshot_db_path = staging.join("data.sqlite3");

    {
        let mut dst_conn = Connection::open(&snapshot_db_path)?;
        let backup = Backup::new(conn, &mut dst_conn)?;
        backup.run_to_completion(50, Duration::from_millis(5), None)?;
    }

    let db_sha256 = sha256_file(&snapshot_db_path)?;

    let mut stmt = conn.prepare("SELECT file_path, thumb_path FROM media_assets WHERE ref_count > 0")?;
    let media_paths: Vec<(String, String)> = stmt
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let manifest = BackupManifest {
        schema_version: CURRENT_SCHEMA_VERSION,
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        created_at: Utc::now().to_rfc3339(),
        db_sha256,
        asset_count: media_paths.len(),
    };

    let zip_file = File::create(dest_zip)?;
    let mut zip = ZipWriter::new(zip_file);
    let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);

    zip.start_file("manifest.json", opts)
        .map_err(|e| AppError::Io(std::io::Error::other(e)))?;
    zip.write_all(serde_json::to_string_pretty(&manifest)?.as_bytes())?;

    zip.start_file("data.sqlite3", opts)
        .map_err(|e| AppError::Io(std::io::Error::other(e)))?;
    let db_bytes = std::fs::read(&snapshot_db_path)?;
    zip.write_all(&db_bytes)?;

    for (orig, thumb) in &media_paths {
        for rel in [orig, thumb] {
            let full = media_dir.join(rel);
            if full.exists() {
                zip.start_file(format!("media/{rel}"), opts)
                    .map_err(|e| AppError::Io(std::io::Error::other(e)))?;
                zip.write_all(&std::fs::read(&full)?)?;
            }
        }
    }

    zip.finish()
        .map_err(|e| AppError::Io(std::io::Error::other(e)))?;
    let _ = std::fs::remove_dir_all(&staging);

    Ok(BackupResult {
        file_path: dest_zip.to_string_lossy().to_string(),
        manifest,
    })
}

/// 原子恢复：临时目录解压校验 SHA-256 -> 检查 schema_version 并迁移 -> 完整性检查 -> 原子替换（失败回滚）
pub fn restore_backup_zip_db(
    zip_path: &Path,
    target_db_path: &Path,
    target_media_dir: &Path,
) -> AppResult<BackupManifest> {
    let parent = target_db_path
        .parent()
        .ok_or_else(|| AppError::Validation("无效的数据库路径".into()))?;
    let staging = parent.join(format!(".restore_staging_{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&staging)?;

    let cleanup_staging = || {
        let _ = std::fs::remove_dir_all(&staging);
    };

    let file = File::open(zip_path)?;
    let mut archive = ZipArchive::new(file).map_err(|e| {
        cleanup_staging();
        AppError::Validation(format!("备份包损坏: {e}"))
    })?;

    const MAX_ZIP_ENTRIES: usize = 4096;
    const MAX_ENTRY_BYTES: u64 = 256 * 1024 * 1024;
    if archive.len() > MAX_ZIP_ENTRIES {
        cleanup_staging();
        return Err(AppError::Security("备份包内条目数量超出安全上限".into()));
    }

    for i in 0..archive.len() {
        let entry = archive.by_index(i).map_err(|e| {
            cleanup_staging();
            AppError::Validation(format!("读取压缩项失败: {e}"))
        })?;
        let Some(safe_path) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
            cleanup_staging();
            return Err(AppError::Security("备份包包含非法路径穿越条目".into()));
        };
        let out_path = staging.join(safe_path);
        if entry.is_dir() {
            std::fs::create_dir_all(&out_path)?;
        } else {
            if let Some(p) = out_path.parent() {
                std::fs::create_dir_all(p)?;
            }
            let mut out_file = File::create(&out_path)?;
            let mut limited = entry.take(MAX_ENTRY_BYTES + 1);
            let written = std::io::copy(&mut limited, &mut out_file)?;
            if written > MAX_ENTRY_BYTES {
                cleanup_staging();
                return Err(AppError::Security("备份包内单文件体积超出安全上限".into()));
            }
        }
    }

    let manifest_raw = std::fs::read_to_string(staging.join("manifest.json")).map_err(|_| {
        cleanup_staging();
        AppError::Validation("备份包缺少 manifest.json".into())
    })?;
    let manifest: BackupManifest = serde_json::from_str(&manifest_raw).map_err(|e| {
        cleanup_staging();
        AppError::Validation(format!("manifest.json 格式无效: {e}"))
    })?;

    if manifest.schema_version > CURRENT_SCHEMA_VERSION {
        cleanup_staging();
        return Err(AppError::Conflict(format!(
            "备份版本({})高于当前应用支持版本({})，请先升级应用",
            manifest.schema_version, CURRENT_SCHEMA_VERSION
        )));
    }

    let staged_db = staging.join("data.sqlite3");
    let actual_sha = sha256_file(&staged_db).map_err(|e| {
        cleanup_staging();
        e
    })?;
    if actual_sha != manifest.db_sha256 {
        cleanup_staging();
        return Err(AppError::Security("数据库 SHA-256 校验失败，备份文件可能已损坏".into()));
    }

    // 在临时副本上执行迁移与完整性检查
    {
        let check_conn = Connection::open(&staged_db)?;
        check_conn.pragma_update(None, "foreign_keys", "ON")?;
        run_migrations(&check_conn)?;
        let integrity: String = check_conn.query_row("PRAGMA integrity_check", [], |r| r.get(0))?;
        if integrity != "ok" {
            cleanup_staging();
            return Err(AppError::Validation(format!("数据库完整性校验失败: {integrity}")));
        }
    }

    // 原子替换并保留回滚副本（替换前清理旧库 WAL/SHM 旁路文件，防止陈旧 WAL 帧污染新库）
    let rollback_db = parent.join(format!(".rollback_db_{}", uuid::Uuid::new_v4()));
    if target_db_path.exists() {
        std::fs::copy(target_db_path, &rollback_db)?;
    }
    remove_wal_sidecars(target_db_path);

    if let Err(err) = std::fs::copy(&staged_db, target_db_path) {
        if rollback_db.exists() {
            let _ = std::fs::copy(&rollback_db, target_db_path);
            let _ = std::fs::remove_file(&rollback_db);
        }
        cleanup_staging();
        return Err(AppError::Io(err));
    }

    let staged_media = staging.join("media");
    if staged_media.exists() {
        for sub in ["originals", "thumbs"] {
            let src_sub = staged_media.join(sub);
            let dst_sub = target_media_dir.join(sub);
            if src_sub.exists() {
                std::fs::create_dir_all(&dst_sub)?;
                for entry in std::fs::read_dir(&src_sub)? {
                    let entry = entry?;
                    if entry.file_type()?.is_file() {
                        std::fs::copy(entry.path(), dst_sub.join(entry.file_name()))?;
                    }
                }
            }
        }
    }

    let _ = std::fs::remove_file(&rollback_db);
    cleanup_staging();
    Ok(manifest)
}

fn resolve_backup_dir(db_path: &Path, custom_dir: Option<&str>) -> AppResult<std::path::PathBuf> {
    if let Some(raw) = custom_dir.map(|s| s.trim()).filter(|s| !s.is_empty()) {
        if raw.contains('\0') {
            return Err(AppError::Validation("备份目录路径包含非法字符".into()));
        }
        let path = if let Some(stripped) = raw.strip_prefix("~/") {
            if let Ok(home) = std::env::var("HOME") {
                std::path::PathBuf::from(home).join(stripped)
            } else {
                std::path::PathBuf::from(raw)
            }
        } else {
            std::path::PathBuf::from(raw)
        };
        if path.exists() && path.is_file() {
            return Err(AppError::Validation("备份路径指向的是文件而非目录".into()));
        }
        return Ok(path);
    }
    Ok(db_path
        .parent()
        .unwrap_or_else(|| Path::new("."))
        .join("backups"))
}

#[tauri::command]
pub fn get_backup_dir(state: State<'_, DbState>) -> AppResult<String> {
    let backup_dir = resolve_backup_dir(&state.db_path, None)?;
    Ok(backup_dir.to_string_lossy().to_string())
}

#[tauri::command]
pub fn create_local_backup(
    state: State<'_, DbState>,
    custom_dir: Option<String>,
) -> AppResult<BackupResult> {
    let conn = state
        .conn
        .lock()
        .map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    let backup_dir = resolve_backup_dir(&state.db_path, custom_dir.as_deref())?;
    std::fs::create_dir_all(&backup_dir)?;
    let filename = format!("arecord-{}.arecord.zip", Utc::now().format("%Y%m%d-%H%M%S"));
    let dest = backup_dir.join(filename);
    create_backup_zip_db(&conn, &state.media_dir, &dest)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportBackupSummary {
    pub categories_count: usize,
    pub items_count: usize,
    pub entries_count: usize,
}

fn perform_locked_zip_restore(state: &DbState, zip_path: &Path) -> AppResult<BackupManifest> {
    let mut conn = state
        .conn
        .lock()
        .map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    // 先释放当前 SQLite 文件句柄（刷盘并关闭 WAL/SHM 锁），再执行底层文件替换
    let _ = conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
    if let Ok(placeholder) = Connection::open_in_memory() {
        *conn = placeholder;
    }

    let restore_res = restore_backup_zip_db(zip_path, &state.db_path, &state.media_dir);
    let reopen_res = open_configured_db(&state.db_path);

    match (restore_res, reopen_res) {
        (Ok(manifest), Ok(reopened)) => {
            *conn = reopened;
            Ok(manifest)
        }
        (Err(err), Ok(reopened)) => {
            *conn = reopened;
            Err(err)
        }
        (_, Err(reopen_err)) => Err(reopen_err),
    }
}

#[tauri::command]
pub fn restore_local_backup(
    state: State<'_, DbState>,
    zip_path: String,
) -> AppResult<BackupManifest> {
    let trimmed = zip_path.trim();
    if trimmed.is_empty() || trimmed.contains('\0') {
        return Err(AppError::Validation("请提供有效的 .arecord.zip 备份路径".into()));
    }
    let path = Path::new(trimmed);
    if !path.exists() || !path.is_file() {
        return Err(AppError::NotFound("指定的备份文件不存在".into()));
    }
    perform_locked_zip_restore(&state, path)
}

/// 移动端/跨端友好：生成完整 .arecord.zip（含本地图片）并返回 Base64，便于系统分享面板或下载保存
#[tauri::command]
pub fn export_backup_zip_base64(state: State<'_, DbState>) -> AppResult<ExportedZipPayload> {
    let conn = state
        .conn
        .lock()
        .map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    let parent = state.db_path.parent().unwrap_or_else(|| Path::new("."));
    let filename = format!("arecord-{}.arecord.zip", Utc::now().format("%Y%m%d-%H%M%S"));
    let tmp_zip = parent.join(format!(".export_tmp_{}_{filename}", uuid::Uuid::new_v4()));
    let res = create_backup_zip_db(&conn, &state.media_dir, &tmp_zip)?;
    let bytes = std::fs::read(&tmp_zip);
    let _ = std::fs::remove_file(&tmp_zip);
    let raw = bytes?;
    let data_base64 = base64::engine::general_purpose::STANDARD.encode(&raw);
    Ok(ExportedZipPayload {
        filename,
        data_base64,
        manifest: res.manifest,
    })
}

/// 移动端/跨端友好：通过文件选择器读取 .arecord.zip Base64 并执行 SHA-256 校验与原子恢复
#[tauri::command]
pub fn restore_backup_zip_base64(
    state: State<'_, DbState>,
    data_base64: String,
) -> AppResult<BackupManifest> {
    let payload = data_base64
        .split_once(',')
        .map(|(_, b)| b)
        .unwrap_or(&data_base64)
        .trim();
    if payload.is_empty() || payload.len() > 350 * 1024 * 1024 {
        return Err(AppError::Validation("备份包数据为空或超出 256MB 安全上限".into()));
    }
    let raw = base64::engine::general_purpose::STANDARD
        .decode(payload)
        .map_err(|_| AppError::Validation("无效的 Base64 备份文件数据".into()))?;
    let parent = state.db_path.parent().unwrap_or_else(|| Path::new("."));
    let tmp_zip = parent.join(format!(".import_zip_tmp_{}.zip", uuid::Uuid::new_v4()));
    std::fs::write(&tmp_zip, &raw)?;
    let res = perform_locked_zip_restore(&state, &tmp_zip);
    let _ = std::fs::remove_file(&tmp_zip);
    res
}

#[tauri::command]
pub fn import_full_json(
    state: State<'_, DbState>,
    json_content: String,
) -> AppResult<ImportBackupSummary> {
    let payload: serde_json::Value = serde_json::from_str(&json_content)
        .map_err(|e| AppError::Validation(format!("备份 JSON 解析失败: {e}")))?;

    let categories = payload
        .get("categories")
        .and_then(|v| v.as_array())
        .ok_or_else(|| AppError::Validation("备份文件缺少 categories 数组".into()))?;
    let items = payload
        .get("items")
        .and_then(|v| v.as_array())
        .ok_or_else(|| AppError::Validation("备份文件缺少 items 数组".into()))?;
    let entries = payload
        .get("entries")
        .and_then(|v| v.as_array())
        .ok_or_else(|| AppError::Validation("备份文件缺少 entries 数组".into()))?;

    let mut conn = state
        .conn
        .lock()
        .map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    let now = Utc::now().to_rfc3339();
    let tx = conn.transaction()?;

    tx.execute("DELETE FROM search_fts", [])?;
    tx.execute("DELETE FROM item_links", [])?;
    tx.execute("DELETE FROM entry_media", [])?;
    tx.execute("DELETE FROM entries", [])?;
    tx.execute("DELETE FROM item_tags", [])?;
    tx.execute("DELETE FROM items", [])?;

    for c in categories {
        let id = c.get("id").and_then(|v| v.as_str()).unwrap_or_default().trim();
        let name = c.get("name").and_then(|v| v.as_str()).unwrap_or_default().trim();
        if id.is_empty() || name.is_empty() {
            continue;
        }
        let raw_mode = c.get("recordMode").and_then(|v| v.as_str()).unwrap_or("archive");
        let record_mode = if raw_mode == "log" { "log" } else { "archive" };
        let enable_rating = if c.get("enableRating").and_then(|v| v.as_bool()).unwrap_or(true) { 1 } else { 0 };
        let enable_count = if c.get("enableCount").and_then(|v| v.as_bool()).unwrap_or(true) { 1 } else { 0 };
        let enable_metadata = if c.get("enableMetadata").and_then(|v| v.as_bool()).unwrap_or(true) { 1 } else { 0 };
        let icon = c.get("icon").and_then(|v| v.as_str()).filter(|s| !s.is_empty());
        let default_view = c.get("defaultView").and_then(|v| v.as_str()).filter(|v| *v == "grid" || *v == "list");
        let aspect = c.get("coverAspectRatio").and_then(|v| v.as_str()).filter(|s| !s.is_empty());
        let sort_order = c.get("sortOrder").and_then(|v| v.as_i64());
        let is_hidden = c.get("isHidden").and_then(|v| v.as_bool()).map(|b| if b { 1 } else { 0 });
        tx.execute(
            "INSERT OR REPLACE INTO categories (
                id, name, slug, icon, is_builtin, record_mode, enable_rating, enable_count,
                enable_metadata, default_view, cover_aspect_ratio, sort_order, is_hidden, created_at, updated_at
            ) VALUES (
                ?1, ?2,
                COALESCE((SELECT slug FROM categories WHERE id = ?1), NULL),
                COALESCE(?8, (SELECT icon FROM categories WHERE id = ?1), 'folder'),
                COALESCE((SELECT is_builtin FROM categories WHERE id = ?1), 0),
                ?3, ?4, ?5, ?6,
                COALESCE(?9, (SELECT default_view FROM categories WHERE id = ?1), 'grid'),
                COALESCE(?10, (SELECT cover_aspect_ratio FROM categories WHERE id = ?1), '2:3'),
                COALESCE(?11, (SELECT sort_order FROM categories WHERE id = ?1), 99),
                COALESCE(?12, 0), ?7, ?7
            )",
            rusqlite::params![
                id, name, record_mode, enable_rating, enable_count, enable_metadata, now,
                icon, default_view, aspect, sort_order, is_hidden
            ],
        )?;
    }

    let mut imported_item_ids = Vec::new();
    for it in items {
        let id = it.get("id").and_then(|v| v.as_str()).unwrap_or_default().trim();
        let category_id = it.get("categoryId").and_then(|v| v.as_str()).unwrap_or_default().trim();
        let title = it.get("title").and_then(|v| v.as_str()).unwrap_or_default().trim();
        if id.is_empty() || category_id.is_empty() || title.is_empty() {
            continue;
        }
        let cat_exists: i64 = tx.query_row("SELECT COUNT(1) FROM categories WHERE id = ?1", [category_id], |r| r.get(0))?;
        if cat_exists == 0 {
            continue;
        }
        let original_title = it.get("originalTitle").and_then(|v| v.as_str());
        let raw_status = it.get("status").and_then(|v| v.as_str()).unwrap_or("wishlist");
        let status = if matches!(raw_status, "wishlist" | "in_progress" | "completed" | "on_hold" | "dropped") {
            raw_status
        } else {
            "wishlist"
        };
        let synopsis = it.get("synopsis").and_then(|v| v.as_str());
        let release_date = it.get("releaseDate").and_then(|v| v.as_str());
        let release_year = it.get("releaseYear").and_then(|v| v.as_i64());
        let creators = it
            .get("creators")
            .filter(|v| v.is_array())
            .map(|v| v.to_string())
            .unwrap_or_else(|| "[]".into());
        let cover_url = it.get("coverUrl").and_then(|v| v.as_str()).filter(|u| u.starts_with("https://") || u.starts_with("http://"));
        let provider_id = it.get("providerId").and_then(|v| v.as_str());
        let provider_name = it.get("providerName").and_then(|v| v.as_str());
        let external_id = it.get("externalId").and_then(|v| v.as_str());
        let source_url = it.get("sourceUrl").and_then(|v| v.as_str()).filter(|u| u.starts_with("https://") || u.starts_with("http://"));
        let created_at = it.get("createdAt").and_then(|v| v.as_str()).unwrap_or(&now);
        let sort_key = crate::utils::text::build_sort_key(title);
        let norm_title = crate::utils::text::normalize_title(title);

        tx.execute(
            "INSERT INTO items (
                id, category_id, title, original_title, sort_key, normalized_title, status,
                cover_url, synopsis, release_date, release_year, creators,
                provider_id, provider_name, external_id, source_url,
                created_at, updated_at
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18)",
            rusqlite::params![
                id, category_id, title, original_title, sort_key, norm_title, status,
                cover_url, synopsis, release_date, release_year, creators,
                provider_id, provider_name, external_id, source_url,
                created_at, now
            ],
        )?;
        tx.execute(
            "INSERT INTO search_fts (entity_type, entity_id, item_id, title, body) VALUES ('item', ?1, ?1, ?2, ?3)",
            rusqlite::params![id, title, synopsis.unwrap_or("")],
        )?;
        imported_item_ids.push(id.to_string());
    }

    for en in entries {
        let id = en.get("id").and_then(|v| v.as_str()).unwrap_or_default().trim();
        let item_id = en.get("itemId").and_then(|v| v.as_str()).unwrap_or_default().trim();
        if id.is_empty() || item_id.is_empty() {
            continue;
        }
        let item_exists: i64 = tx.query_row("SELECT COUNT(1) FROM items WHERE id = ?1", [item_id], |r| r.get(0))?;
        if item_exists == 0 {
            continue;
        }
        let raw_type = en.get("entryType").and_then(|v| v.as_str()).unwrap_or("full_round");
        let entry_type = if matches!(raw_type, "full_round" | "progress_note" | "log_entry") {
            raw_type
        } else {
            "full_round"
        };
        let parent_entry_id = en.get("parentEntryId").and_then(|v| v.as_str()).filter(|s| !s.is_empty());
        let round_number = en.get("roundNumber").and_then(|v| v.as_i64()).filter(|n| *n > 0);
        let title = en.get("title").and_then(|v| v.as_str());
        let content_md = en.get("contentMd").and_then(|v| v.as_str()).unwrap_or("");
        let content_plain = crate::utils::text::markdown_to_plain(content_md);
        let rating = en.get("rating").and_then(|v| v.as_f64()).filter(|r| (0.0..=10.0).contains(r));
        let progress_label = en.get("progressLabel").and_then(|v| v.as_str());
        let occurred_on = en.get("occurredOn").and_then(|v| v.as_str()).filter(|s| !s.is_empty()).unwrap_or("2026-01-01");
        let ended_on = en.get("endedOn").and_then(|v| v.as_str()).filter(|s| !s.is_empty());
        let raw_prec = en.get("datePrecision").and_then(|v| v.as_str()).unwrap_or("day");
        let date_precision = if matches!(raw_prec, "day" | "month" | "year") { raw_prec } else { "day" };
        let created_at = en.get("createdAt").and_then(|v| v.as_str()).unwrap_or(&now);

        tx.execute(
            "INSERT INTO entries (
                id, item_id, parent_entry_id, entry_type, round_number, title, content_md, content_plain,
                rating, progress_label, occurred_on, ended_on, date_precision, created_at, updated_at
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)",
            rusqlite::params![
                id, item_id, parent_entry_id, entry_type, round_number, title, content_md, content_plain,
                rating, progress_label, occurred_on, ended_on, date_precision, created_at, now
            ],
        )?;
        tx.execute(
            "INSERT INTO search_fts (entity_type, entity_id, item_id, title, body) VALUES ('entry', ?1, ?2, ?3, ?4)",
            rusqlite::params![id, item_id, title.unwrap_or(""), content_plain],
        )?;
    }

    if let Some(tags) = payload.get("tags").and_then(|v| v.as_array()) {
        for t in tags {
            let tid = t.get("id").and_then(|v| v.as_str()).unwrap_or_default().trim();
            let tname = t.get("name").and_then(|v| v.as_str()).unwrap_or_default().trim();
            if !tid.is_empty() && !tname.is_empty() {
                let token = t.get("colorToken").and_then(|v| v.as_str()).unwrap_or("neutral");
                tx.execute(
                    "INSERT OR IGNORE INTO tags (id, name, color_token, created_at) VALUES (?1, ?2, ?3, ?4)",
                    rusqlite::params![tid, tname, token, now],
                )?;
            }
        }
    }
    if let Some(item_tags) = payload.get("itemTags").and_then(|v| v.as_array()) {
        for it in item_tags {
            let iid = it.get("itemId").and_then(|v| v.as_str()).unwrap_or_default();
            let tid = it.get("tagId").and_then(|v| v.as_str()).unwrap_or_default();
            if !iid.is_empty() && !tid.is_empty() {
                let _ = tx.execute("INSERT OR IGNORE INTO item_tags (item_id, tag_id) VALUES (?1, ?2)", [iid, tid]);
            }
        }
    } else if let Some(tag_map) = payload.get("itemTagMap").and_then(|v| v.as_object()) {
        for (iid, tids_val) in tag_map {
            if let Some(arr) = tids_val.as_array() {
                for tid_v in arr {
                    if let Some(tid) = tid_v.as_str().filter(|s| !s.is_empty()) {
                        let _ = tx.execute("INSERT OR IGNORE INTO item_tags (item_id, tag_id) VALUES (?1, ?2)", [iid.as_str(), tid]);
                    }
                }
            }
        }
    }

    for iid in &imported_item_ids {
        crate::commands::entry::recompute_item_aggregates(&tx, iid, &now)?;
    }
    crate::commands::media::recompute_all_media_ref_counts(&tx)?;

    tx.commit()?;
    Ok(ImportBackupSummary {
        categories_count: categories.len(),
        items_count: items.len(),
        entries_count: entries.len(),
    })
}

#[tauri::command]
pub fn export_full_json(state: State<'_, DbState>) -> AppResult<String> {
    let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    let mut categories = Vec::new();
    let mut stmt = conn.prepare(
        "SELECT id, name, slug, icon, is_builtin, record_mode, enable_rating, enable_count,
                enable_metadata, default_view, cover_aspect_ratio, sort_order, is_hidden
         FROM categories ORDER BY sort_order ASC",
    )?;
    for row in stmt.query_map([], |r| {
        Ok(serde_json::json!({
            "id": r.get::<_, String>(0)?,
            "name": r.get::<_, String>(1)?,
            "slug": r.get::<_, Option<String>>(2)?,
            "icon": r.get::<_, String>(3)?,
            "isBuiltin": r.get::<_, i64>(4)? != 0,
            "recordMode": r.get::<_, String>(5)?,
            "enableRating": r.get::<_, i64>(6)? != 0,
            "enableCount": r.get::<_, i64>(7)? != 0,
            "enableMetadata": r.get::<_, i64>(8)? != 0,
            "defaultView": r.get::<_, String>(9)?,
            "coverAspectRatio": r.get::<_, String>(10)?,
            "sortOrder": r.get::<_, i64>(11)?,
            "isHidden": r.get::<_, i64>(12)? != 0,
        }))
    })? {
        categories.push(row?);
    }

    let mut items = Vec::new();
    let mut istmt = conn.prepare(
        "SELECT id, category_id, title, original_title, status, cover_url, synopsis,
                release_date, release_year, creators, provider_id, provider_name,
                external_id, source_url, completed_count, latest_rating, max_rating,
                avg_rating, last_occurred_on, created_at
         FROM items",
    )?;
    for row in istmt.query_map([], |r| {
        let creators_raw: String = r.get(9)?;
        let creators_val: serde_json::Value =
            serde_json::from_str(&creators_raw).unwrap_or_else(|_| serde_json::json!([]));
        Ok(serde_json::json!({
            "id": r.get::<_, String>(0)?,
            "categoryId": r.get::<_, String>(1)?,
            "title": r.get::<_, String>(2)?,
            "originalTitle": r.get::<_, Option<String>>(3)?,
            "status": r.get::<_, String>(4)?,
            "coverUrl": r.get::<_, Option<String>>(5)?,
            "synopsis": r.get::<_, Option<String>>(6)?,
            "releaseDate": r.get::<_, Option<String>>(7)?,
            "releaseYear": r.get::<_, Option<i64>>(8)?,
            "creators": creators_val,
            "providerId": r.get::<_, Option<String>>(10)?,
            "providerName": r.get::<_, Option<String>>(11)?,
            "externalId": r.get::<_, Option<String>>(12)?,
            "sourceUrl": r.get::<_, Option<String>>(13)?,
            "completedCount": r.get::<_, i64>(14)?,
            "latestRating": r.get::<_, Option<f64>>(15)?,
            "maxRating": r.get::<_, Option<f64>>(16)?,
            "avgRating": r.get::<_, Option<f64>>(17)?,
            "lastOccurredOn": r.get::<_, Option<String>>(18)?,
            "createdAt": r.get::<_, String>(19)?,
        }))
    })? {
        items.push(row?);
    }

    let mut entries = Vec::new();
    let mut estmt = conn.prepare(
        "SELECT id, item_id, parent_entry_id, entry_type, round_number, title, content_md,
                rating, progress_label, occurred_on, ended_on, date_precision, created_at
         FROM entries",
    )?;
    for row in estmt.query_map([], |r| {
        Ok(serde_json::json!({
            "id": r.get::<_, String>(0)?,
            "itemId": r.get::<_, String>(1)?,
            "parentEntryId": r.get::<_, Option<String>>(2)?,
            "entryType": r.get::<_, String>(3)?,
            "roundNumber": r.get::<_, Option<i64>>(4)?,
            "title": r.get::<_, Option<String>>(5)?,
            "contentMd": r.get::<_, String>(6)?,
            "rating": r.get::<_, Option<f64>>(7)?,
            "progressLabel": r.get::<_, Option<String>>(8)?,
            "occurredOn": r.get::<_, String>(9)?,
            "endedOn": r.get::<_, Option<String>>(10)?,
            "datePrecision": r.get::<_, String>(11)?,
            "createdAt": r.get::<_, String>(12)?,
        }))
    })? {
        entries.push(row?);
    }

    let mut tags = Vec::new();
    let mut tstmt = conn.prepare("SELECT id, name, color_token FROM tags")?;
    for row in tstmt.query_map([], |r| {
        Ok(serde_json::json!({
            "id": r.get::<_, String>(0)?,
            "name": r.get::<_, String>(1)?,
            "colorToken": r.get::<_, String>(2)?,
        }))
    })? {
        tags.push(row?);
    }

    let mut item_tags = Vec::new();
    let mut itstmt = conn.prepare("SELECT item_id, tag_id FROM item_tags")?;
    for row in itstmt.query_map([], |r| {
        Ok(serde_json::json!({
            "itemId": r.get::<_, String>(0)?,
            "tagId": r.get::<_, String>(1)?,
        }))
    })? {
        item_tags.push(row?);
    }

    let payload = serde_json::json!({
        "schemaVersion": CURRENT_SCHEMA_VERSION,
        "exportedAt": Utc::now().to_rfc3339(),
        "categories": categories,
        "items": items,
        "entries": entries,
        "tags": tags,
        "itemTags": item_tags,
    });
    Ok(serde_json::to_string_pretty(&payload)?)
}
