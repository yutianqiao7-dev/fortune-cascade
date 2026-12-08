import * as THREE from 'three';

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function tex(c, srgb = true, aniso = 8) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

function rnd(a, b) { return a + Math.random() * (b - a); }

function starPath(g, cx, cy, rOut, rIn, n = 5, rot = -Math.PI / 2) {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? rIn : rOut;
    const a = rot + i * Math.PI / n;
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    i ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.closePath();
}

function textOnArc(g, text, cx, cy, r, startA, size, font) {
  g.save();
  g.font = `${size}px ${font}`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const total = [...text].reduce((s, ch) => s + g.measureText(ch).width, 0);
  let a = startA - total / r / 2;
  for (const ch of text) {
    const w = g.measureText(ch).width;
    a += w / r / 2;
    g.save();
    g.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    g.rotate(a + Math.PI / 2);
    g.fillText(ch, 0, 0);
    g.restore();
    a += w / r / 2;
  }
  g.restore();
}

// ---------------- メダル ----------------
export function coinTextures() {
  const S = 512, cx = S / 2, R = S / 2;
  const [hc, h] = makeCanvas(S, S);
  // 高さマップ
  h.fillStyle = '#000'; h.fillRect(0, 0, S, S);
  h.fillStyle = '#fff'; h.beginPath(); h.arc(cx, cx, R, 0, 7); h.fill();             // 外縁 (高い)
  h.fillStyle = '#3a3a3a'; h.beginPath(); h.arc(cx, cx, R * 0.885, 0, 7); h.fill();  // 溝
  h.fillStyle = '#6a6a6a'; h.beginPath(); h.arc(cx, cx, R * 0.85, 0, 7); h.fill();   // 地
  // 粒の輪
  h.fillStyle = '#d8d8d8';
  for (let i = 0; i < 36; i++) {
    const a = i / 36 * Math.PI * 2;
    h.beginPath(); h.arc(cx + Math.cos(a) * R * 0.79, cx + Math.sin(a) * R * 0.79, R * 0.026, 0, 7); h.fill();
  }
  // 文字
  h.fillStyle = '#c8c8c8';
  textOnArc(h, 'FORTUNE ✦ CASCADE ✦ FORTUNE ✦ CASCADE ✦', cx, cx, R * 0.655, -Math.PI / 2, R * 0.1, '900 "Orbitron", sans-serif');
  // 内側の窪み
  h.fillStyle = '#505050'; h.beginPath(); h.arc(cx, cx, R * 0.54, 0, 7); h.fill();
  h.strokeStyle = '#bdbdbd'; h.lineWidth = R * 0.03; h.beginPath(); h.arc(cx, cx, R * 0.54, 0, 7); h.stroke();
  // 星 (盛り上がり + 面取り)
  const grd = h.createRadialGradient(cx, cx, 0, cx, cx, R * 0.42);
  grd.addColorStop(0, '#ffffff'); grd.addColorStop(1, '#a8a8a8');
  h.fillStyle = grd; starPath(h, cx, cx, R * 0.44, R * 0.19); h.fill();
  h.fillStyle = '#5c5c5c'; starPath(h, cx, cx, R * 0.2, R * 0.085); h.fill();
  // ぼかし
  const [bc, b] = makeCanvas(S, S);
  b.filter = 'blur(2px)'; b.drawImage(hc, 0, 0);

  // 色マップ (凹みを暗く・使用感)
  const [cc, c] = makeCanvas(S, S);
  c.drawImage(bc, 0, 0);
  const img = c.getImageData(0, 0, S, S), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = d[i] / 255;
    const k = 0.62 + 0.38 * v + (Math.random() - 0.5) * 0.04;
    d[i] = 255 * Math.min(1, k * 1.0); d[i + 1] = 255 * Math.min(1, k * 0.97); d[i + 2] = 255 * Math.min(1, k * 0.9); d[i + 3] = 255;
  }
  c.putImageData(img, 0, 0);

  // ギザ (側面)
  const [ec, e] = makeCanvas(512, 16);
  for (let x = 0; x < 512; x++) {
    const v = 0.5 + 0.5 * Math.sin(x / 512 * Math.PI * 2 * 90);
    e.fillStyle = `rgb(${v * 255},${v * 255},${v * 255})`; e.fillRect(x, 0, 1, 16);
  }
  const edge = tex(ec, false); edge.wrapS = THREE.RepeatWrapping;
  return { color: tex(cc), bump: tex(bc, false), edge };
}

// ---------------- 床 ----------------
// x[-7,7] z[-2,7]  (キャンバス上端 = 奥)
export function floorTextures() {
  const W = 1024, H = 660;
  const [cc, c] = makeCanvas(W, H);
  const [mc, m] = makeCanvas(W, H);
  const zx = x => (x + 7) / 14 * W, zz = z => (z + 2) / 9 * H;
  // ステンレス地
  c.fillStyle = '#c9ccd3'; c.fillRect(0, 0, W, H);
  for (let i = 0; i < 2600; i++) {
    c.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '60,64,80'},${rnd(0.02, 0.08)})`;
    c.fillRect(rnd(-100, W), rnd(0, H), rnd(40, 260), 1);
  }
  m.fillStyle = 'rgb(0,70,235)'; m.fillRect(0, 0, W, H);  // G=粗さ B=金属
  // 印刷 (半透明の色ガラス風)
  const paint = (fn, rough = 115, metal = 60) => {
    c.save(); fn(c); c.restore();
    m.save(); m.fillStyle = m.strokeStyle = `rgb(0,${rough},${metal})`; fn(m, true); m.restore();
  };
  const cxp = zx(0), czp = zz(9.5);
  // 大きな扇
  paint((g, mask) => {
    for (let i = 0; i < 18; i++) {
      const a0 = Math.PI + i / 18 * Math.PI, a1 = a0 + Math.PI / 18;
      if (!mask) g.fillStyle = i % 2 ? 'rgba(120,40,200,0.78)' : 'rgba(70,20,140,0.78)';
      g.beginPath(); g.moveTo(cxp, czp); g.arc(cxp, czp, H * 1.05, a0, a1); g.closePath(); g.fill();
    }
  });
  // 金の輪
  paint((g, mask) => {
    g.lineWidth = 14;
    if (!mask) g.strokeStyle = '#e8b43a';
    for (const r of [0.55, 0.78]) { g.beginPath(); g.arc(cxp, czp, H * r, Math.PI, Math.PI * 2); g.stroke(); }
  }, 90, 230);
  paint((g, mask) => {
    if (!mask) g.fillStyle = 'rgba(255,60,160,0.85)';
    g.beginPath(); g.arc(cxp, czp, H * 0.5, Math.PI, Math.PI * 2); g.fill();
  });
  paint((g, mask) => {
    if (!mask) {
      const gr = g.createLinearGradient(0, zz(4.0), 0, zz(6.2));
      gr.addColorStop(0, '#fff2b0'); gr.addColorStop(0.5, '#ffc93a'); gr.addColorStop(1, '#c47a08');
      g.fillStyle = gr;
    }
    g.font = '900 64px "Orbitron", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('FORTUNE', cxp, zz(4.65));
    g.font = '900 44px "Orbitron", sans-serif';
    g.fillText('CASCADE', cxp, zz(5.75));
  }, 70, 240);
  // 星
  for (let i = 0; i < 26; i++) {
    const x = rnd(40, W - 40), y = rnd(20, H * 0.62), r = rnd(8, 22);
    paint((g, mask) => { if (!mask) g.fillStyle = Math.random() < 0.5 ? '#ffd24a' : '#ffffff'; starPath(g, x, y, r, r * 0.42); g.fill(); }, 80, 220);
  }
  // 手前の縁の帯
  paint((g, mask) => {
    if (!mask) { const gr = g.createLinearGradient(0, zz(6.3), 0, H); gr.addColorStop(0, '#1a0830'); gr.addColorStop(1, '#3d0f5c'); g.fillStyle = gr; }
    g.fillRect(0, zz(6.35), W, H);
  }, 150, 20);
  paint((g, mask) => {
    if (!mask) g.fillStyle = '#ffd24a';
    for (let x = 18; x < W; x += 36) { g.beginPath(); g.moveTo(x, zz(6.5)); g.lineTo(x + 12, zz(6.75)); g.lineTo(x, zz(7)); g.lineTo(x - 12, zz(6.75)); g.fill(); }
  }, 80, 230);
  // 落とし穴の注意線
  paint((g, mask) => {
    for (const side of [-1, 1]) {
      const x0 = side < 0 ? zx(-6.0) - 6 : zx(6.0);
      if (!mask) g.fillStyle = '#ff2d55';
      g.fillRect(x0, zz(3.6), 6, H);
    }
  }, 120, 40);
  const color = tex(cc), rm = tex(mc, false);
  return { color, rm };
}

// ---------------- プッシャー上面 ----------------
// x[-7,7], 奥行き 11 (キャンバス下端 = 手前端)
export function pusherTopTexture() {
  const W = 1024, H = 804;
  const [cc, c] = makeCanvas(W, H);
  const gr = c.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, '#12051f'); gr.addColorStop(0.55, '#2a0a3e'); gr.addColorStop(1, '#4a0f4a');
  c.fillStyle = gr; c.fillRect(0, 0, W, H);
  // アールデコの扇模様
  c.strokeStyle = 'rgba(255,200,80,0.55)'; c.lineWidth = 2.5;
  const step = 96;
  for (let row = 0; row * step * 0.5 < H + step; row++) {
    for (let col = -1; col * step < W + step; col++) {
      const x = col * step + (row % 2) * step / 2, y = row * step * 0.5;
      for (let k = 1; k <= 4; k++) { c.beginPath(); c.arc(x, y, k * step / 8, Math.PI, 0); c.stroke(); }
    }
  }
  // 手前の金帯
  const g2 = c.createLinearGradient(0, H - 50, 0, H);
  g2.addColorStop(0, '#7a4a00'); g2.addColorStop(0.4, '#ffe08a'); g2.addColorStop(0.7, '#d49a20'); g2.addColorStop(1, '#5a3000');
  c.fillStyle = g2; c.fillRect(0, H - 34, W, 34);
  c.fillStyle = 'rgba(0,0,0,0.4)'; c.fillRect(0, H - 38, W, 4);
  // 中央のマーク
  c.save(); c.globalAlpha = 0.9;
  c.fillStyle = '#ffd24a'; starPath(c, W / 2, H - 150, 56, 24); c.fill();
  c.fillStyle = '#ff3fa4'; starPath(c, W / 2, H - 150, 26, 11); c.fill();
  c.restore();
  return tex(cc);
}

// ---------------- 盤面 ----------------
// u[-7,7] s[-8,0]  (キャンバス上端 = 盤の上端)
export function boardTexture(bgImage, layout, pegs) {
  const W = 1400, H = 800;
  const [cc, c] = makeCanvas(W, H);
  const X = u => (u + 7) / 14 * W, Y = s => (s + 8) / 8 * H;
  if (bgImage) {
    const ir = bgImage.width / bgImage.height, cr = W / H;
    let sw = bgImage.width, sh = bgImage.height, sx = 0, sy = 0;
    if (ir > cr) { sw = sh * cr; sx = (bgImage.width - sw) / 2; } else { sh = sw / cr; sy = (bgImage.height - sh) / 2; }
    c.drawImage(bgImage, sx, sy, sw, sh, 0, 0, W, H);
    c.fillStyle = 'rgba(8,0,24,0.42)'; c.fillRect(0, 0, W, H);
  } else {
    const gr = c.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, '#08021a'); gr.addColorStop(1, '#1d0636');
    c.fillStyle = gr; c.fillRect(0, 0, W, H);
    for (const [x, y, r, col] of [[0.25, 0.35, 0.45, 'rgba(120,40,255,0.35)'], [0.75, 0.4, 0.4, 'rgba(255,40,160,0.28)'], [0.5, 0.8, 0.5, 'rgba(40,180,255,0.22)']]) {
      const g = c.createRadialGradient(x * W, y * H, 0, x * W, y * H, r * W);
      g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
    }
    for (let i = 0; i < 380; i++) {
      c.fillStyle = `rgba(255,255,255,${rnd(0.2, 0.9)})`;
      const r = Math.random() < 0.92 ? rnd(0.6, 1.4) : rnd(1.6, 2.8);
      c.beginPath(); c.arc(rnd(0, W), rnd(0, H), r, 0, 7); c.fill();
    }
  }
  // 風車の飾り輪
  for (const wm of layout.windmills) {
    const x = X(wm.u), y = Y(wm.s), r = layout.windmillR / 14 * W;
    const g = c.createRadialGradient(x, y, r * 0.2, x, y, r * 1.5);
    g.addColorStop(0, 'rgba(255,210,80,0.35)'); g.addColorStop(1, 'rgba(255,210,80,0)');
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 1.5, 0, 7); c.fill();
    c.strokeStyle = 'rgba(255,215,110,0.9)'; c.lineWidth = 4;
    c.beginPath(); c.arc(x, y, r * 1.2, 0, 7); c.stroke();
    c.setLineDash([6, 8]); c.beginPath(); c.arc(x, y, r * 1.38, 0, 7); c.stroke(); c.setLineDash([]);
  }
  // 釘の座金
  for (const p of pegs) {
    const x = X(p.u), y = Y(p.s);
    c.fillStyle = 'rgba(0,0,0,0.45)'; c.beginPath(); c.arc(x + 2, y + 3, 11, 0, 7); c.fill();
    c.fillStyle = 'rgba(255,220,140,0.55)'; c.beginPath(); c.arc(x, y, 10, 0, 7); c.fill();
  }
  // ガードの軌道
  const gy = Y(layout.guard.s);
  c.strokeStyle = 'rgba(80,240,255,0.5)'; c.lineWidth = 3; c.setLineDash([14, 10]);
  c.beginPath(); c.moveTo(X(-layout.guard.range - 1.2), gy); c.lineTo(X(layout.guard.range + 1.2), gy); c.stroke(); c.setLineDash([]);
  // 下部レーン
  const laneY0 = Y(-0.9), laneY1 = H;
  const lane = (a, b, col, label) => {
    const g = c.createLinearGradient(0, laneY0, 0, laneY1);
    g.addColorStop(0, col.replace('A', '0.15')); g.addColorStop(1, col.replace('A', '0.75'));
    c.fillStyle = g; c.fillRect(X(a), laneY0, X(b) - X(a), laneY1 - laneY0);
    c.save();
    c.font = `900 ${label.length > 4 ? 22 : 26}px "Orbitron", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.shadowColor = col.replace('A', '1'); c.shadowBlur = 12; c.fillStyle = '#fff';
    c.fillText(label, (X(a) + X(b)) / 2, Y(-0.3));
    c.restore();
  };
  lane(layout.laneCheck[0], layout.laneCheck[1], 'rgba(63,240,255,A)', 'CHECK');
  lane(layout.laneFeverL[0], layout.laneFeverL[1], 'rgba(255,63,164,A)', 'FEVER');
  lane(layout.laneFeverR[0], layout.laneFeverR[1], 'rgba(255,63,164,A)', 'FEVER');
  // 矢印
  c.fillStyle = 'rgba(63,240,255,0.8)';
  for (let k = 0; k < 3; k++) {
    const y = Y(-1.75 + 0.22 * k) + 40;
    c.beginPath(); c.moveTo(X(-0.35), y); c.lineTo(X(0), y + 14); c.lineTo(X(0.35), y); c.lineTo(X(0.35), y + 7); c.lineTo(X(0), y + 21); c.lineTo(X(-0.35), y + 7); c.fill();
  }
  // 枠
  c.strokeStyle = '#d9a43a'; c.lineWidth = 10; c.strokeRect(5, 5, W - 10, H - 10);
  c.strokeStyle = 'rgba(255,240,190,0.6)'; c.lineWidth = 2; c.strokeRect(16, 16, W - 32, H - 32);
  return tex(cc);
}

// ---------------- 背景のぼけ ----------------
export function bokehTexture() {
  const W = 2048, H = 1024;
  const [cc, c] = makeCanvas(W, H);
  const gr = c.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, '#07020f'); gr.addColorStop(0.6, '#140726'); gr.addColorStop(1, '#05020a');
  c.fillStyle = gr; c.fillRect(0, 0, W, H);
  const cols = ['255,60,160', '120,80,255', '60,220,255', '255,200,60', '255,120,40'];
  for (let i = 0; i < 160; i++) {
    const x = rnd(0, W), y = rnd(H * 0.15, H * 0.85), r = rnd(10, 70);
    const col = cols[(Math.random() * cols.length) | 0];
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    const a = rnd(0.08, 0.35);
    g.addColorStop(0, `rgba(${col},${a})`); g.addColorStop(0.7, `rgba(${col},${a * 0.8})`); g.addColorStop(1, `rgba(${col},0)`);
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
  }
  return tex(cc);
}

// ---------------- スプライト ----------------
export function glowSprite() {
  const S = 128;
  const [cc, c] = makeCanvas(S, S);
  const g = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, S, S);
  return tex(cc);
}
export function sparkleSprite() {
  const S = 128;
  const [cc, c] = makeCanvas(S, S);
  const g = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.15, 'rgba(255,255,255,0.7)'); g.addColorStop(0.4, 'rgba(255,255,255,0.08)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, S, S);
  c.globalCompositeOperation = 'lighter';
  for (const [w, h] of [[S, 5], [5, S]]) {
    const l = c.createLinearGradient(S / 2 - w / 2, S / 2 - h / 2, S / 2 + w / 2, S / 2 + h / 2);
    l.addColorStop(0, 'rgba(255,255,255,0)'); l.addColorStop(0.5, 'rgba(255,255,255,1)'); l.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = l; c.fillRect(S / 2 - w / 2, S / 2 - h / 2, w, h);
  }
  return tex(cc);
}

// ---------------- ジャックポットボール ----------------
export function ballTexture() {
  const W = 1024, H = 512;
  const [cc, c] = makeCanvas(W, H);
  const gr = c.createLinearGradient(0, 0, W, 0);
  const cols = ['#ff3f7f', '#ffb13f', '#fff23f', '#3fff8a', '#3fd2ff', '#9b3fff', '#ff3f7f'];
  cols.forEach((col, i) => gr.addColorStop(i / (cols.length - 1), col));
  c.fillStyle = gr; c.fillRect(0, 0, W, H);
  const g2 = c.createLinearGradient(0, 0, 0, H);
  g2.addColorStop(0, 'rgba(255,255,255,0.55)'); g2.addColorStop(0.5, 'rgba(255,255,255,0)'); g2.addColorStop(1, 'rgba(0,0,0,0.25)');
  c.fillStyle = g2; c.fillRect(0, 0, W, H);
  c.fillStyle = '#fff';
  for (let i = 0; i < 4; i++) { starPath(c, W * (i + 0.5) / 4, H / 2, 70, 30); c.fill(); }
  c.font = '900 60px "Orbitron", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = 'rgba(255,255,255,0.95)';
  for (let i = 0; i < 4; i++) c.fillText('JP', W * (i + 1) / 4, H / 2);
  return tex(cc);
}

export function loadImage(src) {
  return new Promise(res => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => res(null);
    img.src = src;
  });
}
