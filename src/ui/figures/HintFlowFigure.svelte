<script lang="ts">
  import FigureBoard from './FigureBoard.svelte';
  import {
    ENDGAME,
    HINT_STEPS,
    hintExamples,
    letterOf,
    percent,
  } from './positions';
  import type { HintExample, HintStep } from './positions';

  // How a hint is chosen: four questions, asked in order, and what the hint
  // is at the first that is answered with yes. Each has a position that it
  // decides, shown as the game shows it, with the hint lit. A step pointed
  // at shows its position, and stays until another is.

  interface Props {
    /** What the picture in its place says, for a screen reader. */
    alt: string;
  }

  let { alt }: Props = $props();

  interface Step {
    /** The question; the last step is what is left. */
    ask: string;
    /** The hint, where the answer is yes. */
    take: string;
    why: string;
    /** What the position shown for it is. */
    example: string;
  }

  const STEPS: Readonly<Record<HintStep, Step>> = {
    untouched: {
      ask: 'Is the board untouched?',
      take: 'A corner',
      why: 'the best first click under the Safe tile rule',
      example: 'A new game',
    },
    proven: {
      ask: 'Does the solver prove a tile safe?',
      take: 'That tile',
      why: 'no risk, and what it shows can only help',
      example: 'A game with tiles proven safe',
    },
    few: {
      ask: 'Are at most 1,000 layouts left?',
      take: 'The tile that wins the most layouts',
      why: 'found by trying every line of play',
      example: 'A small game near its end',
    },
    many: {
      ask: 'Otherwise',
      take: 'The tile with the best score',
      why: 'seven parts safety, one part progress (the slider)',
      example: 'A game three moves in',
    },
  };

  const examples = hintExamples();
  const last = HINT_STEPS.length - 1;

  /** The step whose position shows: the one last pointed at. */
  let chosen = $state<HintStep>('untouched');
  const position = $derived(examples[chosen]);
  const hint = $derived(position.hints[0]!);

  const count = (layouts: bigint): string => layouts.toLocaleString('en-US');

  function hinted(of: HintExample): string {
    const letter = letterOf(of, of.hints[0]!);
    return letter === null ? 'the tile lit yellow' : `tile ${letter}`;
  }

  function said(step: HintStep): string {
    const of = examples[step];
    switch (step) {
      case 'untouched':
        return `Nothing is open, so every tile is a mine in ${percent(of.solver.probabilities[0]!)}% of the layouts. The figures are the risk, which is lowest in the corners. The hint is a corner.`;
      case 'proven':
        return `The solver proves ${of.solver.safe.length} tiles safe (green). The hint is one of them.`;
      case 'few':
        return `${count(of.layouts)} layouts fit, so every line of play is tried. The hint is ${hinted(of)}: opened first, it wins ${ENDGAME.wins.B} of the ${count(of.layouts)}.`;
      case 'many':
        return `${count(of.layouts)} layouts fit, far too many to try. The hint is ${hinted(of)}, the tile with the best score.`;
    }
  }

  function onclick(event: MouseEvent): void {
    // Not every browser gives a clicked button the focus.
    const step = event.currentTarget as HTMLElement;
    if (document.activeElement !== step) step.focus({ preventScroll: true });
  }
</script>

<figure class="flow" aria-label={alt}>
  <ol class="steps">
    {#each HINT_STEPS as step, at (step)}
      {@const text = STEPS[step]}
      <li>
        <button
          type="button"
          class={['step', { lit: step === chosen }]}
          aria-pressed={step === chosen}
          onpointerenter={() => {
            chosen = step;
          }}
          onfocus={() => {
            chosen = step;
          }}
          {onclick}
        >
          <span class="ask">{text.ask}</span>
          <span class="take">
            <span class="fig-muted">{at < last ? 'yes' : ''} →</span>
            <strong>{text.take}</strong>
          </span>
          <span class="why fig-muted">{text.why}</span>
        </button>
        {#if at < last}
          <p class="no fig-muted" aria-hidden="true">↓ no</p>
        {/if}
      </li>
    {/each}
  </ol>
  <div class="example">
    <p class="fig-title">{STEPS[chosen].example}</p>
    <div class="room">
      <FigureBoard
        label="{STEPS[chosen].example}, with its hint"
        view={position.view}
        risks={position.risks}
        weighed={position.weighed}
        {hint}
        marks={Object.fromEntries(
          Object.entries(position.named).map(([letter, tile]) => [
            tile,
            letter,
          ]),
        )}
        size={position.view.cols > 4 ? 30 : 48}
        idle
      />
    </div>
    <p class="fig-muted said">{said(chosen)}</p>
  </div>
</figure>

<style>
  .flow {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 1rem 1.75rem;
    align-items: start;
    margin: 0;
  }

  .example {
    width: min(270px, 100cqw);
  }

  /* On a narrow page the position is above the steps that choose it. */
  @container (max-width: 620px) {
    .flow {
      grid-template-columns: minmax(0, 1fr);
    }

    .example {
      order: -1;
      margin: 0 auto;
    }
  }

  .steps {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .steps li {
    margin: 0;
  }

  /* A step is a button, so that the keyboard and a tap can point at it. */
  .step {
    display: grid;
    gap: 0.15rem;
    width: 100%;
    padding: 0.55rem 0.8rem 0.6rem;
    border: 1px solid var(--line);
    border-radius: 10px;
    background-color: var(--sunken);
    color: inherit;
    text-align: left;
    cursor: default;
  }

  .step.lit {
    border-color: var(--accent);
    background-color: var(--accent-soft);
    box-shadow: 0 0 0 1px var(--accent);
  }

  .step:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .ask {
    font-size: 0.875rem;
    font-weight: 600;
  }

  .take {
    display: flex;
    flex-wrap: wrap;
    gap: 0 0.4rem;
    font-size: 0.875rem;
  }

  .no {
    margin: 0.15rem 0 0.15rem 1.5rem;
  }

  /* As tall as the largest of the positions, so that the smaller one moves
     nothing below it. */
  .room {
    display: grid;
    place-items: center;
    aspect-ratio: 1;
  }

  .said {
    min-height: 5.6em;
    margin: 0.6rem 0 0;
  }

  /* In a contrast theme of the device (`app.css`) the step pointed at has
     a broad line of the theme's mark for what is chosen: its ground and
     its shadow are not there. */
  @media (forced-colors: active) {
    .step.lit {
      border-color: Highlight;
      outline: 2px solid Highlight;
      outline-offset: -1px;
    }
  }
</style>
