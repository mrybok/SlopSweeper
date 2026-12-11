<script lang="ts">
  import { CLOSED, FLAGGED, MINE, isCovered } from '../core/types';
  import { riskStyle } from './format';
  import type { Joined } from './groups';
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
    /**
     * How the tile is joined to the tiles beside it that show the same
     * figure, with which it is drawn as one slab; `null` for a tile on its
     * own.
     */
    group: Joined | null;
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
    group,
    hint,
    current,
    exploded,
  }: Props = $props();

  // A closed, unflagged tile with a known risk is shaded by it.
  const rated = $derived(cell === CLOSED && !Number.isNaN(risk));
  const percent = $derived(Math.round(risk * 100));
  // Every rated tile shows its figure. A group has one figure, on the one
  // tile that carries it.
  const figure = $derived(rated && (group === null || group.label !== null));
  // After a loss the mines are laid open, as the numbers are.
  const closed = $derived(isCovered(cell));

  const label = $derived.by(() => {
    const where = `Row ${row + 1}, column ${col + 1}`;
    if (cell === FLAGGED) return `${where}, flagged`;
    if (cell === MINE) return `${where}, mine`;
    if (cell === 0) return `${where}, open, empty`;
    if (cell > 0) return `${where}, open, ${cell}`;
    if (!rated) return `${where}, closed`;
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
      shaded: rated,
      // Exactly nothing: the solver has proven the tile safe.
      safe: rated && risk === 0,
      hint: cell === CLOSED && hint,
      joined: group !== null,
      jt: group?.top,
      jr: group?.right,
      jb: group?.bottom,
      jl: group?.left,
      ctl: group?.topLeft,
      ctr: group?.topRight,
      cbl: group?.bottomLeft,
      cbr: group?.bottomRight,
      anchor: group != null && group.label !== null,
      flagged: cell === FLAGGED,
      mine: cell === MINE,
      exploded,
    },
  ]}
  data-index={index}
  tabindex={current ? 0 : -1}
  aria-label={label}
  style:--risk={rated ? riskStyle(risk) : null}
  style:--dx={group?.label?.right ?? null}
  style:--dy={group?.label?.down ?? null}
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
    --gap: clamp(0.5px, calc(var(--tile) * 0.04), 3px);
    --radius: clamp(2px, calc(var(--tile) * 0.2), 12px);
    --lit: 1px;
    --drop: calc(var(--tile) * -0.06);
    /* Whether the tile is joined to the one above, right, below, left. */
    --jt: 0;
    --jr: 0;
    --jb: 0;
    --jl: 0;
    border: var(--gap) solid transparent;
    border-radius: var(--radius);
    background-color: var(--tile-closed);
    background-clip: padding-box;
    box-shadow:
      inset 0 var(--lit) 0 var(--tile-lit),
      inset 0 var(--drop) 0 var(--tile-drop);
    color: var(--tile-text);
    font-size: 1em;
    font-weight: 600;
    cursor: pointer;
  }

  /* The riskier, the redder: `.shaded` in `app.css` makes the shade from
     `--risk`. */
  .tile.rated {
    background-color: var(--shade);
  }

  .tile.safe {
    background-color: var(--tile-safe);
  }

  .tile.flagged {
    background-color: var(--tile-flagged);
    box-shadow:
      inset 0 0 0 1px var(--grid),
      inset 0 calc(var(--tile) * -0.06) 0 var(--tile-drop-faint);
    color: var(--flag);
  }

  /* Tiles side by side that show the same figure are one slab: no gap
     between them, no corner where they meet, and one lit and one shaded
     edge for the whole of it. */
  .tile.jt {
    --jt: 1;
    --lit: 0px;
    border-top-width: 0;
    border-top-left-radius: 0;
    border-top-right-radius: 0;
  }

  .tile.jr {
    --jr: 1;
    border-right-width: 0;
    border-top-right-radius: 0;
    border-bottom-right-radius: 0;
  }

  .tile.jb {
    --jb: 1;
    --drop: 0px;
    border-bottom-width: 0;
    border-bottom-left-radius: 0;
    border-bottom-right-radius: 0;
  }

  .tile.jl {
    --jl: 1;
    border-left-width: 0;
    border-top-left-radius: 0;
    border-bottom-left-radius: 0;
  }

  .tile.ctl {
    --ctl: 1;
  }

  .tile.ctr {
    --ctr: 1;
  }

  .tile.cbl {
    --cbl: 1;
  }

  .tile.cbr {
    --cbr: 1;
  }

  /* A line runs round the slab, just inside its edge. Each tile draws its
     own part: its sides that are the slab's, and, where the slab turns
     inwards at one of its corners, the bend that joins the lines of the two
     tiles beside it. */
  .tile.joined {
    position: relative;
  }

  .tile.joined::after {
    --frame: clamp(1px, calc(var(--tile) * 0.035), 2px);
    --seam: clamp(1px, calc(var(--tile) * 0.03), 2px);
    --inner: calc(var(--radius) - var(--gap));
    --bend: calc(var(--gap) + var(--frame));
    --line: linear-gradient(var(--tile-frame), var(--tile-frame));
    --gapped: linear-gradient(var(--floor), var(--floor));
    content: '';
    position: absolute;
    inset: 0;
    border: 0 solid var(--tile-frame);
    /* The slab's line on the sides that are its own. On a side shared with
       the tile to the right or below, the seam that tells the two apart. */
    border-width: calc(var(--frame) * (1 - var(--jt)))
      calc(var(--frame) * (1 - var(--jr)) + var(--seam) * var(--jr))
      calc(var(--frame) * (1 - var(--jb)) + var(--seam) * var(--jb))
      calc(var(--frame) * (1 - var(--jl)));
    border-radius: calc(var(--inner) * (1 - max(var(--jt), var(--jl))))
      calc(var(--inner) * (1 - max(var(--jt), var(--jr))))
      calc(var(--inner) * (1 - max(var(--jb), var(--jr))))
      calc(var(--inner) * (1 - max(var(--jb), var(--jl))));
    /* Per corner at which the slab turns inwards: the bend's piece across,
       its piece down, and the floor in the corner itself, where the gap
       between the slab and the tile it turns round would be. */
    background-image:
      var(--line), var(--line), var(--gapped), var(--line), var(--line),
      var(--gapped), var(--line), var(--line), var(--gapped), var(--line),
      var(--line), var(--gapped);
    background-repeat: no-repeat;
    /* Measured from the tile's own edge, whatever line lies along it. */
    background-origin: border-box;
    background-position:
      left 0 top var(--gap),
      left var(--gap) top 0,
      left 0 top 0,
      right 0 top var(--gap),
      right var(--gap) top 0,
      right 0 top 0,
      left 0 bottom var(--gap),
      left var(--gap) bottom 0,
      left 0 bottom 0,
      right 0 bottom var(--gap),
      right var(--gap) bottom 0,
      right 0 bottom 0;
    background-size:
      calc(var(--bend) * var(--ctl, 0)) calc(var(--frame) * var(--ctl, 0)),
      calc(var(--frame) * var(--ctl, 0)) calc(var(--gap) * var(--ctl, 0)),
      calc(var(--gap) * var(--ctl, 0)) calc(var(--gap) * var(--ctl, 0)),
      calc(var(--bend) * var(--ctr, 0)) calc(var(--frame) * var(--ctr, 0)),
      calc(var(--frame) * var(--ctr, 0)) calc(var(--gap) * var(--ctr, 0)),
      calc(var(--gap) * var(--ctr, 0)) calc(var(--gap) * var(--ctr, 0)),
      calc(var(--bend) * var(--cbl, 0)) calc(var(--frame) * var(--cbl, 0)),
      calc(var(--frame) * var(--cbl, 0)) calc(var(--gap) * var(--cbl, 0)),
      calc(var(--gap) * var(--cbl, 0)) calc(var(--gap) * var(--cbl, 0)),
      calc(var(--bend) * var(--cbr, 0)) calc(var(--frame) * var(--cbr, 0)),
      calc(var(--frame) * var(--cbr, 0)) calc(var(--gap) * var(--cbr, 0)),
      calc(var(--gap) * var(--cbr, 0)) calc(var(--gap) * var(--cbr, 0));
    pointer-events: none;
  }

  /* A slab is still so many tiles, each opened on its own: a seam is drawn
     between two of them, once, by the one on the left or above. */
  .tile.jr::after {
    border-right-color: var(--tile-seam);
  }

  .tile.jb::after {
    border-bottom-color: var(--tile-seam);
  }

  /* The slab's one figure may stand on the line between two of its tiles,
     or where four meet: it is moved there from the tile that carries it,
     which lets it out and lifts it over the tiles it reaches onto. A tile
     with no gap on one side has its middle a little to that side. */
  .tile.anchor {
    z-index: 2;
    overflow: visible;
  }

  /* The figure has a patch of the slab's colour under it, so that no seam
     runs through its digits. */
  .tile.anchor .chance {
    position: relative;
    z-index: 1;
    padding: 0.12em 0.3em;
    border-radius: 0.4em;
    background-color: inherit;
    transform: translate(
      calc(var(--tile) * var(--dx) + var(--gap) * (var(--jl) - var(--jr)) / 2),
      calc(var(--tile) * var(--dy) + var(--gap) * (var(--jt) - var(--jb)) / 2)
    );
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
        inset 0 0 0 calc(var(--tile) * 0.07) var(--tile-hint-ring),
        inset 0 calc(var(--tile) * -0.06) 0 var(--tile-drop);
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
    color: var(--on-danger);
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

  /* In a contrast theme of the device no tile is shaded: its figure says
     its risk. The hinted tile keeps a fill, the theme's mark for what is
     chosen, and so does the mine that went off; where the keyboard is, the ring is
     a broad one of the theme's own, since the dark line inside it was a
     shadow. */
  @media (forced-colors: active) {
    /* Not left to the browser, which puts a patch of the page's ground
       under a figure, and takes a fill that an animation gives. */
    .tile.hint,
    .tile.exploded {
      forced-color-adjust: none;
      border-color: Canvas;
      background-color: Highlight;
      box-shadow: none;
      color: HighlightText;
      animation: none;
    }

    .tile:focus-visible {
      outline: calc(var(--ring) * 2) solid Highlight;
      outline-offset: calc(var(--ring) * -2);
    }

    .tile.hint:focus-visible,
    .tile.exploded:focus-visible {
      outline-color: HighlightText;
    }
  }
</style>
