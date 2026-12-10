import { describe, expect, it } from 'vitest';
import { maxMines, neighbours } from './board';
import {
  chord,
  createGame,
  createGameWithMines,
  forfeit,
  reveal,
  toView,
  toggleFlag,
} from './game';
import { gameFromLayout, parseLayout } from './testing/layout';
import { CLOSED, FLAGGED, MINE, type GameState } from './types';

/** A deep copy with plain arrays, for checking that inputs are not mutated. */
function snapshot(state: GameState) {
  return {
    ...state,
    config: { ...state.config },
    mineMask: Array.from(state.mineMask),
    numbers: Array.from(state.numbers),
    tiles: Array.from(state.tiles),
  };
}

function openIndices(state: GameState): number[] {
  const open: number[] = [];
  toView(state).cells.forEach((cell, index) => {
    if (cell >= 0) open.push(index);
  });
  return open;
}

function mineIndices(state: GameState): number[] {
  const mines: number[] = [];
  state.mineMask.forEach((value, index) => {
    if (value === 1) mines.push(index);
  });
  return mines;
}

// A wall of mines down the middle: columns 0 and 4 are zeros, 1 and 3 numbers.
const WALL = ['..*..', '..*..', '..*..', '..*..', '..*..'];

describe('parseLayout', () => {
  it('reads mines in row-major order', () => {
    expect(parseLayout(['*..', '..*'])).toEqual({
      config: { rows: 2, cols: 3, mines: 2 },
      mines: [0, 5],
    });
  });

  it('rejects ragged rows and unknown characters', () => {
    expect(() => parseLayout(['..', '...'])).toThrow();
    expect(() => parseLayout(['.x'])).toThrow();
  });
});

describe('createGame', () => {
  it('starts ready with everything closed and no mines placed', () => {
    const state = createGame({ rows: 9, cols: 9, mines: 10 }, 1);
    expect(state.status).toBe('ready');
    expect(state.flagCount).toBe(0);
    expect(state.openCount).toBe(0);
    expect(state.exploded).toBeNull();
    expect(mineIndices(state)).toEqual([]);
    const view = toView(state);
    expect(view).toMatchObject({ rows: 9, cols: 9, mines: 10 });
    expect(view.cells).toHaveLength(81);
    expect(view.cells.every((cell) => cell === CLOSED)).toBe(true);
  });

  it('rejects invalid configurations', () => {
    expect(() => createGame({ rows: 0, cols: 5, mines: 1 }, 1)).toThrow(
      RangeError,
    );
    expect(() => createGame({ rows: 5, cols: 0, mines: 1 }, 1)).toThrow(
      RangeError,
    );
    expect(() => createGame({ rows: 5, cols: 5, mines: -1 }, 1)).toThrow(
      RangeError,
    );
    expect(() => createGame({ rows: 5, cols: 5, mines: 25 }, 1)).toThrow(
      RangeError,
    );
    expect(() => createGame({ rows: 2.5, cols: 5, mines: 1 }, 1)).toThrow(
      RangeError,
    );
  });

  it('says which of them is wrong', () => {
    const board = { rows: 5, cols: 5, mines: 1 };
    expect(() => createGame({ ...board, rows: 0 }, 1)).toThrow(
      'rows must be a positive integer, got 0',
    );
    expect(() => createGame({ ...board, cols: 0 }, 1)).toThrow(
      'cols must be a positive integer, got 0',
    );
    expect(() => createGame({ ...board, cols: 2.5 }, 1)).toThrow(
      'cols must be a positive integer, got 2.5',
    );
    expect(() => createGame({ ...board, mines: 25 }, 1)).toThrow(
      'mines must be an integer from 0 to 24, got 25',
    );
  });

  it('accepts the extremes', () => {
    expect(() => createGame({ rows: 5, cols: 5, mines: 24 }, 1)).not.toThrow();
    expect(() => createGame({ rows: 5, cols: 5, mines: 0 }, 1)).not.toThrow();
    expect(() => createGame({ rows: 1, cols: 1, mines: 0 }, 1)).not.toThrow();
  });
});

describe('createGameWithMines', () => {
  it('builds the numbers from the layout', () => {
    const state = gameFromLayout(['*..', '...', '..*']);
    expect(state.status).toBe('ready');
    expect(Array.from(state.numbers)).toEqual([0, 1, 0, 1, 2, 1, 0, 1, 0]);
  });

  it('rejects a mine list that disagrees with the config', () => {
    const config = { rows: 2, cols: 2, mines: 1 };
    expect(() => createGameWithMines(config, [])).toThrow(RangeError);
    expect(() => createGameWithMines(config, [4])).toThrow(RangeError);
    expect(() => createGameWithMines({ ...config, mines: 2 }, [1, 1])).toThrow(
      RangeError,
    );
  });

  it('rejects a mine that is not on a tile, and says what is wrong', () => {
    const config = { rows: 2, cols: 2, mines: 1 };
    expect(() => createGameWithMines(config, [])).toThrow(
      'config.mines is 1 but 0 mine positions were given',
    );
    expect(() => createGameWithMines(config, [4])).toThrow(
      'mine index out of range: 4',
    );
    expect(() => createGameWithMines(config, [-1])).toThrow(
      'mine index out of range: -1',
    );
    expect(() => createGameWithMines(config, [0.5])).toThrow(
      'mine index out of range: 0.5',
    );
    expect(() => createGameWithMines({ ...config, mines: 2 }, [1, 1])).toThrow(
      'duplicate mine index: 1',
    );
  });

  it('does not move the mines on the first reveal', () => {
    const state = gameFromLayout(['*..', '...', '...']);
    const lost = reveal(state, 0);
    expect(lost.status).toBe('lost');
    expect(lost.exploded).toBe(0);
    expect(mineIndices(lost)).toEqual([0]);
  });
});

describe('mine placement', () => {
  const config = { rows: 9, cols: 9, mines: 10 };

  it('places exactly the configured number of mines on the first reveal', () => {
    for (let seed = 0; seed < 50; seed++) {
      const state = reveal(createGame(config, seed), 40);
      expect(mineIndices(state)).toHaveLength(10);
      expect(state.status).not.toBe('ready');
    }
  });

  it('never puts a mine under the first click', () => {
    for (let seed = 0; seed < 20; seed++) {
      for (let index = 0; index < 81; index++) {
        const state = reveal(createGame(config, seed), index);
        expect(state.mineMask[index]).toBe(0);
        expect(state.status).not.toBe('lost');
      }
    }
  });

  it('keeps the first click safe on a full board', () => {
    const full = { rows: 3, cols: 3, mines: 8 };
    for (let seed = 0; seed < 10; seed++) {
      for (let index = 0; index < 9; index++) {
        const state = reveal(createGame(full, seed), index);
        expect(state.mineMask[index]).toBe(0);
        expect(mineIndices(state)).toHaveLength(8);
        expect(state.status).toBe('won');
      }
    }
  });

  it('does not protect the neighbours of the first click', () => {
    const dense = { rows: 5, cols: 5, mines: 12 };
    let sawNumber = false;
    for (let seed = 0; seed < 50 && !sawNumber; seed++) {
      const state = reveal(createGame(dense, seed), 12);
      const mineNextDoor = neighbours(dense, 12).some(
        (next) => state.mineMask[next] === 1,
      );
      if (mineNextDoor) {
        sawNumber = true;
        expect(toView(state).cells[12]).toBeGreaterThan(0);
        expect(state.openCount).toBe(1);
      }
    }
    expect(sawNumber).toBe(true);
  });

  it('is deterministic for a seed and first click', () => {
    const a = reveal(createGame(config, 777), 13);
    const b = reveal(createGame(config, 777), 13);
    expect(mineIndices(a)).toEqual(mineIndices(b));
    expect(Array.from(toView(a).cells)).toEqual(Array.from(toView(b).cells));
  });

  it('keeps the first click and the tiles next to it clear under the area rule', () => {
    for (let seed = 0; seed < 20; seed++) {
      for (let index = 0; index < 81; index++) {
        const state = reveal(createGame(config, seed, 'area'), index);
        expect(mineIndices(state)).toHaveLength(10);
        expect(state.mineMask[index]).toBe(0);
        for (const next of neighbours(config, index)) {
          expect(state.mineMask[next]).toBe(0);
        }
        // A zero, so the click opens the tiles around it at least.
        const cells = toView(state).cells;
        expect(cells[index]).toBe(0);
        expect(state.openCount).toBeGreaterThan(
          neighbours(config, index).length,
        );
      }
    }
  });

  it('fills every tile outside the area when the board is as full as the rule allows', () => {
    const full = { rows: 4, cols: 5, mines: 11 };
    expect(maxMines(full, 'area')).toBe(11);
    for (let seed = 0; seed < 10; seed++) {
      // Tile 6 is away from the edges: nine tiles stay clear, and that wins.
      const inside = reveal(createGame(full, seed, 'area'), 6);
      expect(mineIndices(inside)).toHaveLength(11);
      expect(inside.status).toBe('won');
      // A corner keeps four tiles clear; the mines still fit and stay away.
      const corner = reveal(createGame(full, seed, 'area'), 0);
      expect(mineIndices(corner)).toHaveLength(11);
      for (const tile of [0, 1, 5, 6]) expect(corner.mineMask[tile]).toBe(0);
      expect(corner.status).toBe('playing');
    }
  });

  it('refuses more mines than the rule of the first click leaves room for', () => {
    const board = { rows: 4, cols: 5, mines: 12 };
    expect(() => createGame(board, 1)).not.toThrow();
    expect(() => createGame(board, 1, 'area')).toThrow(RangeError);
    expect(() => createGame({ ...board, mines: 11 }, 1, 'area')).not.toThrow();
    // No room for a mine at all, but a board without mines is a board.
    expect(() => createGame({ rows: 3, cols: 3, mines: 1 }, 1, 'area')).toThrow(
      RangeError,
    );
    expect(
      reveal(createGame({ rows: 3, cols: 3, mines: 0 }, 1, 'area'), 4).status,
    ).toBe('won');
  });

  it('remembers the rule, and plays by the tile rule unless told otherwise', () => {
    expect(createGame(config, 3).start).toBe('tile');
    expect(createGame(config, 3, 'area').start).toBe('area');
    expect(reveal(createGame(config, 3, 'area'), 40).start).toBe('area');
    expect(gameFromLayout(['*..', '...', '...']).start).toBe('tile');
    for (let seed = 0; seed < 20; seed++) {
      expect(mineIndices(reveal(createGame(config, seed, 'tile'), 40))).toEqual(
        mineIndices(reveal(createGame(config, seed), 40)),
      );
    }
  });

  it('spreads a single mine evenly outside the area', () => {
    const board = { rows: 4, cols: 4, mines: 1 };
    const counts = Array.from({ length: 16 }, () => 0);
    for (let seed = 0; seed < 7000; seed++) {
      const [mine] = mineIndices(reveal(createGame(board, seed, 'area'), 5));
      counts[mine!] = counts[mine!]! + 1;
    }
    // Tile 5 keeps the top left three by three clear: seven tiles are left.
    for (let tile = 0; tile < 16; tile++) {
      const kept = tile % 4 < 3 && tile < 12;
      if (kept) {
        expect(counts[tile]).toBe(0);
      } else {
        expect(counts[tile]).toBeGreaterThan(850);
        expect(counts[tile]).toBeLessThan(1150);
      }
    }
  });

  it('gives different boards for different seeds', () => {
    const layouts = new Set<string>();
    for (let seed = 0; seed < 20; seed++) {
      layouts.add(mineIndices(reveal(createGame(config, seed), 40)).join());
    }
    expect(layouts.size).toBeGreaterThanOrEqual(19);
  });

  it('spreads a single mine evenly over the allowed tiles', () => {
    const counts = Array.from({ length: 9 }, () => 0);
    for (let seed = 0; seed < 8000; seed++) {
      const state = reveal(createGame({ rows: 3, cols: 3, mines: 1 }, seed), 4);
      const [mine] = mineIndices(state);
      counts[mine!] = counts[mine!]! + 1;
    }
    expect(counts[4]).toBe(0);
    for (const index of [0, 1, 2, 3, 5, 6, 7, 8]) {
      expect(counts[index]).toBeGreaterThan(850);
      expect(counts[index]).toBeLessThan(1150);
    }
  });

  it('picks every pair of tiles equally often', () => {
    const counts = new Map<string, number>();
    for (let seed = 0; seed < 6000; seed++) {
      const state = reveal(createGame({ rows: 2, cols: 2, mines: 2 }, seed), 0);
      const key = mineIndices(state).join();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(new Set(counts.keys())).toEqual(new Set(['1,2', '1,3', '2,3']));
    for (const count of counts.values()) {
      expect(count).toBeGreaterThan(1800);
      expect(count).toBeLessThan(2200);
    }
  });
});

describe('reveal', () => {
  it('opens just the tile when it is a number', () => {
    const state = reveal(gameFromLayout(WALL), 1);
    expect(state.status).toBe('playing');
    expect(state.openCount).toBe(1);
    expect(openIndices(state)).toEqual([1]);
    expect(toView(state).cells[1]).toBe(2);
  });

  it('flood-fills a zero region and its numbered border, no further', () => {
    const state = reveal(gameFromLayout(WALL), 0);
    expect(state.status).toBe('playing');
    expect(openIndices(state)).toEqual([0, 1, 5, 6, 10, 11, 15, 16, 20, 21]);
    expect(state.openCount).toBe(10);
    const { cells } = toView(state);
    expect([cells[0], cells[5], cells[10], cells[15], cells[20]]).toEqual([
      0, 0, 0, 0, 0,
    ]);
    expect([cells[1], cells[6], cells[11], cells[16], cells[21]]).toEqual([
      2, 3, 3, 3, 2,
    ]);
    expect(cells[2]).toBe(CLOSED);
    expect(cells[4]).toBe(CLOSED);
  });

  it('leaves a flagged tile closed and does not spread through it', () => {
    const flagged = toggleFlag(gameFromLayout(WALL), 10);
    const state = reveal(flagged, 0);
    expect(openIndices(state)).toEqual([0, 1, 5, 6, 11]);
    expect(toView(state).cells[10]).toBe(FLAGGED);
    expect(state.flagCount).toBe(1);
    expect(state.openCount).toBe(5);
  });

  it('opens a large empty board without overflowing the stack', () => {
    const state = reveal(createGame({ rows: 30, cols: 30, mines: 0 }, 1), 450);
    expect(state.status).toBe('won');
    expect(state.openCount).toBe(900);
  });

  it('loses on a mine and then shows every unflagged mine', () => {
    const flagged = toggleFlag(gameFromLayout(WALL), 22);
    const state = reveal(flagged, 2);
    expect(state.status).toBe('lost');
    expect(state.exploded).toBe(2);
    const { cells } = toView(state);
    expect([cells[2], cells[7], cells[12], cells[17]]).toEqual([
      MINE,
      MINE,
      MINE,
      MINE,
    ]);
    expect(cells[22]).toBe(FLAGGED);
    expect(cells[0]).toBe(CLOSED);
  });

  it('does not show mines while the game is still on', () => {
    const state = reveal(gameFromLayout(WALL), 0);
    expect(toView(state).cells.includes(MINE)).toBe(false);
  });

  it('ignores open and flagged tiles', () => {
    const opened = reveal(gameFromLayout(WALL), 1);
    expect(reveal(opened, 1)).toBe(opened);
    const flagged = toggleFlag(opened, 2);
    expect(reveal(flagged, 2)).toBe(flagged);
  });

  it('ignores a flagged tile on the very first click', () => {
    const flagged = toggleFlag(
      createGame({ rows: 4, cols: 4, mines: 3 }, 5),
      6,
    );
    const same = reveal(flagged, 6);
    expect(same).toBe(flagged);
    expect(same.status).toBe('ready');
    expect(same.minesPlaced).toBe(false);
  });

  it('throws on an index off the board', () => {
    const state = gameFromLayout(WALL);
    expect(() => reveal(state, -1)).toThrow(RangeError);
    expect(() => reveal(state, 25)).toThrow(RangeError);
    expect(() => toggleFlag(state, 25)).toThrow(RangeError);
    expect(() => chord(state, 1.5)).toThrow(RangeError);
    expect(() => reveal(state, 25)).toThrow('tile index out of range: 25');
  });
});

describe('winning', () => {
  it('wins when the last safe tile opens', () => {
    let state = gameFromLayout(['*.', '..']);
    state = reveal(state, 1);
    state = reveal(state, 2);
    expect(state.status).toBe('playing');
    state = reveal(state, 3);
    expect(state.status).toBe('won');
    expect(state.exploded).toBeNull();
    expect(toView(state).cells[0]).toBe(CLOSED);
  });

  it('wins a board with no mines on the first click', () => {
    const state = reveal(createGame({ rows: 1, cols: 1, mines: 0 }, 3), 0);
    expect(state.status).toBe('won');
  });

  it('accepts no moves once the game is over', () => {
    let won = gameFromLayout(['*.', '..']);
    for (const index of [1, 2, 3]) won = reveal(won, index);
    expect(reveal(won, 0)).toBe(won);
    expect(toggleFlag(won, 0)).toBe(won);
    expect(chord(won, 1)).toBe(won);

    const lost = reveal(gameFromLayout(['*.', '..']), 0);
    expect(reveal(lost, 1)).toBe(lost);
    expect(toggleFlag(lost, 1)).toBe(lost);
    expect(chord(lost, 1)).toBe(lost);
  });
});

describe('toggleFlag', () => {
  it('flags and unflags a closed tile and tracks the count', () => {
    const start = gameFromLayout(WALL);
    const one = toggleFlag(start, 2);
    expect(one.flagCount).toBe(1);
    expect(toView(one).cells[2]).toBe(FLAGGED);
    const two = toggleFlag(one, 3);
    expect(two.flagCount).toBe(2);
    const back = toggleFlag(two, 2);
    expect(back.flagCount).toBe(1);
    expect(toView(back).cells[2]).toBe(CLOSED);
    expect(toView(back).cells[3]).toBe(FLAGGED);
  });

  it('works before the first reveal without starting the game', () => {
    const state = toggleFlag(createGame({ rows: 4, cols: 4, mines: 3 }, 5), 0);
    expect(state.status).toBe('ready');
    expect(state.flagCount).toBe(1);
  });

  it('cannot flag an open tile', () => {
    const opened = reveal(gameFromLayout(WALL), 1);
    expect(toggleFlag(opened, 1)).toBe(opened);
  });

  it('lets the flag count exceed the mine count', () => {
    let state = gameFromLayout(['*..', '...']);
    for (const index of [0, 1, 2]) state = toggleFlag(state, index);
    expect(state.flagCount).toBe(3);
  });
});

describe('chord', () => {
  const CORNER = ['*..', '...', '...'];

  it('does nothing when the flag count differs from the number', () => {
    const opened = reveal(gameFromLayout(CORNER), 4);
    expect(toView(opened).cells[4]).toBe(1);
    expect(chord(opened, 4)).toBe(opened);
    const tooMany = toggleFlag(toggleFlag(opened, 0), 1);
    expect(chord(tooMany, 4)).toBe(tooMany);
  });

  it('opens the other neighbours when the flags match', () => {
    const flagged = toggleFlag(reveal(gameFromLayout(CORNER), 4), 0);
    const state = chord(flagged, 4);
    expect(state.status).toBe('won');
    expect(state.openCount).toBe(8);
    expect(toView(state).cells[0]).toBe(FLAGGED);
  });

  it('flood-fills from a zero neighbour', () => {
    // Chording the 1 at index 1 opens the zero at 2, which spreads right.
    let state = gameFromLayout(['*...', '....']);
    state = reveal(state, 1);
    state = toggleFlag(state, 0);
    state = chord(state, 1);
    expect(openIndices(state)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(state.status).toBe('won');
  });

  it('loses when a flag is wrong, still opening the safe neighbours', () => {
    const wrong = toggleFlag(reveal(gameFromLayout(CORNER), 4), 1);
    const state = chord(wrong, 4);
    expect(state.status).toBe('lost');
    expect(state.exploded).toBe(0);
    const { cells } = toView(state);
    expect(cells[0]).toBe(MINE);
    expect(cells[1]).toBe(FLAGGED);
    expect(openIndices(state)).toEqual([2, 3, 4, 5, 6, 7, 8]);
  });

  it('reports the first mine in neighbour order when several go off', () => {
    let state = gameFromLayout(['**.', '...', '...']);
    state = reveal(state, 4);
    state = toggleFlag(toggleFlag(state, 7), 8);
    state = chord(state, 4);
    expect(state.status).toBe('lost');
    expect(state.exploded).toBe(0);
  });

  it('does nothing on closed tiles, zeros, or before the game starts', () => {
    const fresh = gameFromLayout(WALL);
    expect(chord(fresh, 0)).toBe(fresh);
    const opened = reveal(fresh, 0);
    expect(chord(opened, 0)).toBe(opened); // an open zero
    expect(chord(opened, 3)).toBe(opened); // still closed
  });

  it('does nothing on a closed tile, even one with as many flags around as mines', () => {
    // Tile 1 is closed, has one mine next to it, and that mine is flagged.
    const state = toggleFlag(reveal(gameFromLayout(CORNER), 4), 0);
    expect(chord(state, 1)).toBe(state);
  });

  it('does nothing on a zero with a closed tile next to it', () => {
    // Tile 1 is flagged while the zero at tile 0 opens, so it stays closed.
    let state = toggleFlag(gameFromLayout(['...', '...', '..*']), 1);
    state = toggleFlag(reveal(state, 0), 1);
    expect(openIndices(state)).toEqual([0, 3, 4, 6, 7]);
    expect(chord(state, 0)).toBe(state);
  });

  it('does nothing once the game is over, whatever the flags', () => {
    // The 1 at tile 4 has its mine flagged and closed tiles all around.
    let state = gameFromLayout(['*..', '...', '...', '..*']);
    state = toggleFlag(reveal(state, 4), 0);
    const lost = reveal(state, 11);
    expect(lost.status).toBe('lost');
    expect(chord(lost, 4)).toBe(lost);
  });

  it('does nothing when the number is satisfied and nothing is left to open', () => {
    let state = gameFromLayout(['*..', '...', '..*']);
    state = reveal(state, 2); // zero: opens 1, 2, 4, 5
    state = reveal(state, 3);
    state = toggleFlag(state, 0);
    // Index 1 is a 1 whose only closed neighbour is the flagged mine.
    expect(state.status).toBe('playing');
    expect(openIndices(state)).toEqual([1, 2, 3, 4, 5]);
    expect(chord(state, 1)).toBe(state);
  });
});

describe('purity', () => {
  it('never mutates the state it is given', () => {
    const steps: Array<(state: GameState) => GameState> = [
      (s) => toggleFlag(s, 3),
      (s) => reveal(s, 12),
      (s) => toggleFlag(s, 3),
      (s) => toggleFlag(s, 0),
      (s) => reveal(s, 24),
      (s) => chord(s, 12),
      (s) => reveal(s, 1),
      (s) => reveal(s, 5),
    ];
    for (const seed of [1, 2, 3, 4, 5]) {
      let state = createGame({ rows: 5, cols: 5, mines: 4 }, seed);
      for (const step of steps) {
        const before = snapshot(state);
        const next = step(state);
        expect(snapshot(state)).toEqual(before);
        toView(next);
        expect(snapshot(state)).toEqual(before);
        state = next;
      }
    }
  });

  it('gives a fresh view each time without touching the state', () => {
    const state = reveal(gameFromLayout(WALL), 0);
    const before = snapshot(state);
    const view = toView(state);
    view.cells.fill(MINE);
    expect(snapshot(state)).toEqual(before);
    expect(toView(state).cells[0]).toBe(0);
  });
});

describe('forfeit', () => {
  it('ends a game in progress as a loss and shows the mines', () => {
    const playing = toggleFlag(reveal(gameFromLayout(['*..', '..*']), 1), 0);
    const lost = forfeit(playing);
    expect(lost.status).toBe('lost');
    expect(lost.exploded).toBeNull();
    expect(lost.openCount).toBe(playing.openCount);
    // The flagged mine stays a flag; the other one is shown.
    expect([...toView(lost).cells]).toEqual([
      FLAGGED,
      2,
      CLOSED,
      CLOSED,
      CLOSED,
      MINE,
    ]);
  });

  it('leaves a game that is not in progress alone', () => {
    const ready = gameFromLayout(['*..']);
    expect(forfeit(ready)).toBe(ready);
    const won = reveal(ready, 2);
    expect(won.status).toBe('won');
    expect(forfeit(won)).toBe(won);
    const lost = reveal(reveal(gameFromLayout(['*..', '..*']), 1), 0);
    expect(forfeit(lost)).toBe(lost);
  });
});
