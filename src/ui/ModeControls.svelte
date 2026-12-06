<script lang="ts">
  import { tick } from 'svelte';
  import {
    ASSIST_DESCRIPTIONS,
    ASSIST_LABELS,
    ASSIST_LEVELS,
  } from '../app/assist';
  import {
    defaultMines,
    maxMines,
    MAX_SIZE,
    MIN_MINES,
    minSize,
    MODES,
  } from '../app/modes';
  import type { PresetId } from '../app/modes';
  import { DEFAULT_SAFETY, SAFETY_STEP } from '../app/safety';
  import type { GameSession } from '../app/session.svelte';
  import { START_DESCRIPTIONS, START_LABELS } from '../app/start';
  import { THEME_LABELS, THEMES } from '../app/theme';
  import type { Theme } from '../app/theme';
  import { START_RULES } from '../core/types';
  import type { StartRule } from '../core/types';
  import Icon from './Icon.svelte';
  import { darkIcon, lightIcon, restartIcon, systemIcon } from './icons';

  interface Props {
    session: GameSession;
    /** Called after a button here has started a new game. */
    onplay?: () => void;
    /** Whether the panel these controls are in is showing. */
    shown?: boolean;
  }

  let { session, onplay, shown = true }: Props = $props();

  const PRESETS: { id: PresetId; label: string }[] = [
    { id: 'easy', label: 'Easy' },
    { id: 'normal', label: 'Normal' },
    { id: 'difficult', label: 'Difficult' },
  ];

  const THEME_ICONS: Readonly<Record<Theme, string>> = {
    system: systemIcon,
    light: lightIcon,
    dark: darkIcon,
  };

  /** A preset's size, as a tooltip. */
  function describe(id: PresetId): string {
    const { rows, cols, mines } = MODES[id];
    return `${rows} × ${cols}, ${mines} mines`;
  }

  // Which button is lit is the session's to say (`session.mode`), and the
  // sliders show the board in play: the session remembers both between visits.
  const mode = $derived(session.mode);
  const rows = $derived(session.config.rows);
  const cols = $derived(session.config.cols);
  const mines = $derived(session.config.mines);

  function choosePreset(id: PresetId): void {
    session.playPreset(id);
    onplay?.();
  }

  function restart(): void {
    session.newGame();
    onplay?.();
  }

  function resize(nextRows: number, nextCols: number): void {
    session.playCustom({
      rows: nextRows,
      cols: nextCols,
      mines: defaultMines(nextRows, nextCols),
    });
  }

  function setMines(next: number): void {
    session.playCustom({ rows, cols, mines: next });
  }

  /** Another rule for the first click is another board: a new game. */
  function chooseStart(start: StartRule): void {
    if (start === session.start) return;
    session.setStart(start);
    onplay?.();
  }

  // Erasing the records takes two presses: the first only asks. The button
  // that erases is not where the first was, so a double click erases nothing.
  let confirming = $state(false);
  /** Whether the records were erased since the panel was opened. */
  let erased = $state(false);
  let resetButton = $state<HTMLButtonElement>();
  let question = $state<HTMLElement>();

  /** Shows the question, or puts it away again. */
  async function askToErase(event: MouseEvent): Promise<void> {
    // The second click of a double click: the question stays.
    if (event.detail > 1) return;
    confirming = !confirming;
    erased = false;
    // It may open below the edge of a panel that scrolls.
    await tick();
    question?.scrollIntoView({ block: 'nearest' });
  }

  async function answer(erase: boolean): Promise<void> {
    if (erase) session.resetRecords();
    erased = erase;
    confirming = false;
    await tick();
    resetButton?.focus();
  }

  // A question left open does not wait in a panel that was closed.
  $effect(() => {
    if (!shown) {
      confirming = false;
      erased = false;
    }
  });

  const valueOf = (event: Event): number =>
    Number((event.currentTarget as HTMLInputElement).value);
</script>

<section>
  <div class="head">
    <h2 id="boardLabel">Board</h2>
    <span class="note">{rows} × {cols}, {mines} mines</span>
    <button
      type="button"
      class="btn small"
      title="Start over on this board (Shift + N)"
      onclick={restart}
    >
      <Icon svg={restartIcon} /> New game
    </button>
  </div>
  <div class="segmented" role="group" aria-labelledby="boardLabel">
    {#each PRESETS as preset (preset.id)}
      <button
        type="button"
        aria-pressed={mode === preset.id}
        title={describe(preset.id)}
        onclick={() => choosePreset(preset.id)}
      >
        {preset.label}
      </button>
    {/each}
    <button
      type="button"
      aria-pressed={mode === 'custom'}
      title="Choose the size and the number of mines"
      onclick={() => session.chooseCustom()}
    >
      Custom
    </button>
  </div>

  {#if mode === 'custom'}
    <div class="sizes">
      <label for="rowRange">Rows</label>
      <input
        id="rowRange"
        class="range"
        type="range"
        min={minSize(session.start)}
        max={MAX_SIZE}
        step="1"
        value={rows}
        oninput={(event) => resize(valueOf(event), cols)}
      />
      <label for="rowRange" class="value">{rows}</label>

      <label for="columnRange">Columns</label>
      <input
        id="columnRange"
        class="range"
        type="range"
        min={minSize(session.start)}
        max={MAX_SIZE}
        step="1"
        value={cols}
        oninput={(event) => resize(rows, valueOf(event))}
      />
      <label for="columnRange" class="value">{cols}</label>

      <label for="mineRange">Mines</label>
      <input
        id="mineRange"
        class="range"
        type="range"
        min={MIN_MINES}
        max={maxMines(rows, cols, session.start)}
        step="1"
        value={mines}
        oninput={(event) => setMines(valueOf(event))}
      />
      <label for="mineRange" class="value">{mines}</label>
    </div>
  {/if}
</section>

<section>
  <div class="head">
    <h2 id="startLabel"><span aria-hidden="true">🍀</span> First click</h2>
  </div>
  <div class="segmented" role="group" aria-labelledby="startLabel">
    {#each START_RULES as start (start)}
      <button
        type="button"
        aria-pressed={session.start === start}
        title="{START_DESCRIPTIONS[start]} Changing it starts a new game."
        onclick={() => chooseStart(start)}
      >
        {START_LABELS[start]}
      </button>
    {/each}
  </div>
  <p class="note">{START_DESCRIPTIONS[session.start]}</p>
</section>

<section>
  <div class="head">
    <h2 id="assistLabel">Solver help</h2>
  </div>
  <div class="segmented" role="group" aria-labelledby="assistLabel">
    {#each ASSIST_LEVELS as level (level)}
      <button
        type="button"
        aria-pressed={session.assist === level}
        title={ASSIST_DESCRIPTIONS[level]}
        onclick={() => session.setAssist(level)}
      >
        {ASSIST_LABELS[level]}
      </button>
    {/each}
  </div>
  <p class="note">{ASSIST_DESCRIPTIONS[session.assist]}</p>

  <!-- The slider runs from safety alone on the left to progress alone on the
       right, so its value is the share of progress. -->
  <div class="weights">
    <label for="safetyRange">Safety {session.safety}%</label>
    <label for="safetyRange">Progress {100 - session.safety}%</label>
  </div>
  <input
    id="safetyRange"
    class="range marked"
    type="range"
    min="0"
    max="100"
    step={SAFETY_STEP}
    value={100 - session.safety}
    disabled={session.assist === 'off'}
    style:--mark={(100 - DEFAULT_SAFETY) / 100}
    aria-valuetext="Safety {session.safety}%, progress {100 - session.safety}%"
    title="What the tiles show and hints go by: how much a tile's chance of being safe counts against its chance of proving another tile safe. {DEFAULT_SAFETY}% safety wins the most games; 100% shows the plain chance of a mine."
    oninput={(event) => session.setSafety(100 - valueOf(event))}
  />
</section>

<section>
  <div class="head">
    <h2 id="themeLabel">Theme</h2>
  </div>
  <div class="segmented" role="group" aria-labelledby="themeLabel">
    {#each THEMES as theme (theme)}
      <button
        type="button"
        aria-pressed={session.theme === theme}
        title={theme === 'system'
          ? 'Light or dark, as your device is set'
          : `Always ${theme}`}
        onclick={() => session.setTheme(theme)}
      >
        <Icon svg={THEME_ICONS[theme]} />
        {THEME_LABELS[theme]}
      </button>
    {/each}
  </div>
</section>

<section>
  <div class="head">
    <h2 id="recordsLabel">Records</h2>
    <button
      bind:this={resetButton}
      type="button"
      class="btn small"
      title="Erases every best time and every game counted, on all boards. Asks first."
      aria-expanded={confirming}
      aria-controls="eraseQuestion"
      onclick={askToErase}
    >
      Reset all records
    </button>
  </div>
  {#if confirming}
    <div
      bind:this={question}
      class="confirm"
      role="group"
      aria-labelledby="eraseQuestion"
    >
      <p id="eraseQuestion" class="note">
        Erase every best time and every game won and lost, on all boards? This
        cannot be undone. Your settings stay.
      </p>
      <button type="button" class="btn small" onclick={() => answer(false)}>
        Cancel
      </button>
      <button
        type="button"
        class="btn small danger"
        onclick={() => answer(true)}
      >
        Erase all
      </button>
    </div>
  {:else}
    <p class="note" role="status">
      {erased
        ? 'All records erased.'
        : 'Your best times and the games you won and lost, kept in this browser.'}
    </p>
  {/if}
</section>

<style>
  section + section {
    margin-top: 1rem;
    padding-top: 1rem;
    border-top: 1px solid var(--line);
  }

  .head {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 1.75rem;
    margin-bottom: 0.5rem;
  }

  h2 {
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--muted);
  }

  .note {
    color: var(--muted);
    font-size: 0.8125rem;
  }

  .head .note {
    margin-right: auto;
    white-space: nowrap;
  }

  /* A heading with only a button beside it: the button at the far end. */
  .head h2:has(+ .btn) {
    margin-right: auto;
  }

  /* The question, and under it the two answers. */
  .confirm {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.5rem;
  }

  .confirm .note {
    flex-basis: 100%;
  }

  p.note {
    margin-top: 0.5rem;
    line-height: 1.4;
  }

  /* Straight under a heading, whose own margin is room enough. */
  .head + p.note,
  .confirm p.note {
    margin-top: 0;
  }

  /* A slider between its name and its value. */
  .sizes {
    display: grid;
    grid-template-columns: auto 1fr 2ch;
    align-items: center;
    gap: 0.25rem 0.75rem;
    margin-top: 0.75rem;
    font-size: 0.875rem;
  }

  .value {
    font-variant-numeric: tabular-nums;
    font-weight: 600;
    text-align: right;
  }

  .weights {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
    margin-top: 0.75rem;
    font-size: 0.875rem;
    font-weight: 600;
    white-space: nowrap;
  }

  /* A notch on the track at the weight the slider starts from. The thumb's
     middle travels from half a thumb inside one end to half a thumb inside
     the other, and the notch has to stand where it would. */
  .marked {
    --at: calc(var(--thumb) / 2 + (100% - var(--thumb)) * var(--mark) - 1px);
    --track: linear-gradient(
      to right,
      var(--line) var(--at),
      var(--muted) var(--at),
      var(--muted) calc(var(--at) + 2px),
      var(--line) calc(var(--at) + 2px)
    );
  }
</style>
