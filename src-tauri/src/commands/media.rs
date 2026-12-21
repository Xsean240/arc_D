use crate::db::DbState;
use crate::error::{AppError, AppResult};
use base64::Engine;
use chrono::Utc;
use image::imageops::FilterType;
use image::{DynamicImage, GenericImageView, ImageFormat};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::io::Cursor;
use std::path::Path;
use tauri::State;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaAsset {
    pub id: String,
    pub sha256: String,
    pub mime_type: String,
    pub compression_mode: String,
    pub file_path: String,
    pub thumb_path: String,
    pub width: Option<i64>,
    pub height: Option<i64>,
    pub size_bytes: i64,
    pub ref_count: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OrphanCleanupResult {
    pub removed_count: i64,
    pub freed_bytes: i64,
}

fn row_to_asset(row: &rusqlite::Row<'_>) -> rusqlite::Result<MediaAsset> {
    Ok(MediaAsset {
        id: row.get(0)?,
        sha256: row.get(1)?,
        mime_type: row.get(2)?,
        compression_mode: row.get(3)?,
        file_path: row.get(4)?,
        thumb_path: row.get(5)?,
        width: row.get(6)?,
        height: row.get(7)?,
        size_bytes: row.get(8)?,
        ref_count: row.get(9)?,
        created_at: row.get(10)?,
    })
}

fn encode_jpeg(img: &DynamicImage, quality: u8) -> AppResult<Vec<u8>> {
    let mut buf = Cursor::new(Vec::new());
    let rgb = img.to_rgb8();
    let mut enc = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut buf, quality);
    enc.encode_image(&rgb)
        .map_err(|e| AppError::Validation(format!("JPEG 编码失败: {e}")))?;
    Ok(buf.into_inner())
}

fn encode_png(img: &DynamicImage) -> AppResult<Vec<u8>> {
    let mut buf = Cursor::new(Vec::new());
    img.write_to(&mut buf, ImageFormat::Png)
        .map_err(|e| AppError::Validation(format!("PNG 编码失败: {e}")))?;
    Ok(buf.into_inner())
}

pub fn import_image_bytes_db(
    conn: &mut Connection,
    media_dir: &Path,
    raw_bytes: &[u8],
    compression_mode: &str,
) -> AppResult<MediaAsset> {
    if compression_mode != "lossless" && compression_mode != "balanced" {
        return Err(AppError::Validation("压缩模式必须为 lossless 或 balanced".into()));
    }
    if raw_bytes.is_empty() || raw_bytes.len() > 25 * 1024 * 1024 {
        return Err(AppError::Validation("图片大小必须在 1B 到 25MB 之间".into()));
    }

    // 校验魔数并解码，防止伪造非图片文件
    let detected_fmt = image::guess_format(raw_bytes)
        .map_err(|_| AppError::Validation("不支持或损坏的图片格式".into()))?;
    let decoded = image::load_from_memory(raw_bytes)
        .map_err(|e| AppError::Validation(format!("图片解码失败: {e}")))?;

    let (orig_w, orig_h) = decoded.dimensions();
    let has_alpha = decoded.color().has_alpha();

    let (final_bytes, final_ext, final_mime, final_w, final_h) = if compression_mode == "balanced" {
        let resized = if orig_w > 1920 || orig_h > 1920 {
            decoded.resize(1920, 1920, FilterType::Triangle)
        } else {
            decoded.clone()
        };
        let (rw, rh) = resized.dimensions();
        if has_alpha {
            (encode_png(&resized)?, "png", "image/png", rw, rh)
        } else {
            (encode_jpeg(&resized, 84)?, "jpg", "image/jpeg", rw, rh)
        }
    } else {
        let (ext, mime) = match detected_fmt {
            ImageFormat::Png => ("png", "image/png"),
            ImageFormat::Jpeg => ("jpg", "image/jpeg"),
            ImageFormat::WebP => ("webp", "image/webp"),
            ImageFormat::Gif => ("gif", "image/gif"),
            _ => ("png", "image/png"),
        };
        (raw_bytes.to_vec(), ext, mime, orig_w, orig_h)
    };

    let mut hasher = Sha256::new();
    hasher.update(&final_bytes);
    let sha256 = hex::encode(hasher.finalize());

    // 哈希去重：已有相同内容则直接复用
    if let Ok(existing) = conn.query_row(
        "SELECT id, sha256, mime_type, compression_mode, file_path, thumb_path,
                width, height, size_bytes, ref_count, created_at
         FROM media_assets WHERE sha256 = ?1",
        params![sha256],
        row_to_asset,
    ) {
        return Ok(existing);
    }

    // 生成缩略图（最大边 420px）
    let thumb_img = decoded.resize(420, 420, FilterType::Triangle);
    let (thumb_bytes, thumb_ext) = if has_alpha {
        (encode_png(&thumb_img)?, "png")
    } else {
        (encode_jpeg(&thumb_img, 78)?, "jpg")
    };

    let rel_orig = format!("originals/{sha256}.{final_ext}");
    let rel_thumb = format!("thumbs/{sha256}.{thumb_ext}");

    std::fs::create_dir_all(media_dir.join("originals"))?;
    std::fs::create_dir_all(media_dir.join("thumbs"))?;
    std::fs::write(media_dir.join(&rel_orig), &final_bytes)?;
    std::fs::write(media_dir.join(&rel_thumb), &thumb_bytes)?;

    let id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    let size_bytes = final_bytes.len() as i64;

    conn.execute(
        "INSERT INTO media_assets (
            id, sha256, mime_type, compression_mode, file_path, thumb_path,
            width, height, size_bytes, ref_count, created_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 0, ?10)",
        params![
            id,
            sha256,
            final_mime,
            compression_mode,
            rel_orig,
            rel_thumb,
            final_w as i64,
            final_h as i64,
            size_bytes,
            now
        ],
    )?;

    let asset = conn.query_row(
        "SELECT id, sha256, mime_type, compression_mode, file_path, thumb_path,
                width, height, size_bytes, ref_count, created_at
         FROM media_assets WHERE id = ?1",
        params![id],
        row_to_asset,
    )?;
    Ok(asset)
}

pub fn set_item_cover_db(
    conn: &mut Connection,
    item_id: &str,
    new_asset_id: Option<&str>,
) -> AppResult<()> {
    let tx = conn.transaction()?;
    let old_asset_id: Option<String> = tx
        .query_row(
            "SELECT cover_asset_id FROM items WHERE id = ?1",
            params![item_id],
            |r| r.get(0),
        )
        .map_err(|_| AppError::NotFound("条目不存在".into()))?;

    if old_asset_id.as_deref() == new_asset_id {
        return Ok(());
    }

    if let Some(old_id) = old_asset_id {
        tx.execute(
            "UPDATE media_assets SET ref_count = MAX(0, ref_count - 1) WHERE id = ?1",
            params![old_id],
        )?;
    }

    if let Some(new_id) = new_asset_id {
        let updated = tx.execute(
            "UPDATE media_assets SET ref_count = ref_count + 1 WHERE id = ?1",
            params![new_id],
        )?;
        if updated == 0 {
            return Err(AppError::NotFound("媒体资源不存在".into()));
        }
    }

    let now = Utc::now().to_rfc3339();
    tx.execute(
        "UPDATE items SET cover_asset_id = ?1, updated_at = ?2 WHERE id = ?3",
        params![new_asset_id, now, item_id],
    )?;

    tx.commit()?;
    Ok(())
}

fn resolve_asset_for_ipc(mut asset: MediaAsset, media_dir: &Path) -> MediaAsset {
    let orig = Path::new(&asset.file_path);
    if orig.is_relative() {
        asset.file_path = media_dir.join(orig).to_string_lossy().to_string();
    }
    let thumb = Path::new(&asset.thumb_path);
    if thumb.is_relative() {
        asset.thumb_path = media_dir.join(thumb).to_string_lossy().to_string();
    }
    asset
}

/// 精确校准所有媒体资源的实时引用计数（条目封面 + 记录内嵌图片），防止级联删除或导入导致计数漂移
pub fn recompute_all_media_ref_counts(tx: &Connection) -> AppResult<()> {
    tx.execute(
        "UPDATE media_assets
         SET ref_count =
           (SELECT COUNT(1) FROM items WHERE cover_asset_id = media_assets.id) +
           (SELECT COUNT(1) FROM entry_media WHERE asset_id = media_assets.id)",
        [],
    )?;
    Ok(())
}

pub fn sync_entry_media_db(
    conn: &mut Connection,
    entry_id: &str,
    asset_ids: &[String],
) -> AppResult<()> {
    let tx = conn.transaction()?;
    tx.execute("DELETE FROM entry_media WHERE entry_id = ?1", params![entry_id])?;

    let mut seen = std::collections::HashSet::new();
    let mut sort_idx = 0i64;
    for aid in asset_ids {
        let trimmed = aid.trim();
        if trimmed.is_empty() || !seen.insert(trimmed.to_string()) {
            continue;
        }
        let exists: i64 = tx.query_row(
            "SELECT COUNT(1) FROM media_assets WHERE id = ?1",
            params![trimmed],
            |r| r.get(0),
        )?;
        if exists > 0 {
            tx.execute(
                "INSERT OR IGNORE INTO entry_media (entry_id, asset_id, sort_order) VALUES (?1, ?2, ?3)",
                params![entry_id, trimmed, sort_idx],
            )?;
            sort_idx += 1;
        }
    }

    recompute_all_media_ref_counts(&tx)?;
    tx.commit()?;
    Ok(())
}

pub fn cleanup_orphan_media_db(
    conn: &mut Connection,
    media_dir: &Path,
) -> AppResult<OrphanCleanupResult> {
    let tx = conn.transaction()?;
    recompute_all_media_ref_counts(&tx)?;
    let mut stmt = tx.prepare(
        "SELECT id, file_path, thumb_path, size_bytes FROM media_assets WHERE ref_count = 0",
    )?;
    let orphans: Vec<(String, String, String, i64)> = stmt
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    drop(stmt);

    let mut removed_count = 0i64;
    let mut freed_bytes = 0i64;

    for (id, orig, thumb, size) in orphans {
        let _ = std::fs::remove_file(media_dir.join(&orig));
        let _ = std::fs::remove_file(media_dir.join(&thumb));
        tx.execute("DELETE FROM media_assets WHERE id = ?1", params![id])?;
        removed_count += 1;
        freed_bytes += size;
    }

    tx.commit()?;
    Ok(OrphanCleanupResult {
        removed_count,
        freed_bytes,
    })
}

#[tauri::command]
pub fn import_image_base64(
    state: State<'_, DbState>,
    data_base64: String,
    compression_mode: String,
) -> AppResult<MediaAsset> {
    let payload = data_base64
        .split_once(',')
        .map(|(_, b)| b)
        .unwrap_or(&data_base64);
    let raw = base64::engine::general_purpose::STANDARD
        .decode(payload.trim())
        .map_err(|_| AppError::Validation("无效的 Base64 图片数据".into()))?;
    let mut conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    let asset = import_image_bytes_db(&mut conn, &state.media_dir, &raw, &compression_mode)?;
    Ok(resolve_asset_for_ipc(asset, &state.media_dir))
}

#[tauri::command]
pub fn set_item_cover(
    state: State<'_, DbState>,
    item_id: String,
    asset_id: Option<String>,
) -> AppResult<()> {
    let mut conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    set_item_cover_db(&mut conn, &item_id, asset_id.as_deref())
}

#[tauri::command]
pub fn sync_entry_media(
    state: State<'_, DbState>,
    entry_id: String,
    asset_ids: Vec<String>,
) -> AppResult<()> {
    let mut conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    sync_entry_media_db(&mut conn, &entry_id, &asset_ids)
}

#[tauri::command]
pub fn list_entry_media(state: State<'_, DbState>, entry_id: String) -> AppResult<Vec<MediaAsset>> {
    let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    let mut stmt = conn.prepare(
        "SELECT m.id, m.sha256, m.mime_type, m.compression_mode, m.file_path, m.thumb_path,
                m.width, m.height, m.size_bytes, m.ref_count, m.created_at
         FROM entry_media em
         JOIN media_assets m ON m.id = em.asset_id
         WHERE em.entry_id = ?1
         ORDER BY em.sort_order ASC",
    )?;
    let rows = stmt.query_map(params![entry_id], row_to_asset)?;
    let mut out = Vec::new();
    for row in rows {
        out.push(resolve_asset_for_ipc(row?, &state.media_dir));
    }
    Ok(out)
}

#[tauri::command]
pub fn get_media_asset(state: State<'_, DbState>, asset_id: String) -> AppResult<MediaAsset> {
    let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    let asset = conn
        .query_row(
            "SELECT id, sha256, mime_type, compression_mode, file_path, thumb_path,
                    width, height, size_bytes, ref_count, created_at
             FROM media_assets WHERE id = ?1",
            params![asset_id],
            row_to_asset,
        )
        .map_err(|_| AppError::NotFound("媒体资源不存在".into()))?;
    Ok(resolve_asset_for_ipc(asset, &state.media_dir))
}

#[tauri::command]
pub fn cleanup_orphan_media(state: State<'_, DbState>) -> AppResult<OrphanCleanupResult> {
    let mut conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    cleanup_orphan_media_db(&mut conn, &state.media_dir)
}
