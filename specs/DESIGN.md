# md-viewer — Design v2.0 (implements SPEC v2.0)

```
hooks/register.tsx   /md command, spawns the server, replies with the URL (no pane, no state)
server/server.mjs    zero-dependency Node server (scan, file, raw, static)
web/index.html app.js style.css   browser UI (no inline script)
web/vendor/marked.umd.js purify.min.js   vendored renderer + sanitiser
```

**Plugin flow.** `command.run` → read `server` atom; if not running, `startServer` spawns `node <$.plugin.root>/server/server.mjs <root> 4747` with `$.process.spawn` (child lives while the stream loop runs, i.e. for the module's life), waits for the line `READY <url>` (10 s limit), keeps the URL in a module variable and replies "Please see your md files at <url>".

**Server.** Plain `http` on 127.0.0.1; Host-header allow-list (DNS rebinding); `safe()` resolves and `realpath`s every path and requires it inside the root; read-only; CSP `default-src 'self'`, images from self/data/https; polls parent pid every 5 s and exits if orphaned.

**Browser (v2.1).** Vanilla JS, no build step; design tokens from the obsidian-clone `MDStackFrontend` (index.css). Server adds a content cache (≤ 64 MiB, keyed by path+mtime) behind `/api/search` and `/api/backlinks`. Wikilinks are rewritten to `#wikilink/<target>` before `marked` and resolved client-side from the file list. Verified with a jsdom smoke run against the real server (tree, render, wikilinks, backlinks, search+highlight, quick switcher, theme, source view, pin, relative links).

**Browser (v2.0 base).** `marked.parse` → `DOMPurify.sanitize` → post-process (ids, TOC, link/image rewriting). Live refresh by polling `/api/files` every 3 s (no file watcher: unreliable on `/mnt/c`, WSL).

**Risks.** R1 `node` not on PATH for Claude Code → error message. R2 Windows browser cannot reach WSL localhost (needs WSL localhost forwarding, default on). R3 another process holds 4747 → falls back to a random port. R4 `$.process.spawn` / `$.plugin.root` behaviour is verified only by validate+tsc, not in a live session. R5 Markdown with hostile HTML → DOMPurify + CSP. R6 child outlives Claude Code → ppid watchdog.
