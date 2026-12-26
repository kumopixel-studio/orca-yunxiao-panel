import {
  Badge,
  Box,
  Button,
  Callout,
  Checkbox,
  Code,
  Collapsible,
  EmptyState,
  IconButton,
  Link,
  read,
  RelativeTime,
  Row,
  set,
  Skeleton,
  Stack,
  Table,
  Text,
  type TableCell,
  type TableColumn,
  type TableRow
} from 'orca'
import {
  batchSelectedIdsAtom,
  batchSelectModeAtom,
  clearAllFilters,
  copySerialNumber,
  focusOrcaTerminal,
  getStatusTone,
  goToPage,
  groupWorkitemsByStatus,
  listErrorAtom,
  listLoadingAtom,
  loadProjects,
  loadWorkitems,
  normalizePrefs,
  openBatchDispatch,
  openDetail,
  openLinkedWorkspace,
  openWorkspaceComposer,
  orcaAgentsByWorkspaceAtom,
  pageAtom,
  paginationAtom,
  prefsAtom,
  projectsAtom,
  projectsErrorAtom,
  projectsLoadingAtom,
  selectedTableKeysAtom,
  setSort,
  toggleBatchSelectItem,
  workitemsAtom,
  workspaceLinksAtom
} from '../panel-state'
import { ALL_COLUMNS, type ColumnKey, type LinkedWorkspace, type WorkItemSummary } from '../protocol'
import { getAgentStateMeta } from '../state/core'
import { ErrorCallout, LoadingBar, PaginationBar } from './shared'

function WorkItemCard({
  item,
  visible,
  linked,
  batchMode,
  batchSelected
}: {
  item: WorkItemSummary
  visible: ReadonlySet<ColumnKey>
  linked: readonly LinkedWorkspace[]
  batchMode?: boolean
  batchSelected?: boolean
}) {
  const agentsMap = read(orcaAgentsByWorkspaceAtom)
  const primaryWsId = linked[0]?.workspaceId
  const topAgent = primaryWsId ? (agentsMap[primaryWsId]?.[0] ?? null) : null
  const agentMeta = topAgent ? getAgentStateMeta(topAgent.state) : null
  const showSerial = visible.has('serialNumber')
  const showSubject = visible.has('subject')
  const showStatus = visible.has('status')
  const showAssignee = visible.has('assignedTo')
  const showModified = visible.has('gmtModified')
  const showSprint = visible.has('sprint')
  const showVersions = visible.has('versions')
  const showLabels = visible.has('labels')
  const showCreator = visible.has('creator')
  const showType = visible.has('workitemType')

  const metaParts: string[] = []
  if (showAssignee) metaParts.push(item.assignedToName ?? '未分配')
  if (showCreator) metaParts.push(`创建: ${item.creatorName ?? '-'}`)
  if (showSprint && item.sprintName) metaParts.push(item.sprintName)
  if (showVersions && item.versions.length > 0) metaParts.push(item.versions.join(', '))
  const hasModified =
    showModified && typeof item.gmtModified === 'number' && Number.isFinite(item.gmtModified)

  return (
    <Box key={item.id} border radius="md" padding="sm" background="card" gap="xs">
      <Row justify="between" align="center" gap="xs">
        <Row gap="xs" align="center" wrap>
          {batchMode ? (
            <Checkbox
              label={`选择 ${item.serialNumber}`}
              checked={Boolean(batchSelected)}
              onChange={() => toggleBatchSelectItem(item.id)}
            />
          ) : null}
          {showSerial ? <Code>{item.serialNumber}</Code> : null}
          {showStatus ? <Badge tone={getStatusTone(item.statusName)}>{item.statusName}</Badge> : null}
          {showType && item.workitemTypeName ? <Badge tone="neutral">{item.workitemTypeName}</Badge> : null}
          {agentMeta ? <Badge tone={agentMeta.tone}>{agentMeta.label}</Badge> : null}
        </Row>
        <Row gap="xs" align="center">
          <IconButton
            icon="branch"
            label={`创建工作区 ${item.serialNumber}`}
            tooltip="创建或关联工作区"
            variant="ghost"
            size="xs"
            onPress={() => openWorkspaceComposer(item)}
          />
          <IconButton
            icon="copy"
            label={`复制编号 ${item.serialNumber}`}
            tooltip="复制工作项编号"
            variant="ghost"
            size="xs"
            onPress={() => void copySerialNumber(item.serialNumber)}
          />
        </Row>
      </Row>

      <Row align="start">
        <Link onPress={() => void openDetail(item.id)}>
          {showSubject ? item.subject : item.serialNumber}
        </Link>
      </Row>

      {metaParts.length > 0 || hasModified ? (
        <Row justify="between" align="center" gap="xs">
          <Box grow>
            {metaParts.length > 0 ? (
              <Text size="xs" muted truncate>
                {metaParts.join(' · ')}
              </Text>
            ) : null}
          </Box>
          {hasModified ? (
            <Text size="xs" muted>
              <RelativeTime at={item.gmtModified!} format="short" muted />
            </Text>
          ) : null}
        </Row>
      ) : null}

      {showLabels && item.labels.length > 0 ? (
        <Row gap="xs" wrap align="center">
          {item.labels.map((label) => (
            <Badge key={label.id} tone="neutral">
              {label.name}
            </Badge>
          ))}
        </Row>
      ) : null}

      {linked.length > 0 ? (
        <Row gap="xs" align="center" wrap>
          <Button
            size="xs"
            variant="outline"
            icon="branch"
            onPress={() => void openLinkedWorkspace(linked[0].workspaceId)}
          >
            {`打开工作区: ${linked[0].name}`}
          </Button>
          {linked.length > 1 ? <Badge tone="accent">{`+${linked.length - 1}`}</Badge> : null}
          {topAgent?.terminalId ? (
            <IconButton
              icon="terminal"
              label={`聚焦终端 ${item.serialNumber}`}
              tooltip="聚焦 Agent 终端"
              variant="ghost"
              size="xs"
              onPress={() => void focusOrcaTerminal(topAgent.terminalId!)}
            />
          ) : null}
          <IconButton
            icon="bot"
            label={`在工作区启动 Agent ${item.serialNumber}`}
            tooltip="在关联工作区启动 Agent"
            variant="ghost"
            size="xs"
            onPress={() => openWorkspaceComposer(item, 'launch', linked[0].workspaceId)}
          />
        </Row>
      ) : null}
    </Box>
  )
}

function buildTableCell(item: WorkItemSummary, key: ColumnKey): TableCell {
  switch (key) {
    case 'serialNumber':
      return item.serialNumber
    case 'subject':
      return item.subject
    case 'status':
      return item.statusName
    case 'assignedTo':
      return item.assignedToName ?? '未分配'
    case 'gmtModified':
      return typeof item.gmtModified === 'number' && Number.isFinite(item.gmtModified)
        ? { type: 'relative', at: item.gmtModified, format: 'short' }
        : '-'
    case 'sprint':
      return item.sprintName ?? '-'
    case 'versions':
      return item.versions.length > 0 ? item.versions.join(', ') : '-'
    case 'labels':
      return item.labels.length > 0 ? item.labels.map((l) => l.name).join(', ') : '-'
    case 'creator':
      return item.creatorName ?? '-'
    case 'workitemType':
      return item.workitemTypeName ?? '-'
  }
}

export function WorkItemListView() {
  const prefs = normalizePrefs(read(prefsAtom))
  const projects = read(projectsAtom)
  const projectsLoading = read(projectsLoadingAtom)
  const projectsError = read(projectsErrorAtom)
  const items = read(workitemsAtom)
  const pagination = read(paginationAtom)
  const currentPage = read(pageAtom)
  const loading = read(listLoadingAtom)
  const error = read(listErrorAtom)
  const selectedKeys = read(selectedTableKeysAtom)
  const workspaceLinks = read(workspaceLinksAtom)
  const batchMode = read(batchSelectModeAtom)
  const batchSelectedIds = read(batchSelectedIdsAtom)

  const visibleSet = new Set<ColumnKey>(prefs.visibleColumns)
  const displayedItems = prefs.onlyWithWorkspace
    ? items.filter((item) => (workspaceLinks[item.id]?.length ?? 0) > 0)
    : items
  const extraLinkedCount = Object.keys(workspaceLinks).filter(
    (wiId) => !items.some((item) => item.id === wiId)
  ).length
  const hasActiveFilters =
    prefs.preset !== 'all' ||
    Boolean(prefs.sprintId) ||
    prefs.statusIds.length > 0 ||
    prefs.search.length > 0 ||
    prefs.onlyWithWorkspace

  if (projectsLoading && projects.length === 0) {
    return (
      <Stack gap="sm">
        <Skeleton shape="block" label="正在加载项目列表" />
        <Skeleton shape="text" lines={3} label="正在加载工作项" />
      </Stack>
    )
  }

  if (projectsError && projects.length === 0) {
    return (
      <ErrorCallout
        title="加载项目列表失败"
        error={projectsError}
        onRetry={() => void loadProjects()}
      />
    )
  }

  if (projects.length === 0 || !prefs.projectId) {
    return (
      <EmptyState
        icon="folder"
        title="没有可访问的云效项目"
        description="请确认当前令牌拥有至少一个项目的查看权限，或点击刷新重试。"
      />
    )
  }

  const columnDefs: TableColumn[] = ALL_COLUMNS.filter((c) => visibleSet.has(c.key)).map((c) => ({
    key: c.key,
    label: c.label,
    width: c.key === 'subject' ? 'auto' : c.key === 'serialNumber' ? 'sm' : 'auto',
    minWidth: c.key === 'subject' ? 'md' : 'xs',
    sortable: c.key === 'subject'
  }))

  const tableRows: TableRow[] = displayedItems.map((item) => {
    const cells: Record<string, TableCell> = {}
    for (const col of columnDefs) {
      cells[col.key] = buildTableCell(item, col.key as ColumnKey)
    }
    return { key: item.id, cells }
  })

  const selectedItem =
    selectedKeys.length > 0 ? (displayedItems.find((i) => i.id === selectedKeys[0]) ?? null) : null
  const selectedLinks = selectedItem ? (workspaceLinks[selectedItem.id] ?? []) : []

  const groups = prefs.viewMode === 'grouped' ? groupWorkitemsByStatus(displayedItems) : []

  return (
    <Stack gap="sm">
      {error ? (
        <ErrorCallout
          title="加载失败"
          error={error}
          onRetry={() => void loadWorkitems(currentPage)}
        />
      ) : null}

      {loading && items.length > 0 ? <LoadingBar label="正在更新工作项列表" /> : null}

      {prefs.onlyWithWorkspace && items.length > 0 ? (
        <Text size="xs" muted>
          {`当前页已筛选出 ${displayedItems.length} / ${items.length} 条已关联工作区${extraLinkedCount > 0 ? `（另有 ${extraLinkedCount} 条历史关联在其他页/项目，可在「聚焦」页查看）` : ''}`}
        </Text>
      ) : null}

      {prefs.viewMode === 'list' && displayedItems.length > 1 ? (
        <Row justify="between" align="center" gap="xs">
          <Button
            size="xs"
            variant={batchMode ? 'outline' : 'ghost'}
            icon="rocket"
            onPress={() => {
              const next = !batchMode
              set(batchSelectModeAtom, next)
              if (!next) set(batchSelectedIdsAtom, [])
            }}
          >
            {batchMode ? '退出批量选择' : '批量派发'}
          </Button>
          {batchMode && batchSelectedIds.length > 0 ? (
            <Button
              size="xs"
              variant="solid"
              tone="accent"
              onPress={openBatchDispatch}
            >
              {`派发选中 (${batchSelectedIds.length})`}
            </Button>
          ) : null}
        </Row>
      ) : null}

      {loading && items.length === 0 ? (
        <Stack gap="sm">
          <Skeleton shape="block" label="正在加载工作项列表" />
          <Skeleton shape="block" label="正在加载工作项列表" />
          <Skeleton shape="block" label="正在加载工作项列表" />
        </Stack>
      ) : null}

      {!loading && !error && displayedItems.length === 0 ? (
        <EmptyState
          icon="search"
          title={
            prefs.onlyWithWorkspace && items.length > 0
              ? '当前页没有已关联工作区的工作项'
              : '没有符合条件的工作项'
          }
          description={
            prefs.onlyWithWorkspace && items.length > 0
              ? '可翻页查看，或关闭「已关联」筛选。'
              : '请尝试调整类型、预设、迭代、状态筛选或标题搜索词。'
          }
        >
          {hasActiveFilters ? (
            <Button size="xs" variant="outline" onPress={clearAllFilters}>
              清空筛选条件
            </Button>
          ) : null}
        </EmptyState>
      ) : null}

      {displayedItems.length > 0 && prefs.viewMode === 'list' ? (
        <Stack gap="xs">
          {displayedItems.map((item) => (
            <WorkItemCard
              key={item.id}
              item={item}
              visible={visibleSet}
              linked={workspaceLinks[item.id] ?? []}
              batchMode={batchMode}
              batchSelected={batchSelectedIds.includes(item.id)}
            />
          ))}
        </Stack>
      ) : null}

      {displayedItems.length > 0 && prefs.viewMode === 'table' ? (
        <Stack gap="xs">
          <Table
            label="工作项表格"
            columns={columnDefs}
            rows={tableRows}
            sort={prefs.orderBy === 'name' ? { column: 'subject', direction: prefs.sort } : undefined}
            selectionMode="single"
            selected={selectedKeys}
            loading={loading}
            emptyText="没有符合条件的工作项"
            maxHeight="lg"
            onSortChange={({ column, direction }) => {
              if (column === 'subject') {
                setSort('name', direction)
              }
            }}
            onSelectionChange={({ keys }) => set(selectedTableKeysAtom, keys)}
            onRowAction={({ key }) => void openDetail(key)}
          />
          {selectedItem ? (
            <Box border radius="md" padding="xs" background="muted">
              <Row justify="between" align="center" gap="xs" wrap>
                <Text size="xs" muted truncate>
                  {`已选：${selectedItem.serialNumber}`}
                </Text>
                <Row gap="xs" wrap>
                  {selectedLinks.length > 0 ? (
                    <Button
                      size="xs"
                      variant="solid"
                      tone="accent"
                      icon="branch"
                      onPress={() => void openLinkedWorkspace(selectedLinks[0].workspaceId)}
                    >
                      打开工作区
                    </Button>
                  ) : null}
                  <Button
                    size="xs"
                    variant="outline"
                    icon="branch"
                    onPress={() => openWorkspaceComposer(selectedItem)}
                  >
                    创建工作区
                  </Button>
                  <Button size="xs" variant="outline" onPress={() => void openDetail(selectedItem.id)}>
                    查看详情
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    icon="copy"
                    onPress={() => void copySerialNumber(selectedItem.serialNumber)}
                  >
                    复制编号
                  </Button>
                </Row>
              </Row>
            </Box>
          ) : (
            <Text size="xs" muted>
              单击选中行进行操作，双击或回车查看详情
            </Text>
          )}
        </Stack>
      ) : null}

      {displayedItems.length > 0 && prefs.viewMode === 'grouped' ? (
        <Stack gap="xs">
          {groups.map((group) => (
            <Collapsible
              key={group.key}
              title={`${group.name}（${group.items.length}）`}
              defaultOpen
            >
              <Stack gap="xs">
                {group.items.map((item) => (
                  <WorkItemCard
                    key={item.id}
                    item={item}
                    visible={visibleSet}
                    linked={workspaceLinks[item.id] ?? []}
                  />
                ))}
              </Stack>
            </Collapsible>
          ))}
        </Stack>
      ) : null}

      {pagination.hitWindowLimit ? (
        <Callout tone="warning" title="已达分页上限" icon="warning">
          云效搜索接口限制 page * perPage 不能超过 10000，已停止继续翻页。请通过状态、预设或标题搜索缩小筛选范围。
        </Callout>
      ) : null}

      {items.length > 0 || pagination.page > 1 ? (
        <PaginationBar
          pagination={pagination}
          loading={loading}
          unit="条"
          onPageChange={goToPage}
        />
      ) : null}
    </Stack>
  )
}
