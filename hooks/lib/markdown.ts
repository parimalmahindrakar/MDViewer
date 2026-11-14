import type { Section, TocItem } from '../../types'
import { sanitize } from './format'

export const BODY_LIMIT = 90_000
const TOC_MAX = 50
const TOC_MIN_HEADINGS = 3

export type BuiltDoc = {
  sections: Section[]
  toc: TocItem[]
  totalChars: number
  truncated: boolean
}

const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/
const HEADING = /^ {0,3}(#{1,3})[ \t]+(.*?)[ \t]*\r?$/

export function cutBody(text: string): { body: string; truncated: boolean } {
  if (text.length <= BODY_LIMIT) return { body: text, truncated: false }
  const nl = text.lastIndexOf('\n', BODY_LIMIT)
  const end = nl > 0 ? nl : BODY_LIMIT
  return { body: text.slice(0, end), truncated: true }
}

function headingTitle(raw: string): string {
  return sanitize(raw.replace(/[ \t]+#+[ \t]*$/, '').replace(/^#+$/, '')).trim()
}

export function buildDoc(text: string): BuiltDoc {
  const { body, truncated } = cutBody(text)
  const starts: { at: number; level?: 1 | 2 | 3; title?: string }[] = []
  let fence: { ch: string; len: number } | null = null
  let pos = 0
  while (pos < body.length) {
    const nl = body.indexOf('\n', pos)
    const end = nl < 0 ? body.length : nl
    const line = body.slice(pos, end)
    const f = FENCE.exec(line.replace(/\r$/, ''))
    if (fence) {
      if (f && f[1]![0] === fence.ch && f[1]!.length >= fence.len && f[2]!.trim() === '') {
        fence = null
      }
    } else if (f) {
      fence = { ch: f[1]![0]!, len: f[1]!.length }
    } else {
      const h = HEADING.exec(line)
      if (h) {
        const title = headingTitle(h[2] ?? '')
        if (title) starts.push({ at: pos, level: h[1]!.length as 1 | 2 | 3, title })
      }
    }
    pos = nl < 0 ? body.length : nl + 1
  }

  const cuts = starts.map(s => s.at)
  if (cuts[0] !== 0 && body.length > 0) cuts.unshift(0)
  const sections: Section[] = cuts.map((at, i) => ({
    key: `sec-${i}`,
    text: body.slice(at, cuts[i + 1] ?? body.length),
  }))

  const offset = cuts[0] === 0 && starts[0]?.at !== 0 ? 1 : 0
  const toc: TocItem[] =
    starts.length >= TOC_MIN_HEADINGS
      ? starts.slice(0, TOC_MAX).map((s, i) => ({
          key: `sec-${i + offset}`,
          level: s.level!,
          title: s.title!,
        }))
      : []
  return { sections, toc, totalChars: text.length, truncated }
}
