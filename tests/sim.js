'use strict';
const assert = require('assert');
const g = require('../lib/game.js');
const core = require('../public/bingo-core.js');

for (const [at, spread] of [[12, 3], [12, 3], [12, 3], [12, 0], [12, 5], [15, 4], [8, 2]]) {
  const seq = g.planSeq(at, spread);
  assert.strictEqual(new Set(seq).size, 75);
  const an = (card, k) => core.analyze(card, new Set(seq.slice(0, k)));
  const times = Array.from({ length: 299 }, (_, i) => (i === 0 ? at : g.pickBingoTime(at - spread, at)));
  const cards = times.map((t) => g.winCard(seq, t));
  const bad = g.unluckyCard(seq, at);
  cards.forEach((c, i) => {
    assert(!an(c, times[i] - 1).bingo && an(c, times[i]).bingo, 'bingo timing');
    assert(an(c, at).bingo);
  });
  for (let k = 1; k <= at + 10; k++) assert(!an(bad, k).bingo, 'unlucky got bingo');
  const perDraw = [];
  for (let k = 1; k <= at; k++) {
    const reach = cards.filter((c) => an(c, k).reach).length;
    const bingo = cards.filter((c) => an(c, k).bingo).length;
    perDraw.push(`${k}:R${reach}/B${bingo}`);
  }
  console.log(`at=${at} spread=${spread} ${perDraw.join(' ')}`);
}
console.log('OK');
