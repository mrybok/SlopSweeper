<script lang="ts">
  import { CLOSED, FLAGGED, MINE } from '../core/types';
  import Icon from './Icon.svelte';
  import { flagIcon, mineIcon } from './icons';

  interface Props {
    index: number;
    row: number;
    col: number;
    /** The tile as the player sees it: 0–8, `CLOSED`, `FLAGGED` or `MINE`. */
    cell: number;
    /**
     * The figure the tile is shaded by, from 0 (open it) to 1: the chance of
     * a mine, or that chance weighed against progress (`riskFigure`). `NaN`
     * when unknown or not to be shown.
     */
    risk: number;
    /** Whether `risk` is weighed against progress, not the plain chance. */
    weighed: boolean;
    /** Whether the tile touches an open number. */
    onFrontier: boolean;
    /** Whether the risk is given as a figure, not only as a shade. */
    showPercent: boolean;
    hint: boolean;
    /** Whether the keyboard is on this tile: the board's one stop for Tab. */
    current: boolean;
    /** The mine that ended the game. */
    exploded: boolean;
  }

  let {
    index,
    row,
    col,
    cell,
    risk,
    weighed,
    onFrontier,
    showPercent,
    hint,
    current,
    exploded,
  }: Props = $props();

  const NUMBER_COLOURS = [
    '',
    '#007bff',
    '#dc3545',
    '#28a745',
    '#17a2b8',
    '#6610f2',
    '#fd7e14',
    '#e83e8c',
    '#20c997',
  ];

  // A closed, unflagged tile with a known risk is shaded by it.
  const rated = $derived(cell === CLOSED && !Number.isNaN(risk));
  const percent = $derived(Math.round(risk * 100));
  // The plain chance is the same for every tile away from the numbers, and
  // the top bar has it. Weighed against progress, those tiles differ.
  const figure = $derived(rated && showPercent && (onFrontier || weighed));
  const background = $derived(
    cell === CLOSED && hint
      ? 'rgb(0, 0, 255)'
      : rated
        ? `rgb(${Math.round(risk * 255)}, 0, 0)`
        : null,
  );
  // After a loss the mines are laid open, as the numbers are.
  const raised = $derived(cell === CLOSED || cell === FLAGGED);

  const label = $derived.by(() => {
    const where = `Row ${row + 1}, column ${col + 1}`;
    if (cell === FLAGGED) return `${where}, flagged`;
    if (cell === MINE) return `${where}, mine`;
    if (cell === 0) return `${where}, open, empty`;
    if (cell > 0) return `${where}, open, ${cell}`;
    if (!rated || !showPercent) return `${where}, closed`;
    return weighed
      ? `${where}, closed, risk ${percent}%`
      : `${where}, closed, ${percent}% mine`;
  });
</script>

<button
  type="button"
  class={[
    'tile btn',
    raised ? 'btn-dark border-light' : 'btn-light border-dark',
    { exploded },
  ]}
  data-index={index}
  tabindex={current ? 0 : -1}
  aria-label={label}
  style:background-color={background}
  style:color={cell > 0 ? NUMBER_COLOURS[cell] : null}
>
  {#if cell > 0}
    <span class="fw-bold">{cell}</span>
  {:else if cell === FLAGGED}
    <Icon svg={flagIcon} />
  {:else if cell === MINE}
    <Icon svg={mineIcon} />
  {:else if figure}
    <span class="chance">{percent}</span>
  {/if}
</button>

<style>
  .tile {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    padding: 0;
    overflow: hidden;
    border-radius: 0;
    font-size: inherit;
    line-height: 1;
    /* The board repaints whole; fading 900 tiles is noise. */
    transition: none;
    /* Taps answer at once and a long press does not select or open a menu. */
    touch-action: manipulation;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }

  /* Where the keyboard is: a ring that shows on a black tile, a red one and
     an open one alike, lifted so that the neighbours do not hide it. */
  .tile:focus-visible {
    position: relative;
    z-index: 1;
    outline: 3px solid #ffc107;
    outline-offset: -3px;
    box-shadow: inset 0 0 0 4px #212529;
  }

  /* Smaller than the numbers, as in the original, but never unreadable on
     a crowded board. */
  .chance {
    font-size: max(0.6em, min(1em, 12px));
  }

  .tile.exploded {
    background-color: #dc3545;
  }
</style>
