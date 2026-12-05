import { neighbours, tileCount } from '../board';
import { CLOSED, FLAGGED } from '../types';
import type { BoardView, TileIndex } from '../types';

/** Exactly `count` of `vars` are mines. `vars` is sorted ascending. */
export interface Constraint {
  readonly vars: TileIndex[];
  readonly count: number;
}

/**
 * Everything that follows from the open numbers by propagation alone, without
 * counting solutions and without using the total mine count.
 */
export interface Frontier {
  /**
   * `inconsistent` when the numbers contradict each other. Propagation does
   * not find every contradiction; counting solutions may still find none.
   * When inconsistent, `safe`, `mines` and `constraints` are empty.
   */
  readonly status: 'ok' | 'inconsistent';
  /** Tiles proven safe, ascending. */
  readonly safe: TileIndex[];
  /** Tiles proven to be mines, ascending. */
  readonly mines: TileIndex[];
  /**
   * What is left after propagation: no constraint mentions a tile in `safe`
   * or `mines`, none is trivial or duplicated, and every undetermined frontier
   * tile appears in at least one. Ordered by `vars`, lexicographically.
   */
  readonly constraints: Constraint[];
  /** Per tile: 1 if it is closed and touches an open number (determined tiles included). */
  readonly frontier: Uint8Array;
  /** Number of closed tiles touching no open number. */
  readonly unconstrainedCount: number;
}

/** Flags are the player's guesses, so a flagged tile is just a closed one. */
function isClosed(cell: number | undefined): boolean {
  return cell === CLOSED || cell === FLAGGED;
}

/**
 * One constraint per open tile that has at least one closed neighbour, in
 * tile order, before any reasoning. A number above zero with no closed
 * neighbour is kept as well, with no tiles: nothing can satisfy it, and
 * propagation reports the contradiction. A game cannot show one, but a view
 * made up to ask "what if this tile showed that" can.
 */
export function rawConstraints(view: BoardView): Constraint[] {
  const constraints: Constraint[] = [];
  const total = tileCount(view);
  for (let index = 0; index < total; index++) {
    const cell = view.cells[index]!;
    if (cell < 0) continue;
    const vars = neighbours(view, index).filter((next) =>
      isClosed(view.cells[next]),
    );
    if (vars.length > 0 || cell > 0) constraints.push({ vars, count: cell });
  }
  return constraints;
}

const UNKNOWN = -1;
const SAFE = 0;
const IS_MINE = 1;

interface Working {
  vars: TileIndex[];
  count: number;
}

/** True if every element of `small` is in `large`. Both sorted ascending. */
function isSubset(small: readonly number[], large: readonly number[]): boolean {
  let j = 0;
  for (const value of small) {
    while (j < large.length && large[j]! < value) j++;
    if (large[j] !== value) return false;
    j++;
  }
  return true;
}

/** Elements of `large` not in `small`. Both sorted ascending. */
function difference(
  large: readonly number[],
  small: readonly number[],
): number[] {
  const result: number[] = [];
  let j = 0;
  for (const value of large) {
    while (j < small.length && small[j]! < value) j++;
    if (small[j] !== value) result.push(value);
  }
  return result;
}

function compareVars(a: Constraint, b: Constraint): number {
  const shared = Math.min(a.vars.length, b.vars.length);
  for (let i = 0; i < shared; i++) {
    const diff = a.vars[i]! - b.vars[i]!;
    if (diff !== 0) return diff;
  }
  return a.vars.length - b.vars.length;
}

/**
 * Runs the trivial, substitution and subset rules to a fixpoint. Writes what
 * it proves into `known` (per tile: `UNKNOWN`, `SAFE` or `IS_MINE`) and
 * returns the remaining constraints, or `null` on a contradiction.
 *
 * Terminates because every rule application removes at least one variable
 * occurrence or one constraint.
 */
function propagate(
  raw: readonly Constraint[],
  known: Int8Array,
): Working[] | null {
  let constraints: Working[] = raw.map((c) => ({
    vars: c.vars,
    count: c.count,
  }));

  for (;;) {
    let changed = false;

    // Substitute determined tiles, then apply the all-safe / all-mines rules.
    // A tile is only ever marked from a constraint whose variables are all
    // still unknown, so marks cannot conflict; a contradiction shows up as a
    // count out of range instead.
    const reduced: Working[] = [];
    for (const constraint of constraints) {
      let { vars, count } = constraint;
      if (vars.some((v) => known[v] !== UNKNOWN)) {
        const remaining: TileIndex[] = [];
        for (const v of vars) {
          if (known[v] === UNKNOWN) remaining.push(v);
          else if (known[v] === IS_MINE) count--;
        }
        vars = remaining;
        changed = true;
      }
      if (count < 0 || count > vars.length) return null;
      if (vars.length === 0) continue;
      if (count === 0 || count === vars.length) {
        const value = count === 0 ? SAFE : IS_MINE;
        for (const v of vars) known[v] = value;
        changed = true;
        continue;
      }
      reduced.push({ vars, count });
    }

    // Drop duplicates. The same tiles with two different counts cannot both hold.
    const byKey = new Map<string, Working>();
    for (const constraint of reduced) {
      const key = constraint.vars.join(',');
      const existing = byKey.get(key);
      if (existing === undefined) byKey.set(key, constraint);
      else if (existing.count !== constraint.count) return null;
    }
    constraints = [...byKey.values()];

    // Subset rule. Candidates for B ⊃ A are found through A's first tile. The
    // index goes stale as constraints shrink during this pass, but only by
    // listing constraints that no longer hold the tile, which the subset test
    // rejects.
    const byTile = new Map<TileIndex, Working[]>();
    for (const constraint of constraints) {
      for (const v of constraint.vars) {
        const list = byTile.get(v);
        if (list === undefined) byTile.set(v, [constraint]);
        else list.push(constraint);
      }
    }
    for (const a of constraints) {
      for (const b of byTile.get(a.vars[0]!) ?? []) {
        if (b === a || b.vars.length <= a.vars.length) continue;
        if (!isSubset(a.vars, b.vars)) continue;
        b.vars = difference(b.vars, a.vars);
        b.count -= a.count;
        changed = true;
      }
    }

    if (!changed) return constraints;
  }
}

/**
 * Turns a view into constraints and applies every deduction that needs no
 * search. Flagged tiles count as closed. `MINE` cells (a view taken after a
 * loss) are neither closed tiles nor constraints.
 */
export function buildFrontier(view: BoardView): Frontier {
  const total = tileCount(view);
  const raw = rawConstraints(view);

  const frontier = new Uint8Array(total);
  for (const constraint of raw) {
    for (const v of constraint.vars) frontier[v] = 1;
  }
  let unconstrainedCount = 0;
  for (let index = 0; index < total; index++) {
    if (isClosed(view.cells[index]) && frontier[index] === 0) {
      unconstrainedCount++;
    }
  }

  const known = new Int8Array(total).fill(UNKNOWN);
  const remaining = propagate(raw, known);
  if (remaining === null) {
    return {
      status: 'inconsistent',
      safe: [],
      mines: [],
      constraints: [],
      frontier,
      unconstrainedCount,
    };
  }

  const safe: TileIndex[] = [];
  const mines: TileIndex[] = [];
  for (let index = 0; index < total; index++) {
    if (known[index] === SAFE) safe.push(index);
    else if (known[index] === IS_MINE) mines.push(index);
  }
  const constraints: Constraint[] = remaining.map((c) => ({
    vars: c.vars,
    count: c.count,
  }));
  constraints.sort(compareVars);

  return {
    status: 'ok',
    safe,
    mines,
    constraints,
    frontier,
    unconstrainedCount,
  };
}
