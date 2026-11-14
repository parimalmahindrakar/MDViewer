import type { FileEntry } from '../../types'

export type ScanEntry = {
  name: string
  kind: 'file' | 'dir' | 'other'
  size: number
  mtimeMs: number
  isLink: boolean
}
export type ScanFs = { list: (path?: string) => Promise<ScanEntry[]> }
export type ScanOptions = {
  maxDepth?: number
  maxFiles?: number
  maxDirs?: number
  width?: number
  isStale?: () => boolean
}
export type ScanResult = { files: FileEntry[]; capped: boolean }

const IGNORED = new Set([
  'node_modules', '.git', '.hg', '.svn', 'dist', 'build', 'out', '.next',
  '.cache', 'target', 'vendor', 'venv', '.venv', '__pycache__',
])
const MD = /\.(md|markdown)$/i

export function isIgnoredDir(name: string, path: string): boolean {
  if (IGNORED.has(name)) return true
  if (path === '.claude/worktrees') return true
  return name.startsWith('.') && name !== '.claude'
}

export async function scan(fs: ScanFs, opts: ScanOptions = {}): Promise<ScanResult> {
  const maxDepth = opts.maxDepth ?? 6
  const maxFiles = opts.maxFiles ?? 2000
  const maxDirs = opts.maxDirs ?? 5000
  const width = opts.width ?? 16
  const files: FileEntry[] = []
  let capped = false
  let visited = 0
  let wave: { dir: string; depth: number }[] = [{ dir: '', depth: 0 }]

  while (wave.length > 0 && !capped) {
    if (opts.isStale?.()) return { files: [], capped: false }
    const next: { dir: string; depth: number }[] = []
    for (let i = 0; i < wave.length && !capped; i += width) {
      const batch = wave.slice(i, i + width)
      if (visited + batch.length > maxDirs) {
        batch.length = Math.max(0, maxDirs - visited)
        capped = true
      }
      visited += batch.length
      const listed = await Promise.all(
        batch.map(async d => {
          try {
            return await fs.list(d.dir || undefined)
          } catch {
            return []
          }
        }),
      )
      for (let j = 0; j < batch.length; j++) {
        const { dir, depth } = batch[j]!
        for (const entry of listed[j] ?? []) {
          if (entry.isLink) continue
          const path = dir ? `${dir}/${entry.name}` : entry.name
          if (entry.kind === 'file') {
            if (!MD.test(entry.name)) continue
            if (files.length >= maxFiles) {
              capped = true
              break
            }
            files.push({ path, size: entry.size, mtimeMs: entry.mtimeMs })
          } else if (entry.kind === 'dir') {
            if (depth < maxDepth && !isIgnoredDir(entry.name, path)) {
              next.push({ dir: path, depth: depth + 1 })
            }
          }
        }
        if (capped) break
      }
    }
    wave = next
  }
  return { files, capped }
}
