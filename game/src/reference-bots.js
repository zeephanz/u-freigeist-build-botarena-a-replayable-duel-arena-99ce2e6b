// Built-in reference bots. BOT INTERFACE: a bot is { name, blurb, bid(state, ctx) } where
// state = { order:{n,size,ceiling}, orderIndex, ordersLeft, seat, capacityLeft, score, history }
// and bid() returns a whole-number bid or null to pass. Deterministic: no clock, no Math.random.
import { COST_PER_UNIT, hashSeed, mulberry32 } from './duel-engine.js';

const cost = s => COST_PER_UNIT * s.order.size;
const clampBid = (s, bid) => bid > s.order.ceiling ? null : Math.max(cost(s) + 1, Math.round(bid));
const canCarry = s => s.capacityLeft >= s.order.size && s.order.ceiling > cost(s);

export const sprintBot = { // bids low to win volume: cost + 1, takes everything it can carry
  name: 'Sprint', blurb: 'Volume: bids cost + 1 on every order it can carry.',
  bid(s) { return canCarry(s) ? cost(s) + 1 : null; },
};
export const margeBot = { // bids for margin: keeps ~65% of the headroom, skips thin orders
  name: 'Marge', blurb: 'Margin: bids cost + 65% of headroom, passes when headroom < 3.',
  bid(s) {
    if (!canCarry(s)) return null;
    const head = s.order.ceiling - cost(s);
    return head < 3 ? null : clampBid(s, cost(s) + Math.ceil(head * 0.65));
  },
};
export function shadowPricePerUnit(s) { // what one capacity unit is worth later: scarce early, cheap late
  const pressure = s.capacityLeft / Math.max(1, s.ordersLeft); // units per remaining order
  const late = 1 - s.ordersLeft / 30;
  return Math.max(0.35, 2.6 * (1 - Math.min(1, pressure / 2.4)) * (1 - late * 0.75));
}
export const orakelBot = { // shadow-price bot: only wins orders paying above capacity's future value
  name: 'Orakel', blurb: 'Shadow price: bids cost + size × λ(capacity, orders left); passes below λ.',
  bid(s) {
    if (!canCarry(s)) return null;
    const need = Math.ceil(s.order.size * shadowPricePerUnit(s));
    return clampBid(s, cost(s) + Math.max(1, need));
  },
};
export const taktikBot = { // adapts to remaining capacity and orders left, spends down late
  name: 'Taktik', blurb: 'Adaptive: margin target falls as orders run out; hoards capacity early.',
  bid(s) {
    if (!canCarry(s)) return null;
    const head = s.order.ceiling - cost(s);
    const scarcity = s.capacityLeft < s.ordersLeft * 0.8 ? 0.55 : 0.3;
    const late = s.ordersLeft <= 6 ? 0.12 : 0;
    const frac = Math.max(0.08, scarcity - late);
    if (s.ordersLeft > 8 && head / s.order.size < 1.2 && s.capacityLeft < 14) return null; // save room
    return clampBid(s, cost(s) + Math.max(1, Math.ceil(head * frac)));
  },
};
export const taktikV1Bot = { // older Taktik for the version lab: fixed 45% margin, no late spend-down
  name: 'Taktik v1', blurb: 'Old version: fixed cost + 45% of headroom, never adapts.',
  bid(s) { return canCarry(s) ? clampBid(s, cost(s) + Math.max(1, Math.ceil((s.order.ceiling - cost(s)) * 0.45))) : null; },
};
export const momentumBot = { // reads revealed history: undercuts the rival's typical winning margin
  name: 'Momentum', blurb: 'Ledger reader: undercuts the rival’s average winning margin from history.',
  bid(s) {
    if (!canCarry(s)) return null;
    const rivalWins = s.history.filter(r => r.winnerSeat === 1 - s.seat && r.bids[1 - s.seat] !== null);
    if (rivalWins.length < 2) return clampBid(s, cost(s) + Math.max(1, Math.ceil((s.order.ceiling - cost(s)) * 0.35)));
    const avgMargin = rivalWins.reduce((a, r) => a + (r.bids[1 - s.seat] - r.cost) / r.size, 0) / rivalWins.length;
    return clampBid(s, cost(s) + Math.max(1, Math.floor(s.order.size * Math.max(0.4, avgMargin - 0.35))));
  },
};
export const zufallFixBot = { // seeded pseudo-random: same seed + order + seat, same bid, forever
  name: 'Zufall-fix', blurb: 'Seeded pseudo-random bid in (cost, ceiling] — replayable randomness.',
  bid(s, ctx) {
    if (!canCarry(s)) return null;
    const rnd = mulberry32(hashSeed(`${ctx.seed}|${ctx.leg}|${s.orderIndex}|${s.seat}`));
    return cost(s) + 1 + Math.floor(rnd() * (s.order.ceiling - cost(s)));
  },
};
export const REFERENCE_BOTS = [sprintBot, margeBot, taktikBot, orakelBot, momentumBot, zufallFixBot];
export const botByName = name => [...REFERENCE_BOTS, taktikV1Bot].find(b => b.name === name);
