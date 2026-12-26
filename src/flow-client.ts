// Pure Yunxiao Flow (Pipeline CI/CD) OpenAPI client. No imports from 'orca' or 'node:*'.

import type {
  FlowJobActionKind,
  FlowJobLog,
  FlowPipeline,
  FlowPipelineJob,
  FlowPipelineRunDetail,
  FlowPipelineRunSummary,
  FlowPipelineStage,
  FlowRunArtifact,
  FlowStatusFilter,
  PaginationMeta
} from './protocol'
import { stripAnsi } from './task-actions'
import {
  asRecord,
  asString,
  buildQueryString,
  computePaginationMeta,
  createYunxiaoTransport,
  extractArray,
  parseIntHeader,
  parseTimestamp,
  YunxiaoApiError,
  type YunxiaoClientOptions
} from './yunxiao-client'

const enc = encodeURIComponent
const MAX_JOB_LOG_CHARS = 48000
const MAX_FULL_JOB_LOG_CHARS = 1024 * 1024

function normalizePipeline(raw: unknown): FlowPipeline | null {
  const obj = asRecord(raw)
  if (!obj) return null
  const id = asString(obj.pipelineId) ?? asString(obj.id)
  if (!id) return null
  const name = asString(obj.pipelineName) ?? asString(obj.name) ?? `流水线 ${id}`
  return {
    id,
    name,
    createTime: parseTimestamp(obj.createTime)
  }
}

function extractRunBranchMeta(obj: Record<string, unknown>): {
  branch: string | null
  commitId: string | null
} {
  let branch = asString(obj.branch)
  let commitId = asString(obj.commitId)
  const sources = Array.isArray(obj.sources) ? obj.sources : []
  for (const s of sources) {
    const sObj = asRecord(s)
    if (!sObj) continue
    const data = asRecord(sObj.data) ?? sObj
    if (!branch) {
      branch = asString(data.branch) ?? asString(data.commitRef) ?? asString(sObj.branch)
    }
    if (!commitId) {
      commitId = asString(data.commitId) ?? asString(data.commit) ?? asString(data.lastCommitId)
    }
    if (branch && commitId) break
  }
  if (!branch && Array.isArray(obj.globalParams)) {
    for (const gp of obj.globalParams) {
      const g = asRecord(gp)
      const key = g ? (asString(g.key) ?? '') : ''
      if (/CI_COMMIT_REF_NAME/i.test(key)) {
        branch = asString(g?.value)
        break
      }
    }
  }
  return { branch, commitId }
}

function normalizeRunSummary(raw: unknown, fallbackPipelineId: string): FlowPipelineRunSummary | null {
  const obj = asRecord(raw)
  if (!obj) return null
  const runId = asString(obj.pipelineRunId) ?? asString(obj.id)
  if (!runId) return null
  const pipelineId = asString(obj.pipelineId) ?? fallbackPipelineId
  const rawMode = obj.triggerMode
  const triggerMode = typeof rawMode === 'number' && Number.isFinite(rawMode) ? rawMode : null
  const { branch, commitId } = extractRunBranchMeta(obj)
  return {
    runId,
    pipelineId,
    status: asString(obj.status) ?? 'UNKNOWN',
    triggerMode,
    creator: asString(obj.creator) ?? asString(obj.creatorAccountId),
    startTime: parseTimestamp(obj.startTime ?? obj.createTime),
    endTime: parseTimestamp(obj.endTime ?? obj.updateTime),
    ...(branch ? { branch } : {}),
    ...(commitId ? { commitId } : {})
  }
}

function normalizeJob(raw: unknown, fallbackIdx: number): FlowPipelineJob | null {
  const obj = asRecord(raw)
  if (!obj) return null
  const id = asString(obj.id) ?? asString(obj.jobId) ?? `job-${fallbackIdx}`
  const name = asString(obj.name) ?? `任务 ${fallbackIdx}`
  const rawActions = Array.isArray(obj.actions) ? obj.actions : []
  const actions = rawActions
    .map((a) => {
      if (typeof a === 'string') return a
      const aObj = asRecord(a)
      return aObj ? (asString(aObj.type) ?? asString(aObj.name)) : null
    })
    .filter((a): a is string => Boolean(a))
  return {
    id,
    name,
    status: asString(obj.status) ?? 'UNKNOWN',
    startTime: parseTimestamp(obj.startTime),
    endTime: parseTimestamp(obj.endTime),
    ...(actions.length > 0 ? { actions } : {})
  }
}

function extractRunArtifacts(obj: Record<string, unknown> | null): FlowRunArtifact[] {
  if (!obj) return []
  const result: FlowRunArtifact[] = []
  const seen = new Set<string>()
  const pushArtifact = (raw: unknown, source: string | null) => {
    const a = asRecord(raw)
    if (!a) return
    const name =
      asString(a.name) ?? asString(a.artifactName) ?? asString(a.fileName) ?? asString(a.key)
    const filePath = asString(a.filePath) ?? asString(a.path) ?? null
    const url = asString(a.downloadUrl) ?? asString(a.fileUrl) ?? asString(a.url) ?? null
    if (!name && !filePath && !url) return
    const key = `${name ?? ''}|${filePath ?? ''}|${url ?? ''}`
    if (seen.has(key)) return
    seen.add(key)
    result.push({ name: name ?? filePath ?? '构建产物', filePath, url, source })
  }

  for (const field of ['artifacts', 'ARTIFACTS', 'ARTIFACTSV2']) {
    const val = obj[field]
    if (Array.isArray(val)) {
      for (const entry of val) pushArtifact(entry, field)
    } else if (typeof val === 'string' && val.trim().startsWith('[')) {
      try {
        const parsed = JSON.parse(val)
        if (Array.isArray(parsed)) {
          for (const entry of parsed) pushArtifact(entry, field)
        }
      } catch {
        // Ignore unparseable artifact JSON string.
      }
    }
  }

  const stages = Array.isArray(obj.stages) ? obj.stages : []
  for (const st of stages) {
    const stObj = asRecord(st)
    const info = (stObj ? asRecord(stObj.stageInfo) : null) ?? stObj
    const jobs = info && Array.isArray(info.jobs) ? info.jobs : []
    for (const j of jobs) {
      const jObj = asRecord(j)
      if (!jObj) continue
      const jName = asString(jObj.name)
      if (Array.isArray(jObj.artifacts)) {
        for (const a of jObj.artifacts) pushArtifact(a, jName)
      }
      if (typeof jObj.params === 'string' && jObj.params.includes('artifact')) {
        try {
          const p = JSON.parse(jObj.params)
          const pObj = asRecord(p)
          if (pObj && Array.isArray(pObj.artifacts)) {
            for (const a of pObj.artifacts) pushArtifact(a, jName)
          }
        } catch {
          // Ignore invalid params JSON.
        }
      }
    }
  }
  return result.slice(0, 30)
}

function normalizeStages(raw: unknown): FlowPipelineStage[] {
  if (!Array.isArray(raw)) return []
  const stages: FlowPipelineStage[] = []
  raw.forEach((entry, idx) => {
    const obj = asRecord(entry)
    if (!obj) return
    const info = asRecord(obj.stageInfo) ?? obj
    const index = asString(obj.index) ?? asString(info.id) ?? String(idx + 1)
    const name = asString(info.name) ?? asString(obj.name) ?? `阶段 ${idx + 1}`
    const status = asString(info.status) ?? asString(obj.status) ?? 'UNKNOWN'
    const rawJobs = Array.isArray(info.jobs) ? info.jobs : []
    const jobs = rawJobs
      .map((j, jIdx) => normalizeJob(j, jIdx + 1))
      .filter((j): j is FlowPipelineJob => j !== null)
    stages.push({ index, name, status, jobs })
  })
  return stages
}

function mapFlowForbidden(err: unknown, actionHint: string): never {
  if (err instanceof YunxiaoApiError && err.code === 'forbidden') {
    throw new YunxiaoApiError(
      'forbidden',
      `无权限${actionHint}，请确认个人访问令牌已授予「流水线（Flow）」对应权限`,
      { status: 403, retryable: false }
    )
  }
  throw err
}

export function createFlowClient(options: YunxiaoClientOptions = {}) {
  const { requestJson } = createYunxiaoTransport(options)

  return {
    async listPipelines(
      orgId: string,
      token: string,
      params: { search?: string; page?: number; perPage?: number; signal?: AbortSignal } = {}
    ): Promise<{ items: FlowPipeline[]; pagination: PaginationMeta }> {
      const page = Math.max(1, Math.round(params.page || 1))
      const perPage = Math.min(30, Math.max(1, Math.round(params.perPage || 20)))
      const qs = buildQueryString({
        page,
        perPage,
        pipelineName: params.search?.trim() || undefined
      })

      try {
        const { body, headers } = await requestJson(
          `/oapi/v1/flow/organizations/${enc(orgId)}/pipelines${qs}`,
          { method: 'GET', token, signal: params.signal }
        )
        const rawList = extractArray(body)
        const items = rawList
          .map(normalizePipeline)
          .filter((p): p is FlowPipeline => p !== null)
        const pagination = computePaginationMeta({
          requestedPage: page,
          requestedPerPage: perPage,
          itemCount: rawList.length,
          headers
        })
        return { items, pagination }
      } catch (err) {
        mapFlowForbidden(err, '查看流水线列表（需要流水线只读权限）')
      }
    },

    async listAllPipelines(
      orgId: string,
      token: string,
      params: { search?: string; signal?: AbortSignal } = {}
    ): Promise<{ items: FlowPipeline[]; pagination: PaginationMeta }> {
      const perPage = 30
      const maxPages = 5
      const items: FlowPipeline[] = []
      const seen = new Set<string>()
      let lastTotal: number | null = null

      try {
        for (let page = 1; page <= maxPages; page += 1) {
          const qs = buildQueryString({
            page,
            perPage,
            pipelineName: params.search?.trim() || undefined
          })
          const { body, headers } = await requestJson(
            `/oapi/v1/flow/organizations/${enc(orgId)}/pipelines${qs}`,
            { method: 'GET', token, signal: params.signal }
          )
          const rawList = extractArray(body)
          for (const entry of rawList) {
            const pipe = normalizePipeline(entry)
            if (pipe && !seen.has(pipe.id)) {
              seen.add(pipe.id)
              items.push(pipe)
            }
          }
          const total = parseIntHeader(headers, 'x-total')
          const totalPages = parseIntHeader(headers, 'x-total-pages')
          const nextPage = parseIntHeader(headers, 'x-next-page')
          if (total !== null) lastTotal = total
          if (rawList.length === 0 || rawList.length < perPage) break
          if (totalPages !== null && page >= totalPages) break
          if (total !== null && page * perPage >= total) break
          if (nextPage !== null && nextPage <= page) break
        }
        return {
          items,
          pagination: {
            page: 1,
            perPage: items.length || perPage,
            total: lastTotal ?? items.length,
            totalPages: 1,
            nextPage: null,
            hasNextPage: false,
            hitWindowLimit: false
          }
        }
      } catch (err) {
        mapFlowForbidden(err, '查看流水线列表（需要流水线只读权限）')
      }
    },

    async getPipelineRepoUrls(
      orgId: string,
      token: string,
      pipelineId: string,
      signal?: AbortSignal
    ): Promise<string[]> {
      try {
        const { body } = await requestJson(
          `/oapi/v1/flow/organizations/${enc(orgId)}/pipelines/${enc(pipelineId)}`,
          { method: 'GET', token, signal }
        )
        const obj = asRecord(body)
        const cfg = obj ? asRecord(obj.pipelineConfig) : null
        const sources = cfg && Array.isArray(cfg.sources) ? cfg.sources : []
        const urls: string[] = []
        for (const s of sources) {
          const sObj = asRecord(s)
          const data = sObj ? asRecord(sObj.data) : null
          const repo = data ? asString(data.repo) : null
          if (repo && !urls.includes(repo)) urls.push(repo)
        }
        return urls
      } catch {
        return []
      }
    },

    async listPipelineRuns(
      orgId: string,
      token: string,
      pipelineId: string,
      params: { status: FlowStatusFilter; page: number; perPage?: number; signal?: AbortSignal }
    ): Promise<{ items: FlowPipelineRunSummary[]; pagination: PaginationMeta }> {
      const page = Math.max(1, Math.round(params.page || 1))
      const perPage = Math.min(30, Math.max(1, Math.round(params.perPage || 15)))
      const qs = buildQueryString({
        page,
        perPage,
        status: params.status !== 'all' ? params.status : undefined
      })

      try {
        const { body, headers } = await requestJson(
          `/oapi/v1/flow/organizations/${enc(orgId)}/pipelines/${enc(pipelineId)}/runs${qs}`,
          { method: 'GET', token, signal: params.signal }
        )
        const rawList = extractArray(body)
        const items = rawList
          .map((entry) => normalizeRunSummary(entry, pipelineId))
          .filter((r): r is FlowPipelineRunSummary => r !== null)
        const pagination = computePaginationMeta({
          requestedPage: page,
          requestedPerPage: perPage,
          itemCount: rawList.length,
          headers
        })
        return { items, pagination }
      } catch (err) {
        mapFlowForbidden(err, '查看流水线运行记录（需要流水线只读权限）')
      }
    },

    async getPipelineRunDetail(
      orgId: string,
      token: string,
      pipelineId: string,
      runId: string,
      signal?: AbortSignal
    ): Promise<FlowPipelineRunDetail> {
      try {
        const { body } = await requestJson(
          `/oapi/v1/flow/organizations/${enc(orgId)}/pipelines/${enc(pipelineId)}/runs/${enc(runId)}`,
          { method: 'GET', token, signal }
        )
        const obj = asRecord(body)
        const summary = normalizeRunSummary(obj, pipelineId)
        if (!summary) {
          throw new YunxiaoApiError('api_error', '云效返回的流水线运行详情格式异常', {
            retryable: false
          })
        }
        const artifacts = extractRunArtifacts(obj)
        return {
          ...summary,
          pipelineName: asString(obj?.pipelineName) ?? asString(obj?.name),
          stages: normalizeStages(obj?.stages),
          ...(artifacts.length > 0 ? { artifacts } : {})
        }
      } catch (err) {
        mapFlowForbidden(err, '查看流水线运行详情')
      }
    },

    async getPipelineJobLog(
      orgId: string,
      token: string,
      pipelineId: string,
      runId: string,
      jobId: string,
      signal?: AbortSignal,
      options?: { full?: boolean }
    ): Promise<FlowJobLog> {
      try {
        const { body } = await requestJson(
          `/oapi/v1/flow/organizations/${enc(orgId)}/pipelines/${enc(pipelineId)}/runs/${enc(runId)}/job/${enc(jobId)}/log`,
          { method: 'GET', token, signal }
        )
        const obj = asRecord(body)
        const rawContent = stripAnsi(
          (obj ? asString(obj.content) : typeof body === 'string' ? body : '') ?? ''
        )
        const more = obj?.more === true
        const limit = options?.full ? MAX_FULL_JOB_LOG_CHARS : MAX_JOB_LOG_CHARS

        if (rawContent.length > limit) {
          const prefix = '...（前面日志过长已省略，以下为末尾日志）\n'
          const tail = rawContent.slice(-(limit - prefix.length))
          return { content: `${prefix}${tail}`, truncated: true, more }
        }
        return { content: rawContent, truncated: false, more }
      } catch (err) {
        mapFlowForbidden(err, '查看流水线任务日志')
      }
    },

    async triggerPipelineRun(
      orgId: string,
      token: string,
      pipelineId: string,
      params: {
        branch?: string
        comment?: string
        envs?: Record<string, string>
        signal?: AbortSignal
      } = {}
    ): Promise<{ runId: string }> {
      const paramsObj: Record<string, unknown> = {}
      const branch = params.branch?.trim()
      if (branch) {
        const repoUrls = await this.getPipelineRepoUrls(orgId, token, pipelineId, params.signal)
        if (repoUrls.length > 0) {
          const runningBranchs: Record<string, string> = {}
          for (const url of repoUrls) runningBranchs[url] = branch
          paramsObj.runningBranchs = runningBranchs
        } else {
          paramsObj.branchModeBranchs = [branch]
        }
      }
      if (params.comment?.trim()) {
        paramsObj.comment = params.comment.trim()
      }
      if (params.envs && Object.keys(params.envs).length > 0) {
        paramsObj.envs = params.envs
      }

      const bodyPayload =
        Object.keys(paramsObj).length > 0 ? { params: JSON.stringify(paramsObj) } : {}

      try {
        const { body } = await requestJson(
          `/oapi/v1/flow/organizations/${enc(orgId)}/pipelines/${enc(pipelineId)}/runs`,
          { method: 'POST', token, body: bodyPayload, signal: params.signal }
        )
        const obj = asRecord(body)
        const runId =
          asString(body) ?? asString(obj?.pipelineRunId) ?? asString(obj?.id) ?? asString(obj?.result)
        if (!runId) {
          throw new YunxiaoApiError('api_error', '已触发流水线，但未返回运行 ID', {
            retryable: false
          })
        }
        return { runId }
      } catch (err) {
        mapFlowForbidden(err, '触发流水线运行（需要流水线读写/运行权限）')
      }
    },

    async retryPipelineJob(
      orgId: string,
      token: string,
      pipelineId: string,
      runId: string,
      jobId: string,
      signal?: AbortSignal
    ): Promise<{ ok: true }> {
      try {
        await requestJson(
          `/oapi/v1/flow/organizations/${enc(orgId)}/pipelines/${enc(pipelineId)}/pipelineRuns/${enc(runId)}/jobs/${enc(jobId)}/retry`,
          { method: 'PUT', token, signal }
        )
        return { ok: true }
      } catch (err) {
        mapFlowForbidden(err, '重试流水线任务（需要流水线读写/运行权限）')
      }
    },

    async stopPipelineJob(
      orgId: string,
      token: string,
      pipelineId: string,
      runId: string,
      jobId: string,
      signal?: AbortSignal
    ): Promise<{ ok: true }> {
      try {
        await requestJson(
          `/oapi/v1/flow/organizations/${enc(orgId)}/pipelines/${enc(pipelineId)}/pipelineRuns/${enc(runId)}/jobs/${enc(jobId)}/stop`,
          { method: 'PUT', token, signal }
        )
        return { ok: true }
      } catch (err) {
        mapFlowForbidden(err, '终止流水线任务（需要流水线读写/运行权限）')
      }
    },

    async executeJobAction(
      orgId: string,
      token: string,
      pipelineId: string,
      runId: string,
      jobId: string,
      action: FlowJobActionKind,
      comment?: string,
      signal?: AbortSignal
    ): Promise<{ ok: true }> {
      const base = `/oapi/v1/flow/organizations/${enc(orgId)}/pipelines/${enc(pipelineId)}/pipelineRuns/${enc(runId)}/jobs/${enc(jobId)}`
      const method = action === 'skip' ? 'PUT' : 'POST'
      const body =
        (action === 'pass' || action === 'refuse') && comment?.trim()
          ? { comment: comment.trim() }
          : undefined
      try {
        await requestJson(`${base}/${action}`, { method, token, body, signal })
        return { ok: true }
      } catch (err) {
        const label =
          action === 'pass'
            ? '通过人工卡点审批'
            : action === 'refuse'
              ? '拒绝人工卡点审批'
              : action === 'start'
                ? '手动启动任务'
                : '跳过任务'
        mapFlowForbidden(err, `${label}（需要流水线读写/审批权限）`)
      }
    }
  }
}
