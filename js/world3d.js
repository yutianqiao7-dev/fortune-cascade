import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { C, BD, BN, BQ, bw, qmul, qaxis, LAYOUT, pegPositions } from './config.js';
import * as TX from './textures.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const BQT = new THREE.Quaternion(BQ.x, BQ.y, BQ.z, BQ.w);

const VignetteShader = {
  uniforms: { tDiffuse: { value: null }, uStrength: { value: 0.9 }, uTime: { value: 0 }, uAberr: { value: 0.0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uStrength; uniform float uTime; uniform float uAberr; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 d = vUv - 0.5;
      vec4 col;
      if (uAberr > 0.0) {
        vec2 o = d * uAberr;
        col = vec4(texture2D(tDiffuse, vUv + o).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - o).b, 1.0);
      } else col = texture2D(tDiffuse, vUv);
      float v = smoothstep(0.85, 0.2, length(d * vec2(1.0, 1.15)));
      col.rgb *= mix(1.0, v, uStrength * 0.55);
      col.rgb += (hash(vUv * 900.0 + uTime) - 0.5) * 0.015;
      gl_FragColor = col;
    }`,
};

export class World3D {
  constructor(canvas) {
    this.canvas = canvas;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x05030a);
    this.scene.fog = new THREE.Fog(0x05030a, 45, 90);
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
    this.views = [
      { name: 'main', pos: V(0, 19.8, 27.2), look: V(0, 7.3, -2.6) },
      { name: 'field', pos: V(0, 11.5, 15.5), look: V(0, 1.2, 0.5) },
      { name: 'board', pos: V(0, 14.5, 8.5), look: V(0, 7.6, -9.0) },
    ];
    this.viewIndex = 0;
    this.camPos = this.views[0].pos.clone();
    this.camLook = this.views[0].look.clone();
    this.camOverride = null;
    this.shake = 0;
    this.mouse = { x: 0, y: 0 };
    this.quality = 'high';
    this.rouletteView = { pos: V(0, 14.4, 3.2), look: V(0, 12.9, -11.2) };
  }

  async build(images) {
    this.images = images || {};
    this.makeEnv();
    this.makeLights();
    this.makeComposer();
    this.makeCabinet();
    this.makeBoard();
    this.makeCoinsMesh();
    this.makeLeds();
    this.makeBackdrop();
    this.resize();
  }

  // ---------- 環境マップ (ゲームセンターの照明を映り込ませる) ----------
  makeEnv() {
    const es = new THREE.Scene();
    const room = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.MeshBasicMaterial({ color: 0x0a0614, side: THREE.BackSide }));
    es.add(room);
    const panel = (w, h, col, pos, look, k = 1) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), side: THREE.DoubleSide }));
      m.position.copy(pos); m.lookAt(look); es.add(m);
    };
    const o = V(0, 0, 0);
    panel(30, 8, 0xffffff, V(0, 30, 10), o, 3.2);   // 天井の照明
    panel(14, 5, 0xfff0d0, V(0, 18, 30), o, 2.5);   // 手前上
    panel(6, 30, 0xff3fa4, V(-30, 5, 0), o, 2.2);   // 左ピンク
    panel(6, 30, 0x3fd8ff, V(30, 5, 0), o, 2.2);    // 右シアン
    panel(20, 4, 0xffc040, V(0, 6, -30), o, 2.0);   // 奥ゴールド
    panel(10, 3, 0x9b5bff, V(-15, -10, 20), o, 1.6);
    panel(10, 3, 0xff8a3f, V(18, -8, 18), o, 1.4);
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * Math.PI * 2;
      panel(2, 2, new THREE.Color().setHSL(i / 14, 0.9, 0.6), V(Math.cos(a) * 35, 14, Math.sin(a) * 35), o, 2.2);
    }
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.envMap = pm.fromScene(es, 0.03).texture;
    this.scene.environment = this.envMap;
    this.scene.environmentIntensity = 1.0;
    pm.dispose();
  }

  makeLights() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0x8c7cff, 0x1a0820, 0.35));
    const key = this.key = new THREE.DirectionalLight(0xfff1dc, 2.6);
    key.position.set(2, 30, 14);
    key.target.position.set(0, 0, -2);
    key.castShadow = true;
    const sc = key.shadow.camera;
    sc.left = -10; sc.right = 10; sc.top = 14; sc.bottom = -14; sc.near = 5; sc.far = 60;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 3;
    s.add(key, key.target);
    this.pinkL = new THREE.PointLight(0xff3fa4, 60, 30, 1.6); this.pinkL.position.set(-9, 7, 3); s.add(this.pinkL);
    this.cyanL = new THREE.PointLight(0x3fd8ff, 60, 30, 1.6); this.cyanL.position.set(9, 7, 3); s.add(this.cyanL);
    this.goldL = new THREE.PointLight(0xffc040, 40, 22, 1.6); this.goldL.position.set(0, 5, 4); s.add(this.goldL);
  }

  makeComposer() {
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    const comp = this.composer = new EffectComposer(this.renderer, rt);
    comp.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.04, 0.96);
    comp.addPass(this.bloom);
    comp.addPass(new OutputPass());
  }

  setQuality(q) {
    this.quality = q;
    const dpr = window.devicePixelRatio || 1;
    this.pixelRatio = q === 'high' ? Math.min(dpr, 2) : q === 'mid' ? Math.min(dpr, 1.25) : 0.85;
    this.renderer.shadowMap.enabled = q !== 'low';
    this.key.castShadow = q !== 'low';
    const ms = q === 'high' ? 2048 : 1024;
    if (this.key.shadow.mapSize.x !== ms) {
      this.key.shadow.mapSize.set(ms, ms);
      if (this.key.shadow.map) { this.key.shadow.map.dispose(); this.key.shadow.map = null; }
    }
    this.bloom.enabled = true;
    this.scene.traverse(o => { if (o.material) { const ms2 = Array.isArray(o.material) ? o.material : [o.material]; ms2.forEach(m => m.needsUpdate = true); } });
    this.resize();
  }

  // ---------- 筐体 ----------
  makeCabinet() {
    const s = this.scene;
    const chrome = this.chrome = new THREE.MeshStandardMaterial({ color: 0xe8e8f0, metalness: 1, roughness: 0.12 });
    const goldM = this.goldM = new THREE.MeshStandardMaterial({ color: 0xffc25a, metalness: 1, roughness: 0.2 });
    const darkGloss = new THREE.MeshStandardMaterial({ color: 0x140a24, metalness: 0.4, roughness: 0.18 });
    const black = new THREE.MeshStandardMaterial({ color: 0x050308, roughness: 0.9 });

    // 床
    const ft = TX.floorTextures();
    const floorMat = new THREE.MeshStandardMaterial({ map: ft.color, roughnessMap: ft.rm, metalnessMap: ft.rm, roughness: 1, metalness: 1, envMapIntensity: 0.9 });
    const floorUV = (x, z) => [(x + 7) / 14, 1 - (z + 2) / 9];
    const fl1 = this.quadXZ(-7, 7, -2, C.gutterZ, 0, floorUV, floorMat);
    const fl2 = this.quadXZ(-C.gutterInnerX, C.gutterInnerX, C.gutterZ, C.front, 0, floorUV, floorMat);
    fl1.receiveShadow = fl2.receiveShadow = true;
    s.add(fl1, fl2);
    // 床の厚み・手前の縁
    const lip = new THREE.Mesh(new THREE.BoxGeometry(C.gutterInnerX * 2, 0.3, 0.12), chrome);
    lip.position.set(0, -0.15, C.front - 0.06); s.add(lip);
    for (const sx of [-1, 1]) {
      const sideLip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.3, C.front - C.gutterZ), chrome);
      sideLip.position.set(sx * (C.gutterInnerX - 0.05), -0.15, (C.front + C.gutterZ) / 2); s.add(sideLip);
      const backLip = new THREE.Mesh(new THREE.BoxGeometry(1, 0.3, 0.1), chrome);
      backLip.position.set(sx * 6.5, -0.15, C.gutterZ - 0.05); s.add(backLip);
      // 落とし穴の中
      const hole = new THREE.Mesh(new THREE.BoxGeometry(1, 0.05, C.front - C.gutterZ + 1.2), black);
      hole.position.set(sx * 6.5, -2.6, (C.front + C.gutterZ) / 2 + 0.6); s.add(hole);
    }
    // 取り出し口 (前に落ちたメダルが吸い込まれる光)
    const chuteGlow = new THREE.Mesh(new THREE.PlaneGeometry(12, 1.3), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb030).multiplyScalar(0.9), toneMapped: false }));
    chuteGlow.rotation.x = -Math.PI / 2; chuteGlow.position.set(0, -3.2, 7.65); s.add(chuteGlow);
    this.chuteGlow = chuteGlow;
    const chuteBack = new THREE.Mesh(new THREE.BoxGeometry(12.2, 3, 0.1), darkGloss); chuteBack.position.set(0, -1.7, 7.0 - 0.05); s.add(chuteBack);

    // 前面パネル
    const fp = new THREE.Mesh(new THREE.BoxGeometry(16.6, 6.5, 0.5), darkGloss);
    fp.position.set(0, -3.75, 8.55); s.add(fp);
    const fpTrim = new THREE.Mesh(new THREE.BoxGeometry(16.6, 0.18, 0.6), goldM);
    fpTrim.position.set(0, -0.48, 8.55); s.add(fpTrim);
    this.addTitlePlate();

    // 側面パネル (シルエット押し出し)
    const prof = [[8.8, -7], [8.8, 3.0], [-5.4, 7.6], [-10.4, 17.4], [-12.6, 17.4], [-12.6, -7]];
    const shape = new THREE.Shape();
    prof.forEach(([z, y], i) => i ? shape.lineTo(z, y) : shape.moveTo(z, y));
    const sideGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.9, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 2 });
    sideGeo.rotateY(-Math.PI / 2);
    const sideMat = new THREE.MeshStandardMaterial({ color: 0x1b0d33, metalness: 0.5, roughness: 0.16 });
    this.sideEdgePts = [];
    for (const sx of [-1, 1]) {
      const m = new THREE.Mesh(sideGeo, sideMat);
      m.position.x = sx < 0 ? -C.wallX : C.wallX + 0.9;
      s.add(m);
      // 上縁のクロームパイプ
      const pts = prof.slice(1, 4).map(([z, y]) => V(sx * (C.wallX + 0.45), y + 0.12, z));
      const path = new THREE.CurvePath();
      for (let i = 0; i < pts.length - 1; i++) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
      const tube = new THREE.Mesh(new THREE.TubeGeometry(path, 64, 0.16, 12, false), goldM);
      s.add(tube);
      this.sideEdgePts.push({ sx, pts });
    }
    // 内側の鏡面パネル (フィールド部)
    const mirrorMat = new THREE.MeshStandardMaterial({ color: 0x9090b0, metalness: 1, roughness: 0.05, envMapIntensity: 1.2 });
    for (const sx of [-1, 1]) {
      const mp = new THREE.Mesh(new THREE.PlaneGeometry(13.5, 3.2), mirrorMat);
      mp.position.set(sx * (C.wallX - 0.001), 1.6, -0.5); mp.rotation.y = -sx * Math.PI / 2;
      s.add(mp);
    }

    // プッシャー
    const pg = this.pusherGroup = new THREE.Group();
    const P = C.pusher;
    const pbody = new THREE.Mesh(new THREE.BoxGeometry(P.hx * 2, P.hy * 2 - 0.02, P.hz * 2), chrome);
    pbody.castShadow = true; pbody.receiveShadow = true;
    pg.add(pbody);
    const topMat = new THREE.MeshStandardMaterial({ map: TX.pusherTopTexture(), metalness: 0.35, roughness: 0.32, envMapIntensity: 0.8 });
    const top = new THREE.Mesh(new THREE.PlaneGeometry(P.hx * 2, P.hz * 2), topMat);
    top.rotation.x = -Math.PI / 2; top.position.y = P.hy + 0.001; top.receiveShadow = true;
    pg.add(top);
    const frontFace = new THREE.Mesh(new THREE.PlaneGeometry(P.hx * 2, P.hy * 2 - 0.1), new THREE.MeshStandardMaterial({ color: 0x2a1840, metalness: 0.9, roughness: 0.18 }));
    frontFace.position.set(0, 0, P.hz + 0.002); pg.add(frontFace);
    this.pusherStrip = new THREE.Mesh(new THREE.BoxGeometry(P.hx * 2 - 0.1, 0.12, 0.04), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
    this.pusherStrip.position.set(0, 0.32, P.hz + 0.02); pg.add(this.pusherStrip);
    this.pusherStrip2 = new THREE.Mesh(new THREE.BoxGeometry(P.hx * 2 - 0.1, 0.06, 0.04), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
    this.pusherStrip2.position.set(0, -0.3, P.hz + 0.02); pg.add(this.pusherStrip2);
    s.add(pg);

    // 奥の壁 + LEDマーキー
    const bwH = C.backWallTop - C.backWallBottom;
    const bwall = new THREE.Mesh(new THREE.BoxGeometry(14, bwH, 1), darkGloss);
    bwall.position.set(0, C.backWallBottom + bwH / 2, C.backWallZ - 0.5); s.add(bwall);
    const [mc] = TX.makeCanvas(1024, 104);
    this.marqueeCanvas = mc;
    this.marqueeTex = new THREE.CanvasTexture(mc); this.marqueeTex.colorSpace = THREE.SRGBColorSpace;
    const mq = new THREE.Mesh(new THREE.PlaneGeometry(13.6, bwH - 0.3), new THREE.MeshBasicMaterial({ map: this.marqueeTex, toneMapped: false }));
    mq.position.set(0, C.backWallBottom + bwH / 2 + 0.05, C.backWallZ + 0.005); s.add(mq);
    const mqTrim = new THREE.Mesh(new THREE.BoxGeometry(14, 0.1, 0.1), goldM);
    mqTrim.position.set(0, C.backWallTop - 0.05, C.backWallZ + 0.03); s.add(mqTrim);

    // 上部: 液晶とフレーム
    const lcdW = 11, lcdH = 5.6;
    const lcdGroup = this.lcdGroup = new THREE.Group();
    lcdGroup.position.set(0, 13.1, -11.2);
    lcdGroup.rotation.x = -0.08;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(lcdW + 0.9, lcdH + 0.9, 0.5), goldM);
    frame.position.z = -0.26; lcdGroup.add(frame);
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(lcdW + 0.3, lcdH + 0.3, 0.5), new THREE.MeshStandardMaterial({ color: 0x050208, roughness: 0.4 }));
    bezel.position.z = -0.2; lcdGroup.add(bezel);
    const [lc] = TX.makeCanvas(1280, 652);
    this.lcdCanvas = lc;
    this.lcdTex = new THREE.CanvasTexture(lc); this.lcdTex.colorSpace = THREE.SRGBColorSpace; this.lcdTex.anisotropy = 4;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(lcdW, lcdH), new THREE.MeshBasicMaterial({ map: this.lcdTex, color: 0xcccccc, toneMapped: false }));
    screen.position.z = 0.06; lcdGroup.add(screen);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(lcdW, lcdH), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0, roughness: 0.05, transparent: true, opacity: 0.05, envMapIntensity: 1.2, depthWrite: false }));
    glass.position.z = 0.1; lcdGroup.add(glass);
    s.add(lcdGroup);
    this.lcdSize = { w: lcdW, h: lcdH };

    // 液晶の下の台
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.6, 3.2), darkGloss);
    shelf.position.set(0, 10.05, -11.6); s.add(shelf);
    const shelfTrim = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.12, 0.12), goldM);
    shelfTrim.position.set(0, 10.38, -10.0); s.add(shelfTrim);
    // 上部の看板
    this.makeTopSign();
    // 背板
    const back = new THREE.Mesh(new THREE.BoxGeometry(16.4, 26, 0.6), darkGloss);
    back.position.set(0, 5, -13.0); s.add(back);
  }

  addTitlePlate() {
    const [c, g] = TX.makeCanvas(1024, 160);
    const gr = g.createLinearGradient(0, 0, 0, 160);
    gr.addColorStop(0, '#1a0830'); gr.addColorStop(1, '#090312');
    g.fillStyle = gr; g.fillRect(0, 0, 1024, 160);
    g.font = '900 64px "Orbitron", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const tg = g.createLinearGradient(0, 40, 0, 120);
    tg.addColorStop(0, '#fff7c8'); tg.addColorStop(0.5, '#ffc93a'); tg.addColorStop(1, '#b06a00');
    g.shadowColor = '#ff7a00'; g.shadowBlur = 18;
    g.fillStyle = tg; g.fillText('1 MEDAL  PUSHER', 512, 84);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.4), new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.7, roughness: 0.3 }));
    m.position.set(0, -1.6, 8.81); this.scene.add(m);
  }

  makeTopSign() {
    const W = 1600, H = 300;
    const [c, g] = TX.makeCanvas(W, H);
    g.clearRect(0, 0, W, H);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '900 150px "Dela Gothic One", sans-serif';
    const tg = g.createLinearGradient(0, 40, 0, 260);
    tg.addColorStop(0, '#fffbe0'); tg.addColorStop(0.35, '#ffd24a'); tg.addColorStop(0.65, '#ff8a00'); tg.addColorStop(1, '#ffe28a');
    g.lineWidth = 14; g.strokeStyle = '#3a0a50'; g.strokeText('FORTUNE CASCADE', W / 2, H / 2 + 6);
    g.shadowColor = '#ff3fa4'; g.shadowBlur = 30;
    g.fillStyle = tg; g.fillText('FORTUNE CASCADE', W / 2, H / 2 + 6);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    this.signMat = new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false, color: new THREE.Color(1.25, 1.25, 1.25) });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(14.5, 14.5 * H / W), this.signMat);
    m.position.set(0, 17.2, -11.6); m.rotation.x = -0.12;
    this.scene.add(m);
    // 看板の裏の光
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: TX.glowSprite(), color: 0xff3fa4, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.set(22, 6, 1); glow.position.set(0, 17.2, -12.2); this.scene.add(glow);
  }

  quadXZ(x0, x1, z0, z1, y, uvf, mat) {
    const geo = new THREE.BufferGeometry();
    const pos = [x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1];
    const uv = [...uvf(x0, z0), ...uvf(x1, z0), ...uvf(x1, z1), ...uvf(x0, z1)];
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    geo.setIndex([0, 2, 1, 0, 3, 2]);
    return new THREE.Mesh(geo, mat);
  }

  // ---------- 盤面 ----------
  makeBoard() {
    const s = this.scene, B = C.board, gp = B.gap;
    const pegs = pegPositions();
    const tex = TX.boardTexture(this.images.board, LAYOUT, pegs);
    const boardMat = new THREE.MeshLambertMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35 });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(B.halfW * 2, B.L), boardMat);
    const basis = new THREE.Matrix4().makeBasis(V(1, 0, 0), V(-BD.x, -BD.y, -BD.z), V(BN.x, BN.y, BN.z));
    plane.quaternion.setFromRotationMatrix(basis);
    const c = bw(0, -B.L / 2, 0); plane.position.set(c.x, c.y, c.z);
    plane.receiveShadow = true;
    s.add(plane);
    // 盤の裏 (厚み)
    const under = new THREE.Mesh(new THREE.BoxGeometry(B.halfW * 2, 0.3, B.L), new THREE.MeshStandardMaterial({ color: 0x0a0414 }));
    const cu = bw(0, -B.L / 2, -0.16); under.position.set(cu.x, cu.y, cu.z); under.quaternion.copy(BQT); s.add(under);
    // 釘
    const pegGeo = new THREE.CylinderGeometry(0.1, 0.1, gp, 10);
    const headGeo = new THREE.CylinderGeometry(0.17, 0.13, 0.08, 14);
    const pegMesh = new THREE.InstancedMesh(pegGeo, this.goldM, pegs.length);
    const headMesh = new THREE.InstancedMesh(headGeo, this.chrome, pegs.length);
    const m4 = new THREE.Matrix4(), one = V(1, 1, 1);
    pegs.forEach((p, i) => {
      const q = bw(p.u, p.s, gp / 2); m4.compose(V(q.x, q.y, q.z), BQT, one); pegMesh.setMatrixAt(i, m4);
      const q2 = bw(p.u, p.s, gp - 0.04); m4.compose(V(q2.x, q2.y, q2.z), BQT, one); headMesh.setMatrixAt(i, m4);
    });
    pegMesh.castShadow = true;
    s.add(pegMesh, headMesh);
    // 仕切り
    for (const u of LAYOUT.dividers) {
      const d = new THREE.Mesh(new THREE.BoxGeometry(0.12, gp, 0.9), this.chrome);
      const p = bw(u, -0.45, gp / 2); d.position.set(p.x, p.y, p.z); d.quaternion.copy(BQT); s.add(d);
    }
    // ガラス
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(B.halfW * 2, B.L), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.035, envMapIntensity: 0.5, depthWrite: false }));
    glass.quaternion.copy(plane.quaternion);
    const cg = bw(0, -B.L / 2, gp + 0.02); glass.position.set(cg.x, cg.y, cg.z); glass.renderOrder = 5;
    s.add(glass);
    // 盤の上端レール
    const rail = new THREE.Mesh(new THREE.BoxGeometry(B.halfW * 2, 0.5, 0.35), this.goldM);
    const pr = bw(0, -B.L - 0.15, 0.2); rail.position.set(pr.x, pr.y, pr.z); rail.quaternion.copy(BQT); s.add(rail);
    // 下端の金縁
    const lowRail = new THREE.Mesh(new THREE.BoxGeometry(B.halfW * 2, 0.08, 0.12), this.goldM);
    const pl = bw(0, 0, -0.04); lowRail.position.set(pl.x, pl.y, pl.z); lowRail.quaternion.copy(BQT); s.add(lowRail);

    // 風車
    this.windmillMeshes = LAYOUT.windmills.map((wm, i) => {
      const g = new THREE.Group();
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, gp - 0.02, 20), this.goldM);
      g.add(hub);
      const col = i === 0 ? 0xff3fa4 : 0x3fd8ff;
      const bladeMat = new THREE.MeshStandardMaterial({ color: 0x220a33, metalness: 0.6, roughness: 0.25, emissive: col, emissiveIntensity: 0.9 });
      for (let k = 0; k < 4; k++) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(LAYOUT.windmillR, gp - 0.08, 0.13), bladeMat);
        b.position.x = LAYOUT.windmillR / 2; const piv = new THREE.Group(); piv.rotation.y = k * Math.PI / 2; piv.add(b); g.add(piv);
      }
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 8), this.chrome); cap.position.y = gp / 2; g.add(cap);
      g.castShadow = true;
      s.add(g);
      return g;
    });
    // ガード
    const G = LAYOUT.guard;
    const gg = this.guardMesh = new THREE.Group();
    const gb = new THREE.Mesh(new THREE.BoxGeometry(G.halfLen * 2, gp - 0.06, 0.3), new THREE.MeshStandardMaterial({ color: 0x0a2a3a, metalness: 0.7, roughness: 0.2, emissive: 0x3ff0ff, emissiveIntensity: 0.55 }));
    gg.add(gb);
    const gs = new THREE.Mesh(new THREE.BoxGeometry(G.halfLen * 2 + 0.05, 0.05, 0.34), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x9ffcff).multiplyScalar(0.85), toneMapped: false }));
    gs.position.y = gp / 2 - 0.02; gg.add(gs);
    s.add(gg);

    // 発射口
    const sh = this.shooter = new THREE.Group();
    // 発射口は反射がまぶしくならないよう、つやを抑えた金
    const shGold = this.goldM.clone(); shGold.roughness = 0.65; shGold.envMapIntensity = 0.28; shGold.color.multiplyScalar(0.75);
    const shBody = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.75, 0.9), shGold);
    sh.add(shBody);
    const shTop = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.08, 0.4), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffe07a), toneMapped: false }));
    shTop.position.y = 0.42; sh.add(shTop);
    this.shooterLamp = shTop;
    s.add(sh);
    const railTop = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 14, 8), new THREE.MeshStandardMaterial({ color: 0x6a6070, metalness: 0.6, roughness: 0.55, envMapIntensity: 0.3 }));
    railTop.rotation.z = Math.PI / 2;
    const prt = bw(0, -B.L + 0.65, gp + 0.75); railTop.position.set(prt.x, prt.y, prt.z); s.add(railTop);
    // 狙いマーカー
    this.aimMarker = new THREE.Mesh(new THREE.CircleGeometry(0.32, 3), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffe07a), transparent: true, opacity: 0.35, toneMapped: false, depthWrite: false }));
    this.aimMarker.quaternion.copy(plane.quaternion);
    this.aimMarker.rotateZ(-Math.PI / 2);
    s.add(this.aimMarker);
  }

  setShooter(u, flash) {
    const B = C.board, gp = B.gap;
    const p = bw(u, -B.L + 0.65, gp + 0.4);
    this.shooter.position.set(p.x, p.y, p.z);
    this.shooter.quaternion.copy(BQT);
    const a = bw(u, -B.L + 1.45, 0.02);
    this.aimMarker.position.set(a.x, a.y, a.z);
    this.shooterLamp.material.color.set(0xffe07a).multiplyScalar(0.32 + flash * 0.45);
  }

  // ---------- メダルとボール ----------
  makeCoinsMesh() {
    const ct = TX.coinTextures();
    const faceMat = new THREE.MeshStandardMaterial({ color: 0xffc95a, metalness: 1, roughness: 0.27, map: ct.color, bumpMap: ct.bump, bumpScale: 2.2, envMapIntensity: 1.15 });
    const edgeMat = new THREE.MeshStandardMaterial({ color: 0xf0b545, metalness: 1, roughness: 0.3, bumpMap: ct.edge, bumpScale: 1.5, envMapIntensity: 1.1 });
    this.coinFaceMat = faceMat;
    const geo = new THREE.CylinderGeometry(C.coinR, C.coinR, C.coinH, 44, 1);
    const im = this.coinMesh = new THREE.InstancedMesh(geo, [edgeMat, faceMat, faceMat], C.maxBodies + 50);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.castShadow = true; im.receiveShadow = true;
    im.count = 0;
    im.frustumCulled = false;
    this.scene.add(im);
    this.ballTex = TX.ballTexture();
    this.ballMeshes = new Map();
    this._m4 = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._p = new THREE.Vector3(); this._one = V(1, 1, 1);
  }

  makeBallMesh() {
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.SphereGeometry(C.ballR, 48, 32), new THREE.MeshPhysicalMaterial({ map: this.ballTex, metalness: 0.25, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03, emissive: 0xffffff, emissiveMap: this.ballTex, emissiveIntensity: 0.25, envMapIntensity: 1.4 }));
    m.castShadow = true;
    g.add(m);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: TX.glowSprite(), color: 0xffd24a, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.set(4.2, 4.2, 1);
    g.add(glow);
    g.userData.glow = glow; g.userData.ball = m;
    this.scene.add(g);
    return g;
  }

  syncBodies(snap, t) {
    const im = this.coinMesh, m4 = this._m4, q = this._q, p = this._p;
    const xf = snap.xf;
    let n = 0;
    const seen = this._seen || (this._seen = new Set());
    seen.clear();
    for (let i = 0; i < snap.n; i++) {
      const k = i * 9;
      if (xf[k + 7] === 1) {
        const id = xf[k + 8];
        let mesh = this.ballMeshes.get(id);
        if (!mesh) { mesh = this.makeBallMesh(); this.ballMeshes.set(id, mesh); }
        mesh.position.set(xf[k], xf[k + 1], xf[k + 2]);
        mesh.userData.ball.quaternion.set(xf[k + 3], xf[k + 4], xf[k + 5], xf[k + 6]);
        mesh.userData.glow.material.opacity = 0.4 + 0.25 * Math.sin(t * 5);
        seen.add(id);
        continue;
      }
      p.set(xf[k], xf[k + 1], xf[k + 2]); q.set(xf[k + 3], xf[k + 4], xf[k + 5], xf[k + 6]);
      m4.compose(p, q, this._one);
      im.setMatrixAt(n++, m4);
    }
    im.count = n;
    im.instanceMatrix.needsUpdate = true;
    for (const [id, mesh] of this.ballMeshes) {
      if (!seen.has(id)) { this.scene.remove(mesh); this.ballMeshes.delete(id); }
    }
  }

  syncMovers(snap) {
    const P = C.pusher, gp = C.board.gap;
    this.pusherGroup.position.set(0, P.hy + 0.003, snap.pusherZ - P.hz);
    LAYOUT.windmills.forEach((wm, i) => {
      const p = bw(wm.u, wm.s, gp / 2);
      const r = qmul(BQ, qaxis(0, 1, 0, snap.wind[i] || 0));
      this.windmillMeshes[i].position.set(p.x, p.y, p.z);
      this.windmillMeshes[i].quaternion.set(r.x, r.y, r.z, r.w);
    });
    const g = bw(snap.guardU, LAYOUT.guard.s, gp / 2);
    this.guardMesh.position.set(g.x, g.y, g.z);
    this.guardMesh.quaternion.copy(BQT);
  }

  // ---------- LED ----------
  makeLeds() {
    const list = [];
    const groups = this.ledGroups = {};
    const add = (g, p, size = 1) => { (groups[g] ||= []).push(list.length); list.push({ p, size }); };
    // 液晶まわり
    const { w, h } = this.lcdSize;
    const rw = w / 2 + 0.75, rh = h / 2 + 0.75;
    const per = 2 * (rw * 2 + rh * 2);
    const N = 36;
    for (let i = 0; i < N; i++) {
      let d = (i / N) * per;
      let x, y;
      // 上辺中央から時計回り
      d = (d + rw) % per;
      if (d < rw * 2) { x = -rw + d; y = rh; }
      else if ((d -= rw * 2) < rh * 2) { x = rw; y = rh - d; }
      else if ((d -= rh * 2) < rw * 2) { x = rw - d; y = -rh; }
      else { d -= rw * 2; x = -rw; y = -rh + d; }
      const v = V(x, y, 0.08).applyEuler(this.lcdGroup.rotation).add(this.lcdGroup.position);
      add('ring', v, 1.3);
    }
    // 側面の上縁
    for (const { sx, pts } of this.sideEdgePts) {
      const path = new THREE.CurvePath();
      for (let i = 0; i < pts.length - 1; i++) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
      const n = 30;
      for (let i = 0; i < n; i++) {
        const p = path.getPointAt(i / (n - 1)).add(V(-sx * 0.0, 0.24, 0));
        add(sx < 0 ? 'sideL' : 'sideR', p, 1);
      }
    }
    // 前面
    for (let i = 0; i < 34; i++) add('front', V(-8.0 + i * 16 / 33, -0.48, 8.88), 0.9);
    // レーンランプ
    const gp = C.board.gap;
    const lanePos = u => { const p = bw(u, 0.05, gp + 0.1); return V(p.x, p.y, p.z); };
    add('laneC', lanePos(0), 1.6);
    add('laneL', lanePos((LAYOUT.laneFeverL[0] + LAYOUT.laneFeverL[1]) / 2), 1.6);
    add('laneR', lanePos((LAYOUT.laneFeverR[0] + LAYOUT.laneFeverR[1]) / 2), 1.6);

    const geo = new THREE.SphereGeometry(0.12, 12, 8);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    const im = this.ledMesh = new THREE.InstancedMesh(geo, mat, list.length);
    const m4 = new THREE.Matrix4();
    list.forEach((l, i) => { m4.compose(l.p, new THREE.Quaternion(), V(l.size, l.size, l.size)); im.setMatrixAt(i, m4); im.setColorAt(i, new THREE.Color(0)); });
    im.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(im);
    this.ledCount = list.length;
    this._col = new THREE.Color();
  }

  setLed(i, r, g, b) {
    this._col.setRGB(r, g, b);
    this.ledMesh.setColorAt(i, this._col);
  }

  makeBackdrop() {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(200, 100), new THREE.MeshBasicMaterial({ map: TX.bokehTexture(), fog: false, color: 0x3a3448 }));
    m.position.set(0, 10, -60);
    this.scene.add(m);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 200), new THREE.MeshStandardMaterial({ color: 0x0a0612, roughness: 0.35, metalness: 0.5 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -7; this.scene.add(ground);
  }

  // ---------- カメラ ----------
  cycleView() { this.viewIndex = (this.viewIndex + 1) % this.views.length; }

  updateCamera(dt, t) {
    const v = this.camOverride || this.views[this.viewIndex];
    const k = 1 - Math.exp(-dt * (this.camOverride ? 2.2 : 3.5));
    this.camPos.lerp(v.pos, k);
    this.camLook.lerp(v.look, k);
    const cam = this.camera;
    cam.position.copy(this.camPos);
    cam.position.x += this.mouse.x * 0.9;
    cam.position.y += this.mouse.y * 0.4;
    if (this.shake > 0) {
      const s = this.shake * 0.35;
      cam.position.x += (Math.random() - 0.5) * s; cam.position.y += (Math.random() - 0.5) * s;
      this.shake = Math.max(0, this.shake - dt * 1.8);
    }
    cam.lookAt(this.camLook);
    // 縦長画面では画角を広げる
    const aspect = cam.aspect;
    const needH = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(40) / 2) * 1.45);
    const vf = Math.max(40, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(needH / 2) / aspect)));
    if (Math.abs(cam.fov - vf) > 0.01) { cam.fov = vf; cam.updateProjectionMatrix(); }
  }

  // 重いときは自動で解像度を下げる
  adapt(dt) {
    const a = this._ad || (this._ad = { t: 0, n: 0, scale: 1, cool: 0 });
    a.t += dt; a.n++;
    a.cool -= dt;
    if (a.t >= 1.5) {
      const fps = a.n / a.t;
      a.t = 0; a.n = 0;
      if (a.cool > 0) return;
      if (fps < 48 && a.scale > 0.55) { a.scale = Math.max(0.55, a.scale - 0.12); a.cool = 2; this.resize(); }
      else if (fps > 58 && a.scale < 1) { a.scale = Math.min(1, a.scale + 0.06); a.cool = 4; this.resize(); }
    }
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const pr = (this.pixelRatio || Math.min(window.devicePixelRatio || 1, 2)) * (this._ad ? this._ad.scale : 1);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.bloom.setSize(Math.round(w * pr), Math.round(h * pr)); // 低解像度だと光がにじんでぼやけるので等倍
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  render(t) {
    // 影は1フレームおきに更新 (内蔵GPU向けの軽量化)
    this._sf = (this._sf || 0) + 1;
    this.renderer.shadowMap.autoUpdate = false;
    if (this._sf % 2 === 0) this.renderer.shadowMap.needsUpdate = true;
    this.composer.render();
  }

  // ワールド座標 → 画面座標
  toScreen(p) {
    const v = this._p.set(p.x, p.y, p.z).project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
  }

  // 画面座標 → 発射位置 u
  pickShooterU(clientX, clientY) {
    const ndc = new THREE.Vector2(clientX / window.innerWidth * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const B = C.board;
    const p0 = bw(0, -B.L * 0.5, 0);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(V(BN.x, BN.y, BN.z), V(p0.x, p0.y, p0.z));
    const hit = new THREE.Vector3();
    if (ray.ray.intersectPlane(plane, hit)) return hit.x;
    // 盤面に当たらない場合は床の高さで
    const fp = new THREE.Plane(V(0, 1, 0), 0);
    if (ray.ray.intersectPlane(fp, hit)) return hit.x;
    return null;
  }
}
