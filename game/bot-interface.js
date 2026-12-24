// BotArena bot interface: a bot is ONE deterministic JavaScript function.
//   decideBid(visibleState) -> integer bid  |  null  (pass)
// visibleState = { order:{index,size,ceiling,cost}, seat:"A"|"B", playing:1|2,
//   myCapacity, opponentCapacity, myScore, opponentScore, ordersRemaining,
//   remainingOrders:[{size,ceiling}...], seed, rngValue }  // rngValue in [0,1), seeded
// A bid is valid only if cost < bid <= ceiling and myCapacity >= order.size.
// Lowest valid bid wins the order; equal bids go to seat A (fixed tie priority).
export function defineBot(id, name, version, tagline, color, decideBid) {
  return { id, name, version, label: `${name} ${version}`, tagline, color, decideBid };
}
export function visibleStateForBot(base, seat) {
  const me = seat === "A" ? base.a : base.b, opp = seat === "A" ? base.b : base.a;
  return { order: base.order, seat, playing: base.playing, seed: base.seed,
    myCapacity: me.capacity, opponentCapacity: opp.capacity,
    myScore: me.score, opponentScore: opp.score,
    ordersRemaining: base.remainingOrders.length, remainingOrders: base.remainingOrders,
    rngValue: base.rngValue };
}
const clampBid = (s, bid) => bid > s.order.cost && bid <= s.order.ceiling && s.myCapacity >= s.order.size ? Math.round(bid) : null;

// Sprint: wins volume early at razor margin, then guards its last capacity.
export const sprintV1 = defineBot("sprint-v1", "Sprint", "v1", "Low margin, high volume", "#ffb020",
  (s) => { const m = s.order.ceiling - s.order.cost;
    return m / s.order.size < 1.6 && s.ordersRemaining > 5 ? null : clampBid(s, s.order.cost + Math.max(2, Math.floor(m * 0.45))); });
export const sprintV2 = defineBot("sprint-v2", "Sprint", "v2", "Skips fat orders, paces capacity", "#ff7a1a",
  (s) => {
    const margin0 = s.order.ceiling - s.order.cost;
    if (margin0 / s.order.size < 1.8 && s.ordersRemaining > 6) return null;
    const pace = s.myCapacity / Math.max(1, s.ordersRemaining);
    const m = s.order.ceiling - s.order.cost;
    return clampBid(s, s.order.cost + Math.max(2, Math.floor(m * (pace < 0.7 ? 0.65 : 0.55))));
  });
// Marge: only bids where the margin is fat; otherwise lets the rival burn capacity.
export const margeV1 = defineBot("marge-v1", "Marge", "v1", "Margin hunter, patient", "#2ee6a8",
  (s) => s.order.ceiling - s.order.cost >= 8 ? clampBid(s, s.order.ceiling - 3) : null);
export const margeV2 = defineBot("marge-v2", "Marge", "v2", "Margin hunter, late discount", "#00c2ff",
  (s) => {
    const margin = s.order.ceiling - s.order.cost;
    if (margin < 6) return null;
    const late = s.ordersRemaining <= 8 && s.myCapacity >= 8;
    return clampBid(s, s.order.cost + Math.max(2, Math.floor(margin * (late ? 0.45 : 0.65))));
  });
// Taktik: reads both capacities and the remaining order mix before pricing.
export const taktik = defineBot("taktik-v1", "Taktik", "v1", "Capacity-aware tactician", "#b78cff",
  (s) => {
    const future = s.remainingOrders.reduce((n, o) => n + o.size, 0);
    const scarce = s.myCapacity < future * 0.45, rivalDry = s.opponentCapacity < s.order.size;
    if (rivalDry) return clampBid(s, s.order.ceiling); // unopposed: take full ceiling
    if (s.ordersRemaining > 6 && (s.order.ceiling - s.order.cost) / s.order.size < 1.7) return null;
    if (scarce && s.order.size >= 4 && s.order.ceiling - s.order.cost < 9) return null;
    const behind = s.myScore < s.opponentScore;
    const m = s.order.ceiling - s.order.cost;
    return clampBid(s, s.order.cost + Math.max(2, Math.floor(m * (behind ? 0.45 : scarce ? 0.7 : 0.6))));
  });
// Zufall-fix: pseudo-random margin, but seeded — same seed, same bids, every replay.
export const zufallFix = defineBot("zufall-fix-v1", "Zufall-fix", "v1", "Seeded chaos, fully replayable", "#ff5d8f",
  (s) => s.rngValue < 0.18 ? null : clampBid(s, s.order.cost + 1 + Math.floor(s.rngValue * 7)));
export const ALL_BOTS = [sprintV1, sprintV2, margeV1, margeV2, taktik, zufallFix];
export const botById = (id) => ALL_BOTS.find((b) => b.id === id) || ALL_BOTS[0];
