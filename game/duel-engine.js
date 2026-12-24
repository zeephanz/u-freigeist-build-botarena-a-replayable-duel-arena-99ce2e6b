// BotArena duel engine — pure, deterministic, no DOM, no network.
// Rules: 30 orders (size 1-5, ceiling 8-28) from the seed. Each bot starts each
// playing with 24 capacity. Hidden integer bid or pass; valid iff bid > cost
// (3 per unit), bid <= ceiling, capacity >= size. Lowest valid bid wins, equal
// bids go to seat A (fixed priority). Winner spends `size` capacity and earns
// bid - cost. No valid bid: nobody wins. The same 30 orders are played twice
// with seats swapped; higher total profit wins the duel.
import { visibleStateForBot, botById } from "./bot-interface.js";

export const ORDERS_PER_DUEL = 30, START_CAPACITY = 24, COST_PER_UNIT = 3, TIE_PRIORITY_SEAT = "A";

export function seededRng(seed) { // mulberry32 — same seed, same stream, everywhere
  let t = (Number(seed) >>> 0) || 1;
  return () => { t += 0x6D2B79F5; let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
}
export function generateOrders(seed) {
  const rng = seededRng(seed);
  return Array.from({ length: ORDERS_PER_DUEL }, (_, i) => {
    const size = 1 + Math.floor(rng() * 5);
    return { index: i + 1, size, ceiling: 8 + Math.floor(rng() * 21), cost: COST_PER_UNIT * size };
  });
}
export function judgeBids(order, bidA, bidB, capA, capB) {
  const valid = (bid, cap) => Number.isInteger(bid) && bid > order.cost && bid <= order.ceiling && cap >= order.size;
  const aOk = valid(bidA, capA), bOk = valid(bidB, capB);
  let winner = null, why;
  if (aOk && bOk && bidA === bidB) { winner = TIE_PRIORITY_SEAT; why = `Tie at ${bidA} — seat A has fixed priority`; }
  else if (aOk && (!bOk || bidA < bidB)) { winner = "A"; why = bOk ? `Lowest valid bid ${bidA} beats ${bidB}` : "Only valid bid"; }
  else if (bOk) { winner = "B"; why = aOk ? `Lowest valid bid ${bidB} beats ${bidA}` : "Only valid bid"; }
  else why = bidA == null && bidB == null ? "Both bots passed — nobody wins this order"
    : `No valid bid (must be > cost ${order.cost}, ≤ ceiling ${order.ceiling}, capacity ≥ ${order.size}) — nobody wins`;
  const reason = (bid, cap, ok) => bid == null ? "pass" : ok ? `valid ${bid}` :
    bid <= order.cost ? `${bid} ≤ cost ${order.cost}` : bid > order.ceiling ? `${bid} > ceiling ${order.ceiling}` : `capacity ${cap} < size ${order.size}`;
  return { winner, why, aOk, bOk, aReason: reason(bidA, capA, aOk), bReason: reason(bidB, capB, bOk) };
}
function playSequence(orders, botA, botB, seed, playing) {
  const a = { bot: botA, capacity: START_CAPACITY, score: 0, won: 0 };
  const b = { bot: botB, capacity: START_CAPACITY, score: 0, won: 0 };
  const rng = seededRng(seed * 7919 + playing * 104729);
  const rows = orders.map((order, i) => {
    const base = { order, playing, seed, a, b, remainingOrders: orders.slice(i + 1), rngValue: rng() };
    const bidA = botA.decideBid(visibleStateForBot(base, "A"));
    const bidB = botB.decideBid(visibleStateForBot({ ...base, rngValue: rng() }, "B"));
    const judged = judgeBids(order, bidA, bidB, a.capacity, b.capacity);
    const before = { capA: a.capacity, capB: b.capacity, scoreA: a.score, scoreB: b.score };
    let profit = 0;
    if (judged.winner) { const w = judged.winner === "A" ? a : b;
      profit = (judged.winner === "A" ? bidA : bidB) - order.cost;
      w.capacity -= order.size; w.score += profit; w.won++; }
    return { playing, ...order, seatA: botA.id, seatB: botB.id, bidA, bidB, ...judged, profit,
      ...before, capAAfter: a.capacity, capBAfter: b.capacity, scoreAAfter: a.score, scoreBAfter: b.score };
  });
  return { rows, a, b };
}
export function runDuel(botX, botY, seed) { // X in seat A first, then seats swap, same 30 orders
  const orders = generateOrders(seed);
  const p1 = playSequence(orders, botX, botY, seed, 1);
  const p2 = playSequence(orders, botY, botX, seed, 2);
  const totalX = p1.a.score + p2.b.score, totalY = p1.b.score + p2.a.score;
  const log = { app: "BotArena", version: 1, seed: Number(seed), botX: botX.id, botY: botY.id,
    tiePrioritySeat: TIE_PRIORITY_SEAT, orders, rows: [...p1.rows, ...p2.rows],
    playing1: { seatA: botX.id, seatB: botY.id, scoreA: p1.a.score, scoreB: p1.b.score },
    playing2: { seatA: botY.id, seatB: botX.id, scoreA: p2.a.score, scoreB: p2.b.score },
    totalX, totalY, winner: totalX === totalY ? "draw" : totalX > totalY ? botX.id : botY.id };
  log.hash = hashDuelLog(log);
  return log;
}
export function hashDuelLog(log) { // cyrb53 over the canonical log — replay proof
  const text = JSON.stringify([log.seed, log.botX, log.botY, log.rows.map((r) =>
    [r.playing, r.index, r.size, r.ceiling, r.bidA, r.bidB, r.winner, r.profit])]);
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
}
export function exportBotLog(log) { return JSON.stringify(log, null, 2); } // full duel log as JSON
export function importBotLog(jsonText) { // parse + verify: re-run from seed, hashes must match
  const log = JSON.parse(jsonText);
  if (log.app !== "BotArena" || !Array.isArray(log.rows) || log.rows.length !== 60)
    throw new Error("Not a BotArena duel log (need app, seed, botX, botY, 60 rows)");
  const rerun = runDuel(botById(log.botX), botById(log.botY), log.seed);
  return { log, verified: rerun.hash === log.hash, rerunHash: rerun.hash };
}
export function runRoundRobin(bots, seeds) { // every pair, both seat orders are inside each duel
  const table = new Map(bots.map((b) => [b.id, { bot: b, w: 0, d: 0, l: 0, pts: 0, score: 0, duels: 0 }]));
  const matrix = {};
  for (let i = 0; i < bots.length; i++) for (let j = i + 1; j < bots.length; j++)
    for (const seed of seeds) {
      const log = runDuel(bots[i], bots[j], seed), x = table.get(bots[i].id), y = table.get(bots[j].id);
      x.duels++; y.duels++; x.score += log.totalX; y.score += log.totalY;
      const key = `${bots[i].id}|${bots[j].id}`; matrix[key] = matrix[key] || { xw: 0, d: 0, yw: 0 };
      if (log.winner === "draw") { x.d++; y.d++; x.pts++; y.pts++; matrix[key].d++; }
      else if (log.winner === bots[i].id) { x.w++; y.l++; x.pts += 3; matrix[key].xw++; }
      else { y.w++; x.l++; y.pts += 3; matrix[key].yw++; }
    }
  return { rows: [...table.values()].map((r) => ({ ...r, avg: r.score / r.duels }))
    .sort((p, q) => q.pts - p.pts || q.avg - p.avg), matrix };
}
export function compareBotVersions(botX, botY, opponents, seeds) { // X vs Y vs same foes, same seeds
  const run = (bot) => opponents.flatMap((opp) => seeds.map((seed) => ({ opp, seed, log: runDuel(bot, opp, seed) })));
  const xRuns = run(botX), yRuns = run(botY);
  const sum = (runs) => runs.reduce((n, r) => n + r.log.totalX, 0);
  const changedOrders = [];
  xRuns.forEach((xr, k) => { const yr = yRuns[k];
    xr.log.rows.forEach((row, i) => { const other = yr.log.rows[i];
      const myBid = row.seatA === botX.id ? row.bidA : row.bidB;
      const otherBid = other.seatA === botY.id ? other.bidA : other.bidB;
      if (myBid !== otherBid) changedOrders.push({ opp: xr.opp.label, seed: xr.seed, playing: row.playing,
        index: row.index, size: row.size, ceiling: row.ceiling, bidX: myBid, bidY: otherBid }); }); });
  return { xRuns, yRuns, totalX: sum(xRuns), totalY: sum(yRuns), changedOrders };
}
