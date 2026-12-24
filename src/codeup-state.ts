// Codeup (Repositories & Change Requests / PR) state atoms and async actions.

import { atom, plugin, read, set, type Tone } from 'orca'
import {
  closeDetail,
  EMPTY_PAGINATION,
  getPrefs,
  handleUnauthorized,
  loadOrgMembers,
  mergeStatusOptions,
  normalizePrLinks,
  observedStatusesAtom,
  openWorkspaceComposerForTarget,
  orcaWorkspacesAtom,
  pageSizeAtom,
  patchPrefs,
  prLinksAtom,
  recordWorkitemPrLink,
  setActiveModule,
  showFeedback,
  transitionWorkitemFromExternal,
  updateLinkedPrStatus,
  workflowStatusesAtom,
  workitemsAtom,
  workspaceLinksAtom
} from './panel-state'
import type {
  CodeupBranch,
  CodeupChangeRequest,
  CodeupChangeRequestDetail,
  CodeupMergeType,
  CodeupRepo,
  CodeupRoleFilter,
  CodeupStateFilter,
  PaginationMeta,
  WorkItemDetail,
  WorkItemSummary,
  YunxiaoError
} from './protocol'
import {
  buildChangeRequestFixCommentsPrompt,
  buildChangeRequestReviewPrompt,
  buildPrDraftFromWorkitem,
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
export const activeCrKeyAtom = atom<{ repoId: string; localId: string } | null>(null)
export const crDetailAtom = atom<CodeupChangeRequestDetail | null>(null)
export const crDetailTabAtom = atom<'overview' | 'diffs' | 'comments'>('overview')
export const crDetailLoadingAtom = atom<boolean>(false)
export const crDetailErrorAtom = atom<YunxiaoError | null>(null)

export const crCommentDraftAtom = atom<string>('')
export const crCommentSubmittingAtom = atom<boolean>(false)
export const crCommentErrorAtom = atom<string | null>(null)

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
export const createCrReviewerFilterAtom = atom<string>('')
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

export function resetCodeupLifecycle(): void {
  codeupRunId += 1
  prListReqSeq = 0
  prDetailReqSeq = 0
  branchesReqSeq = 0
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
  closeDetail()
  setActiveModule('pr')
  void openChangeRequestDetail(repoId, localId)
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
      set(codeupListErrorAtom, res.error)
      handleUnauthorized(res.error)
      return
    }
    set(codeupPrsAtom, res.data.items)
    set(codeupPaginationAtom, res.data.pagination)
    set(codeupPageAtom, res.data.pagination.page)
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

export async function openChangeRequestDetail(repoId: string, localId: string): Promise<void> {
  if (!repoId || !localId) return
  const runId = codeupRunId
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
    set(crDetailAtom, null)
    set(crDetailTabAtom, 'overview')
  }
  set(crCommentErrorAtom, null)
  set(crReviewErrorAtom, null)
  set(crMergeErrorAtom, null)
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
  if (key) void openChangeRequestDetail(key.repoId, key.localId)
}

export function closeChangeRequestDetail(): void {
  prDetailReqSeq += 1
  set(activeCrKeyAtom, null)
  set(crDetailAtom, null)
  set(crDetailErrorAtom, null)
  set(crDetailLoadingAtom, false)
}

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
  openWorkspaceComposerForTarget({
    kind: 'pr',
    id: `pr:${detail.projectId}:${detail.localId}`,
    badge: `PR #${detail.localId}`,
    title: detail.title,
    suggestedBranch: detail.sourceBranch || `pr-${detail.localId}`,
    initialPrompt: buildChangeRequestReviewPrompt(detail),
    initialMode: 'launch'
  })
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
  set(createCrReviewerFilterAtom, '')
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
      ...(reviewerId && reviewerId !== '__none__' ? { reviewerUserIds: [reviewerId] } : {})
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
    setActiveModule('pr')
    void loadChangeRequests(1)
    void openChangeRequestDetail(resolvedRepoId, res.data.localId)
  } catch (err) {
    if (runId !== codeupRunId) return
    set(createCrSubmittingAtom, false)
    set(createCrErrorAtom, err instanceof Error ? err.message : '创建合并请求失败。')
  }
}
