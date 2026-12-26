import { assert, describe, test } from 'orca/testing'
import type { CodeupChangeRequestDetail, WorkItemDetail, WorkItemSummary } from './protocol'
import {
  buildChangeRequestFixCommentsPrompt,
  buildDailyWeeklyReportMarkdown,
  buildPipelineRunWebUrl,
  buildPrDraftFromWorkitem,
  buildPrPatchExport,
  buildWorkitemPrompt,
  buildWorkitemWebUrl,
  computeDiffStats,
  extractSerialNumberFromText,
  findCompletedStatus,
  findInProgressStatus,
  isDefaultBranchName,
  isSafeExternalUrl,
  isStrictSerialNumber,
  parseEnvLines,
  renderPromptTemplate,
  stripAnsi,
  suggestBranchName,
  validateBranchName
} from './task-actions'

describe('task-actions', () => {
  test('suggestBranchName picks prefix from category/type and sanitizes characters', () => {
    assert.equal(
      suggestBranchName({ serialNumber: 'CORE-101', categoryId: 'Req', workitemTypeName: '需求' }),
      'feat/CORE-101'
    )
    assert.equal(
      suggestBranchName({ serialNumber: 'CORE-202', categoryId: 'Bug', workitemTypeName: '缺陷' }),
      'fix/CORE-202'
    )
    assert.equal(
      suggestBranchName({ serialNumber: 'CORE-303', categoryId: 'Task', workitemTypeName: '任务' }),
      'task/CORE-303'
    )
    assert.equal(
      suggestBranchName({ serialNumber: 'bad .. serial/123', categoryId: null, workitemTypeName: '线上缺陷' }),
      'fix/bad-serial-123'
    )
  })

  test('buildWorkitemPrompt includes metadata, description, and latest comments', () => {
    const summary: WorkItemSummary = {
      id: 'wi-1',
      serialNumber: 'CORE-101',
      subject: '支持批量导出',
      statusId: 'st-1',
      statusName: '进行中',
      assignedToId: 'u-1',
      assignedToName: '张伟',
      creatorId: 'u-2',
      creatorName: '李娜',
      gmtCreate: 1700000000000,
      gmtModified: 1700086400000,
      sprintName: '2026-S12',
      versions: ['v3.4'],
      labels: [{ id: 'l-1', name: '高优' }],
      workitemTypeName: '需求',
      categoryId: 'Req'
    }
    const detail: WorkItemDetail = {
      ...summary,
      description: '导出最多 10000 行 CSV。',
      descriptionFormat: 'MARKDOWN',
      comments: Array.from({ length: 12 }, (_, idx) => ({
        id: `c-${idx + 1}`,
        authorName: `成员${idx + 1}`,
        createdAt: 1700000000000 + idx * 1000,
        content: `评论内容 ${idx + 1}`,
        contentFormat: 'TEXT' as const
      })),
      commentsError: null
    }

    const prompt = buildWorkitemPrompt(detail)
    assert.ok(prompt.includes('# CORE-101 支持批量导出'))
    assert.ok(prompt.includes('2026-S12'))
    assert.ok(prompt.includes('导出最多 10000 行 CSV。'))
    assert.ok(!prompt.includes('评论内容 1\n'))
    assert.ok(prompt.includes('评论内容 12'))
  })

  test('validateBranchName accepts valid names and rejects invalid git ref patterns', () => {
    assert.equal(validateBranchName(''), null)
    assert.equal(validateBranchName('feat/CORE-101'), null)
    assert.equal(validateBranchName('fix/v1.2-hotfix'), null)
    assert.ok(validateBranchName('feat/bad name') !== null)
    assert.ok(validateBranchName('feat/bad..name') !== null)
    assert.ok(validateBranchName('feat/a//b') !== null)
    assert.ok(validateBranchName('-leading-dash') !== null)
    assert.ok(validateBranchName('trailing.lock') !== null)
    assert.ok(validateBranchName('a'.repeat(121)) !== null)
  })

  test('computeDiffStats counts additions and deletions excluding file headers', () => {
    const diff = [
      '--- a/src/app.ts',
      '+++ b/src/app.ts',
      '@@ -1,3 +1,4 @@',
      ' const a = 1',
      '-const b = 2',
      '+const b = 3',
      '+const c = 4'
    ].join('\n')
    assert.deepEqual(computeDiffStats(diff), { additions: 2, deletions: 1 })
    assert.deepEqual(computeDiffStats(''), { additions: 0, deletions: 0 })
  })

  test('isSafeExternalUrl allows only http and https URLs', () => {
    assert.equal(
      isSafeExternalUrl('https://codeup.aliyun.com/org/repo/change/42'),
      'https://codeup.aliyun.com/org/repo/change/42'
    )
    assert.equal(isSafeExternalUrl('http://example.com/path'), 'http://example.com/path')
    assert.equal(isSafeExternalUrl('javascript:alert(1)'), null)
    assert.equal(isSafeExternalUrl('data:text/html,hi'), null)
    assert.equal(isSafeExternalUrl('not-a-url'), null)
    assert.equal(isSafeExternalUrl(null), null)
  })

  test('extractSerialNumberFromText and isDefaultBranchName parse feature branches safely', () => {
    assert.equal(extractSerialNumberFromText('feat/CORE-101'), 'CORE-101')
    assert.equal(extractSerialNumberFromText('fix/rwxv-3-auth-bug'), 'RWXV-3')
    assert.equal(extractSerialNumberFromText('【CORE-42】优化'), 'CORE-42')
    assert.equal(extractSerialNumberFromText('main'), null)
    assert.equal(extractSerialNumberFromText('chore/upgrade-deps'), null)
    assert.equal(isDefaultBranchName('main'), true)
    assert.equal(isDefaultBranchName('MASTER'), true)
    assert.equal(isDefaultBranchName('HEAD'), true)
    assert.equal(isDefaultBranchName(''), true)
    assert.equal(isDefaultBranchName('feat/CORE-101'), false)
  })

  test('findInProgressStatus and findCompletedStatus match common Chinese and English names', () => {
    const statuses = [
      { id: 's-1', name: '待处理' },
      { id: 's-2', name: '进行中' },
      { id: 's-3', name: '已完成' }
    ]
    assert.equal(findInProgressStatus(statuses)?.id, 's-2')
    assert.equal(findCompletedStatus(statuses)?.id, 's-3')
    assert.equal(
      findCompletedStatus([
        { id: 't-1', name: '待处理' },
        { id: 't-2', name: '待测试' }
      ])?.id,
      't-2'
    )
    assert.equal(findInProgressStatus([{ id: 'x', name: '未知' }]), null)
  })

  test('buildPrDraftFromWorkitem and buildChangeRequestFixCommentsPrompt build structured prompts', () => {
    const detail: WorkItemDetail = {
      id: 'wi-9',
      serialNumber: 'CORE-202',
      subject: '修复空指针异常',
      statusId: 's-1',
      statusName: '待处理',
      assignedToId: null,
      assignedToName: null,
      creatorId: null,
      creatorName: null,
      gmtCreate: 1700000000000,
      gmtModified: 1700000000000,
      sprintName: null,
      versions: [],
      labels: [],
      workitemTypeName: '缺陷',
      categoryId: 'Bug',
      description: '下单时地址为空触发崩溃。',
      descriptionFormat: 'MARKDOWN',
      comments: [],
      commentsError: null
    }
    const draft = buildPrDraftFromWorkitem(detail)
    assert.equal(draft.title, 'fix(CORE-202): 修复空指针异常')
    assert.ok(draft.description.includes('关联云效工作项：`CORE-202` 修复空指针异常'))
    assert.ok(draft.description.includes('下单时地址为空触发崩溃。'))

    const crDetail: CodeupChangeRequestDetail = {
      localId: '77',
      projectId: 'repo-1',
      projectName: '研发组 / orca-repo',
      title: 'fix(CORE-202): 修复空指针异常',
      description: '',
      sourceBranch: 'fix/CORE-202',
      targetBranch: 'main',
      status: 'UNDER_REVIEW',
      authorName: '张伟',
      authorId: 'u-1',
      reviewers: [],
      conflictCheckStatus: 'NO_CONFLICT',
      allRequirementsPass: true,
      ahead: 1,
      behind: 0,
      totalCommentCount: 2,
      unResolvedCommentCount: 1,
      createTime: 1700000000000,
      updateTime: 1700000000000,
      webUrl: null,
      latestPatchSetBizId: 'ps-1',
      diffs: [],
      diffsTruncated: false,
      diffsError: null,
      comments: [
        {
          id: 'c-1',
          authorName: '李娜',
          content: '这里应该做空值判断',
          commentType: 'INLINE_COMMENT',
          filePath: 'src/order.ts',
          lineNumber: 42,
          resolved: false,
          createdAt: 1700000000000
        },
        {
          id: 'c-2',
          authorName: '王五',
          content: '已修复',
          commentType: 'GLOBAL_COMMENT',
          filePath: null,
          lineNumber: null,
          resolved: true,
          createdAt: 1700000000000
        }
      ],
      commentsError: null
    }
    const prompt = buildChangeRequestFixCommentsPrompt(crDetail)
    assert.ok(prompt.includes('PR #77'))
    assert.ok(prompt.includes('共 1 条'))
    assert.ok(prompt.includes('src/order.ts:42'))
    assert.ok(prompt.includes('这里应该做空值判断'))
    assert.ok(!prompt.includes('已修复'))
  })

  test('stripAnsi, renderPromptTemplate, parseEnvLines, isStrictSerialNumber, web URLs, and report helpers', () => {
    assert.equal(stripAnsi('\u001b[32mPASS\u001b[0m \u001b]0;title\u0007ok'), 'PASS ok')
    assert.equal(isStrictSerialNumber('CORE-101'), true)
    assert.equal(isStrictSerialNumber('导出'), false)
    assert.deepEqual(parseEnvLines('# comment\nFOO=bar\nBAD LINE\nEMPTY=\nBAZ=a=b'), {
      FOO: 'bar',
      EMPTY: '',
      BAZ: 'a=b'
    })
    assert.equal(
      renderPromptTemplate('Task {{serial}}: {{subject}}', { serial: 'CORE-1', subject: 'Hi' }, 'fallback'),
      'Task CORE-1: Hi'
    )
    assert.equal(renderPromptTemplate('   ', {}, 'fallback'), 'fallback')
    assert.equal(
      buildWorkitemWebUrl('https://devops.example.com/', 'org-1', 'wi-1'),
      'https://devops.example.com/projex/organization/org-1/workitem/wi-1'
    )
    assert.equal(
      buildPipelineRunWebUrl('', 'org-1', 'p-1', '42'),
      'https://devops.aliyun.com/flow/pipelines/p-1/42'
    )
    const report = buildDailyWeeklyReportMarkdown({
      days: 7,
      userName: '张伟',
      workitems: [],
      pullRequests: [],
      pipelineRuns: []
    })
    assert.ok(report.includes('研发周报'))
    assert.ok(report.includes('张伟'))

    const patch = buildPrPatchExport({
      localId: '10',
      projectId: 'r-1',
      projectName: null,
      title: 'Test',
      description: '',
      sourceBranch: 'feat/a',
      targetBranch: 'main',
      status: 'UNDER_REVIEW',
      authorName: '张伟',
      authorId: null,
      reviewers: [],
      conflictCheckStatus: null,
      allRequirementsPass: null,
      ahead: null,
      behind: null,
      totalCommentCount: 0,
      unResolvedCommentCount: 0,
      createTime: null,
      updateTime: null,
      webUrl: null,
      latestPatchSetBizId: null,
      diffs: [{ oldPath: 'a.ts', newPath: 'a.ts', newFile: false, deletedFile: false, renamedFile: false, diff: '+1', truncated: false }],
      diffsTruncated: false,
      diffsError: null,
      comments: [],
      commentsError: null
    })
    assert.ok(patch.includes('diff --git a/a.ts b/a.ts'))
  })
})
