<script lang="ts">
  import { assistAtLeast } from '../app/assist';
  import type { GameSession } from '../app/session.svelte';
  import { GAVE_UP, residualText, TIME_NOT_KEPT } from './format';
  import HelpModal from './HelpModal.svelte';
  import Icon from './Icon.svelte';
  import {
    clockIcon,
    helpIcon,
    hintIcon,
    mineIcon,
    slidersIcon,
  } from './icons';
  import ModeControls from './ModeControls.svelte';

  let { session }: { session: GameSession } = $props();

  /** Whether the mode panel is showing. */
  let open = $state(false);
  let nav = $state<HTMLElement>();
  /** Whether the "How to play" dialog is showing. */
  let help = $state(false);

  const playing = $derived(
    session.status === 'ready' || session.status === 'playing',
  );
  const hintTitle = $derived(
    session.assist === 'off'
      ? 'No hints while solver help is off'
      : 'Hint: point at the best tile to open (Enter)',
  );

  // With a mouse the panel follows the pointer, as in the original. A touch
  // or the keyboard uses the toggle button instead.
  function onpointerenter(event: PointerEvent): void {
    if (event.pointerType === 'mouse') open = true;
  }

  function onpointerleave(event: PointerEvent): void {
    // Not while a button is held: a slider drag may stray off the panel.
    if (event.pointerType === 'mouse' && event.buttons === 0) open = false;
  }

  function onpointerdown(event: PointerEvent): void {
    if (open && event.target instanceof Node && !nav?.contains(event.target)) {
      open = false;
    }
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') open = false;
  }

  /** After a preset is picked by touch, get out of the board's way. */
  function onpreset(): void {
    if (!window.matchMedia('(hover: hover)').matches) open = false;
  }
</script>

<svelte:window {onpointerdown} {onkeydown} />

<nav
  bind:this={nav}
  class="navbar navbar-dark bg-dark border-bottom border-light"
  {onpointerenter}
  {onpointerleave}
>
  <div class="container bar text-light">
    <span class="navbar-brand m-0">
      <Icon svg={mineIcon} /> <span class="name">WebSweeper</span>
    </span>
    {#if assistAtLeast(session.assist, 'percentages')}
      <span
        class="stat"
        title="Chance of a mine on a tile away from every number"
      >
        {residualText(session.solver)}
      </span>
    {/if}
    <span class="stat" title={session.cheated ? TIME_NOT_KEPT : 'Time'}>
      {#if session.cheated}
        <span aria-hidden="true">😛</span>
      {:else}
        <Icon svg={clockIcon} />
      {/if}
      <span class="figure">{session.timeText}</span>
    </span>
    <span class="stat" title="Bombs left">
      <Icon svg={mineIcon} />
      <span class="figure">{session.minesRemaining}</span>
    </span>
    <div class="actions btn-group btn-group-sm">
      <button
        type="button"
        class="btn btn-outline-light"
        aria-label="Hint"
        title={hintTitle}
        disabled={!playing || session.assist === 'off'}
        onclick={() => session.requestHint()}
      >
        <Icon svg={hintIcon} />
      </button>
      <button
        type="button"
        class="btn btn-outline-light"
        aria-label="How to play"
        aria-haspopup="dialog"
        title="How to play"
        onclick={() => (help = true)}
      >
        <Icon svg={helpIcon} />
      </button>
      <button
        type="button"
        class={['btn btn-outline-light', { active: open }]}
        aria-label="Game modes"
        aria-expanded={open}
        aria-controls="modes"
        title="Game modes and solver help"
        onclick={() => (open = !open)}
      >
        <Icon svg={slidersIcon} />
      </button>
    </div>
  </div>
  {#if session.solver?.status === 'partial' && session.assist !== 'off'}
    <div class="container justify-content-center text-light small">
      {GAVE_UP}
    </div>
  {/if}

  <!-- Kept mounted while hidden: the button's `aria-controls` names it. -->
  <div
    id="modes"
    class="panel bg-dark border-bottom border-light"
    hidden={!open}
  >
    <div class="container py-2">
      <ModeControls {session} {onpreset} />
    </div>
  </div>
</nav>

{#if help}
  <HelpModal onclose={() => (help = false)} />
{/if}

<style>
  /* Always one line, whatever the font: if the bar is too narrow the name
     gives way, never the figures. */
  .bar {
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .navbar-brand {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .stat,
  .actions {
    flex-shrink: 0;
  }

  .stat {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    white-space: nowrap;
  }

  /* Steady width while the digits change. */
  .figure {
    font-variant-numeric: tabular-nums;
  }

  /* Keep the bar on one line on a phone. */
  @media (max-width: 400px) {
    .bar {
      gap: 0.5rem;
    }

    .navbar-brand {
      font-size: 1rem;
    }
  }

  @media (max-width: 340px) {
    .name {
      display: none;
    }
  }

  /* Drops over the top of the board instead of pushing it down, so the board
     does not jump each time the pointer crosses the bar. */
  .panel {
    position: absolute;
    top: 100%;
    left: 0;
    right: 0;
    z-index: 1020;
  }
</style>
