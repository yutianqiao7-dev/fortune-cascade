// ゲーム全体の寸法・定数
export const C = {
  gravity: -80,
  dt: 1 / 120,
  maxSteps: 4,

  coinR: 0.5,
  coinH: 0.16,
  ballR: 0.9,

  wallX: 7,            // 内壁の x
  front: 7,            // 床の手前端 z
  gutterZ: 3.6,        // ここより手前は両脇が落とし穴
  gutterInnerX: 6.0,   // 落とし穴の内側 x

  pusher: { hx: 6.97, hy: 0.6, hz: 5.5, fMin: -1.0, fMax: 2.6, period: 4.4 },

  backWallZ: -6,
  backWallBottom: 1.27,
  backWallTop: 3.0,

  board: {
    theta: 55 * Math.PI / 180,
    B: { x: 0, y: 3.0, z: -6.0 },
    L: 8,
    gap: 0.3,
    halfW: 7,
  },

  maxBodies: 700,
};

const th = C.board.theta;
export const BD = { x: 0, y: -Math.sin(th), z: Math.cos(th) };   // 盤面の下り方向
export const BN = { x: 0, y: Math.cos(th), z: Math.sin(th) };    // 盤面の法線
export const BQ = { x: Math.sin(th / 2), y: 0, z: 0, w: Math.cos(th / 2) }; // 盤面の傾き

// 盤面ローカル (u: 横, s: 下り方向 [-L..0], h: 盤面からの高さ) → ワールド
export function bw(u, s, h) {
  const B = C.board.B;
  return { x: u, y: B.y + s * BD.y + h * BN.y, z: B.z + s * BD.z + h * BN.z };
}
// ワールド → 盤面ローカル
export function wb(p) {
  const B = C.board.B;
  const dx = p.x - B.x, dy = p.y - B.y, dz = p.z - B.z;
  return { u: dx, s: dy * BD.y + dz * BD.z, h: dy * BN.y + dz * BN.z };
}

// クォータニオン小道具
export function qmul(a, b) {
  return {
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  };
}
export function qaxis(ax, ay, az, ang) {
  const s = Math.sin(ang / 2);
  return { x: ax * s, y: ay * s, z: az * s, w: Math.cos(ang / 2) };
}

// 盤面の部品配置
export const LAYOUT = {
  windmills: [{ u: -4.1, s: -4.3, dir: 1 }, { u: 4.1, s: -4.3, dir: -1 }],
  windmillR: 1.05,
  guard: { s: -1.75, halfLen: 1.15, range: 4.6, period: 5.2 },
  // 下端のレーン仕切り (u 位置)
  dividers: [-5.35, -3.85, -0.7, 0.7, 3.85, 5.35],
  laneCheck: [-0.62, 0.62],
  laneFeverL: [-5.27, -3.93],
  laneFeverR: [3.93, 5.27],
};

export function pegPositions() {
  const pegs = [];
  const rowGap = 1.0, colGap = 1.9;   // 斜め隣の釘の間がメダル直径(1.0)より十分広くなるように
  let row = 0;
  for (let s = -6.25; s <= -3.2; s += rowGap, row++) {
    // 左右対称に並べる (偶数行は ±colGap/2 の位置、奇数行は中央にも釘)
    const off = (row % 2 === 0) ? colGap / 2 : 0;
    const n = Math.floor((6.5 - off) / colGap);
    for (let k = -n - (off ? 1 : 0); k <= n; k++) {
      const u = off + k * colGap;
      if (Math.abs(u) > 6.5) continue;
      let ok = true;
      for (const w of LAYOUT.windmills) {
        if (Math.hypot(u - w.u, s - w.s) < LAYOUT.windmillR + 0.75) ok = false;
      }
      if (ok) pegs.push({ u, s });
    }
  }
  // CHECK 入口の命釘
  pegs.push({ u: -0.67, s: -1.2 }, { u: 0.67, s: -1.2 });
  // 真ん中狙いのメダルを左右に散らす道釘
  pegs.push({ u: 0, s: -2.45 });
  // FEVER 入口の両脇の釘
  pegs.push({ u: -3.95, s: -1.15 }, { u: -5.25, s: -1.15 }, { u: 3.95, s: -1.15 }, { u: 5.25, s: -1.15 });
  // FEVER 入口の真上をふさぐ釘 (斜めから入ったときだけ入賞)
  pegs.push({ u: -4.6, s: -2.75 }, { u: 4.6, s: -2.75 });
  return pegs;
}
