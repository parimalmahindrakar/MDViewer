import { expect, mock, test } from 'claude-code/testing'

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

const RUN = { command: 'md', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } } as const

const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const


// Seeds md-viewer state: values are stored with the shape tag the atoms use.
function seed(on: any, values: Record<string, unknown>) {
  on('state.get', (_: unknown, e: { plugin: string; key: string }) => {
    if (e.plugin === 'md-viewer' && e.key in values) {
      return { value: { value: { shape: `${e.key}-1`, value: values[e.key] }, version: 1 } }
    }
    return { value: { value: undefined, version: 0 } }
  })
  on('session.root', () => ({ value: '/proj' }))
}

// T1 (NFR-8)
test('the pane draws on every surface', async ($, on) => {
  seed(on, { scan: 'idle', files: [] })
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ type: 'Text' })).toBeTruthy()
    await ui.unmount()
  }
})

// FR-1, FR-2
test('/md is registered and opens one pane id, every run', async ($, on) => {
  mock.clock(on)
  mock.store(on)
  const registered: string[] = []
  const opens: string[] = []
  on('command.register', (_, e) => { registered.push(e.name); return { value: { command: e.name } } })
  on('ui.open', (_, e) => { opens.push(e.id); return { value: { isPlaced: true } } })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.root', () => ({ value: '/proj' }))
  on('fs.list', () => ({ value: [] }))

  await $.session.start({ cwd: '/proj', surface: 'terminal', isInteractive: true })
  expect(registered).toEqual(['md'])

  const a = await $.command.run(RUN)
  const b = await $.command.run(RUN)
  expect(opens).toEqual(['md-viewer', 'md-viewer'])
  expect(a.text).toBe('Markdown pane opened.')
  expect(b.text).toBe('Markdown pane opened.')
})

// R10
test('/md says so when the pane is not drawn', async ($, on) => {
  mock.clock(on)
  mock.store(on)
  on('ui.open', () => ({ value: { isPlaced: false, reason: 'too narrow' } }))
  on('session.root', () => ({ value: '/proj' }))
  on('fs.list', () => ({ value: [] }))
  const r = await $.command.run(RUN)
  expect(r.text).toContain('not shown')
  expect(r.text).toContain('too narrow')
})

// FR-28
test('empty state on every surface, with a Refresh button', async ($, on) => {
  seed(on, { scan: 'idle', files: [] })
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /No Markdown files found in \/proj/ }))?.text)
      .toBe('No Markdown files found in /proj.')
    expect(await ui.find({ key: 'refresh' })).toBeTruthy()
    await ui.unmount()
  }
})

// FR-31
test('scanning state shows "Scanning…" and no empty message', async ($, on) => {
  seed(on, { scan: 'scanning', files: [] })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: 'Scanning…' })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /No Markdown files/ })).toBeFalsy()
  await ui.unmount()
})
