import { assert, describe, mockEditorHost, test } from 'orca/testing'
import {
  buildBoardSnapshot,
  createEmptyBoard,
  moveKanbanItem,
  parseBoardDocument,
  serializeBoardDocument
} from './board-model'

describe('board-model and custom editor sync', () => {
  test('groups workitems into kanban columns and moves items across columns', () => {
    const doc = buildBoardSnapshot({
      title: 'S12 看板',
      projectId: 'proj-1',
      workitems: [
        {
          id: 'w1',
          serialNumber: 'CORE-1',
          subject: '新建需求',
          statusId: 's1',
          statusName: '待处理',
          assignedToId: null,
          assignedToName: '张伟',
          creatorId: null,
          creatorName: null,
          gmtCreate: null,
          gmtModified: null,
          sprintName: null,
          versions: [],
          labels: [],
          workitemTypeName: '需求',
          categoryId: 'Req'
        },
        {
          id: 'w2',
          serialNumber: 'CORE-2',
          subject: '开发中任务',
          statusId: 's2',
          statusName: '进行中',
          assignedToId: null,
          assignedToName: '李娜',
          creatorId: null,
          creatorName: null,
          gmtCreate: null,
          gmtModified: null,
          sprintName: null,
          versions: [],
          labels: [],
          workitemTypeName: '任务',
          categoryId: 'Task'
        },
        {
          id: 'w3',
          serialNumber: 'CORE-3',
          subject: '已完成缺陷',
          statusId: 's3',
          statusName: '已完成',
          assignedToId: null,
          assignedToName: '张伟',
          creatorId: null,
          creatorName: null,
          gmtCreate: null,
          gmtModified: null,
          sprintName: null,
          versions: [],
          labels: [],
          workitemTypeName: '缺陷',
          categoryId: 'Bug'
        }
      ]
    })

    assert.equal(doc.columns[0].items.length, 1)
    assert.equal(doc.columns[1].items.length, 1)
    assert.equal(doc.columns[3].items.length, 1)

    const moved = moveKanbanItem(doc, 'w1', 'review')
    assert.equal(moved.columns[0].items.length, 0)
    assert.equal(moved.columns[2].items.length, 1)
    assert.equal(moved.columns[2].items[0].statusName, '测试/评审')
  })

  test('round-trips board document cleanly through mockEditorHost session', async () => {
    const initial = serializeBoardDocument(createEmptyBoard('测试看板'))
    const editor = mockEditorHost({ text: initial })
    try {
      const session = await editor.orca.document!.session<string>()
      const parsed = parseBoardDocument(session.value)
      assert.equal(parsed.title, '测试看板')
      const updated = serializeBoardDocument({
        ...parsed,
        activeTab: 'dag',
        title: '已更新看板'
      })
      session.change(updated)
      await session.flush()
      assert.ok(editor.text?.includes('已更新看板'))
      assert.ok(editor.text?.includes('"activeTab": "dag"'))
      session.dispose()
    } finally {
      editor.dispose()
    }
  })
})
