#!/usr/bin/env node
// md-viewer local server. Read-only, bound to 127.0.0.1, no dependencies.
// usage: node server.mjs <root> [preferredPort]
// Prints one line when ready:  READY http://127.0.0.1:<port>/
import http from 'node:http'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = await fs.realpath(path.resolve(process.argv[2] || process.cwd()))
const preferred = Number(process.argv[3]) || 0
const webDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web')

const MAX_DEPTH = 6
const MAX_FILES = 2000
const MAX_DIRS = 5000
const MAX_BYTES = 10 * 1024 * 1024
const IGNORED = new Set([
  'node_modules', '.git', '.hg', '.svn', 'dist', 'build', 'out', '.next',
  '.cache', 'target', 'vendor', 'venv', '.venv', '__pycache__',
])
const MD = /\.(md|markdown)$/i
const IMAGE_TYPES = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml',
}
const STATIC_TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
}

function ignoredDir(name, rel) {
  if (IGNORED.has(name)) return true
  if (rel === '.claude/worktrees') return true
  return name.startsWith('.') && name !== '.claude'
}

// Breadth-first scan; symlinks are not followed; unreadable dirs are skipped.
async function scan() {
  const out = []
  let capped = false
  let visited = 0
  let wave = [{ dir: '', depth: 0 }]
  while (wave.length && !capped) {
    const next = []
    for (const { dir, depth } of wave) {
      if (++visited > MAX_DIRS) { capped = true; break }
      let entries
      try {
        entries = await fs.readdir(path.join(root, dir), { withFileTypes: true })
      } catch { continue }
      for (const e of entries) {
        if (e.isSymbolicLink()) continue
        const rel = dir ? `${dir}/${e.name}` : e.name
        if (e.isDirectory()) {
          if (depth < MAX_DEPTH && !ignoredDir(e.name, rel)) next.push({ dir: rel, depth: depth + 1 })
        } else if (e.isFile() && MD.test(e.name)) {
          if (out.length >= MAX_FILES) { capped = true; break }
          try {
            const st = await fs.stat(path.join(root, rel))
            out.push({ path: rel, size: st.size, mtimeMs: st.mtimeMs })
          } catch { /* vanished */ }
        }
      }
      if (capped) break
    }
    wave = next
  }
  out.sort((a, b) => b.mtimeMs - a.mtimeMs || (a.path < b.path ? -1 : 1))
  return { root, files: out, capped }
}


// ---- content cache, search and backlinks ---------------------------------
const MAX_INDEX_BYTES = 1024 * 1024        // files above this are not searched
const MAX_CACHE_BYTES = 64 * 1024 * 1024
const cache = new Map()                    // path -> { mtimeMs, text, lower }
let cacheBytes = 0
let scanCache = { at: 0, value: null }

async function cachedScan() {
  if (scanCache.value && Date.now() - scanCache.at < 2000) return scanCache.value
  const value = await scan()
  scanCache = { at: Date.now(), value }
  return value
}

async function contentOf(file) {
  if (file.size > MAX_INDEX_BYTES) return undefined
  const hit = cache.get(file.path)
  if (hit && hit.mtimeMs === file.mtimeMs) return hit
  let buf
  try { buf = await fs.readFile(path.join(root, file.path)) } catch { return undefined }
  if (buf.subarray(0, 8192).includes(0)) return undefined
  const text = buf.toString('utf8')
  if (hit) cacheBytes -= hit.text.length * 2
  const entry = { mtimeMs: file.mtimeMs, text, lower: text.toLowerCase() }
  cache.set(file.path, entry)
  cacheBytes += text.length * 2
  for (const k of cache.keys()) {            // evict oldest first
    if (cacheBytes <= MAX_CACHE_BYTES) break
    const old = cache.get(k); cache.delete(k); cacheBytes -= old.text.length * 2
  }
  return entry
}

function snippetAt(text, index, len) {
  const lineStart = text.lastIndexOf('\n', index - 1) + 1
  let lineEnd = text.indexOf('\n', index); if (lineEnd < 0) lineEnd = text.length
  const line = text.slice(lineStart, lineEnd)
  const col = index - lineStart
  const from = Math.max(0, col - 60)
  const to = Math.min(line.length, col + len + 100)
  return {
    line: text.slice(0, lineStart).split('\n').length,
    text: (from > 0 ? '…' : '') + line.slice(from, to) + (to < line.length ? '…' : ''),
    start: col - from + (from > 0 ? 1 : 0),
    length: len,
  }
}

async function search(q) {
  const needle = q.toLowerCase()
  const { files } = await cachedScan()
  const results = []
  for (const f of files) {
    const c = await contentOf(f)
    if (!c) continue
    let i = c.lower.indexOf(needle)
    if (i < 0) continue
    const snippets = []
    let count = 0
    while (i >= 0) {
      count++
      if (snippets.length < 3) snippets.push(snippetAt(c.text, i, needle.length))
      i = c.lower.indexOf(needle, i + needle.length)
      if (count >= 500) break
    }
    results.push({ path: f.path, count, snippets, mtimeMs: f.mtimeMs })
    if (results.length >= 60) break
  }
  results.sort((a, b) => b.count - a.count || b.mtimeMs - a.mtimeMs)
  return results
}

function resolveRel(from, href) {
  const stack = from.split('/').slice(0, -1)
  let decoded
  try { decoded = decodeURIComponent(href) } catch { return undefined }
  for (const part of decoded.split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') { if (!stack.length) return undefined; stack.pop() } else stack.push(part)
  }
  return stack.join('/')
}

async function backlinks(target) {
  const base = path.posix.basename(target).replace(MD, '').toLowerCase()
  const noExt = target.replace(MD, '').toLowerCase()
  const wiki = /\[\[\s*([^\]|#]+?)\s*(?:[#|][^\]]*)?\]\]/g
  const rel = /\]\(([^)\s<>]+\.(?:md|markdown))(?:#[^)\s]*)?(?:\s+"[^"]*")?\)/gi
  const out = []
  const { files } = await cachedScan()
  for (const f of files) {
    if (f.path === target) continue
    const c = await contentOf(f)
    if (!c) continue
    const hits = []
    let m
    wiki.lastIndex = 0
    while ((m = wiki.exec(c.text)) && hits.length < 3) {
      const name = m[1].toLowerCase().replace(MD, '')
      if (name === base || name === noExt) hits.push(snippetAt(c.text, m.index, m[0].length))
    }
    rel.lastIndex = 0
    while ((m = rel.exec(c.text)) && hits.length < 3) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(m[1])) continue
      if (resolveRel(f.path, m[1]) === target) hits.push(snippetAt(c.text, m.index, m[0].length))
    }
    if (hits.length) out.push({ path: f.path, snippets: hits, mtimeMs: f.mtimeMs })
    if (out.length >= 50) break
  }
  return out
}

// Resolve a request path inside the root; undefined if it escapes or is a link out.
async function safe(rel) {
  if (typeof rel !== 'string' || rel === '' || rel.includes('\0') || rel.includes('\\')) return undefined
  if (rel.startsWith('/') || /^[a-z]:/i.test(rel)) return undefined
  const full = path.resolve(root, rel)
  if (full !== root && !full.startsWith(root + path.sep)) return undefined
  try {
    const real = await fs.realpath(full)
    if (real !== root && !real.startsWith(root + path.sep)) return undefined
    return real
  } catch { return undefined }
}

function send(res, code, body, type = 'text/plain; charset=utf-8', extra = {}) {
  res.writeHead(code, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy':
      "default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'",
    ...extra,
  })
  res.end(body)
}

let boundPort = 0
const server = http.createServer(async (req, res) => {
  try {
    // DNS-rebinding guard: only our own host names.
    const host = String(req.headers.host || '')
    if (host !== `127.0.0.1:${boundPort}` && host !== `localhost:${boundPort}`) {
      return send(res, 403, 'Forbidden host')
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Read-only')
    const url = new URL(req.url, `http://${host}`)

    if (url.pathname === '/api/files') {
      return send(res, 200, JSON.stringify(await scan()), 'application/json; charset=utf-8')
    }
    if (url.pathname === '/api/search') {
      const q = (url.searchParams.get('q') || '').trim().slice(0, 200)
      if (q.length < 2) return send(res, 200, JSON.stringify({ q, results: [] }), 'application/json; charset=utf-8')
      return send(res, 200, JSON.stringify({ q, results: await search(q) }), 'application/json; charset=utf-8')
    }
    if (url.pathname === '/api/backlinks') {
      const real = await safe(url.searchParams.get('path'))
      const target = url.searchParams.get('path')
      if (!real || !MD.test(real) || !target) return send(res, 404, 'Not found')
      return send(res, 200, JSON.stringify({ path: target, results: await backlinks(target) }), 'application/json; charset=utf-8')
    }
    if (url.pathname === '/api/file') {
      const real = await safe(url.searchParams.get('path'))
      if (!real || !MD.test(real)) return send(res, 404, 'Not found')
      const st = await fs.stat(real)
      if (!st.isFile()) return send(res, 404, 'Not found')
      if (st.size > MAX_BYTES) {
        return send(res, 413, JSON.stringify({ error: 'File too large', size: st.size }), 'application/json; charset=utf-8')
      }
      const buf = await fs.readFile(real)
      if (buf.subarray(0, 8192).includes(0)) {
        return send(res, 415, JSON.stringify({ error: 'Binary file' }), 'application/json; charset=utf-8')
      }
      return send(res, 200, JSON.stringify({ path: url.searchParams.get('path'), size: st.size, mtimeMs: st.mtimeMs, text: buf.toString('utf8') }), 'application/json; charset=utf-8')
    }
    if (url.pathname === '/raw') {
      const real = await safe(url.searchParams.get('path'))
      const type = real && IMAGE_TYPES[path.extname(real).toLowerCase()]
      if (!real || !type) return send(res, 404, 'Not found')
      const extra = type === 'image/svg+xml' ? { 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" } : {}
      return send(res, 200, await fs.readFile(real), type, extra)
    }

    // Static files from web/ (exact allow-list by path, no traversal).
    const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
    if (!/^[a-zA-Z0-9_./-]+$/.test(name) || name.includes('..')) return send(res, 404, 'Not found')
    const type = STATIC_TYPES[path.extname(name)]
    if (!type) return send(res, 404, 'Not found')
    try {
      return send(res, 200, await fs.readFile(path.join(webDir, name)), type)
    } catch { return send(res, 404, 'Not found') }
  } catch (err) {
    send(res, 500, 'Server error')
  }
})

function listen(port) {
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => { server.off('error', reject); resolve() })
  })
}
try { await listen(preferred) } catch (e) {
  if (e && e.code === 'EADDRINUSE' && preferred) await listen(0)
  else throw e
}
boundPort = server.address().port
console.log(`READY http://127.0.0.1:${boundPort}/`)

// Die with the parent (Claude Code) instead of lingering.
const parent = process.ppid
setInterval(() => { if (process.ppid !== parent) process.exit(0) }, 5000)
