import { defineCheck } from 'orca/testing'
import {
  DEFAULT_VISIBLE_COLUMNS,
  type CodeupChangeRequest,
  type CodeupRepo,
  type FlowPipeline,
  type FlowPipelineRunSummary,
  type PanelModule,
  type WorkItemSummary,
  type YunxiaoProject
} from './protocol'

const mockProjects: YunxiaoProject[] = [
  { id: 'proj-1', name: '交易核心系统', customCode: 'CORE', archived: false },
  { id: 'proj-2', name: '研发效能平台', customCode: 'DX', archived: false }
]

const mockItems: WorkItemSummary[] = [
  {
    id: 'wi-1',
    serialNumber: 'CORE-101',
    subject: '支持订单批量导出为 CSV',
    statusId: 'st-doing',
    statusName: '进行中',
    assignedToId: 'u-1',
    assignedToName: '张伟',
    creatorId: 'u-2',
    creatorName: '李娜',
    gmtCreate: Date.now() - 3 * 24 * 3600 * 1000,
    gmtModified: Date.now() - 25 * 60 * 1000,
    sprintName: '2026-S12',
    versions: ['v3.4'],
    labels: [{ id: 'l-1', name: '高优' }],
    workitemTypeName: '需求',
    categoryId: 'Req'
  },
  {
    id: 'wi-2',
    serialNumber: 'CORE-102',
    subject: '优化结算页接口超时重试策略',
    statusId: 'st-todo',
    statusName: '待处理',
    assignedToId: 'u-2',
    assignedToName: '李娜',
    creatorId: 'u-1',
    creatorName: '张伟',
    gmtCreate: Date.now() - 5 * 24 * 3600 * 1000,
    gmtModified: Date.now() - 4 * 3600 * 1000,
    sprintName: '2026-S12',
    versions: ['v3.4'],
    labels: [],
    workitemTypeName: '需求',
    categoryId: 'Req'
  },
  {
    id: 'wi-3',
    serialNumber: 'CORE-103',
    subject: '修复跨日账单时区偏移问题',
    statusId: 'st-done',
    statusName: '已完成',
    assignedToId: 'u-1',
    assignedToName: '张伟',
    creatorId: 'u-1',
    creatorName: '张伟',
    gmtCreate: Date.now() - 8 * 24 * 3600 * 1000,
    gmtModified: Date.now() - 2 * 24 * 3600 * 1000,
    sprintName: '2026-S11',
    versions: ['v3.3'],
    labels: [{ id: 'l-2', name: '线上' }],
    workitemTypeName: '缺陷',
    categoryId: 'Req'
  }
]

const mockCodeupRepos: CodeupRepo[] = [
  {
    id: 'repo-1',
    name: 'orca-yunxiao-panel',
    path: 'orca-yunxiao-panel',
    pathWithNamespace: 'org-demo/orca-yunxiao-panel',
    nameWithNamespace: '研发组 / orca-yunxiao-panel',
    webUrl: 'https://codeup.aliyun.com/org-demo/orca-yunxiao-panel',
    archived: false
  }
]

const mockCodeupPrs: CodeupChangeRequest[] = [
  {
    localId: '42',
    projectId: 'repo-1',
    projectName: '研发组 / orca-yunxiao-panel',
    title: 'feat: 集成云效代码 PR 与 Flow 流水线模块',
    description: '支持 PR 评审、合并以及 Flow 日志查看。',
    sourceBranch: 'feat/codeup-flow',
    targetBranch: 'main',
    status: 'UNDER_REVIEW',
    authorName: '张伟',
    authorId: 'u-1',
    reviewers: [{ userId: 'u-2', name: '李娜', hasReviewed: false, reviewOpinionStatus: null }],
    conflictCheckStatus: 'NO_CONFLICT',
    allRequirementsPass: true,
    ahead: 4,
    behind: 0,
    totalCommentCount: 2,
    unResolvedCommentCount: 1,
    createTime: Date.now() - 2 * 3600 * 1000,
    updateTime: Date.now() - 15 * 60 * 1000,
    webUrl: 'https://codeup.aliyun.com/org-demo/orca-yunxiao-panel/change/42'
  }
]

const mockFlowPipelines: FlowPipeline[] = [
  { id: 'pipe-1', name: '核心服务 CI 构建与单测', createTime: Date.now() - 30 * 24 * 3600 * 1000 },
  { id: 'pipe-2', name: '生产灰度发布流水线', createTime: Date.now() - 15 * 24 * 3600 * 1000 }
]

const mockFlowRuns: FlowPipelineRunSummary[] = [
  {
    runId: '108',
    pipelineId: 'pipe-1',
    status: 'FAIL',
    triggerMode: 1,
    creator: '张伟',
    startTime: Date.now() - 12 * 60 * 1000,
    endTime: Date.now() - 10 * 60 * 1000
  },
  {
    runId: '107',
    pipelineId: 'pipe-1',
    status: 'SUCCESS',
    triggerMode: 3,
    creator: '李娜',
    startTime: Date.now() - 2 * 3600 * 1000,
    endTime: Date.now() - 117 * 60 * 1000
  }
]

const baseConnectedHost = (
  viewMode: 'list' | 'table' | 'grouped' = 'list',
  onlyWithWorkspace = false,
  activeModule: PanelModule = 'workitems',
  flowPipelineId: string | null = 'pipe-1'
) => ({
  settings: { organizationId: 'org-demo', pageSize: 20 },
  secrets: { 'yunxiao.pat': 'demo-token-placeholder' },
  storage: {
    'yunxiao.user': { id: 'u-1', name: '张伟' },
    'yunxiao.prefs': {
      activeModule,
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
      viewMode,
      visibleColumns: [...DEFAULT_VISIBLE_COLUMNS],
      onlyWithWorkspace,
      lastOrcaProjectId: 'orca-proj-1',
      lastAgent: 'claude',
      codeupRepoId: 'repo-1',
      codeupState: 'opened',
      codeupRole: 'all',
      flowPipelineId,
      flowStatusFilter: 'all'
    },
    'yunxiao.workspaceLinks': {
      'wi-1': [
        {
          workspaceId: 'ws-1',
          name: 'feat/CORE-101',
          branch: 'feat/CORE-101',
          projectName: 'orca-yunxiao-panel',
          linkedAt: Date.now() - 60 * 60 * 1000
        }
      ]
    }
  },
  requests: {
    'yunxiao.getStatus': {
      configured: true,
      organizationId: 'org-demo',
      hasToken: true,
      secretsProtection: 'os-keyring' as const,
      user: { id: 'u-1', name: '张伟' },
      pageSize: 20
    },
    'yunxiao.listProjects': {
      ok: true as const,
      data: {
        projects: mockProjects,
        user: { id: 'u-1', name: '张伟' }
      }
    },
    'yunxiao.listSprints': {
      ok: true as const,
      data: {
        sprints: [
          { id: 'sp-12', name: '2026-S12', status: 'DOING' },
          { id: 'sp-13', name: '2026-S13', status: 'TODO' }
        ]
      }
    },
    'yunxiao.listMembers': {
      ok: true as const,
      data: {
        members: [
          { userId: 'u-1', name: '张伟' },
          { userId: 'u-2', name: '李娜' }
        ]
      }
    },
    'yunxiao.listStatuses': {
      ok: true as const,
      data: {
        statuses: [
          { id: 'st-todo', name: '待处理' },
          { id: 'st-doing', name: '进行中' },
          { id: 'st-done', name: '已完成' }
        ],
        source: 'workflow' as const
      }
    },
    'orca.getWorkspaceState': {
      ok: true as const,
      data: {
        projects: [
          {
            id: 'orca-proj-1',
            name: 'orca-yunxiao-panel',
            kind: 'git' as const,
            hostId: 'local',
            path: 'C:/workspace/orca-yunxiao-panel'
          }
        ],
        workspaces: [
          {
            id: 'ws-1',
            name: 'feat/CORE-101',
            kind: 'worktree' as const,
            projectId: 'orca-proj-1',
            projectName: 'orca-yunxiao-panel',
            branch: 'feat/CORE-101',
            hostId: 'local',
            path: 'C:/workspace/orca-yunxiao-panel-core-101'
          }
        ],
        focusedWorkspaceId: 'ws-1',
        links: {
          'wi-1': [
            {
              workspaceId: 'ws-1',
              name: 'feat/CORE-101',
              branch: 'feat/CORE-101',
              projectName: 'orca-yunxiao-panel',
              linkedAt: Date.now() - 60 * 60 * 1000
            }
          ]
        }
      }
    },
    'yunxiao.searchWorkitems': {
      ok: true as const,
      data: {
        items: mockItems,
        pagination: {
          page: 1,
          perPage: 20,
          total: 42,
          totalPages: 3,
          nextPage: 2,
          hasNextPage: true,
          hitWindowLimit: false
        },
        observedStatuses: [
          { id: 'st-doing', name: '进行中' },
          { id: 'st-todo', name: '待处理' },
          { id: 'st-done', name: '已完成' }
        ]
      }
    },
    'codeup.listRepos': {
      ok: true as const,
      data: {
        repos: mockCodeupRepos,
        matchedRepoId: 'repo-1',
        focusedBranch: 'feat/codeup-flow'
      }
    },
    'codeup.listChangeRequests': {
      ok: true as const,
      data: {
        items: mockCodeupPrs,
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
    'flow.listPipelines': {
      ok: true as const,
      data: {
        items: mockFlowPipelines,
        pagination: {
          page: 1,
          perPage: 30,
          total: 2,
          totalPages: 1,
          nextPage: null,
          hasNextPage: false,
          hitWindowLimit: false
        },
        focusedBranch: 'feat/codeup-flow'
      }
    },
    'flow.listPipelineRuns': {
      ok: true as const,
      data: {
        items: mockFlowRuns,
        pagination: {
          page: 1,
          perPage: 15,
          total: 2,
          totalPages: 1,
          nextPage: null,
          hasNextPage: false,
          hitWindowLimit: false
        }
      }
    }
  }
})

export default defineCheck({
  disconnected: {
    requests: {
      'yunxiao.getStatus': {
        configured: false,
        organizationId: '',
        hasToken: false,
        secretsProtection: 'os-keyring',
        user: null,
        pageSize: 20
      }
    }
  },
  'secrets-unavailable': {
    requests: {
      'yunxiao.getStatus': {
        configured: false,
        organizationId: 'org-demo',
        hasToken: false,
        secretsProtection: 'unavailable',
        user: null,
        pageSize: 20
      }
    }
  },
  'connected-list': baseConnectedHost('list'),
  'focus-inbox': baseConnectedHost('list', false, 'focus'),
  'linked-workspace': baseConnectedHost('list', true),
  'connected-table': baseConnectedHost('table'),
  'connected-grouped': baseConnectedHost('grouped'),
  'codeup-pr-list': baseConnectedHost('list', false, 'pr'),
  'flow-pipeline-list': baseConnectedHost('list', false, 'pipelines', 'pipe-1'),
  'flow-all-pipelines': baseConnectedHost('list', false, 'pipelines', null),
  'empty-list': {
    ...baseConnectedHost('list'),
    requests: {
      ...baseConnectedHost('list').requests,
      'yunxiao.searchWorkitems': {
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
  },
  'error-list': {
    ...baseConnectedHost('list'),
    requests: {
      ...baseConnectedHost('list').requests,
      'yunxiao.searchWorkitems': {
        ok: false,
        error: {
          code: 'network_error',
          message: '请求云效超时，请检查网络后重试',
          retryable: true
        }
      }
    }
  }
})
