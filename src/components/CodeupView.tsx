import {
  Badge,
  Box,
  Button,
  Callout,
  Code,
  EmptyState,
  Grid,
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
  codeupCommitsAtom,
  codeupCommitsLoadingAtom,
  codeupExtraPanelAtom,
  codeupListErrorAtom,
  codeupListLoadingAtom,
  codeupMatchedRepoIdAtom,
  codeupPaginationAtom,
  codeupProtectedBranchesAtom,
  codeupProtectedLoadingAtom,
  codeupPrsAtom,
  codeupRepoFilterAtom,
  codeupReposAtom,
  codeupReposErrorAtom,
  codeupReposLoadingAtom,
  codeupSearchActiveAtom,
  codeupSearchDraftAtom,
  getCrStatusMeta,
  goToCodeupPage,
  isCrOpen,
  launchWorkspaceForCr,
  loadChangeRequests,
  loadCodeupCommits,
  loadCodeupProtectedBranches,
  loadCodeupRepos,
  openChangeRequestDetail,
  openCreateChangeRequest,
  resetCodeupFilters,
  selectCodeupRepo,
  selectCodeupRole,
  selectCodeupState
} from '../codeup-state'
import { copyTextWithFeedback, normalizePrefs, openReauth, prefsAtom } from '../panel-state'
import type { CodeupRoleFilter, CodeupStateFilter } from '../protocol'
import { isSafeExternalUrl } from '../task-actions'
import { ErrorCallout, LoadingBar, openSafeExternalUrl, PaginationBar } from './shared'

const ALL_REPOS_VALUE = '__all__'
const MAX_REPO_OPTIONS = 498

const STATE_OPTIONS: readonly { value: CodeupStateFilter; label: string }[] = [
  { value: 'opened', label: '开启中' },
  { value: 'merged', label: '已合并' },
  { value: 'closed', label: '已关闭' },
  { value: 'all', label: '全部状态' }
]

const ROLE_OPTIONS: readonly { value: CodeupRoleFilter; label: string }[] = [
  { value: 'all', label: '全部视角' },
  { value: 'authored', label: '我创建的' },
  { value: 'reviewing', label: '待我评审' }
]

const STATE_LABELS: Record<CodeupStateFilter, string> = {
  opened: '开启中',
  merged: '已合并',
  closed: '已关闭',
  all: '全部状态'
}

const ROLE_LABELS: Record<CodeupRoleFilter, string> = {
  all: '全部视角',
  authored: '我创建的',
  reviewing: '待我评审'
}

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
  const extraPanel = read(codeupExtraPanelAtom)
  const commits = read(codeupCommitsAtom)
  const commitsLoading = read(codeupCommitsLoadingAtom)
  const protectedRules = read(codeupProtectedBranchesAtom)
  const protectedLoading = read(codeupProtectedLoadingAtom)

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

  const hasPendingSearch = searchDraft.trim() !== searchActive
  const hasActiveFilters =
    prefs.codeupState !== 'opened' || prefs.codeupRole !== 'all' || Boolean(searchActive)

  return (
    <Stack gap="sm">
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

      {repos.length > 20 ? (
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

      <Grid columns={2} gap="xs">
        <Select
          label="PR 状态"
          labelHidden
          value={prefs.codeupState}
          options={STATE_OPTIONS}
          onChange={(val) => selectCodeupState(val as CodeupStateFilter)}
        />
        <Select
          label="PR 视角"
          labelHidden
          value={prefs.codeupRole}
          options={ROLE_OPTIONS}
          onChange={(val) => selectCodeupRole(val as CodeupRoleFilter)}
        />
      </Grid>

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
        <IconButton
          icon="search"
          label="搜索 PR"
          tooltip="执行搜索"
          variant={hasPendingSearch ? 'solid' : 'ghost'}
          tone={hasPendingSearch ? 'accent' : 'neutral'}
          size="sm"
          onPress={() => applyCodeupSearch()}
        />
        {searchDraft || searchActive ? (
          <IconButton
            icon="close"
            label="清除 PR 搜索"
            tooltip="清除搜索"
            variant="ghost"
            size="sm"
            onPress={clearCodeupSearch}
          />
        ) : null}
      </Row>

      {hasActiveFilters ? (
        <Row gap="xs" wrap align="center">
          {prefs.codeupState !== 'opened' ? (
            <Button
              size="xs"
              variant="outline"
              icon="close"
              onPress={() => selectCodeupState('opened')}
            >
              {`状态: ${STATE_LABELS[prefs.codeupState]}`}
            </Button>
          ) : null}
          {prefs.codeupRole !== 'all' ? (
            <Button
              size="xs"
              variant="outline"
              icon="close"
              onPress={() => selectCodeupRole('all')}
            >
              {`视角: ${ROLE_LABELS[prefs.codeupRole]}`}
            </Button>
          ) : null}
          {searchActive ? (
            <Button size="xs" variant="outline" icon="close" onPress={clearCodeupSearch}>
              {`标题: ${searchActive}`}
            </Button>
          ) : null}
          <Button size="xs" variant="ghost" onPress={resetCodeupFilters}>
            重置筛选
          </Button>
        </Row>
      ) : null}

      {error ? (
        <ErrorCallout
          title="加载合并请求失败"
          error={error}
          onRetry={() => void loadChangeRequests()}
        />
      ) : null}

      {loading && prs.length > 0 ? <LoadingBar label="正在更新合并请求列表" /> : null}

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
          description={
            hasActiveFilters
              ? '可尝试重置筛选条件或切换代码库。'
              : '当前筛选下没有合并请求，可发起一个新的 PR。'
          }
        >
          {hasActiveFilters ? (
            <Button size="xs" variant="outline" onPress={resetCodeupFilters}>
              重置筛选
            </Button>
          ) : (
            <Button size="xs" variant="solid" tone="accent" icon="add" onPress={openCreateChangeRequest}>
              新建 PR
            </Button>
          )}
        </EmptyState>
      ) : null}

      {prs.length > 0 ? (
        <Stack gap="xs">
          {prs.map((mr) => {
            const statusMeta = getCrStatusMeta(mr.status)
            const approvedCount = mr.reviewers.filter((r) => {
              const op = (r.reviewOpinionStatus ?? '').toUpperCase()
              return op === 'PASS' || op === 'APPROVED'
            }).length
            const safeUrl = isSafeExternalUrl(mr.webUrl)
            const metaParts: string[] = [mr.authorName]
            if (mr.projectName) metaParts.push(mr.projectName)
            if (mr.reviewers.length > 0) metaParts.push(`评审 ${approvedCount}/${mr.reviewers.length}`)
            if (mr.totalCommentCount > 0) metaParts.push(`评论 ${mr.totalCommentCount}`)
            const hasUpdated =
              typeof mr.updateTime === 'number' && Number.isFinite(mr.updateTime)

            return (
              <Box
                key={`${mr.projectId}:${mr.localId}`}
                border={mr.conflictCheckStatus === 'HAS_CONFLICT' ? 'danger' : true}
                radius="md"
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
                    {isCrOpen(mr.status) && mr.allRequirementsPass === true ? (
                      <Badge tone="success">卡点通过</Badge>
                    ) : null}
                    {mr.unResolvedCommentCount > 0 ? (
                      <Badge tone="warning">{`${mr.unResolvedCommentCount} 未解决`}</Badge>
                    ) : null}
                  </Row>
                  <Row gap="xs" align="center">
                    <IconButton
                      icon="branch"
                      label={`从 PR #${mr.localId} 创建工作区`}
                      tooltip="基于源分支创建工作区"
                      variant="ghost"
                      size="xs"
                      onPress={() => launchWorkspaceForCr(mr)}
                    />
                    <IconButton
                      icon="copy"
                      label={`复制分支 ${mr.sourceBranch}`}
                      tooltip="复制源分支名"
                      variant="ghost"
                      size="xs"
                      onPress={() => void copyTextWithFeedback(mr.sourceBranch, `分支：${mr.sourceBranch}`)}
                    />
                    {safeUrl ? (
                      <IconButton
                        icon="open-external"
                        label={`在浏览器打开 PR #${mr.localId}`}
                        tooltip="在浏览器打开"
                        variant="ghost"
                        size="xs"
                        onPress={() => void openSafeExternalUrl(safeUrl)}
                      />
                    ) : null}
                  </Row>
                </Row>

                <Row align="start">
                  <Link onPress={() => void openChangeRequestDetail(mr.projectId, mr.localId)}>
                    {mr.title}
                  </Link>
                </Row>

                <Row gap="xs" align="center" wrap>
                  <Code>{mr.sourceBranch}</Code>
                  <Text size="xs" muted>
                    →
                  </Text>
                  <Code>{mr.targetBranch}</Code>
                </Row>

                <Row justify="between" align="center" gap="xs">
                  <Box grow>
                    <Text size="xs" muted truncate>
                      {metaParts.join(' · ')}
                    </Text>
                  </Box>
                  {hasUpdated ? (
                    <Text size="xs" muted>
                      <RelativeTime at={mr.updateTime!} format="short" muted />
                    </Text>
                  ) : null}
                </Row>
              </Box>
            )
          })}
        </Stack>
      ) : null}

      {prs.length > 0 || pagination.page > 1 ? (
        <PaginationBar
          pagination={pagination}
          loading={loading}
          unit="条"
          onPageChange={goToCodeupPage}
        />
      ) : null}

      {prefs.codeupRepoId ? (
        <Stack gap="xs">
          <Row gap="xs" wrap align="center">
            <Button
              size="xs"
              variant={extraPanel === 'commits' ? 'solid' : 'outline'}
              tone={extraPanel === 'commits' ? 'accent' : 'neutral'}
              icon="code"
              onPress={() =>
                extraPanel === 'commits'
                  ? set(codeupExtraPanelAtom, null)
                  : void loadCodeupCommits()
              }
            >
              提交历史
            </Button>
            <Button
              size="xs"
              variant={extraPanel === 'protected' ? 'solid' : 'outline'}
              tone={extraPanel === 'protected' ? 'accent' : 'neutral'}
              icon="flag"
              onPress={() =>
                extraPanel === 'protected'
                  ? set(codeupExtraPanelAtom, null)
                  : void loadCodeupProtectedBranches()
              }
            >
              保护分支规则
            </Button>
          </Row>

          {extraPanel === 'commits' ? (
            <Box border radius="md" padding="sm" background="card" gap="xs">
              <Row justify="between" align="center">
                <Text size="xs" weight="semibold">
                  {`近期提交（${commits.length}）`}
                </Text>
                <Button size="xs" variant="ghost" onPress={() => set(codeupExtraPanelAtom, null)}>
                  收起
                </Button>
              </Row>
              {commitsLoading ? <Skeleton shape="text" lines={2} label="正在加载提交历史" /> : null}
              {!commitsLoading && commits.length === 0 ? (
                <Text size="xs" muted>
                  暂无提交记录
                </Text>
              ) : null}
              {commits.map((c) => (
                <Row key={c.id} justify="between" align="center" gap="xs">
                  <Row gap="xs" align="center">
                    <Code>{c.shortId}</Code>
                    <Text size="xs" truncate>
                      {c.title}
                    </Text>
                  </Row>
                  <Text size="xs" muted>
                    {c.authorName}
                  </Text>
                </Row>
              ))}
            </Box>
          ) : null}

          {extraPanel === 'protected' ? (
            <Box border radius="md" padding="sm" background="card" gap="xs">
              <Row justify="between" align="center">
                <Text size="xs" weight="semibold">
                  {`保护分支规则（${protectedRules.length}）`}
                </Text>
                <Button size="xs" variant="ghost" onPress={() => set(codeupExtraPanelAtom, null)}>
                  收起
                </Button>
              </Row>
              {protectedLoading ? (
                <Skeleton shape="text" lines={2} label="正在加载保护分支规则" />
              ) : null}
              {!protectedLoading && protectedRules.length === 0 ? (
                <Text size="xs" muted>
                  当前仓库未配置保护分支规则
                </Text>
              ) : null}
              {protectedRules.map((rule) => (
                <Row key={rule.id} justify="between" align="center" gap="xs" wrap>
                  <Code>{rule.branch}</Code>
                  <Row gap="xs" align="center">
                    <Badge tone={rule.requireReview ? 'success' : 'neutral'}>
                      {rule.requireReview
                        ? `需评审${rule.minReviewers ? ` ≥${rule.minReviewers}` : ''}`
                        : '无强制评审'}
                    </Badge>
                  </Row>
                </Row>
              ))}
            </Box>
          ) : null}
        </Stack>
      ) : null}
    </Stack>
  )
}
