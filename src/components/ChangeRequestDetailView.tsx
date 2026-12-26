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
  Tab,
  Tabs,
  Text,
  Textarea,
  type KeyValueItem
} from 'orca'
import {
  closeActiveCr,
  closeChangeRequestDetail,
  crBranchRunsAtom,
  crBranchRunsLoadingAtom,
  crCommentDraftAtom,
  crCommentErrorAtom,
  crCommentFilterAtom,
  crCommentSubmittingAtom,
  crConfirmCloseAtom,
  crDetailAtom,
  crDetailErrorAtom,
  crDetailLoadingAtom,
  crDetailTabAtom,
  crInlineSubmittingAtom,
  crInlineTargetAtom,
  crMergeConfirmAtom,
  crMergeErrorAtom,
  crMergeMessageAtom,
  crMergeSubmittingAtom,
  crMergeTypeAtom,
  crRemoveSourceBranchAtom,
  crReviewCommentAtom,
  crReviewErrorAtom,
  crReviewSubmittingAtom,
  crTerminalReviewBusyAtom,
  dismissMergeFollowup,
  exportCrPatchFile,
  formatReviewerOpinion,
  getCrStatusMeta,
  isCrOpen,
  launchAgentFixCommentsForCr,
  launchAgentReviewForCr,
  launchWorkspaceForCr,
  loadAgentReviewFromTerminal,
  loadBranchRunsForCr,
  mergedCrFollowupAtom,
  mergeFollowupCommentAtom,
  mergeFollowupStatusIdAtom,
  mergeFollowupSubmittingAtom,
  refreshChangeRequestDetail,
  reopenActiveCr,
  resolveLinkedWorkitemForCr,
  submitCrComment,
  submitCrInlineComment,
  submitCrMerge,
  submitCrReview,
  submitMergeFollowup,
  toggleCrCommentResolved
} from '../codeup-state'
import { exportPrDiffBoard } from '../focus-state'
import { getFlowStatusMeta, openPipelineRunDetail } from '../flow-state'
import {
  copyTextWithFeedback,
  focusedWorkspaceIdAtom,
  formatDateTime,
  getDetailBackLabel,
  getStatusTone,
  mergeStatusOptions,
  observedStatusesAtom,
  openDetail,
  openFileInOrca,
  workflowStatusesAtom
} from '../panel-state'
import type { CodeupMergeType } from '../protocol'
import { computeDiffStats, isSafeExternalUrl } from '../task-actions'
import { ConfirmBar, ErrorCallout, LoadingBar, openSafeExternalUrl, SubViewHeader } from './shared'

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
  const activeTab = read(crDetailTabAtom)

  const commentDraft = read(crCommentDraftAtom)
  const commentSubmitting = read(crCommentSubmittingAtom)
  const commentError = read(crCommentErrorAtom)
  const commentFilter = read(crCommentFilterAtom)
  const inlineTarget = read(crInlineTargetAtom)
  const inlineSubmitting = read(crInlineSubmittingAtom)
  const confirmClose = read(crConfirmCloseAtom)
  const branchRuns = read(crBranchRunsAtom)
  const branchRunsLoading = read(crBranchRunsLoadingAtom)
  const terminalReviewBusy = read(crTerminalReviewBusyAtom)
  const focusedWorkspaceId = read(focusedWorkspaceIdAtom)

  const reviewComment = read(crReviewCommentAtom)
  const reviewSubmitting = read(crReviewSubmittingAtom)
  const reviewError = read(crReviewErrorAtom)

  const mergeType = read(crMergeTypeAtom)
  const mergeMessage = read(crMergeMessageAtom)
  const removeSource = read(crRemoveSourceBranchAtom)
  const mergeConfirm = read(crMergeConfirmAtom)
  const mergeSubmitting = read(crMergeSubmittingAtom)
  const mergeError = read(crMergeErrorAtom)

  const mergedFollowup = read(mergedCrFollowupAtom)
  const followupStatusId = read(mergeFollowupStatusIdAtom)
  const followupComment = read(mergeFollowupCommentAtom)
  const followupSubmitting = read(mergeFollowupSubmittingAtom)
  const workflowStatuses = read(workflowStatusesAtom)
  const observedStatuses = read(observedStatusesAtom)

  const safeExternalUrl = isSafeExternalUrl(detail?.webUrl)

  const headerBar = (
    <SubViewHeader
      backLabel={getDetailBackLabel('pr', '← 返回 PR 列表')}
      onBack={closeChangeRequestDetail}
      refreshing={loading && Boolean(detail)}
      actions={
        <Row gap="xs" align="center">
          {safeExternalUrl ? (
            <IconButton
              icon="open-external"
              label="在浏览器打开 PR"
              tooltip="在浏览器打开"
              variant="outline"
              size="sm"
              onPress={() => void openSafeExternalUrl(safeExternalUrl)}
            />
          ) : null}
          <IconButton
            icon="refresh"
            label="刷新 PR 详情"
            tooltip="刷新 PR 详情"
            variant="outline"
            size="sm"
            disabled={loading}
            onPress={refreshChangeRequestDetail}
          />
        </Row>
      }
    />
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

  if (error && !detail) {
    return (
      <Stack gap="md">
        {headerBar}
        <ErrorCallout title="加载 PR 详情失败" error={error} onRetry={refreshChangeRequestDetail} />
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
  const isClosed = detail.status.toUpperCase() === 'CLOSED'
  const unresolvedComments = detail.comments.filter((c) => !c.resolved && c.content.trim().length > 0)
  const visibleComments =
    commentFilter === 'unresolved' ? unresolvedComments : detail.comments
  const ciChecks = detail.ciChecks ?? []
  const linkedWorkitem = resolveLinkedWorkitemForCr(detail)
  const showMergeFollowup = Boolean(
    mergedFollowup &&
      mergedFollowup.repoId === detail.projectId &&
      mergedFollowup.localId === detail.localId
  )
  const statusPool = mergeStatusOptions(workflowStatuses, observedStatuses, [], {})
  const followupStatusOptions = [
    { value: '__none__', label: '不修改状态' },
    ...statusPool.slice(0, 498).map((s) => ({ value: s.id, label: s.name }))
  ]
  const effectiveFollowupStatus = followupStatusOptions.some((o) => o.value === followupStatusId)
    ? followupStatusId
    : '__none__'

  const metaItems: KeyValueItem[] = [
    { label: '分支', value: `${detail.sourceBranch} → ${detail.targetBranch}`, code: true },
    { label: '作者', value: detail.authorName },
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

  const diffsLabel = `变更 (${detail.diffs.length}${detail.diffsTruncated ? '+' : ''})`
  const commentsLabel = `评论 (${detail.comments.length})`

  return (
    <Stack gap="md">
      {headerBar}

      {loading ? <LoadingBar label="正在刷新 PR 详情" /> : null}

      {error ? (
        <ErrorCallout title="刷新 PR 详情失败" error={error} onRetry={refreshChangeRequestDetail} />
      ) : null}

      <Box border radius="md" padding="sm" background="card" gap="sm">
        <Row gap="xs" align="center" wrap>
          <Code>{`#${detail.localId}`}</Code>
          <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
          {detail.conflictCheckStatus === 'HAS_CONFLICT' ? <Badge tone="danger">有冲突</Badge> : null}
          {detail.allRequirementsPass === true ? <Badge tone="success">卡点通过</Badge> : null}
          {open && detail.allRequirementsPass === false ? <Badge tone="warning">卡点未通过</Badge> : null}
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
          {open && unresolvedComments.length > 0 ? (
            <Button
              size="sm"
              variant="outline"
              icon="bot"
              onPress={() => launchAgentFixCommentsForCr(detail)}
            >
              {`让 Agent 改评审意见 (${unresolvedComments.length})`}
            </Button>
          ) : null}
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
          {detail.diffs.length > 0 ? (
            <Button
              size="sm"
              variant="outline"
              icon="blocks"
              onPress={() => void exportPrDiffBoard(detail)}
            >
              双栏 Diff 看板
            </Button>
          ) : null}
          {open && !confirmClose ? (
            <Button
              size="sm"
              variant="ghost"
              tone="danger"
              onPress={() => set(crConfirmCloseAtom, true)}
            >
              关闭 PR
            </Button>
          ) : null}
          {isClosed ? (
            <Button
              size="sm"
              variant="outline"
              onPress={() => void reopenActiveCr()}
            >
              重新打开 PR
            </Button>
          ) : null}
        </Row>
        {confirmClose ? (
          <ConfirmBar
            title={`确认关闭 PR #${detail.localId}？`}
            description="关闭后可随时重新打开。"
            confirmLabel="确认关闭"
            onConfirm={() => void closeActiveCr()}
            onCancel={() => set(crConfirmCloseAtom, false)}
          />
        ) : null}
      </Box>

      <Tabs
        key="pr-detail-tabs"
        label="PR 详情视图"
        value={activeTab}
        onChange={(val) => set(crDetailTabAtom, val as 'overview' | 'diffs' | 'comments')}
      >
        <Tab value="overview" label="概览">
          <Stack gap="sm">
            {showMergeFollowup && mergedFollowup ? (
              <Box border="success" background="muted" radius="md" padding="sm" gap="xs">
                <Text size="xs" weight="semibold">
                  {`PR #${mergedFollowup.localId} 已合并 · 收尾提示`}
                </Text>
                {mergedFollowup.workitemId ? (
                  <Stack gap="xs">
                    <Row gap="xs" align="center" wrap>
                      <Text size="xs" muted>
                        关联工作项：
                      </Text>
                      <Code>{mergedFollowup.workitemSerial ?? mergedFollowup.workitemId}</Code>
                      <Text size="xs" truncate>
                        {mergedFollowup.workitemSubject ?? ''}
                      </Text>
                    </Row>
                    {statusPool.length > 0 ? (
                      <Select
                        label="推进工作项状态"
                        value={effectiveFollowupStatus}
                        options={followupStatusOptions}
                        disabled={followupSubmitting}
                        onChange={(val) => set(mergeFollowupStatusIdAtom, val)}
                      />
                    ) : null}
                    <Checkbox
                      label="同时在工作项下记录合并评论"
                      checked={followupComment}
                      disabled={followupSubmitting}
                      onChange={(checked) => set(mergeFollowupCommentAtom, checked)}
                    />
                    <Row gap="xs" align="center" wrap>
                      <Button
                        size="xs"
                        variant="solid"
                        tone="success"
                        disabled={
                          followupSubmitting ||
                          (effectiveFollowupStatus === '__none__' && !followupComment)
                        }
                        onPress={() => void submitMergeFollowup()}
                      >
                        同步更新工作项
                      </Button>
                      <Button
                        size="xs"
                        variant="outline"
                        onPress={() => {
                          const targetId = mergedFollowup.workitemId!
                          dismissMergeFollowup()
                          void openDetail(targetId, { pushCurrent: true })
                        }}
                      >
                        查看工作项
                      </Button>
                      <Button
                        size="xs"
                        variant="ghost"
                        disabled={followupSubmitting}
                        onPress={dismissMergeFollowup}
                      >
                        跳过
                      </Button>
                      {followupSubmitting ? <Spinner label="正在同步…" /> : null}
                    </Row>
                  </Stack>
                ) : (
                  <Row justify="between" align="center" gap="xs">
                    <Text size="xs" muted>
                      功能分支已合并，可切回主分支或清理对应工作区。
                    </Text>
                    <Button size="xs" variant="ghost" onPress={dismissMergeFollowup}>
                      知道了
                    </Button>
                  </Row>
                )}
              </Box>
            ) : null}

            {linkedWorkitem ? (
              <Box border radius="md" padding="sm" background="muted" gap="xs">
                <Row justify="between" align="center" gap="xs">
                  <Row gap="xs" align="center" wrap>
                    <Text size="xs" weight="semibold">
                      关联工作项
                    </Text>
                    <Code>{linkedWorkitem.serialNumber}</Code>
                    {linkedWorkitem.statusName ? (
                      <Badge tone={getStatusTone(linkedWorkitem.statusName)}>
                        {linkedWorkitem.statusName}
                      </Badge>
                    ) : null}
                  </Row>
                  <Button
                    size="xs"
                    variant="outline"
                    onPress={() => {
                      void openDetail(linkedWorkitem.id, { pushCurrent: true })
                    }}
                  >
                    查看工作项
                  </Button>
                </Row>
                <Text size="xs" muted truncate>
                  {linkedWorkitem.subject}
                </Text>
              </Box>
            ) : null}

            <Box border radius="md" padding="sm" background="card">
              <KeyValue label="PR 属性" items={metaItems} />
            </Box>

            <Box border radius="md" padding="sm" background="muted" gap="xs">
              <Row justify="between" align="center" gap="xs">
                <Text size="xs" weight="semibold">
                  {`CI 检查与分支流水线${ciChecks.length > 0 ? ` (${ciChecks.length})` : ''}`}
                </Text>
                <Button
                  size="xs"
                  variant="ghost"
                  icon="refresh"
                  disabled={branchRunsLoading}
                  onPress={() => void loadBranchRunsForCr(detail.sourceBranch)}
                >
                  检查分支流水线
                </Button>
              </Row>
              {ciChecks.map((ck) => {
                const cTone =
                  /SUCCESS/i.test(ck.conclusion ?? ck.status)
                    ? 'success'
                    : /FAIL|ERROR/i.test(ck.conclusion ?? ck.status)
                      ? 'danger'
                      : 'accent'
                return (
                  <Row key={ck.id} justify="between" align="center" gap="xs">
                    <Text size="xs" truncate>{ck.name}</Text>
                    <Badge tone={cTone}>{ck.conclusion ?? ck.status}</Badge>
                  </Row>
                )
              })}
              {branchRuns.map((run) => {
                const meta = getFlowStatusMeta(run.status)
                const name = run.pipelineName || `流水线 ${run.pipelineId}`
                return (
                  <Row key={`${run.pipelineId}:${run.runId}`} justify="between" align="center" gap="xs">
                    <Row gap="xs" align="center" wrap>
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                      <Text size="xs" truncate>{`${name} #${run.runId}`}</Text>
                    </Row>
                    <Button
                      size="xs"
                      variant="outline"
                      onPress={() => {
                        void openPipelineRunDetail(run.pipelineId, run.runId, name, { pushCurrent: true })
                      }}
                    >
                      查看运行
                    </Button>
                  </Row>
                )
              })}
            </Box>

            {detail.reviewers.length > 0 ? (
              <Box border radius="md" padding="sm" background="card" gap="xs">
                <Text size="xs" weight="semibold">
                  {`评审人（${detail.reviewers.length}）`}
                </Text>
                <Stack gap="xs">
                  {detail.reviewers.map((r) => {
                    const op = formatReviewerOpinion(r.reviewOpinionStatus, r.hasReviewed)
                    return (
                      <Row key={r.userId} justify="between" align="center" gap="xs">
                        <Text size="xs">{r.name}</Text>
                        <Badge tone={op.tone}>{op.label}</Badge>
                      </Row>
                    )
                  })}
                </Stack>
              </Box>
            ) : null}

            {detail.description.trim() ? (
              <Stack gap="xs">
                <Heading level={3}>描述</Heading>
                <Box border radius="md" padding="sm" background="card">
                  <Markdown content={detail.description} />
                </Box>
              </Stack>
            ) : null}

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
                      onChange={(val) => {
                        set(crReviewCommentAtom, val)
                        if (reviewError) set(crReviewErrorAtom, null)
                      }}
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
                    {detail.conflictCheckStatus === 'HAS_CONFLICT' ? (
                      <Callout tone="danger" title="当前存在代码冲突" icon="error">
                        建议先创建工作区或在本地解决冲突后再执行合并。
                      </Callout>
                    ) : null}
                    {detail.allRequirementsPass === false ? (
                      <Callout tone="warning" title="存在未通过的合并卡点" icon="warning">
                        当前 PR 的评审或流水线检查尚未全部通过，合并可能会被云效拒绝。
                      </Callout>
                    ) : null}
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
          </Stack>
        </Tab>

        <Tab value="diffs" label={diffsLabel}>
          <Stack gap="xs">
            {detail.diffs.length > 0 ? (
              <Row justify="end">
                <Button
                  size="xs"
                  variant="outline"
                  icon="download"
                  onPress={() => void exportCrPatchFile(detail)}
                >
                  导出 Patch
                </Button>
              </Row>
            ) : null}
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
              <Callout tone="warning" title="变更内容已截断" icon="warning">
                <Stack gap="xs">
                  <Text size="xs">
                    变更较大，已按安全长度截断显示；建议通过「让 Agent Review」在本地工作区完整检查。
                  </Text>
                  <Row>
                    <Button
                      size="xs"
                      variant="outline"
                      icon="bot"
                      onPress={() => launchAgentReviewForCr(detail)}
                    >
                      让 Agent Review
                    </Button>
                  </Row>
                </Stack>
              </Callout>
            ) : null}
            {detail.diffs.map((file, idx) => {
              const filePath = file.newPath || file.oldPath
              const tag = file.newFile
                ? '[新增] '
                : file.deletedFile
                  ? '[删除] '
                  : file.renamedFile
                    ? '[重命名] '
                    : ''
              const stats = computeDiffStats(file.diff)
              const statsText =
                stats.additions > 0 || stats.deletions > 0
                  ? ` (+${stats.additions} / -${stats.deletions})`
                  : ''

              return (
                <Collapsible
                  key={`${filePath}-${idx}`}
                  title={`${tag}${filePath}${statsText}`}
                  defaultOpen={idx === 0}
                >
                  <Stack gap="xs">
                    <Row justify="between" align="center" gap="xs" wrap>
                      <Text size="xs" muted truncate>
                        {file.truncated ? '该文件 Diff 已截断' : filePath}
                      </Text>
                      <Row gap="xs" wrap>
                        {focusedWorkspaceId && !file.deletedFile ? (
                          <Button
                            size="xs"
                            variant="outline"
                            icon="file"
                            onPress={() => void openFileInOrca(focusedWorkspaceId, filePath)}
                          >
                            在编辑器打开
                          </Button>
                        ) : null}
                        {detail.latestPatchSetBizId ? (
                          <Button
                            size="xs"
                            variant="ghost"
                            icon="edit"
                            onPress={() =>
                              set(crInlineTargetAtom, {
                                filePath,
                                lineNumber: '1',
                                content: ''
                              })
                            }
                          >
                            行内评论
                          </Button>
                        ) : null}
                        <Button
                          size="xs"
                          variant="ghost"
                          icon="copy"
                          onPress={() => void copyTextWithFeedback(filePath, `路径：${filePath}`)}
                        >
                          复制路径
                        </Button>
                      </Row>
                    </Row>
                    {inlineTarget && inlineTarget.filePath === filePath ? (
                      <Box border="accent" radius="md" padding="xs" background="muted" gap="xs">
                        <Row gap="xs">
                          <Box grow>
                            <Input
                              label="起始行号"
                              value={inlineTarget.lineNumber}
                              disabled={inlineSubmitting}
                              onChange={(val) =>
                                set(crInlineTargetAtom, { ...inlineTarget, lineNumber: val })
                              }
                            />
                          </Box>
                          <Box grow>
                            <Input
                              label="结束行号（可选）"
                              placeholder="多行范围"
                              value={inlineTarget.endLineNumber ?? ''}
                              disabled={inlineSubmitting}
                              onChange={(val) =>
                                set(crInlineTargetAtom, { ...inlineTarget, endLineNumber: val })
                              }
                            />
                          </Box>
                        </Row>
                        <Textarea
                          label="行内评论内容"
                          rows={2}
                          value={inlineTarget.content}
                          disabled={inlineSubmitting}
                          onChange={(val) =>
                            set(crInlineTargetAtom, { ...inlineTarget, content: val })
                          }
                        />
                        <Row gap="xs">
                          <Button
                            size="xs"
                            variant="solid"
                            tone="accent"
                            disabled={inlineSubmitting || !inlineTarget.content.trim()}
                            onPress={() => void submitCrInlineComment()}
                          >
                            提交行内评论
                          </Button>
                          <Button
                            size="xs"
                            variant="ghost"
                            onPress={() => set(crInlineTargetAtom, null)}
                          >
                            取消
                          </Button>
                        </Row>
                      </Box>
                    ) : null}
                    {file.diff ? (
                      <CodeView code={file.diff} language="diff" wrap maxHeight="md" />
                    ) : (
                      <Text size="xs" muted>
                        （无文本 Diff）
                      </Text>
                    )}
                  </Stack>
                </Collapsible>
              )
            })}
          </Stack>
        </Tab>

        <Tab value="comments" label={commentsLabel}>
          <Stack gap="xs">
            <Row justify="between" align="center" gap="xs" wrap>
              <Row gap="xs">
                <Button
                  size="xs"
                  variant={commentFilter === 'all' ? 'solid' : 'ghost'}
                  tone={commentFilter === 'all' ? 'accent' : 'neutral'}
                  onPress={() => set(crCommentFilterAtom, 'all')}
                >
                  {`全部 (${detail.comments.length})`}
                </Button>
                <Button
                  size="xs"
                  variant={commentFilter === 'unresolved' ? 'solid' : 'ghost'}
                  tone={commentFilter === 'unresolved' ? 'accent' : 'neutral'}
                  onPress={() => set(crCommentFilterAtom, 'unresolved')}
                >
                  {`仅未解决 (${unresolvedComments.length})`}
                </Button>
              </Row>
              {open && unresolvedComments.length > 0 ? (
                <Button
                  size="xs"
                  variant="outline"
                  icon="bot"
                  onPress={() => launchAgentFixCommentsForCr(detail)}
                >
                  让 Agent 修复未解决意见
                </Button>
              ) : null}
            </Row>
            {detail.commentsError ? (
              <Callout tone="warning" title="评论加载失败" icon="warning">
                {detail.commentsError}
              </Callout>
            ) : null}
            {!detail.commentsError && visibleComments.length === 0 ? (
              <Text size="sm" muted>
                暂无评论
              </Text>
            ) : null}
            {visibleComments.map((c) => (
              <Box key={c.id} border radius="md" padding="sm" background="card" gap="xs">
                <Row justify="between" align="center" gap="xs">
                  <Row gap="xs" align="center" wrap>
                    <Text size="xs" weight="semibold">
                      {c.authorName}
                    </Text>
                    {c.commentType === 'INLINE_COMMENT' && c.filePath ? (
                      <Code>{`${c.filePath}${c.lineNumber ? `:${c.lineNumber}` : ''}`}</Code>
                    ) : null}
                    {c.commentType === 'INLINE_COMMENT' || c.resolved ? (
                      <Badge tone={c.resolved ? 'success' : 'warning'}>
                        {c.resolved ? '已解决' : '未解决'}
                      </Badge>
                    ) : null}
                  </Row>
                  {typeof c.createdAt === 'number' && Number.isFinite(c.createdAt) ? (
                    <Text size="xs" muted>
                      <RelativeTime at={c.createdAt} format="short" muted />
                    </Text>
                  ) : null}
                </Row>
                <Markdown content={c.content || '（空评论）'} />
                <Row gap="xs" wrap>
                  {c.commentType === 'INLINE_COMMENT' && c.filePath && focusedWorkspaceId ? (
                    <Button
                      size="xs"
                      variant="ghost"
                      icon="file"
                      onPress={() => void openFileInOrca(focusedWorkspaceId, c.filePath!)}
                    >
                      在编辑器打开
                    </Button>
                  ) : null}
                  <Button
                    size="xs"
                    variant="ghost"
                    onPress={() => void toggleCrCommentResolved(c.id, !c.resolved)}
                  >
                    {c.resolved ? '重新打开' : '标记已解决'}
                  </Button>
                </Row>
              </Box>
            ))}

            <Separator />

            <Row justify="between" align="center" gap="xs">
              <Heading level={3}>发表评论</Heading>
              <Button
                size="xs"
                variant="outline"
                icon="bot"
                disabled={terminalReviewBusy}
                onPress={() => void loadAgentReviewFromTerminal()}
              >
                从 Agent 终端回填
              </Button>
            </Row>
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
              onChange={(val) => {
                set(crCommentDraftAtom, val)
                if (commentError) set(crCommentErrorAtom, null)
              }}
              onSubmit={() => {
                if (!commentSubmitting && commentDraft.trim() && detail.latestPatchSetBizId) {
                  void submitCrComment()
                }
              }}
            />
            <Row justify="between" align="center" gap="xs">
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
              <Text size="xs" muted>
                Ctrl/Cmd + Enter 快速发表
              </Text>
            </Row>
          </Stack>
        </Tab>
      </Tabs>
    </Stack>
  )
}
