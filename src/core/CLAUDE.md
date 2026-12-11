# `src/core/`: engine, solver, policies

Pure TypeScript: no DOM, no Svelte, no `Date`, no `Math.random`. It imports nothing outside `core/`, and `sim/` and `e2e/` import it as it is. A change to a guessing rule is also a change to the benchmarks: see `sim/CLAUDE.md` for how to measure it and `docs/CLAUDE.md` for where the figures are written.

## Engine (`game.ts`)

`GameState` is immutable. Every operation is a pure function that returns a new state, or **the same object when nothing changed** (callers rely on `next === state` to skip work). Arrays inside a state are never written after creation.

- Mines are placed on the first reveal from the game's seed, around the tile clicked. What that tile is protected from is the game's `StartRule` (`createGame(config, seed, start)`, kept in `GameState.start`): `tile`, the default, excludes only the clicked tile, so its neighbours may hold mines; `area` excludes its neighbours too, so the first click is a zero and opens an area. The default is a deliberate product decision. The README and `docs/heuristics.md` give every benchmark under both rules: the shuffle under each must go on dealing the same board from the same seed.
- `maxMines(size, start)` in `board.ts` is the most mines a board holds under a rule, wherever the first click lands: every tile but one, or every tile but the largest area a click keeps clear (nine tiles on a board at least three each way). `createGame` refuses more.
- Flood fill does not open flagged tiles. Chording acts only when the adjacent flags equal the number.
- `toView(state)` produces a `BoardView`: per tile `0`–`8`, `CLOSED`, `FLAGGED`, or `MINE` (unflagged mines, shown only after a loss). Code outside `core/` reads the board through the view, not through `mineMask` / `tiles`.
- `forfeit` ends a game as lost without opening anything (the 59:59 time limit).

## Solver (`solver/`)

**The `BoardView` boundary:** the solver receives only a view, so it cannot see mine positions. It also ignores flags (a flagged tile is just a closed tile), so a wrong flag cannot corrupt it and toggling a flag never needs a re-solve. It knows nothing of the rule of the first click either: the view after the first click says all of it.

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

## Policies (`policy/`)

A `GuessPolicy` chooses the tile to open when the solver proves none safe, the first click included. Policies are registered by name in `POLICIES` (`policy/index.ts`). A policy takes its randomness only from `position.random`.

- `opening(at, then)` fixes the first click of another policy; the `random-*` entries are `random` after five different first clicks, and the `trade-*` entries the hint's play after the same five.
- `certain-centre`, `border-centre`, `zero-centre`, `progress-centre`, `endgame-centre` and `proven-centre` are the `-corner` rules of those names after a first click in the middle of the board: with `random-centre` and `trade-centre` they open the same tile, so they play the same boards, and they are the ones to compare under `--start area`.
- `policyNamed` also answers to `random-at-R-C` and `trade-at-R-C`, which open the tile in row R and column C (from 0) first and are not listed: they are how every first click of a board is compared.
- `trade-corner` plays as the hint button does at the levels `full` and `hints` (`progress-corner` as it does at `chances`) and is the one to measure a new heuristic against.
- Make a new policy's random choices through `randomOf` (`policy/index.ts`), which reports each pick through `position.picked` so that the simulator can count the guesses left to chance. It draws from `position.random` once per pick whether or not anybody listens, a pick among one tile included, so counting changes no game.

`lookahead(score)` chooses among the equally likely tiles (`lookaheadTiles`) by a `Score` from `lookahead.ts`: a count of the layouts in which the tile is safe and opening it has some outcome (`zeroLayouts`, `progressLayouts`). A score may hold several counts; a later one decides only among tiles equal in all the earlier ones (`progressThenProven`, which `proven-corner` plays by: it measured no gain over `endgame-corner`, so the hint does not use it). Scores are `bigint` layout counts on the same view, so they compare exactly; keep them that way instead of dividing into probabilities. Each number a tile could show costs one solve, which makes these policies several times slower to simulate than the others.

`trade-corner` is the one rule that looks beyond the equally likely tiles (`tradeTiles` in `trade.ts`): every closed tile is worth `SAFETY_WEIGHT` for each layout in which it is safe, plus one for each of those in which opening it proves another tile safe (both from `provenAfter`), and the tile worth the most is taken, with the endgame search on top as in `endgame-corner`. `tradeTiles` takes other weights for the two, which is how a hint follows the player's slider; a weight of nothing still decides among tiles equal in the other (at no safety the safer tile, in `tradeTiles`; at no progress the progress rule, in `hintTiles`), or a hint could point at a likely mine that tells nothing. It wins about 0.4 points more expert games than `endgame-corner` and next to nothing more on the smaller boards. The comment on `SAFETY_WEIGHT` has what other weights measured. Tiles are tried safest first, and the loop stops at the first that could not be worth as much as the best so far even if it always made progress; `trade.test.ts` checks the result against the oracle over every tile, which is what guards that early stop.

`endgame(otherwise)` plays as another policy until at most `ENDGAME_MAX_LAYOUTS` layouts fit the view, then asks `endgameChoice` (`endgame.ts`) for the tile that wins the most of them with the best play after it. That tile is often not one of `safestTiles`. Things to preserve there:

- A position in the search is a set of layouts, and its value (layouts won) depends on nothing else, which is what the memo relies on. Values stored are exact; the bounds only decide what is skipped.
- A tile safe in the whole set is opened before anything is risked. A zero's flood fill needs no handling of its own for that reason.
- `prefer` names tiles to keep: the search returns those of them that no tile beats, or else the single tile that wins strictly more than all of them. The policy passes the one tile `otherwise` would take; the hint passes all the tiles the trade ties on, so that asking again can still show another of them. Without that, the two policies would take different tiles of a coin flip and differ in one game in eight by chance alone, which drowns the paired comparison. It also means `otherwise` is called at every guess, so it draws from `position.random` exactly as it does on its own.
- Correctness rests on `endgame.test.ts`, which plays every tile in every layout with the engine itself and shares nothing with the solver. Keep it that way.

## The hint's tiles (`policy/hint.ts`, `policy/safest.ts`)

Which of these a level of solver help asks for is the session's business (`src/app/CLAUDE.md`). What they return:

- `hintTiles(view, solver, safety)`: the tiles worth the most when being safe counts `safety` percent and proving another tile safe the rest (`tradeTiles`), which are the tiles with the lowest risk on the board; and once few layouts are left, those of them that win the most layouts with the best play after, or the one tile that wins more than all of them (`endgameChoice`). That last tile need not have the lowest figure on the board. It falls back on `borderTiles` when the solver's answer is `partial`, and on the progress rule (`lookaheadTiles` with `progressLayouts`) when a count runs out of budget. The README's benchmarks have the reasons.
- `chanceHintTiles(view, solver)`: the proven safe tiles, otherwise the least likely mines, and of those the ones most likely to prove another tile safe (`lookaheadTiles` with `progressLayouts`, which is how `progress-corner` plays). Nothing is weighed and nothing is searched there, so the result is always a tile with the lowest mine chance on the board. Keep it so.
- `borderTiles` (`safest.ts`): of `safestTiles`, the ones with the fewest neighbours. Before the first move there is nothing to look ahead from, and the hint is one of these, a corner.
- `safestTiles` ranks a tile the solver gave no value (a `partial` result, or no result yet) by the average over all such tiles: the mines not accounted for by the known values, divided by the number of those tiles.

## The figure on a tile (`policy/risk.ts`, `policy/progress.ts`)

- `riskFigure(mine, progress, safety)` is the mine chance weighed against the chance that opening the tile proves nothing, with `safety` the weight of safety in percent. At 100 it is the mine chance itself.
- `progressChances` gives the progress chance of every closed tile. It takes many solves, so it is `null` when a tile is proven safe, and only the positions that need a guess pay. That is no gap in the figures: with a tile proven safe, opening any other tile that is safe leaves a tile proven safe, so its progress is its chance of being safe and its risk is its mine chance at any weight.
- `risk.ts` also holds the weights themselves: `SAFETY_WEIGHT` (seven to one, what `trade-corner` plays by) and `HINT_SAFETY`, the same as a percentage (87.5, so a weight in percent is not always a whole number: `hintTiles` makes whole weights of it), which is the app's `DEFAULT_SAFETY`.
- `risk.ts` imports nothing, on purpose: the page uses it, and anything it imported would come into the main chunk. The solver and the policies are in the worker's chunk and must stay out of the page's. The figures of the text on the solver count with them too, in a chunk of their own that is fetched with the text (`src/ui/figures/`), never with the game.
