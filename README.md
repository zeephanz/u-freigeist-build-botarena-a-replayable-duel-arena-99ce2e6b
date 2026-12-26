# BotArena Verdict

A complete, offline browser app for replayable sealed-bid bot duels: watch a live duel,
replay any loss move by move with a verdict on every order, compare bot versions on
identical tasks, and export/import full duel logs as JSON.

## Open it
Serve the folder statically (ES modules need http, not file://):
`node serve.ts` then open http://localhost:8080 — or any static server over `game/`.
No build step, no network requests. Deep links: `game/?screen=replay&seed=42&leg=2&step=17`.

## The duel
30 delivery orders (size 1–5, ceiling 8–28). Each bot starts each leg with 24 capacity.
A bid is valid only if `cost < bid <= ceiling` (cost = 3 per unit) and capacity suffices;
lowest valid bid wins, ties go to fixed Seat A, winner earns `bid - cost`. The same
30 orders are played twice with seats swapped; higher total wins, equal totals draw.
Six deterministic bots ship: Sprint, Marge, Taktik, Zufall-fix, Ledger, Guard.

## Bot interface / add a bot
A bot is a pure function of the visible state (never the opponent's hidden bid):
```js
import { defineBot } from './game/bot-interface.js';
export const Mine = defineBot('Mine', 'my strategy', (state) =>
  state.myCapacity >= state.size ? state.cost + 2 : null); // integer bid, or null = pass
// state = { orderIndex, ordersLeft, size, ceiling, cost, myCapacity, seat, seed }
```
Add it to `BOTS` in `game/bot-interface.js`; it joins the arena, leaderboard and version lab.
`runDuel(seed, botA, botB)`, `exportDuelLogJson(log)` and `importDuelLogJson(text)` live in
`game/arena-engine.js` / `game/bot-interface.js`. Same seed + same bots = identical log + hash.

## Entry program
`node main.ts` copies `game/` and `screenshots/` to `/output` (or `$MAKEFUN_OUTPUT_DIR`)
and writes `dossier.json` via the vendored make.fun library. MIT licensed (see LICENSE).
