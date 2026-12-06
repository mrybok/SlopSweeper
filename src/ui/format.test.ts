import { describe, expect, it } from 'vitest';
import { solve } from '../core/solver';
import { parseView } from '../core/solver/testing/ascii';
import { formatPercent, residualText, riskStyle } from './format';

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
