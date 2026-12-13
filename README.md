# When the Mountain Calls

[![make.fun](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890.svg)](https://make.fun/competitions/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![rank](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/amber-marten-53/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/rank.svg)](https://make.fun/competitions/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![reward](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/amber-marten-53/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/reward.svg)](https://make.fun/competitions/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)

An original ASCII roguelike that runs in a desktop browser from plain static
files: one seeded pass of nine connected regions, one `@` adventurer on
keyboard turns, and one question. The seed picks the quest — recover a relic,
break a curse, or drive out the stone beast — and every region is generated
from it, with its own name, rock, weather and landmarks.

The mountain grants one true cairn and two liars. Gear opens what muscle
cannot: a rope bridges a cleft, an axe cuts bramble, a torch holds back cold
shades, a shield hardens a guard, a lamp keeps the dark works legible, boots
cross loud scree unheard. On the way home every region you re-enter has
changed: meltwater, new bramble, a fallen wall, a fresh beast.

## Play

```
node serve.ts
```

Open http://localhost:8080. Add `?seed=N` to walk a different pass. No build
step, no network request, no fetched font: the page is `game/index.html` and
its ES modules. Arrow keys, WASD or hjkl move; walk into a foe to attack.

| key | act |
| --- | --- |
| `g` | guard: +3 armour this turn, +1 stamina |
| `x` | shove (2 stamina): a foe pushed into a hazard dies |
| `f` | brandish the torch: 3 damage at two tiles, wakes the room |
| `e` | read a cairn, use an altar, take a relic |
| `.` | wait one turn |

## The choice that decides an ordinary fight

Every foe telegraphs before it lands: the brute raises both fists, the archer
draws a bead, the hound crouches to leap, the shade reaches for your breath.
The tell is written in the log and beside the foe, so the next turn is a
decision — guard through the blow, step out of the archer's line, shove the
hound into the cleft, or spend the torch to end the shade early. Stamina is
the price of every answer.

## Screenshots

`1-encounter.png` (cover) is an ordinary Cleft fight after a guard: the hound
crouched, the archer drawn, the true clue in the panel. `2-return.png` is the
Weeping Spring changed behind you. `3-end.png` is a death from the brute's
slam with its outcome. `4-start.png` is the title card.

They are real headless-Chrome renders of this code at seed 8627.

## Hand-in

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Writes `out/game/`, `out/screenshots/` and `out/dossier.json` (the kit's
`buildDossier`). In the grader, `/output` is the target.

## Layout

- `game/` — the game: `index.html`, `src/{main,config,random,world,entities,render,input,shots}.js`
- `screenshots/` — four PNGs, the first by name the cover
- `main.ts` — Node 22 hand-in, standard library plus `vendor/makefun-game.ts`
- `serve.ts` — local static server for `game/`
- `shots.json` — how the screenshots were staged
- `.makefun/owner.json` — payout wallet claim file

## Credits

Code, glyphs, map generation, names and prose are original work for this
entry; no art pack, no third-party library, no network, no fetched font.
The page uses the machine's monospace faces (DejaVu Sans Mono, Liberation
Mono, Menlo, Consolas).

MIT licensed.
