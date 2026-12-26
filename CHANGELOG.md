# Changelog

## v0.6.0 (2026-12-26)
- **聚焦收件箱（My Focus）**：新增跨模块「聚焦」页签，聚合阻塞（等待确认的 Agent、冲突/未解决评论 PR、失败 CI）、并行推进工作区、待我评审 PR 与分配给我的工作项。
- **Agent 实时感知与后台闭环**：订阅 `agent.status.changed`、`workspace.changed`，新增状态栏摘要（`statusBarItems`）、命令面板快捷入口（5 个命令）、桌面通知与触发流水线后台完成监听。
- **双向 AI 与防呆**：PR 发起页支持「本地分支体检」「从 Git 生成 PR 草稿」「手动输入分支」「多评审人选择」；PR 详情支持 CI CheckRun 与分支流水线内嵌、Diff 行内评论、评论已解决/重开、关闭/重开 PR、在编辑器打开文件、导出 `.patch` 及从 Agent 终端回填 Review 意见。
- **批量并发编排 & 团队化能力**：支持工作项多选批量并发创建 Worktree 与启动 Agent；新增权限体检、研发日报/周报导出与 Agent 润色、Orca 定时巡检模板、多组织 Profile、项目上下文自动绑定、自定义 Prompt 模板及私有化部署端点配置。
- **P0 修复与性能优化**：工作项支持 `serialNumber` 编号搜索、已合并 PR 回退 commit-SHA Diff 对比、评论不再过滤已解决项、Flow 日志剥离 ANSI 并支持全量导出与自定义 `envs`、全部流水线汇总增加 45s 缓存、GET 429/502/503/504 指数退避重试、SSH 工作区跳过本地 Git 检查、组织切换清理全量缓存。
- **架构重构**：拆分 `src/worker.ts` 至 `src/worker/*`，抽离 `src/state/core.ts` 与 `src/focus-state.ts`，扩展 `ORCA_AGENT_OPTIONS` 至 26 个 Agent，并补充 GitHub Actions CI 配置。

## v0.5.0
- 实现「工作项 ↔ 工作区 ↔ PR ↔ 流水线」闭环联动（上下文条、发起 PR、未解决评审意见修复、合并后收尾条）。

## v0.4.0
- 全新 UI 重设计、可靠性改进与「全部流水线」汇总视图。

## v0.3.2
- 首个完整版本，集成 Projex 工作项、Codeup PR 与 Flow 流水线。
