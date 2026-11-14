import { expect, test } from 'claude-code/testing'
import {
  age,
  filterFiles,
  groupFiles,
  limitRows,
  sanitize,
  size,
  sortFiles,
} from './format'

const f = (path: string, mtimeMs: number, sz = 1) => ({ path, size: sz, mtimeMs })

// FR-10
test('sortFiles: mtime desc, ties by name asc, input untouched', () => {
  const input = [f('b.md', 5), f('a.md', 5), f('c.md', 9), f('z.md', 1)]
  const out = sortFiles(input)
  expect(out.map(x => x.path)).toEqual(['c.md', 'a.md', 'b.md', 'z.md'])
  expect(input[0]?.path).toBe('b.md')
})

// FR-9
test('groupFiles: root is ".", groups ordered by newest file', () => {
  const g = groupFiles([
    f('README.md', 10),
    f('docs/a.md', 50),
    f('docs/b.md', 40),
    f('specs/s.md', 20),
  ])
  expect(g.map(x => x.folder)).toEqual(['docs', 'specs', '.'])
  expect(g[0]?.files.map(x => x.path)).toEqual(['docs/a.md', 'docs/b.md'])
})

test('groupFiles: equal newest -> folder name asc; nested folders kept whole', () => {
  const g = groupFiles([f('b/x.md', 5), f('a/y.md', 5), f('a/n/z.md', 1)])
  expect(g.map(x => x.folder)).toEqual(['a', 'b', 'a/n'])
})

// FR-13
test('filterFiles: case-insensitive path substring; empty keeps all', () => {
  const files = [f('docs/Design.md', 1), f('README.md', 2)]
  expect(filterFiles(files, 'des').map(x => x.path)).toEqual(['docs/Design.md'])
  expect(filterFiles(files, 'DOCS/').length).toBe(1)
  expect(filterFiles(files, '').length).toBe(2)
  expect(filterFiles(files, 'nope').length).toBe(0)
})

// FR-11
test('age buckets', () => {
  const now = 1_000_000_000
  expect(age(now, now - 5_000)).toBe('now')
  expect(age(now, now + 5_000)).toBe('now')
  expect(age(now, now - 2 * 60_000)).toBe('2m ago')
  expect(age(now, now - 3 * 3_600_000)).toBe('3h ago')
  expect(age(now, now - 4 * 86_400_000)).toBe('4d ago')
})

test('size formatting', () => {
  expect(size(0)).toBe('0 B')
  expect(size(1023)).toBe('1023 B')
  expect(size(4200)).toBe('4.1 KB')
  expect(size(5 * 1024 * 1024)).toBe('5.0 MB')
})

// R13
test('sanitize strips control chars except tab and newline', () => {
  expect(sanitize('a\u0000b\u001b[31mc\td\ne\u007f')).toBe('ab[31mc\td\ne')
})

// NFR-9, FR-12
test('limitRows: collapsed groups draw no rows; cap reports hidden', () => {
  const files = Array.from({ length: 400 }, (_, i) => f(`d/${i}.md`, 1000 - i))
  const g = groupFiles(files)
  const capped = limitRows(g, [], 300)
  expect(capped.groups[0]?.files.length).toBe(300)
  expect(capped.hidden).toBe(100)

  const collapsed = limitRows(g, ['d'], 300)
  expect(collapsed.groups[0]?.files.length).toBe(0)
  expect(collapsed.groups[0]?.collapsed).toBe(true)
  expect(collapsed.groups[0]?.total).toBe(400)
  expect(collapsed.hidden).toBe(0)
})

test('limitRows: cap spans groups in order', () => {
  const g = groupFiles([f('a/1.md', 9), f('a/2.md', 8), f('b/1.md', 1), f('b/2.md', 0)])
  const r = limitRows(g, [], 3)
  expect(r.groups.map(x => x.files.length)).toEqual([2, 1])
  expect(r.hidden).toBe(1)
})
