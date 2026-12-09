import { needsGuess } from '../solver';
import type { SolverResult } from '../solver';
import type { BoardView, TileIndex } from '../types';
import { endgameChoice } from './endgame';
import { lookaheadTiles, progressLayouts } from './lookahead';
import { SAFETY_WEIGHT, tradeTiles } from './trade';

/**
 * How much being safe counts in a hint, in percent, unless the player says
 * otherwise; proving another tile safe counts the rest. Nine to one, the
 * weights of `trade-corner`.
 */
export const HINT_SAFETY = Number(
  (100n * SAFETY_WEIGHT) / (SAFETY_WEIGHT + 1n),
);

/**
 * The tiles a hint may point at once a tile is open when it goes by the
 * chance of a mine and nothing else, ascending: the proven safe ones if
 * there are any, otherwise the least likely mines, and of those the ones
 * most likely to prove another tile safe (`progressLayouts`). The second
 * only decides among tiles that are equally likely mines: nothing is weighed
 * against the chance of a mine, and nothing is searched.
 *
 * This is how `progress-corner` plays after its first click. Without a
 * complete answer from the solver, or when a count runs out of budget, the
 * tiles are those of the border rule: still the least likely mines.
 */
export function chanceHintTiles(
  view: BoardView,
  solver: SolverResult | null,
): TileIndex[] {
  return lookaheadTiles(view, solver, progressLayouts);
}

/**
 * The tiles a hint may point at once a tile is open when it is the best
 * move known, ascending:
 *
 * - the proven safe ones if there are any;
 * - otherwise the tiles worth the most when being safe counts `safety`
 *   percent and proving another tile safe the rest (`tradeTiles`). They are
 *   usually least likely mines, and need not be;
 * - except once few layouts are left: then the tiles that win the most of
 *   them with the best play after it (`endgameChoice`). These are the tiles
 *   above that no tile beats, or else the one tile that beats them all.
 *
 * A weight of nothing still decides among tiles equal in the other: with
 * `safety` at 100 the tiles are the least likely mines, and of those the
 * ones most likely to prove another tile safe; at 0 the safer of two tiles
 * that tell as much is taken.
 *
 * With `safety` left at `HINT_SAFETY` this is how `trade-corner` plays after
 * its first click. Games guessed this way are won more often than by the
 * least likely mine alone (the README has the figures). Takes many solves,
 * and a search at the end of a game, so it is for the worker, not the page.
 *
 * Without a complete answer from the solver the tiles are those of the
 * border rule, and when a count runs out of budget, the least likely mines
 * most likely to prove another tile safe.
 */
export function hintTiles(
  view: BoardView,
  solver: SolverResult | null,
  safety: number = HINT_SAFETY,
): TileIndex[] {
  const safest = (): TileIndex[] => chanceHintTiles(view, solver);
  if (solver === null || !needsGuess(solver)) {
    return safest();
  }
  const tiles =
    safety >= 100
      ? safest()
      : (tradeTiles(view, solver, BigInt(safety), BigInt(100 - safety)) ??
        safest());
  return endgameChoice(view, { prefer: tiles })?.tiles ?? tiles;
}
