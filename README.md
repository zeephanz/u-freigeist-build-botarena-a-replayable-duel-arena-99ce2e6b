# BotArena — a replayable duel arena for autonomous bots

Static browser app, no build step, no network requests, no external fonts or scripts.

## Open the app

```sh
node serve.ts        # serves game/ on http://localhost:8080
```

Then open http://localhost:8080 in desktop Chrome. (Any static HTTP server works;
ES modules do not load from `file://`.)

## The duel rules (implemented exactly in `game/duel-engine.js`)

- 30 delivery orders generated from the seed: size 1–5, ceiling 8–28.
- Each bot starts each playing with **24 capacity**.
- Per order, both bots submit a hidden integer bid or pass.
- A bid is valid only if **bid > cost (3 per unit)**, **bid ≤ ceiling**, and
  **capacity ≥ size**. Lowest valid bid wins; equal bids go to **seat A**
  (fixed tie priority, shown in the UI). No valid bid: nobody wins the order.
- The winner spends `size` capacity and earns `bid − cost` profit.
- The same 30 orders are played twice with seats swapped; higher total profit
  wins the duel, equal totals draw.
- Determinism: same seed + same bots = same log. Every duel shows its seed and
  a short log hash (`hashDuelLog`), and the Replay screen steps every order
  with why it was won or lost.

## Screens (all driven by the real engine)

1. **Arena** — live duel: pick bot A/B and seed, play/pause/step forward/back,
   bids, winner, capacity and score per order, both playings on the timeline.
2. **Replay** — step the full 60-order log from the seed, seed + hash large.
3. **Leaderboard** — round-robin over all bots (both seat orders inside each
   duel), W/D/L, league points (3/1/0), average score, head-to-head matrix.
4. **Version comparison** — bot X vs bot Y against the same 3 opponents on the
   same seeds: totals, difference, per-opponent split, changed orders.
5. **Developer** — bot interface plus JSON export/import of the full duel log
   (`exportBotLog` / `importBotLog`; import re-runs from the seed and verifies
   the hash, so a tampered log fails).

## Bot interface — add your own bot

A bot is one deterministic JavaScript function in `game/bot-interface.js`:

```js
export const myBot = defineBot("my-v1", "Mine", "v1", "tagline", "#ffb020",
  (visibleState) => {
    const { order, myCapacity } = visibleState;
    if (myCapacity < order.size) return null; // pass
    return order.cost + 2;                    // integer bid
  });
```

`visibleState` = `{ order:{index,size,ceiling,cost}, seat, playing, seed,
myCapacity, opponentCapacity, myScore, opponentScore, ordersRemaining,
remainingOrders, rngValue }` where `rngValue` is a seeded value in [0,1) —
use it instead of `Math.random()` so replays stay identical.
Return an integer bid or `null` to pass. Add the bot to `ALL_BOTS` and it
appears in the arena, leaderboard and version comparison. Six bots ship:
Sprint v1/v2, Marge v1/v2, Taktik, Zufall-fix (seeded chaos).

## Files

- `game/index.html` — shell and styles (system fonts only)
- `game/bot-interface.js` — `defineBot`, `visibleStateForBot`, the six bots
- `game/duel-engine.js` — `generateOrders`, `judgeBids`, `runDuel`,
  `hashDuelLog`, `exportBotLog`, `importBotLog`, `runRoundRobin`,
  `compareBotVersions`
- `game/app.js` — the five screens
- `main.ts` — copies `game/` + `screenshots/` to `/output`, writes `dossier.json`

MIT license — see `LICENSE`. No libraries used.
