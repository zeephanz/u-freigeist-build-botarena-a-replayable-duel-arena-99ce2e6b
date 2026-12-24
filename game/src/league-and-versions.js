// league-and-versions.js — round-robin league table and the version lab.
// League: every pair meets on the same seed set; each duel already plays both
// seat orders (leg 2 swaps seats), so no seat gets a free edge.
// Version lab: version X and version Y face the same three opponents on the
// same seeds; every order whose outcome flipped is listed by name.

import { runDuel, flattenEvents } from "./duel-engine.js";

export const LEAGUE_SEEDS = ["league-11", "league-42", "league-97"];
export const COMPARE_SEEDS = ["lab-7", "lab-23", "lab-58", "lab-101"];

/** Round-robin over all bots. Returns sorted table rows + the head-to-head matrix. */
export function runRoundRobin(bots, seeds = LEAGUE_SEEDS) {
  const rows = new Map(bots.map((b) => [b.id, {
    bot: b, played: 0, wins: 0, draws: 0, losses: 0, leaguePoints: 0,
    scoreFor: 0, scoreAgainst: 0, ordersWon: 0,
  }]));
  const matrix = {}; // matrix[a][b] = "W 2–0 · 84:61" from a's side
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      const A = bots[i], B = bots[j];
      let aWins = 0, bWins = 0, draws = 0, aScore = 0, bScore = 0;
      for (const seed of seeds) {
        const log = runDuel(A, B, seed);
        aScore += log.totals.X; bScore += log.totals.Y;
        if (log.winner === A.id) aWins++; else if (log.winner === B.id) bWins++; else draws++;
        for (const e of flattenEvents(log)) {
          if (e.winnerBot === A.id) rows.get(A.id).ordersWon++;
          if (e.winnerBot === B.id) rows.get(B.id).ordersWon++;
        }
      }
      const ra = rows.get(A.id), rb = rows.get(B.id);
      ra.played += seeds.length; rb.played += seeds.length;
      ra.wins += aWins; ra.draws += draws; ra.losses += bWins;
      rb.wins += bWins; rb.draws += draws; rb.losses += aWins;
      ra.leaguePoints += aWins * 3 + draws; rb.leaguePoints += bWins * 3 + draws;
      ra.scoreFor += aScore; ra.scoreAgainst += bScore;
      rb.scoreFor += bScore; rb.scoreAgainst += aScore;
      matrix[A.id] = matrix[A.id] || {}; matrix[B.id] = matrix[B.id] || {};
      matrix[A.id][B.id] = `${aWins}W ${draws}D ${bWins}L · ${aScore}:${bScore}`;
      matrix[B.id][A.id] = `${bWins}W ${draws}D ${aWins}L · ${bScore}:${aScore}`;
    }
  }
  const table = [...rows.values()]
    .map((r) => ({ ...r, avgScore: r.scoreFor / r.played, diff: r.scoreFor - r.scoreAgainst }))
    .sort((a, b) => b.leaguePoints - a.leaguePoints || b.diff - a.diff || b.avgScore - a.avgScore);
  return { table, matrix, seeds };
}

/**
 * Version X vs version Y against the same opponents on identical seeds.
 * Changed orders: aligned event-by-event (same seed, leg, order n); an order
 * counts as changed when who won it — or the profit taken — differs.
 */
export function compareBotVersions(versionX, versionY, opponents, seeds = COMPARE_SEEDS) {
  const perOpponent = [];
  const changedOrders = [];
  let totalX = 0, totalY = 0, winsX = 0, winsY = 0, drawsX = 0, drawsY = 0;
  for (const opp of opponents) {
    let scoreX = 0, scoreY = 0, oppVsX = 0, oppVsY = 0;
    for (const seed of seeds) {
      const logX = runDuel(versionX, opp, seed);
      const logY = runDuel(versionY, opp, seed);
      scoreX += logX.totals.X; oppVsX += logX.totals.Y;
      scoreY += logY.totals.X; oppVsY += logY.totals.Y;
      if (logX.winner === versionX.id) winsX++; else if (logX.winner === "draw") drawsX++;
      if (logY.winner === versionY.id) winsY++; else if (logY.winner === "draw") drawsY++;
      const evX = flattenEvents(logX), evY = flattenEvents(logY);
      for (let k = 0; k < evX.length; k++) {
        const a = evX[k], b = evY[k];
        const aTook = a.winnerBot === versionX.id ? a.profit : 0;
        const bTook = b.winnerBot === versionY.id ? b.profit : 0;
        const aWon = a.winnerBot === versionX.id, bWon = b.winnerBot === versionY.id;
        if (aWon !== bWon || aTook !== bTook) {
          changedOrders.push({
            opponent: opp.name, seed, leg: a.leg, n: a.n, size: a.size, ceiling: a.ceiling, cost: a.cost,
            xBid: a.bids[a.seatABot === versionX.id ? 0 : 1],
            yBid: b.bids[b.seatABot === versionY.id ? 0 : 1],
            oppBidX: a.bids[a.seatABot === versionX.id ? 1 : 0],
            xResult: aWon ? `won +${aTook}` : a.winnerBot === opp.id ? "lost" : "nobody",
            yResult: bWon ? `won +${bTook}` : b.winnerBot === opp.id ? "lost" : "nobody",
            swing: bTook - aTook,
          });
        }
      }
    }
    totalX += scoreX; totalY += scoreY;
    perOpponent.push({ opponent: opp, scoreX, scoreY, oppVsX, oppVsY, delta: scoreY - scoreX });
  }
  changedOrders.sort((a, b) => Math.abs(b.swing) - Math.abs(a.swing));
  return {
    versionX, versionY, opponents, seeds, perOpponent, changedOrders,
    totalX, totalY, delta: totalY - totalX, winsX, winsY, drawsX, drawsY,
    duelsEach: opponents.length * seeds.length,
  };
}
