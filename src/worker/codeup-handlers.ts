// Codeup (Repositories, PR/MR lifecycle, inline comments, Git preflight, PR draft) handlers.
import {
  isLocalHost,
  matchCodeupRepository,
  readGitBranchDiffSummary,
  readGitPreflight
} from '../git-remote'
import type {
  CodeupGitPreflight,
  CodeupMergeType,
  CodeupRoleFilter,
  CodeupStateFilter
} from '../protocol'
import { toYunxiaoError } from '../yunxiao-client'
import { notConfiguredResult, type WorkerContext } from './context'

export function registerCodeupHandlers(ctx: WorkerContext): void {
  const { orca } = ctx

  const resolveWorkspacePath = async (workspaceId?: string | null) => {
    if (workspaceId && orca.host.has('workspace.list')) {
      const wsRes = await orca.host.call('workspace.list').catch(() => null)
      const ws = wsRes?.workspaces.find((w) => w.id === workspaceId)
      if (ws) return { path: ws.path, hostId: ws.hostId ?? null, branch: ws.branch ?? null }
    }
    const focused = await ctx.readFocusedWorkspaceMeta()
    return { path: focused.workspacePath, hostId: focused.hostId, branch: focused.branch }
  }

  orca.panels.handle('codeup.listRepos', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    try {
      const { codeupClient } = ctx.getClients(creds.apiBaseUrl)
      const [repos, focused] = await Promise.all([
        codeupClient.listRepositories(
          creds.organizationId,
          creds.token,
          { search: input?.search },
          signal
        ),
        ctx.readFocusedWorkspaceMeta()
      ])
      const matched = matchCodeupRepository(repos, focused)
      return {
        ok: true,
        data: {
          repos,
          matchedRepoId: matched?.id ?? null,
          focusedBranch: focused.branch
        }
      }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`加载 Codeup 代码库失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('codeup.listBranches', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const repoId = typeof input?.repoId === 'string' ? input.repoId.trim() : ''
    if (!repoId) {
      return { ok: false, error: { code: 'invalid_input', message: '请选择代码库。', retryable: false } }
    }
    try {
      const { codeupClient } = ctx.getClients(creds.apiBaseUrl)
      const branches = await codeupClient.listBranches(
        creds.organizationId,
        creds.token,
        repoId,
        signal,
        input?.search
      )
      return { ok: true, data: { branches } }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`加载分支失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('codeup.listChangeRequests', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    try {
      const role: CodeupRoleFilter =
        input?.role === 'authored' || input?.role === 'reviewing' ? input.role : 'all'
      const state: CodeupStateFilter =
        input?.state === 'opened' || input?.state === 'merged' || input?.state === 'closed'
          ? input.state
          : 'all'
      let userId: string | null = null
      if (role !== 'all') {
        userId = (await ctx.ensureCurrentUser(creds.token, creds.apiBaseUrl, signal)).id
      }
      const perPage = input?.perPage ? Math.min(100, Math.max(5, Math.round(input.perPage))) : creds.pageSize
      const { codeupClient } = ctx.getClients(creds.apiBaseUrl)
      const data = await codeupClient.listChangeRequests(creds.organizationId, creds.token, {
        repoId: typeof input?.repoId === 'string' ? input.repoId : null,
        state,
        role,
        userId,
        search: typeof input?.search === 'string' ? input.search : '',
        page:
          typeof input?.page === 'number' && Number.isFinite(input.page)
            ? Math.max(1, Math.round(input.page))
            : 1,
        perPage,
        signal
      })
      return { ok: true, data }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`加载合并请求列表失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('codeup.getChangeRequestDetail', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const repoId = typeof input?.repoId === 'string' ? input.repoId.trim() : ''
    const localId = typeof input?.localId === 'string' ? input.localId.trim() : ''
    if (!repoId || !localId) {
      return {
        ok: false,
        error: { code: 'invalid_input', message: '缺少仓库 ID 或 PR 编号。', retryable: false }
      }
    }
    try {
      const { codeupClient } = ctx.getClients(creds.apiBaseUrl)
      const detail = await codeupClient.getChangeRequestDetail(
        creds.organizationId,
        creds.token,
        repoId,
        localId,
        signal
      )
      return { ok: true, data: detail }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`获取合并请求详情失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('codeup.createChangeRequest', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const repoId = typeof input?.repoId === 'string' ? input.repoId.trim() : ''
    const title = typeof input?.title === 'string' ? input.title.trim() : ''
    const sourceBranch = typeof input?.sourceBranch === 'string' ? input.sourceBranch.trim() : ''
    const targetBranch = typeof input?.targetBranch === 'string' ? input.targetBranch.trim() : ''
    if (!repoId || !title || !sourceBranch || !targetBranch) {
      return {
        ok: false,
        error: { code: 'invalid_input', message: '请填写代码库、标题、源分支与目标分支。', retryable: false }
      }
    }
    if (sourceBranch === targetBranch) {
      return {
        ok: false,
        error: { code: 'invalid_input', message: '源分支与目标分支不能相同。', retryable: false }
      }
    }
    try {
      const { codeupClient } = ctx.getClients(creds.apiBaseUrl)
      const created = await codeupClient.createChangeRequest(creds.organizationId, creds.token, {
        repoId,
        title,
        sourceBranch,
        targetBranch,
        description: input.description,
        reviewerUserIds: input.reviewerUserIds,
        signal
      })
      orca.log(`已创建合并请求 #${created.localId}`)
      return { ok: true, data: created }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`创建合并请求失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('codeup.createChangeRequestComment', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const repoId = typeof input?.repoId === 'string' ? input.repoId.trim() : ''
    const localId = typeof input?.localId === 'string' ? input.localId.trim() : ''
    const content = typeof input?.content === 'string' ? input.content.trim() : ''
    const patchSetBizId = typeof input?.patchSetBizId === 'string' ? input.patchSetBizId.trim() : ''
    if (!repoId || !localId || !content || !patchSetBizId) {
      return {
        ok: false,
        error: { code: 'invalid_input', message: '缺少评论内容或版本补丁 ID。', retryable: false }
      }
    }
    try {
      const { codeupClient } = ctx.getClients(creds.apiBaseUrl)
      const res = await codeupClient.createChangeRequestComment(creds.organizationId, creds.token, {
        repoId,
        localId,
        content,
        patchSetBizId,
        signal
      })
      return { ok: true, data: res }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`发表 PR 评论失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('codeup.createInlineComment', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    if (
      !input?.repoId?.trim() ||
      !input?.localId?.trim() ||
      !input?.content?.trim() ||
      !input?.patchSetBizId?.trim() ||
      !input?.filePath?.trim()
    ) {
      return {
        ok: false,
        error: { code: 'invalid_input', message: '缺少行内评论必填参数。', retryable: false }
      }
    }
    try {
      const { codeupClient } = ctx.getClients(creds.apiBaseUrl)
      const res = await codeupClient.createInlineComment(creds.organizationId, creds.token, {
        repoId: input.repoId.trim(),
        localId: input.localId.trim(),
        content: input.content.trim(),
        patchSetBizId: input.patchSetBizId.trim(),
        fromPatchSetBizId: input.fromPatchSetBizId?.trim() || input.patchSetBizId.trim(),
        toPatchSetBizId: input.toPatchSetBizId?.trim() || input.patchSetBizId.trim(),
        filePath: input.filePath.trim(),
        lineNumber: Number.isFinite(input.lineNumber) ? input.lineNumber : 1,
        ...(typeof input.endLineNumber === 'number' && Number.isFinite(input.endLineNumber)
          ? { endLineNumber: input.endLineNumber }
          : {}),
        signal
      })
      return { ok: true, data: res }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`发表行内评论失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('codeup.resolveChangeRequestComment', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    if (!input?.repoId?.trim() || !input?.localId?.trim() || !input?.commentBizId?.trim()) {
      return {
        ok: false,
        error: { code: 'invalid_input', message: '缺少评论标识。', retryable: false }
      }
    }
    try {
      const { codeupClient } = ctx.getClients(creds.apiBaseUrl)
      const res = await codeupClient.updateCommentResolution(creds.organizationId, creds.token, {
        repoId: input.repoId.trim(),
        localId: input.localId.trim(),
        commentBizId: input.commentBizId.trim(),
        resolved: Boolean(input.resolved),
        content: input.content,
        signal
      })
      return { ok: true, data: res }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`更新评论状态失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('codeup.closeChangeRequest', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    if (!input?.repoId?.trim() || !input?.localId?.trim()) {
      return { ok: false, error: { code: 'invalid_input', message: '缺少仓库 ID 或 PR 编号。', retryable: false } }
    }
    try {
      const { codeupClient } = ctx.getClients(creds.apiBaseUrl)
      const res = await codeupClient.closeChangeRequest(
        creds.organizationId,
        creds.token,
        input.repoId.trim(),
        input.localId.trim(),
        signal
      )
      return { ok: true, data: res }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`关闭 PR 失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('codeup.reopenChangeRequest', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    if (!input?.repoId?.trim() || !input?.localId?.trim()) {
      return { ok: false, error: { code: 'invalid_input', message: '缺少仓库 ID 或 PR 编号。', retryable: false } }
    }
    try {
      const { codeupClient } = ctx.getClients(creds.apiBaseUrl)
      const res = await codeupClient.reopenChangeRequest(
        creds.organizationId,
        creds.token,
        input.repoId.trim(),
        input.localId.trim(),
        signal
      )
      return { ok: true, data: res }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`重新打开 PR 失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('codeup.reviewChangeRequest', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const repoId = typeof input?.repoId === 'string' ? input.repoId.trim() : ''
    const localId = typeof input?.localId === 'string' ? input.localId.trim() : ''
    const opinion = input?.opinion === 'NOT_PASS' ? 'NOT_PASS' : 'PASS'
    if (!repoId || !localId) {
      return { ok: false, error: { code: 'invalid_input', message: '缺少仓库 ID 或 PR 编号。', retryable: false } }
    }
    try {
      const { codeupClient } = ctx.getClients(creds.apiBaseUrl)
      const res = await codeupClient.reviewChangeRequest(creds.organizationId, creds.token, {
        repoId,
        localId,
        opinion,
        comment: input.comment,
        signal
      })
      orca.log(`已提交 PR #${localId} 评审意见（${opinion}）`)
      return { ok: true, data: res }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`提交 PR 评审失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('codeup.mergeChangeRequest', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const repoId = typeof input?.repoId === 'string' ? input.repoId.trim() : ''
    const localId = typeof input?.localId === 'string' ? input.localId.trim() : ''
    const mergeType: CodeupMergeType =
      input?.mergeType === 'squash' ||
      input?.mergeType === 'rebase' ||
      input?.mergeType === 'ff-only'
        ? input.mergeType
        : 'no-fast-forward'
    if (!repoId || !localId) {
      return { ok: false, error: { code: 'invalid_input', message: '缺少仓库 ID 或 PR 编号。', retryable: false } }
    }
    try {
      const { codeupClient } = ctx.getClients(creds.apiBaseUrl)
      const merged = await codeupClient.mergeChangeRequest(creds.organizationId, creds.token, {
        repoId,
        localId,
        mergeType,
        mergeMessage: input.mergeMessage,
        removeSourceBranch: input.removeSourceBranch,
        signal
      })
      orca.log(`已合并 PR #${localId}`)
      return { ok: true, data: merged }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`合并 PR 失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('codeup.getGitPreflight', async (input): Promise<CodeupGitPreflight> => {
    const ws = await resolveWorkspacePath(input?.workspaceId)
    if (!ws.path || !isLocalHost(ws.hostId)) {
      return {
        isLocal: false,
        branch: ws.branch,
        dirty: false,
        dirtyFiles: 0,
        hasUpstream: false,
        unpushedCount: 0,
        behindTargetCount: null,
        warnings: [],
        error: null
      }
    }
    return readGitPreflight(ws.path, input?.targetBranch)
  })

  orca.panels.handle('codeup.generatePrDraft', async (input) => {
    const ws = await resolveWorkspacePath(input?.workspaceId)
    if (!ws.path || !isLocalHost(ws.hostId)) {
      return {
        ok: false,
        error: {
          code: 'invalid_input',
          message: '当前工作区不是本地 Git 目录，暂不支持读取本地 Commit/Diff 摘要。',
          retryable: false
        }
      }
    }
    const { commits, diffStat } = await readGitBranchDiffSummary(ws.path, input?.targetBranch)
    const firstCommit = commits[0]?.replace(/^[0-9a-f]+\s+/i, '').trim() ?? ''
    const title = input?.workitemSerial
      ? `${input.workitemSerial}: ${input.workitemSubject || firstCommit || ws.branch || '功能变更'}`
      : firstCommit || (ws.branch ? `变更：${ws.branch}` : '功能变更')

    const lines: string[] = []
    if (input?.workitemSerial) {
      lines.push(`关联工作项：\`${input.workitemSerial}\` ${input.workitemSubject ?? ''}`.trim())
      lines.push('')
    }
    if (input?.workitemDescription?.trim()) {
      lines.push('## 需求背景')
      lines.push(input.workitemDescription.trim().slice(0, 1000))
      lines.push('')
    }
    lines.push('## 提交摘要')
    if (commits.length > 0) {
      for (const c of commits.slice(0, 15)) lines.push(`- ${c}`)
    } else {
      lines.push('- （未检测到相对目标分支的新提交）')
    }
    lines.push('')
    if (diffStat) {
      lines.push('## 变更统计')
      lines.push('```text')
      lines.push(diffStat.slice(0, 1500))
      lines.push('```')
      lines.push('')
    }
    lines.push('## 自测清单')
    lines.push('- [ ] 相关单测 / 类型检查已通过')
    lines.push('- [ ] 已检查边界条件与异常处理')

    return {
      ok: true,
      data: {
        title: title.slice(0, 200),
        description: lines.join('\n'),
        commits,
        diffStat
      }
    }
  })

  orca.panels.handle('codeup.listCommits', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const repoId = typeof input?.repoId === 'string' ? input.repoId.trim() : ''
    if (!repoId) {
      return { ok: false, error: { code: 'invalid_input', message: '请选择代码库。', retryable: false } }
    }
    try {
      const { codeupClient } = ctx.getClients(creds.apiBaseUrl)
      const items = await codeupClient.listCommits(creds.organizationId, creds.token, repoId, {
        refName: input.refName,
        search: input.search,
        page: input.page,
        perPage: input.perPage,
        signal
      })
      return { ok: true, data: { items } }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`加载提交历史失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('codeup.listProtectedBranches', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const repoId = typeof input?.repoId === 'string' ? input.repoId.trim() : ''
    if (!repoId) {
      return { ok: false, error: { code: 'invalid_input', message: '请选择代码库。', retryable: false } }
    }
    try {
      const { codeupClient } = ctx.getClients(creds.apiBaseUrl)
      const items = await codeupClient.listProtectedBranches(
        creds.organizationId,
        creds.token,
        repoId,
        signal
      )
      return { ok: true, data: { items } }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`加载保护分支规则失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })
}
