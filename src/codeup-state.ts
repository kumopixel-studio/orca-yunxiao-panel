// Codeup (Repositories & Change Requests / PR) state atoms and async actions.

import { atom, files, plugin, read, set, type Tone } from 'orca'
import {
  activeCrKeyAtom,
  activeRunKeyAtom,
  activeWorkitemIdAtom,
  clearDetailBackStack,
  getCurrentDetailRoute,
  popDetailBackRoute,
  pushDetailBackRoute,
  registerDetailOpener,
  reopenDetailRoute
} from './state/core'
import {
  EMPTY_PAGINATION,
  formatDateTime,
  getPrefs,
  handleUnauthorized,
  loadOrgMembers,
  mergeStatusOptions,
  normalizePrLinks,
  observedStatusesAtom,
  offlineBannerAtom,
  openWorkspaceComposerForTarget,
  orcaAgentsByWorkspaceAtom,
  orcaWorkspacesAtom,
  orgIdInputAtom,
  pageSizeAtom,
  patchPrefs,
  prLinksAtom,
  promptTemplatesAtom,
  recordWorkitemPrLink,
  saveSwrCachePatch,
  showFeedback,
  swrCacheAtom,
  transitionWorkitemFromExternal,
  updateLinkedPrStatus,
  workflowStatusesAtom,
  workitemsAtom,
  workspaceLinksAtom
} from './panel-state'

export { activeCrKeyAtom }
import type {
  CodeupBranch,
  CodeupChangeRequest,
  CodeupChangeRequestDetail,
  CodeupCommit,
  CodeupGitPreflight,
  CodeupMergeType,
  CodeupProtectedBranch,
  CodeupRepo,
  CodeupRoleFilter,
  CodeupStateFilter,
  FlowPipelineRunSummary,
  PaginationMeta,
  WorkItemDetail,
  WorkItemSummary,
  YunxiaoError
} from './protocol'
import {
  buildChangeRequestFixCommentsPrompt,
  buildChangeRequestReviewPrompt,
  buildPrDraftFromWorkitem,
  buildPrPatchExport,
  extractSerialNumberFromText,
  findCompletedStatus,
  suggestBranchName
} from './task-actions'

export const codeupLoadedAtom = atom<boolean>(false)
export const codeupReposAtom = atom<CodeupRepo[]>([])
export const codeupReposLoadingAtom = atom<boolean>(false)
export const codeupReposErrorAtom = atom<YunxiaoError | null>(null)
export const codeupMatchedRepoIdAtom = atom<string | null>(null)
export const codeupFocusedBranchAtom = atom<string | null>(null)
export const codeupRepoFilterAtom = atom<string>('')

export const codeupPrsAtom = atom<CodeupChangeRequest[]>([])
export const codeupPaginationAtom = atom<PaginationMeta>(EMPTY_PAGINATION)
export const codeupPageAtom = atom<number>(1)
export const codeupListLoadingAtom = atom<boolean>(false)
export const codeupListErrorAtom = atom<YunxiaoError | null>(null)
export const codeupSearchDraftAtom = atom<string>('')
export const codeupSearchActiveAtom = atom<string>('')

// Detail state.
export const crDetailAtom = atom<CodeupChangeRequestDetail | null>(null)
export const crDetailTabAtom = atom<'overview' | 'diffs' | 'comments'>('overview')
export const crDetailLoadingAtom = atom<boolean>(false)
export const crDetailErrorAtom = atom<YunxiaoError | null>(null)

export const crCommentDraftAtom = atom<string>('')
export const crCommentSubmittingAtom = atom<boolean>(false)
export const crCommentErrorAtom = atom<string | null>(null)
export const crCommentFilterAtom = atom<'all' | 'unresolved'>('all')
export const crInlineTargetAtom = atom<{
  filePath: string
  lineNumber: string
  endLineNumber?: string
  content: string
} | null>(null)
export const crInlineSubmittingAtom = atom<boolean>(false)
export const codeupExtraPanelAtom = atom<'commits' | 'protected' | null>(null)
export const codeupCommitsAtom = atom<CodeupCommit[]>([])
export const codeupCommitsLoadingAtom = atom<boolean>(false)
export const codeupProtectedBranchesAtom = atom<CodeupProtectedBranch[]>([])
export const codeupProtectedLoadingAtom = atom<boolean>(false)
export const crConfirmCloseAtom = atom<boolean>(false)
export const crBranchRunsAtom = atom<FlowPipelineRunSummary[]>([])
export const crBranchRunsLoadingAtom = atom<boolean>(false)
export const crTerminalReviewBusyAtom = atom<boolean>(false)

export const crReviewCommentAtom = atom<string>('')
export const crReviewSubmittingAtom = atom<boolean>(false)
export const crReviewErrorAtom = atom<string | null>(null)

export const crMergeTypeAtom = atom<CodeupMergeType>('no-fast-forward')
export const crMergeMessageAtom = atom<string>('')
export const crRemoveSourceBranchAtom = atom<boolean>(false)
export const crMergeConfirmAtom = atom<boolean>(false)
export const crMergeSubmittingAtom = atom<boolean>(false)
export const crMergeErrorAtom = atom<string | null>(null)

// Create PR state.
export const createCrOpenAtom = atom<boolean>(false)
export const createCrRepoIdAtom = atom<string>('')
export const createCrBranchesAtom = atom<CodeupBranch[]>([])
export const createCrBranchesLoadingAtom = atom<boolean>(false)
export const createCrSourceBranchAtom = atom<string>('')
export const createCrTargetBranchAtom = atom<string>('')
export const createCrTitleAtom = atom<string>('')
export const createCrDescAtom = atom<string>('')
export const createCrReviewerIdAtom = atom<string>('')
export const createCrReviewerIdsAtom = atom<string[]>([])
export const createCrReviewerFilterAtom = atom<string>('')
export const createCrCustomBranchAtom = atom<boolean>(false)
export const createCrPreflightAtom = atom<CodeupGitPreflight | null>(null)
export const createCrPreflightLoadingAtom = atom<boolean>(false)
export const createCrDraftLoadingAtom = atom<boolean>(false)
export const createCrSubmittingAtom = atom<boolean>(false)
export const createCrErrorAtom = atom<string | null>(null)
export const createCrWorkitemContextAtom = atom<{
  id: string
  serialNumber: string
  subject: string
  preferredBranch?: string
} | null>(null)
export const createCrPostWorkitemCommentAtom = atom<boolean>(false)

export const mergedCrFollowupAtom = atom<{
  repoId: string
  localId: string
  title: string
  sourceBranch: string
  workitemId: string | null
  workitemSerial: string | null
  workitemSubject: string | null
} | null>(null)
export const mergeFollowupStatusIdAtom = atom<string>('')
export const mergeFollowupCommentAtom = atom<boolean>(false)
export const mergeFollowupSubmittingAtom = atom<boolean>(false)

let codeupRunId = 0
let prListReqSeq = 0
let prDetailReqSeq = 0
let branchesReqSeq = 0
let repoMatchTimer: ReturnType<typeof setTimeout> | null = null

export function resetCodeupLifecycle(): void {
  codeupRunId += 1
  prListReqSeq = 0
  prDetailReqSeq = 0
  branchesReqSeq = 0
  if (repoMatchTimer !== null) {
    clearTimeout(repoMatchTimer)
    repoMatchTimer = null
  }
}

export function scheduleCodeupRepoRematch(): void {
  if (!read(codeupLoadedAtom)) return
  if (repoMatchTimer !== null) clearTimeout(repoMatchTimer)
  repoMatchTimer = setTimeout(() => {
    repoMatchTimer = null
    void loadCodeupRepos()
  }, 400)
}

export function clearCodeupState(): void {
  codeupRunId += 1
  set(codeupLoadedAtom, false)
  set(codeupReposAtom, [])
  set(codeupReposErrorAtom, null)
  set(codeupMatchedRepoIdAtom, null)
  set(codeupFocusedBranchAtom, null)
  set(codeupPrsAtom, [])
  set(codeupPaginationAtom, EMPTY_PAGINATION)
  set(codeupListErrorAtom, null)
  set(activeCrKeyAtom, null)
  set(crDetailAtom, null)
  set(crDetailTabAtom, 'overview')
  set(crDetailErrorAtom, null)
  set(createCrOpenAtom, false)
  set(createCrReviewerFilterAtom, '')
  set(createCrErrorAtom, null)
  set(createCrWorkitemContextAtom, null)
  set(createCrPostWorkitemCommentAtom, false)
  set(mergedCrFollowupAtom, null)
  set(mergeFollowupStatusIdAtom, '')
  set(mergeFollowupCommentAtom, false)
  set(mergeFollowupSubmittingAtom, false)
}

export type ResolvedWorkitemLink = {
  id: string
  serialNumber: string
  subject: string
  statusName?: string | null
}

export function resolveLinkedWorkitemForCr(
  cr: Pick<CodeupChangeRequest, 'projectId' | 'localId' | 'sourceBranch' | 'title'>
): ResolvedWorkitemLink | null {
  const workitems = read(workitemsAtom)
  const prLinks = normalizePrLinks(read(prLinksAtom))
  for (const [workitemId, list] of Object.entries(prLinks)) {
    if (list.some((p) => p.repoId === cr.projectId && p.localId === cr.localId)) {
      const matchedWi = workitems.find((w) => w.id === workitemId)
      if (matchedWi) {
        return {
          id: matchedWi.id,
          serialNumber: matchedWi.serialNumber,
          subject: matchedWi.subject,
          statusName: matchedWi.statusName
        }
      }
      const wsLink = read(workspaceLinksAtom)[workitemId]?.[0]
      return {
        id: workitemId,
        serialNumber: wsLink?.workitemSerial || workitemId,
        subject: wsLink?.workitemSubject || '关联工作项',
        statusName: null
      }
    }
  }

  if (cr.sourceBranch) {
    const workspaces = read(orcaWorkspacesAtom)
    const matchingWsIds = new Set(
      workspaces.filter((w) => w.branch === cr.sourceBranch).map((w) => w.id)
    )
    const wsLinks = read(workspaceLinksAtom)
    for (const [workitemId, list] of Object.entries(wsLinks)) {
      const matchedEntry = list.find(
        (entry) => entry.branch === cr.sourceBranch || matchingWsIds.has(entry.workspaceId)
      )
      if (matchedEntry) {
        const matchedWi = workitems.find((w) => w.id === workitemId)
        if (matchedWi) {
          return {
            id: matchedWi.id,
            serialNumber: matchedWi.serialNumber,
            subject: matchedWi.subject,
            statusName: matchedWi.statusName
          }
        }
        if (matchedEntry.workitemSerial) {
          return {
            id: workitemId,
            serialNumber: matchedEntry.workitemSerial,
            subject: matchedEntry.workitemSubject || '关联工作项',
            statusName: null
          }
        }
      }
    }
  }

  const serial =
    extractSerialNumberFromText(cr.sourceBranch) ?? extractSerialNumberFromText(cr.title)
  if (serial) {
    const matchedWi = workitems.find((w) => w.serialNumber.toUpperCase() === serial)
    if (matchedWi) {
      return {
        id: matchedWi.id,
        serialNumber: matchedWi.serialNumber,
        subject: matchedWi.subject,
        statusName: matchedWi.statusName
      }
    }
  }

  return null
}

export function navigateToChangeRequest(repoId: string, localId: string): void {
  void openChangeRequestDetail(repoId, localId, {
    pushCurrent: Boolean(getCurrentDetailRoute())
  })
}

export function formatReviewerOpinion(
  status: string | null,
  hasReviewed: boolean
): { label: string; tone: Tone } {
  const s = (status ?? '').trim().toUpperCase()
  if (s === 'PASS' || s === 'APPROVED') return { label: '已通过', tone: 'success' }
  if (s === 'NOT_PASS' || s === 'REJECTED') return { label: '不通过', tone: 'danger' }
  if (hasReviewed) return { label: '已评审', tone: 'accent' }
  return { label: '待评审', tone: 'neutral' }
}

export function getCrStatusMeta(status: string): { label: string; tone: Tone } {
  const s = status.toUpperCase()
  if (s === 'MERGED') return { label: '已合并', tone: 'success' }
  if (s === 'CLOSED') return { label: '已关闭', tone: 'neutral' }
  if (s === 'TO_BE_MERGED') return { label: '待合并', tone: 'accent' }
  if (s === 'UNDER_REVIEW') return { label: '评审中', tone: 'warning' }
  if (s === 'UNDER_DEV') return { label: '开发中', tone: 'accent' }
  return { label: status || '未知', tone: 'neutral' }
}

export function isCrOpen(status: string): boolean {
  const s = status.toUpperCase()
  return s !== 'MERGED' && s !== 'CLOSED'
}

export async function loadCodeupRepos(): Promise<void> {
  const runId = codeupRunId
  set(codeupReposLoadingAtom, true)
  set(codeupReposErrorAtom, null)
  try {
    const res = await plugin.request('codeup.listRepos', {})
    if (runId !== codeupRunId) return
    set(codeupReposLoadingAtom, false)
    if (!res.ok) {
      set(codeupReposErrorAtom, res.error)
      handleUnauthorized(res.error)
      return
    }
    set(codeupReposAtom, res.data.repos)
    set(codeupMatchedRepoIdAtom, res.data.matchedRepoId)
    set(codeupFocusedBranchAtom, res.data.focusedBranch)
    set(codeupLoadedAtom, true)

    const cur = getPrefs()
    const savedExists = cur.codeupRepoId
      ? res.data.repos.some((r) => r.id === cur.codeupRepoId)
      : false
    if (!savedExists && res.data.matchedRepoId) {
      patchPrefs({ codeupRepoId: res.data.matchedRepoId })
    } else if (cur.codeupRepoId && !savedExists) {
      patchPrefs({ codeupRepoId: null })
    }
  } catch (err) {
    if (runId !== codeupRunId) return
    set(codeupReposLoadingAtom, false)
    set(codeupReposErrorAtom, {
      code: 'network_error',
      message: err instanceof Error ? err.message : '加载 Codeup 代码库失败。',
      retryable: true
    })
  }
}

export async function loadChangeRequests(targetPage?: number): Promise<void> {
  const runId = codeupRunId
  const cur = getPrefs()
  const page = Math.max(1, targetPage ?? read(codeupPageAtom))
  set(codeupPageAtom, page)
  set(codeupListLoadingAtom, true)
  set(codeupListErrorAtom, null)

  const seq = ++prListReqSeq
  try {
    const res = await plugin.request('codeup.listChangeRequests', {
      repoId: cur.codeupRepoId,
      state: cur.codeupState,
      role: cur.codeupRole,
      search: read(codeupSearchActiveAtom),
      page,
      perPage: read(pageSizeAtom)
    })
    if (runId !== codeupRunId || seq !== prListReqSeq) return
    set(codeupListLoadingAtom, false)
    if (!res.ok) {
      if (res.error.code === 'network_error') {
        const cached = read(swrCacheAtom)
        const org = read(orgIdInputAtom)
        if (cached && cached.organizationId === org && cached.prs?.length) {
          set(codeupPrsAtom, cached.prs)
          set(offlineBannerAtom, `当前处于离线缓存模式（PR 快照：${formatDateTime(cached.updatedAt)}）`)
          return
        }
      }
      set(codeupListErrorAtom, res.error)
      handleUnauthorized(res.error)
      return
    }
    set(offlineBannerAtom, null)
    set(codeupPrsAtom, res.data.items)
    set(codeupPaginationAtom, res.data.pagination)
    set(codeupPageAtom, res.data.pagination.page)
    if (page === 1 && !read(codeupSearchActiveAtom)) {
      saveSwrCachePatch(read(orgIdInputAtom), { prs: res.data.items })
    }
  } catch (err) {
    if (runId !== codeupRunId || seq !== prListReqSeq) return
    set(codeupListLoadingAtom, false)
    set(codeupListErrorAtom, {
      code: 'network_error',
      message: err instanceof Error ? err.message : '加载合并请求列表失败。',
      retryable: true
    })
  }
}

export async function ensureCodeupLoaded(): Promise<void> {
  if (!read(codeupLoadedAtom)) {
    await loadCodeupRepos()
  }
  await loadChangeRequests(1)
}

export function refreshCodeup(): void {
  void loadCodeupRepos().then(() => loadChangeRequests(read(codeupPageAtom)))
}

export function selectCodeupRepo(repoId: string): void {
  const nextId = repoId === '__all__' ? null : repoId
  if (getPrefs().codeupRepoId === nextId) return
  set(codeupPrsAtom, [])
  set(codeupPaginationAtom, EMPTY_PAGINATION)
  patchPrefs({ codeupRepoId: nextId })
  void loadChangeRequests(1)
}

export function selectCodeupState(state: CodeupStateFilter): void {
  if (getPrefs().codeupState === state) return
  patchPrefs({ codeupState: state })
  void loadChangeRequests(1)
}

export function selectCodeupRole(role: CodeupRoleFilter): void {
  if (getPrefs().codeupRole === role) return
  patchPrefs({ codeupRole: role })
  void loadChangeRequests(1)
}

export function resetCodeupFilters(): void {
  set(codeupSearchDraftAtom, '')
  set(codeupSearchActiveAtom, '')
  patchPrefs({ codeupState: 'opened', codeupRole: 'all' })
  void loadChangeRequests(1)
}

export function applyCodeupSearch(override?: string): void {
  const text = (override !== undefined ? override : read(codeupSearchDraftAtom)).trim()
  set(codeupSearchDraftAtom, text)
  set(codeupSearchActiveAtom, text)
  void loadChangeRequests(1)
}

export function clearCodeupSearch(): void {
  set(codeupSearchDraftAtom, '')
  if (!read(codeupSearchActiveAtom)) return
  set(codeupSearchActiveAtom, '')
  void loadChangeRequests(1)
}

export function goToCodeupPage(nextPage: number): void {
  const page = Math.max(1, Math.round(nextPage))
  const current = read(codeupPaginationAtom)
  if (page === read(codeupPageAtom)) return
  if (page > current.page && !current.hasNextPage) return
  void loadChangeRequests(page)
}

export async function openChangeRequestDetail(
  repoId: string,
  localId: string,
  opts?: { pushCurrent?: boolean; preserveStack?: boolean }
): Promise<void> {
  if (!repoId || !localId) return
  const runId = codeupRunId
  const curRoute = getCurrentDetailRoute()
  if (opts?.pushCurrent) {
    if (curRoute && !(curRoute.kind === 'pr' && curRoute.repoId === repoId && curRoute.localId === localId)) {
      pushDetailBackRoute(curRoute)
    }
  } else if (!opts?.preserveStack) {
    clearDetailBackStack()
  }
  const prev = read(activeCrKeyAtom)
  const currentDetail = read(crDetailAtom)
  const isSameCr = Boolean(
    prev &&
      prev.repoId === repoId &&
      prev.localId === localId &&
      currentDetail?.localId === localId &&
      currentDetail?.projectId === repoId
  )
  if (!isSameCr) {
    set(crCommentDraftAtom, '')
    set(crReviewCommentAtom, '')
    set(crMergeMessageAtom, '')
    set(crMergeConfirmAtom, false)
    set(crConfirmCloseAtom, false)
    set(crInlineTargetAtom, null)
    set(crBranchRunsAtom, [])
    set(crDetailAtom, null)
    set(crDetailTabAtom, 'overview')
  }
  set(crCommentErrorAtom, null)
  set(crReviewErrorAtom, null)
  set(crMergeErrorAtom, null)
  set(activeWorkitemIdAtom, null)
  set(activeRunKeyAtom, null)
  set(activeCrKeyAtom, { repoId, localId })
  set(crDetailLoadingAtom, true)
  set(crDetailErrorAtom, null)

  const seq = ++prDetailReqSeq
  try {
    const res = await plugin.request('codeup.getChangeRequestDetail', { repoId, localId })
    if (runId !== codeupRunId || seq !== prDetailReqSeq) return
    set(crDetailLoadingAtom, false)
    if (!res.ok) {
      set(crDetailErrorAtom, res.error)
      handleUnauthorized(res.error)
      return
    }
    set(crDetailAtom, res.data)
  } catch (err) {
    if (runId !== codeupRunId || seq !== prDetailReqSeq) return
    set(crDetailLoadingAtom, false)
    set(crDetailErrorAtom, {
      code: 'network_error',
      message: err instanceof Error ? err.message : '加载合并请求详情失败。',
      retryable: true
    })
  }
}

export function refreshChangeRequestDetail(): void {
  const key = read(activeCrKeyAtom)
  if (key) void openChangeRequestDetail(key.repoId, key.localId, { preserveStack: true })
}

export function closeChangeRequestDetail(): void {
  prDetailReqSeq += 1
  set(activeCrKeyAtom, null)
  set(crDetailAtom, null)
  set(crDetailErrorAtom, null)
  set(crDetailLoadingAtom, false)
  const prev = popDetailBackRoute()
  if (prev) reopenDetailRoute(prev)
}

registerDetailOpener('pr', (route) => {
  void openChangeRequestDetail(route.repoId, route.localId, { preserveStack: true })
})

export async function submitCrComment(): Promise<void> {
  const detail = read(crDetailAtom)
  const content = read(crCommentDraftAtom).trim()
  if (!detail || !content) return
  if (!detail.latestPatchSetBizId) {
    set(crCommentErrorAtom, '未获取到 PR 版本补丁 ID，暂时无法发表评论。')
    return
  }
  const runId = codeupRunId
  set(crCommentSubmittingAtom, true)
  set(crCommentErrorAtom, null)
  try {
    const res = await plugin.request('codeup.createChangeRequestComment', {
      repoId: detail.projectId,
      localId: detail.localId,
      content,
      patchSetBizId: detail.latestPatchSetBizId
    })
    if (runId !== codeupRunId) return
    set(crCommentSubmittingAtom, false)
    if (!res.ok) {
      set(crCommentErrorAtom, res.error.message)
      handleUnauthorized(res.error)
      return
    }
    set(crCommentDraftAtom, '')
    showFeedback('success', 'PR 评论已发表')
    void openChangeRequestDetail(detail.projectId, detail.localId)
  } catch (err) {
    if (runId !== codeupRunId) return
    set(crCommentSubmittingAtom, false)
    set(crCommentErrorAtom, err instanceof Error ? err.message : '发表 PR 评论失败。')
  }
}

export async function submitCrReview(opinion: 'PASS' | 'NOT_PASS'): Promise<void> {
  const detail = read(crDetailAtom)
  if (!detail) return
  const runId = codeupRunId
  set(crReviewSubmittingAtom, true)
  set(crReviewErrorAtom, null)
  try {
    const reviewComment = read(crReviewCommentAtom).trim()
    const res = await plugin.request('codeup.reviewChangeRequest', {
      repoId: detail.projectId,
      localId: detail.localId,
      opinion,
      ...(reviewComment ? { comment: reviewComment } : {})
    })
    if (runId !== codeupRunId) return
    set(crReviewSubmittingAtom, false)
    if (!res.ok) {
      set(crReviewErrorAtom, res.error.message)
      handleUnauthorized(res.error)
      return
    }
    set(crReviewCommentAtom, '')
    showFeedback('success', opinion === 'PASS' ? '已提交评审：通过' : '已提交评审：不通过')
    void openChangeRequestDetail(detail.projectId, detail.localId)
    void loadChangeRequests(read(codeupPageAtom))
  } catch (err) {
    if (runId !== codeupRunId) return
    set(crReviewSubmittingAtom, false)
    set(crReviewErrorAtom, err instanceof Error ? err.message : '提交评审失败。')
  }
}

export async function submitCrMerge(): Promise<void> {
  const detail = read(crDetailAtom)
  if (!detail || !read(crMergeConfirmAtom)) return
  const runId = codeupRunId
  set(crMergeSubmittingAtom, true)
  set(crMergeErrorAtom, null)
  try {
    const mergeMessage = read(crMergeMessageAtom).trim()
    const res = await plugin.request('codeup.mergeChangeRequest', {
      repoId: detail.projectId,
      localId: detail.localId,
      mergeType: read(crMergeTypeAtom),
      ...(mergeMessage ? { mergeMessage } : {}),
      removeSourceBranch: read(crRemoveSourceBranchAtom)
    })
    if (runId !== codeupRunId) return
    set(crMergeSubmittingAtom, false)
    if (!res.ok) {
      set(crMergeErrorAtom, res.error.message)
      handleUnauthorized(res.error)
      return
    }
    set(crMergeConfirmAtom, false)
    set(crMergeMessageAtom, '')
    updateLinkedPrStatus(detail.projectId, detail.localId, 'MERGED')
    const linkedWi = resolveLinkedWorkitemForCr(detail)
    const allStatuses = mergeStatusOptions(
      read(workflowStatusesAtom),
      read(observedStatusesAtom),
      [],
      {}
    )
    const completed = findCompletedStatus(allStatuses)
    set(mergedCrFollowupAtom, {
      repoId: detail.projectId,
      localId: detail.localId,
      title: detail.title,
      sourceBranch: detail.sourceBranch,
      workitemId: linkedWi?.id ?? null,
      workitemSerial: linkedWi?.serialNumber ?? null,
      workitemSubject: linkedWi?.subject ?? null
    })
    set(mergeFollowupStatusIdAtom, completed?.id ?? '')
    set(mergeFollowupCommentAtom, false)
    if (linkedWi && allStatuses.length === 0) {
      const targetProj = getPrefs().projectId
      if (targetProj) {
        void plugin
          .request('yunxiao.listStatuses', {
            projectId: targetProj,
            category: getPrefs().category
          })
          .then((stRes) => {
            if (stRes.ok && stRes.data.statuses.length > 0) {
              set(workflowStatusesAtom, stRes.data.statuses)
              const matchedDone = findCompletedStatus(stRes.data.statuses)
              if (matchedDone && !read(mergeFollowupStatusIdAtom)) {
                set(mergeFollowupStatusIdAtom, matchedDone.id)
              }
            }
          })
          .catch(() => undefined)
      }
    }
    showFeedback('success', `已合并 PR #${detail.localId}`)
    void openChangeRequestDetail(detail.projectId, detail.localId)
    void loadChangeRequests(read(codeupPageAtom))
  } catch (err) {
    if (runId !== codeupRunId) return
    set(crMergeSubmittingAtom, false)
    set(crMergeErrorAtom, err instanceof Error ? err.message : '合并 PR 失败。')
  }
}

export function dismissMergeFollowup(): void {
  set(mergedCrFollowupAtom, null)
  set(mergeFollowupSubmittingAtom, false)
}

export async function submitMergeFollowup(): Promise<void> {
  const followup = read(mergedCrFollowupAtom)
  if (!followup || !followup.workitemId) {
    dismissMergeFollowup()
    return
  }
  const runId = codeupRunId
  const statusId = read(mergeFollowupStatusIdAtom)
  const addComment = read(mergeFollowupCommentAtom)
  const comment = addComment
    ? `已合并 PR #${followup.localId}：${followup.title}${followup.sourceBranch ? `（${followup.sourceBranch}）` : ''}`
    : undefined

  set(mergeFollowupSubmittingAtom, true)
  const res = await transitionWorkitemFromExternal(followup.workitemId, {
    status: statusId && statusId !== '__none__' ? statusId : undefined,
    comment
  })
  if (runId !== codeupRunId) return
  set(mergeFollowupSubmittingAtom, false)
  if (res.ok) {
    set(mergedCrFollowupAtom, null)
    showFeedback('success', `工作项 ${followup.workitemSerial ?? ''} ${res.message}`)
  } else {
    showFeedback('error', res.message)
  }
}

export function launchAgentFixCommentsForCr(detail: CodeupChangeRequestDetail): void {
  const matchedWs = read(orcaWorkspacesAtom).find(
    (w) => Boolean(detail.sourceBranch) && w.branch === detail.sourceBranch
  )
  openWorkspaceComposerForTarget({
    kind: 'pr',
    id: `pr-fix:${detail.projectId}:${detail.localId}`,
    badge: `PR #${detail.localId}`,
    title: `修复评审意见 · ${detail.title}`,
    suggestedBranch: detail.sourceBranch || `pr-${detail.localId}`,
    initialPrompt: buildChangeRequestFixCommentsPrompt(detail),
    initialMode: 'launch',
    initialWorkspaceId: matchedWs?.id
  })
}

export function launchAgentReviewForCr(detail: CodeupChangeRequestDetail): void {
  const tpls = read(promptTemplatesAtom)
  openWorkspaceComposerForTarget({
    kind: 'pr',
    id: `pr:${detail.projectId}:${detail.localId}`,
    badge: `PR #${detail.localId}`,
    title: detail.title,
    suggestedBranch: detail.sourceBranch || `pr-${detail.localId}`,
    initialPrompt: buildChangeRequestReviewPrompt(detail, tpls.review),
    initialMode: 'launch'
  })
}

export async function submitCrInlineComment(): Promise<void> {
  const detail = read(crDetailAtom)
  const target = read(crInlineTargetAtom)
  if (!detail || !target || !target.content.trim() || !detail.latestPatchSetBizId) return
  const lineNumber = Math.max(1, Number.parseInt(target.lineNumber, 10) || 1)
  const parsedEnd = target.endLineNumber ? Number.parseInt(target.endLineNumber, 10) : NaN
  const endLineNumber = Number.isFinite(parsedEnd) && parsedEnd > lineNumber ? parsedEnd : undefined
  set(crInlineSubmittingAtom, true)
  try {
    const res = await plugin.request('codeup.createInlineComment', {
      repoId: detail.projectId,
      localId: detail.localId,
      content: target.content.trim(),
      patchSetBizId: detail.latestPatchSetBizId,
      fromPatchSetBizId: detail.basePatchSetBizId ?? detail.latestPatchSetBizId,
      toPatchSetBizId: detail.latestPatchSetBizId,
      filePath: target.filePath,
      lineNumber,
      ...(endLineNumber ? { endLineNumber } : {})
    })
    set(crInlineSubmittingAtom, false)
    if (!res.ok) {
      showFeedback('error', res.error.message)
      handleUnauthorized(res.error)
      return
    }
    set(crInlineTargetAtom, null)
    showFeedback('success', `已在 ${target.filePath}:${lineNumber} 发表行内评论`)
    void openChangeRequestDetail(detail.projectId, detail.localId)
  } catch (err) {
    set(crInlineSubmittingAtom, false)
    showFeedback('error', err instanceof Error ? err.message : '发表行内评论失败。')
  }
}

export async function toggleCrCommentResolved(commentBizId: string, resolved: boolean): Promise<void> {
  const detail = read(crDetailAtom)
  if (!detail) return
  try {
    const res = await plugin.request('codeup.resolveChangeRequestComment', {
      repoId: detail.projectId,
      localId: detail.localId,
      commentBizId,
      resolved
    })
    if (!res.ok) {
      showFeedback('error', res.error.message)
      handleUnauthorized(res.error)
      return
    }
    showFeedback('success', resolved ? '已标记为已解决' : '已重新打开评论')
    void openChangeRequestDetail(detail.projectId, detail.localId)
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '更新评论状态失败。')
  }
}

export async function closeActiveCr(): Promise<void> {
  const detail = read(crDetailAtom)
  if (!detail) return
  set(crConfirmCloseAtom, false)
  try {
    const res = await plugin.request('codeup.closeChangeRequest', {
      repoId: detail.projectId,
      localId: detail.localId
    })
    if (!res.ok) {
      showFeedback('error', res.error.message)
      handleUnauthorized(res.error)
      return
    }
    updateLinkedPrStatus(detail.projectId, detail.localId, 'CLOSED')
    showFeedback('success', `已关闭 PR #${detail.localId}`)
    void openChangeRequestDetail(detail.projectId, detail.localId)
    void loadChangeRequests(read(codeupPageAtom))
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '关闭 PR 失败。')
  }
}

export async function reopenActiveCr(): Promise<void> {
  const detail = read(crDetailAtom)
  if (!detail) return
  try {
    const res = await plugin.request('codeup.reopenChangeRequest', {
      repoId: detail.projectId,
      localId: detail.localId
    })
    if (!res.ok) {
      showFeedback('error', res.error.message)
      handleUnauthorized(res.error)
      return
    }
    updateLinkedPrStatus(detail.projectId, detail.localId, 'UNDER_REVIEW')
    showFeedback('success', `已重新打开 PR #${detail.localId}`)
    void openChangeRequestDetail(detail.projectId, detail.localId)
    void loadChangeRequests(read(codeupPageAtom))
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '重新打开 PR 失败。')
  }
}

export async function loadBranchRunsForCr(branch: string): Promise<void> {
  if (!branch) return
  set(crBranchRunsLoadingAtom, true)
  try {
    const res = await plugin.request('flow.listBranchRuns', { branch, limit: 3 })
    if (res.ok) set(crBranchRunsAtom, res.data.items)
  } catch {
    // Ignore auxiliary branch CI errors.
  } finally {
    set(crBranchRunsLoadingAtom, false)
  }
}

export async function loadCodeupCommits(): Promise<void> {
  const repoId = getPrefs().codeupRepoId
  if (!repoId) {
    showFeedback('info', '请先选择具体的代码库再查看提交历史。')
    return
  }
  set(codeupExtraPanelAtom, 'commits')
  set(codeupCommitsLoadingAtom, true)
  try {
    const refName = read(codeupFocusedBranchAtom) || undefined
    const res = await plugin.request('codeup.listCommits', {
      repoId,
      ...(refName ? { refName } : {}),
      page: 1,
      perPage: 15
    })
    if (!res.ok) {
      handleUnauthorized(res.error)
      showFeedback('error', res.error.message)
      return
    }
    set(codeupCommitsAtom, res.data.items)
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '加载提交历史失败。')
  } finally {
    set(codeupCommitsLoadingAtom, false)
  }
}

export async function loadCodeupProtectedBranches(): Promise<void> {
  const repoId = getPrefs().codeupRepoId
  if (!repoId) {
    showFeedback('info', '请先选择具体的代码库再查看保护分支规则。')
    return
  }
  set(codeupExtraPanelAtom, 'protected')
  set(codeupProtectedLoadingAtom, true)
  try {
    const res = await plugin.request('codeup.listProtectedBranches', { repoId })
    if (!res.ok) {
      handleUnauthorized(res.error)
      showFeedback('error', res.error.message)
      return
    }
    set(codeupProtectedBranchesAtom, res.data.items)
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '加载保护分支规则失败。')
  } finally {
    set(codeupProtectedLoadingAtom, false)
  }
}

export async function exportCrPatchFile(detail: CodeupChangeRequestDetail): Promise<void> {
  try {
    const content = buildPrPatchExport(detail)
    const res = await files.saveAs({
      suggestedName: `pr-${detail.localId}.patch`,
      mimeType: 'text/x-diff;charset=utf-8',
      data: content
    })
    if (res.status === 'saved') showFeedback('success', `已导出 pr-${detail.localId}.patch`)
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '导出 Patch 失败。')
  }
}

export async function loadAgentReviewFromTerminal(): Promise<void> {
  const agentsMap = read(orcaAgentsByWorkspaceAtom)
  let terminalId: string | null = null
  for (const list of Object.values(agentsMap)) {
    const hit = list.find((a) => a.terminalId)
    if (hit?.terminalId) {
      terminalId = hit.terminalId
      break
    }
  }
  if (!terminalId) {
    showFeedback('info', '未检测到可读取的 Agent 终端输出。')
    return
  }
  set(crTerminalReviewBusyAtom, true)
  try {
    const res = await plugin.request('orca.readTerminalOutput', { terminalId, maxLines: 80 })
    if (!res.ok) {
      showFeedback('error', res.error.message)
      return
    }
    const text = res.data.lines.slice(-40).join('\n').trim()
    if (text) {
      set(crCommentDraftAtom, `### Agent Review 摘要\n\n\`\`\`text\n${text.slice(0, 6000)}\n\`\`\``)
      showFeedback('success', '已从终端回填至评论草稿，确认后可发表')
    } else {
      showFeedback('info', '终端输出为空。')
    }
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '读取终端输出失败。')
  } finally {
    set(crTerminalReviewBusyAtom, false)
  }
}

export function addCreateCrReviewer(userId: string): void {
  if (!userId || userId === '__none__') return
  const cur = read(createCrReviewerIdsAtom)
  if (!cur.includes(userId)) set(createCrReviewerIdsAtom, [...cur, userId])
  set(createCrReviewerIdAtom, userId)
}

export function removeCreateCrReviewer(userId: string): void {
  const next = read(createCrReviewerIdsAtom).filter((id) => id !== userId)
  set(createCrReviewerIdsAtom, next)
  set(createCrReviewerIdAtom, next[0] ?? '')
}

export async function runCreateCrPreflight(): Promise<void> {
  set(createCrPreflightLoadingAtom, true)
  try {
    const targetBranch = read(createCrTargetBranchAtom).trim()
    const res = await plugin.request('codeup.getGitPreflight', {
      ...(targetBranch ? { targetBranch } : {})
    })
    set(createCrPreflightAtom, res)
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '本地分支体检失败。')
  } finally {
    set(createCrPreflightLoadingAtom, false)
  }
}

export async function generateCreateCrDraft(): Promise<void> {
  const wiCtx = read(createCrWorkitemContextAtom)
  set(createCrDraftLoadingAtom, true)
  try {
    const targetBranch = read(createCrTargetBranchAtom).trim()
    const res = await plugin.request('codeup.generatePrDraft', {
      ...(targetBranch ? { targetBranch } : {}),
      workitemSerial: wiCtx?.serialNumber ?? null,
      workitemSubject: wiCtx?.subject ?? null
    })
    if (!res.ok) {
      showFeedback('error', res.error.message)
      return
    }
    set(createCrTitleAtom, res.data.title)
    set(createCrDescAtom, res.data.description)
    showFeedback('success', '已根据本地 Git 提交生成 PR 草稿')
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '生成 PR 草稿失败。')
  } finally {
    set(createCrDraftLoadingAtom, false)
  }
}

export function launchWorkspaceForCr(mr: CodeupChangeRequest): void {
  const prompt = `# 处理云效 PR #${mr.localId} ${mr.title}\n\n- 分支：\`${mr.sourceBranch}\` → \`${mr.targetBranch}\`\n\n${mr.description ? `${mr.description}\n\n` : ''}请切到分支 \`${mr.sourceBranch}\` 查看代码与评审意见并进行处理。`
  openWorkspaceComposerForTarget({
    kind: 'pr',
    id: `pr:${mr.projectId}:${mr.localId}`,
    badge: `PR #${mr.localId}`,
    title: mr.title,
    suggestedBranch: mr.sourceBranch || `pr-${mr.localId}`,
    initialPrompt: prompt,
    initialMode: 'create'
  })
}

async function loadBranchesForCreate(repoId: string): Promise<void> {
  if (!repoId) {
    set(createCrBranchesAtom, [])
    return
  }
  const runId = codeupRunId
  const seq = ++branchesReqSeq
  set(createCrBranchesLoadingAtom, true)
  set(createCrErrorAtom, null)
  try {
    const res = await plugin.request('codeup.listBranches', { repoId })
    if (runId !== codeupRunId || seq !== branchesReqSeq) return
    set(createCrBranchesLoadingAtom, false)
    if (!res.ok) {
      set(createCrBranchesAtom, [])
      set(createCrErrorAtom, res.error.message)
      handleUnauthorized(res.error)
      return
    }
    const branches = res.data.branches
    set(createCrBranchesAtom, branches)
    const defaultTarget = branches.find((b) => b.defaultBranch)?.name ?? branches[0]?.name ?? ''
    const preferredBranch = read(createCrWorkitemContextAtom)?.preferredBranch?.trim() || ''
    const focusedBranch = read(codeupFocusedBranchAtom)
    const defaultSource =
      preferredBranch && branches.some((b) => b.name === preferredBranch) && preferredBranch !== defaultTarget
        ? preferredBranch
        : focusedBranch && branches.some((b) => b.name === focusedBranch) && focusedBranch !== defaultTarget
          ? focusedBranch
          : (branches.find((b) => b.name !== defaultTarget)?.name || preferredBranch || focusedBranch || '')

    set(createCrTargetBranchAtom, defaultTarget)
    set(createCrSourceBranchAtom, defaultSource)
  } catch (err) {
    if (runId !== codeupRunId || seq !== branchesReqSeq) return
    set(createCrBranchesLoadingAtom, false)
    set(createCrErrorAtom, err instanceof Error ? err.message : '加载分支失败。')
  }
}

export function openCreateChangeRequest(preserveContext?: unknown): void {
  const keepContext = preserveContext === true
  if (!keepContext) {
    set(createCrWorkitemContextAtom, null)
    set(createCrPostWorkitemCommentAtom, false)
  }
  const repos = read(codeupReposAtom)
  const curRepo = getPrefs().codeupRepoId ?? read(codeupMatchedRepoIdAtom) ?? repos[0]?.id ?? ''
  set(createCrRepoIdAtom, curRepo)
  set(createCrReviewerFilterAtom, '')
  set(createCrErrorAtom, null)
  set(createCrSubmittingAtom, false)
  set(createCrOpenAtom, true)
  if (curRepo) {
    void loadBranchesForCreate(curRepo)
  } else if (repos.length === 0 && !read(codeupReposLoadingAtom)) {
    void loadCodeupRepos().then(() => {
      if (!read(createCrOpenAtom) || read(createCrRepoIdAtom)) return
      const loaded = read(codeupReposAtom)
      const fallbackRepo = getPrefs().codeupRepoId ?? read(codeupMatchedRepoIdAtom) ?? loaded[0]?.id ?? ''
      if (fallbackRepo) {
        set(createCrRepoIdAtom, fallbackRepo)
        void loadBranchesForCreate(fallbackRepo)
      }
    })
  }
  void loadOrgMembers()
}

export function openCreatePrFromWorkitem(
  item: WorkItemSummary | WorkItemDetail,
  sourceBranchOverride?: string
): void {
  const draft = buildPrDraftFromWorkitem(item)
  const linked = read(workspaceLinksAtom)[item.id] ?? []
  const preferredBranch =
    sourceBranchOverride?.trim() || linked[0]?.branch || suggestBranchName(item)
  set(createCrWorkitemContextAtom, {
    id: item.id,
    serialNumber: item.serialNumber,
    subject: item.subject,
    preferredBranch
  })
  set(createCrPostWorkitemCommentAtom, false)
  set(createCrTitleAtom, draft.title)
  set(createCrDescAtom, draft.description)
  set(createCrSourceBranchAtom, preferredBranch)
  openCreateChangeRequest(true)
}

export function openCreatePrForCurrentBranch(branch: string): void {
  set(createCrWorkitemContextAtom, null)
  set(createCrPostWorkitemCommentAtom, false)
  set(createCrSourceBranchAtom, branch)
  openCreateChangeRequest(true)
}

export function reloadCreateCrBranches(): void {
  const repoId = read(createCrRepoIdAtom)
  if (repoId) void loadBranchesForCreate(repoId)
}

export function clearCreateCrDraft(): void {
  set(createCrTitleAtom, '')
  set(createCrDescAtom, '')
  set(createCrReviewerIdAtom, '')
  set(createCrReviewerIdsAtom, [])
  set(createCrReviewerFilterAtom, '')
  set(createCrPreflightAtom, null)
  set(createCrErrorAtom, null)
}

export function closeCreateChangeRequest(): void {
  set(createCrOpenAtom, false)
  set(createCrReviewerFilterAtom, '')
  set(createCrErrorAtom, null)
  set(createCrSubmittingAtom, false)
}

export function setCreateCrRepo(repoId: string): void {
  if (!repoId || repoId === '__empty__') return
  set(createCrRepoIdAtom, repoId)
  void loadBranchesForCreate(repoId)
}

export async function submitCreateChangeRequest(): Promise<void> {
  const repoId = read(createCrRepoIdAtom)
  const title = read(createCrTitleAtom).trim()
  const sourceBranch = read(createCrSourceBranchAtom).trim()
  const targetBranch = read(createCrTargetBranchAtom).trim()
  const description = read(createCrDescAtom)
  const reviewerId = read(createCrReviewerIdAtom)
  const multiReviewers = read(createCrReviewerIdsAtom)
  const reviewerIds =
    multiReviewers.length > 0
      ? multiReviewers
      : reviewerId && reviewerId !== '__none__'
        ? [reviewerId]
        : []

  if (!repoId || !title || !sourceBranch || !targetBranch) {
    set(createCrErrorAtom, '请选择代码库、源分支与目标分支，并填写标题。')
    return
  }
  if (sourceBranch === targetBranch) {
    set(createCrErrorAtom, '源分支与目标分支不能相同。')
    return
  }

  const runId = codeupRunId
  set(createCrSubmittingAtom, true)
  set(createCrErrorAtom, null)
  try {
    const res = await plugin.request('codeup.createChangeRequest', {
      repoId,
      title,
      sourceBranch,
      targetBranch,
      description,
      ...(reviewerIds.length > 0 ? { reviewerUserIds: reviewerIds } : {})
    })
    if (runId !== codeupRunId) return
    set(createCrSubmittingAtom, false)
    if (!res.ok) {
      set(createCrErrorAtom, res.error.message)
      handleUnauthorized(res.error)
      return
    }
    const wiCtx = read(createCrWorkitemContextAtom)
    const shouldComment = Boolean(wiCtx && read(createCrPostWorkitemCommentAtom))
    const resolvedRepoId = res.data.projectId || repoId
    if (wiCtx) {
      recordWorkitemPrLink(wiCtx.id, {
        repoId: resolvedRepoId,
        localId: res.data.localId,
        title: res.data.title,
        sourceBranch: res.data.sourceBranch || sourceBranch,
        targetBranch: res.data.targetBranch || targetBranch,
        status: res.data.status
      })
    }

    set(createCrTitleAtom, '')
    set(createCrDescAtom, '')
    set(createCrReviewerIdAtom, '')
    set(createCrReviewerIdsAtom, [])
    set(createCrPreflightAtom, null)
    set(createCrWorkitemContextAtom, null)
    set(createCrPostWorkitemCommentAtom, false)
    set(createCrOpenAtom, false)

    let commentNote = ''
    if (shouldComment && wiCtx) {
      try {
        const cmRes = await plugin.request('yunxiao.createComment', {
          workitemId: wiCtx.id,
          content: `已发起合并请求：PR #${res.data.localId} ${res.data.title}（${sourceBranch} → ${targetBranch}）`
        })
        if (cmRes.ok) {
          commentNote = '，已同步关联评论'
        } else {
          commentNote = `（评论未发送：${cmRes.error.message}）`
        }
      } catch {
        commentNote = '（关联评论发送失败）'
      }
    }

    showFeedback('success', `已创建 PR #${res.data.localId}${commentNote}`)
    void loadChangeRequests(1)
    void openChangeRequestDetail(resolvedRepoId, res.data.localId, {
      pushCurrent: Boolean(getCurrentDetailRoute())
    })
  } catch (err) {
    if (runId !== codeupRunId) return
    set(createCrSubmittingAtom, false)
    set(createCrErrorAtom, err instanceof Error ? err.message : '创建合并请求失败。')
  }
}
