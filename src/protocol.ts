// Panel <-> worker protocol, shared DTOs, and UI preference definitions.
// Keep this file free of runtime imports from 'orca' or 'node:*'.

export type PanelModule = 'focus' | 'workitems' | 'pr' | 'pipelines'
export type WorkitemCategory = 'Req' | 'Task' | 'Bug'
export type PresetFilter = 'all' | 'assignedToMe' | 'createdByMe'
export type SortField = 'gmtCreate' | 'name'
export type SortDirection = 'desc' | 'asc'
export type ViewMode = 'list' | 'table' | 'grouped'
export type CodeupStateFilter = 'all' | 'opened' | 'merged' | 'closed'
export type CodeupRoleFilter = 'all' | 'authored' | 'reviewing'
export type CodeupMergeType = 'no-fast-forward' | 'squash' | 'rebase' | 'ff-only'
export type FlowStatusFilter = 'all' | 'RUNNING' | 'SUCCESS' | 'FAIL'
export type ToolView = 'diagnostics' | 'report' | 'automations' | 'profiles' | 'batch' | 'devops' | null

export type ColumnKey =
  | 'serialNumber'
  | 'subject'
  | 'status'
  | 'assignedTo'
  | 'gmtModified'
  | 'sprint'
  | 'versions'
  | 'labels'
  | 'creator'
  | 'workitemType'

export type ColumnMeta = {
  key: ColumnKey
  label: string
  defaultVisible: boolean
}

export const ALL_COLUMNS: readonly ColumnMeta[] = [
  { key: 'serialNumber', label: '编号', defaultVisible: true },
  { key: 'subject', label: '标题', defaultVisible: true },
  { key: 'status', label: '状态', defaultVisible: true },
  { key: 'assignedTo', label: '负责人', defaultVisible: true },
  { key: 'gmtModified', label: '更新时间', defaultVisible: true },
  { key: 'sprint', label: '迭代', defaultVisible: false },
  { key: 'versions', label: '版本', defaultVisible: false },
  { key: 'labels', label: '标签', defaultVisible: false },
  { key: 'creator', label: '创建人', defaultVisible: false },
  { key: 'workitemType', label: '类型', defaultVisible: false }
]

export const DEFAULT_VISIBLE_COLUMNS: ColumnKey[] = [
  'serialNumber',
  'subject',
  'status',
  'assignedTo',
  'gmtModified'
]

export const MODULE_LABELS: Record<PanelModule, string> = {
  focus: '聚焦',
  workitems: '工作项',
  pr: '代码 PR',
  pipelines: '流水线'
}

export const CATEGORY_LABELS: Record<WorkitemCategory, string> = {
  Req: '需求',
  Task: '任务',
  Bug: '缺陷'
}

export const PRESET_LABELS: Record<PresetFilter, string> = {
  all: '全部',
  assignedToMe: '分配给我',
  createdByMe: '我创建的'
}

export const ORCA_AGENT_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'claude', label: 'Claude Code' },
  { value: 'codex', label: 'Codex' },
  { value: 'gemini', label: 'Gemini CLI' },
  { value: 'antigravity', label: 'Antigravity' },
  { value: 'cursor', label: 'Cursor' },
  { value: 'opencode', label: 'OpenCode' },
  { value: 'copilot', label: 'GitHub Copilot' },
  { value: 'qwen-code', label: 'Qwen Code' },
  { value: 'kimi', label: 'Kimi' },
  { value: 'codebuddy', label: 'CodeBuddy' },
  { value: 'qoder', label: 'Qoder' },
  { value: 'qoder-cn', label: 'Qoder CN' },
  { value: 'kiro', label: 'Kiro' },
  { value: 'pi', label: 'Pi' },
  { value: 'droid', label: 'Droid' },
  { value: 'devin', label: 'Devin' },
  { value: 'grok', label: 'Grok' },
  { value: 'opencode2', label: 'OpenCode 2' },
  { value: 'mimo-code', label: 'MiMo Code' },
  { value: 'omp', label: 'OMP' },
  { value: 'prime-agent', label: 'Prime Agent' },
  { value: 'muse', label: 'Muse' },
  { value: 'zcode', label: 'ZCode' },
  { value: 'dsh', label: 'DSH' },
  { value: 'jcode', label: 'JCode' },
  { value: 'hermes', label: 'Hermes' }
]

export type YunxiaoErrorCode =
  | 'not_configured'
  | 'secrets_unavailable'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'page_out_of_range'
  | 'rate_limited'
  | 'network_error'
  | 'api_error'
  | 'invalid_input'

export type YunxiaoError = {
  code: YunxiaoErrorCode
  message: string
  retryable: boolean
}

export type YunxiaoResult<T> = { ok: true; data: T } | { ok: false; error: YunxiaoError }

export type YunxiaoUser = {
  id: string
  name: string
}

export type YunxiaoOrgMember = {
  userId: string
  name: string
}

export type YunxiaoProject = {
  id: string
  name: string
  customCode: string | null
  archived: boolean
}

export type YunxiaoSprint = {
  id: string
  name: string
  status: string | null
}

export type YunxiaoStatusOption = {
  id: string
  name: string
}

export type YunxiaoLabel = {
  id: string
  name: string
}

export type WorkitemTypeOption = {
  id: string
  name: string
  categoryId: string | null
  defaultType: boolean
}

export type PromptTemplates = {
  workitem: string
  review: string
  debug: string
}

export type YunxiaoProfile = {
  id: string
  label: string
  organizationId: string
  apiBaseUrl?: string
  webBaseUrl?: string
  userName?: string | null
  updatedAt: number
}

export type ProjectBinding = {
  orcaProjectId: string
  orcaProjectName?: string | null
  projexProjectId?: string | null
  codeupRepoId?: string | null
  flowPipelineId?: string | null
  defaultAgent?: string | null
  updatedAt: number
}

export type OrcaProjectOption = {
  id: string
  name: string
  kind: 'git' | 'folder'
  hostId: string | null
  path: string
}

export type OrcaWorkspaceAgentStatus = {
  state: 'working' | 'permission' | 'done' | 'active' | 'inactive'
  unread: boolean
  terminalCount: number
  lastActivityAt: number | null
}

export type OrcaWorkspaceOption = {
  id: string
  name: string
  kind: 'worktree' | 'folder'
  projectId: string | null
  projectName: string | null
  branch: string | null
  hostId: string | null
  path: string
  agentStatus?: OrcaWorkspaceAgentStatus | null
}

export type OrcaAgentRuntime = {
  terminalId: string | null
  title: string | null
  agent: string | null
  state: 'working' | 'blocked' | 'waiting' | 'done'
  stateStartedAt: number
  sessionId?: string | null
  taskTitle?: string | null
}

export type OrcaAgentSession = {
  sessionId: string
  agent: string
  title: string
  workspaceId: string | null
  hostId: string
  branch: string | null
  createdAt: number | null
  updatedAt: number
  messageCount: number
  totalTokens: number
  running: boolean
}

export type LinkedWorkspace = {
  workspaceId: string
  name: string
  branch: string | null
  projectName: string | null
  linkedAt: number
  workitemSerial?: string | null
  workitemSubject?: string | null
}

export type LinkedPullRequest = {
  repoId: string
  localId: string
  title: string
  sourceBranch: string
  targetBranch: string
  status: string
  linkedAt: number
}

export type WorkItemSummary = {
  id: string
  serialNumber: string
  subject: string
  statusId: string | null
  statusName: string
  assignedToId: string | null
  assignedToName: string | null
  creatorId: string | null
  creatorName: string | null
  gmtCreate: number | null
  gmtModified: number | null
  sprintName: string | null
  sprintId?: string | null
  spaceId?: string | null
  parentId?: string | null
  priority?: string | null
  versions: string[]
  labels: YunxiaoLabel[]
  workitemTypeName: string | null
  categoryId: string | null
  webUrl?: string | null
}

export type WorkItemComment = {
  id: string
  authorName: string
  createdAt: number | null
  content: string
  contentFormat: 'MARKDOWN' | 'RICHTEXT' | 'TEXT'
}

export type WorkItemDetail = WorkItemSummary & {
  description: string
  descriptionFormat: 'MARKDOWN' | 'RICHTEXT' | 'TEXT'
  comments: WorkItemComment[]
  commentsError: string | null
}

// Codeup DTOs.
export type CodeupRepo = {
  id: string
  name: string
  path: string
  pathWithNamespace: string
  nameWithNamespace: string
  webUrl: string | null
  archived: boolean
}

export type CodeupBranch = {
  name: string
  defaultBranch: boolean
  protectedBranch: boolean
}

export type CodeupReviewer = {
  userId: string
  name: string
  hasReviewed: boolean
  reviewOpinionStatus: string | null
}

export type CodeupCheckRun = {
  id: string
  name: string
  status: string
  conclusion: string | null
  detailsUrl: string | null
  summary: string | null
}

export type CodeupChangeRequest = {
  localId: string
  projectId: string
  projectName: string | null
  title: string
  description: string
  sourceBranch: string
  targetBranch: string
  status: string
  authorName: string
  authorId: string | null
  reviewers: CodeupReviewer[]
  conflictCheckStatus: string | null
  allRequirementsPass: boolean | null
  ahead: number | null
  behind: number | null
  totalCommentCount: number
  unResolvedCommentCount: number
  createTime: number | null
  updateTime: number | null
  webUrl: string | null
}

export type CodeupDiffFile = {
  oldPath: string
  newPath: string
  newFile: boolean
  deletedFile: boolean
  renamedFile: boolean
  diff: string
  truncated: boolean
}

export type CodeupChangeRequestComment = {
  id: string
  authorName: string
  content: string
  commentType: 'GLOBAL_COMMENT' | 'INLINE_COMMENT'
  filePath: string | null
  lineNumber: number | null
  resolved: boolean
  createdAt: number | null
}

export type CodeupChangeRequestDetail = CodeupChangeRequest & {
  latestPatchSetBizId: string | null
  basePatchSetBizId?: string | null
  ciChecks?: CodeupCheckRun[]
  ciChecksError?: string | null
  diffs: CodeupDiffFile[]
  diffsTruncated: boolean
  diffsError: string | null
  comments: CodeupChangeRequestComment[]
  commentsError: string | null
}

export type CodeupGitPreflight = {
  isLocal: boolean
  branch: string | null
  dirty: boolean
  dirtyFiles: number
  hasUpstream: boolean
  unpushedCount: number
  behindTargetCount: number | null
  warnings: string[]
  error: string | null
}

// Flow DTOs.
export type FlowPipeline = {
  id: string
  name: string
  createTime: number | null
  matched?: boolean
  repoUrls?: string[]
}

export type FlowPipelineRunSummary = {
  runId: string
  pipelineId: string
  pipelineName?: string | null
  status: string
  triggerMode: number | null
  creator: string | null
  startTime: number | null
  endTime: number | null
  branch?: string | null
  commitId?: string | null
  webUrl?: string | null
}

export type FlowJobActionKind = 'pass' | 'refuse' | 'start' | 'skip'

export type FlowRunArtifact = {
  name: string
  filePath: string | null
  url: string | null
  source: string | null
}

export type FlowPipelineJob = {
  id: string
  name: string
  status: string
  startTime: number | null
  endTime: number | null
  actions?: string[]
}

export type FlowPipelineStage = {
  index: string
  name: string
  status: string
  jobs: FlowPipelineJob[]
}

export type FlowPipelineRunDetail = FlowPipelineRunSummary & {
  pipelineName: string | null
  stages: FlowPipelineStage[]
  artifacts?: FlowRunArtifact[]
}

export type CodeupCommit = {
  id: string
  shortId: string
  title: string
  message: string
  authorName: string
  committedDate: number | null
  webUrl: string | null
}

export type CodeupProtectedBranch = {
  id: string
  branch: string
  allowPushRoles: string[]
  allowMergeRoles: string[]
  requireReview: boolean
  minReviewers: number | null
}

export type TestHubCase = {
  id: string
  serialNumber: string
  subject: string
  priority: string | null
  status: string | null
  testRepoId: string
  updatedAt: number | null
}

export type AppStackEnv = {
  name: string
  alias: string | null
  status: string | null
}

export type AppStackChangeOrder = {
  id: string
  name: string
  envName: string | null
  status: string
  creator: string | null
  gmtCreate: number | null
}

export type AppStackApp = {
  name: string
  description: string | null
  creator: string | null
  gmtCreate: number | null
  envs?: AppStackEnv[]
}

export type PackageRepo = {
  id: string
  name: string
  type: string
  category: string | null
  url: string | null
}

export type PackageArtifact = {
  id: string
  module: string
  organization: string | null
  latestVersion: string | null
  versionCount: number | null
  updatedAt: number | null
}

export type SwrCacheSnapshot = {
  updatedAt: number
  organizationId: string
  projects?: YunxiaoProject[]
  workitems?: WorkItemSummary[]
  prs?: CodeupChangeRequest[]
  pipelines?: FlowPipeline[]
}

export type FlowJobLog = {
  content: string
  truncated: boolean
  more: boolean
}

export type DiagnosticCheckItem = {
  id: string
  group: 'auth' | 'projex' | 'codeup' | 'flow' | 'orca'
  name: string
  status: 'ok' | 'warn' | 'fail'
  detail: string
  hint?: string
}

export type OrcaAutomationSummary = {
  id: string
  name: string
  agent: string
  prompt: string
  schedule: string | null
  timezone: string
  enabled: boolean
  lastRunAt: number | null
  nextRunAt: number | null
  createdByThisPlugin: boolean
}

export type ReportData = {
  days: number
  generatedAt: number
  workitems: WorkItemSummary[]
  pullRequests: CodeupChangeRequest[]
  pipelineRuns: FlowPipelineRunSummary[]
  markdown: string
  warnings: string[]
}

export type BatchDispatchResultItem = {
  workitemId: string
  serialNumber: string
  ok: boolean
  workspaceId?: string
  error?: string
}

export type PaginationMeta = {
  page: number
  perPage: number
  total: number | null
  totalPages: number | null
  nextPage: number | null
  hasNextPage: boolean
  hitWindowLimit: boolean
}

export type ConnectionStatus = {
  configured: boolean
  organizationId: string
  hasToken: boolean
  secretsProtection: 'os-keyring' | 'unavailable'
  user: YunxiaoUser | null
  pageSize: number
  apiBaseUrl?: string
  webBaseUrl?: string
  defaultAgent?: string
  enableNotifications?: boolean
  autoRefreshOnTrigger?: boolean
  enableHooksEnvInjection?: boolean
  enableMcpTokenBridge?: boolean
  enablePromptAutoEnrich?: boolean
  promptTemplates?: PromptTemplates
  activeProfileId?: string | null
  profiles?: YunxiaoProfile[]
}

export type PanelPreferences = {
  activeModule: PanelModule
  projectId: string | null
  category: WorkitemCategory
  preset: PresetFilter
  sprintId: string | null
  sprintName: string | null
  statusIds: string[]
  statusNames: Record<string, string>
  search: string
  orderBy: SortField
  sort: SortDirection
  viewMode: ViewMode
  visibleColumns: ColumnKey[]
  onlyWithWorkspace: boolean
  syncWorkitemOnStart: boolean
  lastOrcaProjectId: string | null
  lastAgent: string
  codeupRepoId: string | null
  codeupState: CodeupStateFilter
  codeupRole: CodeupRoleFilter
  flowPipelineId: string | null
  flowStatusFilter: FlowStatusFilter
}

export const DEFAULT_PREFS: PanelPreferences = {
  activeModule: 'workitems',
  projectId: null,
  category: 'Req',
  preset: 'all',
  sprintId: null,
  sprintName: null,
  statusIds: [],
  statusNames: {},
  search: '',
  orderBy: 'gmtCreate',
  sort: 'desc',
  viewMode: 'list',
  visibleColumns: [...DEFAULT_VISIBLE_COLUMNS],
  onlyWithWorkspace: false,
  syncWorkitemOnStart: false,
  lastOrcaProjectId: null,
  lastAgent: 'claude',
  codeupRepoId: null,
  codeupState: 'opened',
  codeupRole: 'all',
  flowPipelineId: null,
  flowStatusFilter: 'all'
}

declare module 'orca' {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- declaration merging needs an interface
  interface PluginPanelEvents {
    'yunxiao.command': { commandId: string }
    'yunxiao.agentStatus': {
      workspaceId: string | null
      terminalId?: string
      title?: string
      state: 'working' | 'blocked' | 'waiting' | 'done'
      receivedAt: number
      sessionId?: string
    }
    'yunxiao.pipelineDone': {
      pipelineId: string
      pipelineName: string
      runId: string
      status: string
    }
    'yunxiao.gitPushed': {
      workspaceId: string
      serial: string | null
      branch: string | null
    }
    'yunxiao.workitemAutoLinked': {
      workitemId: string
      serial: string
      workspaceId: string
    }
  }

  // oxlint-disable-next-line typescript/consistent-type-definitions -- declaration merging needs an interface
  interface PluginRequests {
    'yunxiao.getStatus': {
      input?: Record<string, never>
      output: ConnectionStatus
    }
    'yunxiao.connect': {
      input: { organizationId: string; token: string; label?: string; apiBaseUrl?: string; webBaseUrl?: string }
      output: YunxiaoResult<{
        user: YunxiaoUser
        projects: YunxiaoProject[]
        organizationId: string
      }>
    }
    'yunxiao.disconnect': {
      input?: Record<string, never>
      output: { ok: true }
    }
    'yunxiao.listProjects': {
      input?: { keyword?: string }
      output: YunxiaoResult<{
        projects: YunxiaoProject[]
        user: YunxiaoUser
      }>
    }
    'yunxiao.listSprints': {
      input: { projectId: string }
      output: YunxiaoResult<{
        sprints: YunxiaoSprint[]
      }>
    }
    'yunxiao.listMembers': {
      input?: { query?: string }
      output: YunxiaoResult<{
        members: YunxiaoOrgMember[]
      }>
    }
    'yunxiao.listStatuses': {
      input: { projectId: string; category: WorkitemCategory }
      output: YunxiaoResult<{
        statuses: YunxiaoStatusOption[]
        source: 'workflow' | 'empty'
      }>
    }
    'yunxiao.listWorkitemTypes': {
      input: { projectId: string; category: WorkitemCategory }
      output: YunxiaoResult<{
        types: WorkitemTypeOption[]
      }>
    }
    'yunxiao.createWorkitem': {
      input: {
        projectId: string
        workitemTypeId: string
        subject: string
        description?: string
        assignedTo?: string
        sprint?: string
        parentId?: string
        priority?: string
      }
      output: YunxiaoResult<WorkItemSummary>
    }
    'yunxiao.updateWorkitem': {
      input: {
        workitemId: string
        status?: string
        assignedTo?: string
        subject?: string
        description?: string
        sprint?: string
      }
      output: YunxiaoResult<{ updated: true }>
    }
    'yunxiao.createComment': {
      input: {
        workitemId: string
        content: string
      }
      output: YunxiaoResult<{ id: string | null }>
    }
    'yunxiao.searchWorkitems': {
      input: {
        projectId: string
        category: WorkitemCategory
        preset: PresetFilter
        sprintId?: string | null
        statusIds: string[]
        search: string
        serialNumber?: string
        orderBy: SortField
        sort: SortDirection
        page: number
        perPage?: number
      }
      output: YunxiaoResult<{
        items: WorkItemSummary[]
        pagination: PaginationMeta
        observedStatuses: YunxiaoStatusOption[]
      }>
    }
    'yunxiao.getWorkitemDetail': {
      input: { workitemId: string }
      output: YunxiaoResult<WorkItemDetail>
    }
    'yunxiao.listChildWorkitems': {
      input: { projectId: string; parentId: string }
      output: YunxiaoResult<{ items: WorkItemSummary[] }>
    }
    'yunxiao.resolveContext': {
      input: {
        branch?: string | null
        serial?: string | null
        repoId?: string | null
        projectId?: string | null
      }
      output: YunxiaoResult<{
        workitem: WorkItemSummary | null
        pullRequest: CodeupChangeRequest | null
      }>
    }
    'yunxiao.runDiagnostics': {
      input?: Record<string, never>
      output: { items: DiagnosticCheckItem[]; checkedAt: number }
    }
    'yunxiao.generateReport': {
      input: {
        days: number
        projectId?: string | null
        repoId?: string | null
        pipelineIds?: string[]
      }
      output: YunxiaoResult<ReportData>
    }
    'yunxiao.listProfiles': {
      input?: Record<string, never>
      output: { profiles: YunxiaoProfile[]; activeProfileId: string | null }
    }
    'yunxiao.saveProfile': {
      input: {
        id?: string
        label: string
        organizationId: string
        token?: string
        apiBaseUrl?: string
        webBaseUrl?: string
      }
      output: YunxiaoResult<{ profiles: YunxiaoProfile[]; activeProfileId: string | null }>
    }
    'yunxiao.switchProfile': {
      input: { profileId: string }
      output: YunxiaoResult<{
        organizationId: string
        user: YunxiaoUser
        profiles: YunxiaoProfile[]
        activeProfileId: string
      }>
    }
    'yunxiao.deleteProfile': {
      input: { profileId: string }
      output: YunxiaoResult<{ profiles: YunxiaoProfile[]; activeProfileId: string | null }>
    }
    'yunxiao.getProjectBindings': {
      input?: Record<string, never>
      output: { bindings: Record<string, ProjectBinding> }
    }
    'yunxiao.saveProjectBinding': {
      input: { binding: Omit<ProjectBinding, 'updatedAt'> }
      output: YunxiaoResult<{ bindings: Record<string, ProjectBinding> }>
    }
    'yunxiao.deleteProjectBinding': {
      input: { orcaProjectId: string }
      output: YunxiaoResult<{ bindings: Record<string, ProjectBinding> }>
    }
    'yunxiao.copyText': {
      input: { text: string }
      output: { ok: true } | { ok: false; message: string }
    }
    // Codeup PR/MR handlers.
    'codeup.listRepos': {
      input?: { search?: string }
      output: YunxiaoResult<{
        repos: CodeupRepo[]
        matchedRepoId: string | null
        focusedBranch: string | null
      }>
    }
    'codeup.listBranches': {
      input: { repoId: string; search?: string }
      output: YunxiaoResult<{
        branches: CodeupBranch[]
      }>
    }
    'codeup.listChangeRequests': {
      input: {
        repoId?: string | null
        state: CodeupStateFilter
        role: CodeupRoleFilter
        search: string
        page: number
        perPage?: number
      }
      output: YunxiaoResult<{
        items: CodeupChangeRequest[]
        pagination: PaginationMeta
      }>
    }
    'codeup.getChangeRequestDetail': {
      input: {
        repoId: string
        localId: string
      }
      output: YunxiaoResult<CodeupChangeRequestDetail>
    }
    'codeup.createChangeRequest': {
      input: {
        repoId: string
        title: string
        sourceBranch: string
        targetBranch: string
        description?: string
        reviewerUserIds?: string[]
      }
      output: YunxiaoResult<CodeupChangeRequest>
    }
    'codeup.createChangeRequestComment': {
      input: {
        repoId: string
        localId: string
        content: string
        patchSetBizId: string
      }
      output: YunxiaoResult<{ id: string | null }>
    }
    'codeup.createInlineComment': {
      input: {
        repoId: string
        localId: string
        content: string
        patchSetBizId: string
        fromPatchSetBizId: string
        toPatchSetBizId: string
        filePath: string
        lineNumber: number
        endLineNumber?: number
      }
      output: YunxiaoResult<{ id: string | null }>
    }
    'codeup.listCommits': {
      input: {
        repoId: string
        refName?: string
        search?: string
        page?: number
        perPage?: number
      }
      output: YunxiaoResult<{ items: CodeupCommit[] }>
    }
    'codeup.listProtectedBranches': {
      input: { repoId: string }
      output: YunxiaoResult<{ items: CodeupProtectedBranch[] }>
    }
    'codeup.resolveChangeRequestComment': {
      input: {
        repoId: string
        localId: string
        commentBizId: string
        resolved: boolean
        content?: string
      }
      output: YunxiaoResult<{ ok: true }>
    }
    'codeup.closeChangeRequest': {
      input: { repoId: string; localId: string }
      output: YunxiaoResult<{ ok: true }>
    }
    'codeup.reopenChangeRequest': {
      input: { repoId: string; localId: string }
      output: YunxiaoResult<{ ok: true }>
    }
    'codeup.reviewChangeRequest': {
      input: {
        repoId: string
        localId: string
        opinion: 'PASS' | 'NOT_PASS'
        comment?: string
      }
      output: YunxiaoResult<{ ok: true }>
    }
    'codeup.mergeChangeRequest': {
      input: {
        repoId: string
        localId: string
        mergeType: CodeupMergeType
        mergeMessage?: string
        removeSourceBranch?: boolean
      }
      output: YunxiaoResult<CodeupChangeRequest>
    }
    'codeup.getGitPreflight': {
      input?: { workspaceId?: string | null; targetBranch?: string | null }
      output: CodeupGitPreflight
    }
    'codeup.generatePrDraft': {
      input?: {
        workspaceId?: string | null
        targetBranch?: string | null
        workitemSerial?: string | null
        workitemSubject?: string | null
        workitemDescription?: string | null
      }
      output: YunxiaoResult<{ title: string; description: string; commits: string[]; diffStat: string }>
    }
    // Flow Pipeline handlers.
    'flow.listPipelines': {
      input?: { search?: string; page?: number; perPage?: number }
      output: YunxiaoResult<{
        items: FlowPipeline[]
        pagination: PaginationMeta
        focusedBranch: string | null
      }>
    }
    'flow.listPipelineRuns': {
      input: {
        pipelineId?: string | null
        pipelineIds?: string[]
        status: FlowStatusFilter
        page: number
        perPage?: number
      }
      output: YunxiaoResult<{
        items: FlowPipelineRunSummary[]
        pagination: PaginationMeta
        sampledPipelines?: number
        totalPipelines?: number
      }>
    }
    'flow.listBranchRuns': {
      input: {
        branch: string
        pipelineIds?: string[]
        limit?: number
      }
      output: YunxiaoResult<{
        items: FlowPipelineRunSummary[]
      }>
    }
    'flow.getPipelineRunDetail': {
      input: {
        pipelineId: string
        runId: string
      }
      output: YunxiaoResult<FlowPipelineRunDetail>
    }
    'flow.getPipelineJobLog': {
      input: {
        pipelineId: string
        runId: string
        jobId: string
        full?: boolean
      }
      output: YunxiaoResult<FlowJobLog>
    }
    'flow.triggerPipelineRun': {
      input: {
        pipelineId: string
        branch?: string
        comment?: string
        envs?: Record<string, string>
      }
      output: YunxiaoResult<{ runId: string }>
    }
    'flow.retryPipelineJob': {
      input: {
        pipelineId: string
        runId: string
        jobId: string
      }
      output: YunxiaoResult<{ ok: true }>
    }
    'flow.stopPipelineJob': {
      input: {
        pipelineId: string
        runId: string
        jobId: string
      }
      output: YunxiaoResult<{ ok: true }>
    }
    'flow.jobAction': {
      input: {
        pipelineId: string
        runId: string
        jobId: string
        action: FlowJobActionKind
        comment?: string
      }
      output: YunxiaoResult<{ ok: true }>
    }
    // DevOps extension modules (TestHub, AppStack, Packages).
    'devops.listTestCases': {
      input?: {
        testRepoId?: string
        search?: string
        page?: number
      }
      output: YunxiaoResult<{ items: TestHubCase[] }>
    }
    'devops.listApps': {
      input?: { search?: string }
      output: YunxiaoResult<{ items: AppStackApp[] }>
    }
    'devops.listAppEnvsAndOrders': {
      input: { appName: string }
      output: YunxiaoResult<{ envs: AppStackEnv[]; orders: AppStackChangeOrder[] }>
    }
    'devops.listPackageRepos': {
      input?: { repoTypes?: string }
      output: YunxiaoResult<{ items: PackageRepo[] }>
    }
    'devops.listPackageArtifacts': {
      input: { repoId: string; search?: string }
      output: YunxiaoResult<{ items: PackageArtifact[] }>
    }
    // Orca host workspace/agent handlers.
    'orca.getWorkspaceState': {
      input?: Record<string, never>
      output: YunxiaoResult<{
        projects: OrcaProjectOption[]
        workspaces: OrcaWorkspaceOption[]
        focusedWorkspaceId: string | null
        links: Record<string, LinkedWorkspace[]>
        agents?: Record<string, OrcaAgentRuntime[]>
        bindings?: Record<string, ProjectBinding>
      }>
    }
    'orca.createWorkspaceFromWorkitem': {
      input: {
        workitemId: string
        projectId: string
        hostId?: string | null
        name: string
        baseBranch?: string
        agent?: string
        prompt?: string
        skipSetup?: boolean
        open?: boolean
        projectName?: string | null
        recordLink?: boolean
        workitemSerial?: string | null
        workitemSubject?: string | null
      }
      output: YunxiaoResult<{
        workspaceId: string
        terminalId: string | null
        link: LinkedWorkspace | null
        links: Record<string, LinkedWorkspace[]>
      }>
    }
    'orca.batchCreateWorkspaces': {
      input: {
        projectId: string
        hostId?: string | null
        projectName?: string | null
        baseBranch?: string
        agent?: string
        skipSetup?: boolean
        concurrency?: number
        items: {
          workitemId: string
          serialNumber: string
          subject: string
          branchName: string
          prompt?: string
        }[]
      }
      output: YunxiaoResult<{
        results: BatchDispatchResultItem[]
        links: Record<string, LinkedWorkspace[]>
      }>
    }
    'orca.launchAgentInWorkspace': {
      input: {
        workitemId: string
        workspaceId: string
        agent: string
        prompt?: string
        open?: boolean
        recordLink?: boolean
        workitemSerial?: string | null
        workitemSubject?: string | null
      }
      output: YunxiaoResult<{
        terminalId: string
        links: Record<string, LinkedWorkspace[]>
      }>
    }
    'orca.linkWorkspace': {
      input: {
        workitemId: string
        workspaceId: string
        workitemSerial?: string | null
        workitemSubject?: string | null
      }
      output: YunxiaoResult<{
        links: Record<string, LinkedWorkspace[]>
      }>
    }
    'orca.unlinkWorkspace': {
      input: {
        workitemId: string
        workspaceId: string
      }
      output: YunxiaoResult<{
        links: Record<string, LinkedWorkspace[]>
      }>
    }
    'orca.openWorkspace': {
      input: {
        workspaceId: string
      }
      output: YunxiaoResult<{
        opened: true
      }>
    }
    'orca.openFile': {
      input: {
        workspaceId: string
        path: string
      }
      output: YunxiaoResult<{ opened: true }>
    }
    'orca.focusTerminal': {
      input: {
        terminalId: string
      }
      output: YunxiaoResult<{ focused: boolean }>
    }
    'orca.listAgentSessions': {
      input?: { workspaceId?: string; limit?: number }
      output: YunxiaoResult<{ sessions: OrcaAgentSession[] }>
    }
    'orca.resumeAgentSession': {
      input: { workspaceId: string; agent: string; sessionId: string }
      output: YunxiaoResult<{ terminalId: string; started: boolean }>
    }
    'orca.readTerminalOutput': {
      input: { terminalId: string; maxLines?: number }
      output: YunxiaoResult<{ lines: string[]; truncated: boolean }>
    }
    'orca.listAutomations': {
      input?: Record<string, never>
      output: YunxiaoResult<{ automations: OrcaAutomationSummary[] }>
    }
    'orca.createAutomation': {
      input: {
        name: string
        agent: string
        prompt: string
        schedule: string
        projectId?: string
        hostId?: string
        workspaceId?: string
        creationKey?: string
      }
      output: YunxiaoResult<{ automationId: string }>
    }
    'orca.deleteAutomation': {
      input: { automationId: string }
      output: YunxiaoResult<{ deleted: boolean; reason?: string }>
    }
  }
}
