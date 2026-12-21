import {
  Button,
  Callout,
  Heading,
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
  closeCreateChangeRequest,
  codeupReposAtom,
  createCrBranchesAtom,
  createCrBranchesLoadingAtom,
  createCrDescAtom,
  createCrErrorAtom,
  createCrRepoIdAtom,
  createCrReviewerIdAtom,
  createCrSourceBranchAtom,
  createCrSubmittingAtom,
  createCrTargetBranchAtom,
  createCrTitleAtom,
  setCreateCrRepo,
  submitCreateChangeRequest
} from '../codeup-state'
import { orgMembersAtom } from '../panel-state'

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
  const submitting = read(createCrSubmittingAtom)
  const errorMsg = read(createCrErrorAtom)
  const members = read(orgMembersAtom)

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

  const reviewerOptions = [
    { value: NO_REVIEWER_VALUE, label: '不指定评审人' },
    ...members.slice(0, 498).map((m) => ({ value: m.userId, label: m.name }))
  ]
  const effectiveReviewer = reviewerOptions.some((o) => o.value === reviewerId)
    ? reviewerId
    : NO_REVIEWER_VALUE

  const canSubmit =
    !submitting &&
    repos.length > 0 &&
    title.trim().length > 0 &&
    sourceBranch.trim().length > 0 &&
    targetBranch.trim().length > 0 &&
    sourceBranch.trim() !== targetBranch.trim()

  return (
    <Stack gap="md">
      <Row justify="between" align="center">
        <Button size="sm" variant="ghost" onPress={closeCreateChangeRequest}>
          ← 取消
        </Button>
      </Row>

      <Heading level={2}>新建合并请求（PR）</Heading>

      {errorMsg ? (
        <Callout tone="danger" title="创建 PR 失败" icon="error">
          {errorMsg}
        </Callout>
      ) : null}

      <Select
        label="代码库"
        value={effectiveRepoValue}
        options={repoOptions}
        disabled={submitting || repos.length === 0}
        onChange={setCreateCrRepo}
      />

      {branches.length > 0 ? (
        <Stack gap="sm">
          <Select
            label="源分支"
            value={effectiveSourceSelect}
            options={branchOptions}
            disabled={submitting}
            onChange={(val) => {
              if (val !== EMPTY_VALUE) set(createCrSourceBranchAtom, val)
            }}
          />
          <Select
            label="目标分支"
            value={effectiveTargetSelect}
            options={branchOptions}
            disabled={submitting}
            onChange={(val) => {
              if (val !== EMPTY_VALUE) set(createCrTargetBranchAtom, val)
            }}
          />
        </Stack>
      ) : (
        <Stack gap="sm">
          <Input
            label="源分支"
            placeholder="例如 feat/CORE-101"
            value={sourceBranch}
            disabled={submitting}
            onChange={(val) => set(createCrSourceBranchAtom, val)}
          />
          <Input
            label="目标分支"
            placeholder="例如 main 或 master"
            value={targetBranch}
            disabled={submitting}
            onChange={(val) => set(createCrTargetBranchAtom, val)}
          />
        </Stack>
      )}

      <Input
        label="PR 标题"
        placeholder="输入合并请求标题…"
        value={title}
        disabled={submitting}
        onChange={(val) => set(createCrTitleAtom, val)}
        onSubmit={() => {
          if (canSubmit) void submitCreateChangeRequest()
        }}
      />

      <Textarea
        label="描述（可选，Markdown）"
        placeholder="补充变更说明、测试结果与关联工作项…"
        rows={5}
        value={description}
        disabled={submitting}
        onChange={(val) => set(createCrDescAtom, val)}
      />

      <Select
        label="评审人（可选）"
        value={effectiveReviewer}
        options={reviewerOptions}
        disabled={submitting}
        onChange={(val) => set(createCrReviewerIdAtom, val === NO_REVIEWER_VALUE ? '' : val)}
      />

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
