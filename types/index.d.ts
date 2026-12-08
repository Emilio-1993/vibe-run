export type Taps = { jumps: number; dives: number; shots: number }

/** The last tool Claude ran: its count, its short name, whether it failed. */
export type Feed = { feedSeq: number; feedTool: string; isFeedFailed: boolean }

export type Scores = { best: number; last: number; rank: string }

/** What the pane hands the game on every redraw. */
export type GameProps = {
  isWorking: boolean
  /** Claude is waiting on the person: the game holds still. */
  isPaused: boolean
  best: number
  airRows: number
} & Taps &
  Feed

/** What the game posts back when a run ends. */
export type GameOver = {
  type: 'over'
  score: number
  rank: string
  /** The death scene, drawn as lines of text. */
  scene: string
  death: string
}

declare module 'claude-code' {
  interface PluginState {
    'vibe-run': {
      isWorking: boolean
      isOff: boolean
      isShown: boolean
      isRunning: boolean
      isPaused: boolean
      overAt: number
      aliveAt: number
      taps: Taps
      feed: Feed
      scene: string
      scores: Shaped<Scores>
    }
  }
}
