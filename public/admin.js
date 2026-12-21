'use strict';
const { letterOf } = BingoCore;
// 入力不要のリンク：/admin#key=管理パスワード（# の後ろはサーバーに送られない。読み取ったらアドレスバーから消す）
{
  const k = new URLSearchParams(location.hash.slice(1)).get('key');
  if (k) {
    try { sessionStorage.setItem('bingo_admin', k); localStorage.setItem('bingo_admin', k); } catch {}
    history.replaceState(null, '', location.pathname + location.search);
  }
}
let pw = sessionStorage.getItem('bingo_admin') || (() => { try { return localStorage.getItem('bingo_admin'); } catch { return null; } })() || '';
let state = null, revealBusyUntil = 0, busyUntil = 0, listKey = '';
const show = (id, on) => $(id).classList.toggle('hidden', !on);
const adm = (path, body) => api(path, { method: body ? 'POST' : 'GET', body, admin: pw });
const PHASES = { lobby: '参加受付中', playing: 'ゲーム中', finished: '終了' };

async function poll() {
  try {
    state = await adm('/api/admin/state');
    show('#login', false); show('#main', true);
    busyUntil = state.busyMs < 0 ? Infinity : Date.now() + state.busyMs;
    revealBusyUntil = Date.now() + state.revealBusyMs;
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
    $('#unluckyName').textContent = s.unlucky.map((u) => u.name).join('、') || 'なし';
    $('#unluckyN').textContent = s.unlucky.length;
    $('#atDrawView').textContent = s.bingoAt;
    $('#bingoN').textContent = s.bingo;
    $('#hist').innerHTML = s.drawn.slice().reverse().map((n) => `<span class="chip">${letterOf(n)}${n}</span>`).join('');
  }
}

function renderList() {
  const q = $('#search').value.trim().toLowerCase();
  const rows = (state.participants || []).filter((p) => p.name.toLowerCase().includes(q));
  const key = JSON.stringify(rows.map((r) => r.id));
  if (key === listKey) return;
  listKey = key;
  $('#list').innerHTML = rows.map((p) => `<div class="row"><label></label><button class="ghost" data-kick="${p.id}" style="padding:4px 10px;font-size:13px">削除</button></div>`).join('');
  $('#list').querySelectorAll('label').forEach((l, i) => (l.textContent = rows[i].name));
}

$('#list').addEventListener('click', async (e) => {
  const id = e.target.dataset?.kick;
  if (id && confirm('この参加者を削除しますか？')) { await adm('/api/admin/kick', { id }); listKey = ''; poll(); }
});
$('#search').oninput = renderList;
$('#startBtn').onclick = async () => {
  if (!confirm(`参加者 ${state.count} 人で開始します。BINGOにならない人（${$('#unluckyCount').value}人）はランダムに決まります。よろしいですか？`)) return;
  try { await adm('/api/admin/start', { bingoAt: +$('#atDraw').value, unluckyCount: +$('#unluckyCount').value }); } catch (e) { alert(e.message); }
  poll();
};
async function draw() {
  if (!state || state.phase !== 'playing' || Date.now() < busyUntil) return;
  busyUntil = Date.now() + 1000;
  try { await adm('/api/admin/draw', {}); } catch (e) { console.warn(e.message); }
  poll();
}
$('#drawBtn').onclick = draw;
async function reveal() {
  if (!state || state.phase !== 'finished' || Date.now() < revealBusyUntil) return;
  revealBusyUntil = Date.now() + 1500;
  try { await adm('/api/admin/reveal', {}); } catch (e) { console.warn(e.message); }
  poll();
}
$('#reveal1').onclick = $('#reveal2').onclick = reveal;
addEventListener('keydown', (e) => {
  if ((e.code === 'Space' || e.code === 'Enter') && !/INPUT|BUTTON/.test(document.activeElement.tagName)) { e.preventDefault(); draw(); }
});
$('#resetBtn').onclick = async () => { if (confirm('ゲームを最初からやり直します（参加者は残ります）。よろしいですか？')) { await adm('/api/admin/reset', {}); poll(); } };
$('#hardBtn').onclick = async () => { if (confirm('参加者も含めて全部消します。本当によろしいですか？') && confirm('本当に？ 元に戻せません')) { await adm('/api/admin/reset', { hard: true }); poll(); } };
$('#loginBtn').onclick = () => { pw = $('#pw').value; sessionStorage.setItem('bingo_admin', pw); try { localStorage.setItem('bingo_admin', pw); } catch {} $('#loginErr').textContent = ''; poll(); };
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
// 発表ボタン: 段階に応じて、押せるのは次の1つだけ
setInterval(() => {
  if (!state) return;
  const fin = state.phase === 'finished';
  show('#revealBox', fin);
  if (!fin) return;
  const wait = Math.ceil((revealBusyUntil - Date.now()) / 1000);
  $('#reveal1').disabled = state.reveal !== 0 || wait > 0;
  $('#reveal2').disabled = state.reveal !== 1 || wait > 0;
  $('#revealHint').textContent = state.reveal >= 2 ? '発表はすべて終わりました 🎉'
    : wait > 0 ? `演出中… あと ${wait} 秒で次のボタンを押せます`
    : state.reveal === 0 ? '次は ① を押してください' : '次は ② を押してください';
}, 200);
setInterval(poll, 1500);
poll();
