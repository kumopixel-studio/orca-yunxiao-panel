// Pure converter from Yunxiao RICHTEXT (HTML / JSON-wrapped htmlValue / Quill Delta / ProseMirror)
// into safe, readable Markdown text for Orca's <Markdown> component.

const DEFAULT_MAX_MARKDOWN_CHARS = 56000

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  copy: '©',
  reg: '®',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  middot: '·'
}

export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (match, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16)
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        return String.fromCodePoint(code)
      }
      return match
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10)
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        return String.fromCodePoint(code)
      }
      return match
    }
    const named = NAMED_ENTITIES[entity.toLowerCase()]
    return named !== undefined ? named : match
  })
}

function getAttr(attrs: string, name: string): string | null {
  const regex = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')
  const match = regex.exec(attrs)
  if (!match) return null
  return decodeHtmlEntities(match[1] ?? match[2] ?? match[3] ?? '')
}

function isSafeHref(href: string): boolean {
  const trimmed = href.trim().toLowerCase()
  return trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('mailto:')
}

function htmlToMarkdown(html: string): string {
  const codeBlocks: string[] = []
  const stashCodeBlock = (content: string, lang?: string): string => {
    const token = `\u0000CODEBLOCK_${codeBlocks.length}\u0000`
    const decoded = decodeHtmlEntities(content.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ''))
    const safeLang = (lang ?? '').replace(/[^a-zA-Z0-9_+-]/g, '')
    codeBlocks.push(`\n\n\`\`\`${safeLang}\n${decoded.replace(/\n$/, '')}\n\`\`\`\n\n`)
    return token
  }

  let s = html.replace(/\r\n/g, '\n').replace(/\r/g, '\n')

  // Drop active/non-content elements completely.
  s = s.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
  s = s.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
  s = s.replace(/<!--[\s\S]*?-->/g, '')

  // Preserve <pre><code> blocks before stripping inline markup.
  s = s.replace(/<pre\b[^>]*>\s*<code\b([^>]*)>([\s\S]*?)<\/code>\s*<\/pre>/gi, (_m, attrs: string, inner: string) => {
    const cls = getAttr(attrs, 'class') ?? ''
    const langMatch = /(?:language|lang)-([a-zA-Z0-9_+-]+)/i.exec(cls)
    return stashCodeBlock(inner, langMatch?.[1])
  })
  s = s.replace(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi, (_m, inner: string) => stashCodeBlock(inner))

  // Images (including base64 data URIs) become compact text placeholders.
  s = s.replace(/<img\b([^>]*)>/gi, (_m, attrs: string) => {
    const alt = (getAttr(attrs, 'alt') ?? '').trim()
    return alt ? `[图片: ${alt}]` : '[图片]'
  })

  // Inline code.
  s = s.replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_m, inner: string) => {
    const text = decodeHtmlEntities(inner.replace(/<[^>]+>/g, '')).replace(/`/g, "'").trim()
    return text ? `\`${text}\`` : ''
  })

  // Links.
  s = s.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (_m, attrs: string, inner: string) => {
    const href = (getAttr(attrs, 'href') ?? '').trim()
    const label = inner.replace(/<[^>]+>/g, '').trim()
    if (href && isSafeHref(href)) {
      return label ? `[${label}](${href})` : href
    }
    return label || href
  })

  // Headings.
  s = s.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, levelStr: string, inner: string) => {
    const level = Number.parseInt(levelStr, 10)
    const hashes = '#'.repeat(Math.min(6, Math.max(1, level)))
    return `\n\n${hashes} ${inner.trim()}\n\n`
  })

  // Emphasis.
  s = s.replace(/<(?:strong|b)\b[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, (_m, inner: string) => {
    const trimmed = inner.trim()
    return trimmed ? `**${trimmed}**` : ''
  })
  s = s.replace(/<(?:em|i)\b[^>]*>([\s\S]*?)<\/(?:em|i)>/gi, (_m, inner: string) => {
    const trimmed = inner.trim()
    return trimmed ? `*${trimmed}*` : ''
  })
  s = s.replace(/<(?:del|s|strike)\b[^>]*>([\s\S]*?)<\/(?:del|s|strike)>/gi, (_m, inner: string) => {
    const trimmed = inner.trim()
    return trimmed ? `~~${trimmed}~~` : ''
  })

  // Blockquotes.
  s = s.replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, inner: string) => {
    const cleaned = inner
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(?:p|div)>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .trim()
    if (!cleaned) return ''
    const quoted = cleaned
      .split('\n')
      .map((line) => `> ${line.trim()}`)
      .join('\n')
    return `\n\n${quoted}\n\n`
  })

  // Lists.
  s = s.replace(/<ol\b[^>]*>([\s\S]*?)<\/ol>/gi, (_m, inner: string) => {
    let index = 0
    return `\n\n${inner.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_li, body: string) => {
      index += 1
      return `${index}. ${body.trim()}\n`
    })}\n`
  })
  s = s.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_m, inner: string) => `- ${inner.trim()}\n`)

  // Table rows/cells.
  s = s.replace(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi, (_m, inner: string) => `${inner.trim()} | `)
  s = s.replace(/<\/tr>/gi, '\n')
  s = s.replace(/<\/table>/gi, '\n\n')

  // Horizontal rule, line breaks, and block separators.
  s = s.replace(/<hr\s*\/?>/gi, '\n\n---\n\n')
  s = s.replace(/<br\s*\/?>/gi, '\n')
  s = s.replace(/<\/(?:p|div|ul|ol|section|article|header|footer)>/gi, '\n\n')
  s = s.replace(/<(?:p|div|ul|ol|section|article|header|footer|tr|thead|tbody|table)\b[^>]*>/gi, '\n')

  // Strip any remaining HTML tags.
  s = s.replace(/<[^>]+>/g, '')

  // Decode entities.
  s = decodeHtmlEntities(s)

  // Restore code blocks.
  s = s.replace(/\u0000CODEBLOCK_(\d+)\u0000/g, (_m, idxStr: string) => {
    const idx = Number.parseInt(idxStr, 10)
    return codeBlocks[idx] ?? ''
  })

  // Normalize whitespace & blank lines.
  s = s
    .split('\n')
    .map((line) => line.replace(/[ \t\f\v]+$/g, '').replace(/\| $/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

  return s
}

function renderProseMirrorNode(node: unknown, listIndex?: number): string {
  if (!node || typeof node !== 'object') return ''
  const record = node as {
    type?: unknown
    text?: unknown
    attrs?: Record<string, unknown>
    marks?: { type?: string; attrs?: Record<string, unknown> }[]
    content?: unknown[]
  }
  const type = typeof record.type === 'string' ? record.type : ''
  const children = Array.isArray(record.content) ? record.content : []

  if (type === 'text') {
    let text = typeof record.text === 'string' ? record.text : ''
    if (Array.isArray(record.marks)) {
      for (const mark of record.marks) {
        if (mark?.type === 'code') text = `\`${text}\``
        else if (mark?.type === 'bold' || mark?.type === 'strong') text = `**${text}**`
        else if (mark?.type === 'italic' || mark?.type === 'em') text = `*${text}*`
        else if (mark?.type === 'strike') text = `~~${text}~~`
        else if (mark?.type === 'link') {
          const href = typeof mark.attrs?.href === 'string' ? mark.attrs.href : ''
          if (href && isSafeHref(href)) text = `[${text}](${href})`
        }
      }
    }
    return text
  }

  if (type === 'hardBreak') return '\n'
  if (type === 'horizontalRule') return '\n\n---\n\n'
  if (type === 'image') {
    const alt = typeof record.attrs?.alt === 'string' ? record.attrs.alt.trim() : ''
    return alt ? `[图片: ${alt}]` : '[图片]'
  }

  if (type === 'heading') {
    const rawLevel = typeof record.attrs?.level === 'number' ? record.attrs.level : 2
    const level = Math.min(6, Math.max(1, Math.round(rawLevel)))
    const text = children.map((c) => renderProseMirrorNode(c)).join('')
    return `${'#'.repeat(level)} ${text}\n\n`
  }

  if (type === 'codeBlock') {
    const lang = typeof record.attrs?.language === 'string' ? record.attrs.language.replace(/[^a-zA-Z0-9_+-]/g, '') : ''
    const text = children.map((c) => renderProseMirrorNode(c)).join('')
    return `\`\`\`${lang}\n${text.replace(/\n$/, '')}\n\`\`\`\n\n`
  }

  if (type === 'blockquote') {
    const text = children.map((c) => renderProseMirrorNode(c)).join('').trim()
    if (!text) return ''
    return `${text.split('\n').map((line) => `> ${line}`).join('\n')}\n\n`
  }

  if (type === 'bulletList') {
    return `${children.map((c) => renderProseMirrorNode(c)).join('')}\n`
  }

  if (type === 'orderedList') {
    return `${children.map((c, idx) => renderProseMirrorNode(c, idx + 1)).join('')}\n`
  }

  if (type === 'listItem') {
    const prefix = listIndex !== undefined ? `${listIndex}. ` : '- '
    const text = children.map((c) => renderProseMirrorNode(c)).join('').trim()
    return `${prefix}${text}\n`
  }

  if (type === 'paragraph') {
    const text = children.map((c) => renderProseMirrorNode(c)).join('')
    return `${text}\n\n`
  }

  return children.map((c) => renderProseMirrorNode(c)).join('')
}

function tryParseJsonRichtext(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  const obj = parsed as Record<string, unknown>

  // Yunxiao sometimes wraps HTML in { htmlValue: "..." }.
  if (typeof obj.htmlValue === 'string') {
    return htmlToMarkdown(obj.htmlValue)
  }

  // Quill Delta: { ops: [{ insert: "..." }, ...] }.
  if (Array.isArray(obj.ops)) {
    const parts: string[] = []
    for (const op of obj.ops) {
      if (!op || typeof op !== 'object') continue
      const insert = (op as { insert?: unknown }).insert
      if (typeof insert === 'string') {
        parts.push(insert)
      } else if (insert && typeof insert === 'object' && 'image' in insert) {
        parts.push('[图片]')
      }
    }
    return parts.join('').replace(/\n{3,}/g, '\n\n').trim()
  }

  // ProseMirror / TipTap: { type: "doc", content: [...] }.
  if (obj.type === 'doc' && Array.isArray(obj.content)) {
    return renderProseMirrorNode(obj).replace(/\n{3,}/g, '\n\n').trim()
  }

  return null
}

function looksLikeHtml(value: string): boolean {
  return /<\/?(?:p|div|br|span|h[1-6]|ul|ol|li|pre|code|blockquote|strong|em|b|i|a|img|table|tr|td|th|hr)\b[^>]*>/i.test(
    value
  )
}

export function richtextToReadable(raw: string): string {
  if (!raw || !raw.trim()) return ''
  const jsonConverted = tryParseJsonRichtext(raw)
  if (jsonConverted !== null) return jsonConverted
  return htmlToMarkdown(raw)
}

export function truncateMarkdown(text: string, maxChars = DEFAULT_MAX_MARKDOWN_CHARS): string {
  if (text.length <= maxChars) return text
  const suffix = '\n\n> 内容过长，已截断显示。'
  const budget = Math.max(0, maxChars - suffix.length)
  return `${text.slice(0, budget).trimEnd()}${suffix}`
}

export function formatContentForDisplay(
  content: string | null | undefined,
  formatType: string | null | undefined
): { text: string; format: 'MARKDOWN' | 'RICHTEXT' | 'TEXT' } {
  const raw = typeof content === 'string' ? content : ''
  const upper = typeof formatType === 'string' ? formatType.trim().toUpperCase() : ''

  if (upper === 'MARKDOWN') {
    return { text: truncateMarkdown(raw.trim()), format: 'MARKDOWN' }
  }
  if (upper === 'RICHTEXT' || upper === 'HTML') {
    return { text: truncateMarkdown(richtextToReadable(raw)), format: 'RICHTEXT' }
  }
  if (looksLikeHtml(raw) || raw.trim().startsWith('{"htmlValue"') || raw.trim().startsWith('{"ops"')) {
    return { text: truncateMarkdown(richtextToReadable(raw)), format: 'RICHTEXT' }
  }
  return { text: truncateMarkdown(raw.trim()), format: 'TEXT' }
}
