// Puts the figures the app draws itself into the text on the solver. The
// text is HTML made from `docs/heuristics.md` when the app is built, with
// an empty `.figure` where such a picture stands (`build/markdown.ts`); each
// is filled here with its component.
//
// The figures count with the solver itself, so this file and all it
// imports are fetched with the text, never with the game. They are also
// drawn a figure at a time, so that the text shows before they are counted:
// drawn all at once they held it back long enough to be seen.

import { mount, unmount } from 'svelte';
import EndgameFigure from './EndgameFigure.svelte';
import FirstClickFigure from './FirstClickFigure.svelte';
import HintFlowFigure from './HintFlowFigure.svelte';
import LadderFigure from './LadderFigure.svelte';
import type { FigureName } from './names';
import OpeningFigure from './OpeningFigure.svelte';
import ViewFigure from './ViewFigure.svelte';
import WeightsFigure from './WeightsFigure.svelte';

function draw(
  name: FigureName,
  target: HTMLElement,
  alt: string,
): Record<string, unknown> {
  switch (name) {
    case 'ladder':
      return mount(LadderFigure, { target, props: { alt } });
    case 'weights':
      return mount(WeightsFigure, { target, props: { alt } });
    case 'hint-flow':
      return mount(HintFlowFigure, { target, props: { alt } });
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
 *
 * The first is drawn at once, since it stands at the top of the text, and
 * the others one after another with the browser let in between. `done` is
 * called when the last is drawn: the text has its full height from then.
 */
export function drawFigures(text: HTMLElement, done: () => void): () => void {
  const targets = [...text.querySelectorAll<HTMLElement>('[data-figure]')];
  const drawn: Record<string, unknown>[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const next = (): void => {
    const target = targets[drawn.length];
    if (target === undefined) {
      done();
      return;
    }
    drawn.push(
      draw(
        target.dataset.figure as FigureName,
        target,
        target.dataset.alt ?? '',
      ),
    );
    timer = setTimeout(next);
  };
  next();
  return () => {
    clearTimeout(timer);
    for (const figure of drawn) void unmount(figure);
  };
}
