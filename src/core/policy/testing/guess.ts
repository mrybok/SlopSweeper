import { solve } from '../../solver';
import type { BoardView } from '../../types';
import { POLICIES } from '../index';

/** The tile the named policy opens, with `random` as every random number. */
export function guess(name: string, view: BoardView, random: number): number {
  return POLICIES.get(name)!.guess({
    view,
    solver: solve(view),
    random: () => random,
  });
}
