# Orca 云效综合面板插件

![Orca 云效 AI 研发交付副驾驶](assets/cover.png)

在 Orca 右侧栏与宽屏编辑器中打造一站式阿里云云效（中心站 `https://openapi-rdc.aliyuncs.com`）AI 研发交付副驾驶，深度打通 Orca 工作区、Agent、Hooks、MCP 与自定义编辑器：

- **聚焦收件箱（Focus）**：智能聚合待立即处理的阻塞（仅保留最新且 14 天内失败的 CI）、并行工作区（自动标红失效工作区）、待审 PR 与未完成工作项；支持**一键标记完成、持久化删除/忽略、恢复全部、一键清理过时记录**及导出宽屏看板。
- **工作项（Projex）**：需求/任务/缺陷浏览、编号搜索、迭代筛选、快捷修改状态与负责人、新建与编辑、评论、子工作项、历史 Agent 会话恢复与批量并发派发。
- **代码 PR（Codeup）**：自动匹配本地 Git 仓库，支持 PR 列表、提交历史、保护分支规则、Diff 预览、行内评论（支持多行范围）、评审、合并、本地分支体检、从 Git 生成草稿及「一键让 Agent Review / 修复评论」。
- **流水线（Flow CI/CD）**：流水线列表与运行历史、手动触发（含自定义 `envs`）、Stage/Job 日志剥离 ANSI 与全量导出、失败重试/运行中终止、**人工卡点审批（通过/拒绝/手动触发/跳过）**与**构建产物列表**。
- **DevOps 扩展服务（TestHub / AppStack / Packages）**：测试管理用例与测试计划查询（一键让 Agent 生成自动化测试）、应用交付环境与发布单、制品仓库检索与坐标复制。
- **内置 MCP Server & Hooks**：声明式注册 `alibabacloud-devops-mcp-server` 与 4 个 `onError: "pass"` 生命周期 Hooks（自动关联工作项、Agent 环境变量注入、可选 PAT 桥接与 Prompt 增强、`git push` 完成通知）。
- **宽屏研发看板（`.yunxiao-board.json`）**：支持在 Orca 编辑器标签页中打开迭代看板、双栏 Diff 对比与流水线 DAG 视图。

插件基于 Orca Manifest v2（`trusted-worker` + 无构建步骤 declarative TSX `ui: "components"`），`engines.orca >= 1.4.276`。

## 安装与更新

### 从 Orca 社区插件市场安装（推荐）

[在 Orca 中打开并安装](https://orca.dev/plugins/kumopixel-studio.yunxiao-panel?catalog=community)

也可以在 Orca 客户端中前往 `Settings → Plugins → Add marketplace`，添加社区插件源 `https://github.com/stablyai/orca-community-plugins.git`（ref: `main`），然后搜索 `kumopixel-studio.yunxiao-panel` 安装。收录状态可在 [Orca 插件目录状态页](https://orca.dev/plugins/kumopixel-studio/orca-yunxiao-panel) 查看。

### 从 GitHub 命令行安装

```powershell
# 查看插件权限并获取审批指纹
orca plugin install kumopixel-studio/orca-yunxiao-panel

# 确认权限后带上指纹安装（默认安装最新 vX.Y.Z 版本标签）
orca plugin install kumopixel-studio/orca-yunxiao-panel --approve <fingerprint>
```

也可以指定版本安装：

```powershell
orca plugin install kumopixel-studio/orca-yunxiao-panel@v1.0.3 --approve <fingerprint>
```

### 从本地源码目录安装 / 更新

```powershell
orca plugin validate . --json
orca plugin install . --approve <fingerprint>

# 本地已安装插件更新
orca plugin update local.yunxiao-panel
```

### 支持云效 Region 版（专属实例域名）

除中心站（`openapi-rdc.aliyuncs.com`）外，插件也支持云效 Region 版（如 `https://<org>-<region>.devops.aliyuncs.com`）：

- 在连接页「Region 版」填写实例访问域名（OpenAPI 地址与 Web 域名相同），可点击 **浏览器授权登录（OAuth）** 一键完成 OAuth 2.0 授权码 + PKCE 授权（自动完成动态客户端注册与令牌刷新）。
- 也可使用 Region 版个人访问令牌（PAT）连接，此时组织 ID 可留空（自动填充占位值）。
- 插件会自动移除 OpenAPI 请求路径中的 `/organizations/{organizationId}` 段（与阿里云官方 MCP Server 行为一致）；所有令牌与 OAuth 凭证仅保存在 Orca 加密存储（`secrets`）中，不落明文文件。

## 界面预览

| 聚焦收件箱 & Agent 工作区闭环 | Codeup PR 评审 & Flow 人工卡点 |
| --- | --- |
| ![聚焦收件箱](assets/screenshot-focus.png) | ![Codeup PR 与 Flow 流水线](assets/screenshot-pr-flow.png) |

| 宽屏研发看板（迭代看板 / 双栏 Diff / 流水线 DAG） | DevOps 全域扩展 & MCP / Hooks 配置 |
| --- | --- |
| ![宽屏研发看板](assets/screenshot-board.png) | ![DevOps 扩展与 MCP Hooks](assets/screenshot-devops-mcp.png) |

## 快捷键与命令

| 快捷键 | 命令 | 作用域 |
| --- | --- | --- |
| `Mod+Shift+Y` | `yunxiao.showStatusSummary`（打开聚焦状态摘要） | `global` |
| `Mod+Alt+P` | `yunxiao.createPrFromCurrentBranch`（从当前分支发起 PR） | `workspace` |
| `Mod+Alt+F` | `yunxiao.triggerMatchedPipeline`（触发当前分支流水线） | `workspace` |

另外在命令面板中提供 `yunxiao.openCurrentWorkitem` 与 `yunxiao.generateReport`。

## 连接配置与云效 PAT 权限对照

| 模块 / 能力 | 所需云效 PAT 权限范围 | 缺权限时表现 |
| --- | --- | --- |
| 连接与当前用户 | 组织管理：用户只读 | 连接校验必填 |
| 工作项浏览、迭代筛选、创建工作区 | 项目协作（Projex）：工作项只读、项目/迭代只读 | 迭代/成员接口 403 自动降级 |
| 新建/更新工作项 / 标记完成 / 评论 | 项目协作（Projex）：工作项读写、评论读写 | 点击写入时提示补充对应权限 |
| 代码 PR / 提交历史 / 保护分支 | 代码管理（Codeup）：代码库只读、合并请求只读 | 对应视图展示 403 权限提示 |
| 新建 PR / 评审 / 合并 / 行内评论 | 代码管理（Codeup）：合并请求读写 | 仅写入动作提示缺权限 |
| 流水线列表 / 详情 / 日志 / 产物 | 流水线（Flow）：流水线只读 | 流水线页签展示 403 权限提示 |
| 触发 / 重试 / 终止 / 人工卡点审批 | 流水线（Flow）：流水线读写 / 运行 / 审批权限 | 仅动作触发时提示缺权限 |
| TestHub / AppStack / Packages | 对应模块只读权限 | 403/404 优雅降级并附权限说明 |

## MCP Server 与 Hooks 说明

- 插件在 `orca-plugin.json` 中注册了本地 stdio MCP：`npx -y alibabacloud-devops-mcp-server`（manifest 不含任何密钥）。
- 在「多组织与模板」页可按需开关：
  - `enableHooksEnvInjection`（默认开启）：向 Agent 进程注入 `YUNXIAO_ORG_ID`、`YUNXIAO_WORKITEM_ID`、`YUNXIAO_SERIAL` 等非敏感上下文变量。
  - `enableMcpTokenBridge`（默认关闭）：显式开启后，向 Agent 进程注入加密保存的 `YUNXIAO_ACCESS_TOKEN`，使内置云效 MCP 开箱即用。
  - `enablePromptAutoEnrich`（默认关闭）：显式开启后，当自动派发的 Prompt 提及已关联工作项编号时自动附带精简上下文。
- 也提供云效官方远程 MCP URL 一键复制：`https://openapi-rdc.aliyuncs.com/ai/mcp`。

## 安全说明

- PAT 与 OAuth 令牌（含刷新凭证）仅存储在 Orca 加密 secrets 文件中；若 `secrets.protection` 为 `unavailable`，拒绝保存且绝不退回明文存储。
- 所有日志、错误提示与终端回填文本均过滤令牌。
- 全部 4 个 Orca Hooks 均配置 `"onError": "pass"`，网络离线或异常绝不阻塞用户操作。
- SWR 离线缓存（`yunxiao.swrCache`）仅保存非敏感的项目/工作项/PR/流水线摘要。

## 开发校验命令

```powershell
orca plugin types .
orca plugin validate . --json
orca plugin check . --json
orca plugin test .
```

## 免责声明与开源协议

本项目为社区独立开发维护的第三方开源插件，**非阿里云 / 云效（Yunxiao）官方出品，亦非 Orca / StablyAI 官方插件**，仅通过用户自行配置的个人访问令牌（PAT）调用云效公开 OpenAPI。

本项目基于 [MIT License](LICENSE) 开源。
