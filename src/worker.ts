// Plugin worker entry: runs all Yunxiao OpenAPI requests, secret management, and clipboard writes.
// Type-only imports from 'orca/worker' and './protocol' (no runtime 'orca' import).

import type { Activate, OrcaWorkerApi } from 'orca/worker'
import { copyToClipboard as defaultCopyToClipboard } from './clipboard'
import { createCodeupClient } from './codeup-client'
import { createFlowClient } from './flow-client'
import {
  matchCodeupRepository,
  readGitOriginUrl as defaultReadGitOriginUrl
} from './git-remote'
import type {
  CodeupMergeType,
  CodeupRoleFilter,
  CodeupStateFilter,
  ConnectionStatus,
  FlowStatusFilter,
  LinkedWorkspace,
  OrcaProjectOption,
  OrcaWorkspaceOption,
  WorkitemCategory,
  YunxiaoError,
  YunxiaoOrgMember,
  YunxiaoResult,
  YunxiaoStatusOption,
  YunxiaoUser
} from './protocol'
import {
  createYunxiaoClient,
  sanitizeText,
  toYunxiaoError,
  type YunxiaoClientOptions
} from './yunxiao-client'

export const SECRET_TOKEN_KEY = 'yunxiao.pat'
export const STORAGE_USER_KEY = 'yunxiao.user'
export const STORAGE_WORKSPACE_LINKS_KEY = 'yunxiao.workspaceLinks'

const STATUS_CACHE_TTL_MS = 5 * 60 * 1000
const MEMBERS_CACHE_TTL_MS = 5 * 60 * 1000
const DEFAULT_PAGE_SIZE = 20
const MAX_ALL_PIPELINES_FANOUT = 30
const ALL_PIPELINES_CONCURRENCY = 6

type StatusCacheEntry = {
  expiresAt: number
  statuses: YunxiaoStatusOption[]
}

type MembersCacheEntry = {
  expiresAt: number
  members: YunxiaoOrgMember[]
}

let statusCache = new Map<string, StatusCacheEntry>()
let membersCache = new Map<string, MembersCacheEntry>()
let pipelineNameCache = new Map<string, string>()
let cachedUser: YunxiaoUser | null = null

export type WorkerDeps = YunxiaoClientOptions & {
  copyToClipboard?: (text: string) => Promise<void>
  readGitOriginUrl?: (cwd: string) => Promise<string | null>
}

function parseUser(raw: unknown): YunxiaoUser | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const obj = raw as Record<string, unknown>
  if (typeof obj.id !== 'string' || !obj.id.trim()) return null
  const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name : obj.id
  return { id: obj.id, name }
}

function clampPageSize(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.min(200, Math.max(5, Math.round(value)))
  }
  return DEFAULT_PAGE_SIZE
}

async function readSecretsProtection(orca: OrcaWorkerApi): Promise<'os-keyring' | 'unavailable'> {
  if (!orca.host.has('secrets.protection')) {
    return 'os-keyring'
  }
  try {
    const result = await orca.host.call('secrets.protection')
    return result.status === 'unavailable' ? 'unavailable' : 'os-keyring'
  } catch {
    return 'unavailable'
  }
}

async function readCredentials(orca: OrcaWorkerApi): Promise<{
  organizationId: string
  token: string | null
  pageSize: number
}> {
  const [allSettings, token] = await Promise.all([
    orca.settings.get(),
    orca.secrets.get(SECRET_TOKEN_KEY)
  ])
  const rawOrg = allSettings?.organizationId
  const organizationId = typeof rawOrg === 'string' ? rawOrg.trim() : ''
  const pageSize = clampPageSize(allSettings?.pageSize)
  return {
    organizationId,
    token: token && token.trim() ? token.trim() : null,
    pageSize
  }
}

async function readStoredUser(orca: OrcaWorkerApi): Promise<YunxiaoUser | null> {
  if (cachedUser) return cachedUser
  const stored = await orca.storage.get(STORAGE_USER_KEY)
  const parsed = parseUser(stored)
  if (parsed) cachedUser = parsed
  return parsed
}

function notConfiguredResult<T>(): YunxiaoResult<T> {
  return {
    ok: false,
    error: {
      code: 'not_configured',
      message: '尚未配置云效组织 ID 或个人访问令牌。',
      retryable: false
    }
  }
}

function normalizeWorkspaceLinks(raw: unknown): Record<string, LinkedWorkspace[]> {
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
        projectName: typeof obj.projectName === 'string' && obj.projectName.trim() ? obj.projectName : null,
        linkedAt: typeof obj.linkedAt === 'number' && Number.isFinite(obj.linkedAt) ? obj.linkedAt : Date.now()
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

async function readWorkspaceLinks(orca: OrcaWorkerApi): Promise<Record<string, LinkedWorkspace[]>> {
  const raw = await orca.storage.get(STORAGE_WORKSPACE_LINKS_KEY)
  return normalizeWorkspaceLinks(raw)
}

async function saveWorkspaceLinks(
  orca: OrcaWorkerApi,
  links: Record<string, LinkedWorkspace[]>
): Promise<void> {
  await orca.storage.set(STORAGE_WORKSPACE_LINKS_KEY, links)
}

function mapHostError(err: unknown, fallbackMessage: string): YunxiaoError {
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

async function upsertWorkspaceLink(
  orca: OrcaWorkerApi,
  workitemId: string,
  link: LinkedWorkspace
): Promise<Record<string, LinkedWorkspace[]>> {
  const links = await readWorkspaceLinks(orca)
  const existing = links[workitemId] ?? []
  const nextList = [link, ...existing.filter((item) => item.workspaceId !== link.workspaceId)]
  const nextLinks = { ...links, [workitemId]: nextList }
  await saveWorkspaceLinks(orca, nextLinks)
  return nextLinks
}

export function createActivate(deps: WorkerDeps = {}): Activate {
  const clientOpts: YunxiaoClientOptions = {
    fetchFn: deps.fetchFn,
    baseUrl: deps.baseUrl,
    timeoutMs: deps.timeoutMs
  }
  const client = createYunxiaoClient(clientOpts)
  const codeupClient = createCodeupClient(clientOpts)
  const flowClient = createFlowClient(clientOpts)
  const writeClipboard = deps.copyToClipboard ?? defaultCopyToClipboard
  const readGitOrigin = deps.readGitOriginUrl ?? defaultReadGitOriginUrl

  return function activate(orca: OrcaWorkerApi): void {
    statusCache = new Map()
    membersCache = new Map()
    pipelineNameCache = new Map()
    cachedUser = null

    async function readFocusedWorkspaceMeta(): Promise<{
      branch: string | null
      workspaceName: string | null
      projectName: string | null
      remoteUrl: string | null
    }> {
      try {
        const ctx = orca.host.has('workspace.readContext')
          ? await orca.host.call('workspace.readContext').catch(() => null)
          : null
        const branch = ctx?.branch?.trim() || null
        const workspaceName = ctx?.displayName?.trim() || null
        let projectName: string | null = null
        let workspacePath: string | null = null

        if (ctx?.workspaceId && orca.host.has('workspace.list')) {
          const wsRes = await orca.host.call('workspace.list').catch(() => null)
          const ws = wsRes?.workspaces.find((w) => w.id === ctx.workspaceId)
          if (ws) {
            projectName = ws.project ?? null
            workspacePath = ws.path ?? null
          }
        }
        const remoteUrl = workspacePath ? await readGitOrigin(workspacePath).catch(() => null) : null
        return { branch, workspaceName, projectName, remoteUrl }
      } catch {
        return { branch: null, workspaceName: null, projectName: null, remoteUrl: null }
      }
    }

    async function ensureCurrentUser(token: string, signal?: AbortSignal): Promise<YunxiaoUser> {
      const existing = await readStoredUser(orca)
      if (existing) return existing
      const fetched = await client.getCurrentUser(token, signal)
      cachedUser = fetched
      await orca.storage.set(STORAGE_USER_KEY, fetched)
      return fetched
    }

    orca.panels.handle('yunxiao.getStatus', async (): Promise<ConnectionStatus> => {
      const [secretsProtection, creds, user] = await Promise.all([
        readSecretsProtection(orca),
        readCredentials(orca),
        readStoredUser(orca)
      ])
      return {
        configured: Boolean(creds.organizationId && creds.token),
        organizationId: creds.organizationId,
        hasToken: Boolean(creds.token),
        secretsProtection,
        user: creds.token ? user : null,
        pageSize: creds.pageSize
      }
    })

    orca.panels.handle('yunxiao.connect', async (input, { signal }) => {
      const organizationId = typeof input?.organizationId === 'string' ? input.organizationId.trim() : ''
      const token = typeof input?.token === 'string' ? input.token.trim() : ''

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

      const protection = await readSecretsProtection(orca)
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
        const user = await client.getCurrentUser(token, signal)
        const projects = await client.listAllProjects(organizationId, token, undefined, signal)

        try {
          await orca.secrets.set(SECRET_TOKEN_KEY, token)
        } catch (err) {
          orca.log(`加密保存令牌失败：${sanitizeText(err instanceof Error ? err.message : String(err), token)}`)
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
        await orca.storage.set(STORAGE_USER_KEY, user)
        cachedUser = user
        statusCache.clear()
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
      await orca.secrets.delete(SECRET_TOKEN_KEY)
      await orca.storage.delete(STORAGE_USER_KEY)
      cachedUser = null
      statusCache.clear()
      membersCache.clear()
      pipelineNameCache.clear()
      orca.log('已断开云效连接并清除令牌')
      return { ok: true as const }
    })

    orca.panels.handle('yunxiao.listProjects', async (input, { signal }) => {
      const creds = await readCredentials(orca)
      if (!creds.organizationId || !creds.token) {
        return notConfiguredResult()
      }
      try {
        const [user, projects] = await Promise.all([
          ensureCurrentUser(creds.token, signal),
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
      const creds = await readCredentials(orca)
      if (!creds.organizationId || !creds.token) {
        return notConfiguredResult()
      }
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
      const cached = statusCache.get(cacheKey)
      if (cached && cached.expiresAt > Date.now()) {
        return { ok: true, data: { statuses: cached.statuses, source: cached.statuses.length > 0 ? 'workflow' : 'empty' } }
      }

      try {
        const statuses = await client.listCategoryStatuses(
          creds.organizationId,
          projectId,
          category,
          creds.token,
          signal
        )
        statusCache.set(cacheKey, {
          expiresAt: Date.now() + STATUS_CACHE_TTL_MS,
          statuses
        })
        return {
          ok: true,
          data: { statuses, source: statuses.length > 0 ? 'workflow' : 'empty' }
        }
      } catch (err) {
        const error = toYunxiaoError(err, creds.token)
        if (error.code === 'unauthorized') {
          return { ok: false, error }
        }
        if (error.code === 'forbidden' || error.code === 'not_found') {
          orca.log(`未能从工作流接口获取状态（${error.code}），将改用列表结果中的状态`)
          statusCache.set(cacheKey, {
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
      const creds = await readCredentials(orca)
      if (!creds.organizationId || !creds.token) {
        return notConfiguredResult()
      }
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
          const user = await ensureCurrentUser(creds.token, signal)
          userId = user.id
        }

        const perPage = input.perPage ? clampPageSize(input.perPage) : creds.pageSize
        const data = await client.searchWorkitems({
          orgId: creds.organizationId,
          token: creds.token,
          projectId,
          category: input.category,
          preset: input.preset,
          sprintId: typeof input.sprintId === 'string' && input.sprintId.trim() ? input.sprintId.trim() : null,
          userId,
          statusIds: Array.isArray(input.statusIds) ? input.statusIds : [],
          search: typeof input.search === 'string' ? input.search : '',
          orderBy: input.orderBy === 'name' ? 'name' : 'gmtCreate',
          sort: input.sort === 'asc' ? 'asc' : 'desc',
          page: typeof input.page === 'number' && Number.isFinite(input.page) ? Math.max(1, Math.round(input.page)) : 1,
          perPage,
          signal
        })
        return { ok: true, data }
      } catch (err) {
        const error = toYunxiaoError(err, creds.token)
        orca.log(`搜索工作项失败（${error.code}）：${error.message}`)
        return { ok: false, error }
      }
    })

    orca.panels.handle('yunxiao.getWorkitemDetail', async (input, { signal }) => {
      const creds = await readCredentials(orca)
      if (!creds.organizationId || !creds.token) {
        return notConfiguredResult()
      }
      const workitemId = typeof input?.workitemId === 'string' ? input.workitemId.trim() : ''
      if (!workitemId) {
        return {
          ok: false,
          error: {
            code: 'invalid_input',
            message: '缺少工作项 ID。',
            retryable: false
          }
        }
      }

      try {
        const detail = await client.getWorkitemDetail(creds.organizationId, creds.token, workitemId, signal)
        return { ok: true, data: detail }
      } catch (err) {
        const error = toYunxiaoError(err, creds.token)
        orca.log(`获取工作项详情失败（${error.code}）：${error.message}`)
        return { ok: false, error }
      }
    })

    orca.panels.handle('yunxiao.copyText', async (input) => {
      const text = typeof input?.text === 'string' ? input.text : ''
      if (!text.trim()) {
        return { ok: false as const, message: '没有可复制的内容。' }
      }
      if (text.length > 128 * 1024) {
        return { ok: false as const, message: '内容过长，无法复制到剪贴板。' }
      }
      try {
        await writeClipboard(text)
        return { ok: true as const }
      } catch (err) {
        const msg = sanitizeText(err instanceof Error ? err.message : String(err))
        orca.log(`复制失败：${msg}`)
        return { ok: false as const, message: `复制失败：${msg}` }
      }
    })

    orca.panels.handle('yunxiao.listWorkitemTypes', async (input, { signal }) => {
      const creds = await readCredentials(orca)
      if (!creds.organizationId || !creds.token) {
        return notConfiguredResult()
      }
      const projectId = typeof input?.projectId === 'string' ? input.projectId.trim() : ''
      const category = input?.category as WorkitemCategory
      if (!projectId || (category !== 'Req' && category !== 'Task' && category !== 'Bug')) {
        return {
          ok: false,
          error: {
            code: 'invalid_input',
            message: '缺少有效的项目 ID 或工作项类型分类。',
            retryable: false
          }
        }
      }
      try {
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
      const creds = await readCredentials(orca)
      if (!creds.organizationId || !creds.token) {
        return notConfiguredResult()
      }
      const projectId = typeof input?.projectId === 'string' ? input.projectId.trim() : ''
      const workitemTypeId = typeof input?.workitemTypeId === 'string' ? input.workitemTypeId.trim() : ''
      const subject = typeof input?.subject === 'string' ? input.subject.trim() : ''
      const description = typeof input?.description === 'string' ? input.description : undefined
      if (!projectId || !workitemTypeId || !subject) {
        return {
          ok: false,
          error: {
            code: 'invalid_input',
            message: '请选择项目与工作项类型，并填写标题。',
            retryable: false
          }
        }
      }
      try {
        const rawAssignee = typeof input?.assignedTo === 'string' ? input.assignedTo.trim() : ''
        const assignedTo = rawAssignee || (await ensureCurrentUser(creds.token, signal)).id
        const created = await client.createWorkitem({
          orgId: creds.organizationId,
          token: creds.token,
          projectId,
          workitemTypeId,
          assignedTo,
          subject,
          description,
          signal
        })
        orca.log(`已创建云效工作项 ${created.serialNumber}`)
        return { ok: true, data: created }
      } catch (err) {
        const error = toYunxiaoError(err, creds.token)
        orca.log(`创建工作项失败（${error.code}）：${error.message}`)
        return { ok: false, error }
      }
    })

    orca.panels.handle('yunxiao.createComment', async (input, { signal }) => {
      const creds = await readCredentials(orca)
      if (!creds.organizationId || !creds.token) {
        return notConfiguredResult()
      }
      const workitemId = typeof input?.workitemId === 'string' ? input.workitemId.trim() : ''
      const content = typeof input?.content === 'string' ? input.content.trim() : ''
      if (!workitemId || !content) {
        return {
          ok: false,
          error: {
            code: 'invalid_input',
            message: '请填写评论内容。',
            retryable: false
          }
        }
      }
      try {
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

    orca.panels.handle('orca.getWorkspaceState', async () => {
      if (!orca.host.has('project.list') || !orca.host.has('workspace.list')) {
        return {
          ok: false,
          error: {
            code: 'forbidden',
            message: '当前 Orca 版本不支持读取项目和工作区列表。',
            retryable: false
          }
        }
      }
      try {
        const [projectRes, workspaceRes, contextRes, storedLinks] = await Promise.all([
          orca.host.call('project.list'),
          orca.host.call('workspace.list'),
          orca.host.has('workspace.readContext')
            ? orca.host.call('workspace.readContext').catch(() => null)
            : Promise.resolve(null),
          readWorkspaceLinks(orca)
        ])

        const projects: OrcaProjectOption[] = projectRes.projects
          .filter((p) => !p.hidden)
          .map((p) => ({
            id: p.id,
            name: p.name,
            kind: p.kind,
            hostId: p.hostId,
            path: p.path
          }))

        const projectNameById = new Map<string, string>()
        for (const p of projectRes.projects) {
          projectNameById.set(p.id, p.name)
        }

        const workspaces: OrcaWorkspaceOption[] = workspaceRes.workspaces.map((w) => ({
          id: w.id,
          name: w.name,
          kind: w.kind,
          projectId: w.projectId ?? null,
          projectName: w.project ?? (w.projectId ? (projectNameById.get(w.projectId) ?? null) : null),
          branch: w.branch ?? null,
          hostId: w.hostId ?? null,
          path: w.path
        }))

        let links = storedLinks
        if (!workspaceRes.truncated) {
          const aliveIds = new Set(workspaces.map((w) => w.id))
          const pruned: Record<string, LinkedWorkspace[]> = {}
          let changed = false
          for (const [workitemId, list] of Object.entries(storedLinks)) {
            const kept = list.filter((item) => aliveIds.has(item.workspaceId))
            if (kept.length !== list.length) changed = true
            if (kept.length > 0) pruned[workitemId] = kept
          }
          if (changed) {
            links = pruned
            await saveWorkspaceLinks(orca, pruned)
          }
        }

        return {
          ok: true,
          data: {
            projects,
            workspaces,
            focusedWorkspaceId: contextRes?.workspaceId ?? null,
            links
          }
        }
      } catch (err) {
        const error = mapHostError(err, '读取 Orca 项目与工作区失败')
        orca.log(`读取 Orca 工作区状态失败（${error.code}）：${error.message}`)
        return { ok: false, error }
      }
    })

    orca.panels.handle('orca.createWorkspaceFromWorkitem', async (input) => {
      if (!orca.host.has('workspace.create')) {
        return {
          ok: false,
          error: {
            code: 'forbidden',
            message: '当前 Orca 版本不支持创建工作区。',
            retryable: false
          }
        }
      }
      const workitemId = typeof input?.workitemId === 'string' ? input.workitemId.trim() : ''
      const projectId = typeof input?.projectId === 'string' ? input.projectId.trim() : ''
      const name = typeof input?.name === 'string' ? input.name.trim() : ''
      if (!workitemId || !projectId || !name) {
        return {
          ok: false,
          error: {
            code: 'invalid_input',
            message: '请选择 Git 项目并填写工作区/分支名。',
            retryable: false
          }
        }
      }

      try {
        const created = await orca.host.call('workspace.create', {
          projectId,
          ...(input.hostId ? { hostId: input.hostId } : {}),
          name,
          ...(input.baseBranch?.trim() ? { baseBranch: input.baseBranch.trim() } : {}),
          ...(input.agent?.trim() ? { agent: input.agent.trim() } : {}),
          ...(input.prompt?.trim() ? { prompt: input.prompt.trim() } : {}),
          ...(input.skipSetup ? { setup: 'skip' as const } : {}),
          open: Boolean(input.open)
        })

        const shouldRecord = input.recordLink !== false
        const workitemSerial =
          typeof input.workitemSerial === 'string' && input.workitemSerial.trim()
            ? input.workitemSerial.trim()
            : undefined
        const workitemSubject =
          typeof input.workitemSubject === 'string' && input.workitemSubject.trim()
            ? input.workitemSubject.trim()
            : undefined
        const link: LinkedWorkspace | null = shouldRecord
          ? {
              workspaceId: created.workspaceId,
              name,
              branch: name,
              projectName: input.projectName?.trim() || null,
              linkedAt: Date.now(),
              ...(workitemSerial ? { workitemSerial } : {}),
              ...(workitemSubject ? { workitemSubject } : {})
            }
          : null
        const links =
          shouldRecord && link
            ? await upsertWorkspaceLink(orca, workitemId, link)
            : await readWorkspaceLinks(orca)
        orca.log(`已创建工作区 ${created.workspaceId}`)
        return {
          ok: true,
          data: {
            workspaceId: created.workspaceId,
            terminalId: created.terminalId ?? null,
            link,
            links
          }
        }
      } catch (err) {
        const error = mapHostError(err, '创建工作区失败')
        orca.log(`创建工作区失败（${error.code}）：${error.message}`)
        return { ok: false, error }
      }
    })

    orca.panels.handle('orca.launchAgentInWorkspace', async (input) => {
      if (!orca.host.has('agent.launch')) {
        return {
          ok: false,
          error: {
            code: 'forbidden',
            message: '当前 Orca 版本不支持启动 Agent。',
            retryable: false
          }
        }
      }
      const workitemId = typeof input?.workitemId === 'string' ? input.workitemId.trim() : ''
      const workspaceId = typeof input?.workspaceId === 'string' ? input.workspaceId.trim() : ''
      const agent = typeof input?.agent === 'string' ? input.agent.trim() : ''
      if (!workitemId || !workspaceId || !agent) {
        return {
          ok: false,
          error: {
            code: 'invalid_input',
            message: '请选择工作区与 Agent。',
            retryable: false
          }
        }
      }

      try {
        const launched = await orca.host.call('agent.launch', {
          workspaceId,
          agent,
          ...(input.prompt?.trim() ? { prompt: input.prompt.trim() } : {})
        })

        let linkName = workspaceId
        let branch: string | null = null
        let projectName: string | null = null
        if (orca.host.has('workspace.list')) {
          try {
            const wsRes = await orca.host.call('workspace.list')
            const ws = wsRes.workspaces.find((item) => item.id === workspaceId)
            if (ws) {
              linkName = ws.name
              branch = ws.branch ?? null
              projectName = ws.project ?? null
            }
          } catch {
            // Keep fallback label when listing fails.
          }
        }

        const shouldRecord = input.recordLink !== false
        const workitemSerial =
          typeof input.workitemSerial === 'string' && input.workitemSerial.trim()
            ? input.workitemSerial.trim()
            : undefined
        const workitemSubject =
          typeof input.workitemSubject === 'string' && input.workitemSubject.trim()
            ? input.workitemSubject.trim()
            : undefined
        const links = shouldRecord
          ? await upsertWorkspaceLink(orca, workitemId, {
              workspaceId,
              name: linkName,
              branch,
              projectName,
              linkedAt: Date.now(),
              ...(workitemSerial ? { workitemSerial } : {}),
              ...(workitemSubject ? { workitemSubject } : {})
            })
          : await readWorkspaceLinks(orca)

        if (input.open && orca.host.has('workspace.open')) {
          await orca.host.call('workspace.open', { workspaceId }).catch(() => undefined)
        }

        orca.log(`已在工作区 ${workspaceId} 启动 ${agent}`)
        return {
          ok: true,
          data: {
            terminalId: launched.terminalId,
            links
          }
        }
      } catch (err) {
        const error = mapHostError(err, '启动 Agent 失败')
        orca.log(`启动 Agent 失败（${error.code}）：${error.message}`)
        return { ok: false, error }
      }
    })

    orca.panels.handle('orca.linkWorkspace', async (input) => {
      const workitemId = typeof input?.workitemId === 'string' ? input.workitemId.trim() : ''
      const workspaceId = typeof input?.workspaceId === 'string' ? input.workspaceId.trim() : ''
      if (!workitemId || !workspaceId) {
        return {
          ok: false,
          error: {
            code: 'invalid_input',
            message: '请选择要关联的工作区。',
            retryable: false
          }
        }
      }

      try {
        let name = workspaceId
        let branch: string | null = null
        let projectName: string | null = null
        if (orca.host.has('workspace.list')) {
          const wsRes = await orca.host.call('workspace.list')
          const ws = wsRes.workspaces.find((item) => item.id === workspaceId)
          if (ws) {
            name = ws.name
            branch = ws.branch ?? null
            projectName = ws.project ?? null
          }
        }
        const workitemSerial =
          typeof input.workitemSerial === 'string' && input.workitemSerial.trim()
            ? input.workitemSerial.trim()
            : undefined
        const workitemSubject =
          typeof input.workitemSubject === 'string' && input.workitemSubject.trim()
            ? input.workitemSubject.trim()
            : undefined
        const links = await upsertWorkspaceLink(orca, workitemId, {
          workspaceId,
          name,
          branch,
          projectName,
          linkedAt: Date.now(),
          ...(workitemSerial ? { workitemSerial } : {}),
          ...(workitemSubject ? { workitemSubject } : {})
        })
        return { ok: true, data: { links } }
      } catch (err) {
        const error = mapHostError(err, '关联工作区失败')
        orca.log(`关联工作区失败（${error.code}）：${error.message}`)
        return { ok: false, error }
      }
    })

    orca.panels.handle('orca.unlinkWorkspace', async (input) => {
      const workitemId = typeof input?.workitemId === 'string' ? input.workitemId.trim() : ''
      const workspaceId = typeof input?.workspaceId === 'string' ? input.workspaceId.trim() : ''
      if (!workitemId || !workspaceId) {
        return {
          ok: false,
          error: {
            code: 'invalid_input',
            message: '缺少要取消关联的工作项或工作区 ID。',
            retryable: false
          }
        }
      }
      const current = await readWorkspaceLinks(orca)
      const existing = current[workitemId] ?? []
      const remaining = existing.filter((item) => item.workspaceId !== workspaceId)
      const nextLinks = { ...current }
      if (remaining.length > 0) nextLinks[workitemId] = remaining
      else delete nextLinks[workitemId]
      await saveWorkspaceLinks(orca, nextLinks)
      return { ok: true, data: { links: nextLinks } }
    })

    orca.panels.handle('orca.openWorkspace', async (input) => {
      if (!orca.host.has('workspace.open')) {
        return {
          ok: false,
          error: {
            code: 'forbidden',
            message: '当前 Orca 版本不支持打开工作区。',
            retryable: false
          }
        }
      }
      const workspaceId = typeof input?.workspaceId === 'string' ? input.workspaceId.trim() : ''
      if (!workspaceId) {
        return {
          ok: false,
          error: {
            code: 'invalid_input',
            message: '缺少工作区 ID。',
            retryable: false
          }
        }
      }
      try {
        await orca.host.call('workspace.open', { workspaceId })
        return { ok: true, data: { opened: true as const } }
      } catch (err) {
        const error = mapHostError(err, '打开工作区失败')
        orca.log(`打开工作区失败（${error.code}）：${error.message}`)
        return { ok: false, error }
      }
    })

    // --- Projex enhancements: sprints, org members, update workitem ---

    orca.panels.handle('yunxiao.listSprints', async (input, { signal }) => {
      const creds = await readCredentials(orca)
      if (!creds.organizationId || !creds.token) return notConfiguredResult()
      const projectId = typeof input?.projectId === 'string' ? input.projectId.trim() : ''
      if (!projectId) {
        return { ok: true, data: { sprints: [] } }
      }
      try {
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
      const creds = await readCredentials(orca)
      if (!creds.organizationId || !creds.token) return notConfiguredResult()
      const query = typeof input?.query === 'string' ? input.query.trim() : ''
      const cacheKey = `${creds.organizationId}:${query}`
      const cached = membersCache.get(cacheKey)
      if (cached && cached.expiresAt > Date.now()) {
        return { ok: true, data: { members: cached.members } }
      }
      try {
        const members = await client.listOrgMembers(creds.organizationId, creds.token, query || undefined, signal)
        membersCache.set(cacheKey, { expiresAt: Date.now() + MEMBERS_CACHE_TTL_MS, members })
        return { ok: true, data: { members } }
      } catch (err) {
        const error = toYunxiaoError(err, creds.token)
        if (error.code === 'unauthorized') return { ok: false, error }
        if (error.code === 'forbidden' || error.code === 'not_found') {
          const user = await readStoredUser(orca)
          const fallback: YunxiaoOrgMember[] = user ? [{ userId: user.id, name: user.name }] : []
          return { ok: true, data: { members: fallback } }
        }
        orca.log(`获取组织成员失败（${error.code}）：${error.message}`)
        return { ok: false, error }
      }
    })

    orca.panels.handle('yunxiao.updateWorkitem', async (input, { signal }) => {
      const creds = await readCredentials(orca)
      if (!creds.organizationId || !creds.token) return notConfiguredResult()
      const workitemId = typeof input?.workitemId === 'string' ? input.workitemId.trim() : ''
      if (!workitemId) {
        return {
          ok: false,
          error: { code: 'invalid_input', message: '缺少工作项 ID。', retryable: false }
        }
      }
      try {
        const res = await client.updateWorkitem({
          orgId: creds.organizationId,
          token: creds.token,
          workitemId,
          status: input.status,
          assignedTo: input.assignedTo,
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

    // --- Codeup (Repos & PR/MR) handlers ---

    orca.panels.handle('codeup.listRepos', async (input, { signal }) => {
      const creds = await readCredentials(orca)
      if (!creds.organizationId || !creds.token) return notConfiguredResult()
      try {
        const [repos, focused] = await Promise.all([
          codeupClient.listRepositories(creds.organizationId, creds.token, { search: input?.search }, signal),
          readFocusedWorkspaceMeta()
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
      const creds = await readCredentials(orca)
      if (!creds.organizationId || !creds.token) return notConfiguredResult()
      const repoId = typeof input?.repoId === 'string' ? input.repoId.trim() : ''
      if (!repoId) {
        return { ok: false, error: { code: 'invalid_input', message: '请选择代码库。', retryable: false } }
      }
      try {
        const branches = await codeupClient.listBranches(creds.organizationId, creds.token, repoId, signal)
        return { ok: true, data: { branches } }
      } catch (err) {
        const error = toYunxiaoError(err, creds.token)
        orca.log(`加载分支失败（${error.code}）：${error.message}`)
        return { ok: false, error }
      }
    })

    orca.panels.handle('codeup.listChangeRequests', async (input, { signal }) => {
      const creds = await readCredentials(orca)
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
          userId = (await ensureCurrentUser(creds.token, signal)).id
        }
        const perPage = input?.perPage ? clampPageSize(input.perPage) : creds.pageSize
        const data = await codeupClient.listChangeRequests(creds.organizationId, creds.token, {
          repoId: typeof input?.repoId === 'string' ? input.repoId : null,
          state,
          role,
          userId,
          search: typeof input?.search === 'string' ? input.search : '',
          page: typeof input?.page === 'number' && Number.isFinite(input.page) ? Math.max(1, Math.round(input.page)) : 1,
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
      const creds = await readCredentials(orca)
      if (!creds.organizationId || !creds.token) return notConfiguredResult()
      const repoId = typeof input?.repoId === 'string' ? input.repoId.trim() : ''
      const localId = typeof input?.localId === 'string' ? input.localId.trim() : ''
      if (!repoId || !localId) {
        return { ok: false, error: { code: 'invalid_input', message: '缺少仓库 ID 或 PR 编号。', retryable: false } }
      }
      try {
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
      const creds = await readCredentials(orca)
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
      const creds = await readCredentials(orca)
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

    orca.panels.handle('codeup.reviewChangeRequest', async (input, { signal }) => {
      const creds = await readCredentials(orca)
      if (!creds.organizationId || !creds.token) return notConfiguredResult()
      const repoId = typeof input?.repoId === 'string' ? input.repoId.trim() : ''
      const localId = typeof input?.localId === 'string' ? input.localId.trim() : ''
      const opinion = input?.opinion === 'NOT_PASS' ? 'NOT_PASS' : 'PASS'
      if (!repoId || !localId) {
        return { ok: false, error: { code: 'invalid_input', message: '缺少仓库 ID 或 PR 编号。', retryable: false } }
      }
      try {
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
      const creds = await readCredentials(orca)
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

    // --- Flow (Pipeline CI/CD) handlers ---

    orca.panels.handle('flow.listPipelines', async (input, { signal }) => {
      const creds = await readCredentials(orca)
      if (!creds.organizationId || !creds.token) return notConfiguredResult()
      try {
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
        const [res, focused] = await Promise.all([listPromise, readFocusedWorkspaceMeta()])
        for (const p of res.items) {
          pipelineNameCache.set(p.id, p.name)
        }
        return {
          ok: true,
          data: {
            items: res.items,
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
      const creds = await readCredentials(orca)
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
        if (pipelineId) {
          const data = await flowClient.listPipelineRuns(
            creds.organizationId,
            creds.token,
            pipelineId,
            { status, page, perPage, signal }
          )
          const knownName = pipelineNameCache.get(pipelineId)
          return {
            ok: true,
            data: {
              items: data.items.map((r) =>
                r.pipelineName || !knownName ? r : { ...r, pipelineName: knownName }
              ),
              pagination: data.pagination
            }
          }
        }

        // Aggregate recent runs across all pipelines (or the caller-supplied filtered subset).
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
          for (const p of allPipes.items) {
            pipelineNameCache.set(p.id, p.name)
          }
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
          const knownName = pipelineNameCache.get(singleId)
          return {
            ok: true,
            data: {
              items: data.items.map((r) =>
                r.pipelineName || !knownName ? r : { ...r, pipelineName: knownName }
              ),
              pagination: data.pagination,
              sampledPipelines: 1,
              totalPipelines: 1
            }
          }
        }

        const totalPipelines = targetIds.length
        const sampledIds = targetIds.slice(0, MAX_ALL_PIPELINES_FANOUT)
        const perPipeline = sampledIds.length <= 10 ? 10 : sampledIds.length <= 20 ? 5 : 3

        const collected: {
          runId: string
          pipelineId: string
          pipelineName?: string | null
          status: string
          triggerMode: number | null
          creator: string | null
          startTime: number | null
          endTime: number | null
        }[] = []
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
                creds.token,
                pid,
                { status, page: 1, perPage: perPipeline, signal }
              )
              succeeded += 1
              const knownName = pipelineNameCache.get(pid)
              for (const r of res.items) {
                collected.push(r.pipelineName || !knownName ? r : { ...r, pipelineName: knownName })
              }
            } catch (err) {
              const mapped = toYunxiaoError(err, creds.token)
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
          if (Number.isFinite(numA) && Number.isFinite(numB) && numB !== numA) {
            return numB - numA
          }
          return b.runId.localeCompare(a.runId)
        })

        const total = collected.length
        const totalPages = total > 0 ? Math.ceil(total / perPage) : 0
        const safePage = totalPages > 0 ? Math.min(page, totalPages) : 1
        const start = (safePage - 1) * perPage
        const items = collected.slice(start, start + perPage)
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
            sampledPipelines: sampledIds.length,
            totalPipelines
          }
        }
      } catch (err) {
        const error = toYunxiaoError(err, creds.token)
        orca.log(`加载流水线运行记录失败（${error.code}）：${error.message}`)
        return { ok: false, error }
      }
    })

    orca.panels.handle('flow.getPipelineRunDetail', async (input, { signal }) => {
      const creds = await readCredentials(orca)
      if (!creds.organizationId || !creds.token) return notConfiguredResult()
      const pipelineId = typeof input?.pipelineId === 'string' ? input.pipelineId.trim() : ''
      const runId = typeof input?.runId === 'string' ? input.runId.trim() : ''
      if (!pipelineId || !runId) {
        return { ok: false, error: { code: 'invalid_input', message: '缺少流水线 ID 或运行 ID。', retryable: false } }
      }
      try {
        const detail = await flowClient.getPipelineRunDetail(
          creds.organizationId,
          creds.token,
          pipelineId,
          runId,
          signal
        )
        return { ok: true, data: detail }
      } catch (err) {
        const error = toYunxiaoError(err, creds.token)
        orca.log(`获取流水线运行详情失败（${error.code}）：${error.message}`)
        return { ok: false, error }
      }
    })

    orca.panels.handle('flow.getPipelineJobLog', async (input, { signal }) => {
      const creds = await readCredentials(orca)
      if (!creds.organizationId || !creds.token) return notConfiguredResult()
      const pipelineId = typeof input?.pipelineId === 'string' ? input.pipelineId.trim() : ''
      const runId = typeof input?.runId === 'string' ? input.runId.trim() : ''
      const jobId = typeof input?.jobId === 'string' ? input.jobId.trim() : ''
      if (!pipelineId || !runId || !jobId) {
        return { ok: false, error: { code: 'invalid_input', message: '缺少日志查询参数。', retryable: false } }
      }
      try {
        const log = await flowClient.getPipelineJobLog(
          creds.organizationId,
          creds.token,
          pipelineId,
          runId,
          jobId,
          signal
        )
        return { ok: true, data: log }
      } catch (err) {
        const error = toYunxiaoError(err, creds.token)
        orca.log(`获取流水线任务日志失败（${error.code}）：${error.message}`)
        return { ok: false, error }
      }
    })

    orca.panels.handle('flow.triggerPipelineRun', async (input, { signal }) => {
      const creds = await readCredentials(orca)
      if (!creds.organizationId || !creds.token) return notConfiguredResult()
      const pipelineId = typeof input?.pipelineId === 'string' ? input.pipelineId.trim() : ''
      if (!pipelineId) {
        return { ok: false, error: { code: 'invalid_input', message: '请选择要触发的流水线。', retryable: false } }
      }
      try {
        const res = await flowClient.triggerPipelineRun(creds.organizationId, creds.token, pipelineId, {
          branch: input.branch,
          comment: input.comment,
          signal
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
      const creds = await readCredentials(orca)
      if (!creds.organizationId || !creds.token) return notConfiguredResult()
      const pipelineId = typeof input?.pipelineId === 'string' ? input.pipelineId.trim() : ''
      const runId = typeof input?.runId === 'string' ? input.runId.trim() : ''
      const jobId = typeof input?.jobId === 'string' ? input.jobId.trim() : ''
      if (!pipelineId || !runId || !jobId) {
        return { ok: false, error: { code: 'invalid_input', message: '缺少重试参数。', retryable: false } }
      }
      try {
        const res = await flowClient.retryPipelineJob(
          creds.organizationId,
          creds.token,
          pipelineId,
          runId,
          jobId,
          signal
        )
        orca.log(`已重试流水线任务 ${jobId}`)
        return { ok: true, data: res }
      } catch (err) {
        const error = toYunxiaoError(err, creds.token)
        orca.log(`重试流水线任务失败（${error.code}）：${error.message}`)
        return { ok: false, error }
      }
    })

    orca.panels.handle('flow.stopPipelineJob', async (input, { signal }) => {
      const creds = await readCredentials(orca)
      if (!creds.organizationId || !creds.token) return notConfiguredResult()
      const pipelineId = typeof input?.pipelineId === 'string' ? input.pipelineId.trim() : ''
      const runId = typeof input?.runId === 'string' ? input.runId.trim() : ''
      const jobId = typeof input?.jobId === 'string' ? input.jobId.trim() : ''
      if (!pipelineId || !runId || !jobId) {
        return { ok: false, error: { code: 'invalid_input', message: '缺少终止参数。', retryable: false } }
      }
      try {
        const res = await flowClient.stopPipelineJob(
          creds.organizationId,
          creds.token,
          pipelineId,
          runId,
          jobId,
          signal
        )
        orca.log(`已终止流水线任务 ${jobId}`)
        return { ok: true, data: res }
      } catch (err) {
        const error = toYunxiaoError(err, creds.token)
        orca.log(`终止流水线任务失败（${error.code}）：${error.message}`)
        return { ok: false, error }
      }
    })
  }
}

export async function deactivate(): Promise<void> {
  statusCache.clear()
  membersCache.clear()
  pipelineNameCache.clear()
  cachedUser = null
}

export default createActivate()
