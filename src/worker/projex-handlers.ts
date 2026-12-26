// Projex, authentication, diagnostics, report, profiles, and project-binding worker handlers.
import type {
  CodeupChangeRequest,
  ConnectionStatus,
  DiagnosticCheckItem,
  FlowPipelineRunSummary,
  WorkItemSummary,
  WorkitemCategory,
  YunxiaoOrgMember,
  YunxiaoProfile
} from '../protocol'
import {
  buildDailyWeeklyReportMarkdown,
  buildPipelineRunWebUrl,
  buildWorkitemWebUrl
} from '../task-actions'
import { isRegionApiBaseUrl, sanitizeText, toYunxiaoError } from '../yunxiao-client'
import {
  oauthBundleToJson,
  oauthPlaceholderOrganizationId,
  startOAuthAuthorizationFlow,
  type PendingOAuthFlow
} from '../oauth-region'
import {
  MEMBERS_CACHE_TTL_MS,
  notConfiguredResult,
  profileSecretKey,
  SECRET_REGION_OAUTH_KEY,
  SECRET_TOKEN_KEY,
  STATUS_CACHE_TTL_MS,
  STORAGE_USER_KEY,
  type WorkerContext
} from './context'

export function registerProjexHandlers(ctx: WorkerContext): void {
  const { orca } = ctx

  const enrichWorkitemUrl = (
    item: WorkItemSummary,
    webBaseUrl: string,
    orgId: string
  ): WorkItemSummary => {
    if (item.webUrl) return item
    const url = buildWorkitemWebUrl(webBaseUrl, orgId, item.id)
    return url ? { ...item, webUrl: url } : item
  }

  orca.panels.handle('yunxiao.getStatus', async (): Promise<ConnectionStatus> => {
    const [secretsProtection, creds, user, profileState] = await Promise.all([
      ctx.readSecretsProtection(),
      ctx.readCredentials(),
      ctx.readStoredUser(),
      ctx.readProfiles()
    ])
    return {
      configured: Boolean(creds.organizationId && creds.token),
      organizationId: creds.organizationId,
      hasToken: Boolean(creds.token),
      secretsProtection,
      user: creds.token ? user : null,
      pageSize: creds.pageSize,
      apiBaseUrl: creds.apiBaseUrl,
      webBaseUrl: creds.webBaseUrl,
      defaultAgent: creds.defaultAgent,
      enableNotifications: creds.enableNotifications,
      autoRefreshOnTrigger: creds.autoRefreshOnTrigger,
      enableHooksEnvInjection: creds.enableHooksEnvInjection,
      enableMcpTokenBridge: creds.enableMcpTokenBridge,
      enablePromptAutoEnrich: creds.enablePromptAutoEnrich,
      promptTemplates: creds.promptTemplates,
      activeProfileId: profileState.activeProfileId,
      profiles: profileState.profiles
    }
  })

  orca.panels.handle('yunxiao.connect', async (input, { signal }) => {
    const rawOrg = typeof input?.organizationId === 'string' ? input.organizationId.trim() : ''
    const token = typeof input?.token === 'string' ? input.token.trim() : ''
    const settingsAll = await orca.settings.get()
    const inputApi = typeof input?.apiBaseUrl === 'string' ? input.apiBaseUrl.trim() : ''
    const apiBaseUrl =
      inputApi ||
      (typeof settingsAll?.apiBaseUrl === 'string' ? settingsAll.apiBaseUrl.trim() : '') ||
      undefined
    const region = Boolean(apiBaseUrl && isRegionApiBaseUrl(apiBaseUrl))
    const webBaseUrl =
      (typeof input?.webBaseUrl === 'string' ? input.webBaseUrl.trim() : '') ||
      (typeof settingsAll?.webBaseUrl === 'string' ? settingsAll.webBaseUrl.trim() : '') ||
      (region && apiBaseUrl ? apiBaseUrl : undefined)
    const organizationId = rawOrg || (region ? oauthPlaceholderOrganizationId() : '')

    if (!organizationId || !token) {
      return {
        ok: false,
        error: {
          code: 'invalid_input',
          message: '请填写组织 ID 和个人访问令牌。',
          retryable: false
        }
      }
    }

    const protection = await ctx.readSecretsProtection()
    if (protection === 'unavailable') {
      orca.log('无法安全保存令牌：secrets.protection 为 unavailable')
      return {
        ok: false,
        error: {
          code: 'secrets_unavailable',
          message: '当前环境无法安全保存令牌（系统密钥环不可用），已拒绝保存，不会以明文存储。',
          retryable: false
        }
      }
    }

    try {
      const { client } = ctx.getClients(apiBaseUrl)
      const user = await client.getCurrentUser(token, signal)
      const projects = await client.listAllProjects(organizationId, token, undefined, signal)

      try {
        await orca.secrets.set(SECRET_TOKEN_KEY, token)
      await orca.secrets.delete(SECRET_REGION_OAUTH_KEY)
      } catch (err) {
        orca.log(
          `加密保存令牌失败：${sanitizeText(err instanceof Error ? err.message : String(err), token)}`
        )
        return {
          ok: false,
          error: {
            code: 'secrets_unavailable',
            message: '无法将令牌写入加密存储（系统密钥环不可用或被拒绝），未以明文保存。',
            retryable: false
          }
        }
      }

      await orca.settings.set('organizationId', organizationId)
      if (apiBaseUrl !== undefined) await orca.settings.set('apiBaseUrl', apiBaseUrl)
      if (webBaseUrl !== undefined) await orca.settings.set('webBaseUrl', webBaseUrl)
      await orca.storage.set(STORAGE_USER_KEY, user)

      ctx.clearAllCaches()
      ctx.setCachedUser(user)
      orca.log('已成功连接云效')

      return {
        ok: true,
        data: { user, projects, organizationId }
      }
    } catch (err) {
      const error = toYunxiaoError(err, token)
      orca.log(`连接云效失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('yunxiao.disconnect', async () => {
    activeOAuthFlow?.close()
    activeOAuthFlow = null
    await orca.secrets.delete(SECRET_TOKEN_KEY)
    await orca.secrets.delete(SECRET_REGION_OAUTH_KEY)
    await orca.storage.delete(STORAGE_USER_KEY)
    ctx.clearAllCaches()
    orca.log('已断开云效连接并清除令牌')
    return { ok: true as const }
  })

  // --- Region edition: browser OAuth 2.0 login (authorization code + PKCE + DCR) ---
  let activeOAuthFlow: PendingOAuthFlow | null = null

  orca.panels.handle('yunxiao.startRegionOAuth', async (input) => {
    const raw =
      input && typeof input === 'object' && 'apiBaseUrl' in input
        ? String((input as { apiBaseUrl?: unknown }).apiBaseUrl || '').trim()
        : ''
    const apiBaseUrl = raw || (await orca.settings.get())?.apiBaseUrl || ''
    if (!isRegionApiBaseUrl(apiBaseUrl)) {
      return {
        ok: false,
        error: '请填写 Region 实例的 OpenAPI 地址（如 https://<组织>-<地域>.devops.aliyuncs.com，非中心站）。'
      }
    }
    const protection = await ctx.readSecretsProtection()
    if (protection === 'unavailable') {
      return {
        ok: false,
        error: '当前环境缺少系统密钥环（secrets.protection = unavailable），为避免明文存储令牌，拒绝进行 OAuth 登录。'
      }
    }

    activeOAuthFlow?.close()
    activeOAuthFlow = null
    try {
      const flow = await startOAuthAuthorizationFlow(apiBaseUrl)
      activeOAuthFlow = flow
      return { ok: true, authUrl: flow.authUrl }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  orca.panels.handle('yunxiao.pollRegionOAuth', async () => {
    const flow = activeOAuthFlow
    if (!flow) {
      // Worker may have restarted after the browser callback; verify stored bundle still works.
      const creds = await ctx.readCredentials()
      if (!creds.token || !isRegionApiBaseUrl(creds.apiBaseUrl)) {
        return { done: false, error: null, configured: false }
      }
      try {
        const { client } = ctx.getClients(creds.apiBaseUrl)
        const user = await client.getCurrentUser(creds.token, undefined)
        await orca.storage.set(STORAGE_USER_KEY, user)
        ctx.clearAllCaches()
        ctx.setCachedUser(user)
        return { done: true, error: null, configured: true }
      } catch {
        return { done: false, error: null, configured: false }
      }
    }

    const result = flow.takeResult()
    if (!result) return { done: false, error: null, configured: false }
    flow.close()
    activeOAuthFlow = null
    if ('error' in result) return { done: true, error: result.error, configured: false }

    try {
      await orca.secrets.set(SECRET_REGION_OAUTH_KEY, JSON.stringify(oauthBundleToJson(result.bundle)))
      await orca.secrets.delete(SECRET_TOKEN_KEY)
      await orca.settings.set('apiBaseUrl', result.bundle.apiBaseUrl)
      await orca.settings.set('webBaseUrl', result.bundle.apiBaseUrl)
      await orca.settings.set('organizationId', oauthPlaceholderOrganizationId())

      const { client } = ctx.getClients(result.bundle.apiBaseUrl)
      const user = await client.getCurrentUser(result.bundle.accessToken, undefined)
      await orca.storage.set(STORAGE_USER_KEY, user)
      ctx.clearAllCaches()
      ctx.setCachedUser(user)
      orca.log('Region OAuth 浏览器授权登录成功')
      return { done: true, error: null, configured: true }
    } catch (err) {
      return {
        done: true,
        error: `令牌已获取，但初始化连接失败：${err instanceof Error ? err.message : String(err)}`,
        configured: false
      }
    }
  })

  orca.panels.handle('yunxiao.cancelRegionOAuth', async () => {
    activeOAuthFlow?.close()
    activeOAuthFlow = null
    return { ok: true as const }
  })

  orca.panels.handle('yunxiao.listProjects', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    try {
      const { client } = ctx.getClients(creds.apiBaseUrl)
      const [user, projects] = await Promise.all([
        ctx.ensureCurrentUser(creds.token, creds.apiBaseUrl, signal),
        client.listAllProjects(creds.organizationId, creds.token, input?.keyword, signal)
      ])
      return { ok: true, data: { projects, user } }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`加载项目列表失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('yunxiao.listStatuses', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const projectId = typeof input?.projectId === 'string' ? input.projectId.trim() : ''
    const category = input?.category as WorkitemCategory
    if (!projectId || (category !== 'Req' && category !== 'Task' && category !== 'Bug')) {
      return {
        ok: false,
        error: {
          code: 'invalid_input',
          message: '缺少有效的项目 ID 或工作项类型。',
          retryable: false
        }
      }
    }

    const cacheKey = `${creds.organizationId}:${projectId}:${category}`
    const cached = ctx.statusCache.get(cacheKey)
    if (cached && cached.expiresAt > Date.now()) {
      return {
        ok: true,
        data: { statuses: cached.statuses, source: cached.statuses.length > 0 ? 'workflow' : 'empty' }
      }
    }

    try {
      const { client } = ctx.getClients(creds.apiBaseUrl)
      const statuses = await client.listCategoryStatuses(
        creds.organizationId,
        projectId,
        category,
        creds.token,
        signal
      )
      ctx.statusCache.set(cacheKey, {
        expiresAt: Date.now() + STATUS_CACHE_TTL_MS,
        statuses
      })
      return {
        ok: true,
        data: { statuses, source: statuses.length > 0 ? 'workflow' : 'empty' }
      }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      if (error.code === 'unauthorized') return { ok: false, error }
      if (error.code === 'forbidden' || error.code === 'not_found') {
        orca.log(`未能从工作流接口获取状态（${error.code}），将改用列表结果中的状态`)
        ctx.statusCache.set(cacheKey, {
          expiresAt: Date.now() + STATUS_CACHE_TTL_MS,
          statuses: []
        })
        return { ok: true, data: { statuses: [], source: 'empty' } }
      }
      orca.log(`获取状态列表失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('yunxiao.searchWorkitems', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const projectId = typeof input?.projectId === 'string' ? input.projectId.trim() : ''
    if (!projectId) {
      return {
        ok: false,
        error: {
          code: 'invalid_input',
          message: '请先选择一个云效项目。',
          retryable: false
        }
      }
    }

    try {
      let userId: string | null = null
      if (input.preset === 'assignedToMe' || input.preset === 'createdByMe') {
        const user = await ctx.ensureCurrentUser(creds.token, creds.apiBaseUrl, signal)
        userId = user.id
      }
      const perPage = input.perPage ? Math.min(200, Math.max(5, Math.round(input.perPage))) : creds.pageSize
      const { client } = ctx.getClients(creds.apiBaseUrl)
      const data = await client.searchWorkitems({
        orgId: creds.organizationId,
        token: creds.token,
        projectId,
        category: input.category,
        preset: input.preset,
        sprintId:
          typeof input.sprintId === 'string' && input.sprintId.trim() ? input.sprintId.trim() : null,
        userId,
        statusIds: Array.isArray(input.statusIds) ? input.statusIds : [],
        search: typeof input.search === 'string' ? input.search : '',
        serialNumber:
          typeof input.serialNumber === 'string' && input.serialNumber.trim()
            ? input.serialNumber.trim()
            : undefined,
        orderBy: input.orderBy === 'name' ? 'name' : 'gmtCreate',
        sort: input.sort === 'asc' ? 'asc' : 'desc',
        page:
          typeof input.page === 'number' && Number.isFinite(input.page)
            ? Math.max(1, Math.round(input.page))
            : 1,
        perPage,
        signal
      })
      return {
        ok: true,
        data: {
          ...data,
          items: data.items.map((wi) => enrichWorkitemUrl(wi, creds.webBaseUrl, creds.organizationId))
        }
      }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`搜索工作项失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('yunxiao.getWorkitemDetail', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const workitemId = typeof input?.workitemId === 'string' ? input.workitemId.trim() : ''
    if (!workitemId) {
      return {
        ok: false,
        error: { code: 'invalid_input', message: '缺少工作项 ID。', retryable: false }
      }
    }
    try {
      const { client } = ctx.getClients(creds.apiBaseUrl)
      const detail = await client.getWorkitemDetail(
        creds.organizationId,
        creds.token,
        workitemId,
        signal
      )
      return {
        ok: true,
        data: {
          ...detail,
          webUrl:
            detail.webUrl ??
            buildWorkitemWebUrl(creds.webBaseUrl, creds.organizationId, detail.id)
        }
      }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`获取工作项详情失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('yunxiao.listChildWorkitems', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const projectId = typeof input?.projectId === 'string' ? input.projectId.trim() : ''
    const parentId = typeof input?.parentId === 'string' ? input.parentId.trim() : ''
    if (!projectId || !parentId) return { ok: true, data: { items: [] } }
    try {
      const { client } = ctx.getClients(creds.apiBaseUrl)
      const items = await client.listChildWorkitems(
        creds.organizationId,
        creds.token,
        projectId,
        parentId,
        signal
      )
      return {
        ok: true,
        data: {
          items: items.map((wi) => enrichWorkitemUrl(wi, creds.webBaseUrl, creds.organizationId))
        }
      }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      if (error.code === 'unauthorized') return { ok: false, error }
      return { ok: true, data: { items: [] } }
    }
  })

  orca.panels.handle('yunxiao.copyText', async (input) => {
    const text = typeof input?.text === 'string' ? input.text : ''
    if (!text.trim()) return { ok: false as const, message: '没有可复制的内容。' }
    if (text.length > 128 * 1024) return { ok: false as const, message: '内容过长，无法复制到剪贴板。' }
    try {
      await ctx.writeClipboard(text)
      return { ok: true as const }
    } catch (err) {
      const msg = sanitizeText(err instanceof Error ? err.message : String(err))
      orca.log(`复制失败：${msg}`)
      return { ok: false as const, message: `复制失败：${msg}` }
    }
  })

  orca.panels.handle('yunxiao.listWorkitemTypes', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const projectId = typeof input?.projectId === 'string' ? input.projectId.trim() : ''
    const category = input?.category as WorkitemCategory
    if (!projectId || (category !== 'Req' && category !== 'Task' && category !== 'Bug')) {
      return {
        ok: false,
        error: { code: 'invalid_input', message: '缺少有效的项目 ID 或工作项类型分类。', retryable: false }
      }
    }
    try {
      const { client } = ctx.getClients(creds.apiBaseUrl)
      const types = await client.listWorkitemTypes(
        creds.organizationId,
        projectId,
        category,
        creds.token,
        signal
      )
      return { ok: true, data: { types } }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`获取工作项类型失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('yunxiao.createWorkitem', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const projectId = typeof input?.projectId === 'string' ? input.projectId.trim() : ''
    const workitemTypeId = typeof input?.workitemTypeId === 'string' ? input.workitemTypeId.trim() : ''
    const subject = typeof input?.subject === 'string' ? input.subject.trim() : ''
    if (!projectId || !workitemTypeId || !subject) {
      return {
        ok: false,
        error: { code: 'invalid_input', message: '请选择项目与工作项类型，并填写标题。', retryable: false }
      }
    }
    try {
      const rawAssignee = typeof input?.assignedTo === 'string' ? input.assignedTo.trim() : ''
      const assignedTo =
        rawAssignee || (await ctx.ensureCurrentUser(creds.token, creds.apiBaseUrl, signal)).id
      const { client } = ctx.getClients(creds.apiBaseUrl)
      const created = await client.createWorkitem({
        orgId: creds.organizationId,
        token: creds.token,
        projectId,
        workitemTypeId,
        assignedTo,
        subject,
        description: typeof input?.description === 'string' ? input.description : undefined,
        sprint: typeof input?.sprint === 'string' ? input.sprint : undefined,
        parentId: typeof input?.parentId === 'string' ? input.parentId : undefined,
        priority: typeof input?.priority === 'string' ? input.priority : undefined,
        signal
      })
      orca.log(`已创建云效工作项 ${created.serialNumber}`)
      return { ok: true, data: enrichWorkitemUrl(created, creds.webBaseUrl, creds.organizationId) }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`创建工作项失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('yunxiao.createComment', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const workitemId = typeof input?.workitemId === 'string' ? input.workitemId.trim() : ''
    const content = typeof input?.content === 'string' ? input.content.trim() : ''
    if (!workitemId || !content) {
      return {
        ok: false,
        error: { code: 'invalid_input', message: '请填写评论内容。', retryable: false }
      }
    }
    try {
      const { client } = ctx.getClients(creds.apiBaseUrl)
      const res = await client.createWorkitemComment({
        orgId: creds.organizationId,
        token: creds.token,
        workitemId,
        content,
        signal
      })
      orca.log(`已发表评论到工作项 ${workitemId}`)
      return { ok: true, data: res }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`发表评论失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('yunxiao.listSprints', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const projectId = typeof input?.projectId === 'string' ? input.projectId.trim() : ''
    if (!projectId) return { ok: true, data: { sprints: [] } }
    try {
      const { client } = ctx.getClients(creds.apiBaseUrl)
      const sprints = await client.listSprints(creds.organizationId, projectId, creds.token, signal)
      return { ok: true, data: { sprints } }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      if (error.code === 'unauthorized') return { ok: false, error }
      if (error.code === 'forbidden' || error.code === 'not_found') {
        return { ok: true, data: { sprints: [] } }
      }
      orca.log(`获取迭代列表失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('yunxiao.listMembers', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const query = typeof input?.query === 'string' ? input.query.trim() : ''
    const cacheKey = `${creds.organizationId}:${query}`
    const cached = ctx.membersCache.get(cacheKey)
    if (cached && cached.expiresAt > Date.now()) {
      return { ok: true, data: { members: cached.members } }
    }
    try {
      const { client } = ctx.getClients(creds.apiBaseUrl)
      const members = await client.listOrgMembers(
        creds.organizationId,
        creds.token,
        query || undefined,
        signal
      )
      ctx.membersCache.set(cacheKey, { expiresAt: Date.now() + MEMBERS_CACHE_TTL_MS, members })
      return { ok: true, data: { members } }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      if (error.code === 'unauthorized') return { ok: false, error }
      if (error.code === 'forbidden' || error.code === 'not_found') {
        const user = await ctx.readStoredUser()
        const fallback: YunxiaoOrgMember[] = user ? [{ userId: user.id, name: user.name }] : []
        return { ok: true, data: { members: fallback } }
      }
      orca.log(`获取组织成员失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('yunxiao.updateWorkitem', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const workitemId = typeof input?.workitemId === 'string' ? input.workitemId.trim() : ''
    if (!workitemId) {
      return {
        ok: false,
        error: { code: 'invalid_input', message: '缺少工作项 ID。', retryable: false }
      }
    }
    try {
      const { client } = ctx.getClients(creds.apiBaseUrl)
      const res = await client.updateWorkitem({
        orgId: creds.organizationId,
        token: creds.token,
        workitemId,
        status: input.status,
        assignedTo: input.assignedTo,
        subject: input.subject,
        description: input.description,
        sprint: input.sprint,
        signal
      })
      orca.log(`已更新工作项 ${workitemId}`)
      return { ok: true, data: res }
    } catch (err) {
      const error = toYunxiaoError(err, creds.token)
      orca.log(`更新工作项失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('yunxiao.resolveContext', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const { client, codeupClient } = ctx.getClients(creds.apiBaseUrl)
    const branch = typeof input?.branch === 'string' ? input.branch.trim() : ''
    const serial = typeof input?.serial === 'string' ? input.serial.trim().toUpperCase() : ''
    const projectId = typeof input?.projectId === 'string' ? input.projectId.trim() : ''
    const repoId = typeof input?.repoId === 'string' ? input.repoId.trim() : ''

    let workitem: WorkItemSummary | null = null
    let pullRequest: CodeupChangeRequest | null = null

    if (serial && projectId) {
      for (const category of ['Req', 'Task', 'Bug'] as WorkitemCategory[]) {
        try {
          const res = await client.searchWorkitems({
            orgId: creds.organizationId,
            token: creds.token,
            projectId,
            category,
            preset: 'all',
            statusIds: [],
            search: '',
            serialNumber: serial,
            orderBy: 'gmtCreate',
            sort: 'desc',
            page: 1,
            perPage: 5,
            signal
          })
          const exact = res.items.find((i) => i.serialNumber.toUpperCase() === serial)
          if (exact) {
            workitem = enrichWorkitemUrl(exact, creds.webBaseUrl, creds.organizationId)
            break
          }
        } catch (err) {
          const mapped = toYunxiaoError(err, creds.token)
          if (mapped.code === 'unauthorized') return { ok: false, error: mapped }
        }
      }
    }

    if (branch) {
      try {
        const res = await codeupClient.listChangeRequests(creds.organizationId, creds.token, {
          repoId: repoId || null,
          state: 'opened',
          role: 'all',
          search: '',
          page: 1,
          perPage: 30,
          signal
        })
        pullRequest = res.items.find((pr) => pr.sourceBranch === branch) ?? null
      } catch (err) {
        const mapped = toYunxiaoError(err, creds.token)
        if (mapped.code === 'unauthorized') return { ok: false, error: mapped }
      }
    }

    return { ok: true, data: { workitem, pullRequest } }
  })

  orca.panels.handle('yunxiao.runDiagnostics', async (_input, { signal }) => {
    const items: DiagnosticCheckItem[] = []
    const creds = await ctx.readCredentials()
    const { client, codeupClient, flowClient } = ctx.getClients(creds.apiBaseUrl)

    if (!creds.organizationId || !creds.token) {
      items.push({
        id: 'auth-config',
        group: 'auth',
        name: '云效凭据配置',
        status: 'fail',
        detail: '尚未配置组织 ID 或个人访问令牌。',
        hint: '请先在连接表单中填入组织 ID 与 PAT。'
      })
      return { items, checkedAt: Date.now() }
    }

    try {
      const user = await client.getCurrentUser(creds.token, signal)
      items.push({
        id: 'auth-user',
        group: 'auth',
        name: '组织用户身份校验',
        status: 'ok',
        detail: `已认证：${user.name}`
      })
    } catch (err) {
      const mapped = toYunxiaoError(err, creds.token)
      items.push({
        id: 'auth-user',
        group: 'auth',
        name: '组织用户身份校验',
        status: 'fail',
        detail: mapped.message,
        hint: '需要「组织管理：用户只读」权限及有效 PAT。'
      })
    }

    try {
      const projects = await client.listAllProjects(creds.organizationId, creds.token, undefined, signal)
      items.push({
        id: 'projex-projects',
        group: 'projex',
        name: 'Projex 项目与工作项只读',
        status: projects.length > 0 ? 'ok' : 'warn',
        detail: `可访问 ${projects.length} 个项目`,
        ...(projects.length === 0 ? { hint: '当前组织未返回可访问项目。' } : {})
      })
    } catch (err) {
      const mapped = toYunxiaoError(err, creds.token)
      items.push({
        id: 'projex-projects',
        group: 'projex',
        name: 'Projex 项目与工作项只读',
        status: 'fail',
        detail: mapped.message,
        hint: '请确认 PAT 勾选「项目协作：项目/工作项只读」。'
      })
    }

    try {
      const members = await client.listOrgMembers(creds.organizationId, creds.token, undefined, signal)
      items.push({
        id: 'projex-members',
        group: 'projex',
        name: '组织成员读取',
        status: 'ok',
        detail: `已读取 ${members.length} 位组织成员`
      })
    } catch (err) {
      const mapped = toYunxiaoError(err, creds.token)
      items.push({
        id: 'projex-members',
        group: 'projex',
        name: '组织成员读取',
        status: mapped.code === 'forbidden' ? 'warn' : 'fail',
        detail: mapped.message,
        hint: '缺少时指派负责人和选择评审人将自动降级为仅当前用户。'
      })
    }

    try {
      const repos = await codeupClient.listRepositories(creds.organizationId, creds.token, {}, signal)
      items.push({
        id: 'codeup-repos',
        group: 'codeup',
        name: 'Codeup 代码库与 PR 只读',
        status: 'ok',
        detail: `可访问 ${repos.length} 个代码库`
      })
    } catch (err) {
      const mapped = toYunxiaoError(err, creds.token)
      items.push({
        id: 'codeup-repos',
        group: 'codeup',
        name: 'Codeup 代码库与 PR 只读',
        status: mapped.code === 'forbidden' ? 'warn' : 'fail',
        detail: mapped.message,
        hint: '如需 PR 评审/合并，请开通「代码管理：代码库只读 + 合并请求读写」。'
      })
    }

    try {
      const pipes = await flowClient.listPipelines(creds.organizationId, creds.token, {
        page: 1,
        perPage: 10,
        signal
      })
      items.push({
        id: 'flow-pipelines',
        group: 'flow',
        name: 'Flow 流水线只读',
        status: 'ok',
        detail: `已检测到 ${pipes.pagination.total ?? pipes.items.length} 条流水线`
      })
    } catch (err) {
      const mapped = toYunxiaoError(err, creds.token)
      items.push({
        id: 'flow-pipelines',
        group: 'flow',
        name: 'Flow 流水线只读',
        status: mapped.code === 'forbidden' ? 'warn' : 'fail',
        detail: mapped.message,
        hint: '如需查看日志和触发运行，请开通「流水线：读写/运行权限」。'
      })
    }

    const recommendedCaps = [
      'agent:read',
      'agent:launch',
      'terminal:read',
      'notifications:show',
      'history:read',
      'automation:read',
      'automation:write'
    ]
    const missingCaps = recommendedCaps.filter((c) => !ctx.hasCap(c))
    items.push({
      id: 'orca-caps',
      group: 'orca',
      name: 'Orca 插件宿主权限',
      status: missingCaps.length === 0 ? 'ok' : 'warn',
      detail:
        missingCaps.length === 0
          ? `已授权全部 ${orca.grantedCapabilities.length} 项能力`
          : `缺少可选能力：${missingCaps.join(', ')}`,
      ...(missingCaps.length > 0
        ? { hint: '更新并重新批准插件权限后可启用完整 Agent 感知与自动化能力。' }
        : {})
    })

    items.push({
      id: 'orca-hooks-mcp',
      group: 'orca',
      name: 'AI Hooks 与内置 MCP 状态',
      status: 'ok',
      detail: `上下文注入: ${creds.enableHooksEnvInjection ? '开启' : '关闭'} · MCP PAT 桥接: ${creds.enableMcpTokenBridge ? '开启' : '关闭'} · Prompt 自动摘要: ${creds.enablePromptAutoEnrich ? '开启' : '关闭'}`,
      ...(!creds.enableMcpTokenBridge
        ? { hint: '如需让内置 yunxiao MCP Server 开箱即用，可在「多组织与模板」中开启「向 Agent 注入加密 PAT」。' }
        : {})
    })

    return { items, checkedAt: Date.now() }
  })

  orca.panels.handle('yunxiao.generateReport', async (input, { signal }) => {
    const creds = await ctx.readCredentials()
    if (!creds.organizationId || !creds.token) return notConfiguredResult()
    const days = Math.min(31, Math.max(1, Math.round(input?.days || 7)))
    const cutoffMs = Date.now() - days * 24 * 3600 * 1000
    const { client, codeupClient, flowClient } = ctx.getClients(creds.apiBaseUrl)
    const warnings: string[] = []
    let userName: string | null = null
    let userId: string | null = null

    try {
      const user = await ctx.ensureCurrentUser(creds.token, creds.apiBaseUrl, signal)
      userName = user.name
      userId = user.id
    } catch (err) {
      const mapped = toYunxiaoError(err, creds.token)
      if (mapped.code === 'unauthorized') return { ok: false, error: mapped }
      warnings.push(`用户信息读取失败：${mapped.message}`)
    }

    const workitems: WorkItemSummary[] = []
    if (input?.projectId) {
      for (const category of ['Req', 'Task', 'Bug'] as WorkitemCategory[]) {
        try {
          const res = await client.searchWorkitems({
            orgId: creds.organizationId,
            token: creds.token,
            projectId: input.projectId,
            category,
            preset: userId ? 'assignedToMe' : 'all',
            userId,
            statusIds: [],
            search: '',
            orderBy: 'gmtCreate',
            sort: 'desc',
            page: 1,
            perPage: 20,
            signal
          })
          for (const wi of res.items) {
            const ts = wi.gmtModified ?? wi.gmtCreate ?? 0
            if (ts === 0 || ts >= cutoffMs) {
              workitems.push(enrichWorkitemUrl(wi, creds.webBaseUrl, creds.organizationId))
            }
          }
        } catch (err) {
          const mapped = toYunxiaoError(err, creds.token)
          if (mapped.code === 'unauthorized') return { ok: false, error: mapped }
          warnings.push(`工作项（${category}）读取受限：${mapped.message}`)
        }
      }
    }

    let pullRequests: CodeupChangeRequest[] = []
    try {
      const prRes = await codeupClient.listChangeRequests(creds.organizationId, creds.token, {
        repoId: input?.repoId || null,
        state: 'all',
        role: userId ? 'authored' : 'all',
        userId,
        search: '',
        page: 1,
        perPage: 20,
        signal
      })
      pullRequests = prRes.items.filter((pr) => {
        const ts = pr.updateTime ?? pr.createTime ?? 0
        return ts === 0 || ts >= cutoffMs
      })
    } catch (err) {
      const mapped = toYunxiaoError(err, creds.token)
      if (mapped.code === 'unauthorized') return { ok: false, error: mapped }
      warnings.push(`Codeup PR 读取受限：${mapped.message}`)
    }

    const pipelineRuns: FlowPipelineRunSummary[] = []
    const pipelineIds = (input?.pipelineIds ?? []).slice(0, 5)
    for (const pid of pipelineIds) {
      try {
        const runRes = await flowClient.listPipelineRuns(creds.organizationId, creds.token, pid, {
          status: 'all',
          page: 1,
          perPage: 10,
          signal
        })
        const knownName = ctx.pipelineNameCache.get(pid)
        for (const r of runRes.items) {
          const ts = r.startTime ?? r.endTime ?? 0
          if (ts === 0 || ts >= cutoffMs) {
            pipelineRuns.push({
              ...r,
              pipelineName: r.pipelineName ?? knownName ?? pid,
              webUrl: buildPipelineRunWebUrl(creds.webBaseUrl, creds.organizationId, pid, r.runId)
            })
          }
        }
      } catch (err) {
        const mapped = toYunxiaoError(err, creds.token)
        if (mapped.code === 'unauthorized') return { ok: false, error: mapped }
        warnings.push(`流水线 ${pid} 读取受限：${mapped.message}`)
      }
    }

    const markdown = buildDailyWeeklyReportMarkdown({
      days,
      userName,
      workitems,
      pullRequests,
      pipelineRuns
    })

    return {
      ok: true,
      data: {
        days,
        generatedAt: Date.now(),
        workitems,
        pullRequests,
        pipelineRuns,
        markdown,
        warnings
      }
    }
  })

  // --- Multi-org Profiles ---

  orca.panels.handle('yunxiao.listProfiles', async () => ctx.readProfiles())

  orca.panels.handle('yunxiao.saveProfile', async (input) => {
    const label = typeof input?.label === 'string' ? input.label.trim() : ''
    const organizationId = typeof input?.organizationId === 'string' ? input.organizationId.trim() : ''
    const token = typeof input?.token === 'string' ? input.token.trim() : ''
    if (!label || !organizationId) {
      return {
        ok: false,
        error: { code: 'invalid_input', message: '请填写配置名称与组织 ID。', retryable: false }
      }
    }
    const id =
      typeof input?.id === 'string' && input.id.trim()
        ? input.id.trim()
        : `profile-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`

    if (token) {
      const protection = await ctx.readSecretsProtection()
      if (protection === 'unavailable') {
        return {
          ok: false,
          error: {
            code: 'secrets_unavailable',
            message: '系统密钥环不可用，拒绝明文保存令牌。',
            retryable: false
          }
        }
      }
      await orca.secrets.set(profileSecretKey(id), token)
    }

    const current = await ctx.readProfiles()
    const entry: YunxiaoProfile = {
      id,
      label,
      organizationId,
      ...(typeof input?.apiBaseUrl === 'string' && input.apiBaseUrl.trim()
        ? { apiBaseUrl: input.apiBaseUrl.trim() }
        : {}),
      ...(typeof input?.webBaseUrl === 'string' && input.webBaseUrl.trim()
        ? { webBaseUrl: input.webBaseUrl.trim() }
        : {}),
      updatedAt: Date.now()
    }
    const nextProfiles = [entry, ...current.profiles.filter((p) => p.id !== id)]
    await ctx.saveProfiles(nextProfiles, current.activeProfileId ?? id)
    return {
      ok: true,
      data: { profiles: nextProfiles, activeProfileId: current.activeProfileId ?? id }
    }
  })

  orca.panels.handle('yunxiao.switchProfile', async (input, { signal }) => {
    const profileId = typeof input?.profileId === 'string' ? input.profileId.trim() : ''
    const current = await ctx.readProfiles()
    const target = current.profiles.find((p) => p.id === profileId)
    if (!target) {
      return {
        ok: false,
        error: { code: 'not_found', message: '未找到指定的组织配置。', retryable: false }
      }
    }
    const token = await orca.secrets.get(profileSecretKey(profileId))
    if (!token || !token.trim()) {
      return {
        ok: false,
        error: {
          code: 'not_configured',
          message: '该配置尚未保存令牌，请先编辑补充 PAT。',
          retryable: false
        }
      }
    }
    try {
      const { client } = ctx.getClients(target.apiBaseUrl)
      const user = await client.getCurrentUser(token.trim(), signal)
      await orca.secrets.set(SECRET_TOKEN_KEY, token.trim())
      await orca.settings.set('organizationId', target.organizationId)
      await orca.settings.set('apiBaseUrl', target.apiBaseUrl ?? '')
      await orca.settings.set('webBaseUrl', target.webBaseUrl ?? '')
      await orca.storage.set(STORAGE_USER_KEY, user)
      ctx.clearAllCaches()
      ctx.setCachedUser(user)
      const updatedProfiles = current.profiles.map((p) =>
        p.id === profileId ? { ...p, userName: user.name, updatedAt: Date.now() } : p
      )
      await ctx.saveProfiles(updatedProfiles, profileId)
      return {
        ok: true,
        data: {
          organizationId: target.organizationId,
          user,
          profiles: updatedProfiles,
          activeProfileId: profileId
        }
      }
    } catch (err) {
      const error = toYunxiaoError(err, token)
      return { ok: false, error }
    }
  })

  orca.panels.handle('yunxiao.deleteProfile', async (input) => {
    const profileId = typeof input?.profileId === 'string' ? input.profileId.trim() : ''
    const current = await ctx.readProfiles()
    await orca.secrets.delete(profileSecretKey(profileId))
    const nextProfiles = current.profiles.filter((p) => p.id !== profileId)
    const nextActive = current.activeProfileId === profileId ? (nextProfiles[0]?.id ?? null) : current.activeProfileId
    await ctx.saveProfiles(nextProfiles, nextActive)
    return { ok: true, data: { profiles: nextProfiles, activeProfileId: nextActive } }
  })

  // --- Project Context Auto-Bindings ---

  orca.panels.handle('yunxiao.getProjectBindings', async () => ({
    bindings: await ctx.readBindings()
  }))

  orca.panels.handle('yunxiao.saveProjectBinding', async (input) => {
    const b = input?.binding
    if (!b || !b.orcaProjectId?.trim()) {
      return {
        ok: false,
        error: { code: 'invalid_input', message: '缺少 Orca 项目 ID。', retryable: false }
      }
    }
    const bindings = await ctx.readBindings()
    const key = b.orcaProjectId.trim()
    bindings[key] = { ...b, orcaProjectId: key, updatedAt: Date.now() }
    await ctx.saveBindings(bindings)
    return { ok: true, data: { bindings } }
  })

  orca.panels.handle('yunxiao.deleteProjectBinding', async (input) => {
    const key = typeof input?.orcaProjectId === 'string' ? input.orcaProjectId.trim() : ''
    const bindings = await ctx.readBindings()
    delete bindings[key]
    await ctx.saveBindings(bindings)
    return { ok: true, data: { bindings } }
  })
}
