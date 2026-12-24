// BotArena screens — every screen is driven by the real duel engine
// (duel-engine.js + bot-interface.js): Arena, Replay, Leaderboard,
// Version comparison and the Developer page (bot interface + log export/import).
import { ALL_BOTS, botById } from "./bot-interface.js";
import { runDuel, runRoundRobin, compareBotVersions, exportBotLog, importBotLog } from "./duel-engine.js";

const q = new URLSearchParams(location.search);
const state = { screen: q.get("shot") || "arena", botX: "taktik-v1", botY: "sprint-v2",
  seed: Number(q.get("seed") || 42), step: Number(q.get("step") || 13), playing: false, timer: null,
  leagueSeeds: "1,2,3,4,5", verX: "sprint-v2", verY: "sprint-v1", importMsg: "" };
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const botOptions = (sel) => ALL_BOTS.map((b) => `<option value="${b.id}" ${b.id === sel ? "selected" : ""}>${b.label}</option>`).join("");
const duel = () => runDuel(botById(state.botX), botById(state.botY), state.seed);
const SCREENS = [["arena", "1 · Arena — live duel"], ["replay", "2 · Replay from seed"],
  ["leaderboard", "3 · Leaderboard"], ["versions", "4 · Version comparison"], ["developer", "5 · Developer"]];

function botCard(bot, seat, score, cap, bid, reason, won, profit) {
  return `<div class="card botcard"><div class="seat">SEAT ${seat}${seat === "A" ? " · TIE PRIORITY" : ""}</div>
  <div class="botname" style="color:${bot.color}">${esc(bot.label)}</div><div class="tagline">${esc(bot.tagline)}</div>
  <div class="bigscore">${score}<small> profit</small></div>
  <div class="capbar"><div class="capfill" style="width:${cap / 24 * 100}%;background:${bot.color}"></div></div>
  <div class="captext">capacity <b>${cap} / 24</b></div>
  <div class="bid ${won ? "win" : "lose"}">sealed bid<br><b>${bid == null ? "PASS" : bid}</b><br>
  <span class="muted">${esc(reason)}${won ? ` · +${profit} profit` : ""}</span></div></div>`;
}
function duelControls(extra = "") {
  return `<div class="ctl"><label>Bot X <select id="botX">${botOptions(state.botX)}</select></label>
  <label>Bot Y <select id="botY">${botOptions(state.botY)}</select></label>
  <label>Seed <input id="seed" type="number" value="${state.seed}"></label>
  <button id="apply">Run duel</button>${extra}
  <span>seed <b>${state.seed}</b> · log hash <b>${duel().hash.slice(0, 12)}…</b> · same seed + bots = same log</span></div>`;
}
function bindDuelControls() {
  $("#apply").onclick = () => { state.botX = $("#botX").value; state.botY = $("#botY").value;
    state.seed = Number($("#seed").value) || 1; state.step = 0; render(); };
}
function timeline(log, upto) {
  return [1, 2].map((p) => `<div class="tlabel">Playing ${p} — seat A: ${esc(botById(p === 1 ? log.botX : log.botY).label)},
    seat B: ${esc(botById(p === 1 ? log.botY : log.botX).label)}${p === 2 ? " (seats swapped, same 30 orders)" : ""}</div>
    <div class="timeline">${log.rows.filter((r) => r.playing === p).map((r) => {
      const i = (p - 1) * 30 + r.index - 1;
      return `<div class="cell ${i <= upto ? (r.winner ? r.winner.toLowerCase() : "none") : ""} ${i === upto ? "cur" : ""}"
        data-step="${i}" title="Order ${r.index}: size ${r.size}, ceiling ${r.ceiling}">${r.index}</div>`; }).join("")}</div>`).join("");
}
function arenaScreen() {
  const log = duel(), r = log.rows[state.step];
  const botA = botById(r.seatA), botB = botById(r.seatB);
  return duelControls(`<button id="back">◀ Step back</button><button id="play">${state.playing ? "⏸ Pause" : "▶ Play"}</button>
    <button id="fwd">Step forward ▶</button><span>order <b>${state.step + 1} / 60</b> (playing ${r.playing}, order ${r.index})</span>`) +
  `<div class="duel">${botCard(botA, "A", r.scoreAAfter, r.capAAfter, r.bidA, r.aReason, r.winner === "A", r.profit)}
  <div class="card order"><h2>Order #${r.index} · playing ${r.playing} of 2</h2>
    <div class="boxes"><div class="box"><div class="v">${r.size}</div><div class="k">SIZE</div></div>
    <div class="box"><div class="v">${r.ceiling}</div><div class="k">CEILING</div></div>
    <div class="box"><div class="v">${r.cost}</div><div class="k">COST 3×${r.size}</div></div></div>
    <div class="why">${r.winner ? `🏆 Seat ${r.winner} (${esc(botById(r.winner === "A" ? r.seatA : r.seatB).label)}) wins` : "— Nobody wins —"}<br>${esc(r.why)}</div>
    <p class="muted">Final duel total (both playings, seats swapped): <b>${esc(botById(log.botX).label)} ${log.totalX}</b> vs
    <b>${esc(botById(log.botY).label)} ${log.totalY}</b> → ${log.winner === "draw" ? "draw" : esc(botById(log.winner).label) + " wins the duel"}</p></div>
  ${botCard(botB, "B", r.scoreBAfter, r.capBAfter, r.bidB, r.bReason, r.winner === "B", r.profit)}</div>` + timeline(log, state.step);
}
function replayScreen() {
  const log = duel(), r = log.rows[state.step];
  return `<div class="seedhash"><small>REPLAY FROM SEED — DETERMINISTIC, HASH-VERIFIED</small>
    seed <span>${log.seed}</span> · hash <span>${log.hash}</span></div>
  ${duelControls(`<button id="back">◀ Prev order</button><button id="fwd">Next order ▶</button>
    <span>step <b>${state.step + 1} / 60</b></span>`)}
  <div class="card"><h3>Why order ${r.index} (playing ${r.playing}) went the way it did</h3>
  <p style="font-size:17px;line-height:1.6">Size <b>${r.size}</b>, ceiling <b>${r.ceiling}</b>, cost <b>${r.cost}</b>.
  Seat A ${esc(botById(r.seatA).label)} bid <b>${r.bidA ?? "PASS"}</b> (${esc(r.aReason)}, capacity ${r.capA}→${r.capAAfter}).
  Seat B ${esc(botById(r.seatB).label)} bid <b>${r.bidB ?? "PASS"}</b> (${esc(r.bReason)}, capacity ${r.capB}→${r.capBAfter}).
  <b>${esc(r.why)}</b>${r.winner ? `, profit +${r.profit}.` : "."} Score now A ${r.scoreAAfter} : B ${r.scoreBAfter}.</p>
  <div class="loglist"><table><tr><th>Play</th><th>#</th><th>Size</th><th>Ceil</th><th>Cost</th><th>Bid A</th><th>Bid B</th><th>Winner</th><th>Why</th></tr>
  ${log.rows.map((x, i) => `<tr class="${i === state.step ? "cur" : ""}" data-step="${i}">
    <td>${x.playing}</td><td>${x.index}</td><td>${x.size}</td><td>${x.ceiling}</td><td>${x.cost}</td>
    <td>${x.bidA ?? "pass"}</td><td>${x.bidB ?? "pass"}</td><td>${x.winner ? "Seat " + x.winner : "nobody"}</td><td>${esc(x.why)}</td></tr>`).join("")}
  </table></div></div>`;
}
function leaderboardScreen() {
  const seeds = state.leagueSeeds.split(/[,\s]+/).filter(Boolean).map(Number);
  const { rows, matrix } = runRoundRobin(ALL_BOTS, seeds);
  const head = ALL_BOTS.map((b) => `<th class="num">${esc(b.label)}</th>`).join("");
  const matrixRows = ALL_BOTS.map((a) => `<tr><td><b style="color:${a.color}">${esc(a.label)}</b></td>${ALL_BOTS.map((b) => {
    if (a.id === b.id) return `<td class="num">—</td>`;
    const direct = matrix[`${a.id}|${b.id}`], flip = matrix[`${b.id}|${a.id}`];
    const w = direct ? direct.xw : flip.yw, d = (direct || flip).d, l = direct ? direct.yw : flip.xw;
    return `<td class="num">${w}W ${d}D ${l}L</td>`; }).join("")}</tr>`).join("");
  return `<div class="ctl"><label>League seeds <input id="leagueSeeds" style="width:150px" value="${esc(state.leagueSeeds)}"></label>
    <button id="runLeague">Run round-robin</button>
    <span>Every pair duels on every seed; each duel already plays both seat orders. Win 3 pts · draw 1 pt.</span></div>
  <div class="card"><h3>🏆 Leaderboard — ${ALL_BOTS.length} bots, ${rows[0].duels} duels each</h3>
  <table><tr><th>#</th><th>Bot</th><th class="num">W</th><th class="num">D</th><th class="num">L</th>
  <th class="num">League pts</th><th class="num">Avg score / duel</th><th>Strategy</th></tr>
  ${rows.map((r, i) => `<tr class="${i === 0 ? "first" : ""}"><td>${i + 1}</td>
    <td><b style="color:${r.bot.color}">${esc(r.bot.label)}</b></td><td class="num">${r.w}</td><td class="num">${r.d}</td>
    <td class="num">${r.l}</td><td class="num">${r.pts}</td><td class="num">${r.avg.toFixed(1)}</td><td>${esc(r.bot.tagline)}</td></tr>`).join("")}
  </table></div><div class="card" style="margin-top:16px"><h3>Head-to-head (row bot vs column bot)</h3>
  <table><tr><th></th>${head}</tr>${matrixRows}</table></div>`;
}
function versionsScreen() {
  const opponents = ALL_BOTS.filter((b) => b.id !== state.verX && b.id !== state.verY).slice(0, 3);
  const seeds = [1, 2, 3, 4, 5];
  const cmp = compareBotVersions(botById(state.verX), botById(state.verY), opponents, seeds);
  const diff = cmp.totalX - cmp.totalY;
  const perOpp = opponents.map((opp) => {
    const x = cmp.xRuns.filter((r) => r.opp.id === opp.id).reduce((n, r) => n + r.log.totalX, 0);
    const y = cmp.yRuns.filter((r) => r.opp.id === opp.id).reduce((n, r) => n + r.log.totalX, 0);
    return `<tr><td>vs ${esc(opp.label)}</td><td class="num">${x}</td><td class="num">${y}</td>
      <td class="num ${x - y >= 0 ? "pos" : "neg"}">${x - y >= 0 ? "+" : ""}${x - y}</td></tr>`; }).join("");
  return `<div class="ctl"><label>Version X <select id="verX">${botOptions(state.verX)}</select></label>
    <label>Version Y <select id="verY">${botOptions(state.verY)}</select></label><button id="runVer">Compare versions</button>
    <span>Same 3 opponents (${opponents.map((o) => esc(o.label)).join(", ")}), same seeds ${seeds.join(", ")} — only the bot changed.</span></div>
  <div class="grid3"><div class="card botcard"><div class="botname" style="color:${botById(state.verX).color}">${esc(botById(state.verX).label)}</div>
    <div class="bigscore" style="font-size:42px">${cmp.totalX}</div><div class="muted">total profit, ${cmp.xRuns.length} duels</div></div>
  <div class="card"><div class="seat" style="text-align:center">DIFFERENCE X − Y</div>
    <div class="diff ${diff >= 0 ? "pos" : "neg"}" style="font-size:36px">${diff >= 0 ? "+" : ""}${diff}</div>
    <div class="muted" style="text-align:center">${cmp.changedOrders.length} orders got a different bid</div></div>
  <div class="card botcard"><div class="botname" style="color:${botById(state.verY).color}">${esc(botById(state.verY).label)}</div>
    <div class="bigscore" style="font-size:42px">${cmp.totalY}</div><div class="muted">total profit, ${cmp.yRuns.length} duels</div></div></div>
  <div class="grid2" style="margin-top:12px"><div class="card" style="padding:12px 16px"><h3>Per opponent (same seeds)</h3>
    <table><tr><th>Opponent</th><th class="num">X</th><th class="num">Y</th><th class="num">Diff</th></tr>${perOpp}</table></div>
  <div class="card" style="padding:12px 16px"><h3>Changed orders (first ${Math.min(5, cmp.changedOrders.length)} of ${cmp.changedOrders.length})</h3>
    <table><tr><th>vs</th><th>Seed</th><th>Order</th><th>Size/Ceil</th><th class="num">Bid X</th><th class="num">Bid Y</th></tr>
    ${cmp.changedOrders.slice(0, 5).map((c) => `<tr><td>${esc(c.opp)}</td><td>${c.seed}</td><td>p${c.playing} #${c.index}</td>
      <td>${c.size} / ${c.ceiling}</td><td class="num">${c.bidX ?? "pass"}</td><td class="num">${c.bidY ?? "pass"}</td></tr>`).join("")}</table></div></div>
  ${developerPanel(true)}`;
}
function developerPanel(compact = false) {
  const log = duel();
  if (compact) return `<div class="card" style="margin-top:12px;padding:12px 16px">
  <h3 style="margin-bottom:6px">🛠 Developer — bot interface &amp; duel-log export / import</h3>
  <div class="grid2"><pre style="margin:0;font-size:12px;padding:10px">defineBot("my-v1","Mine","v1",tagline,color,
  (visibleState) =&gt; integerBid | null /* pass */)
// visibleState: order{size,ceiling,cost}, seat, capacity,
// scores, remainingOrders, seed, rngValue (seeded)</pre>
  <div><div class="ctl" style="margin-bottom:6px"><button id="exportLog">⬇ Export duel log (JSON)</button>
  <button id="importLog">⬆ Import + verify</button><span>${esc(state.importMsg)}</span></div>
  <textarea id="logJson" style="height:58px">${esc(exportBotLog(log).slice(0, 420))}</textarea></div></div></div>`;
  return `<div class="card" style="margin-top:16px"><h3>🛠 Developer — bot interface &amp; duel-log export / import</h3>
  <div class="grid2"><div><pre>// A bot is one deterministic JS function:
export const myBot = defineBot("my-v1", "Mine", "v1",
  "tagline", "#ffb020", (visibleState) =&gt; {
    const { order, myCapacity } = visibleState;
    if (myCapacity &lt; order.size) return null; // pass
    return order.cost + 2; // integer bid, or null
  });
// visibleState: order{index,size,ceiling,cost}, seat,
// playing, my/opponent Capacity+Score, ordersRemaining,
// remainingOrders, seed, rngValue (seeded, in [0,1))</pre>
  <p class="muted">Add it to <b>ALL_BOTS</b> in <b>bot-interface.js</b> and it joins the arena,
  leaderboard and version comparison. No network, no randomness outside the seed.</p></div>
  <div><div class="ctl"><button id="exportLog">⬇ Export duel log (JSON)</button>
  <button id="importLog">⬆ Import + verify log</button><span>${esc(state.importMsg)}</span></div>
  <textarea id="logJson">${esc(exportBotLog(log).slice(0, compact ? 700 : 4000))}</textarea>
  <p class="muted">exportBotLog / importBotLog in duel-engine.js. Import re-runs the duel
  from its seed and checks the hash — a tampered log fails verification.</p></div></div></div>`;
}
function render() {
  $("#tabs").innerHTML = SCREENS.map(([id, label]) =>
    `<button data-screen="${id}" class="${state.screen === id ? "on" : ""}">${label}</button>`).join("");
  document.querySelectorAll("[data-screen]").forEach((b) => b.onclick = () => { state.screen = b.dataset.screen; stopPlay(); render(); });
  $("#app").innerHTML = { arena: arenaScreen, replay: replayScreen, leaderboard: leaderboardScreen,
    versions: versionsScreen, developer: () => duelControls() + developerPanel() }[state.screen]();
  if ($("#apply")) bindDuelControls();
  const step = (d) => { state.step = Math.min(59, Math.max(0, state.step + d)); render(); };
  if ($("#fwd")) $("#fwd").onclick = () => step(1);
  if ($("#back")) $("#back").onclick = () => step(-1);
  if ($("#play")) $("#play").onclick = () => state.playing ? (stopPlay(), render()) :
    (state.playing = true, state.timer = setInterval(() => state.step >= 59 ? (stopPlay(), render()) : step(1), 900), render());
  document.querySelectorAll("[data-step]").forEach((el) => el.onclick = () => { state.step = Number(el.dataset.step); render(); });
  if ($("#runLeague")) $("#runLeague").onclick = () => { state.leagueSeeds = $("#leagueSeeds").value; render(); };
  if ($("#runVer")) $("#runVer").onclick = () => { state.verX = $("#verX").value; state.verY = $("#verY").value; render(); };
  if ($("#exportLog")) $("#exportLog").onclick = () => {
    const text = exportBotLog(duel()); $("#logJson").value = text;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    a.download = `botarena-duel-seed${state.seed}.json`; a.click(); URL.revokeObjectURL(a.href); };
  if ($("#importLog")) $("#importLog").onclick = () => {
    try { const r = importBotLog($("#logJson").value);
      state.importMsg = r.verified ? `✔ verified — hash ${r.rerunHash} matches the seed replay`
        : `✘ hash mismatch (replay gives ${r.rerunHash})`;
      if (r.verified) { state.botX = r.log.botX; state.botY = r.log.botY; state.seed = r.log.seed; }
    } catch (e) { state.importMsg = "✘ " + e.message; }
    render(); };
}
function stopPlay() { state.playing = false; clearInterval(state.timer); }
render();
