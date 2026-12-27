import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

function assert(cond, msg) {
  if (!cond) throw new Error(msg)
}

// 1. Validate orca-plugin.json
const manifest = JSON.parse(readFileSync('orca-plugin.json', 'utf8'))
assert(manifest.manifestVersion === 2, 'manifestVersion must be 2')
assert(typeof manifest.id === 'string' && manifest.id.length > 0, 'id required')
assert(
  typeof manifest.version === 'string' && /^\d+\.\d+\.\d+(-[\w.]+)?$/.test(manifest.version),
  `invalid semver version: ${manifest.version}`
)
assert(manifest.engines && typeof manifest.engines.orca === 'string', 'engines.orca required')
console.log('Manifest OK:', manifest.id, manifest.version, manifest.engines.orca)

// 2. Validate custom editor JSON template
const tpl = JSON.parse(readFileSync('templates/empty.yunxiao-board.json', 'utf8'))
assert(tpl.schemaVersion === 1 && Array.isArray(tpl.columns), 'invalid board template')
console.log('Board template OK:', tpl.columns.length, 'columns')

// 3. Ensure panel-runtime files never import node:* modules
const panelFiles = [
  'src/panel.tsx',
  'src/protocol.ts',
  'src/task-actions.ts',
  'src/panel-state.ts',
  'src/codeup-state.ts',
  'src/flow-state.ts',
  'src/focus-state.ts',
  'src/devops-state.ts',
  'src/board-model.ts',
  'src/richtext.ts'
]

function walk(dir) {
  const out = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) out.push(...walk(full))
    else if (/\.(ts|tsx|js|mjs)$/.test(entry) && !/\.test\./.test(entry)) out.push(full)
  }
  return out
}

for (const dir of ['src/components', 'src/state']) {
  panelFiles.push(...walk(dir))
}

const nodeImportRe = /(?:from\s+['"]node:|require\(\s*['"]node:)/
const violations = []
for (const file of panelFiles) {
  const content = readFileSync(file, 'utf8')
  if (nodeImportRe.test(content)) {
    violations.push(file)
  }
}
assert(
  violations.length === 0,
  `Panel-runtime files must not import node:* modules: ${violations.join(', ')}`
)
console.log(`Panel boundary OK: checked ${panelFiles.length} files`)
