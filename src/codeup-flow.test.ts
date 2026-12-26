import { assert, describe, test } from 'orca/testing'
import { createCodeupClient } from './codeup-client'
import { createFlowClient } from './flow-client'
import { extractCodeupRepoPath, matchCodeupRepository } from './git-remote'
import type { CodeupChangeRequestDetail, CodeupRepo } from './protocol'
import { buildChangeRequestReviewPrompt, buildPipelineDebugPrompt } from './task-actions'
import { YunxiaoApiError } from './yunxiao-client'

const SAMPLE_TOKEN = 'pt-codeupFlowSecret_1234567890'

function jsonResponse(
  body: unknown,
  init?: { status?: number; headers?: Record<string, string> }
): Response {
  const payload = typeof body === 'string' ? body : JSON.stringify(body)
  return new Response(payload, {
    status: init?.status ?? 200,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {})
    }
  })
}

describe('git-remote & prompt helpers', () => {
  test('extractCodeupRepoPath parses SSH SCP, HTTPS, and ssh:// remotes', () => {
    assert.equal(
      extractCodeupRepoPath('git@codeup.aliyun.com:org-1/team/orca-yunxiao-panel.git'),
      'org-1/team/orca-yunxiao-panel'
    )
    assert.equal(
      extractCodeupRepoPath('https://codeup.aliyun.com/org-1/team/orca-yunxiao-panel.git'),
      'org-1/team/orca-yunxiao-panel'
    )
    assert.equal(
      extractCodeupRepoPath('ssh://git@codeup.aliyun.com/Org-1/Team/Repo/'),
      'org-1/team/repo'
    )
    assert.equal(extractCodeupRepoPath(''), null)
  })

  test('matchCodeupRepository matches exact remote path, unique tail segment, and fallback project name', () => {
    const repos: CodeupRepo[] = [
      {
        id: 'r-1',
        name: 'billing-core',
        path: 'billing-core',
        pathWithNamespace: 'org-1/fin/billing-core',
        nameWithNamespace: '金融 / billing-core',
        webUrl: 'https://codeup.aliyun.com/org-1/fin/billing-core',
        archived: false
      },
      {
        id: 'r-2',
        name: 'orca-yunxiao-panel',
        path: 'orca-yunxiao-panel',
        pathWithNamespace: 'org-1/dx/orca-yunxiao-panel',
        nameWithNamespace: '效能 / orca-yunxiao-panel',
        webUrl: 'https://codeup.aliyun.com/org-1/dx/orca-yunxiao-panel',
        archived: false
      }
    ]

    assert.equal(
      matchCodeupRepository(repos, {
        remoteUrl: 'git@codeup.aliyun.com:org-1/dx/orca-yunxiao-panel.git'
      })?.id,
      'r-2'
    )
    assert.equal(
      matchCodeupRepository(repos, {
        remoteUrl: 'https://mirror.example.com/other/billing-core.git'
      })?.id,
      'r-1'
    )
    assert.equal(
      matchCodeupRepository(repos, {
        remoteUrl: null,
        projectName: 'orca-yunxiao-panel'
      })?.id,
      'r-2'
    )
    assert.equal(matchCodeupRepository([], { projectName: 'orca-yunxiao-panel' }), null)
  })

  test('buildChangeRequestReviewPrompt and buildPipelineDebugPrompt stay under 16k and preserve log tail', () => {
    const detail: CodeupChangeRequestDetail = {
      localId: '55',
      projectId: 'r-2',
      projectName: '效能 / orca-yunxiao-panel',
      title: 'feat: 新增 PR 评审视图',
      description: '实现 PR 列表与 Diff 预览。',
      sourceBranch: 'feat/pr-view',
      targetBranch: 'main',
      status: 'UNDER_REVIEW',
      authorName: '张伟',
      authorId: 'u-1',
      reviewers: [],
      conflictCheckStatus: 'NO_CONFLICT',
      allRequirementsPass: true,
      ahead: 3,
      behind: 0,
      totalCommentCount: 1,
      unResolvedCommentCount: 0,
      createTime: 1700000000000,
      updateTime: 1700001000000,
      webUrl: null,
      latestPatchSetBizId: 'ps-2',
      diffs: [
        {
          oldPath: 'src/panel.tsx',
          newPath: 'src/panel.tsx',
          newFile: false,
          deletedFile: false,
          renamedFile: false,
          diff: '+console.log("ok")\n'.repeat(200),
          truncated: false
        }
      ],
      diffsTruncated: false,
      diffsError: null,
      comments: [
        {
          id: 'cm-1',
          authorName: '李娜',
          content: '请补充空态测试',
          commentType: 'INLINE_COMMENT',
          filePath: 'src/panel.tsx',
          lineNumber: 42,
          resolved: false,
          createdAt: 1700000500000
        }
      ],
      commentsError: null
    }

    const reviewPrompt = buildChangeRequestReviewPrompt(detail)
    assert.ok(reviewPrompt.includes('PR #55'))
    assert.ok(reviewPrompt.includes('feat/pr-view'))
    assert.ok(reviewPrompt.includes('src/panel.tsx:42'))
    assert.ok(reviewPrompt.length <= 16000)

    const longLog = `${'INFO boot line\n'.repeat(1500)}ERROR: AssertionError at test.ts:99`
    const debugPrompt = buildPipelineDebugPrompt({
      pipelineName: '核心 CI',
      runId: '888',
      stageName: '单元测试',
      jobName: 'run-tests',
      branch: 'feat/pr-view',
      log: longLog
    })
    assert.ok(debugPrompt.includes('核心 CI (#888)'))
    assert.ok(debugPrompt.includes('AssertionError at test.ts:99'))
    assert.ok(debugPrompt.length <= 16000)
  })
})

describe('codeup-client', () => {
  test('lists repositories, sorts default branch first, and filters changeRequests', async () => {
    const seenUrls: string[] = []
    const client = createCodeupClient({
      fetchFn: async (url) => {
        const u = String(url)
        seenUrls.push(u)
        if (u.includes('/branches')) {
          return jsonResponse([
            { name: 'feat/x', defaultBranch: false, protected: false },
            { name: 'main', defaultBranch: true, protected: true }
          ])
        }
        if (u.includes('/repositories')) {
          return jsonResponse(
            [
              {
                id: 'r-1',
                name: 'repo-a',
                path: 'repo-a',
                pathWithNamespace: 'org/repo-a',
                nameWithNamespace: '组 / repo-a',
                webUrl: 'https://codeup.aliyun.com/org/repo-a',
                archived: false
              }
            ],
            { headers: { 'x-page': '1', 'x-total-pages': '1', 'x-total': '1' } }
          )
        }
        return jsonResponse(
          [
            {
              localId: '12',
              projectId: 'r-1',
              title: '修复订单金额精度',
              sourceBranch: 'fix/amount',
              targetBranch: 'main',
              status: 'UNDER_REVIEW',
              author: { userId: 'u-1', name: '张伟' },
              reviewers: [{ userId: 'u-2', name: '李娜', hasReviewed: false }]
            }
          ],
          { headers: { 'x-page': '1', 'x-per-page': '20', 'x-total': '1', 'x-total-pages': '1' } }
        )
      }
    })

    const repos = await client.listRepositories('org-1', SAMPLE_TOKEN)
    assert.equal(repos.length, 1)
    assert.equal(repos[0].id, 'r-1')

    const branches = await client.listBranches('org-1', SAMPLE_TOKEN, 'r-1')
    assert.deepEqual(branches.map((b) => b.name), ['main', 'feat/x'])

    const crs = await client.listChangeRequests('org-1', SAMPLE_TOKEN, {
      repoId: 'r-1',
      state: 'opened',
      role: 'reviewing',
      userId: 'u-2',
      search: '金额',
      page: 1,
      perPage: 20
    })
    assert.equal(crs.items.length, 1)
    assert.equal(crs.items[0].localId, '12')
    assert.equal(crs.pagination.hasNextPage, false)
    assert.ok(seenUrls.at(-1)?.includes('projectIds=r-1'))
    assert.ok(seenUrls.at(-1)?.includes('reviewerIds=u-2'))
    assert.ok(seenUrls.at(-1)?.includes('state=opened'))
  })

  test('getChangeRequestDetail merges patchsets, comments, diffs, and isolates compare errors', async () => {
    const client = createCodeupClient({
      fetchFn: async (url, init) => {
        const u = String(url)
        if (u.endsWith('/diffs/patches')) {
          return jsonResponse([
            { patchSetBizId: 'ps-1', versionNo: 1 },
            { patchSetBizId: 'ps-3', versionNo: 3 },
            { patchSetBizId: 'ps-2', versionNo: 2 }
          ])
        }
        if (u.endsWith('/comments/list')) {
          const body = JSON.parse(String(init?.body))
          if (body.commentType === 'GLOBAL_COMMENT') {
            return jsonResponse([
              {
                comment_biz_id: 'c-global',
                comment_type: 'GLOBAL_COMMENT',
                author: { name: '李娜' },
                content: '整体结构清晰',
                comment_time: 1700000100000
              }
            ])
          }
          return jsonResponse([
            {
              comment_biz_id: 'c-inline',
              comment_type: 'INLINE_COMMENT',
              author: { name: '王五' },
              content: '这里注意空指针',
              location: { located_file_path: 'src/a.ts', located_line_number: 18 },
              comment_time: 1700000200000
            }
          ])
        }
        if (u.includes('/compares')) {
          return jsonResponse({
            diffs: [
              {
                oldPath: 'src/a.ts',
                newPath: 'src/a.ts',
                diff: '+'.repeat(7000)
              }
            ]
          })
        }
        return jsonResponse({
          localId: '12',
          projectId: 'r-1',
          title: 'PR 详情测试',
          sourceBranch: 'feat/a',
          targetBranch: 'main',
          status: 'UNDER_REVIEW',
          author: { name: '张伟' }
        })
      }
    })

    const detail = await client.getChangeRequestDetail('org-1', SAMPLE_TOKEN, 'r-1', '12')
    assert.equal(detail.latestPatchSetBizId, 'ps-3')
    assert.equal(detail.comments.length, 2)
    assert.equal(detail.comments[1].filePath, 'src/a.ts')
    assert.equal(detail.comments[1].lineNumber, 18)
    assert.equal(detail.diffs.length, 1)
    assert.equal(detail.diffs[0].truncated, true)
    assert.equal(detail.diffsTruncated, true)
    assert.equal(detail.diffsError, null)

    const partialClient = createCodeupClient({
      fetchFn: async (url) => {
        const u = String(url)
        if (u.includes('/compares')) {
          return jsonResponse({ errorMessage: `compare denied ${SAMPLE_TOKEN}` }, { status: 403 })
        }
        if (u.endsWith('/comments/list')) {
          return jsonResponse({ errorMessage: `comments denied ${SAMPLE_TOKEN}` }, { status: 403 })
        }
        if (u.endsWith('/diffs/patches')) return jsonResponse([])
        return jsonResponse({
          localId: '12',
          projectId: 'r-1',
          title: '部分降级 PR',
          sourceBranch: 'feat/a',
          targetBranch: 'main',
          status: 'UNDER_REVIEW',
          author: { name: '张伟' }
        })
      }
    })
    const partial = await partialClient.getChangeRequestDetail('org-1', SAMPLE_TOKEN, 'r-1', '12')
    assert.equal(partial.title, '部分降级 PR')
    assert.ok(partial.diffsError && !partial.diffsError.includes(SAMPLE_TOKEN))
    assert.ok(partial.commentsError && !partial.commentsError.includes(SAMPLE_TOKEN))
  })

  test('create, comment, review, merge PR and map 403 with Codeup guidance', async () => {
    const calls: { url: string; body: Record<string, unknown> }[] = []
    const client = createCodeupClient({
      fetchFn: async (url, init) => {
        const u = String(url)
        const body = init?.body ? JSON.parse(String(init.body)) : {}
        calls.push({ url: u, body })
        if (u.endsWith('/review')) {
          return jsonResponse({ errorMessage: `forbidden ${SAMPLE_TOKEN}` }, { status: 403 })
        }
        if (u.endsWith('/comments')) return jsonResponse({ comment_biz_id: 'cm-9' })
        if (u.endsWith('/merge')) {
          return jsonResponse({ localId: '77', projectId: 'r-1', title: '新 PR', status: 'MERGED' })
        }
        return jsonResponse({ localId: '77', projectId: 'r-1', title: '新 PR', status: 'UNDER_REVIEW' })
      }
    })

    const created = await client.createChangeRequest('org-1', SAMPLE_TOKEN, {
      repoId: 'r-1',
      title: '新 PR',
      sourceBranch: 'feat/new',
      targetBranch: 'main',
      description: '变更说明',
      reviewerUserIds: ['u-2']
    })
    assert.equal(created.localId, '77')
    assert.deepEqual(calls[0].body.reviewerUserIds, ['u-2'])

    const comment = await client.createChangeRequestComment('org-1', SAMPLE_TOKEN, {
      repoId: 'r-1',
      localId: '77',
      content: 'LGTM',
      patchSetBizId: 'ps-1'
    })
    assert.equal(comment.id, 'cm-9')
    assert.equal(calls[1].body.patchset_biz_id, 'ps-1')

    const merged = await client.mergeChangeRequest('org-1', SAMPLE_TOKEN, {
      repoId: 'r-1',
      localId: '77',
      mergeType: 'squash',
      removeSourceBranch: true
    })
    assert.equal(merged.status, 'MERGED')
    assert.equal(calls[2].body.mergeType, 'squash')

    await assert.rejects(
      () =>
        client.reviewChangeRequest('org-1', SAMPLE_TOKEN, {
          repoId: 'r-1',
          localId: '77',
          opinion: 'PASS'
        }),
      (err: unknown) =>
        err instanceof YunxiaoApiError &&
        err.code === 'forbidden' &&
        err.message.includes('Codeup') &&
        !err.message.includes(SAMPLE_TOKEN)
    )
  })
})

describe('flow-client', () => {
  test('lists pipelines, runs, detail stages/jobs, and truncates long job logs from tail', async () => {
    const hugeLog = `${'STEP ok\n'.repeat(8000)}FATAL: build failed on line 999`
    const client = createFlowClient({
      fetchFn: async (url) => {
        const u = String(url)
        if (u.endsWith('/log')) {
          return jsonResponse({ content: hugeLog, more: false })
        }
        if (u.includes('/runs/108')) {
          return jsonResponse({
            pipelineRunId: 108,
            pipelineId: 10,
            pipelineName: '核心 CI',
            status: 'FAIL',
            triggerMode: 1,
            stages: [
              {
                index: '0',
                stageInfo: {
                  name: '构建与测试',
                  status: 'FAIL',
                  jobs: [{ id: 501, name: '单测', status: 'FAIL', startTime: 1000, endTime: 5000 }]
                }
              }
            ]
          })
        }
        if (u.includes('/runs')) {
          return jsonResponse(
            [{ pipelineRunId: 108, pipelineId: 10, status: 'FAIL', triggerMode: 1 }],
            { headers: { 'x-page': '1', 'x-per-page': '15', 'x-total': '1', 'x-total-pages': '1' } }
          )
        }
        return jsonResponse([{ id: 10, name: '核心 CI' }], {
          headers: { 'x-page': '1', 'x-per-page': '20', 'x-total': '1', 'x-total-pages': '1' }
        })
      }
    })

    const pipes = await client.listPipelines('org-1', SAMPLE_TOKEN)
    assert.equal(pipes.items[0].id, '10')
    assert.equal(pipes.items[0].name, '核心 CI')

    const runs = await client.listPipelineRuns('org-1', SAMPLE_TOKEN, '10', {
      status: 'FAIL',
      page: 1
    })
    assert.equal(runs.items[0].runId, '108')

    const detail = await client.getPipelineRunDetail('org-1', SAMPLE_TOKEN, '10', '108')
    assert.equal(detail.stages.length, 1)
    assert.equal(detail.stages[0].jobs[0].id, '501')

    const log = await client.getPipelineJobLog('org-1', SAMPLE_TOKEN, '10', '108', '501')
    assert.equal(log.truncated, true)
    assert.ok(log.content.endsWith('FATAL: build failed on line 999'))
    assert.ok(log.content.length <= 48000)
  })

  test('triggerPipelineRun maps repo sources to runningBranchs, parses bare numeric runId, and retries/stops jobs', async () => {
    let triggerBody: Record<string, unknown> | null = null
    const methods: string[] = []
    const client = createFlowClient({
      fetchFn: async (url, init) => {
        const u = String(url)
        methods.push(`${init?.method} ${u}`)
        if (init?.method === 'GET' && u.endsWith('/pipelines/10')) {
          return jsonResponse({
            pipelineConfig: {
              sources: [{ data: { repo: 'https://codeup.aliyun.com/org/repo.git' } }]
            }
          })
        }
        if (init?.method === 'POST' && u.endsWith('/pipelines/10/runs')) {
          triggerBody = JSON.parse(String(init?.body))
          return new Response('9901', { status: 200, headers: { 'Content-Type': 'text/plain' } })
        }
        if (u.endsWith('/stop')) {
          return jsonResponse({ errorMessage: 'forbidden' }, { status: 403 })
        }
        return jsonResponse({})
      }
    })

    const triggered = await client.triggerPipelineRun('org-1', SAMPLE_TOKEN, '10', {
      branch: 'feat/ci',
      comment: '手动触发'
    })
    assert.equal(triggered.runId, '9901')
    const parsedParams = JSON.parse(String(triggerBody?.params))
    assert.deepEqual(parsedParams.runningBranchs, {
      'https://codeup.aliyun.com/org/repo.git': 'feat/ci'
    })
    assert.equal(parsedParams.comment, '手动触发')

    const retried = await client.retryPipelineJob('org-1', SAMPLE_TOKEN, '10', '9901', '501')
    assert.deepEqual(retried, { ok: true })
    assert.ok(methods.some((m) => m.startsWith('PUT ') && m.includes('/jobs/501/retry')))

    await assert.rejects(
      () => client.stopPipelineJob('org-1', SAMPLE_TOKEN, '10', '9901', '501'),
      (err: unknown) =>
        err instanceof YunxiaoApiError &&
        err.code === 'forbidden' &&
        err.message.includes('Flow')
    )
  })

  test('listAllPipelines paginates through multiple pages until short page', async () => {
    const pages: number[] = []
    const client = createFlowClient({
      fetchFn: async (url) => {
        const parsed = new URL(String(url))
        const page = Number(parsed.searchParams.get('page'))
        pages.push(page)
        if (page === 1) {
          return jsonResponse(
            Array.from({ length: 30 }, (_, i) => ({ id: i + 1, name: `流水线 ${i + 1}` })),
            { headers: { 'x-page': '1', 'x-per-page': '30', 'x-total': '32', 'x-total-pages': '2' } }
          )
        }
        return jsonResponse(
          [
            { id: 31, name: '流水线 31' },
            { id: 32, name: '流水线 32' }
          ],
          { headers: { 'x-page': '2', 'x-per-page': '30', 'x-total': '32', 'x-total-pages': '2' } }
        )
      }
    })

    const res = await client.listAllPipelines('org-1', SAMPLE_TOKEN)
    assert.deepEqual(pages, [1, 2])
    assert.equal(res.items.length, 32)
    assert.equal(res.pagination.total, 32)
    assert.equal(res.pagination.hasNextPage, false)
  })

  test('getChangeRequestDetail falls back to commit compare when merged, fetches resolved comments and ciCheckList', async () => {
    const compareUrls: string[] = []
    let sawResolvedFilter = false
    const client = createCodeupClient({
      fetchFn: async (url, init) => {
        const u = String(url)
        if (u.endsWith('/diffs/patches')) {
          return jsonResponse([
            { patchSetBizId: 'ps-base', versionNo: 1, relatedMergeItemType: 'MERGE_TARGET', commitId: 'aaa111' },
            { patchSetBizId: 'ps-head', versionNo: 2, commitId: 'bbb222' }
          ])
        }
        if (u.endsWith('/ciCheckList')) {
          return jsonResponse({
            checkSuites: [{ checkRuns: [{ id: 'ck-1', name: 'Build & Test', status: 'COMPLETED', conclusion: 'SUCCESS' }] }]
          })
        }
        if (u.endsWith('/comments/list')) {
          const body = JSON.parse(String(init?.body))
          if ('resolved' in body) sawResolvedFilter = true
          if (body.commentType === 'GLOBAL_COMMENT') {
            return jsonResponse([
              { comment_biz_id: 'c-res', author: { name: '李娜' }, content: '已解决', resolved: true }
            ])
          }
          return jsonResponse([])
        }
        if (u.includes('/compares')) {
          compareUrls.push(u)
          return jsonResponse({ diffs: [{ oldPath: 'a.ts', newPath: 'a.ts', diff: '+ok' }] })
        }
        return jsonResponse({
          localId: '99',
          projectId: 'r-1',
          title: '已合并 PR',
          sourceBranch: 'feat/deleted',
          targetBranch: 'main',
          status: 'MERGED',
          author: { name: '张伟' }
        })
      }
    })

    const detail = await client.getChangeRequestDetail('org-1', SAMPLE_TOKEN, 'r-1', '99')
    assert.equal(sawResolvedFilter, false)
    assert.equal(detail.comments.length, 1)
    assert.equal(detail.comments[0].resolved, true)
    assert.equal(detail.ciChecks?.length, 1)
    assert.equal(detail.ciChecks?.[0].conclusion, 'SUCCESS')
    assert.equal(detail.basePatchSetBizId, 'ps-base')
    assert.ok(compareUrls[0].includes('sourceType=commit'))
    assert.ok(compareUrls[0].includes('from=aaa111'))
    assert.ok(compareUrls[0].includes('to=bbb222'))
  })

  test('codeup inline comment, resolve comment, close and reopen PR endpoints work', async () => {
    const calls: string[] = []
    const client = createCodeupClient({
      fetchFn: async (url, init) => {
        calls.push(`${init?.method} ${new URL(String(url)).pathname}`)
        return jsonResponse({ id: 'ok-1' })
      }
    })

    await client.createInlineComment('org-1', SAMPLE_TOKEN, {
      repoId: 'r-1',
      localId: '5',
      content: 'line note',
      patchSetBizId: 'ps-2',
      fromPatchSetBizId: 'ps-1',
      toPatchSetBizId: 'ps-2',
      filePath: 'src/a.ts',
      lineNumber: 12
    })
    await client.updateCommentResolution('org-1', SAMPLE_TOKEN, {
      repoId: 'r-1',
      localId: '5',
      commentBizId: 'c-1',
      resolved: true
    })
    await client.closeChangeRequest('org-1', SAMPLE_TOKEN, 'r-1', '5')
    await client.reopenChangeRequest('org-1', SAMPLE_TOKEN, 'r-1', '5')

    assert.ok(calls.some((c) => c.startsWith('POST ') && c.endsWith('/comments')))
    assert.ok(calls.some((c) => c.startsWith('PUT ') && c.endsWith('/comments/c-1')))
    assert.ok(calls.some((c) => c.startsWith('POST ') && c.endsWith('/close')))
    assert.ok(calls.some((c) => c.startsWith('POST ') && c.endsWith('/reopen')))
  })

  test('flow strips ANSI codes from job log, supports full mode, and passes envs on trigger', async () => {
    let triggerBody: Record<string, unknown> | null = null
    const client = createFlowClient({
      fetchFn: async (url, init) => {
        const u = String(url)
        if (u.endsWith('/log')) {
          return jsonResponse({ content: '\u001b[31mERROR\u001b[0m: fail\n' + 'x'.repeat(60000), more: false })
        }
        if (init?.method === 'POST' && u.endsWith('/runs')) {
          triggerBody = JSON.parse(String(init.body))
          return new Response('9001', { status: 200 })
        }
        return jsonResponse({})
      }
    })

    const clipped = await client.getPipelineJobLog('org-1', SAMPLE_TOKEN, 'p-1', '1', 'j-1')
    assert.equal(clipped.truncated, true)
    assert.ok(!clipped.content.includes('\u001b['))

    const full = await client.getPipelineJobLog('org-1', SAMPLE_TOKEN, 'p-1', '1', 'j-1', undefined, {
      full: true
    })
    assert.equal(full.truncated, false)
    assert.ok(full.content.includes('ERROR: fail'))

    await client.triggerPipelineRun('org-1', SAMPLE_TOKEN, 'p-1', {
      branch: 'feat/a',
      envs: { DEPLOY_ENV: 'staging' }
    })
    const params = JSON.parse(String(triggerBody?.params))
    assert.deepEqual(params.envs, { DEPLOY_ENV: 'staging' })
  })
})
