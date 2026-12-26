// Shared panel core state atoms and pure helpers (zero circular imports).
import { atom, plugin, read, set, type Tone } from 'orca'
import {
  ALL_COLUMNS,
  DEFAULT_PREFS,
  DEFAULT_VISIBLE_COLUMNS,
  MODULE_LABELS,
  type CodeupRoleFilter,
  type CodeupStateFilter,
  type ColumnKey,
  type FlowStatusFilter,
  type LinkedPullRequest,
  type LinkedWorkspace,
  type OrcaAgentRuntime,
  type OrcaProjectOption,
  type OrcaWorkspaceOption,
  type PaginationMeta,
  type PanelModule,
  type PanelPreferences,
  type PresetFilter,
  type ProjectBinding,
  type PromptTemplates,
  type SortDirection,
  type SortField,
  type SwrCacheSnapshot,
  type ToolView,
  type ViewMode,
  type WorkitemCategory,
  type YunxiaoError,
  type YunxiaoProfile,
  type YunxiaoUser
} from '../protocol'

const VALID_MODULES = new Set<string>(['focus', 'workitems', 'pr', 'pipelines'])
const VALID_COLUMN_KEYS = new Set<string>(ALL_COLUMNS.map((c) => c.key))
const VALID_CATEGORIES = new Set<string>(['Req', 'Task', 'Bug'])
const VALID_PRESETS = new Set<string>(['all', 'assignedToMe', 'createdByMe'])
const VALID_VIEW_MODES = new Set<string>(['list', 'table', 'grouped'])
const VALID_CODEUP_STATES = new Set<string>(['all', 'opened', 'merged', 'closed'])
const VALID_CODEUP_ROLES = new Set<string>(['all', 'authored', 'reviewing'])
const VALID_FLOW_STATUSES = new Set<string>(['all', 'RUNNING', 'SUCCESS', 'FAIL'])

export const EMPTY_PAGINATION: PaginationMeta = {
  page: 1,
  perPage: 20,
  total: null,
  totalPages: null,
  nextPage: null,
  hasNextPage: false,
  hitWindowLimit: false
}

export const prefsAtom = atom<PanelPreferences>('yunxiao.prefs', DEFAULT_PREFS, {
  persist: 'storage'
})

// Connection & settings state.
export const bootingAtom = atom<boolean>(true)
export const configuredAtom = atom<boolean>(false)
export const needsReauthAtom = atom<boolean>(false)
export const secretsProtectionAtom = atom<'os-keyring' | 'unavailable'>('os-keyring')
export const currentUserAtom = atom<YunxiaoUser | null>(null)
export const pageSizeAtom = atom<number>(20)
export const apiBaseUrlAtom = atom<string>('')
export const webBaseUrlAtom = atom<string>('')
export const defaultAgentAtom = atom<string>('claude')
export const enableNotificationsAtom = atom<boolean>(true)
export const autoRefreshOnTriggerAtom = atom<boolean>(true)
export const enableHooksEnvInjectionAtom = atom<boolean>(true)
export const enableMcpTokenBridgeAtom = atom<boolean>(false)
export const enablePromptAutoEnrichAtom = atom<boolean>(false)
export const swrCacheAtom = atom<SwrCacheSnapshot | null>('yunxiao.swrCache', null, {
  persist: 'storage'
})
export const offlineBannerAtom = atom<string | null>(null)
export const promptTemplatesAtom = atom<PromptTemplates>({ workitem: '', review: '', debug: '' })
export const profilesAtom = atom<YunxiaoProfile[]>([])
export const activeProfileIdAtom = atom<string | null>(null)
export const projectBindingsAtom = atom<Record<string, ProjectBinding>>({})

export const orgIdInputAtom = atom<string>('')
export const tokenInputAtom = atom<string>('')
export const connectingAtom = atom<boolean>(false)
export const connectErrorAtom = atom<string | null>(null)

// Active tool subview (diagnostics / report / automations / profiles / batch / devops).
export const activeToolViewAtom = atom<ToolView>(null)

// Shared detail route keys and return stack (centralized to avoid circular imports).
export type DetailRoute =
  | { kind: 'workitem'; workitemId: string }
  | { kind: 'pr'; repoId: string; localId: string }
  | { kind: 'pipeline'; pipelineId: string; runId: string; pipelineName: string }

export const activeWorkitemIdAtom = atom<string | null>(null)
export const activeCrKeyAtom = atom<{ repoId: string; localId: string } | null>(null)
export const activeRunKeyAtom = atom<{ pipelineId: string; runId: string; pipelineName: string } | null>(null)
export const activeModuleOverrideAtom = atom<PanelModule | null>(null)
export const detailBackStackAtom = atom<DetailRoute[]>([])

const detailOpeners = new Map<DetailRoute['kind'], (route: DetailRoute) => void>()

export function registerDetailOpener<K extends DetailRoute['kind']>(
  kind: K,
  fn: (route: Extract<DetailRoute, { kind: K }>) => void
): void {
  detailOpeners.set(kind, fn as (route: DetailRoute) => void)
}

export function reopenDetailRoute(route: DetailRoute): void {
  const opener = detailOpeners.get(route.kind)
  if (opener) opener(route)
}

export function getActiveModule(): PanelModule {
  return read(activeModuleOverrideAtom) ?? normalizePrefs(read(prefsAtom)).activeModule
}

export function getCurrentDetailRoute(): DetailRoute | null {
  const wiId = read(activeWorkitemIdAtom)
  if (wiId) return { kind: 'workitem', workitemId: wiId }
  const crKey = read(activeCrKeyAtom)
  if (crKey) return { kind: 'pr', repoId: crKey.repoId, localId: crKey.localId }
  const runKey = read(activeRunKeyAtom)
  if (runKey) {
    return {
      kind: 'pipeline',
      pipelineId: runKey.pipelineId,
      runId: runKey.runId,
      pipelineName: runKey.pipelineName
    }
  }
  return null
}

function isSameDetailRoute(a: DetailRoute, b: DetailRoute): boolean {
  if (a.kind !== b.kind) return false
  if (a.kind === 'workitem' && b.kind === 'workitem') return a.workitemId === b.workitemId
  if (a.kind === 'pr' && b.kind === 'pr') return a.repoId === b.repoId && a.localId === b.localId
  if (a.kind === 'pipeline' && b.kind === 'pipeline') {
    return a.pipelineId === b.pipelineId && a.runId === b.runId
  }
  return false
}

export function pushDetailBackRoute(route: DetailRoute): void {
  const stack = read(detailBackStackAtom)
  const top = stack[stack.length - 1]
  if (top && isSameDetailRoute(top, route)) return
  set(detailBackStackAtom, [...stack, route].slice(-10))
}

export function popDetailBackRoute(): DetailRoute | null {
  const stack = read(detailBackStackAtom)
  if (stack.length === 0) return null
  const next = stack.slice(0, -1)
  const popped = stack[stack.length - 1]
  set(detailBackStackAtom, next)
  return popped
}

export function clearDetailBackStack(): void {
  if (read(detailBackStackAtom).length > 0) {
    set(detailBackStackAtom, [])
  }
}

export function clearAllDetailKeys(): void {
  set(activeWorkitemIdAtom, null)
  set(activeCrKeyAtom, null)
  set(activeRunKeyAtom, null)
}

export function getDetailBackLabel(ownModule: PanelModule, defaultListLabel: string): string {
  const stack = read(detailBackStackAtom)
  const top = stack[stack.length - 1]
  if (top?.kind === 'workitem') return '← 返回工作项详情'
  if (top?.kind === 'pr') return '← 返回 PR 详情'
  if (top?.kind === 'pipeline') return '← 返回流水线详情'
  const active = getActiveModule()
  if (active === ownModule) return defaultListLabel
  return `← 返回${MODULE_LABELS[active]}`
}

// Feedback banner.
export type CopyFeedback = { kind: 'success' | 'error' | 'info'; text: string } | null
export const copyFeedbackAtom = atom<CopyFeedback>(null)

// Orca workspace & live agent state.
export const orcaProjectsAtom = atom<OrcaProjectOption[]>([])
export const orcaWorkspacesAtom = atom<OrcaWorkspaceOption[]>([])
export const focusedWorkspaceIdAtom = atom<string | null>(null)
export const orcaAgentsByWorkspaceAtom = atom<Record<string, OrcaAgentRuntime[]>>({})
export const workspaceLinksAtom = atom<Record<string, LinkedWorkspace[]>>({})
export const prLinksAtom = atom<Record<string, LinkedPullRequest[]>>('yunxiao.prLinks', {}, {
  persist: 'storage'
})
export const orcaStateLoadingAtom = atom<boolean>(false)
export const orcaStateErrorAtom = atom<YunxiaoError | null>(null)

let coreFeedbackRun = 0
let copyTimer: ReturnType<typeof setTimeout> | null = null

export function resetCoreTimers(): void {
  coreFeedbackRun += 1
  if (copyTimer !== null) {
    clearTimeout(copyTimer)
    copyTimer = null
  }
  set(activeModuleOverrideAtom, null)
  set(detailBackStackAtom, [])
}

export function clearCopyTimer(): void {
  if (copyTimer !== null) {
    clearTimeout(copyTimer)
    copyTimer = null
  }
}

export function dismissFeedback(): void {
  clearCopyTimer()
  set(copyFeedbackAtom, null)
}

export function showFeedback(kind: 'success' | 'error' | 'info', text: string): void {
  const runId = coreFeedbackRun
  clearCopyTimer()
  set(copyFeedbackAtom, { kind, text })
  const durationMs = kind === 'error' ? 7000 : 3500
  copyTimer = setTimeout(() => {
    if (runId === coreFeedbackRun) {
      set(copyFeedbackAtom, null)
    }
    copyTimer = null
  }, durationMs)
}

export function handleUnauthorized(error: YunxiaoError): void {
  if (error.code === 'unauthorized') {
    set(needsReauthAtom, true)
    set(connectErrorAtom, error.message)
  }
}

export async function copyTextWithFeedback(text: string, label: string): Promise<void> {
  const runId = coreFeedbackRun
  try {
    const res = await plugin.request('yunxiao.copyText', { text })
    if (runId !== coreFeedbackRun) return
    if (res.ok) {
      showFeedback('success', `已复制${label}`)
    } else {
      showFeedback('error', res.message)
    }
  } catch (err) {
    if (runId !== coreFeedbackRun) return
    showFeedback('error', err instanceof Error ? err.message : `复制${label}失败。`)
  }
}

export function normalizePrefs(raw: unknown): PanelPreferences {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ...DEFAULT_PREFS,
      visibleColumns: [...DEFAULT_VISIBLE_COLUMNS],
      statusIds: [],
      statusNames: {}
    }
  }
  const obj = raw as Record<string, unknown>
  const activeModule: PanelModule =
    typeof obj.activeModule === 'string' && VALID_MODULES.has(obj.activeModule)
      ? (obj.activeModule as PanelModule)
      : 'workitems'
  const projectId =
    typeof obj.projectId === 'string' && obj.projectId.trim() ? obj.projectId.trim() : null
  const sprintId =
    typeof obj.sprintId === 'string' && obj.sprintId.trim() ? obj.sprintId.trim() : null
  const sprintName =
    typeof obj.sprintName === 'string' && obj.sprintName.trim() ? obj.sprintName.trim() : null
  const category: WorkitemCategory =
    typeof obj.category === 'string' && VALID_CATEGORIES.has(obj.category)
      ? (obj.category as WorkitemCategory)
      : 'Req'
  const preset: PresetFilter =
    typeof obj.preset === 'string' && VALID_PRESETS.has(obj.preset)
      ? (obj.preset as PresetFilter)
      : 'all'
  const statusIds = Array.isArray(obj.statusIds)
    ? Array.from(
        new Set(obj.statusIds.filter((s): s is string => typeof s === 'string' && s.trim().length > 0))
      )
    : []
  const statusNames: Record<string, string> = {}
  if (obj.statusNames && typeof obj.statusNames === 'object' && !Array.isArray(obj.statusNames)) {
    for (const [k, v] of Object.entries(obj.statusNames as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) {
        statusNames[k] = v
      }
    }
  }
  const search = typeof obj.search === 'string' ? obj.search : ''
  const orderBy: SortField = obj.orderBy === 'name' ? 'name' : 'gmtCreate'
  const sort: SortDirection = obj.sort === 'asc' ? 'asc' : 'desc'
  const viewMode: ViewMode =
    typeof obj.viewMode === 'string' && VALID_VIEW_MODES.has(obj.viewMode)
      ? (obj.viewMode as ViewMode)
      : 'list'
  const rawCols = Array.isArray(obj.visibleColumns)
    ? obj.visibleColumns.filter((c): c is ColumnKey => typeof c === 'string' && VALID_COLUMN_KEYS.has(c))
    : []
  const visibleColumns =
    rawCols.length > 0 ? Array.from(new Set(rawCols)) : [...DEFAULT_VISIBLE_COLUMNS]
  const onlyWithWorkspace = obj.onlyWithWorkspace === true
  const syncWorkitemOnStart = obj.syncWorkitemOnStart === true
  const lastOrcaProjectId =
    typeof obj.lastOrcaProjectId === 'string' && obj.lastOrcaProjectId.trim()
      ? obj.lastOrcaProjectId.trim()
      : null
  const lastAgent =
    typeof obj.lastAgent === 'string' && obj.lastAgent.trim() ? obj.lastAgent.trim() : 'claude'
  const codeupRepoId =
    typeof obj.codeupRepoId === 'string' && obj.codeupRepoId.trim() ? obj.codeupRepoId.trim() : null
  const codeupState: CodeupStateFilter =
    typeof obj.codeupState === 'string' && VALID_CODEUP_STATES.has(obj.codeupState)
      ? (obj.codeupState as CodeupStateFilter)
      : 'opened'
  const codeupRole: CodeupRoleFilter =
    typeof obj.codeupRole === 'string' && VALID_CODEUP_ROLES.has(obj.codeupRole)
      ? (obj.codeupRole as CodeupRoleFilter)
      : 'all'
  const flowPipelineId =
    typeof obj.flowPipelineId === 'string' && obj.flowPipelineId.trim()
      ? obj.flowPipelineId.trim()
      : null
  const flowStatusFilter: FlowStatusFilter =
    typeof obj.flowStatusFilter === 'string' && VALID_FLOW_STATUSES.has(obj.flowStatusFilter)
      ? (obj.flowStatusFilter as FlowStatusFilter)
      : 'all'

  return {
    activeModule,
    projectId,
    category,
    preset,
    sprintId,
    sprintName,
    statusIds,
    statusNames,
    search,
    orderBy,
    sort,
    viewMode,
    visibleColumns,
    onlyWithWorkspace,
    syncWorkitemOnStart,
    lastOrcaProjectId,
    lastAgent,
    codeupRepoId,
    codeupState,
    codeupRole,
    flowPipelineId,
    flowStatusFilter
  }
}

export function getPrefs(): PanelPreferences {
  return normalizePrefs(read(prefsAtom))
}

export function patchPrefs(patch: Partial<PanelPreferences>): PanelPreferences {
  const cur = getPrefs()
  if (patch.activeModule !== undefined) {
    set(activeModuleOverrideAtom, patch.activeModule)
  }
  const activeModule = patch.activeModule ?? read(activeModuleOverrideAtom) ?? cur.activeModule
  const next = { ...cur, ...patch, activeModule }
  set(prefsAtom, next)
  return next
}

export function getStatusTone(statusName: string): Tone {
  const s = statusName.toLowerCase()
  if (/已完成|完成|已关闭|关闭|已解决|已发布|已修复|done|closed|resolved|fixed/.test(s)) {
    return 'success'
  }
  if (/拒绝|驳回|阻塞|挂起|失败|blocked|rejected|failed|reopen/.test(s)) {
    return 'danger'
  }
  if (/待确认|待处理|新建|待开发|未开始|todo|open|new|pending|triage/.test(s)) {
    return 'neutral'
  }
  if (/测试|验收|评审|审查|review|testing|verify/.test(s)) {
    return 'warning'
  }
  if (/进行中|开发中|处理中|修复中|doing|progress|active/.test(s)) {
    return 'accent'
  }
  return 'neutral'
}

export function getAgentStateMeta(
  state: 'working' | 'blocked' | 'waiting' | 'done' | 'permission' | 'active' | 'inactive'
): { label: string; tone: Tone } {
  if (state === 'working') return { label: 'Agent 运行中', tone: 'accent' }
  if (state === 'blocked' || state === 'waiting' || state === 'permission') {
    return { label: '等待确认', tone: 'warning' }
  }
  if (state === 'done') return { label: 'Agent 已完成', tone: 'success' }
  if (state === 'active') return { label: '活跃', tone: 'accent' }
  return { label: '空闲', tone: 'neutral' }
}

export function formatDateTime(ms: number | null): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return '-'
  const d = new Date(ms)
  if (!Number.isFinite(d.getTime())) return '-'
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function normalizePrLinks(raw: unknown): Record<string, LinkedPullRequest[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const result: Record<string, LinkedPullRequest[]> = {}
  for (const [workitemId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!workitemId || !Array.isArray(value)) continue
    const list: LinkedPullRequest[] = []
    const seen = new Set<string>()
    for (const entry of value) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
      const obj = entry as Record<string, unknown>
      const repoId = typeof obj.repoId === 'string' ? obj.repoId.trim() : ''
      const localId = typeof obj.localId === 'string' ? obj.localId.trim() : ''
      const key = `${repoId}:${localId}`
      if (!repoId || !localId || seen.has(key)) continue
      seen.add(key)
      list.push({
        repoId,
        localId,
        title: typeof obj.title === 'string' && obj.title.trim() ? obj.title : `PR #${localId}`,
        sourceBranch: typeof obj.sourceBranch === 'string' ? obj.sourceBranch : '',
        targetBranch: typeof obj.targetBranch === 'string' ? obj.targetBranch : '',
        status: typeof obj.status === 'string' && obj.status.trim() ? obj.status : 'UNDER_REVIEW',
        linkedAt:
          typeof obj.linkedAt === 'number' && Number.isFinite(obj.linkedAt)
            ? obj.linkedAt
            : Date.now()
      })
    }
    if (list.length > 0) result[workitemId] = list
  }
  return result
}

export function recordWorkitemPrLink(
  workitemId: string,
  pr: Omit<LinkedPullRequest, 'linkedAt'>
): void {
  if (!workitemId || !pr.repoId || !pr.localId) return
  const current = normalizePrLinks(read(prLinksAtom))
  const existing = current[workitemId] ?? []
  const key = `${pr.repoId}:${pr.localId}`
  const entry: LinkedPullRequest = { ...pr, linkedAt: Date.now() }
  const nextList = [entry, ...existing.filter((item) => `${item.repoId}:${item.localId}` !== key)]
  set(prLinksAtom, { ...current, [workitemId]: nextList })
}

export function updateLinkedPrStatus(repoId: string, localId: string, status: string): void {
  if (!repoId || !localId || !status) return
  const current = normalizePrLinks(read(prLinksAtom))
  let changed = false
  const next: Record<string, LinkedPullRequest[]> = {}
  for (const [workitemId, list] of Object.entries(current)) {
    next[workitemId] = list.map((item) => {
      if (item.repoId === repoId && item.localId === localId && item.status !== status) {
        changed = true
        return { ...item, status }
      }
      return item
    })
  }
  if (changed) set(prLinksAtom, next)
}

export function saveSwrCachePatch(
  organizationId: string,
  patch: Omit<Partial<SwrCacheSnapshot>, 'updatedAt' | 'organizationId'>
): void {
  const org = organizationId.trim()
  if (!org) return
  const existing = read(swrCacheAtom)
  const base: SwrCacheSnapshot =
    existing && existing.organizationId === org
      ? existing
      : { updatedAt: Date.now(), organizationId: org }
  const next: SwrCacheSnapshot = {
    ...base,
    organizationId: org,
    updatedAt: Date.now(),
    ...(patch.projects ? { projects: patch.projects.slice(0, 30) } : {}),
    ...(patch.workitems ? { workitems: patch.workitems.slice(0, 30) } : {}),
    ...(patch.prs ? { prs: patch.prs.slice(0, 20) } : {}),
    ...(patch.pipelines ? { pipelines: patch.pipelines.slice(0, 20) } : {})
  }
  set(swrCacheAtom, next)
}
