# Changelog

## v1.1.0 (2026-12-28)
- **支持云效 Region 版与浏览器 OAuth 登录**（PR #2 by @lumeijin）：
  - 当 `apiBaseUrl` 指向非中心站 Region 实例域名时自动移除 `/organizations/{organizationId}` 路径段，兼容 Region 版 OpenAPI。
  - 新增浏览器 OAuth 2.0 登录流程（Authorization Code + PKCE S256 + DCR + 回环回调），访问令牌与刷新凭据仅保存于 Orca 加密存储，过期前自动刷新。
  - 在 `ConnectView` 中支持切换中心站与 Region 实例域名。
- **自动化 CI/CD、免费 AI 审查与无感发版**：
  - 增强 `ci.yml` 校验（新增 `scripts/verify-repo.mjs` 检查 Manifest、模板与面板零 `node:*` 边界）。
  - 新增 `.github/workflows/ai-review.yml`：使用 **GitHub Models**（内置免费 `models: read`，无需外部 API Key）自动审查 PR diff、强制敏感路径高风险兜底，低风险且 CI 全绿自动 Squash 合并，高风险支持维护者回复 `/merge` 合并。
  - 新增 `.github/workflows/auto-release.yml`：合并到 `main` 后按 Conventional Commits 自动递增 `orca-plugin.json` 版本、更新 `CHANGELOG.md`、打 `v*` tag 并打包发布 GitHub Release。

## v1.0.3 (2026-12-26)
- **公开发布视觉资产（Catalog Ready）**：
  - 新增品牌应用图标 `assets/icon.png`（384×384 PNG，218 KB），并同步挂载至 `customEditors` 与 `newFiles` 菜单图标。
  - 新增 16:10 封面主图 `assets/cover.png`（1600×1000 PNG，880 KB）与 4 张功能展示截图（`screenshot-focus.png`、`screenshot-pr-flow.png`、`screenshot-board.png`、`screenshot-devops-mcp.png`，全部 1600×1000 且均使用脱敏示例数据，总体积 1.91 MB）。
  - 更新 `README.md` 顶部封面与「界面预览」画廊，并在 GitHub Release 打包流程中纳入 `assets/` 目录。

## v1.0.2 (2026-12-26)
- **聚焦全类型聚合与按类型完成**：`loadFocusInbox` 并行聚合 `Req / Task / Bug` 三个类别并按更新时间去重排序；在聚焦页一键「标记完成」时按工作项自身类型查询工作流完成状态，避免缺陷/任务复用需求状态 ID。
- **自动关联 Hook 跨类型匹配**：`workspace.create.after` 新增按分支前缀（`fix/`/`bug/`/`hotfix/` 优先 `Bug`，`task/` 优先 `Task`）跨类型检索关联工作项。
- **设置实时同步与体检增强**：`subscribeSettingsChanges` 实时监听 `enableHooksEnvInjection`、`enableMcpTokenBridge`、`enablePromptAutoEnrich`；权限体检中心新增 `AI Hooks 与内置 MCP 状态` 检查项。
- **PR 与流水线详情直出宽屏看板**：在 PR 详情操作栏新增「双栏 Diff 看板」导出按钮，在流水线运行详情标题栏新增「导出宽屏 DAG 看板」按钮，并让聚焦页导出的看板自动携带当前 PR Diff 快照。

## v1.0.1 (2026-12-26)
- **修复返回页签错位问题**：
  - 移除 `FocusView`、`WorkspaceContextBar`、`WorkItemDetailView`、`ChangeRequestDetailView` 与 `submitCreateChangeRequest` 在跨模块打开详情/新建表单时强行改写 `activeModule` 的行为，确保从哪个 Tab 打开就返回哪个 Tab，并显示准确的返回文案（如 `← 返回聚焦`、`← 返回工作项详情`、`← 返回 PR 详情`）。
  - 在 `src/state/core.ts` 中新增内存态 `activeModuleOverrideAtom`（锁定当前页签，避免异步 `storage` 同步回滚）与 `detailBackStackAtom`（支持工作项 ↔ PR ↔ 流水线多层详情返回栈）。
  - 调整 `src/panel.tsx` 渲染优先级使 `WorkspaceComposerView` 始终位于工具子视图之上（修复从 `DevOpsView` 点击「生成自动化测试」或从 `ReportView` 点击「让 Agent 润色」后返回路径丢失），并为各 `<Tabs>` 补充唯一 `key`。
  - 新增聚焦/工作项/PR 三条完整跨模块往返回归测试。

## v1.0.0 (2026-12-26)
- **聚焦收件箱彻底修复（消除过时/无法删除/无法完成）**：
  - Flow CI 失败聚合改为拉取最近运行（`status: 'all'`）并按 `pipelineId` 仅保留**最新一次且 14 天内失败**的记录，彻底消除已被修复或数周前的历史失败噪声。
  - 分配给我的工作项默认过滤已完成/已关闭/已解决等终态条目，提供「显示已完成 (N)」切换按钮。
  - 所有聚焦卡片新增持久化**「删除/忽略」**（`yunxiao.focusDismissed`），底部提供「恢复全部」。
  - 工作项与并行推进工作区卡片新增一键**「标记完成」**（调用 `yunxiao.updateWorkitem` 并可自动解除失效关联）与**「移除关联」**（`orca.unlinkWorkspace`）。
  - 并行工作区自动检测已不存在的本地工作区并标红「工作区已失效」，顶部新增一键**「清理过时」**。
- **原生 MCP Server 与 Orca 生命周期 Hooks**：
  - 声明 `contributes.mcpServers` 注册内置云效 MCP Server（`alibabacloud-devops-mcp-server`），零明文密钥；「多组织与模板」页新增官方远程 MCP URL 复制与开关指引。
  - 新增 4 个 `onError: "pass"` 生命周期 Hooks：`workspace.create.after`（按分支编号自动关联工作项）、`agent.launch.before`（注入 `YUNXIAO_ORG_ID` / `YUNXIAO_WORKITEM_ID` / `YUNXIAO_SERIAL`，可选显式开启 `enableMcpTokenBridge` 桥接 PAT）、`agent.prompt.before`（可选自动附加工作项摘要）、`agent.tool.after`（检测 `git push` 完成并提示发起 PR）。
- **Flow 人工卡点审批与产物 + Codeup 深度增强**：
  - Flow 流水线运行详情支持 `WAIT`/`WAITING`/`MANUAL`/`INIT` 人工卡点操作（通过审批 / 拒绝 / 手动触发 / 跳过）以及构建产物列表展示与下载/复制路径。
  - Codeup 代码库新增懒加载「提交历史」与「保护分支规则」视图；PR 行内评论支持可选结束行号（多行范围标记）。
- **全新 DevOps 扩展服务（TestHub / AppStack / Packages）**：
  - 新增「DevOps 扩展服务」工具视图：测试管理（用例库查询 / 测试计划浏览 / 一键让 Agent 生成自动化测试）、应用交付（应用列表 / 环境与发布单状态）、制品仓库（仓库类型筛选 / 制品坐标一键复制），403/404 优雅降级并附权限提示。
- **体验、快捷键、SVG 品牌图标、SWR 离线缓存与宽屏研发看板**：
  - 更新侧栏面板为内联 SVG 品牌云盾图标，新增全局/工作区快捷键（`Mod+Shift+Y`、`Mod+Alt+P`、`Mod+Alt+F`）。
  - 新增轻量级本地 SWR 离线缓存（`yunxiao.swrCache`），断网时自动展示快照并提示离线横幅。
  - 新增 `.yunxiao-board.json` 宽屏交互自定义编辑器（`editor/board.html`）与新建文件模板，支持**迭代看板 / 双栏 Diff / 流水线 DAG** 三视图及实时同步云效数据。
- **Catalog 就绪与自动发布 CI**：
  - 补全 `author` / `repository` / `homepage` 元数据，`engines.orca` 升级至 `>=1.4.276`；GitHub Actions 新增 tag 触发的自动打包发布 Release 任务。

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
