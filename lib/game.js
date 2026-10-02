'use strict';
const crypto = require('crypto');
const { FREE, LINES } = require('../public/bingo-core.js');

const RANGES = [[1, 15], [16, 30], [31, 45], [46, 60], [61, 75]];
// 縦ラインは1列に5個必要で不自然になるので、横5本+斜め2本だけ使う
const PLAY_LINES = [...LINES.slice(0, 5), ...LINES.slice(10)];

const randInt = (n) => crypto.randomInt(n);
const pick = (a) => a[randInt(a.length)];
const colOf = (n) => Math.min(4, Math.floor((n - 1) / 15));
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// pos[n] = n が何回目に出るか (1始まり)
function posOf(seq) {
  const pos = new Array(76).fill(Infinity);
  seq.forEach((n, i) => (pos[n] = i + 1));
  return pos;
}

// このカードが何回目の抽選でBINGOになるか
function bingoAt(card, pos) {
  let best = Infinity;
  for (const line of LINES) {
    let worst = 0;
    for (const i of line) if (i !== FREE) worst = Math.max(worst, pos[card[i]]);
    best = Math.min(best, worst);
  }
  return best;
}

// fixed (マス→数字) を満たしつつ、残りは各列の範囲からランダムに埋める
function buildCard(fixed) {
  const card = new Array(25).fill(0);
  RANGES.forEach(([lo, hi], c) => {
    const used = new Set();
    for (let r = 0; r < 5; r++) if (fixed.has(r * 5 + c)) used.add(fixed.get(r * 5 + c));
    const avail = shuffle(Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).filter((n) => !used.has(n)));
    for (let r = 0; r < 5; r++) {
      const i = r * 5 + c;
      card[i] = fixed.has(i) ? fixed.get(i) : avail.pop();
    }
  });
  card[FREE] = 0;
  return card;
}

// 抽選順を作る。最初の atDraw 個 (D) の最後の数字 = 全員が待つ数字。
// 各列に最低1個は含めるので、どの横ライン・斜めラインも D だけで作れる。
// 最後の数字は N 列以外にして、全ラインがそのマスを必ず通るようにする。
function planSeq(atDraw) {
  const lastCol = pick([0, 1, 3, 4]);
  const counts = [1, 1, 1, 1, 1];
  for (let k = 0; k < atDraw - 5; ) {
    const c = randInt(5);
    if (counts[c] < 15) (counts[c]++, k++);
  }
  const D = [];
  RANGES.forEach(([lo, hi], c) => {
    const nums = shuffle(Array.from({ length: hi - lo + 1 }, (_, i) => lo + i)).slice(0, counts[c]);
    D.push(...nums);
  });
  const last = pick(D.filter((n) => colOf(n) === lastCol));
  const head = shuffle(D.filter((n) => n !== last));
  const inD = new Set(D);
  const tail = shuffle(Array.from({ length: 75 }, (_, i) => i + 1).filter((n) => !inD.has(n)));
  return [...head, last, ...tail];
}

const dByCol = (seq, atDraw, exclude) => {
  const by = [[], [], [], [], []];
  for (const n of seq.slice(0, atDraw)) if (n !== exclude) by[colOf(n)].push(n);
  return by;
};

// atDraw 回目ちょうどでBINGOになるカード (その回の数字が必ずラインに入る)
function winCard(seq, atDraw) {
  const pos = posOf(seq);
  const last = seq[atDraw - 1];
  const by = dByCol(seq, atDraw, last);
  for (;;) {
    const fixed = new Map();
    for (const i of pick(PLAY_LINES)) {
      if (i === FREE) continue;
      const c = i % 5;
      fixed.set(i, c === colOf(last) ? last : pick(by[c]));
    }
    const card = buildCard(fixed);
    if (bingoAt(card, pos) === atDraw) return card;
  }
}

// BINGOにならない1人用: atDraw-1 回目時点では他の人と同じ「リーチ」に見えるが、
// 待ち数字は最後(75回目)まで出ない。ゲームは全員BINGOで終わるので、少なくとも
// atDraw+10 回目まではBINGOにならないことだけ保証する
function unluckyCard(seq, atDraw) {
  const pos = posOf(seq);
  const X = seq[74];
  const by = dByCol(seq, atDraw, seq[atDraw - 1]);
  for (;;) {
    const fixed = new Map();
    let ok = true;
    for (const i of pick(PLAY_LINES)) {
      if (i === FREE) continue;
      const c = i % 5;
      if (c === colOf(X)) fixed.set(i, X);
      else fixed.set(i, pick(by[c]));
    }
    if (!ok) continue;
    const card = buildCard(fixed);
    if (bingoAt(card, pos) > atDraw + 10) return card;
  }
}

module.exports = { posOf, bingoAt, planSeq, winCard, unluckyCard, randInt };
