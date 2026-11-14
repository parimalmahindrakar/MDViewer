import type { Register } from 'claude-code'

const PANE = 'md-viewer'

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'md',
      description: "Open a pane that renders this project's markdown files",
    })
    return next(e)
  })

  on('command.run', { command: 'md' }, async $ => {
    await $.ui.open({ id: PANE, title: 'Markdown' })
    return { text: 'Markdown pane opened.' }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    return (
      <Box flexDirection="column">
        <Text>Markdown</Text>
      </Box>
    )
  })
}
