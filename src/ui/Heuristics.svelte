<script lang="ts">
  import { untrack } from 'svelte';
  import { GAME_HASH, withSectionLinks } from '../app/route';
  import { focus } from './actions';
  import Icon from './Icon.svelte';
  import { backIcon } from './icons';

  /** The id of the heading to show, or `null` for the top of the text. */
  let { section }: { section: string | null } = $props();

  /** The text as HTML, once it has been fetched. */
  let html = $state<string | null>(null);
  let failed = $state(false);
  let page = $state<HTMLElement>();
  let article = $state<HTMLElement>();
  /** Draws the figures of the text, once the code for them has come. */
  let draw = $state<
    ((text: HTMLElement, done: () => void) => () => void) | null
  >(null);
  /** Whether the figures are all drawn, and the text has its full height. */
  let drawn = $state(false);

  // The text is `docs/heuristics.md`, turned into HTML when the app is built
  // (`build/markdown.ts`). It is fetched when first asked for, so that the
  // game does not carry it. So are its figures, which bring the solver with
  // them: the game has its own in the worker.
  Promise.all([
    import('../../docs/heuristics.md'),
    import('./figures/mount'),
  ]).then(
    ([text, figures]) => {
      html = withSectionLinks(text.default);
      draw = figures.drawFigures;
    },
    () => {
      failed = true;
    },
  );

  // The pictures are left empty in the HTML, and drawn here by the app
  // itself: a figure at a time, so the text shows before they are counted.
  $effect(() => {
    if (html === null || article === undefined || draw === null) return;
    const text = article;
    const figures = draw;
    return untrack(() =>
      figures(text, () => {
        drawn = true;
      }),
    );
  });

  // The page scrolls inside itself (the top bar stays put), so the browser
  // does not take it to the heading an address names: that is done here,
  // once the text is on the page and again whenever another one is asked for.
  $effect(() => {
    if (html === null || page === undefined) return;
    const heading = section === null ? null : document.getElementById(section);
    if (heading && page.contains(heading)) {
      heading.scrollIntoView();
    } else {
      page.scrollTop = 0;
    }
  });

  // A figure drawn above a heading moves it down, so a heading that was
  // asked for is found again once the text has its full height.
  $effect(() => {
    if (!drawn || page === undefined) return;
    const asked = untrack(() => section);
    const heading = asked === null ? null : document.getElementById(asked);
    if (heading && page.contains(heading)) heading.scrollIntoView();
  });
</script>

<!-- The keys that scroll go to whatever has the focus: this, when shown. -->
<main
  bind:this={page}
  class="page"
  tabindex="-1"
  use:focus={{ preventScroll: true }}
>
  <div class="column">
    <a class="btn small back" href={GAME_HASH}>
      <Icon svg={backIcon} /> Back to the game
    </a>
    {#if html !== null}
      <!-- Made from a file of this repository when the app is built, never
           from anything a player enters. -->
      <article bind:this={article}>{@html html}</article>
    {:else if failed}
      <p role="alert">The text could not be loaded. Check the connection.</p>
    {:else}
      <p class="wait">Loading…</p>
    {/if}
  </div>
</main>

<style>
  /* Takes the room the board has, and scrolls inside it. */
  .page {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    outline: none;
  }

  /* As wide as the diagrams are drawn. */
  .column {
    max-width: calc(760px + 2.5rem);
    margin: 0 auto;
    padding: 1.25rem 1.25rem 4rem;
  }

  .back {
    text-decoration: none;
  }

  .wait {
    margin-top: 1.5rem;
    color: var(--muted);
  }

  article {
    margin-top: 1.5rem;
    overflow-wrap: break-word;
  }

  /* The text comes as HTML, so its elements are styled from here. */
  article :global {
    h1 {
      font-size: 1.75rem;
      font-weight: 700;
      letter-spacing: -0.01em;
    }

    h2 {
      margin-top: 2.75rem;
      padding-bottom: 0.4rem;
      border-bottom: 1px solid var(--line);
      font-size: 1.3125rem;
      font-weight: 700;
    }

    h3 {
      margin-top: 2rem;
      font-size: 1.0625rem;
      font-weight: 700;
    }

    /* A heading that was asked for lands a little below the top bar. */
    h1,
    h2,
    h3 {
      scroll-margin-top: 1rem;
    }

    p,
    ul,
    pre,
    img,
    .scroll {
      margin-top: 1rem;
    }

    ul {
      padding-left: 1.4rem;
    }

    li + li,
    li > ul {
      margin-top: 0.35rem;
    }

    a {
      color: var(--accent);
      text-underline-offset: 0.15em;
    }

    strong {
      font-weight: 700;
    }

    code {
      padding: 0.1em 0.35em;
      border: 1px solid var(--line);
      border-radius: 6px;
      background-color: var(--sunken);
      font-family:
        ui-monospace, 'Cascadia Mono', 'Segoe UI Mono', Menlo, Consolas,
        monospace;
      font-size: 0.85em;
    }

    pre {
      padding: 0.85rem 1rem;
      overflow-x: auto;
      border: 1px solid var(--line);
      border-radius: var(--radius);
      background-color: var(--sunken);
      line-height: 1.6;
    }

    pre code {
      padding: 0;
      border: 0;
      background: none;
    }

    /* A name in a table is not broken at its hyphen. */
    td code {
      white-space: nowrap;
    }

    /* Which of a picture's two versions shows is said in `app.css`. */
    img {
      display: block;
      max-width: 100%;
      height: auto;
      border-radius: var(--radius);
    }

    /* A table scrolls sideways where the screen is too narrow for it. */
    .scroll {
      overflow-x: auto;
      border: 1px solid var(--line);
      border-radius: var(--radius);
      background-color: var(--surface);
    }

    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.875rem;
    }

    th,
    td {
      padding: 0.5rem 0.75rem;
      border-bottom: 1px solid var(--line);
      text-align: left;
      vertical-align: top;
    }

    th {
      background-color: var(--sunken);
      font-weight: 600;
    }

    tr:last-child > td {
      border-bottom: 0;
    }

    /* Two views of the game side by side: they share the width, however
       narrow, and do not scroll. */
    table:has(img),
    table:has(.figure) {
      table-layout: fixed;
    }

    td > img {
      margin-top: 0;
    }

    /* A figure the app draws itself (`figures/`) is a card, and what it
       holds is sized from the card's own width. */
    .figure {
      margin-top: 1rem;
      padding: 1rem 1.25rem;
      border: 1px solid var(--line);
      border-radius: var(--radius);
      background-color: var(--surface);
      font-size: 0.8125rem;
      line-height: 1.4;
      container-type: inline-size;
    }

    /* In a table it has the cell for a frame. */
    td > .figure {
      margin-top: 0;
      padding: 0;
      border: 0;
      background: none;
    }

    /* What the figures have in common: the line over a part, the quieter
       text, and the letter a tile is called by. */
    .fig-title {
      margin: 0 0 0.75rem;
      font-weight: 600;
    }

    .fig-muted {
      color: var(--muted);
    }

    .fig-badge {
      display: inline-grid;
      flex: none;
      place-items: center;
      width: 1.35rem;
      height: 1.35rem;
      border-radius: 50%;
      background-color: var(--text);
      color: var(--surface);
      font-size: 0.75rem;
      font-weight: 700;
    }
  }
</style>
