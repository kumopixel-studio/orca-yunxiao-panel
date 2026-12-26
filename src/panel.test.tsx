import { assert, describe, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'
import {
  DEFAULT_VISIBLE_COLUMNS,
  type CodeupChangeRequest,
  type CodeupChangeRequestDetail,
  type FlowPipelineRunDetail,
  type WorkItemDetail,
  type WorkItemSummary
} from './protocol'

const projects = [
  { id: 'proj-1', name: '交易核心系统', customCode: 'CORE', archived: false },
  { id: 'proj-2', name: '研发效能平台', customCode: 'DX', archived: false }
]

const sampleSprints = [
  { id: 'sp-12', name: '2026-S12', status: 'DOING' },
  { id: 'sp-13', name: '2026-S13', status: 'TODO' }
]

const sampleMembers = [
  { userId: 'u-1', name: '张伟' },
  { userId: 'u-2', name: '李娜' }
]

const sampleItems: WorkItemSummary[] = [
  {
    id: 'wi-1',
    serialNumber: 'CORE-101',
    subject: '支持订单批量导出',
    statusId: 'st-doing',
    statusName: '进行中',
    assignedToId: 'u-2',
    assignedToName: '李娜',
    creatorId: 'u-2',
    creatorName: '李娜',
    gmtCreate: 1700000000000,
    gmtModified: 1700086400000,
    sprintName: '2026-S12',
    versions: ['v3.4'],
    labels: [{ id: 'l-1', name: '高优' }],
    workitemTypeName: '需求',
    categoryId: 'Req'
  },
  {
    id: 'wi-2',
    serialNumber: 'CORE-102',
    subject: '修复支付回调重试',
    statusId: 'st-done',
    statusName: '已完成',
    assignedToId: 'u-2',
    assignedToName: '李娜',
    creatorId: 'u-1',
    creatorName: '张伟',
    gmtCreate: 1700010000000,
    gmtModified: 1700090000000,
    sprintName: '2026-S12',
    versions: ['v3.4'],
    labels: [],
    workitemTypeName: '缺陷',
    categoryId: 'Bug'
  }
]

const sampleDetail: WorkItemDetail = {
  ...sampleItems[0],
  description: '## 需求背景\n\n支持导出最多 10000 行 CSV。',
  descriptionFormat: 'MARKDOWN',
  comments: [
    {
      id: 'c-1',
      authorName: '李娜',
      createdAt: 1700086400000,
      content: '接口字段已确认。',
      contentFormat: 'TEXT'
    }
  ],
  commentsError: null
}

const sampleCodeupRepos = [
  {
    id: 'repo-1',
    name: 'orca-repo',
    path: 'orca-repo',
    pathWithNamespace: 'org-1/orca-repo',
    nameWithNamespace: '研发组 / orca-repo',
    webUrl: 'https://codeup.aliyun.com/org-1/orca-repo',
    archived: false
  }
]

const sampleCr: CodeupChangeRequest = {
  localId: '42',
  projectId: 'repo-1',
  projectName: '研发组 / orca-repo',
  title: 'feat: 接入云效 Codeup PR 评审',
  description: '支持 Diff 预览与 Agent Review。',
  sourceBranch: 'feat/codeup',
  targetBranch: 'main',
  status: 'UNDER_REVIEW',
  authorName: '张伟',
  authorId: 'u-1',
  reviewers: [{ userId: 'u-2', name: '李娜', hasReviewed: false, reviewOpinionStatus: null }],
  conflictCheckStatus: 'NO_CONFLICT',
  allRequirementsPass: true,
  ahead: 3,
  behind: 0,
  totalCommentCount: 1,
  unResolvedCommentCount: 0,
  createTime: 1700000000000,
  updateTime: 1700086400000,
  webUrl: null
}

const sampleCrDetail: CodeupChangeRequestDetail = {
  ...sampleCr,
  latestPatchSetBizId: 'ps-9',
  diffs: [
    {
      oldPath: 'src/panel.tsx',
      newPath: 'src/panel.tsx',
      newFile: false,
      deletedFile: false,
      renamedFile: false,
      diff: '@@ -1,2 +1,3 @@\n+export const ok = true',
      truncated: false
    }
  ],
  diffsTruncated: false,
  diffsError: null,
  comments: [
    {
      id: 'cr-c-1',
      authorName: '李娜',
      content: '整体设计不错',
      commentType: 'GLOBAL_COMMENT',
      filePath: null,
      lineNumber: null,
      resolved: false,
      createdAt: 1700086400000
    }
  ],
  commentsError: null
}

const sampleRunDetail: FlowPipelineRunDetail = {
  runId: '108',
  pipelineId: 'pipe-1',
  pipelineName: '核心 CI 流水线',
  status: 'FAIL',
  triggerMode: 1,
  creator: '张伟',
  startTime: 1700000000000,
  endTime: 1700000120000,
  stages: [
    {
      index: '0',
      name: '构建与测试',
      status: 'FAIL',
      jobs: [
        {
          id: 'job-1',
          name: '运行单元测试',
          status: 'FAIL',
          startTime: 1700000000000,
          endTime: 1700000120000
        }
      ]
    }
  ]
}

const basePrefs = {
  activeModule: 'workitems',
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

function createConnectedHost(overrides?: {
  onSearch?: (input: unknown) => unknown
  onCopy?: (input: unknown) => unknown
  onDisconnect?: () => unknown
  extraRequests?: Record<string, unknown>
  prefs?: Record<string, unknown>
}) {
  return mockHost({
    settings: { organizationId: 'org-1', pageSize: 20 },
    secrets: { 'yunxiao.pat': 'pt-fake' },
    storage: {
      'yunxiao.user': { id: 'u-1', name: '张伟' },
      'yunxiao.prefs': {
        ...basePrefs,
        ...(overrides?.prefs ?? {})
      }
    },
    requests: {
      'orca.getWorkspaceState': {
        ok: true,
        data: {
          projects: [
            {
              id: 'orca-proj-1',
              name: 'orca-repo',
              kind: 'git',
              hostId: 'local',
              path: 'C:/repo'
            }
          ],
          workspaces: [
            {
              id: 'ws-existing',
              name: 'main-ws',
              kind: 'worktree',
              projectId: 'orca-proj-1',
              projectName: 'orca-repo',
              branch: 'main',
              hostId: 'local',
              path: 'C:/repo-main'
            }
          ],
          focusedWorkspaceId: 'ws-existing',
          links: {}
        }
      },
      'yunxiao.getStatus': {
        configured: true,
        organizationId: 'org-1',
        hasToken: true,
        secretsProtection: 'os-keyring',
        user: { id: 'u-1', name: '张伟' },
        pageSize: 20
      },
      'yunxiao.listProjects': {
        ok: true,
        data: { projects, user: { id: 'u-1', name: '张伟' } }
      },
      'yunxiao.listSprints': {
        ok: true,
        data: { sprints: sampleSprints }
      },
      'yunxiao.listMembers': {
        ok: true,
        data: { members: sampleMembers }
      },
      'yunxiao.listStatuses': {
        ok: true,
        data: {
          statuses: [
            { id: 'st-doing', name: '进行中' },
            { id: 'st-done', name: '已完成' }
          ],
          source: 'workflow'
        }
      },
      'yunxiao.searchWorkitems': (input) => {
        if (overrides?.onSearch) return overrides.onSearch(input)
        return {
          ok: true,
          data: {
            items: sampleItems,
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
        }
      },
      'yunxiao.getWorkitemDetail': { ok: true, data: sampleDetail },
      'yunxiao.copyText': (input) => {
        if (overrides?.onCopy) return overrides.onCopy(input)
        return { ok: true }
      },
      'yunxiao.disconnect': () => {
        overrides?.onDisconnect?.()
        return { ok: true }
      },
      ...(overrides?.extraRequests ?? {})
    }
  })
}

describe('panel', () => {
  test('shows connect form when unconfigured and disables submit when secrets unavailable', async () => {
    const view = await mount(panel, {
      host: mockHost({
        requests: {
          'yunxiao.getStatus': {
            configured: false,
            organizationId: '',
            hasToken: false,
            secretsProtection: 'unavailable',
            user: null,
            pageSize: 20
          }
        }
      })
    })

    assert.ok(view.find({ text: /无法安全保存令牌/ }))
    const connectBtn = view.find({ role: 'button', text: '连接' })
    assert.ok(connectBtn?.disabled)
    assert.deepEqual(view.errors, [])
    assert.deepEqual(view.warnings, [])
    assert.deepEqual(view.refusals, [])
    await view.unmount()
  })

  test('connect flow clears token field and loads projects and items', async () => {
    let connectPayload: unknown = null
    const host = mockHost({
      requests: {
        'yunxiao.getStatus': {
          configured: false,
          organizationId: '',
          hasToken: false,
          secretsProtection: 'os-keyring',
          user: null,
          pageSize: 20
        },
        'yunxiao.connect': (input) => {
          connectPayload = input
          return {
            ok: true,
            data: { user: { id: 'u-1', name: '张伟' }, projects, organizationId: 'org-1' }
          }
        },
        'yunxiao.listStatuses': {
          ok: true,
          data: { statuses: [{ id: 'st-doing', name: '进行中' }], source: 'workflow' }
        },
        'yunxiao.listSprints': {
          ok: true,
          data: { sprints: sampleSprints }
        },
        'yunxiao.searchWorkitems': {
          ok: true,
          data: {
            items: [sampleItems[0]],
            pagination: {
              page: 1,
              perPage: 20,
              total: 1,
              totalPages: 1,
              nextPage: null,
              hasNextPage: false,
              hitWindowLimit: false
            },
            observedStatuses: [{ id: 'st-doing', name: '进行中' }]
          }
        }
      }
    })

    const view = await mount(panel, { host })
    await view.type({ label: '组织 ID' }, 'org-1', { replace: true })
    await view.type({ label: '个人访问令牌' }, 'pt-input-secret-123456', { replace: true })
    await view.press({ role: 'button', text: '连接' })

    assert.deepEqual(connectPayload, { organizationId: 'org-1', token: 'pt-input-secret-123456' })
    assert.ok(view.find({ text: /CORE-101/ }))
    assert.ok(view.find({ text: /支持订单批量导出/ }))
    assert.equal(view.find({ role: 'button', text: '下一页' }), null)
    assert.ok(view.find({ text: /共 1 条/ }))
    assert.deepEqual(view.errors, [])
    assert.deepEqual(view.warnings, [])
    assert.deepEqual(view.refusals, [])
    await view.unmount()
  })

  test('switches tabs, presets, sprint filter, status filter, and search with removable tags', async () => {
    const calls: Record<string, unknown>[] = []
    const host = createConnectedHost({
      onSearch: (input) => {
        calls.push(input as Record<string, unknown>)
        return {
          ok: true,
          data: {
            items: sampleItems,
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
        }
      }
    })

    const view = await mount(panel, { host })
    await view.press({ role: 'button', text: '缺陷' })
    assert.equal(calls.at(-1)?.category, 'Bug')

    await view.press({ role: 'button', text: '分配给我' })
    assert.equal(calls.at(-1)?.preset, 'assignedToMe')
    assert.ok(view.find({ role: 'button', text: '预设: 分配给我' }))

    await view.press({ role: 'button', text: '筛选' })
    await view.select({ label: '迭代筛选' }, 'sp-12')
    assert.equal(calls.at(-1)?.sprintId, 'sp-12')
    assert.ok(view.find({ role: 'button', text: '迭代: 2026-S12' }))

    await view.select({ label: '状态筛选' }, 'st-doing')
    assert.deepEqual(calls.at(-1)?.statusIds, ['st-doing'])
    assert.ok(view.find({ role: 'button', text: '状态: 进行中' }))
    assert.ok(view.find({ role: 'button', text: '筛选 · 2' }))

    await view.type({ label: '按标题搜索' }, '导出', { replace: true, submit: true })
    assert.equal(calls.at(-1)?.search, '导出')
    assert.ok(view.find({ role: 'button', text: '标题: 导出' }))

    await view.press({ role: 'button', text: '清空筛选' })
    assert.equal(calls.at(-1)?.preset, 'all')
    assert.equal(calls.at(-1)?.sprintId, null)
    assert.deepEqual(calls.at(-1)?.statusIds, [])
    assert.equal(calls.at(-1)?.search, '')

    assert.deepEqual(view.errors, [])
    assert.deepEqual(view.warnings, [])
    assert.deepEqual(view.refusals, [])
    await view.unmount()
  })

  test('opens detail, updates status and assignee, posts comment, copies serial number, and returns', async () => {
    const copied: string[] = []
    let postedComment = ''
    const updateCalls: Record<string, unknown>[] = []
    const host = createConnectedHost({
      onCopy: (input) => {
        copied.push((input as { text: string }).text)
        return { ok: true }
      },
      extraRequests: {
        'yunxiao.createComment': (input: unknown) => {
          postedComment = (input as { content: string }).content
          return { ok: true, data: { id: 'c-new' } }
        },
        'yunxiao.updateWorkitem': (input: unknown) => {
          updateCalls.push(input as Record<string, unknown>)
          return { ok: true, data: { updated: true } }
        }
      }
    })

    const view = await mount(panel, { host })
    await view.press({ label: '复制编号 CORE-101' })
    assert.deepEqual(copied, ['CORE-101'])
    assert.ok(view.find({ text: /已复制编号：CORE-101/ }))
    await view.press({ label: '关闭提示' })
    assert.equal(view.find({ text: /已复制编号：CORE-101/ }), null)

    await view.press({ text: '支持订单批量导出' })
    assert.ok(view.find({ text: /支持导出最多 10000 行 CSV/ }))
    assert.ok(view.find({ text: /接口字段已确认/ }))
    assert.ok(view.find({ role: 'button', text: '创建工作区' }))

    await view.select({ label: '修改状态' }, 'st-done')
    assert.equal(updateCalls.at(-1)?.status, 'st-done')

    await view.press({ role: 'button', text: '指派给我' })
    assert.equal(updateCalls.at(-1)?.assignedTo, 'u-1')

    await view.type({ label: '评论内容' }, '补充一条测试评论', { replace: true })
    await view.press({ role: 'button', text: '发表评论' })
    assert.equal(postedComment, '补充一条测试评论')

    await view.press({ role: 'button', text: '← 返回列表' })
    assert.ok(view.find({ text: /CORE-102/ }))
    assert.deepEqual(view.errors, [])
    assert.deepEqual(view.warnings, [])
    assert.deepEqual(view.refusals, [])
    await view.unmount()
  })

  test('creates Orca workspace with agent, shows linked badge, and filters by linked workspaces', async () => {
    let createdReq: Record<string, unknown> | null = null
    let openedWsId = ''
    let storedLinks: Record<string, unknown> = {}
    const host = createConnectedHost({
      extraRequests: {
        'orca.getWorkspaceState': () => ({
          ok: true,
          data: {
            projects: [
              { id: 'op-1', name: 'orca-repo', kind: 'git', hostId: 'local', path: 'C:/repo' }
            ],
            workspaces: [
              {
                id: 'ws-1',
                name: 'main',
                kind: 'worktree',
                projectId: 'op-1',
                projectName: 'orca-repo',
                branch: 'main',
                hostId: 'local',
                path: 'C:/repo'
              }
            ],
            focusedWorkspaceId: 'ws-1',
            links: storedLinks
          }
        }),
        'orca.createWorkspaceFromWorkitem': (input: unknown) => {
          createdReq = input as Record<string, unknown>
          storedLinks = {
            'wi-1': [
              {
                workspaceId: 'ws-core-101',
                name: 'feat/CORE-101',
                branch: 'feat/CORE-101',
                projectName: 'orca-repo',
                linkedAt: Date.now()
              }
            ]
          }
          return {
            ok: true,
            data: {
              workspaceId: 'ws-core-101',
              terminalId: 't-1',
              link: {
                workspaceId: 'ws-core-101',
                name: 'feat/CORE-101',
                branch: 'feat/CORE-101',
                projectName: 'orca-repo',
                linkedAt: Date.now()
              },
              links: storedLinks
            }
          }
        },
        'orca.openWorkspace': (input: unknown) => {
          openedWsId = (input as { workspaceId: string }).workspaceId
          return { ok: true, data: { opened: true } }
        }
      }
    })

    const view = await mount(panel, { host })
    await view.press({ label: '创建工作区 CORE-101' })
    assert.ok(view.find({ text: /工作区与 Agent/ }))
    await view.press({ role: 'button', text: '创建工作区并启动 Agent' })

    assert.equal(createdReq?.workitemId, 'wi-1')
    assert.equal(createdReq?.name, 'feat/CORE-101')
    assert.equal(createdReq?.agent, 'claude')
    assert.ok(view.find({ role: 'button', text: '打开工作区: feat/CORE-101' }))

    await view.press({ role: 'button', text: '打开工作区: feat/CORE-101' })
    assert.equal(openedWsId, 'ws-core-101')

    await view.press({ role: 'button', text: '已关联' })
    assert.ok(view.find({ text: /CORE-101/ }))
    assert.equal(view.find({ text: /CORE-102/ }), null)

    assert.deepEqual(view.errors, [])
    assert.deepEqual(view.warnings, [])
    assert.deepEqual(view.refusals, [])
    await view.unmount()
  })

  test('preserves draft on cancel, selects and searches assignee, and clears draft after creating workitem', async () => {
    let createdPayload: Record<string, unknown> | null = null
    let searchedMemberQuery = ''
    const host = createConnectedHost({
      extraRequests: {
        'yunxiao.listMembers': (input: unknown) => {
          const query = (input as { query?: string } | undefined)?.query ?? ''
          if (query) {
            searchedMemberQuery = query
            return { ok: true, data: { members: [{ userId: 'u-3', name: '王五' }] } }
          }
          return { ok: true, data: { members: sampleMembers } }
        },
        'yunxiao.listWorkitemTypes': {
          ok: true,
          data: { types: [{ id: 'type-req', name: '产品需求', categoryId: 'Req', defaultType: true }] }
        },
        'yunxiao.createWorkitem': (input: unknown) => {
          createdPayload = input as Record<string, unknown>
          return {
            ok: true,
            data: { ...sampleItems[0], id: 'wi-created', serialNumber: 'CORE-888', subject: '新功能需求' }
          }
        },
        'yunxiao.getWorkitemDetail': {
          ok: true,
          data: { ...sampleDetail, id: 'wi-created', serialNumber: 'CORE-888', subject: '新功能需求' }
        }
      }
    })

    const view = await mount(panel, { host })
    await view.press({ role: 'button', text: '新建' })
    await view.type({ label: '标题' }, '草稿标题', { replace: true })
    await view.select({ label: '负责人' }, 'u-2')
    await view.press({ role: 'button', text: '← 取消' })

    await view.press({ role: 'button', text: '新建' })
    assert.equal(view.valueOf({ label: '标题' }), '草稿标题')
    assert.equal(view.valueOf({ label: '负责人' }), 'u-2')

    await view.type({ label: '搜索负责人' }, '王五', { replace: true, submit: true })
    assert.equal(searchedMemberQuery, '王五')
    await view.select({ label: '负责人' }, 'u-3')

    await view.type({ label: '标题' }, '新功能需求', { replace: true })
    await view.press({ role: 'button', text: '创建工作项' })
    assert.equal(createdPayload?.subject, '新功能需求')
    assert.equal(createdPayload?.assignedTo, 'u-3')
    assert.ok(view.find({ text: /CORE-888/ }))

    await view.press({ role: 'button', text: '← 返回列表' })
    await view.press({ role: 'button', text: '新建' })
    assert.equal(view.valueOf({ label: '标题' }), '')
    assert.equal(view.valueOf({ label: '负责人' }), 'u-1')

    assert.deepEqual(view.errors, [])
    assert.deepEqual(view.warnings, [])
    assert.deepEqual(view.refusals, [])
    await view.unmount()
  })

  test('switches to Codeup PR module, views PR detail, comments, reviews, merges, launches Agent Review, and creates PR', async () => {
    let postedCrComment = ''
    let reviewedReq: Record<string, unknown> | null = null
    let mergedReq: Record<string, unknown> | null = null
    let launchedAgentReq: Record<string, unknown> | null = null
    let createdCrReq: Record<string, unknown> | null = null
    const host = createConnectedHost({
      extraRequests: {
        'codeup.listRepos': {
          ok: true,
          data: {
            repos: sampleCodeupRepos,
            matchedRepoId: 'repo-1',
            focusedBranch: 'feat/codeup'
          }
        },
        'codeup.listBranches': {
          ok: true,
          data: {
            branches: [
              { name: 'main', defaultBranch: true, protectedBranch: true },
              { name: 'feat/codeup', defaultBranch: false, protectedBranch: false }
            ]
          }
        },
        'codeup.listChangeRequests': {
          ok: true,
          data: {
            items: [sampleCr],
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
        'codeup.getChangeRequestDetail': { ok: true, data: sampleCrDetail },
        'codeup.createChangeRequestComment': (input: unknown) => {
          postedCrComment = (input as { content: string }).content
          return { ok: true, data: { id: 'cm-new' } }
        },
        'codeup.reviewChangeRequest': (input: unknown) => {
          reviewedReq = input as Record<string, unknown>
          return { ok: true, data: { ok: true } }
        },
        'codeup.mergeChangeRequest': (input: unknown) => {
          mergedReq = input as Record<string, unknown>
          return { ok: true, data: { ...sampleCr, status: 'MERGED' } }
        },
        'codeup.createChangeRequest': (input: unknown) => {
          createdCrReq = input as Record<string, unknown>
          return { ok: true, data: { ...sampleCr, localId: '43', title: '新建的测试 PR' } }
        },
        'orca.launchAgentInWorkspace': (input: unknown) => {
          launchedAgentReq = input as Record<string, unknown>
          return { ok: true, data: { terminalId: 'term-review', links: {} } }
        }
      }
    })

    const view = await mount(panel, { host })
    await view.select({ label: '云效模块' }, 'pr')

    assert.ok(view.find({ text: /已匹配仓库/ }))
    assert.ok(view.find({ text: /feat: 接入云效 Codeup PR 评审/ }))

    await view.press({ text: 'feat: 接入云效 Codeup PR 评审' })
    assert.ok(view.find({ text: /评审人（1）/ }))
    assert.ok(view.find({ text: /待评审/ }))

    // Review PASS inside collapsible on overview tab.
    await view.toggle({ label: '代码评审（通过 / 不通过）' })
    await view.press({ role: 'button', text: '评审通过' })
    assert.equal(reviewedReq?.opinion, 'PASS')

    // Merge requires explicit confirmation checkbox.
    await view.toggle({ label: '合并 PR（不可逆操作）' })
    assert.equal(view.find({ role: 'button', text: '合并 PR' })?.disabled, true)
    await view.toggle({ label: '我确认执行合并操作' })
    await view.press({ role: 'button', text: '合并 PR' })
    assert.equal(mergedReq?.mergeType, 'no-fast-forward')

    // Diffs tab.
    await view.select({ label: 'PR 详情视图' }, 'diffs')
    assert.ok(view.find({ text: /src\/panel\.tsx/ }))

    // Comments tab.
    await view.select({ label: 'PR 详情视图' }, 'comments')
    assert.ok(view.find({ text: /整体设计不错/ }))
    await view.type({ label: 'PR 评论内容' }, '补充一条 PR 评论', { replace: true })
    await view.press({ role: 'button', text: '发表 PR 评论' })
    assert.equal(postedCrComment, '补充一条 PR 评论')

    await view.press({ role: 'button', text: '让 Agent Review' })
    assert.ok(view.find({ text: /PR #42/ }))
    await view.press({ role: 'button', text: '启动 Agent' })
    assert.equal(launchedAgentReq?.recordLink, false)
    assert.ok(String(launchedAgentReq?.prompt).includes('Code Review: PR #42'))

    await view.press({ role: 'button', text: '← 返回 PR 列表' })
    await view.press({ role: 'button', text: '新建 PR' })
    await view.type({ label: 'PR 标题' }, '新建的测试 PR', { replace: true })
    await view.press({ role: 'button', text: '创建 PR' })
    assert.equal(createdCrReq?.title, '新建的测试 PR')
    assert.equal(createdCrReq?.sourceBranch, 'feat/codeup')
    assert.equal(createdCrReq?.targetBranch, 'main')

    assert.deepEqual(view.errors, [])
    assert.deepEqual(view.warnings, [])
    assert.deepEqual(view.refusals, [])
    await view.unmount()
  })

  test('switches to Flow Pipeline module, supports all-pipelines view, views run detail and job log, and launches Agent debug', async () => {
    let triggeredReq: Record<string, unknown> | null = null
    let retriedJobId = ''
    let launchedDebugReq: Record<string, unknown> | null = null
    const runQueryCalls: Record<string, unknown>[] = []
    const host = createConnectedHost({
      extraRequests: {
        'flow.listPipelines': {
          ok: true,
          data: {
            items: [
              { id: 'pipe-1', name: '核心 CI 流水线', createTime: 1700000000000 },
              { id: 'pipe-2', name: '灰度发布流水线', createTime: 1700000001000 }
            ],
            pagination: {
              page: 1,
              perPage: 30,
              total: 2,
              totalPages: 1,
              nextPage: null,
              hasNextPage: false,
              hitWindowLimit: false
            },
            focusedBranch: 'feat/ci-fix'
          }
        },
        'flow.listPipelineRuns': (input: unknown) => {
          const req = input as Record<string, unknown>
          runQueryCalls.push(req)
          const allRuns = [
            {
              runId: '108',
              pipelineId: 'pipe-1',
              pipelineName: '核心 CI 流水线',
              status: 'FAIL',
              triggerMode: 1,
              creator: '张伟',
              startTime: 1700000000000,
              endTime: 1700000120000
            },
            {
              runId: '205',
              pipelineId: 'pipe-2',
              pipelineName: '灰度发布流水线',
              status: 'SUCCESS',
              triggerMode: 3,
              creator: '李娜',
              startTime: 1699999900000,
              endTime: 1699999980000
            }
          ]
          const filtered = req.pipelineId
            ? allRuns.filter((r) => r.pipelineId === req.pipelineId)
            : allRuns
          return {
            ok: true,
            data: {
              items: filtered,
              pagination: {
                page: 1,
                perPage: 15,
                total: filtered.length,
                totalPages: 1,
                nextPage: null,
                hasNextPage: false,
                hitWindowLimit: false
              }
            }
          }
        },
        'flow.triggerPipelineRun': (input: unknown) => {
          triggeredReq = input as Record<string, unknown>
          return { ok: true, data: { runId: '109' } }
        },
        'flow.getPipelineRunDetail': { ok: true, data: sampleRunDetail },
        'flow.getPipelineJobLog': {
          ok: true,
          data: { content: 'FAIL src/calc.test.ts\nExpected 2 to equal 3', truncated: false, more: false }
        },
        'flow.retryPipelineJob': (input: unknown) => {
          retriedJobId = (input as { jobId: string }).jobId
          return { ok: true, data: { ok: true } }
        },
        'orca.launchAgentInWorkspace': (input: unknown) => {
          launchedDebugReq = input as Record<string, unknown>
          return { ok: true, data: { terminalId: 'term-debug', links: {} } }
        }
      }
    })

    const view = await mount(panel, { host })
    await view.select({ label: '云效模块' }, 'pipelines')
    // Default is 全部流水线 and shows runs from both pipelines.
    assert.equal(view.valueOf({ label: '选择流水线' }), '__all__')
    assert.equal(runQueryCalls.at(-1)?.pipelineId, null)
    assert.deepEqual(runQueryCalls.at(-1)?.pipelineIds, ['pipe-1', 'pipe-2'])
    assert.ok(view.find({ text: /核心 CI 流水线 #108/ }))
    assert.ok(view.find({ text: /灰度发布流水线 #205/ }))

    // Switch to a single pipeline, then back to 全部流水线.
    await view.select({ label: '选择流水线' }, 'pipe-1')
    assert.equal(runQueryCalls.at(-1)?.pipelineId, 'pipe-1')
    assert.equal(view.find({ text: /灰度发布流水线 #205/ }), null)
    await view.select({ label: '选择流水线' }, '__all__')
    assert.equal(runQueryCalls.at(-1)?.pipelineId, null)
    assert.ok(view.find({ text: /灰度发布流水线 #205/ }))

    await view.press({ text: '核心 CI 流水线 #108' })
    assert.ok(view.find({ text: /运行单元测试/ }))

    await view.press({ role: 'button', text: '查看日志' })
    assert.ok(view.find({ text: /Expected 2 to equal 3/ }))
    await view.press({ role: 'button', text: '收起日志' })
    assert.equal(view.find({ text: /Expected 2 to equal 3/ }), null)
    await view.press({ role: 'button', text: '查看日志' })
    assert.ok(view.find({ text: /Expected 2 to equal 3/ }))

    await view.press({ role: 'button', text: '重试' })
    assert.equal(retriedJobId, 'job-1')

    await view.press({ role: 'button', text: '让 Agent 排查报错' })
    assert.ok(view.find({ text: /流水线 #108/ }))
    await view.press({ role: 'button', text: '启动 Agent' })
    assert.equal(launchedDebugReq?.recordLink, false)
    assert.ok(String(launchedDebugReq?.prompt).includes('Expected 2 to equal 3'))

    // Verify manual trigger flow works from 全部流水线 view with target pipeline selector.
    await view.press({ role: 'button', text: '← 返回流水线列表' })
    await view.toggle({ label: '手动触发运行' })
    assert.equal(view.valueOf({ label: '目标流水线' }), 'pipe-1')
    await view.select({ label: '目标流水线' }, 'pipe-2')
    await view.press({ role: 'button', text: '触发运行' })
    assert.equal(triggeredReq?.pipelineId, 'pipe-2')
    assert.equal(triggeredReq?.branch, 'feat/ci-fix')

    assert.deepEqual(view.errors, [])
    assert.deepEqual(view.warnings, [])
    assert.deepEqual(view.refusals, [])
    await view.unmount()
  })

  test('supports table and grouped view modes and persists column selection across remount', async () => {
    const host = createConnectedHost()
    const view = await mount(panel, { host })

    await view.press({ label: '视图与列设置' })
    await view.toggle({ label: '迭代' })
    await view.select({ label: '视图' }, 'table')
    assert.ok(view.find({ label: '工作项表格' }))
    assert.ok(view.columnsOf({ label: '工作项表格' }).includes('sprint'))

    await view.select({ label: '视图' }, 'grouped')
    assert.ok(view.find({ text: /进行中（1）/ }))
    assert.ok(view.find({ text: /已完成（1）/ }))

    const savedPrefs = host.data().storage['yunxiao.prefs'] as Record<string, unknown>
    assert.equal(savedPrefs.viewMode, 'grouped')
    assert.ok((savedPrefs.visibleColumns as string[]).includes('sprint'))
    assert.deepEqual(view.errors, [])
    assert.deepEqual(view.warnings, [])
    assert.deepEqual(view.refusals, [])
    await view.unmount()

    const remounted = await mount(panel, { host })
    const afterPrefs = host.data().storage['yunxiao.prefs'] as Record<string, unknown>
    assert.equal(afterPrefs.viewMode, 'grouped')
    assert.ok(remounted.find({ text: /进行中（1）/ }))
    assert.deepEqual(remounted.errors, [])
    assert.deepEqual(remounted.warnings, [])
    assert.deepEqual(remounted.refusals, [])
    await remounted.unmount()
  })

  test('prompts re-auth on 401 and returns to connect form on disconnect', async () => {
    let disconnected = false
    const host = createConnectedHost({
      onSearch: () => ({
        ok: false,
        error: { code: 'unauthorized', message: '令牌无效或已过期，请重新填写令牌', retryable: false }
      }),
      onDisconnect: () => {
        disconnected = true
      }
    })

    const view = await mount(panel, { host })
    assert.ok(view.find({ text: /请重新填写令牌/ }))
    await view.press({ role: 'button', text: '返回列表' })
    await view.press({ label: '连接与账号' })
    await view.press({ role: 'button', text: '断开连接' })
    assert.equal(disconnected, false)
    await view.press({ role: 'button', text: '确认断开' })
    assert.equal(disconnected, true)
    assert.ok(view.find({ role: 'button', text: '连接' }))
    assert.deepEqual(view.errors, [])
    assert.deepEqual(view.warnings, [])
    assert.deepEqual(view.refusals, [])
    await view.unmount()
  })

  test('supports PR external open, reviewer badges, and inline branch conflict validation', async () => {
    const crWithUrl: CodeupChangeRequestDetail = {
      ...sampleCrDetail,
      webUrl: 'https://codeup.aliyun.com/org-1/orca-repo/change/42',
      reviewers: [
        { userId: 'u-2', name: '李娜', hasReviewed: true, reviewOpinionStatus: 'PASS' },
        { userId: 'u-3', name: '王五', hasReviewed: false, reviewOpinionStatus: null }
      ]
    }
    const host = createConnectedHost({
      extraRequests: {
        'codeup.listRepos': {
          ok: true,
          data: { repos: sampleCodeupRepos, matchedRepoId: 'repo-1', focusedBranch: 'feat/codeup' }
        },
        'codeup.listBranches': {
          ok: true,
          data: {
            branches: [
              { name: 'main', defaultBranch: true, protectedBranch: true },
              { name: 'feat/codeup', defaultBranch: false, protectedBranch: false }
            ]
          }
        },
        'codeup.listChangeRequests': {
          ok: true,
          data: {
            items: [crWithUrl],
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
        'codeup.getChangeRequestDetail': { ok: true, data: crWithUrl }
      },
      prefs: { activeModule: 'pr' }
    })

    const view = await mount(panel, { host })
    await view.press({ text: 'feat: 接入云效 Codeup PR 评审' })
    assert.ok(view.find({ text: /已通过/ }))
    assert.ok(view.find({ text: /待评审/ }))

    await view.press({ label: '在浏览器打开 PR' })
    const extCalls = host.callsOf('shell.openExternal')
    assert.equal(extCalls.length, 1)
    assert.deepEqual(extCalls[0], { url: 'https://codeup.aliyun.com/org-1/orca-repo/change/42' })

    await view.press({ role: 'button', text: '← 返回 PR 列表' })
    await view.press({ role: 'button', text: '新建 PR' })
    await view.select({ label: '源分支' }, 'main')
    assert.ok(view.find({ text: /源分支与目标分支不能相同/ }))
    assert.equal(view.find({ role: 'button', text: '创建 PR' })?.disabled, true)

    assert.deepEqual(view.errors, [])
    assert.deepEqual(view.warnings, [])
    assert.deepEqual(view.refusals, [])
    await view.unmount()
  })

  test('validates branch names, resets prompt, clears stale list on project switch, and syncs workspace events', async () => {
    let secondProjectResolved = false
    const host = createConnectedHost({
      onSearch: (input) => {
        const req = input as { projectId: string }
        if (req.projectId === 'proj-2') {
          secondProjectResolved = true
          return {
            ok: true,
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
              },
              observedStatuses: []
            }
          }
        }
        return {
          ok: true,
          data: {
            items: sampleItems,
            pagination: {
              page: 1,
              perPage: 20,
              total: 2,
              totalPages: 1,
              nextPage: null,
              hasNextPage: false,
              hitWindowLimit: false
            },
            observedStatuses: [{ id: 'st-doing', name: '进行中' }]
          }
        }
      }
    })

    const view = await mount(panel, { host })
    await view.emit('workspace.changed', {
      context: { workspaceId: 'ws-existing', branch: 'feat/live-sync', displayName: 'main-ws', terminals: [] }
    })

    await view.press({ label: '创建工作区 CORE-101' })
    await view.type({ label: '工作区 / 分支名' }, 'feat/bad name..', { replace: true })
    assert.ok(view.find({ text: /分支名不能包含空白或控制字符|分支名包含非法字符/ }))
    assert.equal(view.find({ role: 'button', text: '创建工作区并启动 Agent' })?.disabled, true)

    await view.type({ label: '初始 Prompt' }, '自定义 prompt', { replace: true })
    await view.press({ role: 'button', text: '重置默认' })
    assert.ok(String(view.valueOf({ label: '初始 Prompt' })).includes('CORE-101'))
    await view.press({ role: 'button', text: '← 返回' })

    // Switching project clears stale CORE-101 items.
    await view.select({ label: '项目' }, 'proj-2')
    assert.equal(secondProjectResolved, true)
    assert.equal(view.find({ text: /CORE-101/ }), null)

    assert.deepEqual(view.errors, [])
    assert.deepEqual(view.warnings, [])
    assert.deepEqual(view.refusals, [])
    await view.unmount()
  })

  test('confirms before stopping running Flow job, preserves log on refresh, and toggles auto-refresh cleanly', async () => {
    const stoppedJobs: string[] = []
    let logCalls = 0
    const runningDetail: FlowPipelineRunDetail = {
      ...sampleRunDetail,
      status: 'RUNNING',
      endTime: null,
      stages: [
        {
          index: '0',
          name: '构建阶段',
          status: 'RUNNING',
          jobs: [
            {
              id: 'job-run',
              name: '编译服务',
              status: 'RUNNING',
              startTime: Date.now() - 30000,
              endTime: null
            }
          ]
        }
      ]
    }
    const host = createConnectedHost({
      prefs: { activeModule: 'pipelines', flowPipelineId: 'pipe-1' },
      extraRequests: {
        'flow.listPipelines': {
          ok: true,
          data: {
            items: [{ id: 'pipe-1', name: '核心 CI 流水线', createTime: 1700000000000 }],
            pagination: {
              page: 1,
              perPage: 30,
              total: 1,
              totalPages: 1,
              nextPage: null,
              hasNextPage: false,
              hitWindowLimit: false
            },
            focusedBranch: 'main'
          }
        },
        'flow.listPipelineRuns': {
          ok: true,
          data: {
            items: [
              {
                runId: '108',
                pipelineId: 'pipe-1',
                pipelineName: '核心 CI 流水线',
                status: 'RUNNING',
                triggerMode: 1,
                creator: '张伟',
                startTime: Date.now() - 30000,
                endTime: null
              }
            ],
            pagination: {
              page: 1,
              perPage: 15,
              total: 1,
              totalPages: 1,
              nextPage: null,
              hasNextPage: false,
              hitWindowLimit: false
            }
          }
        },
        'flow.getPipelineRunDetail': { ok: true, data: runningDetail },
        'flow.getPipelineJobLog': () => {
          logCalls += 1
          return {
            ok: true,
            data: { content: `log snapshot #${logCalls}`, truncated: false, more: true }
          }
        },
        'flow.stopPipelineJob': (input: unknown) => {
          stoppedJobs.push((input as { jobId: string }).jobId)
          return { ok: true, data: { ok: true } }
        }
      }
    })

    const view = await mount(panel, { host })
    await view.press({ text: '核心 CI 流水线 #108' })
    assert.ok(view.find({ label: '每 10 秒自动刷新' }))

    // Toggle auto-refresh on then off cleanly.
    await view.toggle({ label: '每 10 秒自动刷新' })
    assert.equal(view.valueOf({ label: '每 10 秒自动刷新' }), true)
    await view.toggle({ label: '每 10 秒自动刷新' })
    assert.equal(view.valueOf({ label: '每 10 秒自动刷新' }), false)

    // Load job log and refresh run detail (log stays visible via stale-while-revalidate).
    await view.press({ role: 'button', text: '查看日志' })
    assert.ok(view.find({ text: /log snapshot #1/ }))
    await view.press({ label: '刷新运行详情' })
    assert.ok(view.find({ text: /log snapshot #1/ }))

    // 2-step confirmation for stopping a running job.
    await view.press({ role: 'button', text: '终止' })
    assert.ok(view.find({ text: /确认终止任务「编译服务」？/ }))
    await view.press({ role: 'button', text: '取消' })
    assert.equal(stoppedJobs.length, 0)

    await view.press({ role: 'button', text: '终止' })
    await view.press({ role: 'button', text: '确认终止' })
    assert.deepEqual(stoppedJobs, ['job-run'])

    assert.deepEqual(view.errors, [])
    assert.deepEqual(view.warnings, [])
    assert.deepEqual(view.refusals, [])
    await view.unmount()
  })

  test('Phase 1: context bar stays hidden on main, detects feature branch, creates linked PR with comment, and shows linked workitem', async () => {
    let createdCrPayload: Record<string, unknown> | null = null
    let postedCommentPayload: Record<string, unknown> | null = null
    const host = createConnectedHost({
      extraRequests: {
        'orca.getWorkspaceState': {
          ok: true,
          data: {
            projects: [
              { id: 'orca-proj-1', name: 'orca-repo', kind: 'git', hostId: 'local', path: 'C:/repo' }
            ],
            workspaces: [
              {
                id: 'ws-main',
                name: 'main-ws',
                kind: 'worktree',
                projectId: 'orca-proj-1',
                projectName: 'orca-repo',
                branch: 'main',
                hostId: 'local',
                path: 'C:/repo-main'
              },
              {
                id: 'ws-feat',
                name: 'feat-core-101',
                kind: 'worktree',
                projectId: 'orca-proj-1',
                projectName: 'orca-repo',
                branch: 'feat/CORE-101',
                hostId: 'local',
                path: 'C:/repo-feat'
              }
            ],
            focusedWorkspaceId: 'ws-main',
            links: {}
          }
        },
        'codeup.listRepos': {
          ok: true,
          data: {
            repos: sampleCodeupRepos,
            matchedRepoId: 'repo-1',
            focusedBranch: 'feat/CORE-101'
          }
        },
        'codeup.listBranches': {
          ok: true,
          data: {
            branches: [
              { name: 'main', defaultBranch: true, protectedBranch: true },
              { name: 'feat/CORE-101', defaultBranch: false, protectedBranch: false }
            ]
          }
        },
        'codeup.listChangeRequests': {
          ok: true,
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
        'codeup.createChangeRequest': (input: unknown) => {
          createdCrPayload = input as Record<string, unknown>
          return {
            ok: true,
            data: {
              ...sampleCr,
              localId: '99',
              title: String((input as { title: string }).title),
              sourceBranch: 'feat/CORE-101',
              targetBranch: 'main'
            }
          }
        },
        'codeup.getChangeRequestDetail': {
          ok: true,
          data: {
            ...sampleCrDetail,
            localId: '99',
            title: 'feat(CORE-101): 支持订单批量导出',
            sourceBranch: 'feat/CORE-101',
            targetBranch: 'main'
          }
        },
        'yunxiao.createComment': (input: unknown) => {
          postedCommentPayload = input as Record<string, unknown>
          return { ok: true, data: { id: 'cm-link-1' } }
        }
      }
    })

    const view = await mount(panel, { host })
    // Hidden on main with no links.
    assert.equal(view.find({ role: 'button', text: '查看需求' }), null)

    // Switch focused workspace to feature branch feat/CORE-101 -> infers CORE-101!
    await view.emit('workspace.changed', {
      context: { workspaceId: 'ws-feat', branch: 'feat/CORE-101', displayName: 'feat-core-101', terminals: [] }
    })
    assert.ok(view.find({ role: 'button', text: '查看需求' }))
    assert.ok(view.find({ role: 'button', text: '发起 PR' }))

    // Click 发起 PR from context bar -> prefilled title/desc + workitem context box.
    await view.press({ role: 'button', text: '发起 PR' })
    assert.equal(view.valueOf({ label: 'PR 标题' }), 'feat(CORE-101): 支持订单批量导出')
    assert.ok(view.find({ text: /关联工作项：/ }))
    await view.toggle({ label: '创建 PR 后在工作项下发表关联评论' })
    await view.press({ role: 'button', text: '创建 PR' })

    assert.equal(createdCrPayload?.sourceBranch, 'feat/CORE-101')
    assert.equal(postedCommentPayload?.workitemId, 'wi-1')
    assert.ok(String(postedCommentPayload?.content).includes('PR #99'))
    // Lands on PR detail showing linked workitem!
    assert.ok(view.find({ text: /关联工作项/ }))
    assert.ok(view.find({ role: 'button', text: '查看工作项' }))
    // PR link persisted in storage.
    const savedPrLinks = host.data().storage['yunxiao.prLinks'] as Record<string, unknown[]>
    assert.equal(savedPrLinks['wi-1'].length, 1)

    assert.deepEqual(view.errors, [])
    assert.deepEqual(view.warnings, [])
    assert.deepEqual(view.refusals, [])
    await view.unmount()
  })

  test('Phase 1: workspace composer opt-in sync updates workitem status and assignee and persists pref', async () => {
    const updateCalls: Record<string, unknown>[] = []
    const host = createConnectedHost({
      onSearch: () => ({
        ok: true,
        data: {
          items: [
            {
              ...sampleItems[0],
              statusId: 'st-todo',
              statusName: '待处理',
              assignedToId: 'u-2',
              assignedToName: '李娜'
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
          },
          observedStatuses: [
            { id: 'st-todo', name: '待处理' },
            { id: 'st-doing', name: '进行中' },
            { id: 'st-done', name: '已完成' }
          ]
        }
      }),
      extraRequests: {
        'orca.createWorkspaceFromWorkitem': () => ({
          ok: true,
          data: {
            workspaceId: 'ws-sync-1',
            terminalId: 't-1',
            link: {
              workspaceId: 'ws-sync-1',
              name: 'feat/CORE-101',
              branch: 'feat/CORE-101',
              projectName: 'orca-repo',
              linkedAt: Date.now(),
              workitemSerial: 'CORE-101',
              workitemSubject: '支持订单批量导出'
            },
            links: {}
          }
        }),
        'yunxiao.updateWorkitem': (input: unknown) => {
          updateCalls.push(input as Record<string, unknown>)
          return { ok: true, data: { updated: true } }
        }
      }
    })

    const view = await mount(panel, { host })
    await view.press({ label: '创建工作区 CORE-101' })
    await view.toggle({ label: /同时将工作项设为「进行中」并指派给我/ })
    await view.press({ role: 'button', text: '创建工作区并启动 Agent' })

    assert.equal(updateCalls.length, 1)
    assert.deepEqual(updateCalls[0], {
      workitemId: 'wi-1',
      status: 'st-doing',
      assignedTo: 'u-1'
    })
    const savedPrefs = host.data().storage['yunxiao.prefs'] as Record<string, unknown>
    assert.equal(savedPrefs.syncWorkitemOnStart, true)

    assert.deepEqual(view.errors, [])
    assert.deepEqual(view.warnings, [])
    assert.deepEqual(view.refusals, [])
    await view.unmount()
  })

  test('Phase 1: PR detail fixes unresolved inline comments with Agent and shows post-merge completion bar', async () => {
    let launchedPrompt = ''
    let followupUpdate: Record<string, unknown> | null = null
    let followupComment: Record<string, unknown> | null = null
    const prWithInline: CodeupChangeRequestDetail = {
      ...sampleCrDetail,
      sourceBranch: 'feat/CORE-101',
      title: 'feat(CORE-101): 支持订单批量导出',
      comments: [
        {
          id: 'ic-1',
          authorName: '李娜',
          content: '请补充空数组边界检查',
          commentType: 'INLINE_COMMENT',
          filePath: 'src/export.ts',
          lineNumber: 28,
          resolved: false,
          createdAt: 1700086400000
        }
      ]
    }
    const host = createConnectedHost({
      prefs: { activeModule: 'pr' },
      extraRequests: {
        'codeup.listRepos': {
          ok: true,
          data: { repos: sampleCodeupRepos, matchedRepoId: 'repo-1', focusedBranch: 'feat/CORE-101' }
        },
        'codeup.listChangeRequests': {
          ok: true,
          data: {
            items: [prWithInline],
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
        'codeup.getChangeRequestDetail': { ok: true, data: prWithInline },
        'codeup.mergeChangeRequest': {
          ok: true,
          data: { ...prWithInline, status: 'MERGED' }
        },
        'orca.launchAgentInWorkspace': (input: unknown) => {
          launchedPrompt = String((input as { prompt?: string }).prompt ?? '')
          return { ok: true, data: { terminalId: 'term-fix', links: {} } }
        },
        'yunxiao.updateWorkitem': (input: unknown) => {
          followupUpdate = input as Record<string, unknown>
          return { ok: true, data: { updated: true } }
        },
        'yunxiao.createComment': (input: unknown) => {
          followupComment = input as Record<string, unknown>
          return { ok: true, data: { id: 'cm-merge' } }
        }
      }
    })

    const view = await mount(panel, { host })
    await view.press({ text: 'feat(CORE-101): 支持订单批量导出' })

    // Fix unresolved comments with Agent.
    await view.press({ role: 'button', text: '让 Agent 改评审意见 (1)' })
    await view.press({ role: 'button', text: '启动 Agent' })
    assert.ok(launchedPrompt.includes('src/export.ts:28'))
    assert.ok(launchedPrompt.includes('请补充空数组边界检查'))

    // Merge PR -> post-merge completion bar resolves CORE-101 and updates status + comment.
    await view.toggle({ label: '合并 PR（不可逆操作）' })
    await view.toggle({ label: '我确认执行合并操作' })
    await view.press({ role: 'button', text: '合并 PR' })

    assert.ok(view.find({ text: /PR #42 已合并 · 收尾提示/ }))
    await view.toggle({ label: '同时在工作项下记录合并评论' })
    await view.press({ role: 'button', text: '同步更新工作项' })

    assert.deepEqual(followupUpdate, { workitemId: 'wi-1', status: 'st-done' })
    assert.equal(followupComment?.workitemId, 'wi-1')
    assert.ok(String(followupComment?.content).includes('已合并 PR #42'))

    assert.deepEqual(view.errors, [])
    assert.deepEqual(view.warnings, [])
    assert.deepEqual(view.refusals, [])
    await view.unmount()
  })

  test('v0.6: switches to Focus tab, opens Diagnostics/Report/Automations/Profiles, and batch dispatches workitems', async () => {
    let batchCalled = false
    const host = createConnectedHost({
      extraRequests: {
        'codeup.listChangeRequests': {
          ok: true,
          data: {
            items: [sampleCr],
            pagination: { page: 1, perPage: 10, total: 1, totalPages: 1, nextPage: null, hasNextPage: false, hitWindowLimit: false }
          }
        },
        'flow.listPipelineRuns': {
          ok: true,
          data: {
            items: [{ runId: '108', pipelineId: 'pipe-1', pipelineName: '核心 CI', status: 'FAIL', triggerMode: 1, creator: '张伟', startTime: Date.now() - 3600 * 1000, endTime: Date.now() - 3540 * 1000 }],
            pagination: { page: 1, perPage: 20, total: 1, totalPages: 1, nextPage: null, hasNextPage: false, hitWindowLimit: false }
          }
        },
        'yunxiao.runDiagnostics': {
          items: [{ id: 'auth-user', group: 'auth', name: '组织用户身份校验', status: 'ok', detail: '已认证：张伟' }],
          checkedAt: 1700000000000
        },
        'yunxiao.generateReport': {
          ok: true,
          data: {
            days: 1,
            generatedAt: 1700000000000,
            workitems: sampleItems,
            pullRequests: [sampleCr],
            pipelineRuns: [],
            markdown: '# 研发日报 · 张伟',
            warnings: []
          }
        },
        'orca.listAutomations': { ok: true, data: { automations: [] } },
        'yunxiao.listProfiles': { profiles: [], activeProfileId: null },
        'yunxiao.getProjectBindings': { bindings: {} },
        'orca.batchCreateWorkspaces': () => {
          batchCalled = true
          return {
            ok: true,
            data: {
              results: [
                { workitemId: 'wi-1', serialNumber: 'CORE-101', ok: true, workspaceId: 'ws-b1' }
              ],
              links: {}
            }
          }
        }
      }
    })

    const view = await mount(panel, { host })

    // Batch select & dispatch on Workitems tab.
    await view.press({ role: 'button', text: '批量派发' })
    await view.toggle({ label: '选择 CORE-101' })
    await view.press({ role: 'button', text: '派发选中 (1)' })
    assert.ok(view.find({ text: /批量派发 Agent（1）/ }))
    await view.press({ role: 'button', text: '开始批量派发' })
    assert.equal(batchCalled, true)
    await view.press({ role: 'button', text: '← 返回工作项' })

    // Switch to Focus tab and load aggregated inbox.
    await view.select({ label: '云效模块' }, 'focus')
    assert.ok(view.find({ text: /今日聚焦 · 研发收件箱/ }))
    assert.ok(view.find({ text: /待我评审的 PR/ }))
    assert.ok(view.find({ text: /CI 失败/ }))

    // Open Diagnostics, Report, Automations, and Profiles subviews from Focus view / account menu.
    await view.press({ role: 'button', text: '体检' })
    assert.ok(view.find({ text: '权限与连接体检' }))
    assert.ok(view.find({ text: '已认证：张伟' }))
    await view.press({ role: 'button', text: '← 返回' })

    await view.press({ role: 'button', text: '日报/周报' })
    assert.ok(view.find({ text: '研发日报 / 周报' }))
    await view.press({ role: 'button', text: '← 返回' })

    await view.press({ role: 'button', text: '定时巡检模板' })
    assert.ok(view.find({ text: '定时巡检模板' }))
    await view.press({ role: 'button', text: '← 返回' })

    await view.press({ role: 'button', text: '多组织与模板' })
    assert.ok(view.find({ text: '多组织、绑定与模板' }))
    await view.press({ role: 'button', text: '← 返回' })

    assert.deepEqual(view.errors, [])
    assert.deepEqual(view.warnings, [])
    assert.deepEqual(view.refusals, [])
    await view.unmount()
  })
})
