// DevOps extension modules state (TestHub, AppStack, Packages).
import { atom, plugin, read, set } from 'orca'
import { openWorkspaceComposerForTarget } from './panel-state'
import type {
  AppStackApp,
  AppStackChangeOrder,
  AppStackEnv,
  PackageArtifact,
  PackageRepo,
  TestHubCase,
  YunxiaoError
} from './protocol'
import { handleUnauthorized, showFeedback } from './state/core'
import { buildGenerateTestsPrompt } from './task-actions'

export type DevOpsTab = 'testhub' | 'appstack' | 'packages'

export const devopsActiveTabAtom = atom<DevOpsTab>('testhub')

// TestHub state.
export const testhubRepoIdDraftAtom = atom<string>('')
export const testhubSearchDraftAtom = atom<string>('')
export const testhubCasesAtom = atom<TestHubCase[]>([])
export const testhubLoadingAtom = atom<boolean>(false)
export const testhubErrorAtom = atom<YunxiaoError | null>(null)

// AppStack state.
export const appstackSearchDraftAtom = atom<string>('')
export const appstackAppsAtom = atom<AppStackApp[]>([])
export const appstackLoadingAtom = atom<boolean>(false)
export const appstackErrorAtom = atom<YunxiaoError | null>(null)
export const appstackSelectedAppAtom = atom<string | null>(null)
export const appstackEnvsAtom = atom<AppStackEnv[]>([])
export const appstackOrdersAtom = atom<AppStackChangeOrder[]>([])
export const appstackDetailLoadingAtom = atom<boolean>(false)

// Packages state.
export const packagesTypeFilterAtom = atom<string>('ALL')
export const packagesReposAtom = atom<PackageRepo[]>([])
export const packagesLoadingAtom = atom<boolean>(false)
export const packagesErrorAtom = atom<YunxiaoError | null>(null)
export const packagesSelectedRepoIdAtom = atom<string | null>(null)
export const packagesSearchDraftAtom = atom<string>('')
export const packagesArtifactsAtom = atom<PackageArtifact[]>([])
export const packagesArtifactsLoadingAtom = atom<boolean>(false)

export async function loadTestCases(): Promise<void> {
  set(testhubLoadingAtom, true)
  set(testhubErrorAtom, null)
  const testRepoId = read(testhubRepoIdDraftAtom).trim()
  const search = read(testhubSearchDraftAtom).trim()
  try {
    const res = await plugin.request('devops.listTestCases', {
      ...(testRepoId ? { testRepoId } : {}),
      ...(search ? { search } : {})
    })
    if (!res.ok) {
      handleUnauthorized(res.error)
      set(testhubErrorAtom, res.error)
      return
    }
    set(testhubCasesAtom, res.data.items)
  } catch (err) {
    set(testhubErrorAtom, {
      code: 'network_error',
      message: err instanceof Error ? err.message : '加载测试用例失败。',
      retryable: true
    })
  } finally {
    set(testhubLoadingAtom, false)
  }
}

export function launchAgentTestsForCase(tc: TestHubCase): void {
  openWorkspaceComposerForTarget({
    kind: 'workitem',
    id: `testcase:${tc.id}`,
    badge: tc.serialNumber,
    title: `生成自动化测试：${tc.subject}`,
    suggestedBranch: `test/${tc.serialNumber}`.slice(0, 60),
    initialPrompt: buildGenerateTestsPrompt(tc),
    initialMode: 'launch'
  })
}

export async function loadAppStackApps(): Promise<void> {
  set(appstackLoadingAtom, true)
  set(appstackErrorAtom, null)
  const search = read(appstackSearchDraftAtom).trim()
  try {
    const res = await plugin.request('devops.listApps', {
      ...(search ? { search } : {})
    })
    if (!res.ok) {
      handleUnauthorized(res.error)
      set(appstackErrorAtom, res.error)
      return
    }
    set(appstackAppsAtom, res.data.items)
  } catch (err) {
    set(appstackErrorAtom, {
      code: 'network_error',
      message: err instanceof Error ? err.message : '加载应用列表失败。',
      retryable: true
    })
  } finally {
    set(appstackLoadingAtom, false)
  }
}

export async function selectAppStackApp(appName: string): Promise<void> {
  set(appstackSelectedAppAtom, appName)
  set(appstackDetailLoadingAtom, true)
  set(appstackEnvsAtom, [])
  set(appstackOrdersAtom, [])
  try {
    const res = await plugin.request('devops.listAppEnvsAndOrders', { appName })
    if (!res.ok) {
      handleUnauthorized(res.error)
      showFeedback('error', res.error.message)
      return
    }
    set(appstackEnvsAtom, res.data.envs)
    set(appstackOrdersAtom, res.data.orders)
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '加载应用环境与发布单失败。')
  } finally {
    set(appstackDetailLoadingAtom, false)
  }
}

export async function loadPackageRepos(): Promise<void> {
  set(packagesLoadingAtom, true)
  set(packagesErrorAtom, null)
  const repoTypes = read(packagesTypeFilterAtom)
  try {
    const res = await plugin.request('devops.listPackageRepos', {
      ...(repoTypes && repoTypes !== 'ALL' ? { repoTypes } : {})
    })
    if (!res.ok) {
      handleUnauthorized(res.error)
      set(packagesErrorAtom, res.error)
      return
    }
    set(packagesReposAtom, res.data.items)
  } catch (err) {
    set(packagesErrorAtom, {
      code: 'network_error',
      message: err instanceof Error ? err.message : '加载制品仓库失败。',
      retryable: true
    })
  } finally {
    set(packagesLoadingAtom, false)
  }
}

export async function selectPackageRepo(repoId: string): Promise<void> {
  set(packagesSelectedRepoIdAtom, repoId)
  await loadPackageArtifacts(repoId)
}

export async function loadPackageArtifacts(repoId?: string): Promise<void> {
  const targetRepo = (repoId ?? read(packagesSelectedRepoIdAtom) ?? '').trim()
  if (!targetRepo) return
  set(packagesArtifactsLoadingAtom, true)
  const search = read(packagesSearchDraftAtom).trim()
  try {
    const res = await plugin.request('devops.listPackageArtifacts', {
      repoId: targetRepo,
      ...(search ? { search } : {})
    })
    if (!res.ok) {
      handleUnauthorized(res.error)
      showFeedback('error', res.error.message)
      return
    }
    set(packagesArtifactsAtom, res.data.items)
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '加载制品列表失败。')
  } finally {
    set(packagesArtifactsLoadingAtom, false)
  }
}
