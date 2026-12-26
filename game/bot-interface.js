// Bot interface: a bot is a pure function bid(visibleState) -> integer bid | null (pass).
// visibleState = { orderIndex, ordersLeft, size, ceiling, cost, myCapacity, seat, seed }
// It never sees the opponent's hidden bid or capacity. Same state in -> same bid out.
export const RULES = { orders: 30, startCapacity: 24, costPerUnit: 3, tieSeat: 'A' };
const clampBid = (state, bid) => {
  if (bid === null || bid === undefined) return null;
  bid = Math.round(bid);
  if (state.size > state.myCapacity || bid <= state.cost || bid > state.ceiling) return null;
  return bid;
};
// defineBot(name, tagline, strategy): strategy(state) returns a raw bid or null; validity is enforced here.
export function defineBot(name, tagline, strategy) {
  return { name, tagline, bid: (state) => clampBid(state, strategy(state)) };
}
const margin = (s, perUnit) => s.cost + Math.max(1, Math.round(s.size * perUnit));
export const BOTS = [
  defineBot('Sprint', 'bids cost+1..2 — wins volume, thin profit', (s) => s.cost + (s.size >= 4 ? 2 : 1)),
  defineBot('Marge', 'holds out for ~2.2 pts/unit margin or passes', (s) => {
    const want = margin(s, 2.2); return want <= s.ceiling ? want : null;
  }),
  defineBot('Taktik', 'margin scales with capacity pressure & orders left', (s) => {
    const pressure = s.myCapacity / Math.max(1, s.ordersLeft);
    const per = pressure > 1.4 ? 0.7 : pressure > 0.8 ? 1.3 : 2.0;
    const want = margin(s, per); return want <= s.ceiling ? want : (s.ordersLeft <= 4 ? s.cost + 1 : null);
  }),
  defineBot('Zufall-fix', 'seeded pseudo-random bid in the valid band', (s) => {
    let h = (s.seed * 2654435761 + s.orderIndex * 40503 + (s.seat === 'A' ? 7 : 13)) >>> 0;
    h = (h ^ (h >> 13)) * 1274126177 >>> 0;
    const band = s.ceiling - s.cost; if (band < 1) return null;
    return s.cost + 1 + (h % band);
  }),
  defineBot('Ledger', 'expected-value: only bids where profit/unit beats the queue', (s) => {
    const headroom = s.ceiling - s.cost; if (headroom < 2) return null;
    const per = s.size >= 4 ? 1.0 : 1.6;
    const want = margin(s, per); return want <= s.ceiling ? want : null;
  }),
  defineBot('Guard', 'reserves capacity for small high-ceiling orders', (s) => {
    if (s.size >= 4 && s.ordersLeft > 8) return null;
    const want = margin(s, s.size <= 2 ? 1.1 : 1.8);
    return want <= s.ceiling ? want : null;
  }),
];
// Version lab: two tunings of one bot family, compared on identical seeds/opponents.
export const VERSION_X = defineBot('Taktik v1', 'flat 1.6 pts/unit margin', (s) => {
  const want = margin(s, 1.6); return want <= s.ceiling ? want : null;
});
export const VERSION_Y = defineBot('Taktik v2', 'capacity-aware margin + late clearance', (s) => {
  const pressure = s.myCapacity / Math.max(1, s.ordersLeft);
  const per = pressure > 1.5 ? 0.6 : pressure > 0.9 ? 1.2 : 1.9;
  const want = margin(s, per);
  if (want <= s.ceiling) return want;
  return s.ordersLeft <= 5 && s.ceiling > s.cost ? s.cost + 1 : null;
});
export const botByName = (name) => [...BOTS, VERSION_X, VERSION_Y].find((b) => b.name === name) || BOTS[2];
// JSON export / import of a full duel log (developer page).
export function exportDuelLogJson(log) { return JSON.stringify(log, null, 2); }
export function importDuelLogJson(text) {
  const log = JSON.parse(text);
  if (!log || !Array.isArray(log.legs) || typeof log.seed !== 'number') throw new Error('not a BotArena duel log');
  return log;
}
