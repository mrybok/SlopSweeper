# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A browser Minesweeper ("WebSweeper" in the UI) with a built-in probability solver that annotates closed tiles with their bomb probability after every move. It is a static site (HTML + CSS + JS only, no server) intended for GitHub Pages.

The repo is mid-rewrite:

- `legacy/` holds the original app (`index.html`, `app.js`), unchanged. It is the behavioural reference for the port and is excluded from Prettier and oxlint. Do not edit it.
- `src/` holds the rewrite: Svelte 5 + TypeScript, built by Vite, styled with Bootstrap 5 CSS (imported from npm in `src/main.ts`; no Bootstrap JS, no jQuery).

## Commands

Package manager is pnpm. `pnpm-workspace.yaml` sets `minimumReleaseAge: 10080`, so only package versions at least 7 days old install; do not lower or bypass it.

- `pnpm dev` — dev server
- `pnpm build` / `pnpm preview` — production build into `dist/` and serve it
- `pnpm test` — Vitest, one run (`src/**/*.test.ts`); `pnpm vitest run path/to/file.test.ts` or `-t "name"` for a single test
- `pnpm check` — svelte-check (type checking for `.ts` and `.svelte`)
- `pnpm lint` — oxlint
- `pnpm format` / `pnpm format:check` — Prettier
- `pnpm verify` — all of the above checks plus the build; run before committing

TypeScript is pinned to 6.x because svelte-check does not yet accept 7.x as a peer.

`vite.config.ts` uses `base: './'` so the build works from any GitHub Pages sub-path; keep asset references relative.

To run the legacy app, open `legacy/index.html` in a browser (works from `file://`, needs network for its CDN dependencies). `test()` at the bottom of `legacy/app.js` is a browser-console fixture, not an automated test.

## Legacy app (`legacy/`)

Everything below describes `legacy/app.js` and `legacy/index.html`.

### Architecture

#### State

All state lives on a single global `ui` (instance of `UI`), alongside cached DOM references. Tiles are identified everywhere by the string `"row,col"`, 1-indexed, which is also the tile's DOM `id`.

- `ui.uiMap`: id → `'closed' | 'flag' | 'open'` (what the player sees)
- `ui.hiddenMap`: id → `0`–`8` or `'bomb'` (the truth)
- `ui.bombSet`: ids of bombs
- `ui.probMap`: id → `[probability, onFrontier]` (`onFrontier` is `1`/`0`), or `0` for open tiles

Bombs are not placed until the first click (`generateBombs(firstClicked)`), which excludes only the clicked tile.

#### Rendering and the DOM-as-state coupling

The grid is never patched in place: `resizeGrid()` wipes `#grid` and rebuilds every tile from `uiMap` via `createTile` → `updateTile`, then `displayProb()` paints the solver output. This runs after every click, flag and window resize.

Event handlers decide what a tile is by inspecting the DOM, not `uiMap`:

- `btn-dark border-light` in `className` means closed or flagged; `btn-light border-dark` means open.
- `innerHTML === ''` or `parseInt(innerHTML) >= 0` means closed (the number is a probability percentage written by `displayProb`); anything else means it holds a flag icon.

Changing tile classes or what is rendered inside a tile therefore changes game logic.

`updateTile` has a side effect: rendering a `'flag'` tile decrements `ui.bombsLeft` unless called with `event === 'resize'`.

#### Game flow

Grid click → set `uiMap` to `'open'` → `gameController(id, 'click')`, which flood-fills zeros by mutual recursion with `uncoverTiles` and ends in `checkWin()` / `checkLose()` → `adjustModal()`. If the game continues, `frontline(false)` runs the solver and `resizeGrid()` redraws. Right-click or a touch longer than 500 ms flags; double-click on an open number chords via `uncoverTiles`.

A single `#modal` serves both win and loss; `updateModalDisplay` restyles it. Best times are kept in `localStorage` under `timeMap` (JSON of Map entries) keyed `"{smaller}x{larger}x{bombs}"`; the Reset button calls `localStorage.clear()`. The timer forces a loss at `59:59`.

Mode buttons and the custom sliders both end in `updateGrid()` → `createGrid()`. `setMode` and `updateMaxBombs` replace the `<input type="range">` elements by rewriting their containers' `innerHTML`, so `ui.rowRange` / `ui.columnRange` / `ui.bombRange` are the containers and the inputs must be looked up by id each time. `ui.mouseMove` gates whether merely moving over a slider regenerates the grid (true before the first click, false during a game).

Layout constants are hard-coded: navbar height `97px` in `adjustGrid`, and the `145` / `24` margins in `calculateTileWidth`.

#### Solver (everything below the `// Solver` comment)

Entry point is `frontline(preprocessed)`. Pipeline:

1. `hiddenUi` — for each open numbered tile, remaining bombs = number minus adjacent flags. Closed neighbours of a fully satisfied number go into `prohibited` (known safe).
2. `openFrontline` + `unitConstraints` — build `openSurrounding`: constraint tile → set of adjacent closed, non-prohibited tiles.
3. `obtainAllMappings` / `solve2` — enumerate every assignment satisfying each single constraint. An assignment is a `Map` of tile id → boolean plus a reserved `'bombs'` key holding its bomb count.
4. `divideProblem` — partition constraints into independent subsystems (connected by shared closed tiles), as `[constraintTiles, closedTiles]` tuples.
5. `commonSolution` / `combineMappings` — join the per-constraint assignments within a subsystem on their shared tiles. Aborts with a thrown error after 1,000,000 combinations, which `frontline` reports in `#prob`.
6. If the summed min/max bomb counts are inconsistent with `ui.bombsLeft`, subsystems with a variable bomb count are cross-multiplied into one and pruned by `postProcess`.
7. Each solution becomes `[assignments, minBombs, maxBombs, histogram]`, where `histogram` maps bomb count → number of assignments.
8. `flagCertainTiles` auto-flags tiles that are bombs in every assignment; if any were flagged, `frontline(true)` reruns once with flagging disabled.
9. `computeTotalComb` / `computeProb` weight each configuration by `C(unknownClosed, bombsLeft − bombsUsed)` to account for closed tiles not adjacent to any number, and write frontier probabilities to `probMap`. Non-frontier tiles all get the same residual probability, which is also shown in the navbar `#prob`.

Pressing Enter highlights in blue a random tile among those with the lowest non-zero probability.

### Gotchas

- `legacy/app.js` depends on sloppy-mode semantics: many loop and temp variables are implicit globals (`bombId`, `tile`, `key`, `mapping1`, `result`, `d`, …), and `this.controlNum` inside `frontline` / `combineMappings` resolves to `window`, not `ui.controlNum`. Adding `'use strict'` or loading it as an ES module will break it.
- After `updateGrid()`, `ui.rows`, `ui.columns` and `ui.bombs` are strings read from the range inputs. Existing arithmetic works through coercion (`*`, `-`, `--`); `+` and `===` against numbers will not.
- `#playAgain` has two click listeners (the second targets a nonexistent `#loseModal`), so `createGrid()` runs twice per click.
