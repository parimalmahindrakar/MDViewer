# md-viewer — Specification v2.1

**v2.0 pivot (user decision):** the viewer is a **local web server shown in the browser**, not a pane. Supersedes v1.x (pane list/viewer, FR-1…33). There is no pane.

## Goals / non-goals
- G1. `/md` starts a local web server for the current project and prints its address.
- G2. Browser shows the project's `.md` files rendered nicely: folder groups, newest first, filter, table of contents, relative links and images, live refresh.
- G3. Safe by default: read-only, localhost only, project folder only.
- Non-goals: editing; non-Markdown files; remote access; Mermaid/math; `npx markserv` (replaced by a bundled server, no downloads).

## Requirements
Plugin
- FR-1. `/md` is registered at `session.start`.
- FR-2. `/md` starts `node server/server.mjs <session root>` once per session; a later `/md` reuses the running server.
- FR-3. `/md` replies in the chat with "Please see your md files at <url>". No browser is opened automatically and there is no pane (user decision: the pane was removed).
- FR-4. The child process ends with the session, or within ~5 s if Claude Code exits.
- FR-5. A start failure (no Node, port error, crash, 10 s timeout) is reported as a chat message, never a crash.

Server
- FR-6. Binds `127.0.0.1` only; prefers port 4747, falls back to a free port.
- FR-7. `GET /api/files` lists `.md`/`.markdown` files (path, size, mtime) of the root: depth ≤ 6, ≤ 2,000 files, ≤ 5,000 dirs, `capped` flag; ignores `node_modules .git .hg .svn dist build out .next .cache target vendor venv .venv __pycache__` and dot-dirs except `.claude`, and `.claude/worktrees`; symlinks not followed; unreadable dirs skipped.
- FR-8. `GET /api/file?path=` returns one Markdown file; 404 for non-Markdown, missing, or anything outside the root (including via symlink); 413 over 10 MiB; 415 for binary.
- FR-9. `GET /raw?path=` serves only images (png jpg gif webp svg) inside the root.
- FR-10. Only GET/HEAD (405 otherwise); requests whose Host is not `127.0.0.1:<port>` or `localhost:<port>` get 403; static files come only from `web/`; CSP forbids inline script.

Browser UI
- FR-11. Sidebar: nested folder tree (collapsible, state remembered, expand/collapse all), a Recent section (newest 6), a Pinned section, relative age and a pulsing dot for just-updated files, file count (cap noted); resizable (drag, double-click resets) and hideable.
- FR-12. Search box: file names ranked (exact > prefix > contains > path > fuzzy) and, from 2 characters, full-text matches with snippets (`GET /api/search`, ≤ 60 files, files ≤ 1 MiB); clicking a hit opens the file with the term highlighted (`n`/`N` step through matches); empty/no-match states shown.
- FR-13. Selecting a file renders it (GFM: tables, task lists, code, images) via vendored `marked`, sanitised with vendored `DOMPurify`; no CDN, works offline.
- FR-14. Heading anchors and an "On this page" table of contents (≥ 3 headings) that scrolls to the heading.
- FR-15. Relative `.md` links open in the viewer (links escaping the root are inert); `#anchor` links scroll; external links open in a new tab with `noopener`; relative images load via `/raw`.
- FR-16. The URL hash holds the open file (`#/path`); the last file is remembered (localStorage); on load: hash, else last, else newest.
- FR-17. Live refresh: the list and open file are re-polled every 2.5 s; a changed file reloads keeping scroll; a deleted file shows "File no longer exists."; Refresh button rescans.
- FR-19. Tabs for open files (max 12, middle-click/× closes), back/forward history, breadcrumb, reading progress bar, back-to-top button.
- FR-20. Quick switcher (Ctrl/Cmd+K) with ranked results and keyboard navigation; keyboard shortcuts for sidebar, outline, theme, source view, pin, copy path, scrolling, tabs; a shortcuts help dialog (`?`).
- FR-21. `[[wikilinks]]` (`[[A]]`, `[[A|alias]]`, `[[A#Heading]]`) resolve by file name and open in the viewer; unresolved ones are marked. A "Linked mentions" section lists files linking to the open one (`GET /api/backlinks`: wikilinks and relative links).
- FR-22. Outline panel with scroll-spy highlighting; heading hover shows a copy-link anchor.
- FR-23. Code blocks: syntax highlighting (vendored highlight.js), language label, Copy button; mermaid diagrams (vendored, lazy-loaded); `> [!note]` callouts; images open in a lightbox.
- FR-24. Dark/light theme (OS default, toggle remembered) using the MDStack palette (warm dark, amber accent, teal links); reading settings: font (sans/serif/mono), text size, page width; source (raw) view; pin files; toasts for actions and file updates.
- FR-18. Errors (too large, binary, unreadable, empty file) show a message, never a blank page; light/dark follows the OS.

Non-functional
- NFR-1. No runtime dependencies beyond Node ≥ 18 on PATH; vendored libs: marked 12.0.2, DOMPurify 3.4.17, highlight.js 11.12.0, mermaid 10.9.1.
- NFR-2. Scan of the 2,000-file cap completes quickly; the server only lists metadata, reads a file only on request.
- NFR-3. `claude plugin validate .` passes; type-check clean.

## Decisions
Scan working directory only; `.claude` included; auto-open last/newest; refresh by polling (browser) — all carried from v1. **Testing:** the user ordered all tests removed (T8); verification is by validate, type-check and running the server (curl).
