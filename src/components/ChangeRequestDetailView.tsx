import {
  Badge,
  Box,
  Button,
  Callout,
  Checkbox,
  Code,
  CodeView,
  Collapsible,
  Heading,
  IconButton,
  Input,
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
  closeChangeRequestDetail,
  crCommentDraftAtom,
  crCommentErrorAtom,
  crCommentSubmittingAtom,
  crDetailAtom,
  crDetailErrorAtom,
  crDetailLoadingAtom,
  crMergeConfirmAtom,
  crMergeErrorAtom,
  crMergeMessageAtom,
  crMergeSubmittingAtom,
  crMergeTypeAtom,
  crRemoveSourceBranchAtom,
  crReviewCommentAtom,
  crReviewErrorAtom,
  crReviewSubmittingAtom,
  getCrStatusMeta,
  isCrOpen,
  launchAgentReviewForCr,
  launchWorkspaceForCr,
  refreshChangeRequestDetail,
  submitCrComment,
  submitCrMerge,
  submitCrReview
} from '../codeup-state'
import {
  copyFeedbackAtom,
  copyTextWithFeedback,
  formatDateTime,
  openReauth
} from '../panel-state'
import type { CodeupMergeType } from '../protocol'

const MERGE_TYPE_OPTIONS: readonly { value: CodeupMergeType; label: string }[] = [
  { value: 'no-fast-forward', label: 'Merge Commit（默认）' },
  { value: 'squash', label: 'Squash 压缩合并' },
  { value: 'rebase', label: 'Rebase 变基合并' },
  { value: 'ff-only', label: 'Fast-Forward Only' }
]

export function ChangeRequestDetailView() {
  const detail = read(crDetailAtom)
  const loading = read(crDetailLoadingAtom)
  const error = read(crDetailErrorAtom)
  const feedback = read(copyFeedbackAtom)

  const commentDraft = read(crCommentDraftAtom)
  const commentSubmitting = read(crCommentSubmittingAtom)
  const commentError = read(crCommentErrorAtom)

  const reviewComment = read(crReviewCommentAtom)
  const reviewSubmitting = read(crReviewSubmittingAtom)
  const reviewError = read(crReviewErrorAtom)

  const mergeType = read(crMergeTypeAtom)
  const mergeMessage = read(crMergeMessageAtom)
  const removeSource = read(crRemoveSourceBranchAtom)
  const mergeConfirm = read(crMergeConfirmAtom)
  const mergeSubmitting = read(crMergeSubmittingAtom)
  const mergeError = read(crMergeErrorAtom)

  const headerBar = (
    <Row justify="between" align="center" gap="xs">
      <Button size="sm" variant="ghost" onPress={closeChangeRequestDetail}>
        ← 返回 PR 列表
      </Button>
      <IconButton
        icon="refresh"
        label="刷新 PR 详情"
        variant="outline"
        size="sm"
        disabled={loading}
        onPress={refreshChangeRequestDetail}
      />
    </Row>
  )

  if (loading && !detail) {
    return (
      <Stack gap="md">
        {headerBar}
        <Skeleton shape="text" lines={2} label="正在加载 PR 标题" />
        <Skeleton shape="block" label="正在加载 PR 变更与评论" />
      </Stack>
    )
  }

  if (error) {
    return (
      <Stack gap="md">
        {headerBar}
        <Callout tone="danger" title="加载 PR 详情失败" icon="error">
          <Stack gap="xs">
            <Text size="sm">{error.message}</Text>
            <Row gap="xs">
              <Button size="sm" variant="outline" onPress={refreshChangeRequestDetail}>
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
          未找到该合并请求的详情信息。
        </Text>
      </Stack>
    )
  }

  const statusMeta = getCrStatusMeta(detail.status)
  const open = isCrOpen(detail.status)
  const reviewersText =
    detail.reviewers.length > 0
      ? detail.reviewers
          .map((r) => `${r.name}${r.reviewOpinionStatus ? `(${r.reviewOpinionStatus})` : ''}`)
          .join('、')
      : '-'

  const metaItems: KeyValueItem[] = [
    { label: '状态', value: statusMeta.label, tone: statusMeta.tone },
    { label: '分支', value: `${detail.sourceBranch} → ${detail.targetBranch}`, code: true },
    { label: '作者', value: detail.authorName },
    { label: '评审人', value: reviewersText },
    {
      label: '冲突检测',
      value:
        detail.conflictCheckStatus === 'NO_CONFLICT'
          ? '无冲突'
          : detail.conflictCheckStatus === 'HAS_CONFLICT'
            ? '存在冲突'
            : (detail.conflictCheckStatus ?? '-'),
      tone:
        detail.conflictCheckStatus === 'HAS_CONFLICT'
          ? 'danger'
          : detail.conflictCheckStatus === 'NO_CONFLICT'
            ? 'success'
            : 'neutral'
    },
    {
      label: '领先 / 落后',
      value:
        detail.ahead !== null || detail.behind !== null
          ? `+${detail.ahead ?? 0} / -${detail.behind ?? 0} commits`
          : '-'
    },
    { label: '创建时间', value: formatDateTime(detail.createTime) },
    { label: '更新时间', value: formatDateTime(detail.updateTime) }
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
          <Code>{`#${detail.localId}`}</Code>
          <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
          {detail.conflictCheckStatus === 'HAS_CONFLICT' ? <Badge tone="danger">有冲突</Badge> : null}
          {detail.allRequirementsPass === true ? <Badge tone="success">卡点通过</Badge> : null}
        </Row>
        <Heading level={2}>{detail.title}</Heading>
        <Row gap="xs" wrap align="center">
          <Button
            size="sm"
            variant="solid"
            tone="accent"
            icon="bot"
            onPress={() => launchAgentReviewForCr(detail)}
          >
            让 Agent Review
          </Button>
          <Button
            size="sm"
            variant="outline"
            icon="branch"
            onPress={() => launchWorkspaceForCr(detail)}
          >
            创建工作区
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon="copy"
            onPress={() => void copyTextWithFeedback(detail.sourceBranch, `分支：${detail.sourceBranch}`)}
          >
            复制分支名
          </Button>
        </Row>
      </Stack>

      <Box border radius="sm" padding="sm" background="card">
        <KeyValue label="PR 属性" items={metaItems} />
      </Box>

      {detail.description.trim() ? (
        <Stack gap="xs">
          <Heading level={3}>描述</Heading>
          <Box border radius="sm" padding="sm" background="card">
            <Markdown content={detail.description} />
          </Box>
        </Stack>
      ) : null}

      <Separator />

      <Stack gap="xs">
        <Heading level={3}>{`变更文件（${detail.diffs.length}${detail.diffsTruncated ? '+' : ''}）`}</Heading>
        {detail.diffsError ? (
          <Callout tone="warning" title="无法加载代码 Diff" icon="warning">
            {detail.diffsError}
          </Callout>
        ) : null}
        {!detail.diffsError && detail.diffs.length === 0 ? (
          <Text size="sm" muted>
            暂无代码变更预览
          </Text>
        ) : null}
        {detail.diffsTruncated ? (
          <Text size="xs" muted>
            变更较大，已按安全长度截断显示；建议通过「让 Agent Review」在本地工作区完整检查。
          </Text>
        ) : null}
        {detail.diffs.map((file, idx) => {
          const tag = file.newFile
            ? '[新增] '
            : file.deletedFile
              ? '[删除] '
              : file.renamedFile
                ? '[重命名] '
                : ''
          return (
            <Collapsible
              key={`${file.newPath || file.oldPath}-${idx}`}
              title={`${tag}${file.newPath || file.oldPath}`}
              defaultOpen={idx === 0}
            >
              {file.diff ? (
                <CodeView code={file.diff} language="diff" wrap maxHeight="md" />
              ) : (
                <Text size="xs" muted>
                  （无文本 Diff）
                </Text>
              )}
            </Collapsible>
          )
        })}
      </Stack>

      {open ? (
        <Stack gap="sm">
          <Separator />
          <Collapsible title="代码评审（通过 / 不通过）" defaultOpen={false}>
            <Stack gap="xs">
              {reviewError ? (
                <Callout tone="danger" title="提交评审失败" icon="error">
                  {reviewError}
                </Callout>
              ) : null}
              <Textarea
                label="评审意见（可选）"
                rows={2}
                placeholder="输入评审说明…"
                value={reviewComment}
                disabled={reviewSubmitting}
                onChange={(val) => set(crReviewCommentAtom, val)}
              />
              <Row gap="xs" align="center" wrap>
                <Button
                  size="sm"
                  variant="solid"
                  tone="success"
                  icon="check"
                  disabled={reviewSubmitting}
                  onPress={() => void submitCrReview('PASS')}
                >
                  评审通过
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  tone="danger"
                  icon="close"
                  disabled={reviewSubmitting}
                  onPress={() => void submitCrReview('NOT_PASS')}
                >
                  不通过
                </Button>
                {reviewSubmitting ? <Spinner label="正在提交评审…" /> : null}
              </Row>
            </Stack>
          </Collapsible>

          <Collapsible title="合并 PR（不可逆操作）" defaultOpen={false}>
            <Stack gap="xs">
              {mergeError ? (
                <Callout tone="danger" title="合并失败" icon="error">
                  {mergeError}
                </Callout>
              ) : null}
              <Select
                label="合并方式"
                value={mergeType}
                options={MERGE_TYPE_OPTIONS}
                disabled={mergeSubmitting}
                onChange={(val) => set(crMergeTypeAtom, val as CodeupMergeType)}
              />
              <Input
                label="合并提交信息（可选）"
                placeholder="留空使用默认合并信息"
                value={mergeMessage}
                disabled={mergeSubmitting}
                onChange={(val) => set(crMergeMessageAtom, val)}
              />
              <Checkbox
                label="合并后删除源分支"
                checked={removeSource}
                disabled={mergeSubmitting}
                onChange={(checked) => set(crRemoveSourceBranchAtom, checked)}
              />
              <Checkbox
                label="我确认执行合并操作"
                checked={mergeConfirm}
                disabled={mergeSubmitting}
                onChange={(checked) => set(crMergeConfirmAtom, checked)}
              />
              <Row gap="sm" align="center">
                <Button
                  size="sm"
                  variant="solid"
                  tone="danger"
                  disabled={!mergeConfirm || mergeSubmitting}
                  onPress={() => void submitCrMerge()}
                >
                  合并 PR
                </Button>
                {mergeSubmitting ? <Spinner label="正在合并…" /> : null}
              </Row>
            </Stack>
          </Collapsible>
        </Stack>
      ) : null}

      <Separator />

      <Stack gap="xs">
        <Heading level={3}>{`评审评论（${detail.comments.length}）`}</Heading>
        {detail.commentsError ? (
          <Callout tone="warning" title="评论加载失败" icon="warning">
            {detail.commentsError}
          </Callout>
        ) : null}
        {!detail.commentsError && detail.comments.length === 0 ? (
          <Text size="sm" muted>
            暂无评论
          </Text>
        ) : null}
        {detail.comments.map((c) => (
          <Box key={c.id} border radius="sm" padding="sm" background="card" gap="xs">
            <Row justify="between" align="center" gap="xs">
              <Row gap="xs" align="center" wrap>
                <Text size="xs" weight="semibold">
                  {c.authorName}
                </Text>
                {c.commentType === 'INLINE_COMMENT' && c.filePath ? (
                  <Code>{`${c.filePath}${c.lineNumber ? `:${c.lineNumber}` : ''}`}</Code>
                ) : null}
              </Row>
              {typeof c.createdAt === 'number' && Number.isFinite(c.createdAt) ? (
                <Text size="xs" muted>
                  <RelativeTime at={c.createdAt} format="short" muted />
                </Text>
              ) : null}
            </Row>
            <Markdown content={c.content || '（空评论）'} />
          </Box>
        ))}

        <Heading level={3}>发表评论</Heading>
        {commentError ? (
          <Callout tone="danger" title="发表评论失败" icon="error">
            {commentError}
          </Callout>
        ) : null}
        <Textarea
          label="PR 评论内容"
          labelHidden
          rows={3}
          placeholder="输入全局评论内容（支持 Markdown）…"
          value={commentDraft}
          disabled={commentSubmitting || !detail.latestPatchSetBizId}
          onChange={(val) => set(crCommentDraftAtom, val)}
          onSubmit={() => {
            if (!commentSubmitting && commentDraft.trim() && detail.latestPatchSetBizId) {
              void submitCrComment()
            }
          }}
        />
        <Row gap="sm" align="center">
          <Button
            size="sm"
            variant="solid"
            tone="accent"
            disabled={commentSubmitting || !commentDraft.trim() || !detail.latestPatchSetBizId}
            onPress={() => void submitCrComment()}
          >
            发表 PR 评论
          </Button>
          {commentSubmitting ? <Spinner label="正在发表…" /> : null}
        </Row>
      </Stack>
    </Stack>
  )
}
