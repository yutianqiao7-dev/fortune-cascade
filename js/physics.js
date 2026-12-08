import RAPIER from 'https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.14.0/rapier.es.js';
import { C, BQ, bw, wb, qmul, qaxis, LAYOUT, pegPositions } from './config.js';

export class Physics {
  async init() {
    await RAPIER.init();
    this.R = RAPIER;
    const w = this.world = new RAPIER.World({ x: 0, y: C.gravity, z: 0 });
    w.timestep = C.dt;
    w.integrationParameters.numSolverIterations = 6;
    this.time = 0;
    this.pusherPhase = 0;
    this.pusherSpeed = 1;
    this.guardPhase = 0;
    this.windAngle = 0;
    this.bodies = [];        // メダルとボール
    this.nextId = 1;
    this.buildStatic();
    this.buildMovers();
  }

  box(body, hx, hy, hz, p, q, fr = 0.4, re = 0.1) {
    const d = this.R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(p.x, p.y, p.z).setFriction(fr).setRestitution(re);
    if (q) d.setRotation(q);
    return this.world.createCollider(d, body);
  }

  buildStatic() {
    const R = this.R, w = this.world;
    const fixed = this.fixed = w.createRigidBody(R.RigidBodyDesc.fixed());
    const g = C.gutterZ;
    // 床
    this.box(fixed, 7, 0.25, (g + 14) / 2, { x: 0, y: -0.25, z: (g - 14) / 2 }, null, 0.42, 0.08);
    this.box(fixed, C.gutterInnerX, 0.25, (C.front - g) / 2, { x: 0, y: -0.25, z: (C.front + g) / 2 }, null, 0.42, 0.08);
    // 側壁
    for (const sx of [-1, 1]) this.box(fixed, 0.5, 8, 10.5, { x: sx * (C.wallX + 0.5), y: 6, z: -3.5 }, null, 0.2, 0.15);
    // 奥の壁(プッシャー上)
    const bwH = (C.backWallTop - C.backWallBottom) / 2;
    this.box(fixed, 7, bwH, 4, { x: 0, y: C.backWallBottom + bwH, z: C.backWallZ - 4 }, null, 0.3, 0.1);
    // 盤面
    const B = C.board, L = B.L, gp = B.gap;
    let p = bw(0, -L / 2, -0.15); this.box(fixed, B.halfW, 0.15, L / 2, p, BQ, 0.08, 0.05);
    p = bw(0, -L / 2, gp + 0.06); this.box(fixed, B.halfW, 0.06, L / 2, p, BQ, 0.02, 0.05);
    p = bw(0, -L - 0.12, gp / 2); this.box(fixed, B.halfW, gp / 2 + 0.1, 0.12, p, BQ, 0.1, 0.1);
    // 釘
    for (const pg of pegPositions()) {
      const pp = bw(pg.u, pg.s, gp / 2);
      const d = R.ColliderDesc.cylinder(gp / 2, 0.12).setTranslation(pp.x, pp.y, pp.z).setRotation(BQ).setFriction(0.05).setRestitution(0.5);
      w.createCollider(d, fixed);
    }
    // レーン仕切り
    for (const u of LAYOUT.dividers) {
      p = bw(u, -0.45, gp / 2); this.box(fixed, 0.06, gp / 2, 0.45, p, BQ, 0.1, 0.2);
    }
  }

  buildMovers() {
    const R = this.R, w = this.world, P = C.pusher;
    const front = P.fMin;
    this.pusher = w.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, P.hy + 0.003, front - P.hz));
    w.createCollider(R.ColliderDesc.cuboid(P.hx, P.hy, P.hz).setFriction(0.55).setRestitution(0.05), this.pusher);

    const gp = C.board.gap;
    this.windmills = LAYOUT.windmills.map(wm => {
      const p = bw(wm.u, wm.s, gp / 2);
      const body = w.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x, p.y, p.z).setRotation(BQ));
      for (let k = 0; k < 2; k++) {
        const d = R.ColliderDesc.cuboid(LAYOUT.windmillR, gp / 2 - 0.03, 0.07).setRotation(qaxis(0, 1, 0, k * Math.PI / 2)).setFriction(0.1).setRestitution(0.4);
        w.createCollider(d, body);
      }
      return { body, ...wm, angle: 0 };
    });

    const G = LAYOUT.guard;
    const gpos = bw(0, G.s, gp / 2);
    this.guard = w.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(gpos.x, gpos.y, gpos.z).setRotation(BQ));
    w.createCollider(R.ColliderDesc.cuboid(G.halfLen, gp / 2 - 0.03, 0.15).setFriction(0.1).setRestitution(0.35), this.guard);
    this.guardU = 0;
  }

  pusherFront() {
    const P = C.pusher;
    return P.fMin + (P.fMax - P.fMin) * (0.5 - 0.5 * Math.cos(this.pusherPhase));
  }

  step() {
    const dt = C.dt, P = C.pusher;
    this.time += dt;
    this.pusherPhase += dt * Math.PI * 2 / P.period * this.pusherSpeed;
    const f = this.pusherFront();
    this.pusher.setNextKinematicTranslation({ x: 0, y: P.hy + 0.003, z: f - P.hz });

    const gp = C.board.gap;
    for (const wm of this.windmills) {
      wm.angle += dt * 1.6 * wm.dir;
      wm.body.setNextKinematicRotation(qmul(BQ, qaxis(0, 1, 0, wm.angle)));
    }
    const G = LAYOUT.guard;
    this.guardPhase += dt * Math.PI * 2 / G.period;
    this.guardU = Math.sin(this.guardPhase) * G.range;
    const gpos = bw(this.guardU, G.s, gp / 2);
    this.guard.setNextKinematicTranslation(gpos);

    this.world.step();
  }

  addCoin(p, q, v, av, kind = 'coin') {
    const R = this.R;
    const bd = R.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setCcdEnabled(true)
      .setLinearDamping(0.05).setAngularDamping(0.4);
    if (q) bd.setRotation(q);
    if (v) bd.setLinvel(v.x, v.y, v.z);
    if (av) bd.setAngvel(av);
    const body = this.world.createRigidBody(bd);
    let cd;
    if (kind === 'ball') {
      cd = R.ColliderDesc.ball(C.ballR).setDensity(2.2).setFriction(0.22).setRestitution(0.15);
    } else {
      const br = 0.025;
      cd = R.ColliderDesc.roundCylinder(C.coinH / 2 - br, C.coinR - br, br).setDensity(1).setFriction(0.32).setRestitution(0.12);
    }
    this.world.createCollider(cd, body);
    const o = { id: this.nextId++, body, kind, onBoard: false, pv: { x: 0, y: 0, z: 0 }, age: 0, gone: false };
    this.bodies.push(o);
    return o;
  }

  remove(o) {
    if (o.gone) return;
    o.gone = true;
    this.world.removeRigidBody(o.body);
  }

  compact() {
    this.bodies = this.bodies.filter(o => !o.gone);
  }

  // 投入: 盤面の上端から
  launch(u) {
    const gp = C.board.gap;
    const p = bw(u, -C.board.L + 0.65, gp / 2);
    const v = { x: (Math.random() - 0.5) * 0.8, y: 0, z: 0 };
    // 下り方向に初速
    const sp = 3.5;
    v.y += -Math.sin(C.board.theta) * sp; v.z += Math.cos(C.board.theta) * sp;
    const o = this.addCoin(p, BQ, v, null, 'coin');
    o.onBoard = true;
    return o;
  }

  serialize() {
    return {
      phase: this.pusherPhase,
      b: this.bodies.filter(o => !o.gone && !o.onBoard).map(o => {
        const t = o.body.translation(), r = o.body.rotation();
        return [o.kind === 'ball' ? 1 : 0, +t.x.toFixed(3), +t.y.toFixed(3), +t.z.toFixed(3), +r.x.toFixed(4), +r.y.toFixed(4), +r.z.toFixed(4), +r.w.toFixed(4)];
      }),
    };
  }

  restore(data) {
    this.pusherPhase = data.phase || 0;
    this.pusher.setTranslation({ x: 0, y: C.pusher.hy + 0.003, z: this.pusherFront() - C.pusher.hz }, true);
    for (const a of data.b) {
      this.addCoin({ x: a[1], y: a[2], z: a[3] }, { x: a[4], y: a[5], z: a[6], w: a[7] }, null, null, a[0] ? 'ball' : 'coin');
    }
  }
}

