import type { BoardConfig } from './types';

export type PresetId = 'easy' | 'normal' | 'difficult';

/**
 * The game's preset boards, under the names its settings use. `difficult`
 * is given in landscape; the app turns it to fit a tall screen.
 */
export const PRESETS: Readonly<Record<PresetId, BoardConfig>> = {
  easy: { rows: 9, cols: 9, mines: 10 },
  normal: { rows: 16, cols: 16, mines: 40 },
  difficult: { rows: 16, cols: 30, mines: 99 },
};
