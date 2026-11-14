import { expect, test } from 'claude-code/testing'
import { scan, type ScanFs } from './discover'

// Fake tree: path -> 'dir' | 'file' | 'link' | 'denied'
function fake(tree: Record<string, 'dir' | 'file' | 'link' | 'denied'>) {
  const calls = { list: 0, other: 0 }
  const fs: ScanFs & { read?: unknown; stat?: unknown } = {
    async list(path) {
      calls.list++
      const dir = path ?? ''
      if (dir !== '' && tree[dir] === 'denied') throw new Error('EACCES')
      const prefix = dir === '' ? '' : dir + '/'
      const names = new Map<string, string>()
      for (const p of Object.keys(tree)) {
        if (!p.startsWith(prefix)) continue
        const rest = p.slice(prefix.length)
        const first = rest.split('/')[0]!
        if (rest.includes('/')) {
          if (!names.has(first)) names.set(first, 'dir')
        } else names.set(first, tree[p]!)
      }
      return [...names].map(([name, kind]) => ({
        name,
        kind: kind === 'file' ? 'file' : kind === 'link' ? 'other' : 'dir',
        size: kind === 'file' ? 10 : 0,
        mtimeMs: kind === 'file' ? 1000 : 0,
        isLink: kind === 'link',
      })) as never
    },
  }
  Object.defineProperty(fs, 'read', { get: () => { calls.other++; return undefined } })
  Object.defineProperty(fs, 'stat', { get: () => { calls.other++; return undefined } })
  return { fs, calls }
}
const paths = (r: { files: { path: string }[] }) => r.files.map(f => f.path).sort()

// FR-4
test('finds .md and .markdown in any case, ignores others', async () => {
  const { fs } = fake({ 'a.md': 'file', 'B.MD': 'file', 'c.markdown': 'file', 'd.txt': 'file', 'docs/e.Md': 'file', 'docs': 'dir' })
  const r = await scan(fs)
  expect(paths(r)).toEqual(['B.MD', 'a.md', 'c.markdown', 'docs/e.Md'])
  expect(r.files[0]).toEqual({ path: expect.any(String), size: 10, mtimeMs: 1000 })
})

test('depth: dirs up to 6 levels deep are scanned, 7 is not', async () => {
  const six = 'a/b/c/d/e/f'
  const seven = 'a/b/c/d/e/f/g'
  const { fs } = fake({ [`${six}/ok.md`]: 'file', [`${seven}/no.md`]: 'file' })
  expect(paths(await scan(fs))).toEqual([`${six}/ok.md`])
})

// FR-5
test('ignored directories and dot-dirs, except .claude', async () => {
  const t: Record<string, 'file'> = {}
  for (const d of ['node_modules', '.git', '.hg', '.svn', 'dist', 'build', 'out', '.next', '.cache', 'target', 'vendor', 'venv', '.venv', '__pycache__', '.hidden', '.claude/worktrees']) {
    t[`${d}/x.md`] = 'file'
  }
  t['.claude/plans/p.md'] = 'file'
  t['.claude/notes.md'] = 'file'
  t['keep/k.md'] = 'file'
  expect(paths(await scan(fake(t).fs))).toEqual(['.claude/notes.md', '.claude/plans/p.md', 'keep/k.md'])
})

// FR-6
test('symbolic links are not followed or listed', async () => {
  const { fs } = fake({ 'real.md': 'file', 'ln.md': 'link', 'linkdir': 'link' })
  expect(paths(await scan(fs))).toEqual(['real.md'])
})

// FR-8
test('an unreadable directory is skipped, the rest is found', async () => {
  const { fs } = fake({ 'ok/a.md': 'file', 'bad': 'denied', 'bad/x.md': 'file', 'z.md': 'file' })
  const r = await scan(fs)
  expect(paths(r)).toEqual(['ok/a.md', 'z.md'])
  expect(r.capped).toBe(false)
})

// FR-7, NFR-1
test('stops at 2000 files and reports capped (10,000 files, 1,000 dirs)', async () => {
  const t: Record<string, 'file'> = {}
  for (let d = 0; d < 1000; d++) for (let i = 0; i < 10; i++) t[`d${d}/f${i}.md`] = 'file'
  const start = Date.now()
  const r = await scan(fake(t).fs)
  expect(r.files.length).toBe(2000)
  expect(r.capped).toBe(true)
  expect(Date.now() - start < 2000).toBe(true)
})

test('exactly 2000 files is not capped', async () => {
  const t: Record<string, 'file'> = {}
  for (let i = 0; i < 2000; i++) t[`f${i}.md`] = 'file'
  const r = await scan(fake(t).fs)
  expect(r.files.length).toBe(2000)
  expect(r.capped).toBe(false)
})

test('stops at the directory cap and reports capped', async () => {
  const t: Record<string, 'file'> = {}
  for (let d = 0; d < 30; d++) t[`d${d}/f.md`] = 'file'
  const r = await scan(fake(t).fs, { maxDirs: 10 })
  expect(r.capped).toBe(true)
  expect(r.files.length < 30).toBe(true)
})

// NFR-3
test('only lists: never reads or stats a file', async () => {
  const { fs, calls } = fake({ 'a.md': 'file', 'd/b.md': 'file' })
  await scan(fs)
  expect(calls.other).toBe(0)
  expect(calls.list).toBe(2)
})

// stale scan support (DESIGN §2)
test('a stale scan stops early', async () => {
  const { fs, calls } = fake({ 'd1/a.md': 'file', 'd2/b.md': 'file', 'a.md': 'file' })
  const r = await scan(fs, { isStale: () => true })
  expect(r.files.length).toBe(0)
  expect(calls.list).toBe(0)
})
