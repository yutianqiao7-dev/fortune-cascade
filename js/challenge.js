// JP チャレンジ
//  STAGE 1・2: 穴のあいた回る円盤。ボールは穴の上を転がり、ふちに引っかかるとグラグラ揺れて「入るか、こぼれるか」でじらす
//  FINAL     : すり鉢。ボールはぐるぐる回りながら真ん中へ落ちていく。途中の穴に吸われずに真ん中まで行けば JP 穴のふちで最後の勝負
const TAU = Math.PI * 2;
const wrap = a => ((a % TAU) + TAU) % TAU;
const R = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const good = v => v === 'NEXT' || v === 'JP';

export const STAGES = [
  { name: 'STAGE 1', kind: 'ring', holes: ['NEXT', 5, 10, 'NEXT', 5, 20, 'NEXT', 10], spin: 0.5, color: [200, 255], upgrade: 0.3 },
  { name: 'STAGE 2', kind: 'ring', holes: ['NEXT', 20, 40, 'NEXT', 30, 'NEXT', 20, 80], spin: -0.65, color: [280, 320], upgrade: 0.3, shutter: true },
  {
    name: 'FINAL', kind: 'funnel', color: [40, 0],
    rings: [
      { r: 0.84, holes: [30, 50, 30, 80, 30, 50], spin: 0.35 },
      { r: 0.62, holes: [100, 50, 150, 50, 100], spin: -0.5 },
      { r: 0.4, holes: [200, 100, 300, 100], spin: 0.7 },
    ],
  },
];
const RING_R = 0.7;          // 円盤の穴が並ぶ半径
const HOLE = 0.078;          // 穴の大きさ (円盤の半径に対する比)
const CENTER_R = 0.16;       // ここまで来たら JP 穴のふち
const JP_LEVEL_P = [0.33, 0.47, 0.65];   // JP チャンスランプの数ごとの、JP 穴に落ちる確率

export class Challenge {
  constructor(audio) {
    this.audio = audio;
    this.active = false;
    this.saves = 0;
    this.disc = 0;
  }

  // onResult(kind, value): kind = 'medals' | 'jp' | 'save' (救済を 1 つ使った)
  start(reason, onResult) {
    this.active = true;
    this.reason = reason;
    this.onResult = onResult;
    this.time = 0;
    this.ts = 1; this.zoom = 1; this.hbT = 0;
    this.pops = [];
    this.flash = 0; this.shake = 0;
    this.jpLevel = 0;
    this.rings = null;
    this.enterStage(0);
  }

  get st() { return STAGES[this.stage]; }
  get isFunnel() { return this.st.kind === 'funnel'; }

  enterStage(i, retry = false) {
    this.stage = i;
    const st = STAGES[i];
    this.isRetry = retry;
    this.retry = false;
    if (st.kind === 'ring') {
      if (!retry) { this.holes = st.holes.slice(); this.upgraded = -1; }
      this.N = this.holes.length;
      this.seg = TAU / this.N;
      this.discW = st.spin;
      this.shutPh = this.holes.map(() => R(0, TAU));
    } else {
      if (!retry) this.rings = st.rings.map(r => ({ ...r, holes: r.holes.slice(), rot: R(0, TAU) }));
      this.discW = 0.25;
    }
    this.phase = 'intro'; this.phaseT = 0;
    this.ball = { th: -Math.PI / 2, r: 1, v: 0, w: 0, z: 0, bounce: 0, scale: 1, wob: 0 };
    this.hit = null;
    this.tt = null;
    this.teeters = 0;
    this.audio.stageIntro(i);
  }

  pop(txt, col, size = 84) { this.pops.push({ txt, col, size, t: 0 }); }

  get waitingPress() { return this.active && (this.phase === 'aim' || this.phase === 'teeter' || this.phase === 'rim'); }

  press() {
    if (!this.active) return false;
    if (this.phase === 'teeter' || this.phase === 'rim') {
      const tt = this.tt;
      tt.fill = Math.min(1, tt.fill + 0.075);
      tt.kick = 1;
      this.audio.rescueTap(tt.fill);
      return true;
    }
    if (this.phase !== 'aim') return false;
    const b = this.ball;
    this.phaseT = 0;
    this.audio.challengeShoot();
    this.audio.rollStart();
    if (this.isFunnel) {
      this.phase = 'spiral';
      b.drift = R(0.9, 1.15);
    } else {
      this.phase = 'roll';
      b.w = R(6.4, 7.6);
      this.rollK = R(0.32, 0.42);
    }
    return true;
  }

  // ---- STAGE 1・2: 格上げチャンス (光が穴を走って、止まった穴が NEXT になる) ----
  startUpgrade() {
    const plain = [];
    for (let i = 0; i < this.N; i++) if (!good(this.holes[i])) plain.push(i);
    const ok = plain.length > 0 && Math.random() < this.st.upgrade;
    const target = ok ? plain[(Math.random() * plain.length) | 0] : (Math.random() * this.N) | 0;
    const pos = (Math.random() * this.N) | 0;
    this.up = { pos, ok: ok && !good(this.holes[target]), left: this.N + ((target - pos) % this.N + this.N) % this.N, stepT: 0, done: false, doneT: 0 };
    this.phase = 'upgrade'; this.phaseT = 0;
  }

  // ---- FINAL: JP チャンスランプ (1 つずつ点くかどうかでじらす) ----
  startLamps() {
    this.lamp = { n: 1, t: 0, done: false };
    this.jpLevel = 0;
    this.phase = 'lamps'; this.phaseT = 0;
    this.audio.lampOn(1);
  }

  shutterOpen(i) {
    if (!this.st.shutter || !good(this.holes[i])) return 1;
    // 0..1 (1 = 開いている)
    return clamp(Math.sin(this.time * 2.4 + this.shutPh[i]) * 2.2 + 0.4, 0, 1);
  }

  update(dt, auto) {
    if (!this.active) return;
    const b = this.ball;
    // ---- スローモーション: 入るかどうかの瞬間 ----
    let tsT = 1;
    if (this.phase === 'teeter') tsT = this.tt.good || this.isFunnel ? 0.5 : 0.65;
    else if (this.phase === 'rim') tsT = 0.45;
    else if (this.phase === 'run' && Math.abs(b.v) < 2.6) {
      const nx = this.nextHole();
      if (nx && good(this.holes[nx.i]) && nx.d < this.seg * 0.75) tsT = 0.55;
    } else if (this.phase === 'spiral' && b.r < 0.3) tsT = 0.7;
    else if (this.phase === 'sink' && this.hit && good(this.hit.v)) tsT = 0.6;
    this.ts += (tsT - this.ts) * Math.min(1, dt * 6);
    this.zoom += ((this.ts < 0.85 ? 1.28 : 1) - this.zoom) * Math.min(1, dt * 3);
    if (this.ts < 0.8) {
      this.hbT -= dt;
      if (this.hbT <= 0) { this.hbT = this.ts < 0.5 ? 0.5 : 0.65; this.audio.heartbeat(); }
    } else this.hbT = 0;
    const rdt = dt;
    dt *= this.ts;

    this.time += dt;
    this.phaseT += dt;
    this.disc += this.discW * dt;
    if (this.rings && this.isFunnel) for (const r of this.rings) r.rot += r.spin * dt;
    for (const p of this.pops) p.t += rdt;
    this.pops = this.pops.filter(p => p.t < 1.3);
    this.flash = Math.max(0, this.flash - rdt * 2);
    this.shake = Math.max(0, this.shake - rdt * 3);
    b.bounce = Math.max(0, b.bounce - dt * 5);

    switch (this.phase) {
      case 'intro':
        b.th = -Math.PI / 2; b.r = 1;
        if (this.phaseT > 1.7) {
          if (this.isRetry) { this.phase = 'aim'; this.phaseT = 0; }
          else if (this.isFunnel) this.startLamps();
          else this.startUpgrade();
        }
        break;
      case 'upgrade': this.updUpgrade(dt); break;
      case 'lamps': this.updLamps(dt); break;
      case 'aim':
        b.w = 4.2; b.r = 1;
        b.th += b.w * dt;
        if (this.phaseT > (auto ? 1.6 : 7)) this.press();
        break;
      case 'roll': {
        // 外周を転がって減速 → 円盤の穴の列へ降りる
        b.w -= (b.w * this.rollK + 0.35) * dt;
        b.th += b.w * dt;
        const fall = clamp((3.6 - b.w) / 0.9, 0, 1);
        b.r = 1 - fall * (1 - RING_R);
        b.z = Math.sin(fall * Math.PI) * 0.04;
        this.audio.rollUpdate(Math.max(0, b.w / 7), 1);
        if (fall >= 1) {
          this.phase = 'run'; this.phaseT = 0;
          b.psi = wrap(b.th - this.disc);
          b.v = b.w - this.discW + R(0.3, 1.6);
          this.audio.discLand();
        }
        break;
      }
      case 'run': this.updRun(dt); break;
      case 'spiral': this.updSpiral(dt); break;
      case 'teeter': this.updTeeter(dt, auto); break;
      case 'rim': this.updRim(dt, auto); break;
      case 'fling': this.updFling(dt); break;
      case 'sink': {
        const p = Math.min(1, this.phaseT / 0.45);
        b.scale = 1 - p * 0.7;
        this.placeOnHole(0);
        if (p >= 1) {
          this.audio.dropIn(good(this.hit.v));
          this.phase = 'result'; this.phaseT = 0;
          this.resolve();
        }
        break;
      }
      case 'result':
        this.placeOnHole(0);
        if (this.phaseT > this.resultDur) {
          if (this.next) this.enterStage(this.stage + 1);
          else if (this.retry) { this.enterStage(this.stage, true); this.pop('RETRY!', '#5fffb8'); }
          else { this.phase = 'outro'; this.phaseT = 0; }
        }
        break;
      case 'outro':
        if (this.phaseT > 0.6) this.active = false;
        break;
    }
  }

  updUpgrade(dt) {
    const u = this.up, b = this.ball;
    b.th = -Math.PI / 2; b.r = 1;
    if (!u.done) {
      u.stepT -= dt;
      while (u.stepT <= 0 && !u.done) {
        u.pos = (u.pos + 1) % this.N; u.left--;
        this.audio.upgradeTick(u.left);
        if (u.left <= 0) {
          u.done = true;
          if (u.ok) {
            this.holes[u.pos] = 'NEXT';
            this.upgraded = u.pos;
            this.pop('NEXT 穴 追加!', '#ffe14a');
            this.flash = 0.8;
          }
          this.audio.upgrade(u.ok);
        } else u.stepT += u.left > 6 ? 0.05 : 0.07 + (6 - u.left) * (6 - u.left) * 0.014;
      }
    } else {
      u.doneT += dt;
      if (u.doneT > (u.ok ? 1.4 : 0.6)) { this.phase = 'aim'; this.phaseT = 0; }
    }
  }

  updLamps(dt) {
    const L = this.lamp, b = this.ball;
    b.th = -Math.PI / 2; b.r = 1;
    L.t += dt;
    if (L.done) { if (L.t > 1.2) { this.phase = 'aim'; this.phaseT = 0; } return; }
    // 次のランプがチカチカ → 点くか消えるか
    if (L.t > 1.5) {
      const p = L.n === 1 ? 0.5 : 0.35;
      if (L.n < 3 && Math.random() < p) {
        L.n++; this.jpLevel = L.n - 1; L.t = 0;
        this.audio.lampOn(L.n);
        this.flash = 0.5;
        this.pop(L.n === 3 ? 'MAX!!' : 'LEVEL UP!', L.n === 3 ? '#ff3060' : '#ffd24a');
        if (L.n === 3) { L.done = true; L.t = 0; }
      } else {
        L.done = true; L.t = 0;
        this.audio.lampMiss();
      }
    } else if (Math.floor(L.t * 12) !== Math.floor((L.t - dt) * 12)) this.audio.lampTick();
  }

  // 円盤で、ボールの進む先にある一番近い穴
  nextHole() {
    const b = this.ball;
    if (b.psi == null) return null;
    const u = wrap(b.psi) / this.seg - 0.5;
    const n = b.v >= 0 ? Math.ceil(u) : Math.floor(u);
    const i = ((n % this.N) + this.N) % this.N;
    return { i, d: Math.abs(n - u) * this.seg };
  }

  updRun(dt) {
    const b = this.ball, seg = this.seg;
    b.v -= (b.v * 0.2 + Math.sign(b.v) * 0.12) * dt;
    if (Math.abs(b.v) < 0.5) b.v = Math.sign(b.v || 1) * 0.5;
    const prev = b.psi;
    b.psi += b.v * dt;
    b.th = b.psi + this.disc;
    b.r = RING_R;
    this.audio.rollUpdate(Math.min(1, Math.abs(b.v) / 5), 0.7);
    // 穴の真上を通ったか
    const u0 = prev / seg - 0.5, u1 = b.psi / seg - 0.5;
    if (Math.floor(u0) !== Math.floor(u1)) {
      const n = b.v > 0 ? Math.floor(u1) : Math.floor(u0);
      const i = ((n % this.N) + this.N) % this.N;
      this.onRingHole(i);
    }
  }

  onRingHole(i) {
    const b = this.ball, v = this.holes[i], s = Math.abs(b.v);
    // シャッターが閉じていたら通り過ぎるだけ
    if (this.shutterOpen(i) < 0.5) {
      this.audio.shutter();
      b.bounce = 1;
      if (s < 2.8) this.pop('ガシャン!', '#9ab0ff', 60);
      return;
    }
    let p = Math.pow(clamp((3.0 - s) / 2.4, 0, 1), 2);
    if (good(v)) p = Math.min(1, p * 1.3 + 0.08);       // 当たりの穴ほど引っかかる (じらし)
    if (s < 0.7) p = 1;
    if (Math.random() < p) this.startTeeter({ kind: 'ring', i, v });
    else { this.audio.pocketClick(Math.min(1, s / 4), true); b.bounce = 1; }
  }

  // ---- FINAL: すり鉢をぐるぐる ----
  updSpiral(dt) {
    const b = this.ball;
    b.r -= (0.042 + 0.05 * (1 - b.r)) * b.drift * dt;
    b.w = 2.7 / Math.sqrt(Math.max(0.15, b.r));
    const prevTh = b.th;
    b.th += b.w * dt;
    this.audio.rollUpdate(Math.min(1, b.w / 7), 1.2 - b.r * 0.5);
    for (let k = 0; k < this.rings.length; k++) {
      const ring = this.rings[k];
      if (Math.abs(b.r - ring.r) > 0.05) continue;
      const n = ring.holes.length, sg = TAU / n;
      // 回る輪に対する相対角で、穴の真上を通ったか
      const u0 = wrap(prevTh - (ring.rot - ring.spin * dt)) / sg - 0.5;
      const u1 = u0 + (b.w - ring.spin) * dt / sg;
      if (Math.floor(u0) !== Math.floor(u1)) {
        const j = ((Math.floor(u1) % n) + n) % n;
        if (Math.random() < 0.18) { this.startTeeter({ kind: 'funnel', k, i: j, v: ring.holes[j] }); return; }
        this.audio.pocketClick(0.5, true); b.bounce = 0.8;
      }
    }
    if (b.r <= CENTER_R) {
      // JP 穴のふちに到達
      this.phase = 'rim'; this.phaseT = 0;
      this.tt = { kind: 'center', v: 'JP', good: true, t: 0, dur: R(3.0, 4.0), fill: 0, kick: 0, spinW: 9 };
      this.pop('JP!?', '#ff3060', 110);
      this.audio.teeterStart(true);
      this.shake = 0.6;
    }
  }

  // ---- 穴のふちでグラグラ ----
  startTeeter(hole) {
    const b = this.ball;
    const isGood = good(hole.v);
    this.teeters++;
    this.tt = { ...hole, good: isGood, t: 0, fill: 0, kick: 0, s: Math.abs(b.v || 0), dir: Math.sign(b.v || 1),
      dur: isGood ? R(1.8, 3.0) : R(1.0, 1.9) };
    this.phase = 'teeter'; this.phaseT = 0;
    this.placeOnHole(0);
    this.audio.teeterStart(isGood);
    this.pop(isGood ? '入れ!!' : 'あぶない!!', isGood ? '#ff4fa8' : '#6ab8ff', isGood ? 96 : 80);
  }

  // 穴の中心の角度 (いまの回転込み)
  holeAngle(h) {
    if (h.kind === 'ring') return this.disc + (h.i + 0.5) * this.seg;
    const ring = this.rings[h.k];
    return ring.rot + (h.i + 0.5) * TAU / ring.holes.length;
  }
  holeRadius(h) { return h.kind === 'ring' ? RING_R : this.rings[h.k].r; }

  // ボールを穴の上に置く (wob: 揺れ, -1..1)
  placeOnHole(wob) {
    const h = this.hit || this.tt;
    if (!h) return;
    const b = this.ball;
    if (h.kind === 'center') { if (this.hit) { b.r = 0; b.th = 0; } return; }
    const r = this.holeRadius(h);
    b.r = r;
    b.th = this.holeAngle(h) + wob * (HOLE * 0.75) / r;
    if (h.kind === 'ring') b.psi = b.th - this.disc;
  }

  updTeeter(dt, auto) {
    const tt = this.tt, b = this.ball;
    tt.t += dt;
    if (auto) tt.fill = Math.min(1, tt.fill + dt * 0.3);
    tt.kick = Math.max(0, tt.kick - dt * 8);
    // 揺れ: 速くなったり止まりかけたりしてじらす
    const env = 0.55 + 0.45 * Math.sin(tt.t * 1.7 + 0.5);
    const wob = Math.sin(tt.t * TAU * 3.2) * env;
    if (Math.sign(wob) !== Math.sign(b.wob || 0) && env > 0.3) this.audio.teeterTick(env);
    b.wob = wob;
    this.placeOnHole(wob);
    b.z = Math.abs(wob) * 0.012;
    if (tt.t < tt.dur) return;
    // 入るか、こぼれるか
    let pDrop;
    const slow = tt.s < 0.7 && tt.kind === 'ring';
    if (tt.good) pDrop = (slow ? 0.55 : 0.32) + 0.2 * tt.fill;
    else pDrop = tt.kind === 'funnel' ? 0.34 - 0.14 * tt.fill : (slow ? 0.8 : 0.55) - 0.25 * tt.fill;
    if (this.teeters > 6) pDrop = 1;
    if (Math.random() < pDrop) {
      this.hit = tt;
      this.phase = 'sink'; this.phaseT = 0;
      b.wob = 0;
      if (tt.good) { this.flash = 1; this.shake = 0.5; }
    } else {
      // こぼれた
      this.audio.popOut();
      b.bounce = 1.4; b.z = 0;
      this.pop(tt.good ? 'あぁっ…' : 'セーフ!', tt.good ? '#c0a0ff' : '#5fffb8', 70);
      if (tt.kind === 'ring') {
        b.v = tt.dir * Math.max(0.95, tt.s * 0.75 + R(0, 0.6));
        if (Math.random() < 0.25) b.v = -b.v * 0.7;
        b.psi = this.holeAngle(tt) - this.disc + Math.sign(b.v) * (HOLE / RING_R) * 1.1;
        this.phase = 'run';
      } else {
        b.r = this.rings[tt.k].r - 0.055;
        b.th = this.holeAngle(tt) + 0.12;
        this.phase = 'spiral';
      }
      this.phaseT = 0;
      this.tt = null;
    }
  }

  // JP 穴のふち: ぐるぐる回ってから、ふちで止まりかけてじらす
  updRim(dt, auto) {
    const tt = this.tt, b = this.ball;
    tt.t += dt;
    if (auto) tt.fill = Math.min(1, tt.fill + dt * 0.25);
    tt.kick = Math.max(0, tt.kick - dt * 8);
    const p = tt.t / tt.dur;
    tt.spinW = 9 * Math.pow(1 - Math.min(1, p), 1.6) + 0.4;
    b.th += tt.spinW * dt;
    b.r = CENTER_R * (1 - 0.25 * p) + Math.sin(tt.t * 23) * 0.006 * p;
    b.z = Math.abs(Math.sin(tt.t * 11)) * 0.01 * p;
    this.audio.rollUpdate(Math.min(1, tt.spinW / 8), 1.5);
    if (p > 0.6 && Math.floor(tt.t * 5) !== Math.floor((tt.t - dt) * 5)) this.audio.teeterTick(p);
    if (tt.t < tt.dur) return;
    this.audio.rollStop();
    if (Math.random() < JP_LEVEL_P[this.jpLevel] + 0.08 * tt.fill) {
      this.hit = { kind: 'center', v: 'JP' };
      this.phase = 'sink'; this.phaseT = 0;
      this.flash = 1.2; this.shake = 1;
    } else {
      // 弾かれて内側の輪の穴へ
      const k = this.rings.length - 1, ring = this.rings[k];
      const j = (Math.random() * ring.holes.length) | 0;
      this.fl = { k, i: j, v: ring.holes[j], th0: b.th, r0: b.r, t: 0 };
      this.tt = null;
      this.phase = 'fling'; this.phaseT = 0;
      this.pop('弾かれた!!', '#9a8ac0', 80);
      this.audio.popOut();
      this.shake = 0.8;
    }
  }

  updFling(dt) {
    const f = this.fl, b = this.ball;
    f.t += dt;
    const p = Math.min(1, f.t / 0.9), e = p * p * (3 - 2 * p);
    const h = { kind: 'funnel', k: f.k, i: f.i };
    let a1 = this.holeAngle(h);
    while (a1 < f.th0) a1 += TAU;
    b.th = f.th0 + (a1 - f.th0) * e;
    b.r = f.r0 + (this.rings[f.k].r - f.r0) * e;
    b.z = Math.sin(p * Math.PI) * 0.15;
    if (p >= 1) {
      b.z = 0;
      this.hit = { ...h, v: f.v, good: false };
      this.phase = 'sink'; this.phaseT = 0;
    }
  }

  resolve() {
    this.audio.rollStop();
    const v = this.hit.v;
    this.next = false;
    if (v === 'NEXT') {
      this.next = true;
      this.resultDur = 2.4;
      this.audio.nextStage(this.stage);
      this.flash = 1;
    } else if (v === 'JP') {
      this.resultDur = 3.4;
      this.flash = 1.2;
      this.onResult('jp', 0);
    } else {
      this.resultDur = 2.6;
      this.flash = 0.5;
      // FINAL で外れても SAVE があれば、メダルの代わりにもう一度
      if (this.saves > 0 && this.isFunnel) {
        this.saves--;
        this.retry = true;
        this.resultDur = 3.2;
        this.onResult('save', 0);
        this.audio.saveUse();
      } else this.onResult('medals', v);
    }
  }

  // ---------- 描画 (液晶キャンバス 1280x652) ----------
  draw(g, W, H, t, jpPool) {
    const st = this.st;
    const cx = W / 2, cy = 392;
    const RX = 440, k = 0.43;
    this.cx = cx; this.cy = cy; this.RX = RX; this.ky = k;
    const b = this.ball;
    const [bx, by] = this.P(b.th, b.r);

    // 寄り + 揺れ
    const fx = cx + (bx - cx) * 0.7, fy = cy + (by - cy) * 0.7;
    const sh = this.shake * 14;
    g.save();
    g.translate(fx + R(-sh, sh), fy + R(-sh, sh)); g.scale(this.zoom, this.zoom); g.translate(-fx, -fy);

    // 背景のスポットライト
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) {
      const a = t * 0.6 + i * TAU / 6;
      const x = cx + Math.cos(a) * 520;
      const gr = g.createLinearGradient(x, 0, cx, cy);
      gr.addColorStop(0, `hsla(${(st.color[0] + i * 25) % 360},100%,60%,0.14)`); gr.addColorStop(1, 'hsla(0,0%,0%,0)');
      g.fillStyle = gr;
      g.beginPath(); g.moveTo(x - 40, -10); g.lineTo(x + 40, -10); g.lineTo(cx + 60, cy); g.lineTo(cx - 60, cy); g.fill();
    }
    g.restore();

    // 器の外側 (金の縁)
    g.save();
    g.translate(cx, cy);
    for (let i = 14; i >= 0; i--) {
      g.save(); g.translate(0, i * 2.2); g.scale(1, k);
      g.beginPath(); g.arc(0, 0, RX * 1.1, 0, TAU);
      g.fillStyle = i === 0 ? '#ffe9a8' : `rgb(${120 - i * 5},${70 - i * 3},${10})`;
      g.fill(); g.restore();
    }
    g.scale(1, k);
    const rim = g.createRadialGradient(0, 0, RX * 0.9, 0, 0, RX * 1.1);
    rim.addColorStop(0, '#6a3c00'); rim.addColorStop(0.5, '#ffd56a'); rim.addColorStop(1, '#8a5200');
    g.fillStyle = rim; g.beginPath(); g.arc(0, 0, RX * 1.1, 0, TAU); g.fill();
    g.restore();
    // 縁のランプ
    const L = 36;
    const tense = this.ts < 0.85;
    for (let i = 0; i < L; i++) {
      const a = i / L * TAU;
      const [x, y] = this.P(a, 1.065, true);
      const on = tense ? Math.floor(t * 6) % 2 === 0 : this.phase === 'aim' ? (Math.floor(t * 14) + i) % 6 < 2 : this.phase === 'result' ? Math.floor(t * 8) % 2 === 0 : (Math.floor(t * 6) + i) % 3 === 0;
      g.fillStyle = on ? (tense ? '#ff3050' : `hsl(${(st.color[0] + i * 10 + t * 120) % 360},100%,75%)`) : '#4a2a10';
      g.shadowColor = g.fillStyle; g.shadowBlur = on ? 14 : 0;
      g.beginPath(); g.ellipse(x, y, 7, 5.6, 0, 0, TAU); g.fill();
    }
    g.shadowBlur = 0;

    if (st.kind === 'ring') this.drawRing(g, t); else this.drawFunnel(g, t);
    this.drawBall(g, t);
    g.restore();   // 寄りここまで

    // 張りつめた瞬間: 赤い縁どり + 鼓動
    if (this.ts < 0.9) {
      const k2 = Math.min(1, (0.9 - this.ts) / 0.45);
      const beat = this.hbT > 0.35 ? Math.min(1, (this.hbT - 0.35) / 0.15) : 0;
      const vg = g.createRadialGradient(cx, H / 2, H * 0.32, cx, H / 2, W * 0.62);
      vg.addColorStop(0, 'rgba(255,0,40,0)'); vg.addColorStop(1, `rgba(255,0,40,${0.35 * k2 + 0.25 * beat * k2})`);
      g.fillStyle = vg; g.fillRect(0, 0, W, H);
    }
    this.drawHud(g, W, H, t, jpPool);
  }

  // 円盤 / すり鉢の上の点 → 画面 (すり鉢は真ん中ほど低く見せる)
  P(a, r, flat) {
    const depth = (!flat && this.isFunnel) ? Math.pow(1 - Math.min(1, r), 1.4) * 60 : 0;
    return [this.cx + Math.cos(a) * r * this.RX, this.cy + Math.sin(a) * r * this.RX * this.ky + depth];
  }

  drawHoleShape(g, x, y, rr, col, glow, open = 1) {
    const RX = this.RX, k = this.ky;
    const hx = rr * RX, hy = rr * RX * k;
    // 光る縁
    g.save();
    g.shadowColor = col; g.shadowBlur = glow;
    g.fillStyle = col;
    g.beginPath(); g.ellipse(x, y, hx * 1.28, hy * 1.32, 0, 0, TAU); g.fill();
    g.restore();
    g.fillStyle = '#ffe08a';
    g.beginPath(); g.ellipse(x, y, hx * 1.1, hy * 1.12, 0, 0, TAU); g.fill();
    // 穴の中 (暗い)
    const hg = g.createRadialGradient(x, y + hy * 0.3, 1, x, y, hx);
    hg.addColorStop(0, '#000'); hg.addColorStop(0.7, '#08020f'); hg.addColorStop(1, '#3a2050');
    g.fillStyle = hg;
    g.beginPath(); g.ellipse(x, y, hx, hy, 0, 0, TAU); g.fill();
    // シャッター
    if (open < 1) {
      const w = hx * 2 * (1 - open);
      g.save();
      g.beginPath(); g.ellipse(x, y, hx * 1.02, hy * 1.02, 0, 0, TAU); g.clip();
      const sg = g.createLinearGradient(0, y - hy, 0, y + hy); sg.addColorStop(0, '#d8dce8'); sg.addColorStop(1, '#5a6070');
      g.fillStyle = sg; g.fillRect(x - hx, y - hy, w, hy * 2);
      g.fillStyle = 'rgba(0,0,0,0.35)';
      for (let s = 0; s < 4; s++) g.fillRect(x - hx, y - hy + (s + 0.5) * hy * 0.5, w, 1.5);
      g.restore();
    }
  }

  drawRing(g, t) {
    const cx = this.cx, cy = this.cy, RX = this.RX, k = this.ky;
    const N = this.N, seg = this.seg;
    // 円盤
    g.save(); g.translate(cx, cy + 6); g.scale(1, k);
    g.fillStyle = '#1a0a30'; g.beginPath(); g.arc(0, 14, RX * 0.98, 0, TAU); g.fill();
    for (let i = 0; i < N; i++) {
      const a0 = this.disc + i * seg, a1 = a0 + seg;
      const v = this.holes[i];
      const col = good(v) ? (i === this.upgraded ? `hsl(${(t * 200) % 360},80%,40%)` : '#7a0a48') : (i % 2 ? '#14286a' : '#1c1458');
      g.beginPath(); g.arc(0, 0, RX * 0.96, a0, a1); g.arc(0, 0, RX * 0.3, a1, a0, true); g.closePath();
      const sg = g.createRadialGradient(0, 0, RX * 0.3, 0, 0, RX * 0.96);
      sg.addColorStop(0, 'rgba(0,0,0,0.6)'); sg.addColorStop(0.5, col); sg.addColorStop(1, col);
      g.fillStyle = sg; g.fill();
      g.strokeStyle = 'rgba(255,224,138,0.5)'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(Math.cos(a0) * RX * 0.3, Math.sin(a0) * RX * 0.3); g.lineTo(Math.cos(a0) * RX * 0.96, Math.sin(a0) * RX * 0.96); g.stroke();
    }
    g.strokeStyle = '#ffe08a'; g.lineWidth = 6;
    g.beginPath(); g.arc(0, 0, RX * 0.96, 0, TAU); g.stroke();
    // 穴の列の溝
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = RX * HOLE * 1.6;
    g.beginPath(); g.arc(0, 0, RX * RING_R, 0, TAU); g.stroke();
    g.restore();
    // 穴と文字 (奥から手前へ)
    const order = [...Array(N).keys()].sort((a, b) => Math.sin(this.disc + (a + 0.5) * seg) - Math.sin(this.disc + (b + 0.5) * seg));
    for (const i of order) {
      const a = this.disc + (i + 0.5) * seg;
      const v = this.holes[i];
      const [x, y] = this.P(a, RING_R);
      const lit = (this.phase === 'upgrade' && i === this.up.pos) || (this.phase === 'result' && this.hit && this.hit.i === i && Math.floor(t * 10) % 2 === 0);
      const teet = this.phase === 'teeter' && this.tt && this.tt.i === i;
      const col = lit ? '#ffffff' : v === 'NEXT' ? '#ff4fa8' : '#4a8cff';
      this.drawHoleShape(g, x, y, HOLE, col, lit || teet ? 40 : good(v) ? 22 : 8, this.shutterOpen(i));
      // 文字は穴の内側に
      const [lx, ly] = this.P(a, 0.47);
      const s = 0.8 + Math.sin(a) * 0.16;
      g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `900 ${Math.round((v === 'NEXT' ? 28 : 36) * s)}px "Orbitron", sans-serif`;
      g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,0.75)'; g.strokeText(String(v), lx, ly);
      g.fillStyle = '#fff'; g.shadowColor = v === 'NEXT' ? '#ff4fa8' : '#6ab8ff'; g.shadowBlur = 12;
      g.fillText(String(v), lx, ly);
      g.restore();
    }
    // 中央のハブ
    g.save(); g.translate(cx, cy + 6); g.scale(1, k);
    const hub = g.createRadialGradient(-30, -40, 10, 0, 0, RX * 0.3);
    hub.addColorStop(0, '#fff8d8'); hub.addColorStop(0.5, '#ffc21f'); hub.addColorStop(1, '#6a3800');
    g.fillStyle = hub; g.beginPath(); g.arc(0, 0, RX * 0.28, 0, TAU); g.fill();
    g.restore();
    g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#4a1800'; g.font = '900 30px "Orbitron", sans-serif';
    g.fillText(this.st.name, cx, cy + 2);
    g.font = '900 16px "Orbitron", sans-serif'; g.fillText('JP CHALLENGE', cx, cy + 28);
    g.restore();
  }

  drawFunnel(g, t) {
    const cx = this.cx, RX = this.RX, k = this.ky;
    // すり鉢: 外から内へ、少しずつ低く・暗く
    const steps = 26;
    for (let s = 0; s <= steps; s++) {
      const r = 0.98 - s / steps * (0.98 - 0.1);
      const yc = this.P(0, r)[1];
      const l = 30 - s * 0.9;
      g.fillStyle = s % 2 ? `hsl(265,60%,${l}%)` : `hsl(275,55%,${l - 3}%)`;
      g.beginPath(); g.ellipse(cx, yc, r * RX, r * RX * k, 0, 0, TAU); g.fill();
    }
    // らせんの溝
    g.save(); g.strokeStyle = 'rgba(255,200,120,0.18)'; g.lineWidth = 2;
    for (let arm = 0; arm < 3; arm++) {
      g.beginPath();
      for (let q = 0; q <= 60; q++) {
        const r = 0.95 - q / 60 * 0.8, a = this.disc * 2 + arm * TAU / 3 + q * 0.18;
        const [x, y] = this.P(a, r);
        q ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.stroke();
    }
    g.restore();
    // 輪の穴 (奥から手前へ)
    const items = [];
    this.rings.forEach((ring, kk) => ring.holes.forEach((v, i) => {
      const a = ring.rot + (i + 0.5) * TAU / ring.holes.length;
      items.push({ kk, i, v, a, r: ring.r });
    }));
    items.sort((p, q) => this.P(p.a, p.r)[1] - this.P(q.a, q.r)[1]);
    for (const it of items) {
      const [x, y] = this.P(it.a, it.r);
      const rr = HOLE * (0.75 + 0.25 * it.r);
      const hot = (this.phase === 'teeter' && this.tt && this.tt.k === it.kk && this.tt.i === it.i) || (this.hit && this.hit.k === it.kk && this.hit.i === it.i);
      this.drawHoleShape(g, x, y, rr, hot ? '#ffffff' : it.v >= 200 ? '#ffb400' : it.v >= 100 ? '#ff5a8a' : '#4a8cff', hot ? 40 : 10);
      g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `900 ${Math.round(20 + it.r * 6)}px "Orbitron", sans-serif`;
      g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,0.85)';
      g.strokeText(String(it.v), x, y - rr * RX * k * 1.9);
      g.fillStyle = '#fff'; g.fillText(String(it.v), x, y - rr * RX * k * 1.9);
      g.restore();
    }
    // 真ん中の JP 穴
    const [jx, jy] = this.P(0, 0);
    const jr = 0.105;
    g.save();
    g.shadowColor = `hsl(${(t * 300) % 360},100%,60%)`; g.shadowBlur = 40 + 20 * Math.sin(t * 8);
    const jg = g.createRadialGradient(jx, jy, 2, jx, jy, jr * RX * 1.4);
    for (let i = 0; i <= 5; i++) jg.addColorStop(i / 5, `hsl(${(i * 60 + t * 300) % 360},100%,60%)`);
    g.fillStyle = jg; g.beginPath(); g.ellipse(jx, jy, jr * RX * 1.35, jr * RX * k * 1.4, 0, 0, TAU); g.fill();
    g.restore();
    g.fillStyle = '#ffe08a'; g.beginPath(); g.ellipse(jx, jy, jr * RX * 1.1, jr * RX * k * 1.12, 0, 0, TAU); g.fill();
    g.fillStyle = '#000'; g.beginPath(); g.ellipse(jx, jy, jr * RX, jr * RX * k, 0, 0, TAU); g.fill();
    g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '400 34px "Dela Gothic One", sans-serif';
    g.lineWidth = 7; g.strokeStyle = '#000'; g.strokeText('JP', jx, jy - 40);
    g.fillStyle = '#fff6b0'; g.shadowColor = '#ffcc00'; g.shadowBlur = 16; g.fillText('JP', jx, jy - 40);
    g.restore();
    // JP チャンスランプ (3 つ)
    for (let i = 0; i < 3; i++) {
      const x = jx + (i - 1) * 46, y = jy - 82;
      const lit = i <= this.jpLevel;
      const deciding = this.phase === 'lamps' && !this.lamp.done && i === this.lamp.n && Math.floor(t * 12) % 2 === 0;
      g.save();
      g.fillStyle = lit ? ['#ffd24a', '#ff8a2a', '#ff2050'][i] : deciding ? '#ffffff' : '#3a2040';
      g.shadowColor = g.fillStyle; g.shadowBlur = lit || deciding ? 24 : 0;
      g.beginPath(); g.arc(x, y, 15, 0, TAU); g.fill();
      g.restore();
    }
  }

  drawBall(g, t) {
    const b = this.ball;
    let [x, y0] = this.P(b.th, b.r);
    const tt = this.tt;
    if ((this.phase === 'teeter' || this.phase === 'rim') && tt) x += tt.kick * 6 * Math.sin(t * 90);
    const hop = (b.z + b.bounce * 0.02) * this.RX;
    const sinkY = this.phase === 'sink' ? (1 - b.scale) * 30 : 0;
    const y = y0 - hop + sinkY;
    const front = Math.sin(b.th);
    const depthS = this.isFunnel ? 0.7 + 0.3 * Math.min(1, b.r) : 1;
    const br = (34 + front * 6 * Math.min(1, b.r + 0.2)) * depthS * b.scale;
    if (b.scale > 0.35) {
      g.fillStyle = 'rgba(0,0,0,0.45)';
      g.beginPath(); g.ellipse(x + 4, y0 + br * 0.55, br * 1.05, br * 0.38, 0, 0, TAU); g.fill();
    }
    g.save();
    if (this.phase === 'sink') g.globalAlpha = Math.max(0, (b.scale - 0.3) / 0.7);
    const bg = g.createRadialGradient(x - br * 0.35, y - br * 0.45, br * 0.08, x, y, br);
    bg.addColorStop(0, '#ffffff'); bg.addColorStop(0.25, '#ffd0f0'); bg.addColorStop(0.6, '#c23fff'); bg.addColorStop(1, '#2a0a5a');
    g.fillStyle = bg; g.shadowColor = '#ff7ad8'; g.shadowBlur = 24;
    g.beginPath(); g.arc(x, y - br * 0.4, br, 0, TAU); g.fill();
    g.shadowBlur = 0;
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.beginPath(); g.ellipse(x - br * 0.35, y - br * 0.85, br * 0.22, br * 0.13, -0.5, 0, TAU); g.fill();
    g.restore();
    // 尾を引く光
    const fast = this.phase === 'roll' || this.phase === 'aim' || this.phase === 'spiral' || (this.phase === 'run' && Math.abs(b.v) > 2) || (this.phase === 'rim' && tt && tt.spinW > 3);
    if (fast) {
      const dirW = this.phase === 'run' ? Math.sign(b.v) : 1;
      g.save(); g.globalCompositeOperation = 'lighter';
      for (let i = 1; i <= 8; i++) {
        const [tx, ty] = this.P(b.th - i * 0.07 * dirW / Math.max(0.3, b.r), b.r);
        g.fillStyle = `rgba(255,120,220,${0.16 * (1 - i / 9)})`;
        g.beginPath(); g.arc(tx, ty - br * 0.4, br * (1 - i / 12), 0, TAU); g.fill();
      }
      g.restore();
    }
  }

  bigText(g, txt, x, y, size, col, sub) {
    g.save(); g.translate(x, y);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `400 ${size}px "Dela Gothic One", sans-serif`;
    g.lineWidth = size * 0.16; g.strokeStyle = '#1a0010'; g.strokeText(txt, 0, 0);
    const mg = g.createLinearGradient(0, -size / 2, 0, size / 2);
    mg.addColorStop(0, '#fff'); mg.addColorStop(0.55, col); mg.addColorStop(1, sub || '#5a0030');
    g.fillStyle = mg; g.shadowColor = col; g.shadowBlur = 24; g.fillText(txt, 0, 0);
    g.restore();
  }

  drawHud(g, W, H, t, jpPool) {
    const cx = W / 2;
    const st = this.st;
    // 進み具合
    g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < STAGES.length; i++) {
      const x = 90 + i * 70, y = 40;
      const done = i < this.stage, cur = i === this.stage;
      g.fillStyle = done ? '#ffd24a' : cur ? `hsl(${(t * 200) % 360},100%,65%)` : '#2a1840';
      g.shadowColor = g.fillStyle; g.shadowBlur = done || cur ? 14 : 0;
      g.beginPath(); g.arc(x, y, 18, 0, TAU); g.fill();
      g.shadowBlur = 0; g.fillStyle = done || cur ? '#2a0a00' : '#7a6a90';
      g.font = '900 18px "Orbitron", sans-serif'; g.fillText(i === 2 ? 'F' : String(i + 1), x, y + 1);
      if (i < 2) { g.fillStyle = '#5a4a70'; g.fillRect(x + 22, y - 2, 26, 4); }
    }
    g.restore();
    if (this.saves > 0) {
      g.save(); g.textAlign = 'left'; g.textBaseline = 'middle';
      g.font = '900 18px "Orbitron", sans-serif'; g.fillStyle = '#5fffb8'; g.fillText('SAVE', 300, 40);
      for (let i = 0; i < this.saves; i++) this.star(g, 375 + i * 32, 40, 13, '#5fffb8', t + i);
      g.restore();
    }

    const pulse = 1 + 0.07 * Math.sin(t * 12);
    if (this.phase === 'intro') {
      const a = Math.min(1, this.phaseT / 0.3), out = Math.max(0, (this.phaseT - 1.3) / 0.4);
      g.save(); g.globalAlpha = a * (1 - out);
      g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, this.cy - 80, W, 160);
      g.translate(cx, this.cy); g.scale(1 + (1 - a) * 1.5, 1 + (1 - a) * 1.5);
      this.bigText(g, st.name, 0, -10, 104, `hsl(${st.color[0]},100%,62%)`, `hsl(${st.color[1]},100%,40%)`);
      g.font = '700 26px "M PLUS Rounded 1c", sans-serif'; g.textAlign = 'center'; g.fillStyle = '#fff';
      const sub = this.stage === 0 ? 'ピンクの NEXT 穴に入れろ!' : this.stage === 1 ? 'NEXT 穴のシャッターに注意!' : `真ん中の JP 穴まで落ちろ!  JACKPOT ${Math.floor(jpPool)}`;
      g.fillText(sub, 0, 58);
      g.restore();
    } else if (this.phase === 'upgrade' && !this.up.done) {
      g.save(); g.translate(cx, 146); this.bigText(g, 'NEXT 穴 追加チャンス', 0, 0, 46, `hsl(${(t * 400) % 360},100%,70%)`); g.restore();
    } else if (this.phase === 'lamps') {
      g.save(); g.translate(cx, 146); this.bigText(g, `JP チャンス LEVEL ${this.jpLevel + 1}`, 0, 0, 48, ['#ffd24a', '#ff8a2a', '#ff2050'][this.jpLevel]); g.restore();
    } else if (this.phase === 'aim') {
      g.save(); g.translate(cx, 146); g.scale(pulse, pulse); this.bigText(g, 'タイミングよく PUSH!', 0, 0, 50, '#ff7ad8'); g.restore();
      g.save(); g.textAlign = 'right'; g.textBaseline = 'middle'; g.font = '700 22px "M PLUS Rounded 1c", sans-serif'; g.fillStyle = 'rgba(255,255,255,0.85)';
      g.fillText('クリック / スペースキーでボールを放つ', W - 28, 40);
      g.restore();
    } else if ((this.phase === 'teeter' || this.phase === 'rim') && this.tt) {
      const tt = this.tt;
      const msg = tt.kind === 'center' ? '連打で JP へ押し込め!!' : tt.good ? '連打で押し込め!!' : '連打でこらえろ!!';
      g.save(); g.translate(cx, 146); g.scale(pulse, pulse); this.bigText(g, msg, 0, 0, 50, tt.good ? '#ff3060' : '#4ab0ff'); g.restore();
      // ゲージ
      const gw = 620, gh = 30, gx = cx - gw / 2, gy = 602;
      const left = Math.max(0, 1 - tt.t / (tt.dur || 1));
      g.save();
      g.fillStyle = 'rgba(0,0,0,0.6)'; this.rr(g, gx - 6, gy - 6, gw + 12, gh + 12, 12); g.fill();
      const gg = g.createLinearGradient(gx, 0, gx + gw, 0);
      if (tt.good) { gg.addColorStop(0, '#ffcc00'); gg.addColorStop(0.6, '#ff5a00'); gg.addColorStop(1, '#ff0040'); }
      else { gg.addColorStop(0, '#60e0ff'); gg.addColorStop(1, '#3060ff'); }
      g.fillStyle = gg; g.shadowColor = tt.good ? '#ff4000' : '#40a0ff'; g.shadowBlur = 18;
      this.rr(g, gx, gy, Math.max(12, gw * tt.fill), gh, 8); g.fill();
      g.shadowBlur = 0;
      g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillRect(gx, gy + gh + 4, gw * left, 4);
      g.font = '900 20px "Orbitron", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
      g.fillText(`POWER ${Math.round(tt.fill * 100)}%`, cx, gy + gh / 2 + 1);
      g.restore();
    } else if (this.phase === 'result' && this.hit) {
      const v = this.hit.v, age = this.phaseT;
      const sc = age < 0.15 ? 0.4 + age / 0.15 * 0.7 : age < 0.3 ? 1.1 - (age - 0.15) * 0.66 : 1;
      g.save(); g.translate(cx, 150); g.scale(sc, sc);
      const txt = v === 'NEXT' ? 'NEXT STAGE!' : v === 'JP' ? 'JACKPOT!!' : this.retry ? `${v}…` : `+${v}`;
      if (v === 'JP') this.bigText(g, txt, 0, 0, 110, `hsl(${(t * 300) % 360},100%,65%)`);
      else this.bigText(g, txt, 0, 0, 88, v === 'NEXT' ? '#ff6fc0' : '#ffd24a', '#ff6a00');
      if (this.retry && age > 0.8) this.bigText(g, 'SAVE 発動! もう一回!', 0, 88, 46, '#5fffb8', '#006a40');
      g.restore();
    }
    // ポップ文字
    for (const p of this.pops) {
      const a = p.t < 0.12 ? p.t / 0.12 : p.t > 1 ? 1 - (p.t - 1) / 0.3 : 1;
      const sc = p.t < 0.12 ? 0.4 + p.t / 0.12 * 0.8 : p.t < 0.25 ? 1.2 - (p.t - 0.12) * 1.5 : 1;
      g.save(); g.globalAlpha = Math.max(0, a); g.translate(cx, 262); g.scale(sc, sc); g.rotate(-0.05);
      this.bigText(g, p.txt, 0, 0, p.size, p.col);
      g.restore();
    }
    if (this.flash > 0) { g.fillStyle = `rgba(255,255,255,${Math.min(0.7, this.flash * 0.6)})`; g.fillRect(0, 0, W, H); }
  }

  star(g, x, y, r, col, t) {
    g.save(); g.translate(x, y); g.rotate(Math.sin(t * 2) * 0.15);
    g.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    g.closePath(); g.fillStyle = col; g.shadowColor = col; g.shadowBlur = 12; g.fill();
    g.restore();
  }

  rr(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
}
