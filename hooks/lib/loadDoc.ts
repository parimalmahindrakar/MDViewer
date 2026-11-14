import type { Doc } from '../../types'
import { sanitize } from './format'
import { buildDoc } from './markdown'

export const MAX_READ = 4 * 1024 * 1024

export type DocFs = {
  stat: (path: string) => Promise<{ kind: string; size: number; mtimeMs: number }>
  read: (path: string) => Promise<unknown>
}

const blank = (path: string): Doc => ({
  path,
  size: 0,
  mtimeMs: 0,
  status: 'ok',
  totalChars: 0,
  truncated: false,
  sections: [],
  toc: [],
})

function reason(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err)
  return sanitize(text.replace(/^[A-Z]+:\s*/, '')).slice(0, 200)
}

function isMissing(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false
  const e = err as { code?: unknown; message?: unknown }
  return e.code === 'ENOENT' || (typeof e.message === 'string' && e.message.startsWith('ENOENT'))
}

// Loads one file for display. Never throws: every failure is a Doc with a
// status and a message the pane shows (FR-17..21, FR-32, NFR-5).
export async function loadDoc(fs: DocFs, path: string): Promise<Doc> {
  const doc = blank(path)
  const fail = (status: Doc['status'], message: string): Doc => ({ ...doc, status, message })
  try {
    const st = await fs.stat(path)
    doc.size = st.size
    doc.mtimeMs = st.mtimeMs
    if (st.kind !== 'file') return fail('error', `Could not read ${sanitize(path)}: not a regular file.`)
    if (st.size > MAX_READ) {
      return fail('toolarge', `File too large to display (${(st.size / (1024 * 1024)).toFixed(1)} MiB).`)
    }
    const raw = await fs.read(path)
    if (typeof raw !== 'string') return fail('error', `Could not read ${sanitize(path)}: unexpected content.`)
    if (raw.slice(0, 8192).includes('\u0000')) {
      return fail('error', `${sanitize(path)} looks like a binary file.`)
    }
    if (raw.trim() === '') return fail('empty', 'This file is empty.')
    return { ...doc, ...buildDoc(raw), status: 'ok' }
  } catch (err) {
    if (isMissing(err)) return fail('missing', 'File no longer exists.')
    return fail('error', `Could not read ${sanitize(path)}: ${reason(err)}`)
  }
}
