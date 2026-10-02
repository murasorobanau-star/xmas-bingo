'use strict';
const { analyze, letterOf, FREE } = BingoCore;
const store = {
  get() { try { return localStorage.getItem('bingo_token'); } catch { return null; } },
  set(t) { try { localStorage.setItem('bingo_token', t); } catch {} },
  clear() { try { localStorage.removeItem('bingo_token'); } catch {} },
};

let token = store.get();
let me = null; // {name, card}
let phase = 'lobby';
let drawn = [];
let rolling = null;
let snapInfo = {};
let loading = false;

const show = (id, on) => $(id).classList.toggle('hidden', !on);

function render() {
  const joined = !!me;
  show('#join', !joined);
  show('#wait', joined && (phase === 'lobby' || !me.card));
  show('#game', joined && phase !== 'lobby' && !!me.card);
  $('#waitCount').textContent = snapInfo.count ?? 0;
  if (joined) $('#hello').textContent = `${me.name} さん、参加ありがとう！`;
  if (joined && me.card && phase !== 'lobby') renderCard(false);
}

function buildCard() {
  const el = $('#card');
  if (el.children.length) return;
  for (const l of 'BINGO') el.insertAdjacentHTML('beforeend', `<div class="h">${l}</div>`);
  for (let i = 0; i < 25; i++) el.insertAdjacentHTML('beforeend', `<div class="cell" data-i="${i}"></div>`);
}

function renderCard(animateNum) {
  buildCard();
  const set = new Set(drawn);
  const a = analyze(me.card, set);
  document.querySelectorAll('.cell').forEach((c) => {
    const i = +c.dataset.i, n = me.card[i];
    c.textContent = i === FREE ? 'FREE' : n;
    c.classList.toggle('free', i === FREE);
    const hit = i === FREE || set.has(n);
    c.classList.toggle('hit', hit && i !== FREE);
    c.classList.toggle('need', a.needCells.includes(i));
    if (animateNum && n === animateNum) { c.classList.remove('stamp'); void c.offsetWidth; c.classList.add('stamp'); }
  });
  $('#needs').textContent = a.needCells.length ? `待ち: ${a.needCells.map((i) => letterOf(me.card[i]) + me.card[i]).join(' / ')}` : '';
  $('#drawnCount').textContent = drawn.length;
  $('#history').innerHTML = drawn.slice().reverse().map((n) => `<span class="chip">${letterOf(n)}${n}</span>`).join('');
  $('#me').textContent = me.name;
  if (!rolling) setBall(drawn[drawn.length - 1]);
  $('#status').textContent = drawn.length ? '' : 'まだ数字は出ていません';
}

function setBall(n) {
  $('#ball').innerHTML = n ? `<span><small>${letterOf(n)}</small><b>${n}</b></span>` : '<span class="muted">—</span>';
}

function startRolling() {
  stopRolling();
  $('#status').textContent = '抽選中… Drawing…';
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

function onDraw(d) {
  stopRolling();
  const before = me?.card ? analyze(me.card, new Set(drawn)) : null;
  drawn[d.order - 1] = d.n;
  if (!me?.card) { render(); return; }
  setBall(d.n);
  Sfx.reveal();
  renderCard(d.n);
  const after = analyze(me.card, new Set(drawn));
  if (after.bingo && !before.bingo) {
    navigator.vibrate?.([300, 100, 300, 100, 600]);
    $('#bingoSub').textContent = `いま ${d.bingo} 人がBINGO！`;
    show('#ovBingo', true); Sfx.bingo(); FX.cannons(120); FX.fireworkShow(7000);
    setTimeout(() => show('#ovBingo', false), 9000);
  } else if (d.final && !after.bingo) {
    setTimeout(() => { show('#ovSad', true); Sfx.sad(); loadMe(); }, 800);
  } else if (after.needCells.length > before.needCells.length) {
    navigator.vibrate?.([200, 100, 200]);
    $('#reachText').textContent = after.needCells.length > 1 ? 'DOUBLE REACH!' : 'REACH!';
    $('#reachSub').textContent = '待ち: ' + after.needCells.map((i) => letterOf(me.card[i]) + me.card[i]).join(' / ');
    Sfx.reach(); FX.confetti(60);
    flash('#ovReach', 3500);
  }
}

connect({
  snap(s) {
    const was = phase;
    snapInfo = s; phase = s.phase;
    if (!rolling || !s.drawing) drawn = s.drawn.slice();
    if (s.drawing && !rolling) startRolling();
    if (me && (was !== phase || (phase !== 'lobby' && !me.card))) loadMe();
    else render();
  },
  drawing() { if (me?.card) startRolling(); },
  draw: onDraw,
  hardreset() { store.clear(); location.reload(); },
});

$('#ovSad').onclick = () => show('#ovSad', false);
$('#joinBtn').onclick = async () => {
  const name = $('#name').value.trim();
  if (!name) { $('#joinErr').textContent = 'お名前を入力してください'; return; }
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
if (token) loadMe(); else render();
