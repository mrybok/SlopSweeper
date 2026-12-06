<script lang="ts">
  import { onDestroy } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { routeOf } from './app/route';
  import { GameSession } from './app/session.svelte';
  import Board from './ui/Board.svelte';
  import Heuristics from './ui/Heuristics.svelte';
  import Navbar from './ui/Navbar.svelte';
  import ResultModal from './ui/ResultModal.svelte';
  import SolverToast from './ui/SolverToast.svelte';

  const session = new GameSession();
  onDestroy(() => session.dispose());

  // What is shown under the top bar: the game, or the text on how the solver
  // guesses. It goes by the address, so the browser's Back leads back and a
  // link can lead straight to the text. The session lives on either way: a
  // game in progress is still there after a look at the text.
  let hash = $state(location.hash);
  const route = $derived(routeOf(hash));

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
    // A hint is for a board that can be seen.
    if (route.page !== 'game') return;
    const target = event.target instanceof Element ? event.target : null;
    // Enter keeps its usual meaning in controls; a tile is not one of those.
    const inControl =
      target?.closest('input, select, textarea, button, a, dialog') != null &&
      target.closest('[data-index]') === null;
    if (!inControl) session.requestHint();
  }
</script>

<svelte:window {onkeydown} onhashchange={() => (hash = location.hash)} />

<svelte:head>
  <title>
    {route.page === 'game'
      ? 'WebSweeper'
      : 'How the solver guesses · WebSweeper'}
  </title>
</svelte:head>

<div class="page">
  <Navbar {session} page={route.page} />
  <!-- The board is taken off the page while the text shows, and its keys
       with it: `0` or Shift + N must not act on a game nobody is looking at. -->
  {#if route.page === 'game'}
    <Board {session} />
  {:else}
    <Heuristics section={route.section} />
  {/if}
</div>

<!-- The result lies over the board, so it waits for the board to be back. -->
{#if session.outcome && route.page === 'game'}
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
