import { describe, expect, it } from 'vitest';
import { ASSIST_STORAGE_KEY } from './assist';
import { BEST_TIMES_STORAGE_KEY } from './bestTimes';
import { BOARD_STORAGE_KEY } from './board';
import { RESULTS_STORAGE_KEY } from './results';
import { SAFETY_STORAGE_KEY } from './safety';
import { START_STORAGE_KEY } from './start';
import { THEME_STORAGE_KEY } from './theme';

describe('what is remembered between visits', () => {
  // Every other test takes a key from the module that owns it, and would
  // go on passing with another name. The names are written out here because
  // they must not change: under a new name a player's records and settings
  // are not found again.
  it('is kept under these names, which never change', () => {
    expect({
      assist: ASSIST_STORAGE_KEY,
      bestTimes: BEST_TIMES_STORAGE_KEY,
      board: BOARD_STORAGE_KEY,
      results: RESULTS_STORAGE_KEY,
      safety: SAFETY_STORAGE_KEY,
      start: START_STORAGE_KEY,
      theme: THEME_STORAGE_KEY,
    }).toEqual({
      assist: 'websweeper:assist:v1',
      bestTimes: 'websweeper:bestTimes:v1',
      board: 'websweeper:board:v1',
      results: 'websweeper:results:v1',
      safety: 'websweeper:safety:v1',
      start: 'websweeper:start:v1',
      theme: 'websweeper:theme:v1',
    });
  });
});
