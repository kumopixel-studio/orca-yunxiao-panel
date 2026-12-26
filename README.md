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
orca plugin install kumopixel-studio/orca-yunxiao-panel@v0.6.0 --approve <fingerprint>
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

- `secrets:own`：加密保存云效 PAT（`yunxiao.pat` 与多组织 Profile 令牌）。
- `storage:own`：保存当前模块/筛选偏好、用户缓存、项目绑定、Profile 元数据及工作项关联记录。
- `settings:own`：读写插件设置项（`organizationId`、`pageSize`、`apiBaseUrl`、`webBaseUrl`、`defaultAgent`、`enableNotifications`、`autoRefreshOnTrigger` 与自定义 Prompt 模板）。
- `workspace:read`：读取 Orca 项目、已有工作区（含 Agent 状态）及当前聚焦工作区。
- `workspace:write`：打开工作区、在编辑器打开文件（`editor.open`）及聚焦 Agent 终端（`terminal.focus`）。
- `workspace:create`：从工作项或 PR 创建（含批量并发创建）分支与 Git Worktree 工作区。
- `agent:read`：监听 `agent.status.changed` 并读取当前工作区活跃 Agent 状态。
- `agent:launch`：启动 Agent 或恢复历史 Agent 会话（`agent.resume`）。
- `terminal:read`：在用户主动点击时读取 Agent 终端输出以回填 PR Review 评论草稿（输出均经令牌脱敏）。
- `notifications:show`：当关联工作区 Agent 完成/等待确认或触发流水线结束时发送桌面通知（可在设置关闭）。
- `history:read`：在工作项详情读取关联工作区的最近 Agent 历史会话以便恢复。
- `automation:read` / `automation:write`：管理 Orca 定时巡检自动化任务模板。

### 状态栏与命令面板

- **状态栏摘要**：实时显示当前工作区关联工作项、Agent 状态（运行中 / 需确认 / 已完成）或触发流水线结果。
- **快捷命令（5 个）**：`云效：查看研发状态摘要`、`定位当前工作区工作项`、`从当前分支发起 PR`、`触发当前分支流水线`、`生成研发日报/周报`。

### 安全说明

- 个人访问令牌仅保存在 Orca 加密 secrets 文件中；若 `secrets.protection` 为 `unavailable`，拒绝保存且绝不退回明文存储。
- 所有错误提示与 `orca plugin logs` 输出均会过滤令牌；连接成功后立即清空内存输入框。
- 令牌失效（HTTP 401）时提示重新填写令牌，保留组织 ID 与已保存偏好。
- 合并 PR 需显式勾选「我确认执行合并操作」后才可提交。

## 功能概览

### 0. 聚焦收件箱（My Focus）与产品工具箱
- 聚合「需立即处理（Agent 等待确认 / 冲突或未解决评论 PR / 失败 CI）」「并行推进中的工作区」「待我评审的 PR」「分配给我的工作项」
- **多选批量派发**：工作项列表支持多选并按并发度（1–5）批量创建 Worktree 与启动 Agent
- **权限体检中心**：一键检测 Auth / Projex / Codeup / Flow / Orca 能力就绪状态，附云效 PAT 设置外链
- **研发日报 / 周报**：自动汇总工作项、PR 与流水线运行生成 Markdown，支持复制、保存 `.md` 与「让 Agent 润色」
- **定时巡检模板**：基于 Orca Automations 一键创建待审 PR 提醒、失败 CI 诊断与高优缺陷巡检
- **多组织 Profile / 项目级上下文自动绑定 / 自定义 Prompt 模板 / 私有部署端点**

### 1. 工作项（Projex）
- 统一顶部模块页签（聚焦 / 工作项 / 代码 PR / 流水线）、**当前工作区上下文条**（实时显示 Agent 状态徽章与「聚焦终端」，冷启动支持一键「识别关联」）与右上角「连接与账号」菜单
- 支持按**工作项编号**（如 `CORE-101`）直接搜索；详情页新增**浏览器外链**、**编辑标题/描述/迭代**、**子工作项加载**与**恢复历史 Agent 会话**
- 新建工作项支持选择**所属迭代**与**优先级**

### 2. 代码 PR（Codeup）
- 自动适配已合并 PR 的 commit-SHA Diff 对比；评论拉取保留已解决项并支持「全部 / 仅未解决」筛选
- 详情页支持 **CI 检查（ciCheckList）与分支流水线内嵌**、**关闭/重开 PR**、Diff **在编辑器打开**、**导出 `.patch`**、**发表行内评论**、**标记已解决/重新打开**，以及**从 Agent 终端回填 Review 意见**
- 新建 PR 支持**本地分支体检**（未提交 / 未 push / 落后主干）、**从 Git 生成草稿**、**手动输入分支**与**多评审人标签选择**

### 3. 流水线（Flow）
- 日志自动**剥离 ANSI 颜色码**，支持**导出完整 `.log` 文件**（上限 1MB）与**浏览器外链**
- 手动触发支持自定义环境变量（`KEY=VALUE`），触发后自动开启实时刷新并后台监听完成通知
- 全部流水线汇总增加 45 秒缓存，自动匹配并置顶当前仓库相关流水线，运行卡片展示分支信息

## 开发校验命令

```powershell
orca plugin types .
orca plugin validate . --json
orca plugin check . --json
orca plugin test .
```
