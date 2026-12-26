import {
  Badge,
  Box,
  Button,
  Callout,
  Code,
  EmptyState,
  Heading,
  IconButton,
  Link,
  read,
  RelativeTime,
  Row,
  set,
  Skeleton,
  Stack,
  Text
} from 'orca'
import { getCrStatusMeta, navigateToChangeRequest } from '../codeup-state'
import {
  completeWorkitemFromFocus,
  dismissFocusItem,
  exportBoardSnapshot,
  focusAuthoredPrsAtom,
  focusBusyItemIdAtom,
  focusDismissedAtom,
  focusErrorAtom,
  focusFailedRunsAtom,
  focusLoadedOnceAtom,
  focusLoadingAtom,
  focusReviewPrsAtom,
  focusShowCompletedAtom,
  focusWorkitemsAtom,
  loadFocusInbox,
  openToolView,
  pruneStaleFocusRecords,
  removeTrackedWorkspaceFromFocus,
  restoreDismissedFocusItems
} from '../focus-state'
import { getFlowStatusMeta, openPipelineRunDetail } from '../flow-state'
import {
  focusOrcaTerminal,
  getStatusTone,
  openCreateWorkitem,
  openDetail,
  openLinkedWorkspace,
  orcaAgentsByWorkspaceAtom,
  orcaWorkspacesAtom,
  setActiveModule,
  workspaceLinksAtom
} from '../panel-state'
import { getAgentStateMeta, getPrefs } from '../state/core'
import { isTerminalWorkitemStatus } from '../task-actions'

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
  const allWorkspaces = read(orcaWorkspacesAtom)
  const dismissedList = read(focusDismissedAtom)
  const showCompleted = read(focusShowCompletedAtom)
  const busyId = read(focusBusyItemIdAtom)
  const prefs = getPrefs()

  const dismissedSet = new Set(Array.isArray(dismissedList) ? dismissedList : [])
  const aliveWsIds = new Set(allWorkspaces.map((w) => w.id))
  const hasWsSnapshot = allWorkspaces.length > 0

  const conflictPrs = authoredPrs.filter(
    (pr) =>
      (pr.conflictCheckStatus === 'HAS_CONFLICT' || pr.unResolvedCommentCount > 0) &&
      !dismissedSet.has(`pr:${pr.projectId}:${pr.localId}`)
  )
  const visibleFailedRuns = failedRuns.filter(
    (run) => !dismissedSet.has(`ci:${run.pipelineId}:${run.runId}`)
  )
  const visibleReviewPrs = reviewPrs.filter(
    (pr) => !dismissedSet.has(`rev:${pr.projectId}:${pr.localId}`)
  )

  const blockedAgents: {
    workspaceId: string
    serial: string
    terminalId: string | null
    state: 'working' | 'blocked' | 'waiting' | 'done'
    title: string | null
  }[] = []
  const trackedItems: {
    workitemId: string
    serial: string
    subject: string
    workspaceId: string
    wsName: string
    missingWorkspace: boolean
    agentState: 'working' | 'blocked' | 'waiting' | 'done' | null
    terminalId: string | null
  }[] = []

  for (const [wiId, links] of Object.entries(wsLinks)) {
    const primary = links[0]
    if (!primary) continue
    const agents = agentsMap[primary.workspaceId] ?? []
    const topAgent = agents[0] ?? null
    const serial = primary.workitemSerial ?? wiId
    const missingWorkspace = hasWsSnapshot && !aliveWsIds.has(primary.workspaceId)
    trackedItems.push({
      workitemId: wiId,
      serial,
      subject: primary.workitemSubject ?? primary.name,
      workspaceId: primary.workspaceId,
      wsName: primary.name,
      missingWorkspace,
      agentState: topAgent?.state ?? null,
      terminalId: topAgent?.terminalId ?? null
    })
    if (
      topAgent &&
      (topAgent.state === 'blocked' || topAgent.state === 'waiting') &&
      !dismissedSet.has(`agent:${primary.workspaceId}`)
    ) {
      blockedAgents.push({
        workspaceId: primary.workspaceId,
        serial,
        terminalId: topAgent.terminalId,
        state: topAgent.state,
        title: topAgent.title
      })
    }
  }

  const nonDismissedWorkitems = workitems.filter((wi) => !dismissedSet.has(`wi:${wi.id}`))
  const activeWorkitems = nonDismissedWorkitems.filter(
    (wi) => !isTerminalWorkitemStatus(wi.statusName)
  )
  const completedWorkitems = nonDismissedWorkitems.filter((wi) =>
    isTerminalWorkitemStatus(wi.statusName)
  )
  const visibleWorkitems = showCompleted ? nonDismissedWorkitems : activeWorkitems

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
            icon="delete"
            tooltip="清理已失效工作区、已完成工作项与超过 7 天的失败 CI"
            onPress={() => void pruneStaleFocusRecords()}
          >
            清理过时
          </Button>
          <Button
            size="xs"
            variant="outline"
            icon="blocks"
            tooltip="导出当前数据为宽屏看板文件（.yunxiao-board.json）"
            onPress={() => void exportBoardSnapshot()}
          >
            宽屏看板
          </Button>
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
          description="点击下方按钮一次性拉取待审 PR、我的工作项与最近失败流水线。"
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

      {blockedAgents.length > 0 || conflictPrs.length > 0 || visibleFailedRuns.length > 0 ? (
        <Stack gap="xs">
          <Heading level={3}>需立即处理（阻塞）</Heading>
          {blockedAgents.map((a) => (
            <Box
              key={a.workspaceId}
              border="warning"
              radius="md"
              padding="sm"
              background="card"
              gap="xs"
            >
              <Row justify="between" align="center" gap="xs">
                <Row gap="xs" align="center" wrap>
                  <Badge tone="warning">Agent 等待确认</Badge>
                  <Code>{a.serial}</Code>
                </Row>
                <Row gap="xs" align="center">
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
                  <IconButton
                    icon="close"
                    label="忽略此阻塞提醒"
                    tooltip="忽略"
                    size="xs"
                    variant="ghost"
                    onPress={() => dismissFocusItem(`agent:${a.workspaceId}`)}
                  />
                </Row>
              </Row>
              {a.title ? (
                <Text size="xs" muted truncate>
                  {a.title}
                </Text>
              ) : null}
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
                  {pr.conflictCheckStatus === 'HAS_CONFLICT' ? (
                    <Badge tone="danger">有冲突</Badge>
                  ) : null}
                  {pr.unResolvedCommentCount > 0 ? (
                    <Badge tone="warning">{`${pr.unResolvedCommentCount} 未解决评论`}</Badge>
                  ) : null}
                </Row>
                <Row gap="xs" align="center">
                  <Button
                    size="xs"
                    variant="outline"
                    onPress={() => navigateToChangeRequest(pr.projectId, pr.localId)}
                  >
                    查看 PR
                  </Button>
                  <IconButton
                    icon="close"
                    label="忽略此 PR 提醒"
                    tooltip="忽略"
                    size="xs"
                    variant="ghost"
                    onPress={() => dismissFocusItem(`pr:${pr.projectId}:${pr.localId}`)}
                  />
                </Row>
              </Row>
              <Text size="xs" truncate>
                {pr.title}
              </Text>
            </Box>
          ))}
          {visibleFailedRuns.map((run) => {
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
                    {run.startTime ? (
                      <RelativeTime at={run.startTime} format="short" muted />
                    ) : null}
                  </Row>
                  <Row gap="xs" align="center">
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
                    <IconButton
                      icon="close"
                      label="删除此失败记录"
                      tooltip="删除/忽略"
                      size="xs"
                      variant="ghost"
                      onPress={() => dismissFocusItem(`ci:${run.pipelineId}:${run.runId}`)}
                    />
                  </Row>
                </Row>
                <Text size="xs" truncate>
                  {name}
                </Text>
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
            const isBusy = busyId === t.workitemId
            return (
              <Box
                key={t.workitemId}
                border={t.missingWorkspace ? 'danger' : true}
                radius="md"
                padding="sm"
                background="card"
                gap="xs"
              >
                <Row justify="between" align="center" gap="xs" wrap>
                  <Row gap="xs" align="center" wrap>
                    <Code>{t.serial}</Code>
                    {t.missingWorkspace ? (
                      <Badge tone="danger">工作区已失效</Badge>
                    ) : null}
                    {agentMeta ? <Badge tone={agentMeta.tone}>{agentMeta.label}</Badge> : null}
                  </Row>
                  <Row gap="xs" align="center" wrap>
                    <Button
                      size="xs"
                      variant="outline"
                      tone="success"
                      icon="check"
                      disabled={isBusy}
                      onPress={() =>
                        void completeWorkitemFromFocus(t.workitemId, {
                          workspaceId: t.workspaceId
                        })
                      }
                    >
                      标记完成
                    </Button>
                    {!t.missingWorkspace && t.terminalId ? (
                      <Button
                        size="xs"
                        variant="ghost"
                        icon="terminal"
                        onPress={() => void focusOrcaTerminal(t.terminalId!)}
                      >
                        聚焦终端
                      </Button>
                    ) : null}
                    {!t.missingWorkspace ? (
                      <Button
                        size="xs"
                        variant="outline"
                        onPress={() => void openLinkedWorkspace(t.workspaceId)}
                      >
                        打开工作区
                      </Button>
                    ) : null}
                    <IconButton
                      icon="delete"
                      label="删除历史关联记录"
                      tooltip="移除关联"
                      size="xs"
                      variant="ghost"
                      tone="danger"
                      disabled={isBusy}
                      onPress={() =>
                        void removeTrackedWorkspaceFromFocus(t.workitemId, t.workspaceId)
                      }
                    />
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

      {visibleReviewPrs.length > 0 ? (
        <Stack gap="xs">
          <Heading level={3}>{`待我评审的 PR（${visibleReviewPrs.length}）`}</Heading>
          {visibleReviewPrs.map((pr) => {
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
                  <Row gap="xs" align="center">
                    <Button
                      size="xs"
                      variant="outline"
                      onPress={() => navigateToChangeRequest(pr.projectId, pr.localId)}
                    >
                      去评审
                    </Button>
                    <IconButton
                      icon="close"
                      label="忽略此 PR"
                      tooltip="忽略"
                      size="xs"
                      variant="ghost"
                      onPress={() => dismissFocusItem(`rev:${pr.projectId}:${pr.localId}`)}
                    />
                  </Row>
                </Row>
                <Text size="xs" truncate>
                  {pr.title}
                </Text>
              </Box>
            )
          })}
        </Stack>
      ) : null}

      {visibleWorkitems.length > 0 || completedWorkitems.length > 0 ? (
        <Stack gap="xs">
          <Row justify="between" align="center" gap="xs">
            <Heading level={3}>{`分配给我的工作项（${activeWorkitems.length}）`}</Heading>
            {completedWorkitems.length > 0 ? (
              <Button
                size="xs"
                variant="ghost"
                onPress={() => set(focusShowCompletedAtom, !showCompleted)}
              >
                {showCompleted
                  ? '隐藏已完成'
                  : `显示已完成 (${completedWorkitems.length})`}
              </Button>
            ) : null}
          </Row>
          {visibleWorkitems.slice(0, 8).map((wi) => {
            const isDone = isTerminalWorkitemStatus(wi.statusName)
            const isBusy = busyId === wi.id
            return (
              <Box key={wi.id} border radius="md" padding="sm" background="card" gap="xs">
                <Row justify="between" align="center" gap="xs" wrap>
                  <Row gap="xs" align="center" wrap>
                    <Code>{wi.serialNumber}</Code>
                    <Badge tone={getStatusTone(wi.statusName)}>{wi.statusName}</Badge>
                  </Row>
                  <Row gap="xs" align="center">
                    {!isDone ? (
                      <Button
                        size="xs"
                        variant="outline"
                        tone="success"
                        icon="check"
                        disabled={isBusy}
                        onPress={() =>
                          void completeWorkitemFromFocus(wi.id, {
                            projectId: wi.spaceId ?? prefs.projectId
                          })
                        }
                      >
                        完成
                      </Button>
                    ) : null}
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
                    <IconButton
                      icon="close"
                      label="删除此条目"
                      tooltip="忽略"
                      size="xs"
                      variant="ghost"
                      onPress={() => dismissFocusItem(`wi:${wi.id}`)}
                    />
                  </Row>
                </Row>
                <Text size="xs" truncate>
                  {wi.subject}
                </Text>
              </Box>
            )
          })}
        </Stack>
      ) : null}

      {dismissedSet.size > 0 ? (
        <Row justify="between" align="center" gap="xs">
          <Text size="xs" muted>
            {`已忽略 ${dismissedSet.size} 条历史记录`}
          </Text>
          <Button size="xs" variant="ghost" onPress={restoreDismissedFocusItems}>
            恢复全部
          </Button>
        </Row>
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
          icon="package"
          onPress={() => openToolView('devops')}
        >
          DevOps 扩展 (测试/应用/制品)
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
