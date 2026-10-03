'use strict';
// 収録用ページの進行台本。全画面が同じオリジンなので、管理画面やスマホ画面を直接操作できる。
const PW = 'demo';
const $ = (s) => document.querySelector(s);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const doc = (id) => $(id).contentDocument;
// 収録ページ (1920x1080) を表示域いっぱいに収める。録画時はこの範囲だけを切り出す
function fit() {
  const k = Math.min(innerWidth / 1920, innerHeight / 1080);
  const x = (innerWidth - 1920 * k) / 2, y = (innerHeight - 1080 * k) / 2;
  $('#stage').style.transform = `translate(${x}px,${y}px) scale(${k})`;
  return { x, y, w: 1920 * k, h: 1080 * k };
}
let stageRect = fit();
addEventListener('resize', () => (stageRect = fit()));
const adminState = () => fetch('/api/admin/state', { headers: { 'x-admin': PW } }).then((r) => r.json());

function caption(step, text, note = '') {
  console.log('caption:', step, text);
  $('#capStep').textContent = step;
  $('#capText').textContent = text;
  $('#capNote').textContent = note;
}

async function typeInto(d, sel, text, delay = 120) {
  const el = d.querySelector(sel);
  el.focus();
  el.value = '';
  for (const ch of text) {
    el.value += ch;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(delay);
  }
}

// 自動参加させる300人の名前
function botNames(n) {
  const first = ['Emma', 'Liam', 'Olivia', 'Noah', 'Ava', 'Jack', 'Mia', 'Oliver', 'Chloe', 'Lucas', 'Hana', 'Kenji',
    'Yui', 'Haruto', 'Aiko', 'Sota', 'Mei', 'Ren', 'Grace', 'Ethan', 'Isla', 'Leo', 'Ruby', 'Max'];
  const names = [];
  for (let i = 0; names.length < n; i++) names.push(`${first[i % first.length]} ${String.fromCharCode(65 + Math.floor(i / first.length) % 26)}.`);
  return names;
}

async function scenario() {
  const tokens = {};
  caption('', 'クリスマスビンゴ デモ', '指定した回で全員が一斉にBINGO。でも本当の勝者は…');
  doc('#fScreen').querySelector('#soundBtn')?.click(); // 効果音ON
  await sleep(3500);

  // 管理者ログイン
  caption('準備', '管理者がパスワードでログイン');
  await typeInto(doc('#fAdmin'), '#pw', '••••', 150);
  doc('#fAdmin').querySelector('#pw').value = PW;
  doc('#fAdmin').querySelector('#loginBtn').click();
  await sleep(2000);

  // 参加者の登録
  caption('① 参加受付', 'スクリーンのQRコードをスマホで読み取って、名前を登録', 'カードはゲーム開始まで見えません');
  await typeInto(doc('#fPhoneA'), '#name', 'Sakura', 220);
  await sleep(500);
  doc('#fPhoneA').querySelector('#joinBtn').click();
  await sleep(1500);
  const names = botNames(300);
  for (let i = 0; i < names.length; i++) {
    const r = await fetch('/api/join', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: names[i] }) }).then((x) => x.json());
    tokens[names[i]] = r.token;
    await sleep(i < 40 ? 70 : 14);
  }
  $('#legend').textContent = '※ 参加者のうち300人は、デモ用に自動で参加させています。';
  await sleep(2500);

  // 開始
  caption('② ゲーム開始', '管理者が「BINGOにならない人数」を決めて開始', '今回は 1人。誰になるかはランダムで、参加者には発表まで秘密です');
  const ad = doc('#fAdmin');
  ad.querySelector('#unluckyCount').scrollIntoView({ block: 'center' });
  await sleep(800);
  await typeInto(ad, '#unluckyCount', '1', 300);
  await sleep(1500);
  ad.querySelector('#startBtn').scrollIntoView({ block: 'center' });
  await sleep(800);
  $('#fAdmin').contentWindow.confirm = () => true;
  ad.querySelector('#startBtn').click();
  await sleep(1500);

  // BINGOにならない人のスマホを右側に出す
  const st = await adminState();
  const unlucky = st.unlucky[0].name;
  let nameB = unlucky;
  if (unlucky === 'Sakura') {
    nameB = names[0];
    $('#labelA').textContent = '参加者A：Sakura\n（BINGOにならない人＝勝者）';
    $('#labelB').textContent = `参加者B：${nameB}\n（BINGOになる人）`;
  } else {
    $('#labelA').textContent = '参加者A：Sakura\n（BINGOになる人）';
    $('#labelB').textContent = `参加者B：${nameB}\n（BINGOにならない人＝勝者）`;
  }
  $('#fPhoneB').src = `http://127.0.0.1:${location.port}/__demo/settoken.html#${tokens[nameB]}`;
  await sleep(1200);
  $('#waitB').remove();
  caption('③ カード配布', '全員のスマホにカードが届きました', `BINGOにならない人（${unlucky}）は管理者画面にだけ表示されます`);
  await sleep(5000);

  // 抽選
  for (;;) {
    const s = await adminState();
    if (s.phase === 'finished') break;
    const btn = ad.querySelector('#drawBtn');
    if (btn.disabled) { await sleep(250); continue; }
    const k = s.drawn.length + 1;
    const note = k === 1 ? '出た数字は、参加者のカードに自動でマークされます'
      : k < 8 ? 'リーチになった人は、自分のスマホが光って分かります'
      : 'スクリーンには人数を出しません。参加者が「リーチ！」と声を上げます';
    caption('④ 抽選', `管理者が DRAW を押す（${k}回目）`, note);
    await sleep(700);
    btn.click();
    await sleep(2500);
  }

  caption('⑤ BINGO！', '指定した12回目で、一斉にBINGO → ゲーム終了', `${unlucky} さんだけはBINGOにならず…でも、まだ誰も気づいていません`);
  await sleep(11500);

  // 発表ボタンを順に押す (押せるようになるまで待つ)
  const press = async (sel) => {
    ad.querySelector('#revealBox').scrollIntoView({ block: 'start' });
    while (ad.querySelector(sel).disabled) await sleep(200);
    await sleep(1200);
    ad.querySelector(sel).click();
  };
  caption('⑥ 種明かし', '管理者が「① 種明かし」ボタンを押す', '実は…BINGOになっていない人が勝者です');
  await press('#reveal1');
  await sleep(11000);
  caption('⑦ 勝者の発表', '管理者が「② 勝者の名前を発表」ボタンを押す', '勝者のスマホには YOU WIN! と表示されます');
  await press('#reveal2');
  await sleep(15000);
  caption('', 'Merry Christmas! 🎄', '');
  await sleep(3000);
}

$('#rec').onclick = async () => {
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 30, width: 1920, height: 1080 },
      audio: true,
      preferCurrentTab: true,
      selfBrowserSurface: 'include',
    });
    $('#rec').remove();
    const mime = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm']
      .find((m) => MediaRecorder.isTypeSupported(m));
    console.log('recording', mime, 'audio tracks:', stream.getAudioTracks().length);
    // タブの映像はサイズが途中で変わることがあり、そのまま録ると Mac (QuickTime) で再生できない。
    // 固定サイズ (1920x1080) のキャンバスに描き直してから録画する。
    const video = document.createElement('video');
    video.muted = true;
    video.srcObject = stream;
    await video.play();
    const canvas = document.createElement('canvas');
    canvas.width = 1920;
    canvas.height = 1080;
    const ctx = canvas.getContext('2d');
    console.log('capture size', video.videoWidth, 'x', video.videoHeight, '/ viewport', innerWidth, 'x', innerHeight);
    const paint = setInterval(() => {
      const rx = video.videoWidth / innerWidth, ry = video.videoHeight / innerHeight;
      const r = stageRect;
      ctx.drawImage(video, r.x * rx, r.y * ry, r.w * rx, r.h * ry, 0, 0, 1920, 1080);
    }, 1000 / 30);
    const out = canvas.captureStream(30);
    stream.getAudioTracks().forEach((t) => out.addTrack(t));

    const chunks = [];
    const rec = new MediaRecorder(out, { mimeType: mime, videoBitsPerSecond: 6e6 });
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const stopped = new Promise((r) => (rec.onstop = r));
    rec.start(1000);
    await sleep(500);
    try { await (location.search.includes('short') ? sleep(6000) : scenario()); } catch (e) { console.log('ERROR', e.name, e.message); }
    rec.stop();
    await stopped;
    clearInterval(paint);
    stream.getTracks().forEach((t) => t.stop());
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(chunks, { type: mime }));
    a.download = 'xmas-bingo-demo.' + (mime.startsWith('video/mp4') ? 'mp4' : 'webm');
    document.body.appendChild(a);
    a.click();
    console.log('saved', a.download);
  } catch (e) {
    console.log('ERROR', e.name, e.message);
  }
};
