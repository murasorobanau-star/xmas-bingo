'use strict';
// 起動中のサーバーに対して、300人で通しテストする (FAST=1 PORT=3999 ADMIN_PASSWORD=t node server.js)
const assert = require('assert');
const core = require('../public/bingo-core.js');
const base = 'http://localhost:' + (process.env.PORT || 3999);
const H = { 'content-type': 'application/json', 'x-admin': process.env.ADMIN_PASSWORD || 't' };
const post = (p, b) => fetch(base + p, { method: 'POST', headers: H, body: JSON.stringify(b || {}) }).then((r) => r.json());
const get = (p) => fetch(base + p, { headers: H }).then((r) => r.json());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn) => { for (;;) { const r = await fn(); if (!r.error) return r; await sleep(50); } };

// 参加者に配信される内容 (SSE の最初の snap)
async function publicSnap() {
  const ac = new AbortController();
  const res = await fetch(base + '/events', { signal: ac.signal });
  const { value } = await res.body.getReader().read();
  ac.abort();
  return JSON.parse(new TextDecoder().decode(value).split('data: ')[1].split('\n')[0]);
}
const noLeak = async (tokens, when) => {
  const s = await publicSnap();
  assert.deepStrictEqual(s.winnerNames, [], `${when}: 勝者の名前が配信されている`);
  assert(!('reach' in s) && !('bingo' in s) && !('unluckyNames' in s), `${when}: 人数が配信されている`);
  for (const t of tokens.slice(0, 40)) assert.strictEqual((await get('/api/me?token=' + t)).isWinner, false, `${when}: isWinner が漏れている`);
};

(async () => {
  await post('/api/admin/reset', { hard: true });
  const tokens = [];
  for (let i = 0; i < 300; i++) tokens.push((await post('/api/join', { name: 'P' + i })).token);
  assert.strictEqual((await get('/api/me?token=' + tokens[0])).card, null, 'カードは開始前に見えない');

  await post('/api/admin/start', { bingoAt: 12, unluckyCount: 5 });
  const unlucky = (await get('/api/admin/state')).unlucky; // ランダムに決まる
  assert.strictEqual(unlucky.length, 5);
  tokens.push((await post('/api/join', { name: 'late' })).token); // 途中参加 → BINGOになる側
  assert((await post('/api/admin/reveal')).error, '終了前は発表できない');

  let last;
  const progress = [];
  for (let k = 1; k <= 12; k++) {
    await until(() => post('/api/admin/draw'));
    await sleep(150);
    last = await get('/api/admin/state');
    assert.strictEqual(last.drawn.length, k);
    progress.push(`${k}:R${last.reach}/B${last.bingo}`);
    if (k < 12) {
      assert.strictEqual(last.bingo, 0, `${k}回目でBINGOが出た`);
      assert.strictEqual(last.phase, 'playing');
    }
  }
  console.log('各回のリーチ/BINGO人数(管理者だけが見える)', progress.join(' '));
  assert.strictEqual(last.phase, 'finished');
  assert((await post('/api/admin/draw')).error, '終了後は抽選できない');

  const drawn = new Set(last.drawn);
  const none = [];
  for (const t of tokens) {
    const me = await get('/api/me?token=' + t);
    if (!core.analyze(me.card, drawn).bingo) none.push(me.name);
  }
  const names = unlucky.map((u) => u.name).sort();
  assert.deepStrictEqual(none.sort(), names);

  // 発表: 2段階目まで、勝者の情報は参加者に届かない
  await noLeak(tokens, '終了直後');
  await until(() => post('/api/admin/reveal'));
  assert.strictEqual((await publicSnap()).reveal, 1);
  await noLeak(tokens, '発表1のあと');
  await until(() => post('/api/admin/reveal'));
  const s = await publicSnap();
  assert.strictEqual(s.reveal, 2);
  assert.deepStrictEqual(s.winnerNames.slice().sort(), names);
  const winners = [];
  for (const t of tokens) { const me = await get('/api/me?token=' + t); if (me.isWinner) winners.push(me.name); }
  assert.deepStrictEqual(winners.sort(), names);
  assert((await post('/api/admin/reveal')).error, '発表は2回まで');

  console.log(`全${tokens.length}人中 BINGO ${tokens.length - none.length}人 / 勝者(BINGOにならなかった人): ${s.winnerNames.join(',')}`);
  console.log('E2E OK');
})().catch((e) => { console.error(e); process.exit(1); });
