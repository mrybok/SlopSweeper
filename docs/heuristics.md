# 🧠 How the solver guesses

The solver in WebSweeper knows the exact chance that each closed tile is a mine ([how it counts them](../README.md#-how-the-solver-works)). Most of the time that is enough: some tile is certainly safe, and it is opened. This page is about the rest of the time, when every tile carries some risk and one has to be picked. The rules for picking are heuristics. Each one below comes with how it works, how many more games it wins, and the likely reason.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="heuristics/ladder-dark.svg">
  <img src="heuristics/ladder-light.svg" alt="Bar chart of expert games won by each rule: a random tile 22.9%, the least likely mine 35.7%, fewest neighbours 37.9%, looking one move ahead 39.6%, the endgame search 40.3%, the trade of safety for progress 40.7%">
</picture>

| Rule                                                                                       | Expert games won | Gain over the row above | In `pnpm sim`     |
| ------------------------------------------------------------------------------------------ | ---------------- | ----------------------- | ----------------- |
| A random tile that is not a proven mine                                                    | 22.9%            |                         | `certain-corner`  |
| [The least likely mine](#-what-is-certain-comes-first), a random one among equals          | 35.7%            | +12.8 points            | `random-corner`   |
| [Among equals, one with the fewest neighbours](#-fewest-neighbours)                        | 37.9%            | +2.3                    | `border-corner`   |
| [Among equals, the one most likely to prove another tile safe](#-one-move-ahead)           | 39.6%            | +1.7                    | `progress-corner` |
| [Near the end, every line of play tried](#-near-the-end-trying-everything)                 | 40.3%            | +0.8                    | `endgame-corner`  |
| [Before that, a little safety traded for progress](#-trading-a-little-safety-for-progress) | 40.7%            | +0.3                    | `trade-corner`    |

The last row is how the hint button plays. Two more rules were tried and gained nothing; they are described too, because a rule that sounds right and does not help says something about the others.

## 📏 How the gains are measured

- **The simulator.** `pnpm sim` plays whole games with a rule and counts the wins. Every rule plays the same seeded boards, and the difference between two rules is taken game by game. Only the games that one wins and the other loses count towards it, so far fewer games settle it than two separate samples would need.
- **The board.** The expert board, 16×30 with 99 mines ("Difficult" in the game), 100,000 games per comparison unless a table says otherwise. Smaller boards need fewer guesses, so every rule gains less on them; their figures are given where they were measured.
- **Points.** A gain of "+1.7" is 1.7 percentage points of games won, with a 95% interval in brackets where there is room for it.
- **The same start for everyone.** Every player opens each tile the solver proves safe before it guesses, and every player in the table above opens a corner first. The rows differ only in the guess.
- **The first click.** Only the tile clicked first is protected from mines; its neighbours are not. Win rates published for a "guaranteed opening" (the first click always opens an area) are far higher and cannot be compared with these. The game can be set to play that way too ("Safe area" under "First click" in its settings, `--start area` in the simulator), but nothing on this page was measured under it.
- **Reasons.** The win rates are measured. The reasons given for them are mostly not: where a reason is a reading of the figures and not a result, the text says "likely".

## ✅ What is certain comes first

A tile the solver proves safe is opened before anything is risked. It cannot lose, and the number it shows can only add information. No rule on this page is asked anything while such a tile exists.

When there is none, the plainest rule is to open the tile least likely to be a mine. Against a player that opens a random tile instead (any tile not proven to be a mine), on the same 100,000 boards:

| When nothing is proven safe                      | Games won | 95% interval   |
| ------------------------------------------------ | --------- | -------------- |
| The least likely tile, a random one among equals | 35.7%     | 35.4% to 35.9% |
| A random tile that is not proven to be a mine    | 22.9%     | 22.6% to 23.1% |

- 📈 The probabilities are worth 12.8 points (12.5 to 13.1), about 1.6 times as many wins.
- This is a lower bound on what the solver gives a player. Both players get every provably safe tile from it, including the ones that take the total mine count to find. A player working from simple local rules would find fewer and guess more often.
- The random player still wins 7,750 games that the other loses. The least likely tile is still a mine sometimes, and a random one is sometimes safe: a single game says little about a rule, which is why every comparison here runs over tens of thousands.

## 🎯 The first click: a corner

The first click of a game is a guess too: nothing is known, and every tile is equally safe (the clicked tile is never a mine). What differs is what the click shows.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="heuristics/first-click-dark.svg">
  <img src="heuristics/first-click-light.svg" alt="Three patches of a board. A corner tile has 3 neighbours and opens an area 49.8% of the time, the middle of a side has 5 and 31.3%, the middle of the board has 8 and 15.4%">
</picture>

The play after the first click is the same for all four players: the least likely tile, a random one among equals.

| First click            | Games won | 95% interval   | Difference from the corner | Guesses per game |
| ---------------------- | --------- | -------------- | -------------------------- | ---------------- |
| A corner               | 35.7%     | 35.4% to 35.9% |                            | 4.90             |
| Middle of a long side  | 34.4%     | 34.1% to 34.7% | −1.2 points (−1.6 to −0.9) | 4.99             |
| Middle of a short side | 34.3%     | 34.0% to 34.6% | −1.4 points (−1.7 to −1.0) | 5.01             |
| Middle of the board    | 32.6%     | 32.3% to 32.8% | −3.1 points (−3.5 to −2.7) | 5.49             |

**Why it likely works.** A tile opens an area only when it is a zero, which takes all its neighbours (marked **?** above) to be free of mines. With 99 mines on the other 479 tiles, three neighbours are all free 49.8% of the time, five 31.3% and eight 15.4%. A click that opens no area leaves one lonely number, and the next move is a guess again: the corner player needs 4.9 guesses a game, the middle player 5.5.

- An opening in the middle is larger when it does happen. The figures say that this does not make up for happening a third as often.
- The two sides cannot be told apart: the short side is 0.1 points behind the long one, with an interval from −0.5 to +0.3.
- The percentages are a calculation, not something the benchmark isolates.
- The order depends on the rule that only the clicked tile is protected. If its neighbours were protected too, every first click would open an area, and the best start may be another one. That has not been measured: with a safe area a hint still starts in a corner.
- Two first clicks get different boards from the same seed (the mines are placed around the click), so pairing gains little here. This comparison needed its 100,000 games; at 10,000 the corner and the sides were not clearly apart.

This is why a hint on an untouched board points at a corner.

## 🤝 Among equally likely tiles

"The least likely tile" is rarely one tile. All the tiles that touch no number share one probability, and tiles around the same numbers often share theirs. In a count over 3,000 expert games, 78% of the guesses after the first click were a choice among equals, and a player that picks at random picks among about 150 tiles on average.

So the rule that breaks ties decides most guesses. Three were tried, and a fourth on top.

### 🧱 Fewest neighbours

Among the least likely tiles, take one with the fewest neighbours: a corner if there is one, else a tile on the edge, else any.

| Among equally likely tiles                                       | Games won | Against a random one       | Guesses per game |
| ---------------------------------------------------------------- | --------- | -------------------------- | ---------------- |
| A random one                                                     | 35.7%     |                            | 4.90             |
| One with the fewest neighbours: a corner, else an edge, else any | 37.9%     | +2.3 points (+1.9 to +2.6) | 4.45             |

**Why it likely works.** The reason is the one given for the first click: a tile with fewer neighbours is more often a zero, and a zero opens an area. The player needs fewer guesses, 4.45 a game against 4.90.

The rule was found by accident. A player that took the _first_ of the equal tiles in reading order (top left first) won 2.6 points more than one that took a random tile, which made no sense until the same was tried from the other end:

| Among equally likely tiles         | Games won | Against a random one | Tied guesses that land on the border |
| ---------------------------------- | --------- | -------------------- | ------------------------------------ |
| A random one                       | 35.7%     |                      | 22%                                  |
| The first in reading order         | 38.3%     | +2.6 (+2.3 to +3.0)  | 98%                                  |
| The last in reading order          | 38.2%     | +2.5 (+2.2 to +2.8)  | 99%                                  |
| One with the fewest neighbours     | 37.9%     | +2.3 (+1.9 to +2.6)  | 100%                                 |
| The one nearest to an open tile    | 36.8%     | +1.1 (+0.8 to +1.4)  | 37%                                  |
| The one furthest from any open one | 36.5%     | +0.8 (+0.5 to +1.1)  | 93%                                  |

The last column is for ties among tiles away from the numbers, counted over 3,000 games.

- The direction of reading does not matter, so the effect is not about staying near the corner that was opened. The first or the last tile in reading order is simply on the top or bottom row almost every time.
- Preferring the border outright recovers nearly all of the gain, with no order involved.
- Distance from the open area explains little: the nearest and the furthest tile both gain about a point.
- Not explained: the "furthest" player also guesses on the border 93% of the time and gains only 0.8 points. So _which_ border tile matters too. A guess, untested: it scatters lone numbers across the board, which say little, while the others tend to guess beside an earlier opening.

Only the first and the fourth of these players are still in the code (`first`, `border-corner`); the others were written for this comparison and removed.

### ⭕ The chance of a zero: no gain

If fewer neighbours help because the tile is more often a zero, the direct rule would be to take the tile most likely to be a zero. The solver can count that exactly: the layouts in which every undecided neighbour of the tile is free of mines.

| Among equally likely tiles                    | Games won | Against fewest neighbours  |
| --------------------------------------------- | --------- | -------------------------- |
| One with the fewest neighbours                | 37.9%     |                            |
| The one most likely to have no mine around it | 37.9%     | +0.0 points (−0.2 to +0.3) |

No gain. A likely reading, untested: on untouched parts of the board the two rules agree (a corner _is_ the tile most likely to be a zero), and next to the numbers a zero is often impossible for every candidate. There the direct rule has nothing to go by and picks at random, while the border rule still picks a border tile. The player is kept in the simulator as `zero-corner`.

### 🔭 One move ahead

A zero is only one way for a move to pay off. What a guess is really for is to make the next move a certain one. So: among the least likely tiles, take the one most likely to prove another tile safe.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="heuristics/lookahead-dark.svg">
  <img src="heuristics/lookahead-light.svg" alt="A position in which tiles A and B are each a mine in 4.8% of layouts. Opening A proves another tile safe in 70.0% of layouts, opening B in 11.1%">
</picture>

In this position (an easy board, four moves in) tiles A and B are both a mine in 4.8% of the layouts, less than any other tile. The plain rule flips a coin between them. They are not alike:

- **A** shows a 2 in 70.0% of the layouts, and then the three tiles below it are certainly safe. The next move costs nothing.
- **B** proves another tile safe in 11.1% of the layouts, nearly all of them the ones in which it shows a 0. After a 1, a 2 or a 3 the board is no clearer, and another guess follows.

**How it is counted.** For each number the tile could show, the solver solves the position again with that number in place: a made-up view that no game has shown yet. The number of layouts that fit the made-up view is the number of layouts in which the tile shows that number, and the same solve says whether any tile is now proven safe. Adding up the layouts of the numbers that prove something gives the tile's score. The scores are exact integers on the same position, so equal tiles are exactly equal. A tile costs up to nine solves; tiles away from every number are alike, so one of each kind (corner, edge, inside) is counted for all of them.

| Among equally likely tiles                     | Games won | Against fewest neighbours  | Guesses per game |
| ---------------------------------------------- | --------- | -------------------------- | ---------------- |
| One with the fewest neighbours                 | 37.9%     |                            | 4.46             |
| The one most likely to prove another tile safe | 39.6%     | +1.7 points (+1.4 to +2.0) | 4.34             |

| Board                          | Fewest neighbours | Most likely to prove a tile safe | Difference                 |
| ------------------------------ | ----------------- | -------------------------------- | -------------------------- |
| Easy, 9×9 with 10 mines        | 91.5%             | 91.6%                            | +0.1 points (+0.0 to +0.2) |
| Normal, 16×16 with 40 mines    | 77.5%             | 78.0%                            | +0.6 points (+0.4 to +0.8) |
| Difficult, 16×30 with 99 mines | 37.9%             | 39.6%                            | +1.7 points (+1.4 to +2.0) |

**Why it likely works.** Every guess is a chance to lose, so a game is won more often when it takes fewer of them. A move that proves another tile safe replaces the next guess with a free move, and that free move often opens more. The player needs 4.34 guesses a game against 4.46.

- The border rule was a stand-in for this. In a count over 500 games the two agreed most of the time: only in 6% of ties was no border-rule tile among the best by progress. The 1.7 points come from choosing better _among_ the border tiles, and from those 6%.
- The gain shrinks with the board because there are fewer guesses to improve: 1.7 a game on the easy board, 2.3 on the normal one, 4.5 on the expert one.

### 🔢 How many tiles it proves: no gain

Among tiles equally likely to prove something, a second count could prefer the one that proves the _most_ tiles safe on average. It costs nothing extra: the solves are already made.

| Among tiles equal in progress                      | Games won | Difference                    |
| -------------------------------------------------- | --------- | ----------------------------- |
| A random one                                       | 40.3%     |                               |
| The one that proves the most tiles safe on average | 40.4%     | +0.01 points (−0.07 to +0.09) |

No gain: a gain above 0.09 points is ruled out. (Both players here already search near the end, which is the next section.) The two play differently in 1.7% of games, so the second count does change the play; it just does not change it for the better. A published study of the same idea measured +0.35 points with it ([Tu et al.](#-against-other-solvers), their filter "E"). Why it helps there and not here is not established. Their rule before it wins 39.25% where ours wins 39.6%, so the two are not the same play to begin with. The player is kept as `proven-corner`.

## 🏁 Near the end: trying everything

The solver counts the layouts that fit the board without listing them, because there are usually far more than could ever be listed. Late in a game there are few. Once at most 1,000 are left, they are listed, and every line of play is tried: every tile, every number it could show, and every move after that. The tile that wins the most layouts, with the best play after it, is taken.

That tile is not always the least likely mine:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="heuristics/endgame-dark.svg">
  <img src="heuristics/endgame-light.svg" alt="A 4×4 position with five possible layouts. Opening tile A, a mine in one layout of five, wins two of the five. Opening tile B, a mine in two of the five, wins three">
</picture>

Five layouts fit this position (a 4×4 board with 4 mines), each as likely as the others.

- **A** is the least likely mine, 20%. But when it is safe it shows a 1 in all four layouts that are left, so nothing is learned, and B or C still has to be guessed. Each of them is a mine in two of those four. Opening A first wins 2 layouts of 5.
- **B** is a mine twice as often, 40%. But when it is safe, its number settles everything: a 1 leaves a single layout, and after a 2, tile C is safe and tells the remaining two apart. Opening B first wins 3 layouts of 5.

A's risk is one that never has to be taken: if B turns out safe, A is known. The rule "least likely mine" looks at one move; the search looks at the game.

**How it works.** A position in the search is a set of layouts: the ones that fit what has been shown so far. Opening a tile loses the layouts in which it is a mine and splits the rest by the number it shows; each part is a position of its own. A single layout is won. A tile that is safe in the whole set is opened first, which loses nothing. Results are remembered per set, and a tile is skipped once it cannot beat the best so far (it cannot win more layouts than it is safe in). All layouts that fit a position are equally likely, so "layouts won" out of all of them is the exact chance of winning.

| With at most 1,000 layouts left                                 | Games won | Difference                 |
| --------------------------------------------------------------- | --------- | -------------------------- |
| The least likely mine, most likely to prove another tile safe   | 39.6%     |                            |
| The tile that wins the most layouts with the best play after it | 40.3%     | +0.8 points (+0.7 to +0.9) |

On the normal board the search is worth 0.2 points (0.2 to 0.3), on the easy one nothing that can be measured.

**How often it matters.** In a count over 2,000 expert games the search ran about once every two games. In one game in eleven it found a tile that wins strictly more layouts than the rule before it, and in about half of those the tile was not a least likely mine.

**Why the limit is 1,000.** Most of the gain comes with very few layouts left. Over 15,000 games:

| Search once at most … layouts are left | Difference                 |
| -------------------------------------- | -------------------------- |
| 100                                    | +0.6 points (+0.4 to +0.9) |
| 400                                    | +0.7 points (+0.5 to +1.0) |
| 1,000                                  | +0.7 points (+0.5 to +1.0) |
| 4,000                                  | +0.8 points (+0.5 to +1.1) |

Above 1,000 the search mostly runs out of the work it is allowed, and what it adds is within the noise.

**Why the gain is small.** Most lost games are lost long before the end. Of 1,215 lost games in that count, by the number of layouts left when the fatal guess was made:

| Layouts left at the fatal guess | Lost games | Share |
| ------------------------------- | ---------- | ----- |
| Up to 10                        | 269        | 22%   |
| 11 to 1,000                     | 87         | 7%    |
| 1,001 to a billion              | 59         | 5%    |
| More than a billion             | 800        | 66%   |

The search can reach the first two rows only, and the first of them is mostly forced coin flips, where no tile is better than another. Two thirds of the losses happen with more layouts left than could ever be listed. The next rule is for those.

## 💱 Trading a little safety for progress

Every rule so far opens a least likely mine, and looks ahead only to choose among equals. But the example of the endgame holds earlier in a game too: a tile that is slightly more dangerous can be worth more if it tells far more. With that many layouts nothing can be searched, so the trade is made with a score.

Every closed tile is scored, not only the least likely ones:

```
score = 9 × (layouts in which the tile is safe)
      + 1 × (layouts in which it is safe and opening it proves another tile safe)
```

The tile with the highest score is opened. As chances, that is nine parts safety and one part progress: `0.9 × P(safe) + 0.1 × P(safe and progress)`.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="heuristics/trade-dark.svg">
  <img src="heuristics/trade-light.svg" alt="A position in which tile A is safe in 92.1% of layouts and proves another tile safe in 56.2%, and tile B is safe in 90.9% and proves another tile safe whenever it is safe. A scores 88.5 and B scores 90.9">
</picture>

In this position (an easy board, three moves in) the least likely mine is A, at 7.9%. B is a mine in 9.1% of the layouts, a little over one point more often. But B and the tile marked 91 share one mine: the numbers between them say that exactly one of the two holds it. So whenever B is safe, that mine is found, and the tile at the end of the row is certainly safe: progress in 90.9% of the layouts against 56.2% for A. B has the higher score and is opened.

The game shows the same thing. The figure on a tile is its risk, which is the score turned upside down (`100 − score`, so the lowest risk is the highest score), and the slider in the settings sets the two weights:

<table>
  <tr>
    <th>Safety 100%: the figures are the chances of a mine</th>
    <th>Safety 90%, where the slider starts</th>
  </tr>
  <tr>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="heuristics/app-safety-100-dark.png">
        <img src="heuristics/app-safety-100-light.png" width="380" alt="The game at 100% safety: the tiles next to the numbers show their chance of a mine, and the hint lights tile A, which shows 8">
      </picture>
    </td>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="heuristics/app-safety-90-dark.png">
        <img src="heuristics/app-safety-90-light.png" width="380" alt="The same position at 90% safety: every closed tile shows its risk, tile A shows 11, and the hint lights tile B, which shows 9">
      </picture>
    </td>
  </tr>
</table>

At 100% the hint (in yellow) is tile A. At 90% every closed tile has a figure of its own, since tiles away from the numbers differ in what they would tell. A's risk is now 11 and B's is 9, and the hint has moved to B.

| While more than 1,000 layouts are left                              | Games won | 95% interval   |
| ------------------------------------------------------------------- | --------- | -------------- |
| A least likely mine, the one most likely to prove another tile safe | 40.3%     | 40.1% to 40.6% |
| The tile with the best score: nine parts safety, one part progress  | 40.7%     | 40.5% to 40.9% |

- 📈 The trade is worth 0.3 points (0.2 to 0.4) over 200,000 expert boards. Both players search near the end.
- The two players win different games on 5.3% of the boards: the trade wins 5,608 games that the other loses, and loses 4,944 that the other wins. The gain is what is left of two much larger numbers.
- The player needs fewer guesses, 4.2 a game against 4.3.
- Smaller boards leave less to gain: 0.05 points (−0.03 to +0.12) on the normal board and 0.07 points (0.03 to 0.11) on the easy one, over 100,000 boards each.

### 🔧 Why nine to one

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="heuristics/weights-dark.svg">
  <img src="heuristics/weights-light.svg" alt="Chart of the gain by the weight of safety: about −1.3 points at 50%, −0.9 at 60%, −0.4 at 70%, +0.2 at 80%, +0.3 to +0.4 between 85% and 90%, +0.2 at 95%">
</picture>

| Weight of safety | Parts safety to progress | Boards         | Difference                    | Guesses per game |
| ---------------- | ------------------------ | -------------- | ----------------------------- | ---------------- |
| 50%              | 1 to 1                   | 30,000         | −1.30 points (−1.7 to −0.9)   | 3.77             |
| 60%              | 3 to 2                   | 30,000         | −0.89 points (−1.3 to −0.5)   | 3.85             |
| 70%              | about 2 to 1             | 30,000         | −0.39 points (−0.8 to −0.0)   | 3.94             |
| 80%              | 4 to 1                   | 30,000         | +0.17 points (−0.2 to +0.5)   | 4.04             |
| 90%              | 9 to 1                   | 30,000         | +0.30 points (+0.0 to +0.6)   | 4.19             |
| 85%              | about 6 to 1             | 100,000 others | +0.41 points (+0.24 to +0.58) | 4.12             |
| 90%              | 9 to 1                   | 100,000 others | +0.32 points (+0.18 to +0.46) | 4.20             |
| 95%              | 19 to 1                  | 100,000 others | +0.20 points (+0.09 to +0.31) | 4.27             |

- The weight was chosen on the first 30,000 boards, where 90% did best. It was then fixed, and 100,000 boards that had played no part in the choice gave the same gain. A weight picked on the boards it is judged by would look better than it is.
- 85% and 90% cannot be told apart. 90% was kept: it was the one named in advance, and it moves a hint away from the lowest percentage less often.
- **More progress is worse.** The more weight on progress, the fewer guesses a game takes (3.8 at even weights against 4.3), and the more games are lost all the same. The guesses that are left are more dangerous than the ones that were saved.

**Why it likely works, and why only a little.** Safety and progress are not the same kind of thing. The risk of a move is paid at once and in full: a mine ends the game. Progress is a promise: it spares the next guess, but that guess might have been a safe enough one, and another may follow anyway. So a point of progress is worth far less than a point of safety; by these measurements, around a ninth. The trade only pays where a tile is _nearly_ as safe and tells _much_ more, as B above, and such positions are not common.

One more design was tried first and dropped: among tiles within a band of the safest, take the one with the best chance of surviving this move and the next (the way of JSMinesweeper, and the filter "U" of Tu et al.; see [Sources](#-sources)). Over 400 games it guessed more often (4.84 a game against 4.16) and won no more.

## 💡 Putting it together: the hint

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="heuristics/hint-flow-dark.svg">
  <img src="heuristics/hint-flow-light.svg" alt="How a hint is chosen. An untouched board: a corner. A tile proven safe: that tile. At most 1,000 layouts left: the tile that wins the most layouts. Otherwise: the tile with the best score">
</picture>

- The slider sets the weights of the score. At 100% safety the score is the chance of being safe alone, and progress only decides among equals: the rule of [one move ahead](#-one-move-ahead).
- The search near the end is given the tiles with the best score. It keeps them unless another tile wins strictly more layouts, so the two rules part only where the search finds something better.
- When several tiles are exactly equal, the hint is a random one of them, and asking again may show another.
- If the solver cannot count a position within the work it is allowed, the hint falls back: to the least likely mines most likely to prove a tile safe when the scoring runs out, and to the fewest neighbours when the solve itself does.

## 🎲 What is still left to chance

Each rule narrows the choice, and some of it stays a coin flip. The simulator counts the guesses a rule settles by a random pick, and how many tiles each pick was among (the first 2,000 expert boards):

| Rule                         | Guesses per game | Of those, random picks | Tiles per random pick |
| ---------------------------- | ---------------- | ---------------------- | --------------------- |
| A random least likely mine   | 5.12             | 3.23                   | 151.5                 |
| Fewest neighbours            | 4.61             | 2.33                   | 6.7                   |
| One move ahead               | 4.38             | 1.99                   | 3.9                   |
| With the search near the end | 4.35             | 1.91                   | 3.9                   |
| With the trade (the hint)    | 4.21             | 1.98                   | 3.7                   |

About two guesses a game are still a pick among three or four tiles that every rule here holds equal. Whether those tiles really are equal is what a further rule would have to find out.

## 📚 Against other solvers

Under the same rules (only the first click is protected, and it is a corner), on the expert board:

| Solver                                                                                                                                  | Expert games won | Games       |
| --------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ----------- |
| This one: the least likely mine                                                                                                         | 35.7%            | 100,000     |
| [Tu et al. 2017](https://minesweepergame.com/math/exploring-efficient-strategies-for-minesweeper-2017.pdf), the least likely mine ("P") | 35.56%           | 50 million  |
| This one, as the hint plays                                                                                                             | 40.7%            | 200,000     |
| Tu et al. 2017, their best set of rules ("PSEQ")                                                                                        | 39.62%           | 320 million |
| Tu et al. 2017, the same with a search once at most 256 layouts are left                                                                | 40.06%           |             |
| [JSMinesweeper](https://github.com/DavidNHill/JSMinesweeper), the Java version                                                          | about 41%        | not given   |

- The first two rows are the same rule in two programs that share nothing, and they agree. That is a check on the solver and on the simulator.
- Tu et al. apply rules one after another as filters, each keeping the tiles best by one measure: the least likely mine, then the chance of a safe next move (the rule of [one move ahead](#-one-move-ahead)), then the number of tiles proven safe (the rule that [gained nothing](#-how-many-tiles-it-proves-no-gain) here), then the entropy of the number shown.
- JSMinesweeper scores tiles near the safest by progress and by the chance of surviving the next move, and it looks for forced coin flips to take early. Its figure comes without a sample size.
- Figures under a guaranteed opening (around 54% for the best solvers) are a different game.
- All of these are listed under [Sources](#-sources), with what each one gave this solver.

## 🧪 Not tried

- **Forced coin flips, taken early.** Two tiles that share one mine and that nothing else can ever tell apart will have to be guessed sooner or later. The guess is no safer early than late, but what it shows may spare a guess elsewhere, and a lost game is at least lost quickly.
- **Searching a sealed-off corner.** An area with a known number of mines, which no tile outside can inform, could be searched on its own while the rest of the board is wide open. The endgame example above is such a position in small.
- **Looking two moves ahead.** The score looks at the next move only. Whether the certain move after a guess leads to another certain move is not counted.

Judged not worth trying: a higher limit for the search (little above 1,000 in the table above), the entropy of the number shown (next to nothing in the published figures), and playing games out by sampling (beaten by the simple rules in the same paper).

## 🔁 Repeating the measurements

```sh
pnpm sim --games 100000 --policies random-corner,random-long-edge,random-short-edge,random-centre
pnpm sim --games 100000 --policies random-corner,certain-corner
pnpm sim --games 100000 --policies random-corner,border-corner
pnpm sim --games 100000 --policies border-corner,zero-corner,progress-corner
pnpm sim --games 100000 --policies progress-corner,endgame-corner
pnpm sim --games 100000 --policies endgame-corner,proven-corner
pnpm sim --games 200000 --policies endgame-corner,trade-corner
```

The board is the expert one unless `--board` says otherwise, and the difference is always taken against the first policy named. `pnpm sim --help` lists the rest. The counts behind single sentences (where guesses land, how often the search changes the move, where games are lost) were made with one-off scripts that are not in the repository, and so were the players that are no longer in the code, and the runs at other weights and limits.

## 📖 Sources

The code here was written for this project. What the work below gave it is ideas to try and figures to measure against. Most of the rules are not new: the first click in a corner, looking one move ahead, the search near the end and the trade have each been described before by someone on this list. The rule of the fewest neighbours came out of this project's own runs.

**Papers**

- Jinzheng Tu, Tianhong Li, Shiteng Chen, Chong Zu and Zhaoquan Gu, [_Exploring Efficient Strategies for Minesweeper_](https://minesweepergame.com/math/exploring-efficient-strategies-for-minesweeper-2017.pdf), Workshops of the Thirty-First AAAI Conference on Artificial Intelligence (AAAI-17), 2017.
  - The closest thing to this page, under the same rules: the first click is safe and nothing more, and it is a corner. It argues for the corner, and defines the "filters" that the rules here are measured against: the least likely mine ("P"), the chance of a safe next move ("S", [one move ahead](#-one-move-ahead) here), the number of tiles proven safe ("E", which [gained nothing](#-how-many-tiles-it-proves-no-gain) here), the entropy of the number shown ("Q", not tried) and the chance of surviving two moves ("U", tried and dropped). Its search once at most 256 layouts are left is the idea of the [search near the end](#-near-the-end-trying-everything).
  - How it was read: the text of the PDF, in which the formulas and one table came out garbled. The definitions of the filters, the table of win rates and the conclusion were readable.
- O. Buffet, W. Lin and O. Teytaud, [_Combining UCT and Constraint Satisfaction Problems for Minesweeper_](https://www.slideshare.net/slideshow/mines-ics2/16490247) (slides; their subtitle is "Optimistic Heuristics & Application to MineSweeper").
  - Tree search by sampling on top of exact probabilities. What was taken from it is one point: the safest tile is not always the right one. Known here through a summary of the slides and through the account Tu et al. give of it, not from the slides themselves.
- Liu, Huang, Gao, Khalid and Iida, [_A Solver of Single-Agent Stochastic Puzzle: A Case Study with Minesweeper_](https://aminer.org/pub/62721fb55aee126c0f8707c4/a-solver-of-single-agent-stochastic-puzzle-a-case-study-with-minesweeper), Knowledge-Based Systems, 2022.
  - Only the abstract was seen. It reports 45.6% on the expert board. Its figures for the smaller boards are close to those of solvers that play with a guaranteed opening, so it probably plays under that rule; this is an inference, not something the abstract says. Nothing here is taken from it, and its figure is not in the comparison above.

**Programs**

- David Hill, [JSMinesweeper](https://github.com/DavidNHill/JSMinesweeper): a Minesweeper player, solver and analyser in JavaScript.
  - The source of the idea to [trade a little safety for progress](#-trading-a-little-safety-for-progress): it scores the tiles near the safest by progress and by the chance of surviving the next move, and its README says that this was shown by experiment to beat the safest tile. It also plays out every line with 750 or fewer layouts left, does not pick a tile that can tell nothing while another move exists, and looks for forced coin flips to take early (see [Not tried](#-not-tried)). The "about 41%" in the comparison is from its README.
  - How it was read: the README in full, and the part of its code that weighs a guess.
- David Hill, [Minesweeper](https://github.com/DavidNHill/Minesweeper): his earlier solver, in Java.
  - Its README has an example of the same kind as the [4×4 position](#-near-the-end-trying-everything) above: eight tiles that are 75% safe, and a search that takes one at 67% because it wins more games. It searches below 4,000 layouts, and among similar tiles it prefers the one whose number could clear more. The README was read in full.
- Ed Logg, [MineSweeper](https://github.com/EdLogg/MineSweeper): a solver measured under a guaranteed opening, so its win rates do not compare with the ones here.
  - The source of the two ideas for sealed-off areas under [Not tried](#-not-tried): guess at once an area that nothing outside can inform, and search such an area on its own. Its README also reports that thresholds between 95% and 96.5% of the best probability, for which tiles may compete with the safest, all won alike within the margin of error: a finding like the flat part of the [curve of weights](#-why-nine-to-one) here.
  - How it was read: the first two thirds of the README word for word, the rest through a summary.

All were read on 5 December 2026.
