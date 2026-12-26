// Arena UI: live duel, replay with verdicts, leaderboard, version lab, developer page.
import { compareVersions, roundRobinLeaderboard, runDuel } from './arena-engine.js';
import { BOTS, botByName, exportDuelLogJson, importDuelLogJson } from './bot-interface.js';
const q = new URLSearchParams(location.search);
const state = { screen: q.get('screen') || 'arena', seed: Number(q.get('seed')) || 42,
  a: q.get('a') || 'Taktik', b: q.get('b') || 'Ledger',
  leg: Number(q.get('leg')) || 1, step: Math.min(30, Math.max(1, Number(q.get('step')) || 18)), playing: false };
const app = document.getElementById('app');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
let timer = null;
function header(log) {
  return `<header><div><h1>Bot<span class="amber">Arena</span> <span class="teal">Verdict</span></h1>
  <div class="sub">Sealed-bid delivery duels — every bid explained, every loss replayable move by move.</div></div>
  <div class="seedbox"><div class="lab">SEED · DUEL-LOG HASH</div><div class="val">${log.seed} · #${log.hash}</div></div></header>
  <nav>${[['arena','1 · Arena live duel'],['replay','2 · Replay'],['leaderboard','3 · Leaderboard'],['version','4 · Version lab'],['dev','5 · Developer']]
    .map(([k, t]) => `<button data-screen="${k}" class="${state.screen === k ? 'on' : ''}">${t}</button>`).join('')}</nav>`;
}
const rulesStrip = `<div class="rules"><span><b>30</b> orders</span><span>size <b>1–5</b> · ceiling <b>8–28</b></span>
<span>start capacity <b>24</b> each leg</span><span>cost <b>3 / unit</b></span>
<span>valid: <b>cost &lt; bid ≤ ceiling</b> + capacity</span><span><b>lowest</b> valid bid wins</span>
<span>tie → <b>Seat A</b> (fixed)</span><span>profit = <b>bid − cost</b></span><span>leg 2: <b>seats swapped</b></span></div>`;
function botCard(cls, bot, row, seat) {
  const bid = seat === 'A' ? row.bidA : row.bidB, ok = seat === 'A' ? row.okA : row.okB;
  const cap = seat === 'A' ? row.capA : row.capB, score = seat === 'A' ? row.scoreA : row.scoreB;
  const won = row.winner === seat;
  return `<div class="bot ${cls}"><div class="lab">Seat ${seat}${seat === 'A' ? ' · tie priority' : ''} ${won ? '· ★ WINS ORDER' : ''}</div>
  <h2>${esc(bot.name)}</h2><div class="tag">${esc(bot.tagline)}</div>
  <div class="lab">Sealed bid revealed</div><div class="big">${bid === null ? 'PASS' : bid}</div>
  <div>${bid === null ? 'passed' : ok ? `valid · profit if won <b>+${bid - row.cost}</b>` : '<b style="color:#f87171">invalid bid</b>'}</div>
  <div class="lab" style="margin-top:10px">Capacity left ${cap} / 24</div><div class="bar"><i style="width:${cap / 24 * 100}%"></i></div>
  <div class="lab">Running score</div><div class="big" style="font-size:44px">${score}</div></div>`;
}
function duelView(log, replay) {
  const leg = log.legs[state.leg - 1], row = leg.rows[state.step - 1];
  const botA = botByName(leg.seatA), botB = botByName(leg.seatB);
  const winnerName = row.winner ? (row.winner === 'A' ? leg.seatA : leg.seatB) : 'nobody';
  const strip = leg.rows.map((r) => `<i class="${r.winner === 'A' ? 'wa' : r.winner === 'B' ? 'wb' : ''} ${r.index === state.step ? 'cur' : ''}">${r.index}</i>`).join('');
  const verdict = replay ? `<div class="card check" style="margin-top:12px"><span class="lab">Why this order was ${row.winner ? 'won' : 'lost by both'}</span><br>
    ${leg.seatA}: ${row.bidA === null ? 'pass' : `bid <b>${row.bidA}</b> ${row.okA ? '✓ valid' : '<span class="no">✗ invalid</span>'}`} ·
    ${leg.seatB}: ${row.bidB === null ? 'pass' : `bid <b>${row.bidB}</b> ${row.okB ? '✓ valid' : '<span class="no">✗ invalid</span>'}`}<br>
    Verdict: <b>${esc(row.why)}</b> → <b>${esc(winnerName)}</b>${row.winner ? ` spends ${row.size} capacity, earns ${row.winner === 'A' ? row.bidA : row.bidB} − cost ${row.cost} = <b>+${row.profit}</b>` : ', no capacity spent'}.
    Same seed + same bots always rebuild this exact log — hash <b>#${log.hash}</b>.</div>` : '';
  return `${header(log)}
  <div class="grid">${botCard('a', botA, row, 'A')}
  <div class="card order"><div class="lab">${replay ? 'Replay' : 'Live duel'} · leg ${state.leg} of 2 ${state.leg === 2 ? '(seats swapped)' : ''}</div>
    <div class="big">Order ${row.index}<span style="color:#64748b">/30</span></div>
    <div style="font-size:22px;line-height:1.55">needs <b>${row.size}</b> capacity<br>ceiling <b>${row.ceiling}</b> pts<br>cost <b>${row.cost}</b> pts (3×${row.size})</div>
    <div class="why">${row.winner ? `★ ${esc(winnerName)} wins +${row.profit}` : 'No winner'}<small>${esc(row.why)}</small></div>
    <div style="margin-top:10px;font-size:17px">Duel totals (both legs): <b>${esc(log.botA)} ${log.totalA}</b> — <b>${log.totalB} ${esc(log.botB)}</b><br>verdict: <b>${esc(log.verdict)}</b></div></div>
  ${botCard('b', botB, row, 'B')}</div>
  <div class="strip">${strip}</div>${verdict}${rulesStrip}
  <div class="controls"><label>Bot A <select id="selA">${BOTS.map((b) => `<option ${b.name === state.a ? 'selected' : ''}>${b.name}</option>`).join('')}</select></label>
  <label>Bot B <select id="selB">${BOTS.map((b) => `<option ${b.name === state.b ? 'selected' : ''}>${b.name}</option>`).join('')}</select></label>
  <label>Seed <input id="seed" type="number" value="${state.seed}"></label>
  <button id="apply">Run duel</button><button id="prev">◀ Step back</button>
  <button id="play">${state.playing ? '❚❚ Pause' : '▶ Play'}</button><button id="next">Step forward ▶</button>
  <button id="leg">Leg ${state.leg === 1 ? '2 (swapped)' : '1'}</button>
  <span>order ${state.step}/30 · deterministic replay from seed</span></div>
  <footer><span>Offline static app · no network requests</span><span>seed ${log.seed} · hash #${log.hash}</span></footer>`;
}
function leaderboardView(log) {
  const { rows, matrix, seeds } = roundRobinLeaderboard();
  return `${header(log)}<div class="cols"><div class="card"><div class="lab">Round-robin · all ${BOTS.length} bots · every pair, seats swapped each duel · seeds ${seeds.join(', ')}</div>
  <table><tr><th>Bot</th><th>W</th><th>D</th><th>L</th><th>League pts</th><th>Avg score</th></tr>
  ${rows.map((r, i) => `<tr class="${i === 0 ? 'first' : ''}"><td>${i + 1}. ${esc(r.name)}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td><b>${r.pts}</b></td><td>${r.avg}</td></tr>`).join('')}</table>
  <div style="margin-top:8px">League points: <b>3 per win · 1 per draw</b>. Each duel = 30 orders × 2 legs (seats swapped), fresh 24 capacity per leg.</div></div>
  <div class="card"><div class="lab">Head-to-head (duel wins)</div><table>${Object.entries(matrix).map(([k, v]) => `<tr><td style="font-size:16px">${esc(k)}</td><td><b>${v}</b></td></tr>`).join('')}</table></div></div>
  ${rulesStrip}<footer><span>Deterministic: same seeds rebuild this table exactly</span><span>seed ${log.seed} · hash #${log.hash}</span></footer>`;
}
function versionView(log) {
  const cmp = compareVersions();
  const changed = cmp.runs.flatMap((r) => r.changed.map((c) => ({ ...c, opp: r.opponent })));
  return `${header(log)}<div class="cols"><div class="card"><div class="lab">Version comparison · same 3 opponents · same seeds</div>
  <table><tr><th>Opponent (seed)</th><th>Taktik v1</th><th>Taktik v2</th><th>Δ</th></tr>
  ${cmp.runs.map((r) => `<tr><td>${esc(r.opponent)} (${r.seed})</td><td>${r.xTotal}</td><td><b>${r.yTotal}</b></td><td>${r.yTotal - r.xTotal >= 0 ? '+' : ''}${r.yTotal - r.xTotal}</td></tr>`).join('')}
  <tr class="first"><td>Total</td><td>${cmp.xSum}</td><td><b>${cmp.ySum}</b></td><td><b>${cmp.ySum - cmp.xSum >= 0 ? '+' : ''}${cmp.ySum - cmp.xSum}</b></td></tr></table>
  <div class="delta">v2 ${cmp.ySum - cmp.xSum >= 0 ? '+' : ''}${cmp.ySum - cmp.xSum} pts</div>
  <div>v1: flat 1.6/unit margin · v2: capacity-aware margin + late clearance. Identical tasks, so the delta is the tuning — nothing else.</div></div>
  <div class="card"><div class="lab">Orders where the result changed (${changed.length})</div>
  <table><tr><th>Vs</th><th>Leg·#</th><th>Size/Ceil</th><th>v1 bid→win</th><th>v2 bid→win</th></tr>
  ${changed.slice(0, 9).map((c) => `<tr><td style="font-size:15px">${esc(c.opp)}</td><td>${c.leg}·${c.order}</td><td>${c.size}/${c.ceiling}</td><td>${esc(c.x)}</td><td><b>${esc(c.y)}</b></td></tr>`).join('')}</table></div></div>
  <div class="card" style="margin-top:12px"><span class="lab">Developer page (screen 5)</span>
  <pre>defineBot('Mine', 'tagline', (state) =&gt; state.ceiling &gt; state.cost + 2 ? state.cost + 2 : null)
// state = { orderIndex, ordersLeft, size, ceiling, cost, myCapacity, seat, seed } → integer bid | null = pass
exportDuelLogJson(log) · importDuelLogJson(text) · runDuel(seed, botA, botB)</pre>
  <button id="exportBtn">Export this duel log (JSON)</button> <button id="importBtn">Import + verify hash</button>
  <textarea id="logBox" placeholder="Full duel log JSON appears here — paste one back and import to replay it"></textarea></div>
  <footer><span>Changed-order list proves where v2 wins or loses</span><span>seed ${log.seed} · hash #${log.hash}</span></footer>`;
}
function devView(log) {
  return `${header(log)}<div class="card"><div class="lab">Developer page · bot interface</div>
  <pre>import { defineBot } from './bot-interface.js';
import { runDuel, hashDuelLog } from './arena-engine.js';
export const Mine = defineBot('Mine', 'my strategy', (state) =&gt; {
  // visible state only: { orderIndex, ordersLeft, size, ceiling, cost, myCapacity, seat, seed }
  // return an integer bid with cost &lt; bid &lt;= ceiling, or null to pass. Deterministic!
  return state.myCapacity &gt;= state.size ? state.cost + 2 : null;
});
const log = runDuel(42, Mine, botByName('Taktik')); // 30 orders, seats swapped, hash ${log.hash}</pre>
  <button id="exportBtn">Export duel log JSON</button> <button id="importBtn">Import + verify</button>
  <textarea id="logBox"></textarea><div id="devMsg"></div></div>${rulesStrip}`;
}
function render() {
  const log = runDuel(state.seed, botByName(state.a), botByName(state.b));
  app.innerHTML = state.screen === 'leaderboard' ? leaderboardView(log)
    : state.screen === 'version' ? versionView(log)
    : state.screen === 'dev' ? devView(log)
    : duelView(log, state.screen === 'replay');
  app.querySelectorAll('[data-screen]').forEach((b) => b.onclick = () => { state.screen = b.dataset.screen; render(); });
  const on = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
  on('prev', () => { state.step = Math.max(1, state.step - 1); render(); });
  on('next', () => { state.step = Math.min(30, state.step + 1); render(); });
  on('leg', () => { state.leg = state.leg === 1 ? 2 : 1; render(); });
  on('apply', () => { state.a = document.getElementById('selA').value; state.b = document.getElementById('selB').value;
    state.seed = Number(document.getElementById('seed').value) || 42; state.step = 1; render(); });
  on('play', () => { state.playing = !state.playing;
    clearInterval(timer);
    if (state.playing) timer = setInterval(() => { if (state.step >= 30) { state.playing = false; clearInterval(timer); }
      else state.step++; render(); }, 900);
    render(); });
  on('exportBtn', () => { document.getElementById('logBox').value = exportDuelLogJson(log); });
  on('importBtn', () => { try { const imported = importDuelLogJson(document.getElementById('logBox').value);
      state.seed = imported.seed; state.a = imported.botA; state.b = imported.botB; state.screen = 'replay'; state.step = 1; render();
    } catch (e) { alert('Import failed: ' + e.message); } });
}
render();
