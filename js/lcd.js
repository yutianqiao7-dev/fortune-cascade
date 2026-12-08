// 液晶 (スロット・ルーレット) と LED マーキー
import { makeCanvas } from './textures.js';

export const SYMBOLS = ['seven', 'crown', 'diamond', 'bell', 'cherry', 'ball', 'fever'];
const STRIP = ['seven', 'cherry', 'bell', 'diamond', 'cherry', 'crown', 'bell', 'ball', 'cherry', 'diamond', 'fever', 'bell', 'crown', 'cherry'];

const easeOutBack = x => { const c1 = 1.5, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
const easeOutCubic = x => 1 - Math.pow(1 - x, 3);
const easeOutQuart = x => 1 - Math.pow(1 - x, 4);

function star(g, cx, cy, ro, ri, n = 5, rot = -Math.PI / 2) {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) { const r = i % 2 ? ri : ro, a = rot + i * Math.PI / n; g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
  g.closePath();
}

// ---------- 図柄 (画像が無いときの手描き) ----------
function drawSymbolProc(g, name, x, y, s) {
  g.save(); g.translate(x, y);
  g.lineJoin = 'round';
  const k = s / 200;
  g.scale(k, k);
  if (name === 'seven') {
    g.font = '900 190px "Dela Gothic One", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 22; g.strokeStyle = '#3a0000'; g.strokeText('7', 0, 8);
    const gr = g.createLinearGradient(0, -80, 0, 90); gr.addColorStop(0, '#ff9a9a'); gr.addColorStop(0.4, '#ff1a1a'); gr.addColorStop(1, '#8a0000');
    g.fillStyle = gr; g.fillText('7', 0, 8);
    g.lineWidth = 5; g.strokeStyle = '#ffe9a0'; g.strokeText('7', 0, 8);
  } else if (name === 'crown') {
    const gr = g.createLinearGradient(0, -70, 0, 70); gr.addColorStop(0, '#fff3b0'); gr.addColorStop(0.5, '#ffc21f'); gr.addColorStop(1, '#a86200');
    g.beginPath(); g.moveTo(-80, 55); g.lineTo(-90, -40); g.lineTo(-45, 0); g.lineTo(0, -70); g.lineTo(45, 0); g.lineTo(90, -40); g.lineTo(80, 55); g.closePath();
    g.fillStyle = gr; g.fill(); g.lineWidth = 7; g.strokeStyle = '#5a2c00'; g.stroke();
    g.fillStyle = '#7a3a00'; g.fillRect(-82, 45, 164, 24); g.strokeRect(-82, 45, 164, 24);
    for (const [cx, cy, col] of [[-90, -42, '#ff3f7f'], [0, -72, '#3fd2ff'], [90, -42, '#3fff8a']]) { g.fillStyle = col; g.beginPath(); g.arc(cx, cy, 12, 0, 7); g.fill(); g.stroke(); }
    g.fillStyle = '#ff2d55'; g.beginPath(); g.arc(0, 12, 14, 0, 7); g.fill();
  } else if (name === 'diamond') {
    g.beginPath(); g.moveTo(-85, -30); g.lineTo(-45, -72); g.lineTo(45, -72); g.lineTo(85, -30); g.lineTo(0, 80); g.closePath();
    const gr = g.createLinearGradient(-80, -70, 80, 80); gr.addColorStop(0, '#e6fbff'); gr.addColorStop(0.5, '#3fc8ff'); gr.addColorStop(1, '#0040b0');
    g.fillStyle = gr; g.fill(); g.lineWidth = 7; g.strokeStyle = '#002a6a'; g.stroke();
    g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,0.8)';
    g.beginPath(); g.moveTo(-85, -30); g.lineTo(85, -30); g.moveTo(-45, -72); g.lineTo(-25, -30); g.lineTo(0, 80); g.lineTo(25, -30); g.lineTo(45, -72); g.moveTo(-25, -30); g.lineTo(0, -72); g.lineTo(25, -30); g.stroke();
  } else if (name === 'bell') {
    const gr = g.createLinearGradient(-60, -70, 60, 70); gr.addColorStop(0, '#fff7c0'); gr.addColorStop(0.5, '#ffd21f'); gr.addColorStop(1, '#b07000');
    g.beginPath(); g.moveTo(0, -78); g.bezierCurveTo(55, -78, 60, -20, 62, 20); g.lineTo(82, 52); g.lineTo(-82, 52); g.lineTo(-62, 20); g.bezierCurveTo(-60, -20, -55, -78, 0, -78); g.closePath();
    g.fillStyle = gr; g.fill(); g.lineWidth = 7; g.strokeStyle = '#5a3400'; g.stroke();
    g.fillStyle = '#6a3a00'; g.beginPath(); g.arc(0, 64, 16, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.ellipse(-25, -30, 10, 30, 0.3, 0, 7); g.fill();
  } else if (name === 'cherry') {
    g.strokeStyle = '#2f7a1a'; g.lineWidth = 9; g.beginPath(); g.moveTo(-40, 20); g.quadraticCurveTo(-10, -50, 30, -78); g.moveTo(42, 28); g.quadraticCurveTo(30, -30, 30, -78); g.stroke();
    g.fillStyle = '#3fbf2a'; g.beginPath(); g.ellipse(52, -70, 32, 14, -0.4, 0, 7); g.fill();
    for (const [cx, cy] of [[-42, 38], [42, 44]]) {
      const gr = g.createRadialGradient(cx - 14, cy - 14, 4, cx, cy, 46); gr.addColorStop(0, '#ffb0b0'); gr.addColorStop(0.4, '#ff1a3a'); gr.addColorStop(1, '#6a0010');
      g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, 42, 0, 7); g.fill(); g.lineWidth = 6; g.strokeStyle = '#4a000a'; g.stroke();
    }
  } else if (name === 'ball') {
    const gr = g.createRadialGradient(-25, -30, 8, 0, 0, 85);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.3, '#ff7ad0'); gr.addColorStop(0.7, '#8a3fff'); gr.addColorStop(1, '#2a0a6a');
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 80, 0, 7); g.fill(); g.lineWidth = 7; g.strokeStyle = '#1a0040'; g.stroke();
    g.font = '900 60px "Orbitron", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText('JP', 0, 6);
  } else if (name === 'fever') {
    const gr = g.createLinearGradient(-90, 0, 90, 0);
    ['#ff3f7f', '#ffb13f', '#fff23f', '#3fff8a', '#3fd2ff', '#b03fff'].forEach((c, i) => gr.addColorStop(i / 5, c));
    star(g, 0, 4, 92, 40); g.fillStyle = gr; g.fill(); g.lineWidth = 7; g.strokeStyle = '#3a0050'; g.stroke();
    g.font = '900 34px "Orbitron", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 6; g.strokeStyle = '#3a0050'; g.strokeText('FEVER', 0, 10); g.fillStyle = '#fff'; g.fillText('FEVER', 0, 10);
  }
  g.restore();
}

export class LCD {
  constructor(canvas, marqueeCanvas, audio, images) {
    this.c = canvas; this.g = canvas.getContext('2d');
    this.W = canvas.width; this.H = canvas.height;
    this.audio = audio;
    this.images = images || {};
    this.reels = [0, 1, 2].map(i => ({ pos: Math.random() * STRIP.length, speed: 0, tween: null, stopped: true, lastTick: 0 }));
    this.mode = 'slot';      // slot | challenge
    this.challenge = null;
    this.lottery = null;
    this.phase = 'idle';     // idle | spin | result
    this.reach = false;
    this.msg = null;         // {text, sub, color, until}
    this.flash = 0;
    this.rays = 0;
    this.symCache = {};
    // マーキー
    this.mc = marqueeCanvas; this.mg = marqueeCanvas.getContext('2d');
    const [lr, lg] = makeCanvas(256, 26); this.lr = lr; this.lg = lg;
    const [dm, dg] = makeCanvas(marqueeCanvas.width, marqueeCanvas.height);
    const cell = marqueeCanvas.width / 256;
    for (let y = 0; y < 26; y++) for (let x = 0; x < 256; x++) { dg.fillStyle = '#fff'; dg.beginPath(); dg.arc(x * cell + cell / 2, y * cell + cell / 2, cell * 0.42, 0, 7); dg.fill(); }
    this.dotMask = dm;
    const [dd, ddg] = makeCanvas(marqueeCanvas.width, marqueeCanvas.height);
    ddg.fillStyle = '#05010a'; ddg.fillRect(0, 0, dd.width, dd.height);
    for (let y = 0; y < 26; y++) for (let x = 0; x < 256; x++) { ddg.fillStyle = '#1e0d16'; ddg.beginPath(); ddg.arc(x * cell + cell / 2, y * cell + cell / 2, cell * 0.38, 0, 7); ddg.fill(); }
    this.dotBg = dd;
    this.mqText = '';
    this.mqX = 256;
    this.mqColor = '#ffb030';
  }

  symbolImage(name, size) {
    const key = name + size;
    if (this.symCache[key]) return this.symCache[key];
    const [c, g] = makeCanvas(size, size);
    const img = this.images['sym_' + name];
    if (img) {
      const r = Math.min(size / img.width, size / img.height) * 0.92;
      g.drawImage(img, (size - img.width * r) / 2, (size - img.height * r) / 2, img.width * r, img.height * r);
    } else {
      g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = size * 0.05; g.shadowOffsetY = size * 0.03;
      drawSymbolProc(g, name, size / 2, size / 2, size * 0.82);
    }
    this.symCache[key] = c;
    return c;
  }

  // ---------- スロット ----------
  // result: [s1,s2,s3], reach: bool
  spin(result, reach, onDone) {
    this.mode = 'slot';
    this.phase = 'spin';
    this.result = result; this.reach = reach; this.onDone = onDone;
    this.spinT = 0;
    this.reels.forEach(r => { r.speed = 16; r.tween = null; r.stopped = false; });
    this.stopTimes = [0.9, 1.35, reach ? 1.95 : 1.8];
    this.stopReq = [false, false, false];
    this.reachStarted = false;
  }

  requestStop(i) {
    const r = this.reels[i], N = STRIP.length;
    const want = this.result[i];
    const slow = this.reach && i === 2;
    const minDist = slow ? 22 : 3;
    let target = Math.ceil(r.pos) + minDist;
    while (STRIP[((target % N) + N) % N] !== want) target++;
    r.tween = { from: r.pos, to: target, t: 0, dur: slow ? 4.2 : 0.5, slow };
  }

  updateSlot(dt) {
    if (this.phase !== 'spin') return;
    this.spinT += dt;
    for (let i = 0; i < 3; i++) {
      const r = this.reels[i];
      if (!this.stopReq[i] && this.spinT >= this.stopTimes[i]) { this.stopReq[i] = true; this.requestStop(i); }
      if (r.stopped) continue;
      if (r.tween) {
        const tw = r.tween;
        tw.t += dt;
        const x = Math.min(1, tw.t / tw.dur);
        r.pos = tw.from + (tw.to - tw.from) * (tw.slow ? easeOutQuart(x) : easeOutBack(x));
        if (x >= 1) {
          r.pos = tw.to; r.stopped = true;
          this.audio.reelStop(i);
          if (i === 1 && this.reach) { this.reachStarted = true; this.audio.reach(); this.flash = 1; }
          if (i === 2) { this.phase = 'result'; this.resultT = 0; }
        }
      } else {
        r.pos += r.speed * dt;
      }
      // 図柄が切り替わるたびにカチカチ
      const cell = Math.floor(r.pos);
      if (cell !== r.lastTick) { r.lastTick = cell; if (i === 2 && this.reachStarted) { this.audio.reelTick(); if (cell % 3 === 0) this.audio.heartbeat(); } else if (i === 0) this.audio.reelTick(); }
    }
  }

  // ---------- 表示 ----------
  message(text, sub = '', color = '#ffd24a', dur = 2) { this.msg = { text, sub, color, until: this.time + dur, start: this.time }; }

  update(dt, t) {
    this.time = t;
    this.updateSlot(dt);
    if (this.phase === 'result') {
      this.resultT += dt;
      if (this.resultT > 0.35 && this.onDone) { const cb = this.onDone; this.onDone = null; this.phase = 'idle'; cb(); }
    }
    this.flash = Math.max(0, this.flash - dt * 2.5);
  }

  draw(t, info) {
    const g = this.g, W = this.W, H = this.H;
    const fever = info.feverTime > 0;
    const reachNow = this.mode === 'slot' && this.reachStarted && this.phase === 'spin';
    // 背景
    const bg = g.createLinearGradient(0, 0, 0, H);
    if (reachNow) { const p = 0.5 + 0.5 * Math.sin(t * 10); bg.addColorStop(0, `rgb(${80 + p * 60},0,20)`); bg.addColorStop(1, '#1a0006'); }
    else if (fever) { const h = (t * 80) % 360; bg.addColorStop(0, `hsl(${h},70%,22%)`); bg.addColorStop(1, `hsl(${(h + 60) % 360},70%,8%)`); }
    else if (this.mode === 'challenge') { bg.addColorStop(0, '#2a0a3a'); bg.addColorStop(1, '#05000c'); }
    else { bg.addColorStop(0, '#1a0838'); bg.addColorStop(1, '#06020e'); }
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // 光の筋
    g.save(); g.translate(W / 2, H * 0.55); g.rotate(t * (reachNow ? 1.5 : 0.25));
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 12; i++) {
      g.rotate(Math.PI * 2 / 12);
      g.fillStyle = reachNow ? 'rgba(255,40,40,0.07)' : fever ? `hsla(${(i * 30 + t * 100) % 360},90%,60%,0.08)` : this.mode === 'challenge' ? 'rgba(255,120,220,0.06)' : 'rgba(150,90,255,0.06)';
      g.beginPath(); g.moveTo(0, 0); g.lineTo(-90, -900); g.lineTo(90, -900); g.fill();
    }
    g.restore();
    // 星屑
    g.save(); g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 40; i++) {
      const x = (i * 197.3 + t * (20 + (i % 5) * 12)) % W, y = (i * 83.7) % H;
      const a = 0.3 + 0.3 * Math.sin(t * 3 + i);
      g.fillStyle = `rgba(255,255,255,${a})`; g.fillRect(x, y, 2, 2);
    }
    g.restore();

    if (this.mode === 'challenge' && this.challenge) this.challenge.draw(g, W, H, t, info.jpPool);
    else this.drawReels(g, t, info);
    if (this.mode === 'lottery' && this.lottery) this.lottery.draw(g, W, H, t);

    // ヘッダー: JP
    g.save();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '900 26px "Orbitron", sans-serif'; g.fillStyle = '#ff8ad0';
    g.shadowColor = '#ff3fa4'; g.shadowBlur = 12;
    g.fillText('J A C K P O T', W / 2, 30);
    g.font = '900 58px "Orbitron", sans-serif';
    const jg = g.createLinearGradient(0, 50, 0, 110); jg.addColorStop(0, '#fffbe0'); jg.addColorStop(0.5, '#ffd24a'); jg.addColorStop(1, '#ff8a00');
    g.fillStyle = jg; g.shadowColor = '#ffa000'; g.shadowBlur = 18;
    g.fillText(String(Math.floor(info.jpPool)).padStart(5, ' '), W / 2, 80);
    g.restore();

    // 下段: STOCK / JP BALL / FEVER
    if (this.mode !== 'challenge') this.drawFooter(g, t, info);

    // FEVER 残り時間
    if (fever) {
      g.save(); g.textAlign = 'right'; g.textBaseline = 'middle';
      g.font = '900 30px "Orbitron", sans-serif';
      g.fillStyle = `hsl(${(t * 200) % 360},100%,70%)`; g.shadowColor = '#fff'; g.shadowBlur = 10;
      g.fillText(`FEVER ${Math.ceil(info.feverTime)}`, W - 30, 34);
      g.restore();
    }
    // メッセージ
    if (this.msg && t < this.msg.until) {
      const m = this.msg, age = t - m.start;
      const sc = age < 0.15 ? 0.5 + age / 0.15 * 0.6 : age < 0.25 ? 1.1 - (age - 0.15) : 1;
      g.save(); g.translate(W / 2, H / 2 + 10); g.scale(sc, sc);
      g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(-W, -90, W * 2, 180);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '400 110px "Dela Gothic One", sans-serif';
      g.lineWidth = 12; g.strokeStyle = '#1a0010'; g.strokeText(m.text, 0, -6);
      const mg = g.createLinearGradient(0, -60, 0, 50); mg.addColorStop(0, '#ffffff'); mg.addColorStop(0.5, m.color); mg.addColorStop(1, '#ff6a00');
      g.fillStyle = mg; g.shadowColor = m.color; g.shadowBlur = 30; g.fillText(m.text, 0, -6);
      if (m.sub) { g.shadowBlur = 8; g.font = '900 34px "Orbitron", "M PLUS Rounded 1c", sans-serif'; g.fillStyle = '#fff'; g.fillText(m.sub, 0, 64); }
      g.restore();
    }
    if (this.flash > 0) { g.fillStyle = `rgba(255,255,255,${this.flash * 0.6})`; g.fillRect(0, 0, W, H); }
  }

  drawReels(g, t, info) {
    const W = this.W, cy = 330, size = 270, gap = 26;
    const x0 = W / 2 - (size * 1.5 + gap);
    const reachNow = this.reachStarted && this.phase === 'spin';
    for (let i = 0; i < 3; i++) {
      const x = x0 + i * (size + gap), y = cy - size / 2;
      const r = this.reels[i];
      // 枠
      g.save();
      const fr = g.createLinearGradient(x, y - 10, x, y + size + 10); fr.addColorStop(0, '#fff2b0'); fr.addColorStop(0.5, '#c88a1a'); fr.addColorStop(1, '#ffe08a');
      g.fillStyle = fr; this.rr(g, x - 10, y - 10, size + 20, size + 20, 22); g.fill();
      if (reachNow && i === 2) { g.shadowColor = '#ff2040'; g.shadowBlur = 40 + 20 * Math.sin(t * 20); g.fillStyle = '#ff2040'; this.rr(g, x - 10, y - 10, size + 20, size + 20, 22); g.fill(); g.shadowBlur = 0; }
      g.fillStyle = '#fffaf0'; this.rr(g, x, y, size, size, 14); g.fill();
      g.clip();
      // 図柄
      const N = STRIP.length, symH = size * 0.62;
      const base = Math.floor(r.pos), frac = r.pos - base;
      const blur = !r.stopped && (!r.tween || r.tween.t / r.tween.dur < 0.55);
      for (let k = -2; k <= 2; k++) {
        const idx = ((base - k) % N + N) % N;
        const yy = cy + (k + frac) * symH;
        const img = this.symbolImage(STRIP[idx], 240);
        if (blur) { g.globalAlpha = 0.55; g.drawImage(img, x + size / 2 - 105, yy - 105 - 18, 210, 210); g.globalAlpha = 0.55; }
        g.drawImage(img, x + size / 2 - 105, yy - 105, 210, 210);
        g.globalAlpha = 1;
      }
      // 円筒の陰影
      const sh = g.createLinearGradient(0, y, 0, y + size);
      sh.addColorStop(0, 'rgba(0,0,0,0.6)'); sh.addColorStop(0.25, 'rgba(0,0,0,0)'); sh.addColorStop(0.75, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.6)');
      g.fillStyle = sh; g.fillRect(x, y, size, size);
      g.restore();
    }
    // ペイライン
    g.save();
    g.strokeStyle = reachNow ? '#ff2040' : 'rgba(255,60,100,0.8)'; g.lineWidth = 4; g.shadowColor = '#ff2040'; g.shadowBlur = 12;
    g.beginPath(); g.moveTo(x0 - 30, cy); g.lineTo(x0 + size * 3 + gap * 2 + 30, cy); g.stroke();
    g.restore();
    if (reachNow) {
      g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
      const s = 1 + 0.08 * Math.sin(t * 16);
      g.translate(W / 2, 150); g.scale(s, s);
      g.font = '400 64px "Dela Gothic One", sans-serif';
      g.lineWidth = 10; g.strokeStyle = '#2a0000'; g.strokeText('リーチ！', 0, 0);
      g.fillStyle = '#fff'; g.shadowColor = '#ff2040'; g.shadowBlur = 25; g.fillText('リーチ！', 0, 0);
      g.restore();
    }
  }

  drawFooter(g, t, info) {
    const W = this.W, H = this.H, y = H - 46;
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(0, H - 92, W, 92);
    g.textBaseline = 'middle';
    // STOCK
    g.font = '900 24px "Orbitron", sans-serif'; g.fillStyle = '#9ff6ff'; g.textAlign = 'left';
    g.fillText('STOCK', 40, y);
    for (let i = 0; i < info.maxStock; i++) {
      const on = i < info.stock;
      const x = 190 + i * 52;
      g.fillStyle = on ? '#3ff0ff' : '#10303a';
      g.shadowColor = '#3ff0ff'; g.shadowBlur = on ? 18 : 0;
      g.beginPath(); g.arc(x, y, 17, 0, 7); g.fill();
      if (on) { g.fillStyle = '#e6feff'; g.beginPath(); g.arc(x - 5, y - 5, 5, 0, 7); g.fill(); }
    }
    g.shadowBlur = 0;
    // JP BALL (3 個でチャレンジ)
    g.textAlign = 'center'; g.fillStyle = '#e0b0ff';
    g.fillText('JP BALL', W / 2 - 150, y);
    for (let i = 0; i < 3; i++) {
      const on = i < info.jpBalls;
      const x = W / 2 - 60 + i * 40;
      const bg = g.createRadialGradient(x - 5, y - 6, 2, x, y, 16);
      if (on) { bg.addColorStop(0, '#fff'); bg.addColorStop(0.4, '#ff7ad0'); bg.addColorStop(1, '#5a1aa0'); }
      else { bg.addColorStop(0, '#3a2a50'); bg.addColorStop(1, '#1a1028'); }
      g.fillStyle = bg; g.shadowColor = '#d07aff'; g.shadowBlur = on ? 16 : 0;
      g.beginPath(); g.arc(x, y, 15, 0, 7); g.fill();
    }
    g.shadowBlur = 0;
    // SAVE (チャレンジの救済)
    for (let i = 0; i < (info.saves || 0); i++) this.star(g, W / 2 + 65 + i * 30, y, 13, '#5fffb8', t + i);
    g.shadowBlur = 0;
    // FEVER ゲージ
    g.textAlign = 'right'; g.fillStyle = '#ff8ad0';
    g.fillText('FEVER', W - 40 - info.feverMax * 40 - 16, y);
    for (let i = 0; i < info.feverMax; i++) {
      const on = i < info.feverGauge;
      const x = W - 40 - (info.feverMax - i) * 40;
      g.fillStyle = on ? `hsl(${320 + i * 6},100%,${60 + 10 * Math.sin(t * 8 + i)}%)` : '#3a1030';
      g.shadowColor = '#ff3fa4'; g.shadowBlur = on ? 14 : 0;
      this.rr(g, x, y - 16, 32, 32, 6); g.fill();
    }
    g.restore();
  }

  star(g, x, y, r, col, t) {
    g.save(); g.translate(x, y); g.rotate(Math.sin(t * 2) * 0.15);
    g.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    g.closePath(); g.fillStyle = col; g.shadowColor = col; g.shadowBlur = 14; g.fill();
    g.restore();
  }

  rr(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }

  // ---------- マーキー ----------
  setMarquee(text, color) {
    if (text !== this.mqText) { this.mqText = text; this.mqX = 256; this.mqW = null; }
    this.mqColor = color;
  }

  drawMarquee(dt, t, mode) {
    const lg = this.lg, lr = this.lr;
    lg.fillStyle = '#000'; lg.fillRect(0, 0, lr.width, lr.height);
    lg.font = '800 21px "M PLUS Rounded 1c", sans-serif'; lg.textBaseline = 'middle';
    if (this.mqW == null) this.mqW = lg.measureText(this.mqText).width;
    this.mqX -= dt * (mode === 'fever' ? 90 : 55);
    if (this.mqX < -this.mqW - 20) this.mqX = 256;
    if (mode === 'fever' || mode === 'jp') {
      const gr = lg.createLinearGradient(this.mqX, 0, this.mqX + 300, 0);
      for (let i = 0; i <= 6; i++) gr.addColorStop(i / 6, `hsl(${(i * 60 + t * 300) % 360},100%,60%)`);
      lg.fillStyle = gr;
    } else lg.fillStyle = this.mqColor;
    lg.fillText(this.mqText, this.mqX, 14);
    const mg = this.mg, mc = this.mc;
    mg.globalCompositeOperation = 'source-over';
    mg.clearRect(0, 0, mc.width, mc.height);
    mg.imageSmoothingEnabled = false;
    mg.drawImage(lr, 0, 0, mc.width, mc.height);
    mg.globalCompositeOperation = 'destination-in';
    mg.drawImage(this.dotMask, 0, 0);
    mg.globalCompositeOperation = 'destination-over';
    mg.drawImage(this.dotBg, 0, 0);
    mg.globalCompositeOperation = 'source-over';
  }
}
