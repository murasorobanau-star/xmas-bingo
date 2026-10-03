'use strict';
// 起動中のサーバーに対して、300人で通しテストする (FAST=1 PORT=3999 ADMIN_PASSWORD=t node server.js)
const assert = require('assert');
const core = require('../public/bingo-core.js');
const base = 'http://localhost:' + (process.env.PORT || 3999);
const H = { 'content-type': 'application/json', 'x-admin': process.env.ADMIN_PASSWORD || 't' };
const post = (p, b) => fetch(base + p, { method: 'POST', headers: H, body: JSON.stringify(b || {}) }).then((r) => r.json());
const get = (p) => fetch(base + p, { headers: H }).then((r) => r.json());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  await post('/api/admin/reset', { hard: true });
  const tokens = [];
  for (let i = 0; i < 300; i++) tokens.push((await post('/api/join', { name: 'P' + i })).token);
  const pre = await get('/api/me?token=' + tokens[0]);
  assert.strictEqual(pre.card, null, 'カードは開始前に見えない');

  await post('/api/admin/start', { bingoAt: 12, unluckyCount: 5 });
  const unlucky = (await get('/api/admin/state')).unlucky; // ランダムに決まる
  assert.strictEqual(unlucky.length, 5);
  const late = (await post('/api/join', { name: 'late' })).token; // 途中参加 → 当然BINGO側
  tokens.push(late);

  let last;
  const progress = [];
  for (let k = 1; k <= 12; k++) {
    for (;;) { const r = await post('/api/admin/draw'); if (!r.error) break; await sleep(50); }
    await sleep(150);
    last = await get('/api/admin/state');
    assert.strictEqual(last.drawn.length, k);
    progress.push(`${k}:R${last.reach}/B${last.bingo}`);
    if (k < 12) assert.strictEqual(last.bingo, 0, `${k}回目でBINGOが出た`);
    if (k < 12) assert.strictEqual(last.phase, 'playing');
    // 終了前は、BINGOにならない人の情報が誰にも配信されない
    if (k < 12) assert.deepStrictEqual((await (await fetch(base + '/api/me?token=' + tokens[0])).json()).isUnlucky, false);
  }
  console.log('各回のリーチ/BINGO人数', progress.join(' '));
  assert.strictEqual(last.phase, 'finished');
  const drawn = new Set(last.drawn);
  let bingo = 0, none = [];
  for (const [i, t] of tokens.entries()) {
    const me = await get('/api/me?token=' + t);
    core.analyze(me.card, drawn).bingo ? bingo++ : none.push(me.name);
  }
  console.log(`全${tokens.length}人中 BINGO ${bingo}人 / BINGOでない人: ${none.join(',')} / 公表される名前: ${last.unluckyNames}`);
  assert.deepStrictEqual(none.sort(), unlucky.map((u) => u.name).sort());
  console.log('E2E OK');
})().catch((e) => { console.error(e); process.exit(1); });
