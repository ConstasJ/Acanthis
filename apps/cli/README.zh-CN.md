# @acanthis-dec/cli

[English README](./README.md) | [工作区 README](../../README.zh-CN.md)

Acanthis 的双模 EPUB 3.0 导出命令行工具（`acanthis`）。通过连接 `@acanthis-dec/api-server` 服务端，支持以可脚本化的子命令或终端交互向导两种方式浏览书库、搜索作品、查看详情并将轻小说导出为标准 EPUB 3.0 电子书（支持按卷拆分与整书合并两种模式）。

## 安装方式

### 方式一：通过 npm / Node.js 使用

```bash
npm install -g @acanthis-dec/cli
# 或免全局安装直接运行
npx @acanthis-dec/cli --help
```

### 方式二：单文件二进制（GitHub Releases / Homebrew / WinGet）

可从 GitHub Releases 下载对应平台（`Windows x64`、`Linux x64/arm64`、`macOS arm64/x64`）的预编译压缩包并核对 `SHA256SUMS.txt`，或在配置好对应软件源后通过 WinGet / Homebrew 安装。

## 使用模式

### 交互式向导（TTY 终端）

在交互式终端中不带参数直接运行 `acanthis` 即可启动向导：

```bash
acanthis
```

向导会自动探测服务端连通性（不可达时引导输入新的 `serverUrl` 或访问令牌并可选保存），支持选择书源、浏览服务端已缓存书库、关键词搜索或直接输入作品 ID/URL，随后多选目标分卷、选择 `split` / `merged` 模式、通过带行内幽灵建议与 Tab 自动补全的输入框选定输出基目录，并实时展示导出进度。

> 在**非 TTY 环境**（如 CI 流水线或管道重定向）下不带子命令调用 `acanthis` 时，会直接打印帮助并以退出码 `1` 退出，绝不挂起等待输入。

### 子命令一览

#### `acanthis export <novelIdOrUrl>`

按作品数字 ID 或作品页面链接（如 `https://www.linovelib.com/novel/3590.html`）导出 `.epub` 文件。

| 参数                     | 短参数 | 默认值                           | 说明                                                                                                              |
| ------------------------ | ------ | -------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `--server <url>`         | `-s`   | 配置值 / `http://localhost:5301` | Acanthis API 服务端基础地址                                                                                       |
| `--source <platform>`    | —      | 配置值 / `linovelib`             | 书源标识                                                                                                          |
| `--token <token>`        | `-t`   | 配置值 / 未设置                  | 可选 Bearer 访问令牌                                                                                              |
| `--output <dir>`         | `-o`   | 配置值 / `.`                     | 输出基目录（支持相对路径与 `~`；默认在其下以 `<书名>` 创建子目录）                                                |
| `--no-subdir`            | —      | `subdir = true`                  | 直接将 EPUB 文件写入输出基目录，不创建 `<书名>` 子目录                                                            |
| `--mode <split\|merged>` | `-m`   | `split`                          | `split` 按分卷输出 `[作者] 书名 - 分卷名.epub`；`merged` 合并输出 `[作者] 书名.epub`（选定部分分卷时为 `(选集)`） |
| `--merged`               | —      | `false`                          | 快捷开关，等价于 `--mode merged`                                                                                  |
| `--volumes <spec>`       | `-v`   | 全部分卷                         | 逗号分隔的 1 基卷序号、闭区间（如 `1,3-5`）或分卷 ID                                                              |
| `--no-illustrations`     | —      | `illustrations = true`           | 跳过章节插图下载（仅保留封面，正文中缺失插图将替换为占位提示）                                                    |
| `--strict`               | —      | `false`                          | 遇到未决 `TOBEDETERMINED` 章节或章节/插图重试耗尽时立即以退出码 `1` 中止（无封面分卷 `404` 始终自动降级容错）     |
| `--overwrite`            | —      | `false`                          | 覆盖已存在的同名 `.epub` 文件（默认跳过）                                                                         |
| `--json`                 | —      | `false`                          | 仅向 `stdout` 输出单行结构化 JSON 结果；所有进度与警告均输出至 `stderr`                                           |

#### `acanthis search <keyword>`

在指定书源上按关键词搜索作品。

- 选项：`-s, --server <url>`、`--source <platform>`、`-t, --token <token>`、`--json`

#### `acanthis list`

分页列出服务端已缓存的书库作品。

- 选项：`--page <number>`、`--page-size <number>`、`-s, --server <url>`、`--source <platform>`、`-t, --token <token>`、`--json`

#### `acanthis sources`

调用 `GET /v1/sources` 列出服务端当前可用书源。

- 选项：`-s, --server <url>`、`-t, --token <token>`、`--json`

#### `acanthis info <novelIdOrUrl>`

展示作品元数据、1 基分卷序号、章节数量及未决 `TOBEDETERMINED` 章节警告。

- 选项：`-s, --server <url>`、`--source <platform>`、`-t, --token <token>`、`--json`

#### `acanthis toc <novelIdOrUrl>`

输出完整的「分卷 → 章节」目录清单，包含全局 1 基章号（`#1..#N`）、卷内坐标（`v1:c1`）、章节 ID 及本地缓存命中状态。

- 选项：`-v, --volumes <spec>`、`-s, --server <url>`、`--source <platform>`、`-t, --token <token>`、`--json`

#### `acanthis read <novelIdOrUrl> <chapterRef>`

按需读取单章或连续多章正文，自动清洗为干净的 Markdown 或纯文本（默认过滤图片节点以节省 Agent Token），也支持原始 HTML；自动读写本地透明章节缓存。

- `<chapterRef>` 支持全局章号（`12`、`12-15`、`1,3-5`）、卷内坐标（`v2:c3`）或原始章节 ID
- 选项：`-f, --format <md|text|html>`（默认 `md`）、`-p, --paragraphs <range>`（1 基段落切片，如 `1-40`）、`--no-cache`、`-s, --server <url>`、`--source <platform>`、`-t, --token <token>`、`--json`

#### `acanthis grep <novelIdOrUrl> <pattern>`

在小说正文中检索关键词或正则，返回带精确 `[V<卷> C<章> P<段>]` 出处坐标及前后上下文段落的结果。默认优先调用服务端 `GET /v1/:source/novel/:novelId/grep` 扫描服务端缓存，再以 CLI 本地缓存补齐缺失章节（连接旧版服务端时自动静默降级为本地扫描）；传入 `--fetch` 可按需拉取剩余未缓存章节以达到 100% 覆盖。

- 选项：`-v, --volumes <spec>`、`-r, --regex`、`--case-sensitive`、`-C, --context <0-5>`（默认 `1`）、`-n, --limit <1-200>`（默认 `50`）、`--fetch`、`--local-only`、`-s, --server <url>`、`--source <platform>`、`-t, --token <token>`、`--json`

#### `acanthis dump <novelIdOrUrl>`

将整本小说或指定分卷导出为结构化 Markdown/纯文本工作区（`meta.json` + `01-<分卷名>/001-<章节名>.md`，含 YAML frontmatter，默认过滤图片），便于 Agent 或外部工具直接用 `rg`/`grep` 零网络开销反复考据。

- 选项：`-o, --output <dir>`、`--no-subdir`、`-v, --volumes <spec>`、`-f, --format <md|txt>`（默认 `md`）、`--overwrite`、`--strict`、`--no-cache`、`-s, --server <url>`、`--source <platform>`、`-t, --token <token>`、`--json`

#### `acanthis config <action> [key] [value]`

管理本地持久化配置文件。

- 支持动作：
  - `acanthis config path [--json]` — 输出配置文件路径
  - `acanthis config list [--json]` — 列出已保存配置与最终生效配置
  - `acanthis config get <key> [--json]` — 读取单个配置项
  - `acanthis config set <key> <value> [--json]` — 原子写入更新配置项
  - `acanthis config reset [--json]` — 删除本地配置文件恢复默认
- 允许的配置键白名单：`serverUrl`、`token`、`defaultSource`、`outputDir`

## 配置优先级与环境变量

配置按以下 4 级优先级生效（从高到低）：

1. **CLI 显式参数**（`--server`、`--token`、`--source`、`--output`）
2. **环境变量**（空字符串自动忽略）：
   - `ACANTHIS_SERVER_URL`
   - `ACANTHIS_API_TOKEN`
   - `ACANTHIS_SOURCE`
   - `ACANTHIS_OUTPUT_DIR`
   - `ACANTHIS_CACHE_DIR`（可选覆盖本地透明章节缓存目录；Windows 默认为 `%LOCALAPPDATA%\acanthis\cache`，macOS / Linux 默认为 `${XDG_CACHE_HOME:-~/.cache}/acanthis`）
3. **用户配置文件**：
   - Windows：`%APPDATA%\acanthis\config.json`
   - macOS / Linux：`${XDG_CONFIG_HOME:-~/.config}/acanthis/config.json`
4. **内置默认值**：
   - `serverUrl`：`http://localhost:5301`
   - `defaultSource`：`linovelib`
   - `outputDir`：`.`
   - `token`：未设置

## 退出码说明

| 退出码 | 含义                                                                          |
| ------ | ----------------------------------------------------------------------------- |
| `0`    | 执行成功                                                                      |
| `1`    | 运行期错误、网络错误、鉴权失败（`401`）、`--strict` 中止或非 TTY 无子命令调用 |
| `2`    | CLI 参数无效、输入校验失败或配置文件错误（`CliConfigError`）                  |
