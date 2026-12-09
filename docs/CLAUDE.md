# `docs/`: the page on the guessing rules

`docs/heuristics.md` goes through every guessing rule: how it works, what it gained in the simulator, the likely reason, and the rules that gained nothing. The README's "Benchmarks" has the same figures in short; when a rule, a weight or a measured figure changes, change both. `sim/CLAUDE.md` has how a figure is measured (under both rules of the first click).

The game shows the same file in place of the board. The text is written for GitHub and stays that way; what the app needs different is made when it is built (`build/CLAUDE.md`).

- Its pictures are in `docs/heuristics/`, each in a light and a dark version, shown through `<picture>` as the README's screenshots are. The diagrams are SVG, the two views of the game are screenshots (`app-chances-*.png` and `app-scores-*.png`: one position at the two levels of solver help with figures).
- An image has to be such a `<picture>`: a light `<img>`, a dark `<source>`, and nothing but `width` and `alt` on it. Anything else fails the build, on purpose.
- The positions in the diagrams are real ones (an easy game from a seed, a 4×4 game for the endgame), and every figure in them was computed with `solveCounted`, `provenAfter`, `tradeTiles` and `endgameChoice`, not worked out by hand. The script that drew them is not in the repository. A diagram whose numbers no longer hold (another weight, another way of placing mines) has to be computed again, not edited.
- Headings there that are linked to have an emoji without a variation selector (✅, not ⚖️): GitHub leaves the selector in the anchor, and the link breaks. `build/markdown.test.ts` checks that every link within the file has its heading.
- `e2e/heuristics.spec.ts` counts the pictures (seven diagrams, two views of the game); a picture added to the text changes those numbers.
- The reading-order experiment was dropped from the page on purpose and is not to come back.
