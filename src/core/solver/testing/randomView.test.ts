import { describe, expect, it } from 'vitest';
import { CLOSED } from '../../types';
import { parseView, formatView } from './ascii';
import { randomGame, randomPosition } from './randomView';

const config = { rows: 4, cols: 5, mines: 5 };

describe('randomGame', () => {
  it('is deterministic', () => {
    expect(randomPosition(config, 7, 3)).toEqual(randomPosition(config, 7, 3));
  });

  it('gives different positions for different seeds', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 20; seed++) {
      seen.add(formatView(randomPosition(config, seed, 3)).join('/'));
    }
    expect(seen.size).toBeGreaterThan(10);
  });

  it('leaves the board closed with zero moves', () => {
    const view = randomPosition(config, 1, 0);
    expect(view.cells.every((cell) => cell === CLOSED)).toBe(true);
    expect(view.mines).toBe(5);
  });

  it('never opens a mine and opens at least one tile per move', () => {
    for (let seed = 0; seed < 200; seed++) {
      const moves = 1 + (seed % 5);
      const game = randomGame(config, seed, moves);
      expect(game.status).not.toBe('lost');
      expect(game.exploded).toBeNull();
      if (game.status === 'playing') {
        expect(game.openCount).toBeGreaterThanOrEqual(moves);
      }
      for (let index = 0; index < 20; index++) {
        if (game.tiles[index] === 1) expect(game.mineMask[index]).toBe(0);
      }
    }
  });

  it('stops at a win when given more moves than there are safe tiles', () => {
    const game = randomGame(config, 3, 100);
    expect(game.status).toBe('won');
    expect(game.openCount).toBe(15);
  });
});

describe('ascii helpers', () => {
  it('round-trip', () => {
    const rows = ['.F1', '08*'];
    expect(formatView(parseView(rows, 2))).toEqual(rows);
    expect(parseView(['. F 1', '0 8 *'], 2)).toEqual(parseView(rows, 2));
  });

  it('reject ragged rows and unknown characters', () => {
    expect(() => parseView(['..', '.'], 1)).toThrow(/row 1/);
    expect(() => parseView(['.9'], 1)).toThrow(/unexpected '9'/);
  });
});
