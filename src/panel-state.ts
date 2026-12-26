// Panel state (atoms), persistence, async actions, and pure display helpers.

import { atom, plugin, read, set, settings, type PanelContext } from 'orca'
import {
  type CodeupChangeRequest,
  type LinkedWorkspace,
  type OrcaAgentSession,
  type PaginationMeta,
  type PanelModule,
  type PresetFilter,
  type SortDirection,
  type SortField,
  type ViewMode,
  type WorkItemDetail,
  type WorkItemSummary,
  type WorkitemCategory,
  type WorkitemTypeOption,
  type YunxiaoError,
  type YunxiaoOrgMember,
  type YunxiaoProject,
  type YunxiaoSprint,
  type YunxiaoStatusOption,
  type YunxiaoUser
} from './protocol'
import {
  activeCrKeyAtom,
  activeModuleOverrideAtom,
  activeProfileIdAtom,
  activeRunKeyAtom,
  activeToolViewAtom,
  activeWorkitemIdAtom,
  apiBaseUrlAtom,
  autoRefreshOnTriggerAtom,
  bootingAtom,
  clearAllDetailKeys,
  clearDetailBackStack,
  configuredAtom,
  connectErrorAtom,
  connectingAtom,
  copyFeedbackAtom,
  currentUserAtom,
  defaultAgentAtom,
  dismissFeedback,
  EMPTY_PAGINATION,
  enableHooksEnvInjectionAtom,
  enableMcpTokenBridgeAtom,
  enableNotificationsAtom,
  enablePromptAutoEnrichAtom,
  focusedWorkspaceIdAtom,
  formatDateTime,
  getActiveModule,
  getCurrentDetailRoute,
  getDetailBackLabel,
  getPrefs,
  getStatusTone,
  handleUnauthorized,
  needsReauthAtom,
  normalizePrefs,
  normalizePrLinks,
  offlineBannerAtom,
  orcaAgentsByWorkspaceAtom,
  orcaProjectsAtom,
  orcaStateErrorAtom,
  orcaStateLoadingAtom,
  orcaWorkspacesAtom,
  orgIdInputAtom,
  pageSizeAtom,
  patchPrefs,
  popDetailBackRoute,
  prefsAtom,
  prLinksAtom,
  profilesAtom,
  projectBindingsAtom,
  promptTemplatesAtom,
  pushDetailBackRoute,
  recordWorkitemPrLink,
  registerDetailOpener,
  reopenDetailRoute,
  resetCoreTimers,
  saveSwrCachePatch,
  secretsProtectionAtom,
  showFeedback,
  swrCacheAtom,
  tokenInputAtom,
  updateLinkedPrStatus,
  webBaseUrlAtom,
  workspaceLinksAtom,
  copyTextWithFeedback,
  type CopyFeedback
} from './state/core'
import {
  buildWorkitemPrompt,
  findInProgressStatus,
  suggestBranchName,
  type WorkspaceComposerMode,
  type WorkspaceComposerTarget
} from './task-actions'

export {
  activeModuleOverrideAtom,
  activeProfileIdAtom,
  activeToolViewAtom,
  activeWorkitemIdAtom,
  apiBaseUrlAtom,
  autoRefreshOnTriggerAtom,
  bootingAtom,
  clearAllDetailKeys,
  clearDetailBackStack,
  configuredAtom,
  connectErrorAtom,
  connectingAtom,
  copyFeedbackAtom,
  copyTextWithFeedback,
  currentUserAtom,
  defaultAgentAtom,
  dismissFeedback,
  EMPTY_PAGINATION,
  enableHooksEnvInjectionAtom,
  enableMcpTokenBridgeAtom,
  enableNotificationsAtom,
  enablePromptAutoEnrichAtom,
  focusedWorkspaceIdAtom,
  formatDateTime,
  getActiveModule,
  getDetailBackLabel,
  getPrefs,
  getStatusTone,
  handleUnauthorized,
  needsReauthAtom,
  normalizePrefs,
  normalizePrLinks,
  offlineBannerAtom,
  orcaAgentsByWorkspaceAtom,
  orcaProjectsAtom,
  orcaStateErrorAtom,
  orcaStateLoadingAtom,
  orcaWorkspacesAtom,
  orgIdInputAtom,
  pageSizeAtom,
  patchPrefs,
  prefsAtom,
  prLinksAtom,
  profilesAtom,
  projectBindingsAtom,
  promptTemplatesAtom,
  recordWorkitemPrLink,
  saveSwrCachePatch,
  secretsProtectionAtom,
  showFeedback,
  swrCacheAtom,
  tokenInputAtom,
  updateLinkedPrStatus,
  webBaseUrlAtom,
  workspaceLinksAtom,
  type CopyFeedback
}

// Projects & statuses.
export const projectsAtom = atom<YunxiaoProject[]>([])
export const projectsLoadingAtom = atom<boolean>(false)
export const projectsErrorAtom = atom<YunxiaoError | null>(null)
export const projectFilterAtom = atom<string>('')

export const workflowStatusesAtom = atom<YunxiaoStatusOption[]>([])
export const observedStatusesAtom = atom<YunxiaoStatusOption[]>([])
export const sprintsAtom = atom<YunxiaoSprint[]>([])
export const orgMembersAtom = atom<YunxiaoOrgMember[]>([])
export const orgMembersLoadingAtom = atom<boolean>(false)
export const workitemUpdatingAtom = atom<boolean>(false)
export const workitemUpdateErrorAtom = atom<string | null>(null)

// List state.
export const workitemsAtom = atom<WorkItemSummary[]>([])
export const paginationAtom = atom<PaginationMeta>(EMPTY_PAGINATION)
export const pageAtom = atom<number>(1)
export const listLoadingAtom = atom<boolean>(false)
export const listErrorAtom = atom<YunxiaoError | null>(null)
export const searchDraftAtom = atom<string>('')
export const filterDrawerOpenAtom = atom<boolean>(false)
export const showColumnPickerAtom = atom<boolean>(false)
export const selectedTableKeysAtom = atom<string[]>([])

// Detail state.
export const detailAtom = atom<WorkItemDetail | null>(null)
export const detailLoadingAtom = atom<boolean>(false)
export const detailErrorAtom = atom<YunxiaoError | null>(null)
export const childWorkitemsAtom = atom<WorkItemSummary[]>([])
export const editWorkitemOpenAtom = atom<boolean>(false)
export const editSubjectDraftAtom = atom<string>('')
export const editDescDraftAtom = atom<string>('')
export const editSprintDraftAtom = atom<string>('')
export const workspaceSessionsAtom = atom<OrcaAgentSession[]>([])
export const workspaceSessionsLoadingAtom = atom<boolean>(false)

// Header account menu & disconnect confirmation.
export const accountMenuOpenAtom = atom<boolean>(false)
export const confirmDisconnectAtom = atom<boolean>(false)

// Multi-select batch dispatch state.
export const batchSelectModeAtom = atom<boolean>(false)
export const batchSelectedIdsAtom = atom<string[]>([])
export const batchDispatchAgentAtom = atom<string>('claude')
export const batchDispatchProjectIdAtom = atom<string>('')
export const batchDispatchBaseBranchAtom = atom<string>('')
export const batchDispatchConcurrencyAtom = atom<number>(2)
export const batchDispatchSkipSetupAtom = atom<boolean>(false)
export const batchDispatchSubmittingAtom = atom<boolean>(false)
export const batchDispatchResultsAtom = atom<{ workitemId: string; serialNumber: string; ok: boolean; error?: string }[]>([])

// Cold-start resolved context for WorkspaceContextBar.
export const resolvedContextAtom = atom<{
  branch: string
  workitem: WorkItemSummary | null
  pullRequest: CodeupChangeRequest | null
} | null>(null)
export const resolvedContextLoadingAtom = atom<boolean>(false)

// Workspace & Agent composer state (shared by Workitems, PRs, and Pipelines).
export type ComposerMode = WorkspaceComposerMode
export const workspaceComposerTargetAtom = atom<WorkspaceComposerTarget | null>(null)
export const composerModeAtom = atom<ComposerMode>('create')
export const composerProjectIdAtom = atom<string>('')
export const composerWorkspaceIdAtom = atom<string>('')
export const composerBranchNameAtom = atom<string>('')
export const composerBaseBranchAtom = atom<string>('')
export const composerAgentAtom = atom<string>('claude')
export const composerPromptAtom = atom<string>('')
export const composerDefaultPromptAtom = atom<string>('')
export const composerPromptDirtyAtom = atom<boolean>(false)
export const composerPromptLoadingAtom = atom<boolean>(false)
export const composerOpenAfterAtom = atom<boolean>(true)
export const composerSkipSetupAtom = atom<boolean>(false)
export const composerSyncWorkitemAtom = atom<boolean>(false)
export const composerSubmittingAtom = atom<boolean>(false)
export const composerErrorAtom = atom<string | null>(null)

// Create Yunxiao workitem state (title/description/assignee drafts persist across cancel in session).
export const createFormOpenAtom = atom<boolean>(false)
export const createCategoryAtom = atom<WorkitemCategory>('Req')
export const createTypesAtom = atom<WorkitemTypeOption[]>([])
export const createTypesLoadingAtom = atom<boolean>(false)
export const createTypeIdAtom = atom<string>('')
export const createAssigneeIdAtom = atom<string>('')
export const createAssigneeFilterAtom = atom<string>('')
export const createSprintIdAtom = atom<string>('')
export const createPriorityAtom = atom<string>('')
export const createSubjectDraftAtom = atom<string>('')
export const createDescDraftAtom = atom<string>('')
export const createSubmittingAtom = atom<boolean>(false)
export const createErrorAtom = atom<string | null>(null)

// Detail comment composer state.
export const commentDraftAtom = atom<string>('')
export const commentSubmittingAtom = atom<boolean>(false)
export const commentErrorAtom = atom<string | null>(null)

let panelRunId = 0
let listReqSeq = 0
let statusReqSeq = 0
let sprintsReqSeq = 0
let membersReqSeq = 0
let detailReqSeq = 0
let composerDetailReqSeq = 0
let createTypesReqSeq = 0
let orcaStateReqSeq = 0
let linksMutationSeq = 0

export function resetRuntimeLifecycle(): void {
  panelRunId += 1
  listReqSeq = 0
  statusReqSeq = 0
  sprintsReqSeq = 0
  membersReqSeq = 0
  detailReqSeq = 0
  composerDetailReqSeq = 0
  createTypesReqSeq = 0
  orcaStateReqSeq = 0
  linksMutationSeq = 0
  resetCoreTimers()
}

export function disposeRuntimeLifecycle(): void {
  panelRunId += 1
  resetCoreTimers()
}

function isRunActive(runId: number, ctx?: PanelContext): boolean {
  return runId === panelRunId && !ctx?.signal.aborted
}

export function setActiveModule(mod: PanelModule): void {
  set(accountMenuOpenAtom, false)
  set(confirmDisconnectAtom, false)
  set(filterDrawerOpenAtom, false)
  set(activeToolViewAtom, null)
  set(activeModuleOverrideAtom, mod)
  if (getPrefs().activeModule === mod) return
  patchPrefs({ activeModule: mod })
}

export function mergeStatusOptions(
  workflow: readonly YunxiaoStatusOption[],
  observed: readonly YunxiaoStatusOption[],
  selectedIds: readonly string[],
  selectedNames: Readonly<Record<string, string>>
): YunxiaoStatusOption[] {
  const map = new Map<string, string>()
  for (const s of workflow) {
    if (s.id) map.set(s.id, s.name || s.id)
  }
  for (const s of observed) {
    if (s.id && !map.has(s.id)) map.set(s.id, s.name || s.id)
  }
  for (const id of selectedIds) {
    if (id && !map.has(id)) map.set(id, selectedNames[id] || id)
  }
  return Array.from(map.entries()).map(([id, name]) => ({ id, name }))
}

export function groupWorkitemsByStatus(
  items: readonly WorkItemSummary[]
): { key: string; name: string; items: WorkItemSummary[] }[] {
  const groups = new Map<string, { key: string; name: string; items: WorkItemSummary[] }>()
  for (const item of items) {
    const key = item.statusId || item.statusName || 'unknown'
    const existing = groups.get(key)
    if (existing) {
      existing.items.push(item)
    } else {
      groups.set(key, { key, name: item.statusName || '未知状态', items: [item] })
    }
  }
  return Array.from(groups.values())
}

async function fetchSprintsFor(projectId: string, runId: number): Promise<void> {
  const seq = ++sprintsReqSeq
  try {
    const res = await plugin.request('yunxiao.listSprints', { projectId })
    if (runId !== panelRunId || seq !== sprintsReqSeq) return
    if (res.ok) {
      set(sprintsAtom, res.data.sprints)
      const cur = getPrefs()
      if (cur.sprintId) {
        const match = res.data.sprints.find((s) => s.id === cur.sprintId)
        if (match && match.name !== cur.sprintName) {
          patchPrefs({ sprintName: match.name })
        }
      }
    } else if (res.error.code === 'unauthorized') {
      handleUnauthorized(res.error)
    }
  } catch {
    // Sprints are auxiliary; fail silently.
  }
}

export function mergeAssigneeOptions(
  currentUser: YunxiaoUser | null,
  orgMembers: readonly YunxiaoOrgMember[],
  workitems: readonly WorkItemSummary[],
  extra?: { userId: string; name: string } | null
): { value: string; label: string; name: string }[] {
  const map = new Map<string, { label: string; name: string }>()
  if (currentUser?.id) {
    map.set(currentUser.id, { label: `${currentUser.name}（我）`, name: currentUser.name })
  }
  for (const m of orgMembers) {
    if (m.userId && !map.has(m.userId)) {
      map.set(m.userId, { label: m.name, name: m.name })
    }
  }
  for (const item of workitems) {
    if (item.assignedToId && item.assignedToName && !map.has(item.assignedToId)) {
      map.set(item.assignedToId, { label: item.assignedToName, name: item.assignedToName })
    }
    if (item.creatorId && item.creatorName && !map.has(item.creatorId)) {
      map.set(item.creatorId, { label: item.creatorName, name: item.creatorName })
    }
  }
  if (extra?.userId && !map.has(extra.userId)) {
    map.set(extra.userId, { label: extra.name || extra.userId, name: extra.name || extra.userId })
  }
  return Array.from(map.entries()).map(([value, meta]) => ({
    value,
    label: meta.label,
    name: meta.name
  }))
}

export async function loadOrgMembers(query?: string): Promise<void> {
  const trimmed = query?.trim() ?? ''
  if (!trimmed && read(orgMembersAtom).length > 0) return
  const runId = panelRunId
  const seq = ++membersReqSeq
  set(orgMembersLoadingAtom, true)
  try {
    const res = await plugin.request('yunxiao.listMembers', trimmed ? { query: trimmed } : {})
    if (runId !== panelRunId || seq !== membersReqSeq) return
    set(orgMembersLoadingAtom, false)
    if (res.ok) {
      if (trimmed) {
        const merged = new Map<string, YunxiaoOrgMember>()
        for (const m of read(orgMembersAtom)) merged.set(m.userId, m)
        for (const m of res.data.members) merged.set(m.userId, m)
        set(orgMembersAtom, Array.from(merged.values()))
      } else {
        set(orgMembersAtom, res.data.members)
      }
    } else if (res.error.code === 'unauthorized') {
      handleUnauthorized(res.error)
    }
  } catch {
    if (runId === panelRunId && seq === membersReqSeq) {
      set(orgMembersLoadingAtom, false)
    }
  }
}

async function fetchStatusesFor(projectId: string, category: WorkitemCategory, runId: number): Promise<void> {
  const seq = ++statusReqSeq
  try {
    const res = await plugin.request('yunxiao.listStatuses', { projectId, category })
    if (runId !== panelRunId || seq !== statusReqSeq) return
    if (res.ok) {
      set(workflowStatusesAtom, res.data.statuses)
      const cur = getPrefs()
      if (res.data.statuses.length > 0) {
        const nextNames = { ...cur.statusNames }
        let changed = false
        for (const s of res.data.statuses) {
          if (cur.statusIds.includes(s.id) && nextNames[s.id] !== s.name) {
            nextNames[s.id] = s.name
            changed = true
          }
        }
        if (changed) patchPrefs({ statusNames: nextNames })
      }
    } else if (res.error.code === 'unauthorized') {
      handleUnauthorized(res.error)
    }
  } catch {
    // Status workflow fetch is best-effort; observed statuses from list remain available.
  }
}

export async function loadWorkitems(targetPage?: number): Promise<void> {
  const runId = panelRunId
  const cur = getPrefs()
  if (!cur.projectId) {
    set(workitemsAtom, [])
    set(paginationAtom, EMPTY_PAGINATION)
    set(listLoadingAtom, false)
    set(listErrorAtom, null)
    return
  }

  const page = Math.max(1, targetPage ?? read(pageAtom))
  set(pageAtom, page)
  set(listLoadingAtom, true)
  set(listErrorAtom, null)
  set(selectedTableKeysAtom, [])

  const seq = ++listReqSeq
  try {
    const res = await plugin.request('yunxiao.searchWorkitems', {
      projectId: cur.projectId,
      category: cur.category,
      preset: cur.preset,
      sprintId: cur.sprintId,
      statusIds: cur.statusIds,
      search: cur.search,
      orderBy: cur.orderBy,
      sort: cur.sort,
      page,
      perPage: read(pageSizeAtom)
    })
    if (runId !== panelRunId || seq !== listReqSeq) return

    if (!res.ok) {
      if (res.error.code === 'network_error') {
        const cached = read(swrCacheAtom)
        const org = read(orgIdInputAtom)
        if (cached && cached.organizationId === org && cached.workitems?.length) {
          set(workitemsAtom, cached.workitems)
          set(offlineBannerAtom, `当前处于离线缓存模式（工作项快照：${formatDateTime(cached.updatedAt)}）`)
          set(listErrorAtom, null)
          set(listLoadingAtom, false)
          return
        }
      }
      set(listErrorAtom, res.error)
      set(listLoadingAtom, false)
      handleUnauthorized(res.error)
      return
    }

    set(offlineBannerAtom, null)
    set(workitemsAtom, res.data.items)
    set(paginationAtom, res.data.pagination)
    set(pageAtom, res.data.pagination.page)
    set(listLoadingAtom, false)
    if (page === 1 && !cur.search && cur.statusIds.length === 0) {
      saveSwrCachePatch(read(orgIdInputAtom), { workitems: res.data.items })
    }

    // Merge newly observed statuses so filter dropdown stays useful even without workflow API.
    const prevObserved = read(observedStatusesAtom)
    const map = new Map<string, string>()
    for (const s of prevObserved) map.set(s.id, s.name)
    for (const s of res.data.observedStatuses) map.set(s.id, s.name)
    set(
      observedStatusesAtom,
      Array.from(map.entries()).map(([id, name]) => ({ id, name }))
    )

    const nextNames = { ...cur.statusNames }
    let namesChanged = false
    for (const s of res.data.observedStatuses) {
      if (cur.statusIds.includes(s.id) && nextNames[s.id] !== s.name) {
        nextNames[s.id] = s.name
        namesChanged = true
      }
    }
    if (namesChanged) {
      patchPrefs({ statusNames: nextNames })
    }
  } catch (err) {
    if (runId !== panelRunId || seq !== listReqSeq) return
    set(listLoadingAtom, false)
    set(listErrorAtom, {
      code: 'network_error',
      message: err instanceof Error ? err.message : '加载工作项失败，请重试。',
      retryable: true
    })
  }
}

export async function loadProjects(preferredProjectId?: string | null): Promise<void> {
  const runId = panelRunId
  set(projectsLoadingAtom, true)
  set(projectsErrorAtom, null)
  try {
    const res = await plugin.request('yunxiao.listProjects', {})
    if (runId !== panelRunId) return
    set(projectsLoadingAtom, false)

    if (!res.ok) {
      if (res.error.code === 'network_error') {
        const cached = read(swrCacheAtom)
        const org = read(orgIdInputAtom)
        if (cached && cached.organizationId === org && cached.projects?.length) {
          set(projectsAtom, cached.projects)
          if (cached.workitems?.length) set(workitemsAtom, cached.workitems)
          set(offlineBannerAtom, `当前处于离线缓存模式（数据更新于 ${formatDateTime(cached.updatedAt)}）`)
          return
        }
      }
      set(projectsErrorAtom, res.error)
      handleUnauthorized(res.error)
      return
    }

    set(offlineBannerAtom, null)
    set(currentUserAtom, res.data.user)
    set(projectsAtom, res.data.projects)
    saveSwrCachePatch(read(orgIdInputAtom), { projects: res.data.projects })

    const cur = getPrefs()
    const targetId = preferredProjectId ?? cur.projectId
    const hasTarget = targetId ? res.data.projects.some((p) => p.id === targetId) : false
    const chosenId = hasTarget ? targetId : (res.data.projects[0]?.id ?? null)

    if (chosenId !== cur.projectId) {
      set(workflowStatusesAtom, [])
      set(observedStatusesAtom, [])
      set(sprintsAtom, [])
      patchPrefs({ projectId: chosenId, sprintId: null, sprintName: null, statusIds: [], statusNames: {} })
    }

    if (chosenId) {
      const updated = getPrefs()
      void fetchStatusesFor(chosenId, updated.category, runId)
      void fetchSprintsFor(chosenId, runId)
      await loadWorkitems(1)
    } else {
      set(workitemsAtom, [])
      set(paginationAtom, EMPTY_PAGINATION)
    }
  } catch (err) {
    if (runId !== panelRunId) return
    set(projectsLoadingAtom, false)
    set(projectsErrorAtom, {
      code: 'network_error',
      message: err instanceof Error ? err.message : '加载项目列表失败，请重试。',
      retryable: true
    })
  }
}

export async function bootstrap(ctx?: PanelContext): Promise<void> {
  const runId = panelRunId
  const curPrefs = normalizePrefs(read(prefsAtom))
  set(searchDraftAtom, curPrefs.search)
  set(bootingAtom, true)

  try {
    const status = await plugin.request('yunxiao.getStatus', {})
    if (!isRunActive(runId, ctx)) return

    set(secretsProtectionAtom, status.secretsProtection)
    set(pageSizeAtom, status.pageSize || 20)
    set(orgIdInputAtom, status.organizationId)
    set(currentUserAtom, status.user)
    set(configuredAtom, status.configured)
    set(needsReauthAtom, false)
    if (status.apiBaseUrl !== undefined) set(apiBaseUrlAtom, status.apiBaseUrl)
    if (status.webBaseUrl !== undefined) set(webBaseUrlAtom, status.webBaseUrl)
    if (status.defaultAgent !== undefined) set(defaultAgentAtom, status.defaultAgent)
    if (status.enableNotifications !== undefined) {
      set(enableNotificationsAtom, status.enableNotifications)
    }
    if (status.autoRefreshOnTrigger !== undefined) {
      set(autoRefreshOnTriggerAtom, status.autoRefreshOnTrigger)
    }
    if (status.enableHooksEnvInjection !== undefined) {
      set(enableHooksEnvInjectionAtom, status.enableHooksEnvInjection)
    }
    if (status.enableMcpTokenBridge !== undefined) {
      set(enableMcpTokenBridgeAtom, status.enableMcpTokenBridge)
    }
    if (status.enablePromptAutoEnrich !== undefined) {
      set(enablePromptAutoEnrichAtom, status.enablePromptAutoEnrich)
    }
    if (status.promptTemplates) set(promptTemplatesAtom, status.promptTemplates)
    if (status.profiles) set(profilesAtom, status.profiles)
    if (status.activeProfileId !== undefined) set(activeProfileIdAtom, status.activeProfileId)
    set(bootingAtom, false)

    if (status.configured) {
      void refreshOrcaState()
      await loadProjects(curPrefs.projectId)
    }
  } catch (err) {
    if (!isRunActive(runId, ctx)) return
    set(bootingAtom, false)
    set(configuredAtom, false)
    set(connectErrorAtom, err instanceof Error ? err.message : '初始化云效面板失败。')
  }
}

export async function connect(): Promise<void> {
  const runId = panelRunId
  const organizationId = read(orgIdInputAtom).trim()
  const token = read(tokenInputAtom).trim()

  if (!organizationId || !token) {
    set(connectErrorAtom, '请填写组织 ID 和个人访问令牌。')
    return
  }

  set(connectingAtom, true)
  set(connectErrorAtom, null)

  try {
    const res = await plugin.request('yunxiao.connect', { organizationId, token })
    if (runId !== panelRunId) return
    set(connectingAtom, false)

    if (!res.ok) {
      if (res.error.code === 'secrets_unavailable') {
        set(secretsProtectionAtom, 'unavailable')
      }
      set(connectErrorAtom, res.error.message)
      return
    }

    // Never keep the token in memory after a successful connection.
    set(tokenInputAtom, '')
    set(connectErrorAtom, null)
    set(needsReauthAtom, false)
    set(configuredAtom, true)
    set(currentUserAtom, res.data.user)
    set(projectsAtom, res.data.projects)
    set(projectsErrorAtom, null)
    set(orgIdInputAtom, res.data.organizationId)

    const cur = getPrefs()
    const hasCurrent = cur.projectId ? res.data.projects.some((p) => p.id === cur.projectId) : false
    const chosenId = hasCurrent ? cur.projectId : (res.data.projects[0]?.id ?? null)

    if (chosenId !== cur.projectId) {
      set(workflowStatusesAtom, [])
      set(observedStatusesAtom, [])
      set(sprintsAtom, [])
      patchPrefs({ projectId: chosenId, sprintId: null, sprintName: null, statusIds: [], statusNames: {} })
    }

    if (chosenId) {
      const updated = getPrefs()
      void fetchStatusesFor(chosenId, updated.category, runId)
      void fetchSprintsFor(chosenId, runId)
      await loadWorkitems(1)
    } else {
      set(workitemsAtom, [])
      set(paginationAtom, EMPTY_PAGINATION)
    }
  } catch (err) {
    if (runId !== panelRunId) return
    set(connectingAtom, false)
    set(connectErrorAtom, err instanceof Error ? err.message : '连接云效失败，请重试。')
  }
}

export async function disconnect(): Promise<void> {
  const runId = panelRunId
  try {
    await plugin.request('yunxiao.disconnect', {})
  } catch {
    // Still reset local session UI even if worker already cleared it.
  }
  if (runId !== panelRunId) return
  set(tokenInputAtom, '')
  set(configuredAtom, false)
  set(needsReauthAtom, false)
  set(connectErrorAtom, null)
  set(currentUserAtom, null)
  set(projectsAtom, [])
  set(projectsErrorAtom, null)
  set(workflowStatusesAtom, [])
  set(observedStatusesAtom, [])
  set(sprintsAtom, [])
  set(orgMembersAtom, [])
  set(orgMembersLoadingAtom, false)
  set(workitemUpdatingAtom, false)
  set(workitemUpdateErrorAtom, null)
  set(workitemsAtom, [])
  set(paginationAtom, EMPTY_PAGINATION)
  set(listErrorAtom, null)
  set(activeWorkitemIdAtom, null)
  set(detailAtom, null)
  set(detailErrorAtom, null)
  set(selectedTableKeysAtom, [])
  set(filterDrawerOpenAtom, false)
  set(showColumnPickerAtom, false)
  set(copyFeedbackAtom, null)
  set(workspaceComposerTargetAtom, null)
  set(composerErrorAtom, null)
  set(createFormOpenAtom, false)
  set(createAssigneeIdAtom, '')
  set(createAssigneeFilterAtom, '')
  set(createErrorAtom, null)
  set(accountMenuOpenAtom, false)
  set(confirmDisconnectAtom, false)
  set(commentDraftAtom, '')
  set(commentErrorAtom, null)
}

export function openReauth(): void {
  set(accountMenuOpenAtom, false)
  set(confirmDisconnectAtom, false)
  set(connectErrorAtom, null)
  set(tokenInputAtom, '')
  set(needsReauthAtom, true)
}

export function cancelReauth(): void {
  set(tokenInputAtom, '')
  set(connectErrorAtom, null)
  set(needsReauthAtom, false)
}

export function selectProject(projectId: string): void {
  if (!projectId || projectId === '__empty__') return
  const cur = getPrefs()
  if (cur.projectId === projectId) return
  set(workflowStatusesAtom, [])
  set(observedStatusesAtom, [])
  set(sprintsAtom, [])
  set(workitemsAtom, [])
  set(paginationAtom, EMPTY_PAGINATION)
  set(activeWorkitemIdAtom, null)
  set(detailAtom, null)
  set(detailErrorAtom, null)
  patchPrefs({ projectId, sprintId: null, sprintName: null, statusIds: [], statusNames: {} })
  void fetchStatusesFor(projectId, cur.category, panelRunId)
  void fetchSprintsFor(projectId, panelRunId)
  void loadWorkitems(1)
}

export function selectCategory(category: WorkitemCategory): void {
  const cur = getPrefs()
  if (cur.category === category) return
  set(workflowStatusesAtom, [])
  set(observedStatusesAtom, [])
  set(workitemsAtom, [])
  set(paginationAtom, EMPTY_PAGINATION)
  patchPrefs({ category, statusIds: [], statusNames: {} })
  if (cur.projectId) {
    void fetchStatusesFor(cur.projectId, category, panelRunId)
    void loadWorkitems(1)
  }
}

export function selectPreset(preset: PresetFilter): void {
  const cur = getPrefs()
  if (cur.preset === preset) return
  patchPrefs({ preset })
  void loadWorkitems(1)
}

export function addStatusFilter(statusId: string): void {
  if (!statusId || statusId === '__none__') return
  const cur = getPrefs()
  if (cur.statusIds.includes(statusId)) return
  const all = mergeStatusOptions(
    read(workflowStatusesAtom),
    read(observedStatusesAtom),
    cur.statusIds,
    cur.statusNames
  )
  const label = all.find((s) => s.id === statusId)?.name ?? statusId
  patchPrefs({
    statusIds: [...cur.statusIds, statusId],
    statusNames: { ...cur.statusNames, [statusId]: label }
  })
  void loadWorkitems(1)
}

export function removeStatusFilter(statusId: string): void {
  const cur = getPrefs()
  const nextIds = cur.statusIds.filter((id) => id !== statusId)
  const nextNames = { ...cur.statusNames }
  delete nextNames[statusId]
  patchPrefs({ statusIds: nextIds, statusNames: nextNames })
  void loadWorkitems(1)
}

export function applySearch(overrideText?: string): void {
  const text = (overrideText !== undefined ? overrideText : read(searchDraftAtom)).trim()
  set(searchDraftAtom, text)
  patchPrefs({ search: text })
  void loadWorkitems(1)
}

export function clearSearch(): void {
  set(searchDraftAtom, '')
  const cur = getPrefs()
  if (!cur.search) return
  patchPrefs({ search: '' })
  void loadWorkitems(1)
}

export function clearAllFilters(): void {
  set(searchDraftAtom, '')
  patchPrefs({
    preset: 'all',
    sprintId: null,
    sprintName: null,
    statusIds: [],
    statusNames: {},
    search: '',
    onlyWithWorkspace: false
  })
  void loadWorkitems(1)
}

export function selectSprint(sprintId: string): void {
  const nextId = sprintId === '__all__' ? null : sprintId
  const cur = getPrefs()
  if (cur.sprintId === nextId) return
  const sprintName = nextId
    ? (read(sprintsAtom).find((s) => s.id === nextId)?.name ?? nextId)
    : null
  patchPrefs({ sprintId: nextId, sprintName })
  void loadWorkitems(1)
}

export async function updateActiveWorkitem(patch: {
  status?: string
  assignedTo?: string
}): Promise<void> {
  const detail = read(detailAtom)
  if (!detail) return
  const runId = panelRunId
  set(workitemUpdatingAtom, true)
  set(workitemUpdateErrorAtom, null)
  try {
    const res = await plugin.request('yunxiao.updateWorkitem', {
      workitemId: detail.id,
      ...(patch.status ? { status: patch.status } : {}),
      ...(patch.assignedTo ? { assignedTo: patch.assignedTo } : {})
    })
    if (runId !== panelRunId) return
    set(workitemUpdatingAtom, false)
    if (!res.ok) {
      set(workitemUpdateErrorAtom, res.error.message)
      handleUnauthorized(res.error)
      return
    }
    showFeedback('success', patch.status ? '工作项状态已更新' : '工作项负责人已更新')
    void openDetail(detail.id)
    void loadWorkitems(read(pageAtom))
  } catch (err) {
    if (runId !== panelRunId) return
    set(workitemUpdatingAtom, false)
    set(workitemUpdateErrorAtom, err instanceof Error ? err.message : '更新工作项失败。')
  }
}

export function toggleOnlyWithWorkspace(): void {
  const cur = getPrefs()
  patchPrefs({ onlyWithWorkspace: !cur.onlyWithWorkspace })
}

export function setSort(orderBy: SortField, sort: SortDirection): void {
  const cur = getPrefs()
  if (cur.orderBy === orderBy && cur.sort === sort) return
  patchPrefs({ orderBy, sort })
  void loadWorkitems(1)
}

export function setViewMode(viewMode: ViewMode): void {
  patchPrefs({ viewMode })
}

export function toggleColumn(columnKey: ColumnKey): void {
  const cur = getPrefs()
  const exists = cur.visibleColumns.includes(columnKey)
  if (exists) {
    if (cur.visibleColumns.length <= 1) return
    patchPrefs({ visibleColumns: cur.visibleColumns.filter((k) => k !== columnKey) })
  } else {
    patchPrefs({ visibleColumns: [...cur.visibleColumns, columnKey] })
  }
}

export function resetDefaultColumns(): void {
  patchPrefs({ visibleColumns: ['serialNumber', 'subject', 'status', 'assignedTo', 'gmtModified'] })
}

export function goToPage(nextPage: number): void {
  const page = Math.max(1, Math.round(nextPage))
  const current = read(paginationAtom)
  if (page === read(pageAtom)) return
  if (page > current.page && !current.hasNextPage) return
  void loadWorkitems(page)
}

export function refreshList(): void {
  const cur = getPrefs()
  if (cur.projectId) {
    void fetchStatusesFor(cur.projectId, cur.category, panelRunId)
  }
  if (read(projectsAtom).length === 0) {
    void loadProjects(cur.projectId)
  } else {
    void loadWorkitems(read(pageAtom))
  }
}

export async function openDetail(
  workitemId: string,
  opts?: { pushCurrent?: boolean; preserveStack?: boolean }
): Promise<void> {
  if (!workitemId) return
  const runId = panelRunId
  const curRoute = getCurrentDetailRoute()
  if (opts?.pushCurrent) {
    if (curRoute && !(curRoute.kind === 'workitem' && curRoute.workitemId === workitemId)) {
      pushDetailBackRoute(curRoute)
    }
  } else if (!opts?.preserveStack) {
    clearDetailBackStack()
  }
  const isSameItem = read(activeWorkitemIdAtom) === workitemId && read(detailAtom)?.id === workitemId
  if (!isSameItem) {
    set(commentDraftAtom, '')
    set(detailAtom, null)
  }
  set(commentErrorAtom, null)
  set(workitemUpdateErrorAtom, null)
  set(editWorkitemOpenAtom, false)
  set(childWorkitemsAtom, [])
  set(activeCrKeyAtom, null)
  set(activeRunKeyAtom, null)
  set(activeWorkitemIdAtom, workitemId)
  set(detailLoadingAtom, true)
  set(detailErrorAtom, null)
  void loadOrgMembers()

  const seq = ++detailReqSeq
  try {
    const res = await plugin.request('yunxiao.getWorkitemDetail', { workitemId })
    if (runId !== panelRunId || seq !== detailReqSeq) return
    set(detailLoadingAtom, false)
    if (!res.ok) {
      set(detailErrorAtom, res.error)
      handleUnauthorized(res.error)
      return
    }
    set(detailAtom, res.data)
    set(editSubjectDraftAtom, res.data.subject)
    set(editDescDraftAtom, res.data.description)
    set(editSprintDraftAtom, res.data.sprintId ?? '')
  } catch (err) {
    if (runId !== panelRunId || seq !== detailReqSeq) return
    set(detailLoadingAtom, false)
    set(detailErrorAtom, {
      code: 'network_error',
      message: err instanceof Error ? err.message : '加载工作项详情失败，请重试。',
      retryable: true
    })
  }
}

export function refreshDetail(): void {
  const id = read(activeWorkitemIdAtom)
  if (id) void openDetail(id, { preserveStack: true })
}

export function closeDetail(): void {
  detailReqSeq += 1
  set(activeWorkitemIdAtom, null)
  set(detailAtom, null)
  set(detailErrorAtom, null)
  set(detailLoadingAtom, false)
  const prev = popDetailBackRoute()
  if (prev) reopenDetailRoute(prev)
}

registerDetailOpener('workitem', (route) => {
  void openDetail(route.workitemId, { preserveStack: true })
})

export async function loadChildWorkitemsForActive(): Promise<void> {
  const detail = read(detailAtom)
  const projectId = detail?.spaceId || getPrefs().projectId
  if (!detail || !projectId) return
  try {
    const res = await plugin.request('yunxiao.listChildWorkitems', {
      projectId,
      parentId: detail.id
    })
    if (res.ok) set(childWorkitemsAtom, res.data.items)
  } catch {
    // Ignore child item fetch failures.
  }
}

export async function submitWorkitemEdit(): Promise<void> {
  const detail = read(detailAtom)
  if (!detail) return
  const subject = read(editSubjectDraftAtom).trim()
  const description = read(editDescDraftAtom)
  const sprint = read(editSprintDraftAtom).trim()
  if (!subject) {
    set(workitemUpdateErrorAtom, '标题不能为空。')
    return
  }
  set(workitemUpdatingAtom, true)
  set(workitemUpdateErrorAtom, null)
  try {
    const res = await plugin.request('yunxiao.updateWorkitem', {
      workitemId: detail.id,
      subject,
      description,
      ...(sprint && sprint !== '__none__' ? { sprint } : {})
    })
    set(workitemUpdatingAtom, false)
    if (!res.ok) {
      set(workitemUpdateErrorAtom, res.error.message)
      handleUnauthorized(res.error)
      return
    }
    set(editWorkitemOpenAtom, false)
    showFeedback('success', '工作项已更新')
    void openDetail(detail.id)
    void loadWorkitems(read(pageAtom))
  } catch (err) {
    set(workitemUpdatingAtom, false)
    set(workitemUpdateErrorAtom, err instanceof Error ? err.message : '更新工作项失败。')
  }
}

export async function openFileInOrca(workspaceId: string, filePath: string): Promise<void> {
  try {
    const res = await plugin.request('orca.openFile', { workspaceId, path: filePath })
    if (!res.ok) showFeedback('error', res.error.message)
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '打开文件失败。')
  }
}

export async function focusOrcaTerminal(terminalId: string): Promise<void> {
  try {
    const res = await plugin.request('orca.focusTerminal', { terminalId })
    if (!res.ok) showFeedback('error', res.error.message)
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '聚焦终端失败。')
  }
}

export async function loadWorkspaceSessions(workspaceId: string): Promise<void> {
  set(workspaceSessionsLoadingAtom, true)
  try {
    const res = await plugin.request('orca.listAgentSessions', { workspaceId, limit: 8 })
    if (res.ok) set(workspaceSessionsAtom, res.data.sessions)
    else showFeedback('error', res.error.message)
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '读取历史会话失败。')
  } finally {
    set(workspaceSessionsLoadingAtom, false)
  }
}

export async function resumeWorkspaceSession(
  workspaceId: string,
  agent: string,
  sessionId: string
): Promise<void> {
  try {
    const res = await plugin.request('orca.resumeAgentSession', { workspaceId, agent, sessionId })
    if (res.ok) {
      showFeedback('success', res.data.started ? '已恢复 Agent 会话' : '该会话已在终端中运行')
    } else {
      showFeedback('error', res.error.message)
    }
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '恢复会话失败。')
  }
}

export function handleAgentStatusEvent(payload: {
  workspaceId: string | null
  terminalId?: string
  title?: string
  state: 'working' | 'blocked' | 'waiting' | 'done'
  receivedAt: number
  sessionId?: string
}): void {
  if (!payload.workspaceId) return
  const current = read(orcaAgentsByWorkspaceAtom)
  const list = [...(current[payload.workspaceId] ?? [])]
  const matchIdx = list.findIndex(
    (a) => (payload.terminalId && a.terminalId === payload.terminalId) || (payload.sessionId && a.sessionId === payload.sessionId)
  )
  const entry = {
    terminalId: payload.terminalId ?? null,
    title: payload.title ?? null,
    agent: matchIdx >= 0 ? list[matchIdx].agent : null,
    state: payload.state,
    stateStartedAt: payload.receivedAt,
    sessionId: payload.sessionId ?? null,
    taskTitle: matchIdx >= 0 ? list[matchIdx].taskTitle : null
  }
  if (matchIdx >= 0) list[matchIdx] = entry
  else list.unshift(entry)
  set(orcaAgentsByWorkspaceAtom, { ...current, [payload.workspaceId]: list })
}

export async function resolveCurrentWorkspaceContext(branch: string, serial?: string | null): Promise<void> {
  const prefs = getPrefs()
  set(resolvedContextLoadingAtom, true)
  try {
    const res = await plugin.request('yunxiao.resolveContext', {
      branch,
      ...(serial ? { serial } : {}),
      projectId: prefs.projectId,
      repoId: prefs.codeupRepoId
    })
    if (res.ok) {
      set(resolvedContextAtom, {
        branch,
        workitem: res.data.workitem,
        pullRequest: res.data.pullRequest
      })
    }
  } catch {
    // Best-effort lookup.
  } finally {
    set(resolvedContextLoadingAtom, false)
  }
}

export function toggleBatchSelectItem(workitemId: string): void {
  const cur = read(batchSelectedIdsAtom)
  if (cur.includes(workitemId)) {
    set(batchSelectedIdsAtom, cur.filter((id) => id !== workitemId))
  } else {
    set(batchSelectedIdsAtom, [...cur, workitemId])
  }
}

export function openBatchDispatch(): void {
  const gitProjects = read(orcaProjectsAtom).filter((p) => p.kind === 'git')
  const prefs = getPrefs()
  const preferredProject =
    prefs.lastOrcaProjectId && gitProjects.some((p) => p.id === prefs.lastOrcaProjectId)
      ? prefs.lastOrcaProjectId
      : (gitProjects[0]?.id ?? '')
  set(batchDispatchProjectIdAtom, preferredProject)
  set(batchDispatchAgentAtom, read(defaultAgentAtom) || prefs.lastAgent || 'claude')
  set(batchDispatchResultsAtom, [])
  set(activeToolViewAtom, 'batch')
}

export async function submitBatchDispatch(): Promise<void> {
  const selectedIds = read(batchSelectedIdsAtom)
  const items = read(workitemsAtom).filter((w) => selectedIds.includes(w.id))
  const projectId =
    read(batchDispatchProjectIdAtom) ||
    read(orcaProjectsAtom).find((p) => p.kind === 'git')?.id ||
    ''
  const project = read(orcaProjectsAtom).find((p) => p.id === projectId)
  if (!projectId || items.length === 0) {
    showFeedback('error', '请选择目标 Git 项目和至少一个工作项。')
    return
  }
  const tpls = read(promptTemplatesAtom)
  set(batchDispatchSubmittingAtom, true)
  try {
    const baseBranch = read(batchDispatchBaseBranchAtom).trim()
    const agent = read(batchDispatchAgentAtom)
    const res = await plugin.request('orca.batchCreateWorkspaces', {
      projectId,
      hostId: project?.hostId ?? null,
      projectName: project?.name ?? null,
      ...(baseBranch ? { baseBranch } : {}),
      ...(agent ? { agent } : {}),
      skipSetup: read(batchDispatchSkipSetupAtom),
      concurrency: read(batchDispatchConcurrencyAtom),
      items: items.map((w) => ({
        workitemId: w.id,
        serialNumber: w.serialNumber,
        subject: w.subject,
        branchName: suggestBranchName(w),
        prompt: buildWorkitemPrompt(w, tpls.workitem)
      }))
    })
    if (!res.ok) {
      showFeedback('error', res.error.message)
      return
    }
    set(workspaceLinksAtom, res.data.links)
    set(batchDispatchResultsAtom, res.data.results)
    const okCount = res.data.results.filter((r) => r.ok).length
    showFeedback('success', `批量派发完成：成功 ${okCount} / ${res.data.results.length}`)
    set(batchSelectModeAtom, false)
    set(batchSelectedIdsAtom, [])
    void refreshOrcaState()
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '批量派发失败。')
  } finally {
    set(batchDispatchSubmittingAtom, false)
  }
}

export async function copySerialNumber(serialNumber: string): Promise<void> {
  await copyTextWithFeedback(serialNumber, `编号：${serialNumber}`)
}

export async function copySuggestedBranch(
  item: Pick<WorkItemSummary, 'serialNumber' | 'categoryId' | 'workitemTypeName'>
): Promise<void> {
  const branch = suggestBranchName(item)
  await copyTextWithFeedback(branch, `分支名：${branch}`)
}

export async function refreshOrcaState(): Promise<void> {
  const runId = panelRunId
  const reqSeq = ++orcaStateReqSeq
  const mutSeq = linksMutationSeq
  set(orcaStateLoadingAtom, true)
  set(orcaStateErrorAtom, null)
  try {
    const res = await plugin.request('orca.getWorkspaceState', {})
    if (runId !== panelRunId || reqSeq !== orcaStateReqSeq) return
    set(orcaStateLoadingAtom, false)
    if (!res.ok) {
      set(orcaStateErrorAtom, res.error)
      return
    }
    set(orcaProjectsAtom, res.data.projects)
    set(orcaWorkspacesAtom, res.data.workspaces)
    set(focusedWorkspaceIdAtom, res.data.focusedWorkspaceId)
    if (res.data.agents) {
      set(orcaAgentsByWorkspaceAtom, { ...read(orcaAgentsByWorkspaceAtom), ...res.data.agents })
    }
    if (res.data.bindings) {
      set(projectBindingsAtom, res.data.bindings)
    }
    if (mutSeq === linksMutationSeq) {
      set(workspaceLinksAtom, res.data.links)
    }

    // Fill default selections in composer when opened before state arrived.
    const curPrefs = getPrefs()
    const gitProjects = res.data.projects.filter((p) => p.kind === 'git')
    if (!read(composerProjectIdAtom) && gitProjects.length > 0) {
      const preferred =
        curPrefs.lastOrcaProjectId && gitProjects.some((p) => p.id === curPrefs.lastOrcaProjectId)
          ? curPrefs.lastOrcaProjectId
          : gitProjects[0].id
      set(composerProjectIdAtom, preferred)
    }
    if (!read(composerWorkspaceIdAtom) && res.data.workspaces.length > 0) {
      const preferredWs =
        res.data.focusedWorkspaceId &&
        res.data.workspaces.some((w) => w.id === res.data.focusedWorkspaceId)
          ? res.data.focusedWorkspaceId
          : res.data.workspaces[0].id
      set(composerWorkspaceIdAtom, preferredWs)
    }
  } catch (err) {
    if (runId !== panelRunId) return
    set(orcaStateLoadingAtom, false)
    set(orcaStateErrorAtom, {
      code: 'network_error',
      message: err instanceof Error ? err.message : '读取 Orca 项目与工作区失败。',
      retryable: true
    })
  }
}

export function handleWorkspaceChangedEvent(
  context: { workspaceId?: string; branch?: string } | null
): void {
  if (context === null) {
    set(focusedWorkspaceIdAtom, null)
    return
  }
  if (typeof context.workspaceId === 'string' && context.workspaceId.trim()) {
    set(focusedWorkspaceIdAtom, context.workspaceId.trim())
  }
}

export function openWorkspaceComposerForTarget(target: WorkspaceComposerTarget): void {
  const runId = panelRunId
  const curPrefs = getPrefs()
  const gitProjects = read(orcaProjectsAtom).filter((p) => p.kind === 'git')
  const workspaces = read(orcaWorkspacesAtom)
  const focusedId = read(focusedWorkspaceIdAtom)

  const defaultProject =
    curPrefs.lastOrcaProjectId && gitProjects.some((p) => p.id === curPrefs.lastOrcaProjectId)
      ? curPrefs.lastOrcaProjectId
      : (gitProjects[0]?.id ?? '')
  const preferredWsId =
    target.initialWorkspaceId && workspaces.some((w) => w.id === target.initialWorkspaceId)
      ? target.initialWorkspaceId
      : focusedId && workspaces.some((w) => w.id === focusedId)
        ? focusedId
        : (workspaces[0]?.id ?? '')

  set(workspaceComposerTargetAtom, target)
  set(composerModeAtom, target.initialMode)
  set(composerProjectIdAtom, defaultProject)
  set(composerWorkspaceIdAtom, preferredWsId)
  set(composerBranchNameAtom, target.suggestedBranch)
  set(composerBaseBranchAtom, '')
  set(composerAgentAtom, curPrefs.lastAgent || 'claude')
  set(composerDefaultPromptAtom, target.initialPrompt)
  set(composerPromptAtom, target.initialPrompt)
  set(composerPromptDirtyAtom, false)
  set(composerOpenAfterAtom, true)
  set(composerSkipSetupAtom, false)
  set(composerSyncWorkitemAtom, target.kind === 'workitem' ? curPrefs.syncWorkitemOnStart : false)
  set(composerSubmittingAtom, false)
  set(composerErrorAtom, null)

  void refreshOrcaState()

  if (target.enrichWorkitemId) {
    const enrichId = target.enrichWorkitemId
    const seq = ++composerDetailReqSeq
    set(composerPromptLoadingAtom, true)
    void plugin
      .request('yunxiao.getWorkitemDetail', { workitemId: enrichId })
      .then((res) => {
        if (runId !== panelRunId || seq !== composerDetailReqSeq) return
        set(composerPromptLoadingAtom, false)
        const active = read(workspaceComposerTargetAtom)
        if (!active || active.id !== target.id) return
        if (res.ok) {
          const enriched = buildWorkitemPrompt(res.data)
          set(composerDefaultPromptAtom, enriched)
          if (!read(composerPromptDirtyAtom)) {
            set(composerPromptAtom, enriched)
          }
        }
      })
      .catch(() => {
        if (runId === panelRunId && seq === composerDetailReqSeq) {
          set(composerPromptLoadingAtom, false)
        }
      })
  } else {
    set(composerPromptLoadingAtom, false)
  }
}

export function resetComposerPrompt(): void {
  set(composerPromptAtom, read(composerDefaultPromptAtom))
  set(composerPromptDirtyAtom, false)
}

export function openWorkspaceComposer(
  item: WorkItemSummary | WorkItemDetail,
  mode: ComposerMode = 'create',
  workspaceId?: string
): void {
  const hasFullDetail = 'description' in item && typeof item.description === 'string'
  const tpls = read(promptTemplatesAtom)
  openWorkspaceComposerForTarget({
    kind: 'workitem',
    id: item.id,
    badge: item.serialNumber,
    title: item.subject,
    suggestedBranch: suggestBranchName(item),
    initialPrompt: buildWorkitemPrompt(item, tpls.workitem),
    initialMode: mode,
    initialWorkspaceId: workspaceId,
    linkableWorkitemId: item.id,
    enrichWorkitemId: hasFullDetail ? undefined : item.id,
    workitemStatusId: item.statusId,
    workitemAssignedToId: item.assignedToId,
    workitemSerial: item.serialNumber
  })
}

export async function transitionWorkitemFromExternal(
  workitemId: string,
  patch: { status?: string; comment?: string }
): Promise<{ ok: boolean; message: string }> {
  if (!workitemId) return { ok: false, message: '缺少工作项 ID。' }
  const runId = panelRunId
  const notes: string[] = []
  let hadError = false
  let errMsg = ''

  if (patch.status) {
    try {
      const res = await plugin.request('yunxiao.updateWorkitem', {
        workitemId,
        status: patch.status
      })
      if (runId !== panelRunId) return { ok: false, message: '面板已刷新。' }
      if (res.ok) {
        notes.push('已更新状态')
      } else {
        hadError = true
        errMsg = res.error.message
        handleUnauthorized(res.error)
      }
    } catch (err) {
      hadError = true
      errMsg = err instanceof Error ? err.message : '更新状态失败。'
    }
  }

  const commentText = patch.comment?.trim()
  if (commentText) {
    try {
      const res = await plugin.request('yunxiao.createComment', {
        workitemId,
        content: commentText
      })
      if (runId !== panelRunId) return { ok: false, message: '面板已刷新。' }
      if (res.ok) {
        notes.push('已记录评论')
      } else {
        hadError = true
        errMsg = errMsg || res.error.message
        handleUnauthorized(res.error)
      }
    } catch (err) {
      hadError = true
      errMsg = errMsg || (err instanceof Error ? err.message : '发表评论失败。')
    }
  }

  if (notes.length > 0) {
    void loadWorkitems(read(pageAtom))
    if (read(activeWorkitemIdAtom) === workitemId) {
      void openDetail(workitemId)
    }
  }

  if (hadError && notes.length === 0) {
    return { ok: false, message: errMsg || '同步工作项失败。' }
  }
  if (hadError) {
    return { ok: true, message: `${notes.join('、')}，但部分操作未完成：${errMsg}` }
  }
  return { ok: true, message: notes.length > 0 ? notes.join('、') : '无需变更' }
}

export function closeWorkspaceComposer(): void {
  composerDetailReqSeq += 1
  set(workspaceComposerTargetAtom, null)
  set(composerPromptLoadingAtom, false)
  set(composerErrorAtom, null)
  set(composerSubmittingAtom, false)
}

export async function submitWorkspaceComposer(): Promise<void> {
  const target = read(workspaceComposerTargetAtom)
  if (!target) return
  const runId = panelRunId
  const mode = read(composerModeAtom)
  const rawAgent = read(composerAgentAtom)
  const agent = rawAgent && rawAgent !== '__none__' ? rawAgent : ''
  const prompt = read(composerPromptAtom).trim()
  const openAfter = read(composerOpenAfterAtom)
  const recordLink = Boolean(target.linkableWorkitemId)
  const shouldSyncWorkitem =
    target.kind === 'workitem' && Boolean(target.linkableWorkitemId) && read(composerSyncWorkitemAtom)
  const workitemMeta = recordLink
    ? {
        workitemSerial: target.workitemSerial ?? target.badge,
        workitemSubject: target.title
      }
    : {}

  const maybeSyncWorkitem = async (): Promise<string> => {
    if (!shouldSyncWorkitem || !target.linkableWorkitemId) return ''
    patchPrefs({ syncWorkitemOnStart: true })
    const allStatuses = mergeStatusOptions(
      read(workflowStatusesAtom),
      read(observedStatusesAtom),
      [],
      {}
    )
    const inProgress = findInProgressStatus(allStatuses)
    const me = read(currentUserAtom)
    const patchStatus =
      inProgress && inProgress.id !== target.workitemStatusId ? inProgress.id : undefined
    const patchAssignee =
      me && me.id !== target.workitemAssignedToId ? me.id : undefined
    if (!patchStatus && !patchAssignee) return ''
    try {
      const syncRes = await plugin.request('yunxiao.updateWorkitem', {
        workitemId: target.linkableWorkitemId,
        ...(patchStatus ? { status: patchStatus } : {}),
        ...(patchAssignee ? { assignedTo: patchAssignee } : {})
      })
      if (runId !== panelRunId) return ''
      if (!syncRes.ok) {
        handleUnauthorized(syncRes.error)
        return `（状态同步未完成：${syncRes.error.message}）`
      }
      void loadWorkitems(read(pageAtom))
      if (read(activeWorkitemIdAtom) === target.linkableWorkitemId) {
        void openDetail(target.linkableWorkitemId)
      }
      if (patchStatus && patchAssignee) return '，已同步状态并指派给我'
      return patchStatus ? '，已同步状态为进行中' : '，已指派给我'
    } catch (err) {
      const msg = err instanceof Error ? err.message : '网络异常'
      return `（状态同步未完成：${msg}）`
    }
  }

  set(composerSubmittingAtom, true)
  set(composerErrorAtom, null)

  try {
    if (mode === 'create') {
      const projectId = read(composerProjectIdAtom)
      const name = read(composerBranchNameAtom).trim()
      const baseBranch = read(composerBaseBranchAtom).trim()
      const skipSetup = read(composerSkipSetupAtom)
      const project = read(orcaProjectsAtom).find((p) => p.id === projectId)
      if (!projectId || !name) {
        set(composerSubmittingAtom, false)
        set(composerErrorAtom, '请选择 Git 项目并填写工作区/分支名。')
        return
      }
      const res = await plugin.request('orca.createWorkspaceFromWorkitem', {
        workitemId: target.linkableWorkitemId ?? target.id,
        projectId,
        hostId: project?.hostId ?? null,
        name,
        ...(baseBranch ? { baseBranch } : {}),
        ...(agent ? { agent } : {}),
        ...(agent && prompt ? { prompt } : {}),
        skipSetup,
        open: openAfter,
        projectName: project?.name ?? null,
        recordLink,
        ...workitemMeta
      })
      if (runId !== panelRunId) return
      set(composerSubmittingAtom, false)
      if (!res.ok) {
        set(composerErrorAtom, res.error.message)
        return
      }
      patchPrefs({
        lastOrcaProjectId: projectId,
        ...(agent ? { lastAgent: agent } : {})
      })
      linksMutationSeq += 1
      set(workspaceLinksAtom, res.data.links)
      closeWorkspaceComposer()
      const syncSuffix = await maybeSyncWorkitem()
      if (runId !== panelRunId) return
      showFeedback(
        'success',
        `${agent ? `已创建工作区 ${name} 并启动 ${agent}` : `已创建工作区 ${name}`}${syncSuffix}`
      )
      void refreshOrcaState()
      return
    }

    if (mode === 'launch') {
      const workspaceId = read(composerWorkspaceIdAtom)
      if (!workspaceId || !agent) {
        set(composerSubmittingAtom, false)
        set(composerErrorAtom, '请选择工作区与 Agent。')
        return
      }
      const res = await plugin.request('orca.launchAgentInWorkspace', {
        workitemId: target.linkableWorkitemId ?? target.id,
        workspaceId,
        agent,
        ...(prompt ? { prompt } : {}),
        open: openAfter,
        recordLink,
        ...workitemMeta
      })
      if (runId !== panelRunId) return
      set(composerSubmittingAtom, false)
      if (!res.ok) {
        set(composerErrorAtom, res.error.message)
        return
      }
      patchPrefs({ lastAgent: agent })
      linksMutationSeq += 1
      set(workspaceLinksAtom, res.data.links)
      closeWorkspaceComposer()
      const syncSuffix = await maybeSyncWorkitem()
      if (runId !== panelRunId) return
      showFeedback(
        'success',
        `${recordLink ? `已在工作区启动 ${agent} 并关联` : `已在工作区启动 ${agent}`}${syncSuffix}`
      )
      return
    }

    const workspaceId = read(composerWorkspaceIdAtom)
    if (!workspaceId || !target.linkableWorkitemId) {
      set(composerSubmittingAtom, false)
      set(composerErrorAtom, '请选择要关联的工作区。')
      return
    }
    const res = await plugin.request('orca.linkWorkspace', {
      workitemId: target.linkableWorkitemId,
      workspaceId,
      ...workitemMeta
    })
    if (runId !== panelRunId) return
    set(composerSubmittingAtom, false)
    if (!res.ok) {
      set(composerErrorAtom, res.error.message)
      return
    }
    linksMutationSeq += 1
    set(workspaceLinksAtom, res.data.links)
    closeWorkspaceComposer()
    showFeedback('success', '已关联工作区')
  } catch (err) {
    if (runId !== panelRunId) return
    set(composerSubmittingAtom, false)
    set(composerErrorAtom, err instanceof Error ? err.message : '操作失败，请重试。')
  }
}

export async function openLinkedWorkspace(workspaceId: string): Promise<void> {
  const runId = panelRunId
  try {
    const res = await plugin.request('orca.openWorkspace', { workspaceId })
    if (runId !== panelRunId) return
    if (!res.ok) {
      showFeedback('error', res.error.message)
    }
  } catch (err) {
    if (runId !== panelRunId) return
    showFeedback('error', err instanceof Error ? err.message : '打开工作区失败。')
  }
}

export async function unlinkWorkitemWorkspace(workitemId: string, workspaceId: string): Promise<void> {
  const runId = panelRunId
  try {
    const res = await plugin.request('orca.unlinkWorkspace', { workitemId, workspaceId })
    if (runId !== panelRunId) return
    if (res.ok) {
      linksMutationSeq += 1
      set(workspaceLinksAtom, res.data.links)
      showFeedback('success', '已取消关联工作区')
    } else {
      showFeedback('error', res.error.message)
    }
  } catch (err) {
    if (runId !== panelRunId) return
    showFeedback('error', err instanceof Error ? err.message : '取消关联失败。')
  }
}

async function loadWorkitemTypesForCreate(category: WorkitemCategory): Promise<void> {
  const projectId = getPrefs().projectId
  if (!projectId) {
    set(createTypesAtom, [])
    set(createTypeIdAtom, '')
    return
  }
  const runId = panelRunId
  const seq = ++createTypesReqSeq
  set(createTypesLoadingAtom, true)
  set(createErrorAtom, null)
  try {
    const res = await plugin.request('yunxiao.listWorkitemTypes', { projectId, category })
    if (runId !== panelRunId || seq !== createTypesReqSeq) return
    set(createTypesLoadingAtom, false)
    if (!res.ok) {
      set(createTypesAtom, [])
      set(createTypeIdAtom, '')
      set(createErrorAtom, res.error.message)
      handleUnauthorized(res.error)
      return
    }
    set(createTypesAtom, res.data.types)
    set(createTypeIdAtom, res.data.types[0]?.id ?? '')
  } catch (err) {
    if (runId !== panelRunId || seq !== createTypesReqSeq) return
    set(createTypesLoadingAtom, false)
    set(createErrorAtom, err instanceof Error ? err.message : '加载工作项类型失败。')
  }
}

export function openCreateWorkitem(): void {
  const curPrefs = getPrefs()
  set(createCategoryAtom, curPrefs.category)
  if (!read(createAssigneeIdAtom)) {
    const userId = read(currentUserAtom)?.id ?? ''
    if (userId) set(createAssigneeIdAtom, userId)
  }
  set(createAssigneeFilterAtom, '')
  set(createErrorAtom, null)
  set(createSubmittingAtom, false)
  set(createFormOpenAtom, true)
  void loadWorkitemTypesForCreate(curPrefs.category)
  void loadOrgMembers()
}

export function closeCreateWorkitem(): void {
  // Intentionally keep createSubjectDraftAtom, createDescDraftAtom & createAssigneeIdAtom so accidental dismissal keeps drafts.
  set(createFormOpenAtom, false)
  set(createAssigneeFilterAtom, '')
  set(createErrorAtom, null)
  set(createSubmittingAtom, false)
}

export function clearCreateWorkitemDraft(): void {
  set(createSubjectDraftAtom, '')
  set(createDescDraftAtom, '')
  set(createSprintIdAtom, '')
  set(createPriorityAtom, '')
  set(createAssigneeIdAtom, read(currentUserAtom)?.id ?? '')
  set(createAssigneeFilterAtom, '')
  set(createErrorAtom, null)
}

export function setCreateCategory(category: WorkitemCategory): void {
  set(createCategoryAtom, category)
  void loadWorkitemTypesForCreate(category)
}

export async function submitCreateWorkitem(): Promise<void> {
  const projectId = getPrefs().projectId
  const workitemTypeId = read(createTypeIdAtom)
  const subject = read(createSubjectDraftAtom).trim()
  const description = read(createDescDraftAtom)
  const category = read(createCategoryAtom)
  const assignedTo = read(createAssigneeIdAtom).trim() || read(currentUserAtom)?.id || ''

  if (!projectId || !workitemTypeId || !subject) {
    set(createErrorAtom, '请选择项目与工作项类型，并填写标题。')
    return
  }

  const sprint = read(createSprintIdAtom)
  const priority = read(createPriorityAtom)
  const runId = panelRunId
  set(createSubmittingAtom, true)
  set(createErrorAtom, null)
  try {
    const res = await plugin.request('yunxiao.createWorkitem', {
      projectId,
      workitemTypeId,
      subject,
      description,
      ...(assignedTo ? { assignedTo } : {}),
      ...(sprint && sprint !== '__none__' ? { sprint } : {}),
      ...(priority && priority !== '__none__' ? { priority } : {})
    })
    if (runId !== panelRunId) return
    set(createSubmittingAtom, false)
    if (!res.ok) {
      set(createErrorAtom, res.error.message)
      handleUnauthorized(res.error)
      return
    }
    set(createSubjectDraftAtom, '')
    set(createDescDraftAtom, '')
    set(createAssigneeIdAtom, read(currentUserAtom)?.id ?? '')
    set(createAssigneeFilterAtom, '')
    set(createFormOpenAtom, false)
    if (getPrefs().category !== category) {
      patchPrefs({ category })
    }
    showFeedback('success', `已创建工作项：${res.data.serialNumber}`)
    void loadWorkitems(1)
    void openDetail(res.data.id)
  } catch (err) {
    if (runId !== panelRunId) return
    set(createSubmittingAtom, false)
    set(createErrorAtom, err instanceof Error ? err.message : '创建工作项失败。')
  }
}

export async function submitComment(): Promise<void> {
  const workitemId = read(activeWorkitemIdAtom)
  const content = read(commentDraftAtom).trim()
  if (!workitemId || !content) {
    set(commentErrorAtom, '请输入评论内容。')
    return
  }

  const runId = panelRunId
  set(commentSubmittingAtom, true)
  set(commentErrorAtom, null)
  try {
    const res = await plugin.request('yunxiao.createComment', { workitemId, content })
    if (runId !== panelRunId) return
    set(commentSubmittingAtom, false)
    if (!res.ok) {
      set(commentErrorAtom, res.error.message)
      handleUnauthorized(res.error)
      return
    }
    set(commentDraftAtom, '')
    showFeedback('success', '评论已发表')
    void openDetail(workitemId)
  } catch (err) {
    if (runId !== panelRunId) return
    set(commentSubmittingAtom, false)
    set(commentErrorAtom, err instanceof Error ? err.message : '发表评论失败。')
  }
}

export function subscribeSettingsChanges(ctx: PanelContext): void {
  ctx.subscriptions.push(
    settings.onDidChange(({ key }) => {
      if (key === 'pageSize') {
        void settings.get('pageSize').then((val) => {
          if (typeof val === 'number' && Number.isFinite(val)) {
            set(pageSizeAtom, Math.min(200, Math.max(5, Math.round(val))))
            if (read(configuredAtom) && !read(needsReauthAtom)) {
              void loadWorkitems(1)
            }
          }
        })
      } else if (key === 'organizationId') {
        void settings.get('organizationId').then((val) => {
          if (typeof val === 'string') {
            set(orgIdInputAtom, val.trim())
            if (read(configuredAtom) && !read(needsReauthAtom)) {
              void loadProjects()
            }
          }
        })
      } else if (key === 'apiBaseUrl') {
        void settings.get('apiBaseUrl').then((val) => {
          if (typeof val === 'string') set(apiBaseUrlAtom, val.trim())
        })
      } else if (key === 'webBaseUrl') {
        void settings.get('webBaseUrl').then((val) => {
          if (typeof val === 'string') set(webBaseUrlAtom, val.trim())
        })
      } else if (key === 'defaultAgent') {
        void settings.get('defaultAgent').then((val) => {
          if (typeof val === 'string' && val.trim()) set(defaultAgentAtom, val.trim())
        })
      } else if (key === 'enableNotifications') {
        void settings.get('enableNotifications').then((val) => {
          if (typeof val === 'boolean') set(enableNotificationsAtom, val)
        })
      } else if (key === 'autoRefreshOnTrigger') {
        void settings.get('autoRefreshOnTrigger').then((val) => {
          if (typeof val === 'boolean') set(autoRefreshOnTriggerAtom, val)
        })
      } else if (key === 'enableHooksEnvInjection') {
        void settings.get('enableHooksEnvInjection').then((val) => {
          if (typeof val === 'boolean') set(enableHooksEnvInjectionAtom, val)
        })
      } else if (key === 'enableMcpTokenBridge') {
        void settings.get('enableMcpTokenBridge').then((val) => {
          if (typeof val === 'boolean') set(enableMcpTokenBridgeAtom, val)
        })
      } else if (key === 'enablePromptAutoEnrich') {
        void settings.get('enablePromptAutoEnrich').then((val) => {
          if (typeof val === 'boolean') set(enablePromptAutoEnrichAtom, val)
        })
      } else if (
        key === 'promptTemplateWorkitem' ||
        key === 'promptTemplateReview' ||
        key === 'promptTemplateDebug'
      ) {
        void settings.get().then((all) => {
          set(promptTemplatesAtom, {
            workitem: typeof all.promptTemplateWorkitem === 'string' ? all.promptTemplateWorkitem : '',
            review: typeof all.promptTemplateReview === 'string' ? all.promptTemplateReview : '',
            debug: typeof all.promptTemplateDebug === 'string' ? all.promptTemplateDebug : ''
          })
        })
      }
    })
  )
}
