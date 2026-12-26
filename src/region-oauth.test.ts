import { createHash } from 'node:crypto'
import { describe, test } from 'orca/testing'
import assert from 'node:assert/strict'
import {
  generatePkcePair,
  isRegionApiBaseUrl,
  normalizeApiBaseUrl,
  oauthPlaceholderOrganizationId,
  parseOAuthBundle
} from './oauth-region'
import { createYunxiaoTransport } from './yunxiao-client'

describe('Yunxiao Region edition transport and OAuth helpers', () => {
  test('recognizes Region base URLs and normalizes scheme/trailing slashes', () => {
    assert.equal(isRegionApiBaseUrl('https://myorg-cn-shanghai.devops.aliyuncs.com'), true)
    assert.equal(isRegionApiBaseUrl('https://openapi-rdc.aliyuncs.com'), false)
    assert.equal(isRegionApiBaseUrl('http://myorg-cn-shanghai.devops.aliyuncs.com'), false)
    assert.equal(isRegionApiBaseUrl(''), false)
    assert.equal(isRegionApiBaseUrl(null), false)
    assert.equal(normalizeApiBaseUrl('myorg.devops.aliyuncs.com/'), 'https://myorg.devops.aliyuncs.com')
  })

  test('strips /organizations/{id} for Region requests and preserves it for Central', async () => {
    const urls: string[] = []
    const fetchFn = (async (url: string | URL) => {
      urls.push(String(url))
      return new Response(JSON.stringify({ id: 'u1', name: 'tester' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      })
    }) as typeof fetch

    const regionTransport = createYunxiaoTransport({
      baseUrl: 'https://myorg-cn-beijing.devops.aliyuncs.com',
      fetchFn
    })
    await regionTransport.requestJson('/oapi/v1/platform/user', { method: 'GET', token: 't' })
    await regionTransport.requestJson(
      '/oapi/v1/codeup/organizations/region/repositories/123/changeRequests/7/comments/list',
      { method: 'POST', token: 't', body: {} }
    )
    await regionTransport.requestJson(
      '/oapi/v1/projex/organizations/region/projects:search',
      { method: 'POST', token: 't', body: {} }
    )

    assert.deepEqual(urls, [
      'https://myorg-cn-beijing.devops.aliyuncs.com/oapi/v1/platform/user',
      'https://myorg-cn-beijing.devops.aliyuncs.com/oapi/v1/codeup/repositories/123/changeRequests/7/comments/list',
      'https://myorg-cn-beijing.devops.aliyuncs.com/oapi/v1/projex/projects:search'
    ])

    urls.length = 0
    const centralTransport = createYunxiaoTransport({
      baseUrl: 'https://openapi-rdc.aliyuncs.com',
      fetchFn
    })
    await centralTransport.requestJson(
      '/oapi/v1/codeup/organizations/org123/repositories',
      { method: 'GET', token: 't' }
    )
    assert.deepEqual(urls, [
      'https://openapi-rdc.aliyuncs.com/oapi/v1/codeup/organizations/org123/repositories'
    ])
  })

  test('generates S256 PKCE challenge matching SHA-256 of verifier', () => {
    const { verifier, challenge } = generatePkcePair()
    assert.ok(verifier.length >= 40)
    assert.ok(!/[+/=]/.test(verifier) && !/[+/=]/.test(challenge))
    const expected = createHash('sha256').update(verifier).digest('base64url')
    assert.equal(challenge, expected)
  })

  test('validates stored OAuth bundle and uses Region placeholder org id', () => {
    const good = {
      kind: 'oauth',
      clientId: 'cid',
      accessToken: 'oat-abc',
      refreshToken: 'ort-def',
      expiresAt: Date.now() + 3600_000,
      apiBaseUrl: 'https://myorg-cn-beijing.devops.aliyuncs.com'
    }
    assert.deepEqual(parseOAuthBundle(good), good)
    assert.equal(parseOAuthBundle({ ...good, kind: 'pat' }), null)
    assert.equal(parseOAuthBundle({ ...good, accessToken: '' }), null)
    assert.equal(parseOAuthBundle({ ...good, apiBaseUrl: 'https://openapi-rdc.aliyuncs.com' }), null)
    assert.equal(parseOAuthBundle('not an object'), null)
    assert.equal(oauthPlaceholderOrganizationId(), 'region')
  })
})
