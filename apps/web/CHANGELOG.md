# @acanthis-dec/web

## 0.4.1

### Patch Changes

- Updated dependencies [780418d]
  - @acanthis-dec/core@1.6.0

## 0.4.0

### Minor Changes

- d93ed34: 支持 KOReader（KO1）按卷 EPUB 异步打包、墨水屏图片瘦身与三端段落级阅读进度同步：
  
  - 跨端 `DeviceKind` 枚举新增 `"ereader"`，同步更新核心类型、SQLite 读写归一化、OpenAPI 契约与 Web 端电纸书图标/标签展示。
  - `@acanthis-dec/epub` 新增可选 `syncMetadata`，支持在合成章节标题前写入与 `chapterParser.ts` 对齐的 `id="b<N>"` 段落锚点及 `OEBPS/acanthis-manifest.json` 同步清单。
  - `@acanthis-dec/api-server` 新增 `/v1/linovelib/epub` 按卷异步构建、进度查询、批量/单卷状态检测与 `ETag`/`304` 流式下载接口，支持磁盘指纹 LRU 缓存、`GET /v1/linovelib/novel/:novelId?cachedOnly=true` 及基于 `sharp` 的 `profile=eink` 单通道灰度图片瘦身，并同步更新 `Dockerfile.runtime`。

### Patch Changes

- Updated dependencies [d93ed34]
  - @acanthis-dec/core@1.5.0
  - @acanthis-dec/epub@0.2.0

## 0.3.3

### Patch Changes

- b2c6329: 阅读进度同步新增 `deviceKind`（`desktop` / `mobile` / `unknown`）设备种类字段与数据库迁移，Web 端历史记录、继续阅读与跨设备进度提示按设备操作系统种类显示 PC 或移动设备图标。
- Updated dependencies [b2c6329]
  - @acanthis-dec/core@1.4.1

## 0.3.2

### Patch Changes

- fdf5fdb: 修复 Web 端书架「最近阅读」与「最近添加」排序逻辑混淆的问题，并新增升序/降序切换支持。

## 0.3.1

### Patch Changes

- 6520607: 优化发现页与书架筛选交互体验：发现页全视图（首页推荐 / 排行榜 / 书库筛选 / 服务器缓存 / 搜索结果）支持批量选择并一键加入指定书架（保留已有归属，卡片显示「已在书架」标识）；书架页、发现页服务器缓存与书库多维筛选（选项数 > 8）升级为带实时搜索的可勾选下拉选择器 `SearchableTagPicker`。

## 0.3.0

### Minor Changes

- 70f4f56: 新增图书馆阅读历史、多对多自定义多书架与元数据标签筛选能力：
  - **阅读历史（LNReader 风格）**：扩展同步协议 `ReadingProgress.historyHiddenAt`（独立 max-wins 合并），Web 端新增「历史」一级导航与历史记录页，支持按自然日分组、实时搜索、一键继续阅读、单条删除与二次确认清空并跨端同步。
  - **多对多自定义多书架**：新增 `bookshelf_categories` 表与同步实体，支持自定义书架的新建、重命名、排序与软删除（不删书、自动回落「默认」），支持一本书同时归属多个书架。
  - **元数据标签与状态筛选**：书架条目同步补全 `genres` 与 `status` 快照支持离线组合筛选；新增 `GET /v1/linovelib/genres` 并扩展 `GET /v1/linovelib/novels` 支持 `genres`（AND 交集）、`status`、`q` 筛选；作品详情页标签支持点击跳转书架筛选并可直达服务器缓存查看。

### Patch Changes

- Updated dependencies [70f4f56]
  - @acanthis-dec/core@1.4.0

## 0.2.0

### Minor Changes

- e33a4c1: 新增桌面端源站发现能力（全站首页、16 个出版社文库专题、13 个排行榜含完本榜与 7 维书库筛选），并升级 Web 端发现页为 Schema 驱动的四视图浏览体验。

### Patch Changes

- Updated dependencies [e33a4c1]
  - @acanthis-dec/core@1.3.0

## 0.1.1

### Patch Changes

- a7db5c2: 为 API Server 新增免鉴权健康检查端点 `/v1/health`，并为 Web 入口页补充标准页面描述 meta 标签。

## 0.1.0

### Minor Changes

- 125e219: 首次发布本地优先在线阅读 PWA 客户端 `@acanthis-dec/web`：基于 Vue 3 + Vite + Pinia + Tailwind CSS v4 构建，支持书架/发现/详情/设置三栏响应式导航、IndexedDB 200 章离线缓存与跨设备增量 LWW 同步、基于 `DOMPurify` 安全净化的上下滚动/左右翻页无损切换阅读器、Web Worker 浏览器直出 EPUB，以及阿里云 ESA / Cloudflare / Vercel / Nginx Docker 多形态部署

### Patch Changes

- Updated dependencies [125e219]
- Updated dependencies [125e219]
- Updated dependencies [125e219]
  - @acanthis-dec/core@1.2.0
  - @acanthis-dec/epub@0.1.0
