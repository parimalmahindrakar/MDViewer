'use strict'
// md-viewer web UI. Renders with vendored marked, sanitised with DOMPurify.
const $ = id => document.getElementById(id)
const el = { filter: $('filter'), refresh: $('refresh'), count: $('count'), list: $('list'),
  head: $('doc-head'), path: $('doc-path'), meta: $('doc-meta'), msg: $('message'),
  doc: $('doc'), tocWrap: $('toc-wrap'), toc: $('toc'), main: $('main') }

let files = []
let capped = false
let current = ''
let currentMtime = 0
let filterText = ''
const collapsed = new Set()

const store = {
  get(k) { try { return localStorage.getItem(k) } catch { return null } },
  set(k, v) { try { localStorage.setItem(k, v) } catch { /* private mode */ } },
}

function age(ms) {
  const s = Math.max(0, Math.floor((Date.now() - ms) / 1000))
  if (s < 60) return 'now'
  const m = Math.floor(s / 60); if (m < 60) return m + 'm ago'
  const h = Math.floor(m / 60); if (h < 24) return h + 'h ago'
  return Math.floor(h / 24) + 'd ago'
}
function size(b) { return b < 1024 ? b + ' B' : b < 1048576 ? (b / 1024).toFixed(1) + ' KB' : (b / 1048576).toFixed(1) + ' MB' }
const folderOf = p => { const i = p.lastIndexOf('/'); return i < 0 ? '.' : p.slice(0, i) }
const baseOf = p => p.slice(p.lastIndexOf('/') + 1)

function groups(list) {
  const map = new Map()
  for (const f of list) { const k = folderOf(f.path); (map.get(k) || map.set(k, []).get(k)).push(f) }
  return [...map].map(([folder, fs]) => ({ folder, fs, newest: fs[0].mtimeMs }))
    .sort((a, b) => b.newest - a.newest || (a.folder < b.folder ? -1 : 1))
}

function renderList() {
  const needle = filterText.trim().toLowerCase()
  const shown = needle ? files.filter(f => f.path.toLowerCase().includes(needle)) : files
  el.count.textContent = (needle ? `${shown.length} of ${files.length} files` : `${files.length} file${files.length === 1 ? '' : 's'}`) +
    (capped ? ' (first 2,000 shown)' : '')
  el.list.textContent = ''
  if (!files.length) { el.list.append(note('No Markdown files found.')); return }
  if (!shown.length) { el.list.append(note(`No files match “${filterText}”.`)); return }
  for (const g of groups(shown)) {
    const closed = collapsed.has(g.folder) && !needle
    const fb = document.createElement('button')
    fb.className = 'folder'
    fb.textContent = `${closed ? '▸' : '▾'} ${g.folder === '.' ? './' : g.folder + '/'} (${g.fs.length})`
    fb.onclick = () => { closed ? collapsed.delete(g.folder) : collapsed.add(g.folder); renderList() }
    el.list.append(fb)
    if (closed) continue
    for (const f of g.fs) {
      const b = document.createElement('button')
      b.className = 'file' + (f.path === current ? ' sel' : '')
      b.title = f.path
      const n = document.createElement('span'); n.className = 'name'; n.textContent = baseOf(f.path)
      const a = document.createElement('span'); a.className = 'age'; a.textContent = age(f.mtimeMs)
      b.append(n, a)
      b.onclick = () => open(f.path)
      el.list.append(b)
    }
  }
}
function note(t) { const d = document.createElement('div'); d.className = 'muted'; d.style.padding = '8px'; d.textContent = t; return d }

function show(message) {
  el.msg.textContent = message; el.msg.hidden = false
  el.doc.textContent = ''; el.head.hidden = true; el.tocWrap.hidden = true
}

// Resolve a relative link against the open file; undefined if it escapes the root.
function resolveRel(from, href) {
  const stack = from.split('/').slice(0, -1)
  for (const part of decodeURIComponent(href).split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') { if (!stack.length) return undefined; stack.pop() } else stack.push(part)
  }
  return stack.join('/')
}

const slugger = () => {
  const seen = new Map()
  return text => {
    let s = text.toLowerCase().trim().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s+/g, '-') || 'section'
    const n = seen.get(s) || 0; seen.set(s, n + 1)
    return n ? `${s}-${n}` : s
  }
}

function render(file, keepScroll) {
  const top = el.main.scrollTop
  marked.setOptions({ gfm: true, breaks: false })
  const html = DOMPurify.sanitize(marked.parse(file.text), { USE_PROFILES: { html: true } })
  el.doc.innerHTML = html
  el.msg.hidden = true
  el.head.hidden = false
  el.path.textContent = file.path
  el.meta.textContent = `${size(file.size)} · modified ${age(file.mtimeMs)}`

  const slug = slugger()
  const heads = [...el.doc.querySelectorAll('h1,h2,h3')]
  heads.forEach(h => { h.id = slug(h.textContent) })
  for (const h of el.doc.querySelectorAll('h4,h5,h6')) h.id = slug(h.textContent)

  for (const a of el.doc.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href')
    if (href.startsWith('#')) {
      a.onclick = ev => { ev.preventDefault(); const t = el.doc.querySelector('#' + CSS.escape(decodeURIComponent(href.slice(1)))); t && t.scrollIntoView() }
    } else if (/^[a-z][a-z0-9+.-]*:/i.test(href)) {
      a.target = '_blank'; a.rel = 'noopener noreferrer'
    } else if (/\.(md|markdown)([#?].*)?$/i.test(href)) {
      const [pathPart, frag] = href.split('#')
      let target
      try { target = resolveRel(file.path, pathPart.split('?')[0]) } catch { target = undefined }
      if (target === undefined) { a.removeAttribute('href'); continue }
      a.setAttribute('href', '#/' + encodeURI(target))
      a.onclick = ev => { ev.preventDefault(); open(target, frag) }
    }
  }
  for (const img of el.doc.querySelectorAll('img[src]')) {
    const src = img.getAttribute('src')
    if (/^(https:|data:)/i.test(src)) continue
    let target; try { target = resolveRel(file.path, src.split('?')[0]) } catch { target = undefined }
    if (target === undefined) { img.removeAttribute('src'); continue }
    img.src = '/raw?path=' + encodeURIComponent(target)
  }

  el.toc.textContent = ''
  if (heads.length >= 3) {
    for (const h of heads.slice(0, 80)) {
      const a = document.createElement('a')
      a.href = '#' + h.id; a.className = 'l' + h.tagName[1]; a.textContent = h.textContent; a.title = h.textContent
      a.onclick = ev => { ev.preventDefault(); h.scrollIntoView() }
      el.toc.append(a)
    }
    el.tocWrap.hidden = false
  } else el.tocWrap.hidden = true
  if (keepScroll) el.main.scrollTop = top
}

async function api(url) {
  const r = await fetch(url, { cache: 'no-store' })
  const body = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(body.error || `HTTP ${r.status}`)
  return body
}

async function open(path, anchor, opts = {}) {
  current = path
  store.set('md-viewer:last', path)
  if (!opts.fromHash) history.replaceState(null, '', '#/' + encodeURI(path))
  renderList()
  try {
    const file = await api('/api/file?path=' + encodeURIComponent(path))
    if (current !== path) return
    currentMtime = file.mtimeMs
    if (file.text.trim() === '') { show('This file is empty.'); el.head.hidden = false; el.path.textContent = path; return }
    render(file, opts.keepScroll)
    if (anchor) { const t = el.doc.querySelector('#' + CSS.escape(decodeURIComponent(anchor))); t && t.scrollIntoView() }
    else if (!opts.keepScroll) el.main.scrollTop = 0
  } catch (err) {
    show(`Could not open ${path}: ${err.message}`)
  }
}

async function loadFiles() {
  const data = await api('/api/files')
  const changed = JSON.stringify(data.files) !== JSON.stringify(files)
  files = data.files; capped = data.capped
  if (changed) renderList()
  return changed
}

// Live refresh: poll the list and the open file; no file watching needed.
async function poll() {
  try {
    await loadFiles()
    if (current) {
      const entry = files.find(f => f.path === current)
      if (!entry) { if (el.msg.textContent !== 'File no longer exists.') show('File no longer exists.') }
      else if (entry.mtimeMs !== currentMtime) open(current, undefined, { keepScroll: true, fromHash: true })
    }
  } catch { /* server gone: keep what is shown */ }
}

function fromHash() {
  const h = location.hash
  if (h.startsWith('#/')) { try { return decodeURI(h.slice(2)) } catch { return '' } }
  return ''
}

el.filter.oninput = () => { filterText = el.filter.value; renderList() }
el.refresh.onclick = () => loadFiles().catch(() => {})
window.onhashchange = () => { const p = fromHash(); if (p && p !== current) open(p, undefined, { fromHash: true }) }

;(async () => {
  try { await loadFiles() } catch (err) { show('Could not load files: ' + err.message); return }
  if (!files.length) { show('No Markdown files found in this folder.'); return }
  const last = store.get('md-viewer:last')
  const start = [fromHash(), last].find(p => p && files.some(f => f.path === p)) || files[0].path
  open(start, undefined, { fromHash: true })
  setInterval(poll, 3000)
})()
