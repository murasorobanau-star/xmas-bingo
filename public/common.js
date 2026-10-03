'use strict';
const $ = (s, r = document) => r.querySelector(s);

async function api(path, { method = 'GET', body, admin } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (admin) headers['x-admin'] = admin;
  const res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || res.statusText), { status: res.status });
  return data;
}

// サーバーイベント (切れても自動再接続。再接続時は snap が届く)
function connect(handlers) {
  const es = new EventSource('/events');
  for (const [name, fn] of Object.entries(handlers)) es.addEventListener(name, (e) => fn(JSON.parse(e.data)));
  return es;
}

// ---------- 紙吹雪・花火・雪 ----------
const FX = (() => {
  const cv = document.createElement('canvas');
  cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9999';
  document.body.appendChild(cv);
  const ctx = cv.getContext('2d');
  let W = 0, H = 0, dpr = 1, parts = [], flakes = [], snowOn = false, running = false, showTimer = null;
  let COLORS = ['#ff3b3b', '#ffd54a', '#3ddc84', '#4fc3ff', '#ff7ad9', '#ffffff', '#ff9a3c'];
  const PALETTES = { party: COLORS, gold: ['#ffd54a', '#fff3b0', '#ffb300', '#ffffff', '#e6a700'] };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = cv.width = innerWidth * dpr;
    H = cv.height = innerHeight * dpr;
  }
  addEventListener('resize', resize);
  resize();

  function confetti(n = 120) {
    for (let i = 0; i < n; i++) {
      parts.push({ t: 'c', x: rnd(0, innerWidth) * dpr, y: rnd(-60, -5) * dpr, vx: rnd(-3, 3) * dpr, vy: rnd(2, 6) * dpr,
        w: rnd(6, 12) * dpr, h: rnd(10, 18) * dpr, a: rnd(0, 6.28), va: rnd(-0.3, 0.3), color: pick(COLORS), life: 0, max: rnd(160, 300) });
    }
    start();
  }
  // 画面下の左右から打ち上げる紙吹雪
  function cannons(n = 90) {
    for (const side of [0, 1]) {
      for (let i = 0; i < n; i++) {
        const dir = side ? -1 : 1;
        parts.push({ t: 'c', x: (side ? innerWidth : 0) * dpr, y: innerHeight * dpr, vx: dir * rnd(3, 16) * dpr, vy: -rnd(10, 30) * dpr,
          w: rnd(6, 12) * dpr, h: rnd(10, 18) * dpr, a: rnd(0, 6.28), va: rnd(-0.3, 0.3), color: pick(COLORS), life: 0, max: rnd(140, 260) });
      }
    }
    start();
  }
  function firework(x = rnd(0.12, 0.88) * innerWidth, y = rnd(0.1, 0.5) * innerHeight) {
    const color = pick(COLORS);
    for (let i = 0; i < 70; i++) {
      const a = (i / 70) * 6.28, s = rnd(2, 9) * dpr;
      parts.push({ t: 's', x: x * dpr, y: y * dpr, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: rnd(1.5, 3.5) * dpr,
        color: Math.random() < 0.3 ? '#fff' : color, life: 0, max: rnd(45, 80) });
    }
    start();
  }
  function fireworkShow(ms = 6000, every = 300) {
    clearInterval(showTimer);
    firework();
    showTimer = setInterval(firework, every);
    if (ms) setTimeout(() => clearInterval(showTimer), ms);
  }
  function snow(on, count = 60) {
    snowOn = on;
    if (on && !flakes.length) flakes = Array.from({ length: count }, () => ({ x: Math.random(), y: Math.random(), r: rnd(1.2, 3.6), s: rnd(0.3, 1), p: rnd(0, 6.28) }));
    if (on) start();
  }

  function frame() {
    ctx.clearRect(0, 0, W, H);
    if (snowOn) {
      ctx.fillStyle = 'rgba(255,255,255,.8)';
      for (const f of flakes) {
        f.y += f.s * 0.0016 + 0.0004; f.p += 0.02; f.x += Math.sin(f.p) * 0.0006;
        if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
        ctx.beginPath(); ctx.arc(f.x * W, f.y * H, f.r * dpr, 0, 6.28); ctx.fill();
      }
    }
    parts = parts.filter((p) => p.life++ < p.max && p.y < H + 60 * dpr);
    for (const p of parts) {
      p.x += p.vx; p.y += p.vy;
      if (p.t === 'c') {
        p.vy += 0.28 * dpr; p.vx *= 0.985; p.a += p.va;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a);
        ctx.fillStyle = p.color; ctx.globalAlpha = Math.min(1, (p.max - p.life) / 30);
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.a * 2)));
        ctx.restore();
      } else {
        p.vy += 0.12 * dpr; p.vx *= 0.97; p.vy *= 0.97;
        ctx.globalAlpha = Math.max(0, 1 - p.life / p.max); ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.28); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    if (parts.length || snowOn) requestAnimationFrame(frame); else running = false;
  }
  function start() { if (!running) { running = true; requestAnimationFrame(frame); } }
  const palette = (name) => { COLORS = PALETTES[name] || PALETTES.party; };
  return { confetti, cannons, firework, fireworkShow, snow, palette };
})();

// ---------- 効果音 (WebAudio で合成。音声ファイル不要) ----------
const Sfx = (() => {
  let ac = null;
  function unlock() {
    if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === 'suspended') ac.resume();
  }
  function tone(freq, at, dur, type = 'sine', vol = 0.18) {
    if (!ac) return;
    const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur + 0.05);
  }
  return {
    unlock,
    tick() { tone(700 + Math.random() * 500, 0, 0.05, 'square', 0.04); },
    reveal() { [523, 659, 784].forEach((f, i) => tone(f, i * 0.07, 0.35, 'triangle', 0.2)); },
    reach() { for (let i = 0; i < 6; i++) tone(i % 2 ? 640 : 880, i * 0.22, 0.2, 'sawtooth', 0.12); },
    bingo() {
      [523, 659, 784, 1046, 784, 1046, 1318, 1568].forEach((f, i) => tone(f, i * 0.13, 0.4, 'triangle', 0.22));
      [523, 659, 784, 1046].forEach((f) => tone(f, 1.1, 1.6, 'sawtooth', 0.08));
    },
    // 重低音の「ドーン」
    boom() {
      if (!ac) return;
      const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(32, t + 1.1);
      g.gain.setValueAtTime(0.6, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 1.5);
      tone(70, 0, 0.5, 'sawtooth', 0.12);
    },
    // だんだん速くなるドラムロール (ms ミリ秒)
    drum(ms = 3500) {
      let t = 0, gap = 0.16;
      while (t < ms / 1000) { tone(170 + Math.random() * 40, t, 0.07, 'triangle', 0.16); tone(90, t, 0.05, 'square', 0.05); t += gap; gap = Math.max(0.035, gap * 0.94); }
    },
    // 勝者発表のファンファーレ
    fanfare() {
      [[392, 0], [523, 0.16], [659, 0.32], [784, 0.48], [784, 0.75], [1046, 0.9]].forEach(([f, at]) => { tone(f, at, 0.5, 'sawtooth', 0.13); tone(f * 2, at, 0.5, 'triangle', 0.12); });
      [523, 659, 784, 1046, 1318].forEach((f) => tone(f, 1.05, 2.4, 'triangle', 0.14));
    },
  };
})();
