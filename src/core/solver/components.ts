import type { TileIndex } from '../types';
import type { Constraint } from './frontier';

/** A set of tiles whose constraints share no tile with any other component. */
export interface Component {
  /** The component's variables, ascending. */
  readonly tiles: TileIndex[];
  /** Constraints over this component; `vars` are positions into `tiles`. */
  readonly constraints: { readonly vars: number[]; readonly count: number }[];
}

/**
 * Splits constraints into independent groups: two tiles land in the same
 * component when a chain of constraints links them. Components are ordered by
 * their smallest tile; constraints keep their input order within a component.
 */
export function splitComponents(
  constraints: readonly Constraint[],
): Component[] {
  // Union-find over tiles, keyed by tile index.
  const parent = new Map<TileIndex, TileIndex>();
  const find = (tile: TileIndex): TileIndex => {
    let root = tile;
    for (;;) {
      const up = parent.get(root)!;
      if (up === root) break;
      root = up;
    }
    // Path compression.
    let current = tile;
    while (current !== root) {
      const up = parent.get(current)!;
      parent.set(current, root);
      current = up;
    }
    return root;
  };

  for (const constraint of constraints) {
    for (const v of constraint.vars) {
      if (!parent.has(v)) parent.set(v, v);
    }
    const first = constraint.vars[0];
    if (first === undefined) continue;
    const root = find(first);
    for (const v of constraint.vars) parent.set(find(v), root);
  }

  // Visiting tiles in ascending order creates components in order of their
  // smallest tile and fills each `tiles` list already sorted.
  const sortedTiles = Array.from(parent.keys());
  sortedTiles.sort((a, b) => a - b);
  const byRoot = new Map<TileIndex, Component>();
  const position = new Map<TileIndex, number>();
  const components: Component[] = [];
  for (const tile of sortedTiles) {
    const root = find(tile);
    let component = byRoot.get(root);
    if (component === undefined) {
      component = { tiles: [], constraints: [] };
      byRoot.set(root, component);
      components.push(component);
    }
    position.set(tile, component.tiles.length);
    component.tiles.push(tile);
  }

  for (const constraint of constraints) {
    const first = constraint.vars[0];
    if (first === undefined) continue;
    byRoot.get(find(first))!.constraints.push({
      vars: constraint.vars.map((v) => position.get(v)!),
      count: constraint.count,
    });
  }
  return components;
}
