import { expect, test } from 'claude-code/testing'

const PANE = {
  plugin: 'vibe-run',
  component: 'AbovePrompt',
  surface: 'terminal',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: true,
    maxRows: 20,
    bodyColumns: 60,
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

test('a main turn shows the game above the prompt, a subagent turn does not', async ($, on) => {
  on('turn.start', (_, e) => ({ turnId: e.turnId }))

  await $.turn.start({ text: 'sub', turnId: 't0', agentId: 'a1' })
  // Nor does a turn Claude starts by itself, which carries no typed text.
  await $.turn.start({ text: '', turnId: 't00' })
  const hidden = await $.ui.mount(PANE)
  expect(await hidden.find({ key: 'keys' })).toBeUndefined()
  await hidden.unmount()

  await $.turn.start({ text: 'build it', turnId: 't1' })
  const shown = await $.ui.mount(PANE)
  expect(await shown.find({ key: 'keys' })).toBeDefined()
  await shown.unmount()
})

// Every other test plays with the game already on screen.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const play = async ($: any, on: any) => {
  on('turn.start', (_: unknown, e: { turnId: string }) => ({ turnId: e.turnId }))
  await $.turn.start({ text: 'build it', turnId: 't1' })

  return $.ui.mount(PANE)
}

test('a run that hits a bug ends, and the score is kept', async ($, on) => {
  const stored: Record<string, unknown> = {}
  on('store.set', (_, e) => {
    stored[e.key] = e.value

    return { value: undefined }
  })

  const ui = await play($, on)
  expect((await ui.find({ type: 'Text', text: /SPACE to start/, in: 'game' }))?.text).toMatch(
    /SPACE to start/,
  )

  // Start, then never jump: the first obstacle ends the run.
  await ui.key({ key: ' ', in: 'game' })
  await ui.advance(70 * 400)

  expect(await ui.find({ type: 'Text', text: /Rank:/, in: 'game' })).toBeDefined()
  expect(await ui.find({ key: 'brag' })).toBeDefined()
  expect(typeof stored.best).toBe('number')
  await ui.unmount()
})

test('space typed into the keys field starts the game', async ($, on) => {
  const ui = await play($, on)
  await ui.input({ key: 'keys', text: ' ', kind: 'change' })
  await ui.advance(200)

  expect(await ui.find({ type: 'Text', text: /SPACE to start/, in: 'game' })).toBeUndefined()
  await ui.unmount()
})

test('j and f typed into the keys field reach the game', async ($, on) => {
  const ui = await play($, on)
  await ui.input({ key: 'keys', text: ' ', kind: 'change' })
  await ui.advance(100)
  await ui.input({ key: 'keys', text: 'j', kind: 'change' })
  await ui.advance(32)
  // Ducking draws the runner on one row.
  expect(await ui.find({ type: 'Text', text: /▄◉╼/, in: 'game' })).toBeDefined()

  await ui.input({ key: 'keys', text: 'f', kind: 'change' })
  await ui.advance(32)
  expect(await ui.find({ type: 'Text', text: /─►/, in: 'game' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /AMMO ●●○/, in: 'game' })).toBeDefined()
  await ui.unmount()
})

test('j in the air dashes the runner forward', async ($, on) => {
  const ui = await play($, on)
  await ui.input({ key: 'keys', text: ' ', kind: 'change' })
  await ui.advance(50)
  await ui.input({ key: 'keys', text: ' ', kind: 'change' })
  await ui.advance(200)
  await ui.input({ key: 'keys', text: 'j', kind: 'change' })
  await ui.advance(260)

  // Landed in a duck, well ahead of the home column (5).
  // Each row is drawn as runs: the blank run before the runner is its column.
  const runs = await ui.findAll({ type: 'Text', in: 'game' })
  const at = runs.findIndex((run: { text: string }) => run.text.includes('▄◉╼'))
  expect(at).toBeGreaterThan(0)
  expect(runs[at - 1]?.text.length).toBeGreaterThan(10)
  await ui.unmount()
})

test('a tool Claude runs shows up on the track', async ($, on) => {
  on('tool.call', () => ({ result: 'ok' }))

  const ui = await play($, on)
  await ui.input({ key: 'keys', text: ' ', kind: 'change' })
  await ui.advance(100)
  await $.tool.call({ tool: 'Bash', command: 'ls' })
  // The next press redraws the pane with the new tool.
  await ui.input({ key: 'keys', text: 'f', kind: 'change' })
  await ui.advance(500)

  expect(await ui.find({ type: 'Text', text: /▐Bas/, in: 'game' })).toBeDefined()
  await ui.unmount()
})

test('a long run with every key spammed never breaks the game', async ($, on) => {
  const ui = await play($, on)

  for (let i = 0; i < 400; i += 1) {
    await ui.input({ key: 'keys', text: [' ', 'j', 'f', ' '][i % 4] ?? ' ', kind: 'change' })
    await ui.advance(150)
  }

  expect(await ui.find({ type: 'Text', text: /LOC \d+/, in: 'game' })).toBeDefined()
  await ui.unmount()
})

test('space at an empty prompt starts the game and is not typed', async ($, on) => {
  on('prompt.edit', (_: unknown, e: { text: string; inputText: string }) => ({
    text: e.text + e.inputText,
    cursor: (e.text + e.inputText).length,
  }))
  on('turn.start', (_: unknown, e: { turnId: string }) => ({ turnId: e.turnId }))
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const prompt = $.prompt as any
  const key = (text: string, inputText: string): Promise<{ text: string }> =>
    prompt.edit({ origin: { kind: 'composer' }, text, cursor: text.length, start: text.length, end: text.length, inputText })

  // Hidden: every key types.
  expect((await key('', ' ')).text).toBe(' ')

  await $.turn.start({ text: 'build it', turnId: 't1' })
  const ui = await $.ui.mount(PANE)
  // Before a run, a letter still types, and SPACE is the game's.
  expect((await key('', 'f')).text).toBe('f')
  expect((await key('', ' ')).text).toBe('')
  await ui.advance(100)
  expect(await ui.find({ type: 'Text', text: /SPACE to start/, in: 'game' })).toBeUndefined()

  // During the run f shoots; in a prompt already begun it types.
  expect((await key('', 'f')).text).toBe('')
  // A wrong key during the run is dropped, not typed: typed, it would take
  // the keyboard from the game.
  expect((await key('', 'h')).text).toBe('')
  // Keys that arrive late and all at once are still the game's.
  expect((await key('', '   jj f  jf ')).text).toBe('')
  // A stray character already in the box is cleared, not typed after.
  expect((await key('d', ' ')).text).toBe('')
  // A paste is left alone.
  expect((await key('', 'please refactor the parser module')).text).toBe('please refactor the parser module')
  await ui.unmount()
})

test('the game pauses while Claude waits on a permission prompt', async ($, on) => {
  on('classic.PermissionRequest', () => ({}))
  on('tool.call', () => ({ result: 'ok' }))
  const ui = await play($, on)
  await ui.input({ key: 'keys', text: ' ', kind: 'change' })
  await ui.advance(100)

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await ($.classic as any).PermissionRequest({ tool_name: 'Bash', tool_input: {} })
  await ui.input({ key: 'keys', text: 'f', kind: 'change' })
  expect(await ui.find({ type: 'Text', text: /PAUSED/, in: 'game' })).toBeDefined()
  // Held still: far longer than a run survives untouched, and it is not over.
  await ui.advance(20000)
  expect(await ui.find({ type: 'Text', text: /Rank:/, in: 'game' })).toBeUndefined()

  // The prompt is answered and the tool runs: the pause lifts.
  await $.tool.call({ tool: 'Bash', command: 'ls' })
  await ui.input({ key: 'keys', text: 'f', kind: 'change' })
  expect(await ui.find({ type: 'Text', text: /PAUSED/, in: 'game' })).toBeUndefined()
  await ui.unmount()
})
