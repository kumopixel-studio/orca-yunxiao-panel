import { Badge, Box, Button, Code, read, Row, Text } from 'orca'
import {
  codeupFocusedBranchAtom,
  codeupPrsAtom,
  getCrStatusMeta,
  isCrOpen,
  navigateToChangeRequest,
  openCreatePrForCurrentBranch,
  openCreatePrFromWorkitem
} from '../codeup-state'
import {
  focusedWorkspaceIdAtom,
  focusOrcaTerminal,
  getStatusTone,
  normalizePrLinks,
  openDetail,
  orcaAgentsByWorkspaceAtom,
  orcaWorkspacesAtom,
  prLinksAtom,
  resolveCurrentWorkspaceContext,
  resolvedContextAtom,
  resolvedContextLoadingAtom,
  setActiveModule,
  workitemsAtom,
  workspaceLinksAtom
} from '../panel-state'
import { getAgentStateMeta } from '../state/core'
import type { WorkItemSummary } from '../protocol'
import { extractSerialNumberFromText, isDefaultBranchName } from '../task-actions'

export function WorkspaceContextBar() {
  const focusedId = read(focusedWorkspaceIdAtom)
  const workspaces = read(orcaWorkspacesAtom)
  const wsLinks = read(workspaceLinksAtom)
  const workitems = read(workitemsAtom)
  const prLinks = normalizePrLinks(read(prLinksAtom))
  const codeupPrs = read(codeupPrsAtom)
  const codeupFocusedBranch = read(codeupFocusedBranchAtom)
  const agentsMap = read(orcaAgentsByWorkspaceAtom)
  const resolvedCtx = read(resolvedContextAtom)
  const resolvingCtx = read(resolvedContextLoadingAtom)

  const focusedWs = focusedId ? (workspaces.find((w) => w.id === focusedId) ?? null) : null
  const branch = focusedWs?.branch?.trim() || codeupFocusedBranch?.trim() || null
  const activeAgents = focusedId ? (agentsMap[focusedId] ?? []) : []
  const primaryAgent = activeAgents[0] ?? null
  const agentMeta = primaryAgent
    ? getAgentStateMeta(primaryAgent.state)
    : focusedWs?.agentStatus && focusedWs.agentStatus.state !== 'inactive'
      ? getAgentStateMeta(focusedWs.agentStatus.state)
      : null

  // 1. Resolve matching workitem: explicit workspace link first, else branch serial inference.
  let matchedWorkitem: {
    id: string
    serialNumber: string
    subject: string
    statusName: string | null
    summary: WorkItemSummary | null
  } | null = null

  if (focusedId) {
    for (const [workitemId, list] of Object.entries(wsLinks)) {
      const entry = list.find((lw) => lw.workspaceId === focusedId)
      if (!entry) continue
      const summary = workitems.find((w) => w.id === workitemId) ?? null
      matchedWorkitem = {
        id: workitemId,
        serialNumber: summary?.serialNumber ?? entry.workitemSerial ?? '',
        subject: summary?.subject ?? entry.workitemSubject ?? focusedWs?.name ?? '',
        statusName: summary?.statusName ?? null,
        summary
      }
      if (!matchedWorkitem.serialNumber && branch) {
        matchedWorkitem.serialNumber = extractSerialNumberFromText(branch) ?? ''
      }
      break
    }
  }

  if (!matchedWorkitem && branch) {
    const serial = extractSerialNumberFromText(branch)
    if (serial) {
      const summary = workitems.find((w) => w.serialNumber.toUpperCase() === serial) ?? null
      if (summary) {
        matchedWorkitem = {
          id: summary.id,
          serialNumber: summary.serialNumber,
          subject: summary.subject,
          statusName: summary.statusName,
          summary
        }
      }
    }
  }

  if (!matchedWorkitem && branch && resolvedCtx?.branch === branch && resolvedCtx.workitem) {
    matchedWorkitem = {
      id: resolvedCtx.workitem.id,
      serialNumber: resolvedCtx.workitem.serialNumber,
      subject: resolvedCtx.workitem.subject,
      statusName: resolvedCtx.workitem.statusName,
      summary: resolvedCtx.workitem
    }
  }

  // 2. Resolve matching PR: open Codeup PR on same branch first, else any PR on branch, else explicit prLinks.
  let matchedPr: {
    repoId: string
    localId: string
    status: string
  } | null = null

  if (branch) {
    const branchPrs = codeupPrs.filter((mr) => mr.sourceBranch === branch)
    const picked = branchPrs.find((mr) => isCrOpen(mr.status)) ?? branchPrs[0] ?? null
    if (picked) {
      matchedPr = {
        repoId: picked.projectId,
        localId: picked.localId,
        status: picked.status
      }
    }
  }

  if (!matchedPr && branch && resolvedCtx?.branch === branch && resolvedCtx.pullRequest) {
    matchedPr = {
      repoId: resolvedCtx.pullRequest.projectId,
      localId: resolvedCtx.pullRequest.localId,
      status: resolvedCtx.pullRequest.status
    }
  }

  if (!matchedPr && matchedWorkitem) {
    const linkedPr = prLinks[matchedWorkitem.id]?.[0]
    if (linkedPr) {
      matchedPr = {
        repoId: linkedPr.repoId,
        localId: linkedPr.localId,
        status: linkedPr.status
      }
    }
  }

  if (!matchedWorkitem && !matchedPr && (!branch || isDefaultBranchName(branch))) {
    return null
  }

  const prStatusMeta = matchedPr ? getCrStatusMeta(matchedPr.status) : null
  const labelText = matchedWorkitem
    ? matchedWorkitem.subject
    : focusedWs?.name
      ? `当前工作区：${focusedWs.name}`
      : '当前工作分支'

  return (
    <Box border="accent" radius="md" padding="sm" background="muted" gap="xs">
      <Row justify="between" align="center" gap="xs" wrap>
        <Row gap="xs" align="center" wrap>
          {matchedWorkitem?.serialNumber ? <Code>{matchedWorkitem.serialNumber}</Code> : null}
          {matchedWorkitem?.statusName ? (
            <Badge tone={getStatusTone(matchedWorkitem.statusName)}>
              {matchedWorkitem.statusName}
            </Badge>
          ) : null}
          {matchedPr && prStatusMeta ? (
            <Badge tone={prStatusMeta.tone}>{`PR #${matchedPr.localId} · ${prStatusMeta.label}`}</Badge>
          ) : null}
          {agentMeta ? <Badge tone={agentMeta.tone}>{agentMeta.label}</Badge> : null}
          {branch && !matchedWorkitem?.serialNumber ? <Code>{branch}</Code> : null}
        </Row>
        {branch && matchedWorkitem?.serialNumber ? (
          <Text size="xs" muted truncate>
            {branch}
          </Text>
        ) : null}
      </Row>

      <Row justify="between" align="center" gap="xs">
        <Box grow>
          <Text size="xs" muted truncate>
            {labelText}
          </Text>
        </Box>
        <Row gap="xs" align="center" wrap>
          {primaryAgent?.terminalId ? (
            <Button
              size="xs"
              variant="ghost"
              icon="terminal"
              onPress={() => void focusOrcaTerminal(primaryAgent.terminalId!)}
            >
              聚焦终端
            </Button>
          ) : null}
          {!matchedWorkitem && !matchedPr && branch && !isDefaultBranchName(branch) ? (
            <Button
              size="xs"
              variant="ghost"
              disabled={resolvingCtx}
              onPress={() =>
                void resolveCurrentWorkspaceContext(branch, extractSerialNumberFromText(branch))
              }
            >
              识别关联
            </Button>
          ) : null}
          {matchedWorkitem ? (
            <Button
              size="xs"
              variant="ghost"
              onPress={() => {
                setActiveModule('workitems')
                void openDetail(matchedWorkitem!.id)
              }}
            >
              查看需求
            </Button>
          ) : null}
          {matchedPr ? (
            <Button
              size="xs"
              variant="outline"
              onPress={() => navigateToChangeRequest(matchedPr!.repoId, matchedPr!.localId)}
            >
              {`PR #${matchedPr.localId}`}
            </Button>
          ) : matchedWorkitem?.summary ? (
            <Button
              size="xs"
              variant="outline"
              icon="branch"
              onPress={() => openCreatePrFromWorkitem(matchedWorkitem!.summary!, branch ?? undefined)}
            >
              发起 PR
            </Button>
          ) : branch && !isDefaultBranchName(branch) ? (
            <Button
              size="xs"
              variant="outline"
              icon="branch"
              onPress={() => openCreatePrForCurrentBranch(branch)}
            >
              发起 PR
            </Button>
          ) : null}
        </Row>
      </Row>
    </Box>
  )
}
