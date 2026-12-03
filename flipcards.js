#!/usr/bin/env node
/**
 * One Handed Solitaire
 *
 * Flip cards one at a time onto a pile and look at the top 4 (A B C D, D = newest):
 *   - A and D have the same value -> remove all 4
 *   - A and D have the same suit  -> remove B and C
 * Once the deck runs out, cards are pulled from the back of the pile to the front
 * to try to make more matches. The goal is to get down to 0 cards.
 *
 * Usage:
 *   node flipcard.js                        start an interactive prompt (type help())
 *   node flipcard.js play [--seed N]        play one game and show every move
 *   node flipcard.js stats [--games N]      play many games and print statistics
 *   node flipcard.js until [--left N]       keep playing until a game ends with N cards left
 *   node flipcard.js compare [--games N]    compare the endgame rules on the same decks
 *
 * Options:
 *   --seed N            make results repeatable (any game can be replayed with its seed)
 *   --games N           number of games for stats/compare (default 1,000,000)
 *   --patience N|full   endgame: stop after N pulls in a row with no match (default 3).
 *                       "full" keeps going until a whole pass of the pile finds nothing.
 */

// Cards are numbers 0-51. Value = card % 13, suit = floor(card / 13).
var VALUE_NAMES = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
var SUIT_SYMBOLS = ["♠", "♦", "♣", "♥"];
var VALUE = new Uint8Array(52);
var SUIT = new Uint8Array(52);
for (var c = 0; c < 52; c++) {
    VALUE[c] = c % 13;
    SUIT[c] = Math.floor(c / 13);
}

var DEFAULT_PATIENCE = 3;

function cardName(card) {
    return VALUE_NAMES[VALUE[card]] + SUIT_SYMBOLS[SUIT[card]];
}

/**
 * Seeded random number generator (mulberry32) so games can be replayed
 */
function makeRng(seed) {
    var state = seed >>> 0;
    return function() {
        state = (state + 0x6D2B79F5) | 0;
        var t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function randomSeed() {
    return Math.floor(Math.random() * 4294967296);
}

/**
 * Fill `deck` with a fresh deck shuffled from `seed`. Fisher-Yates gives every
 * ordering an equal chance and only needs 51 swaps.
 */
function shuffledDeck(seed, deck) {
    deck = deck || new Uint8Array(52);
    var rng = makeRng(seed);
    for (var i = 0; i < 52; i++) deck[i] = i;
    for (var i = 51; i > 0; i--) {
        var j = Math.floor(rng() * (i + 1));
        var tmp = deck[i];
        deck[i] = deck[j];
        deck[j] = tmp;
    }
    return deck;
}

// The pile is a ring buffer, so pulling a card from the back is O(1) instead of Array.shift()
var pile = new Uint8Array(64);
var head = 0;
var size = 0;

function at(i) {
    return pile[(head + i) & 63];
}

function pileToArray() {
    var arr = [];
    for (var i = 0; i < size; i++) arr.push(at(i));
    return arr;
}

/**
 * Remove matches from the top of the pile until there are none left.
 * Returns the number of cards removed.
 */
function collapse(result, log) {
    var removed = 0;
    while (size >= 4) {
        var d = at(size - 1);
        var a = at(size - 4);
        if (SUIT[a] === SUIT[d]) {
            if (log) log(`  ${cardName(a)} … ${cardName(d)} same suit: remove ${cardName(at(size - 3))} ${cardName(at(size - 2))}`);
            pile[(head + size - 3) & 63] = d;
            size -= 2;
            removed += 2;
            result.pairs++;
        } else if (VALUE[a] === VALUE[d]) {
            if (log) log(`  ${cardName(a)} … ${cardName(d)} same value: remove all 4`);
            size -= 4;
            removed += 4;
            result.quads++;
        } else {
            break;
        }
    }
    if (removed > result.maxChain) result.maxChain = removed;
    return removed;
}

/**
 * Play one game with the given deck (deck[0] is flipped first).
 * `patience` is how many pulls in a row without a match before giving up (Infinity = full pass).
 */
function playDeck(deck, patience, log) {
    var result = { left: 0, leftBeforeEndgame: 0, pairs: 0, quads: 0, maxChain: 0, pulls: 0 };
    head = 0;
    size = 0;

    for (var i = 0; i < deck.length; i++) {
        pile[(head + size) & 63] = deck[i];
        size++;
        if (log) log(`Flip ${cardName(deck[i])}`.padEnd(10) + `| ${pileToArray().slice(-4).map(cardName).join(" ")}`);
        collapse(result, log);
    }

    result.leftBeforeEndgame = size;
    if (log && size >= 4) log(`\nDeck empty with ${size} cards in the pile. Pulling from the back...`);

    var idle = 0;
    while (size >= 4 && idle < patience && idle < size) {
        var card = pile[head];
        head = (head + 1) & 63;
        pile[(head + size - 1) & 63] = card;
        result.pulls++;
        if (log) log(`Pull ${cardName(card)}`.padEnd(10) + `| ${pileToArray().slice(-4).map(cardName).join(" ")}`);
        idle = collapse(result, log) > 0 ? 0 : idle + 1;
    }

    result.left = size;
    return result;
}

function parsePatience(value) {
    if (value === undefined || value === null) return DEFAULT_PATIENCE;
    if (value === "full" || value === Infinity) return Infinity;
    var n = Number(value);
    if (!(n >= 1)) throw new Error(`patience must be a number >= 1 or "full", got ${value}`);
    return n;
}

/**
 * Play one game and print every move
 */
function play(options) {
    if (typeof options === "number") options = { seed: options };
    options = options || {};
    var seed = options.seed !== undefined ? Number(options.seed) >>> 0 : randomSeed();
    var patience = parsePatience(options.patience);
    var lines = [];
    var result = playDeck(shuffledDeck(seed), patience, options.quiet ? null : (line) => lines.push(line));

    if (!options.quiet) console.log(lines.join("\n"));
    console.log(`\nSeed ${seed}: ${result.left} cards left` + (result.left === 0 ? " - you won!" : ""));
    if (result.left > 0) console.log(`Pile: ${pileToArray().map(cardName).join(" ")}`);
    return result;
}

/**
 * Play many games and collect the raw numbers
 */
function simulate(games, options) {
    options = options || {};
    games = Math.floor(games || 1000000);
    var seed = options.seed !== undefined ? Number(options.seed) >>> 0 : randomSeed();
    var patience = parsePatience(options.patience);
    var master = makeRng(seed);
    var deck = new Uint8Array(52);

    var stats = {
        games: games,
        seed: seed,
        patience: patience,
        wins: 0,
        leftHistogram: new Array(53).fill(0),
        totalPairs: 0,
        totalQuads: 0,
        endgameHelped: 0,
        winsNeedingEndgame: 0,
        maxChain: 0,
        maxChainSeed: null,
        longestLosingStreak: 0,
        firstWinSeed: null,
        worstSeed: null,
        worstLeft: -1,
        ms: 0,
    };

    var streak = 0;
    var start = Date.now();
    for (var g = 0; g < games; g++) {
        var gameSeed = Math.floor(master() * 4294967296);
        var r = playDeck(shuffledDeck(gameSeed, deck), patience);

        stats.leftHistogram[r.left]++;
        stats.totalPairs += r.pairs;
        stats.totalQuads += r.quads;
        if (r.left < r.leftBeforeEndgame) stats.endgameHelped++;
        if (r.maxChain > stats.maxChain) {
            stats.maxChain = r.maxChain;
            stats.maxChainSeed = gameSeed;
        }
        if (r.left > stats.worstLeft) {
            stats.worstLeft = r.left;
            stats.worstSeed = gameSeed;
        }
        if (r.left === 0) {
            stats.wins++;
            if (r.leftBeforeEndgame > 0) stats.winsNeedingEndgame++;
            if (stats.firstWinSeed === null) stats.firstWinSeed = gameSeed;
            streak = 0;
        } else if (++streak > stats.longestLosingStreak) {
            stats.longestLosingStreak = streak;
        }
    }
    stats.ms = Date.now() - start;
    return stats;
}

function percentile(histogram, total, p) {
    var target = p * total;
    var running = 0;
    for (var i = 0; i < histogram.length; i++) {
        running += histogram[i];
        if (running >= target) return i;
    }
    return histogram.length - 1;
}

function pct(n, total) {
    return (100 * n / total).toFixed(3) + "%";
}

/**
 * Play many games and print statistics
 */
function stats(games, options) {
    var s = simulate(games, options);
    var n = s.games;
    var hist = s.leftHistogram;

    var sum = 0, sumSq = 0, min = 52, max = 0;
    for (var i = 0; i <= 52; i++) {
        if (!hist[i]) continue;
        sum += i * hist[i];
        sumSq += i * i * hist[i];
        if (i < min) min = i;
        if (i > max) max = i;
    }
    var mean = sum / n;
    var sd = Math.sqrt(Math.max(0, sumSq / n - mean * mean));

    // Each game is independent, so "games until a win" is geometric with p = win rate.
    // No need to actually replay games until a win to get these numbers.
    var p = s.wins / n;
    var z = 1.96;
    var wilsonCenter = (p + z * z / (2 * n)) / (1 + z * z / n);
    var wilsonHalf = (z / (1 + z * z / n)) * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
    var gamesUntil = (q) => p > 0 ? Math.ceil(Math.log(1 - q) / Math.log(1 - p)) : Infinity;

    console.log(`\n${n.toLocaleString()} games in ${(s.ms / 1000).toFixed(2)}s ` +
        `(${Math.round(n / Math.max(s.ms, 1) * 1000).toLocaleString()} games/sec), seed ${s.seed}, patience ${s.patience}`);

    console.log(`\nWins`);
    console.log(`  Win rate:                  ${pct(s.wins, n)}  (1 in ${p > 0 ? Math.round(1 / p).toLocaleString() : "∞"})`);
    console.log(`  95% confidence interval:   ${pct(wilsonCenter - wilsonHalf, 1)} - ${pct(wilsonCenter + wilsonHalf, 1)}`);
    console.log(`  Average games to win:      ${p > 0 ? (1 / p).toFixed(1) : "∞"}`);
    console.log(`  Median games to win:       ${gamesUntil(0.5)}`);
    console.log(`  90% chance of a win within ${gamesUntil(0.9)} games`);
    console.log(`  Wins that needed endgame:  ${s.wins ? pct(s.winsNeedingEndgame, s.wins) : "-"}`);
    console.log(`  Longest losing streak:     ${s.longestLosingStreak.toLocaleString()}`);
    if (s.firstWinSeed !== null) console.log(`  A winning game to replay:  node flipcard.js play --seed ${s.firstWinSeed}`);

    console.log(`\nCards left over`);
    console.log(`  Mean ${mean.toFixed(2)}, std dev ${sd.toFixed(2)}, min ${min}, max ${max}`);
    console.log(`  Percentiles: 10th ${percentile(hist, n, 0.1)}, 25th ${percentile(hist, n, 0.25)}, ` +
        `median ${percentile(hist, n, 0.5)}, 75th ${percentile(hist, n, 0.75)}, 90th ${percentile(hist, n, 0.9)}`);
    console.log(`  Worst game (${s.worstLeft} left):      node flipcard.js play --seed ${s.worstSeed}`);

    console.log(`\nMoves per game`);
    console.log(`  Same-suit removals (2 cards):  ${(s.totalPairs / n).toFixed(2)}`);
    console.log(`  Same-value removals (4 cards): ${(s.totalQuads / n).toFixed(2)}`);
    console.log(`  Endgame removed cards in:      ${pct(s.endgameHelped, n)} of games`);
    console.log(`  Biggest chain from one card:   ${s.maxChain} cards (node flipcard.js play --seed ${s.maxChainSeed})`);

    // Cards are always removed 2 or 4 at a time, so only even counts can be left
    console.log(`\nDistribution of cards left (only even numbers are possible)`);
    var peak = Math.max.apply(null, hist);
    for (var i = 0; i <= max; i += 2) {
        var bar = "█".repeat(Math.round(40 * hist[i] / peak));
        console.log(`  ${String(i).padStart(2)} ${pct(hist[i], n).padStart(8)} ${bar}`);
    }
}

/**
 * Keep playing until a game ends with exactly `left` cards (0 = a win, 52 = nothing matched)
 */
function until(left, options) {
    left = left === undefined ? 0 : Number(left);
    if (left % 2 !== 0 || left < 0 || left > 52) {
        console.log(`Only even numbers from 0 to 52 can be left over.`);
        return;
    }
    options = options || {};
    var seed = options.seed !== undefined ? Number(options.seed) >>> 0 : randomSeed();
    var patience = parsePatience(options.patience);
    var limit = options.max ? Number(options.max) : 1e9;
    var master = makeRng(seed);
    var deck = new Uint8Array(52);
    var start = Date.now();

    for (var g = 1; g <= limit; g++) {
        var gameSeed = Math.floor(master() * 4294967296);
        if (playDeck(shuffledDeck(gameSeed, deck), patience).left === left) {
            console.log(`It took ${g.toLocaleString()} games (${((Date.now() - start) / 1000).toFixed(2)}s) to get ${left} cards left.`);
            console.log(`Starting deck (first flip first): ${Array.from(deck).map(cardName).join(" ")}`);
            console.log(`Replay it: node flipcard.js play --seed ${gameSeed}` + (patience !== DEFAULT_PATIENCE ? ` --patience ${patience === Infinity ? "full" : patience}` : ""));
            return gameSeed;
        }
    }
    console.log(`No game with ${left} cards left in ${limit.toLocaleString()} games.`);
}

/**
 * Play the same decks with the default endgame and a full-pass endgame
 */
function compare(games, options) {
    options = options || {};
    var seed = options.seed !== undefined ? Number(options.seed) >>> 0 : randomSeed();
    games = Math.floor(games || 1000000);
    var rules = [DEFAULT_PATIENCE, 10, Infinity];
    console.log(`\n${games.toLocaleString()} identical decks per rule (seed ${seed})\n`);
    console.log(`  Patience   Win rate    1 in    Mean left`);
    rules.forEach((patience) => {
        var s = simulate(games, { seed: seed, patience: patience });
        var sum = s.leftHistogram.reduce((acc, count, left) => acc + count * left, 0);
        console.log(`  ${String(patience === Infinity ? "full" : patience).padEnd(9)}  ${pct(s.wins, s.games).padStart(8)}  ` +
            `${(s.wins ? Math.round(s.games / s.wins).toLocaleString() : "∞").padStart(6)}    ${(sum / s.games).toFixed(2)}`);
    });
}

function help() {
    console.log(`
Commands (from the terminal: node flipcard.js <command> [--option value])
  play({ seed, patience, quiet })    play one game and show every move
  stats(games, { seed, patience })   play many games and print statistics
  until(left, { seed, patience })    play until a game ends with \`left\` cards (default 0 = win)
  compare(games, { seed })           compare endgame rules on the same decks
  simulate(games, { seed, patience }) return the raw statistics object
  help()                             show this message

Examples
  play()            play(12345)          stats(100000)
  until(52)         compare(200000)      stats(1e6, { patience: "full" })
`);
}

function parseArgs(argv) {
    var options = {};
    var positional = [];
    for (var i = 0; i < argv.length; i++) {
        if (argv[i].startsWith("--")) {
            var key = argv[i].slice(2);
            var next = argv[i + 1];
            if (next === undefined || next.startsWith("--")) {
                options[key] = true;
            } else {
                options[key] = next;
                i++;
            }
        } else {
            positional.push(argv[i]);
        }
    }
    return { command: positional[0], args: positional.slice(1), options: options };
}

function startRepl() {
    console.log(`One Handed Solitaire. Type help() for commands, .exit to quit.`);
    var replServer = require("repl").start({ prompt: "solitaire> ", ignoreUndefined: true });
    Object.assign(replServer.context, { play, stats, until, compare, simulate, help });
}

function main() {
    var { command, args, options } = parseArgs(process.argv.slice(2));
    switch (command) {
        case undefined:
        case "repl":
            startRepl();
            break;
        case "play":
            play({ seed: options.seed ?? args[0], patience: options.patience, quiet: options.quiet });
            break;
        case "stats":
            stats(Number(options.games ?? args[0] ?? 1000000), options);
            break;
        case "until":
            until(options.left ?? args[0] ?? 0, options);
            break;
        case "compare":
            compare(Number(options.games ?? args[0] ?? 1000000), options);
            break;
        case "help":
        case "--help":
            help();
            break;
        default:
            console.log(`Unknown command "${command}".`);
            help();
            process.exitCode = 1;
    }
}

module.exports = { play, stats, until, compare, simulate, playDeck, shuffledDeck };

if (require.main === module) main();
