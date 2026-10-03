'use strict';
// カード生成ロジックのテスト。抽選順をたくさん作り、毎回すべての条件を満たすか確かめる
const assert = require('assert');
const g = require('../lib/game.js');
const core = require('../public/bingo-core.js');

const t0 = Date.now();
let games = 0;
for (const at of [8, 10, 12, 12, 15, 20, 30]) {
  for (let rep = 0; rep < 60; rep++) {
    const seq = g.planSeq(at);
    assert.strictEqual(new Set(seq).size, 75);
    const an = (card, k) => core.analyze(card, new Set(seq.slice(0, k)));
    const cards = Array.from({ length: 30 }, () => g.winCard(seq, at));
    const bad = Array.from({ length: 3 }, () => g.unluckyCard(seq, at));
    for (const c of cards) {
      assert(!an(c, at - 1).bingo, `${at - 1}回目までにBINGOが出た`);
      assert(an(c, at).bingo, `${at}回目でBINGOにならない`);
    }
    for (const c of bad) {
      for (let k = 1; k <= at + 10; k++) assert(!an(c, k).bingo, 'BINGOにならない人がBINGOになった');
      assert(an(c, at - 1).reach, 'BINGOにならない人が直前にリーチになっていない');
    }
    games++;
  }
}
// 300人1ゲーム分のリーチの増え方
const at = 12, seq = g.planSeq(at);
const cards = Array.from({ length: 299 }, () => g.winCard(seq, at));
const line = [];
for (let k = 1; k <= at; k++) {
  const a = cards.map((c) => core.analyze(c, new Set(seq.slice(0, k))));
  line.push(`${k}:R${a.filter((x) => x.reach).length}/B${a.filter((x) => x.bingo).length}`);
}
console.log('300人の推移', line.join(' '));
console.log(`OK (${games}ゲーム分の抽選順で確認, ${Date.now() - t0}ms)`);
