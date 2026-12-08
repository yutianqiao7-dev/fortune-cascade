// 画面上の HTML 表示
const $ = id => document.getElementById(id);

export class UI {
  constructor() {
    this.medalEl = $('medalCount');
    this.jpEl = $('jpValue');
    this.floaters = $('floaters');
    this.bannerEl = $('banner');
    this.flashEl = $('flash');
    this.shown = 0;
    this.target = 0;
  }

  setMedals(n, bump) {
    this.target = n;
    if (bump) {
      this.medalEl.classList.add('bump');
      clearTimeout(this._bt);
      this._bt = setTimeout(() => this.medalEl.classList.remove('bump'), 90);
    }
  }

  update(dt, jp) {
    // 数字は少しずつ追いかける
    if (this.shown !== this.target) {
      const d = this.target - this.shown;
      const step = Math.sign(d) * Math.max(1, Math.floor(Math.abs(d) * Math.min(1, dt * 12)));
      this.shown += Math.abs(step) > Math.abs(d) ? d : step;
      this.medalEl.textContent = this.shown.toLocaleString();
    }
    const j = Math.floor(jp);
    if (j !== this._jp) { this._jp = j; this.jpEl.textContent = j.toLocaleString(); }
  }

  floater(p, text, cls = '') {
    if (!p || p.x < -50 || p.y < -50 || p.x > innerWidth + 50 || p.y > innerHeight + 50) return;
    const el = document.createElement('div');
    el.className = 'floater ' + cls;
    el.textContent = text;
    el.style.left = p.x + 'px'; el.style.top = p.y + 'px';
    this.floaters.appendChild(el);
    setTimeout(() => el.remove(), 1400);
    if (this.floaters.children.length > 30) this.floaters.firstChild.remove();
  }

  banner(main, sub = '', cls = '', long = false) {
    const b = this.bannerEl;
    $('bannerMain').textContent = main;
    $('bannerSub').textContent = sub;
    b.className = '';
    void b.offsetWidth;
    b.className = 'show ' + cls + (long ? ' long' : '');
  }

  flash() {
    const f = this.flashEl;
    f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
  }

  showBorrow(v) { $('btnBorrow').classList.toggle('hidden', !v); }

  setStats(game) {
    const s = game.stats;
    $('stats').innerHTML = `
      投入したメダル <b>${s.in.toLocaleString()}</b> 枚<br>
      獲得したメダル <b>${s.won.toLocaleString()}</b> 枚<br>
      スロット抽選 <b>${s.spins.toLocaleString()}</b> 回 ／ ボール獲得 <b>${s.balls}</b> 回<br>
      ジャックポット <b>${s.jp}</b> 回 ／ 最高所持 <b>${s.maxMedals.toLocaleString()}</b> 枚<br>
      借りたメダル <b>${game.borrowed.toLocaleString()}</b> 枚`;
  }
}
