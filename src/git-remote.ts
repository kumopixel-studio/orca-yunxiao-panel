// Read-only git remote inspection and Codeup repository auto-matching (worker only).

import { spawn } from 'node:child_process'
import type { CodeupRepo } from './protocol'

const GIT_TIMEOUT_MS = 2000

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

export function readGitOriginUrl(cwd: string): Promise<string | null> {
  if (!cwd || !cwd.trim()) return Promise.resolve(null)
  return new Promise((resolve) => {
    let settled = false
    const done = (val: string | null) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(val)
    }

    let child: ReturnType<typeof spawn>
    try {
      child = spawn('git', ['-C', cwd, 'remote', 'get-url', 'origin'], {
        stdio: ['ignore', 'pipe', 'ignore'],
        windowsHide: true
      })
    } catch {
      done(null)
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
      done(null)
    }, GIT_TIMEOUT_MS)

    child.on('error', () => done(null))
    child.on('close', (code) => {
      if (code === 0) {
        const out = Buffer.concat(chunks).toString('utf8').trim()
        done(out || null)
      } else {
        done(null)
      }
    })
  })
}
