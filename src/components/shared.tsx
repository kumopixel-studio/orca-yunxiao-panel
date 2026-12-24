import {
  Box,
  Button,
  Callout,
  IconButton,
  Progress,
  read,
  Row,
  shell,
  Spinner,
  Stack,
  Text,
  type OrcaNode
} from 'orca'
import { copyFeedbackAtom, dismissFeedback, openReauth, showFeedback } from '../panel-state'
import type { PaginationMeta, YunxiaoError } from '../protocol'
import { isSafeExternalUrl } from '../task-actions'

export async function openSafeExternalUrl(url: string | null | undefined): Promise<void> {
  const safeUrl = isSafeExternalUrl(url)
  if (!safeUrl) {
    showFeedback('error', '无效的外部链接地址。')
    return
  }
  try {
    await shell.openExternal(safeUrl)
  } catch (err) {
    showFeedback('error', err instanceof Error ? err.message : '无法在浏览器中打开链接。')
  }
}

export function FeedbackBanner() {
  const feedback = read(copyFeedbackAtom)
  if (!feedback) return null
  const tone =
    feedback.kind === 'success' ? 'success' : feedback.kind === 'error' ? 'danger' : 'accent'
  const icon =
    feedback.kind === 'success' ? 'check' : feedback.kind === 'error' ? 'error' : 'info'

  return (
    <Callout tone={tone} icon={icon}>
      <Row justify="between" align="center" gap="xs">
        <Box grow>
          <Text size="xs">{feedback.text}</Text>
        </Box>
        <IconButton
          icon="close"
          label="关闭提示"
          variant="ghost"
          size="xs"
          onPress={dismissFeedback}
        />
      </Row>
    </Callout>
  )
}

export function ErrorCallout({
  title,
  error,
  onRetry,
  retryLabel = '重试'
}: {
  title: string
  error: YunxiaoError
  onRetry?: () => void
  retryLabel?: string
}) {
  return (
    <Callout tone="danger" title={title} icon="error">
      <Stack gap="xs">
        <Text size="sm">{error.message}</Text>
        {onRetry || error.code === 'unauthorized' ? (
          <Row gap="xs" wrap align="center">
            {onRetry ? (
              <Button size="xs" variant="outline" onPress={onRetry}>
                {retryLabel}
              </Button>
            ) : null}
            {error.code === 'unauthorized' ? (
              <Button size="xs" variant="solid" tone="accent" onPress={openReauth}>
                重新填写令牌
              </Button>
            ) : null}
          </Row>
        ) : null}
      </Stack>
    </Callout>
  )
}

export function LoadingBar({ label }: { label: string }) {
  return <Progress label={label} labelHidden />
}

export function PaginationBar({
  pagination,
  loading,
  unit = '条',
  onPageChange
}: {
  pagination: PaginationMeta
  loading: boolean
  unit?: string
  onPageChange: (page: number) => void
}) {
  if (!loading && pagination.page <= 1 && !pagination.hasNextPage) {
    return (
      <Row justify="center">
        <Text size="xs" muted>
          {typeof pagination.total === 'number' ? `共 ${pagination.total} ${unit}` : '已显示全部'}
        </Text>
      </Row>
    )
  }

  const totalText =
    typeof pagination.total === 'number'
      ? `第 ${pagination.page}${pagination.totalPages ? ` / ${pagination.totalPages}` : ''} 页 · 共 ${pagination.total} ${unit}`
      : `第 ${pagination.page} 页`

  return (
    <Row justify="between" align="center" gap="xs">
      <Button
        size="xs"
        variant="outline"
        disabled={loading || pagination.page <= 1}
        onPress={() => onPageChange(pagination.page - 1)}
      >
        上一页
      </Button>
      <Row gap="xs" align="center">
        {loading ? <Spinner label="翻页中" labelHidden /> : null}
        <Text size="xs" muted>
          {totalText}
        </Text>
      </Row>
      <Button
        size="xs"
        variant="outline"
        disabled={loading || !pagination.hasNextPage}
        onPress={() => onPageChange(pagination.nextPage ?? pagination.page + 1)}
      >
        下一页
      </Button>
    </Row>
  )
}

export function ConfirmBar({
  title,
  description,
  confirmLabel,
  cancelLabel = '取消',
  busy = false,
  onConfirm,
  onCancel
}: {
  title: string
  description?: string
  confirmLabel: string
  cancelLabel?: string
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <Box border="warning" background="muted" radius="md" padding="sm" gap="xs">
      <Text size="xs" weight="semibold">
        {title}
      </Text>
      {description ? (
        <Text size="xs" muted>
          {description}
        </Text>
      ) : null}
      <Row gap="xs" align="center" wrap>
        <Button
          size="xs"
          variant="solid"
          tone="danger"
          disabled={busy}
          onPress={onConfirm}
        >
          {confirmLabel}
        </Button>
        <Button size="xs" variant="ghost" disabled={busy} onPress={onCancel}>
          {cancelLabel}
        </Button>
        {busy ? <Spinner label="处理中…" /> : null}
      </Row>
    </Box>
  )
}

export function SubViewHeader({
  backLabel,
  onBack,
  actions,
  refreshing = false
}: {
  backLabel: string
  onBack: () => void
  actions?: OrcaNode
  refreshing?: boolean
}) {
  return (
    <Row justify="between" align="center" gap="xs">
      <Button size="sm" variant="ghost" onPress={onBack}>
        {backLabel}
      </Button>
      <Row gap="xs" align="center">
        {refreshing ? <Spinner label="刷新中" labelHidden /> : null}
        {actions}
      </Row>
    </Row>
  )
}
