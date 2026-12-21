# A Record · 一份记录

> Local-First（本地优先）的个人影音、阅读、游戏与生活记录应用。

基于 **React 19 + TypeScript + Tailwind CSS 4 + Tauri 2.0 (Rust + SQLite)** 构建，旨在把各类作品的品鉴轨迹与日常感受汇集于本地，兼顾长期可查阅性、跨端体验与数据完全自主。

---

## 核心特性

- **双记录模式与自定义分类**
  - **档案模式（Archive）**：适用于影视、动画、漫画、书籍、游戏、音乐等作品，支持「作品档案 → 多次完整轮次 / 过程随记」两层结构，独立记录每轮评分（10 分制一位小数，严格区分 `0.0` 分与未评分）与无时区本地日期。
  - **日志模式（Log）**：单层直接记录，适用于日常、骑行、观鸟等自定义主题日记；支持按分类独立开关评分、次数统计与元数据搜索。
- **可插拔元数据聚合与发现**
  - 采用声明式 JSON 插件协议与域名白名单安全校验（Rust 端执行，禁止私网 SSRF 与跨域名重定向）。
  - 内置 15 个开箱即用数据源插件（涵盖 NeoDB、Bangumi、IMDb、TVMaze、Kitsu、MangaDex、Steam、GOG、Open Library、Apple Books/Movies/Music、Deezer、中文维基百科等），支持聚合搜索与同分类录入查重。
- **多维回顾与个性化体验**
  - **藏品库**：分类切换、状态/标签筛选、中文拼音/时间/评分/次数排序、海报网格与列表视图、「想看盲盒」随机抽取、作品页实体票根/馆藏借阅卡。
  - **回顾页**：支持自定义模块排序与显隐，包含日历视图、年度活跃热力图、封面墙、随机重温卡片与月度统计报表。
  - **编辑与关联**：Markdown 快捷编辑与命名语义高亮、内容哈希去重图片管线（自动缩略图与孤儿回收）、支持 `[[` / `@` 双向内部关联与跨分类标签。
  - **外观与独立艺术主题**：内置 6 套经典配色（靛青/松黛/赤陶/暮紫/茶珀/青瓷，支持浅色/深色/AMOLED 纯黑与自定义背景图），以及 2 套专属舞台艺术主题——「哈基米之力」（解构主义画报）与「错帧信号」（受损磁带档案 / VHS 追踪标尺与瞬态色散），并支持书刊衬线阅读模式与动效开关。
  - **移动端原生交互**：支持 Android（`minSdkVersion 24`）系统侧滑返回与硬件返回键栈管理（按层级退出弹窗、详情页与非首页标签）、手机端详情页自动隐藏底部导航栏，以及系统分享/本地下载导出。
- **本地优先存储、备份与导出**
  - SQLite 3（WAL 模式 + 外键约束），核心数据不变量由 Rust 事务层原子维护。
  - 支持本地与移动端分享/选择的 ZIP（Base64 跨端传输 + 原子校验恢复）与 JSON 完整备份恢复，支持精美分享长图（卡片/票根模板）、Markdown + 附件及 HTML 导出。

---

## 技术栈与架构

| 层级 | 技术选型 |
| --- | --- |
| 前端 UI | React 19、TypeScript 5.7、Vite 6、Tailwind CSS 4、Zustand、TanStack Query |
| 桌面 / 移动宿主 | Tauri 2.0（Rust）、`rusqlite`（SQLite WAL）、`reqwest`、`image`、`zip`、`pinyin` |
| 适配解耦 | 前端统一通过 `src/services/repository.ts` 抽象层访问数据，浏览器预览走 `mockRepository`，原生端走 `tauriRepository` |

### 目录结构

```text
.
├── docs/                  # 架构、数据库 Schema 与插件规范文档
├── plugins/               # 内置声明式 JSON 元数据源插件（15 个）
├── scripts/               # Android APK 一键构建脚本（build-android.sh）
├── src/
│   ├── components/        # 通用弹窗、主题舞台、Markdown 编辑器、分享卡片、回顾模块等
│   ├── constants/         # 经典配色与独立艺术主题注册表
│   ├── pages/             # 藏品库 / 回顾 / 发现 / 更多 / 作品详情页
│   ├── services/          # Repository 抽象层、Tauri/Mock 适配器与插件引擎
│   ├── stores/            # Zustand 状态与主题/布局偏好
│   ├── styles/            # 全局样式与艺术主题样式表（hakimi / glitch）
│   ├── types/             # 领域模型类型定义
│   └── utils/             # 移动端返回栈、导出、Markdown、文件分享与 URL 工具
├── src-tauri/             # Tauri 2.0 Rust 后端（SQLite 迁移、全平台图标、命令与测试）
└── 一份记录初设计.md       # 初始产品设计与功能规划文档
```

---

## 快速开始

### 环境要求

- **Node.js**（推荐 v20+）与 **pnpm**
- 如需运行桌面端或构建 Android 应用，另需 **Rust 工具链** 及对应平台依赖（详见 [docs/architecture.md](docs/architecture.md)）

### 安装与运行

```bash
# 安装前端依赖
pnpm install

# 仅启动前端（Web Mock 预览模式，无需 Rust/安卓环境）
pnpm dev

# 类型检查与前端生产构建
pnpm typecheck
pnpm build

# 启动 Tauri 桌面端开发模式
pnpm tauri:dev

# 构建桌面端 / Android 应用
pnpm tauri:build
pnpm tauri:android:dev
pnpm tauri:android:build

# 一键构建 Android arm64 APK（输出至 release/ 目录）
pnpm tauri:android:apk
```

---

## 相关文档

- [系统架构与多端开发指南](docs/architecture.md)
- [数据库 Schema 与核心数据不变量](docs/database-schema.md)
- [数据源插件协议与安全规范（v1）](docs/plugin-spec.md)
- [应用初设计](一份记录初设计.md)
