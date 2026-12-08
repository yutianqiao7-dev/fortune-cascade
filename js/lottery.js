// JP ボール抽選: ボールが 1 個落ちるたびに液晶で光が走って、止まったマスの景品がもらえる
const TAU = Math.PI * 2;
const R = (a, b) => a + Math.random() * (b - a);

// マス (左上から時計回りに 8 マス)。w は当たりやすさ
export const LOT_CELLS = [
  { k: 'medal', v: 5, label: '5', sub: 'MEDALS', w: 0.17, col: '#3a8cff' },
  { k: 'jpup', v: 50, label: 'JP+50', sub: 'JACKPOT UP', w: 0.08, col: '#ffb400' },
  { k: 'medal', v: 10, label: '10', sub: 'MEDALS', w: 0.12, col: '#3a8cff' },
  { k: 'save', v: 1, label: 'SAVE', sub: 'FINAL やり直し', w: 0.12, col: '#3fe0a0' },
  { k: 'medal', v: 5, label: '5', sub: 'MEDALS', w: 0.17, col: '#3a8cff' },
  { k: 'ball', v: 1, label: 'BALL+1', sub: 'JP BALL 追加', w: 0.13, col: '#d05aff' },
  { k: 'medal', v: 25, label: '25', sub: 'MEDALS', w: 0.07, col: '#ff5a8a' },
  { k: 'jpup', v: 50, label: 'JP+50', sub: 'JACKPOT UP', w: 0.08, col: '#ffb400' },
];
const CELLS = LOT_CELLS;

export class BallLottery {
  constructor(audio) { this.audio = audio; this.active = false; }

  // balls: 今の JP ボール数 (表示用), onResult(cell)
  start(balls, onResult) {
    this.active = true;
    this.balls = balls;
    this.onResult = onResult;
    this.phase = 'intro'; this.phaseT = 0;
    // 当たりを先に決める
    let r = Math.random() * CELLS.reduce((s, c) => s + c.w, 0), target = 0;
    for (let i = 0; i < CELLS.length; i++) { r -= CELLS[i].w; if (r < 0) { target = i; break; } }
    this.target = target;
    this.pos = (Math.random() * CELLS.length) | 0;
    // 何コマ進むか: 2 周以上 + 目的地まで
    const dist = ((target - this.pos) % 8 + 8) % 8;
    this.stepsLeft = 16 + dist + (Math.random() < 0.5 ? 8 : 0);
    // ときどき「1 コマ手前で止まった…と見せかけて動く」
    this.fake = Math.random() < 0.3;
    this.stepI = 0;
    this.stepT = 0;
    this.hit = -1;
    this.trail = [];
    this.audio.lotStart();
  }

  stepInterval() {
    // 最初は速く、最後の 8 コマで急に遅くなる
    const left = this.stepsLeft;
    if (left > 8) return 0.045;
    return 0.06 + (8 - left) * (8 - left) * 0.0065;
  }

  update(dt) {
    if (!this.active) return;
    this.phaseT += dt;
    if (this.phase === 'intro') {
      if (this.phaseT > 0.55) { this.phase = 'run'; this.phaseT = 0; this.stepT = 0; }
    } else if (this.phase === 'run') {
      this.stepT -= dt;
      while (this.stepT <= 0 && this.phase === 'run') {
        if (this.fake && this.stepsLeft === 1) {
          // 止まったふり
          this.phase = 'fake'; this.phaseT = 0;
          this.audio.lotFake();
          break;
        }
        this.advance();
        if (this.stepsLeft <= 0) { this.land(); break; }
        this.stepT += this.stepInterval();
      }
    } else if (this.phase === 'fake') {
      if (this.phaseT > 0.85) {
        this.advance();
        this.land(true);
      }
    } else if (this.phase === 'result') {
      if (this.phaseT > 1.5) { this.phase = 'outro'; this.phaseT = 0; }
    } else if (this.phase === 'outro') {
      if (this.phaseT > 0.3) this.active = false;
    }
  }

  advance() {
    this.trail.unshift(this.pos);
    this.trail.length = Math.min(this.trail.length, 3);
    this.pos = (this.pos + 1) % CELLS.length;
    this.stepsLeft--;
    this.audio.lotTick(this.stepsLeft);
  }

  land(afterFake) {
    this.phase = 'result'; this.phaseT = 0;
    this.hit = this.pos;
    this.trail = [];
    const c = CELLS[this.hit];
    this.audio.lotHit(c.k, afterFake);
    this.flash = afterFake ? 1 : 0.6;
    this.onResult(c);
  }

  // ---------- 描画 (液晶キャンバス 1280x652, 上 115px と下 92px はほかの表示) ----------
  cellRect(i, W) {
    // 4 x 2 の枠を時計回りに並べる: 上段 左→右, 下段 右→左
    const cw = 230, ch = 150, gap = 22;
    const x0 = W / 2 - (cw * 4 + gap * 3) / 2;
    const row = i < 4 ? 0 : 1;
    const col = i < 4 ? i : 7 - i;
    return [x0 + col * (cw + gap), 178 + row * (ch + gap), cw, ch];
  }

  draw(g, W, H, t) {
    const a = this.phase === 'intro' ? Math.min(1, this.phaseT / 0.3) : this.phase === 'outro' ? 1 - this.phaseT / 0.3 : 1;
    this.flash = Math.max(0, (this.flash || 0) - 1 / 30);
    g.save();
    g.globalAlpha = Math.max(0, a);
    // 暗幕
    g.fillStyle = 'rgba(8,0,20,0.72)'; g.fillRect(0, 115, W, H - 115 - 92);
    // タイトル
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '400 40px "Dela Gothic One", sans-serif';
    g.lineWidth = 8; g.strokeStyle = '#1a0030'; g.strokeText('JP BALL 抽選', W / 2, 148);
    const tg = g.createLinearGradient(0, 128, 0, 168); tg.addColorStop(0, '#fff'); tg.addColorStop(1, '#d07aff');
    const res = this.phase === 'result' || this.phase === 'outro';
    if (!res) { g.fillStyle = tg; g.shadowColor = '#c040ff'; g.shadowBlur = 16; g.fillText('JP BALL 抽選', W / 2, 148); }
    g.shadowBlur = 0;

    // 当たったマスは最後に (一番上に) 描く
    const order = [...CELLS.keys()];
    if (res) { order.splice(order.indexOf(this.hit), 1); order.push(this.hit); }
    for (const i of order) {
      const c = CELLS[i];
      const [x, y, w, h] = this.cellRect(i, W);
      const cur = this.phase !== 'intro' && i === this.pos;
      const tr = this.trail.indexOf(i);
      const won = this.phase === 'result' || this.phase === 'outro' ? i === this.hit : false;
      const blink = won && Math.floor(t * 10) % 2 === 0;
      const fakeBlink = this.phase === 'fake' && cur && Math.floor(t * 16) % 2 === 0;
      let lit = cur ? 1 : tr >= 0 ? 0.45 - tr * 0.13 : 0;
      if (won) lit = blink ? 1 : 0.6;
      if (this.phase === 'fake' && cur) lit = fakeBlink ? 1 : 0.5;
      // 結果が出たら、当たり以外は暗く沈める
      if (res && !won) { g.save(); g.globalAlpha = Math.max(0, a) * 0.16; }
      if (won) { lit = 1; }
      // 枠
      const age = this.phaseT;
      const sc = won ? (age < 0.18 ? 1.7 - age / 0.18 * 0.55 : 1.15 + 0.04 * Math.sin(t * 8)) : 1;
      g.save();
      g.translate(x + w / 2, y + h / 2);
      if (won) {
        // 後ろで回る光
        g.save(); g.globalCompositeOperation = 'lighter'; g.rotate(t * 1.5);
        for (let r = 0; r < 12; r++) {
          g.rotate(TAU / 12);
          g.fillStyle = `hsla(${(r * 30 + t * 200) % 360},100%,65%,0.22)`;
          g.beginPath(); g.moveTo(0, 0); g.lineTo(-26, -260); g.lineTo(26, -260); g.fill();
        }
        g.restore();
      }
      g.scale(sc, sc);
      const bg = g.createLinearGradient(0, -h / 2, 0, h / 2);
      bg.addColorStop(0, lit > 0 ? '#ffffff' : '#2a1a48');
      bg.addColorStop(0.2, lit > 0 ? c.col : '#1a0f30');
      bg.addColorStop(1, lit > 0 ? '#1a0030' : '#0a0618');
      g.globalAlpha = Math.max(0, a) * (lit > 0 ? 0.35 + 0.65 * lit : 1);
      g.fillStyle = bg;
      g.shadowColor = c.col; g.shadowBlur = lit > 0 ? 34 * lit : 0;
      this.rr(g, -w / 2, -h / 2, w, h, 18); g.fill();
      g.globalAlpha = Math.max(0, a);
      g.shadowBlur = 0;
      g.lineWidth = won ? 10 : lit > 0 ? 6 : 3; g.strokeStyle = won ? `hsl(${(t * 300) % 360},100%,70%)` : lit > 0 ? '#fff6c0' : '#4a3a70';
      if (won) { g.shadowColor = g.strokeStyle; g.shadowBlur = 30; }
      this.rr(g, -w / 2, -h / 2, w, h, 18); g.stroke();
      g.shadowBlur = 0;
      // 中身
      g.font = `400 ${c.label.length > 4 ? 46 : 64}px "Dela Gothic One", sans-serif`;
      g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,0.7)'; g.strokeText(c.label, 0, -12);
      g.fillStyle = lit > 0 ? '#ffffff' : '#9a8ac0';
      g.fillText(c.label, 0, -12);
      g.font = '700 22px "M PLUS Rounded 1c", sans-serif';
      g.fillStyle = lit > 0 ? '#fff2c0' : '#6a5a90';
      g.fillText(c.sub, 0, 44);
      if (won) {
        // 「当選!」の札
        g.save(); g.translate(0, -h / 2 - 4); g.rotate(-0.06);
        g.fillStyle = '#ff2050'; g.shadowColor = '#ff2050'; g.shadowBlur = 16;
        this.rr(g, -62, -22, 124, 44, 22); g.fill();
        g.shadowBlur = 0; g.lineWidth = 3; g.strokeStyle = '#fff'; this.rr(g, -62, -22, 124, 44, 22); g.stroke();
        g.font = '400 28px "Dela Gothic One", sans-serif'; g.fillStyle = '#fff'; g.fillText('当選!', 0, 1);
        g.restore();
      }
      g.restore();
      if (res && !won) g.restore();
    }

    // 「!?」
    if (this.phase === 'fake') {
      const s = 1 + 0.15 * Math.sin(this.phaseT * 30);
      g.save(); g.translate(W / 2, 352); g.scale(s, s);
      g.font = '400 84px "Dela Gothic One", sans-serif';
      g.lineWidth = 10; g.strokeStyle = '#1a0010'; g.strokeText('!?', 0, 0);
      g.fillStyle = '#ff4060'; g.shadowColor = '#ff2040'; g.shadowBlur = 24; g.fillText('!?', 0, 0);
      g.restore();
    }
    // 結果
    if (this.phase === 'result') {
      const c = CELLS[this.hit];
      const age = this.phaseT;
      const s = age < 0.15 ? 0.3 + age / 0.15 * 0.8 : age < 0.3 ? 1.1 - (age - 0.15) * 0.66 : 1;
      const txt = c.k === 'medal' ? `+${c.v} MEDALS` : c.k === 'jpup' ? 'JACKPOT +50' : c.k === 'save' ? 'SAVE GET!' : 'BALL +1 !!';
      g.save(); g.translate(W / 2, 146); g.scale(s, s);
      g.font = '400 54px "Dela Gothic One", sans-serif';
      g.lineWidth = 12; g.strokeStyle = '#1a0010'; g.strokeText(txt, 0, 0);
      const mg = g.createLinearGradient(0, -40, 0, 40); mg.addColorStop(0, '#fff'); mg.addColorStop(0.5, c.col); mg.addColorStop(1, '#ff6a00');
      g.fillStyle = mg; g.shadowColor = c.col; g.shadowBlur = 26; g.fillText(txt, 0, 0);
      g.restore();
    }
    if (this.flash > 0) { g.fillStyle = `rgba(255,255,255,${Math.min(0.6, this.flash * 0.6)})`; g.fillRect(0, 115, W, H - 115 - 92); }
    g.restore();
  }

  rr(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
}
