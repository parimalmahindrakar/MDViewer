import { expect, test } from 'claude-code/testing'
import { relativeMdLinks, resolveLink } from './links'

// FR-24
test('relative .md links resolve against the current file folder', () => {
  expect(resolveLink('docs/a.md', './b.md')).toBe('docs/b.md')
  expect(resolveLink('docs/a.md', 'b.md')).toBe('docs/b.md')
  expect(resolveLink('docs/a.md', '../README.md#intro')).toBe('README.md')
  expect(resolveLink('a.md', 'sub/c.markdown')).toBe('sub/c.markdown')
  expect(resolveLink('x/y/a.md', '../../z.MD?raw=1')).toBe('z.MD')
  expect(resolveLink('a.md', 'my%20file.md')).toBe('my file.md')
})

test('non-local, non-markdown or absolute targets are undefined', () => {
  for (const href of [
    'https://x.com/a.md', 'http://x/a.md', 'mailto:a@b.c', 'file:///etc/a.md',
    '#section', '', 'img.png', 'dir/', '/etc/a.md', '\\\\host\\a.md', 'C:/a.md', 'a.md.txt',
  ]) {
    expect(resolveLink('docs/a.md', href)).toBe(undefined)
  }
})

// NFR-6
test('anything escaping the root is undefined', () => {
  expect(resolveLink('a.md', '../x.md')).toBe(undefined)
  expect(resolveLink('d/a.md', '../../etc/passwd.md')).toBe(undefined)
  expect(resolveLink('a.md', '../../../etc/passwd.md')).toBe(undefined)
  expect(resolveLink('d/a.md', 'b/../../x.md')).toBe('x.md') // lands on the root: allowed
  expect(resolveLink('d/a.md', 'b/../../../x.md')).toBe(undefined)
  expect(resolveLink('a.md', '%2e%2e/x.md')).toBe(undefined)
  expect(resolveLink('a.md', '%2E%2E%2Fx.md')).toBe(undefined)
  expect(resolveLink('d/a.md', 'b/../c.md')).toBe('d/c.md')
})

test('bad escapes and control characters are undefined', () => {
  expect(resolveLink('a.md', '%zz.md')).toBe(undefined)
  expect(resolveLink('a.md', 'x%00.md')).toBe(undefined)
})

test('relativeMdLinks lists unique relative md hrefs as written', () => {
  const text = [
    'See [a](./a.md) and [b](b.md#top), again [a](./a.md).',
    'Ext [x](https://x.com/y.md), img ![i](p.png), [t](t.txt), [s](#s).',
    'Titled [c](c.markdown "Title") and <d.md> plus [e](<e f.md>).',
  ].join('\n')
  expect(relativeMdLinks(text)).toEqual(['./a.md', 'b.md#top', 'c.markdown'])
})

test('relativeMdLinks caps at 256', () => {
  const text = Array.from({ length: 400 }, (_, i) => `[l](f${i}.md)`).join(' ')
  expect(relativeMdLinks(text).length).toBe(256)
})
