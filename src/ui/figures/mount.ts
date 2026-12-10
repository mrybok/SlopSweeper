// Puts the figures the app draws itself into the text on the solver. The
// text is HTML made from `docs/heuristics.md` when the app is built, with
// an empty `.figure` where such a picture stands (`build/markdown.ts`); each
// is filled here with its component.
//
// The figures count with the solver itself, so this file and all it
// imports are fetched with the text, never with the game.

import { mount, unmount } from 'svelte';
import EndgameFigure from './EndgameFigure.svelte';
import FirstClickFigure from './FirstClickFigure.svelte';
import type { FigureName } from './names';
import OpeningFigure from './OpeningFigure.svelte';
import ViewFigure from './ViewFigure.svelte';

function draw(
  name: FigureName,
  target: HTMLElement,
  alt: string,
): Record<string, unknown> {
  switch (name) {
    case 'first-click':
      return mount(FirstClickFigure, { target, props: { alt } });
    case 'lookahead':
      return mount(OpeningFigure, { target, props: { alt, kind: name } });
    case 'trade':
      return mount(OpeningFigure, { target, props: { alt, kind: name } });
    case 'endgame':
      return mount(EndgameFigure, { target, props: { alt } });
    case 'app-chances':
      return mount(ViewFigure, { target, props: { alt, level: 'chances' } });
    case 'app-scores':
      return mount(ViewFigure, { target, props: { alt, level: 'scores' } });
  }
}

/**
 * Draws every figure within `text`, and gives back what takes them away
 * again. A figure is named by its element's `data-figure`, and told what
 * the picture in its place says by `data-alt`.
 */
export function drawFigures(text: HTMLElement): () => void {
  const drawn = [...text.querySelectorAll<HTMLElement>('[data-figure]')].map(
    (target) =>
      draw(
        target.dataset.figure as FigureName,
        target,
        target.dataset.alt ?? '',
      ),
  );
  return () => {
    for (const figure of drawn) void unmount(figure);
  };
}
