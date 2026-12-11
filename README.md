# 💣 WebSweeper

[![Play WebSweeper](https://img.shields.io/badge/play-WebSweeper-2ea44f)](https://mrybok.github.io/SlopSweeper/)
[![Deploy to GitHub Pages](https://github.com/mrybok/SlopSweeper/actions/workflows/deploy.yml/badge.svg?branch=main)](https://github.com/mrybok/SlopSweeper/actions/workflows/deploy.yml)
[![Licence: MIT](https://img.shields.io/github/license/mrybok/SlopSweeper)](LICENSE)

Minesweeper in the browser with a solver looking over your shoulder: after every move it works out the exact probability that each closed tile hides a mine, and shows how risky each one is to open.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshot-dark.png">
  <img src="docs/screenshot-light.png" alt="A game on the difficult board in progress: closed tiles are shaded by their risk, tiles side by side with the same risk are drawn as one with the figure on it once, and one tile is lit up as a hint">
</picture>

It is a static page (HTML, CSS and JavaScript only), so it can be hosted anywhere, GitHub Pages included.

## 🎮 Playing

| Action                            | Mouse / keyboard                        | Touch            |
| --------------------------------- | --------------------------------------- | ---------------- |
| Open a tile                       | Click, or Space on focus                | Tap              |
| Flag or unflag a tile             | Right click, or `F`                     | Long press       |
| Open the neighbours of a number   | Double click the number, or Space on it | Double tap       |
| Ask for a hint (lit up in yellow) | Enter, or the lightbulb button          | Lightbulb button |

The whole game can be played from the keyboard:

| Action                             | Key                                         |
| ---------------------------------- | ------------------------------------------- |
| Move from tile to tile             | Arrow keys                                  |
| Start or end of the row            | Home, End                                   |
| Top or bottom of the column        | Page Up, Page Down                          |
| Corners                            | `U` `I` the top two, `J` `K` the bottom two |
| Go to the hinted tile              | `T`                                         |
| Have the solver make the next move | `0`                                         |
| New game                           | Shift + `N`, or the button in the settings  |
| Show or hide the settings          | `M`, or the sliders button                  |
| Show or hide the instructions      | `H`, or the **?** button                    |
| How the solver guesses, and back   | `B`, or the book button                     |

- ⌨️ The keys start from the top left tile. Tab comes back to the tile the keyboard was last on.
- 🎛️ `M` shows the settings and puts the keyboard in them, so that Tab goes on from there. `M` again, or Escape, hides them and puts the keyboard back where it was.
- 😛 `0` has the solver play for you. It opens every tile that is provably safe. When there is none it shows a hint, and pressed again it opens the hinted tile, which may be a mine. Pressed again and again it plays the whole game. A game it was pressed in is marked 😛 and is not counted: no time, no win, no loss. It needs solver help to be on.

- ❓ The **?** button in the top bar, or `H`, shows these controls in the game. `H` again, or Escape, puts them away.
- 🍀 The first tile you open is never a mine. Its neighbours can be, unless **First click** in the settings is set to **Safe area**: then no tile next to it is a mine either, and the first click always opens an area. Changing it starts a new game, and the choice is remembered.
- Double clicking a number only does something when the flags around it match the number.
- With solver help on **Chances**, every closed tile is shaded by its chance of being a mine, the redder the likelier, and shows it as a percentage. A tile that is provably safe is green.
- With solver help on **Scores**, which is how the game starts, the tiles show their risk instead: the lower, the better the tile. The risk weighs a tile's chance of being a mine against its chance of proving another tile safe, which would make the move after it a certain one.
- 🧱 At both levels, tiles side by side with the same figure are drawn as one slab with the figure on it once, so a board full of figures is easier to take in. A thin seam still tells its tiles apart, and each of them opens on its own. The tiles that touch no number are all as likely mines, so they are often one slab.
- ⚖️ With **Scores**, a slider in the settings sets the weights of the risk, from safety alone to progress alone. It starts at 87.5% safety, the weight the [benchmarks](#-benchmarks) settled on. At 100% the risk is the chance of a mine. While some tile is provably safe there is nothing to weigh, and the risk of every other tile is its chance of a mine at any setting. The choice is remembered. The other levels have no slider and do not go by it.
- The percentage in the top bar is always the chance of a mine for any tile that touches no number. It is shaded as a tile with that chance is.
- 🚩 Tiles the solver proves to be mines are flagged for you, at the two levels of solver help that show figures.
- 💡 A hint points at a tile that is provably safe if one exists. Otherwise it goes by the level of solver help, so that it agrees with what the board shows. With **Chances** it is a tile least likely to be a mine, and of several the one most likely to prove another tile safe: nothing is weighed against the chance of a mine, and nothing is searched. With **Scores** it is the tile with the lowest risk by the weights of the slider, and near the end of a game the tile that wins most often when every way the game could go is tried, which is sometimes not the one with the lowest figure. With **Hints only** it is the same at 87.5% safety. That is the best play the solver knows, and it wins more games than the least likely mine does (see [Benchmarks](#-benchmarks)). The first hint is always a corner, under either rule of the first click. That is the best start with a safe tile. With a safe area it is not: a tile away from the walls wins more games there (see [Benchmarks](#-where-to-click-first)).
- ⚙️ The sliders button in the top bar, or `M`, opens the settings: the board, the first click, solver help, the theme, a button that starts the board over, and, in a red frame of its own, one that resets all records.
- 📖 The book button beside it, or `B`, opens [How the solver guesses](docs/heuristics.md) inside the game: the rules a hint goes by, with pictures. The game draws them itself, the boards from its own tiles and counted by its solver: point at a tile, a bar or a point of a chart, or tap it, and the figure says more about it. One has the slider of the settings under it, and its figures and its hint follow. The game in progress waits, and the same button or key leads back to it, as does the name WebSweeper in the top bar.
- How much the solver shows is up to you: "Solver help" in the settings has four levels. **Off** is plain Minesweeper, with no hints. **Hints only** shows nothing on the board, but a hint can be asked for, and it is the best move the solver knows. **Chances** shades the tiles by their chance of being a mine, shows it on them and places the flags; its hints keep to the least likely mine. **Scores**, the default, does the same with the risk, and has the slider. The choice is remembered.
- Easy is 9×9 with 10 mines, Normal 16×16 with 40, Difficult 16×30 with 99 (turned to 30×16 on a tall screen). Custom goes from 2×2 to 30×30, with at most one mine fewer than there are tiles. With a safe area it goes from 4×4, with at most nine mines fewer, so that the area fits wherever the first click lands.
- 🌗 The page is light or dark as your device is set, or held to one of the two in the settings.
- 🔲 Where your device asks for more contrast, the page gives it, in either theme: stronger colours, with every text at 7 to 1 on its ground. In a contrast theme of Windows it takes the theme's own colours, and the hint, the chosen settings and the marks of the charts keep a fill.
- 👀 When a game is over, "View board" puts the result aside so that you can look at the board.
- ⚖️ The result of a lost game says what the solver makes of the move that lost it: **Bad luck** when no tile on the board was a better one to open, **A safer tile was there** when one was, and **Avoidable** when a tile was proven safe or the numbers had proven this one a mine, each with the figures. It goes by what the board showed you: the risk with **Scores**, the chance of a mine otherwise. The tile of a hint counts as bad luck. This is said of every lost game, with solver help off too, and is kept nowhere.
- 💾 Your settings are kept in your browser's local storage: the board, the first click, the level of solver help, the slider and the theme are as you left them when you reload the page or come back. The game itself is not kept, so a reload starts a new one.
- 🏆 Best times are kept in your browser's local storage, separately for each board, each rule of the first click, each level of solver help, and for games played with a hint and games played without. A game counts under the most help that was switched on at any point during it, and as a game with hints once a hint has shown. A game is lost at 59:59. **Scores** goes on with the records of **Percentages**, the one level it and **Chances** used to be; **Chances** starts with none. Times and games recorded under the two levels there once were between **Off** and the full one (shading alone, and percentages without flags) are no longer shown.
- 📊 The games you won and lost are counted the same way, per board, first click, level of solver help and use of hints, and the result of a game shows them: "12 of 20 · 60%". A game left for a new one is not counted, and neither is a game in which `0` was pressed. The result also says how many hints the game took; that number is the game's alone and is kept nowhere.
- 🗑️ The result of a game has a **Reset** for the best time and one for the games won, each for the board, first click, level of help and use of hints that game counted under. **Reset all records** in the settings erases every best time and every game counted at once. It asks once more before it does, in a dialog of its own, and it leaves your settings as they are.

## 🧠 How the solver works

The solver sees only what the player sees: the open numbers and the total mine count. It never looks at where the mines are, and it ignores flags, so a wrong flag cannot mislead it.

1. **Constraints.** Every open number says "exactly _n_ of my closed neighbours are mines".
2. **Propagation.** Simple deductions run until nothing changes: a number whose remaining neighbours must all be mines or all be safe; and, when one number's neighbours are a subset of another's, the difference between the two.
3. **Components.** What remains is split into groups of tiles that share no constraint with each other, so each can be counted on its own.
4. **Counting.** For each group, the solver counts how many mine layouts satisfy its constraints, separately for every possible number of mines in the group, and in how many of those each tile is a mine. It never lists the layouts. Tiles that appear in exactly the same constraints are handled as one choice ("2 of these 5"), and partial layouts that leave the remaining constraints in the same state are merged, which keeps long frontiers cheap.
5. **The mine count.** The groups are tied together by the total: if the groups hold _k_ mines between them, the rest must fit on the tiles that touch no number, in `C(unconstrained, remaining − k)` ways. Weighting every combination by that factor gives the exact probability for each tile, and the shared probability for the tiles away from the numbers.

All counts are exact integers (`bigint`); a tile is reported as certain only when the integers say so. The work is bounded. On a pathological position the solver leaves the groups it cannot count without a figure, and still reports what is exact without them: the tiles that are certain within the other groups, and the probabilities of any group whose number of mines is fixed. The page says so in a message that comes up for a few seconds.

The solver is checked against a brute-force enumerator on thousands of small positions and plays a few hundred full games in the test suite. On expert boards a solve takes well under a millisecond. Playing its best hints, those of **Scores** with the slider where it starts and of **Hints only** (open what is proven safe, otherwise the tile that is best by its chance of being safe and, for a seventh as much, its chance of proving another tile safe, and near the end the tile that wins most often when every line of play is tried), it wins 40.6% of expert games, 78.3% of intermediate and 91.7% of beginner ones (1,000,000 expert games, 100,000 of each of the others). With a safe area, after a first click in the middle of the board, it wins 52.7%, 87.7% and 96.3% of them.

What it does when it has to guess, rule by rule and with pictures, is in [How the solver guesses](docs/heuristics.md). The game shows the same page, under the book button of its top bar.

## 📊 Benchmarks

Measured with the simulator (`pnpm sim`, described under [Development](#-comparing-guessing-policies)) on the expert board, 16×30 with 99 mines, over 100,000 seeded games per row (1,000,000 in the last table). In every row the player first opens each tile the solver proves safe; the rows differ only in what is done when there is none. Intervals are 95%.

Every figure is given for both rules of the first click: **Safe tile**, the default, which protects only the tile opened first, and **Safe area**, which protects its neighbours too. They are different games, and a figure under one says nothing about the other. The guessing rules and their limits were chosen with a safe tile, and measured again as they are with a safe area. The weights of the last table were measured under both, and the ones that win the most with a safe tile are played under both.

[How the solver guesses](docs/heuristics.md) goes through the same rules at length: how each one works, the likely reason it helps, and the rules that were tried and gained nothing.

### 🎯 Where to click first

The guess is always the least likely tile, a random one among equals. Only the first click differs.

| First click            | Safe tile | Difference from the corner | Safe area | Difference from the corner |
| ---------------------- | --------- | -------------------------- | --------- | -------------------------- |
| A corner               | 35.7%     |                            | 43.8%     |                            |
| Middle of a long side  | 34.4%     | −1.2 points (−1.6 to −0.9) | 47.8%     | +4.0 points (+3.6 to +4.4) |
| Middle of a short side | 34.3%     | −1.4 points (−1.7 to −1.0) | 48.0%     | +4.2 points (+3.8 to +4.6) |
| Middle of the board    | 32.6%     | −3.1 points (−3.5 to −2.7) | 49.3%     | +5.5 points (+5.1 to +5.9) |

- 🥇 With a safe tile a corner is the best of the four. With a safe area it is the worst, and the middle of the board the best. The two sides cannot be told apart under either rule.
- With a safe tile the likely reason is how often the first tile is a zero and opens an area: 49.8% of the time for a corner (3 neighbours), 31.3% for a side (5) and 15.4% for the middle (8). This is a calculation, not something the benchmark isolates.
- With a safe area every first click opens an area, and the likely reason is its size: 15.8 tiles on average from a corner, 25 to 26 from a side and 40.5 from the middle, counted over 100,000 boards. The exact middle is not special: in a rougher run, any tile a few steps from the walls did about as well.
- In the tables below the players therefore open a corner with a safe tile and the middle of the board with a safe area.
- A hint on an untouched board points at a corner under both rules. It was chosen with a safe tile and has not been changed for the other rule.

### 🎲 What the probabilities are worth

One player guesses with the probabilities; the other ignores them.

| When nothing is proven safe                      | Safe tile            | Safe area            |
| ------------------------------------------------ | -------------------- | -------------------- |
| The least likely tile, a random one among equals | 35.7% (35.4 to 35.9) | 49.3% (49.0 to 49.6) |
| A random tile that is not proven to be a mine    | 22.9% (22.6 to 23.1) | 36.9% (36.6 to 37.2) |

- 📈 The probabilities are worth 12.8 points (12.5 to 13.1) with a safe tile and 12.4 points (12.1 to 12.7) with a safe area, on the same 100,000 boards each.
- Both players get every provably safe tile from the solver, including the ones that take the total mine count to find, so this measures the guessing alone.

### 🧭 Choosing among equally likely tiles

Most guesses are a choice among several tiles with the same lowest probability. All three players guess a least likely tile; they differ in which one.

| Among equally likely tiles                                       | Safe tile            | Safe area            |
| ---------------------------------------------------------------- | -------------------- | -------------------- |
| A random one                                                     | 35.7% (35.4 to 35.9) | 49.3% (49.0 to 49.6) |
| One with the fewest neighbours: a corner, else an edge, else any | 37.9% (37.6 to 38.2) | 49.2% (48.9 to 49.5) |
| The one most likely to prove another tile safe                   | 39.6% (39.3 to 39.9) | 51.2% (50.9 to 51.5) |

- 📈 Preferring corners and edges is worth 2.3 points (1.9 to 2.6) with a safe tile, and nothing with a safe area: −0.1 points (−0.4 to +0.1).
- The likely reason is the one given for the first click with a safe tile: a tile with fewer neighbours is more often a zero and opens an area. The second player then needs fewer guesses, 4.45 a game against 4.90. With a safe area the game already starts with an opening.
- The third player is how the hint plays with solver help on **Chances**, to the end of the game: it never leaves the least likely mines.
- 🔭 Looking one move ahead is worth another 1.7 points (1.4 to 2.0) with a safe tile and 2.1 points (1.8 to 2.4) with a safe area. For each number a tile could show, the third player solves the position with that number in place, and adds up the layouts in which some other tile then becomes provably safe. The tile with the most such layouts is the one most likely to make the next move a certain one. It needs 4.3 guesses a game with a safe tile and 3.6 with a safe area.

### 🏁 Trying everything near the end

The solver counts the layouts that fit the board without listing them, because there are usually far too many. Late in a game there are few. Both players guess as the third player above; once at most 1,000 layouts are left, the second one lists them and tries every line of play: every tile, every number it could show, and every move after that.

| With at most 1,000 layouts left                                 | Safe tile            | Safe area            |
| --------------------------------------------------------------- | -------------------- | -------------------- |
| The same rule as before                                         | 39.6% (39.3 to 39.9) | 51.2% (50.9 to 51.5) |
| The tile that wins the most layouts with the best play after it | 40.3% (40.0 to 40.6) | 52.5% (52.2 to 52.9) |

- 📈 The search is worth 0.8 points (0.7 to 0.9) with a safe tile and 1.3 points (1.2 to 1.4) with a safe area, on the same 100,000 boards each.
- The tile it picks is not always a least likely mine. A tile that is a mine more often can still win more games when the number it shows settles more of what is left.
- It gains more with a safe area, likely because more games are decided near the end there. In a count over 2,000 games, 62% of the lost games were lost with at most 1,000 layouts left, against 29% with a safe tile.
- This is how the hint plays once few layouts are left, with solver help on **Scores** or **Hints only**.

### ⚖️ Trading a little safety for progress

Until the search takes over, every player above guesses a least likely mine and looks ahead only to choose among equals. The second player here scores every tile instead: seven parts its chance of being safe, one part its chance of being safe and proving another tile safe. It opens the tile with the highest score, so it passes over the safest tile when another is nearly as safe and far more likely to make the next move a certain one. Both players search near the end as above. This comparison ran on 1,000,000 boards: the 100,000 of the other tables and 900,000 more.

| While more than 1,000 layouts are left                              | Safe tile               | Safe area               |
| ------------------------------------------------------------------- | ----------------------- | ----------------------- |
| A least likely mine, the one most likely to prove another tile safe | 40.21% (40.12 to 40.31) | 52.45% (52.35 to 52.55) |
| The tile with the best score: seven parts safety, one part progress | 40.60% (40.50 to 40.70) | 52.69% (52.59 to 52.79) |

- 📈 The trade is worth 0.39 points (0.34 to 0.44) with a safe tile and 0.24 points (0.19 to 0.29) with a safe area, on the same 1,000,000 boards each. The two players win different games on 7.0% and 6.9% of them. The second needs fewer guesses: 4.15 a game against 4.32, and 3.33 against 3.52 with a safe area.
- The weight is the best of ten, each played on those boards, from one part safety to one part progress up to nineteen to one. With a safe tile seven to one wins the most; six to one and eight to one cannot be told apart from it, and nine to one gains 0.31 points. With a safe area the top is a little further towards safety: nine to one gains 0.27 points there, 0.03 more than seven to one. One weight is played under both rules, the best under the default.
- More weight on progress does worse under both rules. At three parts safety to one nothing is gained with a safe tile, and at even weights the player loses 1.11 points with a safe tile and 0.91 with a safe area. Too much on safety gains less as well: nineteen to one gains 0.23 and 0.17 points.
- Seven to one was picked on the boards it is judged by, so on other boards it would likely gain a little less than 0.39 points; its neighbours gain 0.37 on the same boards.
- Smaller boards leave less to gain, over 100,000 boards each. With a safe tile: 0.03 points (−0.05 to +0.11) on intermediate boards and 0.07 points (0.03 to 0.11) on beginner ones. With a safe area: 0.02 points (−0.04 to +0.07) on intermediate boards, and on beginner ones the trade loses 0.03 points (0.01 to 0.05).
- This is how the hint plays with solver help on **Scores** and the slider where it starts, and on **Hints only**. It is the player behind the win rates quoted under [How the solver works](#-how-the-solver-works).

To repeat the runs:

```sh
# With a safe tile, the default
pnpm sim --games 100000 --policies random-corner,random-long-edge,random-short-edge,random-centre
pnpm sim --games 100000 --policies random-corner,certain-corner
pnpm sim --games 100000 --policies random-corner,border-corner
pnpm sim --games 100000 --policies border-corner,progress-corner
pnpm sim --games 100000 --policies progress-corner,endgame-corner
pnpm sim --games 1000000 --policies endgame-corner,trade-corner

# With a safe area
pnpm sim --start area --games 100000 --policies random-corner,random-long-edge,random-short-edge,random-centre
pnpm sim --start area --games 100000 --policies random-centre,certain-centre,border-centre
pnpm sim --start area --games 100000 --policies border-centre,progress-centre
pnpm sim --start area --games 100000 --policies progress-centre,endgame-centre
pnpm sim --start area --games 1000000 --policies endgame-centre,trade-centre
```

## 🛠️ Development

Requires Node 26 and [pnpm](https://pnpm.io).

```sh
pnpm install
pnpm dev        # dev server
pnpm test       # unit tests
pnpm e2e        # browser tests against the production build
pnpm verify     # format check, lint, unused code, type check, unit tests, build, simulator smoke run
pnpm coverage   # unit tests, with a report of the lines they ran
pnpm mutate     # mutation testing of src/core/ (hours; --mutate <file> for one file)
pnpm sim        # compare guessing policies over thousands of games
pnpm build      # production build into dist/
pnpm preview    # serve the production build
```

Built with Svelte 5, TypeScript and Vite. The styles are its own (`src/app.css` has the colours of both themes); there is no CSS framework. `pnpm-workspace.yaml` only allows package versions that have been public for at least seven days.

- `src/core/` — the game engine and the solver. Pure TypeScript with no DOM access.
- `src/app/` — the game session, the solver's web worker, best times.
- `src/ui/` — Svelte components.
- `docs/heuristics.md` — the page on the guessing rules. It is read here on GitHub and shown by the game as well: `build/` turns it into HTML when the app is built, so the app still ships no library of its own.
- `e2e/` — browser tests (Playwright), including touch input on an emulated phone.
- `sim/` — the policy simulator, a Node command-line tool.

The browser tests need no browser download: they drive the Edge that comes with Windows, or Chrome on other systems. Set `E2E_BROWSER` to use another one (`chrome`, `msedge`, or `chromium` after `pnpm exec playwright install chromium`).

Pushing to `main` runs the checks and the browser tests, and deploys `dist/` to GitHub Pages (`.github/workflows/`). The repository's Pages source must be set to "GitHub Actions".

### 🤖 Comparing guessing policies

When nothing is provably safe, something has to be guessed, and how to guess is a policy (`src/core/policy/`). `pnpm sim` plays the same seeded games with each policy on worker threads and reports the win rate of each with a 95% interval, how many guesses a game it needed and how many of those were a random pick among tiles it held equal, and the difference from the first policy game by game:

```sh
pnpm sim --board difficult --games 10000 --policies first,centre
pnpm sim --start area --policies random-corner,random-centre
pnpm sim --start area --policies trade-corner,trade-at-3-3   # any first click: row 3, column 3, from 0
pnpm sim --help
```

`--start area` plays by the other rule of the first click, under which no tile next to it is a mine either. The benchmarks above were measured under both; a policy whose name ends in `-centre` opens the middle of the board first, which is the start to compare from under that rule.

Because every policy plays the same boards, only the games that one wins and the other loses count towards the difference, which takes fewer games to settle than comparing two separate samples, and far fewer when the policies agree on most games. The result is the same on any number of threads.

## 📜 History

This started as a university project: the game was written in the summer after first year, and the solver was added during second year. `legacy/` holds that version as it was, in plain JavaScript with jQuery and Bootstrap 4. The current code is a later rewrite that keeps the game and the idea of the solver, and replaces the implementation.

🤖 The rewrite was made with [Claude Code](https://claude.com/claude-code): the code, the tests, the benchmarks and the texts of this version were written by Anthropic's Claude Fable 5.2 model at high effort, working to the author's direction.

## 📄 Licence

The code is released under the [MIT licence](LICENSE).

The mine icon (`bomb-solid.svg`, and the page icon drawn from it) is not covered by it: it comes from [Font Awesome Free](https://fontawesome.com) and is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Bootstrap Icons are used under their MIT licence.
