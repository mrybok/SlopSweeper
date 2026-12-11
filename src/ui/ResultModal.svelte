<script lang="ts">
  import { ASSIST_LABELS } from '../app/assist';
  import { modeName } from '../app/modes';
  import { winRate } from '../app/results';
  import type { GameSession, Outcome } from '../app/session.svelte';
  import { START_LABELS } from '../app/start';
  import { formatTime } from '../app/time';
  import { focus } from './actions';
  import { JUDGING, NOT_COUNTED, tallyText, verdictText } from './format';
  import Icon from './Icon.svelte';
  import { sadIcon, starIcon, trophyIcon, viewIcon } from './icons';

  interface Props {
    session: GameSession;
    /** How the game ended. The modal exists only while there is one. */
    outcome: Outcome;
  }

  let { session, outcome }: Props = $props();

  const won = $derived(outcome.status === 'won');
  const config = $derived(session.config);
  const title = $derived(won ? 'You won' : 'Game over');
  /** The share won of the games this one is counted with. */
  const rate = $derived(winRate(outcome.tally));

  /**
   * What the solver makes of the move that lost the game, in words; `null`
   * while it is still looked at, and where there is nothing to say.
   */
  const verdict = $derived(
    outcome.verdict === null || outcome.verdict === 'pending'
      ? null
      : verdictText(outcome.verdict),
  );

  /** Games with a hint and games without are kept apart. */
  const withHints = $derived(outcome.hinted ? 'with hints' : 'without hints');

  /**
   * Whether the result has been put aside to look at the board, which it
   * lies over. What is left is a strip along the bottom of the screen.
   */
  let aside = $state(false);
</script>

<!-- No way to dismiss it but its buttons, as in the original. The wrapper
     lets clicks through, so the top bar stays usable. -->
<div class={['veil', { aside }]}>
  {#if aside}
    <div
      class={['strip', won ? 'won' : 'lost']}
      role="dialog"
      aria-labelledby="resultTitle"
    >
      <span class="emblem"><Icon svg={won ? trophyIcon : sadIcon} /></span>
      <h2 id="resultTitle">{title}</h2>
      <span class="figure">{formatTime(outcome.timeMs)}</span>
      <button type="button" class="btn" onclick={() => (aside = false)}>
        Result
      </button>
      <button
        type="button"
        class="btn primary"
        use:focus
        onclick={() => session.newGame()}
      >
        Play again
      </button>
    </div>
  {:else}
    <div
      class={['card', won ? 'won' : 'lost']}
      role="dialog"
      aria-labelledby="resultTitle"
    >
      <span class="emblem"><Icon svg={won ? trophyIcon : sadIcon} /></span>
      <h2 id="resultTitle">{title}</h2>
      <p class="time figure">{formatTime(outcome.timeMs)}</p>
      {#if outcome.isNewBest}
        <p class="badge"><Icon svg={starIcon} /> New best time</p>
      {/if}
      {#if outcome.cheated}
        <p class="remark">😛 {NOT_COUNTED}</p>
      {/if}
      {#if outcome.verdict !== null}
        <!-- It may come a moment after the result: read out when it does,
             and in room that was kept for it. -->
        <p class="verdict" aria-live="polite">
          {#if verdict === null}
            {JUDGING}
          {:else}
            <strong>{verdict.title}</strong>
            {verdict.detail}
          {/if}
        </p>
      {/if}

      <dl class="facts">
        <dt>Board</dt>
        <dd>
          <span class="mode">{modeName(config)}</span>
          {config.rows} × {config.cols}, {config.mines} mines
        </dd>
        <dt>First click</dt>
        <dd>{START_LABELS[session.start]}</dd>
        <dt>Solver help</dt>
        <dd>{ASSIST_LABELS[outcome.assist]}</dd>
        <!-- Of this game alone: nothing keeps the number. -->
        <dt>Hints used</dt>
        <dd class="figure">{outcome.hints === 0 ? 'None' : outcome.hints}</dd>
        <dt>Best time</dt>
        <dd>
          <span class="figure">
            {outcome.bestMs === null ? '–' : formatTime(outcome.bestMs)}
          </span>
          <button
            type="button"
            class="btn small"
            aria-label="Reset best time"
            title="Forgets the best time for this board, first click and level of solver help, {withHints}"
            disabled={outcome.bestMs === null}
            onclick={() => session.resetBestTime()}
          >
            Reset
          </button>
        </dd>
        <dt>Games won</dt>
        <dd>
          <span class="figure">{tallyText(outcome.tally)}</span>
          <button
            type="button"
            class="btn small"
            aria-label="Reset games won"
            title="Forgets the games won and lost on this board with this first click and level of solver help, {withHints}"
            disabled={rate === null}
            onclick={() => session.resetTally()}
          >
            Reset
          </button>
        </dd>
      </dl>
      {#if rate !== null}
        <!-- Won against lost, at a glance; the figures above say the same. -->
        <div class="split" aria-hidden="true" style:--won="{rate * 100}%"></div>
      {/if}

      <div class="buttons">
        <button
          type="button"
          class="btn"
          title="Puts the result aside, to look at the board"
          onclick={() => (aside = true)}
        >
          <Icon svg={viewIcon} /> View board
        </button>
        <button
          type="button"
          class="btn primary"
          use:focus
          onclick={() => session.newGame()}
        >
          Play again
        </button>
      </div>
    </div>
  {/if}
</div>

<style>
  /* Dims the board a little under the result. Below the top bar, which
     keeps its own colours and its buttons. */
  .veil {
    position: fixed;
    inset: 0;
    z-index: 20;
    display: grid;
    place-items: center;
    padding: 0.75rem;
    background-color: color-mix(in srgb, var(--page) 45%, transparent);
    pointer-events: none;
  }

  .veil.aside {
    place-items: end center;
    background: none;
  }

  .card,
  .strip {
    border: 1px solid var(--line);
    background-color: var(--surface);
    box-shadow: var(--shadow);
    pointer-events: auto;
  }

  .won {
    --tone: var(--success);
    --emblem: var(--gold);
  }

  .lost {
    --tone: var(--danger);
    --emblem: var(--danger);
  }

  .card {
    display: flex;
    flex-direction: column;
    align-items: center;
    width: min(21rem, 100%);
    max-height: 100%;
    padding: 1.5rem 1.25rem 1.25rem;
    overflow-y: auto;
    border-top: 4px solid var(--tone);
    border-radius: 18px;
    text-align: center;
    animation: rise 0.2s ease-out;
  }

  @keyframes rise {
    from {
      opacity: 0;
      transform: translateY(0.5rem) scale(0.98);
    }
  }

  .emblem {
    display: inline-flex;
    color: var(--emblem);
  }

  .card .emblem {
    font-size: 2.25rem;
  }

  .card h2 {
    margin-top: 0.5rem;
    font-size: 1.375rem;
    font-weight: 800;
    letter-spacing: -0.01em;
  }

  .figure {
    font-variant-numeric: tabular-nums;
  }

  .time {
    font-size: 2.5rem;
    font-weight: 800;
    letter-spacing: -0.02em;
    line-height: 1.2;
  }

  .badge {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    margin-top: 0.25rem;
    padding: 0.2rem 0.7rem;
    border-radius: 2rem;
    background-color: color-mix(in srgb, var(--gold) 18%, transparent);
    color: var(--gold-text);
    font-size: 0.875rem;
    font-weight: 700;
  }

  .remark {
    margin-top: 0.25rem;
    color: var(--muted);
    font-size: 0.875rem;
  }

  /* Room for its name and two lines under it from the start: when it comes
     after the result, no button moves from under the pointer. */
  .verdict {
    min-height: calc(3 * 1.4em);
    margin-top: 0.5rem;
    color: var(--muted);
    font-size: 0.875rem;
    line-height: 1.4;
    text-wrap: balance;
  }

  .verdict strong {
    display: block;
    color: var(--text);
    font-weight: 700;
  }

  .facts {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0.5rem 1rem;
    align-items: center;
    width: 100%;
    margin-top: 1rem;
    padding-top: 1rem;
    border-top: 1px solid var(--line);
    font-size: 0.9375rem;
    text-align: left;
  }

  .facts dt {
    color: var(--muted);
  }

  .facts dd {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.5rem;
    min-height: 1.75rem;
    font-weight: 600;
    text-align: right;
  }

  /* A bar in two parts: the games won, then the games lost. */
  .split {
    flex: none;
    width: 100%;
    height: 0.375rem;
    margin-top: 0.625rem;
    border-radius: 1rem;
    background: linear-gradient(
      to right,
      var(--success) var(--won),
      var(--danger) var(--won)
    );
  }

  .mode {
    padding: 0.1rem 0.45rem;
    border-radius: 6px;
    background-color: var(--sunken);
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.05em;
  }

  .buttons {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.5rem;
    width: 100%;
    margin-top: 1.25rem;
  }

  /* The result put aside: one line at the bottom of the screen. */
  .strip {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    max-width: 100%;
    padding: 0.5rem 0.5rem 0.5rem 0.9rem;
    border-left: 4px solid var(--tone);
    border-radius: 14px;
    white-space: nowrap;
  }

  .strip h2 {
    min-width: 0;
    overflow: hidden;
    font-weight: 700;
    text-overflow: ellipsis;
  }

  .strip .figure {
    margin-right: 0.25rem;
    color: var(--muted);
    font-weight: 600;
  }

  @media (prefers-reduced-motion: reduce) {
    .card {
      animation: none;
    }
  }
</style>
