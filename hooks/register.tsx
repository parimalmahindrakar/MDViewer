import type { EngineInterface, Register } from 'claude-code'

const PREFERRED_PORT = '4747'

type Engine = EngineInterface
type Started = { url: string } | { error: string }

// One server per session. Module variables: a hot reload ends the child with
// the module, and the next /md starts a fresh one.
let url: string | undefined
let starting: Promise<Started> | undefined

// Starts `node server/server.mjs <root>` and resolves once it prints READY.
function startServer($: Engine, root: string): Promise<Started> {
  if (starting) return starting
  starting = new Promise<Started>(resolve => {
    let settled = false
    const done = (r: Started) => {
      if (settled) return
      settled = true
      resolve(r)
    }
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
          if (ready?.[1]) {
            url = ready[1]
            done({ url })
          } else if (piece.stream === 'stderr') {
            errText = (errText + piece.text).slice(-400)
          }
        }
        done({ error: errText.trim() || 'The server stopped.' })
      } catch (err) {
        const text = err instanceof Error ? err.message : String(err)
        done({ error: `Could not start the server (is Node.js installed?): ${text}`.slice(0, 400) })
      } finally {
        url = undefined
        starting = undefined
      }
    })()
  })
  return starting
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'md',
      description: "Start the markdown viewer for this project (served on localhost)",
    })
    return next(e)
  })

  on('command.run', { command: 'md' }, async $ => {
    if (url) return { text: `Please see your md files at ${url}` }
    const root = await $.session.root()
    const result = await Promise.race([
      startServer($, root),
      $.clock.sleep(10000).then((): Started => ({ error: 'The server did not start within 10 s.' })),
    ])
    if ('error' in result) return { text: `Markdown viewer failed: ${result.error}` }
    return { text: `Please see your md files at ${result.url}` }
  })
}
