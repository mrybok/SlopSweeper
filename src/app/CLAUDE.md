# `src/app/`: the session and the worker

`GameSession` (`session.svelte.ts`) owns one game: the `GameState`, the latest `SolverResult`, the timer, the hint and the outcome. It is driven entirely by its methods and uses no `$effect`, so tests construct it directly with a fake solver client, clock and storage. Its tests are one file per subject, `session.<subject>.test.ts`, and share `testing/session.ts` (`setup`, the fake clients and clock, the small layouts); the storage fakes for every test in `app/` are in `testing/storage.ts`.

Under Vitest, Svelte compiles in server mode, where `$derived` is recomputed on every read; compare derived objects with `toEqual`, not `toBe`.

## Settings

- The player's settings are remembered between visits, each under its own `localStorage` key and each read when the session is built: the board (`websweeper:board:v1`, `board.ts`), the rule of the first click (`websweeper:start:v1`, `start.ts`), the level of help (`websweeper:assist:v1`, `assist.ts`), the weight of safety (`websweeper:safety:v1`, `safety.ts`) and the theme (`websweeper:theme:v1`, `theme.ts`). Nothing of a game is stored, on purpose: a reload starts a new game.
- All of it goes through `storage.ts`, which never throws: storage that is missing, blocked or full reads as nothing remembered. A new setting that is one of a few values is a key, a guard and two lines (`loadChoice`, `writeItem`; see `theme.ts`); records kept as one JSON object go through `readRecords` and `writeRecords` (`bestTimes.ts`, `results.ts`).
- `session.mode` is the board button of the settings panel the board was chosen with, and `playPreset`, `chooseCustom` and `playCustom` are the ways to change the board that remember it; `newGame` alone does not. A preset is stored by name only, so the difficult board is turned to fit the screen it is loaded on (`SessionOptions.landscape`), and custom stays custom even while its size is a preset's.
- `session.start` is the rule of the first click, and always that of the game in play: `setStart` remembers the choice and starts a new game, as choosing another board does, because the game in play had its mines placed by the other rule. The custom limits follow the rule (`minSize` and `clampConfig` in `modes.ts`, `maxMines` in `core/board.ts`): with `area` a custom board is at least 4×4, the smallest size at which a mine fits beside the area each way, and holds nine mines fewer. `setStart` and `loadBoard` force a custom board into the limits of the rule in force; mines given up that way do not come back with the other rule.
- `session.theme` is `system`, `light` or `dark`; `setTheme` remembers it. `src/ui/CLAUDE.md` has what is done with it.

## Solving

- A solve is requested after every move that changes the board and leaves the game in progress, never after a flag toggle. `solverClient.ts` runs it in a web worker; a newer request terminates the worker of an unfinished one, and the superseded promise resolves to `null`.
- The same worker answers hint requests (`client.hint(view, safety)`), which take many solves and, late in a game, a search. A hint request queues behind a solve in flight and never cancels it; a new solve cancels a pending hint, since the position has changed.
- `session.solver` describes the position before the last move until the new answer arrives, and is kept after the game ends. The UI must not paint probabilities onto tiles that are no longer closed.

## Levels of solver help (`assist.ts`)

- Four levels: `off`, `hints` ("Hints only": the board shows nothing of the solver, but a hint can be asked for), `chances` ("Chances": every closed tile shaded by its chance of being a mine and showing it, the top bar's figure, and proven mines flagged) and `full` ("Scores", the default: the same with the tile's risk, and the slider that weighs it). `showsFigures(level)` is true of the last two. With help off there are no hints either.
- Each level keeps the board and the hint to one measure, which is the point of having two with figures: at `chances` a hint is a least likely mine and never another tile, at `full` it is the tile with the lowest risk (and the search near the end), and at `hints`, where nothing shows, the best move known. The user asked for exactly that split; do not let a hint at `chances` weigh or search, or the figures at `full` fall back to showing less.
- The order of the levels is by what the board shows, and is what records go by (`higherAssist`); it is not an order of hints, since the hint at `hints` is a better move than the one at `chances`.
- The solver runs at every level; the level only decides what is shown and done with the answer.
- `full` is the code's name for "Scores", and its records have the bare key (see "Records"). A remembered level that is not one of today's is read as the default.
- `session.assist` is the level that is on (change it with `setAssist`, which also remembers it); `session.assistUsed` is the highest level seen during the current game, and that is the level the game's time counts under, so help cannot be switched on for a look and off again. Before the first move the level can still be lowered freely, unless a hint has shown.
- Auto-flagging (the two levels with figures) flags closed tiles the solver proves to be mines; it never removes a flag, also not when the level is lowered.

## The figures

- What a tile is shaded by and shows at `chances` is its chance of being a mine. At `full` it is its risk, `riskFigure(mine, progress, safety)` from `core/policy/risk.ts`. `session.weighs` says whether the figures are weighed at all (`full`, with safety below 100); the board goes by it, since `session.progress` may be left from a level that showed the risk.
- `session.safety` is the weight of safety in percent, set with `setSafety` (the slider in the settings panel; steps of 2.5, so that it can stand on the default, 87.5), and `session.progress` holds `progressChances` for the position `session.solver` describes. The weight belongs to `full` alone: the slider shows only there, `hints` plays at `DEFAULT_SAFETY` whatever is remembered, and `chances` goes by no weight.
- The two arrive in one answer. A solve asks for the progress chances as well when the figures are weighed (`client.solve(view, true)`), and the worker answers with both, so the tiles never show mine chances first and other figures a moment later. The chances take many solves, which is why they are asked for only when shown, and why at a position that needs a guess the answer, the flags with it, comes later than a plain solve would.
- `session.progress` is `null` where a tile is proven safe (`src/core/CLAUDE.md` has why that is no gap). The risk is shown on every tile there all the same: it is the mine chance.
- When the chances become wanted for a position already solved (safety moved off 100, full help switched on), the session solves it again, and places no flags on that answer: a flag the player took off stays off.

## Hints

- A hint is picked at random from the tiles the worker names, by the rule of the level that is on (`#hintSafety`; `client.hint(view, safety)`, with `null` for the chance of a mine alone): `chanceHintTiles(view, solver)` at `chances`, and `hintTiles(view, solver, safety)` at `full` with the player's weight and at `hints` with `DEFAULT_SAFETY`. `src/core/CLAUDE.md` has what the two return.
- At `full` the hinted tile need not have the lowest figure (the search near the end); the help dialog and the README say so, and that must stay true of them.
- `setSafety` drops a hint that is showing at `full`, and `setAssist` drops it whenever the level changes, since each level has a rule of its own.
- The worker works the tiles out, so `requestHint` sets `session.hint` a moment later; the session keeps the tiles until the position changes (a move, a flag, a new game) and picks again from them when asked again. Before the first move the hint is a corner, set at once (`borderTiles`).
- `session.hints` counts the hints shown in the current game (a tile lit, in `#pickHint`, not a hint only asked for; asking again in the same position counts again, and so do the hints `autoMove` asks for), and `session.hinted` says whether there was any. The count is for the game's result (`Outcome.hints`) and is stored nowhere, on purpose: records know only `hinted`.

## Having the solver play (`autoMove`, the `0` key)

- `autoMove` is the solver's next move made for the player, so that pressing it again and again plays a whole game: it opens every closed tile the solver has proven safe as one move (one solve follows); with none, it opens the hinted tile, which may be a mine; with no hint showing, it asks for one as `requestHint` does, also before the first move.
- A game it was called in is `session.cheated`, whatever it found to do: the top bar and the result show 😛, and the game counts for nothing, neither a time nor a win or a loss. That is the player's decision; do not turn it into a level of help with records of its own.
- The safe tiles are `session.solver.safe`, which may describe the position before the last move (a tile proven safe then is safe still), never tiles whose figure rounds to 0%. With help off it does nothing and marks nothing.

## The verdict on a lost game (`verdict.ts`)

- `Outcome.verdict` is what the solver makes of the move that opened the mine, from the position before it (`verdictOf`): `certain` (the tile was a proven mine), `avoidable` (another tile was proven safe), `unlucky` (no tile had a lower figure), `hint` (one had, but this was the tile the hint was showing) or `better` (one had). It is `null` for a game won or lost on time, and when the solver could not count the position.
- It goes by the measure the board showed when the move was made, as the levels of help do: the risk where the figures were weighed (`session.weighs`, with the progress chances of that position), and the chance of a mine everywhere else, the levels that show nothing included. Two tiles are told apart by the whole percent a tile prints (`wholePercent`) and no finer: the player was shown no more.
- The tile of the hint is never called a worse choice. At `full` it may be the search's tile and at `hints` the best move known, neither of which need have the lowest figure by the measure above; `hint` is the kind for that.
- `session.solver` is the answer for the position of the last move only if it had arrived by then. If it had not (a move made before the answer, or progress asked for and not yet there), `#finish` gives the solve in flight up as before and `#judge` asks for that position once more: the verdict is `'pending'` until the answer comes and is then put into the result (`#patchOutcome`). A new game gives that solve up. `session.solver` is left as it was.
- It is said of every lost game: with help off (the game is over, nothing is given away), and of a `cheated` one. It is the game's alone and is stored nowhere, like `Outcome.hints`.

## Records

- Records are kept per board, per level of help (`assistUsed`), per games with a hint or without (`hinted`) and per rule of the first click (`start`).
- Best times live under the single `localStorage` key `websweeper:bestTimes:v1`, as `timeKey(config, level, hinted, start) → milliseconds`: `"{smaller}x{larger}x{mines}"` for `full` and `"{smaller}x{larger}x{mines}:{level}"` for the other levels, then `+hint` for games with a hint, then `+area` for games under that rule. The bare key for full help without a hint under the `tile` rule is deliberate: it is what the oldest recorded times are stored as. Records under a level that no longer exists are not read.
- Games won and lost live under `websweeper:results:v1` (`results.ts`), as `timeKey(config, level, hinted, start) → { won, lost }`, so they are counted under the same keys as the times. A game that ends is counted when it ends (`#finish`), a forfeit as lost. A `cheated` game is not counted, won or lost: since `0` also opens hinted tiles, the solver may have played all of it. A game left for a new one has no result and is not counted either.
- `Outcome.tally` is the count with the finished game in it (without it, for a `cheated` one), and `resetTally` forgets the count the finished game belongs to, as `resetBestTime` does for the time.
- `resetRecords` forgets all of them at once: it removes the two entries above (`clearBestTimes`, `clearResults`) and nothing else, so the settings stay, the game in play goes on, and a result that is showing shows no time and no games.
- Never call `localStorage.clear()`: every project on a `github.io` origin shares the same storage.
