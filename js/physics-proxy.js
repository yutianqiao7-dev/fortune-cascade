// メイン側から見た物理ワーカーの窓口
export class PhysicsProxy {
  constructor() {
    this.worker = new Worker(new URL('./physics-worker.js', import.meta.url), { type: 'module' });
    this.snap = { n: 0, xf: new Float32Array(0), onBoard: 0, balls: 0, pusherZ: -1, wind: [0, 0], guardU: 0 };
    this.events = [];
    this.state = null;
    this._speed = 1;
    this.count = 0;
    this.pending = 0;   // 送ったがまだ反映されていない追加数
  }

  init(field, onProgress) {
    return new Promise((resolve, reject) => {
      this.worker.onerror = e => reject(new Error(e.message || '物理ワーカーの起動に失敗しました'));
      this.worker.onmessage = ev => {
        const m = ev.data;
        if (m.t === 'progress') onProgress && onProgress(m.p, m.text);
        else if (m.t === 'frame') this.onFrame(m);
        else if (m.t === 'state') this.state = m.data;
        else if (m.t === 'ready') resolve();
        else if (m.t === 'debug') this.debug = m.list;
      };
      this.worker.postMessage({ t: 'init', field });
    });
  }

  onFrame(m) {
    this.snap = m;
    this.count = m.n + (m.q || 0);
    this.pending = 0;
    if (m.ev.length) this.events.push(...m.ev);
  }

  takeEvents() { const e = this.events; this.events = []; return e; }

  get bodiesCount() { return this.count + this.pending; }
  get ballCount() { return this.snap.balls; }
  get onBoardCount() { return this.snap.onBoard; }
  pusherFront() { return this.snap.pusherZ; }

  launch(u) { this.pending++; this.worker.postMessage({ t: 'launch', u }); }
  addCoin(p, q, v, av, kind = 'coin') { this.pending++; this.worker.postMessage({ t: 'add', p, q, v, av, kind }); }
  set pusherSpeed(v) { this._speed = v; this.worker.postMessage({ t: 'speed', v }); }
  get pusherSpeed() { return this._speed; }
  requestState() { this.worker.postMessage({ t: 'serialize' }); }
  serialize() { return this.state; }
  pause(v) { this.worker.postMessage({ t: 'pause', v }); }
}
