import {
  Button,
  Callout,
  Card,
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
  const canSubmit = !unavailable && !connecting && orgId.trim().length > 0 && token.trim().length > 0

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
          当前令牌无效或已过期。已保留组织 ID 和列表偏好，重新填写有效令牌后即可继续查看。
        </Callout>
      ) : null}

      {errorMsg ? (
        <Callout tone="danger" title="连接失败" icon="error">
          {errorMsg}
        </Callout>
      ) : null}

      <Card title="云效中心站凭据" description="使用只读个人访问令牌连接到 openapi-rdc.aliyuncs.com。">
        <Stack gap="sm">
          <Input
            label="组织 ID"
            placeholder="例如 60d54f3d..."
            value={orgId}
            disabled={unavailable || connecting}
            onChange={(value) => set(orgIdInputAtom, value)}
          />
          <Input
            label="个人访问令牌"
            type="password"
            placeholder="输入 pt-... 只读访问令牌"
            value={token}
            disabled={unavailable || connecting}
            onChange={(value) => set(tokenInputAtom, value)}
            onSubmit={() => {
              if (canSubmit) void connect()
            }}
          />
          <Row gap="sm" align="center">
            <Button variant="solid" tone="accent" disabled={!canSubmit} onPress={() => void connect()}>
              连接
            </Button>
            {connecting ? <Spinner label="正在验证令牌并加载项目…" /> : null}
          </Row>
        </Stack>
      </Card>

      <Text muted size="xs">
        建议按最小权限申请令牌：项目协作（工作项只读）与组织管理（用户只读）。令牌通过 Orca 加密存储保存，不会写入日志或界面回显。
      </Text>
    </Stack>
  )
}
