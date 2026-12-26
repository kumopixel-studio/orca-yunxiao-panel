// Pure Yunxiao DevOps extension OpenAPI client (TestHub, AppStack, Packages).
// Zero imports from 'orca' or 'node:*'.

import type {
  AppStackApp,
  AppStackChangeOrder,
  AppStackEnv,
  PackageArtifact,
  PackageRepo,
  TestHubCase
} from './protocol'
import {
  asRecord,
  asString,
  buildQueryString,
  createYunxiaoTransport,
  extractArray,
  parseTimestamp,
  YunxiaoApiError,
  type YunxiaoClientOptions
} from './yunxiao-client'

const enc = encodeURIComponent

function extractDevopsArray(body: unknown): unknown[] {
  const direct = extractArray(body)
  if (direct.length > 0 || Array.isArray(body)) return direct
  const obj = asRecord(body)
  if (!obj) return []
  for (const key of ['data', 'items', 'list', 'records', 'testcases', 'apps', 'envs', 'changeOrders', 'repositories', 'artifacts']) {
    if (Array.isArray(obj[key])) return obj[key] as unknown[]
  }
  return []
}

function mapModuleError(err: unknown, moduleName: string, permHint: string): never {
  if (err instanceof YunxiaoApiError) {
    if (err.code === 'forbidden') {
      throw new YunxiaoApiError(
        'forbidden',
        `无权限访问「${moduleName}」，请确认个人访问令牌已授予${permHint}权限`,
        { status: 403, retryable: false }
      )
    }
    if (err.code === 'not_found') {
      throw new YunxiaoApiError(
        'not_found',
        `当前组织或端点暂未开放「${moduleName}」接口（404）`,
        { status: 404, retryable: false }
      )
    }
  }
  throw err
}

function normalizeTestCase(raw: unknown, fallbackRepoId: string): TestHubCase | null {
  const o = asRecord(raw)
  if (!o) return null
  const id = asString(o.identifier) ?? asString(o.id) ?? asString(o.testcaseId)
  if (!id) return null
  const subject = asString(o.subject) ?? asString(o.name) ?? asString(o.title) ?? id
  const serialNumber = asString(o.serialNumber) ?? asString(o.identifier) ?? id
  const priorityObj = asRecord(o.priority)
  const statusObj = asRecord(o.status)
  return {
    id,
    serialNumber,
    subject,
    priority: priorityObj ? (asString(priorityObj.name) ?? asString(priorityObj.value)) : asString(o.priority),
    status: statusObj ? (asString(statusObj.name) ?? asString(statusObj.displayName)) : asString(o.status),
    testRepoId: asString(o.testRepoId) ?? fallbackRepoId,
    updatedAt: parseTimestamp(o.gmtModified ?? o.updatedAt ?? o.gmtCreate)
  }
}

function normalizeApp(raw: unknown): AppStackApp | null {
  const o = asRecord(raw)
  if (!o) return null
  const name = asString(o.name) ?? asString(o.appName)
  if (!name) return null
  return {
    name,
    description: asString(o.description),
    creator: asString(o.creator) ?? asString(o.creatorName),
    gmtCreate: parseTimestamp(o.gmtCreate ?? o.createTime)
  }
}

function normalizeEnv(raw: unknown): AppStackEnv | null {
  const o = asRecord(raw)
  if (!o) return null
  const name = asString(o.name) ?? asString(o.envName)
  if (!name) return null
  return {
    name,
    alias: asString(o.alias) ?? asString(o.displayName),
    status: asString(o.status) ?? asString(o.state)
  }
}

function normalizeChangeOrder(raw: unknown): AppStackChangeOrder | null {
  const o = asRecord(raw)
  if (!o) return null
  const id = asString(o.id) ?? asString(o.changeOrderId) ?? asString(o.sn)
  if (!id) return null
  return {
    id,
    name: asString(o.name) ?? asString(o.title) ?? `发布单 ${id}`,
    envName: asString(o.envName) ?? asString(o.environmentName),
    status: asString(o.status) ?? asString(o.state) ?? 'UNKNOWN',
    creator: asString(o.creator) ?? asString(o.creatorName),
    gmtCreate: parseTimestamp(o.gmtCreate ?? o.createTime)
  }
}

function normalizePackageRepo(raw: unknown): PackageRepo | null {
  const o = asRecord(raw)
  if (!o) return null
  const id = asString(o.repoId) ?? asString(o.id)
  if (!id) return null
  return {
    id,
    name: asString(o.repoName) ?? asString(o.name) ?? id,
    type: (asString(o.repoType) ?? asString(o.type) ?? 'GENERIC').toUpperCase(),
    category: asString(o.repoCategory) ?? asString(o.category),
    url: asString(o.repoUrl) ?? asString(o.url)
  }
}

function normalizePackageArtifact(raw: unknown): PackageArtifact | null {
  const o = asRecord(raw)
  if (!o) return null
  const module = asString(o.module) ?? asString(o.name) ?? asString(o.artifactId)
  const id = asString(o.id) ?? module
  if (!id || !module) return null
  const latest = asRecord(o.latestVersion)
  const latestVersion =
    (latest ? asString(latest.version) : asString(o.latestVersion)) ?? asString(o.version)
  const versionCount =
    typeof o.versionCount === 'number' && Number.isFinite(o.versionCount)
      ? o.versionCount
      : null
  return {
    id,
    module,
    organization: asString(o.organization) ?? asString(o.groupId),
    latestVersion,
    versionCount,
    updatedAt: parseTimestamp(o.gmtModified ?? o.updateTime ?? o.gmtCreate)
  }
}

export function createDevopsClient(options: YunxiaoClientOptions = {}) {
  const { requestJson } = createYunxiaoTransport(options)

  return {
    // TestHub
    async searchTestCases(
      orgId: string,
      token: string,
      params: { testRepoId?: string; search?: string; page?: number; perPage?: number; signal?: AbortSignal } = {}
    ): Promise<TestHubCase[]> {
      const repoId = params.testRepoId?.trim() || ''
      const page = Math.max(1, Math.round(params.page || 1))
      const perPage = Math.min(50, Math.max(1, Math.round(params.perPage || 20)))
      const search = params.search?.trim() || ''
      try {
        if (repoId) {
          const conditionsObj = search
            ? {
                conditionGroups: [
                  [
                    {
                      fieldIdentifier: 'subject',
                      operator: 'CONTAINS',
                      value: [search],
                      toValue: null,
                      className: 'string',
                      format: 'input'
                    }
                  ]
                ]
              }
            : { conditionGroups: [] }
          const { body } = await requestJson(
            `/oapi/v1/testhub/organizations/${enc(orgId)}/testRepos/${enc(repoId)}/testcases:search`,
            {
              method: 'POST',
              token,
              body: {
                conditions: JSON.stringify(conditionsObj),
                orderBy: 'gmtCreate',
                sort: 'desc',
                page,
                perPage
              },
              signal: params.signal
            }
          )
          return extractDevopsArray(body)
            .map((entry) => normalizeTestCase(entry, repoId))
            .filter((x): x is TestHubCase => x !== null)
        }

        // Without explicit testRepoId, query testPlans overview so users immediately see TestHub data.
        const qs = buildQueryString({ page, perPage, ...(search ? { name: search } : {}) })
        const { body } = await requestJson(
          `/oapi/v1/testhub/organizations/${enc(orgId)}/testPlans${qs}`,
          { method: 'GET', token, signal: params.signal }
        )
        return extractDevopsArray(body)
          .map((entry) => normalizeTestCase(entry, 'testPlans'))
          .filter((x): x is TestHubCase => x !== null)
      } catch (err) {
        mapModuleError(err, '测试管理（TestHub）', '测试管理（TestHub）只读')
      }
    },

    // AppStack
    async listApplications(
      orgId: string,
      token: string,
      params: { search?: string; signal?: AbortSignal } = {}
    ): Promise<AppStackApp[]> {
      const qs = buildQueryString({
        pagination: 'keyset',
        perPage: 20,
        orderBy: 'id',
        sort: 'desc',
        ...(params.search?.trim() ? { name: params.search.trim() } : {})
      })
      try {
        const { body } = await requestJson(
          `/oapi/v1/appstack/organizations/${enc(orgId)}/apps:search${qs}`,
          { method: 'GET', token, signal: params.signal }
        )
        return extractDevopsArray(body)
          .map(normalizeApp)
          .filter((x): x is AppStackApp => x !== null)
      } catch (err) {
        mapModuleError(err, '应用交付（AppStack）', '应用交付（AppStack）只读')
      }
    },

    async listEnvironments(
      orgId: string,
      token: string,
      appName: string,
      signal?: AbortSignal
    ): Promise<AppStackEnv[]> {
      const qs = buildQueryString({ perPage: 20, page: 1 })
      try {
        const { body } = await requestJson(
          `/oapi/v1/appstack/organizations/${enc(orgId)}/apps/${enc(appName)}/envs${qs}`,
          { method: 'GET', token, signal }
        )
        return extractDevopsArray(body)
          .map(normalizeEnv)
          .filter((x): x is AppStackEnv => x !== null)
      } catch (err) {
        mapModuleError(err, '应用环境列表', '应用交付（AppStack）只读')
      }
    },

    async listChangeOrders(
      orgId: string,
      token: string,
      appName: string,
      signal?: AbortSignal
    ): Promise<AppStackChangeOrder[]> {
      try {
        const { body } = await requestJson(
          `/oapi/v1/appstack/organizations/${enc(orgId)}/apps/${enc(appName)}/changeOrders/api`,
          {
            method: 'POST',
            token,
            body: { perPage: 15, page: 1 },
            signal
          }
        )
        return extractDevopsArray(body)
          .map(normalizeChangeOrder)
          .filter((x): x is AppStackChangeOrder => x !== null)
      } catch (err) {
        mapModuleError(err, '应用发布单列表', '应用交付（AppStack）只读')
      }
    },

    // Packages
    async listPackageRepos(
      orgId: string,
      token: string,
      params: { repoTypes?: string; signal?: AbortSignal } = {}
    ): Promise<PackageRepo[]> {
      const qs = buildQueryString({
        page: 1,
        perPage: 50,
        ...(params.repoTypes?.trim() && params.repoTypes.trim().toUpperCase() !== 'ALL'
          ? { repoTypes: params.repoTypes.trim().toUpperCase() }
          : {})
      })
      try {
        const { body } = await requestJson(
          `/oapi/v1/packages/organizations/${enc(orgId)}/repositories${qs}`,
          { method: 'GET', token, signal: params.signal }
        )
        return extractDevopsArray(body)
          .map(normalizePackageRepo)
          .filter((x): x is PackageRepo => x !== null)
      } catch (err) {
        mapModuleError(err, '制品仓库（Packages）', '制品仓库（Packages）只读')
      }
    },

    async listPackageArtifacts(
      orgId: string,
      token: string,
      repoId: string,
      params: { search?: string; signal?: AbortSignal } = {}
    ): Promise<PackageArtifact[]> {
      const qs = buildQueryString({
        page: 1,
        perPage: 30,
        ...(params.search?.trim() ? { search: params.search.trim() } : {})
      })
      try {
        const { body } = await requestJson(
          `/oapi/v1/packages/organizations/${enc(orgId)}/repositories/${enc(repoId)}/artifacts${qs}`,
          { method: 'GET', token, signal: params.signal }
        )
        return extractDevopsArray(body)
          .map(normalizePackageArtifact)
          .filter((x): x is PackageArtifact => x !== null)
      } catch (err) {
        mapModuleError(err, '制品列表（Packages）', '制品仓库（Packages）只读')
      }
    }
  }
}
