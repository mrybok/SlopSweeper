<script lang="ts">
  import { HINT_SAFETY } from '../../core/policy/risk';
  import { START_RULES } from '../../core/types';
  import type { StartRule } from '../../core/types';
  import {
    HIGHEST,
    LOWEST,
    numberOf,
    SERIES,
    WEIGHT_BOARDS,
    WEIGHT_RUNS,
  } from './measured';
  import type { WeightRun } from './measured';

  // What the trade gains at each weight of safety, under both rules of the
  // first click: a chart a rule, a point with its interval a weight. A weight
  // pointed at is marked in both charts, and each says its figures; with
  // none pointed at, the weight the hint plays at.

  interface Props {
    /** What the picture in its place says, for a screen reader. */
    alt: string;
  }

  let { alt }: Props = $props();

  // The weights are the ones that were played, side by side: each has a
  // slot of the same width, whatever lies between it and the next. Parts of
  // safety to one of progress do not step evenly in percent (eight to one is
  // 88.9, nine to one 90, nineteen to one 95), and an axis to scale would
  // crowd the weights that matter into its last tenth. The last slot is the
  // player every weight is measured from, with all the weight on safety.
  const SLOTS = WEIGHT_RUNS.length + 1;
  const across = (slot: number): number => ((slot + 0.5) / SLOTS) * 100;
  const down = (points: number): number =>
    ((HIGHEST - points) / (HIGHEST - LOWEST)) * 100;

  const LINES = [0.5, 0, -0.5, -1];
  const label = (points: number): string =>
    points === 0
      ? '0'
      : `${points > 0 ? '+' : '−'}${Math.abs(points).toFixed(1)}`;

  /** The weights that were played, ascending. */
  const stops = WEIGHT_RUNS.map((run) => run.safety);
  const runAt = (safety: number): WeightRun =>
    WEIGHT_RUNS.find((run) => run.safety === safety)!;

  /** What the axis calls each slot: in full, and where there is no room. */
  const ticks = [...stops, 100].map((safety) => ({
    safety,
    full: `${safety}%`,
    short: `${Math.round(safety)}`,
  }));

  let hovered = $state<number | null>(null);
  let focused = $state<number | null>(null);
  /** The weight whose figures are said. */
  const at = $derived(hovered ?? focused ?? HINT_SAFETY);
  const shown = $derived(runAt(at));

  const RULE_NAMES: Readonly<Record<StartRule, string>> = {
    tile: 'a safe tile',
    area: 'a safe area',
  };

  function said(safety: number, rule: StartRule): string {
    const run = runAt(safety);
    const { gain, low, high, guesses } = run.gain[rule];
    return (
      `${safety}% safety (${run.parts}) with ${RULE_NAMES[rule]}: ` +
      `${gain} points (${low} to ${high}), ${guesses} guesses a game`
    );
  }

  function onkeydown(event: KeyboardEvent): void {
    const step =
      event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0 || event.ctrlKey || event.altKey || event.metaKey) return;
    const plot = event.currentTarget as HTMLElement;
    const next = stops[stops.indexOf(at) + step];
    if (next === undefined) return;
    event.preventDefault();
    plot
      .querySelector<HTMLElement>(`[data-safety="${next}"]`)
      ?.focus({ preventScroll: true });
  }

  function onclick(event: MouseEvent): void {
    // Not every browser gives a clicked button the focus, and a tap has no
    // other way to keep a weight picked.
    const stop = event.currentTarget as HTMLElement;
    if (document.activeElement !== stop) stop.focus({ preventScroll: true });
  }
</script>

<figure class="weights" aria-label={alt} style:--slots={SLOTS}>
  <p class="fig-title">
    Games won against the player that never leaves the least likely mine
  </p>
  <p class="fig-muted sub">
    Difference in percentage points on the same {WEIGHT_BOARDS} expert boards, with
    its 95% interval. The weights are side by side, not to scale. Point at one, or
    tap it, for its figures.
  </p>
  <ul class="legend fig-muted">
    <li><span class="dot"></span>a weight of safety</li>
    <li>
      <span class="other"></span>the player compared against: safety alone
    </li>
  </ul>

  {#each START_RULES as rule (rule)}
    <section class={['chart', rule]}>
      <p class="series">
        <span class="key"></span><strong>{SERIES[rule]}</strong>
      </p>
      <div class="readout">
        <p>
          <strong>{at}% safety</strong>
          <span class="fig-muted">
            ({shown.parts}{at === HINT_SAFETY
              ? ', the weight the hint plays at'
              : ''})
          </span>
        </p>
        <p>
          <span class="dot"></span>
          <strong>{shown.gain[rule].gain}</strong>
          ({shown.gain[rule].low} to {shown.gain[rule].high})
          <span class="fig-muted">
            · {shown.gain[rule].guesses} guesses a game
          </span>
        </p>
      </div>
      <div class="frame">
        <div class="scale fig-muted" aria-hidden="true">
          {#each LINES as line (line)}
            <span style:top="{down(line)}%">{label(line)}</span>
          {/each}
        </div>
        <!-- The keys are those of its weights, which are buttons: the
             arrows move along them. -->
        <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
        <div
          class="plot"
          role="group"
          aria-label="The gain by the weight of safety, with {RULE_NAMES[rule]}"
          {onkeydown}
        >
          {#each LINES as line (line)}
            <span
              class={['line', { zero: line === 0 }]}
              style:top="{down(line)}%"
            ></span>
          {/each}
          {#each stops as safety, slot (safety)}
            <button
              type="button"
              class={['stop', { lit: safety === at }]}
              style:left="{across(slot)}%"
              data-safety={safety}
              tabindex={safety === at ? 0 : -1}
              aria-label={said(safety, rule)}
              onpointerenter={() => {
                hovered = safety;
              }}
              onpointerleave={() => {
                hovered = null;
              }}
              onfocus={() => {
                focused = safety;
              }}
              onblur={() => {
                focused = null;
              }}
              {onclick}
            ></button>
          {/each}
          {#each WEIGHT_RUNS as run, slot (run.safety)}
            {@const gain = run.gain[rule]}
            <span
              class="whisker"
              style:left="{across(slot)}%"
              style:top="{down(numberOf(gain.high))}%"
              style:height="{down(numberOf(gain.low)) -
                down(numberOf(gain.high))}%"
            ></span>
            <span
              class="dot point"
              style:left="{across(slot)}%"
              style:top="{down(numberOf(gain.gain))}%"
            ></span>
          {/each}
          <span
            class="other end"
            style:left="{across(SLOTS - 1)}%"
            style:top="{down(0)}%"
          ></span>
        </div>
        <div class="ticks fig-muted" aria-hidden="true">
          {#each ticks as tick, slot (tick.safety)}
            <span
              class={{ lit: tick.safety === at }}
              style:left="{across(slot)}%"
            >
              <span class="full">{tick.full}</span><span class="short">
                {tick.short}
              </span>
            </span>
          {/each}
        </div>
      </div>
    </section>
  {/each}
</figure>

<style>
  .weights {
    margin: 0;
  }

  .sub {
    margin: -0.5rem 0 0.6rem;
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 0.2rem 1.5rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .legend li {
    display: flex;
    gap: 0.45rem;
    align-items: center;
    margin: 0;
  }

  .chart {
    margin-top: 1.1rem;
  }

  .chart.tile {
    --series: var(--series-tile);
  }

  .chart.area {
    --series: var(--series-area);
  }

  .series {
    display: flex;
    gap: 0.4rem;
    align-items: center;
    margin: 0;
  }

  .key {
    flex: none;
    width: 10px;
    height: 10px;
    border-radius: 2px;
    background-color: var(--series);
  }

  /* Room for its two lines, so that the chart below does not move as
     weights are pointed at. */
  .readout {
    min-height: 2.8em;
    margin-top: 0.3rem;
  }

  .readout p {
    display: flex;
    flex-wrap: wrap;
    gap: 0 0.4rem;
    align-items: center;
    margin: 0;
  }

  /* A weight is a disc: the same in the legend, in what is said of a
     weight and in the plot. */
  .dot {
    flex: none;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background-color: var(--series, var(--muted));
  }

  .frame {
    display: grid;
    grid-template-columns: 2.1rem minmax(0, 1fr);
    margin-top: 0.7rem;
  }

  .scale {
    position: relative;
    font-size: 0.6875rem;
  }

  .scale span {
    position: absolute;
    right: 0.5rem;
    translate: 0 -50%;
  }

  .plot {
    position: relative;
    height: 240px;
  }

  .line {
    position: absolute;
    right: 0;
    left: 0;
    border-top: 1px solid var(--line);
    opacity: 0.6;
  }

  .line.zero {
    border-top-color: var(--line-strong);
    opacity: 1;
  }

  /* A weight is a button as tall as the plot and as wide as its slot, so
     that the keyboard and a tap can point at it; the points lie over it and
     let the pointer by. */
  .stop {
    position: absolute;
    top: 0;
    bottom: 0;
    width: calc(100% / var(--slots));
    padding: 0;
    translate: -50% 0;
    border: 0;
    border-radius: 6px;
    background: none;
    cursor: default;
  }

  .stop.lit {
    background-color: color-mix(in oklab, var(--text) 8%, transparent);
  }

  .stop:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .whisker,
  .point,
  .other.end {
    position: absolute;
    pointer-events: none;
  }

  .whisker {
    width: 2px;
    translate: -50% 0;
    border-radius: 1px;
    background-color: var(--series);
  }

  /* Smaller than in the legend: on a million boards an interval is not
     much longer than a disc is wide, and it has to show past it. */
  .plot .point {
    width: 8px;
    height: 8px;
    margin: 0;
    translate: -50% -50%;
    box-shadow: 0 0 0 1px var(--surface);
  }

  /* Where every weight is measured from: the player that never trades. */
  .other {
    flex: none;
    width: 10px;
    height: 10px;
    border: 2px solid var(--muted);
    border-radius: 50%;
    background-color: var(--surface);
  }

  /* It stands in the last slot, on the line of no difference: all the
     weight on safety. */
  .other.end {
    translate: -50% -50%;
  }

  .ticks {
    position: relative;
    grid-column: 2;
    height: 1.5em;
    margin-top: 0.3rem;
    font-size: 0.6875rem;
  }

  .ticks > span {
    position: absolute;
    translate: -50% 0;
    white-space: nowrap;
  }

  .ticks .lit {
    color: var(--text);
    font-weight: 700;
  }

  .ticks .short {
    display: none;
  }

  /* On a narrow page a slot has no room for a decimal and a sign, so a
     weight is named by its whole percent, and what is said of it takes
     more lines. */
  @container (max-width: 560px) {
    .ticks .full {
      display: none;
    }

    .ticks .short {
      display: inline;
    }

    .readout {
      min-height: 5.6em;
    }
  }

  /* In a contrast theme of the device (`app.css`) the ground of the weight
     pointed at is not there to mark it: a line round its slot is. */
  @media (forced-colors: active) {
    .stop.lit {
      border: 1px solid CanvasText;
    }
  }
</style>
