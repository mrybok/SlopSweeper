<script lang="ts">
  import { HINT_SAFETY } from '../../core/policy/risk';
  import FigureBoard from './FigureBoard.svelte';
  import { pointed } from './pointed.svelte';
  import {
    chancesOf,
    letterOf,
    percent,
    scoresOf,
    TRADE,
    whereIs,
  } from './positions';

  // The position of the trade as the game shows it at one of its two levels
  // of solver help with figures. The two stand side by side: a tile pointed
  // at in one is ringed in both, and each says how its figure comes about.

  interface Props {
    /** What the picture in its place says, for a screen reader. */
    alt: string;
    /** `chances`: the chance of a mine. `scores`: the risk. */
    level: 'chances' | 'scores';
  }

  let { alt, level }: Props = $props();

  // A figure is drawn once and is of one level for good.
  // svelte-ignore state_referenced_locally
  const weighed = level === 'scores';
  const at = TRADE;
  const chances = chancesOf(at);
  const scores = scoresOf(at);
  const { risks, hints } = weighed ? scores : chances;
  const hint = hints[0]!;
  const marks = Object.fromEntries(
    Object.entries(at.named).map(([letter, tile]) => [tile, letter]),
  );

  function name(tile: number): string {
    const letter = letterOf(at, tile);
    return letter === null
      ? `the tile in ${whereIs(at.view, tile)}`
      : `tile ${letter}`;
  }

  const capital = (text: string): string =>
    text.charAt(0).toUpperCase() + text.slice(1);

  const weight = HINT_SAFETY / 100;
  const tenths = (share: number): string => share.toFixed(1);

  const caption = $derived.by(() => {
    const tile = pointed.tile;
    if (tile === null) {
      return weighed
        ? `The hint (yellow) is ${name(hint)}, the lowest risk.`
        : `The hint (yellow) is ${name(hint)}, the least likely mine.`;
    }
    const mine = percent(chances.risks[tile]!);
    if (!weighed) {
      return `${capital(name(tile))}: a mine in ${mine}% of the layouts.`;
    }
    return (
      `${capital(name(tile))}: risk ${percent(scores.risks[tile]!)} = ` +
      `${tenths(weight)} × ${mine} (a mine) + ` +
      `${tenths(1 - weight)} × ${percent(scores.nothing[tile]!)} (a mine, or no tile proven safe).`
    );
  });
</script>

<figure class="view" aria-label={alt}>
  <FigureBoard
    label={weighed ? 'The position with Scores' : 'The position with Chances'}
    view={at.view}
    {risks}
    {weighed}
    {hint}
    {marks}
    ringed={pointed.tile}
    size={38}
    start={hint}
    onactive={(tile) => {
      pointed.tile = tile;
    }}
  />
  <figcaption class="fig-muted">{caption}</figcaption>
</figure>

<style>
  .view {
    margin: 0;
  }

  /* Room for the longest caption, so that the text below does not move as
     tiles are pointed at. */
  figcaption {
    min-height: 4.2em;
    margin-top: 0.5rem;
  }
</style>
