import {
  Badge,
  Box,
  Button,
  Callout,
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
  copyFeedbackAtom,
  copySerialNumber,
  getStatusTone,
  goToPage,
  groupWorkitemsByStatus,
  listErrorAtom,
  listLoadingAtom,
  loadWorkitems,
  normalizePrefs,
  openDetail,
  openLinkedWorkspace,
  openReauth,
  openWorkspaceComposer,
  pageAtom,
  paginationAtom,
  prefsAtom,
  projectsAtom,
  projectsErrorAtom,
  projectsLoadingAtom,
  loadProjects,
  selectedTableKeysAtom,
  setSort,
  workitemsAtom,
  workspaceLinksAtom
} from '../panel-state'
import { ALL_COLUMNS, type ColumnKey, type LinkedWorkspace, type WorkItemSummary } from '../protocol'

function WorkItemCard({
  item,
  visible,
  linked
}: {
  item: WorkItemSummary
  visible: ReadonlySet<ColumnKey>
  linked: readonly LinkedWorkspace[]
}) {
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

  return (
    <Box key={item.id} border radius="sm" padding="sm" background="card" gap="xs">
      <Row justify="between" align="center" gap="xs">
        <Row gap="xs" align="center" wrap>
          {showSerial ? <Code>{item.serialNumber}</Code> : null}
          {showStatus ? <Badge tone={getStatusTone(item.statusName)}>{item.statusName}</Badge> : null}
          {showType && item.workitemTypeName ? <Badge tone="neutral">{item.workitemTypeName}</Badge> : null}
          {linked.length > 0 ? <Badge tone="accent">{`工作区 ${linked.length}`}</Badge> : null}
        </Row>
        <Row gap="xs" align="center">
          <IconButton
            icon="branch"
            label={`创建工作区 ${item.serialNumber}`}
            variant="ghost"
            size="xs"
            onPress={() => openWorkspaceComposer(item)}
          />
          <IconButton
            icon="copy"
            label={`复制编号 ${item.serialNumber}`}
            variant="ghost"
            size="xs"
            onPress={() => void copySerialNumber(item.serialNumber)}
          />
        </Row>
      </Row>

      {showSubject ? (
        <Link onPress={() => void openDetail(item.id)}>{item.subject}</Link>
      ) : (
        <Link onPress={() => void openDetail(item.id)}>{item.serialNumber}</Link>
      )}

      <Row gap="sm" align="center" wrap>
        {showAssignee ? (
          <Text size="xs" muted>
            负责人：{item.assignedToName ?? '未分配'}
          </Text>
        ) : null}
        {showCreator ? (
          <Text size="xs" muted>
            创建人：{item.creatorName ?? '-'}
          </Text>
        ) : null}
        {showModified && typeof item.gmtModified === 'number' && Number.isFinite(item.gmtModified) ? (
          <Text size="xs" muted>
            更新于 <RelativeTime at={item.gmtModified} format="short" muted />
          </Text>
        ) : null}
        {showSprint && item.sprintName ? (
          <Text size="xs" muted>
            迭代：{item.sprintName}
          </Text>
        ) : null}
        {showVersions && item.versions.length > 0 ? (
          <Text size="xs" muted>
            版本：{item.versions.join(', ')}
          </Text>
        ) : null}
        {showLabels && item.labels.length > 0 ? (
          <Row gap="xs" wrap>
            {item.labels.map((label) => (
              <Badge key={label.id} tone="neutral">
                {label.name}
              </Badge>
            ))}
          </Row>
        ) : null}
      </Row>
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
  const feedback = read(copyFeedbackAtom)
  const selectedKeys = read(selectedTableKeysAtom)
  const workspaceLinks = read(workspaceLinksAtom)

  const visibleSet = new Set<ColumnKey>(prefs.visibleColumns)
  const displayedItems = prefs.onlyWithWorkspace
    ? items.filter((item) => (workspaceLinks[item.id]?.length ?? 0) > 0)
    : items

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
      <Callout tone="danger" title="加载项目列表失败" icon="error">
        <Stack gap="xs">
          <Text size="sm">{projectsError.message}</Text>
          <Row gap="xs">
            <Button size="sm" variant="outline" onPress={() => void loadProjects()}>
              重试
            </Button>
            {projectsError.code === 'unauthorized' ? (
              <Button size="sm" variant="solid" tone="accent" onPress={openReauth}>
                重新填写令牌
              </Button>
            ) : null}
          </Row>
        </Stack>
      </Callout>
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
    selectedKeys.length > 0 ? displayedItems.find((i) => i.id === selectedKeys[0]) ?? null : null
  const selectedLinks = selectedItem ? (workspaceLinks[selectedItem.id] ?? []) : []

  const groups = prefs.viewMode === 'grouped' ? groupWorkitemsByStatus(displayedItems) : []

  const totalText =
    typeof pagination.total === 'number'
      ? `第 ${pagination.page}${pagination.totalPages ? ` / ${pagination.totalPages}` : ''} 页 · 共 ${pagination.total} 条`
      : `第 ${pagination.page} 页`

  return (
    <Stack gap="sm">
      {feedback ? (
        <Callout
          tone={feedback.kind === 'success' ? 'success' : 'danger'}
          icon={feedback.kind === 'success' ? 'check' : 'error'}
        >
          {feedback.text}
        </Callout>
      ) : null}

      {error ? (
        <Callout tone="danger" title="加载失败" icon="error">
          <Stack gap="xs">
            <Text size="sm">{error.message}</Text>
            <Row gap="xs">
              <Button size="sm" variant="outline" onPress={() => void loadWorkitems(currentPage)}>
                重试
              </Button>
              {error.code === 'unauthorized' ? (
                <Button size="sm" variant="solid" tone="accent" onPress={openReauth}>
                  重新填写令牌
                </Button>
              ) : null}
            </Row>
          </Stack>
        </Callout>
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
              ? '可翻页查看，或关闭「已关联工作区」筛选。'
              : '请尝试调整类型页签、预设、状态筛选或标题搜索词。'
          }
        />
      ) : null}

      {displayedItems.length > 0 && prefs.viewMode === 'list' ? (
        <Stack gap="xs">
          {displayedItems.map((item) => (
            <WorkItemCard
              key={item.id}
              item={item}
              visible={visibleSet}
              linked={workspaceLinks[item.id] ?? []}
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
            <Row justify="between" align="center" gap="xs">
              <Text size="xs" muted truncate>
                已选：{selectedItem.serialNumber}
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
          ) : null}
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
        <Row justify="between" align="center" gap="xs">
          <Button
            size="xs"
            variant="outline"
            disabled={loading || pagination.page <= 1}
            onPress={() => goToPage(pagination.page - 1)}
          >
            上一页
          </Button>
          <Text size="xs" muted>
            {totalText}
          </Text>
          <Button
            size="xs"
            variant="outline"
            disabled={loading || !pagination.hasNextPage}
            onPress={() => goToPage(pagination.nextPage ?? pagination.page + 1)}
          >
            下一页
          </Button>
        </Row>
      ) : null}
    </Stack>
  )
}
