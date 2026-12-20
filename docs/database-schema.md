# 数据库 Schema 与核心数据不变量

本项目本地数据库采用 **SQLite 3**（开启 `WAL` 模式与外键约束），完整初始化 DDL 位于 [0001_init.sql](../src-tauri/migrations/0001_init.sql)。

## 1. 核心实体关系（ER 概览）

```
categories (分类) 1 ──── * items (作品档案 / 日志外壳)
                              │
                              ├── 1 ──── * entries (完整轮次 / 过程随记 / 日志正文)
                              │               │
                              │               └── * ──── * media_assets (entry_media)
                              │
                              ├── * ──── * tags (item_tags)
                              └── * ──── * items (item_links: inline / manual 双向关联)
```

## 2. 关键表设计与防错约束

### 2.1 `categories`（分类表）
- `record_mode`: `'archive' | 'log'`。
  - **防错约束**：创建后锁定；仅当该分类下 `items` 数量为 0 时允许切换，或仅允许 `log -> archive` 单向升级，严禁有数据的 `archive` 降级为 `log`。
- `enable_rating` / `enable_count` / `enable_metadata`: 布尔开关。
  - **防错约束**：关闭仅作软隐藏，不删除底层数据；关闭期间相关条目在排序与月报中被忽略。

### 2.2 `items`（条目主表）
- **统一档案与日志**：无论是影视作品还是单层日常日记，都对应一条 `items` 记录（日志模式在 UI 上直接展开/编辑其唯一 `log_entry`，减少一次点击）。
- **排序与查重专用字段**：
  - `sort_key`: Rust 端在写入/改名时预计算的拼音小写键，解决 SQLite 默认中文按 Unicode 排序乱序的问题。
  - `normalized_title`: 去除首尾空白、统一小写与全角转半角后的名称，用于同分类模糊查重。
  - `(category_id, provider_id, external_id)` 建立部分索引，实现同分类精确查重。
- **聚合缓存字段（由 Rust 事务维护）**：
  - `completed_count`: 仅统计 `entry_type = 'full_round'` 的数量。
  - `latest_rating`: 取**最近一次已评分**（`rating IS NOT NULL`）的 `full_round` 评分，避免未评分轮次覆盖历史有效评分。
  - `max_rating` / `avg_rating`: 仅基于非空 `rating` 计算；底层严格区分 `NULL`（未评分）与 `0.0`（有效评分）。
  - `last_occurred_on`: 最新发生日期，用于时间排序。
- **排序沉底规则**：按评分排序时 SQL 固定写作 `ORDER BY (rating_expr IS NULL) ASC, rating_expr DESC/ASC`，确保未评分或已关闭评分模块的条目无论升降序均沉底。

### 2.3 `entries`（记录/轮次/随记表）
- `entry_type`: `'full_round' | 'progress_note' | 'log_entry'`。
- `occurred_on` + `date_precision`:
  - `occurred_on` 存无时区本地日期字符串（`YYYY-MM-DD` / `YYYY-MM` / `YYYY`），杜绝跨时区漂移。
  - `date_precision`: `'day' | 'month' | 'year'`。日历视图仅挂载 `date_precision = 'day'` 的记录，避免模糊年份补录污染 1 月 1 日。
- `content_md` 与 `content_plain`:
  - `content_md` 保存 Markdown 源码，内部双链以不可变 UUID 标记存储（`[[arecord:<item_uuid>|<snapshot_title>]]`），语义高亮使用受限命名 Token（如 `==[yellow]文本==` 映射或编辑器 AST 标记）。
  - `content_plain` 存纯文本摘要，供 FTS5 索引与卡片预览使用。

### 2.4 `item_links`（双向关联表）
- `link_source`: `'inline' | 'manual'`。
  - 编辑保存 `entry` 时，解析正文中的 `arecord:<uuid>` 引用，**仅差量同步 `link_source = 'inline'` 且 `source_entry_id = current_entry_id` 的记录**，绝不误伤详情页添加的 `manual` 关联。
  - 删除目标 `item` 时，外键级联清理 `item_links`，同时保留引用方正文中的 `<snapshot_title>`，UI 将失效 UUID 卡片优雅降级为置灰的「已删除条目」。

### 2.5 `media_assets`（媒体资源表）
- `sha256 UNIQUE` 保证相同图片（同压缩模式下）只存一份，导出附件包时也按哈希命名避免覆盖。
- `ref_count` 追踪封面、记录附图与自定义背景的引用数；删除记录或手动清理缓存时，回收 `ref_count = 0` 的孤儿文件及缩略图。

### 2.6 `search_fts`（全文搜索虚拟表）
- 使用 SQLite 内置 `FTS5` 的 `trigram` 分词器，零外部依赖即可支持中日英多语种任意子串检索（3 字及以上走 FTS5 极速命中，1~2 字短词查询自动回退至索引/LIKE 精确匹配）。

## 3. 备份包结构与原子恢复协议

本地一键备份导出为 `.arecord.zip` 压缩包，结构如下：

```
backup-YYYYMMDD-HHMMSS.arecord.zip
├── manifest.json       # { schema_version, app_version, created_at, db_sha256, asset_count }
├── data.sqlite3        # 通过 SQLite Online Backup API 生成的一致性快照
└── media/
    ├── originals/      # 仅包含被引用的图片原图/压缩图
    └── thumbs/         # 对应缩略图
```

### 原子恢复步骤（防中途崩溃损毁数据）
1. 解压至应用私有临时目录 `restore_staging/`，校验 `manifest.json` 与 `db_sha256`。
2. 在临时目录打开 `data.sqlite3`，对比 `schema_version`：
   - 若高于当前 App 支持版本 → 中止并提示升级 App。
   - 若低于当前版本 → 在临时副本上执行增量 SQL Migration。
3. 校验全部外键与完整性（`PRAGMA integrity_check`）。
4. 将现役数据库与媒体目录重命名为 `rollback_backup/`，将 `restore_staging/` 原子替换就位；替换成功后清理 `rollback_backup/`，失败则立即回滚。
