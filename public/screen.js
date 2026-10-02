'use strict';
const { letterOf } = BingoCore;
const BALL_COLORS = { B: '#e53935', I: '#fb8c00', N: '#43a047', G: '#1e88e5', O: '#8e24aa' };
const show = (id, on) => $(id).classList.toggle('hidden', !on);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 1920x1080 の画面を、どんなモニターでも収まるように拡大縮小
function fit() {
  const k = Math.min(innerWidth / 1920, innerHeight / 1080);
  $('#stage').style.transform = `translate(${(innerWidth - 1920 * k) / 2}px,${(innerHeight - 1080 * k) / 2}px) scale(${k})`;
}
addEventListener('resize', fit);
fit();

// 盤面 (B I N G O × 15)
const board = $('#board');
'BINGO'.split('').forEach((l, r) => {
  const row = document.createElement('div');
  row.className = 'brow';
  row.innerHTML = `<div class="l" style="color:${BALL_COLORS[l]}">${l}</div>` +
    Array.from({ length: 15 }, (_, k) => `<div class="bc" id="c${r * 15 + k + 1}">${r * 15 + k + 1}</div>`).join('');
  board.appendChild(row);
});

let drawn = [], rolling = null, token = 0, finished = false;

function ballHtml(n) { return `<small>${letterOf(n)}</small><b>${n}</b>`; }
function setBall(n, colored = true) {
  const b = $('#bigBall');
  b.innerHTML = n ? `<span>${ballHtml(n)}</span>` : '<span>—</span>';
  b.style.boxShadow = n && colored ? `0 20px 60px #000a, 0 0 80px ${BALL_COLORS[letterOf(n)]}` : '';
}
function renderBoard(newest) {
  document.querySelectorAll('.bc').forEach((c) => c.classList.remove('on', 'new'));
  for (const n of drawn) $('#c' + n).classList.add('on');
  if (newest) $('#c' + newest).classList.add('new');
  $('#recent').innerHTML = drawn.slice(-6, -1).reverse()
    .map((n) => `<div class="rb" style="box-shadow:0 0 0 6px ${BALL_COLORS[letterOf(n)]}">${letterOf(n)}<br>${n}</div>`).join('');
  $('#sDrawn').textContent = drawn.length;
}
function startRolling() {
  stopRolling();
  $('#bigBall').classList.add('rolling');
  $('#label').textContent = '抽選中…';
  show('#sovReach', false);
  rolling = setInterval(() => { setBall(1 + Math.floor(Math.random() * 75), false); Sfx.tick(); }, 85);
}
function stopRolling() { clearInterval(rolling); rolling = null; $('#bigBall').classList.remove('rolling'); }

async function bingoShow(d) {
  const my = ++token;
  $('#bingoSub').textContent = `${d.bingo} 人がBINGO！ 🎉`;
  show('#sovBingo', true);
  Sfx.bingo(); FX.cannons(160); FX.fireworkShow(9000, 250);
  await sleep(10000); if (my !== token) return;
  show('#sovBingo', false);
  // 1人だけBINGOになれなかった人の発表
  const names = d.unluckyNames;
  if (!names.length) return; // 全員BINGOならそのままお祝い
  $('#sadSub').textContent = `でも…${names.length === 1 ? 'ただ1人' : names.length + '人'}だけ\nBINGOになれなかったのは…`;
  $('#sadSub').style.whiteSpace = 'pre-line';
  $('#sadName').textContent = '';
  show('#sovSad', true);
  for (let i = 0; i < 12; i++) { Sfx.tick(); await sleep(250); }
  if (my !== token) return;
  const nm = $('#sadName');
  nm.style.fontSize = (names.length <= 1 ? 200 : names.length <= 3 ? 120 : names.length <= 8 ? 70 : 44) + 'px';
  nm.style.lineHeight = '1.25';
  nm.textContent = names.map((n) => n + ' さん').join('　');
  Sfx.sad();
  FX.confetti(80);
}

// 途中のBINGO (ゲームはまだ続く)
async function midBingoShow(d) {
  const my = ++token;
  $('#bingoSub').textContent = `${d.bingoNew} 人がBINGO！ （合計 ${d.bingo} 人）`;
  show('#sovBingo', true);
  Sfx.bingo(); FX.cannons(70); FX.fireworkShow(3500, 280);
  await sleep(4500);
  if (my === token) show('#sovBingo', false);
}

async function reachShow(d) {
  const my = ++token;
  $('#reachSub').textContent = d.reachNew >= 20 ? `${d.reach} 人がリーチ！！` :
    `${d.reachNew}人がリーチ！ ${d.reachNames.slice(0, 3).join('・')}${d.reachNew > 3 ? ' ほか' : ''}`;
  show('#sovReach', true);
  Sfx.reach(); FX.fireworkShow(3000, 250);
  await sleep(4200);
  if (my === token) show('#sovReach', false);
}

connect({
  snap(s) {
    $('#lcount').textContent = s.count;
    $('#sCount').textContent = s.count;
    $('#sReach').textContent = s.reach;
    $('#sBingo').textContent = s.bingo;
    show('#lobby', s.phase === 'lobby');
    if (!rolling) { drawn = s.drawn.slice(); renderBoard(); setBall(drawn[drawn.length - 1]); }
    if (s.phase === 'finished' && !finished) {
      finished = true;
      $('#label').textContent = `${s.bingo} 人がBINGO！ 🎉`;
    }
    if (s.phase === 'lobby') { finished = false; show('#sovBingo', false); show('#sovSad', false); token++; $('#label').textContent = ''; }
    if (s.drawing && !rolling) startRolling();
  },
  drawing: startRolling,
  draw(d) {
    stopRolling();
    drawn[d.order - 1] = d.n;
    setBall(d.n);
    const b = $('#bigBall'); b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
    $('#label').textContent = `${d.order} 回目`;
    $('#sReach').textContent = d.reach;
    $('#sBingo').textContent = d.bingo;
    renderBoard(d.n);
    Sfx.reveal();
    if (d.final) { finished = true; setTimeout(() => bingoShow(d), 1800); }
    else if (d.bingoNew > 0) setTimeout(() => midBingoShow(d), 1800);
    else if (d.reachNew > 0) setTimeout(() => reachShow(d), 1500);
  },
  hardreset() { location.reload(); },
});

// QR コード
const joinUrl = location.origin + '/';
$('#url').textContent = joinUrl.replace(/^https?:\/\//, '');
try { new QRCode($('#qr'), { text: joinUrl, width: 360, height: 360 }); } catch { $('#qr').remove(); }

$('#soundBtn').onclick = () => { Sfx.unlock(); $('#soundBtn').remove(); };
addEventListener('click', () => Sfx.unlock(), { once: true });
$('#sovBingo').onclick = $('#sovSad').onclick = () => { token++; show('#sovBingo', false); show('#sovSad', false); };
FX.snow(true, 120);
