-- A Record Initial Schema (schema_version = 1)
-- SQLite 3 (WAL mode & foreign_keys enabled at connection init)

PRAGMA foreign_keys = ON;

-- 1. 应用元信息与版本控制
CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO app_meta (key, value, updated_at)
VALUES ('schema_version', '2', datetime('now'));

-- 2. 媒体资源表（按 SHA-256 去重 + 引用计数防孤儿文件）
CREATE TABLE IF NOT EXISTS media_assets (
  id TEXT PRIMARY KEY,
  sha256 TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  compression_mode TEXT NOT NULL CHECK (compression_mode IN ('lossless', 'balanced')),
  file_path TEXT NOT NULL,
  thumb_path TEXT NOT NULL,
  width INTEGER,
  height INTEGER,
  size_bytes INTEGER NOT NULL CHECK (size_bytes >= 0),
  ref_count INTEGER NOT NULL DEFAULT 0 CHECK (ref_count >= 0),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_media_assets_ref_count ON media_assets(ref_count);

-- 3. 分类表（内置 + 自定义，支持档案/日志模式锁定与模块软隐藏）
CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT UNIQUE,
  icon TEXT NOT NULL DEFAULT 'folder',
  is_builtin INTEGER NOT NULL DEFAULT 0 CHECK (is_builtin IN (0, 1)),
  record_mode TEXT NOT NULL CHECK (record_mode IN ('archive', 'log')),
  enable_rating INTEGER NOT NULL DEFAULT 1 CHECK (enable_rating IN (0, 1)),
  enable_count INTEGER NOT NULL DEFAULT 1 CHECK (enable_count IN (0, 1)),
  enable_metadata INTEGER NOT NULL DEFAULT 1 CHECK (enable_metadata IN (0, 1)),
  default_view TEXT NOT NULL DEFAULT 'grid' CHECK (default_view IN ('grid', 'list')),
  cover_aspect_ratio TEXT NOT NULL DEFAULT '2:3',
  custom_fields_schema TEXT NOT NULL DEFAULT '[]',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_hidden INTEGER NOT NULL DEFAULT 0 CHECK (is_hidden IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_categories_sort ON categories(is_hidden, sort_order);

-- 4. 条目主表（作品档案 / 日志外壳，含聚合缓存与拼音排序键）
CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  original_title TEXT,
  sort_key TEXT NOT NULL,
  normalized_title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'wishlist'
    CHECK (status IN ('wishlist', 'in_progress', 'completed', 'on_hold', 'dropped')),
  cover_asset_id TEXT REFERENCES media_assets(id) ON DELETE SET NULL,
  cover_url TEXT,
  synopsis TEXT,
  release_date TEXT,
  release_year INTEGER,
  creators TEXT NOT NULL DEFAULT '[]',
  extra_metadata TEXT NOT NULL DEFAULT '{}',
  provider_id TEXT,
  provider_name TEXT,
  external_id TEXT,
  source_url TEXT,
  -- 聚合缓存字段（由 Rust 事务维护）
  completed_count INTEGER NOT NULL DEFAULT 0 CHECK (completed_count >= 0),
  latest_rating REAL CHECK (latest_rating IS NULL OR (latest_rating >= 0.0 AND latest_rating <= 10.0)),
  max_rating REAL CHECK (max_rating IS NULL OR (max_rating >= 0.0 AND max_rating <= 10.0)),
  avg_rating REAL CHECK (avg_rating IS NULL OR (avg_rating >= 0.0 AND avg_rating <= 10.0)),
  last_occurred_on TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_items_category_sort_key ON items(category_id, sort_key);
CREATE INDEX IF NOT EXISTS idx_items_category_status ON items(category_id, status);
CREATE INDEX IF NOT EXISTS idx_items_category_occurred ON items(category_id, last_occurred_on DESC);
CREATE INDEX IF NOT EXISTS idx_items_category_count ON items(category_id, completed_count DESC);
CREATE INDEX IF NOT EXISTS idx_items_dedup_title ON items(category_id, normalized_title, release_year);
CREATE INDEX IF NOT EXISTS idx_items_dedup_external
  ON items(category_id, provider_id, external_id)
  WHERE provider_id IS NOT NULL AND external_id IS NOT NULL;

-- 5. 品鉴轮次 / 过程随记 / 日志正文表
CREATE TABLE IF NOT EXISTS entries (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  parent_entry_id TEXT REFERENCES entries(id) ON DELETE SET NULL,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('full_round', 'progress_note', 'log_entry')),
  round_number INTEGER CHECK (round_number IS NULL OR round_number > 0),
  title TEXT,
  content_md TEXT NOT NULL DEFAULT '',
  content_plain TEXT NOT NULL DEFAULT '',
  rating REAL CHECK (rating IS NULL OR (rating >= 0.0 AND rating <= 10.0)),
  progress_label TEXT,
  occurred_on TEXT NOT NULL,
  ended_on TEXT,
  date_precision TEXT NOT NULL DEFAULT 'day' CHECK (date_precision IN ('day', 'month', 'year')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_entries_item ON entries(item_id, occurred_on DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_entries_occurred ON entries(occurred_on, date_precision);
CREATE INDEX IF NOT EXISTS idx_entries_type ON entries(entry_type, occurred_on);

-- 6. 记录附图关联表
CREATE TABLE IF NOT EXISTS entry_media (
  entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  asset_id TEXT NOT NULL REFERENCES media_assets(id) ON DELETE RESTRICT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (entry_id, asset_id)
);

-- 7. 跨分类标签系统
CREATE TABLE IF NOT EXISTS tags (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  color_token TEXT NOT NULL DEFAULT 'neutral',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS item_tags (
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (item_id, tag_id)
);

CREATE INDEX IF NOT EXISTS idx_item_tags_tag ON item_tags(tag_id);

-- 8. 双向关联表（区分正文 inline 引用与详情页 manual 手动关联）
CREATE TABLE IF NOT EXISTS item_links (
  id TEXT PRIMARY KEY,
  source_item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  source_entry_id TEXT REFERENCES entries(id) ON DELETE CASCADE,
  target_item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  link_source TEXT NOT NULL CHECK (link_source IN ('inline', 'manual')),
  created_at TEXT NOT NULL,
  CHECK (source_item_id != target_item_id),
  CHECK (
    (link_source = 'inline' AND source_entry_id IS NOT NULL)
    OR (link_source = 'manual' AND source_entry_id IS NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_item_links_unique_inline
  ON item_links(source_entry_id, target_item_id)
  WHERE link_source = 'inline';

CREATE UNIQUE INDEX IF NOT EXISTS idx_item_links_unique_manual
  ON item_links(source_item_id, target_item_id)
  WHERE link_source = 'manual';

CREATE INDEX IF NOT EXISTS idx_item_links_target ON item_links(target_item_id);

-- 9. 数据源插件配置表
CREATE TABLE IF NOT EXISTS metadata_plugins (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  version TEXT NOT NULL,
  is_builtin INTEGER NOT NULL DEFAULT 0 CHECK (is_builtin IN (0, 1)),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  supported_categories TEXT NOT NULL DEFAULT '[]',
  allowed_domains TEXT NOT NULL DEFAULT '[]',
  manifest_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 10. 主题配色与分享长图结构化模板表
CREATE TABLE IF NOT EXISTS templates (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('theme', 'share_card')),
  name TEXT NOT NULL,
  is_builtin INTEGER NOT NULL DEFAULT 0 CHECK (is_builtin IN (0, 1)),
  config_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 11. 全文检索虚拟表（FTS5 trigram 支持中日英多语种子串搜索）
CREATE VIRTUAL TABLE IF NOT EXISTS search_fts USING fts5(
  entity_type UNINDEXED,
  entity_id UNINDEXED,
  item_id UNINDEXED,
  title,
  body,
  tokenize = 'trigram'
);

-- 12. 内置默认作品分类（电影、剧集、动画、漫画、书籍、音乐、游戏、演出）+ 自定义生活分类示例（日常）
INSERT OR IGNORE INTO categories (
  id, name, slug, icon, is_builtin, record_mode,
  enable_rating, enable_count, enable_metadata,
  default_view, cover_aspect_ratio, sort_order, created_at, updated_at
) VALUES
  ('cat-movie', '电影', 'movie', 'film', 1, 'archive', 1, 1, 1, 'grid', '2:3', 1, datetime('now'), datetime('now')),
  ('cat-tv', '剧集', 'tv', 'clapperboard', 1, 'archive', 1, 1, 1, 'grid', '2:3', 2, datetime('now'), datetime('now')),
  ('cat-anime', '动画', 'anime', 'tv', 1, 'archive', 1, 1, 1, 'grid', '2:3', 3, datetime('now'), datetime('now')),
  ('cat-comic', '漫画', 'comic', 'book-open', 1, 'archive', 1, 1, 1, 'grid', '2:3', 4, datetime('now'), datetime('now')),
  ('cat-book', '书籍', 'book', 'book', 1, 'archive', 1, 1, 1, 'grid', '2:3', 5, datetime('now'), datetime('now')),
  ('cat-music', '音乐', 'music', 'disc-3', 1, 'archive', 1, 1, 1, 'grid', '1:1', 6, datetime('now'), datetime('now')),
  ('cat-game', '游戏', 'game', 'gamepad-2', 1, 'archive', 1, 1, 1, 'grid', '3:4', 7, datetime('now'), datetime('now')),
  ('cat-performance', '演出', 'performance', 'theater', 1, 'archive', 1, 1, 1, 'grid', '2:3', 8, datetime('now'), datetime('now')),
  ('cat-daily', '日常', 'daily', 'notebook-pen', 0, 'log', 0, 0, 0, 'list', '1:1', 9, datetime('now'), datetime('now'));
