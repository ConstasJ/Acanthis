---
"@acanthis-dec/core": minor
"@acanthis-dec/storage": minor
"@acanthis-dec/api-server": minor
"@acanthis-dec/cli": minor
---

新增面向 Agent 小说考据与二创信息提取的 CLI 子命令与服务端全文检索联动能力：

- `@acanthis-dec/core`：新增零依赖章节 HTML 段落解析器（默认过滤图片节点、保留注音文本与标题层级）、纯文本/Markdown 格式化器、段落 Grep 匹配引擎与通用选卷解析函数。
- `@acanthis-dec/storage`：新增按小说批量查询已缓存章节 `contentHash` 映射的只读接口，避免检索时产生 N+1 查询。
- `@acanthis-dec/api-server`：新增 `GET /v1/linovelib/novel/:novelId/grep` 端点，支持对服务端已缓存章节执行全文检索并返回精确分卷/章节/段落坐标、上下文窗口与缓存覆盖率统计。
- `@acanthis-dec/cli`：新增透明本地章节缓存（支持 `ACANTHIS_CACHE_DIR`）以及 `toc`、`read`、`grep`、`dump` 四个独立顶层子命令，支持服务端检索与本地缓存补齐/按需拉取联动及旧版服务端自动降级。
