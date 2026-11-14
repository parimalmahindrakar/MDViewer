# md-viewer — Design v2.0 (implements SPEC v2.0)

```
hooks/register.tsx   /md command, spawns the server, opens the browser, status pane
server/server.mjs    zero-dependency Node server (scan, file, raw, static)
web/index.html app.js style.css   browser UI (no inline script)
web/vendor/marked.umd.js purify.min.js   vendored renderer + sanitiser
types/index.d.ts     PluginState contract: md-viewer.server {status,url,message}
```

**Plugin flow.** `command.run` → read `server` atom; if not running, `startServer` spawns `node <$.plugin.root>/server/server.mjs <root> 4747` with `$.process.spawn` (child lives while the stream loop runs, i.e. for the module's life), waits for the line `READY <url>` (10 s limit), writes the atom; then `openBrowser` tries `wslview`, `cmd.exe /c start` (WSL) or `xdg-open`/`open`. The atom lives in `register.tsx` (state scan limitation).

**Server.** Plain `http` on 127.0.0.1; Host-header allow-list (DNS rebinding); `safe()` resolves and `realpath`s every path and requires it inside the root; read-only; CSP `default-src 'self'`, images from self/data/https; polls parent pid every 5 s and exits if orphaned.

**Browser.** `marked.parse` → `DOMPurify.sanitize` → post-process (ids, TOC, link/image rewriting). Live refresh by polling `/api/files` every 3 s (no file watcher: unreliable on `/mnt/c`, WSL).

**Risks.** R1 `node` not on PATH for Claude Code → error message. R2 Windows browser cannot reach WSL localhost (needs WSL localhost forwarding, default on) → URL shown to copy. R3 another process holds 4747 → falls back to a random port. R4 `$.process.spawn` / `$.plugin.root` behaviour is verified only by validate+tsc, not in a live session. R5 Markdown with hostile HTML → DOMPurify + CSP. R6 child outlives Claude Code → ppid watchdog.
