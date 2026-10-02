'use strict';
const { letterOf } = BingoCore;
let pw = sessionStorage.getItem('bingo_admin') || '';
let state = null, selected = null, busyUntil = 0, listKey = '';
const show = (id, on) => $(id).classList.toggle('hidden', !on);
const adm = (path, body) => api(path, { method: body ? 'POST' : 'GET', body, admin: pw });
const PHASES = { lobby: '参加受付中', playing: 'ゲーム中', finished: '終了' };

async function poll() {
  try {
    state = await adm('/api/admin/state');
    show('#login', false); show('#main', true);
    busyUntil = state.busyMs < 0 ? Infinity : Date.now() + state.busyMs;
    render();
  } catch (e) {
    if (e.status === 401) { show('#main', false); show('#login', true); if (pw) $('#loginErr').textContent = e.message; }
  }
}

function render() {
  const s = state;
  $('#phase').textContent = PHASES[s.phase];
  $('#count').textContent = s.count;
  $('#drawnN').textContent = s.drawn.length;
  $('#reach').textContent = s.reach;
  show('#lobbyBox', s.phase === 'lobby');
  show('#playBox', s.phase !== 'lobby');
  if (s.phase === 'lobby') renderList();
  else {
    $('#unluckyName').textContent = s.unlucky?.name || '-';
    $('#atDrawView').textContent = s.bingoAt;
    $('#hist').innerHTML = s.drawn.slice().reverse().map((n) => `<span class="chip">${letterOf(n)}${n}</span>`).join('');
  }
}

function renderList() {
  const q = $('#search').value.trim().toLowerCase();
  const rows = (state.participants || []).filter((p) => p.name.toLowerCase().includes(q));
  const key = JSON.stringify([rows.map((r) => r.id), selected]);
  if (key !== listKey) {
    listKey = key;
    $('#list').innerHTML = rows.map((p) => `<div class="row ${p.id === selected ? 'sel' : ''}">
      <input type="radio" name="u" id="r${p.id}" ${p.id === selected ? 'checked' : ''}>
      <label for="r${p.id}"></label><button class="ghost" data-kick="${p.id}" style="padding:4px 10px;font-size:13px">削除</button></div>`).join('');
    rows.forEach((p) => {
      const r = $('#r' + p.id);
      r.parentElement.querySelector('label').textContent = p.name;
      r.onchange = () => { selected = p.id; renderList(); };
    });
  }
  const sel = (state.participants || []).find((p) => p.id === selected);
  if (!sel) selected = null;
  $('#selName').textContent = sel ? sel.name : '未選択（開始時にランダム）';
}

$('#list').addEventListener('click', async (e) => {
  const id = e.target.dataset?.kick;
  if (id && confirm('この参加者を削除しますか？')) { await adm('/api/admin/kick', { id }); if (selected === id) selected = null; poll(); }
});
$('#search').oninput = renderList;
$('#randBtn').onclick = () => {
  const ps = state.participants || [];
  if (ps.length) { selected = ps[Math.floor(Math.random() * ps.length)].id; $('#search').value = ''; renderList(); }
};
$('#startBtn').onclick = async () => {
  const sel = (state.participants || []).find((p) => p.id === selected);
  if (!confirm(`参加者 ${state.count} 人で開始します。\nBINGOにならない人: ${sel ? sel.name : '(ランダム)'}\nよろしいですか？`)) return;
  try { await adm('/api/admin/start', { unluckyId: selected, bingoAt: +$('#atDraw').value }); } catch (e) { alert(e.message); }
  poll();
};
async function draw() {
  if (!state || state.phase !== 'playing' || Date.now() < busyUntil) return;
  busyUntil = Date.now() + 1000;
  try { await adm('/api/admin/draw', {}); } catch (e) { console.warn(e.message); }
  poll();
}
$('#drawBtn').onclick = draw;
addEventListener('keydown', (e) => {
  if ((e.code === 'Space' || e.code === 'Enter') && !/INPUT|BUTTON/.test(document.activeElement.tagName)) { e.preventDefault(); draw(); }
});
$('#resetBtn').onclick = async () => { if (confirm('ゲームを最初からやり直します（参加者は残ります）。よろしいですか？')) { await adm('/api/admin/reset', {}); selected = null; poll(); } };
$('#hardBtn').onclick = async () => { if (confirm('参加者も含めて全部消します。本当によろしいですか？') && confirm('本当に？ 元に戻せません')) { await adm('/api/admin/reset', { hard: true }); selected = null; poll(); } };
$('#loginBtn').onclick = () => { pw = $('#pw').value; sessionStorage.setItem('bingo_admin', pw); $('#loginErr').textContent = ''; poll(); };
$('#pw').addEventListener('keydown', (e) => e.key === 'Enter' && $('#loginBtn').click());

// ボタンの表示 (クールダウン中は待ち時間を表示)
setInterval(() => {
  if (!state) return;
  const left = busyUntil - Date.now();
  const b = $('#drawBtn');
  const playing = state.phase === 'playing';
  b.disabled = !playing || left > 0;
  b.textContent = state.phase === 'finished' ? '🎉 終了' : left === Infinity ? '🎉 終了' : left > 0 ? `演出中… ${Math.ceil(left / 1000)}` : `DRAW (${state.drawn.length + 1}回目)`;
}, 200);
setInterval(poll, 1500);
poll();
