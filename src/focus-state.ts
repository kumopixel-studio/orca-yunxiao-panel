// Focus Inbox, Diagnostics, Daily/Weekly Report, Automations, and Profiles/Bindings state.
import { atom, files, plugin, read, set, settings } from 'orca'
import { buildBoardSnapshot, serializeBoardDocument } from './board-model'
import { clearCodeupState, codeupPrsAtom, crDetailAtom, loadChangeRequests } from './codeup-state'
import { clearFlowState, flowPipelinesAtom, flowRunDetailAtom, flowRunsAtom, loadFlowPipelines } from './flow-state'
import {
  loadProjects,
  openDetail,
  openWorkspaceComposerForTarget,
  refreshOrcaState,
  workflowStatusesAtom,
  workitemsAtom
} from './panel-state'
import type {
  CodeupChangeRequest,
  CodeupChangeRequestDetail,
  DiagnosticCheckItem,
  FlowPipelineRunDetail,
  FlowPipelineRunSummary,
  OrcaAutomationSummary,
  ReportData,
  ToolView,
  WorkitemCategory,
  WorkItemSummary
} from './protocol'
import {
  activeProfileIdAtom,
  activeToolViewAtom,
  apiBaseUrlAtom,
  defaultAgentAtom,
  enableHooksEnvInjectionAtom,
  enableMcpTokenBridgeAtom,
  enablePromptAutoEnrichAtom,
  focusedWorkspaceIdAtom,
  getPrefs,
  handleUnauthorized,
  orcaProjectsAtom,
  orcaWorkspacesAtom,
  orgIdInputAtom,
  profilesAtom,
  projectBindingsAtom,
  promptTemplatesAtom,
  showFeedback,
  webBaseUrlAtom,
  workspaceLinksAtom
} from './state/core'
import { findDoneStatus, isTerminalWorkitemStatus } from './task-actions'

const MAX_DISMISSED_KEYS = 200
const DEFAULT_FAILED_RUN_MAX_AGE_DAYS = 14
const STALE_PRUNE_AGE_DAYS = 7
const MS_PER_DAY = 24 * 60 * 60 * 1000

// Focus Inbox state.
export const focusLoadingAtom = atom<boolean>(false)
export const focusErrorAtom = atom<string | null>(null)
export const focusReviewPrsAtom = atom<CodeupChangeRequest[]>([])
export const focusAuthoredPrsAtom = atom<CodeupChangeRequest[]>([])
export const focusWorkitemsAtom = atom<WorkItemSummary[]>([])
export const focusFailedRunsAtom = atom<FlowPipelineRunSummary[]>([])
export const focusLoadedOnceAtom = atom<boolean>(false)
export const focusShowCompletedAtom = atom<boolean>(false)
export const focusBusyItemIdAtom = atom<string | null>(null)
export const focusDismissedAtom = atom<string[]>('yunxiao.focusDismissed', [], {
  persist: 'storage'
})

// Diagnostics state.
export const diagnosticsItemsAtom = atom<DiagnosticCheckItem[]>([])
export const diagnosticsCheckedAtAtom = atom<number | null>(null)
export const diagnosticsLoadingAtom = atom<boolean>(false)

// Report state.
export const reportDaysAtom = atom<number>(1)
export const reportDataAtom = atom<ReportData | null>(null)
export const reportLoadingAtom = atom<boolean>(false)
export const reportErrorAtom = atom<string | null>(null)

// Automations state.
export const automationsAtom = atom<OrcaAutomationSummary[]>([])
export const automationsLoadingAtom = atom<boolean>(false)
export const automationsErrorAtom = atom<string | null>(null)
export const automationsBusyAtom = atom<boolean>(false)

// Profiles form state.
export const profileLabelDraftAtom = atom<string>('')
export const profileOrgDraftAtom = atom<string>('')
export const profileTokenDraftAtom = atom<string>('')
export const profileApiDraftAtom = atom<string>('')
export const profileWebDraftAtom = atom<string>('')
export const profileBusyAtom = atom<boolean>(false)
export const profileErrorAtom = atom<string | null>(null)

// Prompt templates draft state.
export const tplWorkitemDraftAtom = atom<string>('')
export const tplReviewDraftAtom = atom<string>('')
export const tplDebugDraftAtom = atom<string>('')

function normalizeDismissedKeys(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return Array.from(
    new Set(raw.filter((item): item is string => typeof item === 'string' && item.trim().length > 0))
  ).slice(-MAX_DISMISSED_KEYS)
}

/**
 * Keeps only pipelines whose latest run failed within `maxAgeDays`.
 * Eliminates stale historical failures that were already fixed by a newer green run or aged out.
 */
export function selectActiveFailedRuns(
  runs: readonly FlowPipelineRunSummary[],
  nowMs = Date.now(),
  maxAgeDays = DEFAULT_FAILED_RUN_MAX_AGE_DAYS
): FlowPipelineRunSummary[] {
  const latestByPipeline = new Map<string, FlowPipelineRunSummary>()
  const runSortKey = (r: FlowPipelineRunSummary): number => {
    const ts = r.startTime ?? r.endTime ?? 0
    if (ts > 0) return ts
    const num = Number(r.runId)
    return Number.isFinite(num) ? num : 0
  }

  for (const run of runs) {
    const prev = latestByPipeline.get(run.pipelineId)
    if (!prev || runSortKey(run) > runSortKey(prev)) {
      latestByPipeline.set(run.pipelineId, run)
    }
  }

  const maxAgeMs = maxAgeDays * MS_PER_DAY
  const active: FlowPipelineRunSummary[] = []
  for (const latest of latestByPipeline.values()) {
    const statusUpper = (latest.status || '').toUpperCase()
    if (!/^(FAIL|FAILED|ERROR)$/.test(statusUpper)) continue
    const ts = latest.startTime ?? latest.endTime
    if (typeof ts === 'number' && ts > 0 && nowMs - ts > maxAgeMs) continue
    active.push(latest)
  }

  active.sort((a, b) => runSortKey(b) - runSortKey(a))
  return active
}

export function dismissFocusItem(key: string): void {
  const trimmed = key.trim()
  if (!trimmed) return
  const current = normalizeDismissedKeys(read(focusDismissedAtom))
  if (current.includes(trimmed)) return
  set(focusDismissedAtom, [...current, trimmed].slice(-MAX_DISMISSED_KEYS))
  showFeedback('success', '已从聚焦移除')
}

export function restoreDismissedFocusItems(): void {
  set(focusDismissedAtom, [])
  showFeedback('success', '已恢复所有已忽略项')
}

export async function completeWorkitemFromFocus(
  workitemId: string,
  opts?: { workspaceId?: string; projectId?: string | null; category?: WorkitemCategory }
): Promise<void> {
  if (!workitemId) return
  const prefs = getPrefs()
  const projectId = opts?.projectId ?? prefs.projectId
  const knownItem =
    read(focusWorkitemsAtom).find((wi) => wi.id === workitemId) ??
    read(workitemsAtom).find((wi) => wi.id === workitemId)
  const inferredCategory: WorkitemCategory =
    knownItem?.categoryId === 'Bug' || knownItem?.categoryId === 'Task' || knownItem?.categoryId === 'Req'
      ? knownItem.categoryId
      : prefs.category
  const category = opts?.category ?? inferredCategory
  set(focusBusyItemIdAtom, workitemId)
  try {
    let statuses = category === prefs.category ? read(workflowStatusesAtom) : []
    let doneStatus = findDoneStatus(statuses)
    if (!doneStatus && projectId) {
      const sRes = await plugin.request('yunxiao.listStatuses', { projectId, category })
      if (sRes.ok) {
        statuses = sRes.data.statuses
        doneStatus = findDoneStatus(statuses)
      }
    }
    if (!doneStatus) {
      showFeedback('info', '未匹配到完成状态，请在详情页手动切换')
      setActiveWorkitemJump(workitemId)
      return
    }
    const upd = await plugin.request('yunxiao.updateWorkitem', {
      workitemId,
      status: doneStatus.id
    })
    if (!upd.ok) {
      handleUnauthorized(upd.error)
      showFeedback('error', upd.error.message)
      return
    }

    set(
      focusWorkitemsAtom,
      read(focusWorkitemsAtom).map((wi) =>
        wi.id === workitemId ? { ...wi, statusId: doneStatus!.id, statusName: doneStatus!.name } : wi
      )
    )
    set(
      workitemsAtom,
      read(workitemsAtom).map((wi) =>
        wi.id === workitemId ? { ...wi, statusId: doneStatus!.id, statusName: doneStatus!.name } : wi
      )
    )

    if (opts?.workspaceId) {
      const unlinkRes = await plugin
        .request('orca.unlinkWorkspace', {
          workitemId,
          workspaceId: opts.workspaceId
        })
        .catch(() => null)
      if (unlinkRes?.ok) {
        set(workspaceLinksAtom, unlinkRes.data.links)
      }
    }

    showFeedback('success', `已标记完成（${doneStatus.name}）`)
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '标记完成失败。')
  } finally {
    set(focusBusyItemIdAtom, null)
  }
}

function setActiveWorkitemJump(workitemId: string): void {
  void openDetail(workitemId)
}

export async function removeTrackedWorkspaceFromFocus(
  workitemId: string,
  workspaceId: string
): Promise<void> {
  if (!workitemId || !workspaceId) return
  set(focusBusyItemIdAtom, workitemId)
  try {
    const res = await plugin.request('orca.unlinkWorkspace', { workitemId, workspaceId })
    if (!res.ok) {
      showFeedback('error', res.error.message)
      return
    }
    set(workspaceLinksAtom, res.data.links)
    showFeedback('success', '已移除关联记录')
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '移除关联记录失败。')
  } finally {
    set(focusBusyItemIdAtom, null)
  }
}

export async function pruneStaleFocusRecords(): Promise<void> {
  const wsList = read(orcaWorkspacesAtom)
  const aliveWsIds = new Set(wsList.map((w) => w.id))
  const hasWsSnapshot = wsList.length > 0
  const wsLinks = read(workspaceLinksAtom)
  const focusWorkitems = read(focusWorkitemsAtom)
  const completedIds = new Set(
    focusWorkitems.filter((wi) => isTerminalWorkitemStatus(wi.statusName)).map((wi) => wi.id)
  )
  const dismissed = new Set(normalizeDismissedKeys(read(focusDismissedAtom)))

  let removedCount = 0
  const staleTargets: { workitemId: string; workspaceId: string }[] = []

  for (const [wiId, links] of Object.entries(wsLinks)) {
    for (const link of links) {
      const missingWs = hasWsSnapshot && !aliveWsIds.has(link.workspaceId)
      const wiCompleted = completedIds.has(wiId)
      if (missingWs || wiCompleted) {
        staleTargets.push({ workitemId: wiId, workspaceId: link.workspaceId })
      }
    }
  }

  for (const target of staleTargets) {
    const res = await plugin.request('orca.unlinkWorkspace', target).catch(() => null)
    if (res?.ok) {
      set(workspaceLinksAtom, res.data.links)
      removedCount += 1
    }
  }

  const now = Date.now()
  const staleCutoffMs = STALE_PRUNE_AGE_DAYS * MS_PER_DAY
  for (const run of read(focusFailedRunsAtom)) {
    const ts = run.startTime ?? run.endTime
    if (typeof ts === 'number' && ts > 0 && now - ts > staleCutoffMs) {
      const key = `ci:${run.pipelineId}:${run.runId}`
      if (!dismissed.has(key)) {
        dismissed.add(key)
        removedCount += 1
      }
    }
  }

  for (const wi of focusWorkitems) {
    if (isTerminalWorkitemStatus(wi.statusName)) {
      const key = `wi:${wi.id}`
      if (!dismissed.has(key)) {
        dismissed.add(key)
        removedCount += 1
      }
    }
  }

  if (hasWsSnapshot) {
    for (const links of Object.values(wsLinks)) {
      const primary = links[0]
      if (primary && !aliveWsIds.has(primary.workspaceId)) {
        const key = `agent:${primary.workspaceId}`
        if (!dismissed.has(key)) {
          dismissed.add(key)
          removedCount += 1
        }
      }
    }
  }

  set(focusDismissedAtom, Array.from(dismissed).slice(-MAX_DISMISSED_KEYS))
  showFeedback(
    removedCount > 0 ? 'success' : 'info',
    removedCount > 0 ? `已清理 ${removedCount} 条过时/已完成记录` : '当前没有需要清理的过时记录'
  )
}

export async function exportBoardSnapshot(): Promise<void> {
  try {
    const prefs = getPrefs()
    const items = read(focusWorkitemsAtom).length > 0 ? read(focusWorkitemsAtom) : read(workitemsAtom)
    const runDetail = read(flowRunDetailAtom)
    const crDetail = read(crDetailAtom)
    const snapshot = buildBoardSnapshot({
      title: '云效研发看板',
      projectId: prefs.projectId,
      workitems: items,
      ...(crDetail?.diffs.length ? { diffs: crDetail.diffs } : {}),
      pipelineRun: runDetail,
      activeTab: 'kanban'
    })
    const dateStr = new Date().toISOString().slice(0, 10)
    const res = await files.saveAs({
      suggestedName: `sprint-${dateStr}.yunxiao-board.json`,
      mimeType: 'application/json;charset=utf-8',
      data: serializeBoardDocument(snapshot)
    })
    if (res.status === 'saved') {
      showFeedback('success', '已导出看板文件，在 Orca 中打开即可进入宽屏交互视图')
    }
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '导出看板文件失败。')
  }
}

export async function exportPrDiffBoard(detail: CodeupChangeRequestDetail): Promise<void> {
  try {
    const snapshot = buildBoardSnapshot({
      title: `PR #${detail.localId} · ${detail.title}`,
      projectId: getPrefs().projectId,
      diffs: detail.diffs,
      activeTab: 'diff'
    })
    const res = await files.saveAs({
      suggestedName: `pr-${detail.localId}.yunxiao-board.json`,
      mimeType: 'application/json;charset=utf-8',
      data: serializeBoardDocument(snapshot)
    })
    if (res.status === 'saved') {
      showFeedback('success', '已导出双栏 Diff 看板文件，在 Orca 中打开即可进入宽屏对比视图')
    }
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '导出双栏 Diff 看板失败。')
  }
}

export async function exportPipelineDagBoard(detail: FlowPipelineRunDetail): Promise<void> {
  try {
    const name = detail.pipelineName || `流水线 ${detail.pipelineId}`
    const snapshot = buildBoardSnapshot({
      title: `${name} #${detail.runId}`,
      projectId: getPrefs().projectId,
      pipelineRun: detail,
      activeTab: 'dag'
    })
    const res = await files.saveAs({
      suggestedName: `flow-${detail.runId}.yunxiao-board.json`,
      mimeType: 'application/json;charset=utf-8',
      data: serializeBoardDocument(snapshot)
    })
    if (res.status === 'saved') {
      showFeedback('success', '已导出流水线 DAG 看板文件，在 Orca 中打开即可进入宽屏视图')
    }
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '导出流水线 DAG 看板失败。')
  }
}

export async function loadFocusInbox(): Promise<void> {
  const prefs = getPrefs()
  set(focusLoadingAtom, true)
  set(focusErrorAtom, null)
  const errors: string[] = []
  try {
    const tasks: Promise<void>[] = [
      refreshOrcaState(),
      plugin
        .request('codeup.listChangeRequests', {
          repoId: null,
          state: 'opened',
          role: 'reviewing',
          search: '',
          page: 1,
          perPage: 10
        })
        .then((res) => {
          if (res.ok) set(focusReviewPrsAtom, res.data.items)
          else {
            handleUnauthorized(res.error)
            errors.push(res.error.message)
          }
        })
        .catch(() => undefined),
      plugin
        .request('codeup.listChangeRequests', {
          repoId: null,
          state: 'opened',
          role: 'authored',
          search: '',
          page: 1,
          perPage: 10
        })
        .then((res) => {
          if (res.ok) set(focusAuthoredPrsAtom, res.data.items)
          else {
            handleUnauthorized(res.error)
            errors.push(res.error.message)
          }
        })
        .catch(() => undefined)
    ]

    if (prefs.projectId) {
      const categories: readonly WorkitemCategory[] = ['Req', 'Task', 'Bug']
      tasks.push(
        Promise.all(
          categories.map((category) =>
            plugin
              .request('yunxiao.searchWorkitems', {
                projectId: prefs.projectId!,
                category,
                preset: 'assignedToMe',
                statusIds: [],
                search: '',
                orderBy: 'gmtCreate',
                sort: 'desc',
                page: 1,
                perPage: 10
              })
              .catch(() => null)
          )
        ).then((results) => {
          const merged = new Map<string, WorkItemSummary>()
          let okCount = 0
          let firstErr: string | null = null
          for (const res of results) {
            if (!res) continue
            if (res.ok) {
              okCount += 1
              for (const wi of res.data.items) {
                if (!merged.has(wi.id)) merged.set(wi.id, wi)
              }
            } else {
              handleUnauthorized(res.error)
              if (res.error.code === 'unauthorized') errors.push(res.error.message)
              else if (!firstErr) firstErr = res.error.message
            }
          }
          if (okCount > 0) {
            const sorted = Array.from(merged.values()).sort(
              (a, b) => (b.gmtModified ?? b.gmtCreate ?? 0) - (a.gmtModified ?? a.gmtCreate ?? 0)
            )
            set(focusWorkitemsAtom, sorted)
          } else if (firstErr) {
            errors.push(firstErr)
          }
        })
      )
    }

    const pipeIds = read(flowPipelinesAtom).map((p) => p.id)
    tasks.push(
      plugin
        .request('flow.listPipelineRuns', {
          pipelineId: null,
          ...(pipeIds.length > 0 ? { pipelineIds: pipeIds.slice(0, 10) } : {}),
          status: 'all',
          page: 1,
          perPage: 20
        })
        .then((res) => {
          if (res.ok) set(focusFailedRunsAtom, selectActiveFailedRuns(res.data.items))
        })
        .catch(() => undefined)
    )

    await Promise.all(tasks)
    set(focusLoadedOnceAtom, true)
    if (errors.length > 0) set(focusErrorAtom, errors[0])
  } finally {
    set(focusLoadingAtom, false)
  }
}

export function openToolView(view: Exclude<ToolView, null>): void {
  set(activeToolViewAtom, view)
  if (view === 'diagnostics') void runDiagnostics()
  else if (view === 'report') {
    if (!read(reportDataAtom)) void generateReport(read(reportDaysAtom))
  } else if (view === 'automations') {
    void loadAutomations()
  } else if (view === 'profiles') {
    const tpls = read(promptTemplatesAtom)
    set(tplWorkitemDraftAtom, tpls.workitem)
    set(tplReviewDraftAtom, tpls.review)
    set(tplDebugDraftAtom, tpls.debug)
    void loadProfiles()
  }
}

export function closeToolView(): void {
  set(activeToolViewAtom, null)
}

export async function runDiagnostics(): Promise<void> {
  set(diagnosticsLoadingAtom, true)
  try {
    const res = await plugin.request('yunxiao.runDiagnostics', {})
    set(diagnosticsItemsAtom, res.items)
    set(diagnosticsCheckedAtAtom, res.checkedAt)
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '运行权限体检失败。')
  } finally {
    set(diagnosticsLoadingAtom, false)
  }
}

export async function generateReport(days: number): Promise<void> {
  set(reportDaysAtom, days)
  set(reportLoadingAtom, true)
  set(reportErrorAtom, null)
  const prefs = getPrefs()
  const pipeIds = read(flowPipelinesAtom).map((p) => p.id)
  try {
    const res = await plugin.request('yunxiao.generateReport', {
      days,
      projectId: prefs.projectId,
      repoId: prefs.codeupRepoId,
      pipelineIds: pipeIds
    })
    if (!res.ok) {
      set(reportErrorAtom, res.error.message)
      handleUnauthorized(res.error)
      return
    }
    set(reportDataAtom, res.data)
  } catch (err) {
    set(reportErrorAtom, err instanceof Error ? err.message : '生成研发报告失败。')
  } finally {
    set(reportLoadingAtom, false)
  }
}

export async function exportReportMarkdown(): Promise<void> {
  const data = read(reportDataAtom)
  if (!data?.markdown) return
  try {
    const dateStr = new Date().toISOString().slice(0, 10)
    const label = data.days <= 1 ? 'daily' : 'weekly'
    const res = await files.saveAs({
      suggestedName: `yunxiao-${label}-report-${dateStr}.md`,
      mimeType: 'text/markdown;charset=utf-8',
      data: data.markdown
    })
    if (res.status === 'saved') showFeedback('success', '已保存报告 Markdown')
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '保存报告失败。')
  }
}

export function polishReportWithAgent(): void {
  const data = read(reportDataAtom)
  if (!data?.markdown) return
  openWorkspaceComposerForTarget({
    kind: 'workitem',
    id: `report:${Date.now()}`,
    badge: data.days <= 1 ? '研发日报' : '研发周报',
    title: '润色云效研发报告',
    suggestedBranch: 'report',
    initialPrompt: `请根据以下自动汇总的云效研发数据，帮我润色成一份简洁、专业、面向团队同步的${data.days <= 1 ? '站会日报' : '研发周报'}（突出成果、风险与下一步计划）：\n\n${data.markdown}`,
    initialMode: 'launch'
  })
}

export async function loadAutomations(): Promise<void> {
  set(automationsLoadingAtom, true)
  set(automationsErrorAtom, null)
  try {
    const res = await plugin.request('orca.listAutomations', {})
    if (!res.ok) {
      set(automationsErrorAtom, res.error.message)
      return
    }
    set(automationsAtom, res.data.automations)
  } catch (err) {
    set(automationsErrorAtom, err instanceof Error ? err.message : '加载定时自动化失败。')
  } finally {
    set(automationsLoadingAtom, false)
  }
}

export async function createAutomationFromTemplate(
  templateId: 'daily-pr' | 'daily-ci' | 'daily-bug'
): Promise<void> {
  const templates = {
    'daily-pr': {
      name: '云效每日待审 PR 提醒',
      schedule: '0 9 * * 1-5',
      prompt: '请检查当前项目待我评审的云效 Codeup PR 与未解决评论，按紧急程度生成晨间处理清单。'
    },
    'daily-ci': {
      name: '云效失败 CI 晨间诊断',
      schedule: '15 9 * * 1-5',
      prompt: '请梳理昨晚至今失败的云效 Flow 流水线运行记录，总结高频报错原因与建议修复步骤。'
    },
    'daily-bug': {
      name: '云效高优缺陷巡检',
      schedule: '30 9 * * 1-5',
      prompt: '请汇总当前云效项目中分配给我或未关闭的高优缺陷，给出今日排查优先级建议。'
    }
  }
  const tpl = templates[templateId]
  const focusedId = read(focusedWorkspaceIdAtom)
  const focusedWs = focusedId ? read(orcaWorkspacesAtom).find((w) => w.id === focusedId) : null
  const firstProject = read(orcaProjectsAtom).find((p) => p.kind === 'git') ?? read(orcaProjectsAtom)[0]
  const targetProjectId = focusedWs?.projectId ?? firstProject?.id
  const targetHostId = focusedWs?.hostId ?? firstProject?.hostId ?? undefined
  set(automationsBusyAtom, true)
  try {
    const res = await plugin.request('orca.createAutomation', {
      name: tpl.name,
      schedule: tpl.schedule,
      agent: read(defaultAgentAtom) || 'claude',
      prompt: tpl.prompt,
      ...(targetProjectId ? { projectId: targetProjectId } : {}),
      ...(targetHostId ? { hostId: targetHostId } : {}),
      ...(focusedWs ? { workspaceId: focusedWs.id } : {}),
      creationKey: `yunxiao-${templateId}`
    })
    if (!res.ok) {
      showFeedback('error', res.error.message)
      return
    }
    showFeedback('success', `已创建定时任务：${tpl.name}`)
    void loadAutomations()
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '创建定时任务失败。')
  } finally {
    set(automationsBusyAtom, false)
  }
}

export async function deleteAutomationById(automationId: string): Promise<void> {
  set(automationsBusyAtom, true)
  try {
    const res = await plugin.request('orca.deleteAutomation', { automationId })
    if (!res.ok) {
      showFeedback('error', res.error.message)
      return
    }
    if (res.data.deleted) {
      showFeedback('success', '已删除定时自动化')
      void loadAutomations()
    } else {
      showFeedback('info', '已取消删除')
    }
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '删除定时任务失败。')
  } finally {
    set(automationsBusyAtom, false)
  }
}

export async function loadProfiles(): Promise<void> {
  try {
    const [pRes, bRes] = await Promise.all([
      plugin.request('yunxiao.listProfiles', {}),
      plugin.request('yunxiao.getProjectBindings', {})
    ])
    set(profilesAtom, pRes.profiles)
    set(activeProfileIdAtom, pRes.activeProfileId)
    set(projectBindingsAtom, bRes.bindings)
  } catch {
    // Ignore auxiliary load errors.
  }
}

export async function saveNewProfile(): Promise<void> {
  const label = read(profileLabelDraftAtom).trim()
  const organizationId = read(profileOrgDraftAtom).trim()
  const token = read(profileTokenDraftAtom).trim()
  if (!label || !organizationId || !token) {
    set(profileErrorAtom, '请填写配置名称、组织 ID 和个人访问令牌。')
    return
  }
  set(profileBusyAtom, true)
  set(profileErrorAtom, null)
  try {
    const apiBaseUrl = read(profileApiDraftAtom).trim()
    const webBaseUrl = read(profileWebDraftAtom).trim()
    const res = await plugin.request('yunxiao.saveProfile', {
      label,
      organizationId,
      token,
      ...(apiBaseUrl ? { apiBaseUrl } : {}),
      ...(webBaseUrl ? { webBaseUrl } : {})
    })
    if (!res.ok) {
      set(profileErrorAtom, res.error.message)
      return
    }
    set(profileLabelDraftAtom, '')
    set(profileOrgDraftAtom, '')
    set(profileTokenDraftAtom, '')
    set(profileApiDraftAtom, '')
    set(profileWebDraftAtom, '')
    set(profilesAtom, res.data.profiles)
    set(activeProfileIdAtom, res.data.activeProfileId)
    showFeedback('success', `已保存配置：${label}`)
  } catch (err) {
    set(profileErrorAtom, err instanceof Error ? err.message : '保存配置失败。')
  } finally {
    set(profileBusyAtom, false)
  }
}

export async function switchActiveProfile(profileId: string): Promise<void> {
  set(profileBusyAtom, true)
  set(profileErrorAtom, null)
  try {
    const res = await plugin.request('yunxiao.switchProfile', { profileId })
    if (!res.ok) {
      set(profileErrorAtom, res.error.message)
      return
    }
    set(profilesAtom, res.data.profiles)
    set(activeProfileIdAtom, res.data.activeProfileId)
    set(orgIdInputAtom, res.data.organizationId)
    clearCodeupState()
    clearFlowState()
    showFeedback('success', `已切换组织：${res.data.organizationId}`)
    void loadProjects()
    void loadChangeRequests(1)
    void loadFlowPipelines()
  } catch (err) {
    set(profileErrorAtom, err instanceof Error ? err.message : '切换组织配置失败。')
  } finally {
    set(profileBusyAtom, false)
  }
}

export async function deleteSavedProfile(profileId: string): Promise<void> {
  try {
    const res = await plugin.request('yunxiao.deleteProfile', { profileId })
    if (res.ok) {
      set(profilesAtom, res.data.profiles)
      set(activeProfileIdAtom, res.data.activeProfileId)
      showFeedback('success', '已删除配置')
    }
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '删除配置失败。')
  }
}

export async function saveCurrentProjectBinding(): Promise<void> {
  const focusedId = read(focusedWorkspaceIdAtom)
  const ws = focusedId ? read(orcaWorkspacesAtom).find((w) => w.id === focusedId) : null
  const orcaProjectId = ws?.projectId
  if (!orcaProjectId) {
    showFeedback('error', '当前未聚焦有效的 Orca 项目工作区。')
    return
  }
  const prefs = getPrefs()
  try {
    const res = await plugin.request('yunxiao.saveProjectBinding', {
      binding: {
        orcaProjectId,
        orcaProjectName: ws?.projectName ?? null,
        projexProjectId: prefs.projectId,
        codeupRepoId: prefs.codeupRepoId,
        flowPipelineId: prefs.flowPipelineId,
        defaultAgent: read(defaultAgentAtom) || 'claude'
      }
    })
    if (res.ok) {
      set(projectBindingsAtom, res.data.bindings)
      showFeedback('success', `已绑定项目上下文：${ws?.projectName ?? orcaProjectId}`)
    } else {
      showFeedback('error', res.error.message)
    }
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '保存项目绑定失败。')
  }
}

export async function savePromptTemplates(): Promise<void> {
  const next = {
    workitem: read(tplWorkitemDraftAtom),
    review: read(tplReviewDraftAtom),
    debug: read(tplDebugDraftAtom)
  }
  try {
    await Promise.all([
      settings.set('promptTemplateWorkitem', next.workitem),
      settings.set('promptTemplateReview', next.review),
      settings.set('promptTemplateDebug', next.debug)
    ])
    set(promptTemplatesAtom, next)
    showFeedback('success', '已保存 Prompt 模板')
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '保存模板失败。')
  }
}

export async function saveBaseUrlSettings(apiUrl: string, webUrl: string): Promise<void> {
  try {
    await Promise.all([
      settings.set('apiBaseUrl', apiUrl.trim()),
      settings.set('webBaseUrl', webUrl.trim())
    ])
    set(apiBaseUrlAtom, apiUrl.trim())
    set(webBaseUrlAtom, webUrl.trim())
    showFeedback('success', '已更新云效端点配置')
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '更新端点配置失败。')
  }
}

export async function saveHookBridgeSetting(
  key: 'enableHooksEnvInjection' | 'enableMcpTokenBridge' | 'enablePromptAutoEnrich',
  value: boolean
): Promise<void> {
  try {
    await settings.set(key, value)
    if (key === 'enableHooksEnvInjection') set(enableHooksEnvInjectionAtom, value)
    else if (key === 'enableMcpTokenBridge') set(enableMcpTokenBridgeAtom, value)
    else set(enablePromptAutoEnrichAtom, value)
    showFeedback('success', value ? '已开启该联动选项' : '已关闭该联动选项')
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '更新设置失败。')
  }
}

// Re-export helpers read by FocusView to minimize view imports.
export { codeupPrsAtom, flowRunsAtom }
