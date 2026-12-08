import type { ClientModule, ClientSurface } from 'claude-code'

import type { GameOver, GameProps } from '../types'

// The game itself: it runs on the drawing thread, on the surface's frame
// clock, and tells the hooks module only when a run ends.

type Tone =
  | 'plain'
  | 'dim'
  | 'error'
  | 'warning'
  | 'claude'
  | 'success'
  | 'suggestion'
  | 'permission'

type Obstacle = {
  x: number
  rows: readonly string[]
  width: number
  // ground: jump it. flyer: duck under it or jump over it. wall: shoot it.
  // pit: a gap in the floor, jumped or dashed across.
  kind: 'ground' | 'flyer' | 'wall' | 'pit'
  hp: number
  maxHp: number
  isBoss: boolean
  // Thrown by the boss: a bullet destroys it, and is used up doing so.
  isThrown: boolean
  // Its own speed toward the runner, on top of the track's.
  vx: number
  // The row its bottom sits on: the boss floats up and down.
  lift: number
  // Drawn red until this time: it was just hit.
  flashUntil: number
  isPassed: boolean
  isGone: boolean
}
type PickupKind = 'coin' | 'shield' | 'coffee' | 'magnet' | 'ammo'
type Pickup = { x: number; h: number; kind: PickupKind; isTaken: boolean }
type Bullet = { x: number; h: number; isSpent: boolean }
type Pop = { x: number; h: number; text: string; life: number; tone: Tone }
type Spark = { x: number; h: number; vx: number; vy: number; life: number }

type Game = {
  phase: 'title' | 'run' | 'over'
  time: number
  lastAt: number
  y: number
  vy: number
  jumpsLeft: number
  buffer: number
  duckUntil: number
  isDiving: boolean
  // How far ahead of the home column a dash has carried the runner.
  lead: number
  dashUntil: number
  ammo: number
  obstacles: Obstacle[]
  pickups: Pickup[]
  bullets: Bullet[]
  pops: Pop[]
  sparks: Spark[]
  // Columns scrolled, for drawing; and the run's own length, for the score.
  dist: number
  run: number
  bonus: number
  streak: number
  hasShield: boolean
  coffeeUntil: number
  magnetUntil: number
  ammoUntil: number
  // After a sprint starts: coins only, then the harder stretch.
  breatherUntil: number
  isBossDue: boolean
  bossesBeaten: number
  bossFireIn: number
  // Seconds since the boss took its place; it moves on this clock.
  bossClock: number
  isBossIn: boolean
  // What Claude's own session sends in: a tool it ran, a tool that failed.
  toolLabel: string
  storm: number
  stormAt: number
  feedSeen: number
  // Lessons already shown, kept across runs.
  seen: Set<string>
  spawnIn: number
  isOpening: boolean
  // The threats this run has met, and how often the last one has repeated.
  met: Set<Threat>
  lastKind: Threat
  repeats: number
  // The speed of a fast bug that is due, held back so it arrives on time.
  fastSpeed: number
  overAt: number
  death: string
  // The death scene as text, drawn once, then posted with the score.
  scene: string
  wantsPost: boolean
  sprint: number
  banner: string
  bannerUntil: number
  shakeUntil: number
  jumpsSeen: number
  divesSeen: number
  shotsSeen: number
  cols: number
  air: number
  frameTime: number
  isDirty: boolean
  isOddFrame: boolean
  isHalfRate: boolean
  // The track's rhythm: so many columns every so many drawn frames, chosen
  // for a speed at a frame interval; and the columns owed this frame.
  stepCells: number
  stepFrames: number
  stepInterval: number
  stepSpeed: number
  sinceStep: number
  shift: number
  // A run began: the hooks module is told, so the prompt's keys can play.
  hasStarted: boolean
  saidAliveAt: number
  // Held still while Claude waits on the person, and for a beat after.
  isPaused: boolean
  readyAt: number
}

type View = { frame: number }

const TICK_MS = 16
const NOMINAL_DT = TICK_MS / 1000
// The seconds the last frame really took, so the game keeps its speed
// whatever rate the surface's frame clock delivers.
let DT = NOMINAL_DT
const AIR_ROWS = 9
const PLAYER_X = 5
const DASH_SPEED = 52
const DASH_SECONDS = 0.22
const DASH_REACH = 12
const DRIFT_BACK = 7
// A quick first jump of about 3.7 rows; the second adds about 2.6 more.
const GRAVITY = 110
const JUMP = 28.5
const AIR_JUMP = 24
const DIVE = -34
const FLYER_HEIGHT = 1
const MAX_AMMO = 3
const RELOAD_SECONDS = 0.8
const BULLET_SPEED = 130
const BOSS_HP = 8
// The first boss is the gentle one: fewer hits, slower, and slower to fire.
const FIRST_BOSS_HP = 6
const BOSS_BAR = 8
const BOSS_SHOT_SPEED = 20
// The highest row its bottom reaches: one jump still lines up a shot.
const BOSS_TOP = 3
const SLOW_MO = 0.6
const ALIVE_EVERY_MS = 2000
// The beat between an answered prompt and the run moving again.
const READY_MS = 1200
const MAX_STEP = 0.02
// A frame slower than this, on average, and every other one is drawn.
const SLOW_FRAME = 0.034
const FAST_FRAME = 0.022
const SCENE_COLS = 44

// When each threat joins the run, by score: one new thing at a time, and the
// first of each arrives alone.
const MEDIUM_FROM = 20
const PINGS_FROM = 40
const WALLS_FROM = 80
const PITS_FROM = 130
const FAST_FROM = 190
const TALL_FROM = 260
const COMBOS_FROM = 450
const DOUBLE_TALL_FROM = 600
const THICK_FROM_SPRINT = 4
const BOSS_EVERY = 3

// Narrow ones first: at the opening pace a wide block leaves too little time
// in the air to clear it.
const SMALL: readonly (readonly string[])[] = [['◢●◣'], ['╱■╲'], ['▟█▙'], ['◖■◗'], ['◢▲◣']]

// A tagged crate: the label is the joke, the half-block ends make it a thing.
const MEDIUM: readonly (readonly string[])[] = [
  ['▐bug▌'],
  ['▐404▌'],
  ['▐TODO▌'],
  ['▐null▌'],
  ['▐NaN▌'],
]

const TALL: readonly (readonly string[])[] = [
  ['╔════╗', '║DEBT║'],
  ['╔════╗', '║PROD║'],
  ['╔════╗', '║<<<<║'],
]

type Threat = 'bug' | 'ping' | 'wall' | 'pit' | 'fast' | 'tall' | 'combo'

const THREATS: readonly { kind: Threat; from: number; weight: number }[] = [
  { kind: 'bug', from: 0, weight: 5 },
  { kind: 'ping', from: PINGS_FROM, weight: 3 },
  { kind: 'wall', from: WALLS_FROM, weight: 2.5 },
  { kind: 'pit', from: PITS_FROM, weight: 2 },
  { kind: 'fast', from: FAST_FROM, weight: 1.5 },
  { kind: 'tall', from: TALL_FROM, weight: 1.5 },
  { kind: 'combo', from: COMBOS_FROM, weight: 3 },
]

const FLYERS: readonly string[] = ['◄@here►', '◄standup►', '◄ping!►', '◄sync?►', '◄LGTM?►']

const WALLS: readonly string[] = ['PAYWALL', 'FIREWALL', 'CAPTCHA', 'COOKIES', 'LOGIN', 'BLOCKER']

const DEATHS: readonly string[] = [
  'It worked on your machine.',
  'You pushed to main on a Friday.',
  'git blame says it was you.',
  'The tests were passing locally.',
  'Reverted by a senior. Again.',
  'You forgot the semicolon.',
  'rm -rf was a bold choice.',
  'The intern fixed it in 5 minutes.',
]

const SPRINTS: readonly string[] = [
  'now with scope creep',
  'the deadline moved up',
  'one "quick" refactor',
  'prod is on fire',
  'you are the senior now',
  'the PM has ideas',
]

// Clouds, by how far below the top row they sit.
const CLOUDS: readonly { offset: number; drop: number; text: string }[] = [
  { offset: 6, drop: 0, text: '░▒▒▒░' },
  { offset: 31, drop: 2, text: '░▒░' },
  { offset: 52, drop: 1, text: '░▒▒░' },
  { offset: 77, drop: 0, text: '░░' },
  { offset: 95, drop: 3, text: '░▒▒░' },
]

// Two steps, both centred: the body never shifts sideways.
// The whole of the controls, as key caps under the game.
const CONTROLS: readonly { key: string; does: string }[] = [
  { key: 'SPACE', does: 'Jump' },
  { key: 'J', does: 'Duck' },
  { key: 'F', does: 'Shoot' },
  { key: 'Q', does: 'Quit' },
]

const RUN_CYCLE: readonly string[] = ['╱ ╲', ' ║ ']

const rankOf = (score: number): string => {
  if (score < 40) return 'Unpaid Intern'
  if (score < 120) return 'Junior Vibe Coder'
  if (score < 250) return 'Stack Overflow Copy-Paster'
  if (score < 450) return 'Senior Prompt Engineer'
  if (score < 800) return '10x Developer'

  return 'Pushed To Prod And Lived'
}

const pick = <T,>(list: readonly T[]): T =>
  list[Math.floor(Math.random() * list.length)] as T

const scoreOf = (g: Game): number => Math.floor(g.run / 8) + g.bonus
// The pace climbs a little with every step run, never in jumps, and tops out
// well short of a blur.
// The track moves in whole columns, so only a few speeds look even: one
// column every so many drawn frames. The pace is therefore a gear, not a ramp:
// one gear to the first boss, a higher one after it. Rests and variety carry
// the rest of the difficulty.
const speedOf = (g: Game): number => (g.bossesBeaten >= 1 ? 40 : 30)
const wideOf = (g: Game): number => Math.max(1, Math.min(1.25, g.cols / 64))
// The pace the track really keeps: the gear, as the frame rate can show it.
const paceOf = (g: Game): number =>
  g.stepInterval > 0 ? g.stepCells / (g.stepFrames * g.stepInterval) : speedOf(g)

// How to show a speed evenly at a frame rate: so many columns every so many
// drawn frames. One column at a time is preferred; two at once only when no
// single-column rhythm comes close.
const CADENCES: readonly (readonly [number, number])[] = [
  [1, 1],
  [1, 2],
  [1, 3],
  [1, 4],
  [1, 5],
  [1, 6],
  [2, 3],
  [2, 1],
  [3, 1],
  [4, 1],
]

const setCadence = (g: Game, speed: number, interval: number): void => {
  let best = CADENCES[1] ?? ([1, 2] as const)
  let least = Infinity

  for (const cadence of CADENCES) {
    const [cells, frames] = cadence
    const miss = Math.abs(cells / (frames * interval) - speed) / speed + (cells - 1) * 0.04

    if (miss < least) {
      least = miss
      best = cadence
    }
  }

  g.stepCells = best[0]
  g.stepFrames = best[1]
  g.stepInterval = interval
  g.stepSpeed = speed
}
const isDucking = (g: Game): boolean => g.y === 0 && g.time < g.duckUntil
const playerX = (g: Game): number => PLAYER_X + Math.round(g.lead)
const hitColumn = (g: Game): number => playerX(g) + 1
const bossOf = (g: Game): Obstacle | undefined =>
  g.obstacles.find(o => o.isBoss && !o.isGone)

const obstacle = (
  x: number,
  rows: readonly string[],
  kind: Obstacle['kind'],
  hp = 1,
): Obstacle => ({
  x,
  rows,
  width: Math.max(0, ...rows.map(row => row.length)),
  kind,
  hp,
  maxHp: hp,
  isBoss: false,
  isThrown: false,
  vx: 0,
  lift: 0,
  flashUntil: 0,
  isPassed: false,
  isGone: false,
})

// The boss is a block that floats: five rows, so a shot from the ground or
// from a jump usually finds one of them.
const bossRows = (hp: number, maxHp: number): string[] => {
  const full = Math.max(0, Math.min(BOSS_BAR, Math.ceil((hp / maxHp) * BOSS_BAR)))
  const bar = '█'.repeat(full) + '░'.repeat(BOSS_BAR - full)

  return ['╔════════╗', '║  PROD  ║', '║ DEPLOY ║', `║${bar}║`, '╚════════╝']
}

const games = new WeakMap<object, Game>()

const start = (g: Game): void => {
  g.phase = 'run'
  g.y = 0
  g.vy = 0
  g.jumpsLeft = 2
  g.buffer = 0
  g.duckUntil = 0
  g.isDiving = false
  g.lead = 0
  g.dashUntil = 0
  g.ammo = MAX_AMMO
  g.obstacles = []
  g.pickups = []
  g.bullets = []
  g.pops = []
  g.sparks = []
  g.dist = 0
  g.run = 0
  g.bonus = 0
  g.streak = 0
  g.hasShield = false
  g.coffeeUntil = 0
  g.magnetUntil = 0
  g.ammoUntil = 0
  g.breatherUntil = 0
  g.isBossDue = false
  g.bossesBeaten = 0
  g.bossFireIn = 0
  g.bossClock = 0
  g.isBossIn = false
  g.toolLabel = ''
  g.storm = 0
  g.stormAt = -99
  g.spawnIn = 0.3
  g.isOpening = true
  g.met = new Set<Threat>()
  g.lastKind = 'bug'
  g.repeats = 0
  g.fastSpeed = 0
  g.sprint = 0
  g.banner = ''
  g.bannerUntil = 0
  g.scene = ''
  g.wantsPost = false
  g.hasStarted = true
}

const pop = (g: Game, text: string, tone: Tone, x = playerX(g) - 1, h = g.y + 2.5): void => {
  g.pops.push({ x: Math.max(0, x), h: Math.min(g.air - 1, h), text, life: 0.8, tone })
}

const say = (g: Game, text: string, seconds = 2.4): void => {
  g.banner = text
  g.bannerUntil = g.time + seconds
}

// The first time a threat appears, the message row says how to beat it.
const teach = (g: Game, lesson: string, text: string): void => {
  if (!g.seen.has(lesson)) {
    g.seen.add(lesson)
    say(g, text, 3)
  }
}

const burst = (g: Game, count: number, x = hitColumn(g), h = g.y + 1): void => {
  for (let i = 0; i < count; i += 1) {
    g.sparks.push({
      x,
      h,
      vx: (Math.random() - 0.4) * 30,
      vy: Math.random() * 22,
      life: 0.3 + Math.random() * 0.3,
    })
  }
}

const tryJump = (g: Game): boolean => {
  if (g.jumpsLeft <= 0) {
    return false
  }

  g.vy = g.jumpsLeft === 2 ? JUMP : AIR_JUMP
  g.jumpsLeft -= 1
  g.buffer = 0
  g.duckUntil = 0
  g.isDiving = false

  return true
}

const jump = (g: Game): void => {
  if (g.phase === 'run') {
    if (!tryJump(g)) {
      // Pressed a moment early: it fires on landing.
      g.buffer = 0.14
    }
  } else if (g.phase === 'title' || g.time - g.overAt > 0.5) {
    start(g)
  }
}

// On the ground it ducks; in the air it dashes forward and down, and
// stomps a blue ping it lands on.
const dive = (g: Game): void => {
  if (g.phase !== 'run') {
    return
  }

  if (g.y > 0) {
    g.vy = DIVE
    g.isDiving = true
    g.dashUntil = g.time + DASH_SECONDS
  } else {
    // A repeat while already down, as a held key sends, adds only a moment:
    // the duck ends soon after the key is let go.
    g.duckUntil = Math.max(g.duckUntil, g.time + (isDucking(g) ? 0.2 : 0.6))
  }
}

const shoot = (g: Game): void => {
  if (g.phase !== 'run') {
    return
  }

  const isFree = g.time < g.ammoUntil

  if (!isFree && g.ammo < 1) {
    pop(g, 'reloading', 'dim')

    return
  }

  if (!isFree) {
    g.ammo -= 1
  }

  g.bullets.push({ x: playerX(g) + 3, h: g.y + (isDucking(g) ? 0 : 0.4), isSpent: false })
}

const coins = (g: Game, x: number, heights: readonly number[], gap = 3): void => {
  heights.forEach((h, i) => {
    g.pickups.push({ x: x + i * gap, h, kind: 'coin', isTaken: false })
  })
}

// The rest between one obstacle's tail and the next one's head, in seconds:
// a little longer at the start, never less than a landing and a moment to
// read what comes next.
const restBase = (g: Game): number => 0.68 - 0.2 * Math.min(1, scoreOf(g) / 500)
const restOf = (g: Game): number => restBase(g) * (1 + Math.random() * 0.45)

const addWall = (g: Game, x: number): void => {
  const name = pick(WALLS)
  const rows: string[] = []
  // Later on some walls are double thick and take two shots.
  const isThick = g.sprint >= THICK_FROM_SPRINT && Math.random() < 0.5

  for (let i = 0; i < g.air; i += 1) {
    // A brick column, its name running down it.
    const brick = name[i - 1] ?? '▒'
    rows.push(isThick ? `▓▓${brick}▓▓` : `▓${brick}▓`)
  }

  g.obstacles.push(obstacle(x, rows, 'wall', isThick ? 2 : 1))
  teach(g, 'wall', 'PURPLE WALL = SHOOT.   Press F.')
}

const addPing = (g: Game, x: number): void => {
  g.obstacles.push(obstacle(x, [pick(FLYERS)], 'flyer'))
  teach(g, 'ping', 'BLUE = DUCK.   Press J.')
}

// A group of obstacles, each far enough behind the last to land and act.
// Returns its length in columns.
const addCombo = (g: Game, x: number): number => {
  const pace = paceOf(g)
  const inner = Math.round(pace * Math.max(0.6, restBase(g) * 0.9))
  const kinds = scoreOf(g) >= DOUBLE_TALL_FROM ? 5 : 4
  const kind = Math.floor(Math.random() * kinds)
  let span = 0

  if (kind === 0) {
    // Jump, land, duck.
    const rows = pick(MEDIUM)
    const first = obstacle(x, rows, 'ground')
    g.obstacles.push(first)
    const at = x + first.width + inner
    addPing(g, at)
    span = at + 9 - x
  } else if (kind === 1) {
    // A bug guards the wall: shoot past it, then jump it.
    g.obstacles.push(obstacle(x, pick(SMALL), 'ground'))
    const at = x + 3 + inner
    addWall(g, at)
    span = at + 5 - x
  } else if (kind === 2) {
    // A train of three: jump, jump, jump, on the beat.
    for (let i = 0; i < 3; i += 1) {
      const at = x + (3 + inner) * i
      g.obstacles.push(obstacle(at, pick(SMALL), 'ground'))
      coins(g, at + 1, [3], 1)
    }

    span = (3 + inner) * 2 + 3
  } else if (kind === 3) {
    // Duck, up, duck again.
    addPing(g, x)
    g.obstacles.push(obstacle(x + 9 + inner, pick(SMALL), 'ground'))
    addPing(g, x + 12 + inner * 2)
    span = 21 + inner * 2
  } else {
    // Two tall bugs back to back: the second jump clears them.
    g.obstacles.push(obstacle(x, pick(TALL), 'ground'))
    g.obstacles.push(obstacle(x + 6, pick(TALL), 'ground'))
    coins(g, x + 2, [4, 5, 4])
    span = 12
  }

  teach(g, 'combo', 'Now they come in groups.')

  return span
}

// Which threat comes next: the newest one the score has unlocked, once and
// alone; after that a weighted pick, never the same thing three times running.
const choose = (g: Game): { kind: Threat; isNew: boolean } => {
  const score = scoreOf(g)
  const open = THREATS.filter(t => score >= t.from)
  const fresh = open.find(t => !g.met.has(t.kind))

  if (fresh !== undefined) {
    g.met.add(fresh.kind)

    return { kind: fresh.kind, isNew: true }
  }

  const pool = open.filter(t => !(g.repeats >= 2 && t.kind === g.lastKind))
  const total = pool.reduce((sum, t) => sum + t.weight, 0)
  let roll = Math.random() * total

  for (const t of pool) {
    roll -= t.weight

    if (roll <= 0) {
      return { kind: t.kind, isNew: false }
    }
  }

  return { kind: 'bug', isNew: false }
}

const spawn = (g: Game, at?: number): void => {
  const pace = paceOf(g)

  if (g.isOpening) {
    // A run opens with the track already laid out ahead, each obstacle the
    // usual rest behind the last, so there is something to do at once.
    g.isOpening = false
    // The first is never less than a moment and a half away.
    let next = Math.round(Math.max(g.cols * 0.4, PLAYER_X + pace * 1.4))

    while (next < g.cols + 2) {
      spawn(g, next)
      next += Math.max(4, Math.round(g.spawnIn * pace))
    }

    g.spawnIn = Math.max(0.05, (next - (g.cols + 2)) / pace)

    return
  }

  const x = at ?? g.cols + 2
  const score = scoreOf(g)

  if (g.fastSpeed > 0) {
    // It was held back by exactly the time it gains, so it arrives when a
    // plain obstacle would have: it never catches the one in front.
    const speed = g.fastSpeed
    g.fastSpeed = 0
    g.obstacles.push({ ...obstacle(x, ['◀◀◀'], 'ground'), vx: speed })
    teach(g, 'fast', 'FAST ONE.   Jump early.')
    // The next one follows by the usual rest, counted from when this one
    // arrives, not from when it set off.
    const reach = g.cols + 2 - PLAYER_X
    const held = reach / pace - reach / (pace + speed)
    g.spawnIn = Math.max(0.05, 3 / (pace + speed) + restOf(g) - held)

    return
  }

  if (g.time < g.breatherUntil) {
    coins(g, x, [2, 3, 4, 3, 2])
    g.spawnIn = 0.6

    return
  }

  if (g.isBossDue) {
    g.isBossDue = false
    // Each boss is tougher than the last.
    const hp = g.bossesBeaten === 0 ? FIRST_BOSS_HP : BOSS_HP + (g.bossesBeaten - 1) * 3
    g.obstacles.push({ ...obstacle(x, bossRows(hp, hp), 'wall', hp), isBoss: true })
    g.bossFireIn = 1.6
    g.bossClock = 0
    g.isBossIn = false
    say(g, 'BOSS.   Shoot it with F.   Dodge its shots.', 4)

    return
  }

  // A label no wider than the pace lets one jump clear.
  const fit = Math.max(1, Math.floor(pace * 0.25) - 1)

  if (g.storm > 0) {
    g.storm -= 1
    g.obstacles.push(obstacle(x, [`▐${'FAIL'.slice(0, fit)}▌`], 'ground'))
    g.spawnIn = (fit + 2) / pace + Math.max(0.7, restBase(g))

    return
  }

  if (g.toolLabel !== '') {
    // Claude just ran this tool: it shows up on the track.
    g.obstacles.push(obstacle(x, [`▐${g.toolLabel.slice(0, fit)}▌`], 'ground'))
    pop(g, `Claude ran ${g.toolLabel}`, 'claude', g.cols - 22, 4)
    g.toolLabel = ''
    g.spawnIn = (fit + 2) / pace + restOf(g)

    return
  }

  const { kind, isNew } = choose(g)
  g.repeats = kind === g.lastKind ? g.repeats + 1 : 1
  g.lastKind = kind

  if (kind === 'fast') {
    const speed = pace * 0.35
    const reach = g.cols + 2 - PLAYER_X
    g.fastSpeed = speed
    g.spawnIn = reach / pace - reach / (pace + speed)

    return
  }

  // A reward rides along with an obstacle, where the move that beats the
  // obstacle also collects it: it never takes an obstacle's place.
  let reward: PickupKind | undefined

  if (Math.random() < 0.1) {
    const kinds: PickupKind[] = ['coffee', 'magnet']

    if (!g.hasShield) {
      kinds.push('shield')
    }

    if (score >= WALLS_FROM) {
      kinds.push('ammo')
    }

    reward = pick(kinds)
  }

  let span = 0

  if (kind === 'ping') {
    const before = g.obstacles.length
    addPing(g, x)
    span = g.obstacles[before]?.width ?? 9
    // Duck under it and get paid.
    coins(g, x + 1, [0, 0, 0], 2)
  } else if (kind === 'wall') {
    const before = g.obstacles.length
    addWall(g, x)
    span = g.obstacles[before]?.width ?? 3
  } else if (kind === 'pit') {
    // Narrow enough to leave a wide margin either side of one jump.
    span = Math.max(4, Math.min(14, Math.round(pace * 0.2)))
    g.obstacles.push({ ...obstacle(x, [], 'pit'), width: span })
    coins(g, x, [2, 3, 2], Math.max(1, Math.floor(span / 3)))
    teach(g, 'pit', 'GAP = JUMP.   Press SPACE.')
  } else if (kind === 'combo') {
    span = addCombo(g, x)
  } else {
    const rows =
      kind === 'tall'
        ? pick(TALL)
        : score >= MEDIUM_FROM && Math.random() < 0.6
          ? pick(MEDIUM)
          : pick(SMALL)
    const made = obstacle(x, rows, 'ground')
    g.obstacles.push(made)
    span = made.width

    if (reward !== undefined) {
      // Over it: the jump that clears it takes the reward.
      g.pickups.push({ x: x + 1, h: rows.length + 2, kind: reward, isTaken: false })
      reward = undefined
    } else if (Math.random() < 0.6) {
      const top = rows.length + 2
      coins(g, x - 2, [top, top + 1, top])
    }
  }

  if (reward !== undefined) {
    // On the floor just past it.
    g.pickups.push({ x: x + span + 6, h: 0, kind: reward, isTaken: false })
  }

  // The first of its kind gets a longer rest after it.
  g.spawnIn = span / pace + restOf(g) * (isNew ? 1.25 : 1)
}

const die = (g: Game, death = pick(DEATHS)): void => {
  g.phase = 'over'
  g.overAt = g.time
  g.death = death
  g.shakeUntil = g.time + 0.15
  g.scene = ''
  g.wantsPost = true
  burst(g, 14)
}

const drift = (g: Game, speed: number): void => {
  for (const p of g.pops) {
    p.h += 4 * DT
    p.life -= DT
  }

  for (const s of g.sparks) {
    s.x += (s.vx - speed * 0.3) * DT
    s.h += s.vy * DT
    s.vy -= GRAVITY * 0.6 * DT
    s.life -= DT
  }

  g.pops = g.pops.filter(p => p.life > 0)
  g.sparks = g.sparks.filter(s => s.life > 0 && s.h >= 0)
}

const fly = (g: Game): void => {
  for (const b of g.bullets) {
    const from = b.x
    // Faster on a wide track, so a shot lined up when fired is still lined up
    // when it arrives.
    b.x += BULLET_SPEED * wideOf(g) * DT

    for (const o of g.obstacles) {
      // A wall stops a bullet, and so does anything the boss threw. It
      // flies past ordinary bugs and pings, so one in front never costs the shot.
      if (b.isSpent || o.isGone || (o.kind !== 'wall' && !o.isThrown)) {
        continue
      }

      const left = Math.floor(o.x)

      // The whole path this frame, so a slow frame cannot skip a wall.
      if (b.x + 1.5 < left || from > left + o.width) {
        continue
      }

      if (o.isThrown) {
        // Only one on the bullet's own row is hit.
        const row = Math.round(b.h)
        const isLevel = o.kind === 'flyer' ? row === FLYER_HEIGHT : row < o.rows.length

        if (isLevel) {
          b.isSpent = true
          o.isGone = true
          g.bonus += 3
          burst(g, 6, left, b.h)
          pop(g, 'shot down +3', 'success', left - 4, b.h + 1.5)
        }

        continue
      }

      if (o.isBoss) {
        // It floats: only a shot on one of its rows lands.
        const row = Math.round(b.h)
        const bottom = Math.round(o.lift)

        if (row < bottom || row >= bottom + o.rows.length) {
          continue
        }
      }

      b.isSpent = true
      o.hp -= 1
      o.flashUntil = g.time + 0.16
      burst(g, 4, left, b.h)

      if (o.hp <= 0) {
        o.isGone = true
        burst(g, o.isBoss ? 24 : 10, left + 1, 3)

        if (o.isBoss) {
          g.bonus += 50
          g.bossesBeaten += 1

          // Its bolts go with it.
          for (const bolt of g.obstacles) {
            if (bolt.isThrown) {
              bolt.isGone = true
              burst(g, 3, bolt.x, bolt.kind === 'flyer' ? FLYER_HEIGHT : 0)
            }
          }

          g.ammo = MAX_AMMO
          g.spawnIn = 1.4
          say(
            g,
            g.bossesBeaten === 1
              ? 'PROD DEPLOY SHIPPED +50. The pace picks up from here.'
              : 'PROD DEPLOY SHIPPED +50. Nobody noticed.',
            3,
          )
        } else {
          g.bonus += 15
          pop(g, 'BREACHED +15', 'success', left - 2, b.h + 2)
        }
      } else if (o.isBoss) {
        o.rows = bossRows(o.hp, o.maxHp)
        pop(g, `HIT! ${o.hp} to go`, 'warning', left - 12, b.h + 2)
      } else {
        // A thick wall loses its outer layer and shows it.
        o.rows = o.rows.map(row => row.slice(1, -1))
        o.width -= 2
        o.x += 1
        pop(g, 'CRACKED: shoot again', 'warning', left - 6, b.h + 2)
      }
    }
  }

  g.bullets = g.bullets.filter(b => !b.isSpent && b.x < g.cols + 2)
}

// One frame of the surface's clock. The game is advanced by the time that
// really passed, in small fixed steps, so a slow frame costs smoothness and
// never speed; and when frames run slow it draws every other one.
const step = (g: Game, surface: ClientSurface<View>): void => {
  const now = Date.now()
  const real = (now - g.lastAt) / 1000
  g.lastAt = now
  let left = real >= 0.004 && real <= 0.3 ? real : NOMINAL_DT

  if (g.hasStarted) {
    g.hasStarted = false
    g.saidAliveAt = now
    surface.post({ type: 'start' })
  } else if (g.phase === 'run' && now - g.saidAliveAt > ALIVE_EVERY_MS) {
    // The hooks module gives the game the keyboard only while it hears this.
    g.saidAliveAt = now
    surface.post({ type: 'alive' })
  }

  // Paused: nothing moves, and no time is owed when it picks up again.
  if (g.phase === 'run' && (g.isPaused || now < g.readyAt)) {
    return
  }

  g.frameTime = g.frameTime * 0.9 + left * 0.1

  // Switching rates back and forth is itself a stutter, so the rate changes
  // only when frames are clearly slow, and back only when clearly fast.
  if (g.frameTime > SLOW_FRAME) {
    g.isHalfRate = true
  } else if (g.frameTime < FAST_FRAME) {
    g.isHalfRate = false
  }

  g.isOddFrame = !g.isOddFrame
  const isDrawn = !g.isHalfRate || g.isOddFrame

  if (g.phase === 'run' && isDrawn) {
    // The track steps on drawn frames only, a whole column at a time, at a
    // fixed count of frames: every step is the same size and the same wait.
    const isSlowMo = g.time < g.coffeeUntil
    const gear = bossOf(g) === undefined ? speedOf(g) : Math.min(30, speedOf(g))
    const speed = isSlowMo ? gear * SLOW_MO : gear
    const interval = g.frameTime * (g.isHalfRate ? 2 : 1)

    // The rhythm is kept until the speed or the frame rate really changes.
    if (speed !== g.stepSpeed || Math.abs(interval - g.stepInterval) > g.stepInterval * 0.15) {
      setCadence(g, speed, interval)
    }

    g.sinceStep += 1

    if (g.sinceStep >= g.stepFrames) {
      g.sinceStep = 0
      g.shift = g.stepCells
    }
  }

  while (left > 0.0005) {
    const chunk = Math.min(left, MAX_STEP)
    left -= chunk
    // Coffee: everything, the runner too, moves in slow motion.
    DT = g.phase === 'run' && g.time < g.coffeeUntil ? chunk * SLOW_MO : chunk
    tick(g, surface)
  }

  if (g.isDirty && isDrawn) {
    g.isDirty = false
    surface.setState({ frame: g.time })
  }
}

const tick = (g: Game, surface: ClientSurface<View>): void => {
  g.time += DT

  if (g.phase === 'title') {
    return
  }

  if (g.phase === 'over') {
    // The scene is drawn first, then sent with the score. A surface that
    // never draws it still gets the score.
    if (g.wantsPost && (g.scene !== '' || g.time - g.overAt > 0.3)) {
      g.wantsPost = false
      const score = scoreOf(g)
      const over: GameOver = {
        type: 'over',
        score,
        rank: rankOf(score),
        scene: g.scene,
        death: g.death,
      }
      surface.post(over)
    }

    // Let the crash play out, then rest.
    if (g.time - g.overAt < 1.3 || g.wantsPost) {
      drift(g, 0)
      g.isDirty = true
    }

    return
  }

  // Two tips, each shown once, when they first help.
  if (scoreOf(g) >= 6) {
    teach(g, 'double', 'TIP: press SPACE again in the air to jump higher.')
  }

  if (scoreOf(g) >= 60 && g.time >= g.bannerUntil) {
    teach(g, 'dash', 'TIP: press J in the air to dash forward.')
  }

  // The columns the track moves this frame: all of them at once, in the
  // frame's first slice of time.
  const shift = g.shift
  g.shift = 0
  const speed = paceOf(g)
  g.dist += shift
  // The score counts time run, the same at every pace.
  g.run += 26 * DT

  if (g.time < g.ammoUntil) {
    g.ammo = MAX_AMMO
  } else {
    g.ammo = Math.min(MAX_AMMO, g.ammo + DT / RELOAD_SECONDS)
  }

  if (g.y > 0 || g.vy > 0) {
    g.y += g.vy * DT
    g.vy -= GRAVITY * DT

    if (g.y <= 0) {
      g.y = 0
      g.vy = 0
      g.jumpsLeft = 2

      if (g.isDiving) {
        g.isDiving = false
        g.duckUntil = g.time + 0.3
      }
    }
  }

  const reach = Math.min(DASH_REACH, Math.floor(g.cols / 3))

  if (g.time < g.dashUntil) {
    g.lead = Math.min(reach, g.lead + DASH_SPEED * DT)
  } else if (g.y === 0) {
    g.lead = Math.max(0, g.lead - DRIFT_BACK * DT)
  }

  const column = hitColumn(g)
  const body = playerX(g)

  if (g.buffer > 0) {
    g.buffer -= DT
    tryJump(g)
  }

  const boss = bossOf(g)
  // Where the boss stops and holds.
  const hold = g.cols - 11

  if (boss === undefined) {
    g.spawnIn -= DT

    if (g.spawnIn <= 0) {
      spawn(g)
    }
  } else if (!g.isBossIn) {
    // Still scrolling in to its place.
    g.isBossIn = boss.x <= hold
  } else {
    // It drifts up and down, so shots have to be lined up with a jump. Every
    // boss after the first also sweeps in toward the runner, up to half the
    // track, and each one moves faster than the last.
    const pace = g.bossesBeaten === 0 ? 0.7 : 1 + Math.min(3, g.bossesBeaten - 1) * 0.25
    g.bossClock += DT
    const top = Math.max(0, Math.min(BOSS_TOP, g.air - boss.rows.length))
    boss.lift = top * (0.5 - 0.5 * Math.cos(g.bossClock * 0.9 * pace))

    if (g.bossesBeaten > 0) {
      const sweep = Math.max(0, hold - Math.floor(g.cols / 2))
      boss.x = hold - sweep * (0.5 - 0.5 * Math.cos(g.bossClock * 0.6 * pace))
    }

    g.bossFireIn -= DT

    if (g.bossFireIn <= 0) {
      // It throws faster as it is worn down.
      g.bossFireIn = 0.62 + (boss.hp / boss.maxHp) * 0.55 + (g.bossesBeaten === 0 ? 0.35 : 0)

      // Its shots fly faster than the track: a low one is jumped, a high one
      // ducked. Worn down past half, it fires both, one behind the other.
      const shot = (kind: 'ground' | 'flyer', back: number): Obstacle => ({
        ...obstacle(boss.x - 4 + back, ['◀══'], kind),
        isThrown: true,
        vx: BOSS_SHOT_SPEED,
      })
      const isLow = Math.random() < 0.5

      g.obstacles.push(shot(isLow ? 'ground' : 'flyer', 0))

      if (boss.hp * 2 <= boss.maxHp) {
        g.obstacles.push(shot(isLow ? 'flyer' : 'ground', 16))
      }
    }
  }

  fly(g)

  for (const o of g.obstacles) {
    if (!(o.isBoss && g.isBossIn)) {
      o.x -= shift + o.vx * DT
    }

    if (o.isGone) {
      continue
    }

    const left = Math.floor(o.x)
    const isOver = left < body + 2.5 && left + o.width > body + 0.5
    // Forgiving edges, as arcade runners have: a bug or a ping hits only
    // when its middle meets the runner's middle.
    const inset = o.width >= 3 ? 1 : 0
    const isTouching = left + inset < body + 2 && left + o.width - inset > body + 1
    let isHit = isOver

    if (o.isBoss) {
      // The runner is two rows tall; the boss is hit only where it floats.
      isHit = isOver && g.y < o.lift + o.rows.length - 0.4 && g.y + 1.6 > o.lift
    } else if (o.kind === 'ground') {
      isHit = isTouching && g.y < o.rows.length - 0.35
    } else if (o.kind === 'flyer') {
      if (isOver && isDucking(g)) {
        // Stay down until it has gone by.
        g.duckUntil = Math.max(g.duckUntil, g.time + 0.08)
      }

      isHit = isTouching && !isDucking(g) && g.y < FLYER_HEIGHT + 0.7
    } else if (o.kind === 'pit') {
      isHit = column >= left && column < left + o.width && g.y <= 0 && g.vy <= 0
    }

    if (isHit && g.isDiving && o.kind === 'flyer') {
      // A dash that lands on a ping flattens it and bounces. A red bug kills.
      o.isGone = true
      g.isDiving = false
      g.vy = 17
      g.y = Math.max(g.y, 0.5)
      g.jumpsLeft = 1
      g.bonus += 8
      burst(g, 8)
      pop(g, 'STOMPED +8', 'success')
    } else if (isHit && g.hasShield) {
      g.hasShield = false
      g.bonus += 10
      burst(g, 8)
      pop(g, 'APPROVED +10', 'success')

      if (o.kind === 'pit' || o.isBoss) {
        // Thrown clear of it.
        g.vy = JUMP
        g.y = 0.1
        g.jumpsLeft = 1
        g.lead = 0
        g.dashUntil = 0
      } else {
        o.isGone = true
      }
    } else if (isHit) {
      die(g, o.kind === 'pit' ? 'You fell into a merge conflict.' : undefined)

      break
    } else if (!o.isPassed && left + o.width <= column) {
      o.isPassed = true

      if (o.kind === 'ground' && g.y > 0 && g.y < o.rows.length + 0.9) {
        g.bonus += 3
        pop(g, 'close call +3', 'suggestion')
      } else if (o.kind === 'flyer' && isDucking(g)) {
        g.bonus += 3
        pop(g, 'ducked it +3', 'suggestion')
      } else if (o.kind === 'pit') {
        g.bonus += 2
      }
    }
  }

  const hasMagnet = g.time < g.magnetUntil

  for (const p of g.pickups) {
    p.x -= shift

    if (hasMagnet && p.kind === 'coin' && p.x > column - 3 && p.x < column + 18) {
      // Pulled in toward the runner.
      const target = g.y + 0.5
      p.h += Math.max(-14 * DT, Math.min(14 * DT, target - p.h))
      p.x -= 12 * DT
    }

    const span = hasMagnet && p.kind === 'coin' ? 3 : 1.6
    const isNear = Math.abs(p.x - column) <= span && p.h >= g.y - 0.8 && p.h <= g.y + 2.2

    if (!p.isTaken && isNear) {
      p.isTaken = true

      if (p.kind === 'shield') {
        g.hasShield = true
        pop(g, 'LGTM shield!', 'success')
      } else if (p.kind === 'coffee') {
        g.coffeeUntil = g.time + 3.5
        pop(g, 'COFFEE: slow-mo', 'success')
      } else if (p.kind === 'magnet') {
        g.magnetUntil = g.time + 7
        pop(g, 'COIN MAGNET', 'success')
      } else if (p.kind === 'ammo') {
        g.ammoUntil = g.time + 6
        pop(g, 'UNLIMITED AMMO', 'success')
      } else {
        g.streak += 1
        const gain = 5 * Math.min(5, 1 + Math.floor(g.streak / 4))
        g.bonus += gain
        pop(g, `+${gain}`, 'warning')
      }
    } else if (!p.isTaken && p.kind === 'coin' && p.x < -1) {
      g.streak = 0
    }
  }

  g.obstacles = g.obstacles.filter(o => !o.isGone && o.x + o.width > -1)
  g.pickups = g.pickups.filter(p => !p.isTaken && p.x >= -1)
  drift(g, speed)

  const sprint = Math.floor(scoreOf(g) / 150)

  if (sprint > g.sprint && g.phase === 'run') {
    g.sprint = sprint
    say(g, `SPRINT ${sprint + 1}: ${SPRINTS[(sprint - 1) % SPRINTS.length] ?? 'ship faster'}. `)

    if (bossOf(g) === undefined && sprint % BOSS_EVERY === 0) {
      // A breather of coins, only before a boss.
      g.breatherUntil = g.time + 1.1
      g.spawnIn = Math.min(g.spawnIn, 0.4)
      g.isBossDue = true
    }
  }

  g.isDirty = true
}

type Cell = { glyph: string; tone: Tone }

const OBSTACLE_TONE = {
  ground: 'error',
  flyer: 'suggestion',
  wall: 'permission',
  pit: 'error',
} as const

const PICKUP_GLYPH = {
  coin: '◆',
  shield: '(+)',
  coffee: '(c)',
  magnet: '(m)',
  ammo: '(a)',
} as const

const VibeRun: ClientModule<GameProps, View> = (props, surface) => {
  let g = games.get(surface)

  if (g === undefined) {
    const made: Game = {
      phase: 'title',
      time: 0,
      lastAt: Date.now(),
      y: 0,
      vy: 0,
      jumpsLeft: 2,
      buffer: 0,
      duckUntil: 0,
      isDiving: false,
      lead: 0,
      dashUntil: 0,
      ammo: MAX_AMMO,
      obstacles: [],
      pickups: [],
      bullets: [],
      pops: [],
      sparks: [],
      dist: 0,
      run: 0,
      bonus: 0,
      streak: 0,
      hasShield: false,
      coffeeUntil: 0,
      magnetUntil: 0,
      ammoUntil: 0,
      breatherUntil: 0,
      isBossDue: false,
      bossesBeaten: 0,
      bossFireIn: 0,
      bossClock: 0,
      isBossIn: false,
      toolLabel: '',
      storm: 0,
      stormAt: -99,
      feedSeen: props.feedSeq,
      seen: new Set<string>(),
      spawnIn: 0.3,
      isOpening: true,
      met: new Set<Threat>(),
      lastKind: 'bug',
      repeats: 0,
      fastSpeed: 0,
      overAt: 0,
      death: '',
      scene: '',
      wantsPost: false,
      sprint: 0,
      banner: '',
      bannerUntil: 0,
      shakeUntil: 0,
      jumpsSeen: props.jumps,
      divesSeen: props.dives,
      shotsSeen: props.shots,
      cols: 48,
      air: AIR_ROWS,
      frameTime: NOMINAL_DT,
      isDirty: false,
      isOddFrame: false,
      isHalfRate: false,
      stepCells: 1,
      stepFrames: 2,
      stepInterval: 0,
      stepSpeed: 0,
      sinceStep: 0,
      shift: 0,
      hasStarted: false,
      saidAliveAt: 0,
      isPaused: false,
      readyAt: 0,
    }
    g = made
    games.set(surface, made)
    surface.every(TICK_MS, () => step(made, surface))
    surface.onKey(event => {
      const key = event.key.toLowerCase()

      if (key === 'q') {
        surface.post({ type: 'hide' })

        return
      }

      if (made.phase === 'run' && (made.isPaused || Date.now() < made.readyAt)) {
        return
      }

      if (key === 'down' || key === 's' || key === 'k' || key === 'j') {
        dive(made)
      } else if (key === 'f' || key === 'd' || key === 'x' || key === 'right') {
        shoot(made)
      } else {
        jump(made)
      }

      surface.setState({ frame: made.time })
    })
    surface.onPointer(event => {
      if (event.type === 'down') {
        jump(made)
        surface.setState({ frame: made.time })
      }
    })
  }

  // Claude is waiting on the person: the run holds still, and when the
  // answer is given it waits a beat more, so nobody is dropped back in cold.
  if (props.isPaused !== g.isPaused) {
    if (!props.isPaused && g.phase === 'run') {
      g.readyAt = Date.now() + READY_MS
    }

    g.isPaused = props.isPaused
  }

  const isHeld = g.phase === 'run' && (g.isPaused || Date.now() < g.readyAt)

  // The pane's keys field and buttons reach the game as changed counts.
  // Presses that arrived together all count: none is dropped. None counts
  // while the run is held.
  for (let n = isHeld ? 0 : Math.min(2, props.jumps - g.jumpsSeen); n > 0; n -= 1) {
    jump(g)
  }

  if (!isHeld && props.dives !== g.divesSeen) {
    dive(g)
  }

  for (let n = isHeld ? 0 : Math.min(MAX_AMMO, props.shots - g.shotsSeen); n > 0; n -= 1) {
    shoot(g)
  }

  g.jumpsSeen = props.jumps
  g.divesSeen = props.dives
  g.shotsSeen = props.shots

  // What Claude's session is doing joins the run.
  if (props.feedSeq !== g.feedSeen) {
    g.feedSeen = props.feedSeq

    if (g.phase === 'run' && bossOf(g) === undefined) {
      if (props.isFeedFailed && g.time - g.stormAt > 8) {
        g.storm = 3
        g.stormAt = g.time
        g.spawnIn = Math.min(g.spawnIn, 0.9)
        say(g, `Claude's ${props.feedTool} FAILED: bug storm incoming!`)
      } else if (!props.isFeedFailed) {
        g.toolLabel = props.feedTool
      }
    }
  }

  const cols = Math.max(30, Math.min(150, surface.columns || 48))
  g.cols = cols
  const air = Math.max(7, Math.min(12, Math.floor(props.airRows) || AIR_ROWS))
  g.air = air

  const grid: Cell[][] = []

  for (let row = 0; row < air; row += 1) {
    const line: Cell[] = []

    for (let column = 0; column < cols; column += 1) {
      line.push({ glyph: ' ', tone: 'plain' })
    }

    grid.push(line)
  }

  const shake = g.time < g.shakeUntil ? (Math.floor(g.time * 30) % 2 === 0 ? 1 : -1) : 0

  // Draws a sprite into the grid. A filled one covers what is behind its
  // blanks too, so the sky never shows through a wall.
  const stamp = (h: number, x: number, text: string, tone: Tone, isFilled = false): void => {
    const line = grid[air - 1 - Math.round(h)]

    if (line === undefined) {
      return
    }

    for (let i = 0; i < text.length; i += 1) {
      const cell = line[Math.floor(x) + i + shake]
      const glyph = text[i]

      if (cell !== undefined && glyph !== undefined && (isFilled || glyph !== ' ')) {
        cell.glyph = glyph
        cell.tone = tone
      }
    }
  }

  // Everything that rides the track is drawn from one shared scroll position,
  // so it all steps a column on the same frame. Drawn each from its own
  // position, neighbours step on different frames and the screen shimmers.
  const phase = g.dist - Math.floor(g.dist)
  const onTrack = (x: number): number => Math.floor(x + phase)

  // The sky: day and night trade places with every sprint. It keeps to the
  // top rows and stays faint, so nothing in it can be taken for a hazard.
  const isNight = g.sprint % 2 === 1

  if (isNight) {
    for (let i = 0; i * 7 < cols; i += 1) {
      stamp(air - 1 - ((i * 5) % 4), i * 7 + ((i * i * 3) % 5), i % 3 === 0 ? '∙' : '·', 'dim')
    }

    stamp(air - 2, cols - 12, '◐', 'dim')
  } else {
    const span = cols + 24

    for (const cloud of CLOUDS) {
      const x = ((((cloud.offset - g.dist * 0.08) % span) + span) % span) - 12
      stamp(air - 1 - cloud.drop, x, cloud.text, 'dim')
    }

    stamp(air - 2, cols - 12, '○', 'dim')
  }

  for (const p of g.pickups) {
    if (p.kind === 'coin') {
      stamp(p.h, onTrack(p.x), PICKUP_GLYPH.coin, 'warning')
    } else {
      stamp(p.h, onTrack(p.x) - 1, PICKUP_GLYPH[p.kind], 'success')
    }
  }

  for (const o of g.obstacles) {
    const base = o.kind === 'flyer' ? FLYER_HEIGHT : Math.round(o.lift)
    // The boss holds its own place; the rest ride the track.
    const at = o.isBoss ? Math.floor(o.x) : onTrack(o.x)
    o.rows.forEach((text, i) => {
      const tone = g.time < o.flashUntil ? 'error' : OBSTACLE_TONE[o.kind]
      stamp(base + o.rows.length - 1 - i, at, text, tone, true)
    })
  }

  for (const b of g.bullets) {
    stamp(b.h, b.x, '─►', 'warning')
  }

  const isAirborne = g.y > 0
  const playerTone: Tone = g.phase === 'over' ? 'error' : 'claude'

  if (g.phase === 'run' && isDucking(g)) {
    stamp(0, playerX(g), g.hasShield ? '(◉)╼' : '▄◉╼', playerTone)
  } else {
    let head = g.hasShield ? '(◉)╼' : ' ◉╼'
    // A steady, slow run cycle, whatever the pace.
    let legs = RUN_CYCLE[Math.floor(g.time * 5) % RUN_CYCLE.length] ?? ' ║ '

    if (g.phase === 'title') {
      legs = ' ║ '
    } else if (g.phase === 'over') {
      head = ' ╳ '
      legs = '╱│╲'
    } else if (g.isDiving) {
      head = ' ╲◉╼'
      legs = '  ╲'
    } else if (isAirborne) {
      head = g.hasShield ? '(◉)╼' : '╲◉╼'
      legs = g.jumpsLeft === 0 ? '╱ ╲' : ' ║ '
    }

    stamp(g.y + 1, playerX(g), head, playerTone)
    stamp(g.y, playerX(g), legs, playerTone)
  }

  for (const s of g.sparks) {
    stamp(s.h, s.x, s.life > 0.4 ? '*' : '·', 'warning')
  }

  for (const p of g.pops) {
    stamp(p.h, p.x, p.text, p.tone)
  }

  // The ground is two still rows: a surface and the soil under it. A pit is a
  // real gap in both, with spikes at the bottom.
  const pits = g.obstacles.filter(o => o.kind === 'pit')
  const ground: { top: string; soil: string; isPit: boolean }[] = []

  for (let column = 0; column < cols; column += 1) {
    const isPit = pits.some(p => column >= onTrack(p.x) && column < onTrack(p.x) + p.width)
    const last = ground[ground.length - 1]

    if (last !== undefined && last.isPit === isPit) {
      last.top += isPit ? ' ' : '▀'
      last.soil += isPit ? '▲' : '░'
    } else {
      ground.push({ top: isPit ? ' ' : '▀', soil: isPit ? '▲' : '░', isPit })
    }
  }

  const score = scoreOf(g)

  if (g.phase === 'over' && g.scene === '') {
    // The death scene as plain text, for the brag.
    const lines = grid.map(line =>
      line
        .slice(0, SCENE_COLS)
        .map(cell => cell.glyph)
        .join('')
        .trimEnd(),
    )

    while (lines.length > 3 && lines[0] === '') {
      lines.shift()
    }

    g.scene = [...lines, '▀'.repeat(SCENE_COLS)].join('\n')
  }

  const multiplier = Math.min(5, 1 + Math.floor(g.streak / 4))
  const rounds = Math.floor(g.ammo)
  const isRunning = g.phase === 'run'
  const hud = [
    `LOC ${score}`,
    multiplier > 1 ? `×${multiplier}` : '',
    `BEST ${Math.max(props.best, score)}`,
    isRunning && g.time < g.ammoUntil
      ? 'AMMO MAX'
      : `AMMO ${'●'.repeat(rounds)}${'○'.repeat(MAX_AMMO - rounds)}`,
    g.sprint > 0 ? `SPRINT ${g.sprint + 1}` : '',
    g.hasShield ? '[LGTM]' : '',
    isRunning && g.time < g.coffeeUntil ? '[COFFEE]' : '',
    isRunning && g.time < g.magnetUntil ? '[MAGNET]' : '',
    props.isWorking ? 'Claude is cooking...' : 'CLAUDE IS DONE. Back to work.',
  ]
    .filter(part => part !== '')
    .join('  ')

  let message: string
  let messageTone: Tone = 'plain'

  // One short thing at a time; with nothing to say, the colour key shows.
  if (g.phase === 'run' && g.isPaused) {
    message = 'PAUSED.   Claude needs you.   Answer it and the game picks up again.'
    messageTone = 'warning'
  } else if (isHeld) {
    message = 'GET READY...'
    messageTone = 'warning'
  } else if (g.phase === 'title') {
    message = 'Press SPACE to start'
    messageTone = 'warning'
  } else if (g.phase === 'over') {
    message = `${g.death}   Rank: ${rankOf(score)}.   Press SPACE to retry.`
    messageTone = 'error'
  } else if (g.time < g.bannerUntil) {
    message = g.banner
    messageTone = 'warning'
  } else {
    message = g.streak >= 4 ? `Coin streak ${g.streak}!` : ''
  }

  const { Box, Text } = surface.elements
  const color = (tone: Tone): string | undefined =>
    tone === 'plain' || tone === 'dim' ? undefined : tone

  return (
    <Box flexDirection="column">
      <Text weight="bold" color={props.isWorking ? undefined : 'warning'}>
        {hud.slice(0, cols)}
      </Text>
      {grid.map(line => {
        const runs: { text: string; tone: Tone }[] = []

        for (const cell of line) {
          const last = runs[runs.length - 1]

          if (last !== undefined && last.tone === cell.tone) {
            last.text += cell.glyph
          } else {
            runs.push({ text: cell.glyph, tone: cell.tone })
          }
        }

        return (
          <Box>
            {runs.map(run => (
              <Text
                color={color(run.tone)}
                dimColor={run.tone === 'dim'}
                weight={run.tone === 'plain' || run.tone === 'dim' ? undefined : 'bold'}
              >
                {run.text}
              </Text>
            ))}
          </Box>
        )
      })}
      <Box>
        {ground.map(run => (
          <Text dimColor>{run.top}</Text>
        ))}
      </Box>
      <Box>
        {ground.map(run =>
          run.isPit ? (
            <Text color="error" weight="bold">
              {run.soil}
            </Text>
          ) : (
            <Text dimColor>{run.soil}</Text>
          ),
        )}
      </Box>
      {message === '' ? (
        <Box>
          <Text color="error" weight="bold">RED = jump</Text>
          <Text color="suggestion" weight="bold">{'     BLUE = duck'}</Text>
          <Text color="permission" weight="bold">{'     PURPLE = shoot'}</Text>
          <Text color="warning" weight="bold">{'     ◆ = points'}</Text>
        </Box>
      ) : (
        <Text color={color(messageTone)} weight="bold">
          {message.slice(0, cols)}
        </Text>
      )}
      <Box>
        {CONTROLS.map(control => (
          <Box>
            <Text color="inverseText" backgroundColor="claude" weight="bold">
              {` ${control.key} `}
            </Text>
            <Text weight="bold">{` ${control.does}     `}</Text>
          </Box>
        ))}
      </Box>
    </Box>
  )
}

export default VibeRun
