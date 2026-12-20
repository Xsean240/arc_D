use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Category {
    pub id: String,
    pub name: String,
    pub slug: Option<String>,
    pub icon: String,
    pub is_builtin: bool,
    pub record_mode: String, // "archive" | "log"
    pub enable_rating: bool,
    pub enable_count: bool,
    pub enable_metadata: bool,
    pub default_view: String, // "grid" | "list"
    pub cover_aspect_ratio: String,
    pub sort_order: i64,
    pub is_hidden: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateCategoryInput {
    pub name: String,
    pub icon: Option<String>,
    pub record_mode: String,
    pub enable_rating: bool,
    pub enable_count: bool,
    pub enable_metadata: bool,
    pub default_view: Option<String>,
    pub cover_aspect_ratio: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCategoryInput {
    pub id: String,
    pub name: Option<String>,
    pub icon: Option<String>,
    pub record_mode: Option<String>,
    pub enable_rating: Option<bool>,
    pub enable_count: Option<bool>,
    pub enable_metadata: Option<bool>,
    pub default_view: Option<String>,
    pub cover_aspect_ratio: Option<String>,
    pub is_hidden: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    pub id: String,
    pub category_id: String,
    pub title: String,
    pub original_title: Option<String>,
    pub sort_key: String,
    pub status: String,
    pub cover_asset_id: Option<String>,
    pub cover_url: Option<String>,
    pub synopsis: Option<String>,
    pub release_date: Option<String>,
    pub release_year: Option<i64>,
    pub creators: serde_json::Value,
    pub extra_metadata: serde_json::Value,
    pub provider_id: Option<String>,
    pub provider_name: Option<String>,
    pub external_id: Option<String>,
    pub source_url: Option<String>,
    pub completed_count: i64,
    pub latest_rating: Option<f64>,
    pub max_rating: Option<f64>,
    pub avg_rating: Option<f64>,
    pub last_occurred_on: Option<String>,
    #[serde(default)]
    pub tag_ids: Vec<String>,
    #[serde(default)]
    pub has_ongoing_round: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateItemInput {
    pub category_id: String,
    pub title: String,
    pub original_title: Option<String>,
    pub status: Option<String>,
    pub cover_asset_id: Option<String>,
    pub cover_url: Option<String>,
    pub synopsis: Option<String>,
    pub release_date: Option<String>,
    pub release_year: Option<i64>,
    pub creators: Option<serde_json::Value>,
    pub extra_metadata: Option<serde_json::Value>,
    pub provider_id: Option<String>,
    pub provider_name: Option<String>,
    pub external_id: Option<String>,
    pub source_url: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateItemInput {
    pub id: String,
    pub title: String,
    pub original_title: Option<String>,
    pub status: String,
    pub cover_url: Option<String>,
    pub synopsis: Option<String>,
    pub release_date: Option<String>,
    pub release_year: Option<i64>,
    pub creators: Option<serde_json::Value>,
    pub extra_metadata: Option<serde_json::Value>,
    pub provider_name: Option<String>,
    pub source_url: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateLogRecordInput {
    pub category_id: String,
    pub title: String,
    pub content_md: String,
    pub rating: Option<f64>,
    pub occurred_on: String,
    pub date_precision: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LogRecordResult {
    pub item: Item,
    pub entry: Entry,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemQuery {
    pub category_id: String,
    pub status: Option<String>,
    pub tag_id: Option<String>,
    pub sort_by: Option<String>, // "time" | "alpha" | "count" | "rating"
    pub rating_metric: Option<String>, // "latest" | "max" | "avg"
    pub sort_dir: Option<String>, // "asc" | "desc"
    pub limit: Option<i64>,
    pub offset: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DedupCandidate {
    pub item_id: String,
    pub title: String,
    pub release_year: Option<i64>,
    pub completed_count: i64,
    pub match_reason: String, // "external_id" | "title_year"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub id: String,
    pub item_id: String,
    pub parent_entry_id: Option<String>,
    pub entry_type: String, // "full_round" | "progress_note" | "log_entry"
    pub round_number: Option<i64>,
    pub title: Option<String>,
    pub content_md: String,
    pub content_plain: String,
    pub rating: Option<f64>,
    pub progress_label: Option<String>,
    pub occurred_on: String,
    pub ended_on: Option<String>,
    pub date_precision: String, // "day" | "month" | "year"
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateEntryInput {
    pub item_id: String,
    #[serde(default)]
    pub parent_entry_id: Option<String>,
    pub entry_type: String,
    pub title: Option<String>,
    pub content_md: String,
    pub rating: Option<f64>,
    pub progress_label: Option<String>,
    pub occurred_on: String,
    #[serde(default)]
    pub ended_on: Option<String>,
    pub date_precision: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateEntryInput {
    pub id: String,
    #[serde(default)]
    pub parent_entry_id: Option<String>,
    pub entry_type: String,
    pub title: Option<String>,
    pub content_md: String,
    pub rating: Option<f64>,
    pub progress_label: Option<String>,
    pub occurred_on: String,
    #[serde(default)]
    pub ended_on: Option<String>,
    pub date_precision: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CalendarRecord {
    pub entry_id: String,
    pub item_id: String,
    pub item_title: String,
    pub category_id: String,
    pub entry_type: String,
    pub rating: Option<f64>,
    pub occurred_on: String,
    pub excerpt: String,
    pub cover_url: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivityHeatmapPoint {
    pub occurred_on: String,
    pub category_id: String,
    pub entry_type: String,
    pub count: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CoverWallItem {
    pub item_id: String,
    pub title: String,
    pub category_id: String,
    pub cover_url: String,
    pub last_occurred_on: String,
    pub latest_rating: Option<f64>,
    pub completed_count: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MonthlyCategoryStat {
    pub category_id: String,
    pub category_name: String,
    pub record_count: i64,
    pub unique_item_count: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MonthlyReport {
    pub year_month: String,
    pub total_records: i64,
    pub unique_items: i64,
    pub active_days: i64,
    pub average_rating: Option<f64>,
    pub by_category: Vec<MonthlyCategoryStat>,
}
