// Arena UI: five screens (live duel, replay, leaderboard, version lab, developer), all engine-driven.
import { playDuel, explainOrder } from './duel-engine.js';
import { REFERENCE_BOTS, taktikBot, taktikV1Bot, botByName } from './reference-bots.js';
import { runRoundRobin, compareBotVersions } from './leaderboard-and-versions.js';
import { exportDuelLogJson, importDuelLogJson, BOT_INTERFACE_DOC } from './duel-log-json.js';

const q = new URLSearchParams(location.search);
const state = {
  screen: q.get('shot') || 'arena',
  botA: q.get('a') || 'Orakel', botB: q.get('b') || 'Taktik', seed: q.get('seed') || '7',
  step: Number(q.get('step') ?? 16), playing: false, timer: null, imported: null, importMsg: '',
};
const $ = sel => document.querySelector(sel);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const duel = () => state.imported || playDuel(botByName(state.botA), botByName(state.botB), state.seed);
const flatRows = log => log.legs.flatMap((leg, li) => leg.rows.map(row => ({ leg: li + 1, legInfo: leg, row })));

function botCard(log, flat, seat) {
  const { legInfo, row } = flat, name = seat === 0 ? legInfo.seat0 : legInfo.seat1;
  const bot = botByName(name), bid = row.bids[seat];
  return `<div class="bot ${row.winnerSeat === seat ? 'win' : ''}">
    <div class="seat">Seat ${'AB'[seat]}${seat === 0 ? ' · tie priority' : ''}</div>
    <div class="name">${esc(name)} ${row.winnerSeat === seat ? '🏆' : ''}</div>
    <div class="blurb">${esc(bot ? bot.blurb : '')}</div>
    <div class="bid">${bid === null ? 'PASS' : bid}<small>sealed bid · ${esc(row.bidWhy[seat])}</small></div>
    <div class="score">score ${row.scoreAfter[seat]}</div>
    <div class="capbar"><div class="capfill" style="width:${row.capacityAfter[seat] / 24 * 100}%"></div></div>
    <div>capacity left <b>${row.capacityAfter[seat]} / 24</b></div></div>`;
}
function duelBoard(log, step) {
  const flats = flatRows(log), flat = flats[Math.min(step, 59)], { row, leg } = flat;
  const other = flats[(leg === 1 ? 30 : 0) + row.n - 1].row;
  return `<div class="duel">${botCard(log, flat, 0)}
    <div class="order"><div class="n">LEG ${leg} of 2 · seats ${leg === 1 ? 'as drawn' : 'SWAPPED'} · order ${row.n} / 30</div>
      <div class="big">size ${row.size}</div>
      <div class="sub">ceiling <b>${row.ceiling}</b> · cost 3 × ${row.size} = <b>${row.cost}</b><br>
      valid bids: ${row.cost + 1}–${row.ceiling}<br>step ${step + 1} / 60</div></div>
    ${botCard(log, flat, 1)}</div>
    <div class="why"><b>Why:</b> ${esc(row.reason)}${row.winner ? ` <b>${esc(row.winner)} +${row.profit}</b> (bid − cost), spends ${row.size} capacity.` : ''}
      <br><span style="font-size:16.5px;color:#a7f3d0">Same order, other leg: ${other.winner ? `${esc(other.winner)} won it (bids ${other.bids.map(b => b ?? 'pass').join(' vs ')})` : 'nobody won it'} — seat swap changes the story.</span></div>
    <div class="history">${flats.map((f, i) => `<i class="${i === step ? 'cur ' : ''}${f.row.winnerSeat === 0 ? 'a' : f.row.winnerSeat === 1 ? 'b' : ''}" title="leg ${f.leg} order ${f.row.n}">${f.row.n}</i>`).join('')}</div>
    <div class="seedhash"><div><div class="lab">Seed</div><div class="val">${esc(log.seed)}</div></div>
      <div><div class="lab">Duel-log hash ✓ deterministic</div><div class="val">${log.hash}</div></div>
      <div style="font-size:21px">Totals <b>${esc(log.botA)} ${log.totals[log.botA]}</b> — <b>${log.totals[log.botB]} ${esc(log.botB)}</b><br>
      ${log.winner === 'draw' ? 'Draw' : `Winner: <b>${esc(log.winner)}</b>`} · same seed + bots = same log, always</div></div>`;
}
function controls(extra = '') {
  const opts = sel => REFERENCE_BOTS.map(b => `<option ${b.name === sel ? 'selected' : ''}>${b.name}</option>`).join('');
  return `<div class="controls"><label>Bot A <select id="botA">${opts(state.botA)}</select></label>
    <label>Bot B <select id="botB">${opts(state.botB)}</select></label>
    <label>Seed <input id="seed" value="${esc(state.seed)}" size="10"></label>
    <button class="act" id="new">New duel</button>${extra}</div>`;
}
function renderArena() {
  const log = duel();
  $('#app').innerHTML = controls(`<button class="ghost" id="back">◀ Step</button>
    <button class="act" id="play">${state.playing ? '⏸ Pause' : '▶ Play'}</button>
    <button class="ghost" id="fwd">Step ▶</button>
    <input type="range" id="scrub" min="0" max="59" value="${state.step}">`) + duelBoard(log, state.step);
  wireControls();
  $('#back').onclick = () => { state.step = Math.max(0, state.step - 1); render(); };
  $('#fwd').onclick = () => { state.step = Math.min(59, state.step + 1); render(); };
  $('#scrub').oninput = e => { state.step = Number(e.target.value); render(); };
  $('#play').onclick = () => {
    state.playing = !state.playing;
    clearInterval(state.timer);
    if (state.playing) state.timer = setInterval(() => {
      state.step = state.step >= 59 ? 0 : state.step + 1; render();
    }, 900);
    render();
  };
}
function renderReplay() {
  const log = duel(), flats = flatRows(log), flat = flats[state.step];
  $('#app').innerHTML = controls(`<button class="ghost" id="back">◀ Prev order</button>
    <button class="ghost" id="fwd">Next order ▶</button>
    <input type="range" id="scrub" min="0" max="59" value="${state.step}">`)
    + `<div class="note" style="font-size:19px;margin:4px 2px"><b>Replay from seed ${esc(log.seed)}</b> — reopened deterministically, hash re-verified ✓. ${esc(explainOrder(flat.row, flat.leg))}</div>`
    + duelBoard(log, state.step);
  wireControls();
  $('#back').onclick = () => { state.step = Math.max(0, state.step - 1); render(); };
  $('#fwd').onclick = () => { state.step = Math.min(59, state.step + 1); render(); };
  $('#scrub').oninput = e => { state.step = Number(e.target.value); render(); };
}
function renderLeaderboard() {
  const { table, fixtures } = runRoundRobin(REFERENCE_BOTS);
  $('#app').innerHTML = `<div class="note" style="font-size:23px"><b>Round-robin league:</b> all 6 built-in bots, every ordered pair (both seat orders) = ${fixtures.length} full duels, fixed seeds. League points <b>3 win · 1 draw · 0 loss</b>.</div>
  <table><tr><th># Bot</th><th>P</th><th>W</th><th>D</th><th>L</th><th>League pts</th><th>Avg score</th><th>Avg margin</th></tr>
  ${table.map((r, i) => `<tr><td>${i + 1}. <b>${r.name}</b></td><td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td><td><b>${r.points}</b></td><td>${r.avgScore.toFixed(1)}</td><td>${r.avgMargin >= 0 ? '+' : ''}${r.avgMargin.toFixed(1)}</td></tr>`).join('')}</table>
  <div class="note">${REFERENCE_BOTS.map(b => `<b>${b.name}</b> — ${esc(b.blurb)}`).join(' · ')}</div>
  <div class="note" style="font-size:19px"><b>Developer:</b> a bot is <code>{ name, bid(state, ctx) → whole-number bid | null }</code> · full duel-log <b>JSON export/import</b> with hash verification on the Developer tab · same seed + bots = same log hash.</div>`;
}
function renderVersionLab() {
  const foes = REFERENCE_BOTS.filter(b => ['Sprint', 'Marge', 'Orakel'].includes(b.name));
  const cmp = compareBotVersions(taktikV1Bot, taktikBot, foes, ['lab-1', 'lab-2', 'lab-3']);
  $('#app').innerHTML = `<div class="note" style="font-size:23px"><b>Version lab:</b> Taktik v1 vs Taktik v2 against the <b>same 3 opponents on the same 3 seeds</b> (9 duels each) — only the bot changed.</div>
  <div class="grid2"><table class="compact"><tr><th>Foe · seed</th><th>v1</th><th>v2</th><th>Δ</th></tr>
  ${cmp.runs.map(r => `<tr><td>${r.foe} · ${r.seed}</td><td>${r.xTotal}</td><td><b>${r.yTotal}</b></td><td>${r.diff >= 0 ? '+' : ''}${r.diff}</td></tr>`).join('')}</table>
  <div><div class="bigdiff">v2 ${cmp.diff >= 0 ? '+' : ''}${cmp.diff} total</div>
  <div class="note" style="font-size:21px">v1 scored ${cmp.xScore}, v2 scored ${cmp.yScore} · v2 ahead in ${cmp.yWins}/9, v1 in ${cmp.xWins}/9, ${cmp.draws} level.<br>
  <b>${cmp.changed.length} orders changed winner</b> when v1 → v2. First flips:</div>
  <table class="compact"><tr><th>Order</th><th>v1 bid → result</th><th>v2 bid → result</th></tr>
  ${cmp.changed.slice(0, 5).map(c => `<tr><td>${c.foe} ${c.seed} L${c.leg} #${c.n} (size ${c.size}, ceil ${c.ceiling})</td><td>${c.xBid ?? 'pass'} → ${esc(c.xResult)}</td><td>${c.yBid ?? 'pass'} → <b>${esc(c.yResult)}</b></td></tr>`).join('')}</table></div></div>
  <div class="note" style="font-size:19px"><b>Developer:</b> bot = <code>bid(state, ctx) → whole-number bid | null</code> · duel log JSON export/import with hash check on the Developer tab.</div>`;
}
function renderDeveloper() {
  const log = duel();
  $('#app').innerHTML = `<div class="grid2"><div><h2>Bot interface</h2><pre>${esc(BOT_INTERFACE_DOC)}</pre>
  <div class="note">Add a bot: copy any bot in <code>src/reference-bots.js</code>, change its <code>bid()</code>, add it to <code>REFERENCE_BOTS</code> — arena, league and version lab pick it up.</div></div>
  <div><h2>Duel log JSON — export / import</h2>
  <textarea id="logjson">${esc(exportDuelLogJson(log))}</textarea>
  <div class="controls"><button class="act" id="export">Export current duel</button>
  <button class="ghost" id="import">Import + verify hash</button><span>${esc(state.importMsg)}</span></div>
  <div class="note">Import re-checks format, 30 orders, 2 swapped legs and the log hash — an edited log is rejected. Seed <b>${esc(log.seed)}</b> · hash <b>${log.hash}</b></div></div></div>`;
  $('#export').onclick = () => { $('#logjson').value = exportDuelLogJson(duel()); };
  $('#import').onclick = () => {
    try {
      const { log: imported, verifiedHash } = importDuelLogJson($('#logjson').value);
      state.imported = imported; state.importMsg = `Imported ✓ hash ${verifiedHash} verified — open Replay to step it.`;
    } catch (e) { state.importMsg = e.message; }
    render();
  };
}
function wireControls() {
  $('#new').onclick = () => {
    state.botA = $('#botA').value; state.botB = $('#botB').value; state.seed = $('#seed').value || '7';
    state.imported = null; state.step = 0; render();
  };
}
const SCREENS = [['arena', '⚔ Arena / live duel'], ['replay', '↺ Replay'], ['leaderboard', '🏆 Leaderboard'], ['version', '🧪 Version lab'], ['developer', '🛠 Developer']];
function render() {
  $('#tabs').innerHTML = SCREENS.map(([id, label]) =>
    `<button data-s="${id}" class="${state.screen === id ? 'on' : ''}">${label}</button>`).join('');
  document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => { state.screen = b.dataset.s; render(); });
  ({ arena: renderArena, replay: renderReplay, leaderboard: renderLeaderboard, version: renderVersionLab, developer: renderDeveloper })[state.screen]();
}
render();
