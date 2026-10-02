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

// 抽選順を作る。最初の (atDraw - spread) 個は各列(B/I/N/G/O)を最低1個ずつ含める。
// これで、その後のどの回でも「その回の数字で揃うライン」を各自のカードに作れる。
function planSeq(atDraw, spread) {
  const m = atDraw - spread;
  const counts = [1, 1, 1, 1, 1];
  for (let k = 0; k < m - 5; ) {
    const c = randInt(5);
    if (counts[c] < 15) (counts[c]++, k++);
  }
  const head = [];
  RANGES.forEach(([lo, hi], c) => {
    head.push(...shuffle(Array.from({ length: hi - lo + 1 }, (_, i) => lo + i)).slice(0, counts[c]));
  });
  shuffle(head);
  const inHead = new Set(head);
  const tail = shuffle(Array.from({ length: 75 }, (_, i) => i + 1).filter((n) => !inHead.has(n)));
  return [...head, ...tail];
}

// 各自のBINGOの回: lo〜atDraw のあいだでランダム (遅い回ほど出やすい)
function pickBingoTime(lo, atDraw) {
  const weights = [];
  let total = 0;
  for (let t = lo; t <= atDraw; t++) total += (weights[t - lo] = t - lo + 1);
  let r = randInt(total);
  for (let t = lo; t <= atDraw; t++) if ((r -= weights[t - lo]) < 0) return t;
  return atDraw;
}

const poolsBefore = (seq, t) => {
  const by = [[], [], [], [], []];
  for (const n of seq.slice(0, t - 1)) by[colOf(n)].push(n);
  return by;
};

// ちょうど t 回目でBINGOになるカード (t 回目の数字が必ずラインに入る)
function winCard(seq, t) {
  const pos = posOf(seq);
  const last = seq[t - 1];
  const by = poolsBefore(seq, t);
  for (let tries = 0; tries < 5000; tries++) {
    const fixed = new Map();
    let ok = true;
    for (const i of pick(PLAY_LINES)) {
      if (i === FREE) continue;
      const c = i % 5;
      if (c === colOf(last)) fixed.set(i, last);
      else if (by[c].length) fixed.set(i, pick(by[c]));
      else ok = false;
    }
    // 中央(FREE)が last の列にあるラインは last を使えないので除外
    if (!ok || ![...fixed.values()].includes(last)) continue;
    const card = buildCard(fixed);
    if (bingoAt(card, pos) === t) return card;
  }
  throw new Error('winCard: could not build card for t=' + t);
}

// BINGOにならない1人用: 他の人と同じようにリーチまでは来るが、待ち数字は最後(75回目)に出る。
// ゲームは全員BINGOで終わるので、atDraw+10 回目まではBINGOにならないことだけ保証する
function unluckyCard(seq, atDraw) {
  const pos = posOf(seq);
  const X = seq[74];
  const by = poolsBefore(seq, atDraw);
  for (;;) {
    const fixed = new Map();
    let ok = true;
    for (const i of pick(PLAY_LINES)) {
      if (i === FREE) continue;
      const c = i % 5;
      if (c === colOf(X)) fixed.set(i, X);
      else if (by[c].length) fixed.set(i, pick(by[c]));
      else ok = false;
    }
    if (!ok || ![...fixed.values()].includes(X)) continue;
    const card = buildCard(fixed);
    if (bingoAt(card, pos) > atDraw + 10) return card;
  }
}

module.exports = { shuffle, posOf, bingoAt, planSeq, pickBingoTime, winCard, unluckyCard, randInt };
