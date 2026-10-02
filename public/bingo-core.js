// サーバーとブラウザで共有するビンゴの基本ロジック
(function (root) {
  const FREE = 12; // 中央マス (行2, 列2)
  const LINES = [];
  for (let r = 0; r < 5; r++) LINES.push([0, 1, 2, 3, 4].map((c) => r * 5 + c));
  for (let c = 0; c < 5; c++) LINES.push([0, 1, 2, 3, 4].map((r) => r * 5 + c));
  LINES.push([0, 6, 12, 18, 24], [4, 8, 12, 16, 20]);

  function letterOf(n) {
    return 'BINGO'[Math.min(4, Math.floor((n - 1) / 15))];
  }

  // card: 25個の配列 (中央は0 = FREE) / drawn: 出た数字の Set
  function analyze(card, drawn) {
    const hit = (i) => i === FREE || drawn.has(card[i]);
    const need = new Set();
    let bingo = false;
    for (const line of LINES) {
      const miss = line.filter((i) => !hit(i));
      if (miss.length === 0) bingo = true;
      else if (miss.length === 1) need.add(miss[0]);
    }
    return { bingo, reach: !bingo && need.size > 0, needCells: [...need] };
  }

  const api = { FREE, LINES, letterOf, analyze };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BingoCore = api;
})(typeof self !== 'undefined' ? self : this);
