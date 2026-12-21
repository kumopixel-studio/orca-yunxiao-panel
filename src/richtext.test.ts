import { assert, describe, test } from 'orca/testing'
import { formatContentForDisplay, richtextToReadable, truncateMarkdown } from './richtext'

describe('richtext conversion', () => {
  test('converts HTML tags, scripts, styles, images, and entities cleanly', () => {
    const html = [
      '<h2>背景说明</h2>',
      '<script>alert("xss")</script>',
      '<style>.x{color:red}</style>',
      '<p>请查看 <strong>接口文档</strong> &amp; <a href="https://example.com/doc">规范</a>。</p>',
      '<p><a href="javascript:alert(1)">危险链接</a></p>',
      '<p><img src="data:image/png;base64,AAAA" alt="流程图" /></p>',
      '<pre><code class="language-ts">const a = 1 &lt; 2</code></pre>',
      '<ul><li>第一项</li><li>第二项</li></ul>'
    ].join('\n')

    const out = richtextToReadable(html)
    assert.ok(out.includes('## 背景说明'))
    assert.ok(!out.includes('alert("xss")'))
    assert.ok(!out.includes('color:red'))
    assert.ok(out.includes('**接口文档** & [规范](https://example.com/doc)'))
    assert.ok(out.includes('危险链接'))
    assert.ok(!out.includes('javascript:'))
    assert.ok(out.includes('[图片: 流程图]'))
    assert.ok(!out.includes('base64,'))
    assert.ok(out.includes('```ts\nconst a = 1 < 2\n```'))
    assert.ok(out.includes('- 第一项'))
    assert.ok(out.includes('- 第二项'))
  })

  test('converts JSON-wrapped htmlValue', () => {
    const raw = JSON.stringify({ htmlValue: '<p>你好 <em>云效</em></p>' })
    assert.equal(richtextToReadable(raw), '你好 *云效*')
  })

  test('converts Quill Delta ops', () => {
    const raw = JSON.stringify({
      ops: [{ insert: '第一行\n' }, { insert: { image: 'https://img/a.png' } }, { insert: '\n第二行' }]
    })
    assert.equal(richtextToReadable(raw), '第一行\n[图片]\n第二行')
  })

  test('converts ProseMirror doc structure', () => {
    const raw = JSON.stringify({
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: '验收点' }] },
        {
          type: 'orderedList',
          content: [
            {
              type: 'listItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: '步骤一', marks: [{ type: 'bold' }] }] }]
            },
            {
              type: 'listItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: '步骤二' }] }]
            }
          ]
        }
      ]
    })
    const out = richtextToReadable(raw)
    assert.ok(out.includes('### 验收点'))
    assert.ok(out.includes('1. **步骤一**'))
    assert.ok(out.includes('2. 步骤二'))
  })

  test('preserves MARKDOWN format and truncates oversized text', () => {
    const md = formatContentForDisplay('# 标题\n\n正文', 'MARKDOWN')
    assert.deepEqual(md, { text: '# 标题\n\n正文', format: 'MARKDOWN' })

    const big = 'a'.repeat(100)
    const truncated = truncateMarkdown(big, 40)
    assert.ok(truncated.length <= 40)
    assert.ok(truncated.includes('已截断'))
  })
})
