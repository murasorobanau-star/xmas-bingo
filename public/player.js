'use strict';
const { analyze, letterOf, FREE } = BingoCore;
const store = {
  get() { try { return localStorage.getItem('bingo_token'); } catch { return null; } },
  set(t) { try { localStorage.setItem('bingo_token', t); } catch {} },
  clear() { try { localStorage.removeItem('bingo_token'); } catch {} },
};

let token = store.get();
let me = null; // {name, card, isWinner}
let phase = 'lobby';
let drawn = [];
let rolling = null;
let snapInfo = {};
let loading = false;
let revealShown = 0;

const show = (id, on) => $(id).classList.toggle('hidden', !on);
const label = (i) => letterOf(me.card[i]) + me.card[i];

function render() {
  const joined = !!me;
  show('#join', !joined);
  show('#wait', joined && (phase === 'lobby' || !me.card));
  show('#game', joined && phase !== 'lobby' && !!me.card);
  $('#waitCount').textContent = snapInfo.count ?? 0;
  if (joined) $('#hello').textContent = `Welcome, ${me.name}!`;
  if (joined && me.card && phase !== 'lobby') renderCard(false);
}

function buildCard() {
  const el = $('#card');
  if (el.children.length) return;
  for (const l of 'BINGO') el.insertAdjacentHTML('beforeend', `<div class="h">${l}</div>`);
  for (let i = 0; i < 25; i++) el.insertAdjacentHTML('beforeend', `<div class="cell" data-i="${i}"></div>`);
}

function statusText() {
  if (snapInfo.reveal >= 2) {
    if (me.isWinner) return '🏆 You are the winner!';
    const names = snapInfo.winnerNames || [];
    return names.length ? `🏆 Winner: ${names.join(', ')}` : 'Game over';
  }
  if (phase === 'finished') return 'Game over';
  return drawn.length ? '' : 'No numbers drawn yet';
}

function renderCard(animateNum) {
  buildCard();
  const set = new Set(drawn);
  const a = analyze(me.card, set);
  document.querySelectorAll('.cell').forEach((c) => {
    const i = +c.dataset.i, n = me.card[i];
    c.textContent = i === FREE ? 'FREE' : n;
    c.classList.toggle('free', i === FREE);
    c.classList.toggle('hit', i !== FREE && set.has(n));
    c.classList.toggle('need', phase === 'playing' && a.needCells.includes(i));
    if (animateNum && n === animateNum) { c.classList.remove('stamp'); void c.offsetWidth; c.classList.add('stamp'); }
  });
  $('#needs').textContent = phase === 'playing' && a.needCells.length ? `Waiting for: ${a.needCells.map(label).join(' / ')}` : '';
  $('#drawnCount').textContent = drawn.length;
  $('#history').innerHTML = drawn.slice().reverse().map((n) => `<span class="chip">${letterOf(n)}${n}</span>`).join('');
  $('#me').textContent = me.name;
  if (!rolling) { setBall(drawn[drawn.length - 1]); $('#status').textContent = statusText(); }
}

function setBall(n) {
  $('#ball').innerHTML = n ? `<span><small>${letterOf(n)}</small><b>${n}</b></span>` : '<span class="muted">—</span>';
}

function startRolling() {
  stopRolling();
  $('#status').textContent = 'Drawing…';
  rolling = setInterval(() => setBall(1 + Math.floor(Math.random() * 75)), 80);
}
function stopRolling() { clearInterval(rolling); rolling = null; }

async function loadMe() {
  if (!token || loading) return;
  loading = true;
  try {
    me = await api('/api/me?token=' + token);
  } catch (e) {
    if (e.status === 404) { store.clear(); token = null; me = null; }
  }
  loading = false;
  render();
}

function flash(id, ms) { show(id, true); setTimeout(() => show(id, false), ms); }
function hideOverlays() { ['#ovReach', '#ovBingo', '#ovTwist', '#ovWin', '#ovResult'].forEach((id) => show(id, false)); }

function onDraw(d) {
  stopRolling();
  const before = me?.card ? analyze(me.card, new Set(drawn)) : null;
  drawn[d.order - 1] = d.n;
  if (d.final) phase = 'finished';
  if (!me?.card) { render(); return; }
  setBall(d.n);
  renderCard(d.n);
  const after = analyze(me.card, new Set(drawn));
  if (after.bingo && !before.bingo) {
    navigator.vibrate?.([300, 100, 300, 100, 600]);
    show('#ovBingo', true); FX.palette('party'); FX.cannons(120); FX.fireworkShow(7000);
    setTimeout(() => show('#ovBingo', false), 9000);
  } else if (!d.final && after.needCells.length > before.needCells.length) {
    // 自分がリーチになった → 声を出してもらう (BINGOにならなかった人には、終了時に何も出さない)
    navigator.vibrate?.([200, 100, 200]);
    $('#reachText').textContent = after.needCells.length > 1 ? 'DOUBLE REACH!' : 'REACH!';
    $('#reachSub').textContent = 'One more: ' + after.needCells.map(label).join(' / ');
    FX.palette('party'); FX.confetti(60);
    flash('#ovReach', 3500);
  }
}

// 終了後の発表。instant = 画面を開き直したとき (演出なし)
async function onReveal(stage, names, instant) {
  if (!me || stage === revealShown) return;
  revealShown = stage;
  snapInfo.reveal = stage; snapInfo.winnerNames = names;
  if (stage === 1) {
    if (instant) return;
    hideOverlays();
    setTimeout(() => { show('#ovTwist', true); navigator.vibrate?.(400); }, 6000); // スクリーンの演出に合わせる
    return;
  }
  await loadMe(); // 自分が勝者かどうかは、この段階で初めてサーバーが教える
  if (instant) return;
  setTimeout(() => {
    hideOverlays();
    if (me?.isWinner) {
      show('#ovWin', true);
      navigator.vibrate?.([400, 100, 400, 100, 800]);
      FX.palette('gold'); FX.cannons(160); FX.fireworkShow(10000);
    } else {
      $('#resultHead').textContent = names.length > 1 ? 'THE WINNERS ARE' : names.length ? 'THE WINNER IS' : 'NO WINNER';
      $('#resultNames').textContent = names.length ? names.join(' · ') : 'Everyone got BINGO!';
      show('#ovResult', true);
    }
  }, 3900); // スクリーンのドラムロールが終わるタイミング
}

connect({
  snap(s) {
    const was = phase;
    snapInfo = s; phase = s.phase;
    if (!rolling || !s.drawing) drawn = s.drawn.slice();
    if (s.drawing && !rolling) startRolling();
    if (phase === 'lobby') { revealShown = 0; hideOverlays(); }
    if (me && (was !== phase || (phase !== 'lobby' && !me.card))) loadMe();
    else render();
    if (s.reveal && s.reveal !== revealShown) onReveal(s.reveal, s.winnerNames, true);
  },
  drawing() { if (me?.card) startRolling(); },
  draw: onDraw,
  reveal(r) { onReveal(r.stage, r.winnerNames, false); },
  hardreset() { store.clear(); location.reload(); },
});

for (const id of ['#ovTwist', '#ovWin', '#ovResult']) $(id).onclick = () => show(id, false);
$('#joinBtn').onclick = async () => {
  const name = $('#name').value.trim();
  if (!name) { $('#joinErr').textContent = 'Please enter your name'; return; }
  $('#joinBtn').disabled = true;
  try {
    const r = await api('/api/join', { method: 'POST', body: { name } });
    token = r.token; store.set(token);
    await loadMe();
  } catch (e) { $('#joinErr').textContent = e.message; }
  $('#joinBtn').disabled = false;
};
$('#name').addEventListener('keydown', (e) => e.key === 'Enter' && $('#joinBtn').click());

FX.snow(true, 40);
// パーティーのアプリの GAMES から来たとき（#name=…&id=…）は、名前を入れずにそのまま参加する
const fromParty = new URLSearchParams(location.hash.slice(1));
const partyName = (fromParty.get('name') || '').trim();
const partyId = (fromParty.get('id') || '').replace(/[^0-9A-Za-z-]/g, '').slice(0, 8);
if (location.hash) history.replaceState(null, '', location.pathname + location.search);
(async () => {
  if (token) await loadMe();
  if (token) return;
  if (partyName) {
    const tag = partyId ? ' #' + partyId : '';
    $('#name').value = partyName.slice(0, 24 - tag.length).trim() + tag;
    $('#joinBtn').click();
  } else render();
})();
