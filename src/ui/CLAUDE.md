# `src/ui/`: components, styles and themes

Also covers `src/App.svelte`, `src/app.css` and the inline script of `index.html`. Look at layout changes in a browser as well; the tests check geometry, not appearance.

## The board

- Nothing reads game state back from the DOM. `Board.svelte` renders from `session.view` and `session.solver`, and handles all input through one delegated set of listeners, identifying tiles by `data-index`.
- `Tile.svelte` gets its `risk` from `Board.svelte` (the mine chance at `chances`, the risk at `full`) and prints it on every closed tile at both levels: the board is not to switch between figures next to the numbers and figures everywhere as positions change. `weighed` only words the tile's `aria-label` ("risk 12%" or "12% mine"). The top bar's figure stays the plain mine chance, and is shaded by that chance as a tile would be, while the tiles are shaded at all (a game in play).
- Board sizing is CSS only (container query units on `.area`, `--rows` / `--cols` on `.board`); there is no resize handler and no hard-coded height of the top bar. `.board` sets `--tile`, the side of a tile, and the tiles size their gap, corners and focus ring from it.
- Touch: a press of 500 ms flags while still held, and the release must not also open the tile.

### Slabs

Closed tiles that touch along a side and show the same figure (the whole percent printed, not the exact risk) are drawn as one slab with the figure on it once. The tiles away from the numbers are all as likely mines, so wherever the figure is the mine chance they are one slab at most places.

- `joinFigures` in `groups.ts` works the groups out from the figures `Board.svelte` gives it (none for a tile that prints no figure, and none for the hinted tile, which stands on its own), and says per tile which sides are joined, at which corners the slab turns inwards, and which one tile carries the figure and how far from its middle: the spot nearest the middle of the group that lies wholly on its tiles, a tile's middle, the line between two, or where four meet.
- `Tile.svelte` draws its own part: no gap (a border of no width) and no rounding on a joined side, the lit and the shaded edge only on the slab's own, and in `::after` the line round the slab, with the bend at an inward corner made of background layers, and a seam on a side shared with the tile to the right or below, so that the tiles of a slab can still be told apart and aimed at. Keep the seams: in a slab without them no tile could be picked out.
- The figure has a patch of the slab's colour under it, so that no seam runs through its digits. The carrying tile moves the figure with a transform and lets it out (`overflow: visible`, lifted over its neighbours).
- The line round a slab (`--tile-frame`) has to stand out from the floor, so it is dark in the light theme and pale in the dark one; a seam (`--tile-seam`) is a thin gap, so it has the floor's own tone, pale in the light theme and dark in the dark one.
- Every tile is still its own button with its own `aria-label`, shade and hover, and opens on its own. `e2e` reads figures through `expectFigures`, which works the groups out itself.

## Keyboard

- The whole game can be played from the keyboard. `Board.svelte` keeps a `cursor`, the one tile with `tabindex="0"` (a roving tab stop; a tile that takes the focus becomes it), and a window-level handler moves it: the arrows, Home/End, Page Up/Page Down and `U` `I` `J` `K` for the corners (`cursorAfter` in `keys.ts`), `H` to the hinted tile, `0` for `autoMove`, Shift+`N` for a new game. The handler leaves a key alone when Ctrl, Alt or Meta is held (those are the browser's: Ctrl+F, Ctrl+K), when the focus is in an input (the sliders move by the same keys) or in the help dialog, and, but for Shift+`N`, while a result is showing. With no tile focused a first arrow only shows the cursor.
- Enter requests a hint from a window-level handler in `App.svelte`, except when focus is in a real control or in the help dialog. On a focused tile Enter must not open it; Space does, `F` flags. The lightbulb button in the top bar is the same hint for mouse and touch.
- Space on a tile reaches `onclick` as a click with `detail === 0`. That is how a number tells Space (open the tiles around it, as a double click does) from one click of the mouse, which must go on doing nothing there.
- There are three window-level key handlers (Enter in `App.svelte`, the board's keys in `Board.svelte`, `M` and Escape in `Navbar.svelte`), and each leaves a key alone in other places, on purpose. The places are named side by side at the end of `keys.ts` (`CONTROL`, `FIELD_OR_DIALOG`, `TEXT_FIELD`, `DIALOG`), with `modified` and `within` to test them; a new key goes by those.
- New-game is Shift+`N` and not a bare letter on purpose: it sits beside `J` and `H`, and a slip must not end a game.

## The top bar and the settings panel

- The top bar (`Navbar.svelte`) is one line that never wraps: the name is cut short before anything else gives way, and at 400 px and below the mark goes too. At 320 px a few pixels are left, so a new item there has to take the place of something; `e2e/touch.spec.ts` checks the fit. That is why the theme and the new-game button are in the settings panel and not in the bar; the new-game button is also kept away from the hint button on purpose, since a slip must not end a game.
- The last item in the bar is the link to the project on GitHub (`REPOSITORY` in `app/route.ts`, which `vite.config.ts` also builds the text's links to files from). It opens in a tab of its own, as every link out of the app does. At 560 px and below it is not shown: a phone's bar has no room for a fifth button.
- While the text on the solver is showing, the name is a link back to the game (`a.brand`, the same address as the book link); over the game it is plain text, since a link that leads nowhere would only be a stop for Tab.
- The settings panel (`#settings`, `ModeControls.svelte` inside it) opens and closes by its button or the `M` key (a window-level handler in `Navbar.svelte`, so it works over the text and behind a result too; not in a dialog, and not in a text field, though on a slider it does), and closes on Escape or a press elsewhere on the page. Opened by `M` it takes the focus itself, so that Tab goes on inside it; closed by `M` or Escape it gives the focus back to where it was, or to its button. Escape pressed in a dialog closes the dialog only. It does not open on hover. After a game is started from it by touch it closes itself.
- `ModeControls.svelte` holds no state of its own: the lit button is `session.mode` and the custom sliders show `session.config`. Its "First click" buttons are `session.start`; the limits of the sliders follow it.
- The safety slider in `ModeControls.svelte` is there only at `full`, the one level that goes by it. It runs from safety alone (left) to progress alone (right), so its own value is the share of progress, `100 - session.safety`. It has to fit a 320 px panel with its two labels; `e2e/touch.spec.ts` checks that.
- The panel's last section, the records, has a red frame (`.danger-zone`) as the one place that destroys something. The one thing the component keeps itself is whether "Reset all records" has asked its question: the first press only opens it, a native modal `<dialog>` with `role="alertdialog"` over the whole page, with the focus on "Cancel". No slip is to erase anything: an answer by the pointer is ignored when it is the second click of a double click or comes within `SLIP_MS` of the question (`slip`), since the dialog may come up under the pointer; a click on the backdrop and Escape both cancel. The dialog is inside the bar, so a press in it does not close the panel, and it is closed with the panel (`shown`).

## Dialogs and messages

- `HelpModal.svelte` ("How to play", the **?** button) is the in-game list of controls. It is a native `<dialog>` opened with `showModal()`. When a control is added or changed, update it, the README's table and the tooltips (`title` attributes) together. Its link to the text on the solver closes the dialog first, which would otherwise lie over the text. Its emojis are decoration and go through the `e` snippet, which hides them from screen readers; 😛 is the mark of a game and is plain text.
- `ResultModal.svelte` shows what the game counted under (board, first click, solver help) and how many hints it took (`Outcome.hints`; "None" is what its records go by), then the best time and the games won there (`tallyText`), each with a Reset button of its own; the two are told apart by their `aria-label`. It lies over the board, so "View board" puts it aside: what is left is a strip along the bottom with the result and "Play again". The next result is shown in full again. Its wrapper lets clicks through, so the top bar works behind it.
- `SolverToast.svelte` is the message for a `partial` answer (the solver gave up on part of the position): it lies over the bottom of the page for a few seconds, or until closed, and moves nothing. It comes up when the solver starts giving up, not on every move made while it still does, and not with help off or once the game is over.

## The text on the solver as a page of the app

The game shows `docs/heuristics.md` in place of the board (`Heuristics.svelte`, the book link in the top bar). `build/CLAUDE.md` has how the file becomes HTML.

- Which of the two shows goes by the address (`app/route.ts`): nothing after the `#` is the game, `#heuristics` the text, `#heuristics/<id>` a section of it. The text's own links are plain `#id` for GitHub, so `withSectionLinks` rewrites them, and `Heuristics.svelte` scrolls to the heading itself: the page scrolls inside `main`, not in the window.
- The session lives in `App.svelte` and so outlives a look at the text: the game in progress is there on return, and its clock runs on. `Board.svelte` is taken off the page meanwhile, and its window-level keys with it (`0`, Shift+`N`); Enter and the hint button are held back in `App.svelte` and `Navbar.svelte`, and a result waits for the board. Keep it so: no key may act on a board that is not showing.
- The HTML is fetched when the text is first opened (a dynamic `import`), so the game does not carry it.
- The text's pictures come in a light and a dark version (`.only-light`, `.only-dark`); `app.css` puts away the one of the other theme, by the theme the player chose and not the device's alone.

## Icons

Icons are inline SVG imported with `?raw` in `icons.ts` (Bootstrap Icons, a dev dependency, plus `bomb-solid.svg` for the mine). The bomb is from Font Awesome Free (CC BY 4.0); the comment inside the file is its attribution, so keep it. `public/favicon.svg` is drawn from the same bomb and carries the same comment.

## Styles and themes

- `src/app.css` holds every colour as a custom property with a light and a dark value, written `light-dark(light, dark)`. Components name a property (`var(--surface)`, `var(--tile-hot)`) and never a colour of their own, so both themes stay in one place. A new colour goes there, with both values.
- Which value applies follows `color-scheme`: `light dark` on the root, so the device decides, unless the root has `data-theme="light"` or `"dark"`. `session.theme` is the player's choice (`system`, `light`, `dark`; `setTheme` remembers it). `App.svelte` puts it on the root in an `$effect`, and gives the browser's own bars the colour of the top bar through `<meta name="theme-color">`.
- `index.html` has a small inline script that reads the same storage key before the first paint, so a page held to one theme does not flash the other while the app loads. `theme.test.ts` checks that the key in it is `THEME_STORAGE_KEY`.
- `app.css` also has the few shared pieces: `.dialog` (the frame and the backdrop of a native modal `<dialog>`; `showModal`, `onBackdrop` and `focus` in `ui/actions.ts` go with it), `.btn` (`.danger` for one that destroys something, `.danger.solid` for the one that does it once asked), `.icon-btn`, `.segmented` (buttons with `aria-pressed` side by side), `.range`, `.shaded` and `kbd`. Everything else is scoped in its component.
- A closed tile's shade is made in CSS from the number `Tile.svelte` puts in `--risk` (`riskStyle` in `format.ts`): `.shaded` in `app.css` turns it into `--shade`, a `color-mix` in `oklch` from `--tile-closed` to `--tile-hot`, and the element paints itself with that. The top bar's figure is shaded the same way, so the formula is in one place. A tile with a risk of exactly 0 (proven safe) is green, the hinted tile yellow. Closed tiles are dark with white figures in both themes, so one shade serves both; `settings.spec.ts` checks the contrast.
- Red and gold have a second property each for small text, `--danger-text` and `--gold-text`: `--danger` and `--gold` are for fills, frames and icons, and as text on a ground tinted with themselves they fall short of the contrast WCAG asks (4.5 to 1). `e2e/a11y.spec.ts` measures it in both themes.
- `--tile` on `.board` is a length (the side of a tile). The colours of tiles are named `--tile-closed`, `--tile-hot` and so on; do not name one plain `--tile`, which the board would overwrite.
- The gap around a closed tile is a transparent border with `background-clip: padding-box`, not a grid gap, so the tiles still fill the board and a click in the gap lands on a tile.
- Animations (the hint's glow, the panel and the result appearing) are switched off under `prefers-reduced-motion`. Tiles have no transitions: the board repaints whole.
