// The pictures of the text on the solver that the app draws itself: the
// boards from the game's own tiles and with the solver's own counts, the
// charts from what the simulator measured. Each is named as its picture is:
// `docs/heuristics/trade-light.svg` is the figure `trade`.
//
// This file is apart from the figures and imports nothing: `vite.config.ts`
// reads it to tell the markdown plugin which pictures to leave to the app.

export const FIGURE_NAMES = [
  'ladder',
  'first-click',
  'lookahead',
  'endgame',
  'trade',
  'app-chances',
  'app-scores',
  'weights',
  'hint-flow',
] as const;

export type FigureName = (typeof FIGURE_NAMES)[number];
