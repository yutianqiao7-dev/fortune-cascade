// 物理演算専用のワーカー (描画と並行して動く)
import { C, wb, bw, BQ, LAYOUT } from './config.js';
import { Physics } from './physics.js';

const phys = new Physics();
let ready = false, paused = false;
let events = [];
let last = 0, acc = 0;
const launchQ = [];   // 打ち出し口が空くのを待っているメダル

function spawnClear(u) {
  // 打ち出し口のすぐ近くに他のメダルがいないか
  const s0 = -C.board.L + 0.65;
  for (const o of phys.bodies) {
    if (o.gone || !o.onBoard) continue;
    const b = wb(o.body.translation());
    if (Math.hypot(b.u - u, b.s - s0) < 1.02) return false;
  }
  return true;
}
function drainLaunches() {
  if (!launchQ.length) return;
  const u = launchQ[0];
  // ふさがっていたら少し横から出す
  for (const d of [0, 0.75, -0.75]) {
    const uu = Math.max(-6.2, Math.min(6.2, u + d));
    if (spawnClear(uu)) { launchQ.shift(); phys.launch(uu); return; }
  }
}

function prefill() {
  const tilt = () => { const x = (Math.random() - 0.5) * 0.2, z = (Math.random() - 0.5) * 0.2; return { x, y: 0, z, w: Math.sqrt(1 - x * x - z * z) }; };
  for (let layer = 0; layer < 2; layer++) {
    for (let z = -0.5; z <= 6.5; z += 1.08) {
      const half = z > C.gutterZ - 0.3 ? 5.5 : 6.4;
      for (let x = -half; x <= half; x += 1.08) {
        const j = () => (Math.random() - 0.5) * 0.25;
        phys.addCoin({ x: x + j(), y: 0.3 + layer * 0.5 + Math.random() * 0.2, z: z + j() }, tilt(), null, null);
      }
    }
  }
  for (let layer = 0; layer < 2; layer++) {
    for (let z = -5.4; z <= -1.6; z += 1.08) {
      for (let x = -6.3; x <= 6.3; x += 1.08) {
        phys.addCoin({ x: x + (Math.random() - 0.5) * 0.2, y: 1.6 + layer * 0.5, z: z + (Math.random() - 0.5) * 0.2 }, tilt(), null, null);
      }
    }
  }
  phys.addCoin({ x: 1.5, y: 3.5, z: 4.2 }, null, null, null, 'ball');
}

function process(dt, silent) {
  for (const o of phys.bodies) {
    if (o.gone) continue;
    o.age += dt;
    const p = o.body.translation();
    // JP ボールは床の上でじわじわ手前へ転がる (メダルの山に埋もれて止まらないように)
    if (o.kind === 'ball' && !o.onBoard && p.y > -0.3 && p.y < 3 && p.z < C.front + 0.3) {
      const onTop = p.y > 1.7;   // プッシャーの上の段
      const m = o.body.mass();
      o.body.applyImpulse({ x: -Math.max(-3, Math.min(3, p.x)) * 0.35 * dt, y: 0, z: (onTop ? 16 : 6) * dt }, true);
      // 動けずにいたら、ガタッと小さく弾んでメダルの山を乗り越える
      const v = o.body.linvel();
      o.kickT = (o.kickT || 0) - dt;
      const slow = Math.hypot(v.x, v.z) < 0.25;
      o.slowT = slow ? (o.slowT || 0) + dt : 0;
      // プッシャーの上の段はメダルの山で抜けられないので、しばらくいたら手前の段へ落とし直す
      o.topT = onTop ? (o.topT || 0) + dt : 0;
      if (o.topT > 5) {
        o.body.setTranslation({ x: Math.max(-4, Math.min(4, p.x)), y: 4.5, z: Math.min(5.2, phys.pusherFront() + 1.6) }, true);
        o.body.setLinvel({ x: 0, y: -2, z: 0.5 }, true);
        o.topT = 0;
      } else if (o.kickT <= 0 && o.slowT > 1.6) {
        o.body.applyImpulse({ x: (Math.random() - 0.5) * m * 0.6, y: m * (onTop ? 3.2 : 2.4), z: m * (onTop ? 2.4 : 1.3) }, true);
        o.kickT = 2.2; o.slowT = 0;
      }
    }
    if (o.onBoard) {
      const b = wb(p);
      if (b.s > -0.2) {
        o.onBoard = false;
        let lane = null;
        if (p.x > LAYOUT.laneCheck[0] && p.x < LAYOUT.laneCheck[1]) lane = 'check';
        else if (p.x > LAYOUT.laneFeverL[0] && p.x < LAYOUT.laneFeverL[1]) lane = 'feverL';
        else if (p.x > LAYOUT.laneFeverR[0] && p.x < LAYOUT.laneFeverR[1]) lane = 'feverR';
        if (lane && !silent) events.push({ e: 'lane', lane, p: { x: p.x, y: p.y, z: p.z } });
      } else if (b.h < -0.4 || b.h > C.board.gap + 0.4) {
        // 盤とガラスの間から外れたメダルは打ち出し口に戻す
        phys.remove(o);
        if (!silent) launchQ.push(Math.max(-6, Math.min(6, b.u)));
        continue;
      } else if (o.age > 1.2) {
        const v = o.body.linvel();
        if (Math.hypot(v.x, v.y, v.z) < 0.5) {
          o.stuck = (o.stuck || 0) + 1;
          if (o.stuck > 2 || b.h > 0.13) {
            // 乗り上げて挟まった・何度揺すっても動かないメダルは平らに置き直す
            const q = bw(Math.max(-6.3, Math.min(6.3, b.u + (Math.random() < 0.5 ? -0.55 : 0.55))), Math.min(b.s + 0.15, -0.5), C.board.gap / 2);
            o.body.setTranslation(q, true);
            o.body.setRotation(BQ, true);
            o.body.setLinvel({ x: 0, y: -Math.sin(C.board.theta) * 2, z: Math.cos(C.board.theta) * 2 }, true);
            o.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
            o.stuck = 0;
          } else {
            // 釘の上などで止まったメダルを横に揺する
            o.body.applyImpulse({ x: (Math.random() < 0.5 ? -1 : 1) * (0.14 + Math.random() * 0.08), y: -0.05, z: 0.05 }, true);
          }
        } else o.stuck = 0;
        o.age = 0.8;
      }
    }
    if (p.y < -2.5) {
      phys.remove(o);
      if (silent) continue;
      const win = p.z > C.front - 0.6 && Math.abs(p.x) < C.gutterInnerX + 0.3;
      events.push({ e: win ? 'win' : 'lost', kind: o.kind, p: { x: p.x, y: p.y, z: p.z } });
      continue;
    }
    if (silent || p.y < -0.3) continue;
    if (o.body.isSleeping()) { o.pv.x = o.pv.y = o.pv.z = 0; continue; }
    const v = o.body.linvel();
    const dv = Math.hypot(v.x - o.pv.x, v.y - o.pv.y, v.z - o.pv.z);
    if (dv > 3.2 && o.age > 0.05) {
      const kind = o.onBoard ? 'peg' : o.kind === 'ball' ? 'floor' : (p.y < 0.3 || Math.abs(p.y - 1.28) < 0.12) ? 'floor' : 'coin';
      events.push({ e: 'imp', kind, s: dv / 22, x: p.x });
    }
    o.pv.x = v.x; o.pv.y = v.y; o.pv.z = v.z;
  }
  phys.compact();
}

function post() {
  const list = phys.bodies;
  const n = list.length;
  const xf = new Float32Array(n * 9);
  let onBoard = 0, balls = 0;
  for (let i = 0; i < n; i++) {
    const o = list[i];
    const t = o.body.translation(), r = o.body.rotation();
    const k = i * 9;
    xf[k] = t.x; xf[k + 1] = t.y; xf[k + 2] = t.z;
    xf[k + 3] = r.x; xf[k + 4] = r.y; xf[k + 5] = r.z; xf[k + 6] = r.w;
    xf[k + 7] = o.kind === 'ball' ? 1 : 0; xf[k + 8] = o.id;
    if (o.onBoard) onBoard++;
    if (o.kind === 'ball') balls++;
  }
  // 衝突音は多すぎると無駄なので強い順に間引く
  let imps = events.filter(e => e.e === 'imp');
  const others = events.filter(e => e.e !== 'imp');
  if (imps.length > 6) imps = imps.sort((a, b) => b.s - a.s).slice(0, 6);
  const w = phys.windmills.map(m => m.angle);
  self.postMessage({ t: 'frame', n, xf, onBoard, balls, pusherZ: phys.pusherFront(), q: launchQ.length, wind: w, guardU: phys.guardU, ev: others.concat(imps) }, [xf.buffer]);
  events = [];
}

function loop() {
  if (!ready || paused) { last = performance.now(); return; }
  const now = performance.now();
  acc += (now - last) / 1000; last = now;
  if (acc > 0.1) acc = 0.1;
  let steps = 0;
  while (acc >= C.dt && steps < 6) { phys.step(); acc -= C.dt; steps++; }
  if (steps) { drainLaunches(); process(steps * C.dt, false); post(); }
}

self.onmessage = async ev => {
  const m = ev.data;
  if (m.t === 'init') {
    await phys.init();
    if (m.field && m.field.b && m.field.b.length > 50) {
      self.postMessage({ t: 'progress', p: 0.5, text: '前回のフィールドを復元中…' });
      phys.restore(m.field);
      for (let i = 0; i < 60; i++) phys.step();
      process(0, true);
    } else {
      prefill();
      const total = 720;
      for (let i = 0; i < total; i += 30) {
        for (let k = 0; k < 30; k++) phys.step();
        process(30 * C.dt, true);
        self.postMessage({ t: 'progress', p: i / total, text: 'メダルを敷き詰め中…' });
      }
    }
    ready = true;
    last = performance.now();
    post();
    self.postMessage({ t: 'ready' });
    setInterval(loop, 4);
  } else if (m.t === 'launch') {
    launchQ.push(m.u);
  } else if (m.t === 'add') {
    phys.addCoin(m.p, m.q, m.v, m.av, m.kind);
  } else if (m.t === 'speed') {
    phys.pusherSpeed = m.v;
  } else if (m.t === 'serialize') {
    self.postMessage({ t: 'state', data: phys.serialize() });
  } else if (m.t === 'debug') {
    self.postMessage({ t: 'debug', list: phys.bodies.filter(o => o.onBoard).map(o => { const p = o.body.translation(); const b = wb(p); const v = o.body.linvel(); return { u: +b.u.toFixed(2), s: +b.s.toFixed(2), h: +b.h.toFixed(2), age: +o.age.toFixed(1), v: +Math.hypot(v.x, v.y, v.z).toFixed(2), sleep: o.body.isSleeping() }; }) });
  } else if (m.t === 'pause') {
    paused = m.v;
  }
};
