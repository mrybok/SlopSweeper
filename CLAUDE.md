# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A browser Minesweeper ("WebSweeper" in the UI) with a built-in probability solver that annotates closed tiles with their bomb probability after every move. The whole app is two files: `index.html` (markup, all styling via Bootstrap classes) and `app.js` (game + solver).

## Running

There is no build step, package manager, linter, or test suite. Open `index.html` in a browser (works from `file://`). Bootstrap 4.1.1, jQuery 3.3.1, Popper and Font Awesome 5.1 load from CDNs with SRI hashes, so a network connection is required and version bumps need matching `integrity` values.

`test()` at the bottom of `app.js` is not an automated test: it is a fixture to call from the browser console that loads a hard-coded 9x9 end-game position and runs the solver on it.

## Architecture

### State

All state lives on a single global `ui` (instance of `UI`), alongside cached DOM references. Tiles are identified everywhere by the string `"row,col"`, 1-indexed, which is also the tile's DOM `id`.

- `ui.uiMap`: id → `'closed' | 'flag' | 'open'` (what the player sees)
- `ui.hiddenMap`: id → `0`–`8` or `'bomb'` (the truth)
- `ui.bombSet`: ids of bombs
- `ui.probMap`: id → `[probability, onFrontier]` (`onFrontier` is `1`/`0`), or `0` for open tiles

Bombs are not placed until the first click (`generateBombs(firstClicked)`), which excludes only the clicked tile.

### Rendering and the DOM-as-state coupling

The grid is never patched in place: `resizeGrid()` wipes `#grid` and rebuilds every tile from `uiMap` via `createTile` → `updateTile`, then `displayProb()` paints the solver output. This runs after every click, flag and window resize.

Event handlers decide what a tile is by inspecting the DOM, not `uiMap`:

- `btn-dark border-light` in `className` means closed or flagged; `btn-light border-dark` means open.
- `innerHTML === ''` or `parseInt(innerHTML) >= 0` means closed (the number is a probability percentage written by `displayProb`); anything else means it holds a flag icon.

Changing tile classes or what is rendered inside a tile therefore changes game logic.

`updateTile` has a side effect: rendering a `'flag'` tile decrements `ui.bombsLeft` unless called with `event === 'resize'`.

### Game flow

Grid click → set `uiMap` to `'open'` → `gameController(id, 'click')`, which flood-fills zeros by mutual recursion with `uncoverTiles` and ends in `checkWin()` / `checkLose()` → `adjustModal()`. If the game continues, `frontline(false)` runs the solver and `resizeGrid()` redraws. Right-click or a touch longer than 500 ms flags; double-click on an open number chords via `uncoverTiles`.

A single `#modal` serves both win and loss; `updateModalDisplay` restyles it. Best times are kept in `localStorage` under `timeMap` (JSON of Map entries) keyed `"{smaller}x{larger}x{bombs}"`; the Reset button calls `localStorage.clear()`. The timer forces a loss at `59:59`.

Mode buttons and the custom sliders both end in `updateGrid()` → `createGrid()`. `setMode` and `updateMaxBombs` replace the `<input type="range">` elements by rewriting their containers' `innerHTML`, so `ui.rowRange` / `ui.columnRange` / `ui.bombRange` are the containers and the inputs must be looked up by id each time. `ui.mouseMove` gates whether merely moving over a slider regenerates the grid (true before the first click, false during a game).

Layout constants are hard-coded: navbar height `97px` in `adjustGrid`, and the `145` / `24` margins in `calculateTileWidth`.

### Solver (everything below the `// Solver` comment)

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

## Gotchas

- `app.js` depends on sloppy-mode semantics: many loop and temp variables are implicit globals (`bombId`, `tile`, `key`, `mapping1`, `result`, `d`, …), and `this.controlNum` inside `frontline` / `combineMappings` resolves to `window`, not `ui.controlNum`. Adding `'use strict'` or loading it as an ES module will break it.
- After `updateGrid()`, `ui.rows`, `ui.columns` and `ui.bombs` are strings read from the range inputs. Existing arithmetic works through coercion (`*`, `-`, `--`); `+` and `===` against numbers will not.
- `#playAgain` has two click listeners (the second targets a nonexistent `#loseModal`), so `createGrid()` runs twice per click.
