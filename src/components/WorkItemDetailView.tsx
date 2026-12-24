import {
  Badge,
  Box,
  Button,
  Callout,
  Code,
  Grid,
  Heading,
  IconButton,
  KeyValue,
  Markdown,
  read,
  RelativeTime,
  Row,
  Select,
  Separator,
  set,
  Skeleton,
  Spinner,
  Stack,
  Text,
  Textarea,
  type KeyValueItem
} from 'orca'
import {
  codeupPrsAtom,
  getCrStatusMeta,
  navigateToChangeRequest,
  openCreatePrFromWorkitem
} from '../codeup-state'
import {
  closeDetail,
  commentDraftAtom,
  commentErrorAtom,
  commentSubmittingAtom,
  copySerialNumber,
  copySuggestedBranch,
  currentUserAtom,
  detailAtom,
  detailErrorAtom,
  detailLoadingAtom,
  formatDateTime,
  getStatusTone,
  mergeAssigneeOptions,
  mergeStatusOptions,
  normalizePrLinks,
  observedStatusesAtom,
  openLinkedWorkspace,
  openWorkspaceComposer,
  orgMembersAtom,
  prLinksAtom,
  refreshDetail,
  submitComment,
  unlinkWorkitemWorkspace,
  updateActiveWorkitem,
  workflowStatusesAtom,
  workitemsAtom,
  workitemUpdateErrorAtom,
  workitemUpdatingAtom,
  workspaceLinksAtom
} from '../panel-state'
import { ErrorCallout, LoadingBar, SubViewHeader } from './shared'

export function WorkItemDetailView() {
  const detail = read(detailAtom)
  const loading = read(detailLoadingAtom)
  const error = read(detailErrorAtom)
  const allLinks = read(workspaceLinksAtom)
  const commentDraft = read(commentDraftAtom)
  const commentSubmitting = read(commentSubmittingAtom)
  const commentError = read(commentErrorAtom)
  const workflowStatuses = read(workflowStatusesAtom)
  const observedStatuses = read(observedStatusesAtom)
  const members = read(orgMembersAtom)
  const workitems = read(workitemsAtom)
  const currentUser = read(currentUserAtom)
  const workitemUpdating = read(workitemUpdatingAtom)
  const updateError = read(workitemUpdateErrorAtom)
  const linked = detail ? (allLinks[detail.id] ?? []) : []
  const allPrLinks = normalizePrLinks(read(prLinksAtom))
  const codeupPrs = read(codeupPrsAtom)
  const linkedBranches = new Set(linked.map((lw) => lw.branch).filter((b): b is string => Boolean(b)))
  const linkedPrMap = new Map<string, { repoId: string; localId: string; title: string; status: string }>()
  if (detail) {
    for (const p of allPrLinks[detail.id] ?? []) {
      linkedPrMap.set(`${p.repoId}:${p.localId}`, p)
    }
    for (const mr of codeupPrs) {
      if (mr.sourceBranch && linkedBranches.has(mr.sourceBranch)) {
        const key = `${mr.projectId}:${mr.localId}`
        if (!linkedPrMap.has(key)) {
          linkedPrMap.set(key, {
            repoId: mr.projectId,
            localId: mr.localId,
            title: mr.title,
            status: mr.status
          })
        }
      }
    }
  }
  const linkedPrs = Array.from(linkedPrMap.values())
  const updating = workitemUpdating

  const headerBar = (
    <SubViewHeader
      backLabel="← 返回列表"
      onBack={closeDetail}
      refreshing={loading && Boolean(detail)}
      actions={
        <IconButton
          icon="refresh"
          label="刷新详情"
          tooltip="刷新工作项详情"
          variant="outline"
          size="sm"
          disabled={loading}
          onPress={refreshDetail}
        />
      }
    />
  )

  if (loading && !detail) {
    return (
      <Stack gap="md">
        {headerBar}
        <Skeleton shape="text" lines={2} label="正在加载工作项标题" />
        <Skeleton shape="block" label="正在加载工作项详情" />
        <Skeleton shape="text" lines={4} label="正在加载描述与评论" />
      </Stack>
    )
  }

  if (error && !detail) {
    return (
      <Stack gap="md">
        {headerBar}
        <ErrorCallout title="加载详情失败" error={error} onRetry={refreshDetail} />
      </Stack>
    )
  }

  if (!detail) {
    return (
      <Stack gap="md">
        {headerBar}
        <Text muted size="sm">
          未找到该工作项的详情信息。
        </Text>
      </Stack>
    )
  }

  const metaItems: KeyValueItem[] = [
    { label: '创建人', value: detail.creatorName ?? '-' },
    { label: '类型', value: detail.workitemTypeName ?? detail.categoryId ?? '-' }
  ]
  if (detail.sprintName) metaItems.push({ label: '迭代', value: detail.sprintName })
  if (detail.versions.length > 0) metaItems.push({ label: '版本', value: detail.versions.join('、') })
  if (detail.labels.length > 0) {
    metaItems.push({ label: '标签', value: detail.labels.map((l) => l.name).join('、') })
  }
  metaItems.push(
    { label: '创建时间', value: formatDateTime(detail.gmtCreate) },
    { label: '更新时间', value: formatDateTime(detail.gmtModified) }
  )

  const statusPool = mergeStatusOptions(
    workflowStatuses,
    observedStatuses,
    detail.statusId ? [detail.statusId] : [],
    detail.statusId ? { [detail.statusId]: detail.statusName } : {}
  )
  const statusOptions =
    statusPool.length > 0
      ? statusPool.slice(0, 499).map((s) => ({ value: s.id, label: s.name }))
      : [{ value: '__empty__', label: detail.statusName || '无可选状态', disabled: true }]
  const selectedStatusVal =
    detail.statusId && statusOptions.some((o) => o.value === detail.statusId)
      ? detail.statusId
      : statusOptions[0].value

  const mergedMembers = mergeAssigneeOptions(
    currentUser,
    members,
    workitems,
    detail.assignedToId
      ? { userId: detail.assignedToId, name: detail.assignedToName ?? detail.assignedToId }
      : null
  )
  const memberOptions =
    mergedMembers.length > 0
      ? mergedMembers.slice(0, 499).map((m) => ({ value: m.value, label: m.label }))
      : [{ value: '__empty__', label: '未分配', disabled: true }]
  const selectedAssigneeVal =
    detail.assignedToId && memberOptions.some((o) => o.value === detail.assignedToId)
      ? detail.assignedToId
      : memberOptions[0].value

  return (
    <Stack gap="md">
      {headerBar}

      {loading ? <LoadingBar label="正在刷新工作项详情" /> : null}

      {error ? <ErrorCallout title="刷新详情失败" error={error} onRetry={refreshDetail} /> : null}

      <Box border radius="md" padding="sm" background="card" gap="sm">
        <Row gap="xs" align="center" wrap>
          <Code>{detail.serialNumber}</Code>
          <Badge tone={getStatusTone(detail.statusName)}>{detail.statusName}</Badge>
          {detail.workitemTypeName ? <Badge tone="neutral">{detail.workitemTypeName}</Badge> : null}
        </Row>
        <Heading level={2}>{detail.subject}</Heading>
        <Row gap="xs" wrap align="center">
          {linked.length > 0 ? (
            <>
              <Button
                size="sm"
                variant="solid"
                tone="accent"
                icon="branch"
                onPress={() => void openLinkedWorkspace(linked[0].workspaceId)}
              >
                打开工作区
              </Button>
              <Button
                size="sm"
                variant="outline"
                icon="bot"
                onPress={() => openWorkspaceComposer(detail, 'launch', linked[0].workspaceId)}
              >
                工作区 / Agent
              </Button>
            </>
          ) : (
            <>
              <Button
                size="sm"
                variant="solid"
                tone="accent"
                icon="branch"
                onPress={() => openWorkspaceComposer(detail)}
              >
                创建工作区
              </Button>
              <Button
                size="sm"
                variant="outline"
                icon="bot"
                onPress={() => openWorkspaceComposer(detail, 'launch')}
              >
                启动 Agent
              </Button>
            </>
          )}
          <Button
            size="sm"
            variant="outline"
            icon="branch"
            onPress={() => openCreatePrFromWorkitem(detail, linked[0]?.branch ?? undefined)}
          >
            发起 PR
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon="copy"
            onPress={() => void copySerialNumber(detail.serialNumber)}
          >
            复制编号
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon="copy"
            onPress={() => void copySuggestedBranch(detail)}
          >
            复制分支名
          </Button>
        </Row>
      </Box>

      {linked.length > 0 ? (
        <Box border radius="md" padding="sm" background="muted" gap="xs">
          <Text size="xs" weight="semibold">
            {`关联工作区（${linked.length}）`}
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
                  onPress={() => openWorkspaceComposer(detail, 'launch', lw.workspaceId)}
                >
                  启动 Agent
                </Button>
                <Button
                  size="xs"
                  variant="ghost"
                  onPress={() => void unlinkWorkitemWorkspace(detail.id, lw.workspaceId)}
                >
                  取消关联
                </Button>
              </Row>
            </Row>
          ))}
        </Box>
      ) : null}

      {linkedPrs.length > 0 ? (
        <Box border radius="md" padding="sm" background="muted" gap="xs">
          <Text size="xs" weight="semibold">
            {`关联 PR（${linkedPrs.length}）`}
          </Text>
          {linkedPrs.map((pr) => {
            const prMeta = getCrStatusMeta(pr.status)
            return (
              <Row key={`${pr.repoId}:${pr.localId}`} justify="between" align="center" gap="xs">
                <Row gap="xs" align="center" wrap>
                  <Code>{`#${pr.localId}`}</Code>
                  <Badge tone={prMeta.tone}>{prMeta.label}</Badge>
                  <Text size="xs" truncate>
                    {pr.title}
                  </Text>
                </Row>
                <Button
                  size="xs"
                  variant="outline"
                  onPress={() => navigateToChangeRequest(pr.repoId, pr.localId)}
                >
                  查看 PR
                </Button>
              </Row>
            )
          })}
        </Box>
      ) : null}

      <Box border radius="md" padding="sm" background="muted" gap="xs">
        <Row justify="between" align="center">
          <Text size="xs" weight="semibold">
            快捷更新（状态 / 负责人）
          </Text>
          {updating ? <Spinner label="正在保存更改…" /> : null}
        </Row>
        {updateError ? (
          <Callout tone="danger" title="更新失败" icon="error">
            {updateError}
          </Callout>
        ) : null}
        <Grid columns={2} gap="xs">
          <Select
            label="修改状态"
            value={selectedStatusVal}
            options={statusOptions}
            disabled={updating || statusPool.length <= 1}
            onChange={(val) => {
              if (val && val !== '__empty__' && val !== detail.statusId) {
                void updateActiveWorkitem({ status: val })
              }
            }}
          />
          <Select
            label="修改负责人"
            value={selectedAssigneeVal}
            options={memberOptions}
            disabled={updating || mergedMembers.length === 0}
            onChange={(val) => {
              if (val && val !== '__empty__' && val !== detail.assignedToId) {
                void updateActiveWorkitem({ assignedTo: val })
              }
            }}
          />
        </Grid>
        {currentUser && detail.assignedToId !== currentUser.id ? (
          <Row justify="end">
            <Button
              size="xs"
              variant="outline"
              disabled={updating}
              onPress={() => void updateActiveWorkitem({ assignedTo: currentUser.id })}
            >
              指派给我
            </Button>
          </Row>
        ) : null}
      </Box>

      <Box border radius="md" padding="sm" background="card">
        <KeyValue label="属性" items={metaItems} />
      </Box>

      <Separator />

      <Stack gap="xs">
        <Row justify="between" align="center">
          <Heading level={3}>描述</Heading>
          {detail.descriptionFormat === 'RICHTEXT' ? (
            <Text size="xs" muted>
              富文本已转为可读格式
            </Text>
          ) : null}
        </Row>
        {detail.description ? (
          <Box border radius="md" padding="sm" background="card">
            <Markdown content={detail.description} />
          </Box>
        ) : (
          <Text muted size="sm">
            暂无描述
          </Text>
        )}
      </Stack>

      <Separator />

      <Stack gap="xs">
        <Heading level={3}>{`评论（${detail.comments.length}）`}</Heading>
        {detail.commentsError ? (
          <Callout tone="warning" title="评论加载失败" icon="warning">
            {detail.commentsError}
          </Callout>
        ) : null}
        {!detail.commentsError && detail.comments.length === 0 ? (
          <Text muted size="sm">
            暂无评论
          </Text>
        ) : null}
        {detail.comments.map((comment) => (
          <Box key={comment.id} border radius="md" padding="sm" background="card" gap="xs">
            <Row justify="between" align="center" gap="xs">
              <Text size="xs" weight="semibold">
                {comment.authorName}
              </Text>
              {typeof comment.createdAt === 'number' && Number.isFinite(comment.createdAt) ? (
                <Text size="xs" muted>
                  <RelativeTime at={comment.createdAt} format="short" muted />
                </Text>
              ) : (
                <Text size="xs" muted>
                  {formatDateTime(comment.createdAt)}
                </Text>
              )}
            </Row>
            <Markdown content={comment.content || '（空评论）'} />
          </Box>
        ))}
      </Stack>

      <Stack gap="xs">
        <Heading level={3}>发表评论</Heading>
        {commentError ? (
          <Callout tone="danger" title="发表失败" icon="error">
            {commentError}
          </Callout>
        ) : null}
        <Textarea
          label="评论内容"
          labelHidden
          rows={3}
          placeholder="输入评论内容（支持 Markdown，需要云效工作项评论写权限）…"
          value={commentDraft}
          disabled={commentSubmitting}
          onChange={(val) => {
            set(commentDraftAtom, val)
            if (commentError) set(commentErrorAtom, null)
          }}
          onSubmit={() => {
            if (!commentSubmitting && commentDraft.trim()) void submitComment()
          }}
        />
        <Row justify="between" align="center" gap="xs">
          <Row gap="sm" align="center">
            <Button
              size="sm"
              variant="solid"
              tone="accent"
              disabled={commentSubmitting || !commentDraft.trim()}
              onPress={() => void submitComment()}
            >
              发表评论
            </Button>
            {commentSubmitting ? <Spinner label="正在发表…" /> : null}
          </Row>
          <Text size="xs" muted>
            Ctrl/Cmd + Enter 快速发表
          </Text>
        </Row>
      </Stack>
    </Stack>
  )
}
