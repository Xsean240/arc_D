# 数据源插件协议与安全规范（v1）

本规范定义「A Record」可插拔元数据提供器（Metadata Provider）的声明式 JSON 协议、运行边界与容错标准。

## 1. 双轨制数据源策略

1. **内置默认源（开箱即用）**：随主程序内置 1~2 个合规、免配 Key 的开放数据源（如 Bangumi 公开 API、NeoDB 公开 API），用户安装即可搜索动画、漫画、游戏、书籍、影视等基础元数据。
2. **用户导入扩展源（插件化）**：用户可通过导入 JSON 规则文件扩展豆瓣、Steam、VNDB、Goodreads 等渠道，主程序不硬编码易失效或有合规风险的爬虫逻辑。

## 2. 声明式插件 Manifest 结构

```json
{
  "id": "builtin.bangumi",
  "name": "Bangumi 番组计划",
  "version": "1.0.0",
  "author": "A Record",
  "supportedCategories": ["anime", "comic", "game", "book", "movie"],
  "allowedDomains": ["api.bgm.tv", "lain.bgm.tv"],
  "timeoutMs": 8000,
  "rateLimitPerSec": 3,
  "headers": {
    "User-Agent": "ARecord/0.1 (Local-First Personal Media Journal)"
  },
  "endpoints": {
    "search": {
      "method": "GET",
      "url": "https://api.bgm.tv/search/subject/{{encodeURIComponent(query)}}?responseGroup=small&max_results=15",
      "responseType": "json",
      "listPath": "$.list",
      "mapping": {
        "externalId": "$.id",
        "title": "$.name_cn || $.name",
        "originalTitle": "$.name",
        "coverUrl": "$.images.large || $.images.common",
        "releaseDate": "$.air_date",
        "synopsis": "$.summary"
      }
    },
    "getDetail": {
      "method": "GET",
      "url": "https://api.bgm.tv/v0/subjects/{{externalId}}",
      "responseType": "json",
      "mapping": {
        "externalId": "$.id",
        "title": "$.name_cn || $.name",
        "originalTitle": "$.name",
        "coverUrl": "$.images.large",
        "releaseDate": "$.date",
        "synopsis": "$.summary"
      }
    },
    "getTrending": {
      "optional": true,
      "method": "GET",
      "url": "https://api.bgm.tv/calendar",
      "responseType": "json"
    },
    "getRelated": {
      "optional": true,
      "method": "GET",
      "url": "https://api.bgm.tv/v0/subjects/{{externalId}}/subjects",
      "responseType": "json"
    }
  }
}
```

## 3. 安全隔离硬性要求

1. **声明式优先**：v1 版本仅执行纯声明式 JSON 规则（模板 URL + JSONPath / CSS Selector 提取），杜绝任意代码执行。
2. **域名白名单强制校验**：
   - Rust HTTP 层在发起每次请求前解析 URL Host，必须精确命中该插件的 `allowedDomains`（或其显式允许的同源子域）。
   - 禁用自动跟随跳出白名单域名的 HTTP 重定向（301/302），防止 SSRF 或数据外泄。
   - 禁止访问私网/回环地址（`127.0.0.1`、`localhost`、`10.0.0.0/8`、`192.168.0.0/16` 等）。
3. **未来脚本扩展边界**：若后续引入轻量脚本解析，必须运行于无文件系统、无数据库、无直接网络访问权限的隔离沙箱（如 QuickJS 沙箱）中，所有 HTTP 请求仍由 Rust 宿主层代发并受域名白名单约束。

## 4. 容错与数据清洗标准

- **独立超时与并发隔离**：聚合搜索时每个数据源独立计时（默认 `8000ms`），单源超时、限流或结构变更仅在该源卡片上局部报错，不阻塞其他数据源返回。
- **字段清洗兜底**：所有提取结果由 Rust 统一反序列化为 `NormalizedMetadata`：
  - 反转义 HTML 实体（如 `&amp;`、`&quot;`），剔除非法控制字符。
  - 规范化 `releaseDate`（无法解析为标准日期时保留原始展示文本，`releaseYear` 置为 `null`）。
  - 图片 `coverUrl` 仅允许 `https://` 且命中白名单域名，落地保存时经本地下载并校验有效图片魔数（Magic Bytes）。
