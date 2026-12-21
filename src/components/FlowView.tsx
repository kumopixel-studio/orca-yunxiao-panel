import {
  Badge,
  Box,
  Button,
  Callout,
  Code,
  Collapsible,
  EmptyState,
  IconButton,
  Input,
  Link,
  read,
  RelativeTime,
  Row,
  Select,
  set,
  Skeleton,
  Spinner,
  Stack,
  Text
} from 'orca'
import {
  applyFlowSearch,
  clearFlowSearch,
  flowPipelinesAtom,
  flowPipelinesErrorAtom,
  flowPipelinesLoadingAtom,
  flowRunsAtom,
  flowRunsErrorAtom,
  flowRunsLoadingAtom,
  flowRunsPaginationAtom,
  flowSearchActiveAtom,
  flowSearchDraftAtom,
  flowTriggerBranchAtom,
  flowTriggerCommentAtom,
  flowTriggerErrorAtom,
  flowTriggerSubmittingAtom,
  formatDuration,
  formatTriggerMode,
  getFlowStatusMeta,
  goToFlowRunsPage,
  loadFlowPipelines,
  loadPipelineRuns,
  openPipelineRunDetail,
  selectFlowPipeline,
  selectFlowStatusFilter,
  triggerSelectedPipeline
} from '../flow-state'
import { copyFeedbackAtom, normalizePrefs, openReauth, prefsAtom } from '../panel-state'
import type { FlowStatusFilter } from '../protocol'

const EMPTY_PIPELINE_VALUE = '__empty__'

const STATUS_FILTERS: readonly { value: FlowStatusFilter; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'RUNNING', label: '运行中' },
  { value: 'SUCCESS', label: '成功' },
  { value: 'FAIL', label: '失败' }
]

export function FlowView() {
  const prefs = normalizePrefs(read(prefsAtom))
  const pipelines = read(flowPipelinesAtom)
  const pipelinesLoading = read(flowPipelinesLoadingAtom)
  const pipelinesError = read(flowPipelinesErrorAtom)
  const searchDraft = read(flowSearchDraftAtom)
  const searchActive = read(flowSearchActiveAtom)

  const runs = read(flowRunsAtom)
  const pagination = read(flowRunsPaginationAtom)
  const runsLoading = read(flowRunsLoadingAtom)
  const runsError = read(flowRunsErrorAtom)

  const triggerBranch = read(flowTriggerBranchAtom)
  const triggerComment = read(flowTriggerCommentAtom)
  const triggerSubmitting = read(flowTriggerSubmittingAtom)
  const triggerError = read(flowTriggerErrorAtom)
  const feedback = read(copyFeedbackAtom)

  const pipelineOptions =
    pipelines.length > 0
      ? pipelines.slice(0, 499).map((p) => ({ value: p.id, label: p.name }))
      : [
          {
            value: EMPTY_PIPELINE_VALUE,
            label: pipelinesLoading ? '正在加载流水线…' : '暂无可用流水线',
            disabled: true
          }
        ]
  const selectedPipelineValue =
    pipelines.length > 0 && pipelineOptions.some((o) => o.value === prefs.flowPipelineId)
      ? (prefs.flowPipelineId as string)
      : pipelineOptions[0].value
  const selectedPipelineName =
    pipelines.find((p) => p.id === selectedPipelineValue)?.name ?? '流水线'

  const totalText =
    typeof pagination.total === 'number'
      ? `第 ${pagination.page}${pagination.totalPages ? ` / ${pagination.totalPages}` : ''} 页 · 共 ${pagination.total} 次`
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

      <Row gap="xs" align="center">
        <Box grow>
          <Input
            label="搜索流水线"
            labelHidden
            type="search"
            placeholder="按名称搜索流水线…"
            value={searchDraft}
            onChange={(val) => set(flowSearchDraftAtom, val)}
            onSubmit={(val) => applyFlowSearch(val)}
          />
        </Box>
        <IconButton icon="search" label="搜索流水线" variant="outline" size="sm" onPress={() => applyFlowSearch()} />
        {searchDraft || searchActive ? (
          <IconButton icon="close" label="清除流水线搜索" variant="ghost" size="sm" onPress={clearFlowSearch} />
        ) : null}
      </Row>

      {pipelinesError ? (
        <Callout tone="danger" title="加载流水线失败" icon="error">
          <Stack gap="xs">
            <Text size="sm">{pipelinesError.message}</Text>
            <Row gap="xs">
              <Button size="sm" variant="outline" onPress={() => void loadFlowPipelines()}>
                重试
              </Button>
              {pipelinesError.code === 'unauthorized' ? (
                <Button size="sm" variant="solid" tone="accent" onPress={openReauth}>
                  重新填写令牌
                </Button>
              ) : null}
            </Row>
          </Stack>
        </Callout>
      ) : null}

      <Select
        label="选择流水线"
        labelHidden
        value={selectedPipelineValue}
        options={pipelineOptions}
        disabled={pipelines.length === 0}
        onChange={selectFlowPipeline}
      />

      {pipelines.length > 0 ? (
        <Collapsible title="手动触发运行" defaultOpen={false}>
          <Stack gap="xs">
            {triggerError ? (
              <Callout tone="danger" title="触发失败" icon="error">
                {triggerError}
              </Callout>
            ) : null}
            <Input
              label="运行分支（可选）"
              placeholder="留空则使用流水线默认分支"
              value={triggerBranch}
              disabled={triggerSubmitting}
              onChange={(val) => set(flowTriggerBranchAtom, val)}
            />
            <Input
              label="备注（可选）"
              placeholder="本次运行的说明…"
              value={triggerComment}
              disabled={triggerSubmitting}
              onChange={(val) => set(flowTriggerCommentAtom, val)}
            />
            <Row gap="sm" align="center">
              <Button
                size="sm"
                variant="solid"
                tone="accent"
                icon="play"
                disabled={triggerSubmitting}
                onPress={() => void triggerSelectedPipeline()}
              >
                触发运行
              </Button>
              {triggerSubmitting ? <Spinner label="正在触发…" /> : null}
            </Row>
          </Stack>
        </Collapsible>
      ) : null}

      <Row gap="xs" wrap align="center">
        {STATUS_FILTERS.map((opt) => (
          <Button
            key={opt.value}
            size="xs"
            variant={prefs.flowStatusFilter === opt.value ? 'solid' : 'outline'}
            tone={prefs.flowStatusFilter === opt.value ? 'accent' : 'neutral'}
            onPress={() => selectFlowStatusFilter(opt.value)}
          >
            {opt.label}
          </Button>
        ))}
      </Row>

      {runsError ? (
        <Callout tone="danger" title="加载运行记录失败" icon="error">
          <Stack gap="xs">
            <Text size="sm">{runsError.message}</Text>
            <Button size="sm" variant="outline" onPress={() => void loadPipelineRuns()}>
              重试
            </Button>
          </Stack>
        </Callout>
      ) : null}

      {(pipelinesLoading || runsLoading) && runs.length === 0 ? (
        <Stack gap="sm">
          <Skeleton shape="block" label="正在加载运行记录" />
          <Skeleton shape="block" label="正在加载运行记录" />
        </Stack>
      ) : null}

      {!pipelinesLoading && !runsLoading && !pipelinesError && !runsError && pipelines.length === 0 ? (
        <EmptyState
          icon="rocket"
          title="没有可查看的流水线"
          description="请确认令牌已开通「流水线（Flow）」权限，或清除搜索词后重试。"
        />
      ) : null}

      {!runsLoading && !runsError && pipelines.length > 0 && runs.length === 0 ? (
        <EmptyState
          icon="activity"
          title="暂无运行记录"
          description="可切换状态筛选，或展开上方「手动触发运行」启动一次构建。"
        />
      ) : null}

      {runs.length > 0 ? (
        <Stack gap="xs">
          {runs.map((run) => {
            const meta = getFlowStatusMeta(run.status)
            return (
              <Box
                key={run.runId}
                border
                radius="sm"
                padding="sm"
                background="card"
                gap="xs"
              >
                <Row justify="between" align="center" gap="xs">
                  <Row gap="xs" align="center" wrap>
                    <Code>{`#${run.runId}`}</Code>
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                    <Text size="xs" muted>
                      {formatTriggerMode(run.triggerMode)}
                    </Text>
                  </Row>
                  <Text size="xs" muted>
                    {formatDuration(run.startTime, run.endTime)}
                  </Text>
                </Row>

                <Link
                  onPress={() =>
                    void openPipelineRunDetail(run.pipelineId, run.runId, selectedPipelineName)
                  }
                >
                  {`${selectedPipelineName} #${run.runId}`}
                </Link>

                <Row gap="sm" align="center" wrap>
                  {run.creator ? (
                    <Text size="xs" muted>
                      {`触发人：${run.creator}`}
                    </Text>
                  ) : null}
                  {typeof run.startTime === 'number' && Number.isFinite(run.startTime) ? (
                    <Text size="xs" muted>
                      开始于 <RelativeTime at={run.startTime} format="short" muted />
                    </Text>
                  ) : null}
                </Row>
              </Box>
            )
          })}
        </Stack>
      ) : null}

      {runs.length > 0 || pagination.page > 1 ? (
        <Row justify="between" align="center" gap="xs">
          <Button
            size="xs"
            variant="outline"
            disabled={runsLoading || pagination.page <= 1}
            onPress={() => goToFlowRunsPage(pagination.page - 1)}
          >
            上一页
          </Button>
          <Text size="xs" muted>
            {totalText}
          </Text>
          <Button
            size="xs"
            variant="outline"
            disabled={runsLoading || !pagination.hasNextPage}
            onPress={() => goToFlowRunsPage(pagination.nextPage ?? pagination.page + 1)}
          >
            下一页
          </Button>
        </Row>
      ) : null}
    </Stack>
  )
}
