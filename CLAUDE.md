# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A browser Minesweeper ("WebSweeper" in the UI) with a built-in solver that annotates every closed tile with its exact mine probability after each move. It is a static site (HTML + CSS + JS only, no server) deployed to GitHub Pages.

Stack: Svelte 5 (runes, no SvelteKit) + TypeScript, built by Vite, styled with Bootstrap 5 CSS imported from npm in `src/main.ts`. There is no Bootstrap JS and no jQuery; Svelte state drives the collapsing panel and the modal.

## Commands

Package manager is pnpm. `pnpm-workspace.yaml` sets `minimumReleaseAge: 10080`, so only package versions at least 7 days old install; do not lower or bypass it. GitHub Actions in `.github/workflows/` are pinned to commit SHAs for the same reason; when bumping one, pick a release at least 7 days old and look the SHA up, do not guess it.

- `pnpm dev` — dev server
- `pnpm build` / `pnpm preview` — production build into `dist/` and serve it
- `pnpm e2e` — Playwright browser tests in `e2e/`. Builds and serves the production build itself (port 4173). `pnpm e2e e2e/touch.spec.ts` or `-g "name"` for a subset.
- `pnpm test` — Vitest, one run (`src/**/*.test.ts`); `pnpm vitest run path/to/file.test.ts` or `-t "name"` for a single test. Add `--silent=false` to see `console.log` from passing tests.
- `pnpm check` — svelte-check (type checking for `.ts` and `.svelte`), then `tsc` over `e2e/` and `playwright.config.ts`
- `pnpm lint` — oxlint (warnings do not fail it, but keep it clean)
- `pnpm format` / `pnpm format:check` — Prettier
- `pnpm verify` — format check, lint, type check, unit tests and build; run before committing. It does not run the browser tests. CI runs `pnpm verify` and then `pnpm e2e`, and so does the deploy workflow before it publishes.

TypeScript is pinned to 6.x because svelte-check does not yet accept 7.x as a peer.

`vite.config.ts` uses `base: './'` so the build works from any GitHub Pages sub-path; keep asset references relative. The worker is created with `new Worker(new URL('./solver.worker.ts', import.meta.url), { type: 'module' })`, written out in full so Vite bundles it as a separate file.

## Layout and the import rule

```
src/
  core/         pure TypeScript: no DOM, no Svelte, no Date, no Math.random
    types.ts    BoardConfig, BoardView, GameState, cell constants
    board.ts    index/row/col conversion, neighbours
    rng.ts      seeded PRNG (mulberry32)
    game.ts     createGame, reveal, toggleFlag, chord, forfeit, toView
    solver/     see "Solver" below; solver/testing/ is for tests only
    testing/    layout helpers for engine tests
  app/          state between the core and the UI
    session.svelte.ts   GameSession (runes)
    solverClient.ts, solver.worker.ts
    modes.ts, bestTimes.ts, time.ts
    assist.ts   levels of solver help, best-time keys
  ui/           Svelte components, icons, formatting helpers
  App.svelte, main.ts, app.css
e2e/            Playwright tests; may import from src/core/ only
```

`core/` imports nothing outside `core/`. `app/` imports `core/`. `ui/` imports `app/` and `core/`. Tests sit beside the code they test.

## Engine (`src/core/game.ts`)

`GameState` is immutable. Every operation is a pure function that returns a new state, or **the same object when nothing changed** (callers rely on `next === state` to skip work). Arrays inside a state are never written after creation.

- Mines are placed on the first reveal from the game's seed and exclude only the clicked tile; its neighbours may hold mines. This is a deliberate product decision, not an oversight.
- Flood fill does not open flagged tiles. Chording acts only when the adjacent flags equal the number.
- `toView(state)` produces a `BoardView`: per tile `0`–`8`, `CLOSED`, `FLAGGED`, or `MINE` (unflagged mines, shown only after a loss). Code outside `core/` reads the board through the view, not through `mineMask` / `tiles`.
- `forfeit` ends a game as lost without opening anything (the 59:59 time limit).

## Solver (`src/core/solver/`)

**The `BoardView` boundary:** the solver receives only a view, so it cannot see mine positions. It also ignores flags (a flagged tile is just a closed tile), so a wrong flag cannot corrupt it and toggling a flag never needs a re-solve.

Pipeline, entry point `solve(view, options?)` in `index.ts`:

1. `frontier.ts` — one constraint per open number ("exactly n of these closed tiles are mines"), then propagation to a fixpoint: all-safe / all-mines, substitution of decided tiles, and the subset rule. Does not use the total mine count and does not find every contradiction.
2. `components.ts` — union-find split of the remaining constraints into independent components.
3. `enumerate.ts` — `countComponent` counts a component's solutions per mine total without listing them. Tiles with identical constraint membership form a class decided at once ("j of s", weight `C(s, j)`); classes are processed in an order that walks along the frontier, and partial assignments that leave every still-open constraint needing the same number of mines are merged into one state. A forward pass gives the counts, a backward pass the per-tile marginals. Cost follows the number of constraints open at once, not the number of solutions.
4. `combine.ts` — ties components together through the total mine count: leftover mines go on the unconstrained tiles in `C(U, leftover)` ways. Produces the grand total, a weight vector per component, and the residual for unconstrained tiles.
5. `index.ts` — assembles `SolverResult`.

Things to preserve:

- All counts are `bigint`. Certainty (`safe` / `mines`, probability exactly 0 or 1) is decided on the integers; an uncertain tile is clamped so it never rounds to exactly 0 or 1.
- Work is bounded by `nodeBudget` (default `DEFAULT_NODE_BUDGET`, roughly half a second), shared by all components and spent on the smallest first. Past it the result is `partial`, and every value in it is still exact: propagation's findings, plus, for each component that was counted, the tiles that are certain within it and, if all its solutions hold the same number of mines, its probabilities (`settleAlone`). Everything else is `NaN`, the residual included. Do not fill the gaps with estimates; a tile's probability in any other component depends on the ones that were not counted.
- `inconsistent` means no layout fits the view. The engine cannot produce such a view while a game is in progress; a view taken after a loss can, so do not solve those.
- Correctness rests on `solver/testing/oracle.ts`, a deliberately naive brute-force enumerator that shares no code with the solver. `solve.test.ts` compares the two on thousands of small positions; `playthrough.test.ts` plays full games and asserts soundness and loose timing bounds. Keep the oracle independent.

## Session and worker (`src/app/`)

`GameSession` (`session.svelte.ts`) owns one game: the `GameState`, the latest `SolverResult`, the timer, the hint and the outcome. It is driven entirely by its methods and uses no `$effect`, so tests construct it directly with a fake solver client, clock and storage.

- A solve is requested after every move that changes the board and leaves the game in progress, never after a flag toggle. `solverClient.ts` runs it in a web worker; a newer request terminates the worker of an unfinished one, and the superseded promise resolves to `null`.
- `session.solver` describes the position before the last move until the new answer arrives, and is kept after the game ends. The UI must not paint probabilities onto tiles that are no longer closed.
- Solver help has four levels (`assist.ts`): `off`, `shading`, `percentages`, `auto-flag` (the default), each including the ones before. The solver runs at every level; the level only decides what is shown and done with the answer. `session.assist` is the level that is on (change it with `setAssist`, which also remembers it under `websweeper:assist:v1`); `session.assistUsed` is the highest level seen during the current game, and that is the level the game's time counts under, so help cannot be switched on for a look and off again. With help off there are no hints either.
- Auto-flagging flags closed tiles the solver proves to be mines; it never removes a flag.
- A hint ranks a tile the solver gave no value (a `partial` result, or no result yet) by the average over all such tiles: the mines not accounted for by the known values, divided by the number of those tiles.
- Best times live under the single `localStorage` key `websweeper:bestTimes:v1`, as `timeKey(config, level) → milliseconds`: `"{smaller}x{larger}x{mines}"` for `auto-flag` and `"{smaller}x{larger}x{mines}:{level}"` for the other levels. The bare key for full help is deliberate: it is what times recorded before levels existed are stored as. Never call `localStorage.clear()`: every project on a `github.io` origin shares the same storage.
- Under Vitest, Svelte compiles in server mode, where `$derived` is recomputed on every read; compare derived objects with `toEqual`, not `toBe`.

## UI (`src/ui/`)

- Nothing reads game state back from the DOM. `Board.svelte` renders from `session.view` and `session.solver`, and handles all input through one delegated set of listeners, identifying tiles by `data-index`.
- Board sizing is CSS only (container query units on `.area`, `--rows` / `--cols` on `.board`); there is no resize handler and no hard-coded navbar height.
- Enter requests a hint from a window-level handler in `App.svelte`, except when focus is in a real control or in the help dialog. On a focused tile Enter must not open it; Space does, `F` flags. The lightbulb button in the navbar is the same hint for mouse and touch.
- `HelpModal.svelte` ("How to play", the **?** button) is the in-game list of controls. It is a native `<dialog>` opened with `showModal()`. When a control is added or changed, update it, the README's table and the tooltips (`title` attributes) together.
- The navbar is one line that never wraps: the name is cut short before anything else gives way. A new item in it has to fit at 320 px; `e2e/touch.spec.ts` checks that.
- Touch: a press of 500 ms flags while still held, and the release must not also open the tile.
- Icons are inline SVG imported with `?raw` in `icons.ts` (Bootstrap Icons, plus `bomb-solid.svg` for the mine). The bomb is from Font Awesome Free (CC BY 4.0); the comment inside the file is its attribution, so keep it.

## Browser tests (`e2e/`)

Playwright runs the production build in an installed browser (Edge on Windows, Chrome elsewhere and in CI; `E2E_BROWSER` overrides), so there is no browser download. Two projects: `desktop`, and `phone` (an emulated Pixel 7, which runs only `touch.spec.ts`).

- Boards are made predictable by replacing `crypto.getRandomValues` in the page, which is where the session takes each game's seed from. The tests then replay the same game with the engine imported from `src/core/` and compare the whole board (`expectBoard`), and compare the figures on the page with `solve` run in the test process. If the way the session seeds a game changes, `start` in `e2e/helpers.ts` has to change with it.
- The seed is found by `findSeed`, not hard-coded, so a change to mine placement picks another suitable board instead of breaking every test.
- A mouse opens the mode panel by hovering the navbar, and a click on the toggle button would then close it; use `hoverPanelOpen` / `chooseAssist` / `leavePanel`. The open panel covers the top of the board.
- Long presses go through the browser's touch input (`Input.dispatchTouchEvent`), not synthetic DOM events. This is still an emulated phone, not a real one.
- Every test fails if the page logs an error or throws.

Look at layout changes in a browser as well; the tests check geometry, not appearance.

## Legacy (`legacy/`)

The original university version (`index.html`, `app.js`): sloppy-mode JavaScript with jQuery and Bootstrap 4, using the DOM as game state. It is kept as a historical reference, is excluded from Prettier and oxlint, is not part of the build, and should not be edited. Open `legacy/index.html` in a browser to run it (it needs network access for its CDN dependencies).
