// Pure helpers for Git branch naming and agent prompt generation from Yunxiao workitems, PRs, and pipelines.
// No runtime imports from 'orca' or 'node:*'.

import type {
  CodeupChangeRequestDetail,
  WorkItemDetail,
  WorkItemSummary
} from './protocol'

const MAX_PROMPT_CHARS = 16000
const MAX_PROMPT_COMMENTS = 10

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
  const suffix = `\n\n> 内容过长，已截断。\n\n${closing}`
  const budget = Math.max(0, MAX_PROMPT_CHARS - suffix.length)
  return `${full.slice(0, budget).trimEnd()}${suffix}`
}

export function suggestBranchName(
  item: Pick<WorkItemSummary, 'serialNumber' | 'categoryId' | 'workitemTypeName'>
): string {
  const category = (item.categoryId ?? '').trim().toLowerCase()
  const typeName = (item.workitemTypeName ?? '').trim().toLowerCase()

  let prefix = 'feat'
  if (category === 'bug' || /缺陷|bug|故障/.test(typeName)) {
    prefix = 'fix'
  } else if (category === 'task' || /任务|task|子任务/.test(typeName)) {
    prefix = 'task'
  }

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

export function buildWorkitemPrompt(item: WorkItemSummary | WorkItemDetail): string {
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

  if (isDetail(item)) {
    const desc = item.description.trim()
    if (desc) {
      lines.push('## 描述')
      lines.push(desc)
      lines.push('')
    }

    const validComments = item.comments.filter((c) => c.content.trim().length > 0)
    if (validComments.length > 0) {
      const latest = validComments.slice(-MAX_PROMPT_COMMENTS)
      lines.push('## 评论')
      for (const comment of latest) {
        lines.push(`- **${comment.authorName}**：${comment.content.trim()}`)
      }
      lines.push('')
    }
  }

  const closing = '请根据以上云效工作项信息完成分析与实现，并在修改后运行相关测试或检查确认结果。'
  lines.push(closing)
  return capPrompt(lines.join('\n'), closing)
}

export function buildChangeRequestReviewPrompt(detail: CodeupChangeRequestDetail): string {
  const lines: string[] = []
  lines.push(`# Code Review: PR #${detail.localId} ${detail.title}`)
  lines.push('')
  lines.push(`- 分支：\`${detail.sourceBranch}\` → \`${detail.targetBranch}\``)
  lines.push(`- 作者：${detail.authorName}`)
  lines.push(`- 状态：${detail.status}`)
  if (detail.projectName) lines.push(`- 仓库：${detail.projectName}`)
  if (detail.conflictCheckStatus) lines.push(`- 冲突状态：${detail.conflictCheckStatus}`)
  lines.push('')

  if (detail.description.trim()) {
    lines.push('## PR 描述')
    lines.push(detail.description.trim())
    lines.push('')
  }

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
      lines.push(`### ${tag} ${file.newPath || file.oldPath}`)
      if (file.diff.trim()) {
        lines.push('```diff')
        lines.push(file.diff.slice(0, 1500))
        lines.push('```')
      }
      lines.push('')
    }
  }

  const validComments = detail.comments.filter((c) => c.content.trim().length > 0)
  if (validComments.length > 0) {
    lines.push('## 已有评审评论')
    for (const c of validComments.slice(-MAX_PROMPT_COMMENTS)) {
      const loc = c.filePath ? ` (${c.filePath}${c.lineNumber ? `:${c.lineNumber}` : ''})` : ''
      lines.push(`- **${c.authorName}**${loc}：${c.content.trim()}`)
    }
    lines.push('')
  }

  const closing =
    '请对以上云效合并请求进行代码评审：重点检查逻辑缺陷、边界条件、安全与性能隐患、测试覆盖和可维护性，并按优先级给出具体的修改建议。'
  lines.push(closing)
  return capPrompt(lines.join('\n'), closing)
}

export function buildPipelineDebugPrompt(input: {
  pipelineName: string
  runId: string
  stageName: string
  jobName: string
  branch?: string | null
  log: string
}): string {
  const lines: string[] = []
  lines.push(`# 排查云效流水线失败：${input.pipelineName} (#${input.runId})`)
  lines.push('')
  lines.push(`- 阶段：${input.stageName}`)
  lines.push(`- 任务：${input.jobName}`)
  if (input.branch) lines.push(`- 分支：\`${input.branch}\``)
  lines.push('')

  const trimmedLog = input.log.trim()
  if (trimmedLog) {
    // Keep the tail of the log where failure tracebacks live.
    const tail = trimmedLog.length > 12000 ? trimmedLog.slice(-12000) : trimmedLog
    lines.push('## 失败日志（尾部）')
    lines.push('```text')
    lines.push(tail)
    lines.push('```')
    lines.push('')
  }

  const closing =
    '请分析以上云效流水线失败日志，定位根因，检查当前工作区中的相关代码并给出修复方案（如需修改代码，请同时运行对应测试验证）。'
  lines.push(closing)
  return capPrompt(lines.join('\n'), closing)
}
