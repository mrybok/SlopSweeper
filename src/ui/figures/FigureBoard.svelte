<script lang="ts">
  import { colOf, rowOf } from '../../core/board';
  import { CLOSED } from '../../core/types';
  import type { BoardView } from '../../core/types';
  import { joinFigures } from '../groups';
  import { cursorAfter, isStep, modified } from '../keys';
  import Tile from '../Tile.svelte';

  // A board in a figure of the text on the solver: the game's own tiles,
  // showing a position that is given to it. Nothing is played on it. What it
  // answers to is being pointed at: the tile under the pointer, or the one
  // the keyboard is on, is told to the figure, which says more about it.

  interface Props {
    /** What the board is, for a screen reader. */
    label: string;
    view: BoardView;
    /** Per tile, what it shows and is shaded by; none without it. */
    risks?: ArrayLike<number> | null;
    /** Whether `risks` are weighed against progress, not plain chances. */
    weighed?: boolean;
    /** The tile lit as a hint is. */
    hint?: number | null;
    /** Whether the hinted tile is lit without its glow. */
    still?: boolean;
    /** The mine that went off. */
    exploded?: number | null;
    /** A letter in the corner of a tile, by the tile. */
    marks?: Readonly<Record<number, string>>;
    /** A sign in the middle of a tile, by the tile. */
    signs?: Readonly<Record<number, string>>;
    /** A tile with a ring round it: the one that is being talked about. */
    ringed?: number | null;
    /** The side of a tile in pixels, where the page is wide enough for it. */
    size?: number;
    /** Where the keyboard starts on the board. */
    start?: number;
    /** A board that is only looked at: no tile of it can be reached. */
    idle?: boolean;
    /** Told the closed tile pointed at, and `null` when none is. */
    onactive?: (tile: number | null) => void;
  }

  let {
    label,
    view,
    risks = null,
    weighed = false,
    hint = null,
    still = false,
    exploded = null,
    marks = {},
    signs = {},
    ringed = null,
    size = 32,
    start = 0,
    idle = false,
    onactive,
  }: Props = $props();

  const indices = $derived(
    Array.from({ length: view.rows * view.cols }, (_, index) => index),
  );
  const risk = (index: number): number => risks?.[index] ?? Number.NaN;

  // As on the board of the game: closed tiles side by side that show the
  // same figure are one slab, and the hinted tile stands on its own.
  const groups = $derived(
    joinFigures(
      indices.map((index) => {
        if (view.cells[index] !== CLOSED || index === hint) return null;
        const figure = Math.round(risk(index) * 100);
        return Number.isNaN(figure) ? null : figure;
      }),
      view.rows,
      view.cols,
    ),
  );

  let board = $state<HTMLElement>();
  /** The board's one stop for Tab, and where the arrows move from. */
  let cursor = $state<number | null>(null);
  const at = $derived(cursor ?? start);

  let hovered: number | null = null;
  let focused: number | null = null;

  function tell(): void {
    onactive?.(hovered ?? focused);
  }

  function tileOf(event: Event): HTMLElement | null {
    if (!(event.target instanceof Element)) return null;
    return event.target.closest<HTMLElement>('[data-index]');
  }

  /** The tile of the event, if it is one that has something to tell. */
  function closedOf(event: Event): number | null {
    const tile = tileOf(event);
    if (tile === null) return null;
    const index = Number(tile.dataset.index);
    return view.cells[index] === CLOSED ? index : null;
  }

  function onpointerover(event: PointerEvent): void {
    hovered = closedOf(event);
    tell();
  }

  function onpointerleave(): void {
    hovered = null;
    tell();
  }

  function onfocusin(event: FocusEvent): void {
    const tile = tileOf(event);
    if (tile !== null) cursor = Number(tile.dataset.index);
    focused = closedOf(event);
    tell();
  }

  function onfocusout(event: FocusEvent): void {
    if (
      event.relatedTarget instanceof Node &&
      board?.contains(event.relatedTarget)
    ) {
      return;
    }
    focused = null;
    tell();
  }

  function onclick(event: MouseEvent): void {
    // Not every browser gives a clicked button the focus, and a tap has no
    // other way to keep a tile picked.
    const tile = tileOf(event);
    if (tile !== null && document.activeElement !== tile) {
      tile.focus({ preventScroll: true });
    }
  }

  function onkeydown(event: KeyboardEvent): void {
    if (modified(event) || !isStep(event.key)) return;
    const tile = tileOf(event);
    if (tile === null) return;
    const next = cursorAfter(
      event.key,
      Number(tile.dataset.index),
      view.rows,
      view.cols,
    );
    if (next === null) return;
    // On the board the arrows move over it; the page scrolls by them
    // from anywhere else.
    event.preventDefault();
    board
      ?.querySelector<HTMLElement>(`[data-index="${next}"]`)
      ?.focus({ preventScroll: true });
  }
</script>

<!-- The tiles are buttons, which is what the handlers are delegated from:
     a tile pointed at is also one the keyboard can be on. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<div
  class="frame"
  style:--cols={view.cols}
  style:--rows={view.rows}
  style:--max="{size}px"
  inert={idle}
>
  <div class="stage">
    <div
      bind:this={board}
      class={['board', { still }]}
      role="group"
      aria-label={label}
      {onpointerover}
      {onpointerleave}
      {onfocusin}
      {onfocusout}
      {onclick}
      {onkeydown}
    >
      {#each indices as index (index)}
        <Tile
          {index}
          row={rowOf(view, index)}
          col={colOf(view, index)}
          cell={view.cells[index]!}
          risk={risk(index)}
          {weighed}
          group={groups[index] ?? null}
          hint={hint === index}
          current={index === at}
          exploded={exploded === index}
        />
      {/each}
    </div>
    <div class="over" aria-hidden="true">
      {#each Object.entries(signs) as [tile, sign] (tile)}
        <span
          class="sign"
          style:grid-row={rowOf(view, Number(tile)) + 1}
          style:grid-column={colOf(view, Number(tile)) + 1}
        >
          {sign}
        </span>
      {/each}
      {#if ringed !== null}
        <span
          class="ring"
          style:grid-row={rowOf(view, ringed) + 1}
          style:grid-column={colOf(view, ringed) + 1}
        ></span>
      {/if}
      {#each Object.entries(marks) as [tile, mark] (tile)}
        <span
          class="mark"
          style:grid-row={rowOf(view, Number(tile)) + 1}
          style:grid-column={colOf(view, Number(tile)) + 1}
        >
          {mark}
        </span>
      {/each}
    </div>
  </div>
</div>

<style>
  /* As wide as its tiles at their full size, and no wider than the room
     there is: the tiles are sized from it, in CSS alone. */
  .frame {
    width: 100%;
    max-width: calc(var(--cols) * var(--max));
    container-type: inline-size;
  }

  /* The board, and over it what is written on its tiles. */
  .stage {
    --tile: calc(100cqw / var(--cols));
    position: relative;
    width: max-content;
  }

  .board {
    display: grid;
    grid-template-columns: repeat(var(--cols), var(--tile));
    grid-auto-rows: var(--tile);
    overflow: hidden;
    border-radius: clamp(3px, calc(var(--tile) * 0.22), 14px);
    background-color: var(--floor);
    box-shadow: 0 0 0 1px var(--grid);
    font-size: calc(var(--tile) * 0.5);
    line-height: 1;
  }

  /* Whole pixels where the browser can round, so tile edges stay crisp. */
  @supports (width: round(down, 1px, 1px)) {
    .stage {
      --tile: round(down, calc(100cqw / var(--cols)), 1px);
    }
  }

  /* Nothing is opened here, so nothing asks to be pressed. */
  .stage .board :global(.tile.closed) {
    cursor: default;
  }

  .board.still :global(.tile.hint) {
    animation: none;
  }

  /* What is written over the tiles lies on a grid of its own, laid out as
     theirs is, and lets the pointer through to them. It is outside the
     board, which cuts off what reaches past its edge, and above the tile
     that carries a slab's figure. */
  .over {
    position: absolute;
    z-index: 3;
    inset: 0;
    display: grid;
    grid-template-columns: repeat(var(--cols), var(--tile));
    grid-template-rows: repeat(var(--rows), var(--tile));
    pointer-events: none;
  }

  .mark {
    place-self: start;
    display: grid;
    place-items: center;
    width: 1.3em;
    height: 1.3em;
    /* In the corner of its tile and a little past it, clear of the figure
       in the middle. */
    translate: -22% -22%;
    border-radius: 50%;
    background-color: var(--text);
    box-shadow: 0 0 0 1.5px var(--surface);
    color: var(--surface);
    font-size: max(7px, calc(var(--tile) * 0.32));
    font-weight: 700;
  }

  .sign {
    place-self: center;
    color: var(--tile-text);
    font-weight: 700;
  }

  .ring {
    --ring: clamp(1.5px, calc(var(--tile) * 0.07), 3px);
    margin: calc(var(--tile) * 0.02);
    border: var(--ring) solid var(--focus-ring);
    border-radius: clamp(2px, calc(var(--tile) * 0.2), 12px);
    box-shadow:
      0 0 0 1px var(--focus-edge),
      inset 0 0 0 1px var(--focus-edge);
  }

  /* In a contrast theme of the device (`app.css`): a letter keeps its disc,
     and the ring is the theme's mark for what is chosen. */
  @media (forced-colors: active) {
    .mark {
      /* Left to the browser, words on a fill get a patch of the page's
         ground under them. */
      forced-color-adjust: none;
      background-color: CanvasText;
      box-shadow: 0 0 0 1.5px Canvas;
      color: Canvas;
    }

    .ring {
      border-color: Highlight;
    }
  }
</style>
