// Cross-platform clipboard writer using stdin piping (never interpolates text into shell args).

import { spawn } from 'node:child_process'

const CLIPBOARD_TIMEOUT_MS = 5000

function runClipboardCommand(command: string, args: string[], text: string): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false
    const finish = (err?: Error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (err) reject(err)
      else resolve()
    }

    let child: ReturnType<typeof spawn>
    try {
      child = spawn(command, args, {
        stdio: ['pipe', 'ignore', 'pipe'],
        windowsHide: true
      })
    } catch (err) {
      finish(err instanceof Error ? err : new Error(String(err)))
      return
    }

    const stderrChunks: Buffer[] = []
    child.stderr?.on('data', (chunk: Buffer) => {
      stderrChunks.push(chunk)
    })

    const timer = setTimeout(() => {
      try {
        child.kill()
      } catch {
        // Ignore kill failures on timeout.
      }
      finish(new Error('写入剪贴板超时'))
    }, CLIPBOARD_TIMEOUT_MS)

    child.on('error', (err) => {
      finish(err)
    })

    child.on('close', (code) => {
      if (code === 0) {
        finish()
      } else {
        const stderr = Buffer.concat(stderrChunks).toString('utf8').trim()
        finish(new Error(stderr || `剪贴板命令退出码 ${code}`))
      }
    })

    child.stdin?.on('error', () => {
      // Wait for close/error event from the child process instead of crashing.
    })
    child.stdin?.end(text, 'utf8')
  })
}

export async function copyToClipboard(text: string): Promise<void> {
  if (process.platform === 'win32') {
    const isAscii = /^[\x00-\x7F]*$/.test(text)
    if (isAscii) {
      try {
        await runClipboardCommand('clip.exe', [], text)
        return
      } catch {
        // Fall through to PowerShell Set-Clipboard.
      }
    }
    await runClipboardCommand(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        '[Console]::InputEncoding = [System.Text.Encoding]::UTF8; Set-Clipboard -Value ([Console]::In.ReadToEnd())'
      ],
      text
    )
    return
  }

  if (process.platform === 'darwin') {
    await runClipboardCommand('pbcopy', [], text)
    return
  }

  const linuxCandidates: [string, string[]][] = [
    ['wl-copy', []],
    ['xclip', ['-selection', 'clipboard']],
    ['xsel', ['--clipboard', '--input']]
  ]
  let lastError: Error | null = null
  for (const [cmd, args] of linuxCandidates) {
    try {
      await runClipboardCommand(cmd, args, text)
      return
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err))
    }
  }
  throw lastError ?? new Error('未找到可用的剪贴板工具（wl-copy / xclip / xsel）')
}
