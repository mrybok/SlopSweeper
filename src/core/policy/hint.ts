import type { SolverResult } from '../solver';
import type { BoardView, TileIndex } from '../types';
import { endgameChoice } from './endgame';
import { lookaheadTiles, progressLayouts } from './lookahead';

/**
 * The tiles a hint may point at once a tile is open, ascending:
 *
 * - the proven safe ones if there are any;
 * - otherwise the least likely mines, and of those the ones most likely to
 *   prove another tile safe (`progressLayouts`);
 * - except once few layouts are left: then the tiles that win the most of
 *   them with the best play after it (`endgameChoice`). These are the tiles
 *   above that no tile beats, or else the one tile that beats them all, which
 *   need not be one of the least likely mines.
 *
 * Games guessed this way are won more often than by the least likely mine
 * alone (the README has the figures). Takes many solves, and a search at the
 * end of a game, so it is for the worker, not the page.
 */
export function hintTiles(
  view: BoardView,
  solver: SolverResult | null,
): TileIndex[] {
  const tiles = lookaheadTiles(view, solver, progressLayouts);
  if (solver === null || solver.status !== 'ok' || solver.safe.length > 0) {
    return tiles;
  }
  return endgameChoice(view, { prefer: tiles })?.tiles ?? tiles;
}
