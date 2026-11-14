import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import { sanitize } from './lib/format'

const PANE = 'md-viewer'

// One atom per PluginState key. They live in this file: the engine's state
// scan reads atoms only from the file that uses them. Bump the shape tag when a value's shape
// changes: a value stored under another tag reads as the initial.
export const opened = atom({ plugin: 'md-viewer', key: 'opened' } as const, false, { shape: 'opened-1' })
export const files = atom({ plugin: 'md-viewer', key: 'files' } as const, [], { shape: 'files-1' })
export const scanState = atom({ plugin: 'md-viewer', key: 'scan' } as const, 'idle', { shape: 'scan-1' })
export const capped = atom({ plugin: 'md-viewer', key: 'capped' } as const, false, { shape: 'capped-1' })
export const selected = atom({ plugin: 'md-viewer', key: 'selected' } as const, '', { shape: 'selected-1' })
export const doc = atom({ plugin: 'md-viewer', key: 'doc' } as const, null, { shape: 'doc-1' })
export const filter = atom({ plugin: 'md-viewer', key: 'filter' } as const, '', { shape: 'filter-1' })
export const collapsed = atom({ plugin: 'md-viewer', key: 'collapsed' } as const, [], { shape: 'collapsed-1' })
export const history = atom({ plugin: 'md-viewer', key: 'history' } as const, [], { shape: 'history-1' })

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'md',
      description: "Open a pane that renders this project's markdown files",
    })
    return next(e)
  })

  // FR-1, FR-2: one pane id, so a second run reuses the open pane.
  on('command.run', { command: 'md' }, async $ => {
    await update($, opened, () => true)
    await update($, scanState, () => 'scanning')
    const result = await $.ui.open({ id: PANE, title: 'Markdown', focus: true })
    if (!result.isPlaced) {
      return {
        text: `Markdown pane is open but not shown (${result.reason}). Widen the window and run /md again.`,
      }
    }
    return { text: 'Markdown pane opened.' }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const scan = await read($, scanState)
    const list = await read($, files)
    const root = await $.session.root()

    return (
      <Box flexDirection="column" gap={1}>
        <Box>
          <Button
            key="refresh"
            label="Refresh"
            onPress={() => update($, scanState, () => 'scanning')}
          />
        </Box>
        {scan === 'scanning' ? (
          <Text dimColor>Scanning…</Text>
        ) : list.length === 0 ? (
          <Text dimColor>{`No Markdown files found in ${sanitize(root)}.`}</Text>
        ) : (
          <Text>{`${list.length} files`}</Text>
        )}
      </Box>
    )
  })
}
