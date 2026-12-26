// Pure Yunxiao OpenAPI (Central Edition) client. No imports from 'orca' or 'node:*'.

import type {
  PaginationMeta,
  PresetFilter,
  SortDirection,
  SortField,
  WorkItemComment,
  WorkItemDetail,
  WorkItemSummary,
  WorkitemCategory,
  WorkitemTypeOption,
  YunxiaoError,
  YunxiaoErrorCode,
  YunxiaoLabel,
  YunxiaoOrgMember,
  YunxiaoProject,
  YunxiaoSprint,
  YunxiaoStatusOption,
  YunxiaoUser
} from './protocol'
import { formatContentForDisplay } from './richtext'
import { isStrictSerialNumber } from './task-actions'

export const YUNXIAO_BASE_URL = 'https://openapi-rdc.aliyuncs.com'
export const MAX_PAGINATION_WINDOW = 10000
export const REQUEST_TIMEOUT_MS = 20000

const enc = encodeURIComponent

export class YunxiaoApiError extends Error {
  readonly code: YunxiaoErrorCode
  readonly status?: number
  readonly retryable: boolean

  constructor(code: YunxiaoErrorCode, message: string, options?: { status?: number; retryable?: boolean }) {
    super(message)
    this.name = 'YunxiaoApiError'
    this.code = code
    this.status = options?.status
    this.retryable = options?.retryable ?? false
  }
}

export function sanitizeText(text: string, token?: string): string {
  let out = String(text ?? '')
  const trimmedToken = token?.trim()
  if (token && token.length > 0) {
    out = out.split(token).join('[已隐藏令牌]')
  }
  if (trimmedToken && trimmedToken.length > 0 && trimmedToken !== token) {
    out = out.split(trimmedToken).join('[已隐藏令牌]')
  }
  out = out.replace(/pt-[A-Za-z0-9_-]{8,}/g, '[已隐藏令牌]')
  out = out.replace(/x-yunxiao-token\s*[:=]\s*['"]?[^\s'",}]+/gi, 'x-yunxiao-token: [已隐藏令牌]')
  return out
}

export function toYunxiaoError(err: unknown, token?: string): YunxiaoError {
  if (err instanceof YunxiaoApiError) {
    return {
      code: err.code,
      message: sanitizeText(err.message, token),
      retryable: err.retryable
    }
  }
  const message = err instanceof Error ? err.message : String(err)
  return {
    code: 'network_error',
    message: sanitizeText(message || '网络请求失败，请稍后重试。', token),
    retryable: true
  }
}

export function parseTimestamp(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    // Values below 1e11 are treated as Unix seconds (before year 5138 in seconds / year 1973 in ms).
    return value > 0 && value < 1e11 ? Math.round(value * 1000) : Math.round(value)
  }
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return null
    if (/^\d+$/.test(trimmed)) {
      const n = Number(trimmed)
      if (!Number.isFinite(n)) return null
      return n > 0 && n < 1e11 ? Math.round(n * 1000) : Math.round(n)
    }
    const parsed = Date.parse(trimmed)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

type FilterCondition = {
  fieldIdentifier: string
  operator: string
  value: string[]
  toValue: null
  className: string
  format: string
}

export function buildWorkitemConditions(params: {
  search?: string
  serialNumber?: string
  parentId?: string
  statusIds?: string[]
  sprintId?: string | null
  preset?: PresetFilter
  userId?: string | null
}): string | undefined {
  const filters: FilterCondition[] = []
  const explicitSerial = params.serialNumber?.trim()
  const keyword = params.search?.trim()
  if (explicitSerial) {
    filters.push({
      fieldIdentifier: 'serialNumber',
      operator: 'CONTAINS',
      value: [explicitSerial.toUpperCase()],
      toValue: null,
      className: 'string',
      format: 'input'
    })
  } else if (keyword && isStrictSerialNumber(keyword)) {
    filters.push({
      fieldIdentifier: 'serialNumber',
      operator: 'CONTAINS',
      value: [keyword.toUpperCase()],
      toValue: null,
      className: 'string',
      format: 'input'
    })
  } else if (keyword) {
    filters.push({
      fieldIdentifier: 'subject',
      operator: 'CONTAINS',
      value: [keyword],
      toValue: null,
      className: 'string',
      format: 'input'
    })
  }
  const parentId = params.parentId?.trim()
  if (parentId) {
    filters.push({
      fieldIdentifier: 'parentId',
      operator: 'EQUALS',
      value: [parentId],
      toValue: null,
      className: 'string',
      format: 'input'
    })
  }
  const statusIds = (params.statusIds ?? []).map((id) => id.trim()).filter(Boolean)
  if (statusIds.length > 0) {
    filters.push({
      fieldIdentifier: 'status',
      operator: 'CONTAINS',
      value: statusIds,
      toValue: null,
      className: 'status',
      format: 'list'
    })
  }
  const sprintId = params.sprintId?.trim()
  if (sprintId) {
    filters.push({
      fieldIdentifier: 'sprint',
      operator: 'CONTAINS',
      value: [sprintId],
      toValue: null,
      className: 'sprint',
      format: 'list'
    })
  }
  if (params.preset === 'assignedToMe' && params.userId) {
    filters.push({
      fieldIdentifier: 'assignedTo',
      operator: 'CONTAINS',
      value: [params.userId],
      toValue: null,
      className: 'user',
      format: 'list'
    })
  } else if (params.preset === 'createdByMe' && params.userId) {
    filters.push({
      fieldIdentifier: 'creator',
      operator: 'CONTAINS',
      value: [params.userId],
      toValue: null,
      className: 'user',
      format: 'list'
    })
  }

  if (filters.length === 0) return undefined
  return JSON.stringify({ conditionGroups: [filters] })
}

export function buildQueryString(params: Record<string, string | number | boolean | null | undefined>): string {
  const entries: string[] = []
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue
    entries.push(`${enc(k)}=${enc(String(v))}`)
  }
  return entries.length > 0 ? `?${entries.join('&')}` : ''
}

export function parseIntHeader(headers: Headers, name: string): number | null {
  const raw = headers.get(name)
  if (!raw || !raw.trim()) return null
  const n = Number.parseInt(raw.trim(), 10)
  return Number.isFinite(n) ? n : null
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

export function asString(value: unknown): string | null {
  if (typeof value === 'string') return value
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return null
}

function extractApiErrorDetail(bodyText: string, token: string): string {
  const trimmed = bodyText.trim()
  if (!trimmed) return ''
  try {
    const parsed = asRecord(JSON.parse(trimmed))
    if (parsed) {
      const msg =
        asString(parsed.errorMessage) ??
        asString(parsed.message) ??
        asString(parsed.errorDescription) ??
        asString(parsed.error_description) ??
        asString(parsed.msg)
      const code = asString(parsed.errorCode) ?? asString(parsed.code)
      if (msg && code && !msg.includes(code)) {
        return sanitizeText(`${msg} (${code})`, token)
      }
      if (msg) return sanitizeText(msg, token)
      if (code) return sanitizeText(code, token)
    }
  } catch {
    // Plain text response body.
  }
  return sanitizeText(trimmed.slice(0, 200), token)
}

function mapHttpError(status: number, bodyText: string, token: string): YunxiaoApiError {
  const detail = extractApiErrorDetail(bodyText, token)
  const suffix = detail ? `：${detail}` : ''

  if (status === 401) {
    return new YunxiaoApiError('unauthorized', `令牌无效或已过期，请重新填写令牌${suffix}`, {
      status,
      retryable: false
    })
  }
  if (status === 403) {
    return new YunxiaoApiError(
      'forbidden',
      `无权限访问云效接口，请确认令牌已授予项目协作只读与用户只读权限${suffix}`,
      { status, retryable: false }
    )
  }
  if (status === 404) {
    return new YunxiaoApiError('not_found', `未找到请求的云效资源，请检查组织 ID 或项目是否存在${suffix}`, {
      status,
      retryable: false
    })
  }
  if (status === 429) {
    return new YunxiaoApiError('rate_limited', `请求过于频繁，请稍后重试${suffix}`, {
      status,
      retryable: true
    })
  }
  if (
    status === 400 &&
    /(10000|pagination|page\s*\*\s*perpage|分页|超出)/i.test(detail)
  ) {
    return new YunxiaoApiError(
      'page_out_of_range',
      `分页超出云效接口限制（page * perPage 不能超过 ${MAX_PAGINATION_WINDOW}），请缩小筛选范围${suffix}`,
      { status, retryable: false }
    )
  }
  if (status >= 500) {
    return new YunxiaoApiError('api_error', `云效服务异常（HTTP ${status}）${suffix}`, {
      status,
      retryable: true
    })
  }
  return new YunxiaoApiError('api_error', `云效请求失败（HTTP ${status}）${suffix}`, {
    status,
    retryable: false
  })
}

function normalizeUser(raw: unknown): YunxiaoUser {
  const obj = asRecord(raw) ?? {}
  const id = asString(obj.id) ?? asString(obj.userId) ?? ''
  if (!id) {
    throw new YunxiaoApiError('api_error', '云效返回的用户信息缺少 id 字段', { retryable: false })
  }
  const name = asString(obj.name) ?? asString(obj.username) ?? asString(obj.nickName) ?? id
  return { id, name }
}

function normalizeProject(raw: unknown): YunxiaoProject | null {
  const obj = asRecord(raw)
  if (!obj) return null
  const id = asString(obj.id) ?? asString(obj.identifier) ?? ''
  if (!id) return null
  const name = asString(obj.name) ?? id
  const customCode = asString(obj.customCode)
  const archived = obj.isArchived === true || asString(obj.logicalStatus) === 'archived'
  return { id, name, customCode, archived }
}

function normalizeWorkitem(raw: unknown): WorkItemSummary | null {
  const obj = asRecord(raw)
  if (!obj) return null
  const id = asString(obj.id) ?? asString(obj.identifier) ?? ''
  if (!id) return null

  const statusObj = asRecord(obj.status)
  const statusId = statusObj ? asString(statusObj.id) : asString(obj.status)
  const statusName =
    (statusObj && (asString(statusObj.displayName) ?? asString(statusObj.name) ?? asString(statusObj.nameEn))) ??
    asString(obj.statusName) ??
    statusId ??
    '未知状态'

  const assignedObj = asRecord(obj.assignedTo)
  const assignedToId = assignedObj ? asString(assignedObj.id) : asString(obj.assignedTo)
  const assignedToName = assignedObj
    ? (asString(assignedObj.name) ?? asString(assignedObj.username) ?? assignedToId)
    : null

  const creatorObj = asRecord(obj.creator)
  const creatorId = creatorObj ? asString(creatorObj.id) : asString(obj.creator)
  const creatorName = creatorObj
    ? (asString(creatorObj.name) ?? asString(creatorObj.username) ?? creatorId)
    : null

  const sprintObj = asRecord(obj.sprint)
  const sprintId = sprintObj ? asString(sprintObj.id) : asString(obj.sprintId)
  const sprintName = sprintObj ? asString(sprintObj.name) : asString(obj.sprintName)
  const spaceObj = asRecord(obj.space)
  const spaceId = (spaceObj ? asString(spaceObj.id) : null) ?? asString(obj.spaceId)
  const parentObj = asRecord(obj.parent)
  const parentId = (parentObj ? asString(parentObj.id) : null) ?? asString(obj.parentId)
  const priorityObj = asRecord(obj.priority)
  const priority =
    (priorityObj ? (asString(priorityObj.name) ?? asString(priorityObj.displayName)) : null) ??
    asString(obj.priorityName) ??
    asString(obj.priority)
  const webUrl = asString(obj.url) ?? asString(obj.webUrl)

  const versionsRaw = Array.isArray(obj.versions) ? obj.versions : []
  const versions = versionsRaw
    .map((v) => {
      const vo = asRecord(v)
      return vo ? (asString(vo.name) ?? asString(vo.id)) : asString(v)
    })
    .filter((v): v is string => Boolean(v))

  const labelsRaw = Array.isArray(obj.labels) ? obj.labels : []
  const labels: YunxiaoLabel[] = []
  for (const item of labelsRaw) {
    const lo = asRecord(item)
    if (lo) {
      const labelName = asString(lo.name) ?? asString(lo.id)
      const labelId = asString(lo.id) ?? labelName
      if (labelId && labelName) labels.push({ id: labelId, name: labelName })
    } else {
      const labelText = asString(item)
      if (labelText) labels.push({ id: labelText, name: labelText })
    }
  }

  const typeObj = asRecord(obj.workitemType)
  const workitemTypeName = typeObj
    ? (asString(typeObj.name) ?? asString(typeObj.nameEn))
    : asString(obj.workitemTypeName)

  const serialNumber = asString(obj.serialNumber) ?? id
  const subject = asString(obj.subject) ?? '(无标题)'

  return {
    id,
    serialNumber,
    subject,
    statusId,
    statusName,
    assignedToId,
    assignedToName,
    creatorId,
    creatorName,
    gmtCreate: parseTimestamp(obj.gmtCreate),
    gmtModified: parseTimestamp(obj.gmtModified),
    sprintName,
    ...(sprintId ? { sprintId } : {}),
    ...(spaceId ? { spaceId } : {}),
    ...(parentId ? { parentId } : {}),
    ...(priority ? { priority } : {}),
    versions,
    labels,
    workitemTypeName,
    categoryId: asString(obj.categoryId),
    ...(webUrl ? { webUrl } : {})
  }
}

function normalizeComment(raw: unknown, fallbackIndex: number): WorkItemComment | null {
  const obj = asRecord(raw)
  if (!obj) return null
  const id = asString(obj.id) ?? `comment-${fallbackIndex}`
  const userObj = asRecord(obj.user) ?? asRecord(obj.creator) ?? asRecord(obj.author)
  const authorName =
    (userObj && (asString(userObj.name) ?? asString(userObj.username) ?? asString(userObj.displayName))) ??
    asString(obj.userName) ??
    asString(obj.creatorName) ??
    '未知用户'
  const createdAt = parseTimestamp(obj.gmtCreate ?? obj.createTime ?? obj.createdAt)
  const rawContent = asString(obj.content) ?? ''
  const rawFormat = asString(obj.contentFormat) ?? asString(obj.formatType)
  const formatted = formatContentForDisplay(rawContent, rawFormat)

  return {
    id,
    authorName,
    createdAt,
    content: formatted.text,
    contentFormat: formatted.format
  }
}

export function extractArray(body: unknown): unknown[] {
  if (Array.isArray(body)) return body
  const obj = asRecord(body)
  if (obj && Array.isArray(obj.result)) return obj.result
  return []
}

function extractWorkflowStatuses(body: unknown): YunxiaoStatusOption[] {
  const obj = asRecord(body)
  const nested = obj ? asRecord(obj.result) : null
  const rawList =
    (obj && Array.isArray(obj.statuses) ? obj.statuses : null) ??
    (obj && Array.isArray(obj.states) ? obj.states : null) ??
    (nested && Array.isArray(nested.statuses) ? nested.statuses : null) ??
    (nested && Array.isArray(nested.states) ? nested.states : null) ??
    []

  const result: YunxiaoStatusOption[] = []
  for (const entry of rawList) {
    const item = asRecord(entry)
    if (!item) continue
    const id = asString(item.id)
    if (!id) continue
    const name = asString(item.displayName) ?? asString(item.name) ?? asString(item.nameEn) ?? id
    result.push({ id, name })
  }
  return result
}

export function computePaginationMeta(params: {
  requestedPage: number
  requestedPerPage: number
  itemCount: number
  headers: Headers
}): PaginationMeta {
  const { requestedPage, requestedPerPage, itemCount, headers } = params
  const rawPage = parseIntHeader(headers, 'x-page')
  const page = rawPage !== null && rawPage >= 1 ? rawPage : requestedPage

  const rawPerPage = parseIntHeader(headers, 'x-per-page')
  const perPage = rawPerPage !== null && rawPerPage >= 1 ? rawPerPage : requestedPerPage

  const rawTotal = parseIntHeader(headers, 'x-total')
  const total = rawTotal !== null && rawTotal >= 0 ? rawTotal : null

  const rawTotalPages = parseIntHeader(headers, 'x-total-pages')
  const headerTotalPages = rawTotalPages !== null && rawTotalPages >= 0 ? rawTotalPages : null
  const derivedTotalPages = total !== null ? (total === 0 ? 0 : Math.ceil(total / perPage)) : null
  const totalPages =
    headerTotalPages !== null && derivedTotalPages !== null
      ? Math.min(headerTotalPages, derivedTotalPages)
      : (headerTotalPages ?? derivedTotalPages)

  const rawNextPage = parseIntHeader(headers, 'x-next-page')
  const nextFromHeader = rawNextPage !== null && rawNextPage > page ? rawNextPage : null

  const shortPage =
    itemCount <= 0 ||
    itemCount < perPage ||
    (total === null && totalPages === null && itemCount < requestedPerPage)

  const hasMoreRaw = shortPage
    ? false
    : totalPages !== null || total !== null
      ? (totalPages !== null ? page < totalPages : true) &&
        (total !== null ? page * perPage < total : true)
      : true

  const maxWindowPage = Math.floor(MAX_PAGINATION_WINDOW / perPage)
  const candidateNextPage = nextFromHeader ?? page + 1
  const hitWindowLimit = hasMoreRaw && candidateNextPage * perPage > MAX_PAGINATION_WINDOW
  const hasNextPage = hasMoreRaw && !hitWindowLimit && page < maxWindowPage
  const nextPage = hasNextPage ? Math.min(candidateNextPage, maxWindowPage) : null

  return {
    page,
    perPage,
    total,
    totalPages,
    nextPage,
    hasNextPage,
    hitWindowLimit
  }
}

export type YunxiaoClientOptions = {
  fetchFn?: typeof fetch
  baseUrl?: string
  timeoutMs?: number
  retryDelayMs?: number
}

export type SearchWorkitemsParams = {
  orgId: string
  token: string
  projectId: string
  category: WorkitemCategory
  preset: PresetFilter
  sprintId?: string | null
  parentId?: string | null
  userId?: string | null
  statusIds: string[]
  search: string
  serialNumber?: string
  orderBy: SortField
  sort: SortDirection
  page: number
  perPage: number
  signal?: AbortSignal
}

export type SearchWorkitemsOutput = {
  items: WorkItemSummary[]
  pagination: PaginationMeta
  observedStatuses: YunxiaoStatusOption[]
}

export type YunxiaoHttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE'

export function isRegionApiBaseUrl(baseUrl: string): boolean {
  try {
    return new URL(baseUrl).hostname.toLowerCase() !== 'openapi-rdc.aliyuncs.com'
  } catch {
    return false
  }
}

export function createYunxiaoTransport(options: YunxiaoClientOptions = {}) {
  const fetchFn = options.fetchFn ?? globalThis.fetch
  const baseUrl = (options.baseUrl ?? YUNXIAO_BASE_URL).replace(/\/+$/, '')
  const regionEdition = isRegionApiBaseUrl(baseUrl)
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS
  const retryDelayMs = options.retryDelayMs ?? 400

  const sleep = (ms: number, signal?: AbortSignal): Promise<void> =>
    new Promise((resolve, reject) => {
      if (ms <= 0) {
        if (signal?.aborted) reject(new YunxiaoApiError('network_error', '请求已取消', { retryable: true }))
        else resolve()
        return
      }
      const onAbort = () => {
        clearTimeout(t)
        reject(new YunxiaoApiError('network_error', '请求已取消', { retryable: true }))
      }
      const t = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort)
        resolve()
      }, ms)
      if (signal) {
        if (signal.aborted) {
          onAbort()
          return
        }
        signal.addEventListener('abort', onAbort, { once: true })
      }
    })

  async function requestJson(
    path: string,
    init: { method: YunxiaoHttpMethod; token: string; body?: unknown; signal?: AbortSignal }
  ): Promise<{ body: unknown; headers: Headers }> {
    // Region edition OpenAPI routes omit the /organizations/{organizationId} segment.
    const effectivePath = regionEdition
      ? path.replace(/(\/oapi\/v1\/[^/]+)\/organizations\/[^/]+/g, '$1')
      : path
    const url = `${baseUrl}${effectivePath}`
    const maxAttempts = init.method === 'GET' ? 3 : 1

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const controller = new AbortController()
      let timedOut = false

      const onExternalAbort = () => controller.abort()
      if (init.signal) {
        if (init.signal.aborted) {
          throw new YunxiaoApiError('network_error', '请求已取消', { retryable: true })
        }
        init.signal.addEventListener('abort', onExternalAbort, { once: true })
      }

      const timer = setTimeout(() => {
        timedOut = true
        controller.abort()
      }, timeoutMs)

      try {
        const response = await fetchFn(url, {
          method: init.method,
          headers: {
            'Content-Type': 'application/json',
            'x-yunxiao-token': init.token
          },
          body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
          signal: controller.signal
        })

        const text = await response.text()
        if (!response.ok) {
          const isRetryableStatus =
            response.status === 429 ||
            response.status === 502 ||
            response.status === 503 ||
            response.status === 504
          if (attempt < maxAttempts && isRetryableStatus) {
            const retryAfterRaw = response.headers.get('retry-after')
            const retryAfterSec = retryAfterRaw ? Number.parseFloat(retryAfterRaw) : Number.NaN
            const waitMs =
              Number.isFinite(retryAfterSec) && retryAfterSec >= 0
                ? Math.min(5000, Math.round(retryAfterSec * 1000))
                : retryDelayMs * 2 ** (attempt - 1)
            clearTimeout(timer)
            if (init.signal) init.signal.removeEventListener('abort', onExternalAbort)
            await sleep(waitMs, init.signal)
            continue
          }
          throw mapHttpError(response.status, text, init.token)
        }

        if (!text.trim()) {
          return { body: null, headers: response.headers }
        }
        try {
          return { body: JSON.parse(text), headers: response.headers }
        } catch {
          // Some Flow endpoints return a bare numeric string (e.g. pipelineRunId).
          if (/^-?\d+(\.\d+)?$/.test(text.trim())) {
            return { body: Number(text.trim()), headers: response.headers }
          }
          throw new YunxiaoApiError('api_error', '云效返回了无法解析的响应内容', {
            status: response.status,
            retryable: false
          })
        }
      } catch (err) {
        if (err instanceof YunxiaoApiError) throw err
        if (timedOut) {
          throw new YunxiaoApiError('network_error', '请求云效超时，请检查网络后重试', { retryable: true })
        }
        if (init.signal?.aborted) {
          throw new YunxiaoApiError('network_error', '请求已取消', { retryable: true })
        }
        const rawMsg = err instanceof Error ? err.message : String(err)
        throw new YunxiaoApiError(
          'network_error',
          `网络请求失败：${sanitizeText(rawMsg, init.token)}`,
          { retryable: true }
        )
      } finally {
        clearTimeout(timer)
        if (init.signal) {
          init.signal.removeEventListener('abort', onExternalAbort)
        }
      }
    }

    throw new YunxiaoApiError('network_error', '网络请求失败，请稍后重试', { retryable: true })
  }

  return { requestJson }
}

export function createYunxiaoClient(options: YunxiaoClientOptions = {}) {
  const { requestJson } = createYunxiaoTransport(options)

  return {
    async getCurrentUser(token: string, signal?: AbortSignal): Promise<YunxiaoUser> {
      const { body } = await requestJson('/oapi/v1/platform/user', {
        method: 'GET',
        token,
        signal
      })
      return normalizeUser(body)
    },

    async listAllProjects(
      orgId: string,
      token: string,
      keyword?: string,
      signal?: AbortSignal
    ): Promise<YunxiaoProject[]> {
      const trimmedKeyword = keyword?.trim()
      const projects: YunxiaoProject[] = []
      const seen = new Set<string>()
      const maxPages = 10
      const perPage = 200

      for (let page = 1; page <= maxPages; page += 1) {
        const payload: Record<string, unknown> = {
          page,
          perPage,
          orderBy: 'gmtCreate',
          sort: 'desc'
        }
        if (trimmedKeyword) {
          payload.conditions = JSON.stringify({
            conditionGroups: [
              [
                {
                  fieldIdentifier: 'name',
                  operator: 'CONTAINS',
                  value: [trimmedKeyword],
                  toValue: null,
                  className: 'string',
                  format: 'input'
                }
              ]
            ]
          })
        }

        const { body, headers } = await requestJson(
          `/oapi/v1/projex/organizations/${enc(orgId)}/projects:search`,
          { method: 'POST', token, body: payload, signal }
        )

        const rawItems = extractArray(body)
        for (const item of rawItems) {
          const normalized = normalizeProject(item)
          if (normalized && !seen.has(normalized.id)) {
            seen.add(normalized.id)
            projects.push(normalized)
          }
        }

        const total = parseIntHeader(headers, 'x-total')
        const totalPages = parseIntHeader(headers, 'x-total-pages')
        const nextPage = parseIntHeader(headers, 'x-next-page')
        if (rawItems.length === 0) break
        if (rawItems.length < perPage) break
        if (totalPages !== null && page >= totalPages) break
        if (total !== null && page * perPage >= total) break
        if (nextPage !== null && nextPage <= page) break
      }

      return projects
    },

    async listWorkitemTypes(
      orgId: string,
      projectId: string,
      category: WorkitemCategory,
      token: string,
      signal?: AbortSignal
    ): Promise<WorkitemTypeOption[]> {
      const { body } = await requestJson(
        `/oapi/v1/projex/organizations/${enc(orgId)}/projects/${enc(projectId)}/workitemTypes?category=${enc(category)}`,
        { method: 'GET', token, signal }
      )

      const rawTypes = extractArray(body)
      const types: WorkitemTypeOption[] = []
      const seen = new Set<string>()
      for (const entry of rawTypes) {
        const t = asRecord(entry)
        if (!t || t.enable === false) continue
        const id = asString(t.id)
        if (!id || seen.has(id)) continue
        seen.add(id)
        const name = asString(t.name) ?? asString(t.nameEn) ?? id
        types.push({
          id,
          name,
          categoryId: asString(t.categoryId) ?? category,
          defaultType: t.defaultType === true
        })
      }

      types.sort((a, b) => Number(b.defaultType) - Number(a.defaultType))
      return types
    },

    async listCategoryStatuses(
      orgId: string,
      projectId: string,
      category: WorkitemCategory,
      token: string,
      signal?: AbortSignal
    ): Promise<YunxiaoStatusOption[]> {
      const types = await this.listWorkitemTypes(orgId, projectId, category, token, signal)
      const typeIds = types.slice(0, 10).map((t) => t.id)

      if (typeIds.length === 0) return []

      const results = await Promise.allSettled(
        typeIds.map((typeId) =>
          requestJson(
            `/oapi/v1/projex/organizations/${enc(orgId)}/projects/${enc(projectId)}/workitemTypes/${enc(typeId)}/workflows`,
            { method: 'GET', token, signal }
          )
        )
      )

      const statuses: YunxiaoStatusOption[] = []
      const seen = new Set<string>()
      let unauthorizedError: YunxiaoApiError | null = null
      let fulfilledCount = 0

      for (const res of results) {
        if (res.status === 'fulfilled') {
          fulfilledCount += 1
          for (const st of extractWorkflowStatuses(res.value.body)) {
            if (!seen.has(st.id)) {
              seen.add(st.id)
              statuses.push(st)
            }
          }
        } else if (res.reason instanceof YunxiaoApiError && res.reason.code === 'unauthorized') {
          unauthorizedError = res.reason
        }
      }

      if (fulfilledCount === 0 && unauthorizedError) {
        throw unauthorizedError
      }

      return statuses
    },

    async searchWorkitems(params: SearchWorkitemsParams): Promise<SearchWorkitemsOutput> {
      const perPage = Math.min(200, Math.max(1, Math.round(params.perPage || 20)))
      const page = Math.max(1, Math.round(params.page || 1))

      if (page * perPage > MAX_PAGINATION_WINDOW) {
        throw new YunxiaoApiError(
          'page_out_of_range',
          `分页超出云效接口限制（page * perPage 不能超过 ${MAX_PAGINATION_WINDOW}），请缩小筛选范围`,
          { retryable: false }
        )
      }

      const conditions = buildWorkitemConditions({
        search: params.search,
        serialNumber: params.serialNumber,
        parentId: params.parentId,
        statusIds: params.statusIds,
        sprintId: params.sprintId,
        preset: params.preset,
        userId: params.userId
      })

      const payload: Record<string, unknown> = {
        spaceId: params.projectId,
        spaceType: 'Project',
        category: params.category,
        orderBy: params.orderBy,
        sort: params.sort,
        page,
        perPage
      }
      if (conditions) {
        payload.conditions = conditions
      }

      const { body, headers } = await requestJson(
        `/oapi/v1/projex/organizations/${enc(params.orgId)}/workitems:search`,
        { method: 'POST', token: params.token, body: payload, signal: params.signal }
      )

      const rawItems = extractArray(body)
      const items: WorkItemSummary[] = []
      const observedStatuses: YunxiaoStatusOption[] = []
      const seenStatuses = new Set<string>()

      for (const raw of rawItems) {
        const item = normalizeWorkitem(raw)
        if (!item) continue
        items.push(item)
        if (item.statusId && !seenStatuses.has(item.statusId)) {
          seenStatuses.add(item.statusId)
          observedStatuses.push({ id: item.statusId, name: item.statusName })
        }
      }

      const pagination = computePaginationMeta({
        requestedPage: page,
        requestedPerPage: perPage,
        itemCount: rawItems.length,
        headers
      })

      return {
        items,
        pagination,
        observedStatuses
      }
    },

    async getWorkitemDetail(
      orgId: string,
      token: string,
      workitemId: string,
      signal?: AbortSignal
    ): Promise<WorkItemDetail> {
      const workitemPromise = requestJson(
        `/oapi/v1/projex/organizations/${enc(orgId)}/workitems/${enc(workitemId)}`,
        { method: 'GET', token, signal }
      )

      const commentsPromise = (async (): Promise<{ comments: WorkItemComment[]; commentsError: string | null }> => {
        const comments: WorkItemComment[] = []
        const seen = new Set<string>()
        const maxPages = 5
        const perPage = 100
        try {
          for (let page = 1; page <= maxPages; page += 1) {
            const { body, headers } = await requestJson(
              `/oapi/v1/projex/organizations/${enc(orgId)}/workitems/${enc(workitemId)}/comments?page=${page}&perPage=${perPage}`,
              { method: 'GET', token, signal }
            )
            const rawList = extractArray(body)
            rawList.forEach((raw, idx) => {
              const comment = normalizeComment(raw, (page - 1) * perPage + idx + 1)
              if (comment && !seen.has(comment.id)) {
                seen.add(comment.id)
                comments.push(comment)
              }
            })

            const total = parseIntHeader(headers, 'x-total')
            const nextPage = parseIntHeader(headers, 'x-next-page')
            const totalPages = parseIntHeader(headers, 'x-total-pages')
            if (rawList.length === 0) break
            if (rawList.length < perPage) break
            if (totalPages !== null && page >= totalPages) break
            if (total !== null && page * perPage >= total) break
            if (nextPage !== null && nextPage <= page) break
          }
          return { comments, commentsError: null }
        } catch (err) {
          if (err instanceof YunxiaoApiError && err.code === 'unauthorized') {
            throw err
          }
          const msg =
            err instanceof YunxiaoApiError
              ? sanitizeText(err.message, token)
              : sanitizeText(err instanceof Error ? err.message : '评论加载失败', token)
          return { comments, commentsError: msg }
        }
      })()

      const [workitemRes, commentsRes] = await Promise.all([workitemPromise, commentsPromise])
      const obj = asRecord(workitemRes.body)
      const summary = normalizeWorkitem(obj)
      if (!summary) {
        throw new YunxiaoApiError('api_error', '云效返回的工作项详情格式异常', { retryable: false })
      }

      const formattedDesc = formatContentForDisplay(
        asString(obj?.description),
        asString(obj?.formatType)
      )

      return {
        ...summary,
        description: formattedDesc.text,
        descriptionFormat: formattedDesc.format,
        comments: commentsRes.comments,
        commentsError: commentsRes.commentsError
      }
    },

    async createWorkitem(params: {
      orgId: string
      token: string
      projectId: string
      workitemTypeId: string
      assignedTo: string
      subject: string
      description?: string
      sprint?: string
      parentId?: string
      priority?: string
      signal?: AbortSignal
    }): Promise<WorkItemSummary> {
      const payload: Record<string, unknown> = {
        spaceId: params.projectId,
        workitemTypeId: params.workitemTypeId,
        assignedTo: params.assignedTo,
        subject: params.subject
      }
      const desc = params.description?.trim()
      if (desc) {
        payload.description = desc
        payload.formatType = 'MARKDOWN'
      }
      if (params.sprint?.trim()) payload.sprint = params.sprint.trim()
      if (params.parentId?.trim()) payload.parentId = params.parentId.trim()
      if (params.priority?.trim()) payload.priority = params.priority.trim()

      try {
        const { body } = await requestJson(
          `/oapi/v1/projex/organizations/${enc(params.orgId)}/workitems`,
          { method: 'POST', token: params.token, body: payload, signal: params.signal }
        )
        const wrapped = asRecord(body)
        const unwrapped = wrapped && 'result' in wrapped && wrapped.result !== undefined ? wrapped.result : body
        const normalized = normalizeWorkitem(unwrapped)
        if (normalized) return normalized

        const obj = asRecord(unwrapped)
        const id = asString(obj?.id) ?? asString(obj?.identifier)
        if (!id) {
          throw new YunxiaoApiError('api_error', '云效创建工作项成功但未返回工作项 ID', {
            retryable: false
          })
        }
        return {
          id,
          serialNumber: asString(obj?.serialNumber) ?? id,
          subject: params.subject,
          statusId: null,
          statusName: '新建',
          assignedToId: params.assignedTo,
          assignedToName: null,
          creatorId: null,
          creatorName: null,
          gmtCreate: Date.now(),
          gmtModified: Date.now(),
          sprintName: null,
          versions: [],
          labels: [],
          workitemTypeName: null,
          categoryId: null
        }
      } catch (err) {
        if (err instanceof YunxiaoApiError && err.code === 'forbidden') {
          throw new YunxiaoApiError(
            'forbidden',
            '无权限创建工作项，请确认个人访问令牌已授予「项目协作 - 工作项读写」权限',
            { status: 403, retryable: false }
          )
        }
        throw err
      }
    },

    async createWorkitemComment(params: {
      orgId: string
      token: string
      workitemId: string
      content: string
      signal?: AbortSignal
    }): Promise<{ id: string | null }> {
      try {
        const { body } = await requestJson(
          `/oapi/v1/projex/organizations/${enc(params.orgId)}/workitems/${enc(params.workitemId)}/comments`,
          {
            method: 'POST',
            token: params.token,
            body: { content: params.content, formatType: 'MARKDOWN' },
            signal: params.signal
          }
        )
        const wrapped = asRecord(body)
        const unwrapped = wrapped && 'result' in wrapped && wrapped.result !== undefined ? wrapped.result : body
        const obj = asRecord(unwrapped)
        return { id: asString(obj?.id) }
      } catch (err) {
        if (err instanceof YunxiaoApiError && err.code === 'forbidden') {
          throw new YunxiaoApiError(
            'forbidden',
            '无权限发表评论，请确认个人访问令牌已授予「项目协作 - 工作项评论读写」权限',
            { status: 403, retryable: false }
          )
        }
        throw err
      }
    },

    async listSprints(
      orgId: string,
      projectId: string,
      token: string,
      signal?: AbortSignal
    ): Promise<YunxiaoSprint[]> {
      const { body } = await requestJson(
        `/oapi/v1/projex/organizations/${enc(orgId)}/projects/${enc(projectId)}/sprints?page=1&perPage=200`,
        { method: 'GET', token, signal }
      )
      const rawList = extractArray(body)
      const sprints: YunxiaoSprint[] = []
      const seen = new Set<string>()
      for (const entry of rawList) {
        const s = asRecord(entry)
        if (!s) continue
        const id = asString(s.id) ?? asString(s.identifier)
        if (!id || seen.has(id)) continue
        seen.add(id)
        const name = asString(s.name) ?? id
        const status = asString(s.status)
        sprints.push({ id, name, status })
      }
      const order: Record<string, number> = { DOING: 0, TODO: 1, ARCHIVED: 2 }
      sprints.sort((a, b) => (order[a.status ?? ''] ?? 3) - (order[b.status ?? ''] ?? 3))
      return sprints
    },

    async listOrgMembers(
      orgId: string,
      token: string,
      query?: string,
      signal?: AbortSignal
    ): Promise<YunxiaoOrgMember[]> {
      const trimmed = query?.trim()
      const members: YunxiaoOrgMember[] = []
      const seen = new Set<string>()
      const perPage = 100
      const maxPages = trimmed ? 1 : 3

      const collect = (body: unknown): number => {
        const obj = asRecord(body)
        const rawList = Array.isArray(body)
          ? body
          : obj && Array.isArray(obj.members)
            ? obj.members
            : extractArray(body)
        for (const entry of rawList) {
          const m = asRecord(entry)
          if (!m) continue
          const status = asString(m.status)?.toUpperCase()
          if (status === 'DISABLED' || status === 'DELETED') continue
          const userId = asString(m.userId) ?? asString(m.id)
          if (!userId || seen.has(userId)) continue
          seen.add(userId)
          const name = asString(m.name) ?? asString(m.nickName) ?? asString(m.displayName) ?? userId
          members.push({ userId, name })
        }
        return rawList.length
      }

      if (trimmed) {
        const { body } = await requestJson(
          `/oapi/v1/platform/organizations/${enc(orgId)}/members:search`,
          {
            method: 'POST',
            token,
            body: { page: 1, perPage, query: trimmed },
            signal
          }
        )
        collect(body)
        return members
      }

      for (let page = 1; page <= maxPages; page += 1) {
        const { body, headers } = await requestJson(
          `/oapi/v1/platform/organizations/${enc(orgId)}/members?page=${page}&perPage=${perPage}`,
          { method: 'GET', token, signal }
        )
        const count = collect(body)
        const total = parseIntHeader(headers, 'x-total')
        const totalPages = parseIntHeader(headers, 'x-total-pages')
        const nextPage = parseIntHeader(headers, 'x-next-page')
        if (count === 0 || count < perPage) break
        if (totalPages !== null && page >= totalPages) break
        if (total !== null && page * perPage >= total) break
        if (nextPage !== null && nextPage <= page) break
      }
      return members
    },

    async listChildWorkitems(
      orgId: string,
      token: string,
      projectId: string,
      parentId: string,
      signal?: AbortSignal
    ): Promise<WorkItemSummary[]> {
      const categories: WorkitemCategory[] = ['Task', 'Req', 'Bug']
      const seen = new Set<string>()
      const items: WorkItemSummary[] = []
      const conditions = buildWorkitemConditions({ parentId })
      for (const category of categories) {
        try {
          const { body } = await requestJson(
            `/oapi/v1/projex/organizations/${enc(orgId)}/workitems:search`,
            {
              method: 'POST',
              token,
              body: {
                spaceId: projectId,
                spaceType: 'Project',
                category,
                page: 1,
                perPage: 50,
                ...(conditions ? { conditions } : {})
              },
              signal
            }
          )
          for (const raw of extractArray(body)) {
            const wi = normalizeWorkitem(raw)
            if (wi && wi.id !== parentId && !seen.has(wi.id)) {
              seen.add(wi.id)
              items.push(wi)
            }
          }
        } catch (err) {
          if (err instanceof YunxiaoApiError && err.code === 'unauthorized') throw err
        }
      }
      return items
    },

    async updateWorkitem(params: {
      orgId: string
      token: string
      workitemId: string
      status?: string
      assignedTo?: string
      subject?: string
      description?: string
      sprint?: string
      signal?: AbortSignal
    }): Promise<{ updated: true }> {
      const payload: Record<string, unknown> = {}
      if (params.status?.trim()) payload.status = params.status.trim()
      if (params.assignedTo?.trim()) payload.assignedTo = params.assignedTo.trim()
      if (params.subject?.trim()) payload.subject = params.subject.trim()
      if (params.description !== undefined) {
        payload.description = params.description
        payload.formatType = 'MARKDOWN'
      }
      if (params.sprint?.trim()) payload.sprint = params.sprint.trim()
      if (Object.keys(payload).length === 0) {
        throw new YunxiaoApiError('invalid_input', '没有需要更新的字段', { retryable: false })
      }

      try {
        await requestJson(
          `/oapi/v1/projex/organizations/${enc(params.orgId)}/workitems/${enc(params.workitemId)}`,
          { method: 'PUT', token: params.token, body: payload, signal: params.signal }
        )
        return { updated: true }
      } catch (err) {
        if (err instanceof YunxiaoApiError && err.code === 'forbidden') {
          throw new YunxiaoApiError(
            'forbidden',
            '无权限修改工作项，请确认个人访问令牌已授予「项目协作 - 工作项读写」权限',
            { status: 403, retryable: false }
          )
        }
        throw err
      }
    }
  }
}
