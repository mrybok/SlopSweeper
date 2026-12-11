<script lang="ts">
  import { CLOSED, MINE } from '../../core/types';
  import type { BoardView } from '../../core/types';
  import FigureBoard from './FigureBoard.svelte';
  import { ENDGAME, letterOf, shownIn, whereIs } from './positions';

  // The 4×4 position in which the least likely mine is not the best tile to
  // open: the position, the five layouts that fit it, and what opening A or
  // B first comes to in each. A tile pointed at shows what it would show in
  // every layout; a layout pointed at lays its mines on the position and
  // marks its column in the two lines of play.

  interface Props {
    /** What the picture in its place says, for a screen reader. */
    alt: string;
  }

  let { alt }: Props = $props();

  const at = ENDGAME;
  const { A, B } = at.named as { A: number; B: number };
  const marks = Object.fromEntries(
    Object.entries(at.named).map(([letter, tile]) => [tile, letter]),
  );
  const count = at.fits.length;

  /** The closed tile of the position pointed at. */
  let tile = $state<number | null>(null);
  /** The layout pointed at, by its place among the five. */
  let layout = $state<number | null>(null);

  /** The position with a layout's mines laid open on it. */
  function withMines(fit: Uint8Array): BoardView {
    const cells = at.view.cells.slice();
    fit.forEach((mine, index) => {
      if (mine === 1) cells[index] = MINE;
    });
    return { ...at.view, cells };
  }

  /** A layout, and in it what the tile pointed at would show if opened. */
  function layoutView(fit: Uint8Array): BoardView {
    const view = withMines(fit);
    if (tile !== null) view.cells[tile] = shownIn(at, fit, tile) ?? MINE;
    return view;
  }

  function wording(fit: Uint8Array, place: number): string {
    const mines = [...fit.keys()]
      .filter((index) => fit[index] === 1 && at.view.cells[index] === CLOSED)
      .map((index) => whereIs(at.view, index));
    return `Layout ${place + 1} of ${count}: mines in ${mines.join('; ')}`;
  }

  const percentOf = (index: number): number =>
    Math.round(at.solver.probabilities[index]! * 100);

  const caption = $derived.by(() => {
    if (layout !== null) return `Layout ${layout + 1} of the ${count}`;
    if (tile === null) return 'Chance of a mine, in percent';
    const letter = letterOf(at, tile);
    const name = letter ?? `The tile in ${whereIs(at.view, tile)}`;
    const shown = at.fits.map((fit) => shownIn(at, fit, tile!));
    const mines = shown.filter((number) => number === null).length;
    const different = [...new Set(shown.filter((number) => number !== null))];
    different.sort((one, other) => one - other);
    const numbers = different.map(
      (number) =>
        `shows ${number} in ${shown.filter((one) => one === number).length}`,
    );
    const parts = [...(mines > 0 ? [`a mine in ${mines}`] : []), ...numbers];
    return `${name}: ${parts.join(', ')}`;
  });

  interface Chip {
    /** The first and the last layout it holds for, counted from 0. */
    from: number;
    to: number;
    kind: 'won' | 'lost' | 'told';
    text: string;
  }

  interface Play {
    letter: string;
    risk: string;
    wins: number;
    lines: Chip[][];
    note: string;
  }

  // The two lines of play, by layout, in the order `ENDGAME.fits` has them
  // in. `positions.test.ts` holds what is said here against the search.
  const plays: Play[] = [
    {
      letter: 'A',
      risk: `the least likely mine: ${percentOf(A)}%`,
      wins: at.wins.A,
      lines: [
        [
          { from: 0, to: 0, kind: 'lost', text: '✕ mine' },
          {
            from: 1,
            to: 4,
            kind: 'told',
            text: 'safe, and shows a 1 in all four: nothing is learned',
          },
        ],
        [
          { from: 1, to: 2, kind: 'won', text: '✓ won' },
          { from: 3, to: 4, kind: 'lost', text: '✕ lost' },
        ],
      ],
      note: 'B or C has to be guessed next, and each is a mine in two of the four.',
    },
    {
      letter: 'B',
      risk: `a mine twice as often: ${percentOf(B)}%`,
      wins: at.wins.B,
      lines: [
        [
          { from: 0, to: 0, kind: 'told', text: 'shows 1' },
          { from: 1, to: 2, kind: 'told', text: 'shows 2' },
          { from: 3, to: 4, kind: 'lost', text: '✕ mine' },
        ],
        [
          { from: 0, to: 0, kind: 'won', text: '✓ won' },
          { from: 1, to: 2, kind: 'won', text: '✓ won' },
        ],
      ],
      note: 'A 1 leaves one layout. After a 2, C is safe, and its number tells the two apart.',
    },
  ];

  const holds = (chip: Chip, place: number): boolean =>
    chip.from <= place && place <= chip.to;
</script>

<figure class="endgame" aria-label={alt}>
  <div class="about">
    <p class="fig-title">The position</p>
    <FigureBoard
      label="The position"
      view={layout === null ? at.view : withMines(at.fits[layout]!)}
      risks={layout === null ? at.solver.probabilities : null}
      {marks}
      size={38}
      start={A}
      onactive={(pointed) => {
        tile = pointed;
      }}
    />
    <p class="fig-muted caption">{caption}</p>
  </div>
  <div class="by-layout">
    <p class="fig-title">The five layouts that fit it, all equally likely</p>
    <div class="five">
      {#each at.fits as fit, place (place)}
        <!-- Pointed at, a layout is laid on the position: the keyboard has
             to be able to point too. -->
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <div
          class={['layout', { on: layout === place }]}
          role="img"
          tabindex="0"
          aria-label={wording(fit, place)}
          onpointerenter={() => {
            layout = place;
          }}
          onpointerleave={() => {
            layout = null;
          }}
          onfocus={() => {
            layout = place;
          }}
          onblur={() => {
            layout = null;
          }}
        >
          <FigureBoard
            label=""
            view={layoutView(fit)}
            exploded={tile !== null && fit[tile] === 1 ? tile : null}
            ringed={tile}
            size={22}
            idle
          />
        </div>
      {/each}
    </div>
  </div>

  {#each plays as play (play.letter)}
    <div class="about play">
      <p class="who">
        <span class="fig-badge">{play.letter}</span>
        <strong>Open {play.letter} first</strong>
      </p>
      <p class="fig-muted">{play.risk}</p>
      <p class="wins">
        <strong>{play.wins} of {count}</strong>
        <span class="fig-muted">layouts won</span>
      </p>
    </div>
    <div class="by-layout play">
      {#each play.lines as line, row (row)}
        <div class="five chips">
          {#each line as chip (chip.from)}
            <span
              class={[
                'chip',
                chip.kind,
                {
                  on: layout !== null && holds(chip, layout),
                  off: layout !== null && !holds(chip, layout),
                },
              ]}
              style:grid-column="{chip.from + 1} / {chip.to + 2}"
            >
              {chip.text}
            </span>
          {/each}
        </div>
      {/each}
      <p class="fig-muted note">{play.note}</p>
    </div>
  {/each}
</figure>

<style>
  .endgame {
    display: grid;
    grid-template-columns: 11.5rem minmax(0, 1fr);
    gap: 0 1.5rem;
    margin: 0;
  }

  .about p,
  .by-layout p {
    margin: 0;
  }

  .caption {
    min-height: 2.8em;
    margin-top: 0.5rem !important;
  }

  /* The layouts, and under each what a line of play comes to in it. */
  .five {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 0 0.75rem;
  }

  .layout {
    padding: 3px;
    margin: -3px;
    border-radius: 8px;
    outline: 2px solid transparent;
  }

  .layout.on,
  .layout:focus-visible {
    outline-color: var(--accent);
  }

  .play {
    margin-top: 0.9rem;
    padding-top: 0.9rem;
    border-top: 1px solid var(--line);
  }

  .who {
    display: flex;
    gap: 0.45rem;
    align-items: center;
    font-size: 0.875rem;
  }

  .wins {
    display: flex;
    flex-wrap: wrap;
    gap: 0 0.4rem;
    align-items: baseline;
    margin-top: 0.5rem !important;
  }

  .wins strong {
    font-size: 1.5rem;
  }

  .chips + .chips {
    margin-top: 6px;
  }

  /* What a tile is in the layouts under it. Each says it in words: the
     colour is not the only sign. */
  .chip {
    display: grid;
    place-items: center;
    min-height: 24px;
    padding: 2px 6px;
    border: 1px solid transparent;
    border-radius: 5px;
    font-size: 0.75rem;
    font-weight: 600;
    line-height: 1.25;
    text-align: center;
  }

  .chip.won {
    background-color: var(--tile-safe);
    color: var(--tile-text);
  }

  .chip.lost {
    background-color: var(--tile-hot);
    color: var(--tile-text);
  }

  .chip.told {
    border-color: var(--line-strong);
    background-color: var(--sunken);
    color: var(--text);
  }

  /* With a layout pointed at, what holds for it stands out. */
  .chip.off {
    opacity: 0.35;
  }

  .chip.on {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .note {
    margin-top: 0.5rem !important;
  }

  /* On a narrow page each part is above what belongs to it. */
  @container (max-width: 620px) {
    .endgame {
      grid-template-columns: minmax(0, 1fr);
    }

    .by-layout {
      margin-top: 0.9rem;
    }

    .by-layout.play {
      padding-top: 0;
      border-top: 0;
    }

    .five {
      gap: 0 0.4rem;
    }
  }

  /* In a contrast theme of the device (`app.css`): won is filled with the
     theme's mark for what is chosen, lost has the colour of its text turned
     over, and what a tile only tells keeps the ground. */
  @media (forced-colors: active) {
    .chip {
      /* Left to the browser, words on a fill get a patch of the page's
         ground under them. */
      forced-color-adjust: none;
      border-color: CanvasText;
    }

    .chip.told {
      border-color: CanvasText;
      background-color: Canvas;
      color: CanvasText;
    }

    /* The line round a layout is there only for the one pointed at: one
       that is not seen would be drawn. */
    .layout {
      outline-style: none;
    }

    .layout.on,
    .layout:focus-visible {
      outline: 2px solid Highlight;
    }

    .chip.won {
      background-color: Highlight;
      color: HighlightText;
    }

    .chip.lost {
      background-color: CanvasText;
      color: Canvas;
    }
  }
</style>
