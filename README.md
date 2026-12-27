# ⚔ Clash of Realms — Fantasy Chess

A medieval-fantasy chess game where the pieces are characters — footmen, mounted
knights, battlemages, tower golems, a sorceress-queen, and a high king — and every
capture plays out as an animated battle.

**The Ivory Order** (white) vs **The Obsidian Legion** (black).

> **This branch (`3d`)** renders the game in full 3D (Three.js) with rigged,
> professionally-animated characters from the CC0 [KayKit](https://kaylousberg.com)
> packs: the **Ivory Order** fields armored knights, a bear-hooded barbarian,
> wizard-hatted mages, and crowned royals; the **Obsidian Legion** is an army of
> skeletons. Rooks are procedural stone golems. Pieces run and walk between
> squares with real animation clips, and capture battles are fought *on the
> board*: the camera swoops down, sword-swing / spellcast / punch attack clips
> land with impact effects, the defender plays a death animation and sinks, and
> the victor cheers. Blocky procedural pieces remain as an automatic fallback if
> the models can't load. The original 2D version lives on the `main` branch.

## Play it

**▶ Play now: <https://andrewlai87.github.io/clash-of-realms/>**
(On an iPad: open that link in Safari, then Share → *Add to Home Screen* for a
fullscreen, offline-capable app. The original 2D version lives at
[/classic.html](https://andrewlai87.github.io/clash-of-realms/classic.html).)

Running locally — it's pure HTML/CSS/JavaScript, no build step:

- `node .claude/static-server.js 3000` in this folder, then open
  <http://localhost:3000> (a server is needed for the 3D character models;
  `python3 -m http.server 3000` works too).

## Features

- **Full chess rules** — castling, en passant, promotion, check/checkmate,
  stalemate, fifty-move and insufficient-material draws. The engine is verified
  against standard perft test positions.
- **Cinematic capture battles** — melee pieces lunge and slash, mages hurl
  spell projectiles, tower golems leap and ground-slam. The capturing piece
  always wins, so chess strategy stays pure. Click any battle to skip it;
  toggle battles off entirely in the Menu.
- **Made for the iPad** — the battlefield fills the screen either way up, with a few
  large buttons on top; a game in progress is remembered if the app is closed.
- **AI opponent** — six difficulty levels, evenly spaced for a young player to
  climb, from about 450 (Squire) through 900 (Knight, "Medium") to 1900 or more
  (Archmage). Those are rough estimates. The lower levels slip up the way
  children do: they leave a piece where it can be taken, or miss a threat. Or play a friend in local 2-player.
- **Game Review** — after a game, step back through your own moves (the enemy's
  answers are played in between). Each is graded, with the reason in plain words, and where he slipped he can see the
  better move or look for it himself. Good moves can be compared with the best one.
  A sound sacrifice is Brilliant, a trap is Tricky, a checkmate not seen is a Missed win,
  and any other big chance let go is a Miss. The last ten games can be reviewed from
  My Progress. The grades come from Stockfish, running on the device itself; the
  words come from the game's own rules, checked against the board. Well-known
  openings are named.
- **Quests** — a campaign that teaches chess ideas, one realm each, in three
  lands. *Attack*: forks, pins, back-rank mates, skewers, discovered attacks
  and sacrifices. *Defense*: spotting the enemy's threat. *Endgame*: pawn endings, and checkmating a lone king against
  a computer that defends perfectly. Each realm has a lesson, guided practice,
  trials that adapt to the player (and bring missed puzzles back days later),
  and a mixed boss with no clues. Each step takes a few minutes, and one left
  midway carries on where it stopped. Everything is open from the start. No
  timers, accounts, or ads; progress stays on the device.
- **My Progress** — wins, losses and draws against each level (and which wins
  needed no hints), the last ten battles, quest stars, and which chess ideas are
  strong or need practice.
- **A friendly first visit** — a welcome screen introduces both armies while they
  load; the same Who's Who is always in the Menu.
- **2D view** — one tap swaps to a top-down board with standard symbols and no
  battle scenes.
- **Fantasy piece art** — every piece is hand-drawn SVG, palette-swapped per
  faction. Promotion and game-over screens are themed to match.
- **Synthesized sound** — sword clangs, spell blasts, and victory fanfares
  generated with WebAudio (no audio files). Mutable, and the setting persists.

## Piece guide

| Chess piece | Ivory Order | Obsidian Legion |
|---|---|---|
| Pawn | Halberdier | Legionnaire |
| Knight | Phoenix | Wyvern |
| Bishop | Archmage | Pyromancer |
| Rook | Treant | Golem |
| Queen | Seraph | Nyx |
| King | High King | Vampire Lord |

## Project layout

```
index.html      page shell
css/style.css   all styling (buttons, quest strip, menus)
js/engine.js    chess rules engine (board state, move gen, make/undo, perft)
js/ai.js        computer opponent (negamax + alpha-beta, piece-square tables)
js/ai-worker.js runs that search in the background, so the board never freezes
js/pieces.js    SVG fantasy piece art + faction palettes
js/battle.js    cinematic capture-battle animations
js/sound.js     WebAudio sound effects
js/app.js       UI wiring: board, input, game flow, modals
js/progress.js the My Progress screen and the record of wins
js/parents.js  For Parents: passcode, play time and the weekly summary
js/review.js   the Game Review; verdict.js grades a move and finds the words,
                judge.js asks Stockfish, openings.js knows the openings' names
js/flatboard.js top-down board with standard chess symbols
js/quests/      the campaign: realms.js (story and lessons), ideas.js (what each
                idea says and shows), quest flow, tactic detection, puzzle sets,
                mating.js (exact solver for lone-king endgames)
js3d/           the 3D game (app3d.js runs it; questfx3d.js draws the quest magic)
assets/stockfish/ the Stockfish engine, unchanged, with its license
tools/openings/ rebuilds the list of openings
tools/puzzles/  rebuilds the puzzle sets from the Lichess database
tools/portraits/ takes the small pictures of the pieces used in menus and quests
tools/scenery/  blends the photographs behind the board into one landscape
```

## Testing the engine

```
node -e "const E = require('./js/engine.js'); console.log(E.perft(new E.Game(), 4))"
# → 197281 (the known-correct move count for depth 4 from the start position)
```

## Ideas for later

- Move list / notation panel
- Threefold-repetition draw detection
- Online multiplayer
- More elaborate per-matchup battle choreography

## Credits

The Game Review uses [Stockfish](https://stockfishchess.org), by the Stockfish
developers, in the browser version by Nathan Rugg and Chess.com
([Stockfish.js 19.0.2](https://github.com/nmrugg/stockfish.js/releases/tag/v19.0.2),
source code there). It is free software under the GNU General Public License v3;
the license is in [assets/stockfish](assets/stockfish/Copying.txt).

Opening names — [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0)

Puzzles — the [Lichess puzzle database](https://database.lichess.org/#puzzles) (CC0)

Character models and animations:

- Paladin, Maria, Ganfaul, Castle Guard, Vampire and others, plus all humanoid animations — [Mixamo](https://www.mixamo.com) (Adobe)
- The landscape around the board (lago_disola, alps_field, kiara_1_dawn and fouriesburg_mountain_cloudy) — [Poly Haven](https://polyhaven.com) (CC0)
- Magma Golem — Oscar Creativo, via Sketchfab (CC BY)
- Ancient Treant — DJMaesen, via Sketchfab (CC BY)
- Obsidian Pyromancer ("Shadowkin Mage") — Ferocious Industries, via Sketchfab (CC BY)
- Nyx, Queen of Night — Art_Fm_By_Maxos, via Sketchfab (CC BY)
- Feathered wings — Boooooop, via Sketchfab (CC BY)
- Sun Phoenix ("phoenix bird") — NORBERTO-3D, via Sketchfab (CC BY)
- Obsidian Wyvern — CharlieCatling, via Sketchfab
- Earlier low-poly characters — [KayKit](https://kaylousberg.com) (CC0)

Models were decimated, rescaled and in places repainted or re-dressed in Blender (see `tools/blender/`).

## Changing a model or picture

Players keep `assets/` across updates, so give a changed file a **new name**
(and list it in `sw.js`). `tools/models/slim.py` removes data a `.glb` doesn't
use, without touching how it looks, and `tools/models/webp.py` packs its pictures
smaller at the same size and sharpness.
