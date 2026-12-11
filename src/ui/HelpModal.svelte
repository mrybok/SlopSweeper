<script lang="ts">
  import {
    ASSIST_DESCRIPTIONS,
    ASSIST_LABELS,
    ASSIST_LEVELS,
  } from '../app/assist';
  import { onBackdrop, showModal } from './actions';
  import Icon from './Icon.svelte';
  import type { AssistLevel } from '../app/assist';
  import { HEURISTICS_HASH } from '../app/route';
  import {
    bookIcon,
    closeIcon,
    helpIcon,
    hintIcon,
    slidersIcon,
  } from './icons';
  import { modified } from './keys';

  const LEVEL_EMOJI: Readonly<Record<AssistLevel, string>> = {
    off: '🙈',
    hints: '💡',
    chances: '🔢',
    full: '⚖️',
  };

  /** Called when the dialog has closed, however it was closed. */
  let { onclose }: { onclose: () => void } = $props();

  /** A click on the backdrop closes it. */
  function onclick(event: MouseEvent): void {
    if (onBackdrop(event)) (event.currentTarget as HTMLDialogElement).close();
  }

  /** H puts it away again, as it showed it. */
  function onkeydown(event: KeyboardEvent): void {
    if (event.key.toLowerCase() !== 'h' || modified(event) || event.repeat) {
      return;
    }
    (event.currentTarget as HTMLDialogElement).close();
  }

  /** A link to another page of the app must not leave this lying over it. */
  function leave(event: MouseEvent): void {
    (event.currentTarget as Element).closest('dialog')?.close();
  }
</script>

<!-- An emoji that only decorates: kept from screen readers, which would
     read its name out before every heading. -->
{#snippet e(emoji: string)}<span aria-hidden="true">{emoji}</span>{/snippet}

<dialog
  class="dialog help"
  aria-labelledby="helpTitle"
  use:showModal
  {onclose}
  {onclick}
  {onkeydown}
>
  <div class="sheet">
    <header>
      <h2 id="helpTitle">{@render e('🎮')} How to play</h2>
      <form method="dialog">
        <button type="submit" class="icon-btn" aria-label="Close">
          <Icon svg={closeIcon} />
        </button>
      </form>
    </header>

    <div class="body">
      <p>
        {@render e('🎯')} Open every tile that is not a mine. A number says how many
        of the eight tiles around it are mines. The first tile you open is never a
        mine {@render e('🍀')} With <em>First click</em> in the settings on
        <em>Safe area</em>, neither is any tile next to it, so the first click
        always opens an area.
      </p>

      <table>
        <thead>
          <tr>
            <th scope="col"></th>
            <th scope="col">Mouse / keyboard</th>
            <th scope="col">Touch</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">{@render e('👆')} Open a tile</th>
            <td>Click, or <kbd>Space</kbd></td>
            <td>Tap</td>
          </tr>
          <tr>
            <th scope="row">{@render e('🚩')} Flag or unflag</th>
            <td>Right click, or <kbd>F</kbd></td>
            <td>Long press</td>
          </tr>
          <tr>
            <th scope="row">{@render e('💥')} Open around a number</th>
            <td>Double click, or <kbd>Space</kbd> on the number</td>
            <td>Double tap</td>
          </tr>
          <tr>
            <th scope="row">{@render e('💡')} Hint</th>
            <td><kbd>Enter</kbd>, or <Icon svg={hintIcon} /></td>
            <td><Icon svg={hintIcon} /></td>
          </tr>
        </tbody>
      </table>

      <h3>{@render e('⌨️')} Keyboard</h3>
      <table>
        <tbody>
          <tr>
            <th scope="row">{@render e('🧭')} Move from tile to tile</th>
            <td>Arrow keys</td>
          </tr>
          <tr>
            <th scope="row">{@render e('↔️')} Start or end of the row</th>
            <td><kbd>Home</kbd>, <kbd>End</kbd></td>
          </tr>
          <tr>
            <th scope="row">{@render e('↕️')} Top or bottom of the column</th>
            <td><kbd>Page Up</kbd>, <kbd>Page Down</kbd></td>
          </tr>
          <tr>
            <th scope="row">{@render e('📐')} Corners</th>
            <td>
              <kbd>U</kbd> <kbd>I</kbd> the top two, <kbd>J</kbd> <kbd>K</kbd>
              the bottom two
            </td>
          </tr>
          <tr>
            <th scope="row">{@render e('🔦')} Go to the hinted tile</th>
            <td><kbd>T</kbd></td>
          </tr>
          <tr>
            <th scope="row">
              {@render e('🤖')} Have the solver make the next move 😛
            </th>
            <td><kbd>0</kbd></td>
          </tr>
          <tr>
            <th scope="row">{@render e('🔄')} New game</th>
            <td>
              <kbd>Shift</kbd> + <kbd>N</kbd>, or <em>New game</em> in the settings
            </td>
          </tr>
          <tr>
            <th scope="row">{@render e('🎛️')} Show or hide the settings</th>
            <td><kbd>M</kbd>, or <Icon svg={slidersIcon} /></td>
          </tr>
          <tr>
            <th scope="row">
              {@render e('❓')} Show or hide these instructions
            </th>
            <td><kbd>H</kbd>, or <Icon svg={helpIcon} /></td>
          </tr>
          <tr>
            <th scope="row">
              {@render e('📖')} How the solver guesses, and back to the game
            </th>
            <td><kbd>B</kbd>, or <Icon svg={bookIcon} /></td>
          </tr>
        </tbody>
      </table>
      <ul>
        <li>
          <kbd>Space</kbd> and <kbd>F</kbd> act on the tile that has the focus.
          The keys above move it, starting from the top left; <kbd>Tab</kbd> comes
          back to the tile it was on.
        </li>
        <li>
          <kbd>0</kbd> has the solver play for you. It opens every tile that is
          certainly safe. When there is none it shows a hint, and pressed again
          it opens the hinted tile, which may be a mine {@render e('🎲')}. A
          game it was pressed in is marked 😛 and is not counted. It needs
          solver help to be on.
        </li>
        <li>
          Opening around a number works once the flags next to it match the
          number. It opens the other tiles next to it, so a wrong flag loses
          {@render e('💣')}
        </li>
        <li>
          A hint lights one tile up in yellow: a tile that is certainly safe if
          there is one. Otherwise it goes by the level of <em>Solver help</em>.
          With <em>{ASSIST_LABELS.chances}</em> it is a tile least likely to be
          a mine, and of several the one most likely to prove another tile safe.
          With <em>{ASSIST_LABELS.full}</em> and with
          <em>{ASSIST_LABELS.hints}</em> it is the best move the solver knows:
          the tile with the lowest risk (see below), and near the end of a game
          the tile that wins most often when every way the game could go is
          tried, which is sometimes not the one with the lowest figure. The
          first hint is always a corner {@render e('📐')} The result of a game says
          how many hints it took.
        </li>
      </ul>

      <h3>{@render e('🧠')} The solver</h3>
      <p>
        After every move the solver works out, from the numbers you can see, the
        exact chance that each closed tile is a mine. When you have to guess, it
        can also work out how likely each tile is to prove another tile safe, so
        that the move after it is not a guess.
      </p>
      <p>
        With <em>Solver help</em> on <em>{ASSIST_LABELS.chances}</em>, every
        closed tile is shaded by its chance of being a mine, the redder the
        likelier {@render e('🔴')}, and shows it as a percentage; a tile that is
        certainly safe is green {@render e('🟢')}, and a tile that is certainly
        a mine is flagged for you {@render e('🚩')}.
      </p>
      <p>
        <em>{ASSIST_LABELS.full}</em> does the same with a tile's risk, which
        weighs the two: the lower, the better the tile. The slider under
        <em>Solver help</em>, which is there at this level only, sets the
        weights, for the figures and for hints. It starts at 87.5% safety, which
        wins the most games {@render e('🏆')}. At 100% the risk is the chance of
        a mine. While some tile is certainly safe there is nothing to weigh, and
        the risk of every other tile is its chance of a mine too.
      </p>
      <p>
        Tiles side by side with the same figure are drawn as one, with the
        figure on it once {@render e('🧱')}. A thin seam tells them apart, and
        each still opens on its own. The tiles that touch no number are all as
        likely mines, so they are often one.
      </p>
      <p>
        The percentage in the top bar is always the chance of a mine on a tile
        that touches no number.
      </p>
      <p>
        <Icon svg={bookIcon} /> or <kbd>B</kbd> opens
        <a href={HEURISTICS_HASH} onclick={leave}>How the solver guesses</a>:
        the rules a hint goes by, one by one, with pictures and with how many
        more games each of them wins {@render e('📖')}. The game waits for you:
        the same button and key lead back to it, and so does the name
        WebSweeper.
      </p>
      <p>
        <Icon svg={slidersIcon} /> or <kbd>M</kbd> opens the settings, where
        <em>Solver help</em> sets how much of this you get:
      </p>
      <dl class="levels">
        {#each ASSIST_LEVELS as level (level)}
          <dt>{@render e(LEVEL_EMOJI[level])} {ASSIST_LABELS[level]}</dt>
          <dd>{ASSIST_DESCRIPTIONS[level]}</dd>
        {/each}
      </dl>

      <h3>{@render e('⏱️')} Best times and games won</h3>
      <p>
        Your best time is kept in this browser for each board, each rule of the
        first click and each level of solver help, apart for games played with a
        hint and games played without, and so are the games you won and lost
        there
        {@render e('📊')}; the result of a game shows both. A game counts under
        the most help that was on at any point during it, as a game with hints
        once a hint has shown, and is lost at 59:59 {@render e('⏰')}. A game in
        which <kbd>0</kbd> was pressed is not counted at all: no time, no win, no
        loss. Neither is a game you leave for a new one.
      </p>
      <p>
        The result of a game can reset the time and the games of its own board.
        <em>Reset all records</em> in the settings erases all of them at once
        {@render e('🗑️')}, after asking once more; your settings stay. How many
        hints a game took is shown with its result and kept nowhere.
      </p>
      <p>
        The result of a lost game also says what the solver makes of the move
        that lost it {@render e('⚖️')}: bad luck when no tile was a better one
        to open, and otherwise that a safer tile was there, or one proven safe.
      </p>
    </div>
  </div>
</dialog>

<style>
  .help {
    width: 36rem;
    max-height: calc(100dvh - 1.5rem);
    overflow: hidden;
  }

  /* The title stays put; the text scrolls under it. */
  .sheet {
    display: flex;
    flex-direction: column;
    max-height: calc(100dvh - 1.5rem);
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.75rem 0.75rem 0.75rem 1.25rem;
    border-bottom: 1px solid var(--line);
  }

  h2 {
    font-size: 1.125rem;
    font-weight: 700;
  }

  form {
    display: flex;
  }

  .body {
    padding: 1.25rem;
    overflow-y: auto;
    font-size: 0.9375rem;
  }

  .body > * + * {
    margin-top: 0.75rem;
  }

  h3 {
    padding-top: 0.75rem;
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--muted);
  }

  table {
    width: 100%;
    border-collapse: collapse;
  }

  th,
  td {
    padding: 0.4rem 0.75rem 0.4rem 0;
    border-bottom: 1px solid var(--line);
    text-align: left;
    vertical-align: middle;
  }

  thead th {
    color: var(--muted);
    font-size: 0.8125rem;
    font-weight: 600;
  }

  th[scope='row'] {
    font-weight: 600;
  }

  ul {
    padding-left: 1.1rem;
    color: var(--muted);
    font-size: 0.875rem;
  }

  li + li {
    margin-top: 0.4rem;
  }

  a {
    color: var(--accent);
    text-underline-offset: 0.15em;
  }

  .levels {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0.35rem 0.9rem;
    font-size: 0.875rem;
  }

  .levels dt {
    font-weight: 600;
  }

  .levels dd {
    color: var(--muted);
  }
</style>
