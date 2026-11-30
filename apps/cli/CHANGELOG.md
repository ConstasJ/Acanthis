# @acanthis-dec/cli

## 0.4.1

### Patch Changes

- 551c4bb: 优化 `acanthis dump` 与 `acanthis grep --fetch` 的实时进度输出：
  
  - `dump` 启动时立即输出元数据拉取、总卷数、总章数与目标路径，逐章输出百分比及 `written (cached/fetched)` 状态，并对连续跳过的已存在章节按批次汇报进度与最终耗时统计；
  - 非 `--json` 模式将进度直接输出至 `stdout` 便于 Agent 与终端实时观察，`--json` 模式保持 `stdout` 仅输出单行 JSON、进度输出至 `stderr`。

## 0.4.0

### Minor Changes

- 780418d: 新增面向 Agent 小说考据与二创信息提取的 CLI 子命令与服务端全文检索联动能力：
  
  - `@acanthis-dec/core`：新增零依赖章节 HTML 段落解析器（默认过滤图片节点、保留注音文本与标题层级）、纯文本/Markdown 格式化器、段落 Grep 匹配引擎与通用选卷解析函数。
  - `@acanthis-dec/storage`：新增按小说批量查询已缓存章节 `contentHash` 映射的只读接口，避免检索时产生 N+1 查询。
  - `@acanthis-dec/api-server`：新增 `GET /v1/linovelib/novel/:novelId/grep` 端点，支持对服务端已缓存章节执行全文检索并返回精确分卷/章节/段落坐标、上下文窗口与缓存覆盖率统计。
  - `@acanthis-dec/cli`：新增透明本地章节缓存（支持 `ACANTHIS_CACHE_DIR`）以及 `toc`、`read`、`grep`、`dump` 四个独立顶层子命令，支持服务端检索与本地缓存补齐/按需拉取联动及旧版服务端自动降级。

### Patch Changes

- Updated dependencies [780418d]
  - @acanthis-dec/core@1.6.0

## 0.3.1

### Patch Changes

- Updated dependencies [d93ed34]
  - @acanthis-dec/core@1.5.0
  - @acanthis-dec/epub@0.2.0

## 0.3.0

### Minor Changes

- d130f7f: 为 CLI 交互向导的输出基目录输入新增类似 zsh-autosuggestions / PSReadLine 的目录自动补全：支持行内幽灵建议预览、`Tab` / `Shift+Tab` 最长公共前缀与候选循环、`→` / `End` 接受补全、`↑` / `↓` 浏览候选目录列表、`~` 与双分隔符适配以及最终导出目录路径实时预览
- 992bb67: 优化 CLI 导出目录行为：`outputDir`（默认 `.`）作为输出基目录，支持相对路径与 `~` 主目录展开，并在 `split` 与 `merged` 模式下默认在基目录下以清洗后的纯书名自动创建子目录；新增 `--no-subdir` 选项支持平铺输出至基目录，同时在 `ExportSummary` 中返回实际解析后的 `outputDir`

## 0.2.3

### Patch Changes

- Updated dependencies [b2c6329]
  - @acanthis-dec/core@1.4.1

## 0.2.2

### Patch Changes

- Updated dependencies [70f4f56]
  - @acanthis-dec/core@1.4.0

## 0.2.1

### Patch Changes

- Updated dependencies [e33a4c1]
  - @acanthis-dec/core@1.3.0

## 0.2.0

### Minor Changes

- ea233c5: 优化 CLI 导出进度展示体验：在导出进度事件中补充所属分卷、卷内计数与章节状态并复用向导已拉取的小说详情；新增多进度条终端渲染器，在交互向导与 `export` 命令的 TTY 模式下实时展示总进度条、当前 `Volume › Chapter` 活跃上下文及各分卷独立进度条（支持 CJK 宽字符对齐与多卷滑动窗口），并在非 TTY / `--json` 模式下输出带卷名的精简进度日志

## 0.1.0

### Minor Changes

- 125e219: 首次发布远程导出命令行工具 `@acanthis-dec/cli`（`acanthis`）：支持命令行参数 / `--json` 自动化与 `@clack/prompts` 交互式向导双模式、多书源发现与 `--source`/`--token` 四层配置解析、URL 重定基、串行拉章与并发去重拉图容错导出，以及多平台单文件二进制与 WinGet/Homebrew 发布流水线

### Patch Changes

- Updated dependencies [125e219]
- Updated dependencies [125e219]
- Updated dependencies [125e219]
  - @acanthis-dec/core@1.2.0
  - @acanthis-dec/epub@0.1.0
