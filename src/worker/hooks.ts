// Orca lifecycle hooks for Yunxiao context injection, MCP token bridge, auto-linking, and git push detection.
import type { LinkedWorkspace, WorkitemCategory } from '../protocol'
import { extractSerialNumberFromText } from '../task-actions'
import type { WorkerContext } from './context'

function findLinkByWorkspaceId(
  links: Record<string, LinkedWorkspace[]>,
  workspaceId: string | null
): { workitemId: string; link: LinkedWorkspace } | null {
  if (!workspaceId) return null
  for (const [workitemId, list] of Object.entries(links)) {
    const found = list.find((item) => item.workspaceId === workspaceId)
    if (found) return { workitemId, link: found }
  }
  return null
}

function findLinkBySerial(
  links: Record<string, LinkedWorkspace[]>,
  serial: string
): { workitemId: string; link: LinkedWorkspace } | null {
  const target = serial.trim().toUpperCase()
  for (const [workitemId, list] of Object.entries(links)) {
    const found = list.find(
      (item) => (item.workitemSerial ?? '').trim().toUpperCase() === target
    )
    if (found) return { workitemId, link: found }
  }
  return null
}

function extractCommandString(input: unknown): string {
  if (typeof input === 'string') return input
  if (!input || typeof input !== 'object' || Array.isArray(input)) return ''
  const o = input as Record<string, unknown>
  for (const key of ['command', 'cmd', 'CommandLine', 'script']) {
    if (typeof o[key] === 'string') return o[key] as string
  }
  return ''
}

function extractOutputString(output: unknown): string {
  if (typeof output === 'string') return output
  if (!output || typeof output !== 'object') return ''
  try {
    return JSON.stringify(output)
  } catch {
    return ''
  }
}

export function inferCategorySearchOrder(
  branch: string,
  fallback: WorkitemCategory
): WorkitemCategory[] {
  const b = branch.trim()
  if (/^(fix|bug|hotfix)[/-]/i.test(b)) return ['Bug', 'Task', 'Req']
  if (/^task[/-]/i.test(b)) return ['Task', 'Bug', 'Req']
  const all: WorkitemCategory[] = ['Req', 'Task', 'Bug']
  return [fallback, ...all.filter((c) => c !== fallback)]
}

export function registerWorkerHooks(ctx: WorkerContext): void {
  const { orca } = ctx
  if (!orca.hooks || typeof orca.hooks.on !== 'function') return

  orca.hooks.on('workspace.create.after', async (event) => {
    try {
      const serial = extractSerialNumberFromText(event.branch)
      if (!serial) return
      const [creds, links, rawPrefs] = await Promise.all([
        ctx.readCredentials(),
        ctx.readWorkspaceLinks(),
        orca.storage.get('yunxiao.prefs').catch(() => null)
      ])
      if (!creds.organizationId || !creds.token) return
      if (findLinkByWorkspaceId(links, event.workspaceId)) return

      const prefsObj =
        rawPrefs && typeof rawPrefs === 'object' && !Array.isArray(rawPrefs)
          ? (rawPrefs as Record<string, unknown>)
          : null
      const projectId =
        typeof prefsObj?.projectId === 'string' ? prefsObj.projectId.trim() : ''
      if (!projectId) return
      const rawCat = prefsObj?.category
      const category: WorkitemCategory =
        rawCat === 'Bug' || rawCat === 'Task' ? rawCat : 'Req'

      const { client } = ctx.getClients(creds.apiBaseUrl)
      const order = inferCategorySearchOrder(event.branch, category)
      let match: Awaited<ReturnType<typeof client.searchWorkitems>>['items'][number] | undefined
      for (const cat of order) {
        const res = await client
          .searchWorkitems({
            orgId: creds.organizationId,
            token: creds.token,
            projectId,
            category: cat,
            preset: 'all',
            statusIds: [],
            search: '',
            serialNumber: serial,
            orderBy: 'gmtCreate',
            sort: 'desc',
            page: 1,
            perPage: 5
          })
          .catch(() => null)
        if (!res) continue
        match = res.items.find(
          (wi) => wi.serialNumber.trim().toUpperCase() === serial.toUpperCase()
        )
        if (match) break
      }
      if (!match) return

      await ctx.upsertWorkspaceLink(match.id, {
        workspaceId: event.workspaceId,
        name: event.branch,
        branch: event.branch,
        projectName: null,
        linkedAt: Date.now(),
        workitemSerial: match.serialNumber,
        workitemSubject: match.subject
      })
      orca.log(`已自动关联工作区 ${event.workspaceId} -> ${match.serialNumber}`)
      orca.panels.post('yunxiao.workitemAutoLinked', {
        workitemId: match.id,
        serial: match.serialNumber,
        workspaceId: event.workspaceId
      })
    } catch {
      // Observe-only hook: never surface errors.
    }
  })

  orca.hooks.on('agent.launch.before', async (event, next) => {
    try {
      const creds = await ctx.readCredentials()
      if (!creds.enableHooksEnvInjection && !creds.enableMcpTokenBridge) {
        return next()
      }
      const extraEnv: Record<string, string> = {}
      if (creds.enableHooksEnvInjection) {
        if (creds.organizationId) {
          extraEnv.YUNXIAO_ORG_ID = creds.organizationId
        }
        if (creds.apiBaseUrl) {
          extraEnv.YUNXIAO_API_BASE_URL = creds.apiBaseUrl
        }
        if (event.workspaceId) {
          const links = await ctx.readWorkspaceLinks()
          const matched = findLinkByWorkspaceId(links, event.workspaceId)
          if (matched) {
            extraEnv.YUNXIAO_WORKITEM_ID = matched.workitemId
            if (matched.link.workitemSerial) {
              extraEnv.YUNXIAO_SERIAL = matched.link.workitemSerial
            }
          }
        }
      }
      // Explicitly opt-in only: bridge encrypted PAT to YUNXIAO_ACCESS_TOKEN for MCP server; never log.
      if (creds.enableMcpTokenBridge && ctx.hasCap('secrets:own') && creds.token) {
        extraEnv.YUNXIAO_ACCESS_TOKEN = creds.token
      }

      if (Object.keys(extraEnv).length === 0) {
        return next()
      }
      return next({
        ...event,
        env: { ...event.env, ...extraEnv }
      })
    } catch {
      return next()
    }
  })

  orca.hooks.on('agent.prompt.before', async (event, next) => {
    try {
      const creds = await ctx.readCredentials()
      if (!creds.enablePromptAutoEnrich) return next()
      if (event.prompt.includes('[云效上下文]')) return next()
      const serial = extractSerialNumberFromText(event.prompt)
      if (!serial) return next()
      const links = await ctx.readWorkspaceLinks()
      const matched = findLinkBySerial(links, serial)
      if (!matched?.link.workitemSubject) return next()
      const enriched = `${event.prompt}\n\n[云效上下文] 关联工作项 ${serial}：${matched.link.workitemSubject}`
      return next({ ...event, prompt: enriched })
    } catch {
      return next()
    }
  })

  orca.hooks.on('agent.tool.after', async (event) => {
    try {
      const cmd = extractCommandString(event.input)
      if (!/\bgit\s+push\b/i.test(cmd)) return
      const out = extractOutputString(event.output)
      if (/\b(rejected|fatal:|error:\s*failed to push)\b/i.test(out)) return
      if (!event.workspaceId) return

      const links = await ctx.readWorkspaceLinks()
      const matched = findLinkByWorkspaceId(links, event.workspaceId)
      const serial = matched?.link.workitemSerial ?? null
      const branch = matched?.link.branch ?? null

      if (serial) {
        await ctx.updateStatusBar({
          text: `${serial} 已推送`,
          icon: 'upload',
          tone: 'success',
          tooltip: `代码已推送，可在云效面板一键发起 PR`
        })
        await ctx.notifyIfEnabled(
          `代码已推送：${serial}`,
          '检测到 git push 完成，可前往云效面板一键发起 PR。'
        )
      }
      orca.panels.post('yunxiao.gitPushed', {
        workspaceId: event.workspaceId,
        serial,
        branch
      })
    } catch {
      // Observe-only hook: ignore errors.
    }
  })
}
