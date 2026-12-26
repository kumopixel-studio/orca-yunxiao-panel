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
  Text,
  Textarea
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
  flowSampledInfoAtom,
  flowSearchActiveAtom,
  flowSearchDraftAtom,
  flowTriggerBranchAtom,
  flowTriggerCommentAtom,
  flowTriggerEnvsAtom,
  flowTriggerErrorAtom,
  flowTriggerOpenAtom,
  flowTriggerPipelineIdAtom,
  flowTriggerSubmittingAtom,
  formatDuration,
  formatTriggerMode,
  getFlowStatusMeta,
  goToFlowRunsPage,
  isFlowActiveStatus,
  isFlowFailedStatus,
  loadFlowPipelines,
  loadPipelineRuns,
  openPipelineRunDetail,
  resetFlowFilters,
  selectFlowPipeline,
  selectFlowStatusFilter,
  triggerSelectedPipeline
} from '../flow-state'
import { normalizePrefs, prefsAtom } from '../panel-state'
import type { FlowStatusFilter } from '../protocol'
import { ErrorCallout, LoadingBar, PaginationBar } from './shared'

const ALL_PIPELINES_VALUE = '__all__'
const EMPTY_PIPELINE_VALUE = '__empty__'
const MAX_PIPELINE_OPTIONS = 498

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
  const sampledInfo = read(flowSampledInfoAtom)

  const triggerOpen = read(flowTriggerOpenAtom)
  const triggerPipelineId = read(flowTriggerPipelineIdAtom)
  const triggerBranch = read(flowTriggerBranchAtom)
  const triggerComment = read(flowTriggerCommentAtom)
  const triggerEnvs = read(flowTriggerEnvsAtom)
  const triggerSubmitting = read(flowTriggerSubmittingAtom)
  const triggerError = read(flowTriggerErrorAtom)

  const pipelineNameById = new Map<string, string>()
  for (const p of pipelines) pipelineNameById.set(p.id, p.name)

  const pipelineOptions: { value: string; label: string; disabled?: boolean }[] =
    pipelines.length > 0
      ? [
          { value: ALL_PIPELINES_VALUE, label: '全部流水线' },
          ...pipelines
            .slice(0, MAX_PIPELINE_OPTIONS)
            .map((p) => ({ value: p.id, label: p.matched ? `${p.name}（当前仓库）` : p.name }))
        ]
      : [
          {
            value: EMPTY_PIPELINE_VALUE,
            label: pipelinesLoading ? '正在加载流水线…' : '暂无可用流水线',
            disabled: true
          }
        ]
  const selectedPipelineValue =
    pipelines.length === 0
      ? EMPTY_PIPELINE_VALUE
      : prefs.flowPipelineId && pipelineOptions.some((o) => o.value === prefs.flowPipelineId)
        ? prefs.flowPipelineId
        : ALL_PIPELINES_VALUE
  const isAllPipelines = selectedPipelineValue === ALL_PIPELINES_VALUE
  const selectedPipelineName = !isAllPipelines
    ? (pipelineNameById.get(selectedPipelineValue) ?? selectedPipelineValue)
    : null

  const triggerPipelineOptions =
    pipelines.length > 0
      ? pipelines.slice(0, MAX_PIPELINE_OPTIONS).map((p) => ({ value: p.id, label: p.name }))
      : [{ value: EMPTY_PIPELINE_VALUE, label: '暂无可用流水线', disabled: true }]
  const effectiveTriggerPipelineValue =
    pipelines.length > 0 && triggerPipelineOptions.some((o) => o.value === triggerPipelineId)
      ? triggerPipelineId
      : triggerPipelineOptions[0].value

  const hasPendingSearch = searchDraft.trim() !== searchActive
  const hasActiveFilters = prefs.flowStatusFilter !== 'all' || Boolean(searchActive)

  return (
    <Stack gap="sm">
      <Select
        label="选择流水线"
        labelHidden
        value={selectedPipelineValue}
        options={pipelineOptions}
        disabled={pipelines.length === 0}
        onChange={selectFlowPipeline}
      />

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
        <IconButton
          icon="search"
          label="搜索流水线"
          tooltip="执行搜索"
          variant={hasPendingSearch ? 'solid' : 'ghost'}
          tone={hasPendingSearch ? 'accent' : 'neutral'}
          size="sm"
          onPress={() => applyFlowSearch()}
        />
        {searchDraft || searchActive ? (
          <IconButton
            icon="close"
            label="清除流水线搜索"
            tooltip="清除搜索"
            variant="ghost"
            size="sm"
            onPress={clearFlowSearch}
          />
        ) : null}
      </Row>

      {searchActive ? (
        <Row gap="xs" wrap align="center">
          <Button size="xs" variant="outline" icon="close" onPress={clearFlowSearch}>
            {`流水线筛选: ${searchActive}`}
          </Button>
        </Row>
      ) : null}

      {pipelinesError ? (
        <ErrorCallout
          title="加载流水线失败"
          error={pipelinesError}
          onRetry={() => void loadFlowPipelines()}
        />
      ) : null}

      <Box direction="row" background="muted" radius="md" padding="xs" gap="xs" wrap align="center">
        {STATUS_FILTERS.map((opt) => {
          const active = prefs.flowStatusFilter === opt.value
          return (
            <Button
              key={opt.value}
              size="xs"
              variant={active ? 'solid' : 'ghost'}
              tone={active ? 'accent' : 'neutral'}
              onPress={() => selectFlowStatusFilter(opt.value)}
            >
              {opt.label}
            </Button>
          )
        })}
      </Box>

      {pipelines.length > 0 ? (
        <Collapsible
          title="手动触发运行"
          open={triggerOpen}
          onChange={(open) => set(flowTriggerOpenAtom, open)}
        >
          <Stack gap="xs">
            {triggerError ? (
              <Callout tone="danger" title="触发失败" icon="error">
                {triggerError}
              </Callout>
            ) : null}
            {isAllPipelines ? (
              <Select
                label="目标流水线"
                value={effectiveTriggerPipelineValue}
                options={triggerPipelineOptions}
                disabled={triggerSubmitting}
                onChange={(val) => {
                  if (val && val !== EMPTY_PIPELINE_VALUE) {
                    set(flowTriggerPipelineIdAtom, val)
                    if (triggerError) set(flowTriggerErrorAtom, null)
                  }
                }}
              />
            ) : selectedPipelineName ? (
              <Row gap="xs" align="center" wrap>
                <Text size="xs" muted>
                  目标流水线：
                </Text>
                <Badge tone="accent">{selectedPipelineName}</Badge>
              </Row>
            ) : null}
            <Input
              label="运行分支（可选）"
              placeholder="留空则使用流水线默认分支"
              value={triggerBranch}
              disabled={triggerSubmitting}
              onChange={(val) => {
                set(flowTriggerBranchAtom, val)
                if (triggerError) set(flowTriggerErrorAtom, null)
              }}
            />
            <Input
              label="备注（可选）"
              placeholder="本次运行的说明…"
              value={triggerComment}
              disabled={triggerSubmitting}
              onChange={(val) => {
                set(flowTriggerCommentAtom, val)
                if (triggerError) set(flowTriggerErrorAtom, null)
              }}
            />
            <Textarea
              label="自定义环境变量（可选，每行 KEY=VALUE）"
              rows={2}
              placeholder="DEPLOY_ENV=staging"
              value={triggerEnvs}
              disabled={triggerSubmitting}
              onChange={(val) => set(flowTriggerEnvsAtom, val)}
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

      {runsError ? (
        <ErrorCallout
          title="加载运行记录失败"
          error={runsError}
          onRetry={() => void loadPipelineRuns()}
        />
      ) : null}

      {(pipelinesLoading || runsLoading) && runs.length > 0 ? (
        <LoadingBar label="正在更新运行记录" />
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
        >
          {searchActive ? (
            <Button size="xs" variant="outline" onPress={clearFlowSearch}>
              清除搜索
            </Button>
          ) : null}
        </EmptyState>
      ) : null}

      {!runsLoading && !runsError && pipelines.length > 0 && runs.length === 0 ? (
        <EmptyState
          icon="activity"
          title="暂无运行记录"
          description={
            hasActiveFilters
              ? '当前筛选条件下没有运行记录，可重置筛选或手动触发一次运行。'
              : '可展开上方「手动触发运行」启动一次构建。'
          }
        >
          {hasActiveFilters ? (
            <Button size="xs" variant="outline" onPress={resetFlowFilters}>
              重置筛选
            </Button>
          ) : null}
        </EmptyState>
      ) : null}

      {isAllPipelines && sampledInfo ? (
        <Text size="xs" muted>
          {`当前共 ${sampledInfo.total} 条流水线，全部视图已汇总前 ${sampledInfo.sampled} 条的近期运行记录；可搜索或选择单条流水线查看完整历史。`}
        </Text>
      ) : null}

      {runs.length > 0 ? (
        <Stack gap="xs">
          {runs.map((run) => {
            const meta = getFlowStatusMeta(run.status)
            const runPipelineName =
              run.pipelineName || pipelineNameById.get(run.pipelineId) || `流水线 ${run.pipelineId}`
            const failed = isFlowFailedStatus(run.status)
            const active = isFlowActiveStatus(run.status)
            const borderTone = failed ? 'danger' : active ? 'accent' : true
            const hasStartTime =
              typeof run.startTime === 'number' && Number.isFinite(run.startTime)

            return (
              <Box
                key={`${run.pipelineId}:${run.runId}`}
                border={borderTone}
                radius="md"
                padding="sm"
                background="card"
                gap="xs"
              >
                <Row justify="between" align="center" gap="xs">
                  <Row gap="xs" align="center" wrap>
                    <Code>{`#${run.runId}`}</Code>
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                    {run.triggerMode !== null ? (
                      <Text size="xs" muted>
                        {formatTriggerMode(run.triggerMode)}
                      </Text>
                    ) : null}
                    {run.branch ? <Code>{run.branch}</Code> : null}
                  </Row>
                  {active && !run.endTime && hasStartTime ? (
                    <Text size="xs" muted>
                      <RelativeTime at={run.startTime!} format="duration" muted />
                    </Text>
                  ) : (
                    <Text size="xs" muted>
                      {formatDuration(run.startTime, run.endTime)}
                    </Text>
                  )}
                </Row>

                <Row align="start">
                  <Link
                    onPress={() =>
                      void openPipelineRunDetail(run.pipelineId, run.runId, runPipelineName)
                    }
                  >
                    {`${runPipelineName} #${run.runId}`}
                  </Link>
                </Row>

                {run.creator || hasStartTime ? (
                  <Row justify="between" align="center" gap="xs">
                    <Box grow>
                      {run.creator ? (
                        <Text size="xs" muted truncate>
                          {run.creator}
                        </Text>
                      ) : null}
                    </Box>
                    {hasStartTime ? (
                      <Text size="xs" muted>
                        <RelativeTime at={run.startTime!} format="short" muted />
                      </Text>
                    ) : null}
                  </Row>
                ) : null}
              </Box>
            )
          })}
        </Stack>
      ) : null}

      {runs.length > 0 || pagination.page > 1 ? (
        <PaginationBar
          pagination={pagination}
          loading={runsLoading}
          unit="次"
          onPageChange={goToFlowRunsPage}
        />
      ) : null}
    </Stack>
  )
}
