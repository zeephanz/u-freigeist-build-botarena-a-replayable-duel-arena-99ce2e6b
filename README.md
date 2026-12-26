# BotArena — replayable sealed-bid duels

![make.fun](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)
![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/zeephanz/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/rank.svg)
![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/zeephanz/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/reward.svg)

A complete browser app where autonomous bot strategies duel over delivery orders.
Watch a duel order by order, replay a loss move by move from its seed, run a
round-robin league, and compare two versions of your bot on identical tasks.

## Open it

No build step, no network. Serve the folder with any static server:

```sh
node serve.ts        # then open http://localhost:8080
```

(ES modules need http; opening `game/index.html` by double-click will not load them in Chrome.)

## The duel rules

- 30 delivery orders, each size 1–5 capacity units, price ceiling 8–28 points.
- Each bot starts each leg with 24 capacity units. Cost is 3 points per unit.
- On every order both bots submit one hidden whole-number bid, or pass.
- A bid is valid only if `cost < bid ≤ ceiling` and the bot has capacity left.
- Lowest valid bid wins; equal bids go to seat A (fixed priority, shown in the UI).
- No valid bid: the order goes to nobody. Winner spends capacity, earns `bid − cost`.
- The same 30 orders are played twice with seats swapped; higher total wins, equal is a draw.

## Screens

1. **Arena / live duel** — pick bot A, bot B and a seed; play, pause, step forward/back,
   scrub all 60 steps (30 orders × 2 legs) with both bids, winner, capacity and score visible.
2. **Replay** — reopen any finished duel from its seed, step every order, read why it was
   won or lost; seed and duel-log hash are shown large and re-verified.
3. **Leaderboard** — round-robin of all 6 built-in bots, every ordered pair (both seat
   orders): W/D/L, league points (3/1/0), average score and margin.
4. **Version lab** — Taktik v1 vs v2 against the same three opponents on the same seeds:
   score difference plus the orders where the winner flipped.
5. **Developer** — the bot interface, plus JSON export/import of a full duel log
   (import re-verifies format, 30 orders, 2 swapped legs and the log hash).

## Bot interface

A bot is a plain object `{ name, blurb, bid(state, ctx) }`:

```js
bid(state, ctx) {
  // state.order {n, size, ceiling} · state.capacityLeft · state.score · state.seat
  // state.ordersLeft · state.history (revealed rows) · ctx {seed, leg}
  // return a whole-number bid with 3*size < bid <= ceiling, or null to pass
}
```

Built-ins (`game/src/reference-bots.js`): **Sprint** (cost+1 volume), **Marge** (65% margin),
**Taktik** (adaptive capacity/orders-left), **Orakel** (shadow price λ per capacity unit),
**Momentum** (undercuts the rival's average winning margin from history),
**Zufall-fix** (seeded pseudo-random). All deterministic — no clock, no `Math.random`.

## Add a bot

Copy any bot in `game/src/reference-bots.js`, change its `bid()`, add it to
`REFERENCE_BOTS`. Arena, leaderboard and version lab pick it up automatically.

## Determinism & tests

Same seed + same two bots = byte-identical duel log, every time; the replay screen shows
the seed and a short hash of the log. `node tests/selftest.mjs` checks the rules
(tie priority, invalid bids, nobody-wins, seat swap), determinism over 200 seeds,
league arithmetic, version-lab diffs and JSON round-trip/tamper rejection.

## Layout

- `game/` — the app (`index.html` + `src/duel-engine.js`, `reference-bots.js`,
  `leaderboard-and-versions.js`, `duel-log-json.js`, `arena-ui.js`)
- `main.ts` — Node 22 entry that copies `game/` + `screenshots/` to `/output` and writes `dossier.json`
- `screenshots/` — 4 real captures: arena, replay, leaderboard, version comparison
- MIT license in `LICENSE`. No libraries, no network requests, no tracking.
