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

  // A closed, unflagged tile with a known risk is shaded by it.
  const rated = $derived(cell === CLOSED && !Number.isNaN(risk));
  const percent = $derived(Math.round(risk * 100));
  // The plain chance is the same for every tile away from the numbers, and
  // the top bar has it. Weighed against progress, those tiles differ.
  const figure = $derived(rated && showPercent && (onFrontier || weighed));
  // After a loss the mines are laid open, as the numbers are.
  const closed = $derived(cell === CLOSED || cell === FLAGGED);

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

<!-- The shade itself is made in the styles below, from `--risk`: a number
     says what the tile is worth in either theme, a colour would not. -->
<button
  type="button"
  class={[
    'tile',
    cell > 0 && `n${cell}`,
    {
      closed,
      rated,
      // Exactly nothing: the solver has proven the tile safe.
      safe: rated && risk === 0,
      hint: cell === CLOSED && hint,
      flagged: cell === FLAGGED,
      mine: cell === MINE,
      exploded,
    },
  ]}
  data-index={index}
  tabindex={current ? 0 : -1}
  aria-label={label}
  style:--risk={rated ? Math.round(risk * 1000) / 1000 : null}
>
  {#if cell > 0}
    {cell}
  {:else if cell === FLAGGED}
    <Icon svg={flagIcon} />
  {:else if cell === MINE}
    <Icon svg={mineIcon} />
  {:else if figure}
    <span class="chance">{percent}</span>
  {/if}
</button>

<style>
  /* An open tile: part of the floor, with a hairline to its right and below. */
  .tile {
    display: grid;
    place-items: center;
    min-width: 0;
    min-height: 0;
    padding: 0;
    overflow: hidden;
    border: 0;
    border-radius: 0;
    background: none;
    box-shadow: inset -1px -1px 0 var(--grid);
    color: var(--text);
    font-size: 1.12em;
    font-weight: 800;
    line-height: 1;
    cursor: default;
    /* Taps answer at once and a long press does not select or open a menu. */
    touch-action: manipulation;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }

  /* A closed tile stands on the floor like a key: a little smaller than its
     place, with rounded corners, a lit top edge and a shaded bottom one. The
     gap is a transparent border, so a click in it still lands on the tile. */
  .tile.closed {
    border: clamp(0.5px, calc(var(--tile) * 0.04), 3px) solid transparent;
    border-radius: clamp(2px, calc(var(--tile) * 0.2), 12px);
    background-color: var(--tile-closed);
    background-clip: padding-box;
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 16%),
      inset 0 calc(var(--tile) * -0.06) 0 rgb(0 0 0 / 16%);
    color: var(--tile-text);
    font-size: 1em;
    font-weight: 600;
    cursor: pointer;
  }

  /* The riskier, the redder, by way of purple: the hues between the two
     ends keep more colour than a straight line from grey to red would. Low
     risks are where the choices are made, so the shade climbs a little
     faster there. */
  .tile.rated {
    background-color: color-mix(
      in oklch,
      var(--tile-closed),
      var(--tile-hot) calc(pow(var(--risk), 0.8) * 100%)
    );
  }

  .tile.safe {
    background-color: var(--tile-safe);
  }

  .tile.flagged {
    background-color: var(--tile-flagged);
    box-shadow:
      inset 0 0 0 1px var(--grid),
      inset 0 calc(var(--tile) * -0.06) 0 rgb(0 0 0 / 8%);
    color: var(--flag);
  }

  /* The tile a hint points at is lit like the bulb that asked for it. */
  .tile.hint {
    background-color: var(--tile-hint);
    color: var(--on-tile-hint);
    font-weight: 800;
    animation: glow 1.1s ease-in-out infinite alternate;
  }

  @keyframes glow {
    to {
      background-color: var(--tile-hint-glow);
      box-shadow:
        inset 0 0 0 calc(var(--tile) * 0.07) rgb(255 255 255 / 75%),
        inset 0 calc(var(--tile) * -0.06) 0 rgb(0 0 0 / 16%);
    }
  }

  @media (hover: hover) {
    .tile.closed:hover {
      filter: brightness(1.14);
    }
  }

  .tile.closed:active {
    filter: brightness(0.9);
  }

  .n1 {
    color: var(--n1);
  }

  .n2 {
    color: var(--n2);
  }

  .n3 {
    color: var(--n3);
  }

  .n4 {
    color: var(--n4);
  }

  .n5 {
    color: var(--n5);
  }

  .n6 {
    color: var(--n6);
  }

  .n7 {
    color: var(--n7);
  }

  .n8 {
    color: var(--n8);
  }

  .tile.mine {
    color: var(--mine);
  }

  .tile.exploded {
    background-color: var(--danger);
    color: #ffffff;
  }

  /* Where the keyboard is: a ring that shows on every shade a tile can
     take, lifted so that the neighbours do not hide it. It is thinner on a
     small tile, which it would otherwise fill. */
  .tile:focus-visible {
    --ring: clamp(1.5px, calc(var(--tile) * 0.06), 3px);
    position: relative;
    z-index: 1;
    outline: var(--ring) solid var(--focus-ring);
    outline-offset: calc(var(--ring) * -1);
    box-shadow: inset 0 0 0 calc(var(--ring) * 1.7) var(--focus-edge);
    animation: none;
  }

  /* Smaller than the numbers, as in the original, but never unreadable on
     a crowded board. */
  .chance {
    font-size: max(0.6em, min(1em, 12px));
    font-variant-numeric: tabular-nums;
  }

  @media (prefers-reduced-motion: reduce) {
    .tile.hint {
      animation: none;
    }
  }
</style>
