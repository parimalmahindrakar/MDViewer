# md-viewer — Specification v1.1

Status: awaiting approval. Open questions resolved (§8).

## 1. Goals / Non-goals

**Goals**
- G1. Show the project's `.md` files rendered, in a pane beside the chat.
- G2. Make the right file easy to find: grouped by folder, newest first, filterable.
- G3. Stay responsive on large folders and never crash on huge, binary or unreadable files.
- G4. Work on all four surfaces (terminal, desktop, vscode, mobile) with one codebase.

**Non-goals**
- N1. Editing files (read-only viewer).
- N2. Rendering outside the Claude Code pane (no browser, no server in v0.2; see DESIGN for a later option).
- N3. Non-Markdown files (`.mdx`, `.txt`, `.rst`).
- N4. Scanning outside the session working directory.
- N5. Custom Markdown renderer: we use the built-in `<Markdown>` element.

## 2. User stories

- US1. After Claude writes a plan, I open `/md` and read it formatted without leaving the session.
- US2. I filter the list by typing part of a name or path to find a file among many.
- US3. I see the most recently modified files first, so Claude's newest output is at the top.
- US4. I jump to a section of a long document from a table of contents.
- US5. When Claude creates or edits a `.md` file, the list (and open file) updates without my asking.
- US6. If a file is too large or unreadable, I get a clear message, not a broken pane.
- US7. I click a relative link to another `.md` file and it opens in the pane.

## 3. Functional requirements

Command and pane
- FR-1. `/md` is registered at `session.start` and opens a pane with id `md-viewer`.
- FR-2. `/md` when the pane is already open re-focuses it and refreshes the list; it never opens a second pane.
- FR-3. The pane draws on terminal, desktop, vscode and mobile using only elements that exist on all four (`Box`, `Text`, `Button`, `Input`, `Markdown`), with `Input` degrading to a read-only list if a surface does not draw it.

Discovery
- FR-4. Discovery scans the session working directory recursively for files ending `.md` or `.markdown` (case-insensitive), to a maximum depth of 6.
- FR-5. Directories named `node_modules`, `.git`, `.hg`, `.svn`, `dist`, `build`, `out`, `.next`, `.cache`, `target`, `vendor`, `venv`, `.venv`, `__pycache__`, and any directory starting with `.` (except `.claude`) are not entered; `.claude/worktrees` is also skipped (it holds copies of the project).
- FR-6. Symbolic links are not followed (prevents cycles and escapes from the project).
- FR-7. Discovery stops at 2,000 files; when the cap is hit the pane shows "Showing first 2,000 files — narrow with the filter."
- FR-8. An unreadable directory is skipped silently; it never aborts the scan.

File list
- FR-9. Files are grouped under their folder path (project root shown as `./`); folder groups are ordered by their newest file's mtime, descending.
- FR-10. Within a group, files are ordered by mtime descending; ties by name ascending.
- FR-11. Each row shows file name, and a relative age ("2m ago", "3d ago").
- FR-12. Each folder group can be collapsed and expanded; collapsed state persists for the session.
- FR-13. A filter `Input` narrows the list to files whose relative path contains the typed text, case-insensitively; the match updates on every change and an empty filter shows all.
- FR-14. A "Refresh" `Button` rescans and redraws.
- FR-15. A `PostToolUse`/`tool.call` result for `Write`, `Edit` or `MultiEdit` on a Markdown path triggers a rescan; if that file is currently open its view reloads.
- FR-16. The list shows a count: "N files" (or "N of M" while filtered).

Viewing
- FR-17. Selecting a file reads it and renders it with `<Markdown>`; the header shows the relative path, size, and modified time.
- FR-18. If the file text exceeds 100,000 characters, only the first 100,000 are rendered (cut at a line boundary), with a notice: "Truncated — showing first 100,000 of N characters." The notice is outside the `Markdown` text, so it is never itself truncated.
- FR-19. If the file exceeds 4 MiB (the `$.fs.read` limit) it is not read; the pane shows "File too large to display (N MiB)."
- FR-20. If a read fails, or the content contains NUL bytes (binary), the pane shows an error message naming the file and reason; the list stays usable.
- FR-21. An empty file shows "This file is empty."
- FR-22. A table of contents is built from ATX headings (`#`–`###`) outside fenced code blocks; each entry is a `Button`. Shown only when the file has ≥ 3 headings.
- FR-23. Choosing a TOC entry scrolls the pane so that heading is at the top of the window (`$.ui.scroll` on a keyed section). Headings inside fenced code blocks are not split points.
- FR-24. A relative link to another `.md` file inside the project, pressed in the rendered text, opens that file in the pane; `http(s)` links keep the surface's default behaviour; any other link is inert.
- FR-25. A "Back" action returns to the previously viewed file (history of up to 20).

State and persistence
- FR-26. The selected file, filter text, and collapsed folders are held in `$.state` atoms declared in `types/index.d.ts`.
- FR-27. The last selected file is stored in `$.store` and restored when `/md` is next run in the same project, if it still exists.

States
- FR-28. Empty state (no Markdown files): "No Markdown files found in <cwd>." with a Refresh button.
- FR-29. Empty filter result: "No files match '<text>'." with a "Clear filter" button.
- FR-30. On open, the viewer auto-selects the last-viewed file (FR-27) if it still exists, else the newest file. With no files, FR-28 applies.
- FR-31. While scanning, the list shows "Scanning…"; scanning never blocks drawing the previous list.
- FR-32. A file that disappears while selected shows "File no longer exists." and the list refreshes.
- FR-33. Selecting a file scrolls the pane to the top of the viewer; the viewer header has a "↑ List" button that scrolls back to the top of the list.

## 4. Non-functional requirements

- NFR-1. Scan of 10,000 files across 1,000 directories completes in ≤ 2 s on local disk; the UI is drawn (with "Scanning…") within 200 ms of `/md`.
- NFR-2. Scans are cached; filter typing never rescans (filter is in-memory over the cached list).
- NFR-3. A file is read only when selected, never during scan. Scan uses `$.fs.list` metadata (`mtimeMs`, `size`) only.
- NFR-4. Rendered `Markdown` text never exceeds 100,000 characters (the engine's per-drawing total); the TOC, headers and list share the same budget, so the document body is capped at 90,000 characters to leave room.
- NFR-5. No hook throws an unhandled error: every `$.fs` call is wrapped; failures become in-pane messages. A failing hook must not break the session.
- NFR-6. Scope: never reads outside the working directory; relative links are resolved and rejected if they leave it (`..` escape).
- NFR-7. Memory: only the file list (path, size, mtime) is cached, not file contents; at most one file's text is held.
- NFR-9. The list draws at most 300 file rows at once (collapsed folders draw none); beyond that it shows "+N more — refine the filter."
- NFR-8. `claude plugin validate .` passes; `tsc -p .` has no errors; `claude plugin test .` passes.

## 5. UX description

```
┌ Markdown ─────────────────────────────────────┐
│ [Filter: ____________]  12 files  [Refresh]   │
│ ▾ ./                                          │
│     PLAN.md                         2m ago    │
│     README.md                       3d ago    │
│ ▾ docs/                                       │
│     design.md                       1h ago    │
│ ▸ specs/ (3)                                  │
│───────────────────────────────────────────────│
│ docs/design.md · 4.1 KB · 1h ago   [Back]     │
│ Contents: Overview · Goals · API · Risks      │
│───────────────────────────────────────────────│
│ <rendered markdown>                           │
└───────────────────────────────────────────────┘
```

- List on top, viewer below (narrow panes); no side-by-side layout in v0.2.
- Selected row is marked with `>`; the folder groups use `▾`/`▸`.
- Error and empty messages are dim `Text`, one line plus one action button.

## 6. Defaults chosen

- D1. Depth 6, cap 2,000 files (FR-4, FR-7).
- D2. Hidden directories skipped except `.claude` (so `.claude/` plans appear).
- D3. Refresh is manual plus on Write/Edit tool events; no timer polling in v0.2.
- D4. Read-only; no editing, delete or rename.

## 7. Out of scope for this version

Browser view or local server, full-text search across files, `.mdx`, Mermaid or math rendering beyond what `<Markdown>` does, theming.

## 8. Decisions (open questions resolved)

| # | Question | Decision |
|---|----------|----------|
| Q1 | Scan roots | Working directory only (N4, NFR-6) |
| Q2 | Hidden dirs | `.claude` only (FR-5, D2) |
| Q4 | On open | Auto-select last-viewed, else newest (FR-30) |
| Q5 | Refresh | Write/Edit events + manual button; no polling (FR-14, FR-15, D3) |
| Q3 | TOC jump | Real scroll to heading (D5, revised in Phase 2) |
| Q6 | Layout | Default: list above viewer; not asked, change on request (D6) |

D5. (Revised in Phase 2) TOC uses real scrolling: the API has `$.ui.scroll({ to: { key } })`, so the document is drawn as one keyed section per heading. The "render from heading" fallback is dropped.
D6. List above viewer, single column (§5).
