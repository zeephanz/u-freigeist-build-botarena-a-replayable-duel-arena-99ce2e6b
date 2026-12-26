// BotArena duel engine — the sealed-bid rules, exactly as briefed.
// 30 orders (size 1-5, ceiling 8-28) · each bot starts each leg with 24 capacity
// cost 3/unit · a bid is valid only if cost < bid <= ceiling and capacity suffices
// lowest valid bid wins, ties go to seat 0 (fixed, shown in the UI) · no valid bid = nobody
// winner spends capacity, earns bid - cost · same orders twice, seats swapped, higher total wins.
export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const SEAT_PRIORITY = 0; // seat 0 wins equal bids, always

export function hashSeed(seed) { // string/number seed -> uint32, stable everywhere
  const s = String(seed); let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function mulberry32(a) { // tiny deterministic PRNG, same stream in every browser
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function makeOrders(seed) { // the 30 delivery orders a seed deals, both legs share them
  const rnd = mulberry32(hashSeed(seed));
  return Array.from({ length: ORDERS_PER_DUEL }, (_, i) => ({
    n: i + 1, size: 1 + Math.floor(rnd() * 5), ceiling: 8 + Math.floor(rnd() * 21),
  }));
}
export function bidVerdict(bid, order, capacityLeft) { // why a bid counts or not, in plain words
  const cost = COST_PER_UNIT * order.size;
  if (bid === null || bid === undefined) return { valid: false, why: 'passed' };
  if (!Number.isInteger(bid)) return { valid: false, why: 'not a whole number' };
  if (capacityLeft < order.size) return { valid: false, why: `only ${capacityLeft} capacity left, order needs ${order.size}` };
  if (bid <= cost) return { valid: false, why: `bid ${bid} is not above cost ${cost} (3 × ${order.size})` };
  if (bid > order.ceiling) return { valid: false, why: `bid ${bid} is above ceiling ${order.ceiling}` };
  return { valid: true, why: `valid: cost ${cost} < ${bid} ≤ ceiling ${order.ceiling}` };
}
export function resolveOrder(order, bids, capacities) { // lowest valid bid wins; tie -> seat 0; none valid -> nobody
  const verdicts = bids.map((b, seat) => bidVerdict(b, order, capacities[seat]));
  const valid = [0, 1].filter(s => verdicts[s].valid);
  let winnerSeat = null, reason;
  if (valid.length === 0) reason = 'No valid bid — order goes to nobody, no capacity spent.';
  else if (valid.length === 1) { winnerSeat = valid[0]; reason = `Only seat ${'AB'[winnerSeat]} bid validly, so seat ${'AB'[winnerSeat]} takes it.`; }
  else if (bids[0] === bids[1]) { winnerSeat = SEAT_PRIORITY; reason = `Equal bids ${bids[0]} — fixed seat priority gives it to seat A.`; }
  else { winnerSeat = bids[0] < bids[1] ? 0 : 1; reason = `Lowest valid bid wins: ${bids[winnerSeat]} beats ${bids[1 - winnerSeat]}.`; }
  const cost = COST_PER_UNIT * order.size;
  return { winnerSeat, reason, verdicts, profit: winnerSeat === null ? 0 : bids[winnerSeat] - cost, cost };
}
function visibleState(order, i, seat, capacityLeft, score, history) {
  // What a bot may see: the order, its own capacity and score, orders left, past revealed rows.
  return { order, orderIndex: i, ordersLeft: ORDERS_PER_DUEL - i, seat, capacityLeft, score, history };
}
export function playLeg(orders, seatBots, seed, leg) { // one playing of the sequence, capacity reset to 24
  const capacities = [START_CAPACITY, START_CAPACITY], scores = [0, 0], rows = [];
  orders.forEach((order, i) => {
    const bids = seatBots.map((bot, seat) => {
      const raw = bot.bid(visibleState(order, i, seat, capacities[seat], scores[seat], rows), { seed, leg });
      return raw === null || raw === undefined ? null : raw;
    });
    const r = resolveOrder(order, bids, capacities);
    if (r.winnerSeat !== null) { capacities[r.winnerSeat] -= order.size; scores[r.winnerSeat] += r.profit; }
    rows.push({
      n: order.n, size: order.size, ceiling: order.ceiling, cost: r.cost,
      bids, valid: r.verdicts.map(v => v.valid), bidWhy: r.verdicts.map(v => v.why),
      winnerSeat: r.winnerSeat, winner: r.winnerSeat === null ? null : seatBots[r.winnerSeat].name,
      profit: r.profit, reason: r.reason,
      capacityAfter: [...capacities], scoreAfter: [...scores],
    });
  });
  return { leg, seat0: seatBots[0].name, seat1: seatBots[1].name, capacityStart: START_CAPACITY, rows, scores, capacityLeft: capacities };
}
export function playDuel(botA, botB, seed) { // full duel: leg 1 A/B, leg 2 seats swapped, totals decide
  const orders = makeOrders(seed);
  const legs = [playLeg(orders, [botA, botB], seed, 1), playLeg(orders, [botB, botA], seed, 2)];
  const totals = {
    [botA.name]: legs[0].scores[0] + legs[1].scores[1],
    [botB.name]: legs[0].scores[1] + legs[1].scores[0],
  };
  const winner = totals[botA.name] === totals[botB.name] ? 'draw'
    : totals[botA.name] > totals[botB.name] ? botA.name : botB.name;
  const log = {
    format: 'botarena-duel/1', seed: String(seed), botA: botA.name, botB: botB.name,
    rules: { orders: ORDERS_PER_DUEL, startCapacity: START_CAPACITY, costPerUnit: COST_PER_UNIT, tiePriority: 'seat A (seat 0)' },
    orders, legs, totals, winner,
  };
  log.hash = hashDuelLog(log);
  return log;
}
export function canonicalLog(log) { // hash input: the log without its hash, keys in fixed order
  const { hash, ...rest } = log; return JSON.stringify(rest);
}
export function hashDuelLog(log) { // short stable hash of the whole duel log (cyrb53, hex)
  const s = canonicalLog(log); let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}
export function explainOrder(row, leg) { // one-line why for replay: bids, verdicts, winner, profit
  const b = s => row.bids[s] === null ? 'pass' : row.bids[s];
  return `Leg ${leg} · order ${row.n}: size ${row.size}, ceiling ${row.ceiling}, cost ${row.cost}. ` +
    `Seat A bid ${b(0)} (${row.bidWhy[0]}), seat B bid ${b(1)} (${row.bidWhy[1]}). ${row.reason}` +
    (row.winner ? ` ${row.winner} earns ${row.profit} and spends ${row.size} capacity.` : '');
}
