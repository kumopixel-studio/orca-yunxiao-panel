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
  Row,
  Separator,
  Skeleton,
  Spinner,
  Stack,
  Text,
  type KeyValueItem
} from 'orca'
import {
  activeLogJobIdAtom,
  activeRunKeyAtom,
  closePipelineJobLog,
  closePipelineRunDetail,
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
  launchAgentDebugForJob,
  loadPipelineJobLog,
  refreshPipelineRunDetail,
  retryFlowJob,
  stopFlowJob,
  togglePipelineJobLog
} from '../flow-state'
import { copyFeedbackAtom, copyTextWithFeedback, formatDateTime, openReauth } from '../panel-state'

export function PipelineRunDetailView() {
  const key = read(activeRunKeyAtom)
  const detail = read(flowRunDetailAtom)
  const loading = read(flowRunDetailLoadingAtom)
  const error = read(flowRunDetailErrorAtom)
  const activeLogJobId = read(activeLogJobIdAtom)
  const jobLog = read(flowJobLogAtom)
  const jobLogLoading = read(flowJobLogLoadingAtom)
  const jobLogError = read(flowJobLogErrorAtom)
  const busyJobId = read(flowJobActionBusyAtom)
  const feedback = read(copyFeedbackAtom)

  const headerBar = (
    <Row justify="between" align="center" gap="xs">
      <Button size="sm" variant="ghost" onPress={closePipelineRunDetail}>
        ← 返回流水线列表
      </Button>
      <IconButton
        icon="refresh"
        label="刷新运行详情"
        variant="outline"
        size="sm"
        disabled={loading}
        onPress={refreshPipelineRunDetail}
      />
    </Row>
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

  if (error) {
    return (
      <Stack gap="md">
        {headerBar}
        <Callout tone="danger" title="加载运行详情失败" icon="error">
          <Stack gap="xs">
            <Text size="sm">{error.message}</Text>
            <Row gap="xs">
              <Button size="sm" variant="outline" onPress={refreshPipelineRunDetail}>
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
          未找到该次运行的详情信息。
        </Text>
      </Stack>
    )
  }

  const runMeta = getFlowStatusMeta(detail.status)
  const title = detail.pipelineName || key?.pipelineName || `流水线 ${detail.pipelineId}`
  const metaItems: KeyValueItem[] = [
    { label: '状态', value: runMeta.label, tone: runMeta.tone },
    { label: '触发方式', value: formatTriggerMode(detail.triggerMode) },
    { label: '触发人', value: detail.creator ?? '-' },
    { label: '开始时间', value: formatDateTime(detail.startTime) },
    { label: '结束时间', value: formatDateTime(detail.endTime) },
    { label: '耗时', value: formatDuration(detail.startTime, detail.endTime) }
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
          <Code>{`#${detail.runId}`}</Code>
          <Badge tone={runMeta.tone}>{runMeta.label}</Badge>
        </Row>
        <Heading level={2}>{title}</Heading>
      </Stack>

      <Box border radius="sm" padding="sm" background="card">
        <KeyValue label="运行概览" items={metaItems} />
      </Box>

      <Separator />

      <Stack gap="xs">
        <Heading level={3}>{`阶段与任务（${detail.stages.length}）`}</Heading>
        {detail.stages.length === 0 ? (
          <Text size="sm" muted>
            暂无阶段信息
          </Text>
        ) : null}
        {detail.stages.map((stage) => {
          const stageMeta = getFlowStatusMeta(stage.status)
          return (
            <Collapsible
              key={`${stage.index}-${stage.name}`}
              title={`${stage.name} · ${stageMeta.label}`}
              defaultOpen
            >
              <Stack gap="xs">
                {stage.jobs.map((job) => {
                  const jobMeta = getFlowStatusMeta(job.status)
                  const upper = job.status.toUpperCase()
                  const isRunning = upper === 'RUNNING' || upper === 'WAITING'
                  const isFailed = upper === 'FAIL' || upper === 'FAILED' || upper === 'CANCELED' || upper === 'STOPPED'
                  const isBusy = busyJobId === job.id
                  const showingLog = activeLogJobId === job.id

                  return (
                    <Box key={job.id} border radius="sm" padding="sm" background="card" gap="xs">
                      <Row justify="between" align="center" gap="xs">
                        <Row gap="xs" align="center" wrap>
                          <Text size="sm" weight="medium">
                            {job.name}
                          </Text>
                          <Badge tone={jobMeta.tone}>{jobMeta.label}</Badge>
                        </Row>
                        <Text size="xs" muted>
                          {formatDuration(job.startTime, job.endTime)}
                        </Text>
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
                        {isRunning ? (
                          <Button
                            size="xs"
                            variant="outline"
                            tone="danger"
                            icon="stop"
                            disabled={isBusy}
                            onPress={() => void stopFlowJob(job.id)}
                          >
                            终止
                          </Button>
                        ) : null}
                        {isBusy ? <Spinner label="正在执行…" /> : null}
                      </Row>

                      {showingLog ? (
                        <Stack gap="xs">
                          {jobLogLoading ? <Spinner label="正在加载任务日志…" /> : null}
                          {jobLogError ? (
                            <Callout tone="danger" title="加载日志失败" icon="error">
                              {jobLogError}
                            </Callout>
                          ) : null}
                          {jobLog ? (
                            <Stack gap="xs">
                              <Row justify="between" align="center">
                                <Text size="xs" muted>
                                  {jobLog.truncated ? '任务日志（已保留末尾）' : '任务日志'}
                                </Text>
                                <Row gap="xs">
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
