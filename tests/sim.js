'use strict';
const assert = require('assert');
const g = require('../lib/game.js');
const core = require('../public/bingo-core.js');

for (const at of [8, 12, 12, 12, 12, 15, 25]) {
  const seq = g.planSeq(at);
  assert.strictEqual(new Set(seq).size, 75);
  const analyzeAt = (card, k) => core.analyze(card, new Set(seq.slice(0, k)));
  const cards = Array.from({ length: 299 }, () => g.winCard(seq, at));
  const bad = g.unluckyCard(seq, at);
  let reach11 = 0, reachEarly = 0;
  for (const c of cards) {
    assert(!analyzeAt(c, at - 1).bingo, 'bingo too early');
    assert(analyzeAt(c, at).bingo, 'no bingo at draw');
    if (analyzeAt(c, at - 1).reach) reach11++;
    if (analyzeAt(c, at - 4).reach) reachEarly++;
  }
  for (let k = 1; k <= at + 10; k++) assert(!analyzeAt(bad, k).bingo, 'unlucky got bingo');
  assert(analyzeAt(bad, at - 1).reach, 'unlucky not reach');
  const distinct = new Set(cards.map((c) => c.join())).size;
  console.log(`at=${at}: 299人が${at}回目でBINGO / 直前リーチ ${reach11}人 / ${at - 4}回目でリーチ ${reachEarly}人 / 別カード ${distinct}種 / 1人はBINGOなし(リーチは${at - 1}回目から)`);
}
console.log('OK');
