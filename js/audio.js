// すべての音を WebAudio で合成する
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
const R = (a, b) => a + Math.random() * (b - a);

// メダルの音の高さ (1 = 元の高さ)。大きいほど「チャリン」と高く澄む
const COIN_PITCH = 1.5;

export class AudioEngine {
  constructor() {
    this.ready = false;
    this.muted = false;
    this.bgmVol = 0.55;
    this.seVol = 0.8;
    this.buf = {};
    this.impactWindow = [];
    this.music = { on: false, mode: 'normal', step: 0, nextTime: 0, bar: 0 };
  }

  async init() {
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12; comp.knee.value = 8; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.2;
    this.master = ctx.createGain(); this.master.gain.value = 0.9;
    this.master.connect(comp).connect(ctx.destination);
    this.sfx = ctx.createGain(); this.sfx.gain.value = this.seVol; this.sfx.connect(this.master);
    this.bgm = ctx.createGain(); this.bgm.gain.value = this.bgmVol * 0.7; this.bgm.connect(this.master);
    this.jingle = ctx.createGain(); this.jingle.gain.value = this.seVol; this.jingle.connect(this.master);
    // リバーブ
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.makeIR(2.2, 2.8);
    this.revOut = ctx.createGain(); this.revOut.gain.value = 0.32;
    this.reverb.connect(this.revOut).connect(this.master);
    // ディレイ (リード用)
    this.delay = ctx.createDelay(1); this.delay.delayTime.value = 0.35;
    const fb = ctx.createGain(); fb.gain.value = 0.28;
    const dl = ctx.createBiquadFilter(); dl.type = 'lowpass'; dl.frequency.value = 2500;
    this.delay.connect(dl).connect(fb).connect(this.delay);
    this.delayOut = ctx.createGain(); this.delayOut.gain.value = 0.35;
    dl.connect(this.delayOut).connect(this.bgm);
    this.noise = this.makeNoise(2);
    await this.prerender();
    this.ready = true;
  }

  makeIR(dur, decay) {
    const sr = this.ctx.sampleRate, n = Math.floor(sr * dur);
    const b = this.ctx.createBuffer(2, n, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay) * (i < sr * 0.01 ? i / (sr * 0.01) : 1);
    }
    return b;
  }
  makeNoise(dur, ctx = this.ctx) {
    const n = Math.floor(ctx.sampleRate * dur);
    const b = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  async offline(dur, build) {
    const sr = 44100;
    const oc = new OfflineAudioContext(1, Math.ceil(dur * sr), sr);
    build(oc, oc.destination);
    return oc.startRendering();
  }

  // 金属の響き (部分音の重ね合わせ)
  metal(c, out, t0, f0, { ratios, amps, decs, vol = 1, click = 0.3, clickHp = 3000 }) {
    ratios.forEach((r, i) => {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f0 * r * (1 + R(-0.006, 0.006));
      const g = c.createGain();
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(amps[i] * vol * 0.25, t0 + 0.0015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + decs[i] * R(0.7, 1.2));
      o.connect(g).connect(out); o.start(t0); o.stop(t0 + decs[i] * 1.3 + 0.02);
    });
    if (click > 0) {
      const n = c.createBufferSource(); n.buffer = this.makeNoise(0.03, c);
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = clickHp;
      const g = c.createGain(); g.gain.setValueAtTime(click * vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.012);
      n.connect(hp).connect(g).connect(out); n.start(t0);
    }
  }

  // 本物のメダル (真鍮の円板) の鳴り: 円板の固有振動 + 打撃の雑音
  // f0: 基本の高さ, dec: 響きの長さ, hard: 打撃の硬さ (0..1)
  coin(c, out, t0, f0, { dec = 0.12, vol = 1, hard = 0.6, shimmer = 1 } = {}) {
    f0 *= COIN_PITCH;
    const modes = [1, 1.73, 2.33, 3.91, 4.11, 5.52, 6.3];
    modes.forEach((r, i) => {
      const f = f0 * r * (1 + R(-0.025, 0.025));
      if (f > 18500) return;
      // 打つ位置で各モードの強さが変わる
      const amp = R(0.25, 1) / Math.pow(1 + i, 0.55);
      const d = dec / Math.pow(r, 0.45) * R(0.75, 1.25);
      // わずかにずれた 2 本でうなり (メダル特有のシャリーンとした揺らぎ)
      for (const det of shimmer ? [-1, 1] : [0]) {
        const o = c.createOscillator(); o.type = 'sine';
        o.frequency.value = f * (1 + det * R(0.0015, 0.004));
        const g = c.createGain();
        g.gain.setValueAtTime(0, t0);
        g.gain.linearRampToValueAtTime(amp * vol * 0.16, t0 + 0.0008);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
        o.connect(g).connect(out); o.start(t0); o.stop(t0 + d + 0.02);
      }
    });
    // 打撃: 硬い金属どうしの「チッ」
    const n = c.createBufferSource(); n.buffer = this.makeNoise(0.02, c);
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3500 + hard * 3500;
    const pk = c.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = f0 * 1.9; pk.Q.value = 3; pk.gain.value = 9;
    const g = c.createGain(); g.gain.setValueAtTime(vol * (0.35 + hard * 0.5), t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.004 + (1 - hard) * 0.006);
    n.connect(hp).connect(pk).connect(g).connect(out); n.start(t0);
  }

  async prerender() {
    const B = this.buf;
    // メダルどうしがぶつかる (山の中なので響きは短め)
    B.clink = await Promise.all([3300, 3550, 3800, 4050, 4300, 3450, 3950, 4500].map(f => this.offline(0.25, (c, o) =>
      this.coin(c, o, 0, f, { dec: R(0.05, 0.09), vol: 1, hard: 0.7 }))));
    // メダルが金属の床・プッシャーに落ちる: 床板の鈍い響き + メダルの鳴り
    B.thud = await Promise.all([0, 1, 2, 3].map(() => this.offline(0.35, (c, o) => {
      this.coin(c, o, 0, R(3000, 3900), { dec: R(0.09, 0.15), vol: 0.75, hard: 0.5 });
      const s = c.createOscillator(); s.type = 'triangle'; s.frequency.setValueAtTime(R(900, 1150), 0); s.frequency.exponentialRampToValueAtTime(R(480, 600), 0.04);
      const g = c.createGain(); g.gain.setValueAtTime(0.28, 0); g.gain.exponentialRampToValueAtTime(0.001, 0.07);
      s.connect(g).connect(o); s.start(0); s.stop(0.08);
      const n = c.createBufferSource(); n.buffer = this.makeNoise(0.05, c);
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 1.2;
      const g2 = c.createGain(); g2.gain.setValueAtTime(0.35, 0); g2.gain.exponentialRampToValueAtTime(0.001, 0.03);
      n.connect(bp).connect(g2).connect(o); n.start(0);
    })));
    // 釘に当たる: 真鍮の細い釘の「チン」
    B.tick = await Promise.all([0, 1, 2, 3].map(() => this.offline(0.15, (c, o) => {
      this.coin(c, o, 0, R(3600, 4400), { dec: 0.045, vol: 0.55, hard: 0.85, shimmer: 0 });
      const p = c.createOscillator(); p.type = 'sine'; p.frequency.value = R(6800, 8200);
      const g = c.createGain(); g.gain.setValueAtTime(0.09, 0); g.gain.exponentialRampToValueAtTime(0.0005, 0.07);
      p.connect(g).connect(o); p.start(0); p.stop(0.08);
    })));
    // 投入: シューターを通る「カシャッ」
    B.chak = await this.offline(0.35, (c, o) => {
      const n = c.createBufferSource(); n.buffer = this.makeNoise(0.12, c);
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 0.9;
      const g = c.createGain(); g.gain.setValueAtTime(0.0, 0); g.gain.linearRampToValueAtTime(0.45, 0.004); g.gain.exponentialRampToValueAtTime(0.001, 0.05);
      n.connect(bp).connect(g).connect(o); n.start(0);
      this.coin(c, o, 0.006, 3700, { dec: 0.07, vol: 0.55, hard: 0.6 });
      this.coin(c, o, 0.055, 4100, { dec: 0.05, vol: 0.3, hard: 0.7 });
    });
    // ジャラジャラ: 払い出し口にメダルがまとめて落ちる
    B.jara = await Promise.all([0, 1, 2, 3].map(k => this.offline(0.9, (c, o) => {
      const n = 14 + (Math.random() * 10 | 0);
      let t = 0;
      for (let i = 0; i < n; i++) {
        t += -Math.log(1 - Math.random()) * 0.018;
        const tt = Math.min(0.45, t);
        this.coin(c, o, tt, R(3100, 4600), { dec: R(0.04, 0.11), vol: R(0.25, 0.75) * (1 - tt * 1.2), hard: R(0.5, 0.85) });
      }
      // 受け皿の鈍い響き
      const s = c.createOscillator(); s.type = 'sine'; s.frequency.setValueAtTime(240, 0); s.frequency.exponentialRampToValueAtTime(150, 0.12);
      const g = c.createGain(); g.gain.setValueAtTime(0.22, 0); g.gain.exponentialRampToValueAtTime(0.001, 0.16);
      s.connect(g).connect(o); s.start(0); s.stop(0.18);
      // こすれる「シャー」
      const nz = c.createBufferSource(); nz.buffer = this.makeNoise(0.5, c);
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 6500; bp.Q.value = 0.8;
      const g2 = c.createGain(); g2.gain.setValueAtTime(0.0, 0); g2.gain.linearRampToValueAtTime(0.1, 0.03); g2.gain.exponentialRampToValueAtTime(0.001, 0.45);
      nz.connect(bp).connect(g2).connect(o); nz.start(0);
    })));
    // ザザーッ: 大量のメダルが降り注ぐ
    B.pour = await this.offline(1.6, (c, o) => {
      let t = 0;
      while (t < 1.3) {
        t += -Math.log(1 - Math.random()) * 0.012;
        this.coin(c, o, t, R(3000, 4800), { dec: R(0.03, 0.09), vol: R(0.15, 0.5) * Math.min(1, (1.4 - t) * 2), hard: R(0.5, 0.9), shimmer: 0 });
      }
      const nz = c.createBufferSource(); nz.buffer = this.makeNoise(1.6, c);
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 5500; bp.Q.value = 0.7;
      const g2 = c.createGain(); g2.gain.setValueAtTime(0.0, 0); g2.gain.linearRampToValueAtTime(0.12, 0.1); g2.gain.setValueAtTime(0.12, 1.1); g2.gain.exponentialRampToValueAtTime(0.001, 1.55);
      nz.connect(bp).connect(g2).connect(o); nz.start(0);
    });
    B.crash = await this.offline(2.6, (c, o) => {
      const n = c.createBufferSource(); n.buffer = this.makeNoise(2.6, c);
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 4500;
      const pk = c.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 7000; pk.gain.value = 6;
      const g = c.createGain(); g.gain.setValueAtTime(0.9, 0); g.gain.exponentialRampToValueAtTime(0.001, 2.5);
      n.connect(hp).connect(pk).connect(g).connect(o); n.start(0);
    });
    B.kick = await this.offline(0.4, (c, o) => {
      const s = c.createOscillator(); s.frequency.setValueAtTime(160, 0); s.frequency.exponentialRampToValueAtTime(42, 0.12);
      const g = c.createGain(); g.gain.setValueAtTime(1, 0); g.gain.exponentialRampToValueAtTime(0.001, 0.38);
      s.connect(g).connect(o); s.start(0); s.stop(0.4);
      const n = c.createBufferSource(); n.buffer = this.makeNoise(0.02, c);
      const g2 = c.createGain(); g2.gain.setValueAtTime(0.3, 0); g2.gain.exponentialRampToValueAtTime(0.001, 0.01);
      n.connect(g2).connect(o); n.start(0);
    });
    B.snare = await this.offline(0.3, (c, o) => {
      const n = c.createBufferSource(); n.buffer = this.makeNoise(0.3, c);
      const bp = c.createBiquadFilter(); bp.type = 'highpass'; bp.frequency.value = 1200;
      const g = c.createGain(); g.gain.setValueAtTime(0.7, 0); g.gain.exponentialRampToValueAtTime(0.001, 0.2);
      n.connect(bp).connect(g).connect(o); n.start(0);
      const s = c.createOscillator(); s.type = 'triangle'; s.frequency.setValueAtTime(220, 0); s.frequency.exponentialRampToValueAtTime(160, 0.08);
      const g2 = c.createGain(); g2.gain.setValueAtTime(0.5, 0); g2.gain.exponentialRampToValueAtTime(0.001, 0.1);
      s.connect(g2).connect(o); s.start(0); s.stop(0.12);
    });
    B.clap = await this.offline(0.3, (c, o) => {
      for (const t of [0, 0.011, 0.022]) {
        const n = c.createBufferSource(); n.buffer = this.makeNoise(0.2, c);
        const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 1.2;
        const g = c.createGain(); g.gain.setValueAtTime(0, 0); g.gain.setValueAtTime(0.8, t); g.gain.exponentialRampToValueAtTime(0.001, t + (t === 0.022 ? 0.18 : 0.01));
        n.connect(bp).connect(g).connect(o); n.start(0);
      }
    });
    B.hat = await this.offline(0.08, (c, o) => {
      const n = c.createBufferSource(); n.buffer = this.makeNoise(0.08, c);
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 8000;
      const g = c.createGain(); g.gain.setValueAtTime(0.5, 0); g.gain.exponentialRampToValueAtTime(0.001, 0.04);
      n.connect(hp).connect(g).connect(o); n.start(0);
    });
    B.ohat = await this.offline(0.35, (c, o) => {
      const n = c.createBufferSource(); n.buffer = this.makeNoise(0.35, c);
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7000;
      const g = c.createGain(); g.gain.setValueAtTime(0.4, 0); g.gain.exponentialRampToValueAtTime(0.001, 0.3);
      n.connect(hp).connect(g).connect(o); n.start(0);
    });
    B.wood = await this.offline(0.15, (c, o) => {
      const s = c.createOscillator(); s.type = 'sine'; s.frequency.value = 1400;
      const g = c.createGain(); g.gain.setValueAtTime(0.8, 0); g.gain.exponentialRampToValueAtTime(0.001, 0.06);
      s.connect(g).connect(o); s.start(0); s.stop(0.1);
      const s2 = c.createOscillator(); s2.type = 'square'; s2.frequency.value = 2900;
      const g2 = c.createGain(); g2.gain.setValueAtTime(0.15, 0); g2.gain.exponentialRampToValueAtTime(0.001, 0.02);
      s2.connect(g2).connect(o); s2.start(0); s2.stop(0.05);
    });
    B.boom = await this.offline(2.0, (c, o) => {
      const s = c.createOscillator(); s.frequency.setValueAtTime(90, 0); s.frequency.exponentialRampToValueAtTime(30, 1.2);
      const g = c.createGain(); g.gain.setValueAtTime(1, 0); g.gain.exponentialRampToValueAtTime(0.001, 1.8);
      s.connect(g).connect(o); s.start(0); s.stop(2);
      const n = c.createBufferSource(); n.buffer = this.makeNoise(1.5, c);
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(3000, 0); lp.frequency.exponentialRampToValueAtTime(100, 1.2);
      const g2 = c.createGain(); g2.gain.setValueAtTime(0.6, 0); g2.gain.exponentialRampToValueAtTime(0.001, 1.4);
      n.connect(lp).connect(g2).connect(o); n.start(0);
    });
  }

  // ---------- 再生の基本 ----------
  play(buf, { vol = 1, rate = 1, pan = 0, rev = 0.12, when = 0, bus } = {}) {
    if (!this.ready || !buf) return;
    const c = this.ctx;
    const s = c.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate;
    const g = c.createGain(); g.gain.value = vol;
    const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
    s.connect(g).connect(p).connect(bus || this.sfx);
    if (rev > 0) { const rg = c.createGain(); rg.gain.value = rev; p.connect(rg).connect(this.reverb); }
    s.start(c.currentTime + when);
  }
  pick(arr) { return arr ? arr[(Math.random() * arr.length) | 0] : null; }

  // 衝突音 (同時発音数を制限)
  impact(kind, strength, x) {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    this.impactWindow = this.impactWindow.filter(t => now - t < 0.06);
    if (this.impactWindow.length >= 4) return;
    this.impactWindow.push(now);
    const v = Math.min(1, strength);
    const pan = x / 9;
    if (kind === 'peg') this.play(this.pick(this.buf.tick), { vol: 0.25 + v * 0.35, rate: R(0.95, 1.08), pan, rev: 0.1 });
    else if (kind === 'coin') this.play(this.pick(this.buf.clink), { vol: 0.08 + v * 0.38, rate: R(0.94, 1.08), pan, rev: 0.12 });
    else this.play(this.pick(this.buf.thud), { vol: 0.15 + v * 0.45, rate: R(0.9, 1.1), pan, rev: 0.08 });
  }

  launch(x) { this.play(this.buf.chak, { vol: 0.55, rate: R(0.96, 1.04), pan: x / 9, rev: 0.1 }); }
  win(x, combo) {
    if (!this.ready) return;
    // 獲得口に落ちる音は「ジャラッ」だけにする (連続獲得ほど少し大きく)
    const now = this.ctx.currentTime;
    if (this.lastWinSnd && now - this.lastWinSnd < 0.07) return;
    this.lastWinSnd = now;
    this.play(this.pick(this.buf.jara), { vol: 0.45 + Math.min(combo, 8) * 0.03, rate: R(0.94, 1.06), pan: x / 9, rev: 0.12 });
  }
  lost(x) { this.play(this.pick(this.buf.thud), { vol: 0.2, rate: 0.6, pan: x / 9 }); }

  // ---------- 音色 ----------
  bell(t, m, vol = 0.2, dur = 0.6, bus) {
    if (!this.ready) return;
    const c = this.ctx, f = mtof(m);
    [[1, 1], [2.0, 0.4], [3.01, 0.25], [4.2, 0.12]].forEach(([r, a]) => {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f * r;
      const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * a, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur * (1.2 - r * 0.15));
      o.connect(g).connect(bus || this.jingle);
      const rg = c.createGain(); rg.gain.value = 0.3; g.connect(rg).connect(this.reverb);
      o.start(t); o.stop(t + dur + 0.1);
    });
  }

  synth(t, m, dur, { type = 'square', vol = 0.1, a = 0.005, r = 0.08, cutoff = 0, q = 1, env = 0, bus, pan = 0, detune = 0, vib = 0, send = 0, rev = 0 } = {}) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = type; o.frequency.value = mtof(m); o.detune.value = detune;
    let node = o;
    if (vib) {
      const l = c.createOscillator(); l.frequency.value = 5.5; const lg = c.createGain(); lg.gain.value = vib;
      l.connect(lg).connect(o.detune); l.start(t + 0.12); l.stop(t + dur + r + 0.05);
    }
    if (cutoff) {
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = q;
      f.frequency.setValueAtTime(cutoff, t);
      if (env) { f.frequency.setValueAtTime(cutoff + env, t); f.frequency.exponentialRampToValueAtTime(Math.max(80, cutoff), t + Math.min(dur, 0.3) + 0.01); }
      node.connect(f); node = f;
    }
    const g = c.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + a);
    g.gain.setValueAtTime(vol, t + Math.max(a, dur));
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a, dur) + r);
    node.connect(g);
    let out = g;
    if (pan) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p; }
    out.connect(bus || this.jingle);
    if (send) { const sg = c.createGain(); sg.gain.value = send; out.connect(sg).connect(this.delay); }
    if (rev) { const rg = c.createGain(); rg.gain.value = rev; out.connect(rg).connect(this.reverb); }
    o.start(t); o.stop(t + dur + r + 0.05);
  }

  brass(t, notes, dur, vol = 0.07) {
    for (const m of notes) for (const dt of [-9, 0, 9]) {
      this.synth(t, m, dur, { type: 'sawtooth', vol, a: 0.02, r: 0.25, cutoff: 900, env: 2600, q: 2, detune: dt, vib: dur > 0.4 ? 12 : 0, rev: 0.35 });
    }
  }

  // ---------- ジングル ----------
  check() {
    if (!this.ready) return;
    const t = this.ctx.currentTime + 0.01;
    [84, 88, 91, 96, 100].forEach((m, i) => {
      this.synth(t + i * 0.055, m, 0.08, { type: 'square', vol: 0.07, r: 0.15, rev: 0.3 });
      this.bell(t + i * 0.055, m + 12, 0.08, 0.5);
    });
  }
  feverPocket() {
    if (!this.ready) return;
    const t = this.ctx.currentTime + 0.01;
    [79, 83, 86, 91].forEach((m, i) => this.synth(t + i * 0.05, m, 0.07, { type: 'triangle', vol: 0.14, r: 0.12, rev: 0.3 }));
  }
  reelTick() { this.play(this.pick(this.buf.tick), { vol: 0.12, rate: 0.7, rev: 0, bus: this.jingle }); }
  reelStop(i) {
    this.play(this.buf.wood, { vol: 0.5, rate: 0.6 + i * 0.08, bus: this.jingle });
    this.play(this.buf.kick, { vol: 0.35, rate: 1.4, bus: this.jingle });
  }
  reach() {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime + 0.01;
    for (const m of [60, 67, 72]) this.synth(t, m, 0.6, { type: 'sawtooth', vol: 0.05, a: 0.02, r: 0.4, cutoff: 600, env: 3000, rev: 0.4 });
    const o = c.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(200, t); o.frequency.exponentialRampToValueAtTime(1600, t + 1.6);
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 6; f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(3000, t + 1.6);
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.12, t + 0.3); g.gain.linearRampToValueAtTime(0, t + 1.7);
    o.connect(f).connect(g).connect(this.jingle); o.start(t); o.stop(t + 1.8);
  }
  heartbeat() {
    this.play(this.buf.kick, { vol: 0.8, rate: 0.8, bus: this.jingle });
    this.play(this.buf.kick, { vol: 0.5, rate: 0.8, when: 0.16, bus: this.jingle });
  }
  miss() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.synth(t, 64, 0.12, { type: 'triangle', vol: 0.12, r: 0.1 });
    this.synth(t + 0.14, 59, 0.25, { type: 'triangle', vol: 0.1, r: 0.2 });
  }
  winSmall() {
    if (!this.ready) return;
    const t = this.ctx.currentTime + 0.02;
    [[0, 72], [0.09, 76], [0.18, 79], [0.27, 84]].forEach(([d, m]) => this.synth(t + d, m, 0.08, { type: 'square', vol: 0.08, r: 0.1, rev: 0.25 }));
    this.brass(t + 0.38, [72, 76, 79, 84], 0.5, 0.045);
    this.play(this.buf.crash, { vol: 0.25, when: 0.38, bus: this.jingle });
  }
  winBig() {
    if (!this.ready) return;
    const t = this.ctx.currentTime + 0.02;
    const seq = [[0, [67, 72]], [0.15, [67, 72]], [0.3, [67, 72]], [0.45, [72, 76, 79], 0.5], [0.98, [70, 74, 77], 0.22], [1.24, [72, 76, 79, 84], 1.1]];
    for (const [d, n, len = 0.11] of seq) this.brass(t + d, n, len, 0.05);
    for (let i = 0; i < 8; i++) this.play(this.buf.snare, { vol: 0.25 + i * 0.05, when: 0.98 + i * 0.033, bus: this.jingle });
    this.play(this.buf.crash, { vol: 0.5, when: 1.24, bus: this.jingle });
    this.play(this.buf.kick, { vol: 0.9, when: 1.24, bus: this.jingle });
    for (let i = 0; i < 10; i++) this.bell(t + 1.3 + i * 0.07, 84 + [0, 4, 7, 12, 16, 19, 24, 19, 16, 12][i], 0.07, 0.5);
  }
  jackpot() {
    if (!this.ready) return;
    const t = this.ctx.currentTime + 0.02;
    // ドラムロール
    for (let i = 0; i < 28; i++) this.play(this.buf.snare, { vol: 0.15 + i * 0.022, when: i * 0.04, bus: this.jingle });
    this.play(this.buf.boom, { vol: 0.9, when: 1.1, bus: this.jingle });
    this.play(this.buf.crash, { vol: 0.7, when: 1.12, bus: this.jingle });
    const s = 1.12;
    const seq = [[0, [60, 67, 72, 76], 0.55], [0.62, [65, 69, 72, 77], 0.16], [0.82, [67, 71, 74, 79], 0.16], [1.02, [69, 72, 76, 81], 0.6],
      [1.7, [67, 72, 76, 79], 0.14], [1.88, [67, 72, 76, 79], 0.14], [2.06, [72, 76, 79, 84], 1.6]];
    for (const [d, n, len] of seq) this.brass(t + s + d, n, len, 0.045);
    this.play(this.buf.crash, { vol: 0.6, when: s + 2.06, bus: this.jingle });
    this.play(this.buf.kick, { vol: 1, when: s + 2.06, bus: this.jingle });
    for (let i = 0; i < 24; i++) this.bell(t + s + 2.1 + i * 0.06, 84 + [0, 4, 7, 12, 16, 19, 24, 28][i % 8], 0.06, 0.6);
    for (let i = 0; i < 6; i++) this.play(this.pick(this.buf.jara), { vol: 0.6, when: s + 2.1 + i * 0.25, rate: R(0.9, 1.1), bus: this.jingle });
  }
  feverStart() {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime + 0.02;
    for (let k = 0; k < 3; k++) {
      const o = c.createOscillator(); o.type = 'square';
      o.frequency.setValueAtTime(700, t + k * 0.5); o.frequency.linearRampToValueAtTime(1400, t + k * 0.5 + 0.25); o.frequency.linearRampToValueAtTime(700, t + k * 0.5 + 0.5);
      const g = c.createGain(); g.gain.setValueAtTime(0.04, t + k * 0.5); g.gain.setValueAtTime(0, t + k * 0.5 + 0.5);
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 3000;
      o.connect(f).connect(g).connect(this.jingle); o.start(t + k * 0.5); o.stop(t + k * 0.5 + 0.5);
    }
    const seq = [[1.5, [72, 76, 79]], [1.65, [74, 77, 81]], [1.8, [76, 79, 84]], [1.95, [77, 81, 86], 0.8]];
    for (const [d, n, len = 0.12] of seq) this.brass(t + d, n, len, 0.05);
    this.play(this.buf.crash, { vol: 0.55, when: 1.95, bus: this.jingle });
  }
  ballRelease() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.play(this.buf.boom, { vol: 0.7, bus: this.jingle });
    for (let i = 0; i < 12; i++) this.bell(t + 0.1 + i * 0.05, 72 + i * 2, 0.06, 0.4);
  }
  // ---------- JP チャレンジ ----------
  stageIntro(i) {
    if (!this.ready) return;
    const t = this.ctx.currentTime + 0.02;
    this.play(this.buf.boom, { vol: 0.5, bus: this.jingle });
    const roots = [67, 70, 72];
    const r = roots[i] || 72;
    [[0, [r - 12, r - 5, r]], [0.16, [r - 12, r - 5, r]], [0.32, [r - 10, r - 3, r + 2], 0.12], [0.5, [r - 8, r - 1, r + 4, r + 7], 0.9]]
      .forEach(([d, n, len = 0.1]) => this.brass(t + d, n, len, 0.045));
    this.play(this.buf.crash, { vol: 0.4, when: 0.5, bus: this.jingle });
    for (let k = 0; k < 6; k++) this.play(this.buf.snare, { vol: 0.15 + k * 0.05, when: 0.28 + k * 0.035, bus: this.jingle });
  }
  challengeShoot() {
    if (!this.ready) return;
    this.play(this.buf.chak, { vol: 0.8, rate: 0.7, bus: this.jingle });
    const t = this.ctx.currentTime;
    this.synth(t, 72, 0.25, { type: 'sawtooth', vol: 0.05, cutoff: 500, env: 4000, r: 0.2, rev: 0.3 });
    this.synth(t + 0.06, 84, 0.2, { type: 'square', vol: 0.04, r: 0.2, rev: 0.3 });
  }
  // ボールが転がる「ゴロゴロ」: 雑音を速さに合わせて変える
  rollStart() {
    if (!this.ready || this.roll) return;
    const c = this.ctx;
    const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2.5; bp.frequency.value = 400;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
    // 転がりのうなり (細かい揺れ)
    const am = c.createGain(); am.gain.value = 0.5;
    const lfo = c.createOscillator(); lfo.frequency.value = 18; const lg = c.createGain(); lg.gain.value = 0.35;
    lfo.connect(lg).connect(am.gain); lfo.start();
    const g = c.createGain(); g.gain.value = 0;
    s.connect(bp).connect(lp).connect(am).connect(g).connect(this.jingle);
    s.start();
    this.roll = { s, bp, g, lfo };
  }
  rollUpdate(speed, r) {
    const ro = this.roll; if (!ro) return;
    const t = this.ctx.currentTime;
    ro.g.gain.setTargetAtTime(0.05 + speed * 0.45, t, 0.05);
    ro.bp.frequency.setTargetAtTime(160 + speed * 650 * r, t, 0.05);
    ro.lfo.frequency.setTargetAtTime(6 + speed * 30, t, 0.05);
  }
  rollStop() {
    const ro = this.roll; if (!ro) return;
    const t = this.ctx.currentTime;
    ro.g.gain.setTargetAtTime(0, t, 0.06);
    ro.s.stop(t + 0.4); ro.lfo.stop(t + 0.4);
    this.roll = null;
  }
  discLand() { this.play(this.buf.wood, { vol: 0.6, rate: 0.55, bus: this.jingle }); this.play(this.buf.kick, { vol: 0.4, rate: 1.6, bus: this.jingle }); }
  pocketClick(v, over) {
    this.play(this.buf.wood, { vol: 0.25 + v * 0.45, rate: over ? 1.1 + v * 0.3 : 0.8, bus: this.jingle, rev: 0.05 });
    this.play(this.pick(this.buf.tick), { vol: 0.2 + v * 0.3, rate: 0.8, bus: this.jingle });
  }
  nextStage(i) {
    if (!this.ready) return;
    const t = this.ctx.currentTime + 0.02;
    const r = 72 + i * 2;
    [[0, [r, r + 4, r + 7]], [0.12, [r + 2, r + 5, r + 9]], [0.24, [r + 4, r + 7, r + 11]], [0.36, [r + 5, r + 9, r + 12, r + 16], 0.9]]
      .forEach(([d, n, len = 0.09]) => this.brass(t + d, n, len, 0.05));
    this.play(this.buf.crash, { vol: 0.45, when: 0.36, bus: this.jingle });
    this.play(this.buf.kick, { vol: 0.8, when: 0.36, bus: this.jingle });
    for (let k = 0; k < 8; k++) this.bell(t + 0.4 + k * 0.06, 84 + [0, 4, 7, 12, 16, 19, 24, 28][k], 0.06, 0.5);
  }
  // ---------- JP ボール抽選 ----------
  lotStart() {
    if (!this.ready) return;
    const t = this.ctx.currentTime + 0.01;
    [79, 83, 86, 91, 95].forEach((m, i) => this.synth(t + i * 0.045, m, 0.06, { type: 'square', vol: 0.06, r: 0.1, rev: 0.3 }));
    this.play(this.buf.boom, { vol: 0.35, bus: this.jingle });
  }
  // 光が 1 コマ進む「ピッ」: 残りが少ないほど高く
  lotTick(left) {
    if (!this.ready) return;
    const m = left > 8 ? 84 : 96 - left;
    this.synth(this.ctx.currentTime, m, 0.03, { type: 'square', vol: left > 8 ? 0.035 : 0.06, r: 0.04, rev: 0.1 });
  }
  lotFake() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.synth(t, 76, 0.1, { type: 'triangle', vol: 0.12, r: 0.1 });
    this.play(this.buf.kick, { vol: 0.7, bus: this.jingle });
    this.synth(t + 0.35, 88, 0.08, { type: 'square', vol: 0.06, r: 0.08 });
    this.synth(t + 0.5, 91, 0.08, { type: 'square', vol: 0.06, r: 0.08 });
  }
  lotHit(kind, afterFake) {
    if (!this.ready) return;
    const t = this.ctx.currentTime + 0.01;
    const big = kind !== 'medal' || afterFake;
    const seq = big ? [84, 88, 91, 96, 100, 103] : [84, 88, 91, 96];
    seq.forEach((m, i) => { this.synth(t + i * 0.05, m, 0.07, { type: 'square', vol: 0.07, r: 0.12, rev: 0.3 }); this.bell(t + i * 0.05, m + 12, 0.05, 0.4); });
    this.play(this.buf.crash, { vol: big ? 0.45 : 0.25, when: seq.length * 0.05, bus: this.jingle });
    if (big) this.brass(t + seq.length * 0.05, [72, 76, 79, 84], 0.5, 0.045);
  }
  // ---------- チャレンジのギミック ----------
  upgradeTick(left) {
    if (!this.ready) return;
    this.synth(this.ctx.currentTime, left > 6 ? 88 : 100 - left, 0.03, { type: 'triangle', vol: 0.1, r: 0.04 });
  }
  upgrade(ok) {
    if (!this.ready) return;
    const t = this.ctx.currentTime + 0.01;
    if (!ok) { this.synth(t, 67, 0.1, { type: 'triangle', vol: 0.1, r: 0.15 }); this.synth(t + 0.12, 62, 0.2, { type: 'triangle', vol: 0.08, r: 0.2 }); return; }
    this.play(this.buf.boom, { vol: 0.6, bus: this.jingle });
    [[0, [72, 76, 79]], [0.1, [74, 77, 81]], [0.2, [76, 79, 84, 88], 0.7]].forEach(([d, n, len = 0.08]) => this.brass(t + d, n, len, 0.05));
    for (let i = 0; i < 10; i++) this.bell(t + 0.2 + i * 0.04, 84 + i * 2, 0.05, 0.4);
    this.play(this.buf.crash, { vol: 0.5, when: 0.2, bus: this.jingle });
  }
  reverse() {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    // ギュイーンと逆回転する音
    const o = c.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(120, t + 0.25); o.frequency.exponentialRampToValueAtTime(700, t + 0.6);
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2500;
    const g = c.createGain(); g.gain.setValueAtTime(0.09, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    o.connect(f).connect(g).connect(this.jingle); o.start(t); o.stop(t + 0.75);
    this.play(this.buf.boom, { vol: 0.5, bus: this.jingle });
    this.play(this.buf.crash, { vol: 0.3, bus: this.jingle });
  }
  rescueStart() {
    if (!this.ready) return;
    const t = this.ctx.currentTime + 0.01;
    for (let i = 0; i < 3; i++) { this.synth(t + i * 0.12, 88, 0.08, { type: 'square', vol: 0.08, r: 0.05 }); this.synth(t + i * 0.12, 95, 0.08, { type: 'square', vol: 0.05, r: 0.05 }); }
    this.play(this.buf.kick, { vol: 0.8, bus: this.jingle });
  }
  rescueTap(fill) {
    if (!this.ready) return;
    this.synth(this.ctx.currentTime, 72 + Math.round(fill * 24), 0.04, { type: 'square', vol: 0.06, r: 0.05 });
    this.play(this.buf.wood, { vol: 0.3, rate: 0.9 + fill * 0.6, bus: this.jingle });
  }
  rescueJump() {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(300, t); o.frequency.exponentialRampToValueAtTime(1200, t + 0.35); o.frequency.exponentialRampToValueAtTime(500, t + 0.7);
    const g = c.createGain(); g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.75);
    o.connect(g).connect(this.jingle); o.start(t); o.stop(t + 0.8);
    this.play(this.buf.wood, { vol: 0.6, rate: 0.7, bus: this.jingle });
  }
  rescueResult(ok) {
    this.play(this.buf.wood, { vol: 0.7, rate: ok ? 1.2 : 0.6, bus: this.jingle });
    if (!ok) this.miss();
  }
  saveUse() {
    if (!this.ready) return;
    const t = this.ctx.currentTime + 1.0;
    [79, 84, 88, 91, 96].forEach((m, i) => this.bell(t + i * 0.06, m, 0.12, 0.6));
    this.brass(t + 0.3, [67, 72, 76, 79], 0.5, 0.045);
  }

  // ---------- JP チャレンジのじらし ----------
  lampTick() { if (this.ready) this.synth(this.ctx.currentTime, 93, 0.025, { type: 'square', vol: 0.035, r: 0.03 }); }
  lampOn(n) {
    if (!this.ready) return;
    const t = this.ctx.currentTime + 0.01;
    const r = 72 + (n - 1) * 5;
    this.brass(t, [r, r + 4, r + 7, r + 12], 0.35, 0.05);
    this.play(this.buf.kick, { vol: 0.8, bus: this.jingle });
    if (n >= 2) this.play(this.buf.crash, { vol: 0.25 + n * 0.1, bus: this.jingle });
    for (let i = 0; i < 4 + n * 2; i++) this.bell(t + 0.05 + i * 0.045, 84 + n * 2 + i * 2, 0.05, 0.4);
  }
  lampMiss() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.synth(t, 60, 0.18, { type: 'triangle', vol: 0.1, r: 0.15 });
  }
  shutter() {
    if (!this.ready) return;
    this.play(this.buf.wood, { vol: 0.7, rate: 0.45, bus: this.jingle });
    this.play(this.pick(this.buf.thud), { vol: 0.5, rate: 0.6, bus: this.jingle });
  }
  // ふちに引っかかった: 音楽が止まったような緊張
  teeterStart(isGood) {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    this.duckMusic(0.05, 3.5);
    this.play(this.buf.kick, { vol: 0.9, bus: this.jingle });
    // じわじわ上がる不穏な音
    const o = c.createOscillator(); o.type = 'sawtooth';
    const o2 = c.createOscillator(); o2.type = 'sawtooth'; o2.detune.value = 18;
    const base = isGood ? 220 : 165;
    [o, o2].forEach(x => { x.frequency.setValueAtTime(base, t); x.frequency.exponentialRampToValueAtTime(base * 2, t + 2.6); });
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(2500, t + 2.6); f.Q.value = 4;
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.4); g.gain.setValueAtTime(0.05, t + 2.4); g.gain.linearRampToValueAtTime(0, t + 2.9);
    o.connect(f); o2.connect(f); f.connect(g).connect(this.jingle);
    o.start(t); o2.start(t); o.stop(t + 3); o2.stop(t + 3);
  }
  // グラグラの「カタッ」
  teeterTick(a) {
    if (!this.ready) return;
    this.play(this.buf.wood, { vol: 0.15 + a * 0.35, rate: R(1.3, 1.6), bus: this.jingle, rev: 0.05 });
    this.play(this.pick(this.buf.tick), { vol: 0.1 + a * 0.15, rate: R(0.7, 0.9), bus: this.jingle });
  }
  popOut() {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(260, t); o.frequency.exponentialRampToValueAtTime(900, t + 0.18);
    const g = c.createGain(); g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(g).connect(this.jingle); o.start(t); o.stop(t + 0.32);
    this.play(this.buf.wood, { vol: 0.6, rate: 1.2, bus: this.jingle });
  }
  dropIn(isGood) {
    if (!this.ready) return;
    this.play(this.buf.wood, { vol: 0.8, rate: 0.5, bus: this.jingle });
    this.play(this.buf.kick, { vol: 0.7, rate: 1.3, bus: this.jingle });
    if (!isGood) this.miss();
  }

  shower(big) { this.play(big ? this.buf.pour : this.pick(this.buf.jara), { vol: big ? 0.55 : 0.32, rate: R(0.94, 1.06), pan: R(-0.4, 0.4), rev: 0.15 }); }
  ui() { if (this.ready) this.synth(this.ctx.currentTime, 88, 0.03, { type: 'triangle', vol: 0.1, r: 0.05 }); }
  borrow() {
    if (!this.ready) return;
    for (let i = 0; i < 4; i++) this.play(this.pick(this.buf.jara), { vol: 0.6, when: i * 0.15 });
  }

  // ---------- BGM ----------
  startMusic() {
    if (!this.ready || this.music.on) return;
    const m = this.music;
    m.on = true; m.step = 0; m.bar = 0; m.nextTime = this.ctx.currentTime + 0.1;
    this.timer = setInterval(() => this.schedule(), 25);
  }
  setMusicMode(mode) { this.music.mode = mode; }

  schedule() {
    const m = this.music, c = this.ctx;
    const fever = m.mode === 'fever';
    const bpm = fever ? 150 : 124;
    const st = 60 / bpm / 4;
    while (m.nextTime < c.currentTime + 0.15) {
      this.playStep(m.step, m.bar, m.nextTime, st, fever);
      m.nextTime += st;
      m.step++;
      if (m.step >= 16) { m.step = 0; m.bar = (m.bar + 1) % 16; }
    }
  }

  playStep(step, bar, t, st, fever) {
    const tr = fever ? 2 : 0;
    const prog = [
      { root: 41, tones: [53, 57, 60, 64] }, // Fmaj7
      { root: 43, tones: [55, 59, 62, 65] }, // G7
      { root: 40, tones: [52, 55, 59, 62] }, // Em7
      { root: 45, tones: [57, 60, 64, 67] }, // Am7
    ];
    const ch = prog[bar % 4];
    const B = this.bgm, buf = this.buf;
    const pb = (b, vol, rate = 1) => this.play(b, { vol, rate, when: Math.max(0, t - this.ctx.currentTime), bus: B, rev: 0.04 });
    // ドラム
    const intro = bar < 1 && !fever;
    if (step % 4 === 0) pb(buf.kick, 0.85);
    if (!intro) {
      if (step === 4 || step === 12) pb(buf.clap, 0.5);
      if (step % 2 === 1) pb(buf.hat, step % 4 === 3 ? 0.18 : 0.1);
      if (step % 4 === 2) pb(buf.ohat, 0.16);
      if (fever && step % 2 === 0) pb(buf.hat, 0.07);
      if ((bar % 4 === 3) && step >= 12) pb(buf.snare, 0.18 + (step - 12) * 0.06);
    }
    // ベース (オクターブ)
    if (step % 2 === 0) {
      const n = ch.root + tr + (step % 4 === 2 ? 12 : 0);
      this.synth(t, n, st * 1.6, { type: 'sawtooth', vol: 0.11, a: 0.004, r: 0.06, cutoff: 280, env: 900, q: 4, bus: B });
    }
    // コードの刻み
    if (!intro && (step % 4 === 2)) {
      for (const n of ch.tones) this.synth(t, n + 12 + tr, st * 0.9, { type: 'square', vol: 0.018, a: 0.003, r: 0.08, cutoff: 1400, env: 2500, bus: B, pan: (n % 3 - 1) * 0.3 });
    }
    // アルペジオ
    if (!intro) {
      const order = [0, 1, 2, 3, 2, 1, 2, 3];
      const n = ch.tones[order[step % 8]] + 24 + tr;
      this.synth(t, n, st * 0.6, { type: 'triangle', vol: fever ? 0.035 : 0.026, a: 0.002, r: 0.05, bus: B, pan: Math.sin(step) * 0.5 });
    }
    // メロディ
    const melodyOn = fever || (bar >= 4 && bar < 12);
    if (melodyOn) {
      const MEL = [
        [[0, 72, 3], [3, 74, 3], [6, 76, 2], [8, 77, 4], [12, 76, 2], [14, 74, 2]],
        [[0, 74, 3], [3, 76, 3], [6, 79, 4], [10, 77, 2], [12, 76, 2], [14, 74, 2]],
        [[0, 76, 3], [3, 74, 3], [6, 72, 2], [8, 71, 4], [12, 72, 2], [14, 74, 2]],
        [[0, 72, 6], [6, 69, 2], [8, 71, 2], [10, 72, 2], [12, 76, 4]],
        [[0, 77, 3], [3, 76, 3], [6, 77, 2], [8, 81, 4], [12, 79, 2], [14, 77, 2]],
        [[0, 79, 3], [3, 77, 3], [6, 76, 2], [8, 74, 4], [12, 79, 4]],
        [[0, 76, 2], [2, 79, 2], [4, 83, 4], [8, 81, 2], [10, 79, 2], [12, 76, 4]],
        [[0, 81, 8], [8, 79, 2], [10, 76, 2], [12, 72, 4]],
      ];
      const notes = MEL[bar % 8];
      for (const [s, n, len] of notes) if (s === step) {
        this.synth(t, n + tr, st * len * 0.92, { type: 'square', vol: 0.032, a: 0.01, r: 0.12, cutoff: 3200, q: 0.7, bus: B, vib: 14, send: 0.6 });
        this.synth(t, n + tr + 12, st * len * 0.92, { type: 'sine', vol: 0.014, a: 0.01, r: 0.12, bus: B });
      }
    }
  }

  setVolumes(bgm, se) {
    this.bgmVol = bgm; this.seVol = se;
    if (!this.ready) return;
    this.bgm.gain.setTargetAtTime(bgm * 0.7, this.ctx.currentTime, 0.05);
    this.sfx.gain.setTargetAtTime(se, this.ctx.currentTime, 0.05);
    this.jingle.gain.setTargetAtTime(se, this.ctx.currentTime, 0.05);
  }
  setMuted(m) {
    this.muted = m;
    if (this.ready) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05);
  }
  duckMusic(amount, dur) {
    if (!this.ready) return;
    const g = this.bgm.gain, t = this.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(this.bgmVol * 0.7 * amount, t, 0.05);
    g.setTargetAtTime(this.bgmVol * 0.7, t + dur, 0.4);
  }
}
