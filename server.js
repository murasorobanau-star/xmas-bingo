'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const core = require('./public/bingo-core.js');
const game = require('./lib/game.js');

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'xmas';
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data', 'state.json');
const T = process.env.FAST ? 0.03 : 1; // テスト用: 待ち時間を短縮
const DRAW_MS = 3200 * T; // 「抽選中…」の演出時間
const MAX_PLAYERS = 1000;

if (!process.env.ADMIN_PASSWORD) {
  console.warn('⚠ ADMIN_PASSWORD が未設定です。初期値 "xmas" で動いています。本番では必ず設定してください。');
}

// ---------- 状態 ----------
let S = {
  phase: 'lobby', // lobby → playing → finished
  participants: {}, // id -> {id, token, name, card|null, joinedAt}
  seq: [], // 抽選順(秘密)。クライアントには絶対に送らない
  drawn: [],
  unluckyIds: [],
  bingoAt: 12,
  unluckyNames: [],
  reveal: 0, // 終了後の発表: 0=まだ / 1=「BINGOになっていない人が勝者」 / 2=勝者の名前
};
let pos = null; // seq から作る「n が何回目か」
let drawing = false;
let busyUntil = 0;
let reachSet = new Set();
let bingoSet = new Set();
let revealBusyUntil = 0;
const clients = new Set();

function load() {
  try {
    const saved = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    S = { ...S, ...saved };
    if (S.seq.length) pos = game.posOf(S.seq);
    reachSet = new Set(reachIds());
    bingoSet = new Set(bingoPlayers().map((p) => p.id));
    console.log(`状態を復元しました (参加者 ${Object.keys(S.participants).length} 人, phase=${S.phase})`);
  } catch {}
}
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
      fs.writeFileSync(DATA_FILE, JSON.stringify(S));
    } catch (e) {
      console.error('保存に失敗:', e.message);
    }
  }, 300);
}

// ---------- 集計 ----------
function analyses() {
  const drawnSet = new Set(S.drawn);
  const out = [];
  for (const p of Object.values(S.participants)) {
    if (p.card) out.push([p, core.analyze(p.card, drawnSet)]);
  }
  return out;
}
const reachIds = () => analyses().filter(([, a]) => a.reach).map(([p]) => p.id);
const bingoPlayers = () => analyses().filter(([, a]) => a.bingo).map(([p]) => p);

function snap() {
  return {
    phase: S.phase,
    drawn: S.drawn,
    drawing,
    count: Object.keys(S.participants).length,
    // リーチ・BINGOの人数は参加者には送らない。勝者の名前も、発表の2段階目まで送らない
    reveal: S.reveal,
    winnerNames: S.reveal >= 2 ? S.unluckyNames : [],
  };
}

// ---------- SSE ----------
function broadcast(event, data) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) res.write(msg);
}
let snapTimer = null;
function scheduleSnap() {
  if (snapTimer) return;
  snapTimer = setTimeout(() => {
    snapTimer = null;
    broadcast('snap', snap());
  }, 600);
}
setInterval(() => {
  for (const res of clients) res.write(': ping\n\n');
}, 15000);

// ---------- ゲーム操作 ----------
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// 途中参加の人も、他の人と同じく bingoAt 回目ちょうどでBINGOになるカード
function newPlayerCard() {
  return game.winCard(S.seq, S.bingoAt);
}

function startGame(bingoAt, unluckyCount) {
  if (S.phase !== 'lobby') throw new HttpError(409, 'すでに開始しています');
  const ids = Object.keys(S.participants);
  if (!ids.length) throw new HttpError(400, '参加者がいません');
  bingoAt = Math.min(30, Math.max(8, Math.round(Number(bingoAt) || 12)));
  // BINGOになる人が最低1人は必要
  unluckyCount = Math.min(ids.length - 1, Math.max(0, Math.round(Number(unluckyCount ?? 1))));

  // BINGOにならない人は、ここでランダムに決める
  const unlucky = new Set(game.shuffle(ids.slice()).slice(0, unluckyCount));
  S.seq = game.planSeq(bingoAt);
  pos = game.posOf(S.seq);
  S.unluckyIds = [...unlucky];
  S.unluckyNames = S.unluckyIds.map((id) => S.participants[id].name);
  S.reveal = 0;
  S.bingoAt = bingoAt;
  S.drawn = [];
  S.phase = 'playing';
  // BINGOになる人は全員、bingoAt 回目ちょうどで揃う (それより前には誰もBINGOにならない)
  for (const p of Object.values(S.participants)) {
    p.card = unlucky.has(p.id) ? game.unluckyCard(S.seq, bingoAt) : game.winCard(S.seq, bingoAt);
  }
  reachSet = new Set();
  bingoSet = new Set();
  busyUntil = 0;
  save();
  broadcast('snap', snap());
}

function draw() {
  if (S.phase !== 'playing') throw new HttpError(409, 'ゲーム中ではありません');
  if (drawing || Date.now() < busyUntil) throw new HttpError(409, '少し待ってください');
  drawing = true;
  busyUntil = Date.now() + DRAW_MS + 1500 * T;
  broadcast('drawing', {});
  setTimeout(() => {
    const n = S.seq[S.drawn.length];
    S.drawn.push(n);
    drawing = false;

    reachSet = new Set(reachIds());
    bingoSet = new Set(bingoPlayers().map((p) => p.id));
    const final = S.drawn.length >= S.bingoAt;
    const payload = { n, order: S.drawn.length, final };
    if (final) {
      S.phase = 'finished';
      busyUntil = Infinity;
      revealBusyUntil = Date.now() + 8000 * T; // BINGOの演出が落ち着くまで発表ボタンを待たせる
    } else {
      busyUntil = Date.now() + 2500 * T;
    }
    save();
    broadcast('draw', payload);
    if (final) broadcast('snap', snap());
  }, DRAW_MS);
}

// 終了後の発表を1段階進める (管理者がボタンを押すたびに呼ばれる)
function reveal() {
  if (S.phase !== 'finished') throw new HttpError(409, 'ゲームが終わってから発表できます');
  if (S.reveal >= 2) throw new HttpError(409, 'すでに発表済みです');
  if (Date.now() < revealBusyUntil) throw new HttpError(409, '少し待ってください');
  S.reveal++;
  revealBusyUntil = Date.now() + 7000 * T;
  save();
  broadcast('reveal', { stage: S.reveal, winnerNames: S.reveal >= 2 ? S.unluckyNames : [] });
}

function reset(hard) {
  S.phase = 'lobby';
  S.seq = [];
  S.drawn = [];
  S.unluckyIds = [];
  S.unluckyNames = [];
  S.reveal = 0;
  pos = null;
  reachSet = new Set();
  bingoSet = new Set();
  busyUntil = 0;
  if (hard) S.participants = {};
  else for (const p of Object.values(S.participants)) p.card = null;
  save();
  broadcast(hard ? 'hardreset' : 'snap', hard ? {} : snap());
  if (hard) broadcast('snap', snap());
}

// ---------- HTTP ----------
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};
const PAGES = { '/': 'index.html', '/screen': 'screen.html', '/admin': 'admin.html' };
const PUBLIC = path.join(__dirname, 'public');

function sendJson(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
      if (raw.length > 10000) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new HttpError(400, 'bad json'));
      }
    });
  });
}
// 管理画面はパスワードなしで開ける（運営の希望）。もう一度パスワードを必要にするときは、環境変数 ADMIN_LOCK=1 を設定する
const ADMIN_OPEN = process.env.ADMIN_LOCK !== '1';
function isAdmin(req) {
  if (ADMIN_OPEN) return true;
  const h = (s) => crypto.createHash('sha256').update(String(s)).digest();
  return crypto.timingSafeEqual(h(req.headers['x-admin'] || ''), h(ADMIN_PASSWORD));
}
const findByToken = (t) => Object.values(S.participants).find((p) => p.token === t);

function serveStatic(req, res, pathname) {
  const rel = PAGES[pathname] || pathname.replace(/^\/+/, '');
  const file = path.join(PUBLIC, rel);
  if (!file.startsWith(PUBLIC + path.sep)) {
    res.writeHead(403).end();
    return;
  }
  fs.readFile(file, (err, buf) => {
    if (err) {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
      return;
    }
    res.writeHead(200, {
      'content-type': MIME[path.extname(file)] || 'application/octet-stream',
      'cache-control': 'no-cache',
    });
    res.end(buf);
  });
}

async function handleApi(req, res, url) {
  const route = `${req.method} ${url.pathname}`;

  if (route === 'POST /api/join') {
    const body = await readBody(req);
    const name = String(body.name || '').trim().slice(0, 24);
    if (!name) throw new HttpError(400, 'Please enter your name');
    if (Object.keys(S.participants).length >= MAX_PLAYERS) throw new HttpError(503, 'Sorry, the game is full');
    const p = {
      id: crypto.randomBytes(5).toString('hex'),
      token: crypto.randomBytes(16).toString('hex'),
      name,
      card: null,
      joinedAt: Date.now(),
    };
    if (S.phase !== 'lobby') p.card = newPlayerCard(); // 途中参加
    S.participants[p.id] = p;
    save();
    scheduleSnap();
    return sendJson(res, 200, { token: p.token });
  }

  if (route === 'GET /api/me') {
    const p = findByToken(url.searchParams.get('token'));
    if (!p) throw new HttpError(404, 'not found');
    return sendJson(res, 200, { name: p.name, card: p.card, isWinner: S.reveal >= 2 && S.unluckyIds.includes(p.id) });
  }

  if (url.pathname.startsWith('/api/admin/')) {
    if (!isAdmin(req)) throw new HttpError(401, 'パスワードが違います');

    if (route === 'GET /api/admin/state') {
      const list = Object.values(S.participants)
        .sort((a, b) => a.joinedAt - b.joinedAt)
        .map((p) => ({ id: p.id, name: p.name }));
      return sendJson(res, 200, {
        ...snap(),
        participants: S.phase === 'lobby' ? list : undefined,
        unlucky: S.unluckyIds.map((id) => ({ id, name: S.participants[id]?.name })),
        bingoAt: S.bingoAt,
        reach: reachSet.size,
        bingo: bingoSet.size,
        busyMs: busyUntil === Infinity ? -1 : Math.max(0, busyUntil - Date.now()),
        revealBusyMs: Math.max(0, revealBusyUntil - Date.now()),
      });
    }
    const body = req.method === 'POST' ? await readBody(req) : {};
    if (route === 'POST /api/admin/start') {
      startGame(body.bingoAt, body.unluckyCount);
      return sendJson(res, 200, { ok: true });
    }
    if (route === 'POST /api/admin/draw') {
      draw();
      return sendJson(res, 200, { ok: true });
    }
    if (route === 'POST /api/admin/reveal') {
      reveal();
      return sendJson(res, 200, { ok: true });
    }
    if (route === 'POST /api/admin/reset') {
      reset(!!body.hard);
      return sendJson(res, 200, { ok: true });
    }
    if (route === 'POST /api/admin/kick') {
      if (S.phase !== 'lobby') throw new HttpError(409, '開始前のみ削除できます');
      delete S.participants[body.id];
      save();
      scheduleSnap();
      return sendJson(res, 200, { ok: true });
    }
  }
  throw new HttpError(404, 'not found');
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (req.method === 'GET' && url.pathname === '/events') {
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
      });
      res.write(`retry: 2000\nevent: snap\ndata: ${JSON.stringify(snap())}\n\n`);
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    serveStatic(req, res, url.pathname);
  } catch (e) {
    if (!(e instanceof HttpError)) console.error(e);
    if (!res.headersSent) sendJson(res, e.status || 500, { error: e.status ? e.message : 'server error' });
  }
});

load();
drawing = false;
server.listen(PORT, () => console.log(`Bingo server: http://localhost:${PORT}  (screen: /screen, admin: /admin)`));
