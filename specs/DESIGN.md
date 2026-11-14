# md-viewer — Design v1.0

Implements `SPEC.md` v1.1. All API facts below were read from `claude-code.d.ts` (this build).

## 1. Files

```
hooks/hooks.json        { "modules": ["./register.tsx"] }   (unchanged)
hooks/register.tsx      hook wiring only (thin)
hooks/lib/*.ts          pure logic, unit-testable without the engine:
  discover.ts           scan(fs, root) -> { files, capped }
  markdown.ts           buildDoc(text) -> sections + toc (fence-aware)
  links.ts              resolveLink(fromPath, href) -> path | undefined
  format.ts             age(), size(), group(), filter(), sort()
types/index.d.ts        PluginState contract + shared types
hooks/*.test.ts(x)      tests (claude plugin test .)
```

Atoms and the `$.state`/`$.store` calls must stay in `register.tsx`: the engine's state scan reads atoms only from the file that uses them (found in T7; `HooksError: the state library's update takes a source the scan can read`). Pure modules take a `fs` interface (`list`, `stat`, `read`) so tests use a fake. Only `register.tsx` touches `$`.

## 2. Hooks and events

| Hook | Use | FR |
|------|-----|----|
| `session.start` | `$.command.register({ name: 'md' })` | 1 |
| `command.run {command:'md'}` | set `opened`; `$.ui.open({ id:'md-viewer', title:'Markdown', focus:true })`; set scan state; start scan via `$.clock.after(0, …)` so the command returns at once | 1, 2, 31 |
| `ui.render {component:'Pane', requestId:'md-viewer'}` | pure draw from `$.state`; never reads files or writes state | 3, 9–13, 16–18, 20–22, 28–30 |
| `tool.call` (`Write`/`Edit`/`MultiEdit`) | `const r = await next(e)`; if `.md/.markdown` path and pane `opened`: debounced rescan, reload doc if it is the selected file; always `return r` | 15 |
| Button `onPress` / Markdown `onLinkPress` / Input `onInput` closures | state updates and file loads (handlers may write; render may not) | 12–14, 22–25 |

Notes
- `ui.render` must not read the selected file (it re-runs on every filter keystroke). The file is loaded once, on selection, into `doc` state.
- Rescans run on a `$.clock.after` timer, not a floating promise, so they have their own dispatch and budget. A generation counter (module variable; losing it on reload is harmless) discards stale scan results.
- Tool-event rescans are debounced 300 ms; a scan requested while one runs sets `rescanQueued`.
- `tool.call` sees only Claude's tool uses. A `.md` created by `Bash` (`cat > x.md`) is missed until Refresh. Accepted (D3).

## 3. State model

Contract in `types/index.d.ts`, under `'md-viewer'`. All `Shaped<T>` so a changed shape never crashes on old stored values (`shape: 'x-1'`; bump on change).

```ts
export type FileEntry = { path: string; size: number; mtimeMs: number }
export type Section = { key: string; text: string }          // key 'sec-0'…
export type TocItem = { key: string; level: 1|2|3; title: string }
export type Doc = {
  path: string; size: number; mtimeMs: number
  status: 'ok' | 'empty' | 'toolarge' | 'error' | 'missing'
  message?: string                 // for toolarge/error/missing
  totalChars: number; truncated: boolean
  sections: Section[]; toc: TocItem[]
}
interface PluginState { 'md-viewer': {
  opened: Shaped<boolean>            // pane opened this session (gates event rescans)
  files: Shaped<FileEntry[]>         // scan result (metadata only; NFR-7)
  scan: Shaped<'idle' | 'scanning'>
  capped: Shaped<boolean>            // FR-7
  selected: Shaped<string>           // '' = none
  doc: Shaped<Doc | null>            // the one loaded file (≤ 90,000 chars)
  filter: Shaped<string>
  collapsed: Shaped<string[]>        // folder paths
  history: Shaped<string[]>          // ≤ 20 (FR-25)
} }
```

Persistence (`$.store`, across sessions): key `last:<root>` → last selected path (FR-27). Written on selection; read at `/md` (FR-30).

Derived at draw time, never stored: filtered list, groups, group order, counts.

## 4. Discovery (FR-4…8, NFR-1)

- Root = `await $.session.root()`; paths are root-relative, `/`-separated.
- Breadth-first queue of `{dir, depth}`; each wave lists up to 16 dirs with `Promise.all`; every `$.fs.list` is in `try/catch` (unreadable → skip).
- Entry rules: `kind==='dir'` and not `isLink` → enter if depth < 6 and not ignored; `kind==='file'` with `/\.(md|markdown)$/i` → record `{size, mtimeMs}` from the listing (no `stat`, no read: NFR-3); anything else (including links, `kind:'other'`) → ignore (FR-6).
- Ignore by name: `node_modules .git .hg .svn dist build out .next .cache target vendor venv .venv __pycache__`; any name starting `.` except `.claude`; path `.claude/worktrees`.
- Stop at 2,000 files (`capped=true`) or 5,000 directories visited (also sets `capped`).
- Result is sorted once by mtime desc, name asc; grouping/ordering for display is derived (FR-9, 10).

## 5. Rendering

One tree for all surfaces, built from `const { Box, Text, Button, Input, Markdown } = $.ui.resolve(e)`.

```
Box(key 'list-top')
  Input key 'filter' (onInput -> filter atom) · Text count · Button Refresh
  [empty / no-match / scanning / capped messages]
  per group: Button ▾/▸ folder (toggle collapsed)  +  per file: Button "> name   age"
  "+N more" line (NFR-9)
Box(key 'viewer-top')
  header: path · size · age · Button Back · Button ↑ List
  TOC: Button per item -> $.ui.scroll({ to:{key}, in:'md-viewer', block:'start' })
  notice (truncated) / message (error, toolarge, empty, missing)
  per section: Box(key 'sec-N') > Markdown(key 'md-N', text, onLinkPress, pressableLinks)
```

- **Section splitting** (`markdown.ts`): walk lines tracking fence state (` ``` `/`~~~`); a line matching `^#{1,3}\s` outside a fence starts a new section; the text before the first heading is section 0. Concatenated sections equal the original text. TOC is built from the same split (≤ 50 entries).
- **Truncation**: if text > 90,000 chars, cut at the last `\n` ≤ 90,000, set `truncated` (FR-18, NFR-4). Sections are built after cutting. The 10,000-character margin covers list, header, TOC and notices inside the 100,000-per-drawing budget.
- **Binary check**: NUL byte in the first 8 KiB → `status:'error'` (FR-20).
- **Size check**: `$.fs.stat` before `$.fs.read`; > 4 MiB → `toolarge`, no read (FR-19).
- **Links** (`links.ts`): `pressableLinks` = relative hrefs in the section ending `.md/.markdown` (strip `#fragment`; ≤ 256). On press: resolve against the current file's folder, normalise `.`/`..`, reject anything leaving root (NFR-6) or not found in `files`/`stat`, then `openFile`. Other links keep surface behaviour (FR-24).
- **Per surface**:
  - terminal / desktop / vscode / mobile: same tree. Long paths use `Text wrap="truncate-start"`.
  - mobile: `Input` is drawn only if the app declared it; otherwise an empty Box and the filter is unavailable, list/viewer still work (FR-3). No other per-surface branches.
  - `Svg`, `Raster`, `Client` are not used (not on all surfaces).
- Text clipping: all dynamic strings (paths, messages) are stripped of control characters other than tab/newline before drawing.

## 6. Open-file flow (`openFile(path)`, handler context)

1. `stat` → missing → `doc={status:'missing'}`, trigger rescan (FR-32).
2. size checks, read, binary check, truncate, `buildDoc`.
3. Single `update` writes `doc`, `selected`, `history` (push, cap 20); `$.store.set('last:<root>')`.
4. `$.ui.scroll({ to:{key:'viewer-top'}, in:'md-viewer', block:'start' })` (FR-33). Scrolling right after a write relies on the engine counting just-added rows (API doc says it does); verified in task tests, fallback is to scroll from the next render-triggered event.
5. Every `$.fs` call is wrapped; failure → `doc={status:'error', message}` (NFR-5).

Auto-open (FR-30): after the first scan finishes, if `selected===''` pick `store.last` if present in `files`, else `files[0]`.

## 7. Later: local-server option (not in v1)

Add a second command `/md serve` that starts a process with `$.process` (e.g. `npx markserv <root>` or a tiny static server), reads the port from its output, stores the URL in a new atom `server: { url, pid }`, shows it as a `Link` in the pane header, and stops it on `session.end`. Nothing in v1 blocks it: discovery, state and render are independent of how a file is displayed, and a `viewMode: 'pane' | 'browser'` atom can be added to the contract without migration (new key, `Shaped`). Needs: user consent (it executes a package), Node on PATH, offline fallback.

## 8. Risks

| # | Risk | Impact | Mitigation |
|---|------|--------|------------|
| R1 | Filter `Input`/`onInput` redraw on each keystroke is slow with 2,000 files | laggy typing | derive in memory; NFR-9 row cap; test with 2,000 fake files |
| R2 | `$.ui.scroll` immediately after a state write may land before the redraw | wrong scroll position | engine counts just-added rows (doc); verify in test; else scroll on next render |
| R3 | Splitting at headings changes layout (margins) vs one Markdown block | cosmetic | accept; only split at `#`–`###` |
| R4 | Content over 100,000 chars total per drawing is truncated by engine | cut-off text | 90,000-char body cap + list row cap |
| R5 | `tool.call` misses files made by `Bash` or external editors | stale list | Refresh button; stated in README (D3) |
| R6 | Timer-run scan cancelled at reload or session end | half scan | generation counter; next `/md` rescans |
| R7 | `$.clock.after` callback budget on a huge repo | scan aborted | 16-wide waves, 2,000-file and 5,000-dir caps; partial result still drawn with `capped` |
| R8 | Relative link escape (`../../etc/x.md`) | read outside root | normalise + prefix check (NFR-6); unit-tested |
| R9 | WSL `/mnt/c` slow listing | slow scan | project lives in the Linux filesystem; README note |
| R10 | Narrow terminal: pane not placed (`isPlaced:false`) | `/md` shows nothing | `/md` returns text saying so when `isPlaced` is false |
| R11 | In-document `#anchor` links have no handler | dead link | out of scope v1; noted in README |
| R12 | Old stored state after shape change | crash | `Shaped` + shape tags; a shape-decline test |
| R13 | Control characters in file names or headings | invalid tree refused | sanitise all dynamic text |

## 9. Test strategy

- Pure modules: plain unit tests with a fake `fs` (discovery caps/ignores/symlinks/errors; section split with fences; truncation at line boundary; link resolution incl. escapes; sort/group/filter).
- Pane: `claude plugin test` harness (like `examples/pane.test.tsx`) on each surface: empty, list, filter, select, truncated, error, TOC press → scroll call.
- Hooks: `tool.call` Write of `.md` triggers rescan; non-md and failed calls do not break the call.
- Shape-decline test for the state contract.
