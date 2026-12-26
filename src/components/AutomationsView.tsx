import {
  Badge,
  Box,
  Button,
  Callout,
  Code,
  Heading,
  read,
  Row,
  Separator,
  Spinner,
  Stack,
  Text
} from 'orca'
import {
  automationsAtom,
  automationsBusyAtom,
  automationsErrorAtom,
  automationsLoadingAtom,
  closeToolView,
  createAutomationFromTemplate,
  deleteAutomationById,
  loadAutomations
} from '../focus-state'
import { SubViewHeader } from './shared'

export function AutomationsView() {
  const items = read(automationsAtom)
  const loading = read(automationsLoadingAtom)
  const error = read(automationsErrorAtom)
  const busy = read(automationsBusyAtom)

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
            onPress={() => void loadAutomations()}
          >
            刷新
          </Button>
        }
      />

      <Heading level={2}>定时巡检模板</Heading>

      <Text size="xs" muted>
        通过 Orca Automations 创建定时 Agent 巡检任务，即使未打开面板也会按计划执行。
      </Text>

      <Stack gap="xs">
        <Box border radius="md" padding="sm" background="card" gap="xs">
          <Row justify="between" align="center" gap="xs">
            <Text size="sm" weight="medium">每日待审 PR 提醒</Text>
            <Code>0 9 * * 1-5</Code>
          </Row>
          <Text size="xs" muted>工作日早 9 点汇总待评审 PR 与未解决评论。</Text>
          <Row>
            <Button
              size="xs"
              variant="outline"
              icon="add"
              disabled={busy}
              onPress={() => void createAutomationFromTemplate('daily-pr')}
            >
              一键启用
            </Button>
          </Row>
        </Box>

        <Box border radius="md" padding="sm" background="card" gap="xs">
          <Row justify="between" align="center" gap="xs">
            <Text size="sm" weight="medium">失败 CI 晨间诊断</Text>
            <Code>15 9 * * 1-5</Code>
          </Row>
          <Text size="xs" muted>工作日汇总昨夜失败的流水线并生成排查建议。</Text>
          <Row>
            <Button
              size="xs"
              variant="outline"
              icon="add"
              disabled={busy}
              onPress={() => void createAutomationFromTemplate('daily-ci')}
            >
              一键启用
            </Button>
          </Row>
        </Box>

        <Box border radius="md" padding="sm" background="card" gap="xs">
          <Row justify="between" align="center" gap="xs">
            <Text size="sm" weight="medium">高优缺陷巡检</Text>
            <Code>30 9 * * 1-5</Code>
          </Row>
          <Text size="xs" muted>每日梳理分配给我或未关闭的高优缺陷。</Text>
          <Row>
            <Button
              size="xs"
              variant="outline"
              icon="add"
              disabled={busy}
              onPress={() => void createAutomationFromTemplate('daily-bug')}
            >
              一键启用
            </Button>
          </Row>
        </Box>
      </Stack>

      <Separator />

      <Heading level={3}>{`已有定时任务（${items.length}）`}</Heading>
      {error ? (
        <Callout tone="warning" title="无法读取定时任务" icon="warning">
          {error}
        </Callout>
      ) : null}
      {loading && items.length === 0 ? <Spinner label="正在加载定时任务…" /> : null}
      <Stack gap="xs">
        {items.map((a) => (
          <Box key={a.id} border radius="md" padding="sm" background="muted" gap="xs">
            <Row justify="between" align="center" gap="xs">
              <Row gap="xs" align="center" wrap>
                <Text size="xs" weight="semibold">{a.name}</Text>
                <Badge tone={a.enabled ? 'success' : 'neutral'}>
                  {a.enabled ? '已启用' : '已停用'}
                </Badge>
              </Row>
              <Button
                size="xs"
                variant="ghost"
                tone="danger"
                disabled={busy}
                onPress={() => void deleteAutomationById(a.id)}
              >
                删除
              </Button>
            </Row>
            <Text size="xs" muted>
              {`Agent: ${a.agent} · 计划: ${a.schedule ?? '-'}`}
            </Text>
          </Box>
        ))}
      </Stack>
    </Stack>
  )
}
