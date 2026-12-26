import {
  Box,
  Button,
  Callout,
  Card,
  Collapsible,
  Field,
  Heading,
  Input,
  plugin,
  read,
  Row,
  set,
  settings,
  shell,
  Spinner,
  Stack,
  Text
} from 'orca'
import {
  apiBaseUrlAtom,
  cancelReauth,
  configuredAtom,
  connect,
  connectErrorAtom,
  connectingAtom,
  currentUserAtom,
  needsReauthAtom,
  orgIdInputAtom,
  secretsProtectionAtom,
  tokenInputAtom
} from '../panel-state'

const EXAMPLE_REGION_BASE_URL = 'https://your-org-cn-hangzhou.devops.aliyuncs.com'

let oauthPollTimer: ReturnType<typeof setTimeout> | null = null
let oauthInProgress = false

function looksLikeRegionBaseUrl(raw: string): boolean {
  const trimmed = raw.trim()
  if (!trimmed) return false
  try {
    const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`)
    return url.protocol === 'https:' && url.hostname.toLowerCase() !== 'openapi-rdc.aliyuncs.com'
  } catch {
    return false
  }
}

async function startRegionBrowserLogin(): Promise<void> {
  if (oauthInProgress) return
  oauthInProgress = true
  set(connectingAtom, true)
  set(connectErrorAtom, null)

  const rawBase = read(apiBaseUrlAtom).trim()
  try {
    const res = (await plugin.request('yunxiao.startRegionOAuth', {
      apiBaseUrl: rawBase
    })) as { ok: boolean; authUrl?: string; error?: string }

    if (!res.ok || !res.authUrl) {
      set(connectErrorAtom, res.error || '发起 OAuth 授权失败。')
      set(connectingAtom, false)
      oauthInProgress = false
      return
    }

    await shell.openExternal(res.authUrl)
    scheduleOAuthPoll()
  } catch (err) {
    set(connectErrorAtom, err instanceof Error ? err.message : String(err))
    set(connectingAtom, false)
    oauthInProgress = false
  }
}

function scheduleOAuthPoll(): void {
  if (oauthPollTimer) clearTimeout(oauthPollTimer)
  oauthPollTimer = setTimeout(async () => {
    try {
      const res = (await plugin.request('yunxiao.pollRegionOAuth', {})) as {
        done: boolean
        error: string | null
        configured: boolean
      }
      if (!res.done) {
        scheduleOAuthPoll()
        return
      }
      oauthInProgress = false
      set(connectingAtom, false)
      if (res.error) {
        set(connectErrorAtom, res.error)
        return
      }
      if (res.configured) {
        set(connectErrorAtom, null)
        set(needsReauthAtom, false)
        set(configuredAtom, true)
        set(orgIdInputAtom, 'region')
        try {
          const status = (await plugin.request('yunxiao.getStatus', {})) as {
            apiBaseUrl?: string
            webBaseUrl?: string
            user?: { id: string; name: string } | null
          }
          if (status.apiBaseUrl !== undefined) set(apiBaseUrlAtom, status.apiBaseUrl)
          if (status.webBaseUrl !== undefined) {
            await settings.set('webBaseUrl', status.webBaseUrl)
          }
          if (status.user) set(currentUserAtom, status.user)
        } catch {
          // Non-fatal: next bootstrap will load the persisted session details.
        }
      }
    } catch (err) {
      oauthInProgress = false
      set(connectingAtom, false)
      set(connectErrorAtom, err instanceof Error ? err.message : String(err))
    }
  }, 2000)
}

export function ConnectView() {
  const orgId = read(orgIdInputAtom)
  const token = read(tokenInputAtom)
  const connecting = read(connectingAtom)
  const apiBaseUrl = read(apiBaseUrlAtom)
  const errorMsg = read(connectErrorAtom)
  const protection = read(secretsProtectionAtom)
  const needsReauth = read(needsReauthAtom)
  const wasConfigured = read(configuredAtom)
  const unavailable = protection === 'unavailable'
  const trimmedOrg = orgId.trim()
  const isRegion = looksLikeRegionBaseUrl(apiBaseUrl)
  const orgFormatWarning =
    trimmedOrg && (/^https?:\/\//i.test(trimmedOrg) || /\s/.test(trimmedOrg))
      ? '请填写纯组织 ID（例如 60d54f3d...），不要粘贴完整网址或包含空格。'
      : undefined
  const canSubmit =
    !unavailable &&
    !connecting &&
    !orgFormatWarning &&
    (trimmedOrg.length > 0 || isRegion) &&
    token.trim().length > 0

  async function handlePatConnect(): Promise<void> {
    if (!canSubmit) return
    const base = apiBaseUrl.trim()
    if (base) {
      try {
        await settings.set('apiBaseUrl', base)
      } catch {
        // Continue with existing settings.
      }
    }
    if (isRegion && !read(orgIdInputAtom).trim()) {
      set(orgIdInputAtom, 'region')
    }
    await connect()
  }

  return (
    <Stack gap="md">
      <Row justify="between" align="center">
        <Heading level={2}>连接云效</Heading>
        {needsReauth && wasConfigured ? (
          <Button variant="ghost" size="sm" onPress={cancelReauth}>
            返回列表
          </Button>
        ) : null}
      </Row>

      {unavailable ? (
        <Callout tone="danger" title="无法安全保存令牌" icon="error">
          当前运行环境缺少可用的系统密钥环，插件无法加密保存个人访问令牌，且不会以明文方式存储。请在支持系统密钥环的环境中重试。
        </Callout>
      ) : null}

      {needsReauth && !unavailable ? (
        <Callout tone="warning" title="请重新填写令牌" icon="warning">
          当前令牌无效或已过期。已保留组织 ID 和列表偏好，重新填写有效令牌或完成浏览器授权后即可继续使用。
        </Callout>
      ) : null}

      {errorMsg ? (
        <Callout tone="danger" title="连接云效失败" icon="error">
          {errorMsg}
        </Callout>
      ) : null}

      <Card
        title="Region 版（专属实例域名）"
        description={`适用于 ${EXAMPLE_REGION_BASE_URL} 形式的实例：支持浏览器一键 OAuth 授权（自动管理令牌刷新），也可在下方填写 Region 个人访问令牌（组织 ID 可留空）。`}
      >
        <Stack gap="sm">
          <Field label="实例访问域名 / OpenAPI 地址（Region 版填写）">
            <Input
              label="实例访问域名"
              labelHidden
              type="text"
              placeholder={EXAMPLE_REGION_BASE_URL}
              value={apiBaseUrl}
              disabled={connecting}
              onChange={(value) => set(apiBaseUrlAtom, value.trim())}
            />
          </Field>
          <Row gap="sm" align="center">
            <Button
              variant="solid"
              tone="accent"
              disabled={unavailable || connecting || !apiBaseUrl.trim()}
              onPress={() => void startRegionBrowserLogin()}
            >
              浏览器授权登录（OAuth）
            </Button>
            {connecting ? <Spinner label="正在验证令牌或等待浏览器授权…" /> : null}
          </Row>
          <Text size="xs" muted>
            浏览器授权基于 OAuth 2.0 授权码 + PKCE 与动态客户端注册，令牌与刷新凭证仅保存在 Orca 加密存储中。
          </Text>
        </Stack>
      </Card>

      <Box border radius="md" padding="sm" background="muted" gap="xs">
        <Text size="xs" weight="semibold">
          一站式研发协作面板
        </Text>
        <Text size="xs" muted>
          Projex 工作项 · Codeup 代码 PR · Flow 流水线，深度联动 Orca 工作区与本地 Agent。
        </Text>
      </Box>

      <Card
        title="云效个人访问令牌连接（中心站 / Region 通用）"
        description="中心站连接至 openapi-rdc.aliyuncs.com（需填组织 ID）；Region 站填上方实例域名（组织 ID 自动填充）。"
      >
        <Stack gap="sm">
          <Field label="组织 ID" required={!isRegion} error={orgFormatWarning}>
            <Input
              label="组织 ID"
              labelHidden
              type="text"
              placeholder={isRegion ? 'Region 版可留空，自动使用占位值' : '例如 60d54f3d...'}
              value={orgId}
              disabled={unavailable || connecting}
              onChange={(value) => {
                set(orgIdInputAtom, value)
              }}
              onSubmit={() => {
                if (canSubmit) void handlePatConnect()
              }}
            />
          </Field>
          <Field label="个人访问令牌" required>
            <Input
              label="个人访问令牌"
              labelHidden
              type="password"
              placeholder="输入 pt-... 个人访问令牌"
              value={token}
              disabled={unavailable || connecting}
              onChange={(value) => {
                set(tokenInputAtom, value)
                if (errorMsg) set(connectErrorAtom, null)
              }}
              onSubmit={() => {
                if (canSubmit) void handlePatConnect()
              }}
            />
          </Field>
          <Row gap="sm" align="center">
            <Button variant="solid" tone="accent" disabled={!canSubmit} onPress={() => void handlePatConnect()}>
              连接
            </Button>
          </Row>
        </Stack>
      </Card>

      <Collapsible title="如何获取组织 ID 与个人访问令牌？" defaultOpen={false}>
        <Stack gap="xs">
          <Text size="xs" muted>
            1. 组织 ID（仅中心站必填）：登录云效后在「管理后台 → 基本信息」中复制组织 ID（organizationId）。
          </Text>
          <Text size="xs" muted>
            2. 个人访问令牌：在个人设置「个人访问令牌」中创建令牌（Region 版也可直接使用上方浏览器授权登录）。
          </Text>
          <Text size="xs" muted>
            3. 最小权限建议：组织管理（用户只读）与项目协作（工作项只读）。如需新建/修改工作项、评论、代码 PR 或 Flow 流水线，再按需勾选对应读写权限。
          </Text>
        </Stack>
      </Collapsible>

      <Text muted size="xs">
        令牌通过 Orca 加密存储保存，不会写入日志、明文文件或界面回显。
      </Text>
    </Stack>
  )
}
