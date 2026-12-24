// reference-bots.js — six deterministic built-in bots, two of them versions of
// one idea so the version lab has a real before/after to compare.
// A bot is {id, name, tagline, color, bid(visibleState) -> integer bid | null}.
// visibleState: {seed, leg, seat, index, ordersLeft, size, ceiling, cost,
// capacity, random} — the rival's bid and capacity are never in it.

const clampBid = (want, s) => {
  const bid = Math.round(want);
  if (s.capacity < s.size || bid <= s.cost || bid > s.ceiling) return null;
  return bid;
};
// Best profit one capacity unit can earn on this order, if won at the ceiling.
const headroomPerUnit = (s) => (s.ceiling - s.cost) / s.size;

export const Sprint = {
  id: "sprint", name: "SPRINT", color: "#e4572e",
  tagline: "Bids cost+1, wins volume, starves late",
  bid(s) { return clampBid(s.cost + 1, s); },
};

export const Marge = {
  id: "marge", name: "MARGE", color: "#7c4dbd",
  tagline: "Holds out for 70% of the ceiling or walks",
  bid(s) {
    if (headroomPerUnit(s) < 1.2) return null;
    return clampBid(Math.max(s.cost + 2, s.ceiling * 0.7), s);
  },
};

export const TaktikV1 = {
  id: "taktik-v1", name: "TAKTIK v1", color: "#1d7874",
  tagline: "Capacity-aware: shades the bid as capacity thins",
  bid(s) {
    const pressure = s.capacity / (s.ordersLeft * 3); // capacity vs expected remaining demand
    const share = pressure > 0.55 ? 0.32 : pressure > 0.3 ? 0.5 : 0.72;
    return clampBid(s.cost + (s.ceiling - s.cost) * share, s);
  },
};

export const TaktikV2 = {
  id: "taktik-v2", name: "TAKTIK v2", color: "#0e9594",
  tagline: "v1 + value-density gate: skips thin orders, pounces on fat ones",
  bid(s) {
    const density = headroomPerUnit(s);
    const pressure = s.capacity / (s.ordersLeft * 3);
    if (density < 0.7 && s.ordersLeft > 6) return null;      // don't burn capacity on crumbs
    if (s.size >= 4 && density < 1.6 && pressure < 0.4) return null; // big + thin + scarce = pass
    let share = pressure > 0.55 ? 0.48 : pressure > 0.3 ? 0.66 : 0.78;
    if (density > 3) share += 0.1;                           // fat order: rivals pass or price high — take the margin, stay under a margin bot
    if (s.ordersLeft <= 4 && s.capacity >= s.size) share = Math.min(share, 0.4); // spend it or lose it
    return clampBid(s.cost + (s.ceiling - s.cost) * share, s);
  },
};

export const Ledger = {
  id: "ledger", name: "LEDGER", color: "#b8860b",
  tagline: "Prices every unit: only bids where profit/unit clears its bar",
  bid(s) {
    const bar = s.ordersLeft <= 5 ? 0.4 : 1.5; // late duel: any profit beats idle capacity
    const bid = s.cost + Math.ceil(bar * s.size);
    if (bid > s.ceiling) return null;
    // On rich orders it still shades up a little, refusing to leave margin on the table.
    return clampBid(Math.min(s.ceiling, bid + Math.floor(headroomPerUnit(s))), s);
  },
};

export const ZufallFix = {
  id: "zufall-fix", name: "ZUFALL-FIX", color: "#4a6fa5",
  tagline: "Seeded pseudo-random — same seed, same chaos, every replay",
  bid(s) {
    if (s.random() < 0.15) return null;
    return clampBid(s.cost + 1 + s.random() * Math.max(1, s.ceiling - s.cost - 1), s);
  },
};

export const REFERENCE_BOTS = [Sprint, Marge, TaktikV1, TaktikV2, Ledger, ZufallFix];
export const botById = (id) => REFERENCE_BOTS.find((b) => b.id === id) || TaktikV2;
