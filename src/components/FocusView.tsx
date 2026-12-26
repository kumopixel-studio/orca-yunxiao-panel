import {
  Badge,
  Box,
  Button,
  Callout,
  Code,
  EmptyState,
  Heading,
  Link,
  read,
  Row,
  Skeleton,
  Stack,
  Text
} from 'orca'
import {
  getCrStatusMeta,
  navigateToChangeRequest
} from '../codeup-state'
import {
  focusAuthoredPrsAtom,
  focusErrorAtom,
  focusFailedRunsAtom,
  focusLoadedOnceAtom,
  focusLoadingAtom,
  focusReviewPrsAtom,
  focusWorkitemsAtom,
  loadFocusInbox,
  openToolView
} from '../focus-state'
import {
  getFlowStatusMeta,
  openPipelineRunDetail
} from '../flow-state'
import {
  focusOrcaTerminal,
  getStatusTone,
  openCreateWorkitem,
  openDetail,
  openLinkedWorkspace,
  orcaAgentsByWorkspaceAtom,
  setActiveModule,
  workspaceLinksAtom
} from '../panel-state'
import { getAgentStateMeta } from '../state/core'

export function FocusView() {
  const loading = read(focusLoadingAtom)
  const loadedOnce = read(focusLoadedOnceAtom)
  const error = read(focusErrorAtom)
  const reviewPrs = read(focusReviewPrsAtom)
  const authoredPrs = read(focusAuthoredPrsAtom)
  const workitems = read(focusWorkitemsAtom)
  const failedRuns = read(focusFailedRunsAtom)
  const wsLinks = read(workspaceLinksAtom)
  const agentsMap = read(orcaAgentsByWorkspaceAtom)

  const conflictPrs = authoredPrs.filter(
    (pr) => pr.conflictCheckStatus === 'HAS_CONFLICT' || pr.unResolvedCommentCount > 0
  )

  const blockedAgents: { workspaceId: string; serial: string; terminalId: string | null; state: 'working' | 'blocked' | 'waiting' | 'done'; title: string | null }[] = []
  const trackedItems: { workitemId: string; serial: string; subject: string; workspaceId: string; wsName: string; agentState: 'working' | 'blocked' | 'waiting' | 'done' | null; terminalId: string | null }[] = []

  for (const [wiId, links] of Object.entries(wsLinks)) {
    const primary = links[0]
    if (!primary) continue
    const agents = agentsMap[primary.workspaceId] ?? []
    const topAgent = agents[0] ?? null
    const serial = primary.workitemSerial ?? wiId
    trackedItems.push({
      workitemId: wiId,
      serial,
      subject: primary.workitemSubject ?? primary.name,
      workspaceId: primary.workspaceId,
      wsName: primary.name,
      agentState: topAgent?.state ?? null,
      terminalId: topAgent?.terminalId ?? null
    })
    if (topAgent && (topAgent.state === 'blocked' || topAgent.state === 'waiting')) {
      blockedAgents.push({
        workspaceId: primary.workspaceId,
        serial,
        terminalId: topAgent.terminalId,
        state: topAgent.state,
        title: topAgent.title
      })
    }
  }

  return (
    <Stack gap="sm">
      <Row justify="between" align="center" gap="xs" wrap>
        <Text size="xs" weight="semibold">
          今日聚焦 · 研发收件箱
        </Text>
        <Row gap="xs" align="center" wrap>
          <Button
            size="xs"
            variant="outline"
            icon="file-text"
            onPress={() => openToolView('report')}
          >
            日报/周报
          </Button>
          <Button
            size="xs"
            variant="outline"
            icon="wrench"
            onPress={() => openToolView('diagnostics')}
          >
            体检
          </Button>
          <Button
            size="xs"
            variant="ghost"
            icon="refresh"
            disabled={loading}
            onPress={() => void loadFocusInbox()}
          >
            刷新汇总
          </Button>
        </Row>
      </Row>

      {error ? (
        <Callout tone="warning" title="部分模块加载受限" icon="warning">
          {error}
        </Callout>
      ) : null}

      {loading && !loadedOnce ? (
        <Stack gap="sm">
          <Skeleton shape="block" label="正在聚合跨模块事项" />
          <Skeleton shape="block" label="正在聚合跨模块事项" />
        </Stack>
      ) : null}

      {!loadedOnce && !loading ? (
        <EmptyState
          icon="zap"
          title="聚合待办、阻塞与并行任务"
          description="点击下方按钮一次性拉取待审 PR、我的工作项与失败流水线。"
        >
          <Button
            size="sm"
            variant="solid"
            tone="accent"
            icon="refresh"
            onPress={() => void loadFocusInbox()}
          >
            加载今日聚焦
          </Button>
        </EmptyState>
      ) : null}

      {blockedAgents.length > 0 || conflictPrs.length > 0 || failedRuns.length > 0 ? (
        <Stack gap="xs">
          <Heading level={3}>需立即处理（阻塞）</Heading>
          {blockedAgents.map((a) => (
            <Box key={a.workspaceId} border="warning" radius="md" padding="sm" background="card" gap="xs">
              <Row justify="between" align="center" gap="xs">
                <Row gap="xs" align="center" wrap>
                  <Badge tone="warning">Agent 等待确认</Badge>
                  <Code>{a.serial}</Code>
                </Row>
                <Button
                  size="xs"
                  variant="outline"
                  icon="terminal"
                  onPress={() =>
                    a.terminalId
                      ? void focusOrcaTerminal(a.terminalId)
                      : void openLinkedWorkspace(a.workspaceId)
                  }
                >
                  去处理
                </Button>
              </Row>
              {a.title ? <Text size="xs" muted truncate>{a.title}</Text> : null}
            </Box>
          ))}
          {conflictPrs.map((pr) => (
            <Box
              key={`blk-${pr.projectId}:${pr.localId}`}
              border="danger"
              radius="md"
              padding="sm"
              background="card"
              gap="xs"
            >
              <Row justify="between" align="center" gap="xs">
                <Row gap="xs" align="center" wrap>
                  <Code>{`PR #${pr.localId}`}</Code>
                  {pr.conflictCheckStatus === 'HAS_CONFLICT' ? <Badge tone="danger">有冲突</Badge> : null}
                  {pr.unResolvedCommentCount > 0 ? (
                    <Badge tone="warning">{`${pr.unResolvedCommentCount} 未解决评论`}</Badge>
                  ) : null}
                </Row>
                <Button
                  size="xs"
                  variant="outline"
                  onPress={() => navigateToChangeRequest(pr.projectId, pr.localId)}
                >
                  查看 PR
                </Button>
              </Row>
              <Text size="xs" truncate>{pr.title}</Text>
            </Box>
          ))}
          {failedRuns.map((run) => {
            const meta = getFlowStatusMeta(run.status)
            const name = run.pipelineName || `流水线 ${run.pipelineId}`
            return (
              <Box
                key={`ci-${run.pipelineId}:${run.runId}`}
                border="danger"
                radius="md"
                padding="sm"
                background="card"
                gap="xs"
              >
                <Row justify="between" align="center" gap="xs">
                  <Row gap="xs" align="center" wrap>
                    <Badge tone={meta.tone}>CI 失败</Badge>
                    <Code>{`#${run.runId}`}</Code>
                  </Row>
                  <Button
                    size="xs"
                    variant="outline"
                    onPress={() => {
                      setActiveModule('pipelines')
                      void openPipelineRunDetail(run.pipelineId, run.runId, name)
                    }}
                  >
                    排查日志
                  </Button>
                </Row>
                <Text size="xs" truncate>{name}</Text>
              </Box>
            )
          })}
        </Stack>
      ) : null}

      {trackedItems.length > 0 ? (
        <Stack gap="xs">
          <Heading level={3}>{`并行推进中的工作区（${trackedItems.length}）`}</Heading>
          {trackedItems.map((t) => {
            const agentMeta = t.agentState ? getAgentStateMeta(t.agentState) : null
            return (
              <Box key={t.workitemId} border radius="md" padding="sm" background="card" gap="xs">
                <Row justify="between" align="center" gap="xs">
                  <Row gap="xs" align="center" wrap>
                    <Code>{t.serial}</Code>
                    {agentMeta ? <Badge tone={agentMeta.tone}>{agentMeta.label}</Badge> : null}
                  </Row>
                  <Row gap="xs">
                    {t.terminalId ? (
                      <Button
                        size="xs"
                        variant="ghost"
                        icon="terminal"
                        onPress={() => void focusOrcaTerminal(t.terminalId!)}
                      >
                        聚焦终端
                      </Button>
                    ) : null}
                    <Button
                      size="xs"
                      variant="outline"
                      onPress={() => void openLinkedWorkspace(t.workspaceId)}
                    >
                      打开工作区
                    </Button>
                  </Row>
                </Row>
                <Link
                  onPress={() => {
                    setActiveModule('workitems')
                    void openDetail(t.workitemId)
                  }}
                >
                  {t.subject}
                </Link>
              </Box>
            )
          })}
        </Stack>
      ) : null}

      {reviewPrs.length > 0 ? (
        <Stack gap="xs">
          <Heading level={3}>{`待我评审的 PR（${reviewPrs.length}）`}</Heading>
          {reviewPrs.map((pr) => {
            const statusMeta = getCrStatusMeta(pr.status)
            return (
              <Box
                key={`rev-${pr.projectId}:${pr.localId}`}
                border
                radius="md"
                padding="sm"
                background="card"
                gap="xs"
              >
                <Row justify="between" align="center" gap="xs">
                  <Row gap="xs" align="center" wrap>
                    <Code>{`#${pr.localId}`}</Code>
                    <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                  </Row>
                  <Button
                    size="xs"
                    variant="outline"
                    onPress={() => navigateToChangeRequest(pr.projectId, pr.localId)}
                  >
                    去评审
                  </Button>
                </Row>
                <Text size="xs" truncate>{pr.title}</Text>
              </Box>
            )
          })}
        </Stack>
      ) : null}

      {workitems.length > 0 ? (
        <Stack gap="xs">
          <Heading level={3}>{`分配给我的工作项（${workitems.length}）`}</Heading>
          {workitems.slice(0, 6).map((wi) => (
            <Box key={wi.id} border radius="md" padding="sm" background="card" gap="xs">
              <Row justify="between" align="center" gap="xs">
                <Row gap="xs" align="center" wrap>
                  <Code>{wi.serialNumber}</Code>
                  <Badge tone={getStatusTone(wi.statusName)}>{wi.statusName}</Badge>
                </Row>
                <Button
                  size="xs"
                  variant="ghost"
                  onPress={() => {
                    setActiveModule('workitems')
                    void openDetail(wi.id)
                  }}
                >
                  详情
                </Button>
              </Row>
              <Text size="xs" truncate>{wi.subject}</Text>
            </Box>
          ))}
        </Stack>
      ) : null}

      <Row gap="xs" wrap>
        <Button
          size="xs"
          variant="outline"
          icon="add"
          onPress={() => {
            setActiveModule('workitems')
            openCreateWorkitem()
          }}
        >
          快速新建缺陷/需求
        </Button>
        <Button
          size="xs"
          variant="outline"
          icon="calendar"
          onPress={() => openToolView('automations')}
        >
          定时巡检模板
        </Button>
        <Button
          size="xs"
          variant="outline"
          icon="settings"
          onPress={() => openToolView('profiles')}
        >
          多组织与模板
        </Button>
      </Row>
    </Stack>
  )
}
