# Orca 云效综合面板插件

在 Orca 右侧栏提供统一的「云效」面板，一站式集成阿里云云效（中心站 `https://openapi-rdc.aliyuncs.com`）三大研发协作模块，并与 Orca 工作区 / Agent 工作流深度打通：

- **工作项（Projex）**：浏览需求 / 任务 / 缺陷，支持迭代筛选、详情页快捷修改状态与负责人、新建工作项（支持选择与搜索负责人）、发表评论、创建/关联 Orca 工作区并启动 Agent。
- **代码 PR（Codeup）**：根据当前 Orca 工作区 Git remote 自动匹配云效代码库，支持 PR 列表、详情与 Diff 预览、评论、评审通过/不通过、二次确认合并、新建 PR，以及「一键让 Agent Review」。
- **流水线（Flow CI/CD）**：查看流水线与运行历史、手动触发运行（支持指定分支与备注）、查看 Stage/Job 状态与任务日志（点击展开/收起、刷新、复制）、失败重试 / 运行中终止，以及「一键让 Agent 排查报错」。

插件基于 Orca Manifest v2（`trusted-worker` + 无构建步骤 declarative TSX `ui: "components"`），不修改 Orca 本体，不占用预留的 `contributes.taskSources`；所有云效 API 请求仅在 worker 内发起，面板自身无网络权限。

## 安装与更新

### 从 GitHub 安装（推荐）

```powershell
# 查看插件权限并获取审批指纹
orca plugin install kumopixel-studio/orca-yunxiao-panel

# 确认权限后带上指纹安装（默认安装最新 vX.Y.Z 版本标签）
orca plugin install kumopixel-studio/orca-yunxiao-panel --approve <fingerprint>
```

也可以指定版本安装：

```powershell
orca plugin install kumopixel-studio/orca-yunxiao-panel@v0.5.0 --approve <fingerprint>
```

### 从本地源码目录安装 / 更新

```powershell
orca plugin validate <插件目录>
orca plugin install <插件目录> --approve <fingerprint>

# 本地开发更新
orca plugin update local.yunxiao-panel
```

安装完成后，在 Orca 右侧栏点击「云效」图标，或运行 `orca plugin open kumopixel-studio.yunxiao-panel`（本地安装为 `local.yunxiao-panel`）。

## 连接配置与云效 PAT 权限对照

在「云效」面板未连接表单中填写 **组织 ID（`organizationId`）** 与 **个人访问令牌（PAT）**。面板支持**按模块渐进授权**：如果 PAT 只开了部分模块或只读权限，未授权的写入或模块会给出清晰的 403 权限提示，不影响其他已授权模块使用。

| 模块 / 能力 | 所需云效 PAT 权限范围 | 缺权限时表现 |
| --- | --- | --- |
| 连接与当前用户 | 组织管理：用户只读 | 连接校验必填 |
| 工作项浏览、迭代筛选、创建工作区 | 项目协作（Projex）：工作项只读、项目/迭代只读 | 迭代/成员接口 403 自动降级 |
| 新建工作项 / 改状态与负责人 / 评论 | 项目协作（Projex）：工作项读写、工作项评论读写、组织成员只读 | 点击写入时提示补充对应写权限 |
| 代码 PR 列表 / 详情 / Diff / Agent Review | 代码管理（Codeup）：代码库只读、合并请求只读 | PR 页签展示 403 权限提示 |
| 新建 PR / PR 评论 / 评审 / 合并 | 代码管理（Codeup）：合并请求读写（及目标分支合并权限） | 仅写入动作提示缺权限 |
| 流水线列表 / 运行详情 / 日志 / Agent 排错 | 流水线（Flow）：流水线只读 | 流水线页签展示 403 权限提示 |
| 触发运行 / 重试任务 / 终止任务 | 流水线（Flow）：流水线读写 / 运行权限 | 仅触发/重试/终止提示缺权限 |

### Orca 插件能力（`capabilities`）

- `secrets:own`：加密保存云效 PAT（`yunxiao.pat`）。
- `storage:own`：保存当前模块/筛选偏好、用户缓存及「工作项 ↔ Orca 工作区」关联记录。
- `settings:own`：读写插件设置项 `organizationId`、`pageSize`。
- `workspace:read`：读取 Orca 项目、已有工作区及当前聚焦工作区（也用于 Codeup 仓库自动匹配与分支预填）。
- `workspace:write`：打开已关联的 Orca 工作区（`workspace.open`）。
- `workspace:create`：从工作项或 PR 新建分支与 Git Worktree 工作区（`workspace.create`）。
- `agent:launch`：在工作区中启动 Agent 并注入工作项实现、PR Code Review 或 CI 失败排错 Prompt（`agent.launch`）。

### 安全说明

- 个人访问令牌仅保存在 Orca 加密 secrets 文件中；若 `secrets.protection` 为 `unavailable`，拒绝保存且绝不退回明文存储。
- 所有错误提示与 `orca plugin logs` 输出均会过滤令牌；连接成功后立即清空内存输入框。
- 令牌失效（HTTP 401）时提示重新填写令牌，保留组织 ID 与已保存偏好。
- 合并 PR 需显式勾选「我确认执行合并操作」后才可提交。

## 功能概览

### 1. 工作项（Projex）
- 统一顶部模块页签（工作项 / 代码 PR / 流水线）、**当前工作区上下文条**（自动按关联或分支名识别工作项与 PR，停留在 `main`/`master` 且无关联时自动隐藏）与右上角「连接与账号」菜单（查看组织 ID、更换令牌、两步确认断开连接）
- 项目选择（20+ 项目自动显示名称/代号搜索框）、分段式类型切换（需求 / 任务 / 缺陷）与轻量预设筛选（全部 / 分配给我 / 我创建的 / 已关联）
- 可展开的「筛选」抽屉（按需展示迭代与状态筛选并显示已选数量）与「视图与列设置」抽屉（列表 / 表格 / 按状态分组、排序、自定义持久化列与一键恢复默认）
- 卡片采用左对齐标题与左右分栏元信息布局，单页结果自动精简分页栏；详情页采用突出头部卡片与 2 列快捷更新（状态 / 负责人，含「指派给我」），支持 Markdown/富文本描述与评论、发表评论（`Ctrl/Cmd + Enter`）、**一键「发起 PR」** 并反显关联 PR
- 一键创建工作区 / 已有工作区启动 Agent / 关联工作区（实时同步 Orca 工作区切换与创建/移除事件、分支名合法性校验、Prompt 重置默认，以及**可选勾选启动开发时自动流转「进行中」并指派给我**）、复制编号与建议分支名
- 顶部「新建」支持创建工作项、选择与搜索负责人（默认当前用户，支持草稿暂存与一键清空）

### 2. 代码 PR（Codeup）
- 自动读取当前聚焦 Orca 工作区的 `git remote get-url origin` 匹配云效代码库（支持 SSH 与 HTTPS URL）
- 支持按代码库、2 列状态/视角筛选及标题搜索，展示筛选标签与一键重置；卡片清晰呈现源/目标分支标签、评审进度、评论数及浏览器外链打开
- 详情页拆分为 **「概览 / 变更 / 评论」** 三个页签：概览展示元信息、**关联工作项一键跳回**、中文评审人状态徽章与描述；变更展示折叠式 Diff 预览（含增删行统计与复制路径）；评论展示全局与行内评论
- 支持发表全局评论、提交评审意见（通过 / 不通过）、二次确认合并（Merge Commit / Squash / Rebase / FF-Only，冲突/卡点未通过警示，可选删除源分支），合并后弹出 **「收尾提示」条** 可一键推进关联工作项状态并记录合并评论
- 顶部「新建 PR」自动预填当前工作区分支为源分支、默认分支为目标分支，支持刷新分支、同分支内联校验及评审人搜索；从工作项发起时自动预填规范标题、描述与关联记录，并可选发表工作项关联评论
- 一键「让 Agent Review」：汇总 PR 描述、Diff 摘要与已有评论生成 Code Review Prompt；存在未解决评论时支持一键 **「让 Agent 改评审意见」** 定向启动对应分支工作区修复

### 3. 流水线（Flow）
- 按名称搜索流水线（自动翻页拉取最多 150 条），支持选择「**全部流水线**」汇总查看所有流水线近期运行记录或切换单条流水线查看完整历史，并采用分段式状态切换（全部 / 运行中 / 成功 / 失败）
- 顶部快捷「触发」联动折叠式「手动触发运行」（全部视图下可选择目标流水线，自动预填当前工作区分支并映射代码源 `runningBranchs`，支持备注）
- 运行详情展示 Stage 进度摘要、智能默认展开失败/运行中阶段、实时耗时与 **每 10 秒自动刷新开关**（面板隐藏或结束时自动停止），支持点击展开/收起任务日志（超长保留末尾 48,000 字符）、无闪烁刷新与复制日志（剪贴板上限 128 KB）
- 支持失败任务「重试」、运行中任务两步确认「终止」
- 失败任务一键「让 Agent 排查报错」：提取末尾失败日志与阶段/分支信息生成排错 Prompt，直接交由本地 Agent 定位修复

## 开发校验命令

```powershell
orca plugin types .
orca plugin validate . --json
orca plugin check . --json
orca plugin test .
```
