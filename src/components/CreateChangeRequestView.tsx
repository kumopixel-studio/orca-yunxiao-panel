import {
  Badge,
  Box,
  Button,
  Callout,
  Checkbox,
  Code,
  Field,
  Heading,
  IconButton,
  Input,
  read,
  Row,
  Select,
  set,
  Spinner,
  Stack,
  Text,
  Textarea
} from 'orca'
import {
  addCreateCrReviewer,
  clearCreateCrDraft,
  closeCreateChangeRequest,
  codeupReposAtom,
  createCrBranchesAtom,
  createCrBranchesLoadingAtom,
  createCrCustomBranchAtom,
  createCrDescAtom,
  createCrDraftLoadingAtom,
  createCrErrorAtom,
  createCrPostWorkitemCommentAtom,
  createCrPreflightAtom,
  createCrPreflightLoadingAtom,
  createCrRepoIdAtom,
  createCrReviewerFilterAtom,
  createCrReviewerIdAtom,
  createCrReviewerIdsAtom,
  createCrSourceBranchAtom,
  createCrSubmittingAtom,
  createCrTargetBranchAtom,
  createCrTitleAtom,
  createCrWorkitemContextAtom,
  generateCreateCrDraft,
  reloadCreateCrBranches,
  removeCreateCrReviewer,
  runCreateCrPreflight,
  setCreateCrRepo,
  submitCreateChangeRequest
} from '../codeup-state'
import { loadOrgMembers, orgMembersAtom, orgMembersLoadingAtom } from '../panel-state'
import { SubViewHeader } from './shared'

const EMPTY_VALUE = '__empty__'
const NO_REVIEWER_VALUE = '__none__'

export function CreateChangeRequestView() {
  const repos = read(codeupReposAtom)
  const repoId = read(createCrRepoIdAtom)
  const branches = read(createCrBranchesAtom)
  const branchesLoading = read(createCrBranchesLoadingAtom)
  const sourceBranch = read(createCrSourceBranchAtom)
  const targetBranch = read(createCrTargetBranchAtom)
  const title = read(createCrTitleAtom)
  const description = read(createCrDescAtom)
  const reviewerId = read(createCrReviewerIdAtom)
  const reviewerIds = read(createCrReviewerIdsAtom)
  const reviewerFilter = read(createCrReviewerFilterAtom)
  const customBranch = read(createCrCustomBranchAtom)
  const preflight = read(createCrPreflightAtom)
  const preflightLoading = read(createCrPreflightLoadingAtom)
  const draftLoading = read(createCrDraftLoadingAtom)
  const submitting = read(createCrSubmittingAtom)
  const errorMsg = read(createCrErrorAtom)
  const members = read(orgMembersAtom)
  const membersLoading = read(orgMembersLoadingAtom)
  const wiContext = read(createCrWorkitemContextAtom)
  const postWorkitemComment = read(createCrPostWorkitemCommentAtom)

  const hasDraft = Boolean(title.trim() || description.trim())
  const sameBranch =
    sourceBranch.trim().length > 0 &&
    targetBranch.trim().length > 0 &&
    sourceBranch.trim() === targetBranch.trim()
  const branchConflictError = sameBranch ? '源分支与目标分支不能相同' : undefined

  const repoOptions =
    repos.length > 0
      ? repos.slice(0, 499).map((r) => ({ value: r.id, label: r.nameWithNamespace }))
      : [{ value: EMPTY_VALUE, label: '暂无可用代码库', disabled: true }]
  const effectiveRepoValue =
    repos.length > 0 && repoOptions.some((o) => o.value === repoId) ? repoId : repoOptions[0].value

  const branchOptions =
    branches.length > 0
      ? branches.slice(0, 499).map((b) => ({
          value: b.name,
          label: b.defaultBranch ? `${b.name}（默认）` : b.name
        }))
      : [
          {
            value: EMPTY_VALUE,
            label: branchesLoading ? '正在加载分支…' : '暂无分支（可手动输入）',
            disabled: true
          }
        ]
  const effectiveSourceSelect =
    branches.length > 0 && branchOptions.some((o) => o.value === sourceBranch)
      ? sourceBranch
      : branchOptions[0].value
  const effectiveTargetSelect =
    branches.length > 0 && branchOptions.some((o) => o.value === targetBranch)
      ? targetBranch
      : branchOptions[0].value

  const trimmedReviewerFilter = reviewerFilter.trim().toLowerCase()
  const filteredMembers = trimmedReviewerFilter
    ? members.filter(
        (m) =>
          m.name.toLowerCase().includes(trimmedReviewerFilter) ||
          m.userId.toLowerCase().includes(trimmedReviewerFilter)
      )
    : members
  const reviewerOptions: { value: string; label: string }[] = [
    { value: NO_REVIEWER_VALUE, label: '不指定评审人' },
    ...filteredMembers.slice(0, 497).map((m) => ({ value: m.userId, label: m.name }))
  ]
  if (reviewerId && !reviewerOptions.some((o) => o.value === reviewerId)) {
    const sel = members.find((m) => m.userId === reviewerId)
    if (sel) reviewerOptions.push({ value: sel.userId, label: sel.name })
  }
  const effectiveReviewer = reviewerOptions.some((o) => o.value === reviewerId)
    ? reviewerId
    : NO_REVIEWER_VALUE

  const canSubmit =
    !submitting &&
    repos.length > 0 &&
    title.trim().length > 0 &&
    sourceBranch.trim().length > 0 &&
    targetBranch.trim().length > 0 &&
    !sameBranch

  return (
    <Stack gap="md">
      <SubViewHeader
        backLabel="← 取消"
        onBack={closeCreateChangeRequest}
        actions={
          hasDraft ? (
            <Button size="xs" variant="ghost" disabled={submitting} onPress={clearCreateCrDraft}>
              清空草稿
            </Button>
          ) : null
        }
      />

      <Heading level={2}>新建合并请求（PR）</Heading>

      {wiContext ? (
        <Box border radius="md" padding="sm" background="muted" gap="xs">
          <Row justify="between" align="center" gap="xs">
            <Row gap="xs" align="center" wrap>
              <Text size="xs" weight="semibold">
                关联工作项：
              </Text>
              <Code>{wiContext.serialNumber}</Code>
              <Text size="xs" truncate>
                {wiContext.subject}
              </Text>
            </Row>
            <Button
              size="xs"
              variant="ghost"
              disabled={submitting}
              onPress={() => {
                set(createCrWorkitemContextAtom, null)
                set(createCrPostWorkitemCommentAtom, false)
              }}
            >
              取消关联
            </Button>
          </Row>
          <Checkbox
            label="创建 PR 后在工作项下发表关联评论"
            checked={postWorkitemComment}
            disabled={submitting}
            onChange={(checked) => set(createCrPostWorkitemCommentAtom, checked)}
          />
        </Box>
      ) : null}

      {errorMsg ? (
        <Callout tone="danger" title="创建 PR 失败" icon="error">
          {errorMsg}
        </Callout>
      ) : null}

      <Field label="代码库" required>
        <Select
          label="代码库"
          labelHidden
          value={effectiveRepoValue}
          options={repoOptions}
          disabled={submitting || repos.length === 0}
          onChange={(val) => {
            setCreateCrRepo(val)
            if (errorMsg) set(createCrErrorAtom, null)
          }}
        />
      </Field>

      <Stack gap="sm">
        <Row justify="between" align="center" gap="xs">
          <Text size="xs" weight="semibold">
            合并分支
          </Text>
          <Row gap="xs" align="center">
            {branchesLoading ? <Spinner label="加载分支" labelHidden /> : null}
            <Button
              size="xs"
              variant="ghost"
              disabled={submitting}
              onPress={() => set(createCrCustomBranchAtom, !customBranch)}
            >
              {customBranch ? '切换下拉选择' : '手动输入分支'}
            </Button>
            <IconButton
              icon="refresh"
              label="刷新分支"
              tooltip="重新加载分支列表"
              variant="ghost"
              size="xs"
              disabled={branchesLoading || !repoId}
              onPress={reloadCreateCrBranches}
            />
          </Row>
        </Row>

        {branches.length > 0 && !customBranch ? (
          <Stack gap="sm">
            <Field label="源分支" required error={branchConflictError}>
              <Select
                label="源分支"
                labelHidden
                value={effectiveSourceSelect}
                options={branchOptions}
                disabled={submitting}
                onChange={(val) => {
                  if (val !== EMPTY_VALUE) set(createCrSourceBranchAtom, val)
                  if (errorMsg) set(createCrErrorAtom, null)
                }}
              />
            </Field>
            <Field label="目标分支" required>
              <Select
                label="目标分支"
                labelHidden
                value={effectiveTargetSelect}
                options={branchOptions}
                disabled={submitting}
                onChange={(val) => {
                  if (val !== EMPTY_VALUE) set(createCrTargetBranchAtom, val)
                  if (errorMsg) set(createCrErrorAtom, null)
                }}
              />
            </Field>
          </Stack>
        ) : (
          <Stack gap="sm">
            <Field label="源分支" required error={branchConflictError}>
              <Input
                label="源分支"
                labelHidden
                placeholder="例如 feat/CORE-101"
                value={sourceBranch}
                invalid={sameBranch}
                disabled={submitting}
                onChange={(val) => {
                  set(createCrSourceBranchAtom, val)
                  if (errorMsg) set(createCrErrorAtom, null)
                }}
              />
            </Field>
            <Field label="目标分支" required>
              <Input
                label="目标分支"
                labelHidden
                placeholder="例如 main 或 master"
                value={targetBranch}
                disabled={submitting}
                onChange={(val) => {
                  set(createCrTargetBranchAtom, val)
                  if (errorMsg) set(createCrErrorAtom, null)
                }}
              />
            </Field>
          </Stack>
        )}

        {sourceBranch.trim() && targetBranch.trim() && !sameBranch ? (
          <Row gap="xs" align="center" wrap>
            <Text size="xs" muted>
              将合并
            </Text>
            <Code>{`${sourceBranch.trim()} → ${targetBranch.trim()}`}</Code>
          </Row>
        ) : null}

        <Row gap="xs" wrap align="center">
          <Button
            size="xs"
            variant="outline"
            icon="check"
            disabled={preflightLoading}
            onPress={() => void runCreateCrPreflight()}
          >
            本地分支体检
          </Button>
          <Button
            size="xs"
            variant="outline"
            icon="bot"
            disabled={draftLoading}
            onPress={() => void generateCreateCrDraft()}
          >
            从 Git 生成草稿
          </Button>
          {preflightLoading || draftLoading ? <Spinner label="检测中…" /> : null}
        </Row>

        {preflight ? (
          <Box
            border={preflight.warnings.length > 0 ? 'warning' : 'success'}
            radius="md"
            padding="xs"
            background="muted"
            gap="xs"
          >
            <Row gap="xs" align="center">
              <Badge tone={preflight.warnings.length > 0 ? 'warning' : 'success'}>
                {!preflight.isLocal
                  ? '远端工作区'
                  : preflight.warnings.length > 0
                    ? `${preflight.warnings.length} 项提醒`
                    : '检查通过'}
              </Badge>
              {preflight.branch ? <Code>{preflight.branch}</Code> : null}
            </Row>
            {preflight.error ? <Text size="xs" tone="danger">{preflight.error}</Text> : null}
            {preflight.warnings.map((w, i) => (
              <Text key={i} size="xs" muted>{`• ${w}`}</Text>
            ))}
          </Box>
        ) : null}
      </Stack>

      <Field label="PR 标题" required>
        <Input
          label="PR 标题"
          labelHidden
          placeholder="输入合并请求标题…"
          value={title}
          disabled={submitting}
          onChange={(val) => {
            set(createCrTitleAtom, val)
            if (errorMsg) set(createCrErrorAtom, null)
          }}
          onSubmit={() => {
            if (canSubmit) void submitCreateChangeRequest()
          }}
        />
      </Field>

      <Field label="描述（可选，Markdown）">
        <Textarea
          label="描述（可选，Markdown）"
          labelHidden
          placeholder="补充变更说明、测试结果与关联工作项…"
          rows={5}
          value={description}
          disabled={submitting}
          onChange={(val) => {
            set(createCrDescAtom, val)
            if (errorMsg) set(createCrErrorAtom, null)
          }}
        />
      </Field>

      <Stack gap="xs">
        <Field label="评审人（可选，支持多选）">
          <Select
            label="评审人（可选）"
            labelHidden
            value={effectiveReviewer}
            options={reviewerOptions}
            disabled={submitting}
            onChange={(val) => {
              if (val === NO_REVIEWER_VALUE) return
              addCreateCrReviewer(val)
            }}
          />
        </Field>
        {reviewerIds.length > 0 ? (
          <Row gap="xs" wrap align="center">
            {reviewerIds.map((rid) => {
              const name = members.find((m) => m.userId === rid)?.name ?? rid
              return (
                <Button
                  key={rid}
                  size="xs"
                  variant="outline"
                  icon="close"
                  onPress={() => removeCreateCrReviewer(rid)}
                >
                  {name}
                </Button>
              )
            })}
          </Row>
        ) : null}
        <Row gap="xs" align="center">
          <Box grow>
            <Input
              label="搜索评审人"
              labelHidden
              type="search"
              placeholder="输入姓名筛选，回车搜索组织成员…"
              value={reviewerFilter}
              disabled={submitting}
              onChange={(val) => set(createCrReviewerFilterAtom, val)}
              onSubmit={(val) => {
                if (val.trim()) void loadOrgMembers(val.trim())
              }}
            />
          </Box>
          <IconButton
            icon="search"
            label="搜索评审人"
            variant="outline"
            size="sm"
            disabled={submitting || membersLoading || !reviewerFilter.trim()}
            onPress={() => void loadOrgMembers(reviewerFilter.trim())}
          />
          {membersLoading ? <Spinner label="正在加载成员…" /> : null}
        </Row>
      </Stack>

      <Text size="xs" muted>
        若当前 Orca 工作区所在分支已推送至远端，将自动预填为源分支。
      </Text>

      <Row gap="sm" align="center">
        <Button
          variant="solid"
          tone="accent"
          disabled={!canSubmit}
          onPress={() => void submitCreateChangeRequest()}
        >
          创建 PR
        </Button>
        {submitting ? <Spinner label="正在创建 PR…" /> : null}
      </Row>
    </Stack>
  )
}
