import type { SolverResult } from '../solver';
import type { BoardView, TileIndex } from '../types';
import { endgameChoice } from './endgame';
import { lookaheadTiles, progressLayouts } from './lookahead';
import { tradeTiles } from './trade';

/**
 * The tiles a hint may point at once a tile is open, ascending:
 *
 * - the proven safe ones if there are any;
 * - otherwise the tiles worth the most when being safe counts nine times and
 *   proving another tile safe once (`tradeTiles`). They are usually least
 *   likely mines, and need not be;
 * - except once few layouts are left: then the tiles that win the most of
 *   them with the best play after it (`endgameChoice`). These are the tiles
 *   above that no tile beats, or else the one tile that beats them all.
 *
 * This is how `trade-corner` plays after its first click. Games guessed this
 * way are won more often than by the least likely mine alone (the README has
 * the figures). Takes many solves, and a search at the end of a game, so it
 * is for the worker, not the page.
 *
 * Without a complete answer from the solver the tiles are those of the
 * border rule, and when a count runs out of budget, the least likely mines
 * most likely to prove another tile safe.
 */
export function hintTiles(
  view: BoardView,
  solver: SolverResult | null,
): TileIndex[] {
  if (solver === null || solver.status !== 'ok' || solver.safe.length > 0) {
    return lookaheadTiles(view, solver, progressLayouts);
  }
  const tiles =
    tradeTiles(view, solver) ?? lookaheadTiles(view, solver, progressLayouts);
  return endgameChoice(view, { prefer: tiles })?.tiles ?? tiles;
}
