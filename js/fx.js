import * as THREE from 'three';
import * as TX from './textures.js';
import { C } from './config.js';

// パーティクル・紙吹雪・飛び散るメダル・LED パターン
export class FX {
  constructor(world) {
    this.world = world;
    const s = world.scene;
    // キラキラ
    const N = this.sparkN = 900;
    const geo = new THREE.BufferGeometry();
    this.sp = { pos: new Float32Array(N * 3), col: new Float32Array(N * 3), vel: new Float32Array(N * 3), life: new Float32Array(N), max: new Float32Array(N), base: new Float32Array(N * 3), i: 0 };
    geo.setAttribute('position', new THREE.BufferAttribute(this.sp.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.sp.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.sparkPts = new THREE.Points(geo, new THREE.PointsMaterial({ map: TX.sparkleSprite(), size: 0.75, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    this.sparkPts.frustumCulled = false;
    s.add(this.sparkPts);
    for (let i = 0; i < N; i++) this.sp.pos[i * 3 + 1] = -999;

    // 紙吹雪
    const CN = this.confN = 500;
    this.conf = { p: [], v: [], r: [], w: [], life: new Float32Array(CN) };
    const cm = this.confMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.28, 0.16), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, metalness: 0.6, roughness: 0.3, emissive: 0xffffff, emissiveIntensity: 0.25 }), CN);
    cm.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    cm.frustumCulled = false;
    const col = new THREE.Color();
    for (let i = 0; i < CN; i++) {
      this.conf.p.push(new THREE.Vector3(0, -999, 0)); this.conf.v.push(new THREE.Vector3()); this.conf.r.push(new THREE.Euler()); this.conf.w.push(new THREE.Vector3());
      cm.setColorAt(i, col.setHSL(Math.random(), 0.95, 0.6));
    }
    cm.count = 0;
    s.add(cm);
    this.confI = 0;

    // 飛び散るメダル (見た目だけ)
    const BN = this.burstN = 220;
    this.burst = { p: [], v: [], q: [], w: [], life: new Float32Array(BN) };
    const bm = this.burstMesh = new THREE.InstancedMesh(world.coinMesh.geometry, world.coinMesh.material, BN);
    bm.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    bm.frustumCulled = false;
    for (let i = 0; i < BN; i++) { this.burst.p.push(new THREE.Vector3(0, -999, 0)); this.burst.v.push(new THREE.Vector3()); this.burst.q.push(new THREE.Quaternion()); this.burst.w.push(new THREE.Vector3()); }
    bm.count = 0;
    s.add(bm);
    this.burstI = 0;

    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._one = new THREE.Vector3(1, 1, 1); this._v = new THREE.Vector3();

    // LED 状態
    this.ledFlash = { front: 0, laneC: 0, laneL: 0, laneR: 0, all: 0 };
    this.ledMode = 'idle';
  }

  sparkle(p, n = 12, color = [1, 0.8, 0.3], speed = 4, life = 0.8) {
    const sp = this.sp;
    for (let k = 0; k < n; k++) {
      const i = sp.i; sp.i = (sp.i + 1) % this.sparkN;
      sp.pos[i * 3] = p.x; sp.pos[i * 3 + 1] = p.y; sp.pos[i * 3 + 2] = p.z;
      const a = Math.random() * Math.PI * 2, b = Math.random() * Math.PI - Math.PI / 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      sp.vel[i * 3] = Math.cos(a) * Math.cos(b) * v; sp.vel[i * 3 + 1] = Math.abs(Math.sin(b)) * v + speed * 0.4; sp.vel[i * 3 + 2] = Math.sin(a) * Math.cos(b) * v;
      sp.life[i] = sp.max[i] = life * (0.6 + Math.random() * 0.6);
      const c = Array.isArray(color) ? color : color();
      sp.base[i * 3] = c[0]; sp.base[i * 3 + 1] = c[1]; sp.base[i * 3 + 2] = c[2];
    }
  }

  confetti(n = 200, origin) {
    for (let k = 0; k < n; k++) {
      const i = this.confI; this.confI = (this.confI + 1) % this.confN;
      const o = origin || { x: 0, y: 16, z: -6 };
      this.conf.p[i].set(o.x + (Math.random() - 0.5) * 14, o.y + Math.random() * 3, o.z + (Math.random() - 0.5) * 6 + 6);
      this.conf.v[i].set((Math.random() - 0.5) * 6, Math.random() * 4, (Math.random() - 0.5) * 3 + 2);
      this.conf.r[i].set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      this.conf.w[i].set((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12);
      this.conf.life[i] = 4 + Math.random() * 2;
    }
    this.confMesh.count = this.confN;
  }

  coinBurst(p, n = 40, power = 1) {
    for (let k = 0; k < n; k++) {
      const i = this.burstI; this.burstI = (this.burstI + 1) % this.burstN;
      this.burst.p[i].set(p.x + (Math.random() - 0.5) * 4, p.y, p.z + (Math.random() - 0.5));
      const a = Math.random() * Math.PI * 2;
      this.burst.v[i].set(Math.cos(a) * 5 * power, (12 + Math.random() * 12) * power, (4 + Math.random() * 8) * power);
      this.burst.q[i].setFromEuler(this._e.set(Math.random() * 6, Math.random() * 6, Math.random() * 6));
      this.burst.w[i].set((Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20);
      this.burst.life[i] = 3;
    }
    this.burstMesh.count = this.burstN;
  }

  update(dt, t) {
    // キラキラ
    const sp = this.sp;
    for (let i = 0; i < this.sparkN; i++) {
      if (sp.life[i] <= 0) continue;
      sp.life[i] -= dt;
      if (sp.life[i] <= 0) { sp.pos[i * 3 + 1] = -999; sp.col[i * 3] = sp.col[i * 3 + 1] = sp.col[i * 3 + 2] = 0; continue; }
      sp.vel[i * 3 + 1] -= 9 * dt;
      const drag = Math.exp(-dt * 2.2);
      sp.vel[i * 3] *= drag; sp.vel[i * 3 + 1] *= drag; sp.vel[i * 3 + 2] *= drag;
      sp.pos[i * 3] += sp.vel[i * 3] * dt; sp.pos[i * 3 + 1] += sp.vel[i * 3 + 1] * dt; sp.pos[i * 3 + 2] += sp.vel[i * 3 + 2] * dt;
      const k = sp.life[i] / sp.max[i];
      const tw = 0.6 + 0.4 * Math.sin(t * 40 + i);
      const a = k * tw * 2.2;
      sp.col[i * 3] = sp.base[i * 3] * a; sp.col[i * 3 + 1] = sp.base[i * 3 + 1] * a; sp.col[i * 3 + 2] = sp.base[i * 3 + 2] * a;
    }
    this.sparkPts.geometry.attributes.position.needsUpdate = true;
    this.sparkPts.geometry.attributes.color.needsUpdate = true;

    // 紙吹雪
    if (this.confMesh.count > 0) {
      let alive = 0;
      for (let i = 0; i < this.confN; i++) {
        const c = this.conf;
        if (c.life[i] > 0) {
          c.life[i] -= dt; alive++;
          c.v[i].y -= 6 * dt; c.v[i].multiplyScalar(Math.exp(-dt * 1.6));
          c.v[i].x += Math.sin(t * 3 + i) * dt * 3;
          c.p[i].addScaledVector(c.v[i], dt);
          c.r[i].x += c.w[i].x * dt; c.r[i].y += c.w[i].y * dt; c.r[i].z += c.w[i].z * dt;
          if (c.life[i] <= 0) c.p[i].y = -999;
        }
        this._q.setFromEuler(c.r[i]);
        this._m.compose(c.p[i], this._q, this._one);
        this.confMesh.setMatrixAt(i, this._m);
      }
      this.confMesh.instanceMatrix.needsUpdate = true;
      if (!alive) this.confMesh.count = 0;
    }
    // 飛び散るメダル
    if (this.burstMesh.count > 0) {
      let alive = 0;
      for (let i = 0; i < this.burstN; i++) {
        const b = this.burst;
        if (b.life[i] > 0) {
          b.life[i] -= dt; alive++;
          b.v[i].y -= 30 * dt;
          b.p[i].addScaledVector(b.v[i], dt);
          const w = b.w[i];
          this._q.setFromEuler(this._e.set(w.x * dt, w.y * dt, w.z * dt));
          b.q[i].multiply(this._q);
          if (b.life[i] <= 0 || b.p[i].y < -8) { b.life[i] = 0; b.p[i].y = -999; }
        }
        this._m.compose(b.p[i], b.q[i], this._one);
        this.burstMesh.setMatrixAt(i, this._m);
      }
      this.burstMesh.instanceMatrix.needsUpdate = true;
      if (!alive) this.burstMesh.count = 0;
    }
  }

  // ---------- LED ----------
  flash(group, v = 1) { this.ledFlash[group] = Math.max(this.ledFlash[group] || 0, v); }

  updateLeds(dt, t, st) {
    const w = this.world, G = w.ledGroups;
    for (const k in this.ledFlash) this.ledFlash[k] = Math.max(0, this.ledFlash[k] - dt * 2.2);
    const all = this.ledFlash.all;
    const hsl = (h, s, l) => { const c = this._c || (this._c = new THREE.Color()); c.setHSL(((h % 1) + 1) % 1, s, l); return c; };
    const set = (i, c, k = 1) => w.setLed(i, c.r * k, c.g * k, c.b * k);
    const mode = st.mode;

    // 液晶の周り
    G.ring.forEach((idx, i) => {
      const n = G.ring.length;
      let c, k = 1;
      if (mode === 'roulette') {
        const pos = ((st.rouletteAngle || 0) / (Math.PI * 2) * n % n + n) % n;
        const d = Math.min(Math.abs(i - pos), n - Math.abs(i - pos));
        c = hsl(0.12, 1, 0.55); k = d < 1.2 ? 3 : 0.15 + 0.15 * ((i + Math.floor(t * 8)) % 2);
      } else if (mode === 'reach') {
        c = hsl(0.0, 1, 0.5); k = ((i + Math.floor(t * 30)) % 6 < 3) ? 2.5 : 0.1;
      } else if (mode === 'jp') {
        c = hsl(0.13, 1, 0.6); k = (Math.floor(t * 14) % 2) ? 3 : 0.3;
      } else if (mode === 'fever') {
        c = hsl(i / n + t * 1.5, 1, 0.55); k = 2;
      } else if (mode === 'spin') {
        c = hsl(0.55 + i / n * 0.3, 1, 0.55); k = ((i + Math.floor(t * 20)) % 4 === 0) ? 2.6 : 0.4;
      } else {
        c = hsl(i / n + t * 0.08, 0.85, 0.55); k = 0.6 + 0.6 * Math.sin(t * 2 + i * 0.5) ** 2;
      }
      set(idx, c, k + all * 2);
    });
    // 側面
    for (const key of ['sideL', 'sideR']) {
      const arr = G[key];
      arr.forEach((idx, i) => {
        const n = arr.length;
        let c, k;
        if (mode === 'fever' || mode === 'jp') { c = hsl(i / n * 2 - t * 2, 1, 0.55); k = 2.2; }
        else if (mode === 'reach') { c = hsl(0, 1, 0.5); k = (Math.floor(t * 12) % 2) ? 2.2 : 0.2; }
        else { c = hsl(key === 'sideL' ? 0.88 : 0.53, 1, 0.55); k = 0.4 + 1.6 * Math.max(0, Math.sin((i / n) * 12 - t * 4)) ** 4; }
        set(idx, c, k + all * 2);
      });
    }
    // 前面
    const ff = this.ledFlash.front;
    G.front.forEach((idx, i) => {
      const n = G.front.length;
      let c, k;
      if (mode === 'fever' || mode === 'jp') { c = hsl(i / n - t * 1.2, 1, 0.55); k = 2; }
      else { c = hsl(0.11, 1, 0.55); k = 0.35 + 0.5 * Math.sin(t * 1.5 + i * 0.35) ** 2; }
      if (ff > 0) { const d = Math.abs(i - (n - 1) / 2) / n; k += ff * 3 * Math.max(0, 1 - d * 1.5); c = c.clone().lerp(new THREE.Color(1, 0.95, 0.7), ff); }
      set(idx, c, k + all * 2);
    });
    // レーン
    const lanes = [['laneC', 0.5], ['laneL', 0.92], ['laneR', 0.92]];
    for (const [g, h] of lanes) {
      const f = this.ledFlash[g];
      const c = hsl(h, 1, 0.55 + f * 0.3);
      set(G[g][0], c, 0.8 + 0.4 * Math.sin(t * 6) + f * 5);
    }
    w.ledMesh.instanceColor.needsUpdate = true;

    // 帯状 LED
    const strip = w.pusherStrip.material.color, strip2 = w.pusherStrip2.material.color;
    if (mode === 'fever' || mode === 'jp') { strip.setHSL((t * 0.8) % 1, 1, 0.55).multiplyScalar(2.2); strip2.setHSL((t * 0.8 + 0.5) % 1, 1, 0.55).multiplyScalar(2); }
    else { strip.setHSL(0.83, 1, 0.55).multiplyScalar(1.4 + Math.sin(t * 2) * 0.4); strip2.setHSL(0.53, 1, 0.55).multiplyScalar(1.2); }
    w.chuteGlow.material.color.setRGB(1, 0.65, 0.2).multiplyScalar(0.7 + ff * 1.6);
    // 色付きライト
    const fv = mode === 'fever' || mode === 'jp';
    w.pinkL.intensity = 60 + (fv ? 40 * Math.sin(t * 8) : 0) + all * 80;
    w.cyanL.intensity = 60 + (fv ? 40 * Math.cos(t * 8) : 0) + all * 80;
    if (fv) { w.pinkL.color.setHSL((t * 0.5) % 1, 1, 0.6); w.cyanL.color.setHSL((t * 0.5 + 0.5) % 1, 1, 0.6); }
    else if (mode === 'reach') { w.pinkL.color.setRGB(1, 0.1, 0.15); w.cyanL.color.setRGB(1, 0.1, 0.15); }
    else { w.pinkL.color.set(0xff3fa4); w.cyanL.color.set(0x3fd8ff); }
    w.goldL.intensity = 40 + ff * 60 + all * 120;
  }
}
