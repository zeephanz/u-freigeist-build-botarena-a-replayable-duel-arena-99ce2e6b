// arena-ui.js — five screens, every one driven by the real duel engine:
// Arena (live duel) · Replay (seed → step → why) · League (round-robin) ·
// Version Lab (X vs Y, same opponents, same seeds) · Developer (bot interface,
// duel-log JSON export/import). No screen shows a number the engine didn't make.

import { runDuel, flattenEvents, hashDuelLog, START_CAPACITY, TIE_SEAT } from "./duel-engine.js";
import { REFERENCE_BOTS, botById } from "./reference-bots.js";
import { runRoundRobin, compareBotVersions } from "./league-and-versions.js";

const q = new URLSearchParams(location.search);
const stepParam = q.get("step");
const rawStep = stepParam === null || stepParam === "" ? 47 : Math.floor(Number(stepParam));
const state = {
  screen: q.get("shot") || "arena",
  botX: q.get("x") || "taktik-v2",
  botY: q.get("y") || "ledger",
  seed: q.get("seed") || "arena-2026",
  // events revealed, 1..60; a garbage deep link (?step=abc) falls back to 47
  // instead of NaN, which would leave events[upto - 1] undefined and blank the page
  step: Number.isFinite(rawStep) ? Math.max(1, Math.min(60, rawStep)) : 47,
  playing: false,
  versionX: "taktik-v1",
  versionY: "taktik-v2",
  imported: null,
};
let timer = null;
const app = document.getElementById("app");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const botOptions = (sel) => REFERENCE_BOTS.map((b) =>
  `<option value="${b.id}" ${b.id === sel ? "selected" : ""}>${b.name}</option>`).join("");

function currentDuel() {
  return state.imported || runDuel(botById(state.botX), botById(state.botY), state.seed);
}

/** Export the full duel log as JSON (download + copyable text). */
export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

/** Import a duel log JSON and verify it: re-hash, and re-run the duel from its seed. */
export function importDuelLogJson(text) {
  const log = JSON.parse(text);
  if (log.format !== "botarena-duel-log/v1") throw new Error("not a botarena-duel-log/v1 file");
  const rehashed = hashDuelLog(log);
  if (rehashed !== log.hash) throw new Error(`hash mismatch: file says ${log.hash}, contents hash to ${rehashed}`);
  const rerun = runDuel(botById(log.bots.X), botById(log.bots.Y), log.seed);
  if (rerun.hash !== log.hash) throw new Error("log does not reproduce from its seed with the shipped bots");
  return log;
}

function header(log) {
  const tabs = [["arena", "⚔ Arena"], ["replay", "↺ Replay"], ["league", "🏆 League"],
    ["compare", "⚖ Version Lab"], ["developer", "</> Developer"]];
  return `<header>
    <div><div class="brand">LEDGER<em>CLASH</em></div></div>
    <div class="tag"><b>BotArena</b> — autonomous bots duel over 30 sealed-bid delivery orders,
    played twice with seats swapped. Same seed, same log, every time.</div>
    <div class="seedbar"><div class="lbl">SEED · DUEL-LOG HASH</div>
    <div class="val">${esc(log.seed)} <span>#${log.hash.slice(0, 12)}</span></div></div>
  </header>
  <nav>${tabs.map(([id, label]) =>
    `<button data-screen="${id}" class="${state.screen === id ? "on" : ""}">${label}</button>`).join("")}
    <span class="rules">30 orders · cost <b>3/unit</b> · capacity <b>24</b> · lowest valid bid wins · tie → <b>Seat ${TIE_SEAT}</b></span>
  </nav>`;
}

function pips(capacityLeft, color) {
  let out = "";
  for (let i = 0; i < START_CAPACITY; i++)
    out += `<span class="pip ${i < capacityLeft ? "full" : "spent"}" style="--c:${color}"></span>`;
  return `<div class="pips">${out}</div>`;
}

function botCard(bot, seat, score, bid, verdict, capacityLeft, ordersWon) {
  return `<div class="card botcard" style="--c:${bot.color}">
    <div class="seat">SEAT ${seat}${seat === TIE_SEAT ? " · WINS TIES" : ""}</div>
    <div class="botname">${bot.name}</div>
    <div class="bottag">${esc(bot.tagline)}</div>
    <div class="seal ${bid === null ? "pass" : ""}"><span class="cap">SEALED BID</span>
      <span class="bid">${bid === null ? "PASS" : bid}</span></div>
    <div class="verdict ${verdict.cls}">${verdict.text}</div>
    <div class="bigscore">${score}<small> pts · ${ordersWon} orders</small></div>
    ${pips(capacityLeft, bot.color)}
    <div class="capline">capacity <b>${capacityLeft} / ${START_CAPACITY}</b> units left this leg</div>
  </div>`;
}

function strip(log, events, upto) {
  const cells = events.map((e, i) => {
    const cls = e.winnerBot === log.bots.X ? "x" : e.winnerBot === log.bots.Y ? "y" : "none";
    return `<span class="cell ${cls} ${i === upto - 1 ? "now" : ""} ${i === 30 ? "split" : ""}"
      data-step="${i + 1}" title="Leg ${e.leg} order ${e.n}: ${e.winnerBot || "nobody"} +${e.profit}"></span>`;
  }).join("");
  return `<div class="strip">${cells}</div>
    <div class="striplbl"><span>LEG 1 — ${botById(log.bots.X).name} in Seat A</span>
    <span>order ${Math.min(upto, 60)} of 60 · click any cell to jump</span>
    <span>LEG 2 — seats swapped, same 30 orders</span></div>`;
}

function raceChart(log, events, upto) {
  const W = 1180, H = 92, max = Math.max(60, log.totals.X, log.totals.Y) * 1.08;
  const pts = (key) => events.slice(0, upto).map((e, i) =>
    `${(i / 59 * W).toFixed(1)},${(H - e[key] / max * (H - 14) - 4).toFixed(1)}`).join(" ");
  const bx = botById(log.bots.X), by = botById(log.bots.Y);
  return `<div class="race"><svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}">
    <line x1="${W / 2}" y1="0" x2="${W / 2}" y2="${H}" stroke="#d8c69a" stroke-dasharray="4 4"/>
    <polyline points="0,${H - 4} ${pts("totalX")}" fill="none" stroke="${bx.color}" stroke-width="3.5"/>
    <polyline points="0,${H - 4} ${pts("totalY")}" fill="none" stroke="${by.color}" stroke-width="3.5"/>
    </svg><div class="legend"><span style="color:${bx.color}">━ ${bx.name} ${events[upto - 1].totalX}</span>
    <span style="color:${by.color}">━ ${by.name} ${events[upto - 1].totalY}</span>
    <span>score race across both legs — the dashed line is the seat swap</span></div></div>`;
}

function duelView(log, mode) {
  const events = flattenEvents(log);
  const upto = Math.max(1, Math.min(60, state.step));
  const e = events[upto - 1];
  const seatABot = botById(e.seatABot), seatBBot = botById(e.seatBBot);
  const wonSoFar = (id) => events.slice(0, upto).filter((v) => v.winnerBot === id).length;
  const verdictFor = (i) => {
    if (e.winnerSeat === (i === 0 ? "A" : "B"))
      return { cls: "win", text: `✓ WINS ORDER · +${e.profit} profit (${e.bids[i]} − cost ${e.cost})` };
    if (!e.valid[i]) return { cls: "lose", text: `✗ ${e.reasons[i]}` };
    return { cls: "lose", text: `outbid — ${e.bids[i]} was not the lowest valid bid` };
  };
  const scoreOf = (id) => id === log.bots.X ? e.totalX : e.totalY;
  const controls = mode === "arena" ? `
    <div class="controls">
      <label>BOT X</label><select id="botX">${botOptions(state.botX)}</select>
      <label>BOT Y</label><select id="botY">${botOptions(state.botY)}</select>
      <label>SEED</label><input type="text" id="seed" value="${esc(state.seed)}" size="13">
      <button class="act ghost" id="back">⏮ Step back</button>
      <button class="act" id="play">${state.playing ? "⏸ Pause" : "▶ Play duel"}</button>
      <button class="act ghost" id="fwd">Step forward ⏭</button>
      <button class="act ghost" id="restart">↺ Restart</button>
      <span class="sub">final if played out: <b>${botById(log.bots.X).name} ${log.totals.X} — ${log.totals.Y} ${botById(log.bots.Y).name}</b>
      ${log.winner === "draw" ? "· draw" : "· winner " + botById(log.winner).name}</span>
    </div>` : `
    <div class="controls">
      <label>REPLAY SEED</label><input type="text" id="seed" value="${esc(state.seed)}" size="13">
      <label>BOT X</label><select id="botX">${botOptions(state.botX)}</select>
      <label>BOT Y</label><select id="botY">${botOptions(state.botY)}</select>
      <button class="act ghost" id="back">⏮ Prev order</button>
      <input type="range" id="scrub" min="1" max="60" value="${upto}">
      <button class="act ghost" id="fwd">Next order ⏭</button>
    </div>`;
  return `${controls}
  <div class="duel">
    ${botCard(seatABot, "A", scoreOf(seatABot.id), e.bids[0], verdictFor(0), e.capacityAfter[0], wonSoFar(seatABot.id))}
    <div class="ticket">
      <div class="legline">LEG ${e.leg} OF 2 ${e.leg === 2 ? "· SEATS SWAPPED" : ""} · ORDER ${e.n} / 30</div>
      <div class="orderno">Delivery order #${e.n}</div>
      <div class="units">${"▦".repeat(e.size)}${"▢".repeat(5 - e.size)}</div>
      <div class="boxes">
        <div class="box"><div class="k">SIZE</div><div class="v">${e.size}u</div></div>
        <div class="box ceil"><div class="k">CEILING</div><div class="v">${e.ceiling}</div></div>
        <div class="box cost"><div class="k">COST 3×${e.size}</div><div class="v">${e.cost}</div></div>
      </div>
      <div class="why"><b>Why:</b> ${esc(e.why)}</div>
      <div class="sub" style="margin-top:8px">A bid counts only if <b>cost &lt; bid ≤ ceiling</b> and capacity covers ${e.size}u.
      Lowest valid bid wins and earns <b>bid − cost</b>. No valid bid → nobody.</div>
    </div>
    ${botCard(seatBBot, "B", scoreOf(seatBBot.id), e.bids[1], verdictFor(1), e.capacityAfter[1], wonSoFar(seatBBot.id))}
  </div>
  ${strip(log, events, upto)}
  ${raceChart(log, events, upto)}`;
}

function replayExtra(log) {
  const events = flattenEvents(log);
  const upto = Math.max(1, Math.min(60, state.step));
  const rows = events.slice(Math.max(0, upto - 4), Math.min(60, upto + 3)).map((e, k) => {
    const i = Math.max(0, upto - 4) + k;
    return `<tr class="${i === upto - 1 ? "top" : ""}"><td>L${e.leg} #${e.n}</td><td>${e.size}u · ceil ${e.ceiling} · cost ${e.cost}</td>
    <td>${botById(e.seatABot).name} <b>${e.bids[0] ?? "pass"}</b></td><td>${botById(e.seatBBot).name} <b>${e.bids[1] ?? "pass"}</b></td>
    <td>${e.winnerBot ? botById(e.winnerBot).name + " +" + e.profit : "nobody"}</td><td>${e.totalX} : ${e.totalY}</td></tr>`;
  }).join("");
  return `<div class="grid2" style="margin-top:12px">
    <div class="card"><h2>Determinism, on the record</h2>
      <div class="sub">seed</div><div class="hashbig">${esc(log.seed)}</div>
      <div class="sub">duel-log hash (recomputed live from the log below)</div>
      <div class="hashbig">#<span>${log.hash}</span></div>
      <p class="sub">Re-run this seed with these bots anywhere: the 30 orders, every bid,
      every capacity spend and this hash come out identical. Import a log on the Developer
      screen and it is re-hashed <i>and</i> re-played from its seed before it is trusted.</p></div>
    <div class="card"><h2>Orders around the cursor</h2>
      <table><tr><th>ORDER</th><th>TERMS</th><th>SEAT A BID</th><th>SEAT B BID</th><th>TAKEN BY</th><th>TOTAL X:Y</th></tr>${rows}</table></div>
  </div>`;
}

function leagueView() {
  const { table, matrix, seeds } = runRoundRobin(REFERENCE_BOTS);
  const rows = table.map((r, i) => `<tr class="${i === 0 ? "top" : ""}">
    <td><b>${i + 1}</b></td><td><span class="dot" style="background:${r.bot.color}"></span><b>${r.bot.name}</b>
    <div class="sub">${esc(r.bot.tagline)}</div></td>
    <td>${r.played}</td><td><b>${r.wins}</b>–${r.draws}–${r.losses}</td>
    <td><b>${r.leaguePoints}</b></td><td>${r.avgScore.toFixed(1)}</td>
    <td>${r.diff >= 0 ? "+" : ""}${r.diff}</td><td>${r.ordersWon}</td></tr>`).join("");
  const head = REFERENCE_BOTS.map((b) => `<th>${b.name.split(" ")[0]}</th>`).join("");
  const mrows = REFERENCE_BOTS.map((a) => `<tr><th style="text-align:left">${a.name}</th>${
    REFERENCE_BOTS.map((b) => `<td>${a.id === b.id ? "—" : matrix[a.id][b.id]}</td>`).join("")}</tr>`).join("");
  return `<div class="grid2"><div class="card">
    <h2>🏆 League — round-robin, both seat orders</h2>
    <p class="sub">Every pair meets on seeds <b>${seeds.join(", ")}</b>; each duel plays the same 30 orders
    twice with seats swapped, so the table cannot be bought with a lucky seat.
    League points: <b>3 per win, 1 per draw</b>. Avg score is points per duel.</p>
    <table><tr><th>#</th><th>BOT</th><th>DUELS</th><th>W–D–L</th><th>LEAGUE PTS</th><th>AVG SCORE</th><th>DIFF</th><th>ORDERS WON</th></tr>${rows}</table>
    <p class="sub" style="margin-top:8px">Read it as a strategy lesson: SPRINT wins piles of orders at profit 1 and
    finishes last; the top bots pass thin orders, guard their 24 capacity, and shade bids just under
    what a margin bot will pay. Winning orders is vanity — <b>profit per capacity unit</b> is the league.</p>
    </div>
    <div class="card"><h2>Head-to-head matrix</h2>
    <p class="sub">Row bot's record vs column bot over the ${seeds.length} league seeds (W D L · score).</p>
    <table class="matrix"><tr><th></th>${head}</tr>${mrows}</table>
    <div class="kpi"><div class="box"><div class="k">BOTS</div><div class="v">${REFERENCE_BOTS.length}</div></div>
    <div class="box"><div class="k">DUELS</div><div class="v">${table[0].played * REFERENCE_BOTS.length / 2}</div></div>
    <div class="box"><div class="k">ORDERS JUDGED</div><div class="v">${table[0].played * REFERENCE_BOTS.length / 2 * 60}</div></div></div>
    <p class="sub">TAKTIK v2 and v1 sit in the same table on purpose: the Version Lab screen
    isolates exactly what the v2 changes bought, opponent by opponent, order by order.</p>
    </div></div>`;
}

function compareView() {
  const opponents = [botById("sprint"), botById("marge"), botById("ledger")];
  const c = compareBotVersions(botById(state.versionX), botById(state.versionY), opponents);
  const maxBar = Math.max(c.totalX, c.totalY);
  const oppRows = c.perOpponent.map((o) => `<tr><td><span class="dot" style="background:${o.opponent.color}"></span><b>${o.opponent.name}</b></td>
    <td>${o.scoreX}</td><td><b>${o.scoreY}</b></td>
    <td class="${o.delta >= 0 ? "swing-pos" : "swing-neg"}">${o.delta >= 0 ? "+" : ""}${o.delta}</td>
    <td style="width:38%"><div class="bar"><i style="width:${o.scoreY / (o.scoreX + o.scoreY) * 100}%;background:${c.versionY.color}"></i><i style="flex:1;background:${c.versionX.color}"></i></div></td></tr>`).join("");
  const changed = c.changedOrders.slice(0, 7).map((o) => `<tr>
    <td>${o.seed} L${o.leg} #${o.n}</td><td>${o.size}u · ceil ${o.ceiling} · cost ${o.cost}</td>
    <td>vs ${o.opponent} bid ${o.oppBidX ?? "pass"}</td>
    <td>${c.versionX.name} ${o.xBid ?? "pass"} → ${o.xResult}</td>
    <td><b>${c.versionY.name} ${o.yBid ?? "pass"} → ${o.yResult}</b></td>
    <td class="${o.swing >= 0 ? "swing-pos" : "swing-neg"}">${o.swing >= 0 ? "+" : ""}${o.swing}</td></tr>`).join("");
  return `<div class="controls">
      <label>VERSION X</label><select id="versionX">${botOptions(state.versionX)}</select>
      <label>VERSION Y</label><select id="versionY">${botOptions(state.versionY)}</select>
      <span class="sub">same three opponents (${opponents.map((o) => o.name).join(", ")}) · same seeds (${c.seeds.join(", ")}) · ${c.duelsEach} duels each — only the bot changed</span>
    </div>
  <div class="grid2"><div class="card">
    <h2>⚖ ${c.versionX.name} → ${c.versionY.name}: <span class="${c.delta >= 0 ? "swing-pos" : "swing-neg"}">${c.delta >= 0 ? "+" : ""}${c.delta} points</span></h2>
    <div class="kpi">
      <div class="box"><div class="k">${c.versionX.name} TOTAL · ${c.winsX} WINS</div><div class="v" style="color:${c.versionX.color}">${c.totalX}</div></div>
      <div class="box"><div class="k">${c.versionY.name} TOTAL · ${c.winsY} WINS</div><div class="v" style="color:${c.versionY.color}">${c.totalY}</div></div>
      <div class="box"><div class="k">ORDERS THAT FLIPPED</div><div class="v">${c.changedOrders.length}</div></div>
    </div>
    <div class="bar" style="height:22px"><i style="width:${c.totalY / (c.totalX + c.totalY) * 100}%;background:${c.versionY.color}"></i><i style="flex:1;background:${c.versionX.color}"></i></div>
    <table style="margin-top:10px"><tr><th>OPPONENT</th><th>${c.versionX.name}</th><th>${c.versionY.name}</th><th>Δ</th><th>SHARE</th></tr>${oppRows}</table>
    <p class="sub" style="margin-top:8px">What v2 changed: a <b>value-density gate</b> (pass orders paying &lt;0.7 profit/unit while
    orders remain), <b>margin-aware shading</b> (bid up toward a margin bot's line instead of undercutting itself),
    and a late-duel spend-down. Same tasks, same seeds — the delta is the diff, nothing else.</p>
    <h2 style="margin-top:14px;font-size:19px">&lt;/&gt; Developer strip</h2>
    <pre class="code">const MyBot = { id:"my-bot", name:"MY BOT",
  bid(state) { // {size, ceiling, cost, capacity,
               //  ordersLeft, seat, seed, random}
    return state.ceiling - state.cost &gt;= 6
      ? state.cost + 4 : null; // bid or pass
  } };</pre>
    <p class="sub">Full interface, duel-log JSON export/import and how to add a bot: Developer screen.</p>
  </div>
  <div class="card"><h2>Orders where the result changed</h2>
    <p class="sub">Biggest swings first, of ${c.changedOrders.length} flipped orders. Each row is the identical
    order, opponent and seed under both versions.</p>
    <table><tr><th>WHERE</th><th>ORDER</th><th>OPPONENT</th><th>${c.versionX.name}</th><th>${c.versionY.name}</th><th>SWING</th></tr>${changed}</table>
  </div></div>`;
}

function developerView(log) {
  return `<div class="grid2b"><div class="card">
    <h2>&lt;/&gt; The bot interface</h2>
    <p class="sub">A bot is one JavaScript object with a <b>bid(visibleState)</b> function.
    It returns an <b>integer bid</b> or <b>null</b> to pass. It sees only what the rules allow:
    the order and its own remaining capacity — never the rival's bid or capacity.</p>
    <pre class="code">export const MyBot = {
  id: "my-bot", name: "MY BOT", color: "#e4572e",
  tagline: "What this strategy believes",
  bid(state) {
    // state: { seed, leg, seat, index, ordersLeft,
    //          size, ceiling, cost, capacity, random }
    // valid iff cost &lt; bid &lt;= ceiling
    //        and capacity &gt;= size
    if (state.capacity &lt; state.size) return null;
    const density = (state.ceiling - state.cost) / state.size;
    if (density &lt; 1 &amp;&amp; state.ordersLeft &gt; 6) return null;
    return Math.min(state.ceiling, state.cost + 5);
  },
};
// add it to REFERENCE_BOTS in src/reference-bots.js
// and it appears in Arena, League and Version Lab.</pre>
    <table><tr><th>FIELD</th><th>MEANS</th></tr>
    <tr><td class="mono">size / ceiling / cost</td><td>this order: 1–5 units, pays at most 8–28, costs 3×size</td></tr>
    <tr><td class="mono">capacity</td><td>your units left this leg (starts 24, resets on the seat swap)</td></tr>
    <tr><td class="mono">ordersLeft / leg / seat</td><td>position in the duel; Seat A wins equal bids</td></tr>
    <tr><td class="mono">random</td><td>seeded PRNG — deterministic per seed+leg+bot, safe to use</td></tr></table>
  </div>
  <div class="card"><h2>Duel-log JSON — export / import</h2>
    <p class="sub">The full log of the current duel (${botById(log.bots.X).name} vs ${botById(log.bots.Y).name},
    seed <b>${esc(log.seed)}</b>, hash <span class="mono">#${log.hash}</span>): orders, both legs,
    every bid, validity, why, capacity and score after each order.</p>
    <div class="controls" style="margin:10px 0">
      <button class="act" id="downloadLog">⬇ Download duel log JSON</button>
      <button class="act ghost" id="copyLog">Copy JSON</button>
      <span class="sub" id="ioStatus"></span></div>
    <textarea id="logText" rows="9" spellcheck="false">${esc(exportDuelLogJson(log).slice(0, 4000))}…</textarea>
    <div class="controls" style="margin:10px 0 0">
      <button class="act ghost" id="importLog">⬆ Import + verify pasted log</button>
      <span class="sub">Import re-hashes the file and re-plays it from its seed;
      a tampered or foreign log is refused with the reason.</span></div>
    <h2 style="margin-top:14px;font-size:19px">Rules the engine enforces</h2>
    <p class="sub">30 orders per leg · size 1–5 · ceiling 8–28 · cost 3/unit · 24 capacity ·
    valid bid: integer, above cost, at/below ceiling, capacity covers size ·
    lowest valid bid wins, tie → Seat A · profit = bid − cost ·
    leg 2 replays the identical orders with seats swapped · higher total wins, equal totals draw ·
    no valid bid → the order goes to nobody.</p>
  </div></div>`;
}

function render() {
  const log = currentDuel();
  let body = "";
  if (state.screen === "arena") body = duelView(log, "arena");
  else if (state.screen === "replay") body = duelView(log, "replay") + replayExtra(log);
  else if (state.screen === "league") body = leagueView();
  else if (state.screen === "compare") body = compareView();
  else body = developerView(log);
  app.innerHTML = header(log) + body +
    `<div class="foot"><span>Ledgerclash · BotArena — static files, no network, deterministic engine in <span class="mono">src/duel-engine.js</span></span>
     <span>seed <b>${esc(log.seed)}</b> · log hash <span class="mono">#${log.hash.slice(0, 12)}</span> · tie → Seat ${TIE_SEAT}</span></div>`;
  wire(log);
}

function stopPlay() { state.playing = false; if (timer) clearInterval(timer); timer = null; }

function wire(log) {
  document.querySelectorAll("[data-screen]").forEach((b) =>
    b.onclick = () => { stopPlay(); state.screen = b.dataset.screen; render(); });
  document.querySelectorAll("[data-step]").forEach((c) =>
    c.onclick = () => { stopPlay(); state.step = Number(c.dataset.step); render(); });
  const on = (id, fn) => { const el = document.getElementById(id); if (el) fn(el); };
  on("botX", (el) => el.onchange = () => { state.botX = el.value; state.imported = null; render(); });
  on("botY", (el) => el.onchange = () => { state.botY = el.value; state.imported = null; render(); });
  on("seed", (el) => el.onchange = () => { state.seed = el.value.trim() || "arena-2026"; state.imported = null; render(); });
  on("versionX", (el) => el.onchange = () => { state.versionX = el.value; render(); });
  on("versionY", (el) => el.onchange = () => { state.versionY = el.value; render(); });
  on("back", (el) => el.onclick = () => { stopPlay(); state.step = Math.max(1, state.step - 1); render(); });
  on("fwd", (el) => el.onclick = () => { stopPlay(); state.step = Math.min(60, state.step + 1); render(); });
  on("restart", (el) => el.onclick = () => { stopPlay(); state.step = 1; render(); });
  on("scrub", (el) => el.oninput = () => { state.step = Number(el.value); render(); });
  on("play", (el) => el.onclick = () => {
    if (state.playing) { stopPlay(); render(); return; }
    if (state.step >= 60) state.step = 1;
    state.playing = true; render();
    timer = setInterval(() => {
      state.step += 1;
      if (state.step >= 60) { state.step = 60; stopPlay(); }
      render();
    }, 650);
  });
  on("downloadLog", (el) => el.onclick = () => {
    const blob = new Blob([exportDuelLogJson(log)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `botarena-${log.seed}-${log.hash.slice(0, 8)}.json`;
    a.click(); URL.revokeObjectURL(a.href);
  });
  on("copyLog", (el) => el.onclick = async () => {
    await navigator.clipboard.writeText(exportDuelLogJson(log));
    document.getElementById("ioStatus").textContent = "copied ✓";
  });
  on("importLog", (el) => el.onclick = () => {
    const status = document.getElementById("ioStatus");
    try {
      const imported = importDuelLogJson(document.getElementById("logText").value);
      state.imported = imported; state.seed = imported.seed;
      state.botX = imported.bots.X; state.botY = imported.bots.Y; state.step = 60;
      state.screen = "replay"; render();
    } catch (err) { status.textContent = "refused: " + err.message; }
  });
}

render();
