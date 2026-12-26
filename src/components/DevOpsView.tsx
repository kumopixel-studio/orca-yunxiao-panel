import {
  Badge,
  Box,
  Button,
  Code,
  EmptyState,
  Heading,
  Input,
  read,
  Row,
  Select,
  set,
  Skeleton,
  Stack,
  Tab,
  Tabs,
  Text
} from 'orca'
import {
  appstackAppsAtom,
  appstackDetailLoadingAtom,
  appstackEnvsAtom,
  appstackErrorAtom,
  appstackLoadingAtom,
  appstackOrdersAtom,
  appstackSearchDraftAtom,
  appstackSelectedAppAtom,
  devopsActiveTabAtom,
  launchAgentTestsForCase,
  loadAppStackApps,
  loadPackageArtifacts,
  loadPackageRepos,
  loadTestCases,
  packagesArtifactsAtom,
  packagesArtifactsLoadingAtom,
  packagesErrorAtom,
  packagesLoadingAtom,
  packagesReposAtom,
  packagesSearchDraftAtom,
  packagesSelectedRepoIdAtom,
  packagesTypeFilterAtom,
  selectAppStackApp,
  selectPackageRepo,
  testhubCasesAtom,
  testhubErrorAtom,
  testhubLoadingAtom,
  testhubRepoIdDraftAtom,
  testhubSearchDraftAtom,
  type DevOpsTab
} from '../devops-state'
import { closeToolView } from '../focus-state'
import { copyTextWithFeedback } from '../panel-state'
import { ErrorCallout, SubViewHeader } from './shared'

const PACKAGE_TYPE_OPTIONS = [
  { value: 'ALL', label: '全部类型' },
  { value: 'MAVEN', label: 'Maven' },
  { value: 'NPM', label: 'npm' },
  { value: 'DOCKER', label: 'Docker' },
  { value: 'GENERIC', label: 'Generic' }
] as const

export function DevOpsView() {
  const tab = read(devopsActiveTabAtom)

  const tcRepoId = read(testhubRepoIdDraftAtom)
  const tcSearch = read(testhubSearchDraftAtom)
  const tcList = read(testhubCasesAtom)
  const tcLoading = read(testhubLoadingAtom)
  const tcError = read(testhubErrorAtom)

  const appSearch = read(appstackSearchDraftAtom)
  const apps = read(appstackAppsAtom)
  const appsLoading = read(appstackLoadingAtom)
  const appsError = read(appstackErrorAtom)
  const selectedApp = read(appstackSelectedAppAtom)
  const envs = read(appstackEnvsAtom)
  const orders = read(appstackOrdersAtom)
  const appDetailLoading = read(appstackDetailLoadingAtom)

  const pkgType = read(packagesTypeFilterAtom)
  const pkgRepos = read(packagesReposAtom)
  const pkgLoading = read(packagesLoadingAtom)
  const pkgError = read(packagesErrorAtom)
  const selectedRepoId = read(packagesSelectedRepoIdAtom)
  const pkgSearch = read(packagesSearchDraftAtom)
  const artifacts = read(packagesArtifactsAtom)
  const artifactsLoading = read(packagesArtifactsLoadingAtom)

  return (
    <Stack gap="sm">
      <SubViewHeader backLabel="← 返回" onBack={closeToolView} />
      <Heading level={2}>DevOps 扩展服务</Heading>

      <Tabs
        key="devops-tabs"
        label="DevOps 服务"
        value={tab}
        onChange={(v) => set(devopsActiveTabAtom, v as DevOpsTab)}
      >
        <Tab value="testhub" label="测试管理">
          <Stack gap="xs">
            <Input
              label="用例库 ID（留空则浏览测试计划）"
              placeholder="可选：输入 testRepoId 查询用例"
              value={tcRepoId}
              onChange={(val) => set(testhubRepoIdDraftAtom, val)}
            />
            <Row gap="xs" align="center">
              <Box grow>
                <Input
                  label="搜索关键字"
                  labelHidden
                  type="search"
                  placeholder="按标题搜索测试计划或用例…"
                  value={tcSearch}
                  onChange={(val) => set(testhubSearchDraftAtom, val)}
                  onSubmit={() => void loadTestCases()}
                />
              </Box>
              <Button
                size="xs"
                variant="solid"
                tone="accent"
                icon="search"
                disabled={tcLoading}
                onPress={() => void loadTestCases()}
              >
                查询
              </Button>
            </Row>

            {tcError ? (
              <ErrorCallout
                title="TestHub 查询受限"
                error={tcError}
                onRetry={() => void loadTestCases()}
              />
            ) : null}

            {tcLoading ? <Skeleton shape="block" label="正在加载测试数据" /> : null}

            {!tcLoading && !tcError && tcList.length === 0 ? (
              <EmptyState
                icon="bug"
                title="点击查询 TestHub 测试数据"
                description="支持按用例库 ID 搜索用例，或留空浏览组织测试计划。"
              />
            ) : null}

            {tcList.map((tc) => (
              <Box key={tc.id} border radius="md" padding="sm" background="card" gap="xs">
                <Row justify="between" align="center" gap="xs" wrap>
                  <Row gap="xs" align="center" wrap>
                    <Code>{tc.serialNumber}</Code>
                    {tc.priority ? <Badge tone="warning">{tc.priority}</Badge> : null}
                    {tc.status ? <Badge tone="neutral">{tc.status}</Badge> : null}
                  </Row>
                  <Button
                    size="xs"
                    variant="outline"
                    icon="bot"
                    onPress={() => launchAgentTestsForCase(tc)}
                  >
                    生成自动化测试
                  </Button>
                </Row>
                <Text size="xs">{tc.subject}</Text>
              </Box>
            ))}
          </Stack>
        </Tab>

        <Tab value="appstack" label="应用交付">
          <Stack gap="xs">
            <Row gap="xs" align="center">
              <Box grow>
                <Input
                  label="应用名称"
                  labelHidden
                  type="search"
                  placeholder="搜索 AppStack 应用…"
                  value={appSearch}
                  onChange={(val) => set(appstackSearchDraftAtom, val)}
                  onSubmit={() => void loadAppStackApps()}
                />
              </Box>
              <Button
                size="xs"
                variant="solid"
                tone="accent"
                icon="search"
                disabled={appsLoading}
                onPress={() => void loadAppStackApps()}
              >
                加载应用
              </Button>
            </Row>

            {appsError ? (
              <ErrorCallout
                title="AppStack 查询受限"
                error={appsError}
                onRetry={() => void loadAppStackApps()}
              />
            ) : null}

            {appsLoading ? <Skeleton shape="block" label="正在加载应用列表" /> : null}

            {!appsLoading && !appsError && apps.length === 0 ? (
              <EmptyState
                icon="cloud"
                title="暂无应用数据"
                description="点击「加载应用」查看应用环境与发布单状态。"
              />
            ) : null}

            {apps.map((app) => (
              <Box
                key={app.name}
                border={selectedApp === app.name ? 'accent' : true}
                radius="md"
                padding="sm"
                background="card"
                gap="xs"
              >
                <Row justify="between" align="center" gap="xs">
                  <Text size="xs" weight="semibold">
                    {app.name}
                  </Text>
                  <Button
                    size="xs"
                    variant="outline"
                    onPress={() => void selectAppStackApp(app.name)}
                  >
                    查看环境/发布单
                  </Button>
                </Row>
                {app.description ? (
                  <Text size="xs" muted truncate>
                    {app.description}
                  </Text>
                ) : null}
              </Box>
            ))}

            {selectedApp ? (
              <Box border="accent" radius="md" padding="sm" background="muted" gap="xs">
                <Text size="xs" weight="semibold">{`应用详情：${selectedApp}`}</Text>
                {appDetailLoading ? <Skeleton shape="text" lines={2} label="正在加载环境与发布单" /> : null}
                {!appDetailLoading ? (
                  <Stack gap="xs">
                    <Text size="xs" muted>{`环境（${envs.length}）`}</Text>
                    <Row gap="xs" wrap>
                      {envs.map((e) => (
                        <Badge key={e.name} tone="accent">
                          {e.alias ? `${e.alias} (${e.name})` : e.name}
                        </Badge>
                      ))}
                    </Row>
                    <Text size="xs" muted>{`近期发布单（${orders.length}）`}</Text>
                    {orders.slice(0, 6).map((ord) => (
                      <Row key={ord.id} justify="between" align="center" gap="xs">
                        <Text size="xs" truncate>
                          {`${ord.name}${ord.envName ? ` · ${ord.envName}` : ''}`}
                        </Text>
                        <Badge tone={/SUCCESS|FINISH/i.test(ord.status) ? 'success' : /FAIL|ERROR/i.test(ord.status) ? 'danger' : 'neutral'}>
                          {ord.status}
                        </Badge>
                      </Row>
                    ))}
                  </Stack>
                ) : null}
              </Box>
            ) : null}
          </Stack>
        </Tab>

        <Tab value="packages" label="制品仓库">
          <Stack gap="xs">
            <Row gap="xs" align="center">
              <Box grow>
                <Select
                  label="仓库类型"
                  labelHidden
                  value={pkgType}
                  options={PACKAGE_TYPE_OPTIONS}
                  onChange={(val) => set(packagesTypeFilterAtom, val)}
                />
              </Box>
              <Button
                size="xs"
                variant="solid"
                tone="accent"
                icon="refresh"
                disabled={pkgLoading}
                onPress={() => void loadPackageRepos()}
              >
                加载仓库
              </Button>
            </Row>

            {pkgError ? (
              <ErrorCallout
                title="Packages 查询受限"
                error={pkgError}
                onRetry={() => void loadPackageRepos()}
              />
            ) : null}

            {pkgLoading ? <Skeleton shape="block" label="正在加载制品仓库" /> : null}

            {!pkgLoading && !pkgError && pkgRepos.length === 0 ? (
              <EmptyState
                icon="package"
                title="暂无制品仓库"
                description="选择仓库类型后点击「加载仓库」检索制品与最新版本号。"
              />
            ) : null}

            {pkgRepos.map((repo) => (
              <Box
                key={repo.id}
                border={selectedRepoId === repo.id ? 'accent' : true}
                radius="md"
                padding="sm"
                background="card"
                gap="xs"
              >
                <Row justify="between" align="center" gap="xs">
                  <Row gap="xs" align="center" wrap>
                    <Badge tone="neutral">{repo.type}</Badge>
                    <Text size="xs" weight="semibold">
                      {repo.name}
                    </Text>
                  </Row>
                  <Button
                    size="xs"
                    variant="outline"
                    onPress={() => void selectPackageRepo(repo.id)}
                  >
                    查看制品
                  </Button>
                </Row>
              </Box>
            ))}

            {selectedRepoId ? (
              <Box border="accent" radius="md" padding="sm" background="muted" gap="xs">
                <Row gap="xs" align="center">
                  <Box grow>
                    <Input
                      label="搜索制品"
                      labelHidden
                      type="search"
                      placeholder="按模块名搜索…"
                      value={pkgSearch}
                      onChange={(val) => set(packagesSearchDraftAtom, val)}
                      onSubmit={() => void loadPackageArtifacts()}
                    />
                  </Box>
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={artifactsLoading}
                    onPress={() => void loadPackageArtifacts()}
                  >
                    筛选
                  </Button>
                </Row>
                {artifactsLoading ? <Skeleton shape="text" lines={2} label="正在加载制品" /> : null}
                {artifacts.map((art) => {
                  const coord = `${art.organization ? `${art.organization}:` : ''}${art.module}${art.latestVersion ? `:${art.latestVersion}` : ''}`
                  return (
                    <Row key={art.id} justify="between" align="center" gap="xs">
                      <Stack gap="none">
                        <Text size="xs" weight="medium">
                          {art.module}
                        </Text>
                        <Code>{coord}</Code>
                      </Stack>
                      <Button
                        size="xs"
                        variant="ghost"
                        icon="copy"
                        onPress={() => void copyTextWithFeedback(coord, '制品坐标')}
                      >
                        复制坐标
                      </Button>
                    </Row>
                  )
                })}
              </Box>
            ) : null}
          </Stack>
        </Tab>
      </Tabs>
    </Stack>
  )
}
