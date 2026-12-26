import {
  Box,
  Button,
  Callout,
  CodeView,
  Heading,
  read,
  Row,
  Spinner,
  Stack,
  Text
} from 'orca'
import {
  closeToolView,
  exportReportMarkdown,
  generateReport,
  polishReportWithAgent,
  reportDataAtom,
  reportDaysAtom,
  reportErrorAtom,
  reportLoadingAtom
} from '../focus-state'
import { copyTextWithFeedback } from '../panel-state'
import { SubViewHeader } from './shared'

export function ReportView() {
  const days = read(reportDaysAtom)
  const data = read(reportDataAtom)
  const loading = read(reportLoadingAtom)
  const error = read(reportErrorAtom)

  return (
    <Stack gap="md">
      <SubViewHeader backLabel="← 返回" onBack={closeToolView} />
      <Heading level={2}>研发日报 / 周报</Heading>

      <Row gap="xs" align="center" wrap>
        <Button
          size="xs"
          variant={days <= 1 ? 'solid' : 'outline'}
          tone={days <= 1 ? 'accent' : 'neutral'}
          disabled={loading}
          onPress={() => void generateReport(1)}
        >
          今日日报
        </Button>
        <Button
          size="xs"
          variant={days > 1 ? 'solid' : 'outline'}
          tone={days > 1 ? 'accent' : 'neutral'}
          disabled={loading}
          onPress={() => void generateReport(7)}
        >
          近 7 天周报
        </Button>
        <Button
          size="xs"
          variant="ghost"
          icon="refresh"
          disabled={loading}
          onPress={() => void generateReport(days)}
        >
          重新汇总
        </Button>
        {loading ? <Spinner label="汇总中…" /> : null}
      </Row>

      {error ? (
        <Callout tone="danger" title="生成失败" icon="error">
          {error}
        </Callout>
      ) : null}

      {data && data.warnings.length > 0 ? (
        <Callout tone="warning" title="部分数据受限" icon="warning">
          {data.warnings.join('；')}
        </Callout>
      ) : null}

      {data ? (
        <Stack gap="sm">
          <Box border radius="md" padding="sm" background="muted">
            <Text size="xs" muted>
              {`已汇总：工作项 ${data.workitems.length} · PR ${data.pullRequests.length} · 流水线 ${data.pipelineRuns.length}`}
            </Text>
          </Box>
          <CodeView code={data.markdown} language="markdown" wrap maxHeight="lg" />
          <Row gap="xs" wrap>
            <Button
              size="sm"
              variant="solid"
              tone="accent"
              icon="copy"
              onPress={() => void copyTextWithFeedback(data.markdown, '报告 Markdown')}
            >
              复制 Markdown
            </Button>
            <Button
              size="sm"
              variant="outline"
              icon="download"
              onPress={() => void exportReportMarkdown()}
            >
              保存为 .md
            </Button>
            <Button
              size="sm"
              variant="outline"
              icon="bot"
              onPress={polishReportWithAgent}
            >
              让 Agent 润色
            </Button>
          </Row>
        </Stack>
      ) : null}
    </Stack>
  )
}
