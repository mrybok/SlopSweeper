<script lang="ts">
  import { HINT_SAFETY } from '../../core/policy/risk';
  import { START_RULES } from '../../core/types';
  import type { StartRule } from '../../core/types';
  import { BOARDS, numberOf, SERIES, WEIGHT_RUNS } from './measured';
  import type { WeightRun } from './measured';

  // What the trade gains at each weight of safety, under both rules of the
  // first click: a chart a rule, a point with its interval a run. A weight
  // pointed at is marked in both charts, and each says its figures; with
  // none pointed at, the weight the hint plays at.

  interface Props {
    /** What the picture in its place says, for a screen reader. */
    alt: string;
  }

  let { alt }: Props = $props();

  // The plot runs from 45% to 100% of the weight on safety, and from two
  // points lost to one gained.
  const FROM = 45;
  const LOWEST = -2;
  const HIGHEST = 1;
  const across = (safety: number): number =>
    ((safety - FROM) / (100 - FROM)) * 100;
  const down = (points: number): number =>
    ((HIGHEST - points) / (HIGHEST - LOWEST)) * 100;

  const LINES = [1, 0.5, 0, -0.5, -1, -1.5, -2];
  const label = (points: number): string =>
    points === 0
      ? '0'
      : `${points > 0 ? '+' : '−'}${Math.abs(points).toFixed(1)}`;

  /** The weights that were played, ascending. */
  const stops = [...new Set(WEIGHT_RUNS.map((run) => run.safety))];
  stops.sort((one, other) => one - other);
  const runsAt = (safety: number): WeightRun[] =>
    WEIGHT_RUNS.filter((run) => run.safety === safety);

  /** A weight played twice has its two points side by side, in pixels. */
  function aside(run: WeightRun): number {
    if (runsAt(run.safety).length === 1) return 0;
    return run.boards === 'first' ? -7 : 7;
  }

  let hovered = $state<number | null>(null);
  let focused = $state<number | null>(null);
  /** The weight whose figures are said. */
  const at = $derived(hovered ?? focused ?? HINT_SAFETY);

  const RULE_NAMES: Readonly<Record<StartRule, string>> = {
    tile: 'a safe tile',
    area: 'a safe area',
  };

  function figures(run: WeightRun, rule: StartRule): string {
    const { gain, low, high, guesses } = run.gain[rule];
    return `${gain} points (${low} to ${high}) on ${BOARDS[run.boards]}, ${guesses} guesses a game`;
  }

  function said(safety: number, rule: StartRule): string {
    const runs = runsAt(safety)
      .map((run) => figures(run, rule))
      .join('; ');
    return `${safety}% safety with ${RULE_NAMES[rule]}: ${runs}`;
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

<figure class="weights" aria-label={alt}>
  <p class="fig-title">
    Games won against the player that never leaves the least likely mine
  </p>
  <p class="fig-muted sub">
    Difference in percentage points on the same expert boards, with its 95%
    interval. Point at a weight, or tap it, for its figures.
  </p>
  <ul class="legend fig-muted">
    <li><span class="dot first"></span>{BOARDS.first}</li>
    <li><span class="dot others"></span>{BOARDS.others}</li>
    <li><span class="other"></span>the player compared against</li>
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
            ({runsAt(at)[0]!.parts}{at === HINT_SAFETY
              ? ', the weight the hint plays at'
              : ''})
          </span>
        </p>
        {#each runsAt(at) as run (run.boards)}
          <p>
            <span class={['dot', run.boards]}></span>
            <strong>{run.gain[rule].gain}</strong>
            ({run.gain[rule].low} to {run.gain[rule].high})
            <span class="fig-muted">
              · {run.gain[rule].guesses} guesses a game
            </span>
          </p>
        {/each}
      </div>
      <div class="frame">
        <div class="scale fig-muted" aria-hidden="true">
          {#each LINES.filter((line) => Number.isInteger(line)) as line (line)}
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
          {#each stops as safety (safety)}
            <button
              type="button"
              class={['stop', { lit: safety === at }]}
              style:left="{across(safety)}%"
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
          {#each WEIGHT_RUNS as run (`${run.safety} ${run.boards}`)}
            {@const gain = run.gain[rule]}
            <span
              class="whisker"
              style:left="calc({across(run.safety)}% + {aside(run)}px)"
              style:top="{down(numberOf(gain.high))}%"
              style:height="{down(numberOf(gain.low)) -
                down(numberOf(gain.high))}%"
            ></span>
            <span
              class={['dot', 'point', run.boards]}
              style:left="calc({across(run.safety)}% + {aside(run)}px)"
              style:top="{down(numberOf(gain.gain))}%"
            ></span>
          {/each}
          <span class="other end" style:top="{down(0)}%"></span>
        </div>
        <div class="ticks fig-muted" aria-hidden="true">
          {#each [...stops, 100] as safety (safety)}
            <span
              class={{ minor: safety % 10 !== 0, lit: safety === at }}
              style:left="{across(safety)}%"
            >
              {safety}%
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

  /* Room for a weight that was played twice, so that the chart below does
     not move as weights are pointed at. */
  .readout {
    min-height: 4.2em;
    margin-top: 0.3rem;
  }

  .readout p {
    display: flex;
    flex-wrap: wrap;
    gap: 0 0.4rem;
    align-items: center;
    margin: 0;
  }

  /* A run on the first boards is a disc, one on the others a diamond: the
     same in the legend, in what is said of a weight and in the plot. */
  .dot {
    flex: none;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background-color: var(--series, var(--muted));
  }

  .dot.others {
    width: 8px;
    height: 8px;
    margin: 0 1px;
    border-radius: 1px;
    rotate: 45deg;
  }

  .frame {
    display: grid;
    grid-template-columns: 2.1rem minmax(0, 1fr);
    margin-top: 0.7rem;
    /* The plot ends a little before the card does, for the last point. */
    padding-right: 0.5rem;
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
    height: 200px;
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

  /* A weight is a button as tall as the plot, so that the keyboard and a
     tap can point at it; the points lie over it and let the pointer by. */
  .stop {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 9%;
    min-width: 22px;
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

  .plot .point {
    margin: 0;
    translate: -50% -50%;
    box-shadow: 0 0 0 2px var(--surface);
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

  /* It stands at the end of the line of no difference, with all the
     weight on safety. */
  .other.end {
    left: 100%;
    translate: -50% -50%;
  }

  .ticks {
    position: relative;
    grid-column: 2;
    height: 1.5em;
    margin-top: 0.3rem;
    font-size: 0.6875rem;
  }

  .ticks span {
    position: absolute;
    translate: -50% 0;
  }

  .ticks .lit {
    color: var(--text);
    font-weight: 700;
  }

  .ticks span:last-child {
    translate: -80% 0;
  }

  /* On a narrow page the weights between the tens have no room for a
     label of their own, and what is said of a weight takes more lines. */
  @container (max-width: 460px) {
    .ticks .minor {
      display: none;
    }

    .readout {
      min-height: 7em;
    }
  }
</style>
