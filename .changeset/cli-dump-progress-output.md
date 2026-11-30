---
"@acanthis-dec/cli": patch
---

优化 `acanthis dump` 与 `acanthis grep --fetch` 的实时进度输出：

- `dump` 启动时立即输出元数据拉取、总卷数、总章数与目标路径，逐章输出百分比及 `written (cached/fetched)` 状态，并对连续跳过的已存在章节按批次汇报进度与最终耗时统计；
- 非 `--json` 模式将进度直接输出至 `stdout` 便于 Agent 与终端实时观察，`--json` 模式保持 `stdout` 仅输出单行 JSON、进度输出至 `stderr`。
