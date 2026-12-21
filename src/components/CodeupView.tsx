import {
  Badge,
  Box,
  Button,
  Callout,
  Code,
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
  Stack,
  Text
} from 'orca'
import {
  applyCodeupSearch,
  clearCodeupSearch,
  codeupListErrorAtom,
  codeupListLoadingAtom,
  codeupMatchedRepoIdAtom,
  codeupPaginationAtom,
  codeupPrsAtom,
  codeupRepoFilterAtom,
  codeupReposAtom,
  codeupReposErrorAtom,
  codeupReposLoadingAtom,
  codeupSearchDraftAtom,
  codeupSearchActiveAtom,
  getCrStatusMeta,
  goToCodeupPage,
  launchWorkspaceForCr,
  loadChangeRequests,
  loadCodeupRepos,
  openChangeRequestDetail,
  selectCodeupRepo,
  selectCodeupRole,
  selectCodeupState
} from '../codeup-state'
import { copyFeedbackAtom, copyTextWithFeedback, normalizePrefs, openReauth, prefsAtom } from '../panel-state'
import type { CodeupRoleFilter, CodeupStateFilter } from '../protocol'

const ALL_REPOS_VALUE = '__all__'
const MAX_REPO_OPTIONS = 498

const STATE_OPTIONS: readonly { value: CodeupStateFilter; label: string }[] = [
  { value: 'opened', label: '开启中' },
  { value: 'merged', label: '已合并' },
  { value: 'closed', label: '已关闭' },
  { value: 'all', label: '全部状态' }
]

const ROLE_OPTIONS: readonly { value: CodeupRoleFilter; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'authored', label: '我创建的' },
  { value: 'reviewing', label: '待我评审' }
]

export function CodeupView() {
  const prefs = normalizePrefs(read(prefsAtom))
  const repos = read(codeupReposAtom)
  const reposLoading = read(codeupReposLoadingAtom)
  const reposError = read(codeupReposErrorAtom)
  const matchedRepoId = read(codeupMatchedRepoIdAtom)
  const repoFilter = read(codeupRepoFilterAtom)
  const prs = read(codeupPrsAtom)
  const pagination = read(codeupPaginationAtom)
  const loading = read(codeupListLoadingAtom)
  const error = read(codeupListErrorAtom)
  const searchDraft = read(codeupSearchDraftAtom)
  const searchActive = read(codeupSearchActiveAtom)
  const feedback = read(copyFeedbackAtom)

  const trimmedRepoFilter = repoFilter.trim().toLowerCase()
  const filteredRepos = trimmedRepoFilter
    ? repos.filter(
        (r) =>
          r.name.toLowerCase().includes(trimmedRepoFilter) ||
          r.pathWithNamespace.toLowerCase().includes(trimmedRepoFilter)
      )
    : repos

  const repoOptions: { value: string; label: string }[] = [
    { value: ALL_REPOS_VALUE, label: '全部代码库' }
  ]
  for (const r of filteredRepos) {
    if (repoOptions.length > MAX_REPO_OPTIONS) break
    const matchedSuffix = r.id === matchedRepoId ? '（当前工作区）' : ''
    repoOptions.push({ value: r.id, label: `${r.nameWithNamespace}${matchedSuffix}` })
  }
  if (prefs.codeupRepoId && !repoOptions.some((o) => o.value === prefs.codeupRepoId)) {
    const sel = repos.find((r) => r.id === prefs.codeupRepoId)
    if (sel) repoOptions.push({ value: sel.id, label: sel.nameWithNamespace })
  }
  const selectedRepoValue =
    prefs.codeupRepoId && repoOptions.some((o) => o.value === prefs.codeupRepoId)
      ? prefs.codeupRepoId
      : ALL_REPOS_VALUE

  const totalText =
    typeof pagination.total === 'number'
      ? `第 ${pagination.page}${pagination.totalPages ? ` / ${pagination.totalPages}` : ''} 页 · 共 ${pagination.total} 条`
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

      {reposError ? (
        <Callout tone="warning" title="代码库列表受限" icon="warning">
          <Stack gap="xs">
            <Text size="sm">{reposError.message}</Text>
            <Row gap="xs">
              <Button size="xs" variant="outline" onPress={() => void loadCodeupRepos()}>
                重试
              </Button>
              {reposError.code === 'unauthorized' ? (
                <Button size="xs" variant="solid" tone="accent" onPress={openReauth}>
                  重新填写令牌
                </Button>
              ) : null}
            </Row>
          </Stack>
        </Callout>
      ) : null}

      {repos.length > 30 ? (
        <Input
          label="筛选代码库"
          labelHidden
          type="search"
          placeholder="筛选代码库名或路径…"
          value={repoFilter}
          onChange={(val) => set(codeupRepoFilterAtom, val)}
        />
      ) : null}

      <Row gap="xs" align="center">
        <Box grow>
          <Select
            label="代码库"
            labelHidden
            value={selectedRepoValue}
            options={repoOptions}
            disabled={reposLoading && repos.length === 0}
            onChange={selectCodeupRepo}
          />
        </Box>
        {matchedRepoId && prefs.codeupRepoId === matchedRepoId ? (
          <Badge tone="success">已匹配仓库</Badge>
        ) : null}
      </Row>

      <Row gap="xs" wrap align="center">
        {STATE_OPTIONS.map((opt) => (
          <Button
            key={opt.value}
            size="xs"
            variant={prefs.codeupState === opt.value ? 'solid' : 'outline'}
            tone={prefs.codeupState === opt.value ? 'accent' : 'neutral'}
            onPress={() => selectCodeupState(opt.value)}
          >
            {opt.label}
          </Button>
        ))}
      </Row>

      <Row gap="xs" wrap align="center">
        {ROLE_OPTIONS.map((opt) => (
          <Button
            key={opt.value}
            size="xs"
            variant={prefs.codeupRole === opt.value ? 'solid' : 'outline'}
            tone={prefs.codeupRole === opt.value ? 'accent' : 'neutral'}
            onPress={() => selectCodeupRole(opt.value)}
          >
            {opt.label}
          </Button>
        ))}
      </Row>

      <Row gap="xs" align="center">
        <Box grow>
          <Input
            label="搜索 PR 标题"
            labelHidden
            type="search"
            placeholder="按标题搜索合并请求…"
            value={searchDraft}
            onChange={(val) => set(codeupSearchDraftAtom, val)}
            onSubmit={(val) => applyCodeupSearch(val)}
          />
        </Box>
        <IconButton icon="search" label="搜索 PR" variant="outline" size="sm" onPress={() => applyCodeupSearch()} />
        {searchDraft || searchActive ? (
          <IconButton icon="close" label="清除 PR 搜索" variant="ghost" size="sm" onPress={clearCodeupSearch} />
        ) : null}
      </Row>

      {error ? (
        <Callout tone="danger" title="加载合并请求失败" icon="error">
          <Stack gap="xs">
            <Text size="sm">{error.message}</Text>
            <Row gap="xs">
              <Button size="sm" variant="outline" onPress={() => void loadChangeRequests()}>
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
      ) : null}

      {loading && prs.length === 0 ? (
        <Stack gap="sm">
          <Skeleton shape="block" label="正在加载合并请求" />
          <Skeleton shape="block" label="正在加载合并请求" />
        </Stack>
      ) : null}

      {!loading && !error && prs.length === 0 ? (
        <EmptyState
          icon="branch"
          title="没有符合条件的合并请求"
          description="可切换代码库、状态或视角，或点击顶部「新建 PR」发起合并请求。"
        />
      ) : null}

      {prs.length > 0 ? (
        <Stack gap="xs">
          {prs.map((mr) => {
            const statusMeta = getCrStatusMeta(mr.status)
            return (
              <Box
                key={`${mr.projectId}:${mr.localId}`}
                border
                radius="sm"
                padding="sm"
                background="card"
                gap="xs"
              >
                <Row justify="between" align="center" gap="xs">
                  <Row gap="xs" align="center" wrap>
                    <Code>{`#${mr.localId}`}</Code>
                    <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                    {mr.conflictCheckStatus === 'HAS_CONFLICT' ? (
                      <Badge tone="danger">有冲突</Badge>
                    ) : null}
                    {mr.unResolvedCommentCount > 0 ? (
                      <Badge tone="warning">{`${mr.unResolvedCommentCount} 未解决`}</Badge>
                    ) : null}
                  </Row>
                  <Row gap="xs" align="center">
                    <IconButton
                      icon="branch"
                      label={`从 PR #${mr.localId} 创建工作区`}
                      variant="ghost"
                      size="xs"
                      onPress={() => launchWorkspaceForCr(mr)}
                    />
                    <IconButton
                      icon="copy"
                      label={`复制分支 ${mr.sourceBranch}`}
                      variant="ghost"
                      size="xs"
                      onPress={() => void copyTextWithFeedback(mr.sourceBranch, `分支：${mr.sourceBranch}`)}
                    />
                  </Row>
                </Row>

                <Link onPress={() => void openChangeRequestDetail(mr.projectId, mr.localId)}>
                  {mr.title}
                </Link>

                <Text size="xs" muted truncate>
                  {`${mr.sourceBranch} → ${mr.targetBranch}`}
                </Text>

                <Row gap="sm" align="center" wrap>
                  {mr.projectName ? (
                    <Text size="xs" muted truncate>
                      {mr.projectName}
                    </Text>
                  ) : null}
                  <Text size="xs" muted>
                    {`作者：${mr.authorName}`}
                  </Text>
                  {typeof mr.updateTime === 'number' && Number.isFinite(mr.updateTime) ? (
                    <Text size="xs" muted>
                      更新于 <RelativeTime at={mr.updateTime} format="short" muted />
                    </Text>
                  ) : null}
                </Row>
              </Box>
            )
          })}
        </Stack>
      ) : null}

      {prs.length > 0 || pagination.page > 1 ? (
        <Row justify="between" align="center" gap="xs">
          <Button
            size="xs"
            variant="outline"
            disabled={loading || pagination.page <= 1}
            onPress={() => goToCodeupPage(pagination.page - 1)}
          >
            上一页
          </Button>
          <Text size="xs" muted>
            {totalText}
          </Text>
          <Button
            size="xs"
            variant="outline"
            disabled={loading || !pagination.hasNextPage}
            onPress={() => goToCodeupPage(pagination.nextPage ?? pagination.page + 1)}
          >
            下一页
          </Button>
        </Row>
      ) : null}
    </Stack>
  )
}
