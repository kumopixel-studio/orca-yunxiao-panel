import { assert, describe, test } from 'orca/testing'
import {
  buildWorkitemConditions,
  computePaginationMeta,
  createYunxiaoClient,
  sanitizeText,
  toYunxiaoError,
  YunxiaoApiError
} from './yunxiao-client'

const SAMPLE_TOKEN = 'pt-secretToken1234567890_ABCDEF'

function jsonResponse(body: unknown, init?: { status?: number; headers?: Record<string, string> }): Response {
  return new Response(JSON.stringify(body), {
    status: init?.status ?? 200,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {})
    }
  })
}

describe('yunxiao-client', () => {
  test('sanitizes exact token, pt- tokens, and x-yunxiao-token headers', () => {
    const raw = `fail with ${SAMPLE_TOKEN} and header x-yunxiao-token: otherSecretValue and pt-9999999999_xyz`
    const cleaned = sanitizeText(raw, SAMPLE_TOKEN)
    assert.ok(!cleaned.includes(SAMPLE_TOKEN))
    assert.ok(!cleaned.includes('otherSecretValue'))
    assert.ok(!cleaned.includes('pt-9999999999_xyz'))
  })

  test('buildWorkitemConditions matches Section 4.3 filter shapes', () => {
    assert.equal(buildWorkitemConditions({}), undefined)

    const raw = buildWorkitemConditions({
      search: '导出',
      statusIds: ['st-1', 'st-2'],
      preset: 'assignedToMe',
      userId: 'u-42'
    })
    assert.ok(raw)
    const parsed = JSON.parse(raw)
    assert.deepEqual(parsed, {
      conditionGroups: [
        [
          {
            fieldIdentifier: 'subject',
            operator: 'CONTAINS',
            value: ['导出'],
            toValue: null,
            className: 'string',
            format: 'input'
          },
          {
            fieldIdentifier: 'status',
            operator: 'CONTAINS',
            value: ['st-1', 'st-2'],
            toValue: null,
            className: 'status',
            format: 'list'
          },
          {
            fieldIdentifier: 'assignedTo',
            operator: 'CONTAINS',
            value: ['u-42'],
            toValue: null,
            className: 'user',
            format: 'list'
          }
        ]
      ]
    })

    const created = JSON.parse(buildWorkitemConditions({ preset: 'createdByMe', userId: 'u-42' })!)
    assert.equal(created.conditionGroups[0][0].fieldIdentifier, 'creator')
  })

  test('listAllProjects paginates until last page', async () => {
    const seenPages: number[] = []
    const client = createYunxiaoClient({
      fetchFn: async (_url, init) => {
        const body = JSON.parse(String(init?.body))
        seenPages.push(body.page)
        assert.equal((init?.headers as Record<string, string>)['x-yunxiao-token'], SAMPLE_TOKEN)
        if (body.page === 1) {
          const pageOne = Array.from({ length: 200 }, (_, i) => ({
            id: `p-${i + 1}`,
            name: `项目${i + 1}`,
            customCode: `P${i + 1}`
          }))
          return jsonResponse(pageOne, {
            headers: { 'x-page': '1', 'x-total-pages': '2', 'x-next-page': '2', 'x-total': '201' }
          })
        }
        return jsonResponse([{ id: 'p-201', name: '项目二', customCode: 'P201', isArchived: true }], {
          headers: { 'x-page': '2', 'x-total-pages': '2', 'x-next-page': '', 'x-total': '201' }
        })
      }
    })

    const projects = await client.listAllProjects('org-1', SAMPLE_TOKEN)
    assert.deepEqual(seenPages, [1, 2])
    assert.equal(projects.length, 201)
    assert.equal(projects[200].archived, true)
  })

  test('searchWorkitems parses pagination headers and enforces 10000 window limit', async () => {
    const fullPage = Array.from({ length: 200 }, (_, i) => ({
      id: `wi-${i + 1}`,
      serialNumber: `P1-${i + 1}`,
      subject: `测试需求 ${i + 1}`,
      status: { id: 'st-open', displayName: '待处理' },
      assignedTo: { id: 'u-1', name: '张三' },
      gmtModified: 1700000000000
    }))
    const client = createYunxiaoClient({
      fetchFn: async () =>
        jsonResponse(fullPage, {
          headers: {
            'x-page': '50',
            'x-per-page': '200',
            'x-total': '12000',
            'x-total-pages': '60',
            'x-next-page': '51'
          }
        })
    })

    const res = await client.searchWorkitems({
      orgId: 'org-1',
      token: SAMPLE_TOKEN,
      projectId: 'p-1',
      category: 'Req',
      preset: 'all',
      statusIds: [],
      search: '',
      orderBy: 'gmtCreate',
      sort: 'desc',
      page: 50,
      perPage: 200
    })

    assert.equal(res.items[0].serialNumber, 'P1-1')
    assert.equal(res.observedStatuses[0].name, '待处理')
    assert.equal(res.pagination.hitWindowLimit, true)
    assert.equal(res.pagination.hasNextPage, false)

    await assert.rejects(
      () =>
        client.searchWorkitems({
          orgId: 'org-1',
          token: SAMPLE_TOKEN,
          projectId: 'p-1',
          category: 'Req',
          preset: 'all',
          statusIds: [],
          search: '',
          orderBy: 'gmtCreate',
          sort: 'desc',
          page: 51,
          perPage: 200
        }),
      (err: unknown) => err instanceof YunxiaoApiError && err.code === 'page_out_of_range'
    )
  })

  test('computePaginationMeta disables next page on short or single-page results', () => {
    const case1 = computePaginationMeta({
      requestedPage: 1,
      requestedPerPage: 20,
      itemCount: 3,
      headers: new Headers({
        'x-page': '1',
        'x-per-page': '20',
        'x-total': '3',
        'x-total-pages': '1',
        'x-next-page': '2'
      })
    })
    assert.equal(case1.hasNextPage, false)
    assert.equal(case1.nextPage, null)

    const case2 = computePaginationMeta({
      requestedPage: 1,
      requestedPerPage: 20,
      itemCount: 3,
      headers: new Headers({
        'x-page': '1',
        'x-per-page': '20',
        'x-next-page': '2'
      })
    })
    assert.equal(case2.hasNextPage, false)
    assert.equal(case2.nextPage, null)

    const case3 = computePaginationMeta({
      requestedPage: 1,
      requestedPerPage: 20,
      itemCount: 3,
      headers: new Headers({
        'x-page': '1',
        'x-per-page': '3',
        'x-next-page': '2'
      })
    })
    assert.equal(case3.hasNextPage, false)
    assert.equal(case3.nextPage, null)

    const case4 = computePaginationMeta({
      requestedPage: 1,
      requestedPerPage: 20,
      itemCount: 20,
      headers: new Headers({
        'x-page': '1',
        'x-per-page': '20',
        'x-total': '20',
        'x-total-pages': '1',
        'x-next-page': '2'
      })
    })
    assert.equal(case4.hasNextPage, false)
    assert.equal(case4.nextPage, null)

    const case5 = computePaginationMeta({
      requestedPage: 1,
      requestedPerPage: 20,
      itemCount: 20,
      headers: new Headers({
        'x-page': '1',
        'x-per-page': '20',
        'x-total': '25',
        'x-total-pages': '2',
        'x-next-page': '2'
      })
    })
    assert.equal(case5.hasNextPage, true)
    assert.equal(case5.nextPage, 2)
  })

  test('getWorkitemDetail parses RICHTEXT description and flexible comment fields', async () => {
    const client = createYunxiaoClient({
      fetchFn: async (url) => {
        const u = String(url)
        if (u.includes('/comments')) {
          return jsonResponse([
            {
              id: 'c-1',
              creator: { name: '王五' },
              createTime: '2026-12-01T10:00:00.000Z',
              content: '<p>已确认修复</p>',
              contentFormat: 'RICHTEXT'
            }
          ])
        }
        return jsonResponse({
          id: 'wi-9',
          serialNumber: 'P1-9',
          subject: '详情测试',
          formatType: 'RICHTEXT',
          description: '<p>描述内容 <strong>加粗</strong></p>',
          status: { id: 'st-1', displayName: '处理中' }
        })
      }
    })

    const detail = await client.getWorkitemDetail('org-1', SAMPLE_TOKEN, 'wi-9')
    assert.equal(detail.descriptionFormat, 'RICHTEXT')
    assert.equal(detail.description, '描述内容 **加粗**')
    assert.equal(detail.comments[0].authorName, '王五')
    assert.equal(detail.comments[0].content, '已确认修复')
    assert.equal(detail.commentsError, null)
  })

  test('getWorkitemDetail isolates non-401 comment failures and sanitizes errors', async () => {
    const client = createYunxiaoClient({
      fetchFn: async (url) => {
        if (String(url).includes('/comments')) {
          return jsonResponse({ errorMessage: `no access ${SAMPLE_TOKEN}` }, { status: 403 })
        }
        return jsonResponse({ id: 'wi-2', serialNumber: 'P1-2', subject: 'ok' })
      }
    })

    const detail = await client.getWorkitemDetail('org-1', SAMPLE_TOKEN, 'wi-2')
    assert.equal(detail.serialNumber, 'P1-2')
    assert.ok(detail.commentsError && !detail.commentsError.includes(SAMPLE_TOKEN))
  })

  test('maps 401 and strips leaked token from error body', async () => {
    const client = createYunxiaoClient({
      fetchFn: async () =>
        jsonResponse({ errorMessage: `invalid token ${SAMPLE_TOKEN}` }, { status: 401 })
    })

    try {
      await client.getCurrentUser(SAMPLE_TOKEN)
      assert.fail('expected 401 error')
    } catch (err) {
      const mapped = toYunxiaoError(err, SAMPLE_TOKEN)
      assert.equal(mapped.code, 'unauthorized')
      assert.ok(!mapped.message.includes(SAMPLE_TOKEN))
    }
  })

  test('listCategoryStatuses collects workflow statuses from workitemTypes', async () => {
    const client = createYunxiaoClient({
      fetchFn: async (url) => {
        const u = String(url)
        if (u.includes('/workflows')) {
          return jsonResponse({
            statuses: [
              { id: 's-1', displayName: '待处理' },
              { id: 's-2', name: '处理中' }
            ]
          })
        }
        return jsonResponse([{ id: 'type-req', enable: true }])
      }
    })

    const statuses = await client.listCategoryStatuses('org-1', 'p-1', 'Req', SAMPLE_TOKEN)
    assert.deepEqual(statuses, [
      { id: 's-1', name: '待处理' },
      { id: 's-2', name: '处理中' }
    ])
  })

  test('listWorkitemTypes filters disabled items and sorts default first', async () => {
    const client = createYunxiaoClient({
      fetchFn: async () =>
        jsonResponse([
          { id: 't-sub', name: '子需求', enable: true, defaultType: false },
          { id: 't-off', name: '停用类型', enable: false, defaultType: false },
          { id: 't-def', name: '产品需求', enable: true, defaultType: true }
        ])
    })

    const types = await client.listWorkitemTypes('org-1', 'p-1', 'Req', SAMPLE_TOKEN)
    assert.deepEqual(types.map((t) => t.id), ['t-def', 't-sub'])
  })

  test('createWorkitem and createWorkitemComment map 403 and sanitize tokens', async () => {
    let capturedBody: Record<string, unknown> | null = null
    const client = createYunxiaoClient({
      fetchFn: async (url, init) => {
        if (String(url).includes('/comments')) {
          return jsonResponse({ errorMessage: `no write ${SAMPLE_TOKEN}` }, { status: 403 })
        }
        capturedBody = JSON.parse(String(init?.body))
        return jsonResponse({ id: 'wi-new', serialNumber: 'P1-99', subject: '新需求' })
      }
    })

    const created = await client.createWorkitem({
      orgId: 'org-1',
      token: SAMPLE_TOKEN,
      projectId: 'p-1',
      workitemTypeId: 't-def',
      assignedTo: 'u-1',
      subject: '新需求',
      description: '详细说明'
    })
    assert.equal(created.serialNumber, 'P1-99')
    assert.equal(capturedBody?.formatType, 'MARKDOWN')
    assert.equal(capturedBody?.spaceId, 'p-1')

    await assert.rejects(
      () =>
        client.createWorkitemComment({
          orgId: 'org-1',
          token: SAMPLE_TOKEN,
          workitemId: 'wi-new',
          content: '评论'
        }),
      (err: unknown) =>
        err instanceof YunxiaoApiError &&
        err.code === 'forbidden' &&
        err.message.includes('工作项评论读写') &&
        !err.message.includes(SAMPLE_TOKEN)
    )
  })

  test('buildWorkitemConditions includes sprint filter when sprintId is set', () => {
    const raw = buildWorkitemConditions({ sprintId: 'sp-12' })
    assert.ok(raw)
    const parsed = JSON.parse(raw)
    assert.deepEqual(parsed.conditionGroups[0][0], {
      fieldIdentifier: 'sprint',
      operator: 'CONTAINS',
      value: ['sp-12'],
      toValue: null,
      className: 'sprint',
      format: 'list'
    })
  })

  test('listSprints sorts DOING before TODO before ARCHIVED', async () => {
    const client = createYunxiaoClient({
      fetchFn: async () =>
        jsonResponse([
          { id: 'sp-old', name: 'S10', status: 'ARCHIVED' },
          { id: 'sp-next', name: 'S13', status: 'TODO' },
          { id: 'sp-now', name: 'S12', status: 'DOING' }
        ])
    })

    const sprints = await client.listSprints('org-1', 'p-1', SAMPLE_TOKEN)
    assert.deepEqual(sprints.map((s) => s.id), ['sp-now', 'sp-next', 'sp-old'])
  })

  test('listOrgMembers filters disabled/deleted accounts and supports search', async () => {
    const methods: string[] = []
    const client = createYunxiaoClient({
      fetchFn: async (url, init) => {
        methods.push(`${init?.method} ${String(url)}`)
        return jsonResponse([
          { userId: 'u-1', name: '张伟', status: 'NORMAL' },
          { userId: 'u-off', name: '离职', status: 'DISABLED' },
          { userId: 'u-del', name: '已删除', status: 'DELETED' }
        ])
      }
    })

    const all = await client.listOrgMembers('org-1', SAMPLE_TOKEN)
    assert.deepEqual(all, [{ userId: 'u-1', name: '张伟' }])
    assert.ok(methods[0].startsWith('GET '))

    const searched = await client.listOrgMembers('org-1', SAMPLE_TOKEN, '张')
    assert.equal(searched.length, 1)
    assert.ok(methods[1].startsWith('POST ') && methods[1].includes('members:search'))
  })

  test('updateWorkitem sends PUT payload, rejects empty update, and maps 403', async () => {
    let putBody: Record<string, unknown> | null = null
    let failForbidden = false
    const client = createYunxiaoClient({
      fetchFn: async (_url, init) => {
        if (failForbidden) {
          return jsonResponse({ errorMessage: `denied ${SAMPLE_TOKEN}` }, { status: 403 })
        }
        assert.equal(init?.method, 'PUT')
        putBody = JSON.parse(String(init?.body))
        return jsonResponse({})
      }
    })

    const res = await client.updateWorkitem({
      orgId: 'org-1',
      token: SAMPLE_TOKEN,
      workitemId: 'wi-1',
      status: 'st-done',
      assignedTo: 'u-2'
    })
    assert.deepEqual(res, { updated: true })
    assert.deepEqual(putBody, { status: 'st-done', assignedTo: 'u-2' })

    await assert.rejects(
      () => client.updateWorkitem({ orgId: 'org-1', token: SAMPLE_TOKEN, workitemId: 'wi-1' }),
      (err: unknown) => err instanceof YunxiaoApiError && err.code === 'invalid_input'
    )

    failForbidden = true
    await assert.rejects(
      () =>
        client.updateWorkitem({
          orgId: 'org-1',
          token: SAMPLE_TOKEN,
          workitemId: 'wi-1',
          status: 'st-done'
        }),
      (err: unknown) =>
        err instanceof YunxiaoApiError &&
        err.code === 'forbidden' &&
        err.message.includes('工作项读写') &&
        !err.message.includes(SAMPLE_TOKEN)
    )
  })

  test('buildWorkitemConditions uses serialNumber for strict issue codes and parentId filter', () => {
    const bySerial = JSON.parse(buildWorkitemConditions({ search: 'core-101' })!)
    assert.equal(bySerial.conditionGroups[0][0].fieldIdentifier, 'serialNumber')
    assert.deepEqual(bySerial.conditionGroups[0][0].value, ['CORE-101'])

    const byParent = JSON.parse(buildWorkitemConditions({ parentId: 'wi-parent' })!)
    assert.equal(byParent.conditionGroups[0][0].fieldIdentifier, 'parentId')
    assert.deepEqual(byParent.conditionGroups[0][0].value, ['wi-parent'])
  })

  test('GET transport retries on 429/503 with zero delay option and surfaces final error', async () => {
    let calls = 0
    const client = createYunxiaoClient({
      retryDelayMs: 0,
      fetchFn: async () => {
        calls += 1
        if (calls === 1) return jsonResponse({ errorMessage: 'rate limit' }, { status: 429 })
        if (calls === 2) return jsonResponse({ errorMessage: 'bad gateway' }, { status: 503 })
        return jsonResponse({ id: 'u-retry', name: '重试成功' })
      }
    })
    const user = await client.getCurrentUser(SAMPLE_TOKEN)
    assert.equal(calls, 3)
    assert.equal(user.id, 'u-retry')
  })

  test('listChildWorkitems and extended updateWorkitem send expected payloads', async () => {
    let putBody: Record<string, unknown> | null = null
    const client = createYunxiaoClient({
      fetchFn: async (_url, init) => {
        if (init?.method === 'PUT') {
          putBody = JSON.parse(String(init.body))
          return jsonResponse({})
        }
        return jsonResponse([{ id: 'child-1', serialNumber: 'CORE-101-1', subject: '子任务' }])
      }
    })
    const children = await client.listChildWorkitems('org-1', SAMPLE_TOKEN, 'p-1', 'wi-1')
    assert.equal(children.length, 1)
    assert.equal(children[0].id, 'child-1')

    await client.updateWorkitem({
      orgId: 'org-1',
      token: SAMPLE_TOKEN,
      workitemId: 'wi-1',
      subject: '新标题',
      description: '新描述',
      sprint: 'sp-9'
    })
    assert.equal(putBody?.subject, '新标题')
    assert.equal(putBody?.description, '新描述')
    assert.equal(putBody?.formatType, 'MARKDOWN')
    assert.equal(putBody?.sprint, 'sp-9')
  })
})
