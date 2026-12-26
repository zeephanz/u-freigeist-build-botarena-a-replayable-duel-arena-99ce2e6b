// Leaderboard (round-robin, both seat orders) and version comparison (same foes, same seeds).
import { playDuel } from './duel-engine.js';

export function runRoundRobin(bots, seedBase = 'league') { // every ordered pair plays a full duel
  const fixtures = [];
  for (const a of bots) for (const b of bots) {
    if (a === b) continue;
    const log = playDuel(a, b, `${seedBase}-${a.name}-vs-${b.name}`);
    fixtures.push({ a: a.name, b: b.name, seed: log.seed, totals: log.totals, winner: log.winner, hash: log.hash });
  }
  return { fixtures, table: leagueTable(bots, fixtures) };
}
export function leagueTable(bots, fixtures) { // W/D/L, league points 3/1/0, average score, sorted
  const rows = bots.map(bot => ({ name: bot.name, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreFor: 0, scoreAgainst: 0 }));
  const by = Object.fromEntries(rows.map(r => [r.name, r]));
  for (const f of fixtures) {
    for (const name of [f.a, f.b]) {
      const r = by[name], other = name === f.a ? f.b : f.a;
      r.played++; r.scoreFor += f.totals[name]; r.scoreAgainst += f.totals[other];
      if (f.winner === 'draw') { r.draws++; r.points += 1; }
      else if (f.winner === name) { r.wins++; r.points += 3; }
      else r.losses++;
    }
  }
  rows.forEach(r => { r.avgScore = r.scoreFor / r.played; r.avgMargin = (r.scoreFor - r.scoreAgainst) / r.played; });
  return rows.sort((x, y) => y.points - x.points || y.avgScore - x.avgScore || x.name.localeCompare(y.name));
}
export function compareBotVersions(botX, botY, opponents, seeds) { // X and Y vs same 3 foes, same seeds
  const runs = [], changed = [];
  let xWins = 0, yWins = 0, draws = 0, xScore = 0, yScore = 0;
  for (const foe of opponents) for (const seed of seeds) {
    const xLog = playDuel(botX, foe, seed), yLog = playDuel(botY, foe, seed);
    const xTotal = xLog.totals[botX.name], yTotal = yLog.totals[botY.name];
    xScore += xTotal; yScore += yTotal;
    if (yTotal > xTotal) yWins++; else if (xTotal > yTotal) xWins++; else draws++;
    runs.push({ foe: foe.name, seed, xTotal, yTotal, foeVsX: xLog.totals[foe.name], foeVsY: yLog.totals[foe.name], diff: yTotal - xTotal });
    changed.push(...changedOrders(xLog, yLog, foe.name, seed));
  }
  return { botX: botX.name, botY: botY.name, runs, changed, xWins, yWins, draws, xScore, yScore, diff: yScore - xScore };
}
export function changedOrders(xLog, yLog, foeName, seed) { // orders where swapping X->Y flipped the winner
  const out = [];
  xLog.legs.forEach((leg, li) => leg.rows.forEach((xr, ri) => {
    const yr = yLog.legs[li].rows[ri];
    const xWon = xr.winner === xLog.botA, yWon = yr.winner === yLog.botA;
    if (xr.winner !== yr.winner && (xWon || yWon || xr.winner === foeName || yr.winner === foeName)) {
      out.push({
        foe: foeName, seed, leg: li + 1, n: xr.n, size: xr.size, ceiling: xr.ceiling,
        xBid: xr.bids[li === 0 ? 0 : 1], yBid: yr.bids[li === 0 ? 0 : 1],
        xResult: xr.winner === null ? 'nobody' : xr.winner, yResult: yr.winner === null ? 'nobody' : yr.winner,
      });
    }
  }));
  return out;
}
