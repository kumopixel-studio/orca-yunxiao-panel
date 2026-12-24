import { assert, describe, test } from 'orca/testing'
import type { WorkItemDetail, WorkItemSummary } from './protocol'
import {
  buildWorkitemPrompt,
  computeDiffStats,
  isSafeExternalUrl,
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
})
