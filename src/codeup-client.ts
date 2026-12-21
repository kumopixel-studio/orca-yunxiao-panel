// Pure Yunxiao Codeup OpenAPI (Central Edition) client. No imports from 'orca' or 'node:*'.

import type {
  CodeupBranch,
  CodeupChangeRequest,
  CodeupChangeRequestComment,
  CodeupChangeRequestDetail,
  CodeupDiffFile,
  CodeupMergeType,
  CodeupRepo,
  CodeupReviewer,
  CodeupRoleFilter,
  CodeupStateFilter,
  PaginationMeta
} from './protocol'
import {
  asRecord,
  asString,
  buildQueryString,
  computePaginationMeta,
  createYunxiaoTransport,
  extractArray,
  parseIntHeader,
  parseTimestamp,
  sanitizeText,
  YunxiaoApiError,
  type YunxiaoClientOptions
} from './yunxiao-client'

const enc = encodeURIComponent

const MAX_DIFF_FILES = 40
const MAX_DIFF_PER_FILE_CHARS = 6000
const MAX_DIFF_TOTAL_CHARS = 40000

function normalizeRepo(raw: unknown): CodeupRepo | null {
  const obj = asRecord(raw)
  if (!obj) return null
  const id = asString(obj.id)
  if (!id) return null
  const name = asString(obj.name) ?? id
  const path = asString(obj.path) ?? name
  const pathWithNamespace = asString(obj.pathWithNamespace) ?? path
  const nameWithNamespace = asString(obj.nameWithNamespace) ?? name
  const webUrl = asString(obj.webUrl)
  const archived = obj.archived === true
  return { id, name, path, pathWithNamespace, nameWithNamespace, webUrl, archived }
}

function normalizeBranch(raw: unknown): CodeupBranch | null {
  const obj = asRecord(raw)
  if (!obj) return null
  const name = asString(obj.name)
  if (!name) return null
  return {
    name,
    defaultBranch: obj.defaultBranch === true,
    protectedBranch: obj.protected === true
  }
}

function normalizeReviewer(raw: unknown): CodeupReviewer | null {
  const obj = asRecord(raw)
  if (!obj) return null
  const userId = asString(obj.userId) ?? asString(obj.id) ?? ''
  const name = asString(obj.name) ?? asString(obj.username) ?? userId
  if (!name) return null
  return {
    userId: userId || name,
    name,
    hasReviewed: obj.hasReviewed === true,
    reviewOpinionStatus: asString(obj.reviewOpinionStatus)
  }
}

function normalizeChangeRequest(raw: unknown): CodeupChangeRequest | null {
  const obj = asRecord(raw)
  if (!obj) return null
  const localId = asString(obj.localId)
  if (!localId) return null
  const projectId =
    asString(obj.projectId) ?? asString(obj.targetProjectId) ?? asString(obj.sourceProjectId) ?? ''
  const authorObj = asRecord(obj.author)
  const authorId = authorObj ? (asString(authorObj.userId) ?? asString(authorObj.id)) : null
  const authorName =
    (authorObj && (asString(authorObj.name) ?? asString(authorObj.username))) ?? '未知用户'

  const reviewersRaw = Array.isArray(obj.reviewers) ? obj.reviewers : []
  const reviewers = reviewersRaw
    .map(normalizeReviewer)
    .filter((r): r is CodeupReviewer => r !== null)

  const ahead = typeof obj.ahead === 'number' && Number.isFinite(obj.ahead) ? obj.ahead : null
  const behind = typeof obj.behind === 'number' && Number.isFinite(obj.behind) ? obj.behind : null
  const totalCommentCount =
    typeof obj.totalCommentCount === 'number' && Number.isFinite(obj.totalCommentCount)
      ? obj.totalCommentCount
      : 0
  const unResolvedCommentCount =
    typeof obj.unResolvedCommentCount === 'number' && Number.isFinite(obj.unResolvedCommentCount)
      ? obj.unResolvedCommentCount
      : 0

  return {
    localId,
    projectId,
    projectName:
      asString(obj.targetProjectNameWithNamespace) ??
      asString(obj.targetProjectPathWithNamespace) ??
      null,
    title: asString(obj.title) ?? '(无标题)',
    description: asString(obj.description) ?? '',
    sourceBranch: asString(obj.sourceBranch) ?? '',
    targetBranch: asString(obj.targetBranch) ?? '',
    status: asString(obj.status) ?? 'UNKNOWN',
    authorName,
    authorId,
    reviewers,
    conflictCheckStatus: asString(obj.conflictCheckStatus),
    allRequirementsPass: typeof obj.allRequirementsPass === 'boolean' ? obj.allRequirementsPass : null,
    ahead,
    behind,
    totalCommentCount,
    unResolvedCommentCount,
    createTime: parseTimestamp(obj.createTime),
    updateTime: parseTimestamp(obj.updateTime),
    webUrl: asString(obj.detailUrl) ?? asString(obj.webUrl)
  }
}

function normalizeCrComment(raw: unknown, fallbackIdx: number): CodeupChangeRequestComment | null {
  const obj = asRecord(raw)
  if (!obj || obj.is_deleted === true) return null
  const id = asString(obj.comment_biz_id) ?? asString(obj.id) ?? `mr-comment-${fallbackIdx}`
  const authorObj = asRecord(obj.author)
  const authorName =
    (authorObj && (asString(authorObj.name) ?? asString(authorObj.username))) ?? '未知用户'
  const rawType = asString(obj.comment_type) ?? 'GLOBAL_COMMENT'
  const commentType = rawType === 'INLINE_COMMENT' ? 'INLINE_COMMENT' : 'GLOBAL_COMMENT'
  const locObj = asRecord(obj.location)
  const filePath =
    asString(obj.filePath) ??
    asString(obj.file_path) ??
    (locObj ? asString(locObj.located_file_path) : null)
  const rawLine = obj.line_number ?? locObj?.located_line_number
  const lineNumber = typeof rawLine === 'number' && Number.isFinite(rawLine) ? rawLine : null

  return {
    id,
    authorName,
    content: asString(obj.content) ?? '',
    commentType,
    filePath,
    lineNumber,
    resolved: obj.resolved === true,
    createdAt: parseTimestamp(obj.comment_time ?? obj.createTime)
  }
}

function normalizeDiffs(body: unknown): { diffs: CodeupDiffFile[]; diffsTruncated: boolean } {
  const obj = asRecord(body)
  const rawDiffs = obj && Array.isArray(obj.diffs) ? obj.diffs : extractArray(body)
  const diffs: CodeupDiffFile[] = []
  let diffsTruncated = rawDiffs.length > MAX_DIFF_FILES
  let totalChars = 0

  for (const entry of rawDiffs.slice(0, MAX_DIFF_FILES)) {
    const d = asRecord(entry)
    if (!d) continue
    const oldPath = asString(d.oldPath) ?? asString(d.old_path) ?? ''
    const newPath = asString(d.newPath) ?? asString(d.new_path) ?? oldPath
    const rawPatch = asString(d.diff) ?? ''

    let patch = rawPatch
    let fileTruncated = false
    const remainingBudget = Math.max(0, MAX_DIFF_TOTAL_CHARS - totalChars)
    const fileLimit = Math.min(MAX_DIFF_PER_FILE_CHARS, remainingBudget)

    if (patch.length > fileLimit) {
      patch =
        fileLimit > 40
          ? `${patch.slice(0, fileLimit - 24)}\n... (Diff 过长已截断)`
          : '(Diff 过长已省略)'
      fileTruncated = true
      diffsTruncated = true
    }
    totalChars += patch.length

    diffs.push({
      oldPath,
      newPath,
      newFile: d.newFile === true || d.new_file === true,
      deletedFile: d.deletedFile === true || d.deleted_file === true,
      renamedFile: d.renamedFile === true || d.renamed_file === true,
      diff: patch,
      truncated: fileTruncated
    })
  }

  return { diffs, diffsTruncated }
}

function mapCodeupForbidden(err: unknown, actionHint: string): never {
  if (err instanceof YunxiaoApiError && err.code === 'forbidden') {
    throw new YunxiaoApiError(
      'forbidden',
      `无权限${actionHint}，请确认个人访问令牌已授予「代码管理（Codeup）」对应权限`,
      { status: 403, retryable: false }
    )
  }
  throw err
}

export function createCodeupClient(options: YunxiaoClientOptions = {}) {
  const { requestJson } = createYunxiaoTransport(options)

  return {
    async listRepositories(
      orgId: string,
      token: string,
      params: { search?: string } = {},
      signal?: AbortSignal
    ): Promise<CodeupRepo[]> {
      const repos: CodeupRepo[] = []
      const seen = new Set<string>()
      const maxPages = params.search?.trim() ? 2 : 5
      const perPage = 100

      try {
        for (let page = 1; page <= maxPages; page += 1) {
          const qs = buildQueryString({
            page,
            perPage,
            orderBy: 'last_activity_at',
            sort: 'desc',
            search: params.search?.trim() || undefined,
            archived: false
          })
          const { body, headers } = await requestJson(
            `/oapi/v1/codeup/organizations/${enc(orgId)}/repositories${qs}`,
            { method: 'GET', token, signal }
          )
          const rawList = extractArray(body)
          for (const entry of rawList) {
            const repo = normalizeRepo(entry)
            if (repo && !seen.has(repo.id)) {
              seen.add(repo.id)
              repos.push(repo)
            }
          }
          const total = parseIntHeader(headers, 'x-total')
          const totalPages = parseIntHeader(headers, 'x-total-pages')
          const nextPage = parseIntHeader(headers, 'x-next-page')
          if (rawList.length === 0 || rawList.length < perPage) break
          if (totalPages !== null && page >= totalPages) break
          if (total !== null && page * perPage >= total) break
          if (nextPage !== null && nextPage <= page) break
        }
        return repos
      } catch (err) {
        mapCodeupForbidden(err, '查看代码库列表（需要代码库只读权限）')
      }
    },

    async listBranches(
      orgId: string,
      token: string,
      repoId: string,
      signal?: AbortSignal
    ): Promise<CodeupBranch[]> {
      try {
        const qs = buildQueryString({ page: 1, perPage: 100, sort: 'updated_desc' })
        const { body } = await requestJson(
          `/oapi/v1/codeup/organizations/${enc(orgId)}/repositories/${enc(repoId)}/branches${qs}`,
          { method: 'GET', token, signal }
        )
        const branches = extractArray(body)
          .map(normalizeBranch)
          .filter((b): b is CodeupBranch => b !== null)
        branches.sort((a, b) => Number(b.defaultBranch) - Number(a.defaultBranch))
        return branches
      } catch (err) {
        mapCodeupForbidden(err, '查看分支列表（需要代码库分支只读权限）')
      }
    },

    async listChangeRequests(
      orgId: string,
      token: string,
      params: {
        repoId?: string | null
        state: CodeupStateFilter
        role: CodeupRoleFilter
        userId?: string | null
        search: string
        page: number
        perPage: number
        signal?: AbortSignal
      }
    ): Promise<{ items: CodeupChangeRequest[]; pagination: PaginationMeta }> {
      const page = Math.max(1, Math.round(params.page || 1))
      const perPage = Math.min(100, Math.max(1, Math.round(params.perPage || 20)))

      const qs = buildQueryString({
        page,
        perPage,
        projectIds: params.repoId?.trim() || undefined,
        state: params.state !== 'all' ? params.state : undefined,
        authorIds: params.role === 'authored' && params.userId ? params.userId : undefined,
        reviewerIds: params.role === 'reviewing' && params.userId ? params.userId : undefined,
        search: params.search.trim() || undefined,
        orderBy: 'updated_at',
        sort: 'desc'
      })

      try {
        const { body, headers } = await requestJson(
          `/oapi/v1/codeup/organizations/${enc(orgId)}/changeRequests${qs}`,
          { method: 'GET', token, signal: params.signal }
        )
        const rawList = extractArray(body)
        const items = rawList
          .map(normalizeChangeRequest)
          .filter((mr): mr is CodeupChangeRequest => mr !== null)
        const pagination = computePaginationMeta({
          requestedPage: page,
          requestedPerPage: perPage,
          itemCount: rawList.length,
          headers
        })
        return { items, pagination }
      } catch (err) {
        mapCodeupForbidden(err, '查看合并请求列表（需要合并请求只读权限）')
      }
    },

    async getChangeRequestDetail(
      orgId: string,
      token: string,
      repoId: string,
      localId: string,
      signal?: AbortSignal
    ): Promise<CodeupChangeRequestDetail> {
      const basePath = `/oapi/v1/codeup/organizations/${enc(orgId)}/repositories/${enc(repoId)}/changeRequests/${enc(localId)}`

      const detailPromise = requestJson(basePath, { method: 'GET', token, signal }).catch((err) =>
        mapCodeupForbidden(err, '查看合并请求详情')
      )

      const patchSetsPromise = requestJson(`${basePath}/diffs/patches`, {
        method: 'GET',
        token,
        signal
      })
        .then(({ body }) => {
          const list = extractArray(body)
          let latestId: string | null = null
          let maxVer = -1
          for (const entry of list) {
            const p = asRecord(entry)
            if (!p) continue
            const bizId = asString(p.patchSetBizId)
            if (!bizId) continue
            const ver = typeof p.versionNo === 'number' && Number.isFinite(p.versionNo) ? p.versionNo : 0
            if (ver >= maxVer) {
              maxVer = ver
              latestId = bizId
            }
          }
          return latestId
        })
        .catch(() => null)

      const commentsPromise = (async (): Promise<{
        comments: CodeupChangeRequestComment[]
        commentsError: string | null
      }> => {
        try {
          const [globalRes, inlineRes] = await Promise.all([
            requestJson(`${basePath}/comments/list`, {
              method: 'POST',
              token,
              body: { patchSetBizIds: [], commentType: 'GLOBAL_COMMENT', state: 'OPENED', resolved: false },
              signal
            }),
            requestJson(`${basePath}/comments/list`, {
              method: 'POST',
              token,
              body: { patchSetBizIds: [], commentType: 'INLINE_COMMENT', state: 'OPENED', resolved: false },
              signal
            })
          ])
          const seen = new Set<string>()
          const merged: CodeupChangeRequestComment[] = []
          const rawCombined = [...extractArray(globalRes.body), ...extractArray(inlineRes.body)]
          rawCombined.forEach((raw, idx) => {
            const c = normalizeCrComment(raw, idx + 1)
            if (c && !seen.has(c.id)) {
              seen.add(c.id)
              merged.push(c)
            }
          })
          merged.sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0))
          return { comments: merged, commentsError: null }
        } catch (err) {
          if (err instanceof YunxiaoApiError && err.code === 'unauthorized') throw err
          const msg =
            err instanceof YunxiaoApiError
              ? sanitizeText(err.message, token)
              : sanitizeText(err instanceof Error ? err.message : '加载 PR 评论失败', token)
          return { comments: [], commentsError: msg }
        }
      })()

      const [detailRes, latestPatchSetBizId, commentsRes] = await Promise.all([
        detailPromise,
        patchSetsPromise,
        commentsPromise
      ])

      const mr = normalizeChangeRequest(detailRes.body)
      if (!mr) {
        throw new YunxiaoApiError('api_error', '云效返回的合并请求详情格式异常', { retryable: false })
      }

      let diffs: CodeupDiffFile[] = []
      let diffsTruncated = false
      let diffsError: string | null = null
      if (mr.targetBranch && mr.sourceBranch) {
        try {
          const qs = buildQueryString({
            from: mr.targetBranch,
            to: mr.sourceBranch,
            sourceType: 'branch',
            targetType: 'branch'
          })
          const compareRes = await requestJson(
            `/oapi/v1/codeup/organizations/${enc(orgId)}/repositories/${enc(repoId)}/compares${qs}`,
            { method: 'GET', token, signal }
          )
          const normalized = normalizeDiffs(compareRes.body)
          diffs = normalized.diffs
          diffsTruncated = normalized.diffsTruncated
        } catch (err) {
          if (err instanceof YunxiaoApiError && err.code === 'unauthorized') throw err
          diffsError =
            err instanceof YunxiaoApiError
              ? sanitizeText(err.message, token)
              : sanitizeText(err instanceof Error ? err.message : '加载代码 Diff 失败', token)
        }
      }

      return {
        ...mr,
        latestPatchSetBizId,
        diffs,
        diffsTruncated,
        diffsError,
        comments: commentsRes.comments,
        commentsError: commentsRes.commentsError
      }
    },

    async createChangeRequest(
      orgId: string,
      token: string,
      params: {
        repoId: string
        title: string
        sourceBranch: string
        targetBranch: string
        description?: string
        reviewerUserIds?: string[]
        signal?: AbortSignal
      }
    ): Promise<CodeupChangeRequest> {
      const payload: Record<string, unknown> = {
        title: params.title,
        sourceBranch: params.sourceBranch,
        targetBranch: params.targetBranch,
        sourceProjectId: params.repoId,
        targetProjectId: params.repoId,
        createFrom: 'WEB'
      }
      if (params.description?.trim()) payload.description = params.description.trim()
      if (params.reviewerUserIds && params.reviewerUserIds.length > 0) {
        payload.reviewerUserIds = params.reviewerUserIds
      }

      try {
        const { body } = await requestJson(
          `/oapi/v1/codeup/organizations/${enc(orgId)}/repositories/${enc(params.repoId)}/changeRequests`,
          { method: 'POST', token, body: payload, signal: params.signal }
        )
        const mr = normalizeChangeRequest(body)
        if (!mr) {
          throw new YunxiaoApiError('api_error', '云效创建合并请求成功但返回格式异常', {
            retryable: false
          })
        }
        return mr
      } catch (err) {
        mapCodeupForbidden(err, '创建合并请求（需要合并请求读写权限）')
      }
    },

    async createChangeRequestComment(
      orgId: string,
      token: string,
      params: {
        repoId: string
        localId: string
        content: string
        patchSetBizId: string
        signal?: AbortSignal
      }
    ): Promise<{ id: string | null }> {
      try {
        const { body } = await requestJson(
          `/oapi/v1/codeup/organizations/${enc(orgId)}/repositories/${enc(params.repoId)}/changeRequests/${enc(params.localId)}/comments`,
          {
            method: 'POST',
            token,
            body: {
              comment_type: 'GLOBAL_COMMENT',
              content: params.content,
              draft: false,
              resolved: false,
              patchset_biz_id: params.patchSetBizId
            },
            signal: params.signal
          }
        )
        const obj = asRecord(body)
        return { id: asString(obj?.comment_biz_id) ?? asString(obj?.id) }
      } catch (err) {
        mapCodeupForbidden(err, '发表合并请求评论（需要合并请求读写权限）')
      }
    },

    async reviewChangeRequest(
      orgId: string,
      token: string,
      params: {
        repoId: string
        localId: string
        opinion: 'PASS' | 'NOT_PASS'
        comment?: string
        signal?: AbortSignal
      }
    ): Promise<{ ok: true }> {
      const payload: Record<string, unknown> = {
        reviewOpinion: params.opinion
      }
      if (params.comment?.trim()) {
        payload.reviewComment = params.comment.trim()
      }
      try {
        await requestJson(
          `/oapi/v1/codeup/organizations/${enc(orgId)}/repositories/${enc(params.repoId)}/changeRequests/${enc(params.localId)}/review`,
          { method: 'POST', token, body: payload, signal: params.signal }
        )
        return { ok: true }
      } catch (err) {
        mapCodeupForbidden(err, '提交评审意见（需要合并请求读写权限）')
      }
    },

    async mergeChangeRequest(
      orgId: string,
      token: string,
      params: {
        repoId: string
        localId: string
        mergeType: CodeupMergeType
        mergeMessage?: string
        removeSourceBranch?: boolean
        signal?: AbortSignal
      }
    ): Promise<CodeupChangeRequest> {
      const payload: Record<string, unknown> = {
        mergeType: params.mergeType
      }
      if (params.mergeMessage?.trim()) payload.mergeMessage = params.mergeMessage.trim()
      if (params.removeSourceBranch !== undefined) {
        payload.removeSourceBranch = params.removeSourceBranch
      }

      try {
        const { body } = await requestJson(
          `/oapi/v1/codeup/organizations/${enc(orgId)}/repositories/${enc(params.repoId)}/changeRequests/${enc(params.localId)}/merge`,
          { method: 'POST', token, body: payload, signal: params.signal }
        )
        const mr = normalizeChangeRequest(body)
        if (mr) return mr
        return {
          localId: params.localId,
          projectId: params.repoId,
          projectName: null,
          title: `PR #${params.localId}`,
          description: '',
          sourceBranch: '',
          targetBranch: '',
          status: 'MERGED',
          authorName: '',
          authorId: null,
          reviewers: [],
          conflictCheckStatus: null,
          allRequirementsPass: null,
          ahead: null,
          behind: null,
          totalCommentCount: 0,
          unResolvedCommentCount: 0,
          createTime: null,
          updateTime: Date.now(),
          webUrl: null
        }
      } catch (err) {
        mapCodeupForbidden(err, '合并合并请求（需要合并请求读写及目标分支合并权限）')
      }
    }
  }
}
