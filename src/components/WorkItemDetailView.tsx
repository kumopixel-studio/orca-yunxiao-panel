import {
  Badge,
  Box,
  Button,
  Callout,
  Code,
  Heading,
  IconButton,
  KeyValue,
  Markdown,
  read,
  RelativeTime,
  Row,
  Select,
  Separator,
  Skeleton,
  Spinner,
  Stack,
  Text,
  Textarea,
  set,
  type KeyValueItem
} from 'orca'
import {
  closeDetail,
  commentDraftAtom,
  commentErrorAtom,
  commentSubmittingAtom,
  copyFeedbackAtom,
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
  observedStatusesAtom,
  openLinkedWorkspace,
  openReauth,
  openWorkspaceComposer,
  orgMembersAtom,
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

export function WorkItemDetailView() {
  const detail = read(detailAtom)
  const loading = read(detailLoadingAtom)
  const error = read(detailErrorAtom)
  const feedback = read(copyFeedbackAtom)
  const allLinks = read(workspaceLinksAtom)
  const commentDraft = read(commentDraftAtom)
  const commentSubmitting = read(commentSubmittingAtom)
  const commentError = read(commentErrorAtom)
  const workflowStatuses = read(workflowStatusesAtom)
  const observedStatuses = read(observedStatusesAtom)
  const members = read(orgMembersAtom)
  const workitems = read(workitemsAtom)
  const currentUser = read(currentUserAtom)
  const updating = read(workitemUpdatingAtom)
  const updateError = read(workitemUpdateErrorAtom)
  const linked = detail ? (allLinks[detail.id] ?? []) : []

  const headerBar = (
    <Row justify="between" align="center" gap="xs">
      <Button size="sm" variant="ghost" onPress={closeDetail}>
        ← 返回列表
      </Button>
      <IconButton
        icon="refresh"
        label="刷新详情"
        variant="outline"
        size="sm"
        disabled={loading}
        onPress={refreshDetail}
      />
    </Row>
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

  if (error) {
    return (
      <Stack gap="md">
        {headerBar}
        <Callout tone="danger" title="加载详情失败" icon="error">
          <Stack gap="xs">
            <Text size="sm">{error.message}</Text>
            <Row gap="xs">
              <Button size="sm" variant="outline" onPress={refreshDetail}>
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
    { label: '状态', value: detail.statusName, tone: getStatusTone(detail.statusName) },
    { label: '负责人', value: detail.assignedToName ?? '未分配' },
    { label: '创建人', value: detail.creatorName ?? '-' },
    { label: '类型', value: detail.workitemTypeName ?? detail.categoryId ?? '-' },
    { label: '迭代', value: detail.sprintName ?? '-' },
    { label: '版本', value: detail.versions.length > 0 ? detail.versions.join('、') : '-' },
    { label: '标签', value: detail.labels.length > 0 ? detail.labels.map((l) => l.name).join('、') : '-' },
    { label: '创建时间', value: formatDateTime(detail.gmtCreate) },
    { label: '更新时间', value: formatDateTime(detail.gmtModified) }
  ]

  return (
    <Stack gap="md">
      {headerBar}

      {feedback ? (
        <Callout
          tone={feedback.kind === 'success' ? 'success' : 'danger'}
          icon={feedback.kind === 'success' ? 'check' : 'error'}
        >
          {feedback.text}
        </Callout>
      ) : null}

      <Stack gap="xs">
        <Row gap="xs" align="center" wrap>
          <Code>{detail.serialNumber}</Code>
          <Badge tone={getStatusTone(detail.statusName)}>{detail.statusName}</Badge>
          {detail.workitemTypeName ? <Badge tone="neutral">{detail.workitemTypeName}</Badge> : null}
        </Row>
        <Heading level={2}>{detail.subject}</Heading>
        <Row gap="xs" wrap align="center">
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
      </Stack>

      {linked.length > 0 ? (
        <Box border radius="sm" padding="sm" background="muted" gap="xs">
          <Text size="xs" weight="semibold">
            {`关联工作区（${linked.length}）`}
          </Text>
          {linked.map((lw) => (
            <Row key={lw.workspaceId} justify="between" align="center" gap="xs">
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

      <Box border radius="sm" padding="sm" background="card">
        <KeyValue label="属性" items={metaItems} />
      </Box>

      {(() => {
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
          <Box border radius="sm" padding="sm" background="muted" gap="xs">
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
            <Row gap="xs" align="end">
              <Box grow>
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
              </Box>
              {currentUser && detail.assignedToId !== currentUser.id ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={updating}
                  onPress={() => void updateActiveWorkitem({ assignedTo: currentUser.id })}
                >
                  指派给我
                </Button>
              ) : null}
            </Row>
          </Box>
        )
      })()}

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
          <Box border radius="sm" padding="sm" background="card">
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
          <Box key={comment.id} border radius="sm" padding="sm" background="card" gap="xs">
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
          onChange={(val) => set(commentDraftAtom, val)}
          onSubmit={() => {
            if (!commentSubmitting && commentDraft.trim()) void submitComment()
          }}
        />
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
      </Stack>
    </Stack>
  )
}
