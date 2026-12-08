import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Feed, GameProps, Scores, Taps } from '../types'

// The side pane the game used to live in: closed if an earlier version left
// one open.
const OLD_PANE = 'vibe-run'
// The game's rows besides its air: the score, the ground's two, the message,
// the key.
const FRAME_ROWS = 5

const isWorking = atom({ plugin: 'vibe-run', key: 'isWorking' } as const, false)
const isOff = atom({ plugin: 'vibe-run', key: 'isOff' } as const, false)
// Whether the game is on screen, in the band above the prompt.
const isShown = atom({ plugin: 'vibe-run', key: 'isShown' } as const, false)
// True from a run's start to its death: the prompt's keys play only then.
const isRunning = atom({ plugin: 'vibe-run', key: 'isRunning' } as const, false)
// When the last run ended, on the host's clock; 0 before any has.
const overAt = atom({ plugin: 'vibe-run', key: 'overAt' } as const, 0)
// When the running game last said it was alive, on the host's clock. A run
// that stops saying so (its band hidden, its drawing lost) stops owning the
// keyboard a few seconds later, so the prompt can never be locked out.
const aliveAt = atom({ plugin: 'vibe-run', key: 'aliveAt' } as const, 0)
// A prompt this short, during a run, is strays and not a draft.
const STRAY_LENGTH = 16
const ALIVE_FOR = 6000
// True while Claude is waiting on the person: a permission prompt or a
// question is up. The game holds still until it is answered.
const isPaused = atom({ plugin: 'vibe-run', key: 'isPaused' } as const, false)
// The tools that are themselves a question to the person.
const QUESTION_TOOLS: readonly string[] = ['AskUserQuestion', 'ExitPlanMode']
// Counts of presses: the game acts when it sees a count change. One value,
// so a press costs one write and one read.
const NO_TAPS: Taps = { jumps: 0, dives: 0, shots: 0 }
const taps = atom({ plugin: 'vibe-run', key: 'taps' } as const, NO_TAPS)
// The last tool Claude ran, so the game can put it on the track.
const NO_FEED: Feed = { feedSeq: 0, feedTool: '', isFeedFailed: false }
const feed = atom({ plugin: 'vibe-run', key: 'feed' } as const, NO_FEED)
// The last death, drawn as text, for the brag.
const scene = atom({ plugin: 'vibe-run', key: 'scene' } as const, '')
const NO_SCORES: Scores = { best: 0, last: 0, rank: '' }
const scores = atom({ plugin: 'vibe-run', key: 'scores' } as const, NO_SCORES, {
  shape: 'scores-1',
})

const NEWLINE = String.fromCharCode(10)

const brag = (s: Scores, picture: string): string =>
  [
    `I shipped ${s.last} LOC in Vibe Run while Claude wrote my actual code.`,
    picture,
    `Rank: ${s.rank}. Best: ${s.best}.`,
  ]
    .filter(part => part !== '')
    .join(NEWLINE)

// A short name for a tool: an MCP tool's last part, cut to fit a block.
const labelOf = (tool: string): string =>
  (tool.split('__').pop() ?? tool).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 8) || 'tool'

// The host's clock, or 0 where there is none: the score matters more than
// knowing when it was made.
const clockOf = async ($: { clock: { now: () => Promise<number> } }): Promise<number> => {
  try {
    return await $.clock.now()
  } catch {
    return 0
  }
}

// Whether a run is going right now: it has started, has not ended, and has
// been heard from lately.
const isRunningNow = async (
  $: Parameters<typeof clockOf>[0] & Parameters<typeof read>[0],
): Promise<boolean> => {
  if (!(await read($, isRunning))) {
    return false
  }

  const now = await clockOf($)
  const heard = await read($, aliveAt)

  return now === 0 || heard === 0 || now - heard < ALIVE_FOR
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'vibe-run',
      description: 'Play Vibe Run (add "off" or "on" to stop or resume auto-open)',
    })
    const best = Number((await $.store.get('best')) ?? 0) || 0
    await update($, scores, s => ({ ...s, best: Math.max(s.best, best) }))
    const off = (await $.store.get('isOff')) === true
    await update($, isOff, () => off)

    try {
      await $.ui.close({ id: OLD_PANE })
    } catch {
      // No pane was open.
    }

    return next(e)
  })

  on('command.run', { command: 'vibe-run' }, async ($, e) => {
    const arg = e.args.trim().toLowerCase()

    if (arg === 'off' || arg === 'on') {
      await update($, isOff, () => arg === 'off')
      await $.store.set('isOff', arg === 'off')

      if (arg === 'off') {
        await update($, isShown, () => false)
      }

      return {
        text:
          arg === 'off'
            ? 'Vibe Run will stay closed. /vibe-run opens it by hand.'
            : 'Vibe Run opens whenever Claude starts working.',
      }
    }

    await update($, isShown, () => true)
    await update($, isRunning, () => false)

    return {
      text: 'Vibe Run is above the prompt. SPACE = jump, J = duck, F = shoot, Q = quit. Press SPACE to start.',
    }
  })

  on('turn.start', async ($, e, next) => {
    // Subagent turns start and end inside the main one.
    if (e.agentId !== undefined) {
      return next(e)
    }

    await update($, isWorking, () => true)

    // Only a prompt the person typed opens the game. A turn Claude starts by
    // itself, to carry on after a background task or a notification, has no
    // text, and opening on it would pop the game up as the work finishes.
    if (e.text.trim() !== '' && !(await read($, isOff))) {
      await update($, isShown, () => true)
    }

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    await update($, isWorking, () => false)
    await update($, isPaused, () => false)

    return next(e)
  })

  // Every tool the main loop runs shows up in the game; one that fails
  // sends a bug storm. The call itself is passed on untouched.
  on('tool.call', async ($, e, next) => {
    try {
      // A question to the person: the game waits for the answer.
      if (QUESTION_TOOLS.includes(String(e.tool)) && (await read($, isShown))) {
        await update($, isPaused, () => true)
      }
    } catch {
      // The game is not worth a tool call.
    }

    const ran = await next(e)

    try {
      // Answered, refused or finished: whatever was asked is settled.
      if (await read($, isPaused)) {
        await update($, isPaused, () => false)
      }

      if (e.agentId === undefined && (await read($, isShown))) {
        const result = ran as { deny?: unknown; isError?: unknown }
        const isFeedFailed = result.deny === undefined && result.isError === true
        const feedTool = labelOf(String(e.tool))
        await update($, feed, f => ({ feedSeq: f.feedSeq + 1, feedTool, isFeedFailed }))
      }
    } catch {
      // The game is not worth a tool call.
    }

    return ran
  })

  // A permission prompt is about to be shown: the game pauses. The request
  // itself is passed on untouched; this only listens.
  on('classic.PermissionRequest', async ($, e, next) => {
    try {
      if (await read($, isShown)) {
        await update($, isPaused, () => true)
      }
    } catch {
      // The game is not worth a permission prompt.
    }

    return next(e)
  })

  // A tool starts to run once its call is allowed: the prompt was answered.
  on('tool.run', async ($, e, next) => {
    try {
      if (!QUESTION_TOOLS.includes(String(e.tool)) && (await read($, isPaused))) {
        await update($, isPaused, () => false)
      }
    } catch {
      // The game is not worth a tool call.
    }

    return next(e)
  })

  on('ui.message', async ($, e, next) => {
    const data = e.data as {
      type?: unknown
      score?: unknown
      rank?: unknown
      scene?: unknown
      death?: unknown
    }

    if (data?.type === 'hide') {
      await update($, isShown, () => false)
      await update($, isRunning, () => false)
    }

    if (data?.type === 'start' || data?.type === 'alive') {
      const now = await clockOf($)
      await update($, aliveAt, () => now)
      await update($, isRunning, () => true)
    }

    if (data?.type === 'over') {
      await update($, isRunning, () => false)
      const now = await clockOf($)
      await update($, overAt, () => now)
    }

    if (data?.type === 'over' && typeof data.score === 'number') {
      const score = Math.max(0, Math.floor(data.score))
      const rank = typeof data.rank === 'string' ? data.rank : ''
      const before = await read($, scores)
      const best = Math.max(before.best, score)
      await update($, scores, () => ({ best, last: score, rank }))
      const picture = [data.scene, data.death]
        .filter((part): part is string => typeof part === 'string' && part !== '')
        .join(NEWLINE)
        .slice(0, 2000)
      await update($, scene, () => picture)

      if (best > before.best) {
        await $.store.set('best', best)
      }
    }

    return next(e)
  })

  // The game plays from the prompt itself, with no click. At an empty prompt
  // SPACE starts a run and q quits; during a run every key belongs to the
  // game, so nothing lands in the prompt by accident.
  on('prompt.edit', async ($, e, next) => {
    const typed = e.inputText.toLowerCase()

    // A deletion or a cursor move, or a real draft already in the box, is
    // never the game's.
    if (typed === '' || e.text.length > STRAY_LENGTH) {
      return next(e)
    }

    if (!(await read($, isShown))) {
      return next(e)
    }

    // Paused for a question: the keyboard is the person's, to answer with.
    if (await read($, isPaused)) {
      return next(e)
    }

    const isGameKeys = /^[ jkfq]+$/.test(typed)

    if (!(await isRunningNow($))) {
      if (e.text !== '' || typed.length > 8 || typed.includes(NEWLINE)) {
        return next(e)
      }

      const consumed = { text: e.text, cursor: e.cursor }

      if (typed === 'q') {
        await update($, isShown, () => false)

        return consumed
      }

      if (typed.trim() === '') {
        // SPACE starts a run.
        await update($, taps, v => ({ ...v, jumps: v.jumps + 1 }))

        return consumed
      }

      // Keys still being mashed just after a death are dropped, not typed.
      const diedAt = await read($, overAt)

      if (isGameKeys && diedAt > 0 && (await clockOf($)) - diedAt < 1500) {
        return consumed
      }

      // Otherwise a letter types as usual, so a prompt can be written.
      return next(e)
    }

    // During a run every key is the game's. While Claude is busy, keys can
    // arrive late and many at once: such a burst is still the game's, however
    // long, unless it reads as a paste.
    const isPaste = typed.includes(NEWLINE) || (typed.length > 24 && !isGameKeys)

    if (isPaste) {
      return next(e)
    }

    if (typed.includes('q')) {
      await update($, isShown, () => false)
      await update($, isRunning, () => false)

      return { text: '', cursor: 0 }
    }

    const count = (key: string): number => typed.split(key).length - 1
    const jumps = count(' ')
    const dives = count('j') + count('k')
    const shots = count('f')

    if (jumps + dives + shots > 0) {
      await update($, taps, v => ({
        jumps: v.jumps + jumps,
        dives: v.dives + dives,
        shots: v.shots + shots,
      }))
    }

    // The box is left empty: a stray character that slipped in earlier would
    // otherwise take every later key away from the game.
    return { text: '', cursor: 0 }
  })

  // The game is a wide band directly above the prompt.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.surface !== 'terminal' || e.props.hasSurvey || !(await read($, isShown))) {
      return next(e)
    }

    const { Box, Button, Client, Input, Text } = $.ui.resolve(e)
    const [s, working, t, f, picture, paused] = await Promise.all([
      read($, scores),
      read($, isWorking),
      read($, taps),
      read($, feed),
      read($, scene),
      read($, isPaused),
    ])
    // As tall as the band allows, with room for the keys field and the buttons;
    // a short terminal keeps the game and drops those rows.
    const airRows = Math.max(7, Math.min(12, e.props.maxRows - FRAME_ROWS - 2))
    const gameRows = airRows + FRAME_ROWS
    const hasKeys = e.props.maxRows >= gameRows + 1
    const hasButtons = e.props.maxRows >= gameRows + 2
    const props: GameProps = {
      isWorking: working,
      isPaused: paused,
      best: s.best,
      airRows,
      ...t,
      ...f,
    }

    return (
      <Box flexDirection="column">
        <Client
          key="game"
          module="./vibe-run-game.tsx"
          props={props}
          width="100%"
          height={gameRows}
        />
        {hasKeys && (
          <Input
            key="keys"
            label="Keys"
            placeholder="SPACE = jump   J = duck   F = shoot   Q = quit"
            value=""
            submitLabel="jump"
            autoFocus
            onInput={value => {
              // The field holds the keyboard while the band does: each key
              // typed into it is a control.
              const typed = value.slice(-1).toLowerCase()

              if (typed === '') {
                return undefined
              }

              if (typed === 'q') {
                return update($, isShown, () => false)
              }

              if (typed === 'j' || typed === 'k' || typed === 's') {
                return update($, taps, v => ({ ...v, dives: v.dives + 1 }))
              }

              if (typed === 'f' || typed === 'd' || typed === 'x') {
                return update($, taps, v => ({ ...v, shots: v.shots + 1 }))
              }

              return update($, taps, v => ({ ...v, jumps: v.jumps + 1 }))
            }}
            onSubmit={() => update($, taps, v => ({ ...v, jumps: v.jumps + 1 }))}
          />
        )}
        {hasButtons && (
          <Box>
            <Button
              key="dive"
              label="Duck/Dash"
              onPress={() => update($, taps, v => ({ ...v, dives: v.dives + 1 }))}
            />
            <Text> </Text>
            <Button
              key="shoot"
              label="Shoot"
              onPress={() => update($, taps, v => ({ ...v, shots: v.shots + 1 }))}
            />
            <Text> </Text>
            {s.last > 0 && (
              <Button
                key="brag"
                label="Copy brag"
                onPress={async press => {
                  const copied = await $.ui.copy({
                    text: brag(s, picture),
                    surface: press.surface,
                  })
                  $.ui.toast(
                    copied.isCopied
                      ? 'Brag copied. Go post it.'
                      : 'Could not reach the clipboard.',
                  )
                }}
              />
            )}
            <Text> </Text>
            <Button
              key="quit"
              label="Quit"
              hotkey="q"
              onPress={() => update($, isShown, () => false)}
            />
          </Box>
        )}
      </Box>
    )
  })
}
