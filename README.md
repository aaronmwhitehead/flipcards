# flipcards

A game where you flip some cards. The game actually just plays itself.

`flipcards.js` is a simulator for **One Handed Solitaire**. It plays games automatically, shows every move, and can run millions of games to work out how often you win. It needs only Node.js and has no dependencies.

## The rules

Flip cards from a shuffled deck one at a time onto a pile. After each flip, look at the top four cards of the pile, **A B C D**, where D is the card you just flipped:

- **Same suit** (A and D): remove the two middle cards, B and C.
- **Same value** (A and D): remove all four cards.

Keep checking after each removal, since one flip can set off a chain of matches.

When the deck runs out, the **endgame** starts. Cards are pulled from the bottom of the pile and placed on top, one at a time, to look for more matches. By default the endgame stops after 3 pulls in a row with no match. Use `--patience` to change this.

You win if the pile ends up empty. Cards are always removed 2 or 4 at a time, so a game can only end with an even number of cards left.

## Usage

```sh
node flipcards.js                         # interactive prompt (type help())
node flipcards.js play [--seed N]         # play one game and show every move
node flipcards.js stats [--games N]       # play many games and print statistics
node flipcards.js until [--left N]        # keep playing until a game ends with N cards left
node flipcards.js compare [--games N]     # compare endgame rules on the same decks
node flipcards.js help                    # list the commands
```

### Options

| Option | Description |
| --- | --- |
| `--seed N` | Makes results repeatable. You can replay any game from its seed. |
| `--games N` | Number of games for `stats` and `compare` (default 1,000,000). |
| `--left N` | Number of cards left that `until` looks for (default 0, a win). |
| `--patience N\|full` | Endgame rule: stop after N pulls in a row with no match (default 3). `full` keeps going until a whole pass of the pile finds nothing. |
| `--quiet` | With `play`, print only the result, not every move. |
| `--max N` | With `until`, give up after N games. |

### Commands

**`play`** plays one game and prints each flip and pull, along with the top four cards of the pile and any removals:

```
Pull Q♥   | 2♠ J♣ 6♥ Q♥
Pull 3♥   | J♣ 6♥ Q♥ 3♥

Seed 1: 6 cards left
Pile: 7♠ 2♠ J♣ 6♥ Q♥ 3♥
```

**`stats`** plays many games (over a million per second) and reports:

- win rate, with a 95% confidence interval
- average and median number of games needed to win
- the share of wins that needed the endgame
- the longest losing streak
- the mean, spread and percentiles of cards left over
- the number of same-suit and same-value removals per game
- the biggest chain of removals from one card
- a histogram of how many cards were left

It also prints seeds you can replay: a winning game, the worst game, and the game with the biggest chain.

**`until`** keeps dealing new games until one ends with exactly N cards left. It then prints how many games that took, the starting deck, and the command to replay that game. For example, `until --left 52` finds a game where nothing matched.

**`compare`** plays the same decks with patience 3, 10 and `full`, so you can see how much the endgame rule changes the win rate.

### Interactive prompt

Running `node flipcards.js` with no command opens a REPL where the commands are functions:

```js
play()                 // random game
play(12345)            // replay seed 12345
play({ seed: 12345, patience: "full", quiet: true })
stats(100000)
stats(1e6, { patience: "full" })
until(52)
compare(200000)
simulate(10000)        // returns the raw statistics object instead of printing it
```

### Using it as a module

```js
const { play, stats, until, compare, simulate, playDeck, shuffledDeck } = require("./flipcards.js");

const result = simulate(100000, { seed: 42 });
console.log(result.wins / result.games);
```

Cards are numbers 0–51, where value is `card % 13` and suit is `Math.floor(card / 13)`. `shuffledDeck(seed)` returns a seeded deck. `playDeck(deck, patience)` plays it and returns the cards left, the number of removals, and the number of endgame pulls.
