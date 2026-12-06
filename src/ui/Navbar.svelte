<script lang="ts">
  import { assistAtLeast } from '../app/assist';
  import { GAME_HASH, HEURISTICS_HASH } from '../app/route';
  import type { Route } from '../app/route';
  import type { GameSession } from '../app/session.svelte';
  import { NOT_COUNTED, residualText, riskStyle } from './format';
  import HelpModal from './HelpModal.svelte';
  import Icon from './Icon.svelte';
  import {
    bookIcon,
    chanceIcon,
    clockIcon,
    helpIcon,
    hintIcon,
    mineIcon,
    slidersIcon,
  } from './icons';
  import ModeControls from './ModeControls.svelte';

  interface Props {
    session: GameSession;
    /** What is showing under the bar: the game, or the text on the solver. */
    page: Route['page'];
  }

  let { session, page }: Props = $props();

  /** Whether the settings panel is showing. */
  let open = $state(false);
  let bar = $state<HTMLElement>();
  /** Whether the "How to play" dialog is showing. */
  let help = $state(false);

  /** Whether the text on how the solver guesses is showing, not the game. */
  const reading = $derived(page === 'heuristics');

  const playing = $derived(
    session.status === 'ready' || session.status === 'playing',
  );
  // The top bar's figure is shaded as a tile with that chance of a mine is,
  // while the tiles are shaded at all.
  const residual = $derived(
    playing ? (session.solver?.residual ?? null) : null,
  );
  const hintTitle = $derived(
    session.assist === 'off'
      ? 'No hints while solver help is off'
      : 'Hint: point at the best tile to open (Enter)',
  );

  // The panel is opened and closed by its button; a press anywhere else on
  // the page, or Escape, closes it too.
  function onpointerdown(event: PointerEvent): void {
    if (open && event.target instanceof Node && !bar?.contains(event.target)) {
      open = false;
    }
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') open = false;
  }

  /**
   * After a game is started from the panel: back to the board if the text
   * was showing, and by touch the panel gets out of the way.
   */
  function onplay(): void {
    if (reading) location.hash = GAME_HASH;
    if (!window.matchMedia('(hover: hover)').matches) open = false;
  }
</script>

<svelte:window {onpointerdown} {onkeydown} />

<header bind:this={bar} class="bar">
  <div class="row">
    <span class="brand">
      <span class="mark"><Icon svg={mineIcon} /></span>
      <span class="name">WebSweeper</span>
    </span>
    <div class="stats">
      {#if assistAtLeast(session.assist, 'percentages')}
        <span
          class={[
            'stat',
            {
              rated: residual !== null,
              shaded: residual !== null,
              // Exactly nothing: those tiles are proven safe.
              safe: residual === 0,
            },
          ]}
          style:--risk={residual === null ? null : riskStyle(residual)}
          title="Chance of a mine on a tile away from every number"
        >
          <span class="sign"><Icon svg={chanceIcon} /></span>
          <span class="figure">{residualText(session.solver)}</span>
        </span>
      {/if}
      <span class="stat" title={session.cheated ? NOT_COUNTED : 'Time'}>
        {#if session.cheated}
          <span aria-hidden="true">😛</span>
        {:else}
          <span class="sign"><Icon svg={clockIcon} /></span>
        {/if}
        <span class="figure">{session.timeText}</span>
      </span>
      <span class="stat" title="Mines left">
        <span class="sign"><Icon svg={mineIcon} /></span>
        <span class="figure">{session.minesRemaining}</span>
      </span>
    </div>
    <div class="actions">
      <button
        type="button"
        class="icon-btn hint"
        aria-label="Hint"
        title={hintTitle}
        disabled={!playing || session.assist === 'off' || reading}
        onclick={() => session.requestHint()}
      >
        <Icon svg={hintIcon} />
      </button>
      <button
        type="button"
        class="icon-btn"
        aria-label="How to play"
        aria-haspopup="dialog"
        title="How to play"
        onclick={() => (help = true)}
      >
        <Icon svg={helpIcon} />
      </button>
      <!-- A link, not a button: it changes the address, which is what says
           whether the text or the game is showing. -->
      <a
        class="icon-btn"
        href={reading ? GAME_HASH : HEURISTICS_HASH}
        aria-label={reading ? 'Back to the game' : 'How the solver guesses'}
        aria-current={reading ? 'page' : undefined}
        title={reading
          ? 'Back to the game'
          : 'How the solver guesses: the rules a hint goes by'}
      >
        <Icon svg={bookIcon} />
      </a>
      <button
        type="button"
        class="icon-btn"
        aria-label="Settings"
        aria-expanded={open}
        aria-controls="settings"
        title="Board, solver help and theme"
        onclick={() => (open = !open)}
      >
        <Icon svg={slidersIcon} />
      </button>
    </div>
  </div>

  <!-- Kept mounted while hidden: the button's `aria-controls` names it. -->
  <div id="settings" class="panel" hidden={!open}>
    <ModeControls {session} {onplay} shown={open} />
  </div>
</header>

{#if help}
  <HelpModal onclose={() => (help = false)} />
{/if}

<style>
  .bar {
    position: relative;
    z-index: 30;
    flex: none;
    border-bottom: 1px solid var(--line);
    background-color: var(--bar);
  }

  /* Always one line, whatever the font: if the bar is too narrow the name
     gives way, never the figures. The figures sit in the middle of the bar
     while there is room for that. */
  .row {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    gap: 0.75rem;
    height: 3.25rem;
    padding: 0 1rem;
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    min-width: 0;
    font-size: 1.0625rem;
    font-weight: 700;
    letter-spacing: -0.01em;
  }

  .mark {
    display: grid;
    place-items: center;
    flex: none;
    width: 1.75rem;
    height: 1.75rem;
    border-radius: 8px;
    background-color: var(--accent);
    color: var(--on-accent);
    font-size: 0.95rem;
  }

  .name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .stats {
    display: flex;
    align-items: center;
    gap: 0.375rem;
  }

  .stat {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.1875rem 0.7rem;
    border: 1.5px solid var(--line-strong);
    border-radius: 2rem;
    background-color: var(--sunken);
    font-weight: 700;
    line-height: 1.5;
    white-space: nowrap;
  }

  /* The chance of a mine wears the shade a tile with that chance has
     (`.shaded` in `app.css`), and the green of a tile proven safe. */
  .stat.rated {
    border-color: transparent;
    background-color: var(--shade);
    color: var(--tile-text);
  }

  .stat.safe {
    background-color: var(--tile-safe);
  }

  .sign {
    display: inline-flex;
    font-size: 0.875rem;
  }

  /* Steady width while the digits change. */
  .figure {
    font-variant-numeric: tabular-nums;
  }

  .actions {
    display: flex;
    justify-self: end;
    gap: 0.125rem;
  }

  /* Lit while there is a hint to be had. */
  .hint:not(:disabled) {
    color: var(--gold);
  }

  /* Drops over the board instead of pushing it down. */
  .panel {
    position: absolute;
    top: calc(100% + 0.5rem);
    right: 0.5rem;
    width: min(23rem, calc(100vw - 1rem));
    max-height: calc(100dvh - 100% - 1rem);
    padding: 1rem;
    overflow-y: auto;
    border: 1px solid var(--line);
    border-radius: 16px;
    background-color: var(--surface);
    box-shadow: var(--shadow);
    animation: drop 0.14s ease-out;
  }

  @keyframes drop {
    from {
      opacity: 0;
      transform: translateY(-0.375rem);
    }
  }

  /* Keep the bar on one line on a phone: the figures lose their frames
     (but for the shaded one) first, then the name goes, then the mark,
     then the first figure's sign and what lies between the parts. */
  @media (max-width: 560px) {
    .row {
      gap: 0.5rem;
      padding: 0 0.5rem;
    }

    .stats {
      gap: 0.625rem;
    }

    .stat {
      gap: 0.3rem;
      padding: 0;
      border: 0;
      background: none;
      font-size: 0.9375rem;
    }

    /* The shade needs something to lie on. */
    .stat.rated {
      padding: 0.0625rem 0.45rem;
    }
  }

  @media (max-width: 440px) {
    .name {
      display: none;
    }
  }

  /* Four buttons and three figures leave the mark no room: the figures
     start at the left edge. */
  @media (max-width: 400px) {
    .brand {
      display: none;
    }

    .row {
      grid-template-columns: auto 1fr;
    }
  }

  @media (max-width: 350px) {
    .row {
      gap: 0.25rem;
      padding: 0 0.375rem;
    }

    .stats {
      gap: 0.5rem;
    }

    .stat:first-child:not(:only-child) .sign {
      display: none;
    }

    .actions {
      gap: 0;
    }

    .actions :global(.icon-btn) {
      width: 1.875rem;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .panel {
      animation: none;
    }
  }
</style>
