use crate::db::DbState;
use crate::error::{AppError, AppResult};
use chrono::Utc;
use reqwest::redirect::Policy;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::net::IpAddr;
use std::time::Duration;
use tauri::State;
use url::Url;

const PLUGIN_NEODB: &str = include_str!("../../../plugins/neodb.json");
const PLUGIN_IMDB: &str = include_str!("../../../plugins/imdb.json");
const PLUGIN_KITSU_ANIME: &str = include_str!("../../../plugins/kitsu-anime.json");
const PLUGIN_KITSU_MANGA: &str = include_str!("../../../plugins/kitsu-manga.json");
const PLUGIN_MANGADEX: &str = include_str!("../../../plugins/mangadex.json");
const PLUGIN_STEAM: &str = include_str!("../../../plugins/steam.json");
const PLUGIN_GOG: &str = include_str!("../../../plugins/gog.json");
const PLUGIN_ITUNES_MOVIES: &str = include_str!("../../../plugins/itunes-movies.json");
const PLUGIN_ITUNES_BOOKS: &str = include_str!("../../../plugins/itunes-books.json");
const PLUGIN_ITUNES_MUSIC: &str = include_str!("../../../plugins/itunes-music.json");
const PLUGIN_DEEZER: &str = include_str!("../../../plugins/deezer.json");
const PLUGIN_TVMAZE: &str = include_str!("../../../plugins/tvmaze.json");
const PLUGIN_OPENLIBRARY: &str = include_str!("../../../plugins/openlibrary.json");
const PLUGIN_ZHWIKI: &str = include_str!("../../../plugins/zhwiki.json");
const PLUGIN_BANGUMI: &str = include_str!("../../../plugins/bangumi.json");

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginEndpointSpec {
    pub method: String,
    pub url: String,
    pub category_urls: Option<HashMap<String, String>>,
    pub list_path: Option<String>,
    pub mapping: Option<PluginFieldMapping>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CoverFallbackRule {
    pub path: String,
    pub template: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginFieldMapping {
    pub external_id: String,
    pub title: String,
    pub original_title: Option<String>,
    pub creator: Option<String>,
    pub cover_url: Option<String>,
    pub cover_url_template: Option<String>,
    pub cover_fallbacks: Option<Vec<CoverFallbackRule>>,
    pub release_date: Option<String>,
    pub synopsis: Option<String>,
    pub rating: Option<String>,
    pub rating_scale: Option<f64>,
    pub rating_count: Option<String>,
    pub popularity: Option<String>,
    pub source_url: Option<String>,
    pub source_url_template: Option<String>,
    pub category_hint: Option<String>,
    pub default_category_hint: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PageImageCandidate {
    pub url: String,
    pub rule: String,
    pub score: i32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PageImageExtractionResult {
    pub cover_url: Option<String>,
    pub matched_rule: Option<String>,
    pub candidates: Vec<PageImageCandidate>,
    pub page_title: Option<String>,
    pub page_description: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginEndpoints {
    pub search: PluginEndpointSpec,
    pub get_detail: Option<PluginEndpointSpec>,
    pub get_trending: Option<PluginEndpointSpec>,
    pub get_related: Option<PluginEndpointSpec>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginManifest {
    pub id: String,
    pub name: String,
    pub version: String,
    pub description: Option<String>,
    pub supported_categories: Vec<String>,
    pub allowed_domains: Vec<String>,
    pub timeout_ms: Option<u64>,
    pub headers: Option<HashMap<String, String>>,
    pub endpoints: PluginEndpoints,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginSummary {
    pub id: String,
    pub name: String,
    pub version: String,
    pub description: Option<String>,
    pub is_builtin: bool,
    pub enabled: bool,
    pub supported_categories: Vec<String>,
    pub allowed_domains: Vec<String>,
    pub has_trending: bool,
    pub has_related: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NormalizedMetadata {
    pub provider_id: String,
    pub provider_name: String,
    pub external_id: String,
    pub title: String,
    pub original_title: Option<String>,
    pub creator: Option<String>,
    pub cover_url: Option<String>,
    pub release_date: Option<String>,
    pub release_year: Option<i64>,
    pub synopsis: Option<String>,
    pub source_url: Option<String>,
    pub category_hint: Option<String>,
    pub source_rating: Option<f64>,
    pub source_rating_count: Option<i64>,
    pub popularity: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderSearchBatch {
    pub provider_id: String,
    pub provider_name: String,
    pub items: Vec<NormalizedMetadata>,
    pub error: Option<String>,
}

pub fn normalize_category_hint(raw: Option<&str>) -> Option<String> {
    let val = raw?.trim().to_lowercase();
    if val.is_empty() {
        return None;
    }
    match val.as_str() {
        "movie" | "film" | "feature" | "tvmovie" | "short" | "video" => Some("movie".into()),
        "tv" | "tvseries" | "tvminiseries" | "series" => Some("tv".into()),
        "anime" | "animation" => Some("anime".into()),
        "comic" | "manga" | "manhwa" | "manhua" => Some("comic".into()),
        "book" | "ebook" | "novel" | "literature" => Some("book".into()),
        "music" | "album" | "song" | "ost" => Some("music".into()),
        "game" | "videogame" | "software" => Some("game".into()),
        "performance" | "drama" | "theatre" | "theater" | "musical" | "concert" => {
            Some("performance".into())
        }
        _ => None,
    }
}

pub fn category_matches_scope(category_hint: Option<&str>, scope_slug: &str) -> bool {
    let Some(hint) = category_hint else {
        return true;
    };
    if scope_slug == "screen" {
        return matches!(hint, "movie" | "tv" | "anime");
    }
    hint == scope_slug
}

/// 校验公开 HTTPS URL（禁止本地/内网 IP SSRF），供原页图片提取规则复用
pub fn validate_public_https_url(raw_url: &str) -> AppResult<Url> {
    let parsed = Url::parse(raw_url)
        .map_err(|_| AppError::Security("目标 URL 格式非法".into()))?;

    if parsed.scheme() != "https" {
        return Err(AppError::Security("仅允许发起 HTTPS 请求".into()));
    }

    let host_raw = parsed
        .host_str()
        .ok_or_else(|| AppError::Security("目标 URL 缺少主机名".into()))?
        .to_lowercase();
    let host = host_raw.trim_start_matches('[').trim_end_matches(']');

    if host.is_empty()
        || host == "localhost"
        || host.ends_with(".local")
        || host.ends_with(".internal")
    {
        return Err(AppError::Security("禁止访问本地或内网域名".into()));
    }

    let is_forbidden_v4 = |v4: std::net::Ipv4Addr| -> bool {
        let oct = v4.octets();
        let is_cgnat = oct[0] == 100 && (oct[1] & 0b1100_0000) == 64;
        v4.is_private()
            || v4.is_loopback()
            || v4.is_link_local()
            || v4.is_unspecified()
            || v4.is_broadcast()
            || v4.is_multicast()
            || is_cgnat
    };

    if let Ok(ip) = host.parse::<IpAddr>() {
        let forbidden = match ip {
            IpAddr::V4(v4) => is_forbidden_v4(v4),
            IpAddr::V6(v6) => {
                let seg0 = v6.segments()[0];
                let is_ula = (seg0 & 0xfe00) == 0xfc00;
                let is_link_local = (seg0 & 0xffc0) == 0xfe80;
                let mapped_forbidden = v6.to_ipv4_mapped().map(is_forbidden_v4).unwrap_or(false);
                v6.is_loopback()
                    || v6.is_unspecified()
                    || v6.is_multicast()
                    || is_ula
                    || is_link_local
                    || mapped_forbidden
            }
        };
        if forbidden {
            return Err(AppError::Security("禁止访问内网或回环 IP 地址".into()));
        }
    }

    Ok(parsed)
}

/// 插件域名白名单与 SSRF 安全校验：仅允许 https、禁止私网/回环地址、必须命中声明白名单
pub fn validate_plugin_url(raw_url: &str, allowed_domains: &[String]) -> AppResult<Url> {
    let parsed = validate_public_https_url(raw_url)?;
    let host = parsed
        .host_str()
        .ok_or_else(|| AppError::Security("插件目标 URL 缺少主机名".into()))?
        .to_lowercase();

    let allowed = allowed_domains.iter().any(|domain| {
        let d = domain.trim().to_lowercase();
        !d.is_empty() && (host == d || host.ends_with(&format!(".{d}")))
    });

    if !allowed {
        return Err(AppError::Security(format!(
            "目标主机 {host} 未在插件允许域名白名单中"
        )));
    }

    Ok(parsed)
}

/// 支持对象键、数字下标（`$.author.0`）以及条件数组筛选（`$.relationships[type=cover_art].attributes.fileName`）
pub fn extract_json_field(root: &Value, expr: &str) -> Option<String> {
    for branch in expr.split("||") {
        let path = branch.trim().trim_start_matches("$.").trim_start_matches('$');
        let mut cur = root;
        let mut matched = true;
        for seg in path.split('.').filter(|s| !s.is_empty()) {
            let next = if let (Some(lb), Some(rb)) = (seg.find('['), seg.rfind(']')) {
                let key = &seg[..lb];
                let cond = &seg[lb + 1..rb];
                let arr_val = if key.is_empty() { cur } else { cur.get(key)? };
                if let (Some(arr), Some((fk, fv))) = (arr_val.as_array(), cond.split_once('=')) {
                    arr.iter().find(|el| {
                        el.get(fk.trim())
                            .and_then(|v| match v {
                                Value::String(s) => Some(s.as_str() == fv.trim()),
                                Value::Number(n) => Some(n.to_string() == fv.trim()),
                                _ => None,
                            })
                            .unwrap_or(false)
                    })
                } else {
                    None
                }
            } else if let Ok(idx) = seg.parse::<usize>() {
                cur.get(idx)
            } else {
                cur.get(seg)
            };
            match next {
                Some(val) if !val.is_null() => cur = val,
                _ => {
                    matched = false;
                    break;
                }
            }
        }
        if matched {
            let text = match cur {
                Value::String(s) => s.trim().to_string(),
                Value::Number(n) => n.to_string(),
                Value::Bool(b) => b.to_string(),
                _ => continue,
            };
            if !text.is_empty() {
                return Some(sanitize_text(&text));
            }
        }
    }
    None
}

pub fn sanitize_text(input: &str) -> String {
    let mut no_tags = String::with_capacity(input.len());
    let mut in_tag = false;
    for ch in input.chars() {
        match ch {
            '<' => in_tag = true,
            '>' => in_tag = false,
            _ if !in_tag => no_tags.push(ch),
            _ => {}
        }
    }

    no_tags
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .chars()
        .filter(|c| !c.is_control() || *c == '\n' || *c == '\t')
        .collect::<String>()
        .trim()
        .to_string()
}

pub fn parse_year_from_date(date_str: Option<&str>) -> Option<i64> {
    let raw = date_str?;
    let digits: String = raw.chars().take_while(|c| c.is_ascii_digit()).collect();
    if digits.len() == 4 {
        digits.parse::<i64>().ok().filter(|y| (1800..=2150).contains(y))
    } else {
        None
    }
}

pub fn parse_items_from_json(
    provider_id: &str,
    provider_name: &str,
    allowed_domains: &[String],
    spec: &PluginEndpointSpec,
    body: &Value,
) -> Vec<NormalizedMetadata> {
    let list_node = if let Some(ref lp) = spec.list_path {
        let path = lp.trim().trim_start_matches("$.").trim_start_matches('$');
        if path.is_empty() {
            body
        } else {
            let mut cur = body;
            for seg in path.split('.').filter(|s| !s.is_empty()) {
                match cur.get(seg) {
                    Some(next) => cur = next,
                    None => return Vec::new(),
                }
            }
            cur
        }
    } else {
        body
    };

    let Some(arr) = list_node.as_array() else {
        return Vec::new();
    };
    let Some(ref map) = spec.mapping else {
        return Vec::new();
    };

    let mut out = Vec::new();
    for row in arr.iter().take(20) {
        let Some(external_id) = extract_json_field(row, &map.external_id) else {
            continue;
        };
        let Some(title) = extract_json_field(row, &map.title) else {
            continue;
        };
        let original_title = map
            .original_title
            .as_deref()
            .and_then(|p| extract_json_field(row, p));
        let creator = map
            .creator
            .as_deref()
            .and_then(|p| extract_json_field(row, p));

        let resolve_cover_candidate = |val: String, tmpl: Option<&str>| -> Option<String> {
            let mut expanded = if let Some(t) = tmpl {
                t.replace("{{coverValue}}", &val)
                    .replace("{{externalId}}", &external_id)
            } else if val.starts_with("//") {
                format!("https:{val}")
            } else {
                val.replace("100x100bb.jpg", "600x600bb.jpg")
            };
            if let Some(rest) = expanded.strip_prefix("http://") {
                expanded = format!("https://{rest}");
            }
            if validate_plugin_url(&expanded, allowed_domains).is_ok() {
                Some(expanded)
            } else {
                None
            }
        };

        let mut cover_url = map
            .cover_url
            .as_deref()
            .and_then(|p| extract_json_field(row, p))
            .and_then(|val| resolve_cover_candidate(val, map.cover_url_template.as_deref()));

        if cover_url.is_none() {
            if let Some(ref fallbacks) = map.cover_fallbacks {
                for fb in fallbacks {
                    if let Some(val) = extract_json_field(row, &fb.path) {
                        if let Some(resolved) =
                            resolve_cover_candidate(val, fb.template.as_deref())
                        {
                            cover_url = Some(resolved);
                            break;
                        }
                    }
                }
            }
        }

        let release_date = map
            .release_date
            .as_deref()
            .and_then(|p| extract_json_field(row, p));
        let release_year = parse_year_from_date(release_date.as_deref());
        let synopsis = map
            .synopsis
            .as_deref()
            .and_then(|p| extract_json_field(row, p));

        let parse_pos_f64 = |raw: Option<String>| -> Option<f64> {
            let s = raw?.replace(',', "");
            let v = s.trim().parse::<f64>().ok()?;
            if v.is_finite() && v > 0.0 { Some(v) } else { None }
        };
        let scale = map.rating_scale.unwrap_or(10.0);
        let source_rating = map
            .rating
            .as_deref()
            .and_then(|p| parse_pos_f64(extract_json_field(row, p)))
            .and_then(|v| {
                if scale <= 0.0 {
                    return None;
                }
                let norm = (v / scale) * 10.0;
                if norm > 0.0 && norm <= 10.5 {
                    Some(((norm.min(10.0)) * 10.0).round() / 10.0)
                } else {
                    None
                }
            });
        let source_rating_count = map
            .rating_count
            .as_deref()
            .and_then(|p| parse_pos_f64(extract_json_field(row, p)))
            .map(|v| v.round() as i64);
        let popularity = map
            .popularity
            .as_deref()
            .and_then(|p| parse_pos_f64(extract_json_field(row, p)))
            .or_else(|| source_rating_count.map(|c| c as f64));

        let raw_source_url = map
            .source_url
            .as_deref()
            .and_then(|p| extract_json_field(row, p))
            .or_else(|| {
                map.source_url_template
                    .as_deref()
                    .map(|tmpl| tmpl.replace("{{externalId}}", &external_id))
            });
        let source_url =
            raw_source_url.filter(|u| u.starts_with("https://") || u.starts_with("http://"));

        let raw_cat_hint = map
            .category_hint
            .as_deref()
            .and_then(|p| extract_json_field(row, p))
            .or_else(|| map.default_category_hint.clone());
        let category_hint = normalize_category_hint(raw_cat_hint.as_deref());

        out.push(NormalizedMetadata {
            provider_id: provider_id.to_string(),
            provider_name: provider_name.to_string(),
            external_id,
            title,
            original_title,
            creator,
            cover_url,
            release_date,
            release_year,
            synopsis,
            source_url,
            category_hint,
            source_rating,
            source_rating_count,
            popularity,
        });
    }
    out
}

pub fn builtin_manifests() -> Vec<PluginManifest> {
    [
        PLUGIN_NEODB,
        PLUGIN_IMDB,
        PLUGIN_KITSU_ANIME,
        PLUGIN_KITSU_MANGA,
        PLUGIN_MANGADEX,
        PLUGIN_STEAM,
        PLUGIN_GOG,
        PLUGIN_ITUNES_MOVIES,
        PLUGIN_ITUNES_BOOKS,
        PLUGIN_ITUNES_MUSIC,
        PLUGIN_DEEZER,
        PLUGIN_TVMAZE,
        PLUGIN_OPENLIBRARY,
        PLUGIN_ZHWIKI,
        PLUGIN_BANGUMI,
    ]
    .iter()
    .filter_map(|raw| serde_json::from_str::<PluginManifest>(raw).ok())
    .collect()
}

pub fn ensure_builtin_plugins_seeded(conn: &Connection) -> AppResult<()> {
    let now = Utc::now().to_rfc3339();
    for m in builtin_manifests() {
        let supported = serde_json::to_string(&m.supported_categories)?;
        let domains = serde_json::to_string(&m.allowed_domains)?;
        let raw = serde_json::to_string(&m)?;
        let is_builtin = if m.id.starts_with("builtin.") { 1 } else { 0 };
        let default_enabled = if m.id == "community.bangumi" || m.id == "builtin.zhwiki" {
            0
        } else {
            1
        };
        conn.execute(
            "INSERT INTO metadata_plugins (
                id, name, version, is_builtin, enabled, supported_categories,
                allowed_domains, manifest_json, created_at, updated_at
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9)
            ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                version = excluded.version,
                supported_categories = excluded.supported_categories,
                allowed_domains = excluded.allowed_domains,
                manifest_json = excluded.manifest_json,
                updated_at = excluded.updated_at",
            params![
                m.id,
                m.name,
                m.version,
                is_builtin,
                default_enabled,
                supported,
                domains,
                raw,
                now
            ],
        )?;
    }
    Ok(())
}

fn is_safe_plugin_header(key: &str, val: &str) -> bool {
    let k = key.trim();
    let v = val.trim();
    if k.is_empty()
        || k.len() > 64
        || v.len() > 512
        || k.chars().any(|c| c.is_control() || c.is_whitespace())
        || v.chars().any(|c| c.is_control())
    {
        return false;
    }
    !matches!(
        k.to_ascii_lowercase().as_str(),
        "host"
            | "cookie"
            | "authorization"
            | "proxy-authorization"
            | "connection"
            | "transfer-encoding"
            | "content-length"
            | "origin"
            | "referer"
    )
}

pub fn import_plugin_manifest_db(conn: &Connection, manifest_json: &str) -> AppResult<PluginSummary> {
    if manifest_json.len() > 64 * 1024 {
        return Err(AppError::Security("插件清单体积超出 64KB 安全上限".into()));
    }
    let manifest: PluginManifest = serde_json::from_str(manifest_json)
        .map_err(|e| AppError::Validation(format!("插件 JSON 规则解析失败: {e}")))?;

    if manifest.id.trim().is_empty() || manifest.name.trim().is_empty() {
        return Err(AppError::Validation("插件 id 与 name 不能为空".into()));
    }
    if manifest.id.trim().to_ascii_lowercase().starts_with("builtin.") {
        return Err(AppError::Security("自定义插件 ID 禁止使用 builtin. 保留前缀".into()));
    }
    if let Some(ref headers) = manifest.headers {
        for (k, v) in headers {
            if !is_safe_plugin_header(k, v) {
                return Err(AppError::Security(format!("插件包含受限或非法的请求头: {k}")));
            }
        }
    }
    if manifest.allowed_domains.is_empty() {
        return Err(AppError::Security("插件必须显式声明 allowedDomains 白名单".into()));
    }
    for dom in &manifest.allowed_domains {
        let d = dom.trim().to_lowercase();
        if d.is_empty()
            || d.contains('*')
            || d.contains('/')
            || d.contains(':')
            || d.chars().any(|c| c.is_whitespace())
            || !d.contains('.')
        {
            return Err(AppError::Security(format!(
                "白名单域名格式非法（禁止通配符或协议前缀）: {dom}"
            )));
        }
        validate_public_https_url(&format!("https://{d}/"))?;
    }
    let probe_url = manifest.endpoints.search.url.replace("{{query}}", "test");
    validate_plugin_url(&probe_url, &manifest.allowed_domains)?;

    let now = Utc::now().to_rfc3339();
    let supported = serde_json::to_string(&manifest.supported_categories)?;
    let domains = serde_json::to_string(&manifest.allowed_domains)?;
    let normalized_json = serde_json::to_string(&manifest)?;

    conn.execute(
        "INSERT INTO metadata_plugins (
            id, name, version, is_builtin, enabled, supported_categories,
            allowed_domains, manifest_json, created_at, updated_at
        ) VALUES (?1, ?2, ?3, 0, 1, ?4, ?5, ?6, ?7, ?7)
        ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            version = excluded.version,
            supported_categories = excluded.supported_categories,
            allowed_domains = excluded.allowed_domains,
            manifest_json = excluded.manifest_json,
            updated_at = excluded.updated_at",
        params![
            manifest.id,
            manifest.name,
            manifest.version,
            supported,
            domains,
            normalized_json,
            now
        ],
    )?;

    Ok(PluginSummary {
        id: manifest.id,
        name: manifest.name,
        version: manifest.version,
        description: manifest.description,
        is_builtin: false,
        enabled: true,
        supported_categories: manifest.supported_categories,
        allowed_domains: manifest.allowed_domains,
        has_trending: manifest.endpoints.get_trending.is_some(),
        has_related: manifest.endpoints.get_related.is_some(),
    })
}

#[tauri::command]
pub fn list_plugins(state: State<'_, DbState>) -> AppResult<Vec<PluginSummary>> {
    let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    ensure_builtin_plugins_seeded(&conn)?;
    let mut stmt = conn.prepare(
        "SELECT id, name, version, is_builtin, enabled, supported_categories, allowed_domains, manifest_json
         FROM metadata_plugins ORDER BY is_builtin DESC, name ASC",
    )?;
    let rows = stmt.query_map([], |r| {
        let sup_raw: String = r.get(5)?;
        let dom_raw: String = r.get(6)?;
        let manifest_raw: String = r.get(7)?;
        let parsed: Option<PluginManifest> = serde_json::from_str(&manifest_raw).ok();
        Ok(PluginSummary {
            id: r.get(0)?,
            name: r.get(1)?,
            version: r.get(2)?,
            description: parsed.as_ref().and_then(|m| m.description.clone()),
            is_builtin: r.get::<_, i64>(3)? != 0,
            enabled: r.get::<_, i64>(4)? != 0,
            supported_categories: serde_json::from_str(&sup_raw).unwrap_or_default(),
            allowed_domains: serde_json::from_str(&dom_raw).unwrap_or_default(),
            has_trending: parsed
                .as_ref()
                .map(|m| m.endpoints.get_trending.is_some())
                .unwrap_or(false),
            has_related: parsed
                .as_ref()
                .map(|m| m.endpoints.get_related.is_some())
                .unwrap_or(false),
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

#[tauri::command]
pub fn toggle_plugin(state: State<'_, DbState>, id: String, enabled: bool) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE metadata_plugins SET enabled = ?1, updated_at = ?2 WHERE id = ?3",
        params![enabled as i64, now, id],
    )?;
    Ok(())
}

#[tauri::command]
pub fn import_plugin_manifest(
    state: State<'_, DbState>,
    manifest_json: String,
) -> AppResult<PluginSummary> {
    let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    import_plugin_manifest_db(&conn, &manifest_json)
}

#[tauri::command]
pub async fn search_metadata_plugins(
    state: State<'_, DbState>,
    query: String,
    category_slug: Option<String>,
) -> AppResult<Vec<ProviderSearchBatch>> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Ok(Vec::new());
    }
    let scope_slug = category_slug
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty() && *s != "all")
        .map(ToString::to_string);

    let manifests: Vec<PluginManifest> = {
        let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
        ensure_builtin_plugins_seeded(&conn)?;
        let mut stmt = conn.prepare(
            "SELECT manifest_json FROM metadata_plugins WHERE enabled = 1 ORDER BY is_builtin DESC",
        )?;
        let list: Vec<PluginManifest> = stmt
            .query_map([], |r| r.get::<_, String>(0))?
            .filter_map(|r| r.ok())
            .filter_map(|raw| serde_json::from_str::<PluginManifest>(&raw).ok())
            .filter(|m| {
                scope_slug.as_ref().map_or(true, |slug| {
                    m.supported_categories.is_empty() || m.supported_categories.contains(slug)
                })
            })
            .collect();
        list
    };

    let encoded_query: String = url::form_urlencoded::byte_serialize(trimmed.as_bytes()).collect();
    let mut batches = Vec::new();

    for manifest in manifests {
        let url_template = scope_slug
            .as_deref()
            .and_then(|slug| {
                manifest
                    .endpoints
                    .search
                    .category_urls
                    .as_ref()
                    .and_then(|m| m.get(slug))
            })
            .unwrap_or(&manifest.endpoints.search.url);

        let target_url = url_template.replace("{{query}}", &encoded_query);

        let validated = match validate_plugin_url(&target_url, &manifest.allowed_domains) {
            Ok(u) => u,
            Err(err) => {
                batches.push(ProviderSearchBatch {
                    provider_id: manifest.id,
                    provider_name: manifest.name,
                    items: Vec::new(),
                    error: Some(err.to_string()),
                });
                continue;
            }
        };

        let timeout = Duration::from_millis(manifest.timeout_ms.unwrap_or(8000).clamp(1500, 15000));
        let client = reqwest::Client::builder()
            .timeout(timeout)
            .redirect(Policy::none())
            .user_agent("ARecord/0.1 (Local-First Personal Media Journal)")
            .build();

        let client = match client {
            Ok(c) => c,
            Err(e) => {
                batches.push(ProviderSearchBatch {
                    provider_id: manifest.id,
                    provider_name: manifest.name,
                    items: Vec::new(),
                    error: Some(format!("网络客户端初始化失败: {e}")),
                });
                continue;
            }
        };

        let mut req = client.get(validated);
        if let Some(ref headers) = manifest.headers {
            for (k, v) in headers {
                if is_safe_plugin_header(k, v) {
                    req = req.header(k, v);
                }
            }
        }

        const MAX_PLUGIN_JSON_BYTES: usize = 2 * 1024 * 1024;
        match req.send().await {
            Ok(mut resp) if resp.status().is_success() => {
                if resp.content_length().unwrap_or(0) > MAX_PLUGIN_JSON_BYTES as u64 {
                    batches.push(ProviderSearchBatch {
                        provider_id: manifest.id,
                        provider_name: manifest.name,
                        items: Vec::new(),
                        error: Some("数据源响应体积超出 2MB 安全上限".into()),
                    });
                    continue;
                }
                let mut buf = Vec::with_capacity(32 * 1024);
                let mut oversized = false;
                let mut read_err: Option<String> = None;
                loop {
                    match resp.chunk().await {
                        Ok(Some(chunk)) => {
                            if buf.len() + chunk.len() > MAX_PLUGIN_JSON_BYTES {
                                oversized = true;
                                break;
                            }
                            buf.extend_from_slice(&chunk);
                        }
                        Ok(None) => break,
                        Err(e) => {
                            read_err = Some(format!("读取响应流失败: {e}"));
                            break;
                        }
                    }
                }
                if oversized {
                    batches.push(ProviderSearchBatch {
                        provider_id: manifest.id,
                        provider_name: manifest.name,
                        items: Vec::new(),
                        error: Some("数据源响应体积超出 2MB 安全上限".into()),
                    });
                    continue;
                }
                if let Some(err_msg) = read_err {
                    batches.push(ProviderSearchBatch {
                        provider_id: manifest.id,
                        provider_name: manifest.name,
                        items: Vec::new(),
                        error: Some(err_msg),
                    });
                    continue;
                }
                match serde_json::from_slice::<Value>(&buf) {
                Ok(json_val) => {
                    let mut items = parse_items_from_json(
                        &manifest.id,
                        &manifest.name,
                        &manifest.allowed_domains,
                        &manifest.endpoints.search,
                        &json_val,
                    );
                    // 当限定具体分类范围时，过滤掉与范围明确冲突的跨分类条目（screen 允许 movie/tv/anime）
                    if let Some(ref slug) = scope_slug {
                        items.retain(|it| category_matches_scope(it.category_hint.as_deref(), slug));
                    }
                    batches.push(ProviderSearchBatch {
                        provider_id: manifest.id,
                        provider_name: manifest.name,
                        items,
                        error: None,
                    });
                }
                Err(e) => batches.push(ProviderSearchBatch {
                    provider_id: manifest.id,
                    provider_name: manifest.name,
                    items: Vec::new(),
                    error: Some(format!("响应解析失败: {e}")),
                }),
                }
            }
            Ok(resp) => batches.push(ProviderSearchBatch {
                provider_id: manifest.id,
                provider_name: manifest.name,
                items: Vec::new(),
                error: Some(format!("数据源返回 HTTP {}", resp.status().as_u16())),
            }),
            Err(e) => batches.push(ProviderSearchBatch {
                provider_id: manifest.id,
                provider_name: manifest.name,
                items: Vec::new(),
                error: Some(format!("请求超时或不可达: {e}")),
            }),
        }
    }

    Ok(batches)
}

/// 从 HTML 页面按通用声明式规则提取指定封面图（og:image -> twitter:image -> image_src -> 过滤后高优先 img）
pub fn extract_images_from_html(
    base_url: &Url,
    html: &str,
    prefer_patterns: &[String],
    exclude_patterns: &[String],
) -> PageImageExtractionResult {
    let default_exclude = [
        "icon", "logo", "avatar", "sprite", "favicon", ".svg", "1x1", "pixel", "blank", "spinner",
        "badge", "emoji",
    ];
    let default_prefer = [
        "cover", "poster", "capsule", "infobox", "artwork", "thumb", "large", "medium", "header",
    ];

    let mut candidates: Vec<PageImageCandidate> = Vec::new();
    let mut seen = std::collections::HashSet::new();
    let mut page_title: Option<String> = None;
    let mut page_description: Option<String> = None;

    let decode_entities = |s: &str| -> String {
        s.replace("&amp;", "&")
            .replace("&quot;", "\"")
            .replace("&#39;", "'")
            .replace("&apos;", "'")
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ")
    };

    let extract_attr = |tag: &str, attr: &str| -> Option<String> {
        let lower = tag.to_lowercase();
        let needle = format!("{attr}=");
        let idx = lower.find(&needle)?;
        let rest = &tag[idx + needle.len()..].trim_start();
        let quote = rest.chars().next()?;
        if quote == '"' || quote == '\'' {
            let after_q = &rest[1..];
            let end = after_q.find(quote)?;
            Some(after_q[..end].trim().to_string())
        } else {
            let end = rest
                .find(|c: char| c.is_whitespace() || c == '>')
                .unwrap_or(rest.len());
            Some(rest[..end].trim().to_string())
        }
    };

    let mut push_candidate = |raw_url: String, rule: &str, base_score: i32| -> bool {
        if candidates.len() >= 24 {
            return true;
        }
        let cleaned = raw_url.replace("&amp;", "&");
        if cleaned.is_empty() || cleaned.starts_with("data:") {
            return false;
        }
        let resolved = if cleaned.starts_with("//") {
            format!("https:{cleaned}")
        } else if let Ok(joined) = base_url.join(&cleaned) {
            joined.to_string()
        } else {
            cleaned
        };
        if validate_public_https_url(&resolved).is_err() {
            return false;
        }
        let lower = resolved.to_lowercase();
        let is_excluded = default_exclude.iter().any(|p| lower.contains(p))
            || exclude_patterns
                .iter()
                .any(|p| !p.is_empty() && lower.contains(&p.to_lowercase()));
        if is_excluded && base_score < 90 {
            return false;
        }
        if !seen.insert(resolved.clone()) {
            return false;
        }
        let mut score = base_score;
        for p in default_prefer {
            if lower.contains(p) {
                score += 12;
            }
        }
        for p in prefer_patterns {
            if !p.is_empty() && lower.contains(&p.to_lowercase()) {
                score += 20;
            }
        }
        candidates.push(PageImageCandidate {
            url: resolved,
            rule: rule.to_string(),
            score,
        });
        candidates.len() >= 24
    };

    // 扫描 <meta ...>, <link ...>, <img ...> 标签
    let mut rest = html;
    let mut limit_reached = false;
    while let Some(lt) = rest.find('<') {
        let after_lt = &rest[lt + 1..];
        let Some(gt) = after_lt.find('>') else {
            break;
        };
        let tag = &after_lt[..gt];
        let lower = tag.to_lowercase();

        if lower.starts_with("meta ") || lower.starts_with("meta\t") || lower.starts_with("meta\n") {
            let prop = extract_attr(tag, "property")
                .or_else(|| extract_attr(tag, "name"))
                .unwrap_or_default()
                .to_lowercase();
            if let Some(content) = extract_attr(tag, "content") {
                if prop == "og:image" || prop == "og:image:secure_url" {
                    limit_reached = push_candidate(content, "meta:og:image", 120);
                } else if prop == "twitter:image" || prop == "twitter:image:src" {
                    limit_reached = push_candidate(content, "meta:twitter:image", 105);
                } else if (prop == "og:title" || prop == "twitter:title") && page_title.is_none() {
                    let cleaned = decode_entities(&content);
                    if !cleaned.is_empty() {
                        page_title = Some(cleaned);
                    }
                } else if prop == "og:description"
                    || prop == "twitter:description"
                    || prop == "description"
                {
                    let cleaned = decode_entities(&content);
                    if !cleaned.is_empty()
                        && (page_description.is_none()
                            || (prop == "og:description"
                                && cleaned.len()
                                    > page_description.as_ref().map(|s| s.len()).unwrap_or(0)))
                    {
                        page_description = Some(cleaned);
                    }
                }
            }
        } else if lower.starts_with("link ") {
            let rel = extract_attr(tag, "rel").unwrap_or_default().to_lowercase();
            if rel == "image_src" {
                if let Some(href) = extract_attr(tag, "href") {
                    limit_reached = push_candidate(href, "link:image_src", 95);
                }
            }
        } else if lower.starts_with("img ") || lower.starts_with("img\t") || lower.starts_with("img\n") {
            if let Some(src) = extract_attr(tag, "data-src").or_else(|| extract_attr(tag, "src")) {
                let mut bonus = 40;
                if let Some(w) = extract_attr(tag, "width").and_then(|s| s.parse::<i32>().ok()) {
                    if w < 80 {
                        bonus = -100;
                    } else if w >= 200 {
                        bonus += 20;
                    }
                }
                if bonus > 0 {
                    limit_reached = push_candidate(src, "img:page", bonus);
                }
            }
        }

        rest = &after_lt[gt + 1..];
        if limit_reached {
            break;
        }
    }

    candidates.sort_by(|a, b| b.score.cmp(&a.score));
    candidates.truncate(8);

    PageImageExtractionResult {
        cover_url: candidates.first().map(|c| c.url.clone()),
        matched_rule: candidates.first().map(|c| c.rule.clone()),
        candidates,
        page_title,
        page_description,
    }
}

#[tauri::command]
pub async fn extract_cover_from_page(
    source_url: String,
    prefer_patterns: Option<Vec<String>>,
    exclude_patterns: Option<Vec<String>>,
) -> AppResult<PageImageExtractionResult> {
    let validated = validate_public_https_url(source_url.trim())?;
    let redirect_policy = Policy::custom(|attempt| {
        if attempt.previous().len() >= 3 {
            attempt.error("重定向次数超过限制")
        } else if validate_public_https_url(attempt.url().as_str()).is_err() {
            attempt.error("禁止重定向至非公开 HTTPS 地址")
        } else {
            attempt.follow()
        }
    });
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(8))
        .redirect(redirect_policy)
        .user_agent("ARecord/0.1 (Local-First Personal Media Journal)")
        .build()?;

    let resp = client.get(validated.clone()).send().await?;
    if !resp.status().is_success() {
        return Err(AppError::Validation(format!(
            "页面返回 HTTP {}",
            resp.status().as_u16()
        )));
    }
    let final_url = resp.url().clone();
    validate_public_https_url(final_url.as_str())?;
    let bytes = resp.bytes().await?;
    let capped = &bytes[..bytes.len().min(200_000)];
    let html = String::from_utf8_lossy(capped);

    Ok(extract_images_from_html(
        &final_url,
        &html,
        &prefer_patterns.unwrap_or_default(),
        &exclude_patterns.unwrap_or_default(),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_allowlist_and_ssrf_guard() {
        let domains = vec!["neodb.social".to_string()];
        assert!(validate_plugin_url("https://neodb.social/api/catalog/search?query=a", &domains).is_ok());
        assert!(validate_plugin_url("http://neodb.social/api/catalog/search?query=a", &domains).is_err());
        assert!(validate_plugin_url("https://evil.example.com/x", &domains).is_err());
        assert!(validate_plugin_url("https://127.0.0.1/secret", &domains).is_err());
        assert!(validate_public_https_url("https://169.254.169.254/latest/meta-data").is_err());
        assert!(validate_public_https_url("https://100.64.0.1/internal").is_err());
        assert!(validate_public_https_url("https://[::1]/secret").is_err());
        assert!(validate_public_https_url("https://[fc00::1]/secret").is_err());
        assert!(validate_public_https_url("https://[fe80::1]/secret").is_err());
    }
}
