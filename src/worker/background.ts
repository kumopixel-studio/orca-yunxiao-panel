// Worker commands, status bar sync, and Orca event subscriptions.
import { extractSerialNumberFromText } from '../task-actions'
import type { WorkerContext } from './context'

export function registerBackgroundFeatures(ctx: WorkerContext): void {
  const { orca } = ctx

  const commandLabels: Record<string, string> = {
    'yunxiao.showStatusSummary': '已在云效面板打开状态摘要',
    'yunxiao.openCurrentWorkitem': '正在定位当前工作区关联的工作项',
    'yunxiao.createPrFromCurrentBranch': '正在打开新建 PR 页面',
    'yunxiao.triggerMatchedPipeline': '正在定位当前分支流水线',
    'yunxiao.generateReport': '正在打开研发日报/周报视图'
  }

  for (const [cmdId, message] of Object.entries(commandLabels)) {
    orca.commands.register(cmdId, async () => {
      orca.panels.post('yunxiao.command', { commandId: cmdId })
      if (cmdId === 'yunxiao.showStatusSummary') {
        const meta = await ctx.readFocusedWorkspaceMeta()
        const links = await ctx.readWorkspaceLinks()
        const matched = meta.workspaceId
          ? Object.entries(links).find(([, list]) =>
              list.some((lw) => lw.workspaceId === meta.workspaceId)
            )
          : null
        const serial =
          matched?.[1][0]?.workitemSerial ??
          extractSerialNumberFromText(meta.branch) ??
          null
        const text = serial ? `云效: ${serial}` : meta.branch ? `云效: ${meta.branch}` : '云效'
        await ctx.updateStatusBar({
          text,
          icon: 'layers',
          tone: serial ? 'accent' : 'neutral',
          tooltip: serial ? `当前工作区关联 ${serial}` : '云效研发状态摘要'
        })
        return serial ? `当前工作区关联工作项：${serial}` : '未检测到关联工作项，已打开聚焦视图。'
      }
      return message
    })
  }

  if (ctx.hasCap('workspace:read')) {
    orca.events.on('workspace.changed', async ({ context }) => {
      if (!context) {
        await ctx.updateStatusBar({
          text: '云效',
          icon: 'layers',
          tone: 'neutral',
          tooltip: '云效研发状态摘要'
        })
        return
      }
      const links = await ctx.readWorkspaceLinks()
      const matched = context.workspaceId
        ? Object.entries(links).find(([, list]) =>
            list.some((lw) => lw.workspaceId === context.workspaceId)
          )
        : null
      const serial =
        matched?.[1][0]?.workitemSerial ?? extractSerialNumberFromText(context.branch) ?? null
      await ctx.updateStatusBar({
        text: serial ? serial : context.branch ? context.branch.slice(0, 24) : '云效',
        icon: serial ? 'branch' : 'layers',
        tone: serial ? 'accent' : 'neutral',
        tooltip: serial
          ? `关联工作项 ${serial}（${context.branch || context.displayName}）`
          : `当前工作区：${context.displayName}`
      })
    })
  }

  if (ctx.hasCap('agent:read')) {
    orca.events.on('agent.status.changed', async (payload) => {
      orca.panels.post('yunxiao.agentStatus', {
        workspaceId: payload.workspaceId,
        terminalId: payload.terminalId,
        title: payload.title,
        state: payload.state,
        receivedAt: payload.receivedAt,
        sessionId: payload.sessionId
      })

      if (!payload.workspaceId) return
      const links = await ctx.readWorkspaceLinks()
      const matched = Object.entries(links).find(([, list]) =>
        list.some((lw) => lw.workspaceId === payload.workspaceId)
      )
      if (!matched) return
      const serial = matched[1][0]?.workitemSerial || matched[1][0]?.name || matched[0]

      if (payload.state === 'blocked' || payload.state === 'waiting') {
        await ctx.updateStatusBar({
          text: `${serial} 需确认`,
          icon: 'warning',
          tone: 'warning',
          tooltip: `工作项 ${serial} 的 Agent 正在等待确认`
        })
        await ctx.notifyIfEnabled(`Agent 等待确认：${serial}`, payload.title || '请返回工作区处理。')
      } else if (payload.state === 'done') {
        await ctx.updateStatusBar({
          text: `${serial} 已完成`,
          icon: 'check',
          tone: 'success',
          tooltip: `工作项 ${serial} 的 Agent 已完成，可发起 PR`
        })
        await ctx.notifyIfEnabled(`Agent 已完成：${serial}`, payload.title || '可在云效面板中一键发起 PR。')
      } else if (payload.state === 'working') {
        await ctx.updateStatusBar({
          text: `${serial} 运行中`,
          icon: 'bot',
          tone: 'accent',
          tooltip: `工作项 ${serial} 的 Agent 正在运行`
        })
      }
    })
  }
}
