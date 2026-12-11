# CLAUDE.md

Guidance for Claude Code in this repository. This file holds what applies everywhere. Each area has notes of its own (see "Notes per area"), which load when a file in that directory is read.

## What this is

A browser Minesweeper ("WebSweeper" in the UI) with a built-in solver that annotates every closed tile with its exact mine probability after each move. It is a static site (HTML + CSS + JS only, no server) deployed to GitHub Pages.

Stack: Svelte 5 (runes, no SvelteKit) + TypeScript, built by Vite. The styles are the project's own (`src/app.css` and the components); there is no CSS framework and no runtime dependency at all (`marked` runs when the app is built, never in the browser).

## Commands

Package manager is pnpm. `pnpm-workspace.yaml` sets `minimumReleaseAge: 10080`, so only package versions at least 7 days old install; do not lower or bypass it. GitHub Actions in `.github/` are pinned to commit SHAs for the same reason; when bumping one, pick a release at least 7 days old and look the SHA up, do not guess it.

- `pnpm dev` — dev server
- `pnpm build` / `pnpm preview` — production build into `dist/` and serve it
- `pnpm e2e` — Playwright browser tests in `e2e/`. Builds and serves the production build itself (port 4173). `pnpm e2e e2e/touch.spec.ts` or `-g "name"` for a subset.
- `pnpm sim` — plays seeded games with each guessing policy and compares their win rates; see `sim/CLAUDE.md`. `pnpm sim --help` lists the options.
- `pnpm test` — Vitest, one run (`src/**/*.test.ts`, `sim/**/*.test.ts` and `build/**/*.test.ts`); `pnpm vitest run path/to/file.test.ts` or `-t "name"` for a single test. Add `--silent=false` to see `console.log` from passing tests.
- `pnpm check` — svelte-check (type checking for `.ts` and `.svelte`), then `tsc` over `e2e/` and `playwright.config.ts`, over `sim/` and over `build/`
- `pnpm lint` — oxlint (warnings do not fail it, but keep it clean)
- `pnpm knip` — knip: files nothing imports, exports nothing uses, dependencies nothing needs. It fails on any of them. Take the `export` off what only its own file uses, and delete what nothing uses. A file it cannot know is a start (run by a script, not imported) goes under `entry` in `knip.json`.
- `pnpm coverage` — the unit tests with a report of the lines they ran, printed and as pages in `coverage/`. It covers `src/core/`, `src/app/`, `sim/`, `build/` and the helpers of `src/ui/` only: the components are tested in a browser, and the files of `src/ui/` that only they use (`exclude` in `vite.config.ts`) with them. `sim/cli.ts` shows as untested because the unit tests cannot start it; `sim:smoke` does. There is no threshold: a line that ran is not a line that was checked.
- `pnpm mutate` — Stryker: changes the code one small thing at a time (a `<` to `<=`, a condition to `true`) and runs the tests that reach it; a change no test notices has "survived" and is listed, with the page `reports/mutation.html`. This is the check of the tests themselves. It takes in what the unit tests cover (`mutate` in `stryker.config.json`): `src/core/`, `src/app/`, `sim/`, `build/` and the helpers of `src/ui/`, not the components, which only the browser tests run. All of it takes hours, most of them on core, so it is run by hand and not by `verify` or CI: `pnpm mutate --mutate src/core/solver/combine.ts` does one file, and `--mutate` with a pattern and the `!` exclusions of the config a directory. `stryker.vitest.config.ts` gives its runs a longer time per test. Many survivors cannot alter a result (a search cut short sooner, a loop run once too often); a test is owed only to those that can. A rune has to stay where Svelte allows it, so a change that would wrap one is switched off where it stands with a `// Stryker disable` comment (the constructor of `GameSession`).
- `pnpm format` / `pnpm format:check` — Prettier
- `pnpm verify` — format check, lint, knip, type check, unit tests, build, and a 40-game run of the simulator on two threads (`sim:smoke`); run before committing. It does not run the browser tests. The deploy workflow runs `pnpm verify` and then `pnpm e2e` on every push to `main` and publishes only if both pass; the CI workflow runs the same on pull requests. The steps are written once, in `.github/actions/checks/action.yml`.

TypeScript is pinned to 6.x because svelte-check does not yet accept 7.x as a peer.

`vite.config.ts` uses `base: './'` so the build works from any GitHub Pages sub-path; keep asset references relative. The worker is created with `new Worker(new URL('./solver.worker.ts', import.meta.url), { type: 'module' })`, written out in full so Vite bundles it as a separate file.

## Layout and the import rule

```
src/
  core/         pure TypeScript: no DOM, no Svelte, no Date, no Math.random
    types.ts    BoardConfig, BoardView, GameState, cell constants
    board.ts    index/row/col conversion, neighbours
    boards.ts   the preset boards (easy, normal, difficult)
    rng.ts      seeded PRNG (mulberry32)
    game.ts     createGame, reveal, toggleFlag, chord, forfeit, toView
    solver/     exact mine probabilities from a view; solver/testing/ is for tests only
    policy/     what to open when nothing is proven safe; safest.ts ranks the tiles,
                lookahead.ts scores a tile by what opening it could show,
                trade.ts weighs a tile's safety against what it could show,
                endgame.ts searches every line of play once few layouts are left,
                progress.ts gives that as a chance for every tile, and risk.ts
                blends it with the mine chance into the figure a tile shows,
                hint.ts puts trade and endgame together for the hint button;
                policy/testing/ is for tests only
    testing/    layout helpers for engine tests
  app/          state between the core and the UI
    session.svelte.ts   GameSession (runes)
    solverClient.ts, solver.worker.ts
    solverWork.ts   what the worker answers, apart from it for the tests
    storage.ts  reading and writing localStorage without ever throwing
    modes.ts, bestTimes.ts, time.ts
    results.ts  games won and lost, per board and level of help
    board.ts    the board the player chose, and remembering it
    assist.ts   levels of solver help, best-time keys
    start.ts    what the first click is protected from, and remembering it
    route.ts    what the address asks for: the game, or the text on the solver
    theme.ts    light, dark or as the device is set
    safety.ts   the player's weight of safety against progress
  ui/           Svelte components, icons, formatting helpers; keys.ts maps a key
                to the tile it moves the keyboard to; figures/ draws the pictures
                of the text on the solver, the boards from the game's tiles
  App.svelte, main.ts, app.css
e2e/            Playwright tests; may import from src/core/ only
docs/           the README's screenshots, and heuristics.md with its figures
build/          the Vite plugin that makes heuristics.md the HTML the app shows
sim/            the policy simulator (Node); may import from src/core/ only
legacy/         the original university version; frozen (see below)
```

`core/` imports nothing outside `core/`. `app/` imports `core/`. `ui/` imports `app/` and `core/`, and `Heuristics.svelte` imports `docs/heuristics.md`. `build/` is imported by `vite.config.ts` only. Tests sit beside the code they test.

## Notes per area

| File                 | What it covers                                                                                                                                              |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/core/CLAUDE.md` | the engine, the solver and what must be preserved in it, the guessing policies, the hint's tiles, the figure on a tile                                      |
| `src/app/CLAUDE.md`  | `GameSession`, the worker, the levels of solver help, hints, settings and records in `localStorage`                                                         |
| `src/ui/CLAUDE.md`   | the components, keyboard and touch, styles and themes (`src/app.css`), and the text on the solver as a page of the app (`App.svelte`) with its live figures |
| `sim/CLAUDE.md`      | the simulator, and how a benchmark is measured                                                                                                              |
| `e2e/CLAUDE.md`      | the browser tests and their helpers                                                                                                                         |
| `docs/CLAUDE.md`     | `docs/heuristics.md` and its pictures                                                                                                                       |
| `build/CLAUDE.md`    | the plugin that turns `docs/heuristics.md` into the HTML the app shows                                                                                      |

A file loads on its own when a file in its directory is read. Read it first when a task starts somewhere else: `src/app.css`, `App.svelte` and `index.html` go by `src/ui/CLAUDE.md`, and a change to a guessing rule by `src/core/CLAUDE.md`, `sim/CLAUDE.md` and `docs/CLAUDE.md` together. When a change makes a statement in one of them untrue, correct it in the same commit. They hold rules and reasons, not history: what a thing used to be belongs in the commit message.

## Decisions that hold everywhere

These are the user's product decisions. Do not undo one as a side effect of something else.

- **The first click.** What the first tile is protected from is the game's `StartRule`: `tile` (the default; only the clicked tile is no mine, so its neighbours may be) or `area` (its neighbours too, so the first click opens an area). The default is deliberate, not an oversight, and it is the rule the guessing rules, their weights and their limits were chosen under. Under each rule the same seed must go on dealing the same board.
- **The solver sees only a `BoardView`**, never where the mines are, and it ignores flags. Code outside `core/` reads the board through the view as well.
- **Solver help has four levels**: `off`, `hints` ("Hints only"), `chances` ("Chances") and `full` ("Scores", the default). Each level keeps the board and the hint to one measure: at `chances` the tiles show the chance of a mine and a hint is a least likely mine, never another tile; at `full` they show the risk and a hint is the tile with the lowest risk (and the search near the end); at `hints` the board shows nothing and a hint is the best move known. The user asked for exactly that split. `src/app/CLAUDE.md` has the details.
- **A game the `0` key was used in counts for nothing**, neither a time nor a win or a loss. Do not turn it into a level of help with records of its own.
- **Records** are kept per board, per level of help, per games with a hint or without, and per rule of the first click. The storage key strings and the keys inside them never change: a renamed key loses a player's records.
- **Nothing of a game is stored**: a reload starts a new game. Only settings and records are remembered.
- **Never call `localStorage.clear()`**: every project on a `github.io` origin shares the same storage.
- **A slip must not end a game or erase anything.** That is why new-game is Shift+`N`, why its button is away from the hint button, and why "Reset all records" asks first.
- **The controls are listed in three places**: the help dialog (`HelpModal.svelte`), the README's table and the tooltips (`title` attributes). Change them together.
- **Benchmarks are given in two places**: the README's "Benchmarks" in short and `docs/heuristics.md` in full, each under both rules of the first click. When a rule, a weight or a measured figure changes, change both. The charts the app draws in the text hold the same figures once more (`src/ui/figures/measured.ts`), and a test fails while they differ from the text.
- **Colours live in `src/app.css`**, each as a custom property with a light and a dark value. Components name a property and never a colour of their own. The one exception is a colour of a contrast theme of the device, named as the theme names it (`Highlight`, `CanvasText`) inside `@media (forced-colors: active)`: that one is the device's.

## Legacy (`legacy/`)

The original university version (`index.html`, `app.js`): sloppy-mode JavaScript with jQuery and Bootstrap 4, using the DOM as game state. It is kept as a historical reference, is excluded from Prettier and oxlint, is not part of the build, and should not be edited. Open `legacy/index.html` in a browser to run it (it needs network access for its CDN dependencies).
