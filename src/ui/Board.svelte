<script lang="ts">
  import { showsFigures } from '../app/assist';
  import type { GameSession } from '../app/session.svelte';
  import { riskFigure } from '../core/policy/risk';
  import { CLOSED } from '../core/types';
  import { joinFigures } from './groups';
  import { cursorAfter, isStep } from './keys';
  import Tile from './Tile.svelte';

  let { session }: { session: GameSession } = $props();

  /** A touch held this long flags the tile instead of opening it. */
  const LONG_PRESS_MS = 500;
  /** How long after a touch its follow-up events are still treated as its own. */
  const TOUCH_ECHO_MS = 1000;

  const view = $derived(session.view);
  const indices = $derived(
    Array.from({ length: view.rows * view.cols }, (_, index) => index),
  );
  // Probabilities describe a position still in play; once the game is over
  // the board shows only what happened. At the levels of solver help without
  // figures they are never shown at all: a hint is all the board has of the
  // solver then.
  const solver = $derived(
    (session.status === 'ready' || session.status === 'playing') &&
      showsFigures(session.assist)
      ? session.solver
      : null,
  );
  // The progress chances of the same position, where the figures are weighed
  // against them and there are any. Where a tile is proven safe there are
  // none: every other tile then tells as much as it is safe, and its risk is
  // its chance of a mine at any weight.
  const progress = $derived(
    solver !== null && session.weighs ? session.progress : null,
  );

  /** What the tile is shaded by and shows: the lower, the better to open. */
  function risk(index: number): number {
    const mine = solver?.probabilities[index] ?? Number.NaN;
    return progress === null
      ? mine
      : riskFigure(mine, progress[index]!, session.safety);
  }

  // Every closed tile with a known risk shows it, and closed tiles side by
  // side that show the same figure are drawn as one slab with one figure on
  // it: the tiles away from the numbers, which are all as likely mines, are
  // one slab at most places. The hinted tile stands on its own.
  const groups = $derived(
    joinFigures(
      indices.map((index) => {
        if (view.cells[index] !== CLOSED || index === session.hint) return null;
        const figure = Math.round(risk(index) * 100);
        return Number.isNaN(figure) ? null : figure;
      }),
      view.rows,
      view.cols,
    ),
  );

  let board = $state<HTMLElement>();
  /**
   * The tile the keyboard is on. It is the board's one stop for Tab, and
   * where the keys that move start from; a tile that takes the focus, by
   * whatever means, becomes it. The top left tile to begin with.
   */
  let cursor = $state(0);
  // A smaller board may not have the tile: back to the top left.
  const at = $derived(cursor < indices.length ? cursor : 0);

  function focusTile(index: number): void {
    cursor = index;
    board
      ?.querySelector<HTMLElement>(`[data-index="${index}"]`)
      ?.focus({ preventScroll: true });
  }

  let pressTimer: ReturnType<typeof setTimeout> | undefined;
  /** Set when a long press has flagged, so the tap that ends it opens nothing. */
  let longPressed = false;
  let lastTouchAt = -Infinity;

  function tileOf(event: Event): number | null {
    if (!(event.target instanceof Element)) return null;
    const tile = event.target.closest<HTMLElement>('[data-index]');
    return tile === null ? null : Number(tile.dataset.index);
  }

  function endPress(): void {
    clearTimeout(pressTimer);
    pressTimer = undefined;
  }

  function onpointerdown(event: PointerEvent): void {
    if (event.pointerType !== 'touch') return;
    endPress();
    longPressed = false;
    lastTouchAt = event.timeStamp;
    const index = tileOf(event);
    if (index === null) return;
    pressTimer = setTimeout(() => {
      pressTimer = undefined;
      longPressed = true;
      session.toggleFlag(index);
    }, LONG_PRESS_MS);
  }

  function onpointerup(event: PointerEvent): void {
    if (event.pointerType !== 'touch') return;
    lastTouchAt = event.timeStamp;
    endPress();
  }

  function onclick(event: MouseEvent): void {
    const index = tileOf(event);
    if (index === null) return;
    if (longPressed) {
      // The release of a long press: the flag has been dealt with.
      longPressed = false;
      return;
    }
    if (event.detail === 0) {
      // A click made by the keyboard: Space on the tile that has the focus.
      // On a number it does what a double click does.
      const cell = view.cells[index]!;
      if (cell >= 1 && cell <= 8) {
        session.chord(index);
        return;
      }
    } else if (document.activeElement !== event.target) {
      // Not every browser gives a clicked button the focus, and the keys
      // go on from the tile that has it.
      focusTile(index);
    }
    session.reveal(index);
  }

  function onfocusin(event: FocusEvent): void {
    const index = tileOf(event);
    if (index !== null) cursor = index;
  }

  function oncontextmenu(event: MouseEvent): void {
    event.preventDefault();
    // Some mobile browsers raise this during a long press. The press timer
    // owns flagging by touch, so only a real right click flags here.
    if (event.timeStamp - lastTouchAt < TOUCH_ECHO_MS) return;
    if (pressTimer !== undefined) return;
    const index = tileOf(event);
    if (index !== null) session.toggleFlag(index);
  }

  function ondblclick(event: MouseEvent): void {
    const index = tileOf(event);
    if (index !== null) session.chord(index);
  }

  /** With one of these held the key belongs to the browser (Ctrl+F, Ctrl+K). */
  function modified(event: KeyboardEvent): boolean {
    return event.ctrlKey || event.altKey || event.metaKey;
  }

  function onkeydown(event: KeyboardEvent): void {
    const index = tileOf(event);
    if (index === null || event.repeat || modified(event)) return;
    if (event.key === 'f' || event.key === 'F') {
      session.toggleFlag(index);
    } else if (event.key === 'Enter') {
      // Enter asks for a hint (handled at the window); it must not also
      // press the focused tile. Space still does.
      event.preventDefault();
    }
  }

  // The keys that need no tile to have the focus, taken at the window so
  // that they work from wherever the focus is.
  function onwindowkeydown(event: KeyboardEvent): void {
    if (modified(event)) return;
    const target = event.target instanceof Element ? event.target : null;
    // A slider moves by the same keys, and a text field types them. The
    // help dialog keeps its keys to itself.
    if (target?.closest('input, select, textarea, dialog') != null) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;

    // With Shift, so that a slip beside J or H cannot end a game.
    if (key === 'n' && event.shiftKey) {
      event.preventDefault();
      if (event.repeat) return;
      session.newGame();
      focusTile(at);
      return;
    }
    // Once the game is over its result is in front of the board.
    if (session.outcome !== null) return;
    if (key === '0') {
      if (!event.repeat) session.autoMove();
      return;
    }
    if (key === 'h') {
      if (session.hint !== null) focusTile(session.hint);
      return;
    }
    const next = cursorAfter(key, at, view.rows, view.cols);
    if (next === null) return;
    // Not the page's to scroll by.
    event.preventDefault();
    // A first arrow shows where the keyboard is; the next one moves.
    const shown = tileOf(event) !== null;
    focusTile(shown || !isStep(key) ? next : at);
  }
</script>

<svelte:window onkeydown={onwindowkeydown} />

<!-- The handlers are delegated from the tiles, which are buttons: every
     pointer action here has a keyboard route (Space opens a tile or the
     tiles around a number, F flags). -->
<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
<div class="area">
  <div
    bind:this={board}
    class="board"
    style:--rows={view.rows}
    style:--cols={view.cols}
    {onclick}
    {ondblclick}
    {oncontextmenu}
    {onpointerdown}
    {onpointerup}
    onpointercancel={endPress}
    onpointerleave={endPress}
    {onkeydown}
    {onfocusin}
  >
    {#each indices as index (index)}
      <Tile
        {index}
        row={Math.floor(index / view.cols)}
        col={index % view.cols}
        cell={view.cells[index]!}
        risk={risk(index)}
        weighed={progress !== null}
        group={groups[index] ?? null}
        hint={session.hint === index}
        current={index === at}
        exploded={session.game.exploded === index}
      />
    {/each}
  </div>
</div>

<style>
  /* Fills whatever the page leaves below the header and measures itself, so
     the board can be sized from it in CSS alone. */
  .area {
    flex: 1 1 0;
    min-height: 0;
    display: grid;
    place-items: center;
    padding: clamp(10px, 2.4vmin, 28px);
    container-type: size;
  }

  /* The largest square tile that fits both ways. */
  .board {
    --tile: min(calc(100cqw / var(--cols)), calc(100cqh / var(--rows)));
    display: grid;
    grid-template-columns: repeat(var(--cols), var(--tile));
    grid-auto-rows: var(--tile);
    overflow: hidden;
    border-radius: clamp(3px, calc(var(--tile) * 0.22), 14px);
    background-color: var(--floor);
    box-shadow:
      0 0 0 1px var(--grid),
      var(--shadow);
    font-size: calc(var(--tile) * 0.5);
  }

  /* Whole pixels where the browser can round, so tile edges stay crisp. */
  @supports (width: round(down, 1px, 1px)) {
    .board {
      --tile: round(
        down,
        min(calc(100cqw / var(--cols)), calc(100cqh / var(--rows))),
        1px
      );
    }
  }
</style>
