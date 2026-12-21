import {
  Box,
  Button,
  Checkbox,
  IconButton,
  Input,
  read,
  Row,
  Select,
  set,
  Stack,
  Text
} from 'orca'
import {
  addStatusFilter,
  applySearch,
  clearAllFilters,
  clearSearch,
  mergeStatusOptions,
  normalizePrefs,
  observedStatusesAtom,
  prefsAtom,
  projectFilterAtom,
  projectsAtom,
  removeStatusFilter,
  searchDraftAtom,
  selectPreset,
  selectProject,
  selectSprint,
  setSort,
  setViewMode,
  showColumnPickerAtom,
  sprintsAtom,
  toggleColumn,
  toggleOnlyWithWorkspace,
  workflowStatusesAtom
} from '../panel-state'
import {
  ALL_COLUMNS,
  PRESET_LABELS,
  type PresetFilter,
  type SortDirection,
  type SortField,
  type ViewMode
} from '../protocol'

const MAX_SELECT_OPTIONS = 499
const NONE_STATUS_VALUE = '__none__'
const ALL_SPRINT_VALUE = '__all__'
const EMPTY_PROJECT_VALUE = '__empty__'

const SORT_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'gmtCreate:desc', label: '创建时间（最新优先）' },
  { value: 'gmtCreate:asc', label: '创建时间（最早优先）' },
  { value: 'name:asc', label: '名称（A–Z）' },
  { value: 'name:desc', label: '名称（Z–A）' }
]

const VIEW_OPTIONS: readonly { value: ViewMode; label: string }[] = [
  { value: 'list', label: '列表' },
  { value: 'table', label: '表格' },
  { value: 'grouped', label: '按状态分组' }
]

export function FilterToolbar() {
  const prefs = normalizePrefs(read(prefsAtom))
  const projects = read(projectsAtom)
  const projectFilter = read(projectFilterAtom)
  const workflowStatuses = read(workflowStatusesAtom)
  const observedStatuses = read(observedStatusesAtom)
  const sprints = read(sprintsAtom)
  const searchDraft = read(searchDraftAtom)
  const showColumns = read(showColumnPickerAtom)

  const trimmedProjectFilter = projectFilter.trim().toLowerCase()
  const filteredProjects = trimmedProjectFilter
    ? projects.filter(
        (p) =>
          p.name.toLowerCase().includes(trimmedProjectFilter) ||
          (p.customCode?.toLowerCase().includes(trimmedProjectFilter) ?? false)
      )
    : projects

  const projectOptions: { value: string; label: string; disabled?: boolean }[] = []
  for (const p of filteredProjects) {
    if (projectOptions.length >= MAX_SELECT_OPTIONS) break
    const suffix = p.archived ? '（已归档）' : ''
    const code = p.customCode ? `[${p.customCode}] ` : ''
    projectOptions.push({ value: p.id, label: `${code}${p.name}${suffix}` })
  }
  if (prefs.projectId && !projectOptions.some((o) => o.value === prefs.projectId)) {
    const selectedProject = projects.find((p) => p.id === prefs.projectId)
    if (selectedProject) {
      const code = selectedProject.customCode ? `[${selectedProject.customCode}] ` : ''
      projectOptions.unshift({ value: selectedProject.id, label: `${code}${selectedProject.name}` })
    }
  }
  const hasProjects = projectOptions.length > 0
  if (!hasProjects) {
    projectOptions.push({ value: EMPTY_PROJECT_VALUE, label: '无匹配项目', disabled: true })
  }
  const selectedProjectValue = hasProjects
    ? (prefs.projectId && projectOptions.some((o) => o.value === prefs.projectId)
        ? prefs.projectId
        : projectOptions[0].value)
    : EMPTY_PROJECT_VALUE

  const allStatuses = mergeStatusOptions(
    workflowStatuses,
    observedStatuses,
    prefs.statusIds,
    prefs.statusNames
  )
  const availableStatuses = allStatuses.filter((s) => !prefs.statusIds.includes(s.id))
  const statusOptions = [
    { value: NONE_STATUS_VALUE, label: availableStatuses.length > 0 ? '添加状态筛选…' : '暂无更多状态' },
    ...availableStatuses.map((s) => ({ value: s.id, label: s.name }))
  ]

  const sprintOptions: { value: string; label: string }[] = [
    { value: ALL_SPRINT_VALUE, label: '全部迭代' }
  ]
  for (const sp of sprints.slice(0, 497)) {
    const tag = sp.status === 'DOING' ? '（进行中）' : sp.status === 'ARCHIVED' ? '（已归档）' : ''
    sprintOptions.push({ value: sp.id, label: `${sp.name}${tag}` })
  }
  if (prefs.sprintId && !sprintOptions.some((o) => o.value === prefs.sprintId)) {
    sprintOptions.push({ value: prefs.sprintId, label: prefs.sprintName ?? prefs.sprintId })
  }
  const selectedSprintValue =
    prefs.sprintId && sprintOptions.some((o) => o.value === prefs.sprintId)
      ? prefs.sprintId
      : ALL_SPRINT_VALUE

  const sortValue = `${prefs.orderBy}:${prefs.sort}`
  const hasActiveFilters =
    prefs.preset !== 'all' ||
    Boolean(prefs.sprintId) ||
    prefs.statusIds.length > 0 ||
    prefs.search.length > 0 ||
    prefs.onlyWithWorkspace

  return (
    <Stack gap="sm">
      {projects.length > 30 ? (
        <Input
          label="筛选项目"
          labelHidden
          type="search"
          placeholder="输入项目名或代号快速筛选…"
          value={projectFilter}
          onChange={(val) => set(projectFilterAtom, val)}
        />
      ) : null}

      <Select
        label="项目"
        labelHidden
        value={selectedProjectValue}
        options={projectOptions}
        disabled={!hasProjects}
        onChange={selectProject}
      />

      <Row gap="xs" wrap align="center">
        {(['all', 'assignedToMe', 'createdByMe'] as PresetFilter[]).map((preset) => (
          <Button
            key={preset}
            size="xs"
            variant={prefs.preset === preset ? 'solid' : 'outline'}
            tone={prefs.preset === preset ? 'accent' : 'neutral'}
            onPress={() => selectPreset(preset)}
          >
            {PRESET_LABELS[preset]}
          </Button>
        ))}
        <Button
          size="xs"
          variant={prefs.onlyWithWorkspace ? 'solid' : 'outline'}
          tone={prefs.onlyWithWorkspace ? 'accent' : 'neutral'}
          icon="branch"
          onPress={toggleOnlyWithWorkspace}
        >
          已关联工作区
        </Button>
      </Row>

      <Row gap="xs" align="center">
        <Box grow>
          <Input
            label="按标题搜索"
            labelHidden
            type="search"
            placeholder="按标题搜索当前项目…"
            value={searchDraft}
            onChange={(val) => set(searchDraftAtom, val)}
            onSubmit={(val) => applySearch(val)}
          />
        </Box>
        <IconButton icon="search" label="搜索" variant="outline" size="sm" onPress={() => applySearch()} />
        {searchDraft || prefs.search ? (
          <IconButton icon="close" label="清除搜索" variant="ghost" size="sm" onPress={clearSearch} />
        ) : null}
      </Row>

      <Row gap="xs" wrap align="center">
        <Box grow minWidth={120}>
          <Select
            label="迭代筛选"
            labelHidden
            value={selectedSprintValue}
            options={sprintOptions}
            disabled={sprints.length === 0 && !prefs.sprintId}
            onChange={selectSprint}
          />
        </Box>
        <Box grow minWidth={120}>
          <Select
            label="状态筛选"
            labelHidden
            value={NONE_STATUS_VALUE}
            options={statusOptions}
            disabled={availableStatuses.length === 0}
            onChange={addStatusFilter}
          />
        </Box>
        <Box grow minWidth={140}>
          <Select
            label="排序"
            labelHidden
            value={sortValue}
            options={SORT_OPTIONS}
            onChange={(val) => {
              const [field, dir] = val.split(':')
              setSort((field === 'name' ? 'name' : 'gmtCreate') as SortField, (dir === 'asc' ? 'asc' : 'desc') as SortDirection)
            }}
          />
        </Box>
        <Box minWidth={100}>
          <Select
            label="视图"
            labelHidden
            value={prefs.viewMode}
            options={VIEW_OPTIONS}
            onChange={(val) => setViewMode(val as ViewMode)}
          />
        </Box>
      </Row>

      {hasActiveFilters ? (
        <Row gap="xs" wrap align="center">
          {prefs.preset !== 'all' ? (
            <Button
              size="xs"
              variant="outline"
              icon="close"
              onPress={() => selectPreset('all')}
            >
              {`预设: ${PRESET_LABELS[prefs.preset]}`}
            </Button>
          ) : null}
          {prefs.sprintId ? (
            <Button
              size="xs"
              variant="outline"
              icon="close"
              onPress={() => selectSprint(ALL_SPRINT_VALUE)}
            >
              {`迭代: ${prefs.sprintName ?? prefs.sprintId}`}
            </Button>
          ) : null}
          {prefs.statusIds.map((statusId) => {
            const label =
              allStatuses.find((s) => s.id === statusId)?.name ?? prefs.statusNames[statusId] ?? statusId
            return (
              <Button
                key={statusId}
                size="xs"
                variant="outline"
                icon="close"
                onPress={() => removeStatusFilter(statusId)}
              >
                {`状态: ${label}`}
              </Button>
            )
          })}
          {prefs.search ? (
            <Button size="xs" variant="outline" icon="close" onPress={clearSearch}>
              {`标题: ${prefs.search}`}
            </Button>
          ) : null}
          {prefs.onlyWithWorkspace ? (
            <Button size="xs" variant="outline" icon="close" onPress={toggleOnlyWithWorkspace}>
              已关联工作区
            </Button>
          ) : null}
          <Button size="xs" variant="ghost" onPress={clearAllFilters}>
            清空筛选
          </Button>
        </Row>
      ) : null}

      {showColumns ? (
        <Box border radius="sm" padding="sm" background="muted" gap="xs">
          <Row justify="between" align="center">
            <Text size="xs" weight="semibold">
              显示字段（至少保留 1 列）
            </Text>
            <Button size="xs" variant="ghost" onPress={() => set(showColumnPickerAtom, false)}>
              收起
            </Button>
          </Row>
          <Box columns={2} gap="xs">
            {ALL_COLUMNS.map((col) => {
              const checked = prefs.visibleColumns.includes(col.key)
              const lockLast = checked && prefs.visibleColumns.length <= 1
              return (
                <Checkbox
                  key={col.key}
                  label={col.label}
                  checked={checked}
                  disabled={lockLast}
                  onChange={() => toggleColumn(col.key)}
                />
              )
            })}
          </Box>
        </Box>
      ) : null}
    </Stack>
  )
}
