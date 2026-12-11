# `sim/`: the policy simulator

`pnpm sim` plays the same seeded games with each guessing policy and compares their win rates. It may import from `src/core/` only; the policies themselves are described in `src/core/CLAUDE.md`.

`pnpm sim` builds `sim/cli.ts` with Vite into `node_modules/.sim/` and runs it with Node. The same file is the entry of the worker threads (`isMainThread` tells them apart); do not write `new Worker(new URL(...))` there, which Vite would treat as a web worker.

## How a comparison is made

- Every policy plays the same seeds (game `i` has seed `firstSeed + i`), and the comparison is made game by game against the first policy named. Keep it that way: when two policies agree on most games, an unpaired comparison needs many times the games to see the same difference.
- `trade-corner` plays as the hint does and is the one to measure a new heuristic against; name it first in `--policies`, since the comparison is made against the first policy named.
- The output must not depend on the thread count or on which worker finishes first. Results are filed by policy and seed, and a policy's generator is seeded from the game's seed (`playGame`).
- Mines are placed on the first reveal by a shuffle that leaves out the clicked tile, so two policies with a different first click get different layouts from the same seed and pairing gains little for them. The "Disagree" column shows it.
- The report counts the guesses left to chance ("Tied/game") and the tiles such a guess was picked among ("Tiles/tie"). A policy reports each random pick through `position.picked`, which `randomOf` in `core/policy/index.ts` calls. `playGame` counts a pick only when it was among more than one tile and the tile opened is the tile picked: where the endgame search takes another tile than the rule under it picked, chance settled nothing. A policy that makes no random choice (`first`) has no ties by this count, however many tiles were equal.

## The two rules of the first click

- `--start area` plays every game by the other rule of the first click (`playGame`'s last parameter; the report says which). The corner opening and the endgame limit were chosen under `tile` and only measured again under `area`, and a figure measured under one rule says nothing of the other. The weight of the trade was measured under both, at ten weights on a million boards each, and seven to one, the best under `tile`, is played under both.
- Every benchmark has been measured under both rules, and the README and `docs/heuristics.md` give the two side by side: under `tile` from a first click in a corner (the `-corner` policies), under `area` from the middle of the board (the `-centre` policies), each the best of the four first clicks measured under its rule. A new figure is measured under both, and from those two tiles.
- What `area` changes: a corner is the worst first click of the four, not the best (43.8% against 49.3% for the middle, with random play among the least likely tiles), and tiles away from the walls are about equal; fewest neighbours gains nothing over a random pick; the endgame search gains more (1.3 points) and the trade less (0.24 against 0.39); the best weight of the trade is a little further towards safety (nine to one, 0.03 points ahead of the seven to one that is played).
- Nothing in the game was changed for it: under `area` the hint's first tile is still a corner, the fallback is still `borderTiles` and the slider starts where it does under `tile`, at 87.5. Those are product decisions for the user, and the texts say how things are.
- The runs behind the `area` figures that the simulator cannot repeat as it is (other limits, the counts of where games are lost and what the search does) were made with throwaway players and a throwaway script; they are in gitignored `plans/start-area/` on the machine they were run on, with every report. The run over the ten weights, under both rules, was made with a runner of its own in gitignored `plans/weights-grid/`, which keeps every game; at the weight that is played it gives game for game what `trade-corner` and `trade-centre` give here.
- The reading-order experiment was dropped from the page on purpose and is not to be measured again.

## Threads

- `pool.ts` takes its workers through an interface and is tested with fakes; the real threads are exercised only by `sim:smoke`.
- Throughput does not grow in step with the thread count: the solver allocates heavily, and separate processes do no better than threads, so the pool is not what limits it. Fewer threads than logical cores can be slightly faster; try `--threads` before changing the pool.
