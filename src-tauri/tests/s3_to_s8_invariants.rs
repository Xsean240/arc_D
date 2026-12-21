use a_record_lib::commands::backup::{create_backup_zip_db, restore_backup_zip_db};
use a_record_lib::commands::entry::{create_entry_db, update_entry_db};
use a_record_lib::commands::item::{create_item_db, delete_item_db, update_item_db};
use a_record_lib::commands::link::{add_manual_link_db, list_item_links_db};
use a_record_lib::commands::media::{
    cleanup_orphan_media_db, import_image_bytes_db, set_item_cover_db, sync_entry_media_db,
};
use a_record_lib::commands::plugin::{
    builtin_manifests, ensure_builtin_plugins_seeded, extract_images_from_html,
    import_plugin_manifest_db, parse_items_from_json,
};
use a_record_lib::commands::tag_search::{create_tag_db, global_search_db, set_item_tags_db};
use a_record_lib::db::models::{CreateEntryInput, CreateItemInput, UpdateEntryInput, UpdateItemInput};
use a_record_lib::db::run_migrations;
use image::{ImageBuffer, ImageFormat, Rgba};
use rusqlite::Connection;
use std::io::Cursor;

fn setup_memory_db() -> Connection {
    let conn = Connection::open_in_memory().expect("open memory sqlite");
    conn.pragma_update(None, "foreign_keys", "ON").unwrap();
    run_migrations(&conn).expect("run init migrations");
    conn
}

fn make_sample_png(r: u8, g: u8, b: u8) -> Vec<u8> {
    let img: ImageBuffer<Rgba<u8>, Vec<u8>> =
        ImageBuffer::from_pixel(32, 32, Rgba([r, g, b, 255]));
    let mut buf = Cursor::new(Vec::new());
    img.write_to(&mut buf, ImageFormat::Png).unwrap();
    buf.into_inner()
}

fn blank_item(category_id: &str, title: &str) -> CreateItemInput {
    CreateItemInput {
        category_id: category_id.into(),
        title: title.into(),
        original_title: None,
        status: Some("completed".into()),
        cover_asset_id: None,
        cover_url: None,
        synopsis: None,
        release_date: None,
        release_year: None,
        creators: None,
        extra_metadata: None,
        provider_id: None,
        provider_name: None,
        external_id: None,
        source_url: None,
    }
}

#[test]
fn test_s3_media_dedup_refcount_and_orphan_cleanup() {
    let mut conn = setup_memory_db();
    let tmp = std::env::temp_dir().join(format!("arecord_s3_{}", uuid::Uuid::new_v4()));
    let media_dir = tmp.join("media");

    let png = make_sample_png(76, 99, 210);
    let a1 = import_image_bytes_db(&mut conn, &media_dir, &png, "lossless").unwrap();
    let a2 = import_image_bytes_db(&mut conn, &media_dir, &png, "lossless").unwrap();
    assert_eq!(a1.id, a2.id);

    let item = create_item_db(&mut conn, blank_item("cat-movie", "封面对接测试")).unwrap();
    set_item_cover_db(&mut conn, &item.id, Some(&a1.id)).unwrap();
    assert_eq!(cleanup_orphan_media_db(&mut conn, &media_dir).unwrap().removed_count, 0);

    set_item_cover_db(&mut conn, &item.id, None).unwrap();
    assert_eq!(cleanup_orphan_media_db(&mut conn, &media_dir).unwrap().removed_count, 1);

    let _ = std::fs::remove_dir_all(&tmp);
}

#[test]
fn test_s4_chinese_search_short_and_trigram_and_tags() {
    let mut conn = setup_memory_db();
    let mut input = blank_item("cat-book", "三体：地球往事");
    input.synopsis = Some("硬核科幻与黑暗森林法则".into());
    input.creators = Some(serde_json::json!([{
        "role": "作者",
        "name": "刘慈欣"
    }]));
    input.release_year = Some(2008);
    let item = create_item_db(&mut conn, input).unwrap();

    let tag = create_tag_db(&conn, "科幻", Some("blue")).unwrap();
    set_item_tags_db(&mut conn, &item.id, &[tag.id.clone()]).unwrap();

    // 支持标签、创作者（作者/导演/制作方）、标题与拼音检索
    assert_eq!(global_search_db(&conn, "科幻", 20).unwrap()[0].item_id, item.id);
    assert_eq!(global_search_db(&conn, "刘慈欣", 20).unwrap()[0].item_id, item.id);
    assert_eq!(global_search_db(&conn, "三体 刘慈欣", 20).unwrap()[0].item_id, item.id);
    assert_eq!(global_search_db(&conn, "santi", 20).unwrap()[0].item_id, item.id);
    // 不再匹配宽泛简介，避免检索噪音
    assert!(global_search_db(&conn, "黑暗森林", 20).unwrap().is_empty());
}

#[test]
fn test_s5_bidirectional_inline_and_manual_link_isolation() {
    let mut conn = setup_memory_db();
    let anime = create_item_db(&mut conn, blank_item("cat-anime", "钢之炼金术师")).unwrap();
    let manga = create_item_db(&mut conn, blank_item("cat-comic", "钢之炼金术师 原作漫画")).unwrap();

    add_manual_link_db(&conn, &anime.id, &manga.id).unwrap();
    let entry = create_entry_db(
        &mut conn,
        CreateEntryInput {
            item_id: anime.id.clone(),
            parent_entry_id: None,
            entry_type: "full_round".into(),
            title: None,
            content_md: format!("对照原作 [[arecord:{}|钢之炼金术师 原作漫画]] 非常还原", manga.id),
            rating: Some(9.5),
            progress_label: None,
            occurred_on: "2026-12-12".into(),
            ended_on: Some("2026-12-12".into()),
            date_precision: Some("day".into()),
        },
    )
    .unwrap();

    assert_eq!(list_item_links_db(&conn, &manga.id).unwrap().len(), 2);

    update_entry_db(
        &mut conn,
        UpdateEntryInput {
            id: entry.id.clone(),
            parent_entry_id: None,
            entry_type: "full_round".into(),
            title: None,
            content_md: "去掉了正文内引用".into(),
            rating: Some(9.5),
            progress_label: None,
            occurred_on: "2026-12-12".into(),
            ended_on: Some("2026-12-12".into()),
            date_precision: "day".into(),
        },
    )
    .unwrap();

    let after_edit = list_item_links_db(&conn, &manga.id).unwrap();
    assert_eq!(after_edit.len(), 1);
    assert_eq!(after_edit[0].link_source, "manual");

    delete_item_db(&mut conn, &manga.id).unwrap();
    assert!(list_item_links_db(&conn, &anime.id).unwrap().is_empty());
}

#[test]
fn test_s6_declarative_plugins_and_source_traceability() {
    let conn = setup_memory_db();
    ensure_builtin_plugins_seeded(&conn).unwrap();
    let manifests = builtin_manifests();
    assert_eq!(manifests.len(), 15);

    // 1. 测试 NeoDB 解析（含直接 sourceUrl 与 coverUrl）
    let neodb = manifests.iter().find(|m| m.id == "builtin.neodb").unwrap();
    let neodb_json = serde_json::json!({
        "data": [{
            "uuid": "1tinbILMzwlY1GWoo89qfL",
            "display_title": "千与千寻",
            "orig_title": "千と千尋の神隠し",
            "id": "https://neodb.social/movie/1tinbILMzwlY1GWoo89qfL",
            "cover_image_url": "https://neodb.social/m/movie/2021/09/144ed58222-783e-4bf5-9563-399c6f0c2b3d.jpg",
            "brief": "少女千寻 &amp; 汤屋奇遇"
        }]
    });
    let neodb_items = parse_items_from_json(
        &neodb.id,
        &neodb.name,
        &neodb.allowed_domains,
        &neodb.endpoints.search,
        &neodb_json,
    );
    assert_eq!(neodb_items.len(), 1);
    assert_eq!(neodb_items[0].title, "千与千寻");
    assert_eq!(
        neodb_items[0].source_url.as_deref(),
        Some("https://neodb.social/movie/1tinbILMzwlY1GWoo89qfL")
    );
    assert!(neodb_items[0].cover_url.is_some());

    // 2. 测试 Open Library（数组下标作者 + coverUrlTemplate + sourceUrlTemplate）
    let ol = manifests.iter().find(|m| m.id == "builtin.openlibrary").unwrap();
    let ol_json = serde_json::json!({
        "docs": [{
            "key": "/works/OL893414W",
            "title": "Dune",
            "author_name": ["Frank Herbert"],
            "first_publish_year": 1965,
            "cover_i": 11481354
        }]
    });
    let ol_items = parse_items_from_json(
        &ol.id,
        &ol.name,
        &ol.allowed_domains,
        &ol.endpoints.search,
        &ol_json,
    );
    assert_eq!(ol_items[0].creator.as_deref(), Some("Frank Herbert"));
    assert_eq!(
        ol_items[0].cover_url.as_deref(),
        Some("https://covers.openlibrary.org/b/id/11481354-L.jpg")
    );
    assert_eq!(
        ol_items[0].source_url.as_deref(),
        Some("https://openlibrary.org/works/OL893414W")
    );

    // 3. 测试 TVMaze（HTML 标签清洗）
    let tvmaze = manifests.iter().find(|m| m.id == "builtin.tvmaze").unwrap();
    let tvmaze_json = serde_json::json!([{
        "show": {
            "id": 169,
            "name": "Breaking Bad",
            "url": "https://www.tvmaze.com/shows/169/breaking-bad",
            "premiered": "2008-01-20",
            "summary": "<p>A chemistry teacher turns to crime.</p>",
            "image": { "medium": "https://static.tvmaze.com/uploads/images/medium_portrait/501/1253519.jpg" }
        }
    }]);
    let tv_items = parse_items_from_json(
        &tvmaze.id,
        &tvmaze.name,
        &tvmaze.allowed_domains,
        &tvmaze.endpoints.search,
        &tvmaze_json,
    );
    assert_eq!(tv_items[0].synopsis.as_deref(), Some("A chemistry teacher turns to crime."));
    assert_eq!(tv_items[0].release_year, Some(2008));

    // 4. 测试 MangaDex 条件数组提取封面（$.relationships[type=cover_art].attributes.fileName）
    let md = manifests.iter().find(|m| m.id == "builtin.mangadex").unwrap();
    let md_json = serde_json::json!({
        "data": [{
            "id": "801513ba-a712-498c-8f57-cae55b38cc92",
            "attributes": {
                "title": { "en": "Berserk" },
                "year": 1989
            },
            "relationships": [
                { "type": "author", "id": "a1" },
                { "type": "cover_art", "attributes": { "fileName": "cover.jpg" } }
            ]
        }]
    });
    let md_items = parse_items_from_json(&md.id, &md.name, &md.allowed_domains, &md.endpoints.search, &md_json);
    assert_eq!(
        md_items[0].cover_url.as_deref(),
        Some("https://uploads.mangadex.org/covers/801513ba-a712-498c-8f57-cae55b38cc92/cover.jpg.512.jpg")
    );

    // 5. 测试 OpenLibrary 无 cover_i 时自动走 coverFallbacks（cover_edition_key）
    let ol_fb_json = serde_json::json!({
        "docs": [{
            "key": "/works/OL1W",
            "title": "Fallback Book",
            "cover_edition_key": "OL999M"
        }]
    });
    let ol_fb = parse_items_from_json(&ol.id, &ol.name, &ol.allowed_domains, &ol.endpoints.search, &ol_fb_json);
    assert_eq!(
        ol_fb[0].cover_url.as_deref(),
        Some("https://covers.openlibrary.org/b/olid/OL999M-L.jpg")
    );

    // 6. 测试通用原页图片提取规则（og:image 优先 + 过滤 logo/svg + 偏好 poster）
    let base = url::Url::parse("https://example.com/item/1").unwrap();
    let html = r#"
        <html><head>
            <meta property="og:image" content="https://cdn.example.com/poster_main.jpg" />
        </head><body>
            <img src="/assets/site-logo.png" width="32" />
            <img src="/uploads/cover_alt.jpg" width="400" />
        </body></html>
    "#;
    let extracted = extract_images_from_html(&base, html, &[], &[]);
    assert_eq!(extracted.cover_url.as_deref(), Some("https://cdn.example.com/poster_main.jpg"));
    assert_eq!(extracted.matched_rule.as_deref(), Some("meta:og:image"));
    assert_eq!(extracted.candidates.len(), 2); // site-logo.png 已被规则过滤
}

#[test]
fn test_s8_atomic_backup_and_restore() {
    let tmp = std::env::temp_dir().join(format!("arecord_s8_{}", uuid::Uuid::new_v4()));
    let db_path = tmp.join("arecord.sqlite3");
    let media_dir = tmp.join("media");
    std::fs::create_dir_all(&media_dir).unwrap();

    let mut conn = Connection::open(&db_path).unwrap();
    conn.pragma_update(None, "foreign_keys", "ON").unwrap();
    run_migrations(&conn).unwrap();

    let created = create_item_db(&mut conn, blank_item("cat-movie", "备份恢复验证片")).unwrap();

    let zip_path = tmp.join("test.arecord.zip");
    let backup = create_backup_zip_db(&conn, &media_dir, &zip_path).unwrap();
    assert!(zip_path.exists());
    assert_eq!(backup.manifest.schema_version, a_record_lib::db::CURRENT_SCHEMA_VERSION);
    drop(conn);

    let restored_dir = tmp.join("restored");
    std::fs::create_dir_all(&restored_dir).unwrap();
    let restored_db = restored_dir.join("arecord.sqlite3");
    let restored_media = restored_dir.join("media");
    let manifest = restore_backup_zip_db(&zip_path, &restored_db, &restored_media).unwrap();
    assert_eq!(manifest.db_sha256, backup.manifest.db_sha256);

    let check_conn = Connection::open(&restored_db).unwrap();
    let count: i64 = check_conn
        .query_row(
            "SELECT COUNT(1) FROM items WHERE id = ?1",
            rusqlite::params![created.id],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(count, 1);

    let _ = std::fs::remove_dir_all(&tmp);
}

#[test]
fn test_s9_security_and_refcount_hardening() {
    let mut conn = setup_memory_db();
    let tmp = std::env::temp_dir().join(format!("arecord_s9_{}", uuid::Uuid::new_v4()));
    let media_dir = tmp.join("media");

    // 1. 插件安全护栏：禁止伪造 builtin. 前缀与禁止敏感请求头（Cookie / Host）
    let spoof_manifest = r#"{
        "id": "builtin.spoof",
        "name": "Spoof",
        "version": "1.0.0",
        "supportedCategories": ["movie"],
        "allowedDomains": ["api.example.com"],
        "endpoints": { "search": { "method": "GET", "url": "https://api.example.com/s?q={{query}}" } }
    }"#;
    assert!(import_plugin_manifest_db(&conn, spoof_manifest).is_err());

    let cookie_manifest = r#"{
        "id": "custom.cookie.test",
        "name": "CookieHeader",
        "version": "1.0.0",
        "supportedCategories": ["movie"],
        "allowedDomains": ["api.example.com"],
        "headers": { "Cookie": "session=steal" },
        "endpoints": { "search": { "method": "GET", "url": "https://api.example.com/s?q={{query}}" } }
    }"#;
    assert!(import_plugin_manifest_db(&conn, cookie_manifest).is_err());

    // 2. 媒体引用计数校准：同一记录重复内嵌去重 + 删除条目后级联回收零泄漏
    let png = make_sample_png(18, 160, 140);
    let asset = import_image_bytes_db(&mut conn, &media_dir, &png, "lossless").unwrap();

    let mut input = blank_item("cat-movie", "安全与引用校准");
    input.cover_url = Some("https://cdn.example.com/cover.jpg".into());
    let item = create_item_db(&mut conn, input).unwrap();

    // 验证清空外部封面链接生效
    let cleared = update_item_db(
        &mut conn,
        UpdateItemInput {
            id: item.id.clone(),
            title: item.title.clone(),
            original_title: None,
            status: "completed".into(),
            cover_url: None,
            synopsis: None,
            release_date: None,
            release_year: None,
            creators: None,
            extra_metadata: None,
            provider_name: None,
            source_url: None,
        },
    )
    .unwrap();
    assert!(cleared.cover_url.is_none());

    let entry = create_entry_db(
        &mut conn,
        CreateEntryInput {
            item_id: item.id.clone(),
            parent_entry_id: None,
            entry_type: "progress_note".into(),
            title: None,
            content_md: "重复引用同一图片".into(),
            rating: None,
            progress_label: None,
            occurred_on: "2026-12-20".into(),
            ended_on: None,
            date_precision: Some("day".into()),
        },
    )
    .unwrap();

    sync_entry_media_db(&mut conn, &entry.id, &[asset.id.clone(), asset.id.clone()]).unwrap();
    let rc: i64 = conn
        .query_row("SELECT ref_count FROM media_assets WHERE id = ?1", [&asset.id], |r| r.get(0))
        .unwrap();
    assert_eq!(rc, 1);

    delete_item_db(&mut conn, &item.id).unwrap();
    let rc_after_del: i64 = conn
        .query_row("SELECT ref_count FROM media_assets WHERE id = ?1", [&asset.id], |r| r.get(0))
        .unwrap();
    assert_eq!(rc_after_del, 0);
    assert_eq!(cleanup_orphan_media_db(&mut conn, &media_dir).unwrap().removed_count, 1);

    let _ = std::fs::remove_dir_all(&tmp);
}
