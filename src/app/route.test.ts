import { describe, expect, it } from 'vitest';
import { GAME_HASH, HEURISTICS_HASH, routeOf, withSectionLinks } from './route';

describe('routeOf', () => {
  it('is the game with nothing after the address, or something unknown', () => {
    for (const hash of [
      '',
      GAME_HASH,
      '#settings',
      '#heuristic',
      '#-sources',
    ]) {
      expect(routeOf(hash)).toEqual({ page: 'game' });
    }
  });

  it('is the text on how the solver guesses', () => {
    expect(routeOf(HEURISTICS_HASH)).toEqual({
      page: 'heuristics',
      section: null,
    });
    expect(routeOf(`${HEURISTICS_HASH}/`)).toEqual({
      page: 'heuristics',
      section: null,
    });
  });

  it('names the section asked for', () => {
    expect(routeOf('#heuristics/-one-move-ahead')).toEqual({
      page: 'heuristics',
      section: '-one-move-ahead',
    });
    expect(routeOf('#heuristics/%F0%9F%8E%AF-a')).toEqual({
      page: 'heuristics',
      section: '🎯-a',
    });
    expect(routeOf('#heuristics/100%')).toEqual({
      page: 'heuristics',
      section: '100%',
    });
  });
});

describe('withSectionLinks', () => {
  it('turns the links to headings into addresses the app reads back', () => {
    const html = withSectionLinks(
      '<a href="#-sources">Sources</a> <a href="https://example.org/#x">x</a>',
    );
    expect(html).toBe(
      '<a href="#heuristics/-sources">Sources</a>' +
        ' <a href="https://example.org/#x">x</a>',
    );
    const href = /href="([^"]+)"/.exec(html)![1]!;
    expect(routeOf(href)).toEqual({ page: 'heuristics', section: '-sources' });
  });
});
