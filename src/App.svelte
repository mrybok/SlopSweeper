<script lang="ts">
  import { onDestroy } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { GameSession } from './app/session.svelte';
  import Board from './ui/Board.svelte';
  import Navbar from './ui/Navbar.svelte';
  import ResultModal from './ui/ResultModal.svelte';
  import SolverToast from './ui/SolverToast.svelte';

  const session = new GameSession();
  onDestroy(() => session.dispose());

  const deviceIsDark = new MediaQuery('(prefers-color-scheme: dark)');

  // The theme is a setting the session keeps; putting it on the page is done
  // here. `app.css` takes it from `data-theme` on the root, and with none
  // follows the device.
  $effect(() => {
    const root = document.documentElement;
    if (session.theme === 'system') {
      delete root.dataset.theme;
    } else {
      root.dataset.theme = session.theme;
    }
    // Read so that a device changing between light and dark, while the page
    // follows it, runs this again.
    void deviceIsDark.current;
    // The browser's own bars take the colour of the top bar, which is the
    // root's background.
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', getComputedStyle(root).backgroundColor);
  });

  function onkeydown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || event.repeat) return;
    const target = event.target instanceof Element ? event.target : null;
    // Enter keeps its usual meaning in controls; a tile is not one of those.
    const inControl =
      target?.closest('input, select, textarea, button, a, dialog') != null &&
      target.closest('[data-index]') === null;
    if (!inControl) session.requestHint();
  }
</script>

<svelte:window {onkeydown} />

<div class="page">
  <Navbar {session} />
  <Board {session} />
</div>

{#if session.outcome}
  <ResultModal {session} outcome={session.outcome} />
{/if}

<SolverToast {session} />

<style>
  .page {
    display: flex;
    flex-direction: column;
    height: 100dvh;
    /* A little light behind the board, so the page is not one flat colour. */
    background: radial-gradient(
      120% 80% at 50% 0%,
      var(--page-glow),
      var(--page) 70%
    );
  }
</style>
