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

/** Small positions in which a tile has to be risked. */
export function* guessPositions(): Generator<BoardView> {
  const sizes: [number, number][] = [
    [1, 7],
    [2, 4],
    [3, 3],
    [3, 4],
    [4, 4],
  ];
  for (const [rows, cols] of sizes) {
    for (let mines = 1; mines <= (rows * cols) / 2; mines++) {
      for (let seed = 0; seed < 25; seed++) {
        const view = randomPosition(
          { rows, cols, mines },
          seed * 7919 + cols,
          1 + (seed % 5),
        );
        const solver = solve(view);
        if (solver.status !== 'ok' || solver.safe.length > 0) continue;
        if (closedTiles(view).length === view.mines) continue;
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
