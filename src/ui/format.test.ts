import { describe, expect, it } from 'vitest';
import { solve } from '../core/solver';
import { parseView } from '../core/solver/testing/ascii';
import type { Verdict } from '../app/verdict';
import {
  formatPercent,
  residualText,
  riskStyle,
  tallyText,
  verdictText,
} from './format';

describe('formatPercent', () => {
  it('shows one decimal', () => {
    expect(formatPercent(0)).toBe('0.0%');
    expect(formatPercent(0.125)).toBe('12.5%');
    expect(formatPercent(99 / 480)).toBe('20.6%');
    expect(formatPercent(1)).toBe('100.0%');
  });
});

describe('riskStyle', () => {
  it('keeps three decimals, and the ends as they are', () => {
    expect(riskStyle(0)).toBe(0);
    expect(riskStyle(1)).toBe(1);
    expect(riskStyle(1 / 3)).toBe(0.333);
    expect(riskStyle(0.12345)).toBe(0.123);
  });
});

describe('residualText', () => {
  it('is 0.0% before the solver has run', () => {
    expect(residualText(null)).toBe('0.0%');
  });

  it('is the residual when there are tiles away from the numbers', () => {
    // One mine among the four tiles next to the 1s, one among the other six.
    const result = solve(parseView(['.1....', '.1....'], 2));
    expect(residualText(result)).toBe('16.7%');
  });

  it('is a dash when every closed tile touches a number', () => {
    expect(residualText(solve(parseView(['.1.'], 1)))).toBe('–');
  });

  it('is a dash when the solver gave up', () => {
    const result = solve(parseView(['....', '11..'], 2), { nodeBudget: 0 });
    expect(result.status).toBe('partial');
    expect(residualText(result)).toBe('–');
  });
});

describe('tallyText', () => {
  it('gives the games won, those played and the share', () => {
    expect(tallyText({ won: 12, lost: 8 })).toBe('12 of 20 · 60%');
    expect(tallyText({ won: 1, lost: 2 })).toBe('1 of 3 · 33%');
    expect(tallyText({ won: 0, lost: 1 })).toBe('0 of 1 · 0%');
    expect(tallyText({ won: 1, lost: 0 })).toBe('1 of 1 · 100%');
  });

  it('is a dash of no games', () => {
    expect(tallyText({ won: 0, lost: 0 })).toBe('–');
  });
});

/** A verdict of bad luck at one in four, but for what `change` says. */
const verdict = (change: Partial<Verdict>): Verdict => ({
  kind: 'unlucky',
  mine: 0.25,
  weighed: false,
  figure: 0.25,
  best: 0.25,
  safe: 0,
  ...change,
});

describe('verdictText', () => {
  it('calls a guess no tile was better than bad luck, by the figure the board showed', () => {
    expect(verdictText(verdict({}))).toEqual({
      title: 'Bad luck',
      detail: 'No tile was less likely a mine than this one: 25%.',
    });
    expect(
      verdictText(verdict({ weighed: true, figure: 0.3125, best: 0.3125 })),
    ).toEqual({
      title: 'Bad luck',
      detail: 'No tile had a lower risk than this one: 31%.',
    });
  });

  it('says of the tile of the hint that it was that', () => {
    expect(
      verdictText(
        verdict({ kind: 'hint', weighed: true, figure: 0.3, best: 0.2 }),
      ),
    ).toEqual({
      title: 'Bad luck',
      detail: 'This was the tile of the hint, 25% likely a mine.',
    });
  });

  it('gives both figures where a better tile was there', () => {
    expect(
      verdictText(
        verdict({ kind: 'better', mine: 2 / 3, figure: 2 / 3, best: 1 / 3 }),
      ),
    ).toEqual({
      title: 'A safer tile was there',
      detail: 'This one was 67% likely a mine, the safest 33%.',
    });
    expect(
      verdictText(
        verdict({ kind: 'better', weighed: true, figure: 0.34375, best: 0.25 }),
      ),
    ).toEqual({
      title: 'A better tile was there',
      detail: 'This one had a risk of 34%, the lowest was 25%.',
    });
  });

  it('counts the tiles that were proven safe', () => {
    expect(
      verdictText(verdict({ kind: 'avoidable', best: 0, safe: 1 })),
    ).toEqual({
      title: 'Avoidable',
      detail: 'A tile was proven safe. This one was 25% likely a mine.',
    });
    expect(
      verdictText(verdict({ kind: 'avoidable', best: 0, safe: 3 })).detail,
    ).toBe('3 tiles were proven safe. This one was 25% likely a mine.');
  });

  it('says of a proven mine that the numbers proved it', () => {
    expect(
      verdictText(
        verdict({ kind: 'certain', mine: 1, figure: 1, best: 0, safe: 2 }),
      ),
    ).toEqual({
      title: 'Avoidable',
      detail: 'The numbers proved this tile a mine.',
    });
  });

  it('never prints a guess as nothing or as certain', () => {
    expect(verdictText(verdict({ mine: 0.004 })).detail).toBe(
      'No tile was less likely a mine than this one: under 1%.',
    );
    expect(verdictText(verdict({ mine: 0.006 })).detail).toBe(
      'No tile was less likely a mine than this one: 1%.',
    );
    expect(
      verdictText(verdict({ kind: 'better', mine: 0.996, best: 0.994 })).detail,
    ).toBe('This one was over 99% likely a mine, the safest 99%.');
  });
});
