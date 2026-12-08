import { C } from './config.js';
import { PhysicsProxy } from './physics-proxy.js';
import { World3D } from './world3d.js';
import { AudioEngine } from './audio.js';
import { LCD } from './lcd.js';
import { FX } from './fx.js';
import { Game } from './game.js';
import { UI } from './ui.js';
import { loadImage } from './textures.js';

const $ = id => document.getElementById(id);
const setLoad = (p, text) => { $('loadBar').style.width = (p * 100) + '%'; if (text) $('loadText').textContent = text; };
const tick = () => new Promise(r => setTimeout(r, 0));

const PREFS_KEY = 'fortune_cascade_prefs_v1';
function loadPrefs() { try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); } catch (e) { return {}; } }
function savePrefs(p) { try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch (e) { } }

async function boot() {
  setLoad(0.05, 'フォントを読み込み中…');
  await Promise.all([
    document.fonts.load('900 64px "Orbitron"'), document.fonts.load('600 20px "Orbitron"'),
    document.fonts.load('400 64px "Dela Gothic One"'), document.fonts.load('800 21px "M PLUS Rounded 1c"'),
    document.fonts.load('800 21px "M PLUS Rounded 1c"', 'リーチ！中央でスロット抽選左右ゲージ'),
    document.fonts.load('400 64px "Dela Gothic One"', 'リーチ！'),
  ]).catch(() => { });

  setLoad(0.12, '画像を読み込み中…');
  const imgNames = ['board', 'sym_seven', 'sym_crown', 'sym_diamond', 'sym_bell', 'sym_cherry', 'sym_ball', 'sym_fever'];
  const images = {};
  await Promise.all(imgNames.map(async n => {
    images[n] = await loadImage(`assets/${n}.${n === 'board' || n === 'title' ? 'jpg' : 'png'}`);
  }));
  if (images.title || images.board) $('titleBg').style.backgroundImage = `url(assets/${images.title ? 'title' : 'board'}.jpg)`;

  const phys = new PhysicsProxy();
  setLoad(0.35, '筐体を組み立て中…');
  await tick();
  const world = new World3D($('view'));
  await world.build(images);
  const prefs = loadPrefs();
  world.setQuality(prefs.quality || 'high');
  $('quality').value = prefs.quality || 'high';

  const audio = new AudioEngine();
  audio.bgmVol = (prefs.bgm ?? 55) / 100; audio.seVol = (prefs.se ?? 80) / 100;
  $('volBgm').value = prefs.bgm ?? 55; $('volSe').value = prefs.se ?? 80;
  const lcd = new LCD(world.lcdCanvas, world.marqueeCanvas, audio, images);
  const fx = new FX(world);
  const ui = new UI();
  const game = new Game({ phys, world, audio, lcd, fx, ui });
  const field = game.load();

  // フィールドの復元 or 初期配置 (ワーカー側)
  setLoad(0.45, 'メダルを敷き詰め中…');
  await phys.init(field, (p, text) => setLoad(0.45 + 0.5 * p, text));
  ui.setMedals(game.medals); ui.shown = game.medals; $('medalCount').textContent = game.medals.toLocaleString();
  setLoad(1, '準備完了！');
  $('loading').classList.add('hidden');
  $('btnStart').classList.remove('hidden');

  // ---------- 入力 ----------
  const input = { u: 0, targetU: 0, firing: false, auto: false, fireT: 0, keyL: false, keyR: false, flash: 0 };
  const canvas = $('view');
  let started = false;
  canvas.addEventListener('pointermove', e => {
    const u = world.pickShooterU(e.clientX, e.clientY);
    if (u != null) input.targetU = Math.max(-6.3, Math.min(6.3, u));
    world.mouse.x = (e.clientX / innerWidth - 0.5) * 2;
    world.mouse.y = (e.clientY / innerHeight - 0.5) * 2;
  });
  canvas.addEventListener('pointerdown', e => {
    if (!started) return;
    canvas.setPointerCapture(e.pointerId);
    const u = world.pickShooterU(e.clientX, e.clientY);
    if (u != null) input.targetU = Math.max(-6.3, Math.min(6.3, u));
    // JP チャレンジ中はボールを放つボタンになる
    if (game.challenge.active) { game.challenge.press(); return; }
    input.firing = true;
    if (e.pointerType !== 'mouse') input.u = input.targetU;
  });
  const stopFire = () => { input.firing = false; };
  canvas.addEventListener('pointerup', stopFire);
  canvas.addEventListener('pointercancel', stopFire);
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  const setAuto = v => { input.auto = v; game.auto = v; $('btnAuto').classList.toggle('on', v); audio.ui(); };
  const toggleMute = () => { audio.setMuted(!audio.muted); $('btnSound').classList.toggle('muted', audio.muted); };
  $('btnAuto').addEventListener('click', () => setAuto(!input.auto));
  $('btnView').addEventListener('click', () => { world.cycleView(); audio.ui(); });
  $('btnSound').addEventListener('click', toggleMute);
  $('btnBorrow').addEventListener('click', () => {
    game.medals += 100; game.borrowed += 100;
    ui.setMedals(game.medals, true); audio.borrow();
    ui.showBorrow(false);
  });
  window.addEventListener('keydown', e => {
    if (!started) return;
    if (e.code === 'ArrowLeft') input.keyL = true;
    else if (e.code === 'ArrowRight') input.keyR = true;
    else if (e.code === 'Space') { e.preventDefault(); if (game.challenge.active) { if (!e.repeat) game.challenge.press(); } else input.firing = true; }
    else if (e.code === 'KeyA') setAuto(!input.auto);
    else if (e.code === 'KeyV') world.cycleView();
    else if (e.code === 'KeyM') toggleMute();
  });
  window.addEventListener('keyup', e => {
    if (e.code === 'ArrowLeft') input.keyL = false;
    else if (e.code === 'ArrowRight') input.keyR = false;
    else if (e.code === 'Space') input.firing = false;
  });

  // 設定
  $('btnSettings').addEventListener('click', () => { ui.setStats(game); $('settings').classList.remove('hidden'); audio.ui(); });
  $('btnCloseSettings').addEventListener('click', () => $('settings').classList.add('hidden'));
  const onVol = () => {
    const b = +$('volBgm').value, s = +$('volSe').value;
    audio.setVolumes(b / 100, s / 100);
    savePrefs({ ...loadPrefs(), bgm: b, se: s });
  };
  $('volBgm').addEventListener('input', onVol);
  $('volSe').addEventListener('input', onVol);
  $('quality').addEventListener('change', () => { world.setQuality($('quality').value); savePrefs({ ...loadPrefs(), quality: $('quality').value }); });
  $('btnReset').addEventListener('click', () => {
    if (!confirm('メダル・記録・フィールドをすべて消して最初からにします。よろしいですか？')) return;
    resetting = true;
    Game.wipe();
    location.reload();
  });
  let resetting = false;

  $('btnStart').addEventListener('click', async () => {
    $('btnStart').disabled = true;
    await audio.init();
    audio.setVolumes(audio.bgmVol, audio.seVol);
    audio.startMusic();
    $('title').classList.add('fade');
    setTimeout(() => $('title').classList.add('hidden'), 900);
    started = true;
    audio.ui();
  });

  // 保存
  const doSave = () => { if (!resetting) game.save(); };
  setInterval(() => phys.requestState(), 4000);
  setInterval(doSave, 4000);
  phys.requestState();
  window.addEventListener('pagehide', doSave);
  document.addEventListener('visibilitychange', () => { if (document.hidden) doSave(); phys.pause(document.hidden); });
  window.addEventListener('resize', () => world.resize());

  // ---------- ループ ----------
  let last = performance.now(), t = 0, frameNo = 0;
  const fpsEl = { n: 0, t: 0 };
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000; last = now;
    if (dt > 0.1) dt = 0.1;
    t += dt;

    // 発射位置
    if (input.keyL) input.targetU = Math.max(-6.3, input.targetU - dt * 8);
    if (input.keyR) input.targetU = Math.min(6.3, input.targetU + dt * 8);
    input.u += (input.targetU - input.u) * (1 - Math.exp(-dt * 14));
    input.fireT -= dt;
    input.flash = Math.max(0, input.flash - dt * 6);
    if (game.challenge.active) input.firing = false;
    if (started && !game.challenge.active && (input.firing || input.auto) && input.fireT <= 0) {
      input.fireT = 0.2;
      if (game.insert(input.u)) input.flash = 1;
    }

    // 物理 (ワーカーから届いたできごと)
    for (const ev of phys.takeEvents()) {
      if (ev.e === 'imp') audio.impact(ev.kind, ev.s, ev.x);
      else if (ev.e === 'win') game.onWin(ev, ev.p);
      else if (ev.e === 'lost') game.onLost(ev, ev.p);
      else if (ev.e === 'lane') game.onLane(ev.lane, ev.p);
    }

    game.update(dt);
    ui.update(dt, game.jpPool);
    ui.showBorrow(started && game.medals <= 0 && game.pendingPay <= 0 && game.showerQ <= 0 && phys.onBoardCount === 0 && phys.pending === 0);

    lcd.update(dt, t);
    if ((frameNo++ & 1) === 0) lcd.draw(t, { jpPool: game.jpPool, stock: game.stock, maxStock: game.maxStock, feverGauge: game.feverGauge, feverMax: game.feverMax, feverTime: game.feverTime, jpBalls: game.jpBalls, saves: game.saves });
    if ((frameNo & 1) === 1) world.lcdTex.needsUpdate = true;
    const [mq, mqMode] = game.marqueeText();
    lcd.setMarquee(mq, '#ffb030');
    lcd.drawMarquee(dt, t, mqMode);
    world.marqueeTex.needsUpdate = true;

    fx.update(dt, t);
    fx.updateLeds(dt, t, { mode: game.ledMode(), rouletteAngle: -(game.challenge.disc || 0) });
    world.syncBodies(phys.snap, t);
    world.syncMovers(phys.snap);
    world.setShooter(input.u, input.flash);
    // JP チャレンジ中はカメラを液晶へ
    world.camOverride = (lcd.mode === 'challenge' || lcd.mode === 'lottery') ? world.rouletteView : null;
    world.updateCamera(dt, t);
    world.render(t);
    if (started) world.adapt(dt);

    fpsEl.n++; fpsEl.t += dt;
    if (fpsEl.t > 1) { window.__fps = fpsEl.n / fpsEl.t; fpsEl.n = 0; fpsEl.t = 0; }
  }

  requestAnimationFrame(frame);
  window.__game = { game, phys, world, audio, lcd, fx };
}

boot().catch(err => {
  console.error(err);
  const el = document.getElementById('loadText');
  if (el) el.textContent = 'エラーが発生しました: ' + err.message;
});
