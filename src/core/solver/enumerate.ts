import { binomialRow } from './bigmath';
import type { Component } from './components';

/** Work allowance shared by every component of one solve. */
export interface Budget {
  remaining: number;
}

export interface ComponentCounts {
  /**
   * `counts[k]`: number of mine assignments of the component that satisfy all
   * its constraints and use exactly `k` mines. Trailing zeros are trimmed.
   */
  readonly counts: bigint[];
  /**
   * Per tile position: the number of assignments in which that tile is a
   * mine, each assignment with `k` mines weighted by `weights[k]` (missing
   * entries count as 0). With all weights 1 this is the plain count.
   */
  marginals(weights: readonly bigint[]): bigint[];
}

/** Tiles that appear in exactly the same constraints are interchangeable. */
interface TileClass {
  /** Positions into the component's `tiles`. */
  readonly members: number[];
  /** Indices of the constraints that contain these tiles, ascending. */
  readonly constraints: number[];
}

function groupClasses(component: Component): TileClass[] {
  const signatures: number[][] = component.tiles.map(() => []);
  component.constraints.forEach((constraint, index) => {
    for (const v of constraint.vars) signatures[v]!.push(index);
  });
  const byKey = new Map<string, TileClass>();
  signatures.forEach((signature, position) => {
    const key = signature.join(',');
    const existing = byKey.get(key);
    if (existing === undefined) {
      byKey.set(key, { members: [position], constraints: signature });
    } else {
      existing.members.push(position);
    }
  });
  return [...byKey.values()];
}

/**
 * Picks the order in which classes are decided. A constraint is "open" from
 * its first decided class to its last; the work grows with the number of
 * constraints open at once, so the order walks along the frontier: it prefers
 * a class touching an open constraint, and among those the one that leaves the
 * fewest constraints open.
 */
function orderClasses(
  classes: readonly TileClass[],
  constraintCount: number,
): TileClass[] {
  const undecided = Array.from({ length: constraintCount }, () => 0);
  for (const tileClass of classes) {
    for (const q of tileClass.constraints) undecided[q] = undecided[q]! + 1;
  }
  const touched = new Uint8Array(constraintCount);
  const pending = new Set(classes);
  const ordered: TileClass[] = [];

  while (pending.size > 0) {
    let best: TileClass | undefined;
    let bestLinked = false;
    let bestGrowth = 0;
    let bestLinks = 0;
    for (const candidate of pending) {
      // Change in the number of open constraints if this class goes next,
      // and how many already-open constraints it touches.
      let growth = 0;
      let links = 0;
      for (const q of candidate.constraints) {
        if (touched[q] === 1) {
          links++;
          if (undecided[q] === 1) growth--;
        } else if (undecided[q]! > 1) {
          growth++;
        }
      }
      const linked = links > 0;
      const better =
        best === undefined ||
        (linked && !bestLinked) ||
        (linked === bestLinked &&
          (growth < bestGrowth ||
            (growth === bestGrowth && links > bestLinks)));
      if (better) {
        best = candidate;
        bestLinked = linked;
        bestGrowth = growth;
        bestLinks = links;
      }
    }
    pending.delete(best!);
    ordered.push(best!);
    for (const q of best!.constraints) {
      touched[q] = 1;
      undecided[q] = undecided[q]! - 1;
    }
  }
  return ordered;
}

/** How one of the class's constraints reads and writes the state. */
interface Link {
  /** Slot in the state before this layer, or -1 if the constraint is new. */
  readonly from: number;
  /** The constraint's full count, used when it is new. */
  readonly count: number;
  /** Tiles of this constraint in classes decided later. */
  readonly capacity: number;
  /** Slot in the state after this layer, or -1 if the constraint is complete. */
  readonly to: number;
}

/** Everything fixed about deciding one class, worked out before counting. */
interface Layer {
  readonly members: number[];
  readonly size: number;
  /** `C(size, j)`: ways to put `j` mines in the class. */
  readonly choose: bigint[];
  /** `C(size - 1, j - 1)`: those ways in which one given member is a mine. */
  readonly chooseWith: bigint[];
  readonly links: Link[];
  /** Open constraints this class does not touch: slot before → slot after. */
  readonly carry: { readonly from: number; readonly to: number }[];
  /** Number of constraints open after this layer. */
  readonly widthAfter: number;
}

function planLayers(component: Component): Layer[] {
  const classes = orderClasses(
    groupClasses(component),
    component.constraints.length,
  );
  const capacity = component.constraints.map((c) => c.vars.length);
  let open: number[] = [];
  const layers: Layer[] = [];
  for (const tileClass of classes) {
    const size = tileClass.members.length;
    for (const q of tileClass.constraints) capacity[q] = capacity[q]! - size;

    const openAfter = open.filter((q) => capacity[q]! > 0);
    for (const q of tileClass.constraints) {
      if (capacity[q]! > 0 && !open.includes(q)) openAfter.push(q);
    }
    const links = tileClass.constraints.map((q) => ({
      from: open.indexOf(q),
      count: component.constraints[q]!.count,
      capacity: capacity[q]!,
      to: openAfter.indexOf(q),
    }));
    const carry = open
      .filter((q) => !tileClass.constraints.includes(q))
      .map((q) => ({ from: open.indexOf(q), to: openAfter.indexOf(q) }));

    layers.push({
      members: tileClass.members,
      size,
      choose: binomialRow(size),
      chooseWith: [0n, ...binomialRow(size - 1)],
      links,
      carry,
      widthAfter: openAfter.length,
    });
    open = openAfter;
  }
  return layers;
}

/**
 * One distinguishable situation after deciding some classes: how many mines
 * each open constraint still needs. Different choices that lead to the same
 * situation are merged, which is what keeps long frontiers cheap.
 */
interface State {
  /** Mines still needed per open constraint, in slot order. */
  readonly remaining: number[];
  /** Range of mine totals placed so far that reach this state. */
  lo: number;
  hi: number;
  /** `ways[k]`: number of ways to reach this state having placed `k` mines. */
  readonly ways: bigint[];
  /** `tails[k]`: weighted number of ways to finish from here. Set per query. */
  tails: bigint[];
}

/** The moves taken out of one layer: `from[i]` → `to[i]` with `mines[i]` mines. */
interface Step {
  readonly layer: Layer;
  readonly from: State[];
  readonly to: State[];
  readonly mines: number[];
}

function zeros(length: number): bigint[] {
  return Array.from({ length }, () => 0n);
}

/**
 * Counts the solutions of one component without listing them.
 *
 * Classes are decided one at a time ("j of these s tiles are mines", `C(s, j)`
 * ways). After each class, partial assignments that leave every open
 * constraint needing the same number of mines are merged into one state,
 * which carries a count per number of mines placed. A constraint closes when
 * its last class is decided and must then need exactly zero.
 *
 * Each (move, mine total) pair costs one unit of `budget`; returns `null`
 * when the budget runs out.
 */
export function countComponent(
  component: Component,
  budget: Budget,
): ComponentCounts | null {
  const layers = planLayers(component);
  const start: State = { remaining: [], lo: 0, hi: 0, ways: [1n], tails: [] };
  let current = new Map<string, State>([['', start]]);
  const states: State[] = [start];
  const steps: Step[] = [];
  let decided = 0;

  for (const layer of layers) {
    decided += layer.size;
    const next = new Map<string, State>();
    const step: Step = { layer, from: [], to: [], mines: [] };
    for (const state of current.values()) {
      // The class may hold no more mines than any of its constraints still
      // needs, and must hold enough that later classes can supply the rest.
      let least = 0;
      let most = layer.size;
      for (const link of layer.links) {
        const needed = link.from < 0 ? link.count : state.remaining[link.from]!;
        most = Math.min(most, needed);
        least = Math.max(least, needed - link.capacity);
      }
      const span = state.hi - state.lo + 1;
      for (let j = least; j <= most; j++) {
        budget.remaining -= span;
        if (budget.remaining < 0) return null;

        const remaining = Array.from({ length: layer.widthAfter }, () => 0);
        for (const { from, to } of layer.carry) {
          remaining[to] = state.remaining[from]!;
        }
        for (const link of layer.links) {
          if (link.to < 0) continue;
          const needed =
            link.from < 0 ? link.count : state.remaining[link.from]!;
          remaining[link.to] = needed - j;
        }
        const key = remaining.join(',');
        let target = next.get(key);
        if (target === undefined) {
          target = {
            remaining,
            lo: state.lo + j,
            hi: state.hi + j,
            ways: zeros(decided + 1),
            tails: [],
          };
          next.set(key, target);
          states.push(target);
        } else {
          target.lo = Math.min(target.lo, state.lo + j);
          target.hi = Math.max(target.hi, state.hi + j);
        }

        const factor = layer.choose[j]!;
        for (let k = state.lo; k <= state.hi; k++) {
          const ways = state.ways[k]!;
          if (ways !== 0n) {
            target.ways[k + j] = target.ways[k + j]! + ways * factor;
          }
        }
        step.from.push(state);
        step.to.push(target);
        step.mines.push(j);
      }
    }
    steps.push(step);
    current = next;
  }

  // Every constraint is closed after the last layer, so at most one state is
  // left, and it has no open constraints.
  const end = current.get('');
  const counts = zeros(end === undefined ? 1 : end.hi + 1);
  if (end !== undefined) {
    for (let k = end.lo; k <= end.hi; k++) counts[k] = end.ways[k]!;
  }

  const marginals = (weights: readonly bigint[]): bigint[] => {
    const result = zeros(component.tiles.length);
    if (end === undefined) return result;

    for (const state of states) state.tails = zeros(state.ways.length);
    for (let k = end.lo; k <= end.hi; k++) end.tails[k] = weights[k] ?? 0n;

    // Walk the layers backwards. A move's share of the weighted total is
    // (ways to reach `from`) × (ways to make the move) × (weighted ways to
    // finish from `to`); counting only the ways in which one given member of
    // the class is a mine gives that tile's marginal.
    for (let d = steps.length - 1; d >= 0; d--) {
      const { layer, from, to, mines } = steps[d]!;
      let withMine = 0n;
      for (let i = 0; i < mines.length; i++) {
        const source = from[i]!;
        const target = to[i]!;
        const j = mines[i]!;
        const factor = layer.choose[j]!;
        const factorWith = layer.chooseWith[j]!;
        for (let k = source.lo; k <= source.hi; k++) {
          const tail = target.tails[k + j]!;
          if (tail === 0n) continue;
          source.tails[k] = source.tails[k]! + factor * tail;
          if (factorWith !== 0n) {
            withMine += source.ways[k]! * factorWith * tail;
          }
        }
      }
      for (const member of layer.members) result[member] = withMine;
    }
    return result;
  };

  return { counts, marginals };
}
