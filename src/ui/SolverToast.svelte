<script lang="ts">
  import type { GameSession } from '../app/session.svelte';
  import { GAVE_UP, GAVE_UP_TITLE } from './format';
  import Icon from './Icon.svelte';
  import { closeIcon, warningIcon } from './icons';

  let { session }: { session: GameSession } = $props();

  /** How long the message stays if it is not closed. */
  const SHOWN_MS = 6000;

  // The solver stops counting past its budget, and the tiles it could not
  // work out then show nothing. With help off nothing is shown anyway.
  const gaveUp = $derived(
    session.status === 'playing' &&
      session.assist !== 'off' &&
      session.solver?.status === 'partial',
  );

  let shown = $state(false);

  // Runs when `gaveUp` changes, not on every answer: the message comes up
  // once when the solver starts giving up, and not again on every move made
  // while it still does.
  $effect(() => {
    if (!gaveUp) {
      shown = false;
      return;
    }
    shown = true;
    const timer = setTimeout(() => (shown = false), SHOWN_MS);
    return () => clearTimeout(timer);
  });
</script>

{#if shown}
  <div class="toast" role="alert">
    <span class="sign"><Icon svg={warningIcon} /></span>
    <p>
      <strong>{GAVE_UP_TITLE}</strong>
      {GAVE_UP}
    </p>
    <button
      type="button"
      class="icon-btn"
      aria-label="Close"
      onclick={() => (shown = false)}
    >
      <Icon svg={closeIcon} />
    </button>
  </div>
{/if}

<style>
  /* Over the bottom of the page, where it covers the least of the board. */
  .toast {
    position: fixed;
    bottom: max(1rem, env(safe-area-inset-bottom));
    left: 50%;
    z-index: 40;
    display: flex;
    align-items: center;
    gap: 0.75rem;
    width: max-content;
    max-width: calc(100vw - 1rem);
    padding: 0.5rem 0.5rem 0.5rem 0.9rem;
    translate: -50% 0;
    border: 1px solid var(--line);
    border-left: 4px solid var(--danger);
    border-radius: 12px;
    background-color: var(--surface);
    box-shadow: var(--shadow);
    font-size: 0.875rem;
    line-height: 1.35;
    animation: rise 0.18s ease-out;
  }

  .sign {
    display: inline-flex;
    flex: none;
    color: var(--danger);
    font-size: 1.125rem;
  }

  p {
    min-width: 0;
    color: var(--muted);
  }

  strong {
    display: block;
    color: var(--text);
    font-weight: 700;
  }

  @keyframes rise {
    from {
      opacity: 0;
      translate: -50% 0.5rem;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .toast {
      animation: none;
    }
  }
</style>
