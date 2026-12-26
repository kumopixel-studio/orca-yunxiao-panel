import { assert, describe, mockHost, mount, test } from 'orca/testing'
import { selectActiveFailedRuns } from './focus-state'
import * as panel from './panel'
import {
  DEFAULT_VISIBLE_COLUMNS,
  type FlowPipelineRunSummary,
  type WorkItemSummary
} from './protocol'
import { findDoneStatus, isTerminalWorkitemStatus } from './task-actions'

describe('focus stale filtering and actions', () => {
  test('selectActiveFailedRuns drops superseded and old failures while keeping fresh latest failures', () => {
    const now = Date.parse('2026-12-26T10:00:00Z')
    const day = 24 * 60 * 60 * 1000
    const runs: FlowPipelineRunSummary[] = [
      // pipe-1: older FAIL superseded by newer SUCCESS -> excluded
      {
        runId: '10',
        pipelineId: 'pipe-1',
        status: 'FAIL',
        triggerMode: 1,
        creator: 'u1',
        startTime: now - 2 * day,
        endTime: now - 2 * day + 1000
      },
      {
        runId: '11',
        pipelineId: 'pipe-1',
        status: 'SUCCESS',
        triggerMode: 1,
        creator: 'u1',
        startTime: now - 1 * day,
        endTime: now - 1 * day + 1000
      },
      // pipe-2: latest FAIL but 20 days old -> excluded
      {
        runId: '20',
        pipelineId: 'pipe-2',
        status: 'FAIL',
        triggerMode: 1,
        creator: 'u1',
        startTime: now - 20 * day,
        endTime: now - 20 * day + 1000
      },
      // pipe-3: latest FAIL within 14 days -> kept
      {
        runId: '30',
        pipelineId: 'pipe-3',
        status: 'FAIL',
        triggerMode: 1,
        creator: 'u1',
        startTime: now - 1 * day,
        endTime: now - 1 * day + 1000
      }
    ]

    const result = selectActiveFailedRuns(runs, now, 14)
    assert.equal(result.length, 1)
    assert.equal(result[0].pipelineId, 'pipe-3')
    assert.equal(result[0].runId, '30')
  })

  test('isTerminalWorkitemStatus and findDoneStatus identify terminal statuses accurately', () => {
    assert.equal(isTerminalWorkitemStatus('已完成'), true)
    assert.equal(isTerminalWorkitemStatus('已关闭'), true)
    assert.equal(isTerminalWorkitemStatus('Resolved'), true)
    assert.equal(isTerminalWorkitemStatus('进行中'), false)
    assert.equal(isTerminalWorkitemStatus('待处理'), false)

    const picked = findDoneStatus([
      { id: 's1', name: '待处理' },
      { id: 's2', name: '进行中' },
      { id: 's3', name: '已关闭' },
      { id: 's4', name: '已完成' }
    ])
    assert.equal(picked?.id, 's4')
  })

  test('FocusView supports hiding completed workitems, marking complete, dismissing/restoring, and pruning stale workspace links', async () => {
    const now = Date.now()
    const updatedWorkitems: { workitemId: string; status?: string }[] = []
    const unlinkedPairs: { workitemId: string; workspaceId: string }[] = []
    let currentLinks: Record<string, { workspaceId: string; name: string; branch: string; projectName: string | null; linkedAt: number; workitemSerial?: string; workitemSubject?: string }[]> = {
      'wi-stale': [
        {
          workspaceId: 'ws-gone',
          name: 'feat/OLD-99',
          branch: 'feat/OLD-99',
          projectName: 'demo',
          linkedAt: now - 10 * 24 * 3600 * 1000,
          workitemSerial: 'OLD-99',
          workitemSubject: '历史已删除工作区任务'
        }
      ]
    }

    const workitems: WorkItemSummary[] = [
      {
        id: 'wi-open',
        serialNumber: 'CORE-10',
        subject: '待完成的聚焦任务',
        statusId: 'st-doing',
        statusName: '进行中',
        assignedToId: 'u-1',
        assignedToName: '张伟',
        creatorId: 'u-1',
        creatorName: '张伟',
        gmtCreate: now - 3600 * 1000,
        gmtModified: now - 1800 * 1000,
        sprintName: 'S1',
        versions: [],
        labels: [],
        workitemTypeName: '任务',
        categoryId: 'Task'
      },
      {
        id: 'wi-done',
        serialNumber: 'CORE-11',
        subject: '已经完成的历史工作项',
        statusId: 'st-done',
        statusName: '已完成',
        assignedToId: 'u-1',
        assignedToName: '张伟',
        creatorId: 'u-1',
        creatorName: '张伟',
        gmtCreate: now - 7200 * 1000,
        gmtModified: now - 3600 * 1000,
        sprintName: 'S1',
        versions: [],
        labels: [],
        workitemTypeName: '任务',
        categoryId: 'Task'
      }
    ]

    const host = mockHost({
      settings: { organizationId: 'org-1', pageSize: 20 },
      secrets: { 'yunxiao.pat': 'tok-1' },
      storage: {
        'yunxiao.user': { id: 'u-1', name: '张伟' },
        'yunxiao.prefs': {
          activeModule: 'focus',
          projectId: 'proj-1',
          category: 'Req',
          preset: 'all',
          sprintId: null,
          sprintName: null,
          statusIds: [],
          statusNames: {},
          search: '',
          orderBy: 'gmtCreate',
          sort: 'desc',
          viewMode: 'list',
          visibleColumns: [...DEFAULT_VISIBLE_COLUMNS],
          onlyWithWorkspace: false,
          lastOrcaProjectId: null,
          lastAgent: 'claude',
          codeupRepoId: null,
          codeupState: 'opened',
          codeupRole: 'all',
          flowPipelineId: null,
          flowStatusFilter: 'all'
        },
        'yunxiao.workspaceLinks': currentLinks
      },
      requests: {
        'yunxiao.getStatus': {
          configured: true,
          organizationId: 'org-1',
          hasToken: true,
          secretsProtection: 'os-keyring' as const,
          user: { id: 'u-1', name: '张伟' },
          pageSize: 20
        },
        'yunxiao.listProjects': {
          ok: true as const,
          data: {
            projects: [{ id: 'proj-1', name: '核心系统', customCode: 'CORE', archived: false }],
            user: { id: 'u-1', name: '张伟' }
          }
        },
        'yunxiao.listStatuses': {
          ok: true as const,
          data: {
            statuses: [
              { id: 'st-doing', name: '进行中' },
              { id: 'st-done', name: '已完成' }
            ],
            source: 'workflow' as const
          }
        },
        'yunxiao.listSprints': { ok: true as const, data: { sprints: [] } },
        'yunxiao.searchWorkitems': {
          ok: true as const,
          data: {
            items: workitems,
            pagination: {
              page: 1,
              perPage: 20,
              total: 2,
              totalPages: 1,
              nextPage: null,
              hasNextPage: false,
              hitWindowLimit: false
            },
            observedStatuses: [
              { id: 'st-doing', name: '进行中' },
              { id: 'st-done', name: '已完成' }
            ]
          }
        },
        'yunxiao.updateWorkitem': (input) => {
          updatedWorkitems.push({ workitemId: input.workitemId, status: input.status })
          return { ok: true as const, data: { updated: true as const } }
        },
        'codeup.listChangeRequests': {
          ok: true as const,
          data: {
            items: [],
            pagination: {
              page: 1,
              perPage: 10,
              total: 0,
              totalPages: 0,
              nextPage: null,
              hasNextPage: false,
              hitWindowLimit: false
            }
          }
        },
        'flow.listPipelineRuns': {
          ok: true as const,
          data: {
            items: [
              {
                runId: '501',
                pipelineId: 'pipe-stale',
                pipelineName: 'CI 构建',
                status: 'FAIL',
                triggerMode: 1,
                creator: '张伟',
                startTime: now - 2 * 3600 * 1000,
                endTime: now - 3500 * 1000
              }
            ],
            pagination: {
              page: 1,
              perPage: 20,
              total: 1,
              totalPages: 1,
              nextPage: null,
              hasNextPage: false,
              hitWindowLimit: false
            }
          }
        },
        'orca.getWorkspaceState': {
          ok: true as const,
          data: {
            projects: [],
            workspaces: [
              {
                id: 'ws-alive',
                name: 'main',
                kind: 'worktree' as const,
                projectId: null,
                projectName: null,
                branch: 'main',
                hostId: 'local',
                path: 'C:/repo'
              }
            ],
            focusedWorkspaceId: 'ws-alive',
            links: currentLinks
          }
        },
        'orca.unlinkWorkspace': (input) => {
          unlinkedPairs.push(input)
          const next = { ...currentLinks }
          delete next[input.workitemId]
          currentLinks = next
          return { ok: true as const, data: { links: currentLinks } }
        }
      }
    })

    const mounted = await mount(panel, { host })
    await mounted.settled()

    // Completed workitem is hidden by default with a toggle showing count (1).
    assert.ok(mounted.find({ text: /待完成的聚焦任务/ }))
    assert.equal(mounted.find({ text: /已经完成的历史工作项/ }), null)
    assert.ok(mounted.find({ text: /显示已完成 \(1\)/ }))

    // Dead tracked workspace is flagged clearly.
    assert.ok(mounted.find({ text: /工作区已失效/ }))

    // Dismiss the failed CI alert and verify it persists & can be restored.
    const dismissCi = mounted.find({ label: '删除此失败记录' })
    assert.ok(dismissCi)
    await mounted.press(dismissCi!)
    assert.equal(mounted.find({ text: /#501/ }), null)
    assert.ok(mounted.find({ text: /已忽略 1 条历史记录/ }))

    const restoreBtn = mounted.find({ text: '恢复全部' })
    assert.ok(restoreBtn)
    await mounted.press(restoreBtn!)
    assert.ok(mounted.find({ text: /#501/ }))

    // One-click prune removes the dead workspace link and dismisses completed workitem.
    const pruneBtn = mounted.find({ text: '清理过时' })
    assert.ok(pruneBtn)
    await mounted.press(pruneBtn!)
    assert.ok(unlinkedPairs.some((p) => p.workitemId === 'wi-stale' && p.workspaceId === 'ws-gone'))

    // One-click Complete transitions CORE-10 to st-done.
    const doneBtn = mounted.find({ text: '完成' })
    assert.ok(doneBtn)
    await mounted.press(doneBtn!)
    assert.ok(updatedWorkitems.some((u) => u.workitemId === 'wi-open' && u.status === 'st-done'))
    assert.equal(mounted.find({ text: /待完成的聚焦任务/ }), null)

    assert.deepEqual(mounted.errors, [])
    assert.deepEqual(mounted.warnings, [])
    assert.deepEqual(mounted.refusals, [])
    await mounted.unmount()
  })

  test('tab return navigation keeps the originating tab and supports nested detail back stack', async () => {
    const now = Date.now()
    const wi: WorkItemSummary = {
      id: 'wi-nav-1',
      serialNumber: 'CORE-201',
      subject: '导航回归测试工作项',
      statusId: 'st-doing',
      statusName: '进行中',
      assignedToId: 'u-1',
      assignedToName: '张伟',
      creatorId: 'u-1',
      creatorName: '张伟',
      gmtCreate: now - 3600 * 1000,
      gmtModified: now - 1800 * 1000,
      sprintName: 'S1',
      versions: [],
      labels: [],
      workitemTypeName: '需求',
      categoryId: 'Req'
    }
    const pr = {
      localId: '77',
      projectId: 'repo-1',
      projectName: 'org/repo',
      title: 'feat(CORE-201): 导航 PR',
      description: 'desc',
      sourceBranch: 'feat/CORE-201',
      targetBranch: 'main',
      status: 'UNDER_REVIEW',
      authorName: '张伟',
      authorId: 'u-1',
      reviewers: [],
      conflictCheckStatus: 'NO_CONFLICT',
      allRequirementsPass: true,
      ahead: 1,
      behind: 0,
      totalCommentCount: 0,
      unResolvedCommentCount: 0,
      createTime: now - 3600 * 1000,
      updateTime: now - 1800 * 1000,
      webUrl: null
    }
    const host = mockHost({
      settings: { organizationId: 'org-1', pageSize: 20 },
      secrets: { 'yunxiao.pat': 'tok-1' },
      storage: {
        'yunxiao.user': { id: 'u-1', name: '张伟' },
        'yunxiao.prefs': {
          activeModule: 'focus',
          projectId: 'proj-1',
          category: 'Req',
          preset: 'all',
          sprintId: null,
          sprintName: null,
          statusIds: [],
          statusNames: {},
          search: '',
          orderBy: 'gmtCreate',
          sort: 'desc',
          viewMode: 'list',
          visibleColumns: [...DEFAULT_VISIBLE_COLUMNS],
          onlyWithWorkspace: false,
          lastOrcaProjectId: null,
          lastAgent: 'claude',
          codeupRepoId: 'repo-1',
          codeupState: 'opened',
          codeupRole: 'all',
          flowPipelineId: null,
          flowStatusFilter: 'all'
        },
        'yunxiao.prLinks': {
          'wi-nav-1': [
            {
              repoId: 'repo-1',
              localId: '77',
              title: 'feat(CORE-201): 导航 PR',
              sourceBranch: 'feat/CORE-201',
              targetBranch: 'main',
              status: 'UNDER_REVIEW',
              linkedAt: now
            }
          ]
        }
      },
      requests: {
        'yunxiao.getStatus': {
          configured: true,
          organizationId: 'org-1',
          hasToken: true,
          secretsProtection: 'os-keyring' as const,
          user: { id: 'u-1', name: '张伟' },
          pageSize: 20
        },
        'yunxiao.listProjects': {
          ok: true as const,
          data: {
            projects: [{ id: 'proj-1', name: '核心系统', customCode: 'CORE', archived: false }],
            user: { id: 'u-1', name: '张伟' }
          }
        },
        'yunxiao.listStatuses': { ok: true as const, data: { statuses: [], source: 'empty' as const } },
        'yunxiao.listSprints': { ok: true as const, data: { sprints: [] } },
        'yunxiao.listMembers': { ok: true as const, data: { members: [] } },
        'yunxiao.listWorkitemTypes': { ok: true as const, data: { types: [] } },
        'yunxiao.searchWorkitems': {
          ok: true as const,
          data: {
            items: [wi],
            pagination: {
              page: 1,
              perPage: 20,
              total: 1,
              totalPages: 1,
              nextPage: null,
              hasNextPage: false,
              hitWindowLimit: false
            },
            observedStatuses: []
          }
        },
        'yunxiao.getWorkitemDetail': {
          ok: true as const,
          data: {
            ...wi,
            description: '工作项详情正文',
            descriptionFormat: 'MARKDOWN' as const,
            comments: [],
            commentsError: null
          }
        },
        'codeup.listRepos': {
          ok: true as const,
          data: { repos: [], matchedRepoId: null, focusedBranch: 'main' }
        },
        'codeup.listChangeRequests': {
          ok: true as const,
          data: {
            items: [pr],
            pagination: {
              page: 1,
              perPage: 10,
              total: 1,
              totalPages: 1,
              nextPage: null,
              hasNextPage: false,
              hitWindowLimit: false
            }
          }
        },
        'codeup.getChangeRequestDetail': {
          ok: true as const,
          data: {
            ...pr,
            latestPatchSetBizId: 'ps-1',
            diffs: [],
            diffsTruncated: false,
            diffsError: null,
            comments: [],
            commentsError: null
          }
        },
        'flow.listPipelineRuns': {
          ok: true as const,
          data: {
            items: [
              {
                runId: '888',
                pipelineId: 'pipe-1',
                pipelineName: '发布 CI',
                status: 'FAIL',
                triggerMode: 1,
                creator: '张伟',
                startTime: now - 3600 * 1000,
                endTime: now - 3000 * 1000
              }
            ],
            pagination: {
              page: 1,
              perPage: 20,
              total: 1,
              totalPages: 1,
              nextPage: null,
              hasNextPage: false,
              hitWindowLimit: false
            }
          }
        },
        'flow.getPipelineRunDetail': {
          ok: true as const,
          data: {
            runId: '888',
            pipelineId: 'pipe-1',
            pipelineName: '发布 CI',
            status: 'FAIL',
            triggerMode: 1,
            creator: '张伟',
            startTime: now - 3600 * 1000,
            endTime: now - 3000 * 1000,
            stages: []
          }
        },
        'devops.listTestCases': {
          ok: true as const,
          data: {
            items: [
              {
                id: 'tc-1',
                serialNumber: 'TC-101',
                subject: '验证跨页签返回逻辑',
                priority: 'P0',
                status: '待测试',
                testRepoId: 'tr-1',
                updatedAt: now
              }
            ]
          }
        },
        'orca.getWorkspaceState': {
          ok: true as const,
          data: { projects: [], workspaces: [], focusedWorkspaceId: null, links: {} }
        }
      }
    })

    const view = await mount(panel, { host })
    await mountedSettled(view)

    // 1. From Focus -> WorkItem detail -> back lands on Focus.
    await view.press({ role: 'button', text: '详情' })
    assert.ok(view.find({ role: 'button', text: '← 返回聚焦' }))
    await view.press({ role: 'button', text: '← 返回聚焦' })
    assert.equal(view.valueOf({ label: '云效模块' }), 'focus')

    // 2. From Focus -> PR detail -> back lands on Focus.
    await view.press({ role: 'button', text: '去评审' })
    assert.ok(view.find({ role: 'button', text: '← 返回聚焦' }))
    await view.press({ role: 'button', text: '← 返回聚焦' })
    assert.equal(view.valueOf({ label: '云效模块' }), 'focus')

    // 3. From Focus -> Failed CI detail -> back lands on Focus.
    await view.press({ role: 'button', text: '排查日志' })
    assert.ok(view.find({ role: 'button', text: '← 返回聚焦' }))
    await view.press({ role: 'button', text: '← 返回聚焦' })
    assert.equal(view.valueOf({ label: '云效模块' }), 'focus')

    // 4. From Focus -> Quick create -> cancel lands on Focus.
    await view.press({ role: 'button', text: '快速新建缺陷/需求' })
    await view.press({ role: 'button', text: '← 取消' })
    assert.equal(view.valueOf({ label: '云效模块' }), 'focus')

    // 5. From Focus -> DevOps -> Generate Tests opens Composer above DevOps -> back restores DevOps -> back restores Focus.
    await view.press({ role: 'button', text: 'DevOps 扩展 (测试/应用/制品)' })
    await view.press({ role: 'button', text: '查询' })
    await view.press({ role: 'button', text: '生成自动化测试' })
    assert.ok(view.find({ text: /生成自动化测试：验证跨页签返回逻辑/ }))
    await view.press({ role: 'button', text: '← 返回' })
    assert.ok(view.find({ text: 'DevOps 扩展服务' }))
    await view.press({ role: 'button', text: '← 返回' })
    assert.equal(view.valueOf({ label: '云效模块' }), 'focus')

    // 6. From Workitems -> WorkItem detail -> linked PR detail -> back to WorkItem detail -> back to Workitems.
    await view.select({ label: '云效模块' }, 'workitems')
    await view.press({ text: '导航回归测试工作项' })
    assert.ok(view.find({ role: 'button', text: '← 返回列表' }))
    await view.press({ role: 'button', text: '查看 PR' })
    assert.ok(view.find({ role: 'button', text: '← 返回工作项详情' }))
    await view.press({ role: 'button', text: '← 返回工作项详情' })
    assert.ok(view.find({ role: 'button', text: '← 返回列表' }))
    await view.press({ role: 'button', text: '← 返回列表' })
    assert.equal(view.valueOf({ label: '云效模块' }), 'workitems')

    // 7. From PR tab -> PR detail -> linked WorkItem detail -> back to PR detail -> back to PR tab.
    await view.select({ label: '云效模块' }, 'pr')
    await view.press({ text: 'feat(CORE-201): 导航 PR' })
    assert.ok(view.find({ role: 'button', text: '← 返回 PR 列表' }))
    await view.press({ role: 'button', text: '查看工作项' })
    assert.ok(view.find({ role: 'button', text: '← 返回 PR 详情' }))
    await view.press({ role: 'button', text: '← 返回 PR 详情' })
    assert.ok(view.find({ role: 'button', text: '← 返回 PR 列表' }))
    await view.press({ role: 'button', text: '← 返回 PR 列表' })
    assert.equal(view.valueOf({ label: '云效模块' }), 'pr')

    assert.deepEqual(view.errors, [])
    assert.deepEqual(view.warnings, [])
    assert.deepEqual(view.refusals, [])
    await view.unmount()
  })

  test('Focus aggregates Req/Task/Bug in parallel, deduplicates items, and completes Bug using Bug workflow status', async () => {
    const now = Date.now()
    const queriedCategories: string[] = []
    const statusCategories: string[] = []
    const updatedCalls: { workitemId: string; status?: string }[] = []

    const host = mockHost({
      settings: { organizationId: 'org-1', pageSize: 20 },
      secrets: { 'yunxiao.pat': 'tok-1' },
      storage: {
        'yunxiao.user': { id: 'u-1', name: '张伟' },
        'yunxiao.prefs': {
          activeModule: 'focus',
          projectId: 'proj-1',
          category: 'Req',
          preset: 'all',
          sprintId: null,
          sprintName: null,
          statusIds: [],
          statusNames: {},
          search: '',
          orderBy: 'gmtCreate',
          sort: 'desc',
          viewMode: 'list',
          visibleColumns: [...DEFAULT_VISIBLE_COLUMNS],
          onlyWithWorkspace: false,
          lastOrcaProjectId: null,
          lastAgent: 'claude',
          codeupRepoId: null,
          codeupState: 'opened',
          codeupRole: 'all',
          flowPipelineId: null,
          flowStatusFilter: 'all'
        }
      },
      requests: {
        'yunxiao.getStatus': {
          configured: true,
          organizationId: 'org-1',
          hasToken: true,
          secretsProtection: 'os-keyring' as const,
          user: { id: 'u-1', name: '张伟' },
          pageSize: 20
        },
        'yunxiao.listProjects': {
          ok: true as const,
          data: {
            projects: [{ id: 'proj-1', name: '核心系统', customCode: 'CORE', archived: false }],
            user: { id: 'u-1', name: '张伟' }
          }
        },
        'yunxiao.listStatuses': (input) => {
          statusCategories.push(input.category)
          return {
            ok: true as const,
            data: {
              statuses:
                input.category === 'Bug'
                  ? [{ id: 'bug-done', name: '已解决' }]
                  : [{ id: 'req-done', name: '已完成' }],
              source: 'workflow' as const
            }
          }
        },
        'yunxiao.listSprints': { ok: true as const, data: { sprints: [] } },
        'yunxiao.searchWorkitems': (input) => {
          queriedCategories.push(input.category)
          const item: WorkItemSummary =
            input.category === 'Bug'
              ? {
                  id: 'wi-bug-1',
                  serialNumber: 'CORE-55',
                  subject: '线上崩溃缺陷',
                  statusId: 'bug-open',
                  statusName: '处理中',
                  assignedToId: 'u-1',
                  assignedToName: '张伟',
                  creatorId: 'u-1',
                  creatorName: '张伟',
                  gmtCreate: now,
                  gmtModified: now,
                  sprintName: null,
                  versions: [],
                  labels: [],
                  workitemTypeName: '缺陷',
                  categoryId: 'Bug'
                }
              : {
                  id: 'wi-req-1',
                  serialNumber: 'CORE-56',
                  subject: '共享需求项',
                  statusId: 'req-open',
                  statusName: '进行中',
                  assignedToId: 'u-1',
                  assignedToName: '张伟',
                  creatorId: 'u-1',
                  creatorName: '张伟',
                  gmtCreate: now - 5000,
                  gmtModified: now - 5000,
                  sprintName: null,
                  versions: [],
                  labels: [],
                  workitemTypeName: '需求',
                  categoryId: 'Req'
                }
          return {
            ok: true as const,
            data: {
              items: [item],
              pagination: {
                page: 1,
                perPage: 10,
                total: 1,
                totalPages: 1,
                nextPage: null,
                hasNextPage: false,
                hitWindowLimit: false
              },
              observedStatuses: []
            }
          }
        },
        'yunxiao.updateWorkitem': (input) => {
          updatedCalls.push({ workitemId: input.workitemId, status: input.status })
          return { ok: true as const, data: { updated: true as const } }
        },
        'codeup.listChangeRequests': {
          ok: true as const,
          data: {
            items: [],
            pagination: {
              page: 1,
              perPage: 10,
              total: 0,
              totalPages: 0,
              nextPage: null,
              hasNextPage: false,
              hitWindowLimit: false
            }
          }
        },
        'flow.listPipelineRuns': {
          ok: true as const,
          data: {
            items: [],
            pagination: {
              page: 1,
              perPage: 20,
              total: 0,
              totalPages: 0,
              nextPage: null,
              hasNextPage: false,
              hitWindowLimit: false
            }
          }
        },
        'orca.getWorkspaceState': {
          ok: true as const,
          data: { projects: [], workspaces: [], focusedWorkspaceId: null, links: {} }
        }
      }
    })

    const view = await mount(panel, { host })
    await view.settled()

    assert.ok(queriedCategories.includes('Req'))
    assert.ok(queriedCategories.includes('Task'))
    assert.ok(queriedCategories.includes('Bug'))
    assert.ok(view.find({ text: /线上崩溃缺陷/ }))
    assert.equal(view.findAll({ text: /共享需求项/ }).length, 1)

    // Complete the top item (Bug CORE-55) -> must fetch Bug statuses, NOT reuse Req statuses.
    const firstDone = view.find({ role: 'button', text: '完成' })
    assert.ok(firstDone)
    await view.press(firstDone!)
    assert.ok(statusCategories.includes('Bug'))
    assert.deepEqual(updatedCalls, [{ workitemId: 'wi-bug-1', status: 'bug-done' }])

    assert.deepEqual(view.errors, [])
    assert.deepEqual(view.warnings, [])
    assert.deepEqual(view.refusals, [])
    await view.unmount()
  })
})

async function mountedSettled(view: { settled(): Promise<void> }): Promise<void> {
  await view.settled()
}
