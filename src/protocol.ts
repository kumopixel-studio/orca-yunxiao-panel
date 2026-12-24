// Panel <-> worker protocol, shared DTOs, and UI preference definitions.
// Keep this file free of runtime imports from 'orca' or 'node:*'.

export type PanelModule = 'workitems' | 'pr' | 'pipelines'
export type WorkitemCategory = 'Req' | 'Task' | 'Bug'
export type PresetFilter = 'all' | 'assignedToMe' | 'createdByMe'
export type SortField = 'gmtCreate' | 'name'
export type SortDirection = 'desc' | 'asc'
export type ViewMode = 'list' | 'table' | 'grouped'
export type CodeupStateFilter = 'all' | 'opened' | 'merged' | 'closed'
export type CodeupRoleFilter = 'all' | 'authored' | 'reviewing'
export type CodeupMergeType = 'no-fast-forward' | 'squash' | 'rebase' | 'ff-only'
export type FlowStatusFilter = 'all' | 'RUNNING' | 'SUCCESS' | 'FAIL'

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
  { value: 'kiro', label: 'Kiro' }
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

export type OrcaProjectOption = {
  id: string
  name: string
  kind: 'git' | 'folder'
  hostId: string | null
  path: string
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
  versions: string[]
  labels: YunxiaoLabel[]
  workitemTypeName: string | null
  categoryId: string | null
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
  diffs: CodeupDiffFile[]
  diffsTruncated: boolean
  diffsError: string | null
  comments: CodeupChangeRequestComment[]
  commentsError: string | null
}

// Flow DTOs.
export type FlowPipeline = {
  id: string
  name: string
  createTime: number | null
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
}

export type FlowPipelineJob = {
  id: string
  name: string
  status: string
  startTime: number | null
  endTime: number | null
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
}

export type FlowJobLog = {
  content: string
  truncated: boolean
  more: boolean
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
  interface PluginRequests {
    'yunxiao.getStatus': {
      input?: Record<string, never>
      output: ConnectionStatus
    }
    'yunxiao.connect': {
      input: { organizationId: string; token: string }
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
      }
      output: YunxiaoResult<WorkItemSummary>
    }
    'yunxiao.updateWorkitem': {
      input: {
        workitemId: string
        status?: string
        assignedTo?: string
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
      input: { repoId: string }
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
      }
      output: YunxiaoResult<FlowJobLog>
    }
    'flow.triggerPipelineRun': {
      input: {
        pipelineId: string
        branch?: string
        comment?: string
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
    // Orca host workspace/agent handlers.
    'orca.getWorkspaceState': {
      input?: Record<string, never>
      output: YunxiaoResult<{
        projects: OrcaProjectOption[]
        workspaces: OrcaWorkspaceOption[]
        focusedWorkspaceId: string | null
        links: Record<string, LinkedWorkspace[]>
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
  }
}
