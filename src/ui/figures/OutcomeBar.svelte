<script lang="ts">
  import { percent } from './positions';
  import type { Opening, Outcome } from './positions';

  // All the layouts that fit a position as one bar, split by what opening a
  // tile leads to in them. A part pointed at, or the one the keyboard is on,
  // is told to the figure, which then shows the board that part leads to.

  interface Props {
    /** The tile the bar is of, as the figure calls it: "tile A". */
    name: string;
    opening: Opening;
    /** Told the part pointed at, and `null` when none is. */
    onshow: (outcome: Outcome | null) => void;
  }

  let { name, opening, onshow }: Props = $props();

  let bar = $state<HTMLElement>();
  /** The bar's one stop for Tab; the arrows move along it. */
  let cursor = $state(0);
  // Another tile may have fewer parts than the one the bar was of.
  const stop = $derived(Math.min(cursor, opening.outcomes.length - 1));

  let hovered: Outcome | null = null;
  let focused: Outcome | null = null;

  function tell(): void {
    onshow(hovered ?? focused);
  }

  function wording(outcome: Outcome): string {
    const share = `${percent(outcome.share)}% of the layouts`;
    if (outcome.shown === null) return `A mine in ${share}`;
    return outcome.kind === 'progress'
      ? `Shows ${outcome.shown} in ${share}, and another tile is then proven safe`
      : `Shows ${outcome.shown} in ${share}, and the next move is still a guess`;
  }

  function onkeydown(event: KeyboardEvent): void {
    const step =
      event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0 || event.ctrlKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    const parts = bar?.querySelectorAll<HTMLElement>('button');
    parts?.[stop + step]?.focus({ preventScroll: true });
  }
</script>

<!-- The keys are those of its parts, which are buttons: the arrows move
     along them. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  bind:this={bar}
  class="bar"
  role="group"
  aria-label="What opening {name} leads to"
  {onkeydown}
>
  {#each opening.outcomes as outcome, at (outcome.shown)}
    <button
      type="button"
      class={['part', outcome.kind]}
      style:flex-grow={outcome.share}
      tabindex={at === stop ? 0 : -1}
      aria-label={wording(outcome)}
      onpointerenter={() => {
        hovered = outcome;
        tell();
      }}
      onpointerleave={() => {
        hovered = null;
        tell();
      }}
      onfocus={() => {
        cursor = at;
        focused = outcome;
        tell();
      }}
      onblur={() => {
        focused = null;
        tell();
      }}
    >
      {#if outcome.shown === null}
        <span class="long">mine</span>
      {:else}
        <span class="long">shows {outcome.shown}</span>
        <span class="short">{outcome.shown}</span>
      {/if}
    </button>
  {/each}
</div>

<style>
  .bar {
    display: flex;
    gap: 2px;
    height: 26px;
  }

  /* As wide as its share of the layouts. The narrowest are still there to
     be pointed at. */
  .part {
    flex: 0 1 0;
    min-width: 3px;
    padding: 0;
    overflow: hidden;
    border: 0;
    border-radius: 4px;
    color: var(--tile-text);
    font: inherit;
    font-size: 0.75rem;
    font-weight: 600;
    line-height: 26px;
    white-space: nowrap;
    cursor: default;
    container-type: inline-size;
  }

  /* The colours a tile has for the same: proven safe, still closed, a
     mine. */
  .part.progress {
    background-color: var(--tile-safe);
  }

  .part.nothing {
    background-color: var(--tile-closed);
  }

  .part.mine {
    background-color: var(--tile-hot);
  }

  @media (hover: hover) {
    .part:hover {
      filter: brightness(1.14);
    }
  }

  .part:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: -2px;
    box-shadow: inset 0 0 0 4px var(--focus-edge);
  }

  /* What a part says is written on it where it is wide enough: in full,
     or the number alone. */
  .long,
  .short {
    display: none;
  }

  @container (min-width: 16px) {
    .short {
      display: inline;
    }
  }

  @container (min-width: 62px) {
    .long {
      display: inline;
    }

    .short {
      display: none;
    }
  }

  @container (min-width: 40px) {
    .mine .long {
      display: inline;
    }
  }

  /* In a contrast theme of the device (`app.css`) the three are told apart
     by what the theme has: filled with its mark for what is chosen, the
     ground with a line round it, and the colour of its text turned over. */
  @media (forced-colors: active) {
    .part {
      border: 1px solid CanvasText;
    }

    .part.progress {
      background-color: Highlight;
      color: HighlightText;
    }

    .part.nothing {
      background-color: Canvas;
      color: CanvasText;
    }

    .part.mine {
      background-color: CanvasText;
      color: Canvas;
    }

    .part {
      /* Left to the browser, words on a fill get a patch of the page's
         ground under them. */
      forced-color-adjust: none;
      line-height: 24px;
    }

    .part:focus-visible {
      outline: 2px solid CanvasText;
      outline-offset: 1px;
    }
  }
</style>
