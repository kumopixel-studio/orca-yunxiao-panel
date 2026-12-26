import {
  Badge,
  Box,
  Button,
  Callout,
  Code,
  CodeView,
  Collapsible,
  Heading,
  IconButton,
  KeyValue,
  read,
  RelativeTime,
  Row,
  Separator,
  set,
  Skeleton,
  Spinner,
  Stack,
  Switch,
  Text,
  type KeyValueItem
} from 'orca'
import {
  activeLogJobIdAtom,
  activeRunKeyAtom,
  closePipelineJobLog,
  closePipelineRunDetail,
  executePipelineJobAction,
  exportFullJobLog,
  flowAutoRefreshAtom,
  flowConfirmStopJobIdAtom,
  flowJobActionBusyAtom,
  flowJobLogAtom,
  flowJobLogErrorAtom,
  flowJobLogLoadingAtom,
  flowRunDetailAtom,
  flowRunDetailErrorAtom,
  flowRunDetailLoadingAtom,
  formatDuration,
  formatTriggerMode,
  getFlowStatusMeta,
  isFlowActiveStatus,
  isFlowFailedStatus,
  launchAgentDebugForJob,
  loadPipelineJobLog,
  refreshPipelineRunDetail,
  retryFlowJob,
  stopFlowJob,
  toggleFlowAutoRefresh,
  togglePipelineJobLog
} from '../flow-state'
import { exportPipelineDagBoard } from '../focus-state'
import { copyTextWithFeedback, formatDateTime, getDetailBackLabel } from '../panel-state'
import { isSafeExternalUrl } from '../task-actions'
import { ConfirmBar, ErrorCallout, LoadingBar, openSafeExternalUrl, SubViewHeader } from './shared'

export function PipelineRunDetailView() {
  const key = read(activeRunKeyAtom)
  const detail = read(flowRunDetailAtom)
  const loading = read(flowRunDetailLoadingAtom)
  const error = read(flowRunDetailErrorAtom)
  const autoRefresh = read(flowAutoRefreshAtom)
  const activeLogJobId = read(activeLogJobIdAtom)
  const jobLog = read(flowJobLogAtom)
  const jobLogLoading = read(flowJobLogLoadingAtom)
  const jobLogError = read(flowJobLogErrorAtom)
  const busyJobId = read(flowJobActionBusyAtom)
  const confirmStopJobId = read(flowConfirmStopJobIdAtom)
  const safeRunUrl = isSafeExternalUrl(detail?.webUrl)

  const headerBar = (
    <SubViewHeader
      backLabel={getDetailBackLabel('pipelines', '← 返回流水线列表')}
      onBack={closePipelineRunDetail}
      refreshing={loading && Boolean(detail)}
      actions={
        <Row gap="xs" align="center">
          {detail ? (
            <IconButton
              icon="blocks"
              label="导出宽屏 DAG 看板"
              tooltip="导出为宽屏 DAG 看板"
              variant="outline"
              size="sm"
              onPress={() => void exportPipelineDagBoard(detail)}
            />
          ) : null}
          {safeRunUrl ? (
            <IconButton
              icon="open-external"
              label="在浏览器打开运行详情"
              tooltip="在云效 Web 打开"
              variant="outline"
              size="sm"
              onPress={() => void openSafeExternalUrl(safeRunUrl)}
            />
          ) : null}
          <IconButton
            icon="refresh"
            label="刷新运行详情"
            tooltip="刷新运行状态"
            variant="outline"
            size="sm"
            disabled={loading}
            onPress={refreshPipelineRunDetail}
          />
        </Row>
      }
    />
  )

  if (loading && !detail) {
    return (
      <Stack gap="md">
        {headerBar}
        <Skeleton shape="text" lines={2} label="正在加载运行状态" />
        <Skeleton shape="block" label="正在加载阶段与任务" />
      </Stack>
    )
  }

  if (error && !detail) {
    return (
      <Stack gap="md">
        {headerBar}
        <ErrorCallout title="加载运行详情失败" error={error} onRetry={refreshPipelineRunDetail} />
      </Stack>
    )
  }

  if (!detail) {
    return (
      <Stack gap="md">
        {headerBar}
        <Text muted size="sm">
          未找到该次运行的详情信息。
        </Text>
      </Stack>
    )
  }

  const runMeta = getFlowStatusMeta(detail.status)
  const runActive = isFlowActiveStatus(detail.status)
  const title = detail.pipelineName || key?.pipelineName || `流水线 ${detail.pipelineId}`
  const metaItems: KeyValueItem[] = [
    { label: '状态', value: runMeta.label, tone: runMeta.tone },
    { label: '触发方式', value: formatTriggerMode(detail.triggerMode) },
    { label: '触发人', value: detail.creator ?? '-' },
    { label: '开始时间', value: formatDateTime(detail.startTime) },
    { label: '结束时间', value: formatDateTime(detail.endTime) },
    { label: '耗时', value: formatDuration(detail.startTime, detail.endTime) }
  ]

  const successStages = detail.stages.filter((s) => s.status.toUpperCase() === 'SUCCESS').length
  const failedStages = detail.stages.filter((s) => isFlowFailedStatus(s.status)).length
  const runningStages = detail.stages.filter((s) => isFlowActiveStatus(s.status)).length
  const hasAttentionStage = detail.stages.some(
    (s) =>
      isFlowFailedStatus(s.status) ||
      isFlowActiveStatus(s.status) ||
      s.jobs.some((j) => isFlowFailedStatus(j.status) || isFlowActiveStatus(j.status))
  )

  return (
    <Stack gap="md">
      {headerBar}

      {loading ? <LoadingBar label="正在刷新运行详情" /> : null}

      {error ? (
        <ErrorCallout title="刷新运行详情失败" error={error} onRetry={refreshPipelineRunDetail} />
      ) : null}

      <Box border radius="md" padding="sm" background="card" gap="sm">
        <Row justify="between" align="center" gap="xs" wrap>
          <Row gap="xs" align="center" wrap>
            <Code>{`#${detail.runId}`}</Code>
            <Badge tone={runMeta.tone}>{runMeta.label}</Badge>
            {runActive && !detail.endTime && typeof detail.startTime === 'number' && Number.isFinite(detail.startTime) ? (
              <Text size="xs" muted>
                已运行 <RelativeTime at={detail.startTime} format="duration" muted />
              </Text>
            ) : null}
          </Row>
          {runActive ? (
            <Switch
              label="每 10 秒自动刷新"
              checked={autoRefresh}
              onChange={toggleFlowAutoRefresh}
            />
          ) : null}
        </Row>
        <Heading level={2}>{title}</Heading>
      </Box>

      <Box border radius="md" padding="sm" background="card">
        <KeyValue label="运行概览" items={metaItems} />
      </Box>

      {detail.artifacts && detail.artifacts.length > 0 ? (
        <Collapsible title={`构建产物（${detail.artifacts.length}）`} defaultOpen={false}>
          <Stack gap="xs">
            {detail.artifacts.map((art, idx) => {
              const safeUrl = isSafeExternalUrl(art.url)
              return (
                <Box key={`${art.name}-${idx}`} border radius="md" padding="xs" background="card" gap="xs">
                  <Row justify="between" align="center" gap="xs">
                    <Stack gap="none">
                      <Text size="xs" weight="medium">
                        {art.name}
                      </Text>
                      {art.filePath ? <Code>{art.filePath}</Code> : null}
                    </Stack>
                    <Row gap="xs">
                      {art.filePath ? (
                        <Button
                          size="xs"
                          variant="ghost"
                          icon="copy"
                          onPress={() => void copyTextWithFeedback(art.filePath!, '产物路径')}
                        >
                          复制路径
                        </Button>
                      ) : null}
                      {safeUrl ? (
                        <Button
                          size="xs"
                          variant="outline"
                          icon="download"
                          onPress={() => void openSafeExternalUrl(safeUrl)}
                        >
                          下载
                        </Button>
                      ) : null}
                    </Row>
                  </Row>
                </Box>
              )
            })}
          </Stack>
        </Collapsible>
      ) : null}

      <Separator />

      <Stack gap="xs">
        <Row justify="between" align="center" gap="xs" wrap>
          <Heading level={3}>{`阶段与任务（${detail.stages.length}）`}</Heading>
          {detail.stages.length > 0 ? (
            <Row gap="xs" align="center" wrap>
              <Text size="xs" muted>
                {`阶段进度：${successStages}/${detail.stages.length} 成功`}
              </Text>
              {failedStages > 0 ? <Badge tone="danger">{`${failedStages} 失败`}</Badge> : null}
              {runningStages > 0 ? <Badge tone="accent">{`${runningStages} 运行中`}</Badge> : null}
            </Row>
          ) : null}
        </Row>
        {detail.stages.length === 0 ? (
          <Text size="sm" muted>
            暂无阶段信息
          </Text>
        ) : null}
        {detail.stages.map((stage) => {
          const stageMeta = getFlowStatusMeta(stage.status)
          const stageNeedsAttention =
            isFlowFailedStatus(stage.status) ||
            isFlowActiveStatus(stage.status) ||
            stage.jobs.some((j) => isFlowFailedStatus(j.status) || isFlowActiveStatus(j.status))
          const defaultOpen = hasAttentionStage ? stageNeedsAttention : true

          return (
            <Collapsible
              key={`${stage.index}-${stage.name}`}
              title={`${stage.name} · ${stageMeta.label}`}
              defaultOpen={defaultOpen}
            >
              <Stack gap="xs">
                {stage.jobs.map((job) => {
                  const jobMeta = getFlowStatusMeta(job.status)
                  const isRunning = isFlowActiveStatus(job.status)
                  const isFailed = isFlowFailedStatus(job.status)
                  const isWaitingGate = /^(WAIT|WAITING|MANUAL|INIT)$/i.test(job.status)
                  const isBusy = busyJobId === job.id
                  const showingLog = activeLogJobId === job.id
                  const confirmingStop = confirmStopJobId === job.id
                  const borderTone = isFailed ? 'danger' : isRunning ? 'accent' : true

                  return (
                    <Box key={job.id} border={borderTone} radius="md" padding="sm" background="card" gap="xs">
                      <Row justify="between" align="center" gap="xs">
                        <Row gap="xs" align="center" wrap>
                          <Text size="sm" weight="medium">
                            {job.name}
                          </Text>
                          <Badge tone={jobMeta.tone}>{jobMeta.label}</Badge>
                        </Row>
                        {isRunning && !job.endTime && typeof job.startTime === 'number' && Number.isFinite(job.startTime) ? (
                          <Text size="xs" muted>
                            <RelativeTime at={job.startTime} format="duration" muted />
                          </Text>
                        ) : (
                          <Text size="xs" muted>
                            {formatDuration(job.startTime, job.endTime)}
                          </Text>
                        )}
                      </Row>

                      <Row gap="xs" wrap align="center">
                        <Button
                          size="xs"
                          variant={showingLog ? 'solid' : 'outline'}
                          tone={showingLog ? 'accent' : 'neutral'}
                          icon={showingLog ? 'collapse' : 'file-text'}
                          onPress={() => void togglePipelineJobLog(job.id)}
                        >
                          {showingLog ? '收起日志' : '查看日志'}
                        </Button>
                        {isFailed ? (
                          <Button
                            size="xs"
                            variant="solid"
                            tone="accent"
                            icon="bot"
                            onPress={() => void launchAgentDebugForJob(stage.name, job)}
                          >
                            让 Agent 排查报错
                          </Button>
                        ) : null}
                        {isFailed ? (
                          <Button
                            size="xs"
                            variant="outline"
                            icon="refresh"
                            disabled={isBusy}
                            onPress={() => void retryFlowJob(job.id)}
                          >
                            重试
                          </Button>
                        ) : null}
                        {isRunning && !confirmingStop ? (
                          <Button
                            size="xs"
                            variant="outline"
                            tone="danger"
                            icon="stop"
                            disabled={isBusy}
                            onPress={() => set(flowConfirmStopJobIdAtom, job.id)}
                          >
                            终止
                          </Button>
                        ) : null}
                        {isWaitingGate ? (
                          <Row gap="xs" wrap align="center">
                            <Button
                              size="xs"
                              variant="solid"
                              tone="success"
                              icon="check"
                              disabled={isBusy}
                              onPress={() => void executePipelineJobAction(job.id, 'pass')}
                            >
                              通过审批
                            </Button>
                            <Button
                              size="xs"
                              variant="outline"
                              tone="danger"
                              icon="close"
                              disabled={isBusy}
                              onPress={() => void executePipelineJobAction(job.id, 'refuse')}
                            >
                              拒绝
                            </Button>
                            <Button
                              size="xs"
                              variant="outline"
                              icon="play"
                              disabled={isBusy}
                              onPress={() => void executePipelineJobAction(job.id, 'start')}
                            >
                              手动触发
                            </Button>
                            <Button
                              size="xs"
                              variant="ghost"
                              disabled={isBusy}
                              onPress={() => void executePipelineJobAction(job.id, 'skip')}
                            >
                              跳过
                            </Button>
                          </Row>
                        ) : null}
                        {isBusy ? <Spinner label="正在执行…" /> : null}
                      </Row>

                      {confirmingStop ? (
                        <ConfirmBar
                          title={`确认终止任务「${job.name}」？`}
                          description="终止后正在执行的构建步骤将被中断。"
                          confirmLabel="确认终止"
                          busy={isBusy}
                          onConfirm={() => void stopFlowJob(job.id)}
                          onCancel={() => set(flowConfirmStopJobIdAtom, null)}
                        />
                      ) : null}

                      {showingLog ? (
                        <Stack gap="xs">
                          {jobLogLoading && !jobLog ? <Spinner label="正在加载任务日志…" /> : null}
                          {jobLogLoading && jobLog ? <LoadingBar label="正在刷新任务日志" /> : null}
                          {jobLogError ? (
                            <Callout tone="danger" title="加载日志失败" icon="error">
                              {jobLogError}
                            </Callout>
                          ) : null}
                          {jobLog ? (
                            <Stack gap="xs">
                              <Row justify="between" align="center" wrap gap="xs">
                                <Text size="xs" muted>
                                  {jobLog.truncated
                                    ? '任务日志（已保留末尾）'
                                    : jobLog.more
                                      ? '任务日志（还有更多日志，可稍后刷新）'
                                      : '任务日志'}
                                </Text>
                                <Row gap="xs" wrap>
                                  <Button
                                    size="xs"
                                    variant="ghost"
                                    icon="refresh"
                                    disabled={jobLogLoading}
                                    onPress={() => void loadPipelineJobLog(job.id)}
                                  >
                                    刷新日志
                                  </Button>
                                  <Button
                                    size="xs"
                                    variant="ghost"
                                    icon="copy"
                                    onPress={() => void copyTextWithFeedback(jobLog.content, '任务日志')}
                                  >
                                    复制日志
                                  </Button>
                                  <Button
                                    size="xs"
                                    variant="ghost"
                                    icon="download"
                                    onPress={() => void exportFullJobLog(job.id, job.name)}
                                  >
                                    导出日志
                                  </Button>
                                  <Button
                                    size="xs"
                                    variant="ghost"
                                    icon="collapse"
                                    onPress={closePipelineJobLog}
                                  >
                                    收起
                                  </Button>
                                  {!isFailed ? (
                                    <Button
                                      size="xs"
                                      variant="ghost"
                                      icon="bot"
                                      onPress={() => void launchAgentDebugForJob(stage.name, job)}
                                    >
                                      发给 Agent 分析
                                    </Button>
                                  ) : null}
                                </Row>
                              </Row>
                              <CodeView
                                code={jobLog.content || '（日志为空）'}
                                wrap
                                maxHeight="lg"
                              />
                            </Stack>
                          ) : null}
                        </Stack>
                      ) : null}
                    </Box>
                  )
                })}
              </Stack>
            </Collapsible>
          )
        })}
      </Stack>
    </Stack>
  )
}
