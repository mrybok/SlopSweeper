import { tileCount } from '../../board';
import { createGame, reveal, toView } from '../../game';
import { createRng } from '../../rng';
import type { BoardConfig, BoardView, GameState } from '../../types';

/**
 * A seeded game after up to `moves` random reveals of safe tiles (fewer if the
 * game is won first). The reveals are uniform over closed safe tiles, not
 * guided by the numbers, so positions often have several separate open areas.
 * The result is never lost; it carries the true mine layout for checking.
 */
export function randomGame(
  config: BoardConfig,
  seed: number,
  moves: number,
): GameState {
  // A different stream from the one that places the mines.
  const random = createRng(seed ^ 0x5bd1e995);
  const total = tileCount(config);
  let state = createGame(config, seed);
  for (let move = 0; move < moves; move++) {
    const candidates: number[] = [];
    for (let index = 0; index < total; index++) {
      // Before the first reveal there are no mines yet, so any tile is safe.
      if (state.tiles[index] === 0 && state.mineMask[index] === 0) {
        candidates.push(index);
      }
    }
    if (candidates.length === 0) break;
    state = reveal(
      state,
      candidates[Math.floor(random() * candidates.length)]!,
    );
  }
  return state;
}

/** The player's view of `randomGame(config, seed, moves)`. */
export function randomPosition(
  config: BoardConfig,
  seed: number,
  moves: number,
): BoardView {
  return toView(randomGame(config, seed, moves));
}
