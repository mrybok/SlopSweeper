// The two views of one position (solver help on Chances, and on Scores) are
// two figures in two cells of a table. A tile pointed at in one is marked
// in the other as well, which is what they share here.

export const pointed = $state<{ tile: number | null }>({ tile: null });
