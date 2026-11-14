import { expect, test } from 'claude-code/testing'
import { BODY_LIMIT, buildDoc } from './markdown'

const joined = (d: { sections: { text: string }[] }) => d.sections.map(s => s.text).join('')

// FR-23
test('sections concatenate back to the input', () => {
  const text = 'intro\n\n# A\nx\n## B\ny\n### C\nz\n'
  const d = buildDoc(text)
  expect(joined(d)).toBe(text)
  expect(d.sections.map(s => s.key)).toEqual(['sec-0', 'sec-1', 'sec-2', 'sec-3'])
  expect(d.sections[0]?.text).toBe('intro\n\n')
})

test('no preamble: first section starts at the first heading', () => {
  const d = buildDoc('# A\nx\n# B\ny')
  expect(d.sections.map(s => s.text)).toEqual(['# A\nx\n', '# B\ny'])
})

test('no headings: one section; empty text: none', () => {
  expect(buildDoc('just text\nmore').sections.length).toBe(1)
  expect(buildDoc('').sections.length).toBe(0)
})

test('#### is not a split point; neither is "#nospace"', () => {
  const d = buildDoc('# A\n#### deep\n#tag\ntext')
  expect(d.sections.length).toBe(1)
})

// FR-22
test('headings inside fences are ignored (backtick and tilde, longer closer)', () => {
  const text = '# A\n```sh\n# comment\n```\n~~~\n## also not\n~~~~\n# B\n````\n# no\n```\n# still inside\n````\n# C\n'
  const d = buildDoc(text)
  expect(d.sections.map(s => s.text.split('\n')[0])).toEqual(['# A', '# B', '# C'])
  expect(joined(d)).toBe(text)
})

test('TOC: levels, titles, keys; only with 3 or more headings', () => {
  const two = buildDoc('# A\n## B\n')
  expect(two.toc).toEqual([])
  const three = buildDoc('pre\n# Alpha #\n## Beta\n### Gamma  \n')
  expect(three.toc).toEqual([
    { key: 'sec-1', level: 1, title: 'Alpha' },
    { key: 'sec-2', level: 2, title: 'Beta' },
    { key: 'sec-3', level: 3, title: 'Gamma' },
  ])
})

test('TOC is capped at 50 entries', () => {
  const text = Array.from({ length: 80 }, (_, i) => `# H${i}\n`).join('')
  const d = buildDoc(text)
  expect(d.toc.length).toBe(50)
  expect(d.sections.length).toBe(80)
})

test('CRLF text keeps its characters and still splits', () => {
  const text = '# A\r\nx\r\n## B\r\ny\r\n### C\r\n'
  const d = buildDoc(text)
  expect(joined(d)).toBe(text)
  expect(d.toc.map(t => t.title)).toEqual(['A', 'B', 'C'])
})

// FR-18, NFR-4
test('over-limit text is cut at a line boundary; totalChars is the original', () => {
  const line = 'x'.repeat(99) + '\n'
  const text = line.repeat(1500) // 150,000 chars
  const d = buildDoc(text)
  expect(d.totalChars).toBe(150000)
  expect(d.truncated).toBe(true)
  const out = joined(d)
  expect(out.length <= BODY_LIMIT).toBe(true)
  expect(out.endsWith('x')).toBe(true)
  expect(text.startsWith(out)).toBe(true)
  expect(text[out.length]).toBe('\n')
})

test('text at the limit is not truncated; one long line is hard-cut', () => {
  expect(buildDoc('a'.repeat(BODY_LIMIT)).truncated).toBe(false)
  const d = buildDoc('a'.repeat(BODY_LIMIT + 5))
  expect(d.truncated).toBe(true)
  expect(joined(d).length).toBe(BODY_LIMIT)
})

test('control characters in titles are stripped', () => {
  const d = buildDoc('# A\u0000B\n## C\n### D\n')
  expect(d.toc[0]?.title).toBe('AB')
})
