# Vibe Run

A small endless runner that plays in your terminal, right above the Claude Code prompt, while Claude works on your task.

The tools Claude runs show up in the game. When Claude runs `Bash`, a block tagged `Bash` comes down the track. When a tool fails, you get a bug storm.

```
LOC 438  BEST 438  AMMO ●●●  SPRINT 3  Claude is cooking...
                                  ░░                                    ░▒▒▒░
         ░▒▒░                                                            ○
                                                    ░▒▒░
        ·                                             ◄sync?►
     ▄◉╼                    ▐NaN▌                      ◆ ◆ ◆               ▐null▌
▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀
░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░
 SPACE  Jump      J  Duck      F  Shoot      Q  Quit
```

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install vibe-run --marketplace Emilio-1993/vibe-run
```

Answer `y` to add the marketplace, then pick a scope (just you, or the project).

Or from a shell:

```
claude plugin install vibe-run --marketplace Emilio-1993/vibe-run
```

Vibe Run is a Claude Code mod, so it needs a version of Claude Code that supports mods, and it draws in the terminal only.

## Play

The game appears above the prompt when Claude starts working. With the prompt empty, press **Space** to start. You do not need to click anything.

| Key | Does |
| --- | --- |
| Space | Jump. Press again in the air to jump higher. |
| J | Duck. In the air, dash forward instead. |
| F | Shoot. |
| Q | Quit the game. |

What to do with each thing on the track:

| It looks like | Do this |
| --- | --- |
| Red | Jump over it. |
| Blue | Duck under it. |
| Purple wall | Shoot it. It cannot be jumped. |
| A gap in the floor | Jump it. |
| Gold `◆` | Grab it for points. Coins in a row build a multiplier. |
| Green `(c)` `(m)` `(a)` `(+)` | Power-ups: slow motion, coin magnet, unlimited ammo, shield. |

A boss turns up every third sprint. It floats, so jump to line up your shots, and dodge what it fires.

While a run is going, every key belongs to the game, so nothing lands in your prompt by accident. To type a prompt, press Q or let the run end.

When Claude needs you (a permission prompt or a question), the game pauses by itself. Answer it and the run picks up again after a moment.

## Commands

| Command | Does |
| --- | --- |
| `/vibe-run` | Show the game now. |
| `/vibe-run off` | Stop it opening by itself when Claude starts working. |
| `/vibe-run on` | Let it open by itself again. |

Your best score is kept between sessions. After a run, **Copy brag** puts your score and a picture of how you died on the clipboard.

## If it looks wrong

The game is drawn with Unicode block and box characters. If some show as empty boxes, switch your terminal to a font that has them, such as Cascadia Mono, JetBrains Mono or Menlo.

If the game does not fit, make the terminal taller. It takes up to half the terminal's height and shrinks to fit a short one.

## Develop

Clone the repository and run Claude Code with the folder loaded as a mod:

```
claude --plugin-dir .
```

Check and test it:

```
claude plugin validate .
claude plugin test .
```

The game itself is in `hooks/vibe-run-game.tsx`. The hooks that open it, feed it Claude's tool calls and keep the score are in `hooks/register.tsx`.

## Licence

MIT. See [LICENSE](LICENSE).
