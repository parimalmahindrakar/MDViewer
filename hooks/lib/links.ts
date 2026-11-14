const SCHEME = /^[a-z][a-z0-9+.-]*:/i
const MD = /\.(md|markdown)$/i
const MAX_LINKS = 256

// Resolve a link written in the file `from` (root-relative) to a root-relative
// markdown path, or undefined when it is not a local markdown file inside the
// root. Never touches the file system.
export function resolveLink(from: string, href: string): string | undefined {
  let target = href.trim()
  const cut = target.search(/[#?]/)
  if (cut >= 0) target = target.slice(0, cut)
  if (!target || SCHEME.test(target)) return undefined
  if (target.startsWith('/') || target.startsWith('\\')) return undefined
  let decoded: string
  try {
    decoded = decodeURIComponent(target)
  } catch {
    return undefined
  }
  if (/[\u0000-\u001f\u007f\\]/.test(decoded)) return undefined
  if (SCHEME.test(decoded) || decoded.startsWith('/')) return undefined
  if (!MD.test(decoded)) return undefined

  const stack = from.split('/').slice(0, -1)
  for (const part of decoded.split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') {
      if (stack.length === 0) return undefined
      stack.pop()
    } else {
      stack.push(part)
    }
  }
  const out = stack.join('/')
  return MD.test(out) ? out : undefined
}

// Relative markdown hrefs in `text`, as written, for Markdown `pressableLinks`.
export function relativeMdLinks(text: string): string[] {
  const found = new Set<string>()
  const re = /\]\(([^)\s<>]+)(?:\s+"[^"]*")?\)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) && found.size < MAX_LINKS) {
    const href = m[1]!
    const bare = href.split(/[#?]/)[0] ?? ''
    if (!bare || SCHEME.test(bare) || bare.startsWith('/')) continue
    if (MD.test(bare)) found.add(href)
  }
  return [...found]
}
