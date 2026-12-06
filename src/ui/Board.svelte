<script lang="ts">
  import { assistAtLeast } from '../app/assist';
  import type { GameSession } from '../app/session.svelte';
  import { riskFigure } from '../core/policy/risk';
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
  // the board shows only what happened. With solver help off they are never
  // shown at all.
  const solver = $derived(
    (session.status === 'ready' || session.status === 'playing') &&
      session.assist !== 'off'
      ? session.solver
      : null,
  );
  const showPercent = $derived(assistAtLeast(session.assist, 'percentages'));
  // The progress chances of the same position, when there are any to weigh
  // against the mine chances. With safety at 100 they count for nothing.
  const progress = $derived(
    solver !== null && session.safety < 100 ? session.progress : null,
  );

  /** What the tile is shaded by and shows: the lower, the better to open. */
  function risk(index: number): number {
    const mine = solver?.probabilities[index] ?? Number.NaN;
    return progress === null
      ? mine
      : riskFigure(mine, progress[index]!, session.safety);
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
    session.reveal(index);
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

  function onkeydown(event: KeyboardEvent): void {
    const index = tileOf(event);
    if (index === null || event.repeat) return;
    if (event.key === 'f' || event.key === 'F') {
      session.toggleFlag(index);
    } else if (event.key === 'Enter') {
      // Enter asks for a hint (handled at the window); it must not also
      // press the focused tile. Space still does.
      event.preventDefault();
    }
  }
</script>

<!-- The handlers are delegated from the tiles, which are buttons: every
     pointer action here has a keyboard route (Space opens, F flags). -->
<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
<div class="area">
  <div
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
  >
    {#each indices as index (index)}
      <Tile
        {index}
        row={Math.floor(index / view.cols)}
        col={index % view.cols}
        cell={view.cells[index]!}
        risk={risk(index)}
        weighed={progress !== null}
        onFrontier={solver?.frontier[index] === 1}
        {showPercent}
        hint={session.hint === index}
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
    padding: 24px 12px;
    container-type: size;
  }

  /* The largest square tile that fits both ways. */
  .board {
    --tile: min(calc(100cqw / var(--cols)), calc(100cqh / var(--rows)));
    display: grid;
    grid-template-columns: repeat(var(--cols), var(--tile));
    grid-auto-rows: var(--tile);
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
