import {
  Badge,
  Box,
  Button,
  Callout,
  Field,
  Heading,
  IconButton,
  Input,
  read,
  Row,
  Select,
  set,
  Spinner,
  Stack,
  Text,
  Textarea
} from 'orca'
import {
  clearCreateWorkitemDraft,
  closeCreateWorkitem,
  createAssigneeFilterAtom,
  createAssigneeIdAtom,
  createCategoryAtom,
  createDescDraftAtom,
  createErrorAtom,
  createPriorityAtom,
  createSprintIdAtom,
  createSubjectDraftAtom,
  createSubmittingAtom,
  createTypeIdAtom,
  createTypesAtom,
  createTypesLoadingAtom,
  currentUserAtom,
  loadOrgMembers,
  mergeAssigneeOptions,
  normalizePrefs,
  orgMembersAtom,
  orgMembersLoadingAtom,
  prefsAtom,
  projectsAtom,
  setCreateCategory,
  sprintsAtom,
  submitCreateWorkitem,
  workitemsAtom
} from '../panel-state'
import { CATEGORY_LABELS, type WorkitemCategory } from '../protocol'
import { SubViewHeader } from './shared'

const EMPTY_VALUE = '__empty__'

const CATEGORY_OPTIONS: readonly { value: WorkitemCategory; label: string }[] = [
  { value: 'Req', label: CATEGORY_LABELS.Req },
  { value: 'Task', label: CATEGORY_LABELS.Task },
  { value: 'Bug', label: CATEGORY_LABELS.Bug }
]

export function CreateWorkitemView() {
  const prefs = normalizePrefs(read(prefsAtom))
  const projects = read(projectsAtom)
  const category = read(createCategoryAtom)
  const types = read(createTypesAtom)
  const typesLoading = read(createTypesLoadingAtom)
  const selectedTypeId = read(createTypeIdAtom)
  const selectedAssigneeId = read(createAssigneeIdAtom)
  const assigneeFilter = read(createAssigneeFilterAtom)
  const subject = read(createSubjectDraftAtom)
  const description = read(createDescDraftAtom)
  const submitting = read(createSubmittingAtom)
  const errorMsg = read(createErrorAtom)
  const user = read(currentUserAtom)
  const orgMembers = read(orgMembersAtom)
  const membersLoading = read(orgMembersLoadingAtom)
  const workitems = read(workitemsAtom)
  const sprints = read(sprintsAtom)
  const selectedSprintId = read(createSprintIdAtom)
  const selectedPriority = read(createPriorityAtom)

  const currentProject = projects.find((p) => p.id === prefs.projectId)
  const projectLabel = currentProject
    ? `${currentProject.customCode ? `[${currentProject.customCode}] ` : ''}${currentProject.name}`
    : prefs.projectId

  const hasDraft = Boolean(subject.trim() || description.trim())

  const typeOptions =
    types.length > 0
      ? types.slice(0, 499).map((t) => ({ value: t.id, label: t.name }))
      : [{ value: EMPTY_VALUE, label: typesLoading ? '正在加载工作项类型…' : '暂无可用类型', disabled: true }]

  const effectiveTypeValue =
    types.length > 0 && typeOptions.some((o) => o.value === selectedTypeId)
      ? selectedTypeId
      : typeOptions[0].value

  const allAssignees = mergeAssigneeOptions(user, orgMembers, workitems)
  const trimmedFilter = assigneeFilter.trim().toLowerCase()
  const filteredAssignees = trimmedFilter
    ? allAssignees.filter(
        (m) =>
          m.name.toLowerCase().includes(trimmedFilter) ||
          m.label.toLowerCase().includes(trimmedFilter) ||
          m.value.toLowerCase().includes(trimmedFilter)
      )
    : allAssignees

  const assigneeOptions: { value: string; label: string; disabled?: boolean }[] = filteredAssignees
    .slice(0, 498)
    .map((m) => ({ value: m.value, label: m.label }))

  const preferredAssigneeId = selectedAssigneeId || user?.id || ''
  if (preferredAssigneeId && !assigneeOptions.some((o) => o.value === preferredAssigneeId)) {
    const existing = allAssignees.find((m) => m.value === preferredAssigneeId)
    if (existing) {
      assigneeOptions.unshift({ value: existing.value, label: existing.label })
    }
  }
  if (assigneeOptions.length === 0) {
    assigneeOptions.push({
      value: EMPTY_VALUE,
      label: membersLoading ? '正在加载成员…' : '暂无可选负责人',
      disabled: true
    })
  }
  const effectiveAssigneeValue =
    preferredAssigneeId && assigneeOptions.some((o) => o.value === preferredAssigneeId)
      ? preferredAssigneeId
      : assigneeOptions[0].value

  const canSubmit = !submitting && !typesLoading && types.length > 0 && subject.trim().length > 0

  return (
    <Stack gap="md">
      <SubViewHeader
        backLabel="← 取消"
        onBack={closeCreateWorkitem}
      />

      <Stack gap="xs">
        <Heading level={2}>新建工作项</Heading>
        {projectLabel ? (
          <Row gap="xs" align="center" wrap>
            <Badge tone="neutral">{`所属项目：${projectLabel}`}</Badge>
          </Row>
        ) : null}
      </Stack>

      {hasDraft ? (
        <Row justify="between" align="center" gap="xs">
          <Text size="xs" muted>
            已暂存当前会话草稿，取消返回后不会丢失。
          </Text>
          <Button size="xs" variant="ghost" disabled={submitting} onPress={clearCreateWorkitemDraft}>
            清空草稿
          </Button>
        </Row>
      ) : null}

      {errorMsg ? (
        <Callout tone="danger" title="创建失败" icon="error">
          {errorMsg}
        </Callout>
      ) : null}

      <Field label="分类" required>
        <Select
          label="分类"
          labelHidden
          value={category}
          options={CATEGORY_OPTIONS}
          disabled={submitting}
          onChange={(val) => {
            setCreateCategory(val as WorkitemCategory)
            if (errorMsg) set(createErrorAtom, null)
          }}
        />
      </Field>

      <Field label="工作项类型" required>
        <Select
          label="工作项类型"
          labelHidden
          value={effectiveTypeValue}
          options={typeOptions}
          disabled={submitting || types.length === 0}
          onChange={(val) => {
            if (val !== EMPTY_VALUE) set(createTypeIdAtom, val)
            if (errorMsg) set(createErrorAtom, null)
          }}
        />
      </Field>

      <Stack gap="xs">
        <Field label="负责人">
          <Select
            label="负责人"
            labelHidden
            value={effectiveAssigneeValue}
            options={assigneeOptions}
            disabled={submitting || allAssignees.length === 0}
            onChange={(val) => {
              if (val !== EMPTY_VALUE) set(createAssigneeIdAtom, val)
            }}
          />
        </Field>
        <Row gap="xs" align="center">
          <Box grow>
            <Input
              label="搜索负责人"
              labelHidden
              type="search"
              placeholder="输入姓名筛选，回车搜索组织成员…"
              value={assigneeFilter}
              disabled={submitting}
              onChange={(val) => set(createAssigneeFilterAtom, val)}
              onSubmit={(val) => {
                if (val.trim()) void loadOrgMembers(val.trim())
              }}
            />
          </Box>
          <IconButton
            icon="search"
            label="搜索组织成员"
            variant="outline"
            size="sm"
            disabled={submitting || membersLoading || !assigneeFilter.trim()}
            onPress={() => void loadOrgMembers(assigneeFilter.trim())}
          />
          {membersLoading ? <Spinner label="正在加载成员…" /> : null}
        </Row>
      </Stack>

      <Field label="标题" required>
        <Input
          label="标题"
          labelHidden
          placeholder="输入工作项标题…"
          value={subject}
          disabled={submitting}
          onChange={(val) => {
            set(createSubjectDraftAtom, val)
            if (errorMsg) set(createErrorAtom, null)
          }}
          onSubmit={() => {
            if (canSubmit) void submitCreateWorkitem()
          }}
        />
      </Field>

      <Field label="描述（Markdown，可选）">
        <Textarea
          label="描述（Markdown，可选）"
          labelHidden
          placeholder="补充背景、验收标准或复现步骤…"
          rows={6}
          value={description}
          disabled={submitting}
          onChange={(val) => {
            set(createDescDraftAtom, val)
            if (errorMsg) set(createErrorAtom, null)
          }}
        />
      </Field>

      {sprints.length > 0 ? (
        <Field label="所属迭代（可选）">
          <Select
            label="所属迭代"
            labelHidden
            value={
              selectedSprintId && sprints.some((s) => s.id === selectedSprintId)
                ? selectedSprintId
                : '__none__'
            }
            options={[
              { value: '__none__', label: '不指定迭代' },
              ...sprints.map((s) => ({ value: s.id, label: s.name }))
            ]}
            disabled={submitting}
            onChange={(val) => set(createSprintIdAtom, val === '__none__' ? '' : val)}
          />
        </Field>
      ) : null}

      <Field label="优先级（可选）">
        <Select
          label="优先级"
          labelHidden
          value={selectedPriority || '__none__'}
          options={[
            { value: '__none__', label: '默认优先级' },
            { value: '紧急', label: '紧急' },
            { value: '高', label: '高' },
            { value: '中', label: '中' },
            { value: '低', label: '低' }
          ]}
          disabled={submitting}
          onChange={(val) => set(createPriorityAtom, val === '__none__' ? '' : val)}
        />
      </Field>

      <Text size="xs" muted>
        {user
          ? `默认负责人为当前用户（${user.name}），可从下拉列表切换或按姓名搜索组织成员。`
          : '可从下拉列表切换或按姓名搜索组织成员。'}
      </Text>

      <Row gap="sm" align="center">
        <Button
          variant="solid"
          tone="accent"
          disabled={!canSubmit}
          onPress={() => void submitCreateWorkitem()}
        >
          创建工作项
        </Button>
        {submitting ? <Spinner label="正在创建…" /> : null}
      </Row>
    </Stack>
  )
}
