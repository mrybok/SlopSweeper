<script lang="ts">
  import { onDestroy } from 'svelte';
  import { GameSession } from './app/session.svelte';
  import Board from './ui/Board.svelte';

  const session = new GameSession();
  onDestroy(() => session.dispose());

  // What an unexplored tile is worth: the solver's figure once it has one,
  // the plain ratio before the first move.
  const residual = $derived.by(() => {
    if (session.solver !== null) return session.solver.residual;
    const { rows, cols, mines } = session.config;
    return mines / (rows * cols);
  });

  function onkeydown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || event.repeat) return;
    const target = event.target instanceof Element ? event.target : null;
    // Enter keeps its usual meaning in controls; a tile is not one of those.
    const inControl =
      target?.closest('input, select, textarea, button, a') != null &&
      target.closest('[data-index]') === null;
    if (!inControl) session.requestHint();
  }
</script>

<svelte:window {onkeydown} />

<div class="page">
  <nav class="navbar navbar-dark bg-dark border-bottom border-light">
    <div class="container-fluid text-light">
      <span class="navbar-brand">WebSweeper</span>
      <span>{session.timeText}</span>
      <span>Mines: {session.minesRemaining}</span>
      <span>
        {residual === null ? '–' : `${Math.round(residual * 100)}%`}
      </span>
      <button
        type="button"
        class="btn btn-outline-light btn-sm"
        onclick={() => session.newGame()}
      >
        New game
      </button>
    </div>
  </nav>
  <Board {session} />
</div>

<style>
  .page {
    display: flex;
    flex-direction: column;
    height: 100dvh;
    background-color: #007bff;
  }
</style>
