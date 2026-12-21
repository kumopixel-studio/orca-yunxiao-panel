import { assert, describe, test } from 'orca/testing'
import type { WorkItemDetail, WorkItemSummary } from './protocol'
import { buildWorkitemPrompt, suggestBranchName } from './task-actions'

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
})
