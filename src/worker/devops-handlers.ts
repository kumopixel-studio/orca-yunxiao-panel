// DevOps extension worker handlers: TestHub, AppStack, and Packages.
import { toYunxiaoError } from '../yunxiao-client'
import { notConfiguredResult, type WorkerContext } from './context'

export function registerDevopsHandlers(ctx: WorkerContext): void {
  const { orca } = ctx

  orca.panels.handle('devops.listTestCases', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    try {
      const { devopsClient } = ctx.getClients(creds.apiBaseUrl)
      const items = await devopsClient.searchTestCases(creds.organizationId, creds.token, {
        testRepoId: input?.testRepoId,
        search: input?.search,
        page: input?.page,
        signal
      })
      return { ok: true, data: { items } }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`加载 TestHub 用例失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('devops.listApps', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    try {
      const { devopsClient } = ctx.getClients(creds.apiBaseUrl)
      const items = await devopsClient.listApplications(creds.organizationId, creds.token, {
        search: input?.search,
        signal
      })
      return { ok: true, data: { items } }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`加载 AppStack 应用失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('devops.listAppEnvsAndOrders', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const appName = typeof input?.appName === 'string' ? input.appName.trim() : ''
    if (!appName) {
      return {
        ok: false,
        error: { code: 'invalid_input', message: '请指定应用名称。', retryable: false }
      }
    }
    try {
      const { devopsClient } = ctx.getClients(creds.apiBaseUrl)
      const [envs, orders] = await Promise.all([
        devopsClient.listEnvironments(creds.organizationId, creds.token, appName, signal),
        devopsClient.listChangeOrders(creds.organizationId, creds.token, appName, signal).catch(() => [])
      ])
      return { ok: true, data: { envs, orders } }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`加载 AppStack 环境与发布单失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('devops.listPackageRepos', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    try {
      const { devopsClient } = ctx.getClients(creds.apiBaseUrl)
      const items = await devopsClient.listPackageRepos(creds.organizationId, creds.token, {
        repoTypes: input?.repoTypes,
        signal
      })
      return { ok: true, data: { items } }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`加载 Packages 仓库失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('devops.listPackageArtifacts', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const repoId = typeof input?.repoId === 'string' ? input.repoId.trim() : ''
    if (!repoId) {
      return {
        ok: false,
        error: { code: 'invalid_input', message: '请选择制品仓库。', retryable: false }
      }
    }
    try {
      const { devopsClient } = ctx.getClients(creds.apiBaseUrl)
      const items = await devopsClient.listPackageArtifacts(
        creds.organizationId,
        creds.token,
        repoId,
        { search: input?.search, signal }
      )
      return { ok: true, data: { items } }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`加载制品列表失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })
}
