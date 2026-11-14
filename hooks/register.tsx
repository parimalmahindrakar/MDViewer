import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { ServerState } from '../types'

const PANE = 'md-viewer'
const PREFERRED_PORT = '4747'

// The atom lives in this file: the engine's state scan reads atoms only from
// the file that uses them. Bump the shape tag when ServerState changes.
const server = atom(
  { plugin: 'md-viewer', key: 'server' } as const,
  { status: 'stopped', url: '', message: '' } as ServerState,
  { shape: 'server-1' },
)

type Engine = EngineInterface

// One server per session. A module variable: a hot reload ends the child with
// the module, and the next /md starts a fresh one.
let starting: Promise<ServerState> | undefined

// Starts `node server/server.mjs <root>` and resolves once it prints READY.
function startServer($: Engine, root: string): Promise<ServerState> {
  if (starting) return starting
  starting = new Promise<ServerState>(resolve => {
    let settled = false
    const done = (state: ServerState) => {
      void update($, server, () => state)
      if (!settled) {
        settled = true
        resolve(state)
      }
    }
    void update($, server, () => ({ status: 'starting', url: '', message: '' }))
    void (async () => {
      let errText = ''
      try {
        const child = $.process.spawn({
          argv: ['node', `${$.plugin.root}/server/server.mjs`, root, PREFERRED_PORT],
          cwd: root,
        })
        for await (const piece of child) {
          if (!('stream' in piece)) continue
          const ready = /READY (http:\/\/\S+)/.exec(piece.text)
          if (ready?.[1]) done({ status: 'running', url: ready[1], message: '' })
          else if (piece.stream === 'stderr') errText = (errText + piece.text).slice(-400)
        }
        done({
          status: 'error',
          url: '',
          message: errText.trim() || 'The server stopped. Run /md to start it again.',
        })
      } catch (err) {
        const text = err instanceof Error ? err.message : String(err)
        done({
          status: 'error',
          url: '',
          message: `Could not start the server (is Node.js installed?): ${text}`.slice(0, 400),
        })
      } finally {
        starting = undefined
      }
    })()
  })
  return starting
}

// Best effort: try the platform's opener; WSL uses the Windows browser.
async function openBrowser($: Engine, url: string): Promise<boolean> {
  const wsl = await $.env.get('WSL_DISTRO_NAME')
  const attempts: string[][] = wsl
    ? [['wslview', url], ['cmd.exe', '/c', 'start', '', url]]
    : [['xdg-open', url], ['open', url]]
  for (const argv of attempts) {
    try {
      const r = await $.process.run(argv, { timeoutMs: 8000 })
      if (r.exitCode === 0) return true
    } catch {
      // try the next opener
    }
  }
  return false
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'md',
      description: "Start the markdown viewer and open this project's .md files in your browser",
    })
    return next(e)
  })

  on('command.run', { command: 'md' }, async $ => {
    const root = await $.session.root()
    let state = await read($, server)
    if (state.status !== 'running') {
      state = await Promise.race([
        startServer($, root),
        $.clock.sleep(10000).then(() => ({ status: 'error', url: '', message: 'The server did not start within 10 s.' }) as ServerState),
      ])
    }
    void $.ui.open({ id: PANE, title: 'Markdown' })
    if (state.status !== 'running') {
      return { text: `Markdown viewer failed: ${state.message}` }
    }
    const opened = await openBrowser($, state.url)
    return {
      text: opened
        ? `Markdown viewer running at ${state.url} (opened in your browser).`
        : `Markdown viewer running at ${state.url} — open that address in your browser.`,
    }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Link, Button } = $.ui.resolve(e)
    const state = await read($, server)
    return (
      <Box flexDirection="column" gap={1}>
        {state.status === 'running' ? (
          <Box flexDirection="column">
            <Text>Markdown viewer is running.</Text>
            <Link href={state.url} label={state.url} />
          </Box>
        ) : state.status === 'starting' ? (
          <Text dimColor>Starting the server…</Text>
        ) : state.status === 'error' ? (
          <Text>{state.message}</Text>
        ) : (
          <Text dimColor>Not running. Run /md to start it.</Text>
        )}
        <Text dimColor>Serves the .md files of this project, read-only, on this computer only.</Text>
        {state.status === 'running' && (
          <Button key="open" label="Open in browser" onPress={() => { void openBrowser($, state.url) }} />
        )}
      </Box>
    )
  })
}
