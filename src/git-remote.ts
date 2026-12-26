// Read-only git remote inspection and Codeup repository auto-matching (worker only).

import { spawn } from 'node:child_process'
import type { CodeupGitPreflight, CodeupRepo } from './protocol'

const GIT_TIMEOUT_MS = 2500

export function isLocalHost(hostId: string | null | undefined): boolean {
  return !hostId || hostId === 'local'
}

export function runGit(
  cwd: string,
  args: readonly string[],
  timeoutMs = GIT_TIMEOUT_MS
): Promise<{ ok: boolean; stdout: string }> {
  if (!cwd || !cwd.trim()) return Promise.resolve({ ok: false, stdout: '' })
  return new Promise((resolve) => {
    let settled = false
    const done = (val: { ok: boolean; stdout: string }) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(val)
    }

    let child: ReturnType<typeof spawn>
    try {
      child = spawn('git', ['-C', cwd, ...args], {
        stdio: ['ignore', 'pipe', 'ignore'],
        windowsHide: true
      })
    } catch {
      done({ ok: false, stdout: '' })
      return
    }

    const chunks: Buffer[] = []
    child.stdout?.on('data', (chunk: Buffer) => chunks.push(chunk))
    const timer = setTimeout(() => {
      try {
        child.kill()
      } catch {
        // ignore
      }
      done({ ok: false, stdout: '' })
    }, timeoutMs)

    child.on('error', () => done({ ok: false, stdout: '' }))
    child.on('close', (code) => {
      if (code === 0) {
        done({ ok: true, stdout: Buffer.concat(chunks).toString('utf8').trim() })
      } else {
        done({ ok: false, stdout: '' })
      }
    })
  })
}

export function extractCodeupRepoPath(remoteUrl: string): string | null {
  const trimmed = remoteUrl.trim()
  if (!trimmed) return null

  // SSH SCP-like syntax: git@codeup.aliyun.com:org/group/repo.git
  const scpMatch = /^[^@\s]+@[^:\s]+:(.+)$/.exec(trimmed)
  if (scpMatch) {
    return normalizeRepoPath(scpMatch[1])
  }

  // URL syntax: https://codeup.aliyun.com/org/group/repo.git or ssh://git@codeup.aliyun.com/org/repo.git
  try {
    const parsed = new URL(trimmed)
    return normalizeRepoPath(parsed.pathname)
  } catch {
    return null
  }
}

function normalizeRepoPath(raw: string): string | null {
  const cleaned = raw
    .trim()
    .replace(/^\/+/, '')
    .replace(/\/+$/, '')
    .replace(/\.git$/i, '')
    .toLowerCase()
  return cleaned || null
}

export function matchCodeupRepository(
  repos: readonly CodeupRepo[],
  hint: {
    remoteUrl?: string | null
    projectName?: string | null
    workspaceName?: string | null
  }
): CodeupRepo | null {
  if (repos.length === 0) return null

  const remotePath = hint.remoteUrl ? extractCodeupRepoPath(hint.remoteUrl) : null
  if (remotePath) {
    // 1. Exact pathWithNamespace or webUrl pathname match.
    for (const repo of repos) {
      const pwn = normalizeRepoPath(repo.pathWithNamespace)
      if (pwn && pwn === remotePath) return repo
      if (repo.webUrl) {
        const webPath = extractCodeupRepoPath(repo.webUrl)
        if (webPath && webPath === remotePath) return repo
      }
    }
    // 2. Tail segment match (e.g., repo path matches last segment of remote URL).
    const lastSeg = remotePath.split('/').pop() ?? ''
    if (lastSeg) {
      const exactPathMatches = repos.filter(
        (r) => r.path.toLowerCase() === lastSeg || r.name.toLowerCase() === lastSeg
      )
      if (exactPathMatches.length === 1) return exactPathMatches[0]
    }
  }

  // 3. Fallback: exact match against Orca projectName or workspaceName.
  const candidates = [hint.projectName, hint.workspaceName]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim().toLowerCase())

  for (const cand of candidates) {
    const match = repos.find(
      (r) => r.path.toLowerCase() === cand || r.name.toLowerCase() === cand
    )
    if (match) return match
  }

  return null
}

export async function readGitOriginUrl(cwd: string): Promise<string | null> {
  const res = await runGit(cwd, ['remote', 'get-url', 'origin'], 2000)
  return res.ok && res.stdout ? res.stdout : null
}

export async function readGitPreflight(
  cwd: string,
  targetBranch?: string | null
): Promise<CodeupGitPreflight> {
  const warnings: string[] = []
  const branchRes = await runGit(cwd, ['rev-parse', '--abbrev-ref', 'HEAD'])
  if (!branchRes.ok) {
    return {
      isLocal: true,
      branch: null,
      dirty: false,
      dirtyFiles: 0,
      hasUpstream: false,
      unpushedCount: 0,
      behindTargetCount: null,
      warnings: [],
      error: '无法读取当前目录的 Git 状态，请确认是有效的 Git 工作区。'
    }
  }
  const branch = branchRes.stdout || null
  const statusRes = await runGit(cwd, ['status', '--porcelain'])
  const dirtyLines = statusRes.ok && statusRes.stdout ? statusRes.stdout.split(/\r?\n/).filter(Boolean) : []
  const dirtyFiles = dirtyLines.length
  const dirty = dirtyFiles > 0
  if (dirty) {
    warnings.push(`工作区有 ${dirtyFiles} 个未提交改动文件，创建 PR 前请确认是否需要提交。`)
  }

  const upstreamRes = await runGit(cwd, ['rev-list', '--count', '@{u}..HEAD'])
  const hasUpstream = upstreamRes.ok
  const unpushedCount = hasUpstream ? Number.parseInt(upstreamRes.stdout, 10) || 0 : 0
  if (!hasUpstream) {
    warnings.push('当前分支尚未关联远端追踪分支（可能还未 git push）。')
  } else if (unpushedCount > 0) {
    warnings.push(`本地有 ${unpushedCount} 个提交尚未推送到远端。`)
  }

  let behindTargetCount: number | null = null
  const target = targetBranch?.trim()
  if (target) {
    const behindRes = await runGit(cwd, ['rev-list', '--count', `HEAD..origin/${target}`])
    if (behindRes.ok) {
      behindTargetCount = Number.parseInt(behindRes.stdout, 10) || 0
      if (behindTargetCount > 0) {
        warnings.push(`当前分支落后 origin/${target} 共 ${behindTargetCount} 个提交，建议先 rebase/merge。`)
      }
    }
  }

  return {
    isLocal: true,
    branch,
    dirty,
    dirtyFiles,
    hasUpstream,
    unpushedCount,
    behindTargetCount,
    warnings,
    error: null
  }
}

export async function readGitBranchDiffSummary(
  cwd: string,
  targetBranch?: string | null
): Promise<{ commits: string[]; diffStat: string }> {
  const target = targetBranch?.trim()
  let range = 'HEAD~5..HEAD'
  let diffRange = 'HEAD~5..HEAD'
  if (target) {
    const verify = await runGit(cwd, ['rev-parse', '--verify', `origin/${target}`])
    if (verify.ok) {
      range = `origin/${target}..HEAD`
      diffRange = `origin/${target}...HEAD`
    } else {
      const localVerify = await runGit(cwd, ['rev-parse', '--verify', target])
      if (localVerify.ok) {
        range = `${target}..HEAD`
        diffRange = `${target}...HEAD`
      }
    }
  }
  const [logRes, statRes] = await Promise.all([
    runGit(cwd, ['log', '--oneline', '-n', '20', range]),
    runGit(cwd, ['diff', '--stat', diffRange])
  ])
  const commits = logRes.ok && logRes.stdout ? logRes.stdout.split(/\r?\n/).filter(Boolean) : []
  const diffStat = statRes.ok ? statRes.stdout : ''
  return { commits, diffStat }
}
