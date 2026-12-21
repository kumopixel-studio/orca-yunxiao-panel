import {
  Box,
  Button,
  Callout,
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
  closeCreateWorkitem,
  createAssigneeFilterAtom,
  createAssigneeIdAtom,
  createCategoryAtom,
  createDescDraftAtom,
  createErrorAtom,
  createSubjectDraftAtom,
  createSubmittingAtom,
  createTypeIdAtom,
  createTypesAtom,
  createTypesLoadingAtom,
  currentUserAtom,
  loadOrgMembers,
  mergeAssigneeOptions,
  orgMembersAtom,
  orgMembersLoadingAtom,
  setCreateCategory,
  submitCreateWorkitem,
  workitemsAtom
} from '../panel-state'
import { CATEGORY_LABELS, type WorkitemCategory } from '../protocol'

const EMPTY_VALUE = '__empty__'

const CATEGORY_OPTIONS: readonly { value: WorkitemCategory; label: string }[] = [
  { value: 'Req', label: CATEGORY_LABELS.Req },
  { value: 'Task', label: CATEGORY_LABELS.Task },
  { value: 'Bug', label: CATEGORY_LABELS.Bug }
]

export function CreateWorkitemView() {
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
      <Row justify="between" align="center" gap="xs">
        <Button size="sm" variant="ghost" onPress={closeCreateWorkitem}>
          ← 取消
        </Button>
      </Row>

      <Heading level={2}>新建工作项</Heading>

      {errorMsg ? (
        <Callout tone="danger" title="创建失败" icon="error">
          {errorMsg}
        </Callout>
      ) : null}

      <Select
        label="分类"
        value={category}
        options={CATEGORY_OPTIONS}
        disabled={submitting}
        onChange={(val) => setCreateCategory(val as WorkitemCategory)}
      />

      <Select
        label="工作项类型"
        value={effectiveTypeValue}
        options={typeOptions}
        disabled={submitting || types.length === 0}
        onChange={(val) => {
          if (val !== EMPTY_VALUE) set(createTypeIdAtom, val)
        }}
      />

      <Stack gap="xs">
        <Select
          label="负责人"
          value={effectiveAssigneeValue}
          options={assigneeOptions}
          disabled={submitting || allAssignees.length === 0}
          onChange={(val) => {
            if (val !== EMPTY_VALUE) set(createAssigneeIdAtom, val)
          }}
        />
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

      <Input
        label="标题"
        placeholder="输入工作项标题…"
        value={subject}
        disabled={submitting}
        onChange={(val) => set(createSubjectDraftAtom, val)}
        onSubmit={() => {
          if (canSubmit) void submitCreateWorkitem()
        }}
      />

      <Textarea
        label="描述（Markdown，可选）"
        placeholder="补充背景、验收标准或复现步骤…"
        rows={6}
        value={description}
        disabled={submitting}
        onChange={(val) => set(createDescDraftAtom, val)}
      />

      <Text size="xs" muted>
        {user
          ? `默认负责人为当前用户（${user.name}），可从下拉列表切换或按姓名搜索组织成员；取消关闭会暂存当前会话草稿。`
          : '取消关闭会暂存当前会话的标题和描述草稿。'}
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
