<script lang="ts">
  import { onDestroy } from 'svelte';
  import { GameSession } from './app/session.svelte';
  import Board from './ui/Board.svelte';
  import Navbar from './ui/Navbar.svelte';
  import ResultModal from './ui/ResultModal.svelte';

  const session = new GameSession();
  onDestroy(() => session.dispose());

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

<style>
  .page {
    display: flex;
    flex-direction: column;
    height: 100dvh;
    background-color: #007bff;
  }
</style>
