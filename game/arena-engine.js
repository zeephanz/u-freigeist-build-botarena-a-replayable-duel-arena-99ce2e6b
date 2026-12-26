// Deterministic sealed-bid duel engine. Same seed + same bots -> byte-identical duel log.
import { BOTS, RULES, VERSION_X, VERSION_Y } from './bot-interface.js';
export function seededRandom(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function ordersForSeed(seed) { // exactly 30 orders, size 1-5, ceiling 8-28
  const rnd = seededRandom(seed);
  return Array.from({ length: RULES.orders }, (_, i) => ({
    index: i + 1, size: 1 + Math.floor(rnd() * 5), ceiling: 8 + Math.floor(rnd() * 21),
  }));
}
export function hashDuelLog(log) { // FNV-1a over the canonical log, short hex shown on replay
  const text = JSON.stringify(log); let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}
const valid = (bid, order, capacity) =>
  bid !== null && Number.isInteger(bid) && bid > RULES.costPerUnit * order.size &&
  bid <= order.ceiling && order.size <= capacity;
// One playing of the sequence. seatA/seatB are bots; tie on equal valid bids -> Seat A (fixed, shown in UI).
export function playLeg(seed, seatA, seatB) {
  const orders = ordersForSeed(seed);
  const cap = { A: RULES.startCapacity, B: RULES.startCapacity };
  const score = { A: 0, B: 0 }; const rows = [];
  for (const order of orders) {
    const cost = RULES.costPerUnit * order.size;
    const state = (seat) => ({ orderIndex: order.index, ordersLeft: RULES.orders - order.index + 1,
      size: order.size, ceiling: order.ceiling, cost, myCapacity: cap[seat], seat, seed });
    const bidA = seatA.bid(state('A')), bidB = seatB.bid(state('B'));
    const okA = valid(bidA, order, cap.A), okB = valid(bidB, order, cap.B);
    let winner = null, why;
    if (okA && okB && bidA === bidB) { winner = 'A'; why = `tie ${bidA}=${bidB} → Seat A priority`; }
    else if (okA && (!okB || bidA < bidB)) { winner = 'A'; why = okB ? `lowest valid bid ${bidA} < ${bidB}` : 'only valid bid'; }
    else if (okB) { winner = 'B'; why = okA ? `lowest valid bid ${bidB} < ${bidA}` : 'only valid bid'; }
    else why = bidA === null && bidB === null ? 'both passed → nobody' : 'no valid bid (≤cost, >ceiling or no capacity) → nobody';
    let profit = 0;
    if (winner) { profit = (winner === 'A' ? bidA : bidB) - cost; cap[winner] -= order.size; score[winner] += profit; }
    rows.push({ ...order, cost, bidA, bidB, okA, okB, winner, why, profit,
      capA: cap.A, capB: cap.B, scoreA: score.A, scoreB: score.B });
  }
  return { seatA: seatA.name, seatB: seatB.name, rows, scoreA: score.A, scoreB: score.B };
}
// A duel = same 30 orders twice, seats swapped, fresh 24 capacity each leg. Higher total wins.
export function runDuel(seed, botA, botB) {
  const leg1 = playLeg(seed, botA, botB), leg2 = playLeg(seed, botB, botA);
  const totalA = leg1.scoreA + leg2.scoreB, totalB = leg1.scoreB + leg2.scoreA;
  const log = { seed, botA: botA.name, botB: botB.name, legs: [leg1, leg2], totalA, totalB,
    verdict: totalA === totalB ? 'draw' : totalA > totalB ? botA.name : botB.name };
  log.hash = hashDuelLog({ ...log });
  return log;
}
// Round-robin: every pair, both seat orders (one duel each already swaps seats; seeds fixed per pair).
export function roundRobinLeaderboard(seeds = [11, 42, 777]) {
  const table = new Map(BOTS.map((b) => [b.name, { name: b.name, w: 0, d: 0, l: 0, pts: 0, score: 0, duels: 0 }]));
  const matrix = {};
  for (let i = 0; i < BOTS.length; i++) for (let j = i + 1; j < BOTS.length; j++) {
    let aWins = 0, bWins = 0;
    for (const seed of seeds) {
      const log = runDuel(seed + i * 100 + j, BOTS[i], BOTS[j]);
      const A = table.get(BOTS[i].name), B = table.get(BOTS[j].name);
      A.duels++; B.duels++; A.score += log.totalA; B.score += log.totalB;
      if (log.totalA > log.totalB) { A.w++; B.l++; A.pts += 3; aWins++; }
      else if (log.totalB > log.totalA) { B.w++; A.l++; B.pts += 3; bWins++; }
      else { A.d++; B.d++; A.pts++; B.pts++; }
    }
    matrix[`${BOTS[i].name} v ${BOTS[j].name}`] = `${aWins}–${bWins}`;
  }
  const rows = [...table.values()].map((r) => ({ ...r, avg: (r.score / r.duels).toFixed(1) }))
    .sort((x, y) => y.pts - x.pts || y.avg - x.avg);
  return { rows, matrix, seeds };
}
// Version comparison: X and Y vs the same 3 opponents on the same seeds; list orders whose result changed.
export function compareVersions(opponents = [BOTS[0], BOTS[1], BOTS[4]], seeds = [42, 777, 2026]) {
  const runs = opponents.map((opp, k) => {
    const seed = seeds[k % seeds.length];
    const x = runDuel(seed, VERSION_X, opp), y = runDuel(seed, VERSION_Y, opp);
    const changed = [];
    x.legs.forEach((leg, li) => leg.rows.forEach((row, ri) => {
      const other = y.legs[li].rows[ri];
      const mine = li === 0 ? row.winner : (row.winner === 'A' ? 'B' : row.winner === 'B' ? 'A' : null);
      const theirs = li === 0 ? other.winner : (other.winner === 'A' ? 'B' : other.winner === 'B' ? 'A' : null);
      if (mine !== theirs || row.profit !== other.profit)
        changed.push({ leg: li + 1, order: row.index, size: row.size, ceiling: row.ceiling,
          x: `${row.bidA ?? 'pass'}→${mine ?? '—'} +${li === 0 ? row.profit : 0}`,
          y: `${other.bidA ?? 'pass'}→${theirs ?? '—'} +${li === 0 ? other.profit : 0}` });
    }));
    return { opponent: opp.name, seed, xTotal: x.totalA, yTotal: y.totalA, oppVsX: x.totalB, oppVsY: y.totalB, changed };
  });
  return { runs, xSum: runs.reduce((s, r) => s + r.xTotal, 0), ySum: runs.reduce((s, r) => s + r.yTotal, 0) };
}
