# 💣 WebSweeper

Minesweeper in the browser with a solver looking over your shoulder: after every move it works out the exact probability that each closed tile hides a mine, and shows how risky each one is to open.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshot-dark.png">
  <img src="docs/screenshot-light.png" alt="A game in progress: closed tiles are shaded and labelled with their risk, and one is lit up as a hint">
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
| Go to the hinted tile              | `H`                                         |
| Have the solver make the next move | `0`                                         |
| New game                           | Shift + `N`, or the button in the settings  |

- ⌨️ The keys start from the top left tile. Tab comes back to the tile the keyboard was last on.
- 😛 `0` has the solver play for you. It opens every tile that is provably safe. When there is none it shows a hint, and pressed again it opens the hinted tile, which may be a mine. Pressed again and again it plays the whole game. A game it was pressed in is marked 😛 and is not counted: no time, no win, no loss. It needs solver help to be on.

- ❓ The **?** button in the top bar shows these controls in the game.
- 🍀 The first tile you open is never a mine. Its neighbours can be, unless **First click** in the settings is set to **Safe area**: then no tile next to it is a mine either, and the first click always opens an area. Changing it starts a new game, and the choice is remembered.
- Double clicking a number only does something when the flags around it match the number.
- Closed tiles are shaded by their risk, the redder the riskier, and show it as a percentage: the lower, the better the tile. A tile that is provably safe is green. The risk weighs a tile's chance of being a mine against its chance of proving another tile safe, which would make the move after it a certain one.
- ⚖️ A slider in the settings sets the weights, from safety alone to progress alone. It starts at 90% safety, which wins the most games (see [Benchmarks](#-benchmarks)). At 100% the risk is the plain chance of a mine, shown on the tiles next to a number. While some tile is provably safe there is nothing to weigh, and the figures are the plain chances at any setting. The choice is remembered.
- The percentage in the top bar is always the chance of a mine for any tile that touches no number. It is shaded as a tile with that chance is.
- 🚩 Tiles the solver proves to be mines are flagged for you.
- 💡 A hint points at a tile that is provably safe if one exists, otherwise at the tile with the lowest risk by the weights of the slider. Near the end of a game it tries every way the game could go and points at the tile that wins most often, which is sometimes not the one with the lowest figure. Both win more games than the least likely mine alone (see [Benchmarks](#-benchmarks)). The first hint is always a corner, under either rule of the first click; whether a corner is the best start with a safe area has not been measured.
- ⚙️ The sliders button in the top bar opens the settings: the board, the first click, solver help, the theme, a button that starts the board over, and one that resets all records.
- 📖 The book button beside it opens [How the solver guesses](docs/heuristics.md) inside the game: the rules a hint goes by, with pictures. The game in progress waits, and the same button leads back to it.
- How much the solver shows is up to you: "Solver help" in the settings has four levels, each adding to the one before. **Off** is plain Minesweeper, with no hints. **Shading** colours the tiles. **Percentages** adds the figures. **Auto-flag**, the default, also places the flags. The choice is remembered.
- Easy is 9×9 with 10 mines, Normal 16×16 with 40, Difficult 16×30 with 99 (turned to 30×16 on a tall screen). Custom goes from 2×2 to 30×30, with at most one mine fewer than there are tiles. With a safe area it goes from 4×4, with at most nine mines fewer, so that the area fits wherever the first click lands.
- 🌗 The page is light or dark as your device is set, or held to one of the two in the settings.
- 👀 When a game is over, "View board" puts the result aside so that you can look at the board.
- 💾 Your settings are kept in your browser's local storage: the board, the first click, the level of solver help, the slider and the theme are as you left them when you reload the page or come back. The game itself is not kept, so a reload starts a new one.
- 🏆 Best times are kept in your browser's local storage, separately for each board, each rule of the first click, each level of solver help, and for games played with a hint and games played without. A game counts under the most help that was switched on at any point during it, and as a game with hints once a hint has shown. A game is lost at 59:59.
- 📊 The games you won and lost are counted the same way, per board, first click, level of solver help and use of hints, and the result of a game shows them: "12 of 20 · 60%". A game left for a new one is not counted, and neither is a game in which `0` was pressed.
- 🗑️ The result of a game has a **Reset** for the best time and one for the games won, each for the board, first click, level of help and use of hints that game counted under. **Reset all records** in the settings erases every best time and every game counted at once. It asks once more before it does, and it leaves your settings as they are.

## 🧠 How the solver works

The solver sees only what the player sees: the open numbers and the total mine count. It never looks at where the mines are, and it ignores flags, so a wrong flag cannot mislead it.

1. **Constraints.** Every open number says "exactly _n_ of my closed neighbours are mines".
2. **Propagation.** Simple deductions run until nothing changes: a number whose remaining neighbours must all be mines or all be safe; and, when one number's neighbours are a subset of another's, the difference between the two.
3. **Components.** What remains is split into groups of tiles that share no constraint with each other, so each can be counted on its own.
4. **Counting.** For each group, the solver counts how many mine layouts satisfy its constraints, separately for every possible number of mines in the group, and in how many of those each tile is a mine. It never lists the layouts. Tiles that appear in exactly the same constraints are handled as one choice ("2 of these 5"), and partial layouts that leave the remaining constraints in the same state are merged, which keeps long frontiers cheap.
5. **The mine count.** The groups are tied together by the total: if the groups hold _k_ mines between them, the rest must fit on the tiles that touch no number, in `C(unconstrained, remaining − k)` ways. Weighting every combination by that factor gives the exact probability for each tile, and the shared probability for the tiles away from the numbers.

All counts are exact integers (`bigint`); a tile is reported as certain only when the integers say so. The work is bounded. On a pathological position the solver leaves the groups it cannot count without a figure, and still reports what is exact without them: the tiles that are certain within the other groups, and the probabilities of any group whose number of mines is fixed. The page says so in a message that comes up for a few seconds.

The solver is checked against a brute-force enumerator on thousands of small positions and plays a few hundred full games in the test suite. On expert boards a solve takes well under a millisecond. Playing its own hints (open what is proven safe, otherwise the tile that is best by its chance of being safe and, for a ninth as much, its chance of proving another tile safe, and near the end the tile that wins most often when every line of play is tried) it wins 40.7% of expert games, 78.3% of intermediate and 91.7% of beginner ones (200,000 expert games, 100,000 of each of the others).

What it does when it has to guess, rule by rule and with pictures, is in [How the solver guesses](docs/heuristics.md). The game shows the same page, under the book button of its top bar.

## 📊 Benchmarks

Measured with the simulator (`pnpm sim`, described under [Development](#-comparing-guessing-policies)) on the expert board, 16×30 with 99 mines, over 100,000 seeded games per row (200,000 in the last table). In every row the player first opens each tile the solver proves safe; the rows differ only in what is done when there is none. Intervals are 95%. [How the solver guesses](docs/heuristics.md) goes through the same rules at length: how each one works, the likely reason it helps, and the rules that were tried and gained nothing.

### 🎯 Where to click first

The guess is always the least likely tile, a random one among equals. Only the first click differs.

| First click            | Games won | 95% interval   | Difference from the corner |
| ---------------------- | --------- | -------------- | -------------------------- |
| A corner               | 35.7%     | 35.4% to 35.9% |                            |
| Middle of a long side  | 34.4%     | 34.1% to 34.7% | −1.2 points (−1.6 to −0.9) |
| Middle of a short side | 34.3%     | 34.0% to 34.6% | −1.4 points (−1.7 to −1.0) |
| Middle of the board    | 32.6%     | 32.3% to 32.8% | −3.1 points (−3.5 to −2.7) |

- 🥇 A corner is the best of the four. The two sides cannot be told apart: the short side is 0.1 points behind the long one, with an interval from −0.5 to +0.3.
- The likely reason is how often the first tile is a zero and opens an area: 49.8% of the time for a corner (3 neighbours), 31.3% for a side (5) and 15.4% for the middle (8). This is a calculation, not something the benchmark isolates.
- The order depends on the rule that only the clicked tile is protected. If its neighbours were protected too, every first click would open an area. The game has that rule as well ("Safe area"), and the simulator plays by it with `--start area`; no figure here was measured under it.
- This is why a hint on an untouched board points at a corner.

### 🎲 What the probabilities are worth

Both players open a corner first. One guesses with the probabilities; the other ignores them.

| When nothing is proven safe                      | Games won | 95% interval   |
| ------------------------------------------------ | --------- | -------------- |
| The least likely tile, a random one among equals | 35.7%     | 35.4% to 35.9% |
| A random tile that is not proven to be a mine    | 22.9%     | 22.6% to 23.1% |

- 📈 The probabilities are worth 12.8 points (12.5 to 13.1) on the same 100,000 boards, about 1.6 times as many wins.
- Both players get every provably safe tile from the solver, including the ones that take the total mine count to find, so this measures the guessing alone.

### 🧭 Choosing among equally likely tiles

Most guesses are a choice among several tiles with the same lowest probability. All three players open a corner first and guess a least likely tile; they differ in which one.

| Among equally likely tiles                                       | Games won | 95% interval   |
| ---------------------------------------------------------------- | --------- | -------------- |
| A random one                                                     | 35.7%     | 35.4% to 35.9% |
| One with the fewest neighbours: a corner, else an edge, else any | 37.9%     | 37.6% to 38.2% |
| The one most likely to prove another tile safe                   | 39.6%     | 39.3% to 39.9% |

- 📈 Preferring corners and edges is worth 2.3 points (1.9 to 2.6) on the same 100,000 boards.
- The likely reason is the one given for the first click: a tile with fewer neighbours is more often a zero and opens an area. The second player also needs fewer guesses, 4.45 a game against 4.90.
- 🔭 Looking one move ahead is worth another 1.7 points (1.4 to 2.0). For each number a tile could show, the third player solves the position with that number in place, and adds up the layouts in which some other tile then becomes provably safe. The tile with the most such layouts is the one most likely to make the next move a certain one. It needs 4.3 guesses a game.

### 🏁 Trying everything near the end

The solver counts the layouts that fit the board without listing them, because there are usually far too many. Late in a game there are few. Both players guess as the third player above; once at most 1,000 layouts are left, the second one lists them and tries every line of play: every tile, every number it could show, and every move after that.

| With at most 1,000 layouts left                                 | Games won | 95% interval   |
| --------------------------------------------------------------- | --------- | -------------- |
| The same rule as before                                         | 39.6%     | 39.3% to 39.9% |
| The tile that wins the most layouts with the best play after it | 40.3%     | 40.0% to 40.6% |

- 📈 The search is worth 0.8 points (0.7 to 0.9) on the same 100,000 boards.
- The tile it picks is not always a least likely mine. A tile that is a mine more often can still win more games when the number it shows settles more of what is left.
- This is how the hint plays once few layouts are left.

### ⚖️ Trading a little safety for progress

Until the search takes over, every player above guesses a least likely mine and looks ahead only to choose among equals. The second player here scores every tile instead: nine parts its chance of being safe, one part its chance of being safe and proving another tile safe. It opens the tile with the highest score, so it passes over the safest tile when another is nearly as safe and far more likely to make the next move a certain one. Both players search near the end as above. This comparison ran on 200,000 boards: the 100,000 of the other tables and 100,000 more.

| While more than 1,000 layouts are left                              | Games won | 95% interval   |
| ------------------------------------------------------------------- | --------- | -------------- |
| A least likely mine, the one most likely to prove another tile safe | 40.3%     | 40.1% to 40.6% |
| The tile with the best score: nine parts safety, one part progress  | 40.7%     | 40.5% to 40.9% |

- 📈 The trade is worth 0.3 points (0.2 to 0.4) on the same 200,000 boards. The two players win different games on 5.3% of them. The second needs slightly fewer guesses, 4.2 a game against 4.3.
- The weight was chosen on the first 30,000 boards. On the 100,000 boards played after it was fixed, the gain is the same: 0.3 points (0.2 to 0.5).
- More weight on progress does worse. At four parts safety to one the gain is no longer clear, and at seven parts to three the player loses 0.4 points (0.0 to 0.8) over 30,000 boards.
- Smaller boards leave less to gain: 0.05 points (−0.03 to +0.12) on intermediate boards and 0.07 points (0.03 to 0.11) on beginner ones, over 100,000 boards each.
- This is how the hint plays with the slider where it starts, and the player behind the win rates quoted under [How the solver works](#-how-the-solver-works).

To repeat the runs:

```sh
pnpm sim --games 100000 --policies random-corner,random-long-edge,random-short-edge,random-centre
pnpm sim --games 100000 --policies random-corner,certain-corner
pnpm sim --games 100000 --policies random-corner,border-corner
pnpm sim --games 100000 --policies border-corner,progress-corner
pnpm sim --games 100000 --policies progress-corner,endgame-corner
pnpm sim --games 200000 --policies endgame-corner,trade-corner
```

## 🛠️ Development

Requires Node 26 and [pnpm](https://pnpm.io).

```sh
pnpm install
pnpm dev        # dev server
pnpm test       # unit tests
pnpm e2e        # browser tests against the production build
pnpm verify     # format check, lint, type check, unit tests, build, simulator smoke run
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

`--start area` plays by the other rule of the first click, under which no tile next to it is a mine either. The default is the rule every figure above was measured under.

Because every policy plays the same boards, only the games that one wins and the other loses count towards the difference, which takes fewer games to settle than comparing two separate samples, and far fewer when the policies agree on most games. The result is the same on any number of threads.

## 📜 History

This started as a university project: the game was written in the summer after first year, and the solver was added during second year. `legacy/` holds that version as it was, in plain JavaScript with jQuery and Bootstrap 4. The current code is a later rewrite that keeps the game and the idea of the solver, and replaces the implementation.

🤖 The rewrite was made with [Claude Code](https://claude.com/claude-code): the code, the tests, the benchmarks and the texts of this version were written by Anthropic's Claude Fable 5.2 model at high effort, working to the author's direction.

## 📄 Licence

The code is released under the [MIT licence](LICENSE).

The mine icon (`bomb-solid.svg`, and the page icon drawn from it) is not covered by it: it comes from [Font Awesome Free](https://fontawesome.com) and is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Bootstrap Icons are used under their MIT licence.
