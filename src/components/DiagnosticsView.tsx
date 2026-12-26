import {
  Badge,
  Box,
  Button,
  Heading,
  read,
  Row,
  Spinner,
  Stack,
  Text
} from 'orca'
import {
  closeToolView,
  diagnosticsCheckedAtAtom,
  diagnosticsItemsAtom,
  diagnosticsLoadingAtom,
  runDiagnostics
} from '../focus-state'
import { formatDateTime } from '../panel-state'
import { openSafeExternalUrl, SubViewHeader } from './shared'

export function DiagnosticsView() {
  const items = read(diagnosticsItemsAtom)
  const loading = read(diagnosticsLoadingAtom)
  const checkedAt = read(diagnosticsCheckedAtAtom)

  return (
    <Stack gap="md">
      <SubViewHeader
        backLabel="← 返回"
        onBack={closeToolView}
        actions={
          <Button
            size="xs"
            variant="outline"
            icon="refresh"
            disabled={loading}
            onPress={() => void runDiagnostics()}
          >
            重新体检
          </Button>
        }
      />

      <Stack gap="xs">
        <Heading level={2}>权限与连接体检</Heading>
        {checkedAt ? (
          <Text size="xs" muted>
            {`上次检查：${formatDateTime(checkedAt)}`}
          </Text>
        ) : null}
      </Stack>

      {loading && items.length === 0 ? <Spinner label="正在检查各模块权限…" /> : null}

      <Stack gap="xs">
        {items.map((item) => {
          const tone = item.status === 'ok' ? 'success' : item.status === 'warn' ? 'warning' : 'danger'
          const label = item.status === 'ok' ? '就绪' : item.status === 'warn' ? '受限' : '失败'
          return (
            <Box key={item.id} border={tone === 'danger' ? 'danger' : true} radius="md" padding="sm" background="card" gap="xs">
              <Row justify="between" align="center" gap="xs">
                <Text size="sm" weight="medium">
                  {item.name}
                </Text>
                <Badge tone={tone}>{label}</Badge>
              </Row>
              <Text size="xs" muted>
                {item.detail}
              </Text>
              {item.hint ? (
                <Text size="xs" tone="warning">
                  {item.hint}
                </Text>
              ) : null}
            </Box>
          )
        })}
      </Stack>

      <Row gap="xs" wrap>
        <Button
          size="xs"
          variant="outline"
          icon="open-external"
          onPress={() => void openSafeExternalUrl('https://account-devops.aliyun.com/settings/personalAccessToken')}
        >
          管理云效 PAT 权限
        </Button>
      </Row>
    </Stack>
  )
}
