// Shared worker context, credential/profile/binding stores, caches, and host helpers.
import type { OrcaWorkerApi } from 'orca/worker'
import { copyToClipboard as defaultCopyToClipboard } from '../clipboard'
import { createCodeupClient } from '../codeup-client'
import { createDevopsClient } from '../devops-client'
import { createFlowClient } from '../flow-client'
import {
  isLocalHost,
  readGitOriginUrl as defaultReadGitOriginUrl
} from '../git-remote'
import type {
  FlowPipelineRunSummary,
  LinkedWorkspace,
  ProjectBinding,
  PromptTemplates,
  YunxiaoError,
  YunxiaoOrgMember,
  YunxiaoProfile,
  YunxiaoResult,
  YunxiaoStatusOption,
  YunxiaoUser
} from '../protocol'
import { isSafeExternalUrl } from '../task-actions'
import {
  createYunxiaoClient,
  sanitizeText,
  type YunxiaoClientOptions
} from '../yunxiao-client'
import {
  discoverOAuthMetadata,
  isRegionApiBaseUrl,
  normalizeApiBaseUrl,
  oauthBundleToJson,
  parseOAuthBundle,
  requestOAuthTokens,
  type RegionOAuthBundle
} from '../oauth-region'

export const SECRET_TOKEN_KEY = 'yunxiao.pat'
export const SECRET_REGION_OAUTH_KEY = 'yunxiao.regionOAuth'
export const STORAGE_USER_KEY = 'yunxiao.user'
export const STORAGE_WORKSPACE_LINKS_KEY = 'yunxiao.workspaceLinks'
export const STORAGE_PROFILES_KEY = 'yunxiao.profiles'
export const STORAGE_ACTIVE_PROFILE_KEY = 'yunxiao.activeProfileId'
export const STORAGE_PROJECT_BINDINGS_KEY = 'yunxiao.projectBindings'

export const STATUS_CACHE_TTL_MS = 5 * 60 * 1000
export const MEMBERS_CACHE_TTL_MS = 5 * 60 * 1000
export const ALL_RUNS_CACHE_TTL_MS = 45 * 1000
export const PIPELINE_REPOS_CACHE_TTL_MS = 5 * 60 * 1000
export const DEFAULT_PAGE_SIZE = 20

export type WorkerDeps = YunxiaoClientOptions & {
  copyToClipboard?: (text: string) => Promise<void>
  readGitOriginUrl?: (cwd: string) => Promise<string | null>
  pollIntervalMs?: number
}

export type Credentials = {
  organizationId: string
  token: string | null
  pageSize: number
  apiBaseUrl: string
  webBaseUrl: string
  defaultAgent: string
  enableNotifications: boolean
  autoRefreshOnTrigger: boolean
  enableHooksEnvInjection: boolean
  enableMcpTokenBridge: boolean
  enablePromptAutoEnrich: boolean
  promptTemplates: PromptTemplates
}

export type StatusCacheEntry = { expiresAt: number; statuses: YunxiaoStatusOption[] }
export type MembersCacheEntry = { expiresAt: number; members: YunxiaoOrgMember[] }
export type AllRunsCacheEntry = {
  expiresAt: number
  items: FlowPipelineRunSummary[]
  sampledPipelines: number
  totalPipelines: number
}
export type PipelineReposCacheEntry = { expiresAt: number; repoUrls: string[] }
export type WatchedRun = { pipelineId: string; runId: string; pipelineName: string; startedAt: number }

export function profileSecretKey(profileId: string): string {
  return `${SECRET_TOKEN_KEY}.${profileId}`
}

export function parseUser(raw: unknown): YunxiaoUser | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const obj = raw as Record<string, unknown>
  if (typeof obj.id !== 'string' || !obj.id.trim()) return null
  const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name : obj.id
  return { id: obj.id, name }
}

export function clampPageSize(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.min(200, Math.max(5, Math.round(value)))
  }
  return DEFAULT_PAGE_SIZE
}

export function notConfiguredResult<T>(): YunxiaoResult<T> {
  return {
    ok: false,
    error: {
      code: 'not_configured',
      message: '尚未配置云效组织 ID 或个人访问令牌。',
      retryable: false
    }
  }
}

export function normalizeWorkspaceLinks(raw: unknown): Record<string, LinkedWorkspace[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const result: Record<string, LinkedWorkspace[]> = {}
  for (const [workitemId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!workitemId || !Array.isArray(value)) continue
    const list: LinkedWorkspace[] = []
    const seen = new Set<string>()
    for (const entry of value) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
      const obj = entry as Record<string, unknown>
      const workspaceId = typeof obj.workspaceId === 'string' ? obj.workspaceId.trim() : ''
      if (!workspaceId || seen.has(workspaceId)) continue
      seen.add(workspaceId)
      const item: LinkedWorkspace = {
        workspaceId,
        name: typeof obj.name === 'string' && obj.name.trim() ? obj.name : workspaceId,
        branch: typeof obj.branch === 'string' && obj.branch.trim() ? obj.branch : null,
        projectName:
          typeof obj.projectName === 'string' && obj.projectName.trim() ? obj.projectName : null,
        linkedAt:
          typeof obj.linkedAt === 'number' && Number.isFinite(obj.linkedAt)
            ? obj.linkedAt
            : Date.now()
      }
      if (typeof obj.workitemSerial === 'string' && obj.workitemSerial.trim()) {
        item.workitemSerial = obj.workitemSerial.trim()
      }
      if (typeof obj.workitemSubject === 'string' && obj.workitemSubject.trim()) {
        item.workitemSubject = obj.workitemSubject.trim()
      }
      list.push(item)
    }
    if (list.length > 0) result[workitemId] = list
  }
  return result
}

export function normalizeProfiles(raw: unknown): YunxiaoProfile[] {
  if (!Array.isArray(raw)) return []
  const list: YunxiaoProfile[] = []
  const seen = new Set<string>()
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
    const o = entry as Record<string, unknown>
    const id = typeof o.id === 'string' ? o.id.trim() : ''
    const organizationId = typeof o.organizationId === 'string' ? o.organizationId.trim() : ''
    if (!id || !organizationId || seen.has(id)) continue
    seen.add(id)
    list.push({
      id,
      label: typeof o.label === 'string' && o.label.trim() ? o.label.trim() : organizationId,
      organizationId,
      ...(typeof o.apiBaseUrl === 'string' && o.apiBaseUrl.trim()
        ? { apiBaseUrl: o.apiBaseUrl.trim() }
        : {}),
      ...(typeof o.webBaseUrl === 'string' && o.webBaseUrl.trim()
        ? { webBaseUrl: o.webBaseUrl.trim() }
        : {}),
      ...(typeof o.userName === 'string' && o.userName.trim() ? { userName: o.userName.trim() } : {}),
      updatedAt:
        typeof o.updatedAt === 'number' && Number.isFinite(o.updatedAt) ? o.updatedAt : Date.now()
    })
  }
  return list
}

export function normalizeBindings(raw: unknown): Record<string, ProjectBinding> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const result: Record<string, ProjectBinding> = {}
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!key || !val || typeof val !== 'object' || Array.isArray(val)) continue
    const o = val as Record<string, unknown>
    const orcaProjectId =
      typeof o.orcaProjectId === 'string' && o.orcaProjectId.trim() ? o.orcaProjectId.trim() : key
    result[orcaProjectId] = {
      orcaProjectId,
      orcaProjectName: typeof o.orcaProjectName === 'string' ? o.orcaProjectName : null,
      projexProjectId: typeof o.projexProjectId === 'string' ? o.projexProjectId : null,
      codeupRepoId: typeof o.codeupRepoId === 'string' ? o.codeupRepoId : null,
      flowPipelineId: typeof o.flowPipelineId === 'string' ? o.flowPipelineId : null,
      defaultAgent: typeof o.defaultAgent === 'string' ? o.defaultAgent : null,
      updatedAt:
        typeof o.updatedAt === 'number' && Number.isFinite(o.updatedAt) ? o.updatedAt : Date.now()
    }
  }
  return result
}

export function mapHostError(err: unknown, fallbackMessage: string): YunxiaoError {
  const obj = err && typeof err === 'object' ? (err as { code?: unknown; message?: unknown }) : null
  const code = typeof obj?.code === 'string' ? obj.code : ''
  const rawMsg = typeof obj?.message === 'string' ? sanitizeText(obj.message) : ''
  if (code === 'capability_denied' || code === 'consent_required' || code === 'not_permitted') {
    return {
      code: 'forbidden',
      message: '缺少所需的 Orca 插件权限，请重新批准更新插件后重试。',
      retryable: false
    }
  }
  if (code === 'invalid_params') {
    return {
      code: 'invalid_input',
      message: rawMsg || fallbackMessage,
      retryable: false
    }
  }
  if (code === 'unavailable' || code === 'timeout') {
    return {
      code: 'network_error',
      message: rawMsg || 'Orca 宿主服务暂不可用，请稍后重试。',
      retryable: true
    }
  }
  return {
    code: 'api_error',
    message: rawMsg || fallbackMessage,
    retryable: false
  }
}

export type WorkerContext = {
  orca: OrcaWorkerApi
  deps: WorkerDeps
  statusCache: Map<string, StatusCacheEntry>
  membersCache: Map<string, MembersCacheEntry>
  pipelineNameCache: Map<string, string>
  allRunsCache: Map<string, AllRunsCacheEntry>
  pipelineRepoUrlsCache: Map<string, PipelineReposCacheEntry>
  watchedRuns: Map<string, WatchedRun>
  getCachedUser(): YunxiaoUser | null
  setCachedUser(user: YunxiaoUser | null): void
  clearAllCaches(): void
  hasCap(cap: string): boolean
  getClients(apiBaseUrl?: string): {
    client: ReturnType<typeof createYunxiaoClient>
    codeupClient: ReturnType<typeof createCodeupClient>
    flowClient: ReturnType<typeof createFlowClient>
    devopsClient: ReturnType<typeof createDevopsClient>
  }
  writeClipboard(text: string): Promise<void>
  readGitOrigin(cwd: string): Promise<string | null>
  readSecretsProtection(): Promise<'os-keyring' | 'unavailable'>
  readCredentials(): Promise<Credentials>
  readStoredUser(): Promise<YunxiaoUser | null>
  ensureCurrentUser(token: string, apiBaseUrl?: string, signal?: AbortSignal): Promise<YunxiaoUser>
  readWorkspaceLinks(): Promise<Record<string, LinkedWorkspace[]>>
  saveWorkspaceLinks(links: Record<string, LinkedWorkspace[]>): Promise<void>
  upsertWorkspaceLink(
    workitemId: string,
    link: LinkedWorkspace
  ): Promise<Record<string, LinkedWorkspace[]>>
  readProfiles(): Promise<{ profiles: YunxiaoProfile[]; activeProfileId: string | null }>
  saveProfiles(profiles: YunxiaoProfile[], activeProfileId: string | null): Promise<void>
  readBindings(): Promise<Record<string, ProjectBinding>>
  saveBindings(bindings: Record<string, ProjectBinding>): Promise<void>
  readFocusedWorkspaceMeta(): Promise<{
    workspaceId: string | null
    branch: string | null
    workspaceName: string | null
    projectName: string | null
    workspacePath: string | null
    hostId: string | null
    remoteUrl: string | null
  }>
  updateStatusBar(patch: {
    text?: string
    icon?: 'layers' | 'bot' | 'warning' | 'error' | 'check' | 'branch' | 'rocket' | 'upload'
    tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger'
    tooltip?: string
    visible?: boolean
  }): Promise<void>
  notifyIfEnabled(title: string, body?: string): Promise<void>
  watchPipelineRun(run: Omit<WatchedRun, 'startedAt'>): void
  stopAllBackgroundTimers(): void
}

let activeStopFn: (() => void) | null = null

export function registerWorkerStopper(fn: () => void): void {
  activeStopFn = fn
}

export function stopActiveWorker(): void {
  if (activeStopFn) {
    activeStopFn()
    activeStopFn = null
  }
}

export function createWorkerContext(orca: OrcaWorkerApi, deps: WorkerDeps): WorkerContext {
  const statusCache = new Map<string, StatusCacheEntry>()
  const membersCache = new Map<string, MembersCacheEntry>()
  const pipelineNameCache = new Map<string, string>()
  const allRunsCache = new Map<string, AllRunsCacheEntry>()
  const pipelineRepoUrlsCache = new Map<string, PipelineReposCacheEntry>()
  const watchedRuns = new Map<string, WatchedRun>()
  let cachedUser: YunxiaoUser | null = null
  let cachedClientsKey = ''
  let cachedClients: ReturnType<WorkerContext['getClients']> | null = null
  let watchTimer: ReturnType<typeof setInterval> | null = null

  const writeClipboard = deps.copyToClipboard ?? defaultCopyToClipboard
  const readGitOrigin = deps.readGitOriginUrl ?? defaultReadGitOriginUrl

  const getClients = (apiBaseUrl?: string) => {
    const safeCustom = isSafeExternalUrl(apiBaseUrl)
    const effectiveBase = deps.baseUrl ?? safeCustom ?? undefined
    const key = effectiveBase ?? '__default__'
    if (cachedClients && cachedClientsKey === key) return cachedClients
    const opts: YunxiaoClientOptions = {
      fetchFn: deps.fetchFn,
      baseUrl: effectiveBase,
      timeoutMs: deps.timeoutMs,
      retryDelayMs: deps.retryDelayMs
    }
    cachedClientsKey = key
    cachedClients = {
      client: createYunxiaoClient(opts),
      codeupClient: createCodeupClient(opts),
      flowClient: createFlowClient(opts),
      devopsClient: createDevopsClient(opts)
    }
    return cachedClients
  }

  const clearAllCaches = () => {
    statusCache.clear()
    membersCache.clear()
    pipelineNameCache.clear()
    allRunsCache.clear()
    pipelineRepoUrlsCache.clear()
    cachedUser = null
    cachedClientsKey = ''
    cachedClients = null
  }

  const hasCap = (cap: string): boolean => {
    const list = orca.grantedCapabilities
    return Array.isArray(list) ? list.includes(cap) : false
  }

  const readSecretsProtection = async (): Promise<'os-keyring' | 'unavailable'> => {
    if (!orca.host.has('secrets.protection')) return 'os-keyring'
    try {
      const result = await orca.host.call('secrets.protection')
      return result.status === 'unavailable' ? 'unavailable' : 'os-keyring'
    } catch {
      return 'unavailable'
    }
  }

  let oauthRefreshInFlight: Promise<RegionOAuthBundle | null> | null = null

  const readCredentials = async (): Promise<Credentials> => {
    const [allSettings, storedPat] = await Promise.all([
      orca.settings.get(),
      orca.secrets.get(SECRET_TOKEN_KEY)
    ])
    const rawOrg = allSettings?.organizationId
    const rawApi = allSettings?.apiBaseUrl
    const rawWeb = allSettings?.webBaseUrl
    const rawAgent = allSettings?.defaultAgent
    const apiBaseUrl = typeof rawApi === 'string' ? rawApi.trim() : ''
    const region = isRegionApiBaseUrl(apiBaseUrl)

    let token: string | null = storedPat && storedPat.trim() ? storedPat.trim() : null
    if (region) {
      try {
        const rawOauth = await orca.secrets.get(SECRET_REGION_OAUTH_KEY)
        let bundle: RegionOAuthBundle | null = null
        if (rawOauth) {
          try {
            bundle = parseOAuthBundle(JSON.parse(rawOauth))
          } catch {
            bundle = null
          }
        }
        if (bundle && normalizeApiBaseUrl(bundle.apiBaseUrl) === normalizeApiBaseUrl(apiBaseUrl)) {
          if (bundle.expiresAt - 60_000 > Date.now()) {
            token = bundle.accessToken
          } else {
            if (!oauthRefreshInFlight) {
              oauthRefreshInFlight = (async () => {
                try {
                  const meta = await discoverOAuthMetadata(apiBaseUrl)
                  const next = await requestOAuthTokens({
                    tokenEndpoint: meta.token_endpoint,
                    grantType: 'refresh_token',
                    clientId: bundle.clientId,
                    refreshToken: bundle.refreshToken
                  })
                  if (!next.refreshToken) return null
                  const updated: RegionOAuthBundle = {
                    ...bundle!,
                    accessToken: next.accessToken,
                    refreshToken: next.refreshToken,
                    expiresAt: Date.now() + next.expiresIn * 1000
                  }
                  await orca.secrets.set(SECRET_REGION_OAUTH_KEY, JSON.stringify(oauthBundleToJson(updated)))
                  return updated
                } catch {
                  return null
                }
              })().finally(() => {
                oauthRefreshInFlight = null
              })
            }
            const refreshed = await oauthRefreshInFlight
            if (refreshed) token = refreshed.accessToken
          }
        }
      } catch {
        // Fall back to a manually supplied PAT if OAuth bundle cannot be read or refreshed.
      }
    }

    return {
      organizationId:
        typeof rawOrg === 'string' && rawOrg.trim() ? rawOrg.trim() : region ? 'region' : '',
      token,
      pageSize: clampPageSize(allSettings?.pageSize),
      apiBaseUrl,
      webBaseUrl:
        typeof rawWeb === 'string' && rawWeb.trim()
          ? rawWeb.trim()
          : region
            ? apiBaseUrl
            : '',
      defaultAgent: typeof rawAgent === 'string' && rawAgent.trim() ? rawAgent.trim() : 'claude',
      enableNotifications: allSettings?.enableNotifications !== false,
      autoRefreshOnTrigger: allSettings?.autoRefreshOnTrigger !== false,
      enableHooksEnvInjection: allSettings?.enableHooksEnvInjection !== false,
      enableMcpTokenBridge: allSettings?.enableMcpTokenBridge === true,
      enablePromptAutoEnrich: allSettings?.enablePromptAutoEnrich === true,
      promptTemplates: {
        workitem:
          typeof allSettings?.promptTemplateWorkitem === 'string'
            ? allSettings.promptTemplateWorkitem
            : '',
        review:
          typeof allSettings?.promptTemplateReview === 'string'
            ? allSettings.promptTemplateReview
            : '',
        debug:
          typeof allSettings?.promptTemplateDebug === 'string'
            ? allSettings.promptTemplateDebug
            : ''
      }
    }
  }

  const readStoredUser = async (): Promise<YunxiaoUser | null> => {
    if (cachedUser) return cachedUser
    const stored = await orca.storage.get(STORAGE_USER_KEY)
    const parsed = parseUser(stored)
    if (parsed) cachedUser = parsed
    return parsed
  }

  const ensureCurrentUser = async (
    token: string,
    apiBaseUrl?: string,
    signal?: AbortSignal
  ): Promise<YunxiaoUser> => {
    const existing = await readStoredUser()
    if (existing) return existing
    const fetched = await getClients(apiBaseUrl).client.getCurrentUser(token, signal)
    cachedUser = fetched
    await orca.storage.set(STORAGE_USER_KEY, fetched)
    return fetched
  }

  const readWorkspaceLinks = async () =>
    normalizeWorkspaceLinks(await orca.storage.get(STORAGE_WORKSPACE_LINKS_KEY))

  const saveWorkspaceLinks = async (links: Record<string, LinkedWorkspace[]>) => {
    await orca.storage.set(STORAGE_WORKSPACE_LINKS_KEY, links)
  }

  const upsertWorkspaceLink = async (workitemId: string, link: LinkedWorkspace) => {
    const links = await readWorkspaceLinks()
    const existing = links[workitemId] ?? []
    const nextList = [link, ...existing.filter((item) => item.workspaceId !== link.workspaceId)]
    const nextLinks = { ...links, [workitemId]: nextList }
    await saveWorkspaceLinks(nextLinks)
    return nextLinks
  }

  const readProfiles = async () => {
    const [rawProfiles, rawActive] = await Promise.all([
      orca.storage.get(STORAGE_PROFILES_KEY),
      orca.storage.get(STORAGE_ACTIVE_PROFILE_KEY)
    ])
    return {
      profiles: normalizeProfiles(rawProfiles),
      activeProfileId: typeof rawActive === 'string' && rawActive.trim() ? rawActive.trim() : null
    }
  }

  const saveProfiles = async (profiles: YunxiaoProfile[], activeProfileId: string | null) => {
    await orca.storage.set(STORAGE_PROFILES_KEY, profiles)
    if (activeProfileId) {
      await orca.storage.set(STORAGE_ACTIVE_PROFILE_KEY, activeProfileId)
    } else {
      await orca.storage.delete(STORAGE_ACTIVE_PROFILE_KEY)
    }
  }

  const readBindings = async () =>
    normalizeBindings(await orca.storage.get(STORAGE_PROJECT_BINDINGS_KEY))

  const saveBindings = async (bindings: Record<string, ProjectBinding>) => {
    await orca.storage.set(STORAGE_PROJECT_BINDINGS_KEY, bindings)
  }

  const readFocusedWorkspaceMeta = async () => {
    try {
      const ctx = orca.host.has('workspace.readContext')
        ? await orca.host.call('workspace.readContext').catch(() => null)
        : null
      const workspaceId = ctx?.workspaceId?.trim() || null
      const branch = ctx?.branch?.trim() || null
      const workspaceName = ctx?.displayName?.trim() || null
      let projectName: string | null = null
      let workspacePath: string | null = null
      let hostId: string | null = null

      if (workspaceId && orca.host.has('workspace.list')) {
        const wsRes = await orca.host.call('workspace.list').catch(() => null)
        const ws = wsRes?.workspaces.find((w) => w.id === workspaceId)
        if (ws) {
          projectName = ws.project ?? null
          workspacePath = ws.path ?? null
          hostId = ws.hostId ?? null
        }
      }
      const remoteUrl =
        workspacePath && isLocalHost(hostId)
          ? await readGitOrigin(workspacePath).catch(() => null)
          : null
      return { workspaceId, branch, workspaceName, projectName, workspacePath, hostId, remoteUrl }
    } catch {
      return {
        workspaceId: null,
        branch: null,
        workspaceName: null,
        projectName: null,
        workspacePath: null,
        hostId: null,
        remoteUrl: null
      }
    }
  }

  const updateStatusBar: WorkerContext['updateStatusBar'] = async (patch) => {
    if (!orca.host.has('statusBar.update')) return
    try {
      await orca.host.call('statusBar.update', {
        id: 'yunxiao-status',
        ...(patch.text !== undefined ? { text: patch.text.slice(0, 64) } : {}),
        ...(patch.icon ? { icon: patch.icon } : {}),
        ...(patch.tone ? { tone: patch.tone } : {}),
        ...(patch.tooltip !== undefined ? { tooltip: patch.tooltip.slice(0, 256) } : {}),
        ...(patch.visible !== undefined ? { visible: patch.visible } : {})
      })
    } catch {
      // Ignore status bar update failures on hosts without status bar support.
    }
  }

  const notifyIfEnabled = async (title: string, body?: string) => {
    if (!hasCap('notifications:show') || !orca.host.has('notifications.show')) return
    try {
      const creds = await readCredentials()
      if (!creds.enableNotifications) return
      await orca.host.call('notifications.show', { title, ...(body ? { body } : {}) })
    } catch {
      // Ignore notification delivery errors.
    }
  }

  const stopWatchTimer = () => {
    if (watchTimer !== null) {
      clearInterval(watchTimer)
      watchTimer = null
    }
  }

  const pollWatchedRuns = async () => {
    if (watchedRuns.size === 0) {
      stopWatchTimer()
      return
    }
    const creds = await readCredentials()
    if (!creds.organizationId || !creds.token) {
      watchedRuns.clear()
      stopWatchTimer()
      return
    }
    const { flowClient } = getClients(creds.apiBaseUrl)
    for (const [key, item] of Array.from(watchedRuns.entries())) {
      if (Date.now() - item.startedAt > 30 * 60 * 1000) {
        watchedRuns.delete(key)
        continue
      }
      try {
        const detail = await flowClient.getPipelineRunDetail(
          creds.organizationId,
          creds.token,
          item.pipelineId,
          item.runId
        )
        const s = detail.status.toUpperCase()
        if (s !== 'RUNNING' && s !== 'WAITING') {
          watchedRuns.delete(key)
          const ok = s === 'SUCCESS'
          orca.panels.post('yunxiao.pipelineDone', {
            pipelineId: item.pipelineId,
            pipelineName: item.pipelineName,
            runId: item.runId,
            status: detail.status
          })
          await updateStatusBar({
            text: ok ? `CI 通过 #${item.runId}` : `CI ${s} #${item.runId}`,
            icon: ok ? 'check' : 'error',
            tone: ok ? 'success' : 'danger',
            tooltip: `${item.pipelineName} #${item.runId} 已结束：${detail.status}`
          })
          await notifyIfEnabled(
            ok ? `流水线通过：${item.pipelineName}` : `流水线结束（${detail.status}）：${item.pipelineName}`,
            `运行编号 #${item.runId}`
          )
        }
      } catch {
        // Keep watching until next tick or timeout.
      }
    }
    if (watchedRuns.size === 0) stopWatchTimer()
  }

  const watchPipelineRun = (run: Omit<WatchedRun, 'startedAt'>) => {
    const key = `${run.pipelineId}:${run.runId}`
    watchedRuns.set(key, { ...run, startedAt: Date.now() })
    if (watchTimer === null) {
      const intervalMs = deps.pollIntervalMs ?? 15000
      const timer = setInterval(() => {
        void pollWatchedRuns()
      }, intervalMs)
      if (typeof timer === 'object' && timer !== null && 'unref' in timer && typeof timer.unref === 'function') {
        timer.unref()
      }
      watchTimer = timer
    }
  }

  const stopAllBackgroundTimers = () => {
    stopWatchTimer()
    watchedRuns.clear()
    clearAllCaches()
  }

  if (typeof orca.settings?.onDidChange === 'function') {
    orca.settings.onDidChange(({ key }) => {
      if (key === 'organizationId' || key === 'apiBaseUrl') {
        clearAllCaches()
      }
    })
  }

  registerWorkerStopper(stopAllBackgroundTimers)

  return {
    orca,
    deps,
    statusCache,
    membersCache,
    pipelineNameCache,
    allRunsCache,
    pipelineRepoUrlsCache,
    watchedRuns,
    getCachedUser: () => cachedUser,
    setCachedUser: (u) => {
      cachedUser = u
    },
    clearAllCaches,
    hasCap,
    getClients,
    writeClipboard,
    readGitOrigin,
    readSecretsProtection,
    readCredentials,
    readStoredUser,
    ensureCurrentUser,
    readWorkspaceLinks,
    saveWorkspaceLinks,
    upsertWorkspaceLink,
    readProfiles,
    saveProfiles,
    readBindings,
    saveBindings,
    readFocusedWorkspaceMeta,
    updateStatusBar,
    notifyIfEnabled,
    watchPipelineRun,
    stopAllBackgroundTimers
  }
}
