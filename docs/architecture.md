# A Record 系统架构与多端开发指南

本文档定义「A Record」的整体技术架构、安全边界、多端适配策略以及在 Fedora Linux 下的开发与构建路径。

## 1. 总体分层架构

应用采用 **Local-First（本地优先）+ 平台桥接解耦** 架构，保证同一套 React UI 可运行于 Android、Linux、Windows、未来网页端（PWA）及鸿蒙（ArkWeb）。

```
┌─────────────────────────────────────────────────────────────────┐
│                    React + TypeScript UI 层                      │
│  Pages (Library / Review / Explore / More) + MD3 Theme System   │
│  State: Zustand (UI/主题) + TanStack Query (本地异步数据缓存)      │
├─────────────────────────────────────────────────────────────────┤
│               Repository / Platform Adapter 抽象层               │
│   ItemRepo | EntryRepo | CategoryRepo | ReviewRepo | MediaRepo  │
│        ▲                                            ▲           │
│        │ Tauri 2.0 (Android / Linux / Windows)      │ Web / Mock│
│        ▼                                            ▼           │
│  TauriAdapter (invoke + asset://)          WebAdapter (IndexedDB│
│                                            / Dev Mock 内存预览)  │
├─────────────────────────────────────────────────────────────────┤
│                    Tauri 2.0 Rust Core 层                        │
│  Commands -> Domain Services -> SQLite (WAL + FTS5) / Local FS  │
│  Plugin Engine (声明式 JSON + 域名白名单 + 超时) | Zip 原子备份   │
│  Image Pipeline (SHA-256 去重 + WebP 压缩 + 缩略图 + 孤儿回收)    │
└─────────────────────────────────────────────────────────────────┘
```

### 核心设计原则

1. **UI 与原生能力完全解耦**：前端页面与组件禁止直接调用 `@tauri-apps/api/core` 的 `invoke()`，所有读写统一经过 `src/services/repository.ts` 接口。这带来两个直接收益：
   - 浏览器中可直接用 `WebMockAdapter` 运行和调试 UI（无需每次启动安卓模拟器）。
   - 未来适配网页端或鸿蒙 ArkWeb 时，只需新增对应 Adapter 实现。
2. **数据不变量下沉到 Rust 事务层**：诸如“轮次变更重算聚合评分/次数”、“分类模式锁定”、“图片引用计数维护”、“双向关联 `inline/manual` 分离同步”、“拼音 `sort_key` 更新”等全部在 Rust 端通过 SQLite 事务保证原子性，避免前端状态不同步造成脏数据。
3. **流畅度保障**：
   - 列表页使用虚拟滚动与本地压缩缩略图（通过 Tauri 协议流式加载，禁止把大批原图转 Base64 塞入 JS 堆）。
   - 图片压缩、缩略图生成、Zip 打包、全文检索均在 Rust 后台线程池执行，不阻塞 UI 主线程。

## 2. 安全设计边界

1. **Tauri 2 Capabilities 最小权限**：仅授予应用所需插件权限，开启严格 CSP（Content Security Policy），禁止加载任意远程未授权脚本。
2. **数据源插件安全**：
   - 首选**纯声明式 JSON 规则**，由 Rust 引擎解析执行，无代码注入风险。
   - 每个插件必须显式声明 `allowed_domains`，Rust HTTP 客户端强制校请求目标域名并禁止跨域名重定向绕过。
   - 后续若扩展脚本解析，运行于无文件/数据库访问权限的独立沙箱中，只接收响应文本并返回标准化 JSON。
3. **文件与存储安全**：
   - 媒体文件按内容 `SHA-256` 命名，杜绝路径穿越（`../`）和重名覆盖。
   - 本地备份包内置 `schema_version` 与文件清单校验和，恢复时在独立临时目录校验并迁移后再原子替换，失败可自动回滚。
4. **导出长图保护**：
   - 封面图统一先落盘本地再参与渲染，规避 WebView Canvas 跨域污染。
   - 限制安全导出宽度与缩放倍率（如宽度 `750px` / `2x`），检测高度超出移动端 Canvas 安全上限时提示分页导出或切换金句摘要模式。

## 3. 前端信息架构与导航

采用克制的 4 Tab 底部导航（参考《Mihon》）：

| Tab | 路由 | 核心职责 |
|---|---|---|
| 藏品库 | `/library` | 顶部自定义分类栏 + 状态/标签筛选 + 排序 + 网格/列表视图 + 快捷 `+` 录入 |
| 回顾 | `/review` | 顶部随机重温卡片 + 主体日历视图（按本地发生日期）+ 右上角月度统计报表 |
| 发现 | `/explore` | 聚合搜索（库内 + 已启用插件源）+ 热门榜单 + 一键加入想看 / 录入查重 |
| 更多 | `/more` | 数据源插件管理、外观/主题/背景自定义、分类与标签管理、本地备份与导出 |

## 4. Fedora Linux 多端开发影响评估与环境配置

### 对多端开发的实际影响

- **Linux 桌面端（原生）**：Fedora 44 拥有极新的内核与软件包，本地运行 `tauri dev` 和打包 `.rpm` / `AppImage` 体验最佳。
- **Android 端（首发目标）**：**完全无负面影响，且体验极佳**。Linux 下 Android 模拟器支持 KVM 原生硬件加速，ADB 真机调试和 Gradle/NDK 构建均原生支持。
- **Web 端（后期）**：纯 Vite + React 构建，与操作系统无关。
- **Windows 端（后期）**：无需切换系统。推荐通过 GitHub Actions 的 `windows-latest` runner 自动构建 `.msi` / `.exe` 安装包（也支持 Linux 交叉编译，但 CI 打包最稳妥）。
- **鸿蒙（HarmonyOS NEXT，后期）**：DevEco Studio 官方仅提供 Windows/macOS 客户端，但本项目 90%+ 代码为 Web 前端，平时仍在 Fedora 开发；后期仅在打包 ArkWeb 壳时借助 Windows 虚拟机或 CI 即可。

### Fedora 44 环境安装清单（首次配置）

当前环境已安装 `Node v24`、`pnpm 11`、`OpenJDK 25`。若要启用 Tauri 2.0 桌面与安卓构建，执行以下准备即可：

```bash
# 1. 安装 Tauri 2 Linux 系统依赖
sudo dnf install -y \
  webkit2gtk4.1-devel openssl-devel curl wget file \
  libappindicator-gtk3-devel librsvg2-devel gtk3-devel \
  gcc gcc-c++ pkg-config

# 2. 安装 Rust 工具链（rustup）
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
source "$HOME/.cargo/env"

# 3. 添加 Android 交叉编译目标（首发安卓必需）
rustup target add \
  aarch64-linux-android \
  armv7-linux-androideabi \
  i686-linux-android \
  x86_64-linux-android

# 4. Android SDK / NDK（建议安装 Android Studio 或命令行 sdkmanager）
# 注意：Fedora 44 仓库默认提供 OpenJDK 25（已移除 java-21-openjdk-devel）；
# 构建安卓时可直接复用 Android Studio 自带的 JBR，或通过 SDKMAN 按需安装 JDK 21：
# export JAVA_HOME=$HOME/.sdkman/candidates/java/current
# export ANDROID_HOME=$HOME/Android/Sdk
# export NDK_HOME=$ANDROID_HOME/ndk/<installed-ndk-version>
```
