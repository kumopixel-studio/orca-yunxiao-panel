import { assert, describe, mockHost, mountWorker, test } from 'orca/testing'
import {
  createActivate,
  SECRET_TOKEN_KEY,
  STORAGE_USER_KEY,
  STORAGE_WORKSPACE_LINKS_KEY
} from './worker'

const TOKEN = 'pt-workerSecretToken_9876543210'

function jsonResponse(body: unknown, init?: { status?: number; headers?: Record<string, string> }): Response {
  return new Response(JSON.stringify(body), {
    status: init?.status ?? 200,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) }
  })
}

describe('worker', () => {
  test('refuses to save token when secrets.protection is unavailable', async () => {
    let fetchCalled = false
    const host = mockHost({
      results: {
        'secrets.protection': { status: 'unavailable' }
      }
    })
    const worker = await mountWorker(
      {
        default: createActivate({
          fetchFn: async () => {
            fetchCalled = true
            return jsonResponse({})
          }
        })
      },
      { host }
    )

    const res = await worker.request('yunxiao.connect', { organizationId: 'org-1', token: TOKEN })
    assert.equal(res.ok, false)
    if (!res.ok) {
      assert.equal(res.error.code, 'secrets_unavailable')
    }
    assert.equal(fetchCalled, false)
    assert.equal(host.data().secrets[SECRET_TOKEN_KEY], undefined)
    assert.equal(host.data().settings.organizationId, undefined)
    assert.ok(!JSON.stringify(host.data()).includes(TOKEN))
    assert.ok(!worker.logs.join('\n').includes(TOKEN))
    assert.deepEqual(worker.refusals, [])
    await worker.deactivate()
  })

  test('connects, saves token in secrets only, and never logs token', async () => {
    const host = mockHost({
      results: {
        'secrets.protection': { status: 'os-keyring' }
      }
    })
    const worker = await mountWorker(
      {
        default: createActivate({
          fetchFn: async (url) => {
            if (String(url).includes('/platform/user')) {
              return jsonResponse({ id: 'u-1', name: '张伟' })
            }
            return jsonResponse([{ id: 'p-1', name: '项目A', customCode: 'PA' }])
          }
        })
      },
      { host }
    )

    const res = await worker.request('yunxiao.connect', { organizationId: 'org-1', token: TOKEN })
    assert.equal(res.ok, true)
    assert.equal(host.data().secrets[SECRET_TOKEN_KEY], TOKEN)
    assert.equal(host.data().settings.organizationId, 'org-1')
    assert.deepEqual(host.data().storage[STORAGE_USER_KEY], { id: 'u-1', name: '张伟' })
    assert.ok(!JSON.stringify(host.data().storage).includes(TOKEN))
    assert.ok(!JSON.stringify(host.data().settings).includes(TOKEN))
    assert.ok(!worker.logs.join('\n').includes(TOKEN))
    assert.deepEqual(worker.refusals, [])
    await worker.deactivate()
  })

  test('disconnect deletes token and cached user while preserving orgId and prefs', async () => {
    const prefs = { projectId: 'p-1', category: 'Bug' }
    const host = mockHost({
      settings: { organizationId: 'org-1', pageSize: 20 },
      secrets: { [SECRET_TOKEN_KEY]: TOKEN },
      storage: { [STORAGE_USER_KEY]: { id: 'u-1', name: '张伟' }, 'yunxiao.prefs': prefs }
    })
    const worker = await mountWorker({ default: createActivate() }, { host })

    await worker.request('yunxiao.disconnect', {})
    assert.equal(host.data().secrets[SECRET_TOKEN_KEY], undefined)
    assert.equal(host.data().storage[STORAGE_USER_KEY], undefined)
    assert.equal(host.data().settings.organizationId, 'org-1')
    assert.deepEqual(host.data().storage['yunxiao.prefs'], prefs)
    assert.deepEqual(worker.refusals, [])
    await worker.deactivate()
  })

  test('listStatuses gracefully falls back on 403 without failing', async () => {
    const host = mockHost({
      settings: { organizationId: 'org-1', pageSize: 20 },
      secrets: { [SECRET_TOKEN_KEY]: TOKEN }
    })
    const worker = await mountWorker(
      {
        default: createActivate({
          fetchFn: async () => jsonResponse({ errorMessage: 'forbidden' }, { status: 403 })
        })
      },
      { host }
    )

    const res = await worker.request('yunxiao.listStatuses', { projectId: 'p-1', category: 'Req' })
    assert.equal(res.ok, true)
    if (res.ok) {
      assert.deepEqual(res.data, { statuses: [], source: 'empty' })
    }
    assert.deepEqual(worker.refusals, [])
    await worker.deactivate()
  })

  test('searchWorkitems preserves orgId and prefs on 401 and sanitizes token', async () => {
    const prefs = { projectId: 'p-1', category: 'Req' }
    const host = mockHost({
      settings: { organizationId: 'org-1', pageSize: 20 },
      secrets: { [SECRET_TOKEN_KEY]: TOKEN },
      storage: { [STORAGE_USER_KEY]: { id: 'u-1', name: '张伟' }, 'yunxiao.prefs': prefs }
    })
    const worker = await mountWorker(
      {
        default: createActivate({
          fetchFn: async () =>
            jsonResponse({ errorMessage: `expired ${TOKEN}` }, { status: 401 })
        })
      },
      { host }
    )

    const res = await worker.request('yunxiao.searchWorkitems', {
      projectId: 'p-1',
      category: 'Req',
      preset: 'assignedToMe',
      statusIds: [],
      search: '',
      orderBy: 'gmtCreate',
      sort: 'desc',
      page: 1
    })
    assert.equal(res.ok, false)
    if (!res.ok) {
      assert.equal(res.error.code, 'unauthorized')
      assert.ok(!res.error.message.includes(TOKEN))
    }
    assert.equal(host.data().settings.organizationId, 'org-1')
    assert.deepEqual(host.data().storage['yunxiao.prefs'], prefs)
    assert.ok(!worker.logs.join('\n').includes(TOKEN))
    assert.deepEqual(worker.refusals, [])
    await worker.deactivate()
  })

  test('copyText delegates to clipboard writer and allows large logs up to 128KB', async () => {
    let copied = ''
    const worker = await mountWorker(
      {
        default: createActivate({
          copyToClipboard: async (text) => {
            copied = text
          }
        })
      },
      { host: mockHost() }
    )

    const res = await worker.request('yunxiao.copyText', { text: 'CORE-101' })
    assert.deepEqual(res, { ok: true })
    assert.equal(copied, 'CORE-101')

    const largeLog = 'L'.repeat(20000)
    const logRes = await worker.request('yunxiao.copyText', { text: largeLog })
    assert.deepEqual(logRes, { ok: true })
    assert.equal(copied.length, 20000)

    const emptyRes = await worker.request('yunxiao.copyText', { text: '   ' })
    assert.equal(emptyRes.ok, false)
    if (!emptyRes.ok) assert.equal(emptyRes.message, '没有可复制的内容。')

    const tooLongRes = await worker.request('yunxiao.copyText', { text: 'X'.repeat(128 * 1024 + 1) })
    assert.equal(tooLongRes.ok, false)
    if (!tooLongRes.ok) assert.equal(tooLongRes.message, '内容过长，无法复制到剪贴板。')

    assert.deepEqual(worker.refusals, [])
    await worker.deactivate()
  })

  test('manages Orca workspace state, creation, agent launch, and links', async () => {
    const createCalls: unknown[] = []
    const launchCalls: unknown[] = []
    const openCalls: unknown[] = []
    const host = mockHost({
      storage: {
        [STORAGE_WORKSPACE_LINKS_KEY]: {
          'wi-stale': [
            { workspaceId: 'ws-gone', name: 'old', branch: null, projectName: null, linkedAt: 1 }
          ]
        }
      },
      results: {
        'project.list': {
          projects: [
            { id: 'op-1', name: 'orca-repo', kind: 'git', hostId: 'local', path: '/repo' },
            { id: 'op-hidden', name: 'hidden', kind: 'git', hostId: 'local', path: '/h', hidden: true }
          ],
          truncated: false
        },
        'workspace.list': {
          workspaces: [
            {
              id: 'ws-1',
              kind: 'worktree',
              name: 'main-ws',
              project: 'orca-repo',
              projectId: 'op-1',
              path: '/ws-1',
              branch: 'main',
              hostId: 'local'
            }
          ],
          truncated: false
        },
        'workspace.readContext': {
          workspaceId: 'ws-1',
          branch: 'main',
          displayName: 'main-ws',
          terminals: []
        },
        'workspace.create': (params: unknown) => {
          createCalls.push(params)
          return { workspaceId: 'ws-new', terminalId: 'term-1' }
        },
        'agent.launch': (params: unknown) => {
          launchCalls.push(params)
          return { terminalId: 'term-2' }
        },
        'workspace.open': (params: unknown) => {
          openCalls.push(params)
          return { opened: true }
        }
      }
    })

    const worker = await mountWorker({ default: createActivate() }, { host })

    const stateRes = await worker.request('orca.getWorkspaceState', {})
    assert.equal(stateRes.ok, true)
    if (stateRes.ok) {
      assert.equal(stateRes.data.projects.length, 1)
      assert.equal(stateRes.data.focusedWorkspaceId, 'ws-1')
      assert.deepEqual(stateRes.data.links, {})
    }

    const createRes = await worker.request('orca.createWorkspaceFromWorkitem', {
      workitemId: 'wi-1',
      projectId: 'op-1',
      hostId: 'local',
      name: 'feat/CORE-101',
      agent: 'claude',
      prompt: 'do work',
      open: true,
      projectName: 'orca-repo'
    })
    assert.equal(createRes.ok, true)
    assert.equal(createCalls.length, 1)
    if (createRes.ok) {
      assert.equal(createRes.data.workspaceId, 'ws-new')
      assert.equal(createRes.data.links['wi-1'][0].workspaceId, 'ws-new')
    }

    const launchRes = await worker.request('orca.launchAgentInWorkspace', {
      workitemId: 'wi-2',
      workspaceId: 'ws-1',
      agent: 'codex',
      prompt: 'fix bug',
      open: true
    })
    assert.equal(launchRes.ok, true)
    assert.equal(launchCalls.length, 1)
    assert.equal(openCalls.length, 1)

    const unlinkRes = await worker.request('orca.unlinkWorkspace', {
      workitemId: 'wi-2',
      workspaceId: 'ws-1'
    })
    assert.equal(unlinkRes.ok, true)
    if (unlinkRes.ok) {
      assert.equal(unlinkRes.data.links['wi-2'], undefined)
    }

    const openRes = await worker.request('orca.openWorkspace', { workspaceId: 'ws-1' })
    assert.equal(openRes.ok, true)
    assert.deepEqual(worker.refusals, [])
    await worker.deactivate()
  })

  test('creates workitem with current user default assignee and creates comment', async () => {
    let createdPayload: Record<string, unknown> | null = null
    let commentPayload: Record<string, unknown> | null = null
    const host = mockHost({
      settings: { organizationId: 'org-1', pageSize: 20 },
      secrets: { [SECRET_TOKEN_KEY]: TOKEN },
      storage: { [STORAGE_USER_KEY]: { id: 'u-1', name: '张伟' } }
    })
    const worker = await mountWorker(
      {
        default: createActivate({
          fetchFn: async (url, init) => {
            if (String(url).includes('/comments')) {
              commentPayload = JSON.parse(String(init?.body))
              return jsonResponse({ id: 'c-new' })
            }
            createdPayload = JSON.parse(String(init?.body))
            return jsonResponse({ id: 'wi-new', serialNumber: 'CORE-999', subject: '新增需求' })
          }
        })
      },
      { host }
    )

    const createRes = await worker.request('yunxiao.createWorkitem', {
      projectId: 'p-1',
      workitemTypeId: 't-1',
      subject: '新增需求',
      description: '正文'
    })
    assert.equal(createRes.ok, true)
    assert.equal(createdPayload?.assignedTo, 'u-1')

    const commentRes = await worker.request('yunxiao.createComment', {
      workitemId: 'wi-new',
      content: '跟进评论'
    })
    assert.equal(commentRes.ok, true)
    assert.equal(commentPayload?.content, '跟进评论')
    assert.deepEqual(worker.refusals, [])
    await worker.deactivate()
  })

  test('handles Projex sprints/members 403 fallbacks and workitem updates', async () => {
    let putPayload: Record<string, unknown> | null = null
    const host = mockHost({
      settings: { organizationId: 'org-1', pageSize: 20 },
      secrets: { [SECRET_TOKEN_KEY]: TOKEN },
      storage: { [STORAGE_USER_KEY]: { id: 'u-1', name: '张伟' } }
    })
    const worker = await mountWorker(
      {
        default: createActivate({
          fetchFn: async (url, init) => {
            const u = String(url)
            if (u.includes('/sprints') || u.includes('/members')) {
              return jsonResponse({ errorMessage: `forbidden ${TOKEN}` }, { status: 403 })
            }
            if (init?.method === 'PUT') {
              putPayload = JSON.parse(String(init.body))
              return jsonResponse({})
            }
            return jsonResponse({})
          }
        })
      },
      { host }
    )

    const sprintsRes = await worker.request('yunxiao.listSprints', { projectId: 'p-1' })
    assert.equal(sprintsRes.ok, true)
    if (sprintsRes.ok) assert.deepEqual(sprintsRes.data.sprints, [])

    const membersRes = await worker.request('yunxiao.listMembers', {})
    assert.equal(membersRes.ok, true)
    if (membersRes.ok) {
      assert.deepEqual(membersRes.data.members, [{ userId: 'u-1', name: '张伟' }])
    }

    const updateRes = await worker.request('yunxiao.updateWorkitem', {
      workitemId: 'wi-1',
      status: 'st-done',
      assignedTo: 'u-1'
    })
    assert.equal(updateRes.ok, true)
    assert.deepEqual(putPayload, { status: 'st-done', assignedTo: 'u-1' })
    assert.ok(!worker.logs.join('\n').includes(TOKEN))
    assert.deepEqual(worker.refusals, [])
    await worker.deactivate()
  })

  test('handles Codeup repo auto-match, PR lifecycle, Flow pipelines, and non-linked agent launches', async () => {
    const host = mockHost({
      settings: { organizationId: 'org-1', pageSize: 20 },
      secrets: { [SECRET_TOKEN_KEY]: TOKEN },
      storage: { [STORAGE_USER_KEY]: { id: 'u-1', name: '张伟' } },
      results: {
        'workspace.readContext': {
          workspaceId: 'ws-1',
          branch: 'feat/codeup-flow',
          displayName: 'orca-yunxiao-panel',
          terminals: []
        },
        'workspace.list': {
          workspaces: [
            {
              id: 'ws-1',
              kind: 'worktree',
              name: 'orca-yunxiao-panel',
              project: 'orca-yunxiao-panel',
              projectId: 'op-1',
              path: 'C:/workspace/orca-yunxiao-panel',
              branch: 'feat/codeup-flow',
              hostId: 'local'
            }
          ],
          truncated: false
        },
        'agent.launch': { terminalId: 'term-pr' }
      }
    })

    const worker = await mountWorker(
      {
        default: createActivate({
          readGitOriginUrl: async () => 'git@codeup.aliyun.com:org-1/dx/orca-yunxiao-panel.git',
          fetchFn: async (url, init) => {
            const u = String(url)
            if (u.includes('/codeup/') && u.includes('/repositories?')) {
              return jsonResponse([
                {
                  id: 'repo-1',
                  name: 'orca-yunxiao-panel',
                  path: 'orca-yunxiao-panel',
                  pathWithNamespace: 'org-1/dx/orca-yunxiao-panel',
                  nameWithNamespace: '效能 / orca-yunxiao-panel'
                }
              ])
            }
            if (u.includes('/codeup/') && u.includes('/changeRequests?')) {
              return jsonResponse([
                {
                  localId: '9',
                  projectId: 'repo-1',
                  title: '测试 PR',
                  sourceBranch: 'feat/codeup-flow',
                  targetBranch: 'main',
                  status: 'UNDER_REVIEW',
                  author: { name: '张伟' }
                }
              ])
            }
            if (u.includes('/codeup/') && u.endsWith('/review')) {
              return jsonResponse({})
            }
            if (u.includes('/flow/') && u.includes('/pipelines?')) {
              return jsonResponse([{ id: 'pipe-1', name: 'CI 流水线' }])
            }
            if (u.includes('/flow/') && init?.method === 'POST' && u.endsWith('/runs')) {
              return new Response('7001', { status: 200 })
            }
            if (u.includes('/flow/') && u.endsWith('/log')) {
              return jsonResponse({ content: 'BUILD FAILED', more: false })
            }
            return jsonResponse({})
          }
        })
      },
      { host }
    )

    const reposRes = await worker.request('codeup.listRepos', {})
    assert.equal(reposRes.ok, true)
    if (reposRes.ok) {
      assert.equal(reposRes.data.matchedRepoId, 'repo-1')
      assert.equal(reposRes.data.focusedBranch, 'feat/codeup-flow')
    }

    const prsRes = await worker.request('codeup.listChangeRequests', {
      repoId: 'repo-1',
      state: 'opened',
      role: 'all',
      search: '',
      page: 1
    })
    assert.equal(prsRes.ok, true)
    if (prsRes.ok) assert.equal(prsRes.data.items[0].localId, '9')

    const reviewRes = await worker.request('codeup.reviewChangeRequest', {
      repoId: 'repo-1',
      localId: '9',
      opinion: 'PASS'
    })
    assert.equal(reviewRes.ok, true)

    const pipesRes = await worker.request('flow.listPipelines', {})
    assert.equal(pipesRes.ok, true)
    if (pipesRes.ok) {
      assert.equal(pipesRes.data.items[0].id, 'pipe-1')
      assert.equal(pipesRes.data.focusedBranch, 'feat/codeup-flow')
    }

    const trigRes = await worker.request('flow.triggerPipelineRun', { pipelineId: 'pipe-1' })
    assert.equal(trigRes.ok, true)
    if (trigRes.ok) assert.equal(trigRes.data.runId, '7001')

    const logRes = await worker.request('flow.getPipelineJobLog', {
      pipelineId: 'pipe-1',
      runId: '7001',
      jobId: 'job-1'
    })
    assert.equal(logRes.ok, true)
    if (logRes.ok) assert.equal(logRes.data.content, 'BUILD FAILED')

    // Launching Agent for a PR or pipeline with recordLink: false must NOT pollute workspaceLinks.
    const launchRes = await worker.request('orca.launchAgentInWorkspace', {
      workitemId: 'pr:repo-1:9',
      workspaceId: 'ws-1',
      agent: 'claude',
      prompt: 'Review PR #9',
      recordLink: false
    })
    assert.equal(launchRes.ok, true)
    assert.deepEqual(host.data().storage[STORAGE_WORKSPACE_LINKS_KEY], undefined)
    assert.ok(!worker.logs.join('\n').includes(TOKEN))
    assert.deepEqual(worker.refusals, [])
    await worker.deactivate()
  })

  test('aggregates Flow runs across all pipelines with sorting, pagination, and partial 403 isolation', async () => {
    const host = mockHost({
      settings: { organizationId: 'org-1', pageSize: 20 },
      secrets: { [SECRET_TOKEN_KEY]: TOKEN },
      storage: { [STORAGE_USER_KEY]: { id: 'u-1', name: '张伟' } }
    })
    const worker = await mountWorker(
      {
        default: createActivate({
          fetchFn: async (url) => {
            const u = String(url)
            if (u.includes('/pipelines?')) {
              return jsonResponse([
                { id: 'p-1', name: '核心 CI' },
                { id: 'p-2', name: '灰度发布' },
                { id: 'p-3', name: '受限流水线' }
              ])
            }
            if (u.includes('/pipelines/p-1/runs')) {
              return jsonResponse([
                { pipelineRunId: '101', pipelineId: 'p-1', status: 'SUCCESS', startTime: 2000 },
                { pipelineRunId: '102', pipelineId: 'p-1', status: 'FAIL', startTime: 4000 }
              ])
            }
            if (u.includes('/pipelines/p-2/runs')) {
              return jsonResponse([
                { pipelineRunId: '201', pipelineId: 'p-2', status: 'RUNNING', startTime: 3000 }
              ])
            }
            if (u.includes('/pipelines/p-3/runs')) {
              return jsonResponse({ errorMessage: `denied ${TOKEN}` }, { status: 403 })
            }
            return jsonResponse({})
          }
        })
      },
      { host }
    )

    // Populate pipelineNameCache via listPipelines (no page -> listAllPipelines).
    const pipes = await worker.request('flow.listPipelines', {})
    assert.equal(pipes.ok, true)

    const page1 = await worker.request('flow.listPipelineRuns', {
      pipelineId: null,
      status: 'all',
      page: 1,
      perPage: 2
    })
    assert.equal(page1.ok, true)
    if (page1.ok) {
      assert.deepEqual(
        page1.data.items.map((r) => `${r.pipelineId}:${r.runId}:${r.pipelineName}`),
        ['p-1:102:核心 CI', 'p-2:201:灰度发布']
      )
      assert.equal(page1.data.pagination.total, 3)
      assert.equal(page1.data.pagination.totalPages, 2)
      assert.equal(page1.data.pagination.hasNextPage, true)
      assert.equal(page1.data.pagination.nextPage, 2)
      assert.equal(page1.data.sampledPipelines, 3)
      assert.equal(page1.data.totalPipelines, 3)
    }

    const page2 = await worker.request('flow.listPipelineRuns', {
      pipelineId: null,
      pipelineIds: ['p-1', 'p-2', 'p-3'],
      status: 'all',
      page: 2,
      perPage: 2
    })
    assert.equal(page2.ok, true)
    if (page2.ok) {
      assert.deepEqual(
        page2.data.items.map((r) => `${r.pipelineId}:${r.runId}`),
        ['p-1:101']
      )
      assert.equal(page2.data.pagination.hasNextPage, false)
      assert.equal(page2.data.pagination.nextPage, null)
    }

    assert.ok(!worker.logs.join('\n').includes(TOKEN))
    assert.deepEqual(worker.refusals, [])
    await worker.deactivate()
  })

  test('v0.6: caches all-pipelines runs, runs diagnostics, manages profiles/bindings, batch dispatch, commands and agent events', async () => {
    let runFetchCount = 0
    const statusBarCalls: unknown[] = []
    const notifCalls: unknown[] = []
    const host = mockHost({
      settings: { organizationId: 'org-1', pageSize: 20, enableNotifications: true },
      secrets: { [SECRET_TOKEN_KEY]: TOKEN },
      storage: {
        [STORAGE_USER_KEY]: { id: 'u-1', name: '张伟' },
        [STORAGE_WORKSPACE_LINKS_KEY]: {
          'wi-1': [
            {
              workspaceId: 'ws-1',
              name: 'feat/CORE-101',
              branch: 'feat/CORE-101',
              projectName: 'repo',
              linkedAt: 1000,
              workitemSerial: 'CORE-101'
            }
          ]
        }
      },
      results: {
        'workspace.readContext': {
          workspaceId: 'ws-1',
          branch: 'feat/CORE-101',
          displayName: 'feat/CORE-101',
          terminals: []
        },
        'workspace.list': {
          workspaces: [
            {
              id: 'ws-1',
              kind: 'worktree',
              name: 'feat/CORE-101',
              project: 'repo',
              projectId: 'op-1',
              path: '/ssh/path',
              branch: 'feat/CORE-101',
              hostId: 'ssh:devbox'
            }
          ],
          truncated: false
        },
        'workspace.create': { workspaceId: 'ws-batch', terminalId: 'term-batch' },
        'editor.open': { opened: true },
        'terminal.focus': { focused: true },
        'statusBar.update': (params: unknown) => {
          statusBarCalls.push(params)
          return { ok: true }
        },
        'notifications.show': (params: unknown) => {
          notifCalls.push(params)
          return { delivered: true }
        },
        'automation.list': { automations: [], truncated: false },
        'automation.create': { automationId: 'auto-1' }
      }
    })

    let gitCalled = false
    const worker = await mountWorker(
      {
        default: createActivate({
          readGitOriginUrl: async () => {
            gitCalled = true
            return 'git@codeup.aliyun.com:org/repo.git'
          },
          fetchFn: async (url) => {
            const u = String(url)
            if (u.includes('/platform/user')) return jsonResponse({ id: 'u-1', name: '张伟' })
            if (u.includes('/projects:search')) return jsonResponse([{ id: 'p-1', name: '项目A' }])
            if (u.includes('/members')) return jsonResponse([{ userId: 'u-1', name: '张伟' }])
            if (u.includes('/repositories')) return jsonResponse([{ id: 'r-1', name: 'repo', path: 'repo', pathWithNamespace: 'org/repo', nameWithNamespace: 'org/repo' }])
            if (u.includes('/pipelines?')) return jsonResponse([{ id: 'pipe-1', name: 'CI-1' }, { id: 'pipe-2', name: 'CI-2' }])
            if (u.includes('/runs')) {
              runFetchCount += 1
              return jsonResponse([{ pipelineRunId: `run-${runFetchCount}`, status: 'SUCCESS', startTime: runFetchCount * 1000 }])
            }
            return jsonResponse([])
          }
        })
      },
      { host }
    )

    // SSH workspace must NOT invoke local git origin inspection.
    await worker.request('codeup.listRepos', {})
    assert.equal(gitCalled, false)

    // Flow all-pipelines aggregation caches results for page 2.
    await worker.request('flow.listPipelineRuns', { pipelineId: null, pipelineIds: ['pipe-1', 'pipe-2'], status: 'all', page: 1, perPage: 1 })
    const countAfterPage1 = runFetchCount
    await worker.request('flow.listPipelineRuns', { pipelineId: null, pipelineIds: ['pipe-1', 'pipe-2'], status: 'all', page: 2, perPage: 1 })
    assert.equal(runFetchCount, countAfterPage1)

    // Diagnostics returns checks across modules.
    const diag = await worker.request('yunxiao.runDiagnostics', {})
    assert.ok(diag.items.length >= 5)

    // Profiles save & list without leaking token in storage.
    const prof = await worker.request('yunxiao.saveProfile', {
      label: '测试组织',
      organizationId: 'org-2',
      token: 'pt-profileSecret_999999'
    })
    assert.equal(prof.ok, true)
    assert.ok(!JSON.stringify(host.data().storage).includes('pt-profileSecret_999999'))

    // Project bindings save & read.
    const bindRes = await worker.request('yunxiao.saveProjectBinding', {
      binding: { orcaProjectId: 'op-1', projexProjectId: 'p-1', codeupRepoId: 'r-1' }
    })
    assert.equal(bindRes.ok, true)

    // Batch dispatch, editor open, terminal focus, automations.
    const batch = await worker.request('orca.batchCreateWorkspaces', {
      projectId: 'op-1',
      agent: 'claude',
      items: [{ workitemId: 'wi-9', serialNumber: 'CORE-9', subject: '批量项', branchName: 'feat/CORE-9' }]
    })
    assert.equal(batch.ok, true)
    if (batch.ok) assert.equal(batch.data.results[0].ok, true)

    assert.equal((await worker.request('orca.openFile', { workspaceId: 'ws-1', path: 'src/a.ts' })).ok, true)
    assert.equal((await worker.request('orca.focusTerminal', { terminalId: 't-1' })).ok, true)
    const autoRes = await worker.request('orca.createAutomation', {
      name: 'Daily',
      agent: 'claude',
      prompt: 'hi',
      schedule: '0 9 * * *',
      projectId: 'op-1',
      hostId: 'local'
    })
    assert.equal(autoRes.ok, true, autoRes.ok ? '' : autoRes.error.message)

    // Command execution and agent.status.changed event update statusBar & notifications.
    const cmdRes = await worker.command('yunxiao.showStatusSummary')
    assert.ok(String(cmdRes).includes('CORE-101'))
    await worker.emit('agent.status.changed', {
      workspaceId: 'ws-1',
      paneKey: 'pane-1',
      terminalId: 't-1',
      title: '完成任务',
      state: 'done',
      receivedAt: Date.now()
    })
    assert.ok(statusBarCalls.length >= 2)
    assert.ok(notifCalls.length >= 1)
    assert.deepEqual(worker.refusals, [])
    await worker.deactivate()
  })

  test('hooks inject safe context env, gate PAT bridge, enrich prompts, and detect git push', async () => {
    const host = mockHost({
      settings: {
        organizationId: 'org-h1',
        apiBaseUrl: 'https://custom.yunxiao.local',
        enableHooksEnvInjection: true,
        enableMcpTokenBridge: false,
        enablePromptAutoEnrich: true
      },
      secrets: { [SECRET_TOKEN_KEY]: TOKEN },
      storage: {
        [STORAGE_WORKSPACE_LINKS_KEY]: {
          'wi-h1': [
            {
              workspaceId: 'ws-h1',
              name: 'feat/CORE-42',
              branch: 'feat/CORE-42',
              projectName: 'demo',
              linkedAt: Date.now(),
              workitemSerial: 'CORE-42',
              workitemSubject: '实现 Hooks 集成'
            }
          ]
        }
      },
      results: {
        'statusBar.update': { ok: true },
        'notifications.show': { delivered: true }
      }
    })

    const worker = await mountWorker({ default: createActivate() }, { host })

    // Default: injects non-secret env, MUST NOT inject PAT.
    const launchDefault = await worker.hooks.fire('agent.launch.before', {
      agent: 'claude',
      workspaceId: 'ws-h1',
      workspaceKind: 'worktree',
      command: 'claude',
      env: {}
    })
    assert.equal(launchDefault.kind, 'continue')
    if (launchDefault.kind === 'continue') {
      assert.equal(launchDefault.event.env.YUNXIAO_ORG_ID, 'org-h1')
      assert.equal(launchDefault.event.env.YUNXIAO_WORKITEM_ID, 'wi-h1')
      assert.equal(launchDefault.event.env.YUNXIAO_SERIAL, 'CORE-42')
      assert.equal(launchDefault.event.env.YUNXIAO_ACCESS_TOKEN, undefined)
    }

    // Opt-in PAT bridge enabled: injects YUNXIAO_ACCESS_TOKEN without logging it.
    host.respond('settings.get', {
      settings: {
        organizationId: 'org-h1',
        enableHooksEnvInjection: true,
        enableMcpTokenBridge: true,
        enablePromptAutoEnrich: true
      }
    })
    const launchBridged = await worker.hooks.fire('agent.launch.before', {
      agent: 'claude',
      workspaceId: 'ws-h1',
      workspaceKind: 'worktree',
      command: 'claude',
      env: {}
    })
    assert.equal(launchBridged.kind, 'continue')
    if (launchBridged.kind === 'continue') {
      assert.equal(launchBridged.event.env.YUNXIAO_ACCESS_TOKEN, TOKEN)
    }
    assert.ok(!worker.logs.join('\n').includes(TOKEN))

    // Prompt enrichment attaches summary when enabled.
    const promptRes = await worker.hooks.fire('agent.prompt.before', {
      agent: 'claude',
      terminalId: 't-1',
      prompt: '请修复 CORE-42 的边界问题',
      inputKind: 'launch'
    })
    assert.equal(promptRes.kind, 'continue')
    if (promptRes.kind === 'continue') {
      assert.ok(promptRes.event.prompt.includes('[云效上下文]'))
      assert.ok(promptRes.event.prompt.includes('实现 Hooks 集成'))
    }

    // agent.tool.after detects git push and posts event.
    await worker.hooks.fire('agent.tool.after', {
      agent: 'claude',
      workspaceId: 'ws-h1',
      tool: 'Bash',
      input: { command: 'git push -u origin feat/CORE-42' },
      output: 'To https://codeup.aliyun.com/org/repo.git'
    })
    assert.ok(worker.posts.some((p) => p.event === 'yunxiao.gitPushed'))
    assert.deepEqual(worker.refusals, [])
    await worker.deactivate()
  })

  test('supports flow.jobAction, codeup commits/protectedBranches, and devops extension modules with graceful 403', async () => {
    const calledPaths: string[] = []
    const host = mockHost({
      settings: { organizationId: 'org-1', pageSize: 20 },
      secrets: { [SECRET_TOKEN_KEY]: TOKEN }
    })
    const worker = await mountWorker(
      {
        default: createActivate({
          fetchFn: async (url) => {
            const u = String(url)
            calledPaths.push(u)
            if (u.includes('/jobs/j-1/pass')) return jsonResponse({ ok: true })
            if (u.includes('/commits')) {
              return jsonResponse([
                { id: 'abcdef123456', title: 'feat: add commits view', authorName: '张伟' }
              ])
            }
            if (u.includes('/protectedBranches')) {
              return jsonResponse([
                {
                  id: 'pb-1',
                  branch: 'main',
                  allowPushRoles: ['40'],
                  allowMergeRoles: ['40'],
                  mergeRequestSetting: { isRequired: true, minimumApproval: 2 }
                }
              ])
            }
            if (u.includes('/testhub/') && u.includes('/testcases:search')) {
              return jsonResponse([{ identifier: 'TC-1', subject: '登录流程验证', priority: 'P0' }])
            }
            if (u.includes('/appstack/') && u.includes('/apps:search')) {
              return jsonResponse([{ name: 'order-service', description: '订单核心' }])
            }
            if (u.includes('/packages/')) {
              return jsonResponse({ message: 'no permission' }, { status: 403 })
            }
            return jsonResponse([])
          }
        })
      },
      { host }
    )

    const passRes = await worker.request('flow.jobAction', {
      pipelineId: 'pipe-1',
      runId: '10',
      jobId: 'j-1',
      action: 'pass'
    })
    assert.equal(passRes.ok, true)

    const commitsRes = await worker.request('codeup.listCommits', { repoId: 'repo-1' })
    assert.equal(commitsRes.ok, true)
    if (commitsRes.ok) assert.equal(commitsRes.data.items[0].shortId, 'abcdef12')

    const pbRes = await worker.request('codeup.listProtectedBranches', { repoId: 'repo-1' })
    assert.equal(pbRes.ok, true)
    if (pbRes.ok) {
      assert.equal(pbRes.data.items[0].branch, 'main')
      assert.equal(pbRes.data.items[0].minReviewers, 2)
    }

    const tcRes = await worker.request('devops.listTestCases', { testRepoId: 'tr-1' })
    assert.equal(tcRes.ok, true)
    if (tcRes.ok) assert.equal(tcRes.data.items[0].serialNumber, 'TC-1')

    const appsRes = await worker.request('devops.listApps', {})
    assert.equal(appsRes.ok, true)
    if (appsRes.ok) assert.equal(appsRes.data.items[0].name, 'order-service')

    const pkgRes = await worker.request('devops.listPackageRepos', {})
    assert.equal(pkgRes.ok, false)
    if (!pkgRes.ok) {
      assert.equal(pkgRes.error.code, 'forbidden')
      assert.ok(pkgRes.error.message.includes('制品仓库'))
    }

    assert.ok(calledPaths.some((p) => p.includes('/jobs/j-1/pass')))
    assert.deepEqual(worker.refusals, [])
    await worker.deactivate()
  })

  test('workspace.create.after matches Bug across categories on fix/ branch and diagnostics reports Hooks/MCP state', async () => {
    const host = mockHost({
      settings: {
        organizationId: 'org-1',
        pageSize: 20,
        enableHooksEnvInjection: true,
        enableMcpTokenBridge: false,
        enablePromptAutoEnrich: false
      },
      secrets: { [SECRET_TOKEN_KEY]: TOKEN },
      storage: {
        'yunxiao.prefs': { projectId: 'proj-1', category: 'Req' }
      }
    })
    const worker = await mountWorker(
      {
        default: createActivate({
          fetchFn: async (url, init) => {
            const u = String(url)
            if (u.includes('/workitems:search')) {
              const body = init?.body ? JSON.parse(String(init.body)) : {}
              if (body.category === 'Bug') {
                return jsonResponse([
                  {
                    id: 'wi-bug-55',
                    serialNumber: 'CORE-55',
                    subject: '修复空指针崩溃'
                  }
                ])
              }
              return jsonResponse([])
            }
            if (u.includes('/platform/user')) return jsonResponse({ id: 'u-1', name: '张伟' })
            return jsonResponse([])
          }
        })
      },
      { host }
    )

    await worker.hooks.fire('workspace.create.after', {
      workspaceId: 'ws-fix-55',
      kind: 'worktree',
      path: 'C:/repo-fix',
      branch: 'fix/CORE-55'
    })
    // Wait briefly for observe-only async handler to complete linking.
    await new Promise((r) => setTimeout(r, 30))

    assert.ok(
      worker.posts.some(
        (p) => p.event === 'yunxiao.workitemAutoLinked' && (p.payload as { serial?: string })?.serial === 'CORE-55'
      )
    )

    const diag = await worker.request('yunxiao.runDiagnostics', {})
    const hooksDiag = diag.items.find((it) => it.id === 'orca-hooks-mcp')
    assert.ok(hooksDiag)
    assert.ok(hooksDiag!.detail.includes('上下文注入: 开启'))
    assert.ok(hooksDiag!.detail.includes('MCP PAT 桥接: 关闭'))
    assert.deepEqual(worker.refusals, [])
    await worker.deactivate()
  })
})
