'use strict';
// デモ動画の収録: node tools/demo/record.js  →  demo/xmas-bingo-demo.mp4
// ローカルでアプリを起動し、スクリーン・管理者・参加者2人を並べたページを Chrome で録画する。
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const OUT = path.join(ROOT, 'demo');
const APP_PORT = 3101; // アプリ本体
const PORT = 3100; // 収録用ページ + アプリへの中継
const CDP_PORT = 9333;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const HEADLESS = process.env.HEADED ? [] : ['--headless=new'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) if (f.startsWith('xmas-bingo-demo')) fs.unlinkSync(path.join(OUT, f));
const dataFile = path.join(os.tmpdir(), `bingo-demo-${Date.now()}.json`);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'bingo-chrome-'));
const procs = [];

function cleanup() {
  for (const p of procs) try { p.kill(); } catch {}
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
  try { fs.unlinkSync(dataFile); } catch {}
}
process.on('exit', cleanup);
process.on('SIGINT', () => process.exit(130));
process.on('SIGTERM', () => process.exit(143));

// 1. アプリ本体
procs.push(spawn(process.execPath, ['server.js'], {
  cwd: ROOT,
  env: { ...process.env, PORT: APP_PORT, ADMIN_PASSWORD: 'demo', DATA_FILE: dataFile, FAST: '' },
  stdio: ['ignore', 'inherit', 'inherit'],
}));

// 2. /__demo/* は収録用ファイル、それ以外はアプリへ中継 (SSE もそのまま流す)
const proxy = http.createServer((req, res) => {
  if (req.url.startsWith('/__demo/')) {
    const file = path.join(__dirname, path.basename(req.url.split('?')[0]));
    const type = file.endsWith('.js') ? 'text/javascript' : 'text/html';
    fs.readFile(file, (err, buf) => (err ? res.writeHead(404).end() : res.writeHead(200, { 'content-type': type + '; charset=utf-8' }).end(buf)));
    return;
  }
  const up = http.request({ host: '127.0.0.1', port: APP_PORT, path: req.url, method: req.method, headers: req.headers }, (r) => {
    res.writeHead(r.statusCode, r.headers);
    r.pipe(res);
  });
  up.on('error', () => res.destroy());
  req.pipe(up);
});
proxy.listen(PORT);

// 3. Chrome (DevTools Protocol で操作)
async function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((ok, ng) => { ws.onopen = ok; ws.onerror = ng; });
  let id = 0;
  const pending = new Map();
  const listeners = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      const { ok, ng } = pending.get(m.id);
      pending.delete(m.id);
      m.error ? ng(new Error(m.error.message)) : ok(m.result);
    } else if (m.method) listeners.forEach((fn) => fn(m));
  };
  return {
    send: (method, params = {}) => new Promise((ok, ng) => { pending.set(++id, { ok, ng }); ws.send(JSON.stringify({ id, method, params })); }),
    on: (fn) => listeners.push(fn),
    close: () => ws.close(),
  };
}

(async () => {
  await sleep(800);
  procs.push(spawn(CHROME, [
    ...HEADLESS,
    `--remote-debugging-port=${CDP_PORT}`,
    `--user-data-dir=${profile}`,
    '--window-size=1920,1080',
    '--force-device-scale-factor=1',
    '--autoplay-policy=no-user-gesture-required',
    '--auto-accept-this-tab-capture',
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    'about:blank',
  ], { stdio: 'ignore' }));

  let version;
  for (let i = 0; i < 50 && !version; i++) {
    await sleep(200);
    version = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`).then((r) => r.json()).catch(() => null);
  }
  if (!version) throw new Error('Chrome に接続できません');
  const browser = await cdp(version.webSocketDebuggerUrl);
  await browser.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: OUT, eventsEnabled: true });

  const targets = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`).then((r) => r.json());
  const page = await cdp(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await page.send('Runtime.enable');
  page.on((m) => {
    if (m.method === 'Runtime.consoleAPICalled') console.log('[studio]', m.params.args.map((a) => a.value ?? a.description).join(' '));
    if (m.method === 'Runtime.exceptionThrown') console.log('[studio:error]', m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  });
  // 録画されるのは実際の表示域なので、ウィンドウの大きさを調整して表示域をちょうど 1920x1080 にする
  const { windowId } = await browser.send('Browser.getWindowForTarget', { targetId: targets.find((t) => t.type === 'page').id });
  for (let i = 0; i < 3; i++) {
    const { result } = await page.send('Runtime.evaluate', { expression: 'JSON.stringify([innerWidth, innerHeight, outerWidth, outerHeight])' });
    const [iw, ih, ow, oh] = JSON.parse(result.value);
    if (iw === 1920 && ih === 1080) break;
    await browser.send('Browser.setWindowBounds', { windowId, bounds: { width: 1920 + (ow - iw), height: 1080 + (oh - ih) } });
    await sleep(300);
  }
  await page.send('Page.navigate', { url: `http://localhost:${PORT}/__demo/studio.html${process.env.SHORT ? '?short' : ''}` });
  await sleep(4000);

  // 画面共有 (タブ録画) はユーザー操作が必要なので、録画ボタンを本物のクリックで押す
  for (const type of ['mousePressed', 'mouseReleased']) {
    await page.send('Input.dispatchMouseEvent', { type, x: 960, y: 540, button: 'left', clickCount: 1 });
  }
  console.log('収録開始 (約3分かかります)');

  let done = false;
  browser.on((m) => {
    if (m.method === 'Browser.downloadProgress' && m.params.state === 'completed') done = true;
  });
  const limit = Date.now() + 8 * 60 * 1000;
  while (!done && Date.now() < limit) await sleep(1000);
  const file = fs.readdirSync(OUT).find((f) => f.startsWith('xmas-bingo-demo') && !f.endsWith('.crdownload'));
  if (!file) throw new Error('動画ファイルができませんでした');
  console.log('保存しました:', path.join(OUT, file), `(${(fs.statSync(path.join(OUT, file)).size / 1e6).toFixed(1)} MB)`);
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
