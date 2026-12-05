import { neighbours, tileCount } from '../board';
import { listLayouts, solveCounted } from '../solver';
import { CLOSED, FLAGGED } from '../types';
import type { BoardView, TileIndex } from '../types';

export interface EndgameOptions {
  /**
   * The search is made only when at most this many layouts fit the view.
   * Defaults to `ENDGAME_MAX_LAYOUTS`.
   */
  readonly maxLayouts?: number;
  /**
   * Upper bound on the search, in layouts looked at once per tile. Past it
   * there is no answer. Defaults to `ENDGAME_NODE_BUDGET`.
   */
  readonly nodeBudget?: number;
  /**
   * Tiles to return if no other tile wins more layouts than the best of
   * them. Without any, the answer is the least likely mine of the best
   * tiles, and of those the first.
   */
  readonly prefer?: readonly TileIndex[];
}

/**
 * Most of what the search wins, it wins with fewer than a hundred layouts
 * left. Ten times as many adds a little; beyond that the search often runs
 * out of budget and adds next to nothing.
 */
export const ENDGAME_MAX_LAYOUTS = 1000;
/**
 * A fraction of a second of searching. Within `ENDGAME_MAX_LAYOUTS` a search
 * rarely needs it all.
 */
export const ENDGAME_NODE_BUDGET = 20_000_000;

export interface EndgameChoice {
  /**
   * Tiles to open, ascending: no tile wins more of the layouts than any of
   * these. They are the preferred tiles of which that is true, or else a
   * single tile, which wins more than every preferred one. Never empty.
   */
  readonly tiles: TileIndex[];
  /**
   * In how many of the layouts the game is won by opening one of `tiles` and
   * playing as well as can be done from there on.
   */
  readonly wins: number;
  /** How many layouts fit the view. */
  readonly layouts: number;
}

/** What a tile shows in a layout in which it holds a mine. */
const EXPLODES = 9;

class OutOfBudget extends Error {}

/**
 * The layouts of `set` in which a tile is safe, by the number it shows. `row`
 * is what the tile shows in each layout.
 */
function split(set: readonly number[], row: Uint8Array): number[][] {
  const parts: number[][] = [];
  for (const i of set) {
    const number = row[i]!;
    if (number === EXPLODES) continue;
    (parts[number] ??= []).push(i);
  }
  return parts.filter((part) => part !== undefined);
}

/**
 * The best tile to open when few layouts are left, by trying everything: for
 * every tile, every number it could show, and every way of playing on from
 * there. All the layouts that fit a view are equally likely, so the chance of
 * winning is the number of layouts won, out of all of them.
 *
 * A position is a set of layouts: the ones that fit what has been shown so
 * far. Opening a tile loses the layouts in which it is a mine and splits the
 * rest by the number shown; each part is then a position of its own. A
 * single layout is won, since every mine is known. A tile that is safe in the
 * whole set is opened first: that loses nothing, and splitting the set can
 * only help. A zero opening its neighbours is such tiles being opened.
 *
 * `null` when more than `maxLayouts` fit the view or the solver did not count
 * them, when the search ran out of budget, when a single layout is left (so
 * that there is nothing to choose), and when every tile that could be opened
 * is flagged. Flags are otherwise ignored, as in the solver: a tile
 * returned is never a flagged one, but the play after it may open any.
 */
export function endgameChoice(
  view: BoardView,
  options: EndgameOptions = {},
): EndgameChoice | null {
  const maxLayouts = options.maxLayouts ?? ENDGAME_MAX_LAYOUTS;
  const counted = solveCounted(view).layouts;
  if (counted === null || counted === 0n || counted > BigInt(maxLayouts)) {
    return null;
  }
  const layouts = listLayouts(view, { maxLayouts });
  if (layouts === null || layouts.length === 0) return null;
  const count = layouts.length;

  // Per tile worth opening, what it shows in each layout. Left out are the
  // tiles that are a mine in every layout, and those that are safe in every
  // one and always show the same number: opening them says nothing.
  const tiles: TileIndex[] = [];
  const shown: Uint8Array[] = [];
  for (let index = 0; index < tileCount(view); index++) {
    const cell = view.cells[index];
    if (cell !== CLOSED && cell !== FLAGGED) continue;
    const around = neighbours(view, index);
    const row = new Uint8Array(count);
    let mines = 0;
    let first = -1;
    let varies = false;
    for (let i = 0; i < count; i++) {
      const layout = layouts[i]!;
      if (layout[index] === 1) {
        row[i] = EXPLODES;
        mines++;
        continue;
      }
      let number = 0;
      for (const next of around) number += layout[next]!;
      row[i] = number;
      if (first === -1) first = number;
      else if (number !== first) varies = true;
    }
    if (mines === count || (mines === 0 && !varies)) continue;
    tiles.push(index);
    shown.push(row);
  }

  let budget = options.nodeBudget ?? ENDGAME_NODE_BUDGET;
  const memo = new Map<string, number>();
  let chosen: TileIndex[] = [];

  /**
   * How many layouts of `set` are won after `tile` is opened, or less than
   * that once it is clear that it will not be more than `toBeat`.
   */
  const winsAfter = (
    set: readonly number[],
    row: Uint8Array,
    live: readonly number[],
    toBeat: number,
  ): number => {
    const parts = split(set, row);
    let left = 0;
    for (const part of parts) left += part.length;
    let wins = 0;
    for (const part of parts) {
      if (wins + left <= toBeat) return wins;
      left -= part.length;
      wins += winsOf(part, live);
    }
    return wins;
  };

  /** How many layouts of `set` the best play wins. `live` indexes `tiles`. */
  const winsOf = (set: readonly number[], live: readonly number[]): number => {
    if (set.length <= 1) return set.length;
    const key = String.fromCharCode(...set);
    const known = memo.get(key);
    if (known !== undefined) return known;
    const wins = search(set, live, false);
    memo.set(key, wins);
    return wins;
  };

  const search = (
    set: readonly number[],
    live: readonly number[],
    root: boolean,
  ): number => {
    budget -= set.length * live.length;
    if (budget < 0) throw new OutOfBudget();

    // The tiles that may hold a mine here and may not, and how often not.
    const risky: number[] = [];
    const safeIn = new Map<number, number>();
    const stillLive: number[] = [];
    for (const t of live) {
      const row = shown[t]!;
      let mines = 0;
      let first = -1;
      let varies = false;
      for (const i of set) {
        const number = row[i]!;
        if (number === EXPLODES) mines++;
        else if (first === -1) first = number;
        else if (number !== first) varies = true;
      }
      if (mines === set.length || (mines === 0 && !varies)) continue;
      stillLive.push(t);
      if (root && view.cells[tiles[t]!] === FLAGGED) continue;
      if (mines === 0) {
        // Safe, and what it shows tells layouts apart: open it.
        if (root) chosen = [tiles[t]!];
        // Tiles not yet looked at may be dead too; the parts find that out.
        return winsAfter(set, row, live, -1);
      }
      risky.push(t);
      safeIn.set(t, set.length - mines);
    }

    // The safest first: no tile wins more layouts than it is safe in, so the
    // search stops at the first tile that cannot beat the best so far.
    risky.sort((a, b) => safeIn.get(b)! - safeIn.get(a)! || a - b);
    let best = 0;
    const preferred = new Set(root ? options.prefer : []);
    // The preferred tiles first, so that only a better tile replaces them.
    // Each is looked at for as long as it can still equal the best of them.
    for (const t of risky) {
      if (!preferred.has(tiles[t]!)) continue;
      const wins = winsAfter(set, shown[t]!, stillLive, best - 1);
      if (wins > best) {
        best = wins;
        chosen = [tiles[t]!];
      } else if (wins === best) {
        chosen.push(tiles[t]!);
      }
    }
    for (const t of risky) {
      if (safeIn.get(t)! <= best) break;
      if (preferred.has(tiles[t]!)) continue;
      const wins = winsAfter(set, shown[t]!, stillLive, best);
      if (wins > best) {
        best = wins;
        if (root) chosen = [tiles[t]!];
      }
    }
    return best;
  };

  try {
    const all = Array.from({ length: count }, (_, i) => i);
    const wins = search(
      all,
      tiles.map((_, t) => t),
      true,
    );
    if (chosen.length === 0) return null;
    chosen.sort((a, b) => a - b);
    return { tiles: chosen, wins, layouts: count };
  } catch (error) {
    if (error instanceof OutOfBudget) return null;
    throw error;
  }
}
