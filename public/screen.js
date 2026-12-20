'use strict';
const { letterOf } = BingoCore;
const BALL_COLORS = { B: '#e53935', I: '#fb8c00', N: '#43a047', G: '#1e88e5', O: '#8e24aa' };
// 盤面の左の B I N G O は、暗い背景でも読めるよう明るい色にする
const LETTER_COLORS = { B: '#ff6b6b', I: '#ffb74d', N: '#7ee08a', G: '#64b5ff', O: '#d18cff' };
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
  row.innerHTML = `<div class="l" style="color:${LETTER_COLORS[l]}">${l}</div>` +
    Array.from({ length: 15 }, (_, k) => `<div class="bc" id="c${r * 15 + k + 1}">${r * 15 + k + 1}</div>`).join('');
  board.appendChild(row);
});

let drawn = [], rolling = null, token = 0, revealShown = 0;

function setBall(n, colored = true) {
  const b = $('#bigBall');
  b.innerHTML = n ? `<span><small>${letterOf(n)}</small><b>${n}</b></span>` : '<span>—</span>';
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
  $('#label').textContent = 'Drawing…';
  rolling = setInterval(() => { setBall(1 + Math.floor(Math.random() * 75), false); Sfx.tick(); }, 85);
}
function stopRolling() { clearInterval(rolling); rolling = null; $('#bigBall').classList.remove('rolling'); }

function flash() {
  const f = $('#flash');
  f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
}
function resetLines(sel) {
  document.querySelectorAll(`${sel} .line, ${sel} .rays, #trophy, #winnerNames`).forEach((e) => e.classList.remove('show', 'on'));
}

// 指定の回で全員が一斉にBINGO (人数は出さない)
async function bingoShow() {
  const my = ++token;
  show('#sovBingo', true);
  Sfx.bingo(); FX.palette('party'); FX.cannons(160); FX.fireworkShow(8000, 250);
  await sleep(9000);
  if (my === token) show('#sovBingo', false);
}

// 発表1: 「実は、BINGOになっていない人が勝者」
async function twistShow(instant) {
  const my = ++token;
  show('#sovBingo', false); show('#sovWinner', false);
  resetLines('#sovTwist');
  show('#sovTwist', true);
  const step = async (sel, ms) => {
    if (my !== token) return;
    $(`#sovTwist ${sel}`).classList.add('show');
    if (!instant) { Sfx.boom(); await sleep(ms); }
  };
  if (!instant) await sleep(600);
  await step('.l1', 2400);
  await step('.l2', 2800);
  if (my !== token) return;
  if (!instant) { flash(); FX.palette('gold'); FX.cannons(120); }
  $('#sovTwist .rays').classList.add('on');
  await step('.l3', 0);
}

// 発表2: 勝者の名前
async function winnerShow(names, instant) {
  const my = ++token;
  show('#sovBingo', false); show('#sovTwist', false);
  resetLines('#sovWinner');
  const el = $('#winnerNames');
  el.textContent = names.length ? names.join('   ·   ') : 'No winner — everyone got BINGO!';
  el.style.fontSize = (!names.length ? 90 : names.length === 1 ? 230 : names.length <= 3 ? 150 : names.length <= 8 ? 90 : 56) + 'px';
  $('#sovWinner .l1').textContent = names.length > 1 ? 'AND THE WINNERS ARE…' : 'AND THE WINNER IS…';
  show('#sovWinner', true);
  $('#sovWinner .l1').classList.add('show');
  if (!instant) { Sfx.boom(); Sfx.drum(3600); await sleep(3800); }
  if (my !== token) return;
  if (!instant) { flash(); Sfx.fanfare(); FX.palette('gold'); FX.cannons(220); FX.fireworkShow(14000, 220); }
  $('#sovWinner .rays').classList.add('on');
  $('#trophy').classList.add('show');
  el.classList.add('show');
}

function showReveal(stage, names, instant) {
  if (stage === revealShown) return;
  revealShown = stage;
  if (stage === 1) twistShow(instant);
  else if (stage === 2) winnerShow(names, instant);
}

connect({
  snap(s) {
    $('#lcount').textContent = s.count;
    $('#sCount').textContent = s.count;
    show('#lobby', s.phase === 'lobby');
    if (!rolling) { drawn = s.drawn.slice(); renderBoard(); setBall(drawn[drawn.length - 1]); }
    if (s.phase === 'finished') $('#label').textContent = 'BINGO! — Game over';
    if (s.phase === 'lobby') {
      token++; revealShown = 0;
      ['#sovBingo', '#sovTwist', '#sovWinner'].forEach((id) => show(id, false));
      $('#label').textContent = '';
    }
    // 画面を開き直したときは、演出なしでその段階の表示に戻す
    if (s.reveal && s.reveal !== revealShown) showReveal(s.reveal, s.winnerNames, true);
    if (s.drawing && !rolling) startRolling();
  },
  drawing: startRolling,
  draw(d) {
    stopRolling();
    drawn[d.order - 1] = d.n;
    setBall(d.n);
    const b = $('#bigBall'); b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
    $('#label').textContent = `Draw #${d.order}`;
    renderBoard(d.n);
    Sfx.reveal();
    if (d.final) setTimeout(bingoShow, 1800);
  },
  reveal(r) { showReveal(r.stage, r.winnerNames, false); },
  hardreset() { location.reload(); },
});

// QR コード
const joinUrl = location.origin + '/';
$('#url').textContent = joinUrl.replace(/^https?:\/\//, '');
try { new QRCode($('#qr'), { text: joinUrl, width: 360, height: 360 }); } catch { $('#qr').remove(); }

$('#soundBtn').onclick = () => { Sfx.unlock(); $('#soundBtn').remove(); };
addEventListener('click', () => Sfx.unlock(), { once: true });
FX.snow(true, 120);
