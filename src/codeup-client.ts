// Pure Yunxiao Codeup OpenAPI (Central Edition) client. No imports from 'orca' or 'node:*'.

import type {
  CodeupBranch,
  CodeupChangeRequest,
  CodeupChangeRequestComment,
  CodeupChangeRequestDetail,
  CodeupCheckRun,
  CodeupCommit,
  CodeupDiffFile,
  CodeupMergeType,
  CodeupProtectedBranch,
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

function normalizeCheckRuns(body: unknown): CodeupCheckRun[] {
  const runs: CodeupCheckRun[] = []
  const seen = new Set<string>()
  const pushItem = (raw: unknown, idx: number) => {
    const o = asRecord(raw)
    if (!o) return
    const id = asString(o.id) ?? asString(o.checkRunId) ?? `check-${idx}`
    if (seen.has(id)) return
    seen.add(id)
    const name = asString(o.name) ?? asString(o.title) ?? asString(o.context) ?? id
    const status = asString(o.status) ?? 'UNKNOWN'
    const conclusion = asString(o.conclusion)
    const detailsUrl = asString(o.detailsUrl) ?? asString(o.targetUrl) ?? asString(o.url)
    const output = asRecord(o.output)
    const summary = asString(o.summary) ?? (output ? asString(output.summary) : null)
    runs.push({ id, name, status, conclusion, detailsUrl, summary })
  }

  const top = asRecord(body)
  const suites = top && Array.isArray(top.checkSuites) ? top.checkSuites : null
  if (suites) {
    let idx = 0
    for (const suite of suites) {
      const sObj = asRecord(suite)
      const list = sObj && Array.isArray(sObj.checkRuns) ? sObj.checkRuns : []
      for (const r of list) pushItem(r, ++idx)
    }
    if (runs.length > 0) return runs
  }
  const directList =
    top && Array.isArray(top.checkRuns) ? top.checkRuns : extractArray(body)
  directList.forEach((entry, i) => pushItem(entry, i + 1))
  return runs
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
      signal?: AbortSignal,
      search?: string
    ): Promise<CodeupBranch[]> {
      try {
        const branches: CodeupBranch[] = []
        const seen = new Set<string>()
        const perPage = 100
        const maxPages = 3
        for (let page = 1; page <= maxPages; page += 1) {
          const qs = buildQueryString({
            page,
            perPage,
            sort: 'updated_desc',
            search: search?.trim() || undefined
          })
          const { body, headers } = await requestJson(
            `/oapi/v1/codeup/organizations/${enc(orgId)}/repositories/${enc(repoId)}/branches${qs}`,
            { method: 'GET', token, signal }
          )
          const rawList = extractArray(body)
          for (const entry of rawList) {
            const b = normalizeBranch(entry)
            if (b && !seen.has(b.name)) {
              seen.add(b.name)
              branches.push(b)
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
          let baseId: string | null = null
          let sourceCommitId: string | null = null
          let targetCommitId: string | null = null
          let maxVer = -1
          let minVer = Number.POSITIVE_INFINITY
          for (const entry of list) {
            const p = asRecord(entry)
            if (!p) continue
            const bizId = asString(p.patchSetBizId)
            if (!bizId) continue
            const ver = typeof p.versionNo === 'number' && Number.isFinite(p.versionNo) ? p.versionNo : 0
            const rType = (asString(p.relatedMergeItemType) ?? '').toUpperCase()
            if (rType === 'MERGE_TARGET' || (!baseId && ver <= minVer)) {
              minVer = ver
              baseId = bizId
              targetCommitId = asString(p.commitId) ?? targetCommitId
            }
            if (ver >= maxVer) {
              maxVer = ver
              latestId = bizId
              sourceCommitId = asString(p.commitId) ?? sourceCommitId
            }
          }
          return {
            latestPatchSetBizId: latestId,
            basePatchSetBizId: baseId ?? latestId,
            sourceCommitId,
            targetCommitId
          }
        })
        .catch(() => ({
          latestPatchSetBizId: null,
          basePatchSetBizId: null,
          sourceCommitId: null,
          targetCommitId: null
        }))

      const ciChecksPromise = requestJson(`${basePath}/ciCheckList`, {
        method: 'GET',
        token,
        signal
      })
        .then(({ body }) => ({ ciChecks: normalizeCheckRuns(body), ciChecksError: null as string | null }))
        .catch((err) => {
          if (err instanceof YunxiaoApiError && err.code === 'unauthorized') throw err
          return { ciChecks: [] as CodeupCheckRun[], ciChecksError: null as string | null }
        })

      const commentsPromise = (async (): Promise<{
        comments: CodeupChangeRequestComment[]
        commentsError: string | null
      }> => {
        try {
          const [globalRes, inlineRes] = await Promise.all([
            requestJson(`${basePath}/comments/list`, {
              method: 'POST',
              token,
              body: { patchSetBizIds: [], commentType: 'GLOBAL_COMMENT', state: 'OPENED' },
              signal
            }),
            requestJson(`${basePath}/comments/list`, {
              method: 'POST',
              token,
              body: { patchSetBizIds: [], commentType: 'INLINE_COMMENT', state: 'OPENED' },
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

      const [detailRes, patchMeta, commentsRes, ciRes] = await Promise.all([
        detailPromise,
        patchSetsPromise,
        commentsPromise,
        ciChecksPromise
      ])

      const mr = normalizeChangeRequest(detailRes.body)
      if (!mr) {
        throw new YunxiaoApiError('api_error', '云效返回的合并请求详情格式异常', { retryable: false })
      }

      const detailObj = asRecord(detailRes.body)
      const mrTargetCommit =
        (detailObj ? asString(detailObj.targetCommitId) : null) ??
        patchMeta.targetCommitId ??
        null
      const mrSourceCommit =
        (detailObj ? asString(detailObj.sourceCommitId) : null) ??
        patchMeta.sourceCommitId ??
        null
      const isClosedOrMerged =
        mr.status.toUpperCase() === 'MERGED' || mr.status.toUpperCase() === 'CLOSED'

      let diffs: CodeupDiffFile[] = []
      let diffsTruncated = false
      let diffsError: string | null = null
      const comparePath = `/oapi/v1/codeup/organizations/${enc(orgId)}/repositories/${enc(repoId)}/compares`

      const tryCommitCompare = async (): Promise<boolean> => {
        if (!mrTargetCommit || !mrSourceCommit || mrTargetCommit === mrSourceCommit) return false
        const qs = buildQueryString({
          from: mrTargetCommit,
          to: mrSourceCommit,
          sourceType: 'commit',
          targetType: 'commit'
        })
        const compareRes = await requestJson(`${comparePath}${qs}`, { method: 'GET', token, signal })
        const normalized = normalizeDiffs(compareRes.body)
        diffs = normalized.diffs
        diffsTruncated = normalized.diffsTruncated
        diffsError = null
        return true
      }

      if (isClosedOrMerged && mrTargetCommit && mrSourceCommit && mrTargetCommit !== mrSourceCommit) {
        try {
          await tryCommitCompare()
        } catch (err) {
          if (err instanceof YunxiaoApiError && err.code === 'unauthorized') throw err
          diffsError =
            err instanceof YunxiaoApiError
              ? sanitizeText(err.message, token)
              : sanitizeText(err instanceof Error ? err.message : '加载代码 Diff 失败', token)
        }
      } else if (mr.targetBranch && mr.sourceBranch) {
        try {
          const qs = buildQueryString({
            from: mr.targetBranch,
            to: mr.sourceBranch,
            sourceType: 'branch',
            targetType: 'branch'
          })
          const compareRes = await requestJson(`${comparePath}${qs}`, {
            method: 'GET',
            token,
            signal
          })
          const normalized = normalizeDiffs(compareRes.body)
          diffs = normalized.diffs
          diffsTruncated = normalized.diffsTruncated
        } catch (err) {
          if (err instanceof YunxiaoApiError && err.code === 'unauthorized') throw err
          let recovered = false
          try {
            recovered = await tryCommitCompare()
          } catch {
            recovered = false
          }
          if (!recovered) {
            diffsError =
              err instanceof YunxiaoApiError
                ? sanitizeText(err.message, token)
                : sanitizeText(err instanceof Error ? err.message : '加载代码 Diff 失败', token)
          }
        }
      }

      return {
        ...mr,
        latestPatchSetBizId: patchMeta.latestPatchSetBizId,
        basePatchSetBizId: patchMeta.basePatchSetBizId,
        ciChecks: ciRes.ciChecks,
        ciChecksError: ciRes.ciChecksError,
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

    async createInlineComment(
      orgId: string,
      token: string,
      params: {
        repoId: string
        localId: string
        content: string
        patchSetBizId: string
        fromPatchSetBizId: string
        toPatchSetBizId: string
        filePath: string
        lineNumber: number
        endLineNumber?: number
        signal?: AbortSignal
      }
    ): Promise<{ id: string | null }> {
      try {
        const normalizedPath = params.filePath.startsWith('/') ? params.filePath : `/${params.filePath}`
        const startLine = Math.max(1, Math.round(params.lineNumber))
        const hasRange =
          typeof params.endLineNumber === 'number' &&
          Number.isFinite(params.endLineNumber) &&
          Math.round(params.endLineNumber) > startLine
        const content = hasRange
          ? `[L${startLine}-L${Math.round(params.endLineNumber!)}]\n${params.content}`
          : params.content
        const { body } = await requestJson(
          `/oapi/v1/codeup/organizations/${enc(orgId)}/repositories/${enc(params.repoId)}/changeRequests/${enc(params.localId)}/comments`,
          {
            method: 'POST',
            token,
            body: {
              comment_type: 'INLINE_COMMENT',
              content,
              file_path: normalizedPath,
              line_number: startLine,
              patchset_biz_id: params.patchSetBizId,
              from_patchset_biz_id: params.fromPatchSetBizId,
              to_patchset_biz_id: params.toPatchSetBizId,
              draft: false,
              resolved: false
            },
            signal: params.signal
          }
        )
        const obj = asRecord(body)
        return { id: asString(obj?.comment_biz_id) ?? asString(obj?.id) }
      } catch (err) {
        mapCodeupForbidden(err, '发表行内评论（需要合并请求读写权限）')
      }
    },

    async updateCommentResolution(
      orgId: string,
      token: string,
      params: {
        repoId: string
        localId: string
        commentBizId: string
        resolved: boolean
        content?: string
        signal?: AbortSignal
      }
    ): Promise<{ ok: true }> {
      try {
        const payload: Record<string, unknown> = { resolved: params.resolved }
        if (params.content?.trim()) payload.content = params.content.trim()
        await requestJson(
          `/oapi/v1/codeup/organizations/${enc(orgId)}/repositories/${enc(params.repoId)}/changeRequests/${enc(params.localId)}/comments/${enc(params.commentBizId)}`,
          { method: 'PUT', token, body: payload, signal: params.signal }
        )
        return { ok: true }
      } catch (err) {
        mapCodeupForbidden(err, '更新评论解决状态（需要合并请求读写权限）')
      }
    },

    async closeChangeRequest(
      orgId: string,
      token: string,
      repoId: string,
      localId: string,
      signal?: AbortSignal
    ): Promise<{ ok: true }> {
      try {
        await requestJson(
          `/oapi/v1/codeup/organizations/${enc(orgId)}/repositories/${enc(repoId)}/changeRequests/${enc(localId)}/close`,
          { method: 'POST', token, signal }
        )
        return { ok: true }
      } catch (err) {
        mapCodeupForbidden(err, '关闭合并请求（需要合并请求读写权限）')
      }
    },

    async reopenChangeRequest(
      orgId: string,
      token: string,
      repoId: string,
      localId: string,
      signal?: AbortSignal
    ): Promise<{ ok: true }> {
      try {
        await requestJson(
          `/oapi/v1/codeup/organizations/${enc(orgId)}/repositories/${enc(repoId)}/changeRequests/${enc(localId)}/reopen`,
          { method: 'POST', token, signal }
        )
        return { ok: true }
      } catch (err) {
        mapCodeupForbidden(err, '重新打开合并请求（需要合并请求读写权限）')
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
    },

    async listCommits(
      orgId: string,
      token: string,
      repoId: string,
      params: { refName?: string; search?: string; page?: number; perPage?: number; signal?: AbortSignal } = {}
    ): Promise<CodeupCommit[]> {
      const qs = buildQueryString({
        refName: params.refName?.trim() || undefined,
        search: params.search?.trim() || undefined,
        page: Math.max(1, Math.round(params.page || 1)),
        perPage: Math.min(50, Math.max(1, Math.round(params.perPage || 20)))
      })
      try {
        const { body } = await requestJson(
          `/oapi/v1/codeup/organizations/${enc(orgId)}/repositories/${enc(repoId)}/commits${qs}`,
          { method: 'GET', token, signal: params.signal }
        )
        const rawList = extractArray(body)
        const commits: CodeupCommit[] = []
        for (const entry of rawList) {
          const o = asRecord(entry)
          if (!o) continue
          const id = asString(o.id) ?? asString(o.sha)
          if (!id) continue
          const message = asString(o.message) ?? asString(o.title) ?? ''
          commits.push({
            id,
            shortId: asString(o.shortId) ?? id.slice(0, 8),
            title: asString(o.title) ?? message.split('\n')[0] ?? id.slice(0, 8),
            message,
            authorName: asString(o.authorName) ?? asString(o.committerName) ?? '未知',
            committedDate: parseTimestamp(o.committedDate ?? o.authoredDate ?? o.createdAt),
            webUrl: asString(o.webUrl)
          })
        }
        return commits
      } catch (err) {
        mapCodeupForbidden(err, '查看提交历史（需要代码库只读权限）')
      }
    },

    async listProtectedBranches(
      orgId: string,
      token: string,
      repoId: string,
      signal?: AbortSignal
    ): Promise<CodeupProtectedBranch[]> {
      try {
        const { body } = await requestJson(
          `/oapi/v1/codeup/organizations/${enc(orgId)}/repositories/${enc(repoId)}/protectedBranches`,
          { method: 'GET', token, signal }
        )
        const rawList = extractArray(body)
        const rules: CodeupProtectedBranch[] = []
        for (const entry of rawList) {
          const o = asRecord(entry)
          if (!o) continue
          const id = asString(o.id) ?? asString(o.branch) ?? ''
          const branch = asString(o.branch) ?? id
          if (!branch) continue
          const roleNames = (val: unknown): string[] =>
            Array.isArray(val)
              ? val.map((r) => String(r)).filter(Boolean)
              : []
          const mrSettings = asRecord(o.mergeRequestSetting)
          const minReviewers =
            mrSettings && typeof mrSettings.minimumApproval === 'number'
              ? mrSettings.minimumApproval
              : null
          rules.push({
            id: id || branch,
            branch,
            allowPushRoles: roleNames(o.allowPushRoles),
            allowMergeRoles: roleNames(o.allowMergeRoles),
            requireReview: Boolean(mrSettings && mrSettings.isRequired === true),
            minReviewers
          })
        }
        return rules
      } catch (err) {
        mapCodeupForbidden(err, '查看保护分支规则（需要代码库只读权限）')
      }
    }
  }
}
