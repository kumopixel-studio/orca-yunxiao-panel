// Yunxiao Region edition OAuth 2.0 helpers: browser authorization code + PKCE (S256)
// with dynamic client registration (DCR) and refresh_token support.
// No plaintext files: tokens and client state are persisted only via Orca encrypted secrets.

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'

const REGION_PLACEHOLDER_ORG_ID = 'region'

export function isRegionApiBaseUrl(baseUrl: string | null | undefined): boolean {
  if (!baseUrl || !baseUrl.trim()) return false
  try {
    const url = new URL(baseUrl.trim())
    return url.protocol === 'https:' && url.hostname.toLowerCase() !== 'openapi-rdc.aliyuncs.com'
  } catch {
    return false
  }
}

export function normalizeApiBaseUrl(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  return withScheme.replace(/\/+$/, '')
}

export type RegionOAuthBundle = {
  kind: 'oauth'
  clientId: string
  accessToken: string
  refreshToken: string
  expiresAt: number
  apiBaseUrl: string
}

export function parseOAuthBundle(raw: unknown): RegionOAuthBundle | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const o = raw as Record<string, unknown>
  if (o.kind !== 'oauth') return null
  if (typeof o.clientId !== 'string' || !o.clientId) return null
  if (typeof o.accessToken !== 'string' || !o.accessToken) return null
  if (typeof o.refreshToken !== 'string' || !o.refreshToken) return null
  if (typeof o.apiBaseUrl !== 'string' || !isRegionApiBaseUrl(o.apiBaseUrl)) return null
  if (typeof o.expiresAt !== 'number' || !Number.isFinite(o.expiresAt)) return null
  return {
    kind: 'oauth',
    clientId: o.clientId,
    accessToken: o.accessToken,
    refreshToken: o.refreshToken,
    expiresAt: o.expiresAt,
    apiBaseUrl: o.apiBaseUrl
  }
}

export type OAuthMetadata = {
  issuer: string
  authorization_endpoint: string
  token_endpoint: string
  registration_endpoint: string
}

export async function discoverOAuthMetadata(baseUrl: string): Promise<OAuthMetadata> {
  const base = normalizeApiBaseUrl(baseUrl)
  if (!isRegionApiBaseUrl(base)) {
    throw new Error('OAuth 登录仅适用于 Region 实例域名（https://...，非中心站 openapi-rdc.aliyuncs.com）。')
  }
  const res = await fetch(`${base}/.well-known/oauth-authorization-server`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(15000)
  })
  if (!res.ok) throw new Error(`获取 OAuth 元数据失败（HTTP ${res.status}）`)
  const meta = (await res.json()) as Partial<OAuthMetadata>
  if (!meta.authorization_endpoint || !meta.token_endpoint || !meta.registration_endpoint) {
    throw new Error('OAuth 元数据缺少必要端点')
  }
  return {
    issuer: String(meta.issuer || base),
    authorization_endpoint: meta.authorization_endpoint,
    token_endpoint: meta.token_endpoint,
    registration_endpoint: meta.registration_endpoint
  }
}

function base64Url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

export function generatePkcePair(): { verifier: string; challenge: string } {
  const verifier = base64Url(randomBytes(32))
  const challenge = base64Url(createHash('sha256').update(verifier).digest())
  return { verifier, challenge }
}

export async function registerOAuthClient(
  metadata: OAuthMetadata,
  redirectUri: string
): Promise<string> {
  const res = await fetch(metadata.registration_endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      client_name: `Orca Yunxiao Panel (${new URL(metadata.issuer).hostname})`,
      redirect_uris: [redirectUri],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none'
    }),
    signal: AbortSignal.timeout(15000)
  })
  if (!res.ok) throw new Error(`OAuth 客户端注册失败（HTTP ${res.status}）`)
  const json = (await res.json()) as { client_id?: string }
  if (!json.client_id) throw new Error('OAuth 注册响应缺少 client_id')
  return json.client_id
}

export async function requestOAuthTokens(params: {
  tokenEndpoint: string
  grantType: 'authorization_code' | 'refresh_token'
  clientId: string
  code?: string
  verifier?: string
  redirectUri?: string
  refreshToken?: string
}): Promise<{ accessToken: string; refreshToken: string; expiresIn: number }> {
  const body = new URLSearchParams({
    grant_type: params.grantType,
    client_id: params.clientId
  })
  if (params.grantType === 'authorization_code') {
    if (params.code) body.set('code', params.code)
    if (params.verifier) body.set('code_verifier', params.verifier)
    if (params.redirectUri) body.set('redirect_uri', params.redirectUri)
  } else if (params.refreshToken) {
    body.set('refresh_token', params.refreshToken)
  }

  const res = await fetch(params.tokenEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: body.toString(),
    signal: AbortSignal.timeout(20000)
  })
  if (!res.ok) throw new Error(`获取访问令牌失败（HTTP ${res.status}）`)
  const json = (await res.json()) as {
    access_token?: string
    refresh_token?: string
    expires_in?: number
  }
  if (!json.access_token) throw new Error('令牌响应缺少 access_token')
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token || params.refreshToken || '',
    expiresIn: Number(json.expires_in) || 86400
  }
}

export function oauthPlaceholderOrganizationId(): string {
  return REGION_PLACEHOLDER_ORG_ID
}

export function oauthBundleToJson(bundle: RegionOAuthBundle): Record<string, unknown> {
  return {
    kind: bundle.kind,
    clientId: bundle.clientId,
    accessToken: bundle.accessToken,
    refreshToken: bundle.refreshToken,
    expiresAt: bundle.expiresAt,
    apiBaseUrl: bundle.apiBaseUrl
  }
}

function sendCallbackHtml(res: ServerResponse, status: number, title: string, detail: string): void {
  const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' })
  res.end(
    `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${escape(title)}</title></head>` +
      `<body style="font-family:sans-serif;padding:48px;line-height:1.7"><h2>${escape(title)}</h2><p>${escape(detail)}</p></body></html>`
  )
}

export type PendingOAuthFlow = {
  authUrl: string
  close(): void
  takeResult(): { bundle: RegionOAuthBundle } | { error: string } | null
}

/**
 * Start a local loopback OAuth callback listener and prepare the authorization URL.
 * Tokens are handed back through `takeResult()` so the caller stores them in encrypted secrets.
 */
export async function startOAuthAuthorizationFlow(
  apiBaseUrl: string
): Promise<PendingOAuthFlow> {
  const metadata = await discoverOAuthMetadata(apiBaseUrl)
  const base = normalizeApiBaseUrl(apiBaseUrl)
  const pkce = generatePkcePair()
  const state = base64Url(randomBytes(24))
  const expectedState = Buffer.from(state, 'utf8')

  let server: Server | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let settled: { bundle: RegionOAuthBundle } | { error: string } | null = null
  let redirectUri = ''
  let clientId = ''

  const finish = (result: { bundle: RegionOAuthBundle } | { error: string }) => {
    if (settled) return
    settled = result
    if (timer) clearTimeout(timer)
    server?.close()
  }

  server = createServer((req: IncomingMessage, res: ServerResponse) => {
    void (async () => {
      try {
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1')
        if (reqUrl.pathname !== '/callback') {
          sendCallbackHtml(res, 404, 'Not found', 'Please return to Orca.')
          return
        }
        const gotState = Buffer.from(reqUrl.searchParams.get('state') || '', 'utf8')
        if (gotState.length !== expectedState.length || !timingSafeEqual(gotState, expectedState)) {
          sendCallbackHtml(res, 400, 'State mismatch', 'Invalid state parameter. Close this tab and retry in Orca.')
          return
        }
        const errCode = reqUrl.searchParams.get('error')
        if (errCode) {
          finish({ error: `浏览器授权被拒绝：${errCode}` })
          sendCallbackHtml(res, 400, 'Authorization cancelled', `Error: ${errCode}. You can close this tab.`)
          return
        }
        const code = reqUrl.searchParams.get('code')
        if (!code) {
          sendCallbackHtml(res, 400, 'Missing code', 'No authorization code received. Please retry.')
          return
        }
        try {
          const tokens = await requestOAuthTokens({
            tokenEndpoint: metadata.token_endpoint,
            grantType: 'authorization_code',
            clientId,
            code,
            verifier: pkce.verifier,
            redirectUri
          })
          if (!tokens.refreshToken) throw new Error('令牌响应缺少 refresh_token')
          finish({
            bundle: {
              kind: 'oauth',
              clientId,
              accessToken: tokens.accessToken,
              refreshToken: tokens.refreshToken,
              expiresAt: Date.now() + tokens.expiresIn * 1000,
              apiBaseUrl: base
            }
          })
          sendCallbackHtml(
            res,
            200,
            '授权成功',
            'You are now connected to Yunxiao. You can close this tab and return to Orca.'
          )
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err)
          finish({ error: msg })
          sendCallbackHtml(res, 500, 'Token exchange failed', msg)
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        finish({ error: msg })
      }
    })()
  })

  await new Promise<void>((resolve, reject) => {
    server!.once('error', reject)
    server!.listen(0, '127.0.0.1', () => resolve())
  })
  const address = server.address()
  if (!address || typeof address === 'string') {
    server.close()
    throw new Error('无法启动本地 OAuth 回调端口')
  }
  redirectUri = `http://127.0.0.1:${address.port}/callback`
  clientId = await registerOAuthClient(metadata, redirectUri)

  const query = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    state,
    code_challenge: pkce.challenge,
    code_challenge_method: 'S256'
  })
  const authUrl = `${metadata.authorization_endpoint}?${query.toString()}`

  timer = setTimeout(() => {
    finish({ error: '授权超时（5 分钟未完成），请重新点击授权登录。' })
  }, 5 * 60 * 1000)
  timer.unref?.()

  return {
    authUrl,
    close: () => {
      if (timer) clearTimeout(timer)
      server?.close()
    },
    takeResult: () => settled
  }
}
