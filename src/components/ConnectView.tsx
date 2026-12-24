import {
  Box,
  Button,
  Callout,
  Card,
  Collapsible,
  Field,
  Heading,
  Input,
  read,
  Row,
  set,
  Spinner,
  Stack,
  Text
} from 'orca'
import {
  cancelReauth,
  configuredAtom,
  connect,
  connectErrorAtom,
  connectingAtom,
  needsReauthAtom,
  orgIdInputAtom,
  secretsProtectionAtom,
  tokenInputAtom
} from '../panel-state'

export function ConnectView() {
  const orgId = read(orgIdInputAtom)
  const token = read(tokenInputAtom)
  const connecting = read(connectingAtom)
  const errorMsg = read(connectErrorAtom)
  const protection = read(secretsProtectionAtom)
  const needsReauth = read(needsReauthAtom)
  const wasConfigured = read(configuredAtom)
  const unavailable = protection === 'unavailable'
  const trimmedOrg = orgId.trim()
  const orgFormatWarning =
    trimmedOrg && (/^https?:\/\//i.test(trimmedOrg) || /\s/.test(trimmedOrg))
      ? '请填写纯组织 ID（例如 60d54f3d...），不要粘贴完整网址或包含空格。'
      : undefined
  const canSubmit =
    !unavailable && !connecting && !orgFormatWarning && trimmedOrg.length > 0 && token.trim().length > 0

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
          当前令牌无效或已过期。已保留组织 ID 和列表偏好，重新填写有效令牌后即可继续使用。
        </Callout>
      ) : null}

      {errorMsg ? (
        <Callout tone="danger" title="连接失败" icon="error">
          {errorMsg}
        </Callout>
      ) : null}

      <Box border radius="md" padding="sm" background="muted" gap="xs">
        <Text size="xs" weight="semibold">
          一站式研发协作面板
        </Text>
        <Text size="xs" muted>
          Projex 工作项 · Codeup 代码 PR · Flow 流水线，深度联动 Orca 工作区与本地 Agent。
        </Text>
      </Box>

      <Card
        title="云效中心站凭据"
        description="连接至 openapi-rdc.aliyuncs.com。只读令牌即可浏览，按需开通写权限与 Codeup / Flow 权限。"
      >
        <Stack gap="sm">
          <Field label="组织 ID" required error={orgFormatWarning}>
            <Input
              label="组织 ID"
              labelHidden
              placeholder="例如 60d54f3d..."
              value={orgId}
              invalid={Boolean(orgFormatWarning)}
              disabled={unavailable || connecting}
              onChange={(value) => {
                set(orgIdInputAtom, value)
                if (errorMsg) set(connectErrorAtom, null)
              }}
              onSubmit={() => {
                if (canSubmit) void connect()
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
                if (canSubmit) void connect()
              }}
            />
          </Field>
          <Row gap="sm" align="center">
            <Button variant="solid" tone="accent" disabled={!canSubmit} onPress={() => void connect()}>
              连接
            </Button>
            {connecting ? <Spinner label="正在验证令牌并加载项目…" /> : null}
          </Row>
        </Stack>
      </Card>

      <Collapsible title="如何获取组织 ID 与个人访问令牌？" defaultOpen={false}>
        <Stack gap="xs">
          <Text size="xs" muted>
            1. 组织 ID：登录云效后在「管理后台 → 基本信息」中复制组织 ID（organizationId）。
          </Text>
          <Text size="xs" muted>
            2. 个人访问令牌：在右上角头像「个人设置 → 个人访问令牌」中创建令牌。
          </Text>
          <Text size="xs" muted>
            3. 最小权限建议：组织管理（用户只读）与项目协作（工作项只读）。如需新建/修改工作项、评论、代码 PR 或 Flow 流水线，再按需勾选对应读写权限。
          </Text>
        </Stack>
      </Collapsible>

      <Text muted size="xs">
        令牌通过 Orca 加密存储保存，不会写入日志或界面回显。
      </Text>
    </Stack>
  )
}
