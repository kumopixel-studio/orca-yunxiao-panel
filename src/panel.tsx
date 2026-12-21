// Orca declarative components panel entry for Yunxiao (Alibaba Cloud DevOps).
import {
  Button,
  Heading,
  IconButton,
  read,
  Row,
  set,
  Skeleton,
  Stack,
  Tab,
  Tabs,
  Text,
  type PanelContext
} from 'orca'
import {
  activeCrKeyAtom,
  clearCodeupState,
  codeupListLoadingAtom,
  createCrOpenAtom,
  ensureCodeupLoaded,
  openCreateChangeRequest,
  refreshCodeup,
  resetCodeupLifecycle
} from './codeup-state'
import { ChangeRequestDetailView } from './components/ChangeRequestDetailView'
import { CodeupView } from './components/CodeupView'
import { ConnectView } from './components/ConnectView'
import { CreateChangeRequestView } from './components/CreateChangeRequestView'
import { CreateWorkitemView } from './components/CreateWorkitemView'
import { FilterToolbar } from './components/FilterToolbar'
import { FlowView } from './components/FlowView'
import { PipelineRunDetailView } from './components/PipelineRunDetailView'
import { WorkItemDetailView } from './components/WorkItemDetailView'
import { WorkItemListView } from './components/WorkItemListView'
import { WorkspaceComposerView } from './components/WorkspaceComposerView'
import {
  activeRunKeyAtom,
  clearFlowState,
  ensureFlowLoaded,
  flowPipelinesLoadingAtom,
  flowRunsLoadingAtom,
  refreshFlow,
  resetFlowLifecycle
} from './flow-state'
import {
  activeWorkitemIdAtom,
  bootingAtom,
  bootstrap,
  configuredAtom,
  createFormOpenAtom,
  currentUserAtom,
  disconnect,
  disposeRuntimeLifecycle,
  listLoadingAtom,
  needsReauthAtom,
  normalizePrefs,
  openCreateWorkitem,
  prefsAtom,
  refreshList,
  resetRuntimeLifecycle,
  selectCategory,
  setActiveModule,
  showColumnPickerAtom,
  subscribeSettingsChanges,
  workspaceComposerTargetAtom
} from './panel-state'
import {
  CATEGORY_LABELS,
  MODULE_LABELS,
  type PanelModule,
  type WorkitemCategory
} from './protocol'

const CATEGORIES: readonly WorkitemCategory[] = ['Req', 'Task', 'Bug']
const MODULES: readonly PanelModule[] = ['workitems', 'pr', 'pipelines']

function switchModule(mod: PanelModule): void {
  setActiveModule(mod)
  if (mod === 'pr') {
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
  subscribeSettingsChanges(ctx)
  void bootstrap(ctx).then(() => {
    if (ctx.signal.aborted || !read(configuredAtom)) return
    const mod = normalizePrefs(read(prefsAtom)).activeModule
    if (mod === 'pr') void ensureCodeupLoaded()
    else if (mod === 'pipelines') void ensureFlowLoaded()
  })
  return () => {
    disposeRuntimeLifecycle()
    resetCodeupLifecycle()
    resetFlowLifecycle()
  }
}

export default function Panel() {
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
  const prefs = normalizePrefs(read(prefsAtom))
  const listLoading = read(listLoadingAtom)
  const codeupLoading = read(codeupListLoadingAtom)
  const flowLoading = read(flowPipelinesLoadingAtom) || read(flowRunsLoadingAtom)
  const showColumns = read(showColumnPickerAtom)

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
    return <WorkspaceComposerView />
  }

  if (createFormOpen) {
    return <CreateWorkitemView />
  }

  if (createCrOpen) {
    return <CreateChangeRequestView />
  }

  if (prefs.activeModule === 'workitems' && activeWorkitemId) {
    return <WorkItemDetailView />
  }

  if (prefs.activeModule === 'pr' && activeCrKey) {
    return <ChangeRequestDetailView />
  }

  if (prefs.activeModule === 'pipelines' && activeRunKey) {
    return <PipelineRunDetailView />
  }

  const refreshBusy =
    prefs.activeModule === 'workitems'
      ? listLoading
      : prefs.activeModule === 'pr'
        ? codeupLoading
        : flowLoading

  const onRefresh = () => {
    if (prefs.activeModule === 'workitems') refreshList()
    else if (prefs.activeModule === 'pr') refreshCodeup()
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
          {prefs.activeModule === 'workitems' ? (
            <Button
              size="xs"
              variant="outline"
              icon="add"
              disabled={!prefs.projectId}
              onPress={openCreateWorkitem}
            >
              新建
            </Button>
          ) : null}
          {prefs.activeModule === 'pr' ? (
            <Button
              size="xs"
              variant="outline"
              icon="add"
              onPress={openCreateChangeRequest}
            >
              新建 PR
            </Button>
          ) : null}
          <IconButton
            icon="refresh"
            label="刷新列表"
            variant="ghost"
            size="sm"
            disabled={refreshBusy}
            onPress={onRefresh}
          />
          {prefs.activeModule === 'workitems' ? (
            <IconButton
              icon="settings"
              label="列显示设置"
              variant={showColumns ? 'outline' : 'ghost'}
              size="sm"
              onPress={() => set(showColumnPickerAtom, !showColumns)}
            />
          ) : null}
          <Button size="xs" variant="ghost" onPress={() => void handleDisconnect()}>
            断开连接
          </Button>
        </Row>
      </Row>

      <Row gap="xs" wrap align="center">
        {MODULES.map((mod) => (
          <Button
            key={mod}
            size="xs"
            variant={prefs.activeModule === mod ? 'solid' : 'outline'}
            tone={prefs.activeModule === mod ? 'accent' : 'neutral'}
            onPress={() => switchModule(mod)}
          >
            {MODULE_LABELS[mod]}
          </Button>
        ))}
      </Row>

      {prefs.activeModule === 'workitems' ? (
        <Tabs
          label="工作项类型"
          value={prefs.category}
          onChange={(value) => selectCategory(value as WorkitemCategory)}
        >
          {CATEGORIES.map((category) => (
            <Tab key={category} value={category} label={CATEGORY_LABELS[category]}>
              {prefs.category === category ? (
                <Stack gap="sm">
                  <FilterToolbar />
                  <WorkItemListView />
                </Stack>
              ) : null}
            </Tab>
          ))}
        </Tabs>
      ) : null}

      {prefs.activeModule === 'pr' ? <CodeupView /> : null}

      {prefs.activeModule === 'pipelines' ? <FlowView /> : null}
    </Stack>
  )
}
