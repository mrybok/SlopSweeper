# 🧠 How the solver guesses

The solver in WebSweeper knows the exact chance that each closed tile is a mine ([how it counts them](../README.md#-how-the-solver-works)). Most of the time that is enough: some tile is certainly safe, and it is opened. This page is about the rest of the time, when every tile carries some risk and one has to be picked. The rules for picking are heuristics. Each one below comes with how it works, how many more games it wins, and the likely reason.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="heuristics/ladder-dark.svg">
  <img src="heuristics/ladder-light.svg" alt="Bar chart of expert games won by each rule, with a safe tile and with a safe area: a random tile 22.9% and 36.9%, the least likely mine 35.7% and 49.3%, fewest neighbours 37.9% and 49.2%, looking one move ahead 39.6% and 51.2%, the endgame search 40.3% and 52.5%, the trade of safety for progress 40.6% and 52.7%">
</picture>

The game has two rules for the first click, and every guessing rule was measured under both. With **Safe tile**, the game's default, only the tile opened first is protected from mines. With **Safe area** its neighbours are protected too, so the first click always opens an area.

| Rule                                                                                       | Safe tile | Gain         | Safe area | Gain         | In `pnpm sim` |
| ------------------------------------------------------------------------------------------ | --------- | ------------ | --------- | ------------ | ------------- |
| A random tile that is not a proven mine                                                    | 22.9%     |              | 36.9%     |              | `certain-`    |
| [The least likely mine](#-what-is-certain-comes-first), a random one among equals          | 35.7%     | +12.8 points | 49.3%     | +12.4 points | `random-`     |
| [Among equals, one with the fewest neighbours](#-fewest-neighbours)                        | 37.9%     | +2.3         | 49.2%     | −0.1         | `border-`     |
| [Among equals, the one most likely to prove another tile safe](#-one-move-ahead)           | 39.6%     | +1.7         | 51.2%     | +2.1         | `progress-`   |
| [Near the end, every line of play tried](#-near-the-end-trying-everything)                 | 40.3%     | +0.8         | 52.5%     | +1.3         | `endgame-`    |
| [Before that, a little safety traded for progress](#-trading-a-little-safety-for-progress) | 40.6%     | +0.39        | 52.7%     | +0.24        | `trade-`      |

The figures are expert games won, and each gain is over the row above. The last row was measured on ten times as many boards as the others, so its gain has a decimal more and is not the difference of the two rows to the decimal. The players of the Safe tile columns open a corner first and those of the Safe area columns the middle of the board: each is the best of the four [first clicks](#-the-first-click) measured under its rule. In the simulator their names end in `-corner` and `-centre`.

The last row is how the hint button plays after the first click, with the game's solver help on **Scores** or **Hints only**. With **Chances**, where the tiles show the chance of a mine and the hint keeps to it, the hint plays as the fourth row. Two more rules were tried and gained little or nothing; they are described too, because a rule that sounds right and does not help says something about the others.

What the second rule changes, in short:

- Every player wins 11 to 14 points more games. No game starts with a lone number and a guess after it.
- The best first click is no longer a corner. It is the worst of the four.
- Preferring tiles with few neighbours gains nothing.
- Games are lost later, so the search near the end gains more and the trade before it less.

## 📏 How the gains are measured

- **The simulator.** `pnpm sim` plays whole games with a rule and counts the wins. Every rule plays the same seeded boards, and the difference between two rules is taken game by game. Only the games that one wins and the other loses count towards it, so far fewer games settle it than two separate samples would need.
- **The board.** The expert board, 16×30 with 99 mines ("Difficult" in the game), 100,000 games per comparison unless a table says otherwise. Smaller boards need fewer guesses, so every rule gains less on them; their figures are given where they were measured.
- **Points.** A gain of "+1.7" is 1.7 percentage points of games won, with a 95% interval in brackets where there is room for it.
- **The same start for everyone.** Every player opens each tile the solver proves safe before it guesses. All the players of one rule open the same tile first, so they play the same boards: a corner with a safe tile, the middle of the board with a safe area (on the expert board row 8, column 15, counted from 0). The rows of a table differ only in the guess.
- **The two rules of the first click.** They are "Safe tile" and "Safe area" under "First click" in the game's settings, and `--start tile` (the default) and `--start area` in the simulator. The guessing rules and the limit of the search were chosen with a safe tile. With a safe area they were measured again as they are, not chosen again. The weights of the trade were measured under both, and the ones that win the most with a safe tile are played under both.
- **Two different games.** A figure under one rule says nothing about the other. Win rates published for a "guaranteed opening" are the kind measured here with a safe area, and cannot be compared with the ones for a safe tile.
- **Reasons.** The win rates are measured. The reasons given for them are mostly not: where a reason is a reading of the figures and not a result, the text says "likely".

## ✅ What is certain comes first

A tile the solver proves safe is opened before anything is risked. It cannot lose, and the number it shows can only add information. No rule on this page is asked anything while such a tile exists.

When there is none, the plainest rule is to open the tile least likely to be a mine. Against a player that opens a random tile instead (any tile not proven to be a mine), on the same 100,000 boards:

| When nothing is proven safe                      | Safe tile            | Safe area            |
| ------------------------------------------------ | -------------------- | -------------------- |
| The least likely tile, a random one among equals | 35.7% (35.4 to 35.9) | 49.3% (49.0 to 49.6) |
| A random tile that is not proven to be a mine    | 22.9% (22.6 to 23.1) | 36.9% (36.6 to 37.2) |

- 📈 The probabilities are worth 12.8 points (12.5 to 13.1) with a safe tile and 12.4 points (12.1 to 12.7) with a safe area: about the same number of games under both, 1.6 and 1.3 times as many wins.
- This is a lower bound on what the solver gives a player. Both players get every provably safe tile from it, including the ones that take the total mine count to find. A player working from simple local rules would find fewer and guess more often.
- The random player still wins 7,750 games that the other loses (6,012 with a safe area). The least likely tile is still a mine sometimes, and a random one is sometimes safe: a single game says little about a rule, which is why every comparison here runs over tens of thousands.

## 🎯 The first click

The first click of a game is a guess too: nothing is known, and every tile is equally safe (the clicked tile is never a mine). What differs is what the click shows, and that depends on the rule.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="heuristics/first-click-dark.svg">
  <img src="heuristics/first-click-light.svg" alt="Three patches of a board. With a safe tile a corner has 3 neighbours and opens an area 49.8% of the time, the middle of a side has 5 and 31.3%, the middle of the board has 8 and 15.4%. With a safe area every first click opens an area: 15.8 tiles on average from a corner, 25 to 26 from the middle of a side, 40.5 from the middle of the board">
</picture>

The play after the first click is the same for all four players: the least likely tile, a random one among equals.

### 🔲 With a safe tile: a corner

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
- Two first clicks get different boards from the same seed (the mines are placed around the click), so pairing gains little here. This comparison needed its 100,000 games; at 10,000 the corner and the sides were not clearly apart.

### 🟩 With a safe area: away from the walls

| First click            | Games won | 95% interval   | Difference from the corner | Guesses per game |
| ---------------------- | --------- | -------------- | -------------------------- | ---------------- |
| A corner               | 43.8%     | 43.5% to 44.1% |                            | 4.41             |
| Middle of a long side  | 47.8%     | 47.5% to 48.1% | +4.0 points (+3.6 to +4.4) | 3.97             |
| Middle of a short side | 48.0%     | 47.7% to 48.3% | +4.2 points (+3.8 to +4.6) | 4.01             |
| Middle of the board    | 49.3%     | 49.0% to 49.6% | +5.5 points (+5.1 to +5.9) | 3.75             |

The order turns over: the corner is the worst of the four, and the middle of the board the best.

**Why, likely.** Every first click opens an area now, so how often it does no longer tells the tiles apart. How much it opens does. Over 100,000 boards a first click in a corner opens 15.8 tiles on average, one in the middle of a side 25 to 26, and one in the middle of the board 40.5. A corner's area is cut off by two walls and a side's by one. A larger opening leaves more numbers to work from: the middle player needs 3.75 guesses a game, the corner player 4.41.

- The exact middle is not special. A rougher run tried most first clicks of one quarter of the board (108 tiles, 10,000 games each): the corner won about 44%, the other tiles on the two edges 46% to 48%, the tiles one step in 48% to 50%, and the tiles further in 49% to 51% with no order among them. Any tile a few steps from the walls does about as well.
- The two sides again cannot be told apart: 0.2 points between them.
- The tiles opened were counted with the game itself. That they are the reason is a reading of the figures.

### 💡 What a hint does

A hint on an untouched board points at a corner, under both rules. With a safe tile that is the best of the four starts. With a safe area it is the worst of them: the hint's first tile was chosen with a safe tile and has not been changed. A player who opens a tile away from the walls there wins more often than one who follows the first hint, by 5.5 points when both go on with the plain rule of the least likely tile.

## 🤝 Among equally likely tiles

"The least likely tile" is rarely one tile. All the tiles that touch no number share one probability, and tiles around the same numbers often share theirs.

- With a safe tile, 78% of the guesses after the first click were a choice among equals (a count over 3,000 expert games), and a player that picks at random picks among about 150 tiles on average.
- With a safe area it is 74% of them, among about 9 tiles (100,000 games). Likely because the opening leaves a long row of numbers: the least likely tile is then more often one of a few tiles beside them than one of the hundreds that touch nothing.

So the rule that breaks ties decides most guesses. Three were tried, and a fourth on top.

### 🧱 Fewest neighbours

Among the least likely tiles, take one with the fewest neighbours: a corner if there is one, else a tile on the edge, else any.

| Among equally likely tiles                                       | Safe tile | Guesses per game | Safe area | Guesses per game |
| ---------------------------------------------------------------- | --------- | ---------------- | --------- | ---------------- |
| A random one                                                     | 35.7%     | 4.90             | 49.3%     | 3.75             |
| One with the fewest neighbours: a corner, else an edge, else any | 37.9%     | 4.45             | 49.2%     | 3.71             |

- 📈 With a safe tile the rule is worth 2.3 points (1.9 to 2.6).
- With a safe area it is worth nothing: −0.1 points (−0.4 to +0.1).

**Why it likely works, and where.** The reason is the one given for the first click with a safe tile: a tile with fewer neighbours is more often a zero, and a zero opens an area. That counts for most while the board has no opening yet, which is how a game with a safe tile often begins. The player needs fewer guesses, 4.45 a game against 4.90. With a safe area every game begins with an opening, and the rule has next to nothing left to gain: 3.71 guesses a game against 3.75.

The rule is kept under both rules of the first click as what a hint [falls back on](#-putting-it-together-the-hint) when the solver cannot finish its count.

### ⭕ The chance of a zero: little or no gain

If fewer neighbours help because the tile is more often a zero, the direct rule would be to take the tile most likely to be a zero. The solver can count that exactly: the layouts in which every undecided neighbour of the tile is free of mines.

| Among equally likely tiles                    | Safe tile | Safe area |
| --------------------------------------------- | --------- | --------- |
| One with the fewest neighbours                | 37.9%     | 49.2%     |
| The one most likely to have no mine around it | 37.9%     | 49.5%     |

- With a safe tile there is no gain: +0.0 points (−0.2 to +0.3).
- With a safe area there is a small one: +0.4 points (+0.1 to +0.7). The next rule gains five times as much over the same player on the same boards.

A likely reading of the first, untested: on untouched parts of the board the two rules agree (a corner _is_ the tile most likely to be a zero), and next to the numbers a zero is often impossible for every candidate. There the direct rule has nothing to go by and picks at random, while the border rule still picks a border tile. With a safe area the border rule is itself worth nothing, so a rule that looks at the numbers at all has a little room to do better. The player is kept in the simulator as `zero-corner` and `zero-centre`.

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

| Among equally likely tiles                     | Safe tile | Guesses per game | Safe area | Guesses per game |
| ---------------------------------------------- | --------- | ---------------- | --------- | ---------------- |
| One with the fewest neighbours                 | 37.9%     | 4.46             | 49.2%     | 3.71             |
| The one most likely to prove another tile safe | 39.6%     | 4.34             | 51.2%     | 3.58             |

- 📈 The rule is worth 1.7 points (1.4 to 2.0) with a safe tile and 2.1 points (1.8 to 2.4) with a safe area.

By board, from the fewest neighbours to the tile most likely to prove another safe:

| Board                          | Safe tile                                 | Safe area                                 |
| ------------------------------ | ----------------------------------------- | ----------------------------------------- |
| Easy, 9×9 with 10 mines        | 91.5% → 91.6%, +0.1 points (+0.0 to +0.2) | 96.1% → 96.2%, +0.1 points (+0.0 to +0.2) |
| Normal, 16×16 with 40 mines    | 77.5% → 78.0%, +0.6 points (+0.4 to +0.8) | 86.6% → 87.4%, +0.8 points (+0.6 to +1.0) |
| Difficult, 16×30 with 99 mines | 37.9% → 39.6%, +1.7 points (+1.4 to +2.0) | 49.2% → 51.2%, +2.1 points (+1.8 to +2.4) |

**Why it likely works.** Every guess is a chance to lose, so a game is won more often when it takes fewer of them. A move that proves another tile safe replaces the next guess with a free move, and that free move often opens more. The player needs 4.34 guesses a game against 4.46, and 3.58 against 3.71 with a safe area.

- With a safe tile the border rule was a stand-in for this. In a count over 500 games the two agreed most of the time: only in 6% of ties was no border-rule tile among the best by progress. The 1.7 points come from choosing better _among_ the border tiles, and from those 6%.
- With a safe area the same count gives 11%, and the border rule gains nothing of its own there, so the 2.1 points are all this rule's.
- The gain shrinks with the board because there are fewer guesses to improve. With a safe tile there are 1.7 a game on the easy board, 2.3 on the normal one and 4.5 on the expert one; with a safe area 1.1, 1.5 and 3.7.

### 🔢 How many tiles it proves: no gain

Among tiles equally likely to prove something, a second count could prefer the one that proves the _most_ tiles safe on average. It costs nothing extra: the solves are already made.

| Among tiles equal in progress                      | Safe tile                     | Safe area                     |
| -------------------------------------------------- | ----------------------------- | ----------------------------- |
| A random one                                       | 40.3%                         | 52.5%                         |
| The one that proves the most tiles safe on average | 40.4%                         | 52.5%                         |
| Difference                                         | +0.01 points (−0.07 to +0.09) | +0.00 points (−0.10 to +0.10) |

No gain under either rule: a gain above 0.1 points is ruled out. (Both players here already search near the end, which is the next section.) The two play differently in 1.7% of games with a safe tile and in 2.6% with a safe area, so the second count does change the play; it just does not change it for the better. A published study of the same idea measured +0.35 points with it ([Tu et al.](#-against-other-solvers), their filter "E"), with a safe tile. Why it helps there and not here is not established. Their rule before it wins 39.25% where ours wins 39.6%, so the two are not the same play to begin with. The player is kept as `proven-corner` and `proven-centre`.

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

| With at most 1,000 layouts left                                 | Safe tile                  | Safe area                  |
| --------------------------------------------------------------- | -------------------------- | -------------------------- |
| The least likely mine, most likely to prove another tile safe   | 39.6%                      | 51.2%                      |
| The tile that wins the most layouts with the best play after it | 40.3%                      | 52.5%                      |
| Difference                                                      | +0.8 points (+0.7 to +0.9) | +1.3 points (+1.2 to +1.4) |

On the normal board the search is worth 0.2 points (0.2 to 0.3) with a safe tile and 0.3 points (0.3 to 0.4) with a safe area. On the easy one it is worth nothing that can be measured with a safe tile, and 0.07 points (0.05 to 0.09) with a safe area.

**How often it matters.** Counted over 2,000 expert games under each rule:

| In 2,000 expert games                                                             | Safe tile | Safe area |
| --------------------------------------------------------------------------------- | --------- | --------- |
| Guesses with at most 1,000 layouts left, where the search runs                    | 952       | 1,652     |
| Of those, it finds a tile that wins strictly more layouts than the rule before it | 188       | 391       |
| Of those, the tile is not a least likely mine                                     | 87        | 182       |

With a safe tile the search runs about once every two games and changes the move about once in eleven games. With a safe area it runs five times in six games and changes the move about once in five. Under both rules about half of the tiles it changes to are not a least likely mine.

**Why the limit is 1,000.** Most of the gain comes with very few layouts left. Over 15,000 games:

| Search once at most … layouts are left | Safe tile                  | Safe area                  |
| -------------------------------------- | -------------------------- | -------------------------- |
| 100                                    | +0.6 points (+0.4 to +0.9) | +0.9 points (+0.6 to +1.2) |
| 400                                    | +0.7 points (+0.5 to +1.0) | +1.1 points (+0.8 to +1.4) |
| 1,000                                  | +0.7 points (+0.5 to +1.0) | +1.3 points (+0.9 to +1.6) |
| 4,000                                  | +0.8 points (+0.5 to +1.1) | +1.3 points (+0.9 to +1.7) |

Above 1,000 the search mostly runs out of the work it is allowed, and what it adds is within the noise: with a safe area, four games in 15,000.

**Why the gain is small, and where it is larger.** With a safe tile most lost games are lost long before the end. Of the games lost in that count (1,215 with a safe tile, 971 with a safe area), by the number of layouts left when the fatal guess was made:

| Layouts left at the fatal guess | Safe tile | Safe area |
| ------------------------------- | --------- | --------- |
| Up to 10                        | 269 (22%) | 427 (44%) |
| 11 to 1,000                     | 87 (7%)   | 173 (18%) |
| 1,001 to a billion              | 59 (5%)   | 136 (14%) |
| More than a billion             | 800 (66%) | 235 (24%) |

The search can reach the first two rows only, and the first of them is mostly forced coin flips, where no tile is better than another.

- With a safe tile two thirds of the losses happen with more layouts left than could ever be listed.
- With a safe area it is a quarter. The opening carries a game past its first guesses, and a game that is lost is more often lost near the end, within reach of the search. That is the likely reason the search gains more there.

The next rule is for the losses of the last row, so it has the most to do with a safe tile.

## 💱 Trading a little safety for progress

Every rule so far opens a least likely mine, and looks ahead only to choose among equals. But the example of the endgame holds earlier in a game too: a tile that is slightly more dangerous can be worth more if it tells far more. With that many layouts nothing can be searched, so the trade is made with a score.

Every closed tile is scored, not only the least likely ones:

```
score = 7 × (layouts in which the tile is safe)
      + 1 × (layouts in which it is safe and opening it proves another tile safe)
```

The tile with the highest score is opened. As chances, that is seven parts safety and one part progress: `0.875 × P(safe) + 0.125 × P(safe and progress)`.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="heuristics/trade-dark.svg">
  <img src="heuristics/trade-light.svg" alt="A position in which tile A is safe in 92.1% of layouts and proves another tile safe in 56.2%, and tile B is safe in 90.9% and proves another tile safe whenever it is safe. A scores 87.6 and B scores 90.9">
</picture>

In this position (an easy board, three moves in) the least likely mine is A, at 7.9%. B is a mine in 9.1% of the layouts, a little over one point more often. But B and the tile marked 91 share one mine: the numbers between them say that exactly one of the two holds it. So whenever B is safe, that mine is found, and the tile at the end of the row is certainly safe: progress in 90.9% of the layouts against 56.2% for A. B has the higher score and is opened.

The game shows both. With solver help on **Chances** the figure on a tile is its chance of being a mine, and a hint keeps to the least likely. With **Scores** the figure is the tile's risk, which is the score turned upside down (`100 − score`, so the lowest risk is the highest score), and a slider in the settings sets the two weights:

<table>
  <tr>
    <th>Chances: the figures are the chances of a mine</th>
    <th>Scores, at 87.5% safety, where the slider starts</th>
  </tr>
  <tr>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="heuristics/app-chances-dark.png">
        <img src="heuristics/app-chances-light.png" width="380" alt="The game with solver help on Chances: every closed tile shows its chance of a mine, tiles side by side with the same figure drawn as one, and the hint lights tile A, which shows 8">
      </picture>
    </td>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="heuristics/app-scores-dark.png">
        <img src="heuristics/app-scores-light.png" width="380" alt="The same position with solver help on Scores, at 87.5% safety: every closed tile shows its risk, tile A shows 12, and the hint lights tile B, which shows 9">
      </picture>
    </td>
  </tr>
</table>

With Chances the hint (in yellow) is tile A, the least likely mine. Tiles side by side with the same figure are drawn as one, with the figure on it once, and the tiles away from the numbers, all as likely mines, are one. With Scores those tiles no longer share a figure, since they differ in what they would tell. A's risk is 12 and B's is 9, and the hint has moved to B.

| While more than 1,000 layouts are left                              | Safe tile               | Safe area               |
| ------------------------------------------------------------------- | ----------------------- | ----------------------- |
| A least likely mine, the one most likely to prove another tile safe | 40.21% (40.12 to 40.31) | 52.45% (52.35 to 52.55) |
| The tile with the best score: seven parts safety, one part progress | 40.60% (40.50 to 40.70) | 52.69% (52.59 to 52.79) |

- 📈 The trade is worth 0.39 points (0.34 to 0.44) with a safe tile and 0.24 points (0.19 to 0.29) with a safe area, over 1,000,000 expert boards each: the 100,000 of the other tables and 900,000 more. Both players search near the end.
- The two players win different games on 7.0% of the boards with a safe tile: the trade wins 36,981 games that the other loses, and loses 33,095 that the other wins. With a safe area it is 6.9% of the boards, 35,723 games against 33,325. The gain is what is left of two much larger numbers.
- The player needs fewer guesses: 4.15 a game against 4.32, and 3.33 against 3.52 with a safe area.
- Smaller boards leave less to gain, over 100,000 boards each. With a safe tile: 0.03 points (−0.05 to +0.11) on the normal board, which is nothing that can be measured, and 0.07 points (0.03 to 0.11) on the easy one. With a safe area: 0.02 points (−0.04 to +0.07) on the normal board, again nothing that can be measured, and on the easy one the trade loses a little, 0.03 points (0.01 to 0.05), 29 games in 100,000.

### 🔧 Why seven to one

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="heuristics/weights-dark.svg">
  <img src="heuristics/weights-light.svg" alt="Two charts of the gain by the weight of safety, the weights side by side. With a safe tile: −1.11 points at 50%, −0.28 at 66.7%, +0.03 at 75%, +0.22 at 80%, +0.31 at 83.3%, +0.37 at 85.7%, +0.39 at 87.5%, +0.37 at 88.9%, +0.31 at 90% and +0.23 at 95%. With a safe area: −0.91, −0.40, −0.14, +0.06, +0.19, +0.22, +0.24, +0.26, +0.27 and +0.17 at the same weights">
</picture>

Ten weights were played, from one part safety to one part progress up to nineteen to one, each on the same 1,000,000 expert boards under each rule. The differences are from the player that never leaves the least likely mine, in points with their 95% interval, with the guesses each weight needs per game. That player has all the weight on safety, and needs 4.32 guesses a game with a safe tile and 3.52 with a safe area.

| Weight of safety | Parts safety to progress | Safe tile              | Guesses | Safe area              | Guesses |
| ---------------- | ------------------------ | ---------------------- | ------- | ---------------------- | ------- |
| 50%              | 1 to 1                   | −1.11 (−1.18 to −1.04) | 3.77    | −0.91 (−0.98 to −0.84) | 3.03    |
| 66.7%            | 2 to 1                   | −0.28 (−0.35 to −0.22) | 3.91    | −0.40 (−0.46 to −0.33) | 3.11    |
| 75%              | 3 to 1                   | +0.03 (−0.03 to +0.09) | 3.98    | −0.14 (−0.20 to −0.08) | 3.17    |
| 80%              | 4 to 1                   | +0.22 (+0.16 to +0.28) | 4.04    | +0.06 (+0.00 to +0.12) | 3.23    |
| 83.3%            | 5 to 1                   | +0.31 (+0.26 to +0.37) | 4.08    | +0.19 (+0.13 to +0.24) | 3.27    |
| 85.7%            | 6 to 1                   | +0.37 (+0.32 to +0.43) | 4.11    | +0.22 (+0.17 to +0.28) | 3.30    |
| 87.5%            | 7 to 1                   | +0.39 (+0.34 to +0.44) | 4.15    | +0.24 (+0.19 to +0.29) | 3.33    |
| 88.9%            | 8 to 1                   | +0.37 (+0.32 to +0.42) | 4.17    | +0.26 (+0.21 to +0.31) | 3.35    |
| 90%              | 9 to 1                   | +0.31 (+0.27 to +0.36) | 4.19    | +0.27 (+0.22 to +0.32) | 3.37    |
| 95%              | 19 to 1                  | +0.23 (+0.19 to +0.26) | 4.27    | +0.17 (+0.14 to +0.21) | 3.45    |

- **With a safe tile seven to one wins the most.** Six to one and eight to one are 0.02 points behind it, which even a million boards cannot tell from nothing. Nine to one is 750 games in the million behind (0.04 to 0.11 points), and that they can tell.
- **The top is flat.** From five to one to nine to one every weight gains between 0.31 and 0.39 points. Which of them is played matters far less than that one of them is.
- **With a safe area the top is a little further towards safety.** Nine to one wins the most there, 0.27 points, with eight to one beside it. Seven to one is 325 games in the million behind nine to one (0.01 to 0.06 points).
- **One weight is played under both rules**: seven to one, the best with a safe tile, which is the game's default, and 0.03 points from the best with a safe area. The slider starts there, at 87.5% safety.
- **Too much safety loses as well.** Nineteen to one gains 0.16 points less than seven to one with a safe tile and 0.07 less with a safe area.
- **More progress is worse.** At three to one nothing is gained with a safe tile, and from two to one down games are lost under both rules, about a point of them at even weights. The more weight on progress, the fewer guesses a game takes (3.77 at even weights against 4.32 with a safe tile, 3.03 against 3.52 with a safe area), and the more games are lost all the same. The guesses that are left are more dangerous than the ones that were saved.
- **Guesses in games won and in games lost.** With a safe tile the two take about as many: at seven to one 4.22 guesses in a game won and 4.10 in a game lost. With a safe area a game lost takes more, 3.75 against 2.94. That fits where games are lost under each rule: with a safe tile mostly early, with a safe area more often near the end, after the guesses of a whole game.
- **A caution.** Seven to one was picked from this table, on the boards it is judged by, and the best of ten weights is in part the luckiest of ten. On other boards it would likely gain a little less than 0.39 points. With its neighbours at 0.37 on the same boards, not much less. The intervals are also each for one comparison, not for ten at once.

**Why it likely works, and why only a little.** Safety and progress are not the same kind of thing. The risk of a move is paid at once and in full: a mine ends the game. Progress is a promise: it spares the next guess, but that guess might have been a safe enough one, and another may follow anyway. So a point of progress is worth far less than a point of safety; by these measurements, around a seventh. The trade only pays where a tile is _nearly_ as safe and tells _much_ more, as B above, and such positions are not common. With a safe area there is less for it to do: a quarter of the lost games are lost with more than a billion layouts left, against two thirds with a safe tile.

One more design was tried first and dropped: among tiles within a band of the safest, take the one with the best chance of surviving this move and the next (the way of JSMinesweeper, and the filter "U" of Tu et al.; see [Sources](#-sources)). Over 400 games with a safe tile it guessed more often (4.84 a game against 4.16) and won no more.

## 💡 Putting it together: the hint

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="heuristics/hint-flow-dark.svg">
  <img src="heuristics/hint-flow-light.svg" alt="How a hint is chosen. An untouched board: a corner. A tile proven safe: that tile. At most 1,000 layouts left: the tile that wins the most layouts. Otherwise: the tile with the best score">
</picture>

- This is the hint with solver help on **Scores**, and on **Hints only**, which has no slider and plays at 87.5% safety.
- With **Chances** the tiles show the chance of a mine and the hint keeps to it: a corner, then a tile proven safe, and otherwise a least likely mine, of several the one [most likely to prove another tile safe](#-one-move-ahead). No score and no search, so the hint is always a tile with the lowest figure on the board. Played to the end that wins 39.6% of expert games against 40.6% with a safe tile, and 51.2% against 52.7% with a safe area.
- The slider sets the weights of the score. At 100% safety the score is the chance of being safe alone, and progress only decides among equals: the rule of [one move ahead](#-one-move-ahead), with the search near the end still after it.
- The search near the end is given the tiles with the best score. It keeps them unless another tile wins strictly more layouts, so the two rules part only where the search finds something better.
- When several tiles are exactly equal, the hint is a random one of them, and asking again may show another.
- The hint plays the same under both rules of the first click. Its first tile is a corner under both, which with a safe area is [not the best start](#-what-a-hint-does).
- If the solver cannot count a position within the work it is allowed, the hint falls back: to the least likely mines most likely to prove a tile safe when the scoring runs out, and to the fewest neighbours when the solve itself does.

## 🎲 What is still left to chance

Each rule narrows the choice, and some of it stays a coin flip. The simulator counts the guesses a rule settles by a random pick, and how many tiles each pick was among (the first 2,000 expert boards under each rule).

With a safe tile:

| Rule                         | Guesses per game | Of those, random picks | Tiles per random pick |
| ---------------------------- | ---------------- | ---------------------- | --------------------- |
| A random least likely mine   | 5.12             | 3.23                   | 151.5                 |
| Fewest neighbours            | 4.61             | 2.33                   | 6.7                   |
| One move ahead               | 4.38             | 1.99                   | 3.9                   |
| With the search near the end | 4.35             | 1.91                   | 3.9                   |
| With the trade (the hint)    | 4.15             | 2.01                   | 3.7                   |

With a safe area:

| Rule                         | Guesses per game | Of those, random picks | Tiles per random pick |
| ---------------------------- | ---------------- | ---------------------- | --------------------- |
| A random least likely mine   | 3.76             | 2.02                   | 8.7                   |
| Fewest neighbours            | 3.78             | 1.44                   | 3.3                   |
| One move ahead               | 3.56             | 1.34                   | 3.3                   |
| With the search near the end | 3.50             | 1.15                   | 3.1                   |
| With the trade (the hint)    | 3.33             | 1.31                   | 3.1                   |

With a safe tile about two guesses a game are still a pick among three or four tiles that every rule here holds equal; with a safe area it is a little over one guess a game, among three. Whether those tiles really are equal is what a further rule would have to find out.

## 📚 Against other solvers

Under the same rules (a safe tile, and the first click is a corner), on the expert board:

| Solver                                                                                                                                  | Expert games won | Games       |
| --------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ----------- |
| This one: the least likely mine                                                                                                         | 35.7%            | 100,000     |
| [Tu et al. 2017](https://minesweepergame.com/math/exploring-efficient-strategies-for-minesweeper-2017.pdf), the least likely mine ("P") | 35.56%           | 50 million  |
| This one, as its best hint plays                                                                                                        | 40.6%            | 1,000,000   |
| Tu et al. 2017, their best set of rules ("PSEQ")                                                                                        | 39.62%           | 320 million |
| Tu et al. 2017, the same with a search once at most 256 layouts are left                                                                | 40.06%           |             |
| [JSMinesweeper](https://github.com/DavidNHill/JSMinesweeper), the Java version                                                          | about 41%        | not given   |

- The first two rows are the same rule in two programs that share nothing, and they agree. That is a check on the solver and on the simulator.
- Tu et al. apply rules one after another as filters, each keeping the tiles best by one measure: the least likely mine, then the chance of a safe next move (the rule of [one move ahead](#-one-move-ahead)), then the number of tiles proven safe (the rule that [gained nothing](#-how-many-tiles-it-proves-no-gain) here), then the entropy of the number shown.
- JSMinesweeper scores tiles near the safest by progress and by the chance of surviving the next move, and it looks for forced coin flips to take early. Its figure comes without a sample size.
- Figures under a guaranteed opening (around 54% for the best solvers) are a different game: the one played here with a safe area. There this solver wins 52.7% of expert games as its best hint plays, after a first click in the middle of the board (1,000,000 games). The comparison is a rough one: how those solvers choose their first click, and what exactly their opening guarantees, was not checked against this game's rule.
- All of these are listed under [Sources](#-sources), with what each one gave this solver.

## 🧪 Not tried

- **Forced coin flips, taken early.** Two tiles that share one mine and that nothing else can ever tell apart will have to be guessed sooner or later. The guess is no safer early than late, but what it shows may spare a guess elsewhere, and a lost game is at least lost quickly.
- **Searching a sealed-off corner.** An area with a known number of mines, which no tile outside can inform, could be searched on its own while the rest of the board is wide open. The endgame example above is such a position in small.
- **Looking two moves ahead.** The score looks at the next move only. Whether the certain move after a guess leads to another certain move is not counted.

Judged not worth trying: a higher limit for the search (little above 1,000 in the table above), the entropy of the number shown (next to nothing in the published figures), and playing games out by sampling (beaten by the simple rules in the same paper).

## 🔁 Repeating the measurements

```sh
# With a safe tile, the default
pnpm sim --games 100000 --policies random-corner,random-long-edge,random-short-edge,random-centre
pnpm sim --games 100000 --policies random-corner,certain-corner
pnpm sim --games 100000 --policies random-corner,border-corner
pnpm sim --games 100000 --policies border-corner,zero-corner,progress-corner
pnpm sim --games 100000 --policies progress-corner,endgame-corner
pnpm sim --games 100000 --policies endgame-corner,proven-corner
pnpm sim --games 1000000 --policies endgame-corner,trade-corner

# With a safe area
pnpm sim --start area --games 100000 --policies random-corner,random-long-edge,random-short-edge,random-centre
pnpm sim --start area --games 100000 --policies random-centre,certain-centre,border-centre
pnpm sim --start area --games 100000 --policies border-centre,zero-centre,progress-centre
pnpm sim --start area --games 100000 --policies progress-centre,endgame-centre
pnpm sim --start area --games 100000 --policies endgame-centre,proven-centre
pnpm sim --start area --games 1000000 --policies endgame-centre,trade-centre
```

The board is the expert one unless `--board` says otherwise, and the difference is always taken against the first policy named. `pnpm sim --help` lists the rest.

- The rougher run over the first clicks of a quarter of the board used the players `random-at-R-C`, which open the tile in row R and column C (counted from 0) first. In the game, where the picture of the first click answers to the tile pointed at, the games won by a first click on any other tile of its three patches are from runs of the same kind: 10,000 games a tile under each rule, good to about a point.
- The counts behind single sentences (how many tiles a first click opens, how often the search changes the move, where games are lost) were made with one-off scripts that are not in the repository. So were the runs at other limits and the design that was dropped before the trade, and so was the run over the ten weights: it plays all of them on a board at once and shares the counting they have in common, and it was checked game by game against the simulator. The last two commands above play a million expert boards each and take hours.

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
- Ed Logg, [MineSweeper](https://github.com/EdLogg/MineSweeper): a solver measured under a guaranteed opening, so its win rates do not compare with the Safe tile figures here.
  - The source of the two ideas for sealed-off areas under [Not tried](#-not-tried): guess at once an area that nothing outside can inform, and search such an area on its own. Its README also reports that thresholds between 95% and 96.5% of the best probability, for which tiles may compete with the safest, all won alike within the margin of error: a finding like the flat part of the [curve of weights](#-why-seven-to-one) here.
  - How it was read: the first two thirds of the README word for word, the rest through a summary.

All were read on 5 December 2026.
