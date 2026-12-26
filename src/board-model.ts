// Pure data model, parser, serializer, and normalizer for `.yunxiao-board.json` wide-screen custom editor.
// Zero imports from 'orca' or 'node:*'.

import type {
  CodeupDiffFile,
  FlowPipelineRunDetail,
  WorkItemSummary
} from './protocol'

export type BoardTab = 'kanban' | 'diff' | 'dag'

export type BoardKanbanItem = {
  id: string
  serialNumber: string
  subject: string
  statusName: string
  assignedToName: string | null
  priority: string | null
  webUrl: string | null
}

export type BoardKanbanColumn = {
  id: 'todo' | 'doing' | 'review' | 'done'
  title: string
  items: BoardKanbanItem[]
}

export type BoardDiffEntry = {
  oldPath: string
  newPath: string
  newFile: boolean
  deletedFile: boolean
  diff: string
}

export type BoardPipelineJob = {
  id: string
  name: string
  status: string
}

export type BoardPipelineStage = {
  index: string
  name: string
  status: string
  jobs: BoardPipelineJob[]
}

export type BoardPipelineRun = {
  pipelineId: string
  pipelineName: string
  runId: string
  status: string
  branch: string | null
  stages: BoardPipelineStage[]
}

export type YunxiaoBoardDocument = {
  schemaVersion: 1
  title: string
  activeTab: BoardTab
  updatedAt: number
  projectId: string | null
  columns: BoardKanbanColumn[]
  diffs: BoardDiffEntry[]
  pipelineRun: BoardPipelineRun | null
}

export const DEFAULT_BOARD_COLUMNS: readonly { id: BoardKanbanColumn['id']; title: string }[] = [
  { id: 'todo', title: '待处理' },
  { id: 'doing', title: '进行中' },
  { id: 'review', title: '测试/评审' },
  { id: 'done', title: '已完成' }
]

export function classifyWorkitemColumn(statusName: string): BoardKanbanColumn['id'] {
  const s = (statusName || '').trim().toLowerCase()
  if (/已完成|完成|已关闭|关闭|已解决|已发布|已修复|done|closed|resolved|fixed/.test(s)) {
    return 'done'
  }
  if (/测试|验收|评审|审查|review|testing|verify/.test(s)) {
    return 'review'
  }
  if (/进行中|开发中|处理中|修复中|doing|progress|active/.test(s)) {
    return 'doing'
  }
  return 'todo'
}

export function createEmptyBoard(title = '云效研发看板'): YunxiaoBoardDocument {
  return {
    schemaVersion: 1,
    title,
    activeTab: 'kanban',
    updatedAt: Date.now(),
    projectId: null,
    columns: DEFAULT_BOARD_COLUMNS.map((c) => ({ id: c.id, title: c.title, items: [] })),
    diffs: [],
    pipelineRun: null
  }
}

export function groupWorkitemsIntoColumns(
  workitems: readonly WorkItemSummary[]
): BoardKanbanColumn[] {
  const buckets: Record<BoardKanbanColumn['id'], BoardKanbanItem[]> = {
    todo: [],
    doing: [],
    review: [],
    done: []
  }
  for (const wi of workitems) {
    const colId = classifyWorkitemColumn(wi.statusName)
    buckets[colId].push({
      id: wi.id,
      serialNumber: wi.serialNumber,
      subject: wi.subject,
      statusName: wi.statusName,
      assignedToName: wi.assignedToName,
      priority: wi.priority ?? null,
      webUrl: wi.webUrl ?? null
    })
  }
  return DEFAULT_BOARD_COLUMNS.map((c) => ({
    id: c.id,
    title: c.title,
    items: buckets[c.id]
  }))
}

export function buildBoardSnapshot(input: {
  title?: string
  projectId?: string | null
  workitems?: readonly WorkItemSummary[]
  diffs?: readonly CodeupDiffFile[]
  pipelineRun?: FlowPipelineRunDetail | null
  activeTab?: BoardTab
}): YunxiaoBoardDocument {
  const doc = createEmptyBoard(input.title || '云效研发看板')
  doc.projectId = input.projectId ?? null
  doc.activeTab = input.activeTab ?? 'kanban'
  doc.updatedAt = Date.now()
  if (input.workitems && input.workitems.length > 0) {
    doc.columns = groupWorkitemsIntoColumns(input.workitems)
  }
  if (input.diffs && input.diffs.length > 0) {
    doc.diffs = input.diffs.slice(0, 30).map((d) => ({
      oldPath: d.oldPath,
      newPath: d.newPath,
      newFile: d.newFile,
      deletedFile: d.deletedFile,
      diff: d.diff
    }))
  }
  if (input.pipelineRun) {
    doc.pipelineRun = {
      pipelineId: input.pipelineRun.pipelineId,
      pipelineName: input.pipelineRun.pipelineName || `流水线 ${input.pipelineRun.pipelineId}`,
      runId: input.pipelineRun.runId,
      status: input.pipelineRun.status,
      branch: input.pipelineRun.branch ?? null,
      stages: input.pipelineRun.stages.map((s) => ({
        index: s.index,
        name: s.name,
        status: s.status,
        jobs: s.jobs.map((j) => ({ id: j.id, name: j.name, status: j.status }))
      }))
    }
  }
  return doc
}

function normalizeKanbanItem(raw: unknown): BoardKanbanItem | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const o = raw as Record<string, unknown>
  const id = typeof o.id === 'string' && o.id.trim() ? o.id.trim() : ''
  const subject = typeof o.subject === 'string' ? o.subject : ''
  if (!id || !subject) return null
  return {
    id,
    serialNumber: typeof o.serialNumber === 'string' ? o.serialNumber : id,
    subject,
    statusName: typeof o.statusName === 'string' ? o.statusName : '待处理',
    assignedToName: typeof o.assignedToName === 'string' ? o.assignedToName : null,
    priority: typeof o.priority === 'string' ? o.priority : null,
    webUrl: typeof o.webUrl === 'string' ? o.webUrl : null
  }
}

export function parseBoardDocument(rawText: string): YunxiaoBoardDocument {
  if (!rawText || !rawText.trim()) return createEmptyBoard()
  let parsed: unknown
  try {
    parsed = JSON.parse(rawText)
  } catch {
    return createEmptyBoard()
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return createEmptyBoard()
  }
  const o = parsed as Record<string, unknown>
  const activeTab: BoardTab =
    o.activeTab === 'diff' || o.activeTab === 'dag' ? o.activeTab : 'kanban'
  const rawCols = Array.isArray(o.columns) ? o.columns : []
  const byId = new Map<string, BoardKanbanItem[]>()
  for (const col of rawCols) {
    if (!col || typeof col !== 'object' || Array.isArray(col)) continue
    const c = col as Record<string, unknown>
    const cid = typeof c.id === 'string' ? c.id : ''
    const items = Array.isArray(c.items)
      ? c.items.map(normalizeKanbanItem).filter((x): x is BoardKanbanItem => x !== null)
      : []
    if (cid) byId.set(cid, items)
  }
  const columns: BoardKanbanColumn[] = DEFAULT_BOARD_COLUMNS.map((c) => ({
    id: c.id,
    title: c.title,
    items: byId.get(c.id) ?? []
  }))

  const diffs: BoardDiffEntry[] = Array.isArray(o.diffs)
    ? o.diffs
        .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object' && !Array.isArray(d)))
        .map((d) => ({
          oldPath: typeof d.oldPath === 'string' ? d.oldPath : '',
          newPath: typeof d.newPath === 'string' ? d.newPath : '',
          newFile: d.newFile === true,
          deletedFile: d.deletedFile === true,
          diff: typeof d.diff === 'string' ? d.diff : ''
        }))
    : []

  let pipelineRun: BoardPipelineRun | null = null
  if (o.pipelineRun && typeof o.pipelineRun === 'object' && !Array.isArray(o.pipelineRun)) {
    const p = o.pipelineRun as Record<string, unknown>
    const stages: BoardPipelineStage[] = Array.isArray(p.stages)
      ? p.stages
          .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object' && !Array.isArray(s)))
          .map((s, idx) => ({
            index: typeof s.index === 'string' ? s.index : String(idx + 1),
            name: typeof s.name === 'string' ? s.name : `阶段 ${idx + 1}`,
            status: typeof s.status === 'string' ? s.status : 'UNKNOWN',
            jobs: Array.isArray(s.jobs)
              ? s.jobs
                  .filter((j): j is Record<string, unknown> => Boolean(j && typeof j === 'object' && !Array.isArray(j)))
                  .map((j, jIdx) => ({
                    id: typeof j.id === 'string' ? j.id : `job-${jIdx + 1}`,
                    name: typeof j.name === 'string' ? j.name : `任务 ${jIdx + 1}`,
                    status: typeof j.status === 'string' ? j.status : 'UNKNOWN'
                  }))
              : []
          }))
      : []
    if (typeof p.pipelineId === 'string' && typeof p.runId === 'string') {
      pipelineRun = {
        pipelineId: p.pipelineId,
        pipelineName: typeof p.pipelineName === 'string' ? p.pipelineName : p.pipelineId,
        runId: p.runId,
        status: typeof p.status === 'string' ? p.status : 'UNKNOWN',
        branch: typeof p.branch === 'string' ? p.branch : null,
        stages
      }
    }
  }

  return {
    schemaVersion: 1,
    title: typeof o.title === 'string' && o.title.trim() ? o.title.trim() : '云效研发看板',
    activeTab,
    updatedAt: typeof o.updatedAt === 'number' && Number.isFinite(o.updatedAt) ? o.updatedAt : Date.now(),
    projectId: typeof o.projectId === 'string' && o.projectId.trim() ? o.projectId.trim() : null,
    columns,
    diffs,
    pipelineRun
  }
}

export function serializeBoardDocument(doc: YunxiaoBoardDocument): string {
  return `${JSON.stringify(doc, null, 2)}\n`
}

export function moveKanbanItem(
  doc: YunxiaoBoardDocument,
  itemId: string,
  targetColumnId: BoardKanbanColumn['id']
): YunxiaoBoardDocument {
  let moved: BoardKanbanItem | null = null
  const stripped = doc.columns.map((col) => {
    const remaining: BoardKanbanItem[] = []
    for (const item of col.items) {
      if (item.id === itemId) moved = item
      else remaining.push(item)
    }
    return { ...col, items: remaining }
  })
  if (!moved) return doc
  const targetTitle = DEFAULT_BOARD_COLUMNS.find((c) => c.id === targetColumnId)?.title ?? '待处理'
  const updatedItem: BoardKanbanItem = {
    ...(moved as BoardKanbanItem),
    statusName: targetTitle
  }
  return {
    ...doc,
    updatedAt: Date.now(),
    columns: stripped.map((col) =>
      col.id === targetColumnId ? { ...col, items: [updatedItem, ...col.items] } : col
    )
  }
}
