import { expect, test } from 'claude-code/testing'

const PANE = {
  plugin: 'md-viewer',
  component: 'Pane',
  requestId: 'md-viewer',
  props: {
    title: 'Markdown',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const

// T1 (NFR-8): the pane draws on every surface.
test('the pane draws its title on every surface', async ($, on) => {
  on('state.get', () => ({ value: { value: undefined, version: 0 } }))
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const t = await ui.find({ type: 'Text', text: /Markdown/ })
    expect(t?.text).toMatch(/Markdown/)
    await ui.unmount()
  }
})
