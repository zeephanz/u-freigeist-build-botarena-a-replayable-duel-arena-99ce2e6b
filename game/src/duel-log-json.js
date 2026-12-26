// Developer tools: JSON export / import of a full duel log, with hash verification on import.
import { hashDuelLog } from './duel-engine.js';

export function exportDuelLogJson(log) { // the complete replayable record, pretty-printed
  return JSON.stringify(log, null, 2);
}
export function importDuelLogJson(text) { // parse + verify: format, 30 orders, 2 legs, hash matches
  let log;
  try { log = JSON.parse(text); } catch { throw new Error('Import failed: not valid JSON.'); }
  if (log.format !== 'botarena-duel/1') throw new Error('Import failed: format is not botarena-duel/1.');
  if (!Array.isArray(log.orders) || log.orders.length !== 30) throw new Error('Import failed: a duel log holds exactly 30 orders.');
  if (!Array.isArray(log.legs) || log.legs.length !== 2 || log.legs.some(l => l.rows.length !== 30))
    throw new Error('Import failed: a duel log holds 2 legs of 30 rows (seats swapped).');
  const recomputed = hashDuelLog(log);
  if (recomputed !== log.hash) throw new Error(`Import failed: hash mismatch (log says ${log.hash}, recomputed ${recomputed}) — log was edited.`);
  return { log, verifiedHash: recomputed };
}
export function verifyDuelLogHash(log) { return hashDuelLog(log) === log.hash; }
export const BOT_INTERFACE_DOC = `// A bot is a plain object: { name, blurb, bid(state, ctx) }
// state.order        { n, size (1-5), ceiling (8-28) }  the order on the table
// state.capacityLeft your remaining capacity (starts 24 each leg)
// state.score        your running score this leg · state.seat 0 or 1 (seat 0 wins ties)
// state.ordersLeft   orders including this one · state.history  revealed rows so far
// ctx                { seed, leg } — seed your own PRNG from these, never Math.random
// Return a whole-number bid with cost (3 × size) < bid ≤ ceiling, or null to pass.
// Lowest valid bid wins the order and earns bid − cost; no valid bid = nobody.`;
