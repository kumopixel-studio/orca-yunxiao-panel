// Orca declarative components panel entry for Yunxiao (Alibaba Cloud DevOps).
import {
  Box,
  Button,
  Callout,
  Heading,
  IconButton,
  on,
  plugin,
  read,
  Row,
  set,
  Skeleton,
  Stack,
  Tab,
  Tabs,
  Text,
  type PanelContext,
  type ReadonlyAtom
} from 'orca'
import {
  activeCrKeyAtom,
  clearCodeupState,
  codeupFocusedBranchAtom,
  codeupListLoadingAtom,
  createCrOpenAtom,
  ensureCodeupLoaded,
  openCreateChangeRequest,
  openCreatePrForCurrentBranch,
  refreshCodeup,
  resetCodeupLifecycle,
  scheduleCodeupRepoRematch
} from './codeup-state'
import { AutomationsView } from './components/AutomationsView'
import { BatchDispatchView } from './components/BatchDispatchView'
import { ChangeRequestDetailView } from './components/ChangeRequestDetailView'
import { CodeupView } from './components/CodeupView'
import { ConnectView } from './components/ConnectView'
import { CreateChangeRequestView } from './components/CreateChangeRequestView'
import { CreateWorkitemView } from './components/CreateWorkitemView'
import { DevOpsView } from './components/DevOpsView'
import { DiagnosticsView } from './components/DiagnosticsView'
import { FilterToolbar } from './components/FilterToolbar'
import { FlowView } from './components/FlowView'
import { FocusView } from './components/FocusView'
import { PipelineRunDetailView } from './components/PipelineRunDetailView'
import { ProfilesView } from './components/ProfilesView'
import { ReportView } from './components/ReportView'
import { ConfirmBar, FeedbackBanner } from './components/shared'
import { WorkItemDetailView } from './components/WorkItemDetailView'
import { WorkItemListView } from './components/WorkItemListView'
import { WorkspaceComposerView } from './components/WorkspaceComposerView'
import { WorkspaceContextBar } from './components/WorkspaceContextBar'
import { focusLoadingAtom, loadFocusInbox, openToolView } from './focus-state'
import {
  activeRunKeyAtom,
  clearFlowState,
  ensureFlowLoaded,
  flowFocusedBranchAtom,
  flowPipelinesAtom,
  flowPipelinesLoadingAtom,
  flowRunsLoadingAtom,
  flowTriggerOpenAtom,
  refreshFlow,
  resetFlowLifecycle,
  setFlowPanelVisible
} from './flow-state'
import {
  accountMenuOpenAtom,
  activeToolViewAtom,
  activeWorkitemIdAtom,
  bootingAtom,
  bootstrap,
  clearAllDetailKeys,
  clearDetailBackStack,
  configuredAtom,
  confirmDisconnectAtom,
  createFormOpenAtom,
  currentUserAtom,
  disconnect,
  disposeRuntimeLifecycle,
  getActiveModule,
  handleAgentStatusEvent,
  handleWorkspaceChangedEvent,
  listLoadingAtom,
  needsReauthAtom,
  normalizePrefs,
  offlineBannerAtom,
  openCreateWorkitem,
  openDetail,
  openReauth,
  orgIdInputAtom,
  prefsAtom,
  refreshList,
  refreshOrcaState,
  resetRuntimeLifecycle,
  setActiveModule,
  showFeedback,
  subscribeSettingsChanges,
  workspaceComposerTargetAtom,
  workspaceLinksAtom
} from './panel-state'
import { MODULE_LABELS, type PanelModule } from './protocol'

let panelVisibleAtom: ReadonlyAtom<boolean> | null = null

function switchModule(mod: PanelModule): void {
  clearAllDetailKeys()
  clearDetailBackStack()
  set(createFormOpenAtom, false)
  set(createCrOpenAtom, false)
  set(workspaceComposerTargetAtom, null)
  setActiveModule(mod)
  if (mod === 'focus') {
    void loadFocusInbox()
  } else if (mod === 'pr') {
    void ensureCodeupLoaded()
  } else if (mod === 'pipelines') {
    void ensureFlowLoaded()
  }
}

async function handleDisconnect(): Promise<void> {
  clearCodeupState()
  clearFlowState()
  await disconnect()
}

export function setup(ctx: PanelContext): () => void {
  resetRuntimeLifecycle()
  resetCodeupLifecycle()
  resetFlowLifecycle()
  panelVisibleAtom = ctx.visible
  setFlowPanelVisible(read(ctx.visible))
  subscribeSettingsChanges(ctx)

  ctx.subscriptions.push(
    on('workspace.changed', ({ context }) => {
      if (ctx.signal.aborted) return
      handleWorkspaceChangedEvent(context)
      const branch = context?.branch?.trim() || null
      if (branch) {
        set(codeupFocusedBranchAtom, branch)
        set(flowFocusedBranchAtom, branch)
      }
      scheduleCodeupRepoRematch()
    }),
    on('workspace.created', () => {
      if (!ctx.signal.aborted && read(configuredAtom)) void refreshOrcaState()
    }),
    on('workspace.removed', () => {
      if (!ctx.signal.aborted && read(configuredAtom)) void refreshOrcaState()
    }),
    on('agent.status.changed', (payload) => {
      if (ctx.signal.aborted) return
      handleAgentStatusEvent(payload)
    }),
    plugin.on('yunxiao.command', ({ commandId }) => {
      if (ctx.signal.aborted || !read(configuredAtom)) return
      if (commandId === 'yunxiao.showStatusSummary') {
        switchModule('focus')
      } else if (commandId === 'yunxiao.generateReport') {
        openToolView('report')
      } else if (commandId === 'yunxiao.createPrFromCurrentBranch') {
        const branch = read(codeupFocusedBranchAtom)
        if (branch) openCreatePrForCurrentBranch(branch)
        else openCreateChangeRequest()
      } else if (commandId === 'yunxiao.triggerMatchedPipeline') {
        switchModule('pipelines')
        set(flowTriggerOpenAtom, true)
      } else if (commandId === 'yunxiao.openCurrentWorkitem') {
        const links = read(workspaceLinksAtom)
        const firstId = Object.keys(links)[0]
        if (firstId) {
          void openDetail(firstId)
        }
      }
    }),
    plugin.on('yunxiao.pipelineDone', ({ pipelineName, runId, status }) => {
      if (ctx.signal.aborted) return
      showFeedback(
        status.toUpperCase() === 'SUCCESS' ? 'success' : 'error',
        `流水线 ${pipelineName} #${runId} 已结束：${status}`
      )
    }),
    plugin.on('yunxiao.gitPushed', ({ serial }) => {
      if (ctx.signal.aborted) return
      showFeedback(
        'info',
        serial ? `检测到 ${serial} 代码已推送，可一键发起 PR` : '检测到代码已推送，可一键发起 PR'
      )
    }),
    plugin.on('yunxiao.workitemAutoLinked', ({ serial }) => {
      if (ctx.signal.aborted) return
      showFeedback('success', `已自动关联当前工作区至工作项 ${serial}`)
      void refreshOrcaState()
    })
  )

  void bootstrap(ctx).then(() => {
    if (ctx.signal.aborted || !read(configuredAtom)) return
    const mod = getActiveModule()
    if (mod === 'focus') void loadFocusInbox()
    else if (mod === 'pr') void ensureCodeupLoaded()
    else if (mod === 'pipelines') void ensureFlowLoaded()
  })

  return () => {
    panelVisibleAtom = null
    setFlowPanelVisible(false)
    disposeRuntimeLifecycle()
    resetCodeupLifecycle()
    resetFlowLifecycle()
  }
}

export default function Panel() {
  if (panelVisibleAtom) {
    setFlowPanelVisible(read(panelVisibleAtom))
  }

  const booting = read(bootingAtom)
  const configured = read(configuredAtom)
  const needsReauth = read(needsReauthAtom)
  const activeWorkitemId = read(activeWorkitemIdAtom)
  const activeCrKey = read(activeCrKeyAtom)
  const activeRunKey = read(activeRunKeyAtom)
  const composerTarget = read(workspaceComposerTargetAtom)
  const createFormOpen = read(createFormOpenAtom)
  const createCrOpen = read(createCrOpenAtom)
  const user = read(currentUserAtom)
  const orgId = read(orgIdInputAtom)
  const prefs = normalizePrefs(read(prefsAtom))
  const activeModule = getActiveModule()
  const listLoading = read(listLoadingAtom)
  const focusLoading = read(focusLoadingAtom)
  const codeupLoading = read(codeupListLoadingAtom)
  const flowPipelines = read(flowPipelinesAtom)
  const flowLoading = read(flowPipelinesLoadingAtom) || read(flowRunsLoadingAtom)
  const flowTriggerOpen = read(flowTriggerOpenAtom)
  const accountMenuOpen = read(accountMenuOpenAtom)
  const confirmDisconnect = read(confirmDisconnectAtom)
  const activeToolView = read(activeToolViewAtom)
  const offlineBanner = read(offlineBannerAtom)

  if (booting) {
    return (
      <Stack gap="md">
        <Skeleton shape="text" lines={1} label="正在初始化云效面板" />
        <Skeleton shape="block" label="正在读取连接状态" />
      </Stack>
    )
  }

  if (!configured || needsReauth) {
    return <ConnectView />
  }

  if (composerTarget) {
    return (
      <Stack gap="sm">
        <FeedbackBanner />
        <WorkspaceComposerView />
      </Stack>
    )
  }

  if (createFormOpen) {
    return (
      <Stack gap="sm">
        <FeedbackBanner />
        <CreateWorkitemView />
      </Stack>
    )
  }

  if (createCrOpen) {
    return (
      <Stack gap="sm">
        <FeedbackBanner />
        <CreateChangeRequestView />
      </Stack>
    )
  }

  if (activeToolView === 'diagnostics') {
    return (
      <Stack gap="sm">
        <FeedbackBanner />
        <DiagnosticsView />
      </Stack>
    )
  }
  if (activeToolView === 'report') {
    return (
      <Stack gap="sm">
        <FeedbackBanner />
        <ReportView />
      </Stack>
    )
  }
  if (activeToolView === 'automations') {
    return (
      <Stack gap="sm">
        <FeedbackBanner />
        <AutomationsView />
      </Stack>
    )
  }
  if (activeToolView === 'profiles') {
    return (
      <Stack gap="sm">
        <FeedbackBanner />
        <ProfilesView />
      </Stack>
    )
  }
  if (activeToolView === 'batch') {
    return (
      <Stack gap="sm">
        <FeedbackBanner />
        <BatchDispatchView />
      </Stack>
    )
  }
  if (activeToolView === 'devops') {
    return (
      <Stack gap="sm">
        <FeedbackBanner />
        <DevOpsView />
      </Stack>
    )
  }

  if (activeWorkitemId) {
    return (
      <Stack gap="sm">
        <FeedbackBanner />
        <WorkItemDetailView />
      </Stack>
    )
  }

  if (activeCrKey) {
    return (
      <Stack gap="sm">
        <FeedbackBanner />
        <ChangeRequestDetailView />
      </Stack>
    )
  }

  if (activeRunKey) {
    return (
      <Stack gap="sm">
        <FeedbackBanner />
        <PipelineRunDetailView />
      </Stack>
    )
  }

  const refreshBusy =
    activeModule === 'focus'
      ? focusLoading
      : activeModule === 'workitems'
        ? listLoading
        : activeModule === 'pr'
          ? codeupLoading
          : flowLoading

  const onRefresh = () => {
    if (activeModule === 'focus') void loadFocusInbox()
    else if (activeModule === 'workitems') refreshList()
    else if (activeModule === 'pr') refreshCodeup()
    else refreshFlow()
  }

  return (
    <Stack gap="sm">
      <Row justify="between" align="center" gap="xs">
        <Row gap="xs" align="center">
          <Heading level={2}>云效</Heading>
          {user ? (
            <Text size="xs" muted truncate>
              {user.name}
            </Text>
          ) : null}
        </Row>
        <Row gap="xs" align="center">
          {activeModule === 'workitems' ? (
            <Button
              size="xs"
              variant="outline"
              icon="add"
              tooltip="新建工作项"
              disabled={!prefs.projectId}
              onPress={openCreateWorkitem}
            >
              新建
            </Button>
          ) : null}
          {activeModule === 'pr' ? (
            <Button
              size="xs"
              variant="outline"
              icon="add"
              tooltip="新建合并请求"
              onPress={openCreateChangeRequest}
            >
              新建 PR
            </Button>
          ) : null}
          {activeModule === 'pipelines' ? (
            <Button
              size="xs"
              variant={flowTriggerOpen ? 'solid' : 'outline'}
              tone={flowTriggerOpen ? 'accent' : 'neutral'}
              icon="play"
              tooltip="手动触发流水线"
              disabled={flowPipelines.length === 0}
              onPress={() => set(flowTriggerOpenAtom, !flowTriggerOpen)}
            >
              触发
            </Button>
          ) : null}
          <IconButton
            icon="refresh"
            label="刷新列表"
            tooltip="刷新当前视图"
            variant="ghost"
            size="sm"
            disabled={refreshBusy}
            onPress={onRefresh}
          />
          <IconButton
            icon="more"
            label="连接与账号"
            tooltip="查看连接信息、更换令牌或断开连接"
            variant={accountMenuOpen ? 'outline' : 'ghost'}
            size="sm"
            onPress={() => {
              const next = !accountMenuOpen
              set(accountMenuOpenAtom, next)
              set(confirmDisconnectAtom, false)
            }}
          />
        </Row>
      </Row>

      {accountMenuOpen ? (
        <Box border radius="md" padding="sm" background="muted" gap="xs">
          <Row justify="between" align="center" gap="xs">
            <Stack gap="none">
              <Text size="xs" weight="semibold">
                {user ? user.name : '已连接云效'}
              </Text>
              {orgId ? (
                <Text size="xs" muted truncate>
                  {`组织 ID：${orgId}`}
                </Text>
              ) : null}
            </Stack>
            <IconButton
              icon="close"
              label="关闭账号面板"
              variant="ghost"
              size="xs"
              onPress={() => {
                set(accountMenuOpenAtom, false)
                set(confirmDisconnectAtom, false)
              }}
            />
          </Row>
          {confirmDisconnect ? (
            <ConfirmBar
              title="确认断开云效连接？"
              description="将清除本地加密令牌，保留组织 ID 与筛选偏好。"
              confirmLabel="确认断开"
              onConfirm={() => void handleDisconnect()}
              onCancel={() => set(confirmDisconnectAtom, false)}
            />
          ) : (
            <Stack gap="xs">
              <Row gap="xs" wrap align="center">
                <Button
                  size="xs"
                  variant="outline"
                  icon="wrench"
                  onPress={() => {
                    set(accountMenuOpenAtom, false)
                    openToolView('diagnostics')
                  }}
                >
                  权限体检
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  icon="file-text"
                  onPress={() => {
                    set(accountMenuOpenAtom, false)
                    openToolView('report')
                  }}
                >
                  日报/周报
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  icon="calendar"
                  onPress={() => {
                    set(accountMenuOpenAtom, false)
                    openToolView('automations')
                  }}
                >
                  定时巡检
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  icon="package"
                  onPress={() => {
                    set(accountMenuOpenAtom, false)
                    openToolView('devops')
                  }}
                >
                  DevOps 服务
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  icon="settings"
                  onPress={() => {
                    set(accountMenuOpenAtom, false)
                    openToolView('profiles')
                  }}
                >
                  多组织与模板
                </Button>
              </Row>
              <Row gap="xs" wrap align="center">
                <Button size="xs" variant="outline" onPress={openReauth}>
                  更换令牌
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  tone="danger"
                  onPress={() => set(confirmDisconnectAtom, true)}
                >
                  断开连接
                </Button>
              </Row>
            </Stack>
          )}
        </Box>
      ) : null}

      <FeedbackBanner />

      {offlineBanner ? (
        <Callout tone="warning" title="离线缓存模式" icon="warning">
          {offlineBanner}
        </Callout>
      ) : null}

      <WorkspaceContextBar />

      <Tabs
        key="yunxiao-module-tabs"
        label="云效模块"
        value={activeModule}
        onChange={(value) => switchModule(value as PanelModule)}
      >
        <Tab value="focus" label={MODULE_LABELS.focus} icon="zap">
          <FocusView />
        </Tab>
        <Tab value="workitems" label={MODULE_LABELS.workitems} icon="layers">
          <Stack gap="sm">
            <FilterToolbar />
            <WorkItemListView />
          </Stack>
        </Tab>
        <Tab value="pr" label={MODULE_LABELS.pr} icon="branch">
          <CodeupView />
        </Tab>
        <Tab value="pipelines" label={MODULE_LABELS.pipelines} icon="rocket">
          <FlowView />
        </Tab>
      </Tabs>
    </Stack>
  )
}
