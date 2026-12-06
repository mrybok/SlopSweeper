<script lang="ts">
  import {
    ASSIST_DESCRIPTIONS,
    ASSIST_LABELS,
    ASSIST_LEVELS,
  } from '../app/assist';
  import {
    bestTimeKey,
    clampConfig,
    defaultMines,
    maxMines,
    MAX_SIZE,
    MIN_MINES,
    MIN_SIZE,
    MODES,
    presetConfig,
  } from '../app/modes';
  import type { PresetId } from '../app/modes';
  import { DEFAULT_SAFETY, SAFETY_STEP } from '../app/safety';
  import type { GameSession } from '../app/session.svelte';
  import type { BoardConfig } from '../core/types';

  interface Props {
    session: GameSession;
    /** Called after a preset has started a new game. */
    onpreset?: () => void;
  }

  let { session, onpreset }: Props = $props();

  type Mode = PresetId | 'custom';

  const PRESETS: { id: PresetId; label: string }[] = [
    { id: 'easy', label: 'EASY' },
    { id: 'normal', label: 'NORMAL' },
    { id: 'difficult', label: 'DIFFICULT' },
  ];

  /** A preset's size, as a tooltip. */
  function describe(id: PresetId): string {
    const { rows, cols, mines } = MODES[id];
    return `${rows} × ${cols}, ${mines} mines`;
  }

  /** The preset the session's board matches, or custom if none does. */
  function modeOf(): Mode {
    const key = bestTimeKey(session.config);
    return (
      PRESETS.find(({ id }) => bestTimeKey(MODES[id]) === key)?.id ?? 'custom'
    );
  }

  // Which button is lit. Kept apart from the board itself, so that custom
  // stays selected even while its sliders happen to match a preset.
  let mode = $state<Mode>(modeOf());
  const initial = currentConfig();
  let rows = $state(initial.rows);
  let cols = $state(initial.cols);
  let mines = $state(initial.mines);

  function currentConfig(): BoardConfig {
    return session.config;
  }

  function choosePreset(id: PresetId): void {
    mode = id;
    // Difficult lies along the longer side of the window as it is right now.
    const landscape = window.innerWidth >= window.innerHeight;
    session.newGame(presetConfig(id, landscape));
    onpreset?.();
  }

  /** Shows the sliders, set to the board in play. The game goes on. */
  function chooseCustom(): void {
    if (mode === 'custom') return;
    mode = 'custom';
    ({ rows, cols, mines } = currentConfig());
  }

  function start(): void {
    ({ rows, cols, mines } = clampConfig({ rows, cols, mines }));
    session.newGame({ rows, cols, mines });
  }

  function resize(nextRows: number, nextCols: number): void {
    rows = nextRows;
    cols = nextCols;
    mines = defaultMines(nextRows, nextCols);
    start();
  }

  function setMines(next: number): void {
    mines = next;
    start();
  }

  const valueOf = (event: Event): number =>
    Number((event.currentTarget as HTMLInputElement).value);
</script>

<div class="row g-2">
  {#each PRESETS as preset (preset.id)}
    <div class="col-6 col-md-3 d-grid">
      <button
        type="button"
        class={['btn btn-outline-light btn-lg', { active: mode === preset.id }]}
        aria-pressed={mode === preset.id}
        title={describe(preset.id)}
        onclick={() => choosePreset(preset.id)}
      >
        {preset.label}
      </button>
    </div>
  {/each}
  <div class="col-6 col-md-3 d-grid">
    <button
      type="button"
      class={['btn btn-outline-light btn-lg', { active: mode === 'custom' }]}
      aria-pressed={mode === 'custom'}
      title="Choose the size and the number of mines"
      onclick={chooseCustom}
    >
      CUSTOM
    </button>
  </div>
</div>

<!-- On a screen too narrow for both, the buttons drop below their label. -->
<div class="d-flex flex-wrap align-items-center gap-2 mt-2 text-light">
  <span id="assistLabel" class="text-nowrap">Solver help:</span>
  <div
    class="btn-group btn-group-sm flex-grow-1"
    role="group"
    aria-labelledby="assistLabel"
  >
    {#each ASSIST_LEVELS as level (level)}
      <button
        type="button"
        class={[
          'btn btn-outline-light text-nowrap px-1',
          { active: session.assist === level },
        ]}
        aria-pressed={session.assist === level}
        title={ASSIST_DESCRIPTIONS[level]}
        onclick={() => session.setAssist(level)}
      >
        {ASSIST_LABELS[level]}
      </button>
    {/each}
  </div>
</div>

<!-- The slider runs from safety alone on the left to progress alone on the
     right, so its value is the share of progress. -->
<div class="d-flex flex-wrap align-items-center gap-2 mt-2 text-light">
  <label for="safetyRange" class="text-nowrap">
    Safety {session.safety}%
  </label>
  <input
    id="safetyRange"
    class="form-range weights"
    type="range"
    min="0"
    max="100"
    step={SAFETY_STEP}
    list="safetyDefault"
    value={100 - session.safety}
    disabled={session.assist === 'off'}
    aria-valuetext="Safety {session.safety}%, progress {100 - session.safety}%"
    title="What the tiles show and hints go by: how much a tile's chance of being safe counts against its chance of proving another tile safe. {DEFAULT_SAFETY}% safety wins the most games; 100% shows the plain chance of a mine."
    oninput={(event) => session.setSafety(100 - valueOf(event))}
  />
  <datalist id="safetyDefault">
    <option value={100 - DEFAULT_SAFETY}></option>
  </datalist>
  <label for="safetyRange" class="text-nowrap">
    Progress {100 - session.safety}%
  </label>
</div>

{#if mode === 'custom'}
  <div class="row g-3 mt-0 text-light">
    <div class="col-4">
      <div class="d-flex justify-content-between">
        <label for="rowRange">Rows:</label>
        <label for="rowRange">{rows}</label>
      </div>
      <input
        id="rowRange"
        class="form-range"
        type="range"
        min={MIN_SIZE}
        max={MAX_SIZE}
        step="1"
        value={rows}
        oninput={(event) => resize(valueOf(event), cols)}
      />
    </div>
    <div class="col-4">
      <div class="d-flex justify-content-between">
        <label for="columnRange">Columns:</label>
        <label for="columnRange">{cols}</label>
      </div>
      <input
        id="columnRange"
        class="form-range"
        type="range"
        min={MIN_SIZE}
        max={MAX_SIZE}
        step="1"
        value={cols}
        oninput={(event) => resize(rows, valueOf(event))}
      />
    </div>
    <div class="col-4">
      <div class="d-flex justify-content-between">
        <label for="bombRange">Bombs:</label>
        <label for="bombRange">{mines}</label>
      </div>
      <input
        id="bombRange"
        class="form-range"
        type="range"
        min={MIN_MINES}
        max={maxMines(rows, cols)}
        step="1"
        value={mines}
        oninput={(event) => setMines(valueOf(event))}
      />
    </div>
  </div>
{/if}

<style>
  /* Between its two labels, taking what they leave. */
  .weights {
    flex: 1 1 8rem;
    width: auto;
  }
</style>
