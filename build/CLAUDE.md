# `build/`: the markdown plugin

`build/markdown.ts` is a Vite plugin, imported by `vite.config.ts` only: a `.md` file imported by the app is a module whose default export is its HTML (`renderMarkdown`, with `marked`, a dev dependency that never reaches the browser). It exists for `docs/heuristics.md`, which is written for GitHub and stays that way (`docs/CLAUDE.md`); what the app needs different is made here.

- Headings get the ids GitHub gives them (`slug`).
- A `<picture>` becomes two images, `.only-light` and `.only-dark`, each with its size written on it; `src/app.css` puts away the one of the other theme.
- An image that is not such a `<picture>` (light `<img>`, dark `<source>`, nothing but `width` and `alt` on it) fails the build, on purpose.
- A picture the app draws itself becomes an empty `<div class="figure">` with the picture's name in `data-figure` and its `alt` in `data-alt`, and its two files are not imported, so they stay out of the build. Which pictures those are is the plugin's `figures` option: names, each the file name of the light version without `-light` and its ending (`heuristics/trade-light.svg` is `trade`). `vite.config.ts` passes `FIGURE_NAMES` from `src/ui/figures/names.ts`, the same list the app's components are typed by, so the two cannot name different pictures. Today that is every picture of the text, so the build carries no image of it; a picture that is not named there is shown as its two files, as above.
- A link to another file of the repository leads to GitHub, every link out of the app opens in a tab of its own (in the same tab it would end the game in progress), and a table is wrapped to scroll sideways. That wrapper and a block of code have `tabindex="0"`: what scrolls has to be reachable by keyboard.
- `build/markdown.test.ts` renders the real file and checks that every link within it has its heading.

How the app shows the result (the address, the links to sections, the lazy import) is in `src/ui/CLAUDE.md`.
