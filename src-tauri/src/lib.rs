pub mod commands;
pub mod db;
pub mod error;
pub mod utils;

use db::DbState;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .expect("failed to resolve app data directory");
            let db_state =
                DbState::init(&app_data_dir).expect("failed to initialize SQLite database");
            app.manage(db_state);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::category::list_categories,
            commands::category::create_category,
            commands::category::update_category,
            commands::tag_search::delete_category,
            commands::item::get_item,
            commands::item::check_duplicate_items,
            commands::item::list_items,
            commands::item::create_item,
            commands::item::update_item,
            commands::item::update_item_status,
            commands::item::delete_item,
            commands::entry::list_entries,
            commands::entry::create_entry,
            commands::entry::update_entry,
            commands::entry::delete_entry,
            commands::entry::create_log_record,
            commands::media::import_image_base64,
            commands::media::set_item_cover,
            commands::media::sync_entry_media,
            commands::media::list_entry_media,
            commands::media::get_media_asset,
            commands::media::cleanup_orphan_media,
            commands::tag_search::list_tags,
            commands::tag_search::create_tag,
            commands::tag_search::delete_tag,
            commands::tag_search::list_item_tags,
            commands::tag_search::set_item_tags,
            commands::tag_search::global_search,
            commands::link::list_item_links,
            commands::link::add_manual_link,
            commands::link::remove_manual_link,
            commands::link::list_all_item_summaries,
            commands::plugin::list_plugins,
            commands::plugin::toggle_plugin,
            commands::plugin::import_plugin_manifest,
            commands::plugin::search_metadata_plugins,
            commands::plugin::extract_cover_from_page,
            commands::review::get_calendar_records,
            commands::review::get_random_rediscovery,
            commands::review::get_monthly_report,
            commands::review::get_activity_heatmap,
            commands::review::get_recent_cover_wall,
            commands::backup::get_backup_dir,
            commands::backup::create_local_backup,
            commands::backup::restore_local_backup,
            commands::backup::export_backup_zip_base64,
            commands::backup::restore_backup_zip_base64,
            commands::backup::import_full_json,
            commands::backup::export_full_json,
        ])
        .run(tauri::generate_context!())
        .expect("error while running A Record");
}
