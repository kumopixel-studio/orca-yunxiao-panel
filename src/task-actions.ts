// Pure helpers for Git branch naming and agent prompt generation from Yunxiao workitems, PRs, and pipelines.
// No runtime imports from 'orca' or 'node:*'.

import type {
  CodeupChangeRequest,
  CodeupChangeRequestDetail,
  FlowPipelineRunSummary,
  TestHubCase,
  WorkItemDetail,
  WorkItemSummary,
  YunxiaoStatusOption
} from './protocol'

const MAX_PROMPT_CHARS = 16000
const MAX_PROMPT_COMMENTS = 10
const DEFAULT_WEB_BASE_URL = 'https://devops.aliyun.com'

export function stripAnsi(text: string): string {
  if (!text) return ''
  return text
    .replace(/\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g, '')
    .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/\u001b[@-Z\\-_]/g, '')
}

export function isStrictSerialNumber(text: string | null | undefined): boolean {
  if (typeof text !== 'string') return false
  return /^[A-Za-z][A-Za-z0-9]{1,15}-\d{1,6}$/.test(text.trim())
}

export function parseEnvLines(raw: string): Record<string, string> {
  const result: Record<string, string> = {}
  if (!raw || !raw.trim()) return result
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq <= 0) continue
    const key = trimmed.slice(0, eq).trim()
    const val = trimmed.slice(eq + 1).trim()
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      result[key] = val
    }
  }
  return result
}

export function renderPromptTemplate(
  template: string | undefined | null,
  vars: Record<string, string>,
  fallback: string
): string {
  const tpl = typeof template === 'string' ? template.trim() : ''
  if (!tpl) return fallback
  const rendered = tpl.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key: string) => {
    return Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : ''
  })
  const trimmed = rendered.trim()
  if (!trimmed) return fallback
  return trimmed.length <= MAX_PROMPT_CHARS ? trimmed : capPrompt(trimmed, '')
}

function normalizeWebBase(webBaseUrl?: string | null): string {
  const safe = isSafeExternalUrl(webBaseUrl)
  return (safe ?? DEFAULT_WEB_BASE_URL).replace(/\/+$/, '')
}

export function buildWorkitemWebUrl(
  webBaseUrl: string | null | undefined,
  orgId: string | null | undefined,
  workitemId: string | null | undefined
): string | null {
  if (!workitemId?.trim()) return null
  const base = normalizeWebBase(webBaseUrl)
  const enc = encodeURIComponent
  const path = orgId?.trim()
    ? `${base}/projex/organization/${enc(orgId.trim())}/workitem/${enc(workitemId.trim())}`
    : `${base}/projex/workitem/${enc(workitemId.trim())}`
  return isSafeExternalUrl(path)
}

export function buildPipelineRunWebUrl(
  webBaseUrl: string | null | undefined,
  _orgId: string | null | undefined,
  pipelineId: string | null | undefined,
  runId: string | null | undefined
): string | null {
  if (!pipelineId?.trim() || !runId?.trim()) return null
  const base = normalizeWebBase(webBaseUrl)
  const enc = encodeURIComponent
  return isSafeExternalUrl(`${base}/flow/pipelines/${enc(pipelineId.trim())}/${enc(runId.trim())}`)
}

export function buildPrPatchExport(detail: CodeupChangeRequestDetail): string {
  const lines: string[] = [
    `# PR #${detail.localId}: ${detail.title}`,
    `# Branch: ${detail.sourceBranch} -> ${detail.targetBranch}`,
    `# Author: ${detail.authorName}`,
    ''
  ]
  for (const file of detail.diffs) {
    lines.push(`diff --git a/${file.oldPath || file.newPath} b/${file.newPath || file.oldPath}`)
    if (file.diff) lines.push(file.diff)
    lines.push('')
  }
  return lines.join('\n')
}

export function buildDailyWeeklyReportMarkdown(input: {
  days: number
  userName?: string | null
  workitems: readonly WorkItemSummary[]
  pullRequests: readonly CodeupChangeRequest[]
  pipelineRuns: readonly FlowPipelineRunSummary[]
}): string {
  const periodLabel = input.days <= 1 ? '研发日报' : `研发周报（近 ${input.days} 天）`
  const dateStr = new Date().toISOString().slice(0, 10)
  const headerName = input.userName ? ` · ${input.userName}` : ''
  const lines: string[] = [`# ${periodLabel}${headerName}（${dateStr}）`, '']

  lines.push(`## 工作项进展（${input.workitems.length}）`)
  if (input.workitems.length === 0) {
    lines.push('- 暂无近期更新的工作项')
  } else {
    for (const wi of input.workitems.slice(0, 30)) {
      lines.push(`- [${wi.statusName}] \`${wi.serialNumber}\` ${wi.subject}`)
    }
  }
  lines.push('')

  lines.push(`## 代码合并请求（${input.pullRequests.length}）`)
  if (input.pullRequests.length === 0) {
    lines.push('- 暂无近期 PR 记录')
  } else {
    for (const pr of input.pullRequests.slice(0, 30)) {
      lines.push(
        `- [${pr.status}] PR #${pr.localId} ${pr.title} (\`${pr.sourceBranch}\` → \`${pr.targetBranch}\`)`
      )
    }
  }
  lines.push('')

  const failedRuns = input.pipelineRuns.filter((r) => /FAIL|CANCELED|STOPPED/i.test(r.status))
  const successRuns = input.pipelineRuns.filter((r) => /^SUCCESS$/i.test(r.status))
  lines.push(`## 流水线运行（共 ${input.pipelineRuns.length} 次：成功 ${successRuns.length} / 失败 ${failedRuns.length}）`)
  if (failedRuns.length > 0) {
    for (const r of failedRuns.slice(0, 10)) {
      lines.push(`- [需关注 · ${r.status}] ${r.pipelineName || r.pipelineId} #${r.runId}`)
    }
  } else if (input.pipelineRuns.length === 0) {
    lines.push('- 暂无近期流水线运行')
  } else {
    lines.push('- 所有近期构建均已通过')
  }
  lines.push('')

  lines.push('## 下一步计划 / 风险')
  lines.push('- ')
  return lines.join('\n')
}

export type WorkspaceComposerMode = 'create' | 'launch' | 'link'

export type WorkspaceComposerTarget = {
  kind: 'workitem' | 'pr' | 'pipeline'
  id: string
  badge: string
  title: string
  suggestedBranch: string
  initialPrompt: string
  initialMode: WorkspaceComposerMode
  initialWorkspaceId?: string
  linkableWorkitemId?: string
  enrichWorkitemId?: string
  workitemStatusId?: string | null
  workitemAssignedToId?: string | null
  workitemSerial?: string | null
}

function getWorkitemBranchPrefix(
  item: Pick<WorkItemSummary, 'categoryId' | 'workitemTypeName'>
): 'feat' | 'fix' | 'task' {
  const category = (item.categoryId ?? '').trim().toLowerCase()
  const typeName = (item.workitemTypeName ?? '').trim().toLowerCase()
  if (category === 'bug' || /缺陷|bug|故障/.test(typeName)) {
    return 'fix'
  }
  if (category === 'task' || /任务|task|子任务/.test(typeName)) {
    return 'task'
  }
  return 'feat'
}

export function extractSerialNumberFromText(text: string | null | undefined): string | null {
  if (typeof text !== 'string' || !text.trim()) return null
  const match = text.match(
    /(?:^|[\s/_\-([【])([A-Za-z][A-Za-z0-9]{1,15}-\d{1,6})(?=$|[\s/_\-)\]】:,.;])/
  )
  return match ? match[1].toUpperCase() : null
}

export function isDefaultBranchName(branch: string | null | undefined): boolean {
  if (typeof branch !== 'string') return true
  const norm = branch.trim().toLowerCase()
  return !norm || norm === 'main' || norm === 'master' || norm === 'head'
}

export function findInProgressStatus(
  statuses: readonly YunxiaoStatusOption[]
): YunxiaoStatusOption | null {
  return (
    statuses.find((s) => /进行中|开发中|处理中|修复中|in[\s_-]*progress|doing/i.test(s.name)) ?? null
  )
}

export function isTerminalWorkitemStatus(statusName: string): boolean {
  const s = (statusName || '').trim().toLowerCase()
  return /已完成|完成|已关闭|关闭|已解决|已发布|已修复|已取消|已作废|done|closed|resolved|fixed|cancel/.test(
    s
  )
}

export function findDoneStatus(
  statuses: readonly YunxiaoStatusOption[]
): YunxiaoStatusOption | null {
  return (
    statuses.find((s) => /^已完成$/.test(s.name.trim())) ??
    statuses.find((s) => /完成|已解决|已修复|done|resolved|fixed/i.test(s.name)) ??
    statuses.find((s) => /已关闭|关闭|closed/i.test(s.name)) ??
    null
  )
}

export function buildGenerateTestsPrompt(testCase: TestHubCase): string {
  const lines: string[] = [
    `# 为测试用例生成自动化测试：${testCase.serialNumber} ${testCase.subject}`,
    '',
    `- 用例编号：\`${testCase.serialNumber}\``,
    `- 用例库 ID：\`${testCase.testRepoId}\``
  ]
  if (testCase.priority) lines.push(`- 优先级：${testCase.priority}`)
  if (testCase.status) lines.push(`- 状态：${testCase.status}`)
  lines.push('')
  lines.push('请结合当前仓库的测试框架与代码结构，为该测试用例编写可运行的自动化测试（覆盖主流程、边界条件与异常分支），并执行测试确认通过。')
  return lines.join('\n')
}

export function findCompletedStatus(
  statuses: readonly YunxiaoStatusOption[]
): YunxiaoStatusOption | null {
  return (
    statuses.find((s) => /已完成|完成|已解决|已关闭|done|resolved|closed/i.test(s.name)) ??
    statuses.find((s) => /待测试|待验收|testing|verify/i.test(s.name)) ??
    null
  )
}

export function buildPrDraftFromWorkitem(
  item: WorkItemSummary | WorkItemDetail
): { title: string; description: string } {
  const prefix = getWorkitemBranchPrefix(item)
  const title = `${prefix}(${item.serialNumber}): ${item.subject}`.slice(0, 200)
  const lines: string[] = [
    `关联云效工作项：\`${item.serialNumber}\` ${item.subject}`,
    ''
  ]
  if (isDetail(item)) {
    const rawDesc = item.description.trim()
    if (rawDesc) {
      const excerpt = rawDesc.length > 1500 ? `${rawDesc.slice(0, 1500).trimEnd()}\n…` : rawDesc
      lines.push('## 需求背景')
      lines.push(excerpt)
      lines.push('')
    }
  }
  lines.push('## 变更说明')
  lines.push('- ')
  lines.push('')
  lines.push('## 验证方式')
  lines.push('- [ ] 相关单测 / 检查已通过')
  return { title, description: lines.join('\n') }
}

export function buildChangeRequestFixCommentsPrompt(detail: CodeupChangeRequestDetail): string {
  const unresolved = detail.comments.filter((c) => !c.resolved && c.content.trim().length > 0)
  const lines: string[] = [
    `# 修复 PR #${detail.localId} 的未解决评审意见：${detail.title}`,
    '',
    `- 分支：\`${detail.sourceBranch}\` → \`${detail.targetBranch}\``,
    `- 状态：${detail.status}`
  ]
  if (detail.projectName) lines.push(`- 仓库：${detail.projectName}`)
  lines.push('')
  lines.push(`## 未解决评审意见（共 ${unresolved.length} 条）`)
  unresolved.forEach((c, idx) => {
    const loc = c.filePath ? ` (\`${c.filePath}${c.lineNumber ? `:${c.lineNumber}` : ''}\`)` : ''
    lines.push(`${idx + 1}. **${c.authorName}**${loc}：${c.content.trim()}`)
  })
  lines.push('')
  const closing =
    '请在当前工作区逐条处理以上未解决的代码评审意见，修改完成后运行相关测试或检查确认无回归，并按编号汇总每条意见的修改结果。'
  lines.push(closing)
  return capPrompt(lines.join('\n'), closing)
}

export function validateBranchName(name: string): string | null {
  const trimmed = name.trim()
  if (!trimmed) return null
  if (trimmed.length > 120) return '分支名长度不能超过 120 个字符。'
  if (/[\s\x00-\x1F\x7F]/.test(trimmed)) return '分支名不能包含空白或控制字符。'
  if (/\.\.|@\{|[~^:?*[\\]/.test(trimmed)) return '分支名包含非法字符（如 .. @{ ~ ^ : ? * [ \\）。'
  if (/^[-./]/.test(trimmed)) return '分支名不能以 -、. 或 / 开头。'
  if (/[./]$/.test(trimmed) || trimmed.endsWith('.lock')) return '分支名不能以 .、/ 或 .lock 结尾。'
  if (trimmed.includes('//')) return '分支名不能包含连续的 //。'
  return null
}

export function computeDiffStats(diff: string): { additions: number; deletions: number } {
  if (!diff) return { additions: 0, deletions: 0 }
  let additions = 0
  let deletions = 0
  for (const line of diff.split(/\r?\n/)) {
    if (line.startsWith('+') && !line.startsWith('+++')) additions += 1
    else if (line.startsWith('-') && !line.startsWith('---')) deletions += 1
  }
  return { additions, deletions }
}

export function isSafeExternalUrl(url: string | null | undefined): string | null {
  if (typeof url !== 'string') return null
  const trimmed = url.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href
    }
    return null
  } catch {
    return null
  }
}

function isDetail(item: WorkItemSummary | WorkItemDetail): item is WorkItemDetail {
  return 'description' in item && typeof item.description === 'string'
}

function capPrompt(full: string, closing: string): string {
  if (full.length <= MAX_PROMPT_CHARS) return full
  const tail = closing ? `\n\n${closing}` : ''
  const suffix = `\n\n> 内容过长，已截断。${tail}`
  const budget = Math.max(0, MAX_PROMPT_CHARS - suffix.length)
  return `${full.slice(0, budget).trimEnd()}${suffix}`
}

export function suggestBranchName(
  item: Pick<WorkItemSummary, 'serialNumber' | 'categoryId' | 'workitemTypeName'>
): string {
  const prefix = getWorkitemBranchPrefix(item)

  const sanitizedSerial = (item.serialNumber ?? '')
    .trim()
    .replace(/[\s~^:?*[\]\\@{}\x00-\x1F\x7F]+/g, '-')
    .replace(/\.{2,}/g, '-')
    .replace(/\/+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.\-/]+|[.\-/]+$/g, '')

  const slug = sanitizedSerial || 'workitem'
  return `${prefix}/${slug}`.slice(0, 80)
}

export function buildWorkitemPrompt(
  item: WorkItemSummary | WorkItemDetail,
  template?: string
): string {
  const lines: string[] = []
  lines.push(`# ${item.serialNumber} ${item.subject}`)
  lines.push('')

  const meta: string[] = []
  if (item.workitemTypeName) meta.push(`- 类型：${item.workitemTypeName}`)
  else if (item.categoryId) meta.push(`- 类型：${item.categoryId}`)
  if (item.statusName) meta.push(`- 状态：${item.statusName}`)
  if (item.assignedToName) meta.push(`- 负责人：${item.assignedToName}`)
  if (item.sprintName) meta.push(`- 迭代：${item.sprintName}`)
  if (item.versions.length > 0) meta.push(`- 版本：${item.versions.join('、')}`)
  if (item.labels.length > 0) meta.push(`- 标签：${item.labels.map((l) => l.name).join('、')}`)
  if (meta.length > 0) {
    lines.push(...meta)
    lines.push('')
  }

  let descText = ''
  let commentsText = ''
  if (isDetail(item)) {
    descText = item.description.trim()
    if (descText) {
      lines.push('## 描述')
      lines.push(descText)
      lines.push('')
    }

    const validComments = item.comments.filter((c) => c.content.trim().length > 0)
    if (validComments.length > 0) {
      const latest = validComments.slice(-MAX_PROMPT_COMMENTS)
      const commentLines = latest.map((comment) => `- **${comment.authorName}**：${comment.content.trim()}`)
      commentsText = commentLines.join('\n')
      lines.push('## 评论')
      lines.push(...commentLines)
      lines.push('')
    }
  }

  const closing = '请根据以上云效工作项信息完成分析与实现，并在修改后运行相关测试或检查确认结果。'
  lines.push(closing)
  const fallback = capPrompt(lines.join('\n'), closing)
  return renderPromptTemplate(
    template,
    {
      serial: item.serialNumber,
      subject: item.subject,
      status: item.statusName,
      branch: suggestBranchName(item),
      description: descText,
      comments: commentsText
    },
    fallback
  )
}

export function buildChangeRequestReviewPrompt(
  detail: CodeupChangeRequestDetail,
  template?: string
): string {
  const lines: string[] = []
  lines.push(`# Code Review: PR #${detail.localId} ${detail.title}`)
  lines.push('')
  lines.push(`- 分支：\`${detail.sourceBranch}\` → \`${detail.targetBranch}\``)
  lines.push(`- 作者：${detail.authorName}`)
  lines.push(`- 状态：${detail.status}`)
  if (detail.projectName) lines.push(`- 仓库：${detail.projectName}`)
  if (detail.conflictCheckStatus) lines.push(`- 冲突状态：${detail.conflictCheckStatus}`)
  lines.push('')

  const descText = detail.description.trim()
  if (descText) {
    lines.push('## PR 描述')
    lines.push(descText)
    lines.push('')
  }

  const diffChunks: string[] = []
  if (detail.diffs.length > 0) {
    lines.push(`## 变更文件（共 ${detail.diffs.length} 个${detail.diffsTruncated ? '，已截断' : ''}）`)
    for (const file of detail.diffs.slice(0, 20)) {
      const tag = file.newFile
        ? '[新增]'
        : file.deletedFile
          ? '[删除]'
          : file.renamedFile
            ? '[重命名]'
            : '[修改]'
      const header = `### ${tag} ${file.newPath || file.oldPath}`
      lines.push(header)
      diffChunks.push(header)
      if (file.diff.trim()) {
        const snippet = `\`\`\`diff\n${file.diff.slice(0, 1500)}\n\`\`\``
        lines.push('```diff')
        lines.push(file.diff.slice(0, 1500))
        lines.push('```')
        diffChunks.push(snippet)
      }
      lines.push('')
    }
  }

  const validComments = detail.comments.filter((c) => c.content.trim().length > 0)
  const commentLines = validComments.slice(-MAX_PROMPT_COMMENTS).map((c) => {
    const loc = c.filePath ? ` (${c.filePath}${c.lineNumber ? `:${c.lineNumber}` : ''})` : ''
    return `- **${c.authorName}**${loc}：${c.content.trim()}`
  })
  if (commentLines.length > 0) {
    lines.push('## 已有评审评论')
    lines.push(...commentLines)
    lines.push('')
  }

  const closing =
    '请对以上云效合并请求进行代码评审：重点检查逻辑缺陷、边界条件、安全与性能隐患、测试覆盖和可维护性，并按优先级给出具体的修改建议。'
  lines.push(closing)
  const fallback = capPrompt(lines.join('\n'), closing)
  return renderPromptTemplate(
    template,
    {
      prId: detail.localId,
      prTitle: detail.title,
      branch: `${detail.sourceBranch} -> ${detail.targetBranch}`,
      status: detail.status,
      description: descText,
      diff: diffChunks.join('\n'),
      comments: commentLines.join('\n')
    },
    fallback
  )
}

export function buildPipelineDebugPrompt(input: {
  pipelineName: string
  runId: string
  stageName: string
  jobName: string
  branch?: string | null
  log: string
  template?: string
}): string {
  const lines: string[] = []
  lines.push(`# 排查云效流水线失败：${input.pipelineName} (#${input.runId})`)
  lines.push('')
  lines.push(`- 阶段：${input.stageName}`)
  lines.push(`- 任务：${input.jobName}`)
  if (input.branch) lines.push(`- 分支：\`${input.branch}\``)
  lines.push('')

  const cleanedLog = stripAnsi(input.log).trim()
  const tail = cleanedLog.length > 12000 ? cleanedLog.slice(-12000) : cleanedLog
  if (tail) {
    lines.push('## 失败日志（尾部）')
    lines.push('```text')
    lines.push(tail)
    lines.push('```')
    lines.push('')
  }

  const closing =
    '请分析以上云效流水线失败日志，定位根因，检查当前工作区中的相关代码并给出修复方案（如需修改代码，请同时运行对应测试验证）。'
  lines.push(closing)
  const fallback = capPrompt(lines.join('\n'), closing)
  return renderPromptTemplate(
    input.template,
    {
      pipelineName: input.pipelineName,
      runId: input.runId,
      stageName: input.stageName,
      jobName: input.jobName,
      branch: input.branch ?? '',
      log: tail
    },
    fallback
  )
}
