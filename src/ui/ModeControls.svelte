<script lang="ts">
  import {
    ASSIST_DESCRIPTIONS,
    ASSIST_LABELS,
    ASSIST_LEVELS,
  } from '../app/assist';
  import { PRESETS } from '../core/boards';
  import {
    defaultMines,
    maxMines,
    MAX_SIZE,
    MIN_MINES,
    minSize,
  } from '../app/modes';
  import type { PresetId } from '../core/boards';
  import { DEFAULT_SAFETY, SAFETY_STEP } from '../app/safety';
  import type { GameSession } from '../app/session.svelte';
  import { START_DESCRIPTIONS, START_LABELS } from '../app/start';
  import { THEME_LABELS, THEMES } from '../app/theme';
  import type { Theme } from '../app/theme';
  import { START_RULES } from '../core/types';
  import type { StartRule } from '../core/types';
  import Icon from './Icon.svelte';
  import {
    darkIcon,
    lightIcon,
    restartIcon,
    systemIcon,
    warningIcon,
  } from './icons';

  interface Props {
    session: GameSession;
    /** Called after a button here has started a new game. */
    onplay?: () => void;
    /** Whether the panel these controls are in is showing. */
    shown?: boolean;
  }

  let { session, onplay, shown = true }: Props = $props();

  const PRESET_BUTTONS: { id: PresetId; label: string }[] = [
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
    const { rows, cols, mines } = PRESETS[id];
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

  // Erasing the records takes two presses: the first only asks, in a dialog
  // of its own over the page.
  let confirming = $state(false);
  /** Whether the records were erased since the panel was opened. */
  let erased = $state(false);
  let question = $state<HTMLDialogElement>();
  /** When the question was asked, on the clock of the events. */
  let askedAt = -Infinity;
  /** An answer by the pointer this soon after the question is a slip. */
  const SLIP_MS = 400;

  function askToErase(event: MouseEvent): void {
    askedAt = event.timeStamp;
    erased = false;
    confirming = true;
  }

  // A native modal dialog, as the help is: it holds the focus, closes on
  // Escape and gives the focus back to the button that asked.
  function show(node: HTMLDialogElement): void {
    node.showModal();
  }

  /**
   * Whether a click is the rest of the double click that asked, or of a
   * double tap: the dialog may come up under the pointer, and no slip is to
   * erase anything. A click made by the keyboard has no such history.
   */
  function slip(event: MouseEvent): boolean {
    return (
      event.detail > 1 ||
      (event.detail > 0 && event.timeStamp - askedAt < SLIP_MS)
    );
  }

  function answer(event: MouseEvent, erase: boolean): void {
    if (slip(event)) return;
    if (erase) session.resetRecords();
    erased = erase;
    question?.close();
  }

  /** A click on the backdrop lands on the dialog element itself: no. */
  function onbackdrop(event: MouseEvent): void {
    if (event.target === event.currentTarget) answer(event, false);
  }

  // A question left open does not wait in a panel that was closed.
  $effect(() => {
    if (!shown) {
      question?.close();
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
    {#each PRESET_BUTTONS as preset (preset.id)}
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

  <!-- Only where the tiles show the risk: no other level goes by the
       weights. The slider runs from safety alone on the left to progress
       alone on the right, so its value is the share of progress. -->
  {#if session.assist === 'full'}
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
      style:--mark={(100 - DEFAULT_SAFETY) / 100}
      aria-valuetext="Safety {session.safety}%, progress {100 -
        session.safety}%"
      title="What the tiles show and hints go by: how much a tile's chance of being safe counts against its chance of proving another tile safe. {DEFAULT_SAFETY}% safety wins the most games; at 100% the risk is the chance of a mine."
      oninput={(event) => session.setSafety(100 - valueOf(event))}
    />
  {/if}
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

<!-- Red, as the one place here that destroys something. -->
<section class="danger-zone">
  <div class="head">
    <h2 id="recordsLabel"><Icon svg={warningIcon} /> Records</h2>
    <button
      type="button"
      class="btn small danger"
      title="Erases every best time and every game counted, on all boards. Asks first."
      aria-haspopup="dialog"
      onclick={askToErase}
    >
      Reset all records
    </button>
  </div>
  <p class="note" role="status">
    {erased
      ? 'All records erased.'
      : 'Your best times and the games you won and lost, kept in this browser.'}
  </p>
</section>

{#if confirming}
  <dialog
    bind:this={question}
    class="confirm"
    role="alertdialog"
    aria-labelledby="eraseTitle"
    aria-describedby="eraseText"
    use:show
    onclose={() => (confirming = false)}
    onclick={onbackdrop}
  >
    <div class="sheet">
      <span class="emblem"><Icon svg={warningIcon} /></span>
      <h2 id="eraseTitle">Erase all records?</h2>
      <p id="eraseText">
        Every best time and every game won and lost, on all boards, will be
        gone. This cannot be undone. Your settings stay.
      </p>
      <div class="answers">
        <!-- First in the dialog, so the focus starts on it. -->
        <button
          type="button"
          class="btn"
          onclick={(event) => answer(event, false)}
        >
          Cancel
        </button>
        <button
          type="button"
          class="btn danger solid"
          onclick={(event) => answer(event, true)}
        >
          Erase all
        </button>
      </div>
    </div>
  </dialog>
{/if}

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

  /* What destroys something has a red frame of its own, not a line above. */
  section.danger-zone {
    padding: 0.625rem 0.75rem 0.75rem;
    border: 1px solid color-mix(in srgb, var(--danger) 45%, transparent);
    border-radius: 12px;
    background-color: color-mix(in srgb, var(--danger) 8%, transparent);
  }

  .danger-zone h2 {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    color: var(--danger);
  }

  p.note {
    margin-top: 0.5rem;
    line-height: 1.4;
  }

  /* Straight under a heading, whose own margin is room enough. */
  .head + p.note {
    margin-top: 0;
  }

  /* The question before the records go: over the whole page. */
  .confirm {
    width: 22rem;
    max-width: calc(100vw - 1.5rem);
    padding: 0;
    border: 1px solid var(--line);
    border-top: 4px solid var(--danger);
    border-radius: 18px;
    background-color: var(--surface);
    color: var(--text);
    box-shadow: var(--shadow);
  }

  .confirm::backdrop {
    background-color: rgb(4 8 16 / 55%);
  }

  /* The padding is on the sheet, so that a click on the dialog element
     itself can only be one on the backdrop. */
  .sheet {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 1.25rem;
    text-align: center;
  }

  .emblem {
    display: inline-flex;
    color: var(--danger);
    font-size: 1.75rem;
  }

  .confirm h2 {
    margin-top: 0.5rem;
    font-size: 1.125rem;
    font-weight: 700;
    letter-spacing: normal;
    text-transform: none;
    color: var(--text);
  }

  .confirm p {
    margin-top: 0.5rem;
    color: var(--muted);
    font-size: 0.9375rem;
    line-height: 1.4;
  }

  .answers {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.5rem;
    width: 100%;
    margin-top: 1.25rem;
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
