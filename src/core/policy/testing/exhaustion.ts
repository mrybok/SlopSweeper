import { tileCount } from '../../board';
import { solve } from '../../solver';
import { bruteForce } from '../../solver/testing/oracle';
import { randomPosition } from '../../solver/testing/randomView';
import { CLOSED } from '../../types';
import type { BoardView } from '../../types';
import { withOpened } from '../lookahead';

export function closedTiles(view: BoardView): number[] {
  const tiles: number[] = [];
  for (let tile = 0; tile < tileCount(view); tile++) {
    if (view.cells[tile] === CLOSED) tiles.push(tile);
  }
  return tiles;
}

const SIZES: readonly (readonly [rows: number, cols: number])[] = [
  [1, 7],
  [2, 4],
  [3, 3],
  [3, 4],
  [4, 4],
];

/**
 * Small positions in which a tile has to be risked. The options widen or
 * narrow the search; a test that changes them sees other positions.
 */
export function* guessPositions({
  sizes = SIZES,
  seeds = 25,
  /** A position has from one to this many tiles opened. */
  opened = 5,
  /** Positions with more closed tiles than this are left out. */
  maxClosed = Infinity,
}: {
  sizes?: readonly (readonly [rows: number, cols: number])[];
  seeds?: number;
  opened?: number;
  maxClosed?: number;
} = {}): Generator<BoardView> {
  for (const [rows, cols] of sizes) {
    for (let mines = 1; mines <= (rows * cols) / 2; mines++) {
      for (let seed = 0; seed < seeds; seed++) {
        const view = randomPosition(
          { rows, cols, mines },
          seed * 7919 + cols,
          1 + (seed % opened),
        );
        const closed = closedTiles(view).length;
        if (closed === view.mines || closed > maxClosed) continue;
        const solver = solve(view);
        if (solver.status !== 'ok' || solver.safe.length > 0) continue;
        yield view;
      }
    }
  }
}

/**
 * `provenAfter` by exhaustion: every number the tile could show, every
 * layout.
 */
export function provenByOracle(
  view: BoardView,
  tile: number,
): { safe: bigint; progress: bigint; proven: bigint } {
  let safe = 0n;
  let progress = 0n;
  let proven = 0n;
  for (let shown = 0; shown <= 8; shown++) {
    const opened = withOpened(view, tile, shown);
    const { total, mineCounts } = bruteForce(opened);
    safe += total;
    const provenSafe = closedTiles(opened).filter(
      (other) => mineCounts[other] === 0n,
    ).length;
    if (total === 0n || provenSafe === 0) continue;
    progress += total;
    proven += total * BigInt(provenSafe);
  }
  return { safe, progress, proven };
}
