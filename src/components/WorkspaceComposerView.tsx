import {
  Badge,
  Box,
  Button,
  Callout,
  Checkbox,
  Code,
  Field,
  Heading,
  Input,
  RadioGroup,
  read,
  Row,
  Select,
  Separator,
  set,
  Spinner,
  Stack,
  Text,
  Textarea
} from 'orca'
import {
  closeWorkspaceComposer,
  composerAgentAtom,
  composerBaseBranchAtom,
  composerBranchNameAtom,
  composerErrorAtom,
  composerModeAtom,
  composerOpenAfterAtom,
  composerProjectIdAtom,
  composerPromptAtom,
  composerPromptDirtyAtom,
  composerPromptLoadingAtom,
  composerSkipSetupAtom,
  composerSubmittingAtom,
  composerSyncWorkitemAtom,
  composerWorkspaceIdAtom,
  copyTextWithFeedback,
  currentUserAtom,
  focusedWorkspaceIdAtom,
  mergeStatusOptions,
  observedStatusesAtom,
  openLinkedWorkspace,
  orcaProjectsAtom,
  orcaStateErrorAtom,
  orcaStateLoadingAtom,
  orcaWorkspacesAtom,
  patchPrefs,
  refreshOrcaState,
  resetComposerPrompt,
  submitWorkspaceComposer,
  unlinkWorkitemWorkspace,
  workflowStatusesAtom,
  workspaceComposerTargetAtom,
  workspaceLinksAtom,
  type ComposerMode
} from '../panel-state'
import { ORCA_AGENT_OPTIONS } from '../protocol'
import { findInProgressStatus, validateBranchName } from '../task-actions'
import { SubViewHeader } from './shared'

const EMPTY_OPTION_VALUE = '__empty__'
const NO_AGENT_VALUE = '__none__'

export function WorkspaceComposerView() {
  const target = read(workspaceComposerTargetAtom)
  if (!target) return null

  const mode = read(composerModeAtom)
  const orcaProjects = read(orcaProjectsAtom)
  const orcaWorkspaces = read(orcaWorkspacesAtom)
  const focusedWorkspaceId = read(focusedWorkspaceIdAtom)
  const orcaLoading = read(orcaStateLoadingAtom)
  const orcaError = read(orcaStateErrorAtom)
  const allLinks = read(workspaceLinksAtom)
  const linked = target.linkableWorkitemId ? (allLinks[target.linkableWorkitemId] ?? []) : []

  const selectedProjectId = read(composerProjectIdAtom)
  const selectedWorkspaceId = read(composerWorkspaceIdAtom)
  const branchName = read(composerBranchNameAtom)
  const baseBranch = read(composerBaseBranchAtom)
  const selectedAgent = read(composerAgentAtom)
  const prompt = read(composerPromptAtom)
  const promptDirty = read(composerPromptDirtyAtom)
  const promptLoading = read(composerPromptLoadingAtom)
  const openAfter = read(composerOpenAfterAtom)
  const skipSetup = read(composerSkipSetupAtom)
  const syncWorkitem = read(composerSyncWorkitemAtom)
  const submitting = read(composerSubmittingAtom)
  const errorMsg = read(composerErrorAtom)
  const currentUser = read(currentUserAtom)
  const workflowStatuses = read(workflowStatusesAtom)
  const observedStatuses = read(observedStatusesAtom)

  const branchError = validateBranchName(branchName)
  const inProgressStatus = findInProgressStatus(
    mergeStatusOptions(workflowStatuses, observedStatuses, [], {})
  )
  const needsStatusSync =
    target.kind === 'workitem' &&
    Boolean(inProgressStatus && inProgressStatus.id !== target.workitemStatusId)
  const needsAssigneeSync =
    target.kind === 'workitem' &&
    Boolean(currentUser && currentUser.id !== target.workitemAssignedToId)
  const syncLabel =
    needsStatusSync && needsAssigneeSync
      ? `同时将工作项设为「${inProgressStatus!.name}」并指派给我`
      : needsStatusSync
        ? `同时将工作项设为「${inProgressStatus!.name}」`
        : '同时将工作项指派给我'

  const modeOptions: { value: ComposerMode; label: string }[] = target.linkableWorkitemId
    ? [
        { value: 'create', label: '新建工作区' },
        { value: 'launch', label: '启动 Agent' },
        { value: 'link', label: '仅关联' }
      ]
    : [
        { value: 'launch', label: '启动 Agent' },
        { value: 'create', label: '新建工作区' }
      ]
  const effectiveMode: ComposerMode = modeOptions.some((o) => o.value === mode)
    ? mode
    : modeOptions[0].value

  const gitProjects = orcaProjects.filter((p) => p.kind === 'git')
  const projectOptions =
    gitProjects.length > 0
      ? gitProjects.slice(0, 499).map((p) => ({
          value: p.id,
          label: p.hostId && p.hostId !== 'local' ? `${p.name}（${p.hostId}）` : p.name
        }))
      : [
          {
            value: EMPTY_OPTION_VALUE,
            label: orcaLoading ? '正在加载 Git 项目…' : '暂无可用 Git 项目',
            disabled: true
          }
        ]
  const effectiveProjectValue =
    gitProjects.length > 0 && projectOptions.some((o) => o.value === selectedProjectId)
      ? selectedProjectId
      : projectOptions[0].value

  const workspaceOptions =
    orcaWorkspaces.length > 0
      ? orcaWorkspaces.slice(0, 499).map((w) => {
          const prefix = w.projectName ? `${w.projectName} / ` : ''
          const branch = w.branch ? ` (${w.branch})` : ''
          const focused = w.id === focusedWorkspaceId ? '（当前工作区）' : ''
          return { value: w.id, label: `${prefix}${w.name}${branch}${focused}` }
        })
      : [
          {
            value: EMPTY_OPTION_VALUE,
            label: orcaLoading ? '正在加载工作区…' : '暂无可用工作区',
            disabled: true
          }
        ]
  const effectiveWorkspaceValue =
    orcaWorkspaces.length > 0 && workspaceOptions.some((o) => o.value === selectedWorkspaceId)
      ? selectedWorkspaceId
      : workspaceOptions[0].value

  const createAgentOptions = [
    { value: NO_AGENT_VALUE, label: '不启动（仅创建工作区）' },
    ...ORCA_AGENT_OPTIONS
  ]
  const effectiveCreateAgent = createAgentOptions.some((o) => o.value === selectedAgent)
    ? selectedAgent
    : NO_AGENT_VALUE
  const effectiveLaunchAgent = ORCA_AGENT_OPTIONS.some((o) => o.value === selectedAgent)
    ? selectedAgent
    : ORCA_AGENT_OPTIONS[0].value

  const canSubmit =
    !submitting &&
    (effectiveMode === 'create'
      ? gitProjects.length > 0 && branchName.trim().length > 0 && !branchError
      : effectiveMode === 'launch'
        ? orcaWorkspaces.length > 0 && Boolean(effectiveLaunchAgent)
        : orcaWorkspaces.length > 0 && Boolean(target.linkableWorkitemId))

  const submitLabel =
    effectiveMode === 'create'
      ? effectiveCreateAgent !== NO_AGENT_VALUE
        ? '创建工作区并启动 Agent'
        : '创建工作区'
      : effectiveMode === 'launch'
        ? target.linkableWorkitemId
          ? '启动 Agent 并关联'
          : '启动 Agent'
        : '关联工作区'

  return (
    <Stack gap="md">
      <SubViewHeader
        backLabel="← 返回"
        onBack={closeWorkspaceComposer}
        refreshing={orcaLoading}
        actions={
          <Button
            size="xs"
            variant="outline"
            icon="refresh"
            disabled={orcaLoading}
            onPress={() => void refreshOrcaState()}
          >
            刷新工作区
          </Button>
        }
      />

      <Stack gap="xs">
        <Heading level={2}>工作区与 Agent</Heading>
        <Row gap="xs" align="center" wrap>
          <Code>{target.badge}</Code>
          <Text size="sm" truncate>
            {target.title}
          </Text>
        </Row>
      </Stack>

      {orcaError ? (
        <Callout tone="warning" title="无法读取 Orca 项目/工作区" icon="warning">
          {orcaError.message}
        </Callout>
      ) : null}

      {errorMsg ? (
        <Callout tone="danger" title="操作失败" icon="error">
          {errorMsg}
        </Callout>
      ) : null}

      {target.linkableWorkitemId && linked.length > 0 ? (
        <Box border radius="md" padding="sm" background="muted" gap="xs">
          <Text size="xs" weight="semibold">
            {`已关联工作区（${linked.length}）`}
          </Text>
          {linked.map((lw) => (
            <Row key={lw.workspaceId} justify="between" align="center" gap="xs" wrap>
              <Row gap="xs" align="center" wrap>
                <Badge tone="accent">{lw.name}</Badge>
                {lw.branch && lw.branch !== lw.name ? (
                  <Text size="xs" muted>
                    {lw.branch}
                  </Text>
                ) : null}
              </Row>
              <Row gap="xs">
                <Button size="xs" variant="outline" onPress={() => void openLinkedWorkspace(lw.workspaceId)}>
                  打开
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  icon="bot"
                  onPress={() => {
                    set(composerModeAtom, 'launch')
                    set(composerWorkspaceIdAtom, lw.workspaceId)
                    set(composerErrorAtom, null)
                    if (read(composerAgentAtom) === NO_AGENT_VALUE) {
                      set(composerAgentAtom, ORCA_AGENT_OPTIONS[0].value)
                    }
                  }}
                >
                  启动 Agent
                </Button>
                <Button
                  size="xs"
                  variant="ghost"
                  onPress={() =>
                    void unlinkWorkitemWorkspace(target.linkableWorkitemId!, lw.workspaceId)
                  }
                >
                  取消关联
                </Button>
              </Row>
            </Row>
          ))}
        </Box>
      ) : null}

      <RadioGroup
        label="操作模式"
        orientation="horizontal"
        value={effectiveMode}
        options={modeOptions}
        onChange={(val) => {
          set(composerModeAtom, val as ComposerMode)
          set(composerErrorAtom, null)
          if (val === 'launch' && read(composerAgentAtom) === NO_AGENT_VALUE) {
            set(composerAgentAtom, ORCA_AGENT_OPTIONS[0].value)
          }
        }}
      />

      <Separator />

      {effectiveMode === 'create' ? (
        <Stack gap="sm">
          <Field label="目标 Git 项目" required>
            <Select
              label="目标 Git 项目"
              labelHidden
              value={effectiveProjectValue}
              options={projectOptions}
              disabled={gitProjects.length === 0 || submitting}
              onChange={(val) => {
                if (val !== EMPTY_OPTION_VALUE) set(composerProjectIdAtom, val)
                if (errorMsg) set(composerErrorAtom, null)
              }}
            />
          </Field>

          <Field label="工作区 / 分支名" required error={branchError ?? undefined}>
            <Row gap="xs" align="center">
              <Box grow>
                <Input
                  label="工作区 / 分支名"
                  labelHidden
                  value={branchName}
                  placeholder="例如 feat/CORE-101"
                  invalid={Boolean(branchError)}
                  disabled={submitting}
                  onChange={(val) => {
                    set(composerBranchNameAtom, val)
                    if (errorMsg) set(composerErrorAtom, null)
                  }}
                />
              </Box>
              <Button
                size="sm"
                variant="outline"
                icon="copy"
                onPress={() => {
                  const name = branchName.trim() || target.suggestedBranch
                  void copyTextWithFeedback(name, `分支名：${name}`)
                }}
              >
                复制分支名
              </Button>
            </Row>
          </Field>

          <Field label="基础分支（可选）">
            <Input
              label="基础分支（可选）"
              labelHidden
              value={baseBranch}
              placeholder="留空则使用仓库默认分支"
              disabled={submitting}
              onChange={(val) => {
                set(composerBaseBranchAtom, val)
                if (errorMsg) set(composerErrorAtom, null)
              }}
            />
          </Field>

          <Field label="启动 Agent">
            <Select
              label="启动 Agent"
              labelHidden
              value={effectiveCreateAgent}
              options={createAgentOptions}
              disabled={submitting}
              onChange={(val) => {
                set(composerAgentAtom, val)
                if (errorMsg) set(composerErrorAtom, null)
              }}
            />
          </Field>

          {effectiveCreateAgent !== NO_AGENT_VALUE ? (
            <Stack gap="xs">
              <Row justify="between" align="center" gap="xs">
                <Text size="xs" weight="medium">
                  初始 Prompt（已自动带入上下文）
                </Text>
                <Row gap="xs" align="center">
                  {promptLoading ? <Spinner label="正在补充详情…" /> : null}
                  {promptDirty ? (
                    <Button size="xs" variant="ghost" disabled={submitting} onPress={resetComposerPrompt}>
                      重置默认
                    </Button>
                  ) : null}
                </Row>
              </Row>
              <Textarea
                label="初始 Prompt"
                labelHidden
                rows={6}
                value={prompt}
                disabled={submitting}
                onChange={(val) => {
                  set(composerPromptDirtyAtom, true)
                  set(composerPromptAtom, val)
                }}
              />
            </Stack>
          ) : null}

          <Checkbox
            label="创建后自动打开该工作区"
            checked={openAfter}
            disabled={submitting}
            onChange={(checked) => set(composerOpenAfterAtom, checked)}
          />
          <Checkbox
            label="跳过工作区初始化脚本（skip setup）"
            checked={skipSetup}
            disabled={submitting}
            onChange={(checked) => set(composerSkipSetupAtom, checked)}
          />
          {needsStatusSync || needsAssigneeSync ? (
            <Checkbox
              label={syncLabel}
              checked={syncWorkitem}
              disabled={submitting}
              onChange={(checked) => {
                set(composerSyncWorkitemAtom, checked)
                patchPrefs({ syncWorkitemOnStart: checked })
              }}
            />
          ) : null}
        </Stack>
      ) : null}

      {effectiveMode === 'launch' ? (
        <Stack gap="sm">
          <Field label="目标工作区" required>
            <Select
              label="目标工作区"
              labelHidden
              value={effectiveWorkspaceValue}
              options={workspaceOptions}
              disabled={orcaWorkspaces.length === 0 || submitting}
              onChange={(val) => {
                if (val !== EMPTY_OPTION_VALUE) set(composerWorkspaceIdAtom, val)
                if (errorMsg) set(composerErrorAtom, null)
              }}
            />
          </Field>

          <Field label="选择 Agent" required>
            <Select
              label="选择 Agent"
              labelHidden
              value={effectiveLaunchAgent}
              options={ORCA_AGENT_OPTIONS}
              disabled={submitting}
              onChange={(val) => {
                set(composerAgentAtom, val)
                if (errorMsg) set(composerErrorAtom, null)
              }}
            />
          </Field>

          <Stack gap="xs">
            <Row justify="between" align="center" gap="xs">
              <Text size="xs" weight="medium">
                初始 Prompt（已自动带入上下文）
              </Text>
              <Row gap="xs" align="center">
                {promptLoading ? <Spinner label="正在补充详情…" /> : null}
                {promptDirty ? (
                  <Button size="xs" variant="ghost" disabled={submitting} onPress={resetComposerPrompt}>
                    重置默认
                  </Button>
                ) : null}
              </Row>
            </Row>
            <Textarea
              label="初始 Prompt"
              labelHidden
              rows={6}
              value={prompt}
              disabled={submitting}
              onChange={(val) => {
                set(composerPromptDirtyAtom, true)
                set(composerPromptAtom, val)
              }}
            />
          </Stack>

          <Checkbox
            label="启动后切换到该工作区"
            checked={openAfter}
            disabled={submitting}
            onChange={(checked) => set(composerOpenAfterAtom, checked)}
          />
          {needsStatusSync || needsAssigneeSync ? (
            <Checkbox
              label={syncLabel}
              checked={syncWorkitem}
              disabled={submitting}
              onChange={(checked) => {
                set(composerSyncWorkitemAtom, checked)
                patchPrefs({ syncWorkitemOnStart: checked })
              }}
            />
          ) : null}
        </Stack>
      ) : null}

      {effectiveMode === 'link' && target.linkableWorkitemId ? (
        <Stack gap="sm">
          <Field label="选择要关联的工作区" required>
            <Select
              label="选择要关联的工作区"
              labelHidden
              value={effectiveWorkspaceValue}
              options={workspaceOptions}
              disabled={orcaWorkspaces.length === 0 || submitting}
              onChange={(val) => {
                if (val !== EMPTY_OPTION_VALUE) set(composerWorkspaceIdAtom, val)
                if (errorMsg) set(composerErrorAtom, null)
              }}
            />
          </Field>
          <Text size="xs" muted>
            关联记录仅保存在当前插件的本地存储中，用于快速跳转和「已关联」筛选。
          </Text>
        </Stack>
      ) : null}

      <Row gap="sm" align="center">
        <Button
          variant="solid"
          tone="accent"
          disabled={!canSubmit}
          onPress={() => void submitWorkspaceComposer()}
        >
          {submitLabel}
        </Button>
        {submitting ? <Spinner label="正在处理…" /> : null}
      </Row>
    </Stack>
  )
}
