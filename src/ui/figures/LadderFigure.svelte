<script lang="ts">
  import { START_RULES } from '../../core/types';
  import type { StartRule } from '../../core/types';
  import { numberOf, RUNGS, SERIES } from './measured';
  import type { Rung } from './measured';

  // The expert games each guessing rule wins, under both rules of the first
  // click: a bar a rule and a first click, each rule added to the ones above
  // it. A rule pointed at shows what it added: the end of its bars that the
  // rule above did not reach, and the interval of the gain.

  interface Props {
    /** What the picture in its place says, for a screen reader. */
    alt: string;
  }

  let { alt }: Props = $props();

  /** The games won, in percent, that the full width of the plot stands for. */
  const FULL = 55;
  const TICKS = [0, 10, 20, 30, 40, 50];

  let hovered = $state<number | null>(null);
  let focused = $state<number | null>(null);
  const active = $derived(hovered ?? focused);

  /** Where the rule above stopped, as a share of this rule's bar. */
  function before(at: number, rule: StartRule): number {
    const won = numberOf(RUNGS[at]!.won[rule]);
    const above = at === 0 ? 0 : numberOf(RUNGS[at - 1]!.won[rule]);
    return Math.min(above, won) / won;
  }

  const RULE_NAMES: Readonly<Record<StartRule, string>> = {
    tile: 'a safe tile',
    area: 'a safe area',
  };

  function gained(rung: Rung, rule: StartRule): string {
    const { gain, low, high } = rung.gain![rule];
    return `${gain} points (${low} to ${high}) with ${RULE_NAMES[rule]}`;
  }

  /**
   * What a rule did, in words, to go after its name: what its bars and the
   * figures beside them say to the eye.
   */
  function said(rung: Rung): string {
    const won = START_RULES.map(
      (rule) => `${rung.won[rule]}% with ${RULE_NAMES[rule]}`,
    ).join(', ');
    if (rung.gain === null) {
      return `: ${won} of expert games won. The rules start from here.`;
    }
    return (
      `: ${won}. Over the rule above it, ` +
      `${START_RULES.map((rule) => gained(rung, rule)).join(' and ')}.`
    );
  }

  const detail = $derived.by(() => {
    if (active === null) {
      return 'Point at a rule, or tap it, for what it added to the rule above it.';
    }
    const rung = RUNGS[active]!;
    if (rung.gain === null) {
      return 'The rules start from here: any tile that is not proven to be a mine.';
    }
    return `Over the rule above it: ${START_RULES.map((rule) => gained(rung, rule)).join(', and ')}. In brackets, the 95% interval.`;
  });

  function onclick(event: MouseEvent): void {
    // Not every browser gives a clicked button the focus, and a tap has no
    // other way to keep a rule picked.
    const rung = event.currentTarget as HTMLElement;
    if (document.activeElement !== rung) rung.focus({ preventScroll: true });
  }
</script>

{#snippet bar(rung: Rung, at: number, rule: StartRule)}
  <span class="track" aria-hidden="true">
    <span
      class={['bar', rule, { whole: rung.gain === null }]}
      style:--won={numberOf(rung.won[rule]) / FULL}
      style:--before={before(at, rule)}
    ></span>
    <span class="value">
      <strong>{rung.won[rule]}%</strong>
      {#if rung.gain !== null}
        <span class="fig-muted">
          {rung.gain[rule].gain}<span class="interval">
            {' '}({rung.gain[rule].low} to {rung.gain[rule].high})
          </span>
        </span>
      {/if}
    </span>
  </span>
{/snippet}

<figure class="ladder" aria-label={alt}>
  <p class="fig-title">
    Expert games won (16×30 with 99 mines), each rule added to the ones above it
  </p>
  <ul class="legend fig-muted">
    {#each START_RULES as rule (rule)}
      <li><span class={['key', rule]}></span>{SERIES[rule]}</li>
    {/each}
    <li class="last">with the gain over the rule above</li>
  </ul>
  <ol class={['rungs', { pointing: active !== null }]}>
    {#each RUNGS as rung, at (rung.name)}
      <li>
        <button
          type="button"
          class={['rung', { lit: active === at }]}
          onpointerenter={() => {
            hovered = at;
          }}
          onpointerleave={() => {
            hovered = null;
          }}
          onfocus={() => {
            focused = at;
          }}
          onblur={() => {
            focused = null;
          }}
          {onclick}
        >
          <!-- Its name to a screen reader is its name and its figures in
               words; the bars are for the eye. -->
          <span class="name">
            {rung.name}<span class="unseen">{said(rung)}</span>
          </span>
          {#each START_RULES as rule (rule)}
            {@render bar(rung, at, rule)}
          {/each}
        </button>
      </li>
    {/each}
  </ol>
  <div class="axis fig-muted" aria-hidden="true">
    {#each TICKS as tick (tick)}
      <span style:--at={tick / FULL}>{tick}%</span>
    {/each}
  </div>
  <p class="fig-muted detail">{detail}</p>
</figure>

<style>
  /* `--room` is what a bar leaves for the figures written after it. */
  .ladder {
    --room: 6.25rem;
    margin: 0;
  }

  /* Where there is room for it, the interval of a gain is written after
     the gain; on a narrow page it is in the line below the chart only. */
  @container (min-width: 600px) {
    .ladder {
      --room: 12rem;
    }
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 0.2rem 1.5rem;
    margin: 0 0 0.75rem;
    padding: 0;
    list-style: none;
  }

  .legend li {
    display: flex;
    gap: 0.4rem;
    align-items: center;
    margin: 0;
  }

  .legend .last {
    margin-left: auto;
  }

  .key {
    flex: none;
    width: 10px;
    height: 10px;
    border-radius: 2px;
  }

  .key.tile,
  .bar.tile {
    --series: var(--series-tile);
  }

  .key.area,
  .bar.area {
    --series: var(--series-area);
  }

  .key {
    background-color: var(--series);
  }

  .rungs {
    display: grid;
    gap: 0.3rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .rungs li {
    margin: 0;
  }

  /* A rule is a button, so that the keyboard and a tap can point at it. */
  .rung {
    position: relative;
    display: grid;
    gap: 3px;
    width: calc(100% + 1rem);
    margin: 0 -0.5rem;
    padding: 0.35rem 0.5rem 0.45rem;
    border: 0;
    border-radius: 8px;
    background: none;
    color: inherit;
    text-align: left;
    cursor: default;
  }

  .rung.lit {
    background-color: var(--sunken);
  }

  /* Read out, not shown. */
  .unseen {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .rung:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .name {
    margin-bottom: 0.25rem;
    font-size: 0.8125rem;
  }

  .track {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    min-width: 0;
  }

  .bar {
    flex: none;
    width: calc((100% - var(--room)) * var(--won));
    height: 12px;
    border-radius: 0 4px 4px 0;
    background-color: var(--series);
  }

  /* With a rule pointed at, the others step back, and its own bars are
     split where the rule above stopped: what is past the gap is its gain. */
  .rungs.pointing .rung:not(.lit) .bar {
    opacity: 0.4;
  }

  .rung.lit .bar:not(.whole) {
    --split: calc(var(--before) * 100%);
    background: linear-gradient(
      to right,
      color-mix(in oklab, var(--series) 45%, var(--sunken)) 0
        calc(var(--split) - 1px),
      var(--sunken) calc(var(--split) - 1px) calc(var(--split) + 1px),
      var(--series) calc(var(--split) + 1px)
    );
  }

  .value {
    font-size: 0.78125rem;
    white-space: nowrap;
  }

  .interval {
    display: none;
  }

  @container (min-width: 600px) {
    .rung.lit .interval {
      display: inline;
    }
  }

  .axis {
    position: relative;
    height: 1.4em;
    margin-top: 0.35rem;
    font-size: 0.6875rem;
  }

  .axis span {
    position: absolute;
    left: calc((100% - var(--room)) * var(--at));
    translate: -50% 0;
  }

  .axis span:first-child {
    translate: 0 0;
  }

  /* Room for its longest line, so that nothing below moves. */
  .detail {
    min-height: 2.8em;
    margin: 0.5rem 0 0;
  }

  @container (max-width: 599px) {
    .detail {
      min-height: 5.6em;
    }
  }

  /* In a contrast theme of the device (`app.css`) a gradient is dropped,
     and the bar with it: the split is a gap in a bar of one colour. */
  @media (forced-colors: active) {
    .rung.lit .bar:not(.whole) {
      forced-color-adjust: none;
      background: linear-gradient(
        to right,
        var(--series) 0 calc(var(--split) - 2px),
        Canvas calc(var(--split) - 2px) calc(var(--split) + 2px),
        var(--series) calc(var(--split) + 2px)
      );
    }

    .rung.lit {
      outline: 1px solid CanvasText;
      outline-offset: -1px;
    }
  }
</style>
