<script lang="ts">
  import { CLOSED } from '../../core/types';
  import type { BoardView } from '../../core/types';
  import FigureBoard from './FigureBoard.svelte';
  import { patchNeighbours, percent, zeroChance } from './positions';
  import type { Walls } from './positions';

  // Three patches of the expert board: a corner, the middle of a side and
  // the middle of the board, each with the tile opened first and the
  // neighbours that all have to be free of mines for it to open an area.
  // Any other tile of a patch can be pointed at: its neighbours are marked
  // and counted in its place.

  interface Props {
    /** What the picture in its place says, for a screen reader. */
    alt: string;
  }

  let { alt }: Props = $props();

  const SIDE = 5;
  const size = { rows: SIDE, cols: SIDE };
  const patch: BoardView = {
    ...size,
    mines: 0,
    cells: new Int8Array(SIDE * SIDE).fill(CLOSED),
  };

  interface Panel {
    name: string;
    /** The tile opened first. */
    clicked: number;
    walls: Walls;
    /** Measured over 100,000 expert games, not counted here. */
    won: string;
    opened: string;
    areaWon: string;
  }

  const open: Walls = { top: false, right: false, bottom: false, left: false };
  const panels: Panel[] = [
    {
      name: 'A corner',
      clicked: 0,
      walls: { ...open, top: true, left: true },
      won: '35.7% of games won',
      opened: '15.8 tiles',
      areaWon: '43.8% of games won',
    },
    {
      name: 'The middle of a side',
      clicked: 2,
      walls: { ...open, top: true },
      won: '34.3% to 34.4% won',
      opened: '25 to 26 tiles',
      areaWon: '47.8% to 48.0% won',
    },
    {
      name: 'The middle of the board',
      clicked: 12,
      walls: open,
      won: '32.6% won',
      opened: '40.5 tiles',
      areaWon: '49.3% won',
    },
  ];

  /** Per panel, the tile pointed at in its patch. */
  let pointed = $state<(number | null)[]>(panels.map(() => null));

  /** The patch fades out on the sides where the board goes on. */
  function fade(walls: Walls): string {
    const sides: [keyof Walls, string][] = [
      ['top', 'to top'],
      ['right', 'to right'],
      ['bottom', 'to bottom'],
      ['left', 'to left'],
    ];
    const layers = sides
      .filter(([side]) => !walls[side])
      .map(
        ([, towards]) => `linear-gradient(${towards}, #000 72%, transparent)`,
      );
    return layers.length === 0 ? 'none' : layers.join(', ');
  }
</script>

<figure class="first" aria-label={alt}>
  {#each panels as panel, at (panel.name)}
    {@const tile = pointed[at] ?? panel.clicked}
    {@const around = patchNeighbours(size, panel.walls, tile)}
    {@const own = tile === panel.clicked}
    <div class="panel">
      <div
        class={[
          'patch',
          {
            top: panel.walls.top,
            left: panel.walls.left,
          },
        ]}
        style:--fade={fade(panel.walls)}
      >
        <FigureBoard
          label="{panel.name} of the board"
          view={patch}
          hint={tile}
          still
          signs={Object.fromEntries(around.seen.map((seen) => [seen, '?']))}
          size={26}
          start={panel.clicked}
          onactive={(to) => {
            pointed[at] = to;
          }}
        />
      </div>
      <p class="name"><strong>{panel.name}</strong></p>
      <p class="fig-muted">
        {own ? '' : 'this tile: '}{around.count} neighbours
      </p>

      <p class="rule">
        <span class="key tile"></span><strong>Safe tile</strong>
      </p>
      <p class="big">{percent(zeroChance(around.count))}%</p>
      <p class="fig-muted">chance that it opens an area</p>
      <p class={['measured', { away: !own }]}><strong>{panel.won}</strong></p>

      <div class={['area', { away: !own }]}>
        <p class="rule">
          <span class="key area-key"></span><strong>Safe area</strong>
        </p>
        <p class="big">{panel.opened}</p>
        <p class="fig-muted">opened on average</p>
        <p class="measured"><strong>{panel.areaWon}</strong></p>
      </div>
    </div>
  {/each}
</figure>

<style>
  .first {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 1.5rem 1rem;
    margin: 0;
    text-align: center;
  }

  @container (max-width: 520px) {
    .first {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .panel p {
    margin: 0;
  }

  /* A wall of the board is a line; where the board goes on, the patch
     fades out. */
  .patch {
    width: min(130px, 100%);
    margin: 0 auto 0.75rem;
    border: 3px solid transparent;
    mask-image: var(--fade);
    mask-composite: intersect;
  }

  .patch.top {
    border-top-color: var(--line-strong);
  }

  .patch.left {
    border-left-color: var(--line-strong);
  }

  .name {
    font-size: 0.9375rem;
  }

  .rule {
    display: flex;
    gap: 0.4rem;
    justify-content: center;
    align-items: center;
    margin-top: 1rem !important;
  }

  .key {
    width: 10px;
    height: 10px;
    border-radius: 2px;
  }

  .key.tile {
    background-color: var(--series-tile);
  }

  .key.area-key {
    background-color: var(--series-area);
  }

  .big {
    font-size: 1.5rem;
    font-weight: 700;
    line-height: 1.3;
  }

  .measured {
    margin-top: 0.3rem !important;
  }

  .area {
    margin-top: 1rem;
    padding-top: 0.1rem;
    border-top: 1px solid var(--line);
  }

  /* What was measured was measured for the tile the panel is named for:
     with another one pointed at it steps back. */
  .away {
    opacity: 0.35;
  }
</style>
