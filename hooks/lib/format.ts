import type { FileEntry } from '../../types'

export type Group = { folder: string; files: FileEntry[]; newest: number }
export type VisibleGroup = {
  folder: string
  total: number
  files: FileEntry[]
  collapsed: boolean
}

const byNewest = (a: FileEntry, b: FileEntry) =>
  b.mtimeMs - a.mtimeMs || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)

export function sortFiles(files: readonly FileEntry[]): FileEntry[] {
  return [...files].sort(byNewest)
}

export function folderOf(path: string): string {
  const i = path.lastIndexOf('/')
  return i < 0 ? '.' : path.slice(0, i)
}

export function groupFiles(files: readonly FileEntry[]): Group[] {
  const map = new Map<string, FileEntry[]>()
  for (const file of sortFiles(files)) {
    const folder = folderOf(file.path)
    const list = map.get(folder)
    if (list) list.push(file)
    else map.set(folder, [file])
  }
  const groups: Group[] = []
  for (const [folder, list] of map) {
    groups.push({ folder, files: list, newest: list[0]?.mtimeMs ?? 0 })
  }
  return groups.sort(
    (a, b) => b.newest - a.newest || (a.folder < b.folder ? -1 : a.folder > b.folder ? 1 : 0),
  )
}

export function filterFiles(files: readonly FileEntry[], text: string): FileEntry[] {
  const needle = text.trim().toLowerCase()
  if (!needle) return [...files]
  return files.filter(f => f.path.toLowerCase().includes(needle))
}

export function age(now: number, mtimeMs: number): string {
  const s = Math.max(0, Math.floor((now - mtimeMs) / 1000))
  if (s < 60) return 'now'
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  return `${Math.floor(h / 24)}d ago`
}

export function size(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

// Everything but tab (9) and newline (10) below 32, plus DEL.
export function sanitize(text: string): string {
  let out = ''
  for (const ch of text) {
    const c = ch.codePointAt(0)!
    if ((c < 32 && c !== 9 && c !== 10) || c === 127) continue
    out += ch
  }
  return out
}

export function limitRows(
  groups: readonly Group[],
  collapsed: readonly string[],
  max: number,
): { groups: VisibleGroup[]; hidden: number } {
  const closed = new Set(collapsed)
  let room = max
  let hidden = 0
  const out: VisibleGroup[] = []
  for (const g of groups) {
    if (closed.has(g.folder)) {
      out.push({ folder: g.folder, total: g.files.length, files: [], collapsed: true })
      continue
    }
    const files = g.files.slice(0, room)
    room -= files.length
    hidden += g.files.length - files.length
    out.push({ folder: g.folder, total: g.files.length, files, collapsed: false })
  }
  return { groups: out, hidden }
}
