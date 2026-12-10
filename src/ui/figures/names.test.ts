import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FIGURE_NAMES } from './names';

describe('the figures the app draws itself', () => {
  const text = readFileSync('docs/heuristics.md', 'utf8');

  it('each stand for a picture of the text', () => {
    // A name with no picture would be a figure that never shows.
    for (const name of FIGURE_NAMES) {
      expect(text, name).toMatch(
        new RegExp(`<img src="heuristics/${name}-light\\.(svg|png)"`),
      );
    }
  });

  it('are named once each, and are every picture of the text', () => {
    expect(new Set(FIGURE_NAMES).size).toBe(FIGURE_NAMES.length);
    const names = [...FIGURE_NAMES];
    names.sort();
    expect(names).toEqual([
      'app-chances',
      'app-scores',
      'endgame',
      'first-click',
      'hint-flow',
      'ladder',
      'lookahead',
      'trade',
      'weights',
    ]);
    // The app shows no picture as a file: a new one is a new figure.
    expect(text.match(/<img /g)).toHaveLength(FIGURE_NAMES.length);
  });
});
