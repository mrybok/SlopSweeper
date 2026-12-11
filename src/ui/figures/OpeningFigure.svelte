<script lang="ts">
  import { HINT_SAFETY } from '../../core/policy/risk';
  import FigureBoard from './FigureBoard.svelte';
  import OutcomeBar from './OutcomeBar.svelte';
  import {
    chancesOf,
    leastLikely,
    letterOf,
    LOOKAHEAD,
    openingOf,
    percent,
    scoreOf,
    scoresOf,
    TRADE,
    whereIs,
  } from './positions';
  import type { Opening, Outcome } from './positions';

  // A position with two tiles the text tells apart, and what opening each
  // leads to over all the layouts that fit. Any other closed tile can be
  // pointed at for the same count, and a part of a bar for the board it
  // leads to: the solver's own answer for that board.

  interface Props {
    /** What the picture in its place says, for a screen reader. */
    alt: string;
    /**
     * `lookahead`: two equally likely mines, told apart by progress.
     * `trade`: a tile a little likelier a mine that scores higher.
     */
    kind: 'lookahead' | 'trade';
  }

  let { alt, kind }: Props = $props();

  // A figure is drawn once and is of one kind for good.
  // svelte-ignore state_referenced_locally
  const scored = kind === 'trade';
  const at = scored ? TRADE : LOOKAHEAD;
  const told = Object.values(at.named);
  const least = new Set(leastLikely(at));
  /** The tiles the rule the figure is about would take. */
  const taken = new Set((scored ? scoresOf(at) : chancesOf(at)).hints);
  const marks = Object.fromEntries(
    Object.entries(at.named).map(([letter, tile]) => [tile, letter]),
  );

  const openings = new Map<number, Opening>();
  function opening(tile: number): Opening {
    let found = openings.get(tile);
    if (found === undefined) {
      found = openingOf(at, tile);
      openings.set(tile, found);
    }
    return found;
  }

  /** The closed tile pointed at on the board. */
  let active = $state<number | null>(null);
  /**
   * A tile the text does not name, counted beside the ones it does: the
   * last one pointed at, and to begin with the corner furthest from the
   * numbers, a tile like most on the board.
   */
  let other = $state(at.view.cells.length - 1);
  /** The part of a bar pointed at, and the tile whose bar it is. */
  let shown = $state<{ tile: number; outcome: Outcome } | null>(null);
  /** The tile whose row the pointer is over. */
  let over = $state<number | null>(null);

  // One ring on the board, on the tile that is being talked about: the one
  // pointed at, on the board or by its row, and with none the tile of the
  // third row, which has no letter to be found by.
  const ringed = $derived(shown?.tile ?? active ?? over ?? other);

  function onactive(tile: number | null): void {
    active = tile;
    if (tile !== null && !told.includes(tile)) other = tile;
  }

  function name(tile: number): string {
    const letter = letterOf(at, tile);
    return letter === null ? `the tile in ${whereIs(at.view, tile)}` : letter;
  }

  // The board as it is, or as the part pointed at would leave it.
  const view = $derived(shown?.outcome.view ?? at.view);
  const risks = $derived(
    shown?.outcome.solver?.probabilities ?? at.solver.probabilities,
  );
  const exploded = $derived(
    shown !== null && shown.outcome.shown === null ? shown.tile : null,
  );

  const title = $derived.by(() => {
    if (shown === null) return 'Chance of a mine, in percent';
    const { tile, outcome } = shown;
    return outcome.shown === null
      ? `If ${name(tile)} is a mine`
      : `If ${name(tile)} shows ${outcome.shown}`;
  });

  function proven(outcome: Outcome): string {
    const tiles = outcome.solver?.safe.length ?? 0;
    return tiles === 1 ? 'one tile' : `${tiles} tiles`;
  }

  function line(tile: number): string {
    if (shown !== null && shown.tile === tile) {
      const { outcome } = shown;
      const share = `${percent(outcome.share)}% of the layouts`;
      if (outcome.shown === null) {
        return `A mine in ${share}: the game is lost.`;
      }
      return outcome.kind === 'progress'
        ? `Shows ${outcome.shown} in ${share}: ${proven(outcome)} proven safe (green).`
        : `Shows ${outcome.shown} in ${share}: the next move is a guess.`;
    }
    const { safe, progress } = opening(tile);
    if (scored) {
      return `Safe in ${percent(safe)}%, and proves another tile safe in ${percent(progress)}%.`;
    }
    return (
      `Proves another tile safe in ${percent(progress)}% of the layouts.` +
      (taken.has(tile) ? ' The hint takes it.' : '')
    );
  }

  const weight = HINT_SAFETY / 100;
  /** A weight as the factor it is: `0.875`, with no digit it has not. */
  const factor = (share: number): string => String(share);
</script>

{#snippet row(tile: number)}
  {@const letter = letterOf(at, tile)}
  {@const count = opening(tile)}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class={['row', { lit: active === tile }]}
    onpointerenter={() => {
      over = tile;
    }}
    onpointerleave={() => {
      over = null;
    }}
  >
    <p class="who">
      {#if letter !== null}
        <span class="fig-badge">{letter}</span>
      {:else}
        <span class="ring-key" aria-hidden="true"></span>
      {/if}
      <strong>
        {letter === null
          ? `The tile in ${whereIs(at.view, tile)}`
          : `Tile ${letter}`}
      </strong>
      <span class="fig-muted">
        {percent(1 - count.safe)}% mine{least.has(tile)
          ? ', the least likely'
          : ''}
      </span>
    </p>
    <OutcomeBar
      name={letter === null ? name(tile) : `tile ${letter}`}
      opening={count}
      onshow={(outcome) => {
        shown = outcome === null ? null : { tile, outcome };
      }}
    />
    <p class="fig-muted line">{line(tile)}</p>
    {#if scored}
      <p class="score">
        <strong>
          Score: {factor(weight)} × {percent(count.safe)} + {factor(1 - weight)} ×
          {percent(count.progress)} = {percent(scoreOf(count))}
        </strong>
        {#if taken.has(tile)}
          <span class="fig-muted">the highest score: taken</span>
        {/if}
      </p>
    {/if}
  </div>
{/snippet}

<figure class="opening" aria-label={alt}>
  <div class="side">
    <p class="fig-title">{title}</p>
    <FigureBoard
      label="The position"
      {view}
      {risks}
      {exploded}
      {marks}
      {ringed}
      size={32}
      start={told[0]}
      {onactive}
    />
    <p class="fig-muted ask">
      Point at any closed tile, or tap it, and it is counted too. Point at a
      part of a bar for the board it leads to.
    </p>
  </div>
  <div class="rows">
    <p class="fig-title">What opening the tile leads to, over all layouts</p>
    {#each told as tile (tile)}
      {@render row(tile)}
    {/each}
    {@render row(other)}
    <ul class="legend fig-muted">
      <li>
        <span class="key progress"></span>safe, and another tile is then proven
        safe
      </li>
      <li>
        <span class="key nothing"></span>safe, but the next move is still a
        guess
      </li>
      <li><span class="key mine"></span>a mine: the game is lost</li>
    </ul>
  </div>
</figure>

<style>
  .opening {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 1rem 1.5rem;
    align-items: start;
    margin: 0;
  }

  .side {
    width: min(288px, 100cqw);
  }

  /* On a narrow page the board is above what is said of it. */
  @container (max-width: 620px) {
    .opening {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .rows {
    display: grid;
    gap: 0.9rem;
  }

  /* The tile pointed at on the board has its row marked. */
  .row {
    margin: -0.35rem -0.5rem;
    padding: 0.35rem 0.5rem;
    border-radius: 8px;
  }

  .row.lit {
    background-color: var(--sunken);
  }

  .who {
    display: flex;
    flex-wrap: wrap;
    gap: 0 0.45rem;
    align-items: center;
    margin: 0 0 0.4rem;
    font-size: 0.875rem;
  }

  .who .fig-muted {
    font-size: 0.8125rem;
  }

  /* The ring of the board in small: the tile of this row is the ringed one
     while nothing else is pointed at. */
  .ring-key {
    flex: none;
    width: 1.1rem;
    height: 1.1rem;
    border: 2px solid var(--focus-ring);
    border-radius: 4px;
    background-color: var(--tile-closed);
    box-shadow: 0 0 0 1px var(--focus-edge);
  }

  .line,
  .score {
    margin: 0.4rem 0 0;
  }

  .score {
    display: flex;
    flex-wrap: wrap;
    gap: 0 0.6rem;
    align-items: baseline;
  }

  .ask {
    margin: 0.6rem 0 0;
  }

  .legend {
    display: grid;
    gap: 0.2rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .legend li {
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
  }

  .key.progress {
    background-color: var(--tile-safe);
  }

  .key.nothing {
    background-color: var(--tile-closed);
  }

  .key.mine {
    background-color: var(--tile-hot);
  }

  /* In a contrast theme of the device (`app.css`) the three are told apart
     by what the theme has: filled with its mark for what is chosen, the
     ground with a line round it, and the colour of its text turned over. */
  @media (forced-colors: active) {
    .key {
      border: 1px solid CanvasText;
    }

    .key.progress {
      background-color: Highlight;
      color: HighlightText;
    }

    .key.nothing {
      background-color: Canvas;
      color: CanvasText;
    }

    .key.mine {
      background-color: CanvasText;
      color: Canvas;
    }

    /* A row's ground is not there to mark it: a line round it is. */
    .row.lit {
      outline: 1px solid CanvasText;
    }
  }
</style>
