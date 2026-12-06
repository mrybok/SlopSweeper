<script lang="ts">
  import { ASSIST_LABELS } from '../app/assist';
  import { modeName } from '../app/modes';
  import type { GameSession, Outcome } from '../app/session.svelte';
  import { formatTime } from '../app/time';
  import { TIME_NOT_KEPT } from './format';
  import Icon from './Icon.svelte';
  import { sadIcon, starIcon, trophyIcon } from './icons';

  interface Props {
    session: GameSession;
    /** How the game ended. The modal exists only while there is one. */
    outcome: Outcome;
  }

  let { session, outcome }: Props = $props();

  const won = $derived(outcome.status === 'won');
  const config = $derived(session.config);

  function focus(node: HTMLElement): void {
    node.focus();
  }
</script>

<!-- No backdrop and no way to dismiss it but its buttons, as in the original.
     The wrapper lets clicks through, so the navbar stays usable. -->
<div
  class="modal d-block pe-none"
  role="dialog"
  aria-modal="true"
  aria-labelledby="resultTitle"
>
  <div class="modal-dialog modal-dialog-centered">
    <div
      class={['modal-content border', won ? 'border-warning' : 'border-danger']}
    >
      <div
        class={[
          'modal-header align-items-center',
          won
            ? 'border-bottom border-success bg-success text-warning'
            : 'bg-danger text-light',
        ]}
      >
        <h5 id="resultTitle" class="modal-title">
          {won ? 'YOU HAVE WON' : 'GAME OVER'}
        </h5>
        <span class="ms-auto fs-2 lh-1">
          <Icon svg={won ? trophyIcon : sadIcon} />
        </span>
      </div>

      <div
        class={[
          'modal-body',
          won ? 'bg-warning text-success' : 'bg-light text-danger',
        ]}
      >
        {#if outcome.isNewBest}
          <h5 class="text-center"><Icon svg={starIcon} /> New best time</h5>
        {/if}
        {#if won && outcome.cheated}
          <h5 class="text-center">😛 {TIME_NOT_KEPT}</h5>
        {/if}
        <div class="row">
          <h5 class="col-6">Mode:</h5>
          <h5 class="col-6 text-end">{modeName(config)}</h5>
        </div>
        <div class="row">
          <h5 class="col-6">Game size:</h5>
          <h5 class="col-6 text-end">{config.rows} x {config.cols}</h5>
        </div>
        <div class="row">
          <h5 class="col-6">Bombs:</h5>
          <h5 class="col-6 text-end">{config.mines}</h5>
        </div>
        <div class="row">
          <h5 class="col-6">Solver help:</h5>
          <h5 class="col-6 text-end">{ASSIST_LABELS[outcome.assist]}</h5>
        </div>
        <div class="row">
          <h5 class="col-6">Your time:</h5>
          <h5 class="col-6 text-end">{formatTime(outcome.timeMs)}</h5>
        </div>
        <div class="row">
          <h5 class="col-6">Best time:</h5>
          <h5 class="col-6 text-end">{formatTime(outcome.bestMs ?? 0)}</h5>
        </div>
        <div class="d-flex justify-content-end">
          <button
            type="button"
            class={[
              'btn btn-sm',
              won ? 'btn-outline-success' : 'btn-outline-danger',
            ]}
            title="Resets the best time for this board and level of solver help"
            disabled={outcome.bestMs === null}
            onclick={() => session.resetBestTime()}
          >
            Reset
          </button>
        </div>
      </div>

      <div
        class={[
          'modal-footer border-top',
          won ? 'bg-warning border-success' : 'border-danger',
        ]}
      >
        <button
          type="button"
          class={[
            'btn btn-lg w-100',
            won ? 'btn-success text-warning' : 'btn-danger',
          ]}
          use:focus
          onclick={() => session.newGame()}
        >
          PLAY AGAIN
        </button>
      </div>
    </div>
  </div>
</div>
