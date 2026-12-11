<script lang="ts">
  import { SAFETY_STEP } from '../../app/safety';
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
  // Under the one with the risk is the slider the game has for its weights:
  // the figures and the hint follow it, as they do in the game.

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

  /** How much being safe counts, in percent: what the slider sets. */
  let safety = $state(HINT_SAFETY);

  const scores = $derived(weighed ? scoresOf(at, safety) : null);
  const risks = $derived(scores?.risks ?? chances.risks);
  const hints = $derived(scores?.hints ?? chances.hints);
  const hint = $derived(hints[0]!);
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

  /** A weight as the factor it is: 90 is `0.9`, 87.5 is `0.875`. */
  const factor = (weight: number): string => String(weight / 100);

  const caption = $derived.by(() => {
    const tile = pointed.tile;
    if (tile === null) {
      const which =
        scores === null ? 'the least likely mine' : 'the lowest risk';
      return hints.length === 1
        ? `The hint (yellow) is ${name(hint)}, ${which}.`
        : `The hint (yellow) is ${name(hint)}, one of ${hints.length} tiles with ${which}.`;
    }
    const mine = percent(chances.risks[tile]!);
    if (scores === null) {
      return `${capital(name(tile))}: a mine in ${mine}% of the layouts.`;
    }
    return (
      `${capital(name(tile))}: risk ${percent(scores.risks[tile]!)} = ` +
      `${factor(safety)} × ${mine} (a mine) + ` +
      `${factor(100 - safety)} × ${percent(scores.nothing[tile]!)} (a mine, or no tile proven safe).`
    );
  });

  const valueOf = (event: Event): number =>
    Number((event.currentTarget as HTMLInputElement).value);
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
  {#if weighed}
    <!-- As the game has it in its settings: from safety alone on the left
         to progress alone on the right, so its value is the share of
         progress. -->
    <div class="weights">
      <label for="figureSafety">Safety {safety}%</label>
      <label for="figureSafety">Progress {100 - safety}%</label>
    </div>
    <input
      id="figureSafety"
      class="range marked"
      type="range"
      min="0"
      max="100"
      step={SAFETY_STEP}
      value={100 - safety}
      style:--mark={(100 - HINT_SAFETY) / 100}
      aria-valuetext="Safety {safety}%, progress {100 - safety}%"
      title="The weights of the risk, as the slider in the game's settings sets them. The notch is {HINT_SAFETY}% safety, where it starts."
      oninput={(event) => {
        safety = 100 - valueOf(event);
      }}
    />
  {/if}
  <figcaption class="fig-muted">{caption}</figcaption>
</figure>

<style>
  .view {
    margin: 0;
  }

  .weights {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0 0.5rem;
    margin-top: 0.6rem;
    font-weight: 600;
    white-space: nowrap;
  }

  /* Room for the longest caption, so that the text below does not move as
     tiles are pointed at. */
  figcaption {
    min-height: 4.2em;
    margin-top: 0.5rem;
  }
</style>
