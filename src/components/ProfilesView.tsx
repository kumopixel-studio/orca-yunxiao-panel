import {
  Badge,
  Box,
  Button,
  Callout,
  Code,
  Field,
  Heading,
  Input,
  read,
  Row,
  Separator,
  set,
  Spinner,
  Stack,
  Switch,
  Text,
  Textarea
} from 'orca'
import {
  closeToolView,
  deleteSavedProfile,
  profileApiDraftAtom,
  profileBusyAtom,
  profileErrorAtom,
  profileLabelDraftAtom,
  profileOrgDraftAtom,
  profileTokenDraftAtom,
  profileWebDraftAtom,
  saveBaseUrlSettings,
  saveCurrentProjectBinding,
  saveHookBridgeSetting,
  saveNewProfile,
  savePromptTemplates,
  switchActiveProfile,
  tplDebugDraftAtom,
  tplReviewDraftAtom,
  tplWorkitemDraftAtom
} from '../focus-state'
import {
  activeProfileIdAtom,
  apiBaseUrlAtom,
  copyTextWithFeedback,
  enableHooksEnvInjectionAtom,
  enableMcpTokenBridgeAtom,
  enablePromptAutoEnrichAtom,
  profilesAtom,
  projectBindingsAtom,
  webBaseUrlAtom
} from '../panel-state'
import { SubViewHeader } from './shared'

export function ProfilesView() {
  const profiles = read(profilesAtom)
  const activeProfileId = read(activeProfileIdAtom)
  const bindings = read(projectBindingsAtom)
  const label = read(profileLabelDraftAtom)
  const orgId = read(profileOrgDraftAtom)
  const token = read(profileTokenDraftAtom)
  const apiDraft = read(profileApiDraftAtom)
  const webDraft = read(profileWebDraftAtom)
  const busy = read(profileBusyAtom)
  const error = read(profileErrorAtom)
  const apiBase = read(apiBaseUrlAtom)
  const webBase = read(webBaseUrlAtom)
  const tplWi = read(tplWorkitemDraftAtom)
  const tplRev = read(tplReviewDraftAtom)
  const tplDbg = read(tplDebugDraftAtom)
  const hooksEnv = read(enableHooksEnvInjectionAtom)
  const mcpBridge = read(enableMcpTokenBridgeAtom)
  const promptEnrich = read(enablePromptAutoEnrichAtom)

  const bindingList = Object.values(bindings)

  return (
    <Stack gap="md">
      <SubViewHeader backLabel="← 返回" onBack={closeToolView} />
      <Heading level={2}>多组织、绑定与模板</Heading>

      <Stack gap="xs">
        <Heading level={3}>多组织 / 环境 Profile</Heading>
        {error ? (
          <Callout tone="danger" title="操作失败" icon="error">
            {error}
          </Callout>
        ) : null}
        {profiles.map((p) => (
          <Box key={p.id} border={p.id === activeProfileId ? 'accent' : true} radius="md" padding="sm" background="card" gap="xs">
            <Row justify="between" align="center" gap="xs">
              <Row gap="xs" align="center" wrap>
                <Text size="xs" weight="semibold">{p.label}</Text>
                {p.id === activeProfileId ? <Badge tone="accent">当前</Badge> : null}
              </Row>
              <Row gap="xs">
                {p.id !== activeProfileId ? (
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={busy}
                    onPress={() => void switchActiveProfile(p.id)}
                  >
                    切换
                  </Button>
                ) : null}
                <Button
                  size="xs"
                  variant="ghost"
                  tone="danger"
                  disabled={busy}
                  onPress={() => void deleteSavedProfile(p.id)}
                >
                  删除
                </Button>
              </Row>
            </Row>
            <Code>{p.organizationId}</Code>
          </Box>
        ))}

        <Box border radius="md" padding="sm" background="muted" gap="xs">
          <Text size="xs" weight="semibold">新增组织配置</Text>
          <Input
            label="配置名称"
            placeholder="例如：公司主组织"
            value={label}
            disabled={busy}
            onChange={(val) => set(profileLabelDraftAtom, val)}
          />
          <Input
            label="组织 ID"
            placeholder="organizationId"
            value={orgId}
            disabled={busy}
            onChange={(val) => set(profileOrgDraftAtom, val)}
          />
          <Input
            label="PAT 令牌"
            type="password"
            placeholder="pt-..."
            value={token}
            disabled={busy}
            onChange={(val) => set(profileTokenDraftAtom, val)}
          />
          <Input
            label="私有 OpenAPI 地址（可选）"
            placeholder="https://openapi-rdc.aliyuncs.com"
            value={apiDraft}
            disabled={busy}
            onChange={(val) => set(profileApiDraftAtom, val)}
          />
          <Input
            label="私有 Web 地址（可选）"
            placeholder="https://devops.aliyun.com"
            value={webDraft}
            disabled={busy}
            onChange={(val) => set(profileWebDraftAtom, val)}
          />
          <Row gap="xs" align="center">
            <Button size="xs" variant="solid" tone="accent" disabled={busy} onPress={() => void saveNewProfile()}>
              保存配置
            </Button>
            {busy ? <Spinner label="保存中…" /> : null}
          </Row>
        </Box>
      </Stack>

      <Separator />

      <Stack gap="xs">
        <Heading level={3}>当前端点设置（私有部署）</Heading>
        <Text size="xs" muted>
          {`当前 OpenAPI：${apiBase || '默认中心站'} · Web：${webBase || '默认域名'}`}
        </Text>
        <Row gap="xs">
          <Button
            size="xs"
            variant="outline"
            onPress={() => void saveBaseUrlSettings('', '')}
          >
            恢复默认中心站
          </Button>
        </Row>
      </Stack>

      <Separator />

      <Stack gap="xs">
        <Heading level={3}>项目级上下文自动绑定</Heading>
        <Text size="xs" muted>
          将当前聚焦的 Orca 本地项目与当前选中的 Projex 项目 / Codeup 仓库 / Flow 流水线绑定。
        </Text>
        <Row>
          <Button size="xs" variant="outline" icon="link" onPress={() => void saveCurrentProjectBinding()}>
            绑定当前项目上下文
          </Button>
        </Row>
        {bindingList.map((b) => (
          <Box key={b.orcaProjectId} border radius="md" padding="xs" background="card">
            <Text size="xs">
              {`${b.orcaProjectName ?? b.orcaProjectId} → Projex:${b.projexProjectId ?? '-'} / Repo:${b.codeupRepoId ?? '-'}`}
            </Text>
          </Box>
        ))}
      </Stack>

      <Separator />

      <Stack gap="xs">
        <Heading level={3}>AI Hooks 与内置 MCP Server</Heading>
        <Text size="xs" muted>
          插件已通过 Orca manifest 注册本地 stdio MCP（alibabacloud-devops-mcp-server）与 4 个生命周期 Hooks。
        </Text>
        <Switch
          label="启动 Agent 时注入云效上下文变量（OrgID / Workitem / Serial）"
          checked={hooksEnv}
          onChange={(v) => void saveHookBridgeSetting('enableHooksEnvInjection', v)}
        />
        <Switch
          label="向 Agent 注入加密 PAT（YUNXIAO_ACCESS_TOKEN，用于内置 MCP）"
          checked={mcpBridge}
          onChange={(v) => void saveHookBridgeSetting('enableMcpTokenBridge', v)}
        />
        <Switch
          label="Prompt 提及关联工作项编号时自动附带摘要"
          checked={promptEnrich}
          onChange={(v) => void saveHookBridgeSetting('enablePromptAutoEnrich', v)}
        />
        <Box border radius="md" padding="xs" background="muted" gap="xs">
          <Row justify="between" align="center" gap="xs" wrap>
            <Code>https://openapi-rdc.aliyuncs.com/ai/mcp</Code>
            <Button
              size="xs"
              variant="ghost"
              icon="copy"
              onPress={() =>
                void copyTextWithFeedback(
                  'https://openapi-rdc.aliyuncs.com/ai/mcp',
                  '官方远程 MCP 地址'
                )
              }
            >
              复制远程 MCP URL
            </Button>
          </Row>
        </Box>
      </Stack>

      <Separator />

      <Stack gap="xs">
        <Heading level={3}>自定义 AI Prompt 模板</Heading>
        <Field label="工作项实现模板" description="支持 {{serial}} {{subject}} {{status}} {{branch}} {{description}} {{comments}}">
          <Textarea
            label="工作项实现模板"
            labelHidden
            rows={3}
            placeholder="留空使用内置默认模板"
            value={tplWi}
            onChange={(val) => set(tplWorkitemDraftAtom, val)}
          />
        </Field>
        <Field label="PR Review 模板" description="支持 {{prId}} {{prTitle}} {{branch}} {{description}} {{diff}} {{comments}}">
          <Textarea
            label="PR Review 模板"
            labelHidden
            rows={3}
            placeholder="留空使用内置默认模板"
            value={tplRev}
            onChange={(val) => set(tplReviewDraftAtom, val)}
          />
        </Field>
        <Field label="CI 排错模板" description="支持 {{pipelineName}} {{stageName}} {{jobName}} {{branch}} {{log}}">
          <Textarea
            label="CI 排错模板"
            labelHidden
            rows={3}
            placeholder="留空使用内置默认模板"
            value={tplDbg}
            onChange={(val) => set(tplDebugDraftAtom, val)}
          />
        </Field>
        <Row>
          <Button size="xs" variant="solid" tone="accent" onPress={() => void savePromptTemplates()}>
            保存模板
          </Button>
        </Row>
      </Stack>
    </Stack>
  )
}
