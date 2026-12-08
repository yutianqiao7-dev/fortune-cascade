import { C, wb, LAYOUT } from './config.js';
import { Challenge } from './challenge.js';
import { BallLottery } from './lottery.js';

const SAVE_KEY = 'fortune_cascade_save_v1';

const PAYS = { crown: 25, diamond: 15, bell: 8, cherry: 4 };
const NAMES = { crown: 'クラウン', diamond: 'ダイヤ', bell: 'ベル', cherry: 'チェリー' };

export class Game {
  constructor({ phys, world, audio, lcd, fx, ui }) {
    Object.assign(this, { phys, world, audio, lcd, fx, ui });
    this.medals = 100;
    this.jpPool = 500;
    this.stock = 0;
    this.maxStock = 5;
    this.feverGauge = 0;
    this.feverMax = 8;
    this.feverTime = 0;
    this.stats = { in: 0, won: 0, lost: 0, jp: 0, maxMedals: 100, spins: 0, balls: 0 };
    this.borrowed = 0;
    this.busy = null;          // 'spin' | 'challenge' | 'effect'
    this.queue = [];           // JP チャレンジ待ち
    this.jpBalls = 0;          // 落とした JP ボール (3 個でチャレンジ)
    this.saves = 0;            // チャレンジの救済 (SAVE) の数
    this.challenge = new Challenge(audio);
    lcd.challenge = this.challenge;
    this.lottery = new BallLottery(audio);
    lcd.lottery = this.lottery;
    this.auto = false;
    this.showerQ = 0;          // 降ってくるメダル
    this.showerT = 0;
    this.pendingPay = 0;       // (互換用: 払い出しはすべてシャワーで降らす)
    this.winAgg = { n: 0, x: 0, t: 0 };
    this.combo = 0; this.lastWinT = -10;
    this.luckyT = 0;
    this.pendingBalls = 0;
    this.time = 0;
    this.effectMode = null; this.effectUntil = 0;
    this.timers = [];          // ゲーム内時間で動くタイマー
  }

  later(sec, fn) { this.timers.push({ at: this.time + sec, fn }); }

  // ---------- 保存 ----------
  load() {
    try {
      const d = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
      if (!d) return null;
      this.medals = d.medals ?? 100; this.jpPool = d.jpPool ?? 500; this.stock = d.stock ?? 0; this.feverGauge = d.feverGauge ?? 0;
      this.jpBalls = d.jpBalls ?? 0; this.saves = d.saves ?? 0; this.showerQ = (d.showerQ ?? 0) + (d.pendingPay ?? 0);
      this.stats = Object.assign(this.stats, d.stats || {}); this.borrowed = d.borrowed || 0;
      return d.field || null;
    } catch (e) { return null; }
  }
  save() {
    try {
      const d = { medals: this.medals, showerQ: this.showerQ, jpBalls: this.jpBalls, saves: this.saves, jpPool: this.jpPool, stock: this.stock, feverGauge: this.feverGauge, stats: this.stats, borrowed: this.borrowed, field: this.phys.serialize() };
      if (!d.field) delete d.field;
      localStorage.setItem(SAVE_KEY, JSON.stringify(d));
    } catch (e) { /* 保存できない環境 */ }
  }
  static wipe() { try { localStorage.removeItem(SAVE_KEY); } catch (e) { } }

  // ---------- 投入 ----------
  insert(u) {
    if (this.medals <= 0) return false;
    if (this.phys.bodiesCount > C.maxBodies) return false;
    this.medals--;
    this.stats.in++;
    this.jpPool += 1;
    this.phys.launch(u);
    this.audio.launch(u);
    this.ui.setMedals(this.medals);
    return true;
  }

  // ---------- フィールドのできごと ----------
  onLane(lane, p) {
    if (lane === 'check') {
      this.audio.check();
      this.fx.flash('laneC', 1);
      this.fx.sparkle(p, 26, [0.3, 0.95, 1], 5);
      const full = this.stock >= this.maxStock;
      if (!full) this.stock++;
      this.ui.floater(this.world.toScreen(p), full ? 'STOCK MAX' : 'CHECK!', 'check');
    } else {
      this.audio.feverPocket();
      this.fx.flash(lane === 'feverL' ? 'laneL' : 'laneR', 1);
      this.fx.sparkle(p, 18, [1, 0.3, 0.7], 4);
      if (this.feverTime > 0) {
        this.addShower(2);
        this.ui.floater(this.world.toScreen(p), '+2', 'fever');
      } else {
        this.feverGauge++;
        this.ui.floater(this.world.toScreen(p), `FEVER ${this.feverGauge}/${this.feverMax}`, 'fever');
        if (this.feverGauge >= this.feverMax) { this.feverGauge = 0; this.startFever(); }
      }
    }
  }

  onWin(o, p) {
    if (o.kind === 'ball') { this.onBallWon(p); return; }
    this.medals++;
    this.stats.won++;
    if (this.medals > this.stats.maxMedals) this.stats.maxMedals = this.medals;
    if (this.time - this.lastWinT < 0.7) this.combo++; else this.combo = 0;
    this.lastWinT = this.time;
    this.audio.win(p.x, this.combo);
    this.fx.sparkle({ x: p.x, y: 0.2, z: C.front }, 10, [1, 0.8, 0.35], 4.5);
    this.fx.flash('front', 0.5 + Math.min(0.5, this.combo * 0.08));
    const a = this.winAgg;
    if (a.n === 0) a.t = this.time;
    a.n++; a.x += p.x;
    this.ui.setMedals(this.medals, true);
  }

  onLost(o, p) {
    if (o.kind === 'ball') { this.audio.lost(p.x); return; }
    this.stats.lost++;
    this.audio.lost(p.x);
  }

  onBallWon(p) {
    this.stats.balls++;
    this.fx.sparkle({ x: p.x, y: 0.5, z: C.front }, 80, () => [Math.random(), Math.random(), 1], 9, 1.4);
    this.fx.flash('all', 1);
    this.audio.ballRelease();
    this.jpBalls++;
    // 1 個ごとに液晶で抽選 → 終わったら 3 個たまっていればチャレンジ
    this.queue.push({ type: 'lottery' });
  }

  startLottery() {
    this.busy = 'lottery';
    this.lcd.mode = 'lottery';
    this.lottery.start(this.jpBalls, c => this.onLotteryResult(c));
  }

  onLotteryResult(c) {
    if (c.k === 'medal') { this.addShower(c.v, 500); this.audio.winSmall(); }
    else if (c.k === 'jpup') { this.jpPool += c.v; this.ui.banner('JACKPOT UP', `+${c.v}`, ''); }
    else if (c.k === 'save') { this.saves = Math.min(3, this.saves + 1); this.ui.banner('SAVE GET!', 'FINAL で外れても 1 回やり直せる', 'cyan'); }
    else if (c.k === 'ball') { this.jpBalls++; this.ui.banner('BALL +1', 'JP BALL がもう 1 個！', 'rainbow'); }
    this.fx.flash('all', 0.6);
  }

  // 抽選が終わったとき: JP ボールが 3 個たまっていればチャレンジへ
  afterLottery() {
    if (this.jpBalls >= 3) {
      this.jpBalls -= 3;
      this.ui.banner('JP BALL ×3', 'JP CHALLENGE 突入！', 'rainbow');
      this.fx.confetti(80);
      this.queue.unshift({ type: 'challenge', reason: 'ball' });
      this.busyFor(1.2);
    } else {
      this.busyFor(0.3);
    }
  }

  // ---------- フィーバー ----------
  startFever() {
    this.feverTime = 20;
    this.phys.pusherSpeed = 1.3;
    this.audio.feverStart();
    this.audio.setMusicMode('fever');
    this.ui.banner('FEVER TIME', '20 SEC', 'rainbow');
    this.fx.flash('all', 1);
    this.fx.confetti(160);
    this.ui.flash();
  }

  // ---------- 抽選 ----------
  rollOutcome() {
    const fever = this.feverTime > 0;
    const ballsOnField = this.phys.ballCount + this.pendingBalls;
    const w = [
      ['seven', 0.012], ['fever', fever ? 0 : 0.03], ['ball', ballsOnField >= 2 ? 0 : 0.05],
      ['crown', 0.025], ['diamond', 0.04], ['bell', 0.06], ['cherry', 0.1],
    ];
    const mul = fever ? 1.5 : 1;
    let r = Math.random();
    for (const [s, p] of w) { r -= p * mul; if (r < 0) return { win: s }; }
    return { win: null };
  }

  startSpin() {
    this.stock--;
    this.stats.spins++;
    this.busy = 'spin';
    const out = this.rollOutcome();
    const syms = ['seven', 'crown', 'diamond', 'bell', 'cherry', 'ball', 'fever'];
    let reels, reach;
    if (out.win) {
      reels = [out.win, out.win, out.win];
      reach = ['seven', 'ball', 'fever'].includes(out.win) || Math.random() < 0.5;
    } else {
      reach = Math.random() < 0.3;
      const a = syms[(Math.random() * syms.length) | 0];
      let b = reach ? a : syms[(Math.random() * syms.length) | 0];
      if (!reach && b === a) b = syms[(syms.indexOf(a) + 1) % syms.length];
      let c = syms[(Math.random() * syms.length) | 0];
      if (c === a && b === a) c = syms[(syms.indexOf(a) + 2) % syms.length];
      reels = [a, b, c];
    }
    this.spinReach = reach;
    this.audio.duckMusic(reach ? 0.35 : 0.8, reach ? 6 : 2);
    this.lcd.spin(reels, reach, () => this.resolveSpin(out));
  }

  resolveSpin(out) {
    const s = out.win;
    if (!s) { this.audio.miss(); this.busy = null; return; }
    this.fx.flash('all', 0.8);
    if (PAYS[s]) {
      const n = PAYS[s];
      this.lcd.message(`+${n}`, `${NAMES[s]} そろい！`, '#ffd24a', 2.2);
      n >= 20 ? this.audio.winBig() : this.audio.winSmall();
      if (n >= 20) this.ui.banner(`${n} MEDALS`, 'WIN', '');
      this.addShower(n);
      this.fx.sparkle({ x: 0, y: 12, z: -10.5 }, 60, [1, 0.85, 0.3], 8);
      this.setEffect('win', 2);
      this.busyFor(2.2);
    } else if (s === 'ball') {
      this.lcd.message('BALL!', 'ジャックポットボール放出', '#c07aff', 2.4);
      this.audio.winBig();
      this.pendingBalls++;
      this.later(1.4, () => { this.releaseBall(); this.pendingBalls--; });
      this.setEffect('win', 2.5);
      this.busyFor(2.6);
    } else if (s === 'fever') {
      this.lcd.message('FEVER!', '', '#ff6fc0', 2.0);
      this.startFever();
      this.busyFor(2.4);
    } else if (s === 'seven') {
      this.lcd.message('777', 'JP CHALLENGE!!', '#ff3030', 2.0);
      this.audio.winBig();
      this.ui.banner('777', 'JP CHALLENGE 突入！', '');
      this.fx.confetti(120);
      this.busyFor(2.2, () => this.queue.unshift({ type: 'challenge', reason: '777' }));
    }
  }

  busyFor(sec, then) {
    this.busy = 'effect';
    this.later(sec, () => { this.busy = null; then && then(); });
  }
  setEffect(mode, sec) { this.effectMode = mode; this.effectUntil = this.time + sec; }

  releaseBall() {
    // プッシャーの手前 (下の段) に上から落とす: 上の段だとメダルの山にせき止められて進まない
    const x = (Math.random() - 0.5) * 6;
    const z = Math.min(5.2, this.phys.pusherFront() + 1.4 + Math.random() * 0.8);
    const o = this.phys.addCoin({ x, y: 4.5, z }, null, { x: 0, y: -2, z: 0.5 }, null, 'ball');
    this.audio.ballRelease();
    this.fx.sparkle({ x, y: 4.5, z }, 60, [0.8, 0.5, 1], 7, 1.2);
    this.ui.floater(this.world.toScreen({ x, y: 5, z }), 'JP BALL!', 'fever');
    return o;
  }

  // ---------- JP チャレンジ ----------
  startChallenge(reason) {
    this.busy = 'challenge';
    this.lcd.mode = 'challenge';
    this.duckT = 0;
    this.challenge.saves = this.saves;
    this.challenge.start(reason, (kind, v) => this.onChallengeResult(kind, v));
    this.ui.banner('JP CHALLENGE', reason === '777' ? '777 でチャレンジ！' : 'JP BALL 3 個でチャレンジ！', 'cyan');
    this.fx.flash('all', 1);
    this.ui.flash();
  }

  onChallengeResult(kind, v) {
    if (kind === 'save') { this.saves = Math.max(0, this.saves - 1); return; }
    if (kind === 'jp') {
      const amount = Math.floor(this.jpPool);
      this.stats.jp++;
      this.jpPool = 500;
      this.audio.jackpot();
      this.later(1.1, () => {
        this.ui.banner('JACKPOT!!', `${amount} MEDALS`, 'rainbow', true);
        this.ui.flash();
        this.world.shake = 1.2;
        this.fx.confetti(500);
        this.fx.flash('all', 1);
      });
      this.addShower(amount, 1600);
      this.setEffect('jp', 10);
    } else {
      v >= 100 ? this.audio.winBig() : this.audio.winSmall();
      if (v >= 50) { this.ui.banner(`${v} MEDALS`, 'JP CHALLENGE', ''); this.fx.confetti(v >= 100 ? 220 : 100); }
      this.addShower(v, 900);
      this.setEffect('win', 3);
    }
  }

  // ---------- メダルシャワー ----------
  addShower(n, delayMs = 0) {
    if (delayMs) { this.later(delayMs / 1000, () => { this.showerQ += n; }); return; }
    this.showerQ += n;
  }

  // 上からメダルを 1 枚降らす (フィールドが満杯のときは待つ)
  dropShowerCoin() {
    const room = C.maxBodies - this.phys.bodiesCount;
    if (room <= 0) return false;
    const pf = this.phys.pusherFront();
    const x = (Math.random() - 0.5) * 12.5;
    const z = C.backWallZ + 0.6 + Math.random() * Math.max(0.5, pf - C.backWallZ - 1.4);
    const q = { x: (Math.random() - 0.5) * 0.4, y: 0, z: (Math.random() - 0.5) * 0.4, w: 1 };
    const l = Math.hypot(q.x, q.y, q.z, q.w); q.x /= l; q.z /= l; q.w /= l;
    this.phys.addCoin({ x, y: 7.5 + Math.random() * 2, z }, q, { x: 0, y: -6, z: 0 }, { x: (Math.random() - 0.5) * 6, y: 0, z: (Math.random() - 0.5) * 6 });
    if (Math.random() < 0.25) this.fx.sparkle({ x, y: 8, z }, 4, [1, 0.85, 0.4], 2);
    return true;
  }

  // ---------- 毎フレーム ----------
  update(dt) {
    this.time += dt;
    if (this.timers.length) {
      const due = this.timers.filter(x => x.at <= this.time);
      if (due.length) { this.timers = this.timers.filter(x => x.at > this.time); for (const x of due) x.fn(); }
    }
    // 獲得数のまとめ表示
    const a = this.winAgg;
    if (a.n > 0 && this.time - a.t > 0.35) {
      const p = this.world.toScreen({ x: a.x / a.n, y: 0.6, z: C.front });
      this.ui.floater(p, `+${a.n}`, a.n >= 5 ? 'big' : '');
      a.n = 0; a.x = 0;
    }
    // 抽選キュー
    if (!this.busy) {
      if (this.queue.length) {
        const ev = this.queue.shift();
        if (ev.type === 'challenge') this.startChallenge(ev.reason);
        else if (ev.type === 'lottery') this.startLottery();
      } else if (this.stock > 0) this.startSpin();
    }
    // JP チャレンジ
    if (this.busy === 'challenge') {
      this.challenge.update(dt, this.auto);
      this.duckT -= dt;
      if (this.duckT <= 0) { this.duckT = 3; if (this.challenge.ts > 0.85) this.audio.duckMusic(0.3, 3.5); }
      if (!this.challenge.active) { this.lcd.mode = 'slot'; this.busyFor(0.8); }
    }
    // JP ボール抽選
    if (this.busy === 'lottery') {
      this.lottery.update(dt);
      if (!this.lottery.active) { this.lcd.mode = 'slot'; this.afterLottery(); }
    }
    // フィーバー
    if (this.feverTime > 0) {
      this.feverTime -= dt;
      this.luckyT -= dt;
      if (this.luckyT <= 0) { this.luckyT = 0.8; this.addShower(1); }
      if (this.feverTime <= 0) {
        this.feverTime = 0;
        this.phys.pusherSpeed = 1;
        this.audio.setMusicMode('normal');
        this.lcd.message('FEVER END', '', '#ff8ad0', 1.6);
      }
    }
    // シャワー (払い出しはすべて上から降らす)
    if (this.showerQ > 0) {
      this.showerT -= dt;
      const rate = this.showerQ > 40 ? 0.025 : 0.06;
      let guard = 0;
      while (this.showerT <= 0 && this.showerQ > 0 && guard++ < 6) {
        if (!this.dropShowerCoin()) { this.showerT = 0.1; break; }
        this.showerT += rate;
        this.showerQ--;
      }
      this.showerSndT = (this.showerSndT || 0) - dt;
      if (this.showerSndT <= 0) { const big = this.showerQ > 30; this.showerSndT = big ? 0.9 : 0.24; this.audio.shower(big); }
    }
    if (this.effectMode && this.time > this.effectUntil) this.effectMode = null;
  }

  ledMode() {
    if (this.lcd.mode === 'challenge') return this.effectMode === 'jp' ? 'jp' : 'roulette';
    if (this.lcd.mode === 'lottery') return 'spin';
    if (this.effectMode === 'jp') return 'jp';
    if (this.lcd.phase === 'spin' && this.lcd.reachStarted) return 'reach';
    if (this.feverTime > 0) return 'fever';
    if (this.lcd.phase === 'spin') return 'spin';
    return 'idle';
  }

  marqueeText() {
    if (this.feverTime > 0) return ['★★★ FEVER TIME ★★★  FEVERレーンでボーナス +3！  メダルが降ってくる！  ', 'fever'];
    if (this.lcd.mode === 'challenge') return ['☆ JP CHALLENGE ☆  3 段の円盤を突破して JACKPOT ' + Math.floor(this.jpPool) + ' 枚を狙え！  ', 'jp'];
    return [`★ FORTUNE CASCADE ★  中央 CHECK でスロット抽選！  左右 FEVER でゲージUP！  JP ボールを 3 個落とすか 777 で JP CHALLENGE！  JACKPOT ${Math.floor(this.jpPool)} 枚  `, 'idle'];
  }
}

export { SAVE_KEY };
