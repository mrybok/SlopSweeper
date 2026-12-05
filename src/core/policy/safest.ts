import { neighbours } from '../board';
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
 * The tiles a hint may point at: of `safestTiles`, the ones with the fewest
 * neighbours, so corners before sides before the inside of the board. The
 * fewer neighbours a tile has, the more often it is a zero and opens an area;
 * games guessed this way are won more often than with any of the safest tiles
 * (the README has the figures). On an untouched board these are the corners.
 */
export function hintTiles(
  view: BoardView,
  result: SolverResult | null,
): TileIndex[] {
  const best = safestTiles(view, result);
  const counts = best.map((tile) => neighbours(view, tile).length);
  const fewest = Math.min(...counts);
  return best.filter((_, i) => counts[i] === fewest);
}
