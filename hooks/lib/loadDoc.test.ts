import { expect, test } from 'claude-code/testing'
import { loadDoc, MAX_READ, type DocFs } from './loadDoc'

function fs(opts: {
  stat?: { kind?: string; size?: number; mtimeMs?: number } | Error
  read?: string | Error
}) {
  const calls = { stat: 0, read: 0 }
  const impl: DocFs = {
    async stat() {
      calls.stat++
      if (opts.stat instanceof Error) throw opts.stat
      const s = opts.stat ?? {}
      return { kind: 'file', size: 5, mtimeMs: 77, isLink: false, ...s } as never
    },
    async read() {
      calls.read++
      if (opts.read instanceof Error) throw opts.read
      return opts.read ?? ''
    },
  }
  return { impl, calls }
}
const enoent = Object.assign(new Error('ENOENT: no such file'), { code: 'ENOENT' })

// FR-17
test('ok: sections, toc and metadata', async () => {
  const { impl } = fs({ stat: { size: 30, mtimeMs: 123 }, read: '# A\n## B\n### C\n' })
  const d = await loadDoc(impl, 'docs/a.md')
  expect(d.status).toBe('ok')
  expect(d.path).toBe('docs/a.md')
  expect(d.size).toBe(30)
  expect(d.mtimeMs).toBe(123)
  expect(d.sections.length).toBe(3)
  expect(d.toc.length).toBe(3)
  expect(d.truncated).toBe(false)
})

// FR-18
test('long file is truncated and flagged', async () => {
  const { impl } = fs({ read: 'x'.repeat(100) + '\n' + 'y'.repeat(150000) })
  const d = await loadDoc(impl, 'big.md')
  expect(d.status).toBe('ok')
  expect(d.truncated).toBe(true)
  expect(d.totalChars).toBe(150101)
  expect(d.sections.map(s => s.text).join('').length <= 90000).toBe(true)
})

// FR-21
test('empty and whitespace-only files are empty', async () => {
  expect((await loadDoc(fs({ read: '' }).impl, 'e.md')).status).toBe('empty')
  expect((await loadDoc(fs({ read: ' \n\t\n' }).impl, 'e.md')).status).toBe('empty')
})

// FR-19
test('over 4 MiB: toolarge, read is never called', async () => {
  const { impl, calls } = fs({ stat: { size: MAX_READ + 1 } })
  const d = await loadDoc(impl, 'huge.md')
  expect(d.status).toBe('toolarge')
  expect(d.message).toBe('File too large to display (4.0 MiB).')
  expect(d.sections).toEqual([])
  expect(calls.read).toBe(0)
})

test('exactly 4 MiB is read', async () => {
  const { impl, calls } = fs({ stat: { size: MAX_READ }, read: 'hi' })
  expect((await loadDoc(impl, 'a.md')).status).toBe('ok')
  expect(calls.read).toBe(1)
})

// FR-20
test('read failure: error naming the file and the reason', async () => {
  const d = await loadDoc(fs({ read: new Error('EACCES: permission denied') }).impl, 'p.md')
  expect(d.status).toBe('error')
  expect(d.message).toContain('p.md')
  expect(d.message).toContain('permission denied')
})

test('binary content (NUL in first 8 KiB): error', async () => {
  const d = await loadDoc(fs({ read: 'abc\u0000def' }).impl, 'b.md')
  expect(d.status).toBe('error')
  expect(d.message).toContain('b.md')
  expect(d.message).toContain('binary')
})

test('a directory is an error, not a read', async () => {
  const { impl, calls } = fs({ stat: { kind: 'dir' } })
  expect((await loadDoc(impl, 'd.md')).status).toBe('error')
  expect(calls.read).toBe(0)
})

// FR-32
test('missing file (stat or read race) is missing', async () => {
  const a = await loadDoc(fs({ stat: enoent }).impl, 'gone.md')
  expect(a.status).toBe('missing')
  expect(a.message).toBe('File no longer exists.')
  const b = await loadDoc(fs({ read: enoent }).impl, 'gone.md')
  expect(b.status).toBe('missing')
})

// NFR-5
test('never throws, whatever is thrown', async () => {
  const e = await loadDoc(
    { stat: () => { throw 42 }, read: () => { throw 42 } } as never,
    'x.md',
  )
  expect(e.status).toBe('error')
})
