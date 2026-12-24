// duel-engine.js — the sealed-bid rules, exactly as briefed, and nothing else.
// 30 orders · size 1–5 · ceiling 8–28 · cost 3/unit · 24 capacity per bot per leg ·
// valid bid: integer, above cost, at or below ceiling, capacity covers the order ·
// lowest valid bid wins, Seat A wins ties (fixed, shown in the UI) · winner earns
// bid − cost and spends the capacity · the same 30 orders are played twice with
// seats swapped · higher total wins the duel, equal totals draw · an order with
// no valid bid goes to nobody.

export const ORDERS_PER_LEG = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const TIE_SEAT = "A"; // fixed seat priority on equal bids

/** Deterministic PRNG (mulberry32) seeded from any string/number seed. */
export function seededRandom(seed) {
  let h = 2166136261 >>> 0;
  const s = String(seed);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  let a = h >>> 0;
  return function nextRandom() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The 30 delivery orders for a seed: [{n, size, ceiling, cost}] — same seed, same orders. */
export function createOrderSequence(seed) {
  const rand = seededRandom("orders:" + seed);
  return Array.from({ length: ORDERS_PER_LEG }, (_, i) => {
    const size = 1 + Math.floor(rand() * 5);
    const ceiling = 8 + Math.floor(rand() * 21);
    return { n: i + 1, size, ceiling, cost: COST_PER_UNIT * size };
  });
}

/** Why a bid counts or not. Returns {valid, reason} — the replay screen shows this verbatim. */
export function judgeBid(bid, order, capacity) {
  if (bid === null || bid === undefined) return { valid: false, reason: "passed" };
  if (!Number.isInteger(bid)) return { valid: false, reason: "not an integer bid" };
  if (capacity < order.size) return { valid: false, reason: `only ${capacity} capacity left, order needs ${order.size}` };
  if (bid <= order.cost) return { valid: false, reason: `bid ${bid} is not above cost ${order.cost}` };
  if (bid > order.ceiling) return { valid: false, reason: `bid ${bid} is above ceiling ${order.ceiling}` };
  return { valid: true, reason: `valid: cost ${order.cost} < bid ${bid} ≤ ceiling ${order.ceiling}` };
}

/**
 * One leg: botInSeatA and botInSeatB bid on every order.
 * A bot only ever sees its visible state: {seed, leg, seat, index, ordersLeft,
 * size, ceiling, cost, capacity, random} — never the rival's bid or capacity.
 */
export function runLeg(botInSeatA, botInSeatB, orders, seed, leg) {
  const seats = [
    { seat: "A", bot: botInSeatA, capacity: START_CAPACITY, score: 0, won: 0, spent: 0 },
    { seat: "B", bot: botInSeatB, capacity: START_CAPACITY, score: 0, won: 0, spent: 0 },
  ];
  const rngs = seats.map((s) => seededRandom(`bot:${seed}:${leg}:${s.bot.id}`));
  const events = orders.map((order, index) => {
    const bids = seats.map((s, i) => {
      const visibleState = {
        seed, leg, seat: s.seat, index, ordersLeft: ORDERS_PER_LEG - index,
        size: order.size, ceiling: order.ceiling, cost: order.cost,
        capacity: s.capacity, random: rngs[i],
      };
      let bid = null;
      try { bid = s.bot.bid(visibleState); } catch { bid = null; }
      return bid === undefined ? null : bid;
    });
    const judged = bids.map((bid, i) => judgeBid(bid, order, seats[i].capacity));
    let winner = -1;
    if (judged[0].valid && judged[1].valid) winner = bids[0] <= bids[1] ? 0 : 1; // tie → Seat A
    else if (judged[0].valid) winner = 0;
    else if (judged[1].valid) winner = 1;
    const profit = winner >= 0 ? bids[winner] - order.cost : 0;
    if (winner >= 0) {
      seats[winner].capacity -= order.size;
      seats[winner].spent += order.size;
      seats[winner].score += profit;
      seats[winner].won += 1;
    }
    return {
      leg, n: order.n, size: order.size, ceiling: order.ceiling, cost: order.cost,
      bids, valid: judged.map((j) => j.valid), reasons: judged.map((j) => j.reason),
      winnerSeat: winner >= 0 ? seats[winner].seat : null,
      winnerBot: winner >= 0 ? seats[winner].bot.id : null,
      profit,
      capacityAfter: seats.map((s) => s.capacity),
      scoreAfter: seats.map((s) => s.score),
      why: explainOrder(order, bids, judged, winner, seats),
    };
  });
  return {
    leg,
    seatA: botInSeatA.id, seatB: botInSeatB.id,
    events,
    scoreA: seats[0].score, scoreB: seats[1].score,
    wonA: seats[0].won, wonB: seats[1].won,
    capacityLeftA: seats[0].capacity, capacityLeftB: seats[1].capacity,
  };
}

/** One plain sentence for why this order landed the way it did (replay screen). */
export function explainOrder(order, bids, judged, winner, seats) {
  const name = (i) => `${seats[i].bot.name} (Seat ${seats[i].seat})`;
  if (winner < 0) {
    if (order.ceiling <= order.cost)
      return `Nobody could win: ceiling ${order.ceiling} never clears cost ${order.cost} (${order.size} units × 3), so no valid bid exists. Order goes to nobody.`;
    return `No valid bid — ${name(0)} ${judged[0].reason}; ${name(1)} ${judged[1].reason}. Order goes to nobody.`;
  }
  const loser = 1 - winner;
  if (!judged[loser].valid)
    return `${name(winner)} wins unopposed at ${bids[winner]}: ${name(loser)} ${judged[loser].reason}. Profit ${bids[winner]} − cost ${order.cost} = ${bids[winner] - order.cost}, capacity −${order.size}.`;
  if (bids[0] === bids[1])
    return `Equal bids at ${bids[0]} — fixed seat priority gives it to Seat ${TIE_SEAT}, so ${name(winner)} wins. Profit ${bids[winner] - order.cost}, capacity −${order.size}.`;
  return `${name(winner)} underbids ${bids[loser]} with ${bids[winner]} and takes it. Profit ${bids[winner]} − cost ${order.cost} = ${bids[winner] - order.cost}, capacity −${order.size}. ${name(loser)} keeps its capacity.`;
}

/**
 * A full duel: leg 1 as seated, leg 2 the identical 30 orders with seats swapped.
 * Returns the complete log — the thing that gets hashed, exported and replayed.
 */
export function runDuel(botX, botY, seed) {
  const orders = createOrderSequence(seed);
  const leg1 = runLeg(botX, botY, orders, seed, 1);
  const leg2 = runLeg(botY, botX, orders, seed, 2);
  const totalX = leg1.scoreA + leg2.scoreB;
  const totalY = leg1.scoreB + leg2.scoreA;
  const log = {
    format: "botarena-duel-log/v1",
    seed: String(seed),
    bots: { X: botX.id, Y: botY.id },
    rules: { ordersPerLeg: ORDERS_PER_LEG, startCapacity: START_CAPACITY, costPerUnit: COST_PER_UNIT, tieSeat: TIE_SEAT },
    orders,
    legs: [leg1, leg2],
    totals: { X: totalX, Y: totalY },
    winner: totalX === totalY ? "draw" : totalX > totalY ? botX.id : botY.id,
  };
  log.hash = hashDuelLog(log);
  return log;
}

/** Short stable hash of the canonical log (cyrb53 pair → 13 hex chars). */
export function hashDuelLog(log) {
  const { hash, ...rest } = log;
  const text = JSON.stringify(rest);
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
}

/** Flatten a duel log into its 60 order-events in play order, tagged by bot id. */
export function flattenEvents(log) {
  const out = [];
  for (const leg of log.legs) {
    for (const e of leg.events) {
      out.push({
        ...e,
        seatABot: leg.seatA, seatBBot: leg.seatB,
        // running duel totals (X/Y) up to and including this event
        totalX: (leg.leg === 1 ? e.scoreAfter[0] : log.legs[0].scoreA + e.scoreAfter[1]),
        totalY: (leg.leg === 1 ? e.scoreAfter[1] : log.legs[0].scoreB + e.scoreAfter[0]),
      });
    }
  }
  return out;
}
