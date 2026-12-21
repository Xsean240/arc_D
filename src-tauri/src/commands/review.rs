use crate::db::models::{
    ActivityHeatmapPoint, CalendarRecord, CoverWallItem, MonthlyCategoryStat, MonthlyReport,
};
use crate::db::DbState;
use crate::error::{AppError, AppResult};
use rusqlite::params;
use tauri::State;

/// 日历视图：按无时区本地 YYYY-MM 前缀查询精确到日（date_precision = 'day'）的记录
#[tauri::command]
pub fn get_calendar_records(
    state: State<'_, DbState>,
    year_month: String,
) -> AppResult<Vec<CalendarRecord>> {
    if year_month.len() != 7 || !year_month.contains('-') {
        return Err(AppError::Validation("year_month 必须为 YYYY-MM 格式".into()));
    }

    let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    let pattern = format!("{year_month}-%");
    let mut stmt = conn.prepare(
        "SELECT e.id, e.item_id, i.title, i.category_id, e.entry_type,
                e.rating, e.occurred_on, SUBSTR(e.content_plain, 1, 140),
                CASE WHEN i.cover_asset_id IS NOT NULL THEN ('arecord-asset://' || i.cover_asset_id) ELSE i.cover_url END
         FROM entries e
         JOIN items i ON i.id = e.item_id
         WHERE e.date_precision = 'day' AND e.occurred_on LIKE ?1
         ORDER BY e.occurred_on DESC, e.created_at DESC",
    )?;

    let rows = stmt.query_map(params![pattern], |r| {
        Ok(CalendarRecord {
            entry_id: r.get(0)?,
            item_id: r.get(1)?,
            item_title: r.get(2)?,
            category_id: r.get(3)?,
            entry_type: r.get(4)?,
            rating: r.get(5)?,
            occurred_on: r.get(6)?,
            excerpt: r.get(7)?,
            cover_url: r.get(8)?,
        })
    })?;

    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

/// 随机重温卡片：默认仅抽取含感受正文或评分的历史记录，并支持排除最近 N 天内的记录
#[tauri::command]
pub fn get_random_rediscovery(
    state: State<'_, DbState>,
    exclude_recent_days: Option<i64>,
) -> AppResult<Option<CalendarRecord>> {
    let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    let days = exclude_recent_days.unwrap_or(7).max(0);
    let modifier = format!("-{days} days");

    let mut stmt = conn.prepare(
        "SELECT e.id, e.item_id, i.title, i.category_id, e.entry_type,
                e.rating, e.occurred_on, SUBSTR(e.content_plain, 1, 180),
                CASE WHEN i.cover_asset_id IS NOT NULL THEN ('arecord-asset://' || i.cover_asset_id) ELSE i.cover_url END
         FROM entries e
         JOIN items i ON i.id = e.item_id
         WHERE (LENGTH(TRIM(e.content_plain)) > 0 OR e.rating IS NOT NULL)
           AND (?1 = 0 OR e.occurred_on < date('now', 'localtime', ?2))
         ORDER BY RANDOM()
         LIMIT 1",
    )?;

    let mut rows = stmt.query_map(params![days, modifier], |r| {
        Ok(CalendarRecord {
            entry_id: r.get(0)?,
            item_id: r.get(1)?,
            item_title: r.get(2)?,
            category_id: r.get(3)?,
            entry_type: r.get(4)?,
            rating: r.get(5)?,
            occurred_on: r.get(6)?,
            excerpt: r.get(7)?,
            cover_url: r.get(8)?,
        })
    })?;

    match rows.next() {
        Some(row) => Ok(Some(row?)),
        None => Ok(None),
    }
}

/// 月度统计报表：按完整轮次与日志条目统计，同时返回记录次数与去重作品数
#[tauri::command]
pub fn get_monthly_report(
    state: State<'_, DbState>,
    year_month: String,
) -> AppResult<MonthlyReport> {
    if year_month.len() != 7 || !year_month.contains('-') {
        return Err(AppError::Validation("year_month 必须为 YYYY-MM 格式".into()));
    }

    let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    let pattern = format!("{year_month}%");

    let (total_records, unique_items, active_days, average_rating): (i64, i64, i64, Option<f64>) =
        conn.query_row(
            "SELECT
                COUNT(e.id),
                COUNT(DISTINCT e.item_id),
                COUNT(DISTINCT CASE WHEN e.date_precision = 'day' THEN e.occurred_on END),
                ROUND(AVG(CASE WHEN c.enable_rating = 1 THEN e.rating END), 1)
             FROM entries e
             JOIN items i ON i.id = e.item_id
             JOIN categories c ON c.id = i.category_id
             WHERE e.entry_type IN ('full_round', 'log_entry')
               AND e.date_precision IN ('day', 'month')
               AND e.occurred_on LIKE ?1",
            params![pattern],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )?;

    let mut stmt = conn.prepare(
        "SELECT c.id, c.name, COUNT(e.id), COUNT(DISTINCT e.item_id)
         FROM entries e
         JOIN items i ON i.id = e.item_id
         JOIN categories c ON c.id = i.category_id
         WHERE e.entry_type IN ('full_round', 'log_entry')
           AND e.date_precision IN ('day', 'month')
           AND e.occurred_on LIKE ?1
         GROUP BY c.id, c.name
         ORDER BY COUNT(e.id) DESC",
    )?;

    let rows = stmt.query_map(params![pattern], |r| {
        Ok(MonthlyCategoryStat {
            category_id: r.get(0)?,
            category_name: r.get(1)?,
            record_count: r.get(2)?,
            unique_item_count: r.get(3)?,
        })
    })?;

    let mut by_category = Vec::new();
    for row in rows {
        by_category.push(row?);
    }

    Ok(MonthlyReport {
        year_month,
        total_records,
        unique_items,
        active_days,
        average_rating,
        by_category,
    })
}

/// 活跃热力图（GitHub 周格）：查询日期区间内精确到日的每日、分类、类型记录计数
#[tauri::command]
pub fn get_activity_heatmap(
    state: State<'_, DbState>,
    start_date: String,
    end_date: String,
) -> AppResult<Vec<ActivityHeatmapPoint>> {
    if start_date.len() != 10 || end_date.len() != 10 {
        return Err(AppError::Validation("起止日期必须为 YYYY-MM-DD 格式".into()));
    }
    let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    let mut stmt = conn.prepare(
        "SELECT e.occurred_on, i.category_id, e.entry_type, COUNT(e.id)
         FROM entries e
         JOIN items i ON i.id = e.item_id
         WHERE e.date_precision = 'day'
           AND e.occurred_on >= ?1
           AND e.occurred_on <= ?2
         GROUP BY e.occurred_on, i.category_id, e.entry_type
         ORDER BY e.occurred_on ASC",
    )?;
    let rows = stmt.query_map(params![start_date, end_date], |r| {
        Ok(ActivityHeatmapPoint {
            occurred_on: r.get(0)?,
            category_id: r.get(1)?,
            entry_type: r.get(2)?,
            count: r.get(3)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

/// 近一年封面墙：按品鉴发生日期筛选最近 N 个月内有记录且含封面的去重作品
#[tauri::command]
pub fn get_recent_cover_wall(
    state: State<'_, DbState>,
    months: Option<i64>,
) -> AppResult<Vec<CoverWallItem>> {
    let span_months = months.unwrap_or(12).clamp(1, 60);
    let modifier = format!("-{span_months} months");
    let conn = state.conn.lock().map_err(|_| AppError::Conflict("数据库锁异常".into()))?;
    let mut stmt = conn.prepare(
        "SELECT i.id, i.title, i.category_id,
                CASE WHEN i.cover_asset_id IS NOT NULL THEN ('arecord-asset://' || i.cover_asset_id) ELSE i.cover_url END AS resolved_cover,
                MAX(e.occurred_on) AS last_day,
                i.latest_rating, i.completed_count
         FROM entries e
         JOIN items i ON i.id = e.item_id
         WHERE (i.cover_asset_id IS NOT NULL OR (i.cover_url IS NOT NULL AND TRIM(i.cover_url) <> ''))
           AND e.occurred_on >= date('now', 'localtime', ?1)
         GROUP BY i.id
         ORDER BY last_day DESC, i.updated_at DESC
         LIMIT 60",
    )?;
    let rows = stmt.query_map(params![modifier], |r| {
        Ok(CoverWallItem {
            item_id: r.get(0)?,
            title: r.get(1)?,
            category_id: r.get(2)?,
            cover_url: r.get(3)?,
            last_occurred_on: r.get(4)?,
            latest_rating: r.get(5)?,
            completed_count: r.get(6)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}
