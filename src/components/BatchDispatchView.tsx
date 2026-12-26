import {
  Badge,
  Box,
  Button,
  Checkbox,
  Code,
  Field,
  Heading,
  Input,
  read,
  Row,
  Select,
  set,
  Spinner,
  Stack,
  Text
} from 'orca'
import { closeToolView } from '../focus-state'
import {
  batchDispatchAgentAtom,
  batchDispatchBaseBranchAtom,
  batchDispatchConcurrencyAtom,
  batchDispatchProjectIdAtom,
  batchDispatchResultsAtom,
  batchDispatchSkipSetupAtom,
  batchDispatchSubmittingAtom,
  batchSelectedIdsAtom,
  orcaProjectsAtom,
  submitBatchDispatch,
  workitemsAtom
} from '../panel-state'
import { ORCA_AGENT_OPTIONS } from '../protocol'
import { suggestBranchName } from '../task-actions'
import { SubViewHeader } from './shared'

const EMPTY_OPT = '__empty__'

export function BatchDispatchView() {
  const selectedIds = read(batchSelectedIdsAtom)
  const items = read(workitemsAtom).filter((w) => selectedIds.includes(w.id))
  const projects = read(orcaProjectsAtom).filter((p) => p.kind === 'git')
  const projectId = read(batchDispatchProjectIdAtom)
  const baseBranch = read(batchDispatchBaseBranchAtom)
  const agent = read(batchDispatchAgentAtom)
  const concurrency = read(batchDispatchConcurrencyAtom)
  const skipSetup = read(batchDispatchSkipSetupAtom)
  const submitting = read(batchDispatchSubmittingAtom)
  const results = read(batchDispatchResultsAtom)

  const projectOptions =
    projects.length > 0
      ? projects.map((p) => ({ value: p.id, label: p.name }))
      : [{ value: EMPTY_OPT, label: '暂无可用 Git 项目', disabled: true }]
  const effectiveProject =
    projects.length > 0 && projectOptions.some((o) => o.value === projectId)
      ? projectId
      : projectOptions[0].value

  const concurrencyOptions = [1, 2, 3, 4, 5].map((n) => ({
    value: String(n),
    label: `并发 ${n} 个工作区`
  }))

  return (
    <Stack gap="md">
      <SubViewHeader backLabel="← 返回工作项" onBack={closeToolView} />
      <Heading level={2}>{`批量派发 Agent（${items.length}）`}</Heading>

      <Field label="目标 Git 项目" required>
        <Select
          label="目标 Git 项目"
          labelHidden
          value={effectiveProject}
          options={projectOptions}
          disabled={submitting || projects.length === 0}
          onChange={(val) => {
            if (val !== EMPTY_OPT) set(batchDispatchProjectIdAtom, val)
          }}
        />
      </Field>

      <Field label="基础分支（可选）">
        <Input
          label="基础分支"
          labelHidden
          placeholder="留空使用默认分支"
          value={baseBranch}
          disabled={submitting}
          onChange={(val) => set(batchDispatchBaseBranchAtom, val)}
        />
      </Field>

      <Field label="Agent" required>
        <Select
          label="Agent"
          labelHidden
          value={ORCA_AGENT_OPTIONS.some((o) => o.value === agent) ? agent : 'claude'}
          options={ORCA_AGENT_OPTIONS}
          disabled={submitting}
          onChange={(val) => set(batchDispatchAgentAtom, val)}
        />
      </Field>

      <Field label="并发度">
        <Select
          label="并发度"
          labelHidden
          value={String(concurrency)}
          options={concurrencyOptions}
          disabled={submitting}
          onChange={(val) => set(batchDispatchConcurrencyAtom, Number(val) || 2)}
        />
      </Field>

      <Checkbox
        label="跳过工作区初始化脚本（skip setup）"
        checked={skipSetup}
        disabled={submitting}
        onChange={(checked) => set(batchDispatchSkipSetupAtom, checked)}
      />

      <Box border radius="md" padding="sm" background="muted" gap="xs">
        <Text size="xs" weight="semibold">
          将创建的 Worktree 列表
        </Text>
        {items.map((wi) => (
          <Row key={wi.id} justify="between" align="center" gap="xs">
            <Row gap="xs" align="center" wrap>
              <Code>{wi.serialNumber}</Code>
              <Text size="xs" truncate>{wi.subject}</Text>
            </Row>
            <Code>{suggestBranchName(wi)}</Code>
          </Row>
        ))}
      </Box>

      {results.length > 0 ? (
        <Box border radius="md" padding="sm" background="card" gap="xs">
          <Text size="xs" weight="semibold">
            执行结果
          </Text>
          {results.map((r) => (
            <Row key={r.workitemId} justify="between" align="center" gap="xs">
              <Row gap="xs" align="center">
                <Code>{r.serialNumber}</Code>
                <Badge tone={r.ok ? 'success' : 'danger'}>{r.ok ? '已创建' : '失败'}</Badge>
              </Row>
              {r.error ? <Text size="xs" tone="danger" truncate>{r.error}</Text> : null}
            </Row>
          ))}
        </Box>
      ) : null}

      <Row gap="sm" align="center">
        <Button
          variant="solid"
          tone="accent"
          icon="rocket"
          disabled={submitting || items.length === 0 || projects.length === 0}
          onPress={() => void submitBatchDispatch()}
        >
          开始批量派发
        </Button>
        {submitting ? <Spinner label="正在并发创建工作区…" /> : null}
      </Row>
    </Stack>
  )
}
