# md-viewer — Tasks v1.0

Implements `SPEC.md` v1.1 and `DESIGN.md` v1.0. Do in order. Tick `[x]` when done.

**Definition of done (every task):** test written first and passing (`claude plugin test .`), `claude plugin validate .` passes, `tsc -p .` clean, one commit `T<n>: <title> (FR-…)`. Generated files (`.claude-plugin/types/`, `tsconfig.json`) are never committed. Pure-module tests live beside the module as `hooks/lib/<name>.test.ts`; pane tests in `hooks/register.test.tsx`.

---

- [x] **T1 — Project skeleton and contract** (NFR-8)
  - Create `hooks/lib/`, replace the v0.1 state in `types/index.d.ts` with the DESIGN §3 contract (all `Shaped`), shared types exported there. `register.tsx` keeps registering `/md` and opening a pane that draws one `Text`.
  - Accept: validate passes; `tsc -p .` clean; `.gitignore` covers generated files; first commit made.
  - Test: `register.test.tsx` — pane draws "Markdown" text on all four surfaces.

- [x] **T2 — Format helpers** (FR-9, 10, 11, 13, 16, NFR-9)
  - `format.ts`: `sortFiles`, `groupFiles` (root shown `./`; groups by newest mtime), `filterFiles` (case-insensitive path substring), `age(now, mtime)`, `size(bytes)`, `sanitize(text)` (strips control chars except tab/newline), `limitRows(groups, collapsed, 300)`.
  - Accept: mtime desc then name asc; group order by newest file; empty filter returns all; `limitRows` reports hidden count; collapsed groups contribute no rows.
  - Test: `format.test.ts` — ordering ties, grouping, filter case, age buckets (`now`, `2m`, `3h`, `4d`), sanitize, row cap.

- [x] **T3 — Discovery** (FR-4, 5, 6, 7, 8, NFR-1, NFR-3)
  - `discover.ts`: `scan(fs, root, opts)` per DESIGN §4 against an injected fs.
  - Accept: finds `.md`/`.markdown` any case; depth 6 respected; ignore list, dot-dirs (except `.claude`) and `.claude/worktrees` skipped; links not followed; list errors skipped; stops at 2,000 files / 5,000 dirs with `capped:true`; never calls `read`/`stat`.
  - Test: `discover.test.ts` with a fake tree — each rule above; an erroring dir; 10,000-file fake tree completes in < 2 s and returns capped.

- [x] **T4 — Markdown sectioning, TOC, truncation** (FR-18, 22, 23, NFR-4)
  - `markdown.ts`: `buildDoc(text)` → `{ sections, toc, totalChars, truncated }`. Split at `#`–`###` outside fences (` ``` ` and `~~~`); text before first heading is section 0; cut at last `\n` ≤ 90,000 chars; TOC ≤ 50 entries; `toc` is empty unless the file has ≥ 3 headings (so the pane just draws `doc.toc` when non-empty).
  - Accept: `sections.map(s=>s.text).join('')` equals the (truncated) input; `#` inside a fence is not a heading; 100,001-char input → truncated at a line boundary, `totalChars` = original; `####` is not split.
  - Test: `markdown.test.ts` — fenced `#`, tilde fences, no headings, only headings, CRLF, long text, 2 vs 3 headings.

- [ ] **T5 — Link resolution** (FR-24, NFR-6)
  - `links.ts`: `resolveLink(fromPath, href)` → root-relative path or `undefined`; `relativeMdLinks(text)` → hrefs for `pressableLinks` (≤ 256).
  - Accept: `./a.md`, `../b.md#x`, `sub/c.markdown` resolve; `http:`, `mailto:`, `#x`, non-md and absolute paths → undefined; any result escaping root → undefined.
  - Test: `links.test.ts` — including `../../../etc/passwd.md`, `a/../../x.md`, encoded `%2e%2e`.

- [ ] **T6 — Document loader** (FR-17, 18, 19, 20, 21, 32, NFR-5)
  - `loadDoc.ts`: `loadDoc(fs, path)` → `Doc` per DESIGN §6 steps 1, 2, 5 (stat → size check → read → binary check → buildDoc). Never throws.
  - Accept: ok / empty / toolarge (> 4 MiB, no read call) / error (read rejects, NUL byte) / missing (stat ENOENT) statuses with messages naming the file.
  - Test: `loadDoc.test.ts` — one case per status; verifies `read` not called for toolarge.

- [ ] **T7 — `/md` command and pane lifecycle** (FR-1, 2, 3, 28, 31, R10)
  - `register.tsx`: register `/md` on `session.start`; `command.run` sets `opened`, sets `scan='scanning'`, opens pane (`id md-viewer`), returns text (says so if `isPlaced` is false); second run reuses the pane. Render draws "Scanning…" or the empty state (FR-28) with a Refresh button.
  - Accept: one pane id; no second pane; empty folder shows "No Markdown files found in <cwd>." on terminal, desktop, vscode, mobile.
  - Test: `register.test.tsx` — command run twice, `$.ui.panes()` length 1; empty state per surface; `isPlaced:false` text.

- [ ] **T8 — Scan wiring, refresh, auto-open, persistence** (FR-14, 27, 30, 31, 7)
  - Wire `scan` via `$.clock.after(0, …)` with generation counter and `rescanQueued`; store `files`/`capped`/`scan`; Refresh button reruns; after first scan auto-select `store.last:<root>` if present else newest (calls the loader, T6); selecting writes `$.store`.
  - Accept: pane is drawn with "Scanning…" before results; stale scan result discarded; restart with stored path restores it; stored path that no longer exists falls back to newest; `capped` shows the FR-7 message.
  - Test: `register.test.tsx` with fake fs/store — scan result appears; Refresh picks up a new file; stored last file restored; stale generation ignored.

- [ ] **T9 — File list rendering** (FR-9, 10, 11, 12, 16, 29, NFR-9)
  - Draw groups and rows (T2 helpers): folder buttons `▾/▸` toggling `collapsed`; rows `> name  age`; count line `N files`; `+N more` line; selected row marked.
  - Accept: collapse state persists across redraws and filter changes; > 300 rows shows the more-line; selecting a row calls `openFile`.
  - Test: pane test — 2 folders order, collapse press hides rows, 400 files caps at 300, press row selects.

- [ ] **T10 — Filter** (FR-13, 16, 29, NFR-2, FR-3)
  - `Input key="filter"` with `onInput` writing `filter`; count `N of M` while filtered; no-match state "No files match '<text>'." with Clear filter button; filter never triggers a scan.
  - Accept: typing narrows live, case-insensitive; Clear restores; scan count unchanged after typing; on a surface without `Input` the list still draws.
  - Test: pane test — type "des" → only `design.md`; no match message; clear; fake fs `list` call count unchanged.

- [ ] **T11 — Viewer** (FR-17, 18, 19, 20, 21, 32, 33)
  - Draw header (path · size · age · Back · ↑ List), notices and messages by `doc.status`, and sections as `Box key=sec-N > Markdown key=md-N`. `openFile` handler per DESIGN §6 (writes `doc`, `selected`, `history`; scrolls to `viewer-top`). Missing file triggers rescan.
  - Accept: ok renders every section; truncated shows the notice outside the Markdown text; toolarge/error/empty/missing show their messages and keep the list usable; scroll called with `{to:{key:'viewer-top'}, in:'md-viewer', block:'start'}`.
  - Test: pane test per status; asserts rendered Markdown text length ≤ 100,000 including a 150,000-char file; scroll spy.

- [ ] **T12 — Table of contents and scrolling** (FR-22, 23)
  - TOC buttons for `doc.toc` when ≥ 3 headings; press calls `$.ui.scroll({ to:{key}, in:'md-viewer', block:'start' })`; "↑ List" scrolls to `list-top`.
  - Accept: 2-heading file shows no TOC; 3+ shows entries indented by level; each press scrolls to its own section key.
  - Test: pane test with scroll spy for TOC and "↑ List".

- [ ] **T13 — Links and Back** (FR-24, 25)
  - `onLinkPress` on each Markdown with `pressableLinks` from T5; opens resolved file if it exists in the list or on disk; other links untouched; Back pops `history` (≤ 20) and reopens the previous file (disabled when empty).
  - Accept: relative `.md` link opens target and pushes history; escape link is inert; Back returns; history capped at 20.
  - Test: pane test — press link, press Back, 25 opens → history length 20, escape link ignored.

- [ ] **T14 — Refresh on Write/Edit** (FR-15)
  - `on('tool.call')` for `Write`, `Edit`, `MultiEdit`: `const r = await next(e)`; if path matches `.md/.markdown` and `opened`: debounce 300 ms rescan; reload `doc` if it is the selected file; always `return r`. Normalise absolute paths against root.
  - Accept: Write of `x.md` adds it to the list; Edit of the open file reloads its text; Write of `x.ts` does nothing; no rescan before `/md` was run; the tool result is unchanged; an erroring rescan never breaks the tool call.
  - Test: hook test with fake `next` — each case above; two writes within 300 ms → one scan.

- [ ] **T15 — Robustness and surface matrix** (NFR-1, 2, 5, 8, FR-3, R12, R13)
  - Shape-decline test (old stored value of each atom reads as initial); control characters in names/headings sanitised; every `$.fs` failure becomes an in-pane message; 10,000-file scan benchmark under 2 s; first draw under 200 ms with "Scanning…"; full surface matrix (terminal, desktop, vscode, mobile) with and without `Input`.
  - Accept: all NFR-1…9 each covered by a named test; `claude plugin validate .`, `tsc -p .`, `claude plugin test .` all green.
  - Test: `robustness.test.tsx`.

---

## Coverage (every requirement has a task)

| Req | Task | Req | Task | Req | Task |
|-----|------|-----|------|-----|------|
| FR-1 | T7 | FR-12 | T9 | FR-23 | T4, T12 |
| FR-2 | T7 | FR-13 | T2, T10 | FR-24 | T5, T13 |
| FR-3 | T7, T10, T15 | FR-14 | T8 | FR-25 | T13 |
| FR-4 | T3 | FR-15 | T14 | FR-26 | T1 |
| FR-5 | T3 | FR-16 | T2, T9, T10 | FR-27 | T8 |
| FR-6 | T3 | FR-17 | T6, T11 | FR-28 | T7 |
| FR-7 | T3, T8 | FR-18 | T4, T6, T11 | FR-29 | T9, T10 |
| FR-8 | T3 | FR-19 | T6, T11 | FR-30 | T8 |
| FR-9 | T2, T9 | FR-20 | T6, T11 | FR-31 | T7, T8 |
| FR-10 | T2, T9 | FR-21 | T6, T11 | FR-32 | T6, T11 |
| FR-11 | T2, T9 | FR-22 | T4, T12 | FR-33 | T11, T12 |

| NFR | Task |
|-----|------|
| NFR-1 | T3, T15 |
| NFR-2 | T10, T15 |
| NFR-3 | T3 |
| NFR-4 | T4, T11 |
| NFR-5 | T6, T15 |
| NFR-6 | T5 |
| NFR-7 | T1 (contract holds metadata only), T6 |
| NFR-8 | T1, T15 |
| NFR-9 | T2, T9 |

Release (README, LICENSE, marketplace, final validate, git commands) is Phase 5, not a task here.
