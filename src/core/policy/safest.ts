import type { SolverResult } from '../solver';
import { CLOSED, FLAGGED } from '../types';
import type { BoardView, TileIndex } from '../types';

/**
 * The closed, unflagged tiles least likely to hold a mine, ascending: the
 * proven safe ones if there are any, otherwise every tile that shares the
 * lowest probability. Proven mines are never included. `result` must describe
 * `view`; with `null` (nothing solved yet) every closed tile is as good as
 * another.
 *
 * A tile the solver gave no value (a `partial` result) is ranked by the
 * average over all such tiles. That average is known even when the tiles' own
 * values are not: the known values add up to the mines expected on their
 * tiles, and the rest of the mines are on the rest of the closed tiles.
 */
export function safestTiles(
  view: BoardView,
  result: SolverResult | null,
): TileIndex[] {
  const { cells } = view;
  const probabilities = result?.probabilities;

  let knownMines = 0;
  let unknownTiles = 0;
  for (let index = 0; index < cells.length; index++) {
    if (cells[index] !== CLOSED && cells[index] !== FLAGGED) continue;
    const p = probabilities?.[index] ?? Number.NaN;
    if (Number.isNaN(p)) unknownTiles++;
    else knownMines += p;
  }
  const unknownRank =
    unknownTiles === 0
      ? 1
      : Math.min(1, Math.max(0, (view.mines - knownMines) / unknownTiles));

  let best: TileIndex[] = [];
  let bestRank = Infinity;
  for (let index = 0; index < cells.length; index++) {
    if (cells[index] !== CLOSED) continue;
    const p = probabilities?.[index] ?? Number.NaN;
    if (p === 1) continue;
    const rank = Number.isNaN(p) ? unknownRank : p;
    if (rank < bestRank) {
      best = [index];
      bestRank = rank;
    } else if (rank === bestRank) {
      best.push(index);
    }
  }
  return best;
}

/**
 * The tiles a hint may point at: `safestTiles`, except that while nothing is
 * open only the corners among them count. Every tile of an untouched board is
 * equally likely to be a mine, but a corner has the fewest neighbours, so it
 * most often opens an area, and games started there are won more often (the
 * README has the figures). If every corner is flagged, any tile will do.
 */
export function hintTiles(
  view: BoardView,
  result: SolverResult | null,
): TileIndex[] {
  const best = safestTiles(view, result);
  const untouched = view.cells.every(
    (cell) => cell === CLOSED || cell === FLAGGED,
  );
  if (!untouched) return best;
  const last = view.cells.length - 1;
  const corners = new Set([0, view.cols - 1, last - (view.cols - 1), last]);
  const open = best.filter((tile) => corners.has(tile));
  return open.length > 0 ? open : best;
}
