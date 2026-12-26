// BotArena selftest: rules fidelity, determinism, league, version lab, JSON round-trip.
import assert from 'node:assert';
import { makeOrders, playDuel, resolveOrder, hashDuelLog } from '../game/src/duel-engine.js';
import { REFERENCE_BOTS, sprintBot, taktikBot, taktikV1Bot, orakelBot, margeBot } from '../game/src/reference-bots.js';
import { runRoundRobin, compareBotVersions } from '../game/src/leaderboard-and-versions.js';
import { exportDuelLogJson, importDuelLogJson } from '../game/src/duel-log-json.js';

let n = 0; const ok = (cond, msg) => { assert(cond, msg); n++; };

// orders: exactly 30, size 1-5, ceiling 8-28, seed-deterministic
for (const seed of ['7', 'arena-42', 123, 'x']) {
  const o = makeOrders(seed);
  ok(o.length === 30 && o.every(x => x.size >= 1 && x.size <= 5 && x.ceiling >= 8 && x.ceiling <= 28), 'order ranges');
  assert.deepEqual(o, makeOrders(seed)); n++;
}
ok(JSON.stringify(makeOrders('7')) !== JSON.stringify(makeOrders('8')), 'different seed, different orders');

// bid resolution: lowest valid wins, tie -> seat A, invalid/pass/nobody
const ord = { n: 1, size: 2, ceiling: 20 }; // cost 6
ok(resolveOrder(ord, [10, 12], [24, 24]).winnerSeat === 0, 'lowest valid wins');
ok(resolveOrder(ord, [12, 10], [24, 24]).winnerSeat === 1, 'lowest valid wins (B)');
ok(resolveOrder(ord, [10, 10], [24, 24]).winnerSeat === 0, 'tie -> seat A priority');
ok(resolveOrder(ord, [6, 9], [24, 24]).winnerSeat === 1, 'bid == cost is invalid');
ok(resolveOrder(ord, [21, 9], [24, 24]).winnerSeat === 1, 'bid > ceiling is invalid');
ok(resolveOrder(ord, [10.5, 9], [24, 24]).winnerSeat === 1, 'non-integer bid invalid');
ok(resolveOrder(ord, [10, 9], [1, 24]).winnerSeat === 1, 'not enough capacity invalid');
ok(resolveOrder(ord, [null, null], [24, 24]).winnerSeat === null, 'no valid bid -> nobody');
ok(resolveOrder(ord, [5, 6], [24, 24]).winnerSeat === null, 'all at/below cost -> nobody');
ok(resolveOrder(ord, [10, 12], [24, 24]).profit === 4, 'profit = bid - cost');

// full duel invariants over many seeds and pairings
for (let s = 0; s < 200; s++) {
  const a = REFERENCE_BOTS[s % 6], b = REFERENCE_BOTS[(s + 2) % 6];
  const log = playDuel(a, b, `fuzz-${s}`);
  ok(log.legs.length === 2 && log.legs[0].seat0 === a.name && log.legs[1].seat0 === b.name, 'seats swapped in leg 2');
  for (const leg of log.legs) {
    ok(leg.capacityStart === 24 && leg.rows.length === 30, '24 capacity, 30 rows per leg');
    let spent = [0, 0], earned = [0, 0];
    for (const r of leg.rows) {
      ok(r.capacityAfter.every(c => c >= 0 && c <= 24), 'capacity never negative');
      if (r.winnerSeat !== null) { spent[r.winnerSeat] += r.size; earned[r.winnerSeat] += r.profit; ok(r.profit === r.bids[r.winnerSeat] - r.cost, 'row profit'); }
    }
    ok(spent.every((v, i) => v === 24 - leg.capacityLeft[i]), 'capacity spent = won sizes');
    assert.deepEqual(earned, leg.scores); n++;
  }
  ok(log.totals[a.name] === log.legs[0].scores[0] + log.legs[1].scores[1], 'totals sum both legs');
  ok(hashDuelLog(log) === log.hash, 'hash verifies');
  assert.deepEqual(playDuel(a, b, `fuzz-${s}`), log); n++; // same seed + bots = same log
}

// leaderboard: 6 bots, ordered pairs, points arithmetic
const { table, fixtures } = runRoundRobin(REFERENCE_BOTS);
ok(fixtures.length === 30 && table.length === 6, 'round-robin: 30 ordered fixtures');
ok(table.every(r => r.played === 10 && r.wins + r.draws + r.losses === 10), 'each bot plays 10');
ok(table.every(r => r.points === r.wins * 3 + r.draws), 'league points 3/1/0');
ok(table.every((r, i) => i === 0 || table[i - 1].points >= r.points), 'sorted by points');

// version comparison: same foes/seeds, diff arithmetic, changed orders real
const cmp = compareBotVersions(taktikV1Bot, taktikBot, [sprintBot, margeBot, orakelBot], ['lab-1', 'lab-2', 'lab-3']);
ok(cmp.runs.length === 9 && cmp.diff === cmp.yScore - cmp.xScore, 'version diff arithmetic');
ok(cmp.changed.length > 0 && cmp.changed.every(c => c.xResult !== c.yResult), 'changed orders flipped');

// JSON export/import round-trip + tamper rejection
const log = playDuel(orakelBot, taktikBot, '7');
const back = importDuelLogJson(exportDuelLogJson(log));
assert.deepEqual(back.log, log); n++;
assert.throws(() => importDuelLogJson(exportDuelLogJson(log).replace('"profit": 5', '"profit": 99')), /hash mismatch/); n++;
assert.throws(() => importDuelLogJson('{"format":"nope"}'), /format/); n++;

console.log(`SELFTEST PASS — ${n} checks (rules, determinism x200 seeds, league, version lab, JSON)`);
console.log('league:', table.map(r => `${r.name} ${r.points}pts`).join(' · '));
console.log(`version lab: v1 ${cmp.xScore} vs v2 ${cmp.yScore} (Δ ${cmp.diff >= 0 ? '+' : ''}${cmp.diff}), ${cmp.changed.length} orders flipped`);
console.log(`seed 7 Orakel vs Taktik: ${JSON.stringify(log.totals)} hash ${log.hash}`);
