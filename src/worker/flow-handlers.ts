// Flow (Pipeline CI/CD) worker handlers with caching, matched repo sorting, ANSI stripping, and watcher.
import { extractCodeupRepoPath } from '../git-remote'
import type { FlowPipelineRunSummary, FlowStatusFilter } from '../protocol'
import { buildPipelineRunWebUrl } from '../task-actions'
import { toYunxiaoError } from '../yunxiao-client'
import {
  ALL_RUNS_CACHE_TTL_MS,
  notConfiguredResult,
  PIPELINE_REPOS_CACHE_TTL_MS,
  type WorkerContext
} from './context'

const MAX_ALL_PIPELINES_FANOUT = 30
const ALL_PIPELINES_CONCURRENCY = 6

export function registerFlowHandlers(ctx: WorkerContext): void {
  const { orca } = ctx

  const enrichRunUrl = (
    run: FlowPipelineRunSummary,
    webBaseUrl: string,
    orgId: string
  ): FlowPipelineRunSummary => {
    if (run.webUrl) return run
    const url = buildPipelineRunWebUrl(webBaseUrl, orgId, run.pipelineId, run.runId)
    return url ? { ...run, webUrl: url } : run
  }

  orca.panels.handle('flow.listPipelines', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    try {
      const { flowClient } = ctx.getClients(creds.apiBaseUrl)
      const listPromise =
        input?.page !== undefined
          ? flowClient.listPipelines(creds.organizationId, creds.token, {
              search: input.search,
              page: input.page,
              perPage: input.perPage,
              signal
            })
          : flowClient.listAllPipelines(creds.organizationId, creds.token, {
              search: input?.search,
              signal
            })
      const [res, focused] = await Promise.all([listPromise, ctx.readFocusedWorkspaceMeta()])
      for (const p of res.items) ctx.pipelineNameCache.set(p.id, p.name)

      const remotePath = focused.remoteUrl ? extractCodeupRepoPath(focused.remoteUrl) : null
      let items = res.items
      if (remotePath && !input?.search) {
        const enriched = await Promise.all(
          res.items.slice(0, 10).map(async (p) => {
            const cacheKey = `${creds.organizationId}:${p.id}`
            let urls = ctx.pipelineRepoUrlsCache.get(cacheKey)
            if (!urls || urls.expiresAt <= Date.now()) {
              const fetched = await flowClient
                .getPipelineRepoUrls(creds.organizationId, creds.token!, p.id, signal)
                .catch(() => [])
              urls = { expiresAt: Date.now() + PIPELINE_REPOS_CACHE_TTL_MS, repoUrls: fetched }
              ctx.pipelineRepoUrlsCache.set(cacheKey, urls)
            }
            const matched = urls.repoUrls.some((u) => extractCodeupRepoPath(u) === remotePath)
            return { ...p, ...(matched ? { matched: true } : {}), ...(urls.repoUrls.length ? { repoUrls: urls.repoUrls } : {}) }
          })
        )
        const rest = res.items.slice(10)
        items = [...enriched, ...rest].sort((a, b) => Number(Boolean(b.matched)) - Number(Boolean(a.matched)))
      }

      return {
        ok: true,
        data: {
          items,
          pagination: res.pagination,
          focusedBranch: focused.branch
        }
      }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`加载流水线列表失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('flow.listPipelineRuns', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const pipelineId = typeof input?.pipelineId === 'string' ? input.pipelineId.trim() : ''
    const status: FlowStatusFilter =
      input?.status === 'RUNNING' || input?.status === 'SUCCESS' || input?.status === 'FAIL'
        ? input.status
        : 'all'
    const page =
      typeof input?.page === 'number' && Number.isFinite(input.page)
        ? Math.max(1, Math.round(input.page))
        : 1
    const perPage =
      typeof input?.perPage === 'number' && Number.isFinite(input.perPage)
        ? Math.min(30, Math.max(1, Math.round(input.perPage)))
        : 15

    try {
      const { flowClient } = ctx.getClients(creds.apiBaseUrl)
      if (pipelineId) {
        const data = await flowClient.listPipelineRuns(
          creds.organizationId,
          creds.token,
          pipelineId,
          { status, page, perPage, signal }
        )
        const knownName = ctx.pipelineNameCache.get(pipelineId)
        return {
          ok: true,
          data: {
            items: data.items.map((r) =>
              enrichRunUrl(
                r.pipelineName || !knownName ? r : { ...r, pipelineName: knownName },
                creds.webBaseUrl,
                creds.organizationId
              )
            ),
            pagination: data.pagination
          }
        }
      }

      let targetIds: string[] = Array.isArray(input?.pipelineIds)
        ? Array.from(
            new Set(
              input.pipelineIds
                .filter((id): id is string => typeof id === 'string')
                .map((id) => id.trim())
                .filter(Boolean)
            )
          )
        : []

      if (targetIds.length === 0) {
        const allPipes = await flowClient.listAllPipelines(creds.organizationId, creds.token, {
          signal
        })
        for (const p of allPipes.items) ctx.pipelineNameCache.set(p.id, p.name)
        targetIds = allPipes.items.map((p) => p.id)
      }

      if (targetIds.length === 0) {
        return {
          ok: true,
          data: {
            items: [],
            pagination: {
              page: 1,
              perPage,
              total: 0,
              totalPages: 0,
              nextPage: null,
              hasNextPage: false,
              hitWindowLimit: false
            },
            sampledPipelines: 0,
            totalPipelines: 0
          }
        }
      }

      if (targetIds.length === 1) {
        const singleId = targetIds[0]
        const data = await flowClient.listPipelineRuns(
          creds.organizationId,
          creds.token,
          singleId,
          { status, page, perPage, signal }
        )
        const knownName = ctx.pipelineNameCache.get(singleId)
        return {
          ok: true,
          data: {
            items: data.items.map((r) =>
              enrichRunUrl(
                r.pipelineName || !knownName ? r : { ...r, pipelineName: knownName },
                creds.webBaseUrl,
                creds.organizationId
              )
            ),
            pagination: data.pagination,
            sampledPipelines: 1,
            totalPipelines: 1
          }
        }
      }

      const cacheKey = `${creds.organizationId}:${status}:${[...targetIds].sort().join(',')}`
      let cached = ctx.allRunsCache.get(cacheKey)
      if (!cached || cached.expiresAt <= Date.now()) {
        const totalPipelines = targetIds.length
        const sampledIds = targetIds.slice(0, MAX_ALL_PIPELINES_FANOUT)
        const perPipeline = sampledIds.length <= 10 ? 10 : sampledIds.length <= 20 ? 5 : 3

        const collected: FlowPipelineRunSummary[] = []
        let firstError: unknown = null
        let unauthorizedError: unknown = null
        let succeeded = 0
        let cursor = 0

        const runWorker = async () => {
          while (cursor < sampledIds.length) {
            if (unauthorizedError) return
            const idx = cursor
            cursor += 1
            const pid = sampledIds[idx]
            try {
              const res = await flowClient.listPipelineRuns(
                creds.organizationId,
                creds.token!,
                pid,
                { status, page: 1, perPage: perPipeline, signal }
              )
              succeeded += 1
              const knownName = ctx.pipelineNameCache.get(pid)
              for (const r of res.items) {
                collected.push(
                  enrichRunUrl(
                    r.pipelineName || !knownName ? r : { ...r, pipelineName: knownName },
                    creds.webBaseUrl,
                    creds.organizationId
                  )
                )
              }
            } catch (err) {
              const mapped = toYunxiaoError(err, creds.token!)
              if (mapped.code === 'unauthorized') {
                unauthorizedError = err
                return
              }
              if (firstError === null) firstError = err
            }
          }
        }

        const workerCount = Math.min(ALL_PIPELINES_CONCURRENCY, sampledIds.length)
        await Promise.all(Array.from({ length: workerCount }, () => runWorker()))

        if (unauthorizedError) throw unauthorizedError
        if (succeeded === 0 && firstError !== null) throw firstError
        if (firstError !== null) {
          orca.log('部分流水线运行记录加载失败，已返回成功汇总的记录')
        }

        collected.sort((a, b) => {
          const timeA = a.startTime ?? a.endTime ?? 0
          const timeB = b.startTime ?? b.endTime ?? 0
          if (timeB !== timeA) return timeB - timeA
          const numA = Number(a.runId)
          const numB = Number(b.runId)
          if (Number.isFinite(numA) && Number.isFinite(numB) && numB !== numA) return numB - numA
          return b.runId.localeCompare(a.runId)
        })

        cached = {
          expiresAt: Date.now() + ALL_RUNS_CACHE_TTL_MS,
          items: collected,
          sampledPipelines: sampledIds.length,
          totalPipelines
        }
        ctx.allRunsCache.set(cacheKey, cached)
      }

      const total = cached.items.length
      const totalPages = total > 0 ? Math.ceil(total / perPage) : 0
      const safePage = totalPages > 0 ? Math.min(page, totalPages) : 1
      const start = (safePage - 1) * perPage
      const items = cached.items.slice(start, start + perPage)
      const hasNextPage = safePage * perPage < total

      return {
        ok: true,
        data: {
          items,
          pagination: {
            page: safePage,
            perPage,
            total,
            totalPages,
            nextPage: hasNextPage ? safePage + 1 : null,
            hasNextPage,
            hitWindowLimit: false
          },
          sampledPipelines: cached.sampledPipelines,
          totalPipelines: cached.totalPipelines
        }
      }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`加载流水线运行记录失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('flow.listBranchRuns', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const branch = typeof input?.branch === 'string' ? input.branch.trim() : ''
    if (!branch) return { ok: true, data: { items: [] } }
    const limit = Math.min(10, Math.max(1, input?.limit ?? 5))
    try {
      const { flowClient } = ctx.getClients(creds.apiBaseUrl)
      let pipelineIds = Array.isArray(input?.pipelineIds)
        ? input.pipelineIds.filter((id) => typeof id === 'string' && id.trim()).slice(0, 6)
        : []
      if (pipelineIds.length === 0) {
        const pipes = await flowClient.listAllPipelines(creds.organizationId, creds.token, { signal })
        for (const p of pipes.items) ctx.pipelineNameCache.set(p.id, p.name)
        pipelineIds = pipes.items.slice(0, 6).map((p) => p.id)
      }
      const matched: FlowPipelineRunSummary[] = []
      for (const pid of pipelineIds) {
        try {
          const res = await flowClient.listPipelineRuns(creds.organizationId, creds.token, pid, {
            status: 'all',
            page: 1,
            perPage: 10,
            signal
          })
          const name = ctx.pipelineNameCache.get(pid) ?? pid
          for (const r of res.items) {
            if (!r.branch || r.branch === branch) {
              matched.push(
                enrichRunUrl(
                  { ...r, pipelineName: r.pipelineName ?? name },
                  creds.webBaseUrl,
                  creds.organizationId
                )
              )
            }
          }
        } catch (err) {
          const mapped = toYunxiaoError(err, creds.token)
          if (mapped.code === 'unauthorized') return { ok: false, error: mapped }
        }
      }
      matched.sort((a, b) => (b.startTime ?? 0) - (a.startTime ?? 0))
      const exactBranch = matched.filter((r) => r.branch === branch)
      const finalItems = (exactBranch.length > 0 ? exactBranch : matched).slice(0, limit)
      return { ok: true, data: { items: finalItems } }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      return { ok: false, error }
    }
  })

  orca.panels.handle('flow.getPipelineRunDetail', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const pipelineId = typeof input?.pipelineId === 'string' ? input.pipelineId.trim() : ''
    const runId = typeof input?.runId === 'string' ? input.runId.trim() : ''
    if (!pipelineId || !runId) {
      return { ok: false, error: { code: 'invalid_input', message: '缺少流水线 ID 或运行 ID。', retryable: false } }
    }
    try {
      const { flowClient } = ctx.getClients(creds.apiBaseUrl)
      const detail = await flowClient.getPipelineRunDetail(
        creds.organizationId,
        creds.token,
        pipelineId,
        runId,
        signal
      )
      return {
        ok: true,
        data: {
          ...detail,
          webUrl:
            detail.webUrl ??
            buildPipelineRunWebUrl(creds.webBaseUrl, creds.organizationId, pipelineId, runId)
        }
      }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`获取流水线运行详情失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('flow.getPipelineJobLog', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const pipelineId = typeof input?.pipelineId === 'string' ? input.pipelineId.trim() : ''
    const runId = typeof input?.runId === 'string' ? input.runId.trim() : ''
    const jobId = typeof input?.jobId === 'string' ? input.jobId.trim() : ''
    if (!pipelineId || !runId || !jobId) {
      return { ok: false, error: { code: 'invalid_input', message: '缺少日志查询参数。', retryable: false } }
    }
    try {
      const { flowClient } = ctx.getClients(creds.apiBaseUrl)
      const log = await flowClient.getPipelineJobLog(
        creds.organizationId,
        creds.token,
        pipelineId,
        runId,
        jobId,
        signal,
        { full: input?.full === true }
      )
      return { ok: true, data: log }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`获取流水线任务日志失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('flow.triggerPipelineRun', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const pipelineId = typeof input?.pipelineId === 'string' ? input.pipelineId.trim() : ''
    if (!pipelineId) {
      return { ok: false, error: { code: 'invalid_input', message: '请选择要触发的流水线。', retryable: false } }
    }
    try {
      const { flowClient } = ctx.getClients(creds.apiBaseUrl)
      const res = await flowClient.triggerPipelineRun(creds.organizationId, creds.token, pipelineId, {
        branch: input.branch,
        comment: input.comment,
        envs: input.envs,
        signal
      })
      ctx.allRunsCache.clear()
      ctx.watchPipelineRun({
        pipelineId,
        runId: res.runId,
        pipelineName: ctx.pipelineNameCache.get(pipelineId) ?? `流水线 ${pipelineId}`
      })
      orca.log(`已触发流水线 ${pipelineId} 运行 #${res.runId}`)
      return { ok: true, data: res }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`触发流水线失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('flow.retryPipelineJob', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const pipelineId = typeof input?.pipelineId === 'string' ? input.pipelineId.trim() : ''
    const runId = typeof input?.runId === 'string' ? input.runId.trim() : ''
    const jobId = typeof input?.jobId === 'string' ? input.jobId.trim() : ''
    if (!pipelineId || !runId || !jobId) {
      return { ok: false, error: { code: 'invalid_input', message: '缺少重试参数。', retryable: false } }
    }
    try {
      const { flowClient } = ctx.getClients(creds.apiBaseUrl)
      const res = await flowClient.retryPipelineJob(
        creds.organizationId,
        creds.token,
        pipelineId,
        runId,
        jobId,
        signal
      )
      ctx.allRunsCache.clear()
      orca.log(`已重试流水线任务 ${jobId}`)
      return { ok: true, data: res }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`重试流水线任务失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('flow.stopPipelineJob', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const pipelineId = typeof input?.pipelineId === 'string' ? input.pipelineId.trim() : ''
    const runId = typeof input?.runId === 'string' ? input.runId.trim() : ''
    const jobId = typeof input?.jobId === 'string' ? input.jobId.trim() : ''
    if (!pipelineId || !runId || !jobId) {
      return { ok: false, error: { code: 'invalid_input', message: '缺少终止参数。', retryable: false } }
    }
    try {
      const { flowClient } = ctx.getClients(creds.apiBaseUrl)
      const res = await flowClient.stopPipelineJob(
        creds.organizationId,
        creds.token,
        pipelineId,
        runId,
        jobId,
        signal
      )
      ctx.allRunsCache.clear()
      orca.log(`已终止流水线任务 ${jobId}`)
      return { ok: true, data: res }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`终止流水线任务失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('flow.jobAction', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const pipelineId = typeof input?.pipelineId === 'string' ? input.pipelineId.trim() : ''
    const runId = typeof input?.runId === 'string' ? input.runId.trim() : ''
    const jobId = typeof input?.jobId === 'string' ? input.jobId.trim() : ''
    const action = input?.action
    if (
      !pipelineId ||
      !runId ||
      !jobId ||
      (action !== 'pass' && action !== 'refuse' && action !== 'start' && action !== 'skip')
    ) {
      return {
        ok: false,
        error: { code: 'invalid_input', message: '缺少有效的任务操作参数。', retryable: false }
      }
    }
    try {
      const { flowClient } = ctx.getClients(creds.apiBaseUrl)
      const res = await flowClient.executeJobAction(
        creds.organizationId,
        creds.token,
        pipelineId,
        runId,
        jobId,
        action,
        input.comment,
        signal
      )
      ctx.allRunsCache.clear()
      orca.log(`已执行流水线任务操作 ${action}：${jobId}`)
      return { ok: true, data: res }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`执行流水线任务操作 ${action} 失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })
}
