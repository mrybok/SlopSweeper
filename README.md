# WebSweeper

Minesweeper in the browser with a solver looking over your shoulder: after every move, each closed tile shows the exact probability that it hides a mine.

![A game in progress: closed tiles are shaded and labelled with their mine probability](docs/screenshot.jpg)

It is a static page (HTML, CSS and JavaScript only), so it can be hosted anywhere, GitHub Pages included.

## Playing

| Action                            | Mouse / keyboard               | Touch            |
| --------------------------------- | ------------------------------ | ---------------- |
| Open a tile                       | Click, or Space on focus       | Tap              |
| Flag or unflag a tile             | Right click, or `F`            | Long press       |
| Open the neighbours of a number   | Double click the number        | Double tap       |
| Ask for a hint (highlighted blue) | Enter, or the lightbulb button | Lightbulb button |

- The **?** button in the top bar shows these controls in the game.
- The first tile you open is never a mine. Its neighbours can be.
- Double clicking a number only does something when the flags around it match the number.
- Closed tiles are shaded from black (safe) to red (mine). Tiles next to a number also show the percentage. The figure in the navbar is the chance for any tile that touches no number.
- Tiles the solver proves to be mines are flagged for you.
- A hint points at a tile that is provably safe if one exists, otherwise at one of the least likely mines.
- How much the solver shows is up to you: the mode panel has a "Solver help" switch with four levels, each adding to the one before. **Off** is plain Minesweeper, with no hints. **Shading** colours the tiles. **Percentages** adds the figures. **Auto-flag**, the default, also places the flags. The choice is remembered.
- Easy is 9×9 with 10 mines, Normal 16×16 with 40, Difficult 16×30 with 99 (turned to 30×16 on a tall screen). Custom goes from 2×2 to 30×30.
- Best times are kept in your browser's local storage, separately for each board and each level of solver help. A game counts under the most help that was switched on at any point during it. A game is lost at 59:59.

## How the solver works

The solver sees only what the player sees: the open numbers and the total mine count. It never looks at where the mines are, and it ignores flags, so a wrong flag cannot mislead it.

1. **Constraints.** Every open number says "exactly _n_ of my closed neighbours are mines".
2. **Propagation.** Simple deductions run until nothing changes: a number whose remaining neighbours must all be mines or all be safe; and, when one number's neighbours are a subset of another's, the difference between the two.
3. **Components.** What remains is split into groups of tiles that share no constraint with each other, so each can be counted on its own.
4. **Counting.** For each group, the solver counts how many mine layouts satisfy its constraints, separately for every possible number of mines in the group, and in how many of those each tile is a mine. It never lists the layouts. Tiles that appear in exactly the same constraints are handled as one choice ("2 of these 5"), and partial layouts that leave the remaining constraints in the same state are merged, which keeps long frontiers cheap.
5. **The mine count.** The groups are tied together by the total: if the groups hold _k_ mines between them, the rest must fit on the tiles that touch no number, in `C(unconstrained, remaining − k)` ways. Weighting every combination by that factor gives the exact probability for each tile, and the shared probability for the tiles away from the numbers.

All counts are exact integers (`bigint`); a tile is reported as certain only when the integers say so. The work is bounded. On a pathological position the solver leaves the groups it cannot count without a figure, and still reports what is exact without them: the tiles that are certain within the other groups, and the probabilities of any group whose number of mines is fixed.

The solver is checked against a brute-force enumerator on thousands of small positions and plays a few hundred full games in the test suite. On expert boards a solve takes well under a millisecond. Playing its own advice (open what is proven safe, otherwise the least likely tile) it wins about 38% of expert games, 77% of intermediate and 90% of beginner ones (10,000 games each, first click in a corner).

## Development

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

Built with Svelte 5, TypeScript and Vite, styled with Bootstrap 5. `pnpm-workspace.yaml` only allows package versions that have been public for at least seven days.

- `src/core/` — the game engine and the solver. Pure TypeScript with no DOM access.
- `src/app/` — the game session, the solver's web worker, best times.
- `src/ui/` — Svelte components.
- `e2e/` — browser tests (Playwright), including touch input on an emulated phone.
- `sim/` — the policy simulator, a Node command-line tool.

The browser tests need no browser download: they drive the Edge that comes with Windows, or Chrome on other systems. Set `E2E_BROWSER` to use another one (`chrome`, `msedge`, or `chromium` after `pnpm exec playwright install chromium`).

Pushing to `main` runs the checks and the browser tests, and deploys `dist/` to GitHub Pages (`.github/workflows/`). The repository's Pages source must be set to "GitHub Actions".

### Comparing guessing policies

When nothing is provably safe, something has to be guessed, and how to guess is a policy (`src/core/policy/`). `pnpm sim` plays the same seeded games with each policy on worker threads and reports the win rate of each with a 95% interval, and the difference from the first policy game by game:

```sh
pnpm sim --board difficult --games 10000 --policies first,centre
pnpm sim --help
```

Because every policy plays the same boards, only the games that one wins and the other loses count towards the difference, which takes fewer games to settle than comparing two separate samples, and far fewer when the policies agree on most games. The result is the same on any number of threads.

## History

This started as a university project: the game was written in the summer after first year, and the solver was added during second year. `legacy/` holds that version as it was, in plain JavaScript with jQuery and Bootstrap 4. The current code is a later rewrite that keeps the game and the idea of the solver, and replaces the implementation.

## Licence

The code is released under the [MIT licence](LICENSE).

The mine icon (`bomb-solid.svg`) is not covered by it: it comes from [Font Awesome Free](https://fontawesome.com) and is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Bootstrap and Bootstrap Icons are used under their MIT licences.
