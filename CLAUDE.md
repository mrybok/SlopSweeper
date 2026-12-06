# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A browser Minesweeper ("WebSweeper" in the UI) with a built-in solver that annotates every closed tile with its exact mine probability after each move. It is a static site (HTML + CSS + JS only, no server) deployed to GitHub Pages.

Stack: Svelte 5 (runes, no SvelteKit) + TypeScript, built by Vite. The styles are the project's own (`src/app.css` and the components); there is no CSS framework and no runtime dependency at all (`marked` runs when the app is built, never in the browser). See "Styles and themes" below.

## Commands

Package manager is pnpm. `pnpm-workspace.yaml` sets `minimumReleaseAge: 10080`, so only package versions at least 7 days old install; do not lower or bypass it. GitHub Actions in `.github/workflows/` are pinned to commit SHAs for the same reason; when bumping one, pick a release at least 7 days old and look the SHA up, do not guess it.

- `pnpm dev` — dev server
- `pnpm build` / `pnpm preview` — production build into `dist/` and serve it
- `pnpm e2e` — Playwright browser tests in `e2e/`. Builds and serves the production build itself (port 4173). `pnpm e2e e2e/touch.spec.ts` or `-g "name"` for a subset.
- `pnpm sim` — plays seeded games with each guessing policy and compares their win rates; see "Policies and the simulator" below. `pnpm sim --help` lists the options.
- `pnpm test` — Vitest, one run (`src/**/*.test.ts`, `sim/**/*.test.ts` and `build/**/*.test.ts`); `pnpm vitest run path/to/file.test.ts` or `-t "name"` for a single test. Add `--silent=false` to see `console.log` from passing tests.
- `pnpm check` — svelte-check (type checking for `.ts` and `.svelte`), then `tsc` over `e2e/` and `playwright.config.ts`, over `sim/` and over `build/`
- `pnpm lint` — oxlint (warnings do not fail it, but keep it clean)
- `pnpm format` / `pnpm format:check` — Prettier
- `pnpm verify` — format check, lint, type check, unit tests, build, and a 40-game run of the simulator on two threads (`sim:smoke`); run before committing. It does not run the browser tests. CI runs `pnpm verify` and then `pnpm e2e`, and so does the deploy workflow before it publishes.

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
    modes.ts, bestTimes.ts, time.ts
    results.ts  games won and lost, per board and level of help
    board.ts    the board the player chose, and remembering it
    assist.ts   levels of solver help, best-time keys
    start.ts    what the first click is protected from, and remembering it
    route.ts    what the address asks for: the game, or the text on the solver
    theme.ts    light, dark or as the device is set
    safety.ts   the player's weight of safety against progress
  ui/           Svelte components, icons, formatting helpers; keys.ts maps a key
                to the tile it moves the keyboard to
  App.svelte, main.ts, app.css
e2e/            Playwright tests; may import from src/core/ only
docs/           the README's screenshots, and heuristics.md with its figures
build/          the Vite plugin that makes heuristics.md the HTML the app shows
sim/            the policy simulator (Node); may import from src/core/ only
```

`core/` imports nothing outside `core/`. `app/` imports `core/`. `ui/` imports `app/` and `core/`, and `Heuristics.svelte` imports `docs/heuristics.md`. `build/` is imported by `vite.config.ts` only. Tests sit beside the code they test.

## Engine (`src/core/game.ts`)

`GameState` is immutable. Every operation is a pure function that returns a new state, or **the same object when nothing changed** (callers rely on `next === state` to skip work). Arrays inside a state are never written after creation.

- Mines are placed on the first reveal from the game's seed, around the tile clicked. What that tile is protected from is the game's `StartRule` (`createGame(config, seed, start)`, kept in `GameState.start`): `tile`, the default, excludes only the clicked tile, so its neighbours may hold mines; `area` excludes its neighbours too, so the first click is a zero and opens an area. The default is a deliberate product decision, not an oversight, and it is the rule the guessing rules, their weights and their limits were chosen under. The README and `docs/heuristics.md` give every benchmark under both rules: the shuffle under each must go on dealing the same board from the same seed.
- `maxMines(size, start)` in `board.ts` is the most mines a board holds under a rule, wherever the first click lands: every tile but one, or every tile but the largest area a click keeps clear (nine tiles on a board at least three each way). `createGame` refuses more.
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
5. `index.ts` — assembles `SolverResult`. `solveCounted` returns the number of layouts that fit the view beside it (`null` when `partial`).

`layouts.ts` (`listLayouts`) is apart from the pipeline: it lists the layouts one by one, by backtracking over the constraints `frontier.ts` leaves, and gives up above a limit. It exists for the endgame search; counting stays the job of the pipeline, which never lists anything. `layouts.test.ts` checks it against the oracle.

Things to preserve:

- All counts are `bigint`. Certainty (`safe` / `mines`, probability exactly 0 or 1) is decided on the integers; an uncertain tile is clamped so it never rounds to exactly 0 or 1.
- Work is bounded by `nodeBudget` (default `DEFAULT_NODE_BUDGET`, roughly half a second), shared by all components and spent on the smallest first. Past it the result is `partial`, and every value in it is still exact: propagation's findings, plus, for each component that was counted, the tiles that are certain within it and, if all its solutions hold the same number of mines, its probabilities (`settleAlone`). Everything else is `NaN`, the residual included. Do not fill the gaps with estimates; a tile's probability in any other component depends on the ones that were not counted.
- `inconsistent` means no layout fits the view. The engine cannot produce such a view while a game is in progress; a view taken after a loss can, so do not solve those.
- The policies also solve views no game produced: a position with one more tile opened and showing a chosen number (`withOpened` in `policy/lookahead.ts`), to ask how many layouts would show it. Such a view may be impossible, or hold a zero next to closed tiles, and the solver has to answer both correctly. `lookahead.test.ts` checks the layout counts of such views against the oracle.
- Correctness rests on `solver/testing/oracle.ts`, a deliberately naive brute-force enumerator that shares no code with the solver. `solve.test.ts` compares the two on thousands of small positions; `playthrough.test.ts` plays full games and asserts soundness and loose timing bounds. Keep the oracle independent.

## Session and worker (`src/app/`)

`GameSession` (`session.svelte.ts`) owns one game: the `GameState`, the latest `SolverResult`, the timer, the hint and the outcome. It is driven entirely by its methods and uses no `$effect`, so tests construct it directly with a fake solver client, clock and storage.

- The player's settings are remembered between visits, each under its own `localStorage` key and each read when the session is built: the board (`websweeper:board:v1`, `board.ts`), the rule of the first click (`websweeper:start:v1`, `start.ts`), the level of help, the weight of safety and the theme (`websweeper:theme:v1`, `theme.ts`). Nothing of a game is stored, on purpose: a reload starts a new game. `session.mode` is the board button of the settings panel the board was chosen with, and `playPreset`, `chooseCustom` and `playCustom` are the ways to change the board that remember it; `newGame` alone does not. A preset is stored by name only, so the difficult board is turned to fit the screen it is loaded on (`SessionOptions.landscape`), and custom stays custom even while its size is a preset's.
- `session.start` is the rule of the first click, and always that of the game in play: `setStart` remembers the choice and starts a new game, as choosing another board does, because the game in play had its mines placed by the other rule. The custom limits follow the rule (`minSize`, `maxMines` and `clampConfig` in `modes.ts`): with `area` a custom board is at least 4×4, the smallest size at which a mine fits beside the area each way, and holds nine mines fewer. `setStart` and `loadBoard` force a custom board into the limits of the rule in force; mines given up that way do not come back with the other rule. The solver and the policies know nothing of the rule and need not: the view after the first click says all of it.
- A solve is requested after every move that changes the board and leaves the game in progress, never after a flag toggle. `solverClient.ts` runs it in a web worker; a newer request terminates the worker of an unfinished one, and the superseded promise resolves to `null`.
- The same worker answers hint requests (`client.hint(view, safety)`), which take many solves and, late in a game, a search. A hint request queues behind a solve in flight and never cancels it; a new solve cancels a pending hint, since the position has changed.
- `session.solver` describes the position before the last move until the new answer arrives, and is kept after the game ends. The UI must not paint probabilities onto tiles that are no longer closed.
- Solver help has four levels (`assist.ts`): `off`, `shading`, `percentages`, `auto-flag` (the default), each including the ones before. The solver runs at every level; the level only decides what is shown and done with the answer. `session.assist` is the level that is on (change it with `setAssist`, which also remembers it under `websweeper:assist:v1`); `session.assistUsed` is the highest level seen during the current game, and that is the level the game's time counts under, so help cannot be switched on for a look and off again. Before the first move the level can still be lowered freely, unless a hint has shown. With help off there are no hints either.
- Auto-flagging flags closed tiles the solver proves to be mines; it never removes a flag.
- `autoMove` (the `0` key) is the solver's next move made for the player, so that pressing it again and again plays a whole game: it opens every closed tile the solver has proven safe as one move (one solve follows); with none, it opens the hinted tile, which may be a mine; with no hint showing, it asks for one as `requestHint` does, also before the first move. A game it was called in is `session.cheated`, whatever it found to do: the top bar and the result show 😛, and the game counts for nothing, neither a time nor a win or a loss. That is the player's decision; do not turn it into a level of help with records of its own. The safe tiles are `session.solver.safe`, which may describe the position before the last move (a tile proven safe then is safe still), never tiles whose figure rounds to 0%. With help off it does nothing and marks nothing.
- `session.hinted` says whether a hint has shown in the current game (set when a tile is lit, in `#pickHint`, not when one is asked for). Games with a hint have records of their own.
- What a tile is shaded by and shows is its risk, `riskFigure(mine, progress, safety)` from `core/policy/risk.ts`: the mine chance weighed against the chance that opening the tile proves nothing. `session.safety` is the weight of safety in percent, set with `setSafety` (the slider in the settings panel; steps of 5, default 90, remembered under `websweeper:safety:v1`, see `safety.ts`), and `session.progress` holds `progressChances` for the position `session.solver` describes. At 100 the risk is the mine chance itself.
- The two arrive in one answer. A solve asks for the progress chances as well when help is on and safety is below 100 (`client.solve(view, true)`), and the worker answers with both, so the tiles never show mine chances first and other figures a moment later. The chances take many solves, which is why they are asked for only when shown, and why at a position that needs a guess the answer, the flags with it, comes later than a plain solve would. `progressChances` is `null` when a tile is proven safe (the figures are then the plain mine chances at any weight), so only those positions pay. When the chances become wanted for a position already solved (safety moved off 100, help switched on), the session solves it again, and places no flags on that answer: a flag the player took off stays off.
- A hint is one of `hintTiles(view, solver, safety)` from `core/policy/hint.ts`, picked at random: the tiles worth the most when being safe counts `session.safety` percent and proving another tile safe the rest (`tradeTiles`), which are the tiles with the lowest risk on the board; and once few layouts are left, those of them that win the most layouts with the best play after, or the one tile that wins more than all of them (`endgameChoice`). That last tile need not have the lowest figure; the help dialog and the README say so, and that must stay true of them. `setSafety` drops a hint that is showing. The worker works the tiles out, so `requestHint` sets `session.hint` a moment later; the session keeps the tiles until the position changes (a move, a flag, a new game) and picks again from them when asked again. Before the first move there is nothing to look ahead from and the hint is a corner, set at once (`borderTiles` in `safest.ts`: of `safestTiles`, the ones with the fewest neighbours). `hintTiles` falls back on `borderTiles` too when the solver's answer is `partial`, and on the progress rule (`lookaheadTiles` with `progressLayouts`) when a count runs out of budget. The README's benchmarks have the reasons. `safestTiles` ranks a tile the solver gave no value (a `partial` result, or no result yet) by the average over all such tiles: the mines not accounted for by the known values, divided by the number of those tiles.
- Records are kept per board, per level of help (`assistUsed`), per games with a hint or without (`hinted`) and per rule of the first click (`start`). Best times live under the single `localStorage` key `websweeper:bestTimes:v1`, as `timeKey(config, level, hinted, start) → milliseconds`: `"{smaller}x{larger}x{mines}"` for `auto-flag` and `"{smaller}x{larger}x{mines}:{level}"` for the other levels, then `+hint` for games with a hint, then `+area` for games under that rule. The bare key for full help without a hint under the `tile` rule is deliberate: it is what times recorded before levels existed, before hints were told apart and before there was a second rule, are stored as. Never call `localStorage.clear()`: every project on a `github.io` origin shares the same storage.
- Games won and lost live under `websweeper:results:v1` (`results.ts`), as `timeKey(config, level, hinted, start) → { won, lost }`, so they are counted under the same keys as the times. A game that ends is counted when it ends (`#finish`), a forfeit as lost. A `cheated` game is not counted, won or lost: since `0` also opens hinted tiles, the solver may have played all of it. A game left for a new one has no result and is not counted either. `Outcome.tally` is the count with the finished game in it (without it, for a `cheated` one), and `resetTally` forgets the count the finished game belongs to, as `resetBestTime` does for the time.
- `resetRecords` forgets all of them at once: it removes the two entries above (`clearBestTimes`, `clearResults`) and nothing else, so the settings stay, the game in play goes on, and a result that is showing shows no time and no games. It is still not `localStorage.clear()`.
- Under Vitest, Svelte compiles in server mode, where `$derived` is recomputed on every read; compare derived objects with `toEqual`, not `toBe`.

## Policies and the simulator (`src/core/policy/`, `sim/`)

A `GuessPolicy` chooses the tile to open when the solver proves none safe, the first click included. Policies are registered by name in `POLICIES` (`core/policy/index.ts`); A policy takes its randomness only from `position.random`. `opening(at, then)` there fixes the first click of another policy; the `random-*` entries are `random` after five different first clicks, and the `trade-*` entries the hint's play after the same five. `certain-centre`, `border-centre`, `zero-centre`, `progress-centre`, `endgame-centre` and `proven-centre` are the `-corner` rules of those names after a first click in the middle of the board: with `random-centre` and `trade-centre` they open the same tile, so they play the same boards, and they are the ones to compare under `--start area`. `policyNamed` also answers to `random-at-R-C` and `trade-at-R-C`, which open the tile in row R and column C (from 0) first and are not listed: they are how every first click of a board is compared. `trade-corner` plays as the hint button does and is the one to measure a new heuristic against; name it first in `--policies`, since the comparison is made against the first policy named.

`lookahead(score)` chooses among the equally likely tiles (`lookaheadTiles`) by a `Score` from `lookahead.ts`: a count of the layouts in which the tile is safe and opening it has some outcome (`zeroLayouts`, `progressLayouts`). A score may hold several counts; a later one decides only among tiles equal in all the earlier ones (`progressThenProven`, which `proven-corner` plays by: it measured no gain over `endgame-corner`, so the hint does not use it). Scores are `bigint` layout counts on the same view, so they compare exactly; keep them that way instead of dividing into probabilities. Each number a tile could show costs one solve, which makes these policies several times slower to simulate than the others.

`trade-corner` is the one rule that looks beyond the equally likely tiles (`tradeTiles` in `trade.ts`): every closed tile is worth `SAFETY_WEIGHT` for each layout in which it is safe, plus one for each of those in which opening it proves another tile safe (both from `provenAfter`), and the tile worth the most is taken, with the endgame search on top as in `endgame-corner`. `tradeTiles` takes other weights for the two, which is how a hint follows the player's slider; a weight of nothing still decides among tiles equal in the other (at no safety the safer tile, in `tradeTiles`; at no progress the progress rule, in `hintTiles`), or a hint could point at a likely mine that tells nothing. It wins about 0.3 points more expert games than `endgame-corner` and next to nothing more on the smaller boards, and the hint plays by it. The comment on `SAFETY_WEIGHT` has what other weights measured. Tiles are tried safest first, and the loop stops at the first that could not be worth as much as the best so far even if it always made progress; `trade.test.ts` checks the result against the oracle over every tile, which is what guards that early stop.

`endgame(otherwise)` plays as another policy until at most `ENDGAME_MAX_LAYOUTS` layouts fit the view, then asks `endgameChoice` (`endgame.ts`) for the tile that wins the most of them with the best play after it. That tile is often not one of `safestTiles`. Things to preserve there:

- A position in the search is a set of layouts, and its value (layouts won) depends on nothing else, which is what the memo relies on. Values stored are exact; the bounds only decide what is skipped.
- A tile safe in the whole set is opened before anything is risked. A zero's flood fill needs no handling of its own for that reason.
- `prefer` names tiles to keep: the search returns those of them that no tile beats, or else the single tile that wins strictly more than all of them. The policy passes the one tile `otherwise` would take; the hint passes all the tiles the trade ties on, so that asking again can still show another of them. Without that, the two policies would take different tiles of a coin flip and differ in one game in eight by chance alone, which drowns the paired comparison. It also means `otherwise` is called at every guess, so it draws from `position.random` exactly as it does on its own.
- Correctness rests on `endgame.test.ts`, which plays every tile in every layout with the engine itself and shares nothing with the solver. Keep it that way.

`pnpm sim` builds `sim/cli.ts` with Vite into `node_modules/.sim/` and runs it with Node. The same file is the entry of the worker threads (`isMainThread` tells them apart); do not write `new Worker(new URL(...))` there, which Vite would treat as a web worker.

- `--start area` plays every game by the other rule of the first click (`playGame`'s last parameter; the report says which). The weights, the corner opening and the endgame limit were all chosen under `tile` and only measured again under `area`, and a figure measured under one rule says nothing of the other.
- Every benchmark has been measured under both rules, and the README and `docs/heuristics.md` give the two side by side: under `tile` from a first click in a corner (the `-corner` policies), under `area` from the middle of the board (the `-centre` policies), each the best of the four first clicks measured under its rule. A new figure is measured under both, and from those two tiles. What `area` changes: a corner is the worst first click of the four, not the best (43.8% against 49.3% for the middle, with random play among the least likely tiles), and tiles away from the walls are about equal; fewest neighbours gains nothing over a random pick; the endgame search gains more (1.3 points) and the trade less (0.2); 95% safety does as well as 90%, and 85% gains nothing clear. Nothing in the game was changed for it: under `area` the hint's first tile is still a corner, the fallback is still `borderTiles` and the slider still starts at 90. Those are product decisions for the user, and the texts say how things are. The runs behind the `area` figures that the simulator cannot repeat as it is (other weights, other limits, the counts of where games are lost and what the search does) were made with throwaway players and a throwaway script; they are in gitignored `plans/start-area/` on the machine they were run on, with every report. The reading-order experiment that used to be under "Fewest neighbours" was dropped from the page on purpose and is not to be measured again.
- Every policy plays the same seeds (game `i` has seed `firstSeed + i`), and the comparison is made game by game against the first policy named. Keep it that way: when two policies agree on most games, an unpaired comparison needs many times the games to see the same difference.
- The output must not depend on the thread count or on which worker finishes first. Results are filed by policy and seed, and a policy's generator is seeded from the game's seed (`playGame`).
- Mines are placed on the first reveal by a shuffle that leaves out the clicked tile, so two policies with a different first click get different layouts from the same seed and pairing gains little for them. The "Disagree" column shows it.
- The report counts the guesses left to chance ("Tied/game") and the tiles such a guess was picked among ("Tiles/tie"). A policy reports each random pick through `position.picked`, which `randomOf` in `core/policy/index.ts` calls; make a new policy's random choices through `randomOf` so that they are counted. It draws from `position.random` once per pick whether or not anybody listens, a pick among one tile included, so counting changes no game. `playGame` counts a pick only when it was among more than one tile and the tile opened is the tile picked: where the endgame search takes another tile than the rule under it picked, chance settled nothing. A policy that makes no random choice (`first`) has no ties by this count, however many tiles were equal.
- `pool.ts` takes its workers through an interface and is tested with fakes; the real threads are exercised only by `sim:smoke`.
- Throughput does not grow in step with the thread count: the solver allocates heavily, and separate processes do no better than threads, so the pool is not what limits it. Fewer threads than logical cores can be slightly faster; try `--threads` before changing the pool.

## The page on the guessing rules (`docs/heuristics.md`)

`docs/heuristics.md` goes through every guessing rule: how it works, what it gained in the simulator, the likely reason, and the rules that gained nothing. The README's "Benchmarks" has the same figures in short; when a rule, a weight or a measured figure changes, change both.

- Its pictures are in `docs/heuristics/`, each in a light and a dark version, shown through `<picture>` as the README's screenshots are. The diagrams are SVG, the two views of the game are screenshots.
- The positions in the diagrams are real ones (an easy game from a seed, a 4×4 game for the endgame), and every figure in them was computed with `solveCounted`, `provenAfter`, `tradeTiles` and `endgameChoice`, not worked out by hand. The script that drew them is not in the repository. A diagram whose numbers no longer hold (another weight, another way of placing mines) has to be computed again, not edited.
- Headings there that are linked to have an emoji without a variation selector (✅, not ⚖️): GitHub leaves the selector in the anchor, and the link breaks.

The game shows the same file, in place of the board (`Heuristics.svelte`, the book link in the top bar). The text is written for GitHub and stays that way; what the app needs different is made when it is built:

- `build/markdown.ts` is a Vite plugin: a `.md` file imported by the app is a module whose default export is its HTML (`renderMarkdown`, with `marked`, a dev dependency). Headings get the ids GitHub gives them (`slug`). A `<picture>` becomes two images, `.only-light` and `.only-dark`, each with its size written on it; `app.css` puts away the one of the other theme, by the theme the player chose and not the device's alone. A link to another file of the repository leads to GitHub, every link out of the app opens in a tab of its own (in the same tab it would end the game in progress), and a table is wrapped to scroll sideways.
- An image that is not such a `<picture>` (light `<img>`, dark `<source>`, nothing but `width` and `alt` on it) fails the build, on purpose. `build/markdown.test.ts` renders the real file and checks that every link within it has its heading.
- Which of the two shows goes by the address (`route.ts`): nothing after the `#` is the game, `#heuristics` the text, `#heuristics/<id>` a section of it. The text's own links are plain `#id` for GitHub, so `withSectionLinks` rewrites them, and `Heuristics.svelte` scrolls to the heading itself: the page scrolls inside `main`, not in the window.
- The session lives in `App.svelte` and so outlives a look at the text: the game in progress is there on return, and its clock runs on. `Board.svelte` is taken off the page meanwhile, and its window-level keys with it (`0`, Shift+`N`); Enter and the hint button are held back in `App.svelte` and `Navbar.svelte`, and a result waits for the board. Keep it so: no key may act on a board that is not showing.
- The HTML is fetched when the text is first opened (a dynamic `import`), so the game does not carry it.

## UI (`src/ui/`)

- `Tile.svelte` gets its `risk` from `Board.svelte` and prints it on the tiles next to a number; when the risk is weighed against progress (`weighed`) it prints it on every closed tile, since tiles away from the numbers then differ. The top bar's figure stays the plain mine chance, and is shaded by that chance as a tile would be, while the tiles are shaded at all (a game in play).
- The slider in `ModeControls.svelte` runs from safety alone (left) to progress alone (right), so its own value is the share of progress, `100 - session.safety`. It has to fit a 320 px panel with its two labels; `e2e/touch.spec.ts` checks that.
- Nothing reads game state back from the DOM. `Board.svelte` renders from `session.view` and `session.solver`, and handles all input through one delegated set of listeners, identifying tiles by `data-index`.
- `ModeControls.svelte` holds no state of its own: the lit button is `session.mode` and the custom sliders show `session.config`. Its "First click" buttons are `session.start`; the limits of the sliders follow it. The one thing it keeps itself is whether "Reset all records" has asked its question: the first press only shows it, with "Cancel" and "Erase all" under it and not where the first button is, and the second click of a double click is ignored, so that no slip erases anything. The question is put away when the panel closes (`shown`).
- Board sizing is CSS only (container query units on `.area`, `--rows` / `--cols` on `.board`); there is no resize handler and no hard-coded height of the top bar. `.board` sets `--tile`, the side of a tile, and the tiles size their gap, corners and focus ring from it.
- Enter requests a hint from a window-level handler in `App.svelte`, except when focus is in a real control or in the help dialog. On a focused tile Enter must not open it; Space does, `F` flags. The lightbulb button in the top bar is the same hint for mouse and touch.
- The whole game can be played from the keyboard. `Board.svelte` keeps a `cursor`, the one tile with `tabindex="0"` (a roving tab stop; a tile that takes the focus becomes it), and a window-level handler moves it: the arrows, Home/End, Page Up/Page Down and `U` `I` `J` `K` for the corners (`cursorAfter` in `keys.ts`), `H` to the hinted tile, `0` for `autoMove`, Shift+`N` for a new game. The handler leaves a key alone when Ctrl, Alt or Meta is held (those are the browser's: Ctrl+F, Ctrl+K), when the focus is in an input (the sliders move by the same keys) or in the help dialog, and, but for Shift+`N`, while a result is showing. With no tile focused a first arrow only shows the cursor.
- Space on a tile reaches `onclick` as a click with `detail === 0`. That is how a number tells Space (open the tiles around it, as a double click does) from one click of the mouse, which must go on doing nothing there.
- New-game is Shift+`N` and not a bare letter on purpose: it sits beside `J` and `H`, and a slip must not end a game.
- `HelpModal.svelte` ("How to play", the **?** button) is the in-game list of controls. It is a native `<dialog>` opened with `showModal()`. When a control is added or changed, update it, the README's table and the tooltips (`title` attributes) together. Its link to the text on the solver closes the dialog first, which would otherwise lie over the text. Its emojis are decoration and go through the `e` snippet, which hides them from screen readers; 😛 is the mark of a game and is plain text.
- The top bar (`Navbar.svelte`) is one line that never wraps: the name is cut short before anything else gives way, and at 400 px and below the mark goes too, which is what made room for the fourth button (the link to the text on the solver). At 320 px a few pixels are left, so a new item there has to take the place of something; `e2e/touch.spec.ts` checks the fit. That is why the theme and the new-game button are in the settings panel and not in the bar; the new-game button is also kept away from the hint button on purpose, since a slip must not end a game.
- The settings panel (`#settings`, `ModeControls.svelte` inside it) opens and closes by its button, and closes on Escape or a press elsewhere on the page. It does not open on hover, as the panel of the original did. After a game is started from it by touch it closes itself.
- `SolverToast.svelte` is the message for a `partial` answer (the solver gave up on part of the position): it lies over the bottom of the page for a few seconds, or until closed, and moves nothing. It comes up when the solver starts giving up, not on every move made while it still does, and not with help off or once the game is over.
- `ResultModal.svelte` shows what the game counted under (board, first click, solver help, hints used or not), then the best time and the games won there (`tallyText`), each with a Reset button of its own; the two are told apart by their `aria-label`. `ResultModal.svelte` lies over the board, so "View board" puts it aside: what is left is a strip along the bottom with the result and "Play again". The next result is shown in full again. Its wrapper lets clicks through, so the top bar works behind it.
- Touch: a press of 500 ms flags while still held, and the release must not also open the tile.
- Icons are inline SVG imported with `?raw` in `icons.ts` (Bootstrap Icons, a dev dependency, plus `bomb-solid.svg` for the mine). The bomb is from Font Awesome Free (CC BY 4.0); the comment inside the file is its attribution, so keep it. `public/favicon.svg` is drawn from the same bomb and carries the same comment.

## Styles and themes

- `src/app.css` holds every colour as a custom property with a light and a dark value, written `light-dark(light, dark)`. Components name a property (`var(--surface)`, `var(--tile-hot)`) and never a colour of their own, so both themes stay in one place. A new colour goes there, with both values.
- Which value applies follows `color-scheme`: `light dark` on the root, so the device decides, unless the root has `data-theme="light"` or `"dark"`. `session.theme` is the player's choice (`system`, `light`, `dark`; `setTheme` remembers it). `App.svelte` puts it on the root in an `$effect`, and gives the browser's own bars the colour of the top bar through `<meta name="theme-color">`.
- `index.html` has a small inline script that reads the same storage key before the first paint, so a page held to one theme does not flash the other while the app loads. `theme.test.ts` checks that the key in it is `THEME_STORAGE_KEY`.
- `app.css` also has the few shared pieces: `.btn` (`.danger` for one that destroys something), `.icon-btn`, `.segmented` (buttons with `aria-pressed` side by side), `.range`, `.shaded` and `kbd`. Everything else is scoped in its component.
- A closed tile's shade is made in CSS from the number `Tile.svelte` puts in `--risk` (`riskStyle` in `format.ts`): `.shaded` in `app.css` turns it into `--shade`, a `color-mix` in `oklch` from `--tile-closed` to `--tile-hot`, and the element paints itself with that. The top bar's figure is shaded the same way, so the formula is in one place. A tile with a risk of exactly 0 (proven safe) is green, the hinted tile yellow. Closed tiles are dark with white figures in both themes, so one shade serves both; `settings.spec.ts` checks the contrast.
- `--tile` on `.board` is a length (the side of a tile). The colours of tiles are named `--tile-closed`, `--tile-hot` and so on; do not name one plain `--tile`, which the board would overwrite.
- The gap around a closed tile is a transparent border with `background-clip: padding-box`, not a grid gap, so the tiles still fill the board and a click in the gap lands on a tile.
- Animations (the hint's glow, the panel and the result appearing) are switched off under `prefers-reduced-motion`. Tiles have no transitions: the board repaints whole.

## Browser tests (`e2e/`)

Playwright runs the production build in an installed browser (Edge on Windows, Chrome elsewhere and in CI; `E2E_BROWSER` overrides), so there is no browser download. Two projects: `desktop`, and `phone` (an emulated Pixel 7, which runs only `touch.spec.ts`).

- `start` expects the easy board, which is what a fresh browser context gets. `start` takes the level of help, the weight of safety and the rule of the first click (`rule`) to begin with; `opened` takes the rule as its last argument. A test that compares the page with plain mine chances starts at `safety: 100`; `GUESS_SEED` gives a position that needs a guess, where the weighed figures differ from them.
- Boards are made predictable by replacing `crypto.getRandomValues` in the page, which is where the session takes each game's seed from. The tests then replay the same game with the engine imported from `src/core/` and compare the whole board (`expectBoard`), and compare the figures on the page with `solve` run in the test process. If the way the session seeds a game changes, `start` in `e2e/helpers.ts` has to change with it.
- The seed is found by `findSeed`, not hard-coded, so a change to mine placement picks another suitable board instead of breaking every test.
- The settings panel is opened with `openPanel` and closed with `closePanel` (`chooseAssist` and `setSafety` do both). The open panel covers a corner of the board, so close it before clicking tiles.
- The tests do not compare colours with values written in them. A closed tile's shade is read as its `--risk` (`shades`, `shadeOf`), the hinted tile is `.tile.hint` (`HINTED`) and a proven safe one `.tile.safe`. `settings.spec.ts` checks the themes by whether the page's background is darker than its text, and `assist.spec.ts` checks that the top bar's figure has the colour of a tile on the page.
- A position the real solver gives up on takes a long game on a large board to reach. `toast.spec.ts` instead marks the worker's answers `partial` on their way to the page (`givesUpOnDemand`), which depends on the shape of `WorkerResponse`; change the two together.
- Long presses go through the browser's touch input (`Input.dispatchTouchEvent`), not synthetic DOM events. This is still an emulated phone, not a real one.
- `heuristics.spec.ts` is about the text on the solver as a page of the app: that the game survives a look at it, that no key reaches the board meanwhile, and that the pictures showing are the ones of the theme in use. It counts the pictures (seven diagrams, two views of the game); a picture added to the text changes those numbers.
- Every test fails if the page logs an error or throws.

Look at layout changes in a browser as well; the tests check geometry, not appearance.

## Legacy (`legacy/`)

The original university version (`index.html`, `app.js`): sloppy-mode JavaScript with jQuery and Bootstrap 4, using the DOM as game state. It is kept as a historical reference, is excluded from Prettier and oxlint, is not part of the build, and should not be edited. Open `legacy/index.html` in a browser to run it (it needs network access for its CDN dependencies).
