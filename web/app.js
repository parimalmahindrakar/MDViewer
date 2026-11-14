'use strict'
/* md-viewer web UI — vanilla JS, no build step. Markdown is rendered with the
   vendored marked, sanitised with DOMPurify, code highlighted with highlight.js,
   diagrams (mermaid) loaded lazily. Everything works offline. */

// ---------------------------------------------------------------- helpers
const $ = id => document.getElementById(id)
const SVG = 'http://www.w3.org/2000/svg'
const ICONS = {
  file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z M14 3v5h5 M9 13h6 M9 17h6',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  chev: 'm9 6 6 6-6 6',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z m10 17-4.3-4.3',
  star: 'm12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z',
  back: 'm15 18-6-6 6-6', fwd: 'm9 18 6-6-6-6',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  type: 'M4 7V5h16v2M9 19h6M12 5v14',
  x: 'M6 6l12 12M18 6 6 18',
  copy: 'M9 9h11v11H9z M5 15V5a1 1 0 0 1 1-1h10',
  code: 'm8 8-4 4 4 4m8-8 4 4-4 4m-5-10-2 12',
  check: 'm5 12 5 5L20 7',
  sidebar: 'M3 5h18v14H3z M9 5v14',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1 M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  up: 'm6 15 6-6 6 6',
  keyboard: 'M3 6h18v12H3z M7 10h.01M11 10h.01M15 10h.01M7 14h10',
  refresh: 'M20 11a8 8 0 1 0-2 5.3 M20 5v6h-6',
  expand: 'm7 8 5-4 5 4 M7 16l5 4 5-4',
  fold: 'm7 4 5 4 5-4 M7 20l5-4 5 4',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 11v5 M12 8h.01',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 7v5l3 2',
  bolt: 'M13 2 4 14h7l-1 8 9-12h-7z',
}
function icon(name, extra = '') {
  const s = document.createElementNS(SVG, 'svg')
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i ' + extra)
  const p = document.createElementNS(SVG, 'path'); p.setAttribute('d', ICONS[name] || ICONS.file)
  s.append(p); return s
}
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue
    if (k === 'class') e.className = v
    else if (k === 'text') e.textContent = v
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v)
    else e.setAttribute(k, v === true ? '' : v)
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) e.append(kid)
  return e
}
const put = (el, ...kids) => { el.textContent = ''; el.append(...kids.flat().filter(Boolean)); return el }
const store = {
  get(k, d) { try { const v = localStorage.getItem('mdv:' + k); return v == null ? d : JSON.parse(v) } catch { return d } },
  set(k, v) { try { localStorage.setItem('mdv:' + k, JSON.stringify(v)) } catch { /* private mode */ } },
}
const ext = /\.(md|markdown)$/i
const baseOf = p => p.slice(p.lastIndexOf('/') + 1)
const nameOf = p => baseOf(p).replace(ext, '')
const dirOf = p => { const i = p.lastIndexOf('/'); return i < 0 ? '' : p.slice(0, i) }
function age(ms) {
  const s = Math.max(0, Math.floor((Date.now() - ms) / 1000))
  if (s < 60) return 'now'
  const m = Math.floor(s / 60); if (m < 60) return m + 'm'
  const hh = Math.floor(m / 60); if (hh < 24) return hh + 'h'
  const d = Math.floor(hh / 24); return d < 30 ? d + 'd' : Math.floor(d / 30) + 'mo'
}
const sizeOf = b => b < 1024 ? b + ' B' : b < 1048576 ? (b / 1024).toFixed(1) + ' KB' : (b / 1048576).toFixed(1) + ' MB'
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms) } }
function toast(text, kind = '', ms = 2600) {
  const t = h('div', { class: 'toast ' + kind }, text)
  $('toasts').append(t)
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300) }, ms)
}
async function copyText(text, msg = 'Copied') {
  try { await navigator.clipboard.writeText(text); toast(msg, 'ok') }
  catch {
    const ta = h('textarea', { style: 'position:fixed;opacity:0' }); ta.value = text; document.body.append(ta); ta.select()
    try { document.execCommand('copy'); toast(msg, 'ok') } catch { toast('Could not copy', 'err') }
    ta.remove()
  }
}
async function api(url) {
  const r = await fetch(url, { cache: 'no-store' })
  const body = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(body.error || `HTTP ${r.status}`)
  return body
}

// ---------------------------------------------------------------- state
const S = {
  files: [], capped: false, root: '',
  current: '', tabs: store.get('tabs', []), hist: [], hi: -1,
  pinned: store.get('pinned', []), closed: new Set(store.get('closed', [])),
  changed: {}, loaded: false, source: false, term: '', docToken: 0, lastFile: null,
  wiki: new Map(), wikiPath: new Map(),
}
const PREFS = {
  theme: store.get('theme', matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'),
  sideW: store.get('sideW', 300), sideOpen: store.get('sideOpen', true), outline: store.get('outline', true),
  size: store.get('size', 16), width: store.get('width', 860), font: store.get('font', 'sans'),
}

// ---------------------------------------------------------------- chrome / prefs
function applyPrefs() {
  const r = document.documentElement
  r.dataset.theme = PREFS.theme
  $('hljs-css').href = `/vendor/hljs-${PREFS.theme}.css`
  r.style.setProperty('--sidebar-w', PREFS.sideW + 'px')
  r.style.setProperty('--prose-size', PREFS.size + 'px')
  r.style.setProperty('--prose-width', PREFS.width + 'px')
  r.style.setProperty('--font-reading', PREFS.font === 'serif' ? 'Georgia, "Times New Roman", serif' : PREFS.font === 'mono' ? 'var(--font-mono)' : 'var(--font-ui)')
  $('app').classList.toggle('no-sidebar', !PREFS.sideOpen)
  $('app').classList.toggle('no-outline', !PREFS.outline)
  $('btn-show').hidden = PREFS.sideOpen
  $('btn-outline').classList.toggle('on', PREFS.outline)
  $('btn-source').classList.toggle('on', S.source)
  put($('btn-theme'), icon(PREFS.theme === 'dark' ? 'sun' : 'moon'))
  for (const k of ['theme', 'sideW', 'sideOpen', 'outline', 'size', 'width', 'font']) store.set(k, PREFS[k])
}
function setPref(k, v) { PREFS[k] = v; applyPrefs() }
function toggleTheme() { setPref('theme', PREFS.theme === 'dark' ? 'light' : 'dark'); if (S.lastFile && !S.source) renderDoc(S.lastFile, true) }
function toggleSidebar() {
  if (matchMedia('(max-width: 760px)').matches) $('app').classList.toggle('mobile-side')
  else setPref('sideOpen', !PREFS.sideOpen)
}

function initChrome() {
  put($('logo'), icon('file')); put($('search-ico'), icon('search'))
  put($('btn-collapse'), icon('sidebar')); put($('btn-show'), icon('sidebar'))
  put($('search-clear'), icon('x')); put($('btn-refresh'), icon('refresh'))
  put($('btn-expand'), icon('expand')); put($('btn-fold'), icon('fold'))
  put($('btn-back'), icon('back')); put($('btn-fwd'), icon('fwd'))
  put($('btn-pin'), icon('star')); put($('btn-copy'), icon('copy')); put($('btn-source'), icon('code'))
  put($('btn-outline'), icon('list')); put($('btn-aa'), icon('type')); put($('btn-help'), icon('keyboard'))
  put($('to-top'), icon('up'))
  $('btn-collapse').onclick = toggleSidebar; $('btn-show').onclick = toggleSidebar
  $('btn-theme').onclick = toggleTheme
  $('btn-outline').onclick = () => setPref('outline', !PREFS.outline)
  $('btn-help').onclick = showShortcuts
  $('btn-aa').onclick = ev => { ev.stopPropagation(); togglePopover() }
  $('btn-back').onclick = () => go(-1); $('btn-fwd').onclick = () => go(1)
  $('btn-pin').onclick = () => S.current && togglePin(S.current)
  $('btn-copy').onclick = () => S.current && copyText(S.current, 'Path copied')
  $('btn-source').onclick = toggleSource
  $('btn-refresh').onclick = async () => { await loadFiles(); toast('Rescanned ' + S.files.length + ' files', 'ok') }
  $('btn-expand').onclick = () => { S.closed.clear(); saveClosed(); renderSide() }
  $('btn-fold').onclick = () => { for (const f of S.files) { let d = dirOf(f.path); while (d) { S.closed.add(d); d = dirOf(d) } } saveClosed(); renderSide() }
  $('to-top').onclick = () => $('scroller').scrollTo({ top: 0 })
  $('scroller').addEventListener('scroll', onScroll, { passive: true })
  // sidebar resize
  const rz = $('resizer')
  rz.addEventListener('pointerdown', ev => {
    rz.setPointerCapture(ev.pointerId); rz.classList.add('drag')
    const move = e => { PREFS.sideW = Math.max(220, Math.min(560, e.clientX)); document.documentElement.style.setProperty('--sidebar-w', PREFS.sideW + 'px') }
    const up = () => { rz.classList.remove('drag'); rz.removeEventListener('pointermove', move); rz.removeEventListener('pointerup', up); store.set('sideW', PREFS.sideW) }
    rz.addEventListener('pointermove', move); rz.addEventListener('pointerup', up)
  })
  rz.addEventListener('dblclick', () => setPref('sideW', 300))
  // search
  const search = $('search')
  search.addEventListener('input', debounce(() => runSearch(search.value), 180))
  search.addEventListener('input', () => { $('search-clear').hidden = !search.value; $('search-kbd').hidden = !!search.value })
  search.addEventListener('keydown', ev => {
    if (ev.key === 'Escape') { clearSearch(); search.blur() }
    if (ev.key === 'Enter') { const first = $('results').querySelector('.row.file'); first && first.click() }
  })
  $('search-clear').onclick = () => { clearSearch(); search.focus() }
  document.addEventListener('click', ev => { if (!ev.target.closest('#popover, #btn-aa')) closePopover() })
  window.addEventListener('hashchange', () => { const [p, a] = fromHash(); if (p && p !== S.current) openFile(p, { anchor: a, fromHash: true }) })
}

// ---------------------------------------------------------------- files / tree
function indexWiki() {
  S.wiki = new Map(); S.wikiPath = new Map()
  for (const f of S.files) {
    const n = nameOf(f.path).toLowerCase()
    if (!S.wiki.has(n) || f.path.length < S.wiki.get(n).length) S.wiki.set(n, f.path)
    S.wikiPath.set(f.path.replace(ext, '').toLowerCase(), f.path)
  }
}
function resolveWiki(target) {
  const t = target.split('#')[0].trim().toLowerCase().replace(ext, '')
  return t.includes('/') ? S.wikiPath.get(t) : S.wiki.get(t)
}
function saveClosed() { store.set('closed', [...S.closed]) }
function buildTree(files) {
  const root = { name: '', path: '', dirs: new Map(), files: [] }
  for (const f of files) {
    const parts = f.path.split('/'); let node = root
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts.slice(0, i + 1).join('/')
      if (!node.dirs.has(parts[i])) node.dirs.set(parts[i], { name: parts[i], path: p, dirs: new Map(), files: [] })
      node = node.dirs.get(parts[i])
    }
    node.files.push(f)
  }
  return root
}
const countFiles = n => n.files.length + [...n.dirs.values()].reduce((a, d) => a + countFiles(d), 0)

function fileRow(f, { showAge = true, folderHint = false } = {}) {
  const recent = S.changed[f.path] && Date.now() - S.changed[f.path] < 12000
  const pinned = S.pinned.includes(f.path)
  const row = h('div', { class: 'row file' + (f.path === S.current ? ' sel' : ''), role: 'button', tabindex: '0', title: f.path },
    icon('file', 'ico'),
    h('span', { class: 'lbl', text: nameOf(f.path) + (folderHint && dirOf(f.path) ? '' : '') }),
    recent ? h('span', { class: 'dot', title: 'Updated just now' }) : null,
    showAge ? h('span', { class: 'age', text: age(f.mtimeMs) }) : null,
    h('span', { class: 'star' + (pinned ? ' on' : ''), title: pinned ? 'Unpin' : 'Pin', onclick: ev => { ev.stopPropagation(); togglePin(f.path) } }, icon('star', pinned ? 'fill' : '')),
  )
  row.addEventListener('click', () => openFile(f.path))
  row.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openFile(f.path) } })
  return row
}
function renderNode(node, depth) {
  const out = []
  const dirs = [...node.dirs.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
  for (const d of dirs) {
    const open = !S.closed.has(d.path)
    const row = h('div', { class: 'row folder' + (open ? ' open' : ''), role: 'button', tabindex: '0' },
      icon('chev', 'chev'), icon('folder', 'ico'), h('span', { class: 'lbl', text: d.name }), h('span', { class: 'count', text: countFiles(d) }))
    const toggle = () => { open ? S.closed.add(d.path) : S.closed.delete(d.path); saveClosed(); renderSide() }
    row.addEventListener('click', toggle)
    row.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggle() } })
    out.push(row)
    if (open) out.push(h('div', { class: 'children' }, renderNode(d, depth + 1)))
  }
  const files = [...node.files].sort((a, b) => nameOf(a.path).localeCompare(nameOf(b.path), undefined, { numeric: true }))
  for (const f of files) out.push(fileRow(f, { showAge: true }))
  return out
}
function renderSide() {
  $('root-name').textContent = S.root ? S.root.split('/').filter(Boolean).pop() : ''
  $('count').textContent = S.files.length + (S.files.length === 1 ? ' file' : ' files') + (S.capped ? ' (capped)' : '')
  const byPath = new Map(S.files.map(f => [f.path, f]))
  const pins = S.pinned.map(p => byPath.get(p)).filter(Boolean)
  $('sec-pinned').hidden = !pins.length
  put($('pinned'), pins.map(f => fileRow(f)))
  const recent = S.files.slice(0, 6)
  $('sec-recent').hidden = S.files.length < 8
  put($('recent'), recent.map(f => fileRow(f)))
  if (!S.files.length) put($('tree'), h('div', { class: 'empty', text: S.loaded ? 'No Markdown files found in this folder.' : 'Scanning…' }))
  else put($('tree'), renderNode(buildTree(S.files), 0))
}
function togglePin(path) {
  const i = S.pinned.indexOf(path)
  if (i >= 0) S.pinned.splice(i, 1); else S.pinned.push(path)
  store.set('pinned', S.pinned); renderSide(); updateTopbar()
  toast(i >= 0 ? 'Unpinned ' + nameOf(path) : 'Pinned ' + nameOf(path), 'ok')
}

async function loadFiles() {
  const data = await api('/api/files')
  const first = !S.loaded
  S.root = data.root; S.capped = data.capped
  const prev = new Map(S.files.map(f => [f.path, f.mtimeMs]))
  const changedNow = []
  for (const f of data.files) if (!first && (!prev.has(f.path) || prev.get(f.path) !== f.mtimeMs)) { S.changed[f.path] = Date.now(); changedNow.push(f.path) }
  const same = JSON.stringify(data.files) === JSON.stringify(S.files)
  S.files = data.files; S.loaded = true
  if (!same) { indexWiki(); renderSide() }
  return changedNow
}
async function poll() {
  try {
    const changedNow = await loadFiles()
    if (changedNow.length) {
      setTimeout(renderSide, 12500)
      const others = changedNow.filter(p => p !== S.current)
      if (others.length) toast(others.length === 1 ? 'Updated: ' + nameOf(others[0]) : others.length + ' files updated', '')
    }
    if (S.current) {
      const e = S.files.find(f => f.path === S.current)
      if (!e) { if (!$('message').textContent.includes('no longer exists')) showMessage('File no longer exists', S.current) }
      else if (S.lastFile && e.mtimeMs !== S.lastFile.mtimeMs) { await openFile(S.current, { keepScroll: true, reload: true }); toast('Reloaded ' + nameOf(S.current), 'ok') }
    }
  } catch { /* server unreachable: keep what is shown */ }
}

// ---------------------------------------------------------------- search (sidebar)
function rank(path, q) {
  const n = nameOf(path).toLowerCase(), p = path.toLowerCase()
  if (n === q) return 0
  if (n.startsWith(q)) return 1
  if (n.includes(q)) return 2
  if (p.includes(q)) return 3
  let i = 0; for (const c of p) if (c === q[i]) i++
  return i === q.length ? 4 : -1
}
function ranked(q, limit) {
  const needle = q.trim().toLowerCase()
  return S.files.map(f => ({ f, r: rank(f.path, needle) })).filter(x => x.r >= 0)
    .sort((a, b) => a.r - b.r || b.f.mtimeMs - a.f.mtimeMs).slice(0, limit).map(x => x.f)
}
let searchToken = 0
async function runSearch(q) {
  q = q.trim()
  const my = ++searchToken
  if (!q) { $('results').hidden = true; $('tree-area').hidden = false; S.term = ''; clearHighlights(); return }
  $('results').hidden = false; $('tree-area').hidden = true
  const names = ranked(q, 15)
  put($('results'), h('h4', { text: 'Files' }), names.length ? names.map(f => fileRow(f)) : h('div', { class: 'empty', text: 'No file names match.' }), h('h4', { text: 'In text' }), h('div', { class: 'empty', text: q.length < 2 ? 'Type at least 2 characters.' : 'Searching…' }))
  if (q.length < 2) return
  try {
    const { results } = await api('/api/search?q=' + encodeURIComponent(q))
    if (my !== searchToken) return
    const box = results.length ? results.map(r => h('div', { class: 'hit' },
      h('div', { class: 'row file' + (r.path === S.current ? ' sel' : ''), role: 'button', tabindex: '0', title: r.path, onclick: () => openFile(r.path, { term: q }) },
        icon('file', 'ico'), h('span', { class: 'lbl', text: nameOf(r.path) }), h('span', { class: 'age', text: r.count + '×' })),
      r.snippets.map(sn => h('div', { class: 'snip', onclick: () => openFile(r.path, { term: q }) },
        h('span', { class: 'ln', text: sn.line }), sn.text.slice(0, sn.start), h('mark', { text: sn.text.slice(sn.start, sn.start + sn.length) }), sn.text.slice(sn.start + sn.length))))) : h('div', { class: 'empty', text: 'No matches in file contents.' })
    const res = $('results'); res.lastChild.replaceWith(...[].concat(box))
  } catch (err) { if (my === searchToken) toast('Search failed: ' + err.message, 'err') }
}
function clearSearch() { $('search').value = ''; $('search-clear').hidden = true; $('search-kbd').hidden = false; runSearch(''); }

// ---------------------------------------------------------------- navigation / tabs
function fromHash() {
  const raw = location.hash
  if (!raw.startsWith('#/')) return ['', '']
  try { const [p, a] = decodeURI(raw.slice(2)).split('::'); return [p, a || ''] } catch { return ['', ''] }
}
function setHash(p, a) { history.replaceState(null, '', '#/' + encodeURI(p) + (a ? '::' + a : '')) }
function go(dir) {
  const i = S.hi + dir
  if (i < 0 || i >= S.hist.length) return
  S.hi = i; openFile(S.hist[i], { noHistory: true })
}
function updateTopbar() {
  $('btn-back').disabled = S.hi <= 0; $('btn-fwd').disabled = S.hi >= S.hist.length - 1
  const pinned = S.pinned.includes(S.current)
  put($('btn-pin'), icon('star', pinned ? 'fill' : '')); $('btn-pin').classList.toggle('on', pinned)
  $('btn-pin').disabled = $('btn-copy').disabled = $('btn-source').disabled = !S.current
  const parts = S.current ? S.current.split('/') : []
  put($('crumbs'), parts.flatMap((seg, i) => [i ? h('span', { class: 'sep', text: '/' }) : null, h('span', { class: 'seg', text: i === parts.length - 1 ? seg.replace(ext, '') : seg })]))
}
function renderTabs() {
  put($('tabs'), S.tabs.map(p => h('div', {
    class: 'tab' + (p === S.current ? ' active' : ''), role: 'tab', title: p,
    onclick: () => openFile(p), onauxclick: ev => { if (ev.button === 1) closeTab(p) },
  }, h('span', { class: 't', text: nameOf(p) }), h('span', { class: 'x', title: 'Close', onclick: ev => { ev.stopPropagation(); closeTab(p) } }, icon('x')))))
  store.set('tabs', S.tabs)
}
function closeTab(p) {
  const i = S.tabs.indexOf(p); if (i < 0) return
  S.tabs.splice(i, 1)
  if (p === S.current) { const next = S.tabs[i] || S.tabs[i - 1]; if (next) openFile(next); else { S.current = ''; S.lastFile = null; showMessage('No file open', 'Pick one from the sidebar, or press Ctrl+K.'); renderTabs(); renderSide(); updateTopbar(); setHash('', '') } }
  else renderTabs()
}
function revealInTree(path) { let d = dirOf(path); let ch = false; while (d) { if (S.closed.delete(d)) ch = true; d = dirOf(d) } if (ch) saveClosed() }

// ---------------------------------------------------------------- open + render
function showMessage(title, sub = '') {
  $('doc').textContent = ''; $('doc-head').hidden = true; $('source').hidden = true; $('backlinks').hidden = true
  put($('message'), h('b', { text: title }), sub); $('message').hidden = false
  put($('toc'), h('div', { class: 'none', text: 'No headings' }))
}
async function openFile(path, o = {}) {
  const token = ++S.docToken
  const wasCurrent = S.current === path
  S.current = path
  if (!S.tabs.includes(path)) { S.tabs.push(path); if (S.tabs.length > 12) S.tabs.splice(S.tabs.findIndex(t => t !== path), 1) }
  if (!o.noHistory && !o.reload && !wasCurrent) { S.hist = S.hist.slice(0, S.hi + 1); S.hist.push(path); S.hi = S.hist.length - 1 }
  if (!o.fromHash) setHash(path, o.anchor)
  if (!o.reload) revealInTree(path)
  $('app').classList.remove('mobile-side')
  renderTabs(); renderSide(); updateTopbar()
  const scroller = $('scroller'), top = scroller.scrollTop
  if (!o.keepScroll && !wasCurrent) { $('message').hidden = true; put($('doc'), h('div', { class: 'skel', style: 'width:60%' }), h('div', { class: 'skel' }), h('div', { class: 'skel', style: 'width:85%' })) }
  try {
    const file = await api('/api/file?path=' + encodeURIComponent(path))
    if (token !== S.docToken) return
    S.lastFile = file
    if (file.text.trim() === '') { showMessage('This file is empty', path); return }
    await renderDoc(file, o.keepScroll)
    if (o.keepScroll) scroller.scrollTop = top
    else if (o.anchor) scrollToId(o.anchor)
    else scroller.scrollTop = 0
    if (o.term) { S.term = o.term; highlightTerm(o.term) } else if (!o.keepScroll) { S.term = ''; clearHighlights() } else if (S.term) highlightTerm(S.term)
    loadBacklinks(path, token)
    onScroll()
  } catch (err) {
    if (token !== S.docToken) return
    showMessage('Could not open file', `${path}: ${err.message}`)
  }
}
function scrollToId(id) {
  let t; try { t = $('doc').querySelector('#' + CSS.escape(decodeURIComponent(id))) } catch { t = null }
  if (t) { t.scrollIntoView({ behavior: 'smooth', block: 'start' }); t.animate([{ background: 'var(--accent-selected)' }, { background: 'transparent' }], { duration: 1400 }) }
}

// Wikilinks [[A]], [[A|alias]], [[A#Heading]] -> links the post-processor resolves.
function preprocess(text) {
  let fence = null
  return text.split('\n').map(line => {
    const f = /^ {0,3}(`{3,}|~{3,})/.exec(line)
    if (fence) { if (f && f[1][0] === fence[0] && f[1].length >= fence.length) fence = null; return line }
    if (f) { fence = f[1]; return line }
    return line.split('`').map((seg, i) => i % 2 ? seg : seg.replace(/\[\[([^\]|]+?)(?:\|([^\]]+?))?\]\]/g, (_, t, a) => `[${a || t}](#wikilink/${encodeURIComponent(t.trim())})`)).join('`')
  }).join('\n')
}
const slugger = () => { const seen = new Map(); return t => { const s = t.toLowerCase().trim().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s+/g, '-') || 'section'; const n = seen.get(s) || 0; seen.set(s, n + 1); return n ? `${s}-${n}` : s } }
function resolveRel(from, href) {
  const stack = from.split('/').slice(0, -1)
  for (const part of decodeURIComponent(href).split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') { if (!stack.length) return undefined; stack.pop() } else stack.push(part)
  }
  return stack.join('/')
}

async function renderDoc(file, keepScroll) {
  const top = $('scroller').scrollTop
  marked.setOptions({ gfm: true, breaks: false })
  const html = DOMPurify.sanitize(marked.parse(preprocess(file.text)), { USE_PROFILES: { html: true } })
  const doc = $('doc'); doc.innerHTML = html
  $('message').hidden = true; $('source').hidden = true; doc.hidden = false

  // meta header
  const words = (file.text.match(/\S+/g) || []).length
  const startsWithH1 = doc.firstElementChild && doc.firstElementChild.tagName === 'H1'
  $('doc-title').textContent = nameOf(file.path); $('doc-title').hidden = startsWithH1
  put($('doc-meta'),
    h('span', { title: file.path }, icon('folder'), dirOf(file.path) || './'),
    h('span', { title: new Date(file.mtimeMs).toLocaleString() }, icon('clock'), 'modified ' + age(file.mtimeMs) + ' ago'),
    h('span', {}, icon('file'), words.toLocaleString() + ' words · ' + Math.max(1, Math.round(words / 220)) + ' min read · ' + sizeOf(file.size)))
  $('doc-head').hidden = false

  // headings + anchors
  const slug = slugger()
  const heads = [...doc.querySelectorAll('h1,h2,h3,h4,h5,h6')]
  for (const hd of heads) {
    hd.id = slug(hd.textContent)
    const a = h('a', { class: 'anchor', href: '#', title: 'Copy link to this section', text: '#', onclick: ev => { ev.preventDefault(); copyText(location.origin + location.pathname + '#/' + encodeURI(file.path) + '::' + hd.id, 'Section link copied') } })
    hd.prepend(a)
  }
  // callouts  > [!note] Title
  for (const bq of doc.querySelectorAll('blockquote')) {
    const p = bq.firstElementChild
    const m = p && p.tagName === 'P' && /^\[!(\w+)\][+-]?[ \t]*(.*)/.exec(p.textContent.split('\n')[0])
    if (!m) continue
    const kind = m[1].toLowerCase()
    const title = h('div', { class: 'ct' }, icon(['warning', 'caution', 'danger', 'error', 'bug'].includes(kind) ? 'bolt' : 'info'), m[2] || kind)
    const rest = p.innerHTML.split('\n').slice(1).join('\n').trim()
    const box = h('div', { class: 'callout ' + kind }, title)
    if (rest) box.append(h('p', {}, ...[(() => { const t = document.createElement('div'); t.innerHTML = rest; return [...t.childNodes] })()].flat()))
    for (const sib of [...bq.children].slice(1)) box.append(sib)
    bq.replaceWith(box)
  }
  // links
  for (const a of doc.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href')
    if (a.classList.contains('anchor')) continue
    if (href.startsWith('#wikilink/')) {
      const target = decodeURIComponent(href.slice(10)); const hit = resolveWiki(target)
      a.classList.add('wikilink'); a.removeAttribute('href')
      if (!hit) { a.classList.add('broken'); a.title = 'No file named “' + target + '”' }
      else { a.title = hit; a.style.cursor = 'pointer'; a.onclick = ev => { ev.preventDefault(); const frag = target.split('#')[1]; openFile(hit, { anchor: frag ? slug2(frag) : '' }) } }
    } else if (href.startsWith('#')) {
      a.onclick = ev => { ev.preventDefault(); scrollToId(href.slice(1)) }
    } else if (/^[a-z][a-z0-9+.-]*:/i.test(href)) {
      a.target = '_blank'; a.rel = 'noopener noreferrer'
    } else if (/\.(md|markdown)([#?].*)?$/i.test(href)) {
      const [pp, frag] = href.split('#'); let target
      try { target = resolveRel(file.path, pp.split('?')[0]) } catch { target = undefined }
      if (target === undefined) { a.removeAttribute('href'); continue }
      a.setAttribute('href', '#/' + encodeURI(target))
      a.onclick = ev => { ev.preventDefault(); openFile(target, { anchor: frag }) }
    }
  }
  for (const img of doc.querySelectorAll('img[src]')) {
    const src = img.getAttribute('src')
    if (!/^(https:|data:)/i.test(src)) {
      let t; try { t = resolveRel(file.path, src.split('?')[0]) } catch { t = undefined }
      if (t === undefined) { img.removeAttribute('src'); continue }
      img.src = '/raw?path=' + encodeURIComponent(t)
    }
    img.loading = 'lazy'; img.onclick = () => lightbox(img.src, img.alt)
  }
  // code blocks (+ mermaid)
  const mermaids = []
  for (const pre of [...doc.querySelectorAll('pre')]) {
    const code = pre.querySelector('code'); if (!code) continue
    const lang = ((code.className.match(/language-([\w+#-]+)/) || [])[1] || '').toLowerCase()
    if (lang === 'mermaid') { const box = h('div', { class: 'mermaid' }); pre.replaceWith(box); mermaids.push([box, code.textContent]); continue }
    if (lang && window.hljs && hljs.getLanguage(lang)) { try { hljs.highlightElement(code) } catch { /* plain */ } }
    const copy = h('button', { class: 'copy' }, icon('copy'), 'Copy')
    copy.onclick = async () => { await copyText(code.textContent, 'Code copied'); put(copy, icon('check'), 'Copied'); copy.classList.add('done'); setTimeout(() => { put(copy, icon('copy'), 'Copy'); copy.classList.remove('done') }, 1500) }
    const wrap = h('div', { class: 'codeblock' }, h('div', { class: 'bar' }, h('span', { text: lang || 'text' }), copy))
    pre.replaceWith(wrap); wrap.append(pre)
  }
  buildOutline(heads)
  if (mermaids.length) renderMermaids(mermaids)
  if (keepScroll) $('scroller').scrollTop = top
  if (S.source) showSource()
}
const slug2 = t => t.toLowerCase().trim().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s+/g, '-')

let mermaidLoad
async function renderMermaids(list) {
  try {
    if (!window.mermaid) {
      mermaidLoad = mermaidLoad || new Promise((res, rej) => document.head.append(h('script', { src: '/vendor/mermaid.min.js', onload: res, onerror: () => rej(new Error('mermaid failed to load')) })))
      await mermaidLoad
    }
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: PREFS.theme === 'dark' ? 'dark' : 'default' })
    let n = 0
    for (const [box, src] of list) {
      try { const { svg } = await mermaid.render('mmd' + Date.now() + n++, src); box.innerHTML = svg }
      catch (err) { box.className = 'codeblock'; put(box, h('div', { class: 'bar' }, h('span', { text: 'mermaid error' })), h('pre', {}, h('code', { text: String(err.message || err).slice(0, 300) + '\n\n' + src }))) }
    }
  } catch (err) { for (const [box, src] of list) { box.className = 'codeblock'; put(box, h('pre', {}, h('code', { text: src }))) } toast(String(err.message || err), 'err') }
}

function lightbox(src, alt) {
  const o = $('overlay'); o.className = 'lightbox'; o.hidden = false
  put(o, h('img', { src, alt: alt || '' }))
  o.onclick = closeOverlay
}
function closeOverlay() { const o = $('overlay'); o.hidden = true; o.className = ''; o.textContent = ''; o.onclick = null }

// ---------------------------------------------------------------- outline / scroll
let spyHeads = []
function buildOutline(heads) {
  spyHeads = heads.filter(x => /^H[1-4]$/.test(x.tagName))
  if (!spyHeads.length) { put($('toc'), h('div', { class: 'none', text: 'No headings' })); return }
  const min = Math.min(...spyHeads.map(x => +x.tagName[1]))
  put($('toc'), spyHeads.map(hd => h('a', { href: '#', class: 'l' + (+hd.tagName[1] - min + 1), title: hd.textContent.replace(/^#/, ''), 'data-id': hd.id, onclick: ev => { ev.preventDefault(); scrollToId(hd.id) } }, hd.textContent.replace(/^#/, ''))))
}
let ticking = false
function onScroll() {
  if (ticking) return; ticking = true
  requestAnimationFrame(() => {
    ticking = false
    const sc = $('scroller'), max = sc.scrollHeight - sc.clientHeight
    $('progress').style.width = (max > 0 ? Math.min(100, (sc.scrollTop / max) * 100) : 0) + '%'
    $('to-top').hidden = sc.scrollTop < 600
    if (!spyHeads.length) return
    const line = sc.getBoundingClientRect().top + 90
    let active = spyHeads[0]
    for (const hd of spyHeads) { if (hd.getBoundingClientRect().top <= line) active = hd; else break }
    for (const a of $('toc').children) { const on = a.dataset && a.dataset.id === active.id; if (a.classList) { a.classList.toggle('active', on); if (on && !a._seen) { a.scrollIntoView({ block: 'nearest' }) } a._seen = on } }
  })
}

// ---------------------------------------------------------------- highlights / source / backlinks
function clearHighlights() { for (const m of $('doc').querySelectorAll('.hl')) m.replaceWith(document.createTextNode(m.textContent)); $('doc').normalize() }
function highlightTerm(term) {
  clearHighlights()
  const needle = term.toLowerCase(); if (needle.length < 2) return
  const walker = document.createTreeWalker($('doc'), NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement.closest('.anchor, .mermaid') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT })
  const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode)
  for (const n of nodes) {
    const t = n.nodeValue, lower = t.toLowerCase(); let i = lower.indexOf(needle); if (i < 0) continue
    const frag = document.createDocumentFragment(); let last = 0
    while (i >= 0) { frag.append(t.slice(last, i), h('span', { class: 'hl', text: t.slice(i, i + needle.length) })); last = i + needle.length; i = lower.indexOf(needle, last) }
    frag.append(t.slice(last)); n.replaceWith(frag)
  }
  const first = $('doc').querySelector('.hl'); if (first) { first.classList.add('current'); first.scrollIntoView({ block: 'center', behavior: 'smooth' }) }
}
function stepHit(dir) {
  const all = [...$('doc').querySelectorAll('.hl')]; if (!all.length) return
  let i = all.findIndex(x => x.classList.contains('current')); if (i >= 0) all[i].classList.remove('current')
  i = (i + dir + all.length) % all.length; all[i].classList.add('current'); all[i].scrollIntoView({ block: 'center', behavior: 'smooth' })
}
function showSource() { $('source').textContent = S.lastFile ? S.lastFile.text : ''; $('source').hidden = false; $('doc').hidden = true }
function toggleSource() {
  if (!S.current) return
  S.source = !S.source; $('btn-source').classList.toggle('on', S.source)
  if (S.source) showSource(); else { $('source').hidden = true; $('doc').hidden = false }
}
async function loadBacklinks(path, token) {
  const box = $('backlinks'); box.hidden = true
  try {
    const { results } = await api('/api/backlinks?path=' + encodeURIComponent(path))
    if (token !== S.docToken || !results.length) return
    const list = h('div', { class: 'bl' }, results.map(r => h('div', { class: 'hit' },
      h('div', { class: 'row file', role: 'button', tabindex: '0', onclick: () => openFile(r.path) }, icon('file', 'ico'), h('span', { class: 'lbl', text: r.path.replace(ext, '') })),
      r.snippets.map(sn => h('div', { class: 'snip', onclick: () => openFile(r.path) }, h('span', { class: 'ln', text: sn.line }), sn.text)))))
    const head = h('h3', { onclick: () => { list.hidden = !list.hidden } }, icon('link'), `Linked mentions (${results.length})`)
    put(box, head, list); box.hidden = false
  } catch { /* backlinks are optional */ }
}

// ---------------------------------------------------------------- overlays
function openModal(node, centered) { const o = $('overlay'); o.className = centered ? 'center' : ''; o.hidden = false; put(o, node); o.onclick = ev => { if (ev.target === o) closeOverlay() } }
function quickSwitcher() {
  let items = [], active = 0
  const input = h('input', { class: 'q', placeholder: 'Jump to a file…', autocomplete: 'off', spellcheck: 'false' })
  const list = h('div', { class: 'list' })
  const draw = () => {
    const q = input.value.trim()
    items = q ? ranked(q, 40) : [...S.pinned.map(p => S.files.find(f => f.path === p)).filter(Boolean), ...S.files.filter(f => !S.pinned.includes(f.path))].slice(0, 30)
    active = Math.min(active, Math.max(0, items.length - 1))
    put(list, items.length ? items.map((f, i) => {
      const it = h('button', { class: 'item' + (i === active ? ' active' : ''), onmousemove: () => { if (active !== i) { active = i; paint() } }, onclick: () => pick(f) },
        icon('file', 'ico'), h('span', { class: 'nm', text: nameOf(f.path) }), h('span', { class: 'fp', text: dirOf(f.path) || './' }))
      return it
    }) : h('div', { class: 'empty', text: 'No matching files.' }))
  }
  const paint = () => { [...list.children].forEach((c, i) => { c.classList.toggle('active', i === active); if (i === active) c.scrollIntoView({ block: 'nearest' }) }) }
  const pick = f => { closeOverlay(); openFile(f.path) }
  input.addEventListener('input', () => { active = 0; draw() })
  input.addEventListener('keydown', ev => {
    if (ev.key === 'ArrowDown') { ev.preventDefault(); active = Math.min(items.length - 1, active + 1); paint() }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); active = Math.max(0, active - 1); paint() }
    else if (ev.key === 'Enter' && items[active]) { ev.preventDefault(); pick(items[active]) }
  })
  openModal(h('div', { class: 'modal' }, input, list, h('div', { class: 'foot' }, h('span', {}, h('kbd', { text: '↑↓' }), ' navigate'), h('span', {}, h('kbd', { text: '↵' }), ' open'), h('span', {}, h('kbd', { text: 'esc' }), ' close'))))
  draw(); input.focus()
}
function showShortcuts() {
  const rows = [
    ['Navigate', [['Quick switcher', 'Ctrl K'], ['Focus search', '/'], ['Back / forward', 'Alt ← →'], ['Previous / next tab', '[  ]'], ['Next / prev text match', 'n  N']]],
    ['View', [['Toggle sidebar', 'Ctrl B'], ['Toggle outline', 'O'], ['Toggle theme', 'T'], ['Source view', 'R'], ['Reading settings', 'A']]],
    ['Document', [['Scroll down / up', 'J  K'], ['Top / bottom', 'G  Shift G'], ['Pin file', 'P'], ['Copy path', 'C'], ['Shortcuts', '?']]],
  ]
  openModal(h('div', { class: 'modal' }, h('h2', { text: 'Keyboard shortcuts' }), h('div', { class: 'keys' }, rows.flatMap(([g, ks]) => [h('div', { class: 'grp', text: g }), ...ks.map(([l, k]) => h('div', { class: 'k' }, h('span', { text: l }), h('span', {}, k.split('  ').map(c => h('kbd', { text: c, style: 'margin-left:4px' })))))]))), true)
}
function togglePopover() {
  const p = $('popover'); if (!p.hidden) { closePopover(); return }
  const seg = (opts, cur, set) => h('div', { class: 'seg-ctl' }, opts.map(([v, l]) => h('button', { class: cur === v ? 'on' : '', text: l, onclick: () => { set(v); renderPop() } })))
  const renderPop = () => put(p,
    h('label', { text: 'Font' }), seg([['sans', 'Sans'], ['serif', 'Serif'], ['mono', 'Mono']], PREFS.font, v => setPref('font', v)),
    h('label', { text: 'Text size' }), h('div', { class: 'stepper' }, h('button', { class: 'icon-btn', text: 'A−', onclick: () => { setPref('size', Math.max(13, PREFS.size - 1)); renderPop() } }), h('b', { text: PREFS.size + 'px' }), h('button', { class: 'icon-btn', text: 'A+', onclick: () => { setPref('size', Math.min(24, PREFS.size + 1)); renderPop() } })),
    h('label', { text: 'Page width' }), seg([[680, 'Narrow'], [860, 'Normal'], [1100, 'Wide'], [1500, 'Full']], PREFS.width, v => setPref('width', v)))
  renderPop(); p.hidden = false
}
function closePopover() { $('popover').hidden = true }

// ---------------------------------------------------------------- keyboard
document.addEventListener('keydown', ev => {
  const typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement && document.activeElement.tagName)
  const mod = ev.ctrlKey || ev.metaKey
  if (ev.key === 'Escape') { if (!$('overlay').hidden) closeOverlay(); else if (!$('popover').hidden) closePopover(); else if ($('search').value) clearSearch(); else if (S.term) { S.term = ''; clearHighlights() } return }
  if (mod && ev.key.toLowerCase() === 'k') { ev.preventDefault(); quickSwitcher(); return }
  if (mod && ev.key.toLowerCase() === 'b') { ev.preventDefault(); toggleSidebar(); return }
  if (ev.altKey && ev.key === 'ArrowLeft') { ev.preventDefault(); go(-1); return }
  if (ev.altKey && ev.key === 'ArrowRight') { ev.preventDefault(); go(1); return }
  if (typing || mod || ev.altKey || !$('overlay').hidden) return
  const sc = $('scroller')
  switch (ev.key) {
    case '/': ev.preventDefault(); if (!PREFS.sideOpen) setPref('sideOpen', true); $('search').focus(); break
    case '?': showShortcuts(); break
    case 't': toggleTheme(); break
    case 'o': setPref('outline', !PREFS.outline); break
    case 'r': toggleSource(); break
    case 'a': ev.preventDefault(); togglePopover(); break
    case 'p': S.current && togglePin(S.current); break
    case 'c': S.current && copyText(S.current, 'Path copied'); break
    case 'j': sc.scrollBy({ top: 120, behavior: 'smooth' }); break
    case 'k': sc.scrollBy({ top: -120, behavior: 'smooth' }); break
    case 'g': sc.scrollTo({ top: 0 }); break
    case 'G': sc.scrollTo({ top: sc.scrollHeight }); break
    case 'n': stepHit(1); break
    case 'N': stepHit(-1); break
    case '[': case ']': { const i = S.tabs.indexOf(S.current), d = ev.key === ']' ? 1 : -1; if (S.tabs.length > 1) openFile(S.tabs[(i + d + S.tabs.length) % S.tabs.length]); break }
  }
})

// ---------------------------------------------------------------- boot
;(async () => {
  initChrome(); applyPrefs(); renderTabs(); updateTopbar()
  showMessage('Loading…')
  try { await loadFiles() } catch (err) { showMessage('Could not load files', err.message); return }
  S.tabs = S.tabs.filter(p => S.files.some(f => f.path === p)); renderTabs()
  if (!S.files.length) { showMessage('No Markdown files found', 'This folder has no .md files (searched 6 levels deep).'); return }
  const [hp, ha] = fromHash()
  const last = store.get('last', '')
  const start = [hp, last, ...S.tabs].find(p => p && S.files.some(f => f.path === p)) || S.files[0].path
  await openFile(start, { anchor: hp === start ? ha : '', fromHash: hp === start })
  setInterval(poll, 2500)
})()
window.addEventListener('beforeunload', () => store.set('last', S.current))
