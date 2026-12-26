// Orca host workspace, batch dispatch, editor, terminal, session history, and automation handlers.
import type {
  BatchDispatchResultItem,
  LinkedWorkspace,
  OrcaAgentRuntime,
  OrcaAgentSession,
  OrcaAutomationSummary,
  OrcaProjectOption,
  OrcaWorkspaceOption
} from '../protocol'
import { sanitizeText } from '../yunxiao-client'
import { mapHostError, type WorkerContext } from './context'

export function registerOrcaHandlers(ctx: WorkerContext): void {
  const { orca } = ctx

  orca.panels.handle('orca.getWorkspaceState', async () => {
    if (!orca.host.has('project.list') || !orca.host.has('workspace.list')) {
      return {
        ok: false,
        error: {
          code: 'forbidden',
          message: '当前 Orca 版本不支持读取项目和工作区列表。',
          retryable: false
        }
      }
    }
    try {
      const canReadAgents = ctx.hasCap('agent:read') && orca.host.has('agents.list')
      const [projectRes, workspaceRes, contextRes, storedLinks, bindings] = await Promise.all([
        orca.host.call('project.list'),
        orca.host.call('workspace.list', { includeStatus: true }),
        orca.host.has('workspace.readContext')
          ? orca.host.call('workspace.readContext').catch(() => null)
          : Promise.resolve(null),
        ctx.readWorkspaceLinks(),
        ctx.readBindings()
      ])

      const projects: OrcaProjectOption[] = projectRes.projects
        .filter((p) => !p.hidden)
        .map((p) => ({
          id: p.id,
          name: p.name,
          kind: p.kind,
          hostId: p.hostId,
          path: p.path
        }))

      const projectNameById = new Map<string, string>()
      for (const p of projectRes.projects) projectNameById.set(p.id, p.name)

      const workspaces: OrcaWorkspaceOption[] = workspaceRes.workspaces.map((w) => ({
        id: w.id,
        name: w.name,
        kind: w.kind,
        projectId: w.projectId ?? null,
        projectName: w.project ?? (w.projectId ? (projectNameById.get(w.projectId) ?? null) : null),
        branch: w.branch ?? null,
        hostId: w.hostId ?? null,
        path: w.path,
        ...(w.status ? { agentStatus: w.status } : {})
      }))

      const agents: Record<string, OrcaAgentRuntime[]> = {}
      if (canReadAgents) {
        const focusedId = contextRes?.workspaceId
        if (focusedId) {
          const listRes = await orca.host.call('agents.list', { workspaceId: focusedId }).catch(() => null)
          if (listRes?.agents) {
            agents[focusedId] = listRes.agents.map((a) => ({
              terminalId: a.terminalId,
              title: a.title,
              agent: a.agent,
              state: a.state,
              stateStartedAt: a.stateStartedAt,
              sessionId: a.sessionId ?? null,
              taskTitle: a.task?.title ?? null
            }))
          }
        }
      }

      let links = storedLinks
      if (!workspaceRes.truncated) {
        const aliveIds = new Set(workspaces.map((w) => w.id))
        const pruned: Record<string, LinkedWorkspace[]> = {}
        let changed = false
        for (const [workitemId, list] of Object.entries(storedLinks)) {
          const kept = list.filter((item) => aliveIds.has(item.workspaceId))
          if (kept.length !== list.length) changed = true
          if (kept.length > 0) pruned[workitemId] = kept
        }
        if (changed) {
          links = pruned
          await ctx.saveWorkspaceLinks(pruned)
        }
      }

      return {
        ok: true,
        data: {
          projects,
          workspaces,
          focusedWorkspaceId: contextRes?.workspaceId ?? null,
          links,
          ...(Object.keys(agents).length > 0 ? { agents } : {}),
          ...(Object.keys(bindings).length > 0 ? { bindings } : {})
        }
      }
    } catch (err) {
      const error = mapHostError(err, '读取 Orca 项目与工作区失败')
      orca.log(`读取 Orca 工作区状态失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('orca.createWorkspaceFromWorkitem', async (input) => {
    if (!orca.host.has('workspace.create')) {
      return {
        ok: false,
        error: { code: 'forbidden', message: '当前 Orca 版本不支持创建工作区。', retryable: false }
      }
    }
    const workitemId = typeof input?.workitemId === 'string' ? input.workitemId.trim() : ''
    const projectId = typeof input?.projectId === 'string' ? input.projectId.trim() : ''
    const name = typeof input?.name === 'string' ? input.name.trim() : ''
    if (!workitemId || !projectId || !name) {
      return {
        ok: false,
        error: { code: 'invalid_input', message: '请选择 Git 项目并填写工作区/分支名。', retryable: false }
      }
    }

    try {
      const created = await orca.host.call('workspace.create', {
        projectId,
        ...(input.hostId ? { hostId: input.hostId } : {}),
        name,
        ...(input.baseBranch?.trim() ? { baseBranch: input.baseBranch.trim() } : {}),
        ...(input.agent?.trim() ? { agent: input.agent.trim() } : {}),
        ...(input.prompt?.trim() ? { prompt: input.prompt.trim() } : {}),
        ...(input.skipSetup ? { setup: 'skip' as const } : {}),
        open: Boolean(input.open)
      })

      const shouldRecord = input.recordLink !== false
      const workitemSerial =
        typeof input.workitemSerial === 'string' && input.workitemSerial.trim()
          ? input.workitemSerial.trim()
          : undefined
      const workitemSubject =
        typeof input.workitemSubject === 'string' && input.workitemSubject.trim()
          ? input.workitemSubject.trim()
          : undefined
      const link: LinkedWorkspace | null = shouldRecord
        ? {
            workspaceId: created.workspaceId,
            name,
            branch: name,
            projectName: input.projectName?.trim() || null,
            linkedAt: Date.now(),
            ...(workitemSerial ? { workitemSerial } : {}),
            ...(workitemSubject ? { workitemSubject } : {})
          }
        : null
      const links =
        shouldRecord && link
          ? await ctx.upsertWorkspaceLink(workitemId, link)
          : await ctx.readWorkspaceLinks()
      orca.log(`已创建工作区 ${created.workspaceId}`)
      return {
        ok: true,
        data: {
          workspaceId: created.workspaceId,
          terminalId: created.terminalId ?? null,
          link,
          links
        }
      }
    } catch (err) {
      const error = mapHostError(err, '创建工作区失败')
      orca.log(`创建工作区失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('orca.batchCreateWorkspaces', async (input) => {
    if (!orca.host.has('workspace.create')) {
      return {
        ok: false,
        error: { code: 'forbidden', message: '当前 Orca 版本不支持批量创建工作区。', retryable: false }
      }
    }
    const items = Array.isArray(input?.items) ? input.items : []
    const projectId = typeof input?.projectId === 'string' ? input.projectId.trim() : ''
    if (!projectId || items.length === 0) {
      return {
        ok: false,
        error: { code: 'invalid_input', message: '请选择目标项目和至少一个工作项。', retryable: false }
      }
    }
    const concurrency = Math.min(5, Math.max(1, Math.round(input.concurrency ?? 2)))
    const results: BatchDispatchResultItem[] = []
    let cursor = 0

    const worker = async () => {
      while (cursor < items.length) {
        const idx = cursor
        cursor += 1
        const item = items[idx]
        try {
          const created = await orca.host.call('workspace.create', {
            projectId,
            ...(input.hostId ? { hostId: input.hostId } : {}),
            name: item.branchName,
            ...(input.baseBranch?.trim() ? { baseBranch: input.baseBranch.trim() } : {}),
            ...(input.agent?.trim() ? { agent: input.agent.trim() } : {}),
            ...(item.prompt?.trim() ? { prompt: item.prompt.trim() } : {}),
            ...(input.skipSetup ? { setup: 'skip' as const } : {}),
            open: false
          })
          await ctx.upsertWorkspaceLink(item.workitemId, {
            workspaceId: created.workspaceId,
            name: item.branchName,
            branch: item.branchName,
            projectName: input.projectName?.trim() || null,
            linkedAt: Date.now(),
            workitemSerial: item.serialNumber,
            workitemSubject: item.subject
          })
          results.push({
            workitemId: item.workitemId,
            serialNumber: item.serialNumber,
            ok: true,
            workspaceId: created.workspaceId
          })
        } catch (err) {
          const mapped = mapHostError(err, '创建工作区失败')
          results.push({
            workitemId: item.workitemId,
            serialNumber: item.serialNumber,
            ok: false,
            error: mapped.message
          })
        }
      }
    }

    await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()))
    const links = await ctx.readWorkspaceLinks()
    return { ok: true, data: { results, links } }
  })

  orca.panels.handle('orca.launchAgentInWorkspace', async (input) => {
    if (!orca.host.has('agent.launch')) {
      return {
        ok: false,
        error: { code: 'forbidden', message: '当前 Orca 版本不支持启动 Agent。', retryable: false }
      }
    }
    const workitemId = typeof input?.workitemId === 'string' ? input.workitemId.trim() : ''
    const workspaceId = typeof input?.workspaceId === 'string' ? input.workspaceId.trim() : ''
    const agent = typeof input?.agent === 'string' ? input.agent.trim() : ''
    if (!workitemId || !workspaceId || !agent) {
      return {
        ok: false,
        error: { code: 'invalid_input', message: '请选择工作区与 Agent。', retryable: false }
      }
    }

    try {
      const launched = await orca.host.call('agent.launch', {
        workspaceId,
        agent,
        ...(input.prompt?.trim() ? { prompt: input.prompt.trim() } : {})
      })

      let linkName = workspaceId
      let branch: string | null = null
      let projectName: string | null = null
      if (orca.host.has('workspace.list')) {
        try {
          const wsRes = await orca.host.call('workspace.list')
          const ws = wsRes.workspaces.find((item) => item.id === workspaceId)
          if (ws) {
            linkName = ws.name
            branch = ws.branch ?? null
            projectName = ws.project ?? null
          }
        } catch {
          // Keep fallback label when listing fails.
        }
      }

      const shouldRecord = input.recordLink !== false
      const workitemSerial =
        typeof input.workitemSerial === 'string' && input.workitemSerial.trim()
          ? input.workitemSerial.trim()
          : undefined
      const workitemSubject =
        typeof input.workitemSubject === 'string' && input.workitemSubject.trim()
          ? input.workitemSubject.trim()
          : undefined
      const links = shouldRecord
        ? await ctx.upsertWorkspaceLink(workitemId, {
            workspaceId,
            name: linkName,
            branch,
            projectName,
            linkedAt: Date.now(),
            ...(workitemSerial ? { workitemSerial } : {}),
            ...(workitemSubject ? { workitemSubject } : {})
          })
        : await ctx.readWorkspaceLinks()

      if (input.open && orca.host.has('workspace.open')) {
        await orca.host.call('workspace.open', { workspaceId }).catch(() => undefined)
      }

      orca.log(`已在工作区 ${workspaceId} 启动 ${agent}`)
      return {
        ok: true,
        data: { terminalId: launched.terminalId, links }
      }
    } catch (err) {
      const error = mapHostError(err, '启动 Agent 失败')
      orca.log(`启动 Agent 失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('orca.linkWorkspace', async (input) => {
    const workitemId = typeof input?.workitemId === 'string' ? input.workitemId.trim() : ''
    const workspaceId = typeof input?.workspaceId === 'string' ? input.workspaceId.trim() : ''
    if (!workitemId || !workspaceId) {
      return {
        ok: false,
        error: { code: 'invalid_input', message: '请选择要关联的工作区。', retryable: false }
      }
    }

    try {
      let name = workspaceId
      let branch: string | null = null
      let projectName: string | null = null
      if (orca.host.has('workspace.list')) {
        const wsRes = await orca.host.call('workspace.list')
        const ws = wsRes.workspaces.find((item) => item.id === workspaceId)
        if (ws) {
          name = ws.name
          branch = ws.branch ?? null
          projectName = ws.project ?? null
        }
      }
      const workitemSerial =
        typeof input.workitemSerial === 'string' && input.workitemSerial.trim()
          ? input.workitemSerial.trim()
          : undefined
      const workitemSubject =
        typeof input.workitemSubject === 'string' && input.workitemSubject.trim()
          ? input.workitemSubject.trim()
          : undefined
      const links = await ctx.upsertWorkspaceLink(workitemId, {
        workspaceId,
        name,
        branch,
        projectName,
        linkedAt: Date.now(),
        ...(workitemSerial ? { workitemSerial } : {}),
        ...(workitemSubject ? { workitemSubject } : {})
      })
      return { ok: true, data: { links } }
    } catch (err) {
      const error = mapHostError(err, '关联工作区失败')
      orca.log(`关联工作区失败（${error.code}）：${error.message}`)
      return { ok: false, error }
    }
  })

  orca.panels.handle('orca.unlinkWorkspace', async (input) => {
    const workitemId = typeof input?.workitemId === 'string' ? input.workitemId.trim() : ''
    const workspaceId = typeof input?.workspaceId === 'string' ? input.workspaceId.trim() : ''
    if (!workitemId || !workspaceId) {
      return {
        ok: false,
        error: { code: 'invalid_input', message: '缺少要取消关联的工作项或工作区 ID。', retryable: false }
      }
    }
    const current = await ctx.readWorkspaceLinks()
    const existing = current[workitemId] ?? []
    const remaining = existing.filter((item) => item.workspaceId !== workspaceId)
    const nextLinks = { ...current }
    if (remaining.length > 0) nextLinks[workitemId] = remaining
    else delete nextLinks[workitemId]
    await ctx.saveWorkspaceLinks(nextLinks)
    return { ok: true, data: { links: nextLinks } }
  })

  orca.panels.handle('orca.openWorkspace', async (input) => {
    if (!orca.host.has('workspace.open')) {
      return {
        ok: false,
        error: { code: 'forbidden', message: '当前 Orca 版本不支持打开工作区。', retryable: false }
      }
    }
    const workspaceId = typeof input?.workspaceId === 'string' ? input.workspaceId.trim() : ''
    if (!workspaceId) {
      return { ok: false, error: { code: 'invalid_input', message: '缺少工作区 ID。', retryable: false } }
    }
    try {
      await orca.host.call('workspace.open', { workspaceId })
      return { ok: true, data: { opened: true as const } }
    } catch (err) {
      return { ok: false, error: mapHostError(err, '打开工作区失败') }
    }
  })

  orca.panels.handle('orca.openFile', async (input) => {
    if (!ctx.hasCap('workspace:write') || !orca.host.has('editor.open')) {
      return {
        ok: false,
        error: { code: 'forbidden', message: '当前环境不支持在编辑器打开文件。', retryable: false }
      }
    }
    const workspaceId = typeof input?.workspaceId === 'string' ? input.workspaceId.trim() : ''
    const filePath = typeof input?.path === 'string' ? input.path.trim() : ''
    if (!workspaceId || !filePath) {
      return { ok: false, error: { code: 'invalid_input', message: '缺少工作区或文件路径。', retryable: false } }
    }
    try {
      await orca.host.call('editor.open', { workspaceId, path: filePath })
      return { ok: true, data: { opened: true as const } }
    } catch (err) {
      return { ok: false, error: mapHostError(err, '在编辑器打开文件失败') }
    }
  })

  orca.panels.handle('orca.focusTerminal', async (input) => {
    if (!ctx.hasCap('workspace:write') || !orca.host.has('terminal.focus')) {
      return {
        ok: false,
        error: { code: 'forbidden', message: '当前环境不支持聚焦终端。', retryable: false }
      }
    }
    const terminalId = typeof input?.terminalId === 'string' ? input.terminalId.trim() : ''
    if (!terminalId) {
      return { ok: false, error: { code: 'invalid_input', message: '缺少终端 ID。', retryable: false } }
    }
    try {
      const res = await orca.host.call('terminal.focus', { terminalId })
      return { ok: true, data: res }
    } catch (err) {
      return { ok: false, error: mapHostError(err, '聚焦终端失败') }
    }
  })

  orca.panels.handle('orca.listAgentSessions', async (input) => {
    if (!ctx.hasCap('history:read') || !orca.host.has('agent.listSessions')) {
      return {
        ok: false,
        error: { code: 'forbidden', message: '缺少 history:read 权限，无法读取 Agent 历史会话。', retryable: false }
      }
    }
    try {
      const res = await orca.host.call('agent.listSessions', {
        ...(input?.workspaceId ? { workspaceId: input.workspaceId } : {}),
        limit: input?.limit ?? 10
      })
      const sessions: OrcaAgentSession[] = res.sessions.map((s) => ({
        sessionId: s.sessionId,
        agent: s.agent,
        title: s.title,
        workspaceId: s.workspaceId,
        hostId: s.hostId,
        branch: s.branch,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
        messageCount: s.messageCount,
        totalTokens: s.totalTokens,
        running: s.running
      }))
      return { ok: true, data: { sessions } }
    } catch (err) {
      return { ok: false, error: mapHostError(err, '读取历史会话失败') }
    }
  })

  orca.panels.handle('orca.resumeAgentSession', async (input) => {
    if (!ctx.hasCap('agent:launch') || !orca.host.has('agent.resume')) {
      return {
        ok: false,
        error: { code: 'forbidden', message: '当前环境不支持恢复 Agent 会话。', retryable: false }
      }
    }
    if (!input?.workspaceId?.trim() || !input?.agent?.trim() || !input?.sessionId?.trim()) {
      return {
        ok: false,
        error: { code: 'invalid_input', message: '缺少恢复会话参数。', retryable: false }
      }
    }
    try {
      const res = await orca.host.call('agent.resume', {
        workspaceId: input.workspaceId.trim(),
        agent: input.agent.trim() as Parameters<typeof orca.host.call<'agent.resume'>>[1]['agent'],
        sessionId: input.sessionId.trim()
      })
      return { ok: true, data: res }
    } catch (err) {
      return { ok: false, error: mapHostError(err, '恢复 Agent 会话失败') }
    }
  })

  orca.panels.handle('orca.readTerminalOutput', async (input) => {
    if (!ctx.hasCap('terminal:read') || !orca.host.has('terminal.read')) {
      return {
        ok: false,
        error: { code: 'forbidden', message: '缺少 terminal:read 权限，无法读取终端输出。', retryable: false }
      }
    }
    const terminalId = typeof input?.terminalId === 'string' ? input.terminalId.trim() : ''
    if (!terminalId) {
      return { ok: false, error: { code: 'invalid_input', message: '缺少终端 ID。', retryable: false } }
    }
    try {
      const creds = await ctx.readCredentials()
      const res = await orca.host.call('terminal.read', {
        terminalId,
        maxLines: Math.min(300, Math.max(20, input?.maxLines ?? 120))
      })
      const lines = res.lines.map((line) => sanitizeText(line, creds.token ?? undefined))
      return { ok: true, data: { lines, truncated: res.truncated } }
    } catch (err) {
      return { ok: false, error: mapHostError(err, '读取终端输出失败') }
    }
  })

  orca.panels.handle('orca.listAutomations', async () => {
    if (!ctx.hasCap('automation:read') || !orca.host.has('automation.list')) {
      return {
        ok: false,
        error: { code: 'forbidden', message: '缺少 automation:read 权限，无法读取定时自动化。', retryable: false }
      }
    }
    try {
      const res = await orca.host.call('automation.list')
      const automations: OrcaAutomationSummary[] = res.automations.map((a) => ({
        id: a.id,
        name: a.name,
        agent: a.agent,
        prompt: a.prompt,
        schedule: a.schedule,
        timezone: a.timezone,
        enabled: a.enabled,
        lastRunAt: a.lastRunAt,
        nextRunAt: a.nextRunAt,
        createdByThisPlugin: a.createdByThisPlugin
      }))
      return { ok: true, data: { automations } }
    } catch (err) {
      return { ok: false, error: mapHostError(err, '读取定时自动化失败') }
    }
  })

  orca.panels.handle('orca.createAutomation', async (input) => {
    if (!ctx.hasCap('automation:write') || !orca.host.has('automation.create')) {
      return {
        ok: false,
        error: { code: 'forbidden', message: '缺少 automation:write 权限，无法创建定时自动化。', retryable: false }
      }
    }
    if (!input?.name?.trim() || !input?.agent?.trim() || !input?.prompt?.trim() || !input?.schedule?.trim()) {
      return {
        ok: false,
        error: { code: 'invalid_input', message: '请填写自动化名称、Agent、Prompt 与 Cron 表达式。', retryable: false }
      }
    }
    try {
      const res = await orca.host.call('automation.create', {
        name: input.name.trim(),
        agent: input.agent.trim(),
        prompt: input.prompt.trim(),
        schedule: input.schedule.trim(),
        ...(input.projectId ? { projectId: input.projectId } : {}),
        ...(input.hostId ? { hostId: input.hostId } : {}),
        ...(input.workspaceId ? { workspaceId: input.workspaceId } : {}),
        ...(input.creationKey ? { creationKey: input.creationKey } : {}),
        enabled: true
      })
      return { ok: true, data: res }
    } catch (err) {
      return { ok: false, error: mapHostError(err, '创建定时自动化失败') }
    }
  })

  orca.panels.handle('orca.deleteAutomation', async (input) => {
    if (!ctx.hasCap('automation:write') || !orca.host.has('automation.delete')) {
      return {
        ok: false,
        error: { code: 'forbidden', message: '缺少 automation:write 权限，无法删除定时自动化。', retryable: false }
      }
    }
    const automationId = typeof input?.automationId === 'string' ? input.automationId.trim() : ''
    if (!automationId) {
      return { ok: false, error: { code: 'invalid_input', message: '缺少自动化 ID。', retryable: false } }
    }
    try {
      const res = await orca.host.call('automation.delete', { automationId })
      return { ok: true, data: res }
    } catch (err) {
      return { ok: false, error: mapHostError(err, '删除定时自动化失败') }
    }
  })
}
