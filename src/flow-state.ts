// Flow (Pipeline CI/CD) state atoms and async actions.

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
  autoRefreshOnTriggerAtom,
  EMPTY_PAGINATION,
  formatDateTime,
  getPrefs,
  handleUnauthorized,
  offlineBannerAtom,
  openWorkspaceComposerForTarget,
  orgIdInputAtom,
  patchPrefs,
  promptTemplatesAtom,
  saveSwrCachePatch,
  showFeedback,
  swrCacheAtom
} from './panel-state'

export { activeRunKeyAtom }
import type {
  FlowJobActionKind,
  FlowJobLog,
  FlowPipeline,
  FlowPipelineJob,
  FlowPipelineRunDetail,
  FlowPipelineRunSummary,
  FlowStatusFilter,
  PaginationMeta,
  YunxiaoError
} from './protocol'
import { buildPipelineDebugPrompt, parseEnvLines } from './task-actions'

export const flowLoadedAtom = atom<boolean>(false)
export const flowPipelinesAtom = atom<FlowPipeline[]>([])
export const flowPipelinesLoadingAtom = atom<boolean>(false)
export const flowPipelinesErrorAtom = atom<YunxiaoError | null>(null)
export const flowSearchDraftAtom = atom<string>('')
export const flowSearchActiveAtom = atom<string>('')
export const flowFocusedBranchAtom = atom<string | null>(null)

export const flowRunsAtom = atom<FlowPipelineRunSummary[]>([])
export const flowRunsPaginationAtom = atom<PaginationMeta>(EMPTY_PAGINATION)
export const flowRunsPageAtom = atom<number>(1)
export const flowRunsLoadingAtom = atom<boolean>(false)
export const flowRunsErrorAtom = atom<YunxiaoError | null>(null)
export const flowSampledInfoAtom = atom<{ sampled: number; total: number } | null>(null)

export const flowTriggerOpenAtom = atom<boolean>(false)
export const flowTriggerPipelineIdAtom = atom<string>('')
export const flowTriggerBranchAtom = atom<string>('')
export const flowTriggerCommentAtom = atom<string>('')
export const flowTriggerEnvsAtom = atom<string>('')
export const flowTriggerSubmittingAtom = atom<boolean>(false)
export const flowTriggerErrorAtom = atom<string | null>(null)

export const flowRunDetailAtom = atom<FlowPipelineRunDetail | null>(null)
export const flowRunDetailLoadingAtom = atom<boolean>(false)
export const flowRunDetailErrorAtom = atom<YunxiaoError | null>(null)
export const flowAutoRefreshAtom = atom<boolean>(false)

export const activeLogJobIdAtom = atom<string | null>(null)
export const flowJobLogAtom = atom<FlowJobLog | null>(null)
export const flowJobLogLoadingAtom = atom<boolean>(false)
export const flowJobLogErrorAtom = atom<string | null>(null)
export const flowJobActionBusyAtom = atom<string | null>(null)
export const flowConfirmStopJobIdAtom = atom<string | null>(null)

let flowRunSeq = 0
let pipelinesReqSeq = 0
let runsReqSeq = 0
let runDetailReqSeq = 0
let jobLogReqSeq = 0
let autoRefreshTimer: ReturnType<typeof setInterval> | null = null
let flowPanelVisible = true

export function setFlowPanelVisible(visible: boolean): void {
  flowPanelVisible = visible
}

export function stopFlowAutoRefresh(): void {
  if (autoRefreshTimer !== null) {
    clearInterval(autoRefreshTimer)
    autoRefreshTimer = null
  }
  set(flowAutoRefreshAtom, false)
}

export function toggleFlowAutoRefresh(enabled: boolean): void {
  if (autoRefreshTimer !== null) {
    clearInterval(autoRefreshTimer)
    autoRefreshTimer = null
  }
  set(flowAutoRefreshAtom, enabled)
  if (!enabled) return
  const timer = setInterval(() => {
    if (
      !flowPanelVisible ||
      !read(flowAutoRefreshAtom) ||
      !read(activeRunKeyAtom) ||
      read(flowRunDetailLoadingAtom)
    ) {
      return
    }
    refreshPipelineRunDetail()
    const expandedJobId = read(activeLogJobIdAtom)
    if (expandedJobId && !read(flowJobLogLoadingAtom)) {
      void loadPipelineJobLog(expandedJobId)
    }
  }, 10000)
  if (typeof timer === 'object' && timer !== null && 'unref' in timer && typeof timer.unref === 'function') {
    timer.unref()
  }
  autoRefreshTimer = timer
}

export function resetFlowLifecycle(): void {
  flowRunSeq += 1
  pipelinesReqSeq = 0
  runsReqSeq = 0
  runDetailReqSeq = 0
  jobLogReqSeq = 0
  stopFlowAutoRefresh()
}

export function clearFlowState(): void {
  flowRunSeq += 1
  stopFlowAutoRefresh()
  set(flowLoadedAtom, false)
  set(flowPipelinesAtom, [])
  set(flowPipelinesErrorAtom, null)
  set(flowRunsAtom, [])
  set(flowRunsPaginationAtom, EMPTY_PAGINATION)
  set(flowRunsErrorAtom, null)
  set(flowSampledInfoAtom, null)
  set(flowTriggerOpenAtom, false)
  set(flowTriggerPipelineIdAtom, '')
  set(activeRunKeyAtom, null)
  set(flowRunDetailAtom, null)
  set(flowRunDetailErrorAtom, null)
  set(activeLogJobIdAtom, null)
  set(flowJobLogAtom, null)
  set(flowJobLogErrorAtom, null)
  set(flowConfirmStopJobIdAtom, null)
}

export function isFlowActiveStatus(status: string): boolean {
  const s = status.toUpperCase()
  return s === 'RUNNING' || s === 'WAITING'
}

export function isFlowFailedStatus(status: string): boolean {
  const s = status.toUpperCase()
  return s === 'FAIL' || s === 'FAILED' || s === 'CANCELED' || s === 'STOPPED'
}

export function getFlowStatusMeta(status: string): { label: string; tone: Tone } {
  const s = status.toUpperCase()
  if (s === 'SUCCESS') return { label: '成功', tone: 'success' }
  if (s === 'FAIL' || s === 'FAILED') return { label: '失败', tone: 'danger' }
  if (s === 'RUNNING' || s === 'WAITING') return { label: '运行中', tone: 'accent' }
  if (s === 'CANCELED' || s === 'STOPPED') return { label: '已终止', tone: 'warning' }
  return { label: status || '未知', tone: 'neutral' }
}

export function formatTriggerMode(mode: number | null): string {
  switch (mode) {
    case 1:
      return '手动触发'
    case 2:
      return '定时触发'
    case 3:
      return '代码提交'
    case 5:
      return '流水线触发'
    case 6:
      return 'Webhook'
    default:
      return '未知触发'
  }
}

export function formatDuration(startMs: number | null, endMs: number | null): string {
  if (typeof startMs !== 'number' || !Number.isFinite(startMs)) return '-'
  const end = typeof endMs === 'number' && Number.isFinite(endMs) && endMs >= startMs ? endMs : null
  if (end === null) return '进行中'
  const sec = Math.max(0, Math.round((end - startMs) / 1000))
  if (sec < 60) return `${sec}s`
  const min = Math.floor(sec / 60)
  const rem = sec % 60
  return rem > 0 ? `${min}m ${rem}s` : `${min}m`
}

export async function loadFlowPipelines(): Promise<void> {
  const runId = flowRunSeq
  const seq = ++pipelinesReqSeq
  set(flowPipelinesLoadingAtom, true)
  set(flowPipelinesErrorAtom, null)
  try {
    const activeSearch = read(flowSearchActiveAtom)
    const res = await plugin.request('flow.listPipelines', {
      ...(activeSearch ? { search: activeSearch } : {})
    })
    if (runId !== flowRunSeq || seq !== pipelinesReqSeq) return
    set(flowPipelinesLoadingAtom, false)
    if (!res.ok) {
      if (res.error.code === 'network_error') {
        const cached = read(swrCacheAtom)
        const org = read(orgIdInputAtom)
        if (cached && cached.organizationId === org && cached.pipelines?.length) {
          set(flowPipelinesAtom, cached.pipelines)
          set(offlineBannerAtom, `当前处于离线缓存模式（流水线快照：${formatDateTime(cached.updatedAt)}）`)
          return
        }
      }
      set(flowPipelinesErrorAtom, res.error)
      handleUnauthorized(res.error)
      return
    }
    set(offlineBannerAtom, null)
    set(flowPipelinesAtom, res.data.items)
    if (!activeSearch) {
      saveSwrCachePatch(read(orgIdInputAtom), { pipelines: res.data.items })
    }
    set(flowFocusedBranchAtom, res.data.focusedBranch)
    if (!read(flowTriggerBranchAtom) && res.data.focusedBranch) {
      set(flowTriggerBranchAtom, res.data.focusedBranch)
    }
    set(flowLoadedAtom, true)

    const cur = getPrefs()
    const exists = cur.flowPipelineId
      ? res.data.items.some((p) => p.id === cur.flowPipelineId)
      : false
    const chosenId = exists ? cur.flowPipelineId : null
    if (chosenId !== cur.flowPipelineId) {
      patchPrefs({ flowPipelineId: chosenId })
    }
    const curTriggerId = read(flowTriggerPipelineIdAtom)
    if (!curTriggerId || !res.data.items.some((p) => p.id === curTriggerId)) {
      set(flowTriggerPipelineIdAtom, chosenId ?? res.data.items[0]?.id ?? '')
    }
    if (res.data.items.length > 0) {
      await loadPipelineRuns(1)
    } else {
      set(flowRunsAtom, [])
      set(flowRunsPaginationAtom, EMPTY_PAGINATION)
      set(flowSampledInfoAtom, null)
    }
  } catch (err) {
    if (runId !== flowRunSeq || seq !== pipelinesReqSeq) return
    set(flowPipelinesLoadingAtom, false)
    set(flowPipelinesErrorAtom, {
      code: 'network_error',
      message: err instanceof Error ? err.message : '加载流水线列表失败。',
      retryable: true
    })
  }
}

export async function loadPipelineRuns(targetPage?: number): Promise<void> {
  const pipelineId = getPrefs().flowPipelineId
  const pipelines = read(flowPipelinesAtom)
  if (!pipelineId && pipelines.length === 0) {
    set(flowRunsAtom, [])
    set(flowRunsPaginationAtom, EMPTY_PAGINATION)
    set(flowSampledInfoAtom, null)
    return
  }
  const runId = flowRunSeq
  const seq = ++runsReqSeq
  const page = Math.max(1, targetPage ?? read(flowRunsPageAtom))
  set(flowRunsPageAtom, page)
  set(flowRunsLoadingAtom, true)
  set(flowRunsErrorAtom, null)

  try {
    const res = await plugin.request('flow.listPipelineRuns', {
      pipelineId,
      ...(pipelineId ? {} : { pipelineIds: pipelines.map((p) => p.id) }),
      status: getPrefs().flowStatusFilter,
      page,
      perPage: 15
    })
    if (runId !== flowRunSeq || seq !== runsReqSeq) return
    set(flowRunsLoadingAtom, false)
    if (!res.ok) {
      set(flowRunsErrorAtom, res.error)
      handleUnauthorized(res.error)
      return
    }
    set(flowRunsAtom, res.data.items)
    set(flowRunsPaginationAtom, res.data.pagination)
    set(flowRunsPageAtom, res.data.pagination.page)
    if (
      !pipelineId &&
      typeof res.data.sampledPipelines === 'number' &&
      typeof res.data.totalPipelines === 'number' &&
      res.data.totalPipelines > res.data.sampledPipelines
    ) {
      set(flowSampledInfoAtom, {
        sampled: res.data.sampledPipelines,
        total: res.data.totalPipelines
      })
    } else {
      set(flowSampledInfoAtom, null)
    }
  } catch (err) {
    if (runId !== flowRunSeq || seq !== runsReqSeq) return
    set(flowRunsLoadingAtom, false)
    set(flowRunsErrorAtom, {
      code: 'network_error',
      message: err instanceof Error ? err.message : '加载运行记录失败。',
      retryable: true
    })
  }
}

export async function ensureFlowLoaded(): Promise<void> {
  if (!read(flowLoadedAtom)) {
    await loadFlowPipelines()
  } else {
    await loadPipelineRuns(read(flowRunsPageAtom))
  }
}

export function refreshFlow(): void {
  void loadFlowPipelines()
}

export function selectFlowPipeline(pipelineId: string): void {
  if (!pipelineId || pipelineId === '__empty__') return
  const nextId = pipelineId === '__all__' ? null : pipelineId
  if (getPrefs().flowPipelineId === nextId) return
  set(flowRunsAtom, [])
  set(flowRunsPaginationAtom, EMPTY_PAGINATION)
  set(flowSampledInfoAtom, null)
  patchPrefs({ flowPipelineId: nextId })
  if (nextId) {
    set(flowTriggerPipelineIdAtom, nextId)
  }
  void loadPipelineRuns(1)
}

export function selectFlowStatusFilter(status: FlowStatusFilter): void {
  if (getPrefs().flowStatusFilter === status) return
  patchPrefs({ flowStatusFilter: status })
  void loadPipelineRuns(1)
}

export function resetFlowFilters(): void {
  const hadSearch = Boolean(read(flowSearchActiveAtom))
  set(flowSearchDraftAtom, '')
  set(flowSearchActiveAtom, '')
  patchPrefs({ flowStatusFilter: 'all' })
  if (hadSearch) {
    void loadFlowPipelines()
  } else {
    void loadPipelineRuns(1)
  }
}

export function applyFlowSearch(override?: string): void {
  const text = (override !== undefined ? override : read(flowSearchDraftAtom)).trim()
  set(flowSearchDraftAtom, text)
  set(flowSearchActiveAtom, text)
  void loadFlowPipelines()
}

export function clearFlowSearch(): void {
  set(flowSearchDraftAtom, '')
  if (!read(flowSearchActiveAtom)) return
  set(flowSearchActiveAtom, '')
  void loadFlowPipelines()
}

export function goToFlowRunsPage(nextPage: number): void {
  const page = Math.max(1, Math.round(nextPage))
  const current = read(flowRunsPaginationAtom)
  if (page === read(flowRunsPageAtom)) return
  if (page > current.page && !current.hasNextPage) return
  void loadPipelineRuns(page)
}

export async function triggerSelectedPipeline(): Promise<void> {
  const pipelineId =
    getPrefs().flowPipelineId ??
    (read(flowTriggerPipelineIdAtom) || read(flowPipelinesAtom)[0]?.id || '')
  if (!pipelineId) return
  const runId = flowRunSeq
  set(flowTriggerSubmittingAtom, true)
  set(flowTriggerErrorAtom, null)
  try {
    const branch = read(flowTriggerBranchAtom).trim()
    const comment = read(flowTriggerCommentAtom).trim()
    const envs = parseEnvLines(read(flowTriggerEnvsAtom))
    const res = await plugin.request('flow.triggerPipelineRun', {
      pipelineId,
      ...(branch ? { branch } : {}),
      ...(comment ? { comment } : {}),
      ...(Object.keys(envs).length > 0 ? { envs } : {})
    })
    if (runId !== flowRunSeq) return
    set(flowTriggerSubmittingAtom, false)
    if (!res.ok) {
      set(flowTriggerErrorAtom, res.error.message)
      handleUnauthorized(res.error)
      return
    }
    set(flowTriggerCommentAtom, '')
    showFeedback('success', `已触发运行 #${res.data.runId}`)
    const pipelineName =
      read(flowPipelinesAtom).find((p) => p.id === pipelineId)?.name ?? `流水线 ${pipelineId}`
    void loadPipelineRuns(1)
    void openPipelineRunDetail(pipelineId, res.data.runId, pipelineName).then(() => {
      if (read(autoRefreshOnTriggerAtom) && read(activeRunKeyAtom)?.runId === res.data.runId) {
        toggleFlowAutoRefresh(true)
      }
    })
  } catch (err) {
    if (runId !== flowRunSeq) return
    set(flowTriggerSubmittingAtom, false)
    set(flowTriggerErrorAtom, err instanceof Error ? err.message : '触发流水线失败。')
  }
}

export async function openPipelineRunDetail(
  pipelineId: string,
  pipelineRunId: string,
  pipelineName: string,
  opts?: { pushCurrent?: boolean; preserveStack?: boolean }
): Promise<void> {
  const runId = flowRunSeq
  const seq = ++runDetailReqSeq
  const curRoute = getCurrentDetailRoute()
  if (opts?.pushCurrent) {
    if (
      curRoute &&
      !(
        curRoute.kind === 'pipeline' &&
        curRoute.pipelineId === pipelineId &&
        curRoute.runId === pipelineRunId
      )
    ) {
      pushDetailBackRoute(curRoute)
    }
  } else if (!opts?.preserveStack) {
    clearDetailBackStack()
  }
  const prevKey = read(activeRunKeyAtom)
  const prevDetail = read(flowRunDetailAtom)
  const isSameRun = Boolean(
    prevKey &&
      prevKey.pipelineId === pipelineId &&
      prevKey.runId === pipelineRunId &&
      prevDetail?.runId === pipelineRunId
  )
  const wasActive = isSameRun && prevDetail ? isFlowActiveStatus(prevDetail.status) : false

  set(activeWorkitemIdAtom, null)
  set(activeCrKeyAtom, null)
  set(activeRunKeyAtom, { pipelineId, runId: pipelineRunId, pipelineName })
  set(flowRunDetailLoadingAtom, true)
  set(flowRunDetailErrorAtom, null)
  if (!isSameRun) {
    stopFlowAutoRefresh()
    set(flowRunDetailAtom, null)
    set(activeLogJobIdAtom, null)
    set(flowJobLogAtom, null)
    set(flowJobLogErrorAtom, null)
    set(flowConfirmStopJobIdAtom, null)
  }

  try {
    const res = await plugin.request('flow.getPipelineRunDetail', {
      pipelineId,
      runId: pipelineRunId
    })
    if (runId !== flowRunSeq || seq !== runDetailReqSeq) return
    set(flowRunDetailLoadingAtom, false)
    if (!res.ok) {
      set(flowRunDetailErrorAtom, res.error)
      handleUnauthorized(res.error)
      return
    }
    set(flowRunDetailAtom, res.data)
    if (wasActive && read(flowAutoRefreshAtom) && !isFlowActiveStatus(res.data.status)) {
      stopFlowAutoRefresh()
      void loadPipelineRuns(read(flowRunsPageAtom))
      showFeedback(
        res.data.status.toUpperCase() === 'SUCCESS' ? 'success' : 'error',
        `流水线 #${res.data.runId} 已结束：${getFlowStatusMeta(res.data.status).label}`
      )
    }
  } catch (err) {
    if (runId !== flowRunSeq || seq !== runDetailReqSeq) return
    set(flowRunDetailLoadingAtom, false)
    set(flowRunDetailErrorAtom, {
      code: 'network_error',
      message: err instanceof Error ? err.message : '加载流水线运行详情失败。',
      retryable: true
    })
  }
}

export function refreshPipelineRunDetail(): void {
  const key = read(activeRunKeyAtom)
  if (key) void openPipelineRunDetail(key.pipelineId, key.runId, key.pipelineName, { preserveStack: true })
}

export function closePipelineRunDetail(): void {
  runDetailReqSeq += 1
  jobLogReqSeq += 1
  stopFlowAutoRefresh()
  set(activeRunKeyAtom, null)
  set(flowRunDetailAtom, null)
  set(flowRunDetailErrorAtom, null)
  set(activeLogJobIdAtom, null)
  set(flowJobLogAtom, null)
  set(flowJobLogErrorAtom, null)
  set(flowConfirmStopJobIdAtom, null)
  const prev = popDetailBackRoute()
  if (prev) reopenDetailRoute(prev)
}

registerDetailOpener('pipeline', (route) => {
  void openPipelineRunDetail(route.pipelineId, route.runId, route.pipelineName, {
    preserveStack: true
  })
})

export function closePipelineJobLog(): void {
  jobLogReqSeq += 1
  set(activeLogJobIdAtom, null)
  set(flowJobLogAtom, null)
  set(flowJobLogErrorAtom, null)
  set(flowJobLogLoadingAtom, false)
}

export async function togglePipelineJobLog(jobId: string): Promise<void> {
  if (read(activeLogJobIdAtom) === jobId) {
    closePipelineJobLog()
    return
  }
  await loadPipelineJobLog(jobId)
}

export async function loadPipelineJobLog(jobId: string): Promise<string | null> {
  const key = read(activeRunKeyAtom)
  if (!key) return null
  const runId = flowRunSeq
  const seq = ++jobLogReqSeq
  const isSameJob = read(activeLogJobIdAtom) === jobId && read(flowJobLogAtom) !== null
  set(activeLogJobIdAtom, jobId)
  set(flowJobLogLoadingAtom, true)
  set(flowJobLogErrorAtom, null)
  if (!isSameJob) {
    set(flowJobLogAtom, null)
  }
  try {
    const res = await plugin.request('flow.getPipelineJobLog', {
      pipelineId: key.pipelineId,
      runId: key.runId,
      jobId
    })
    if (runId !== flowRunSeq || seq !== jobLogReqSeq) return null
    set(flowJobLogLoadingAtom, false)
    if (!res.ok) {
      set(flowJobLogErrorAtom, res.error.message)
      handleUnauthorized(res.error)
      return null
    }
    set(flowJobLogAtom, res.data)
    return res.data.content
  } catch (err) {
    if (runId !== flowRunSeq || seq !== jobLogReqSeq) return null
    set(flowJobLogLoadingAtom, false)
    set(flowJobLogErrorAtom, err instanceof Error ? err.message : '加载任务日志失败。')
    return null
  }
}

export async function retryFlowJob(jobId: string): Promise<void> {
  const key = read(activeRunKeyAtom)
  if (!key) return
  const runId = flowRunSeq
  set(flowJobActionBusyAtom, jobId)
  try {
    const res = await plugin.request('flow.retryPipelineJob', {
      pipelineId: key.pipelineId,
      runId: key.runId,
      jobId
    })
    if (runId !== flowRunSeq) return
    set(flowJobActionBusyAtom, null)
    if (!res.ok) {
      showFeedback('error', res.error.message)
      handleUnauthorized(res.error)
      return
    }
    showFeedback('success', '已触发任务重试')
    void openPipelineRunDetail(key.pipelineId, key.runId, key.pipelineName)
  } catch (err) {
    if (runId !== flowRunSeq) return
    set(flowJobActionBusyAtom, null)
    showFeedback('error', err instanceof Error ? err.message : '重试任务失败。')
  }
}

export async function stopFlowJob(jobId: string): Promise<void> {
  const key = read(activeRunKeyAtom)
  if (!key) return
  const runId = flowRunSeq
  set(flowConfirmStopJobIdAtom, null)
  set(flowJobActionBusyAtom, jobId)
  try {
    const res = await plugin.request('flow.stopPipelineJob', {
      pipelineId: key.pipelineId,
      runId: key.runId,
      jobId
    })
    if (runId !== flowRunSeq) return
    set(flowJobActionBusyAtom, null)
    if (!res.ok) {
      showFeedback('error', res.error.message)
      handleUnauthorized(res.error)
      return
    }
    showFeedback('success', '已终止运行中的任务')
    void openPipelineRunDetail(key.pipelineId, key.runId, key.pipelineName)
  } catch (err) {
    if (runId !== flowRunSeq) return
    set(flowJobActionBusyAtom, null)
    showFeedback('error', err instanceof Error ? err.message : '终止任务失败。')
  }
}

export async function executePipelineJobAction(
  jobId: string,
  action: FlowJobActionKind,
  comment?: string
): Promise<void> {
  const key = read(activeRunKeyAtom)
  if (!key) return
  const runId = flowRunSeq
  set(flowJobActionBusyAtom, jobId)
  try {
    const res = await plugin.request('flow.jobAction', {
      pipelineId: key.pipelineId,
      runId: key.runId,
      jobId,
      action,
      ...(comment?.trim() ? { comment: comment.trim() } : {})
    })
    if (runId !== flowRunSeq) return
    set(flowJobActionBusyAtom, null)
    if (!res.ok) {
      showFeedback('error', res.error.message)
      handleUnauthorized(res.error)
      return
    }
    const labels: Record<FlowJobActionKind, string> = {
      pass: '已通过人工卡点审批',
      refuse: '已拒绝人工卡点审批',
      start: '已手动启动任务',
      skip: '已跳过任务'
    }
    showFeedback('success', labels[action])
    void openPipelineRunDetail(key.pipelineId, key.runId, key.pipelineName)
  } catch (err) {
    if (runId !== flowRunSeq) return
    set(flowJobActionBusyAtom, null)
    showFeedback('error', err instanceof Error ? err.message : '执行任务操作失败。')
  }
}

export async function exportFullJobLog(jobId: string, jobName: string): Promise<void> {
  const key = read(activeRunKeyAtom)
  if (!key) return
  try {
    const res = await plugin.request('flow.getPipelineJobLog', {
      pipelineId: key.pipelineId,
      runId: key.runId,
      jobId,
      full: true
    })
    if (!res.ok) {
      showFeedback('error', res.error.message)
      return
    }
    const safeName = jobName.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 40) || jobId
    const saved = await files.saveAs({
      suggestedName: `flow-${key.runId}-${safeName}.log`,
      mimeType: 'text/plain;charset=utf-8',
      data: res.data.content
    })
    if (saved.status === 'saved') showFeedback('success', '已导出完整任务日志')
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '导出日志失败。')
  }
}

export async function launchAgentDebugForJob(stageName: string, job: FlowPipelineJob): Promise<void> {
  const key = read(activeRunKeyAtom)
  if (!key) return
  let logText =
    read(activeLogJobIdAtom) === job.id ? (read(flowJobLogAtom)?.content ?? '') : ''
  if (!logText) {
    logText = (await loadPipelineJobLog(job.id)) ?? ''
  }
  const branch = read(flowFocusedBranchAtom)
  const tpls = read(promptTemplatesAtom)
  openWorkspaceComposerForTarget({
    kind: 'pipeline',
    id: `flow:${key.pipelineId}:${key.runId}:${job.id}`,
    badge: `流水线 #${key.runId}`,
    title: `${key.pipelineName} · ${job.name}`,
    suggestedBranch: branch || `fix/ci-${key.runId}`,
    initialPrompt: buildPipelineDebugPrompt({
      pipelineName: key.pipelineName,
      runId: key.runId,
      stageName,
      jobName: job.name,
      branch,
      log: logText,
      template: tpls.debug
    }),
    initialMode: 'launch'
  })
}
