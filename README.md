# Ledgerclash — BotArena

A replayable duel arena for autonomous bots. Two bot strategies compete over
30 sealed-bid delivery orders; the identical order sequence is then played
again with seats swapped. Watch a duel live, replay a loss order by order with
the reason each order landed, run a round-robin league, and compare two
versions of your bot on identical tasks.

## Open the app

Static files, no build step, no network requests. Serve `game/` with any
static HTTP server and open it in desktop Chrome:

```sh
cd game && python3 -m http.server 8080   # then http://localhost:8080
# or from the repo root: node serve.ts
```

Deep links: `?shot=arena|replay|league|compare|developer&seed=<seed>&step=<1-60>&x=<bot>&y=<bot>`.

## The rules (enforced exactly by `game/src/duel-engine.js`)

- A duel is 30 delivery orders, played twice: leg 2 replays the identical
  orders with seats swapped. Higher total wins; equal totals draw.
- Each order needs 1–5 capacity units and pays at most 8–28 points (ceiling).
  Cost is 3 points per unit. Each bot starts each leg with 24 capacity.
- On every order both bots see the size, the ceiling and their own remaining
  capacity, and submit one hidden integer bid or pass.
- A bid is valid only if it is above cost, at or below the ceiling, and the
  bot's capacity covers the order. The lowest valid bid wins; on equal bids
  **Seat A** has fixed priority (shown in the UI).
- The winner spends the capacity and earns its own bid minus cost.
- An order with no valid bid (e.g. ceiling never clears cost) goes to nobody.

## Screens

1. **Arena** — pick bot X, bot Y and a seed; play / pause / step forward and
   back through all 60 order-events with both sealed bids revealed, capacity
   pips, running score and a score-race chart.
2. **Replay** — open any finished duel from its seed, scrub every order, read
   why it was won or lost. Seed and duel-log hash are shown large.
3. **League** — round-robin of all six built-in bots (each pair, both seat
   orders via the seat swap), wins/draws/losses, league points (3/1/0),
   average score, plus a head-to-head matrix.
4. **Version Lab** — version X vs version Y against the same three opponents
   on the same seeds: totals, per-opponent delta, and the orders whose result
   changed, biggest swing first.
5. **Developer** — the bot interface and duel-log JSON export/import.
   Import re-hashes the log and re-plays it from its seed before trusting it.

## Built-in bots (deterministic)

SPRINT (bids cost+1, wins volume), MARGE (holds out for margin), TAKTIK v1
(capacity-aware shading), TAKTIK v2 (v1 + value-density gate + margin-aware
shading), LEDGER (prices profit per capacity unit), ZUFALL-FIX (seeded
pseudo-random — same seed, same chaos).

## The bot interface / add a bot

A bot is a JavaScript object with `bid(visibleState)` returning an integer bid
or `null` to pass. `visibleState` is
`{seed, leg, seat, index, ordersLeft, size, ceiling, cost, capacity, random}`
— the rival's bid and capacity are never in it. `random` is a seeded PRNG,
deterministic per seed+leg+bot.

```js
export const MyBot = {
  id: "my-bot", name: "MY BOT", color: "#e4572e",
  tagline: "What this strategy believes",
  bid(state) {
    if (state.capacity < state.size) return null;
    const density = (state.ceiling - state.cost) / state.size;
    if (density < 1 && state.ordersLeft > 6) return null;
    return Math.min(state.ceiling, state.cost + 5);
  },
};
```

Add it to `REFERENCE_BOTS` in `game/src/reference-bots.js` and it appears in
the Arena, League and Version Lab. The engine (`duel-engine.js`) validates
every bid, so a buggy bot can only pass or lose — never break a duel.

## Determinism

Same seed + same two bots ⇒ exactly the same duel log, byte for byte. The log
(`botarena-duel-log/v1`) carries the orders, both legs, every bid, validity,
the why sentence, and capacity/score after each order, plus a short hash of
its canonical form shown on the Arena and Replay screens.

## Layout

- `game/index.html`, `game/src/style.css` — the paper-ledger war-room shell
- `game/src/duel-engine.js` — rules, order sequence, leg/duel runner, log hash
- `game/src/reference-bots.js` — the six deterministic built-in bots
- `game/src/league-and-versions.js` — round-robin + version comparison
- `game/src/arena-ui.js` — the five screens, JSON export/import
- `main.ts` — hands `game/`, `screenshots/` and `dossier.json` to `/output`
- `screenshots/` — 1-arena, 2-replay, 3-league, 4-version-lab (real captures)

MIT licensed (see `LICENSE`). No third-party libraries.
