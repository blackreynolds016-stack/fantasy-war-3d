/* main.js — arranque, cámara, bucle y unión de simulación + dibujo + interfaz. */
import * as THREE from 'three';
import { Game } from './game.js';
import { UNITS } from './units.js';
import { MAPS, MAP_ORDER, ARMIES } from './maps.js';
import { DIFFICULTY } from './ai.js';
import { loadModels, setTeamColors, UnitView, templates } from './animations.js';
import { buildWorld } from './world.js';
import { Effects } from './effects.js';
import { initAudio, setVolume, setEnabled, sfx } from './audio.js';
import { UI } from './ui.js';
import * as Tex from './textures.js';
import { HEROES } from './heroes.js';
import { Profile } from './profile.js';

const QUAL = { low: { dpr: 1, shadow: 0, parts: 90, tex: 1 }, mid: { dpr: 1.25, shadow: 1024, parts: 200, tex: 2 }, high: { dpr: 2, shadow: 2048, parts: 380, tex: 3 } };
let texReady = false;
const $ = (id) => document.getElementById(id);
const weak = (navigator.hardwareConcurrency || 4) <= 4 || (navigator.deviceMemory || 4) <= 3;

let renderer, scene, camera, game, W, fx, ui, views = new Map(), selCfg = null, report = null; const prog = new Profile();
let qual = 'mid', res = 1, perfAcc = 0, perfN = 0, perfCool = 0, running = false, paused = false, endT = 0, last = 0;
const cam = { x: 0, dist: 17, distT: 17, auto: true, all: false };
const D_MIN = 10, D_MAX = 66;
const fps = { n: 0, t: 0 };

function setQuality(q) {
  qual = q; const Q = QUAL[q];
  if (renderer) { applyRes(); renderer.shadowMap.enabled = Q.shadow > 0; if (W) W.setShadows(Q.shadow); if (fx) fx.setCap(Q.parts); for (const v of views.values()) v.root.traverse(o => { if (o.isMesh) o.castShadow = Q.shadow > 0; }); }
  if (texReady) Tex.setLevel(Q.tex).catch(e => console.warn('[texturas]', e && e.message || e));
}
function applyRes() { const Q = QUAL[qual]; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, Q.dpr) * res); renderer.setSize(innerWidth, innerHeight, false); }
function perfTick(raw) {
  perfAcc += raw; perfN++; if (perfN < 45) return; const avg = perfAcc / perfN; perfAcc = 0; perfN = 0;
  if (perfCool > 0) { perfCool--; return; }
  if (avg > 1 / 40 && res > 0.55) { res = Math.max(0.55, res - 0.15); applyRes(); perfCool = 2; }
  else if (avg > 1 / 32 && res <= 0.6 && qual !== 'low') { setQuality(qual === 'high' ? 'mid' : 'low'); perfCool = 4; }   // último recurso: menos sombras/efectos/texturas
  else if (avg < 1 / 56 && res < 1) { res = Math.min(1, res + 0.1); applyRes(); perfCool = 3; }
}

function init() {
  renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.type = THREE.PCFShadowMap; renderer.outputColorSpace = THREE.SRGBColorSpace;
  $('game').appendChild(renderer.domElement);
  scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.5, 260);
  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); applyRes(); });
  bindCamera();
  ui = new UI({
    onClick: () => { initAudio(); sfx('click'); },
    onPlay: (c) => { initAudio(); startBattle(c); },
    onBuy: () => sfx('upgrade'),
    onPause: () => pause(true), onResume: () => pause(false),
    onRestart: () => startBattle(selCfg.mode === 'ranked' ? { mode: 'ranked' } : selCfg), onMenu: () => leave(),
    onRecruit: (id) => { if (!game || paused) return; const r = game.recruit(0, id); if (!r.ok) { ui.denied(r.reason); sfx('deny'); } else sfx('click'); },
    onUpgrade: (k) => { if (!game || paused) return; if (!game.upgrade(0, k)) { ui.toast('No disponible'); sfx('deny'); } },
    onSpeed: () => { if (!game) return; game.speed = game.speed === 1 ? 2 : 1; $('h-speed').textContent = 'x' + game.speed; },
    onCenter: () => { cam.auto = true; cam.all = false; cam.distT = 17; },
    onAll: () => { cam.all = !cam.all; cam.distT = cam.all ? 64 : 17; cam.auto = !cam.all; $('h-all').classList.toggle('on', cam.all); },
    onSettings: applySettings,
    onHero: () => { if (!game || paused) return; const r = game.useHero(0); if (!r.ok && r.reason !== 'sin héroe') { ui.toast(r.reason === 'enfriamiento' ? 'Recargando…' : r.reason === 'sin objetivo' ? 'No hay objetivo' : ''); sfx('deny'); } },
    onMini: (x) => { cam.auto = false; cam.all = false; const l = game ? game.map.length / 2 - 10 : 50; cam.x = Math.max(-l, Math.min(l, x)); },
  }, prog);
  applySettings(ui.set);
  requestAnimationFrame(loop);
}
function applySettings(s) {
  setEnabled(!!s.sound); setVolume(s.vol / 100); $('fps').classList.toggle('hidden', !s.fps);
  const q = s.quality === 'auto' ? (weak ? 'low' : 'mid') : s.quality; setQuality(q);
}

// ---------------------------------------------------------------- cámara: arrastrar, rueda y pellizco
function bindCamera() {
  const el = renderer.domElement, P = new Map(); let pd = 0, lx = 0;
  const lim = () => (game ? game.map.length / 2 - 10 : 50);
  el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); P.set(e.pointerId, e); lx = e.clientX; pd = P.size === 2 ? dist2() : 0; });
  el.addEventListener('pointermove', (e) => {
    if (!P.has(e.pointerId)) return; P.set(e.pointerId, e);
    if (P.size === 2) { const d = dist2(); if (pd) cam.distT = Math.min(D_MAX, Math.max(D_MIN, cam.distT * pd / d)); cam.all = false; pd = d; return; }
    const dx = e.clientX - lx; lx = e.clientX; if (Math.abs(dx) > 0) { cam.auto = false; cam.x = Math.max(-lim(), Math.min(lim(), cam.x - dx * cam.dist * 0.0021)); }
  });
  const up = (e) => { P.delete(e.pointerId); pd = 0; if (P.size === 1) lx = [...P.values()][0].clientX; };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', (e) => { e.preventDefault(); cam.distT = Math.min(D_MAX, Math.max(D_MIN, cam.distT * (1 + Math.sign(e.deltaY) * 0.1))); cam.all = false; }, { passive: false });
  function dist2() { const [a, b] = [...P.values()]; return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1; }
  addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') { cam.auto = false; cam.x -= 3; } if (e.key === 'ArrowRight') { cam.auto = false; cam.x += 3; } });
}
function frontLine() {
  if (!game) return 0; let s = 0, n = 0;
  for (const t of [0, 1]) { const a = game.alive[t]; if (!a.length) continue; let m = t === 0 ? -1e9 : 1e9; for (const u of a) m = t === 0 ? Math.max(m, u.x) : Math.min(m, u.x); s += m; n++; }
  return n === 2 ? s / 2 : (n === 1 ? s : 0);
}
function placeCamera(dt) {
  const lim = game ? game.map.length / 2 - 10 : 50; cam.dist += (cam.distT - cam.dist) * Math.min(1, dt * 4);
  if (cam.all) cam.x += (0 - cam.x) * Math.min(1, dt * 4); else if (cam.auto && game) { const f = frontLine(); cam.x += (Math.max(-lim, Math.min(lim, f)) - cam.x) * Math.min(1, dt * 1.6); }
  const d = cam.dist; camera.position.set(cam.x, 5 + d * 0.2, d); camera.lookAt(cam.x, 1.6, 0);
}
const halfView = () => cam.dist * 0.5 * Math.tan(38 * Math.PI / 360) * 2 * camera.aspect + 8;

// ---------------------------------------------------------------- batalla
const heroViews = [];   // comandante de cada ejército (junto a su Bastón); solo visual, no cambia la lógica
const HERO_STYLE = { valeria: 'spear', ignis: 'staff', aldric: 'great', sora: 'staff' };
function makeHero(team, id) {
  const t = templates[id]; if (!t || t.fallback) return;
  const base = game.bases[team], dir = team === 0 ? 1 : -1, def = { ...UNITS.escudero, style: HERO_STYLE[id] || 'sword', scale: 1.4, speed: 0 };
  const u = { uid: -10 - team, id, def, team, dir, x: base.x + dir * 3.2, z: 1.9, state: 'idle', moving: false, hp: 1, maxHp: 1, deadT: 0, atkT: 0 };
  const v = new UnitView(u, QUAL[qual].shadow > 0); scene.add(v.root); heroViews[team] = { u, v };
}
function updateHeroes(dt) {
  for (const h of heroViews) {
    if (!h) continue; const u = h.u;
    if (game.over && game.over.winner !== u.team) { u.state = 'dead'; u.deadT += dt; }
    else if (u.atkT > 0) { u.atkT -= dt; u.state = 'attack'; } else u.state = 'idle';
    h.v.update(dt, game.over, cam.x, halfView()); h.v.prev = u.state;
  }
}
function clearBattle() {
  for (const v of views.values()) { scene.remove(v.root); v.dispose(); } views.clear();
  for (let i = 0; i < heroViews.length; i++) if (heroViews[i]) { scene.remove(heroViews[i].v.root); heroViews[i].v.dispose(); } heroViews.length = 0;
  if (fx) { fx.clear(); } if (W) { W.dispose(); W = null; }
}
function startBattle(c) {
  selCfg = c; report = null; const mode = c.mode === 'ranked' ? 'ranked' : 'training';
  const m = mode === 'ranked' ? prog.match() : { diff: c.diff || 'normal', mul: 1 };
  const mapId = mode === 'ranked' ? MAP_ORDER[(Math.random() * MAP_ORDER.length) | 0] : (MAPS[c.map] ? c.map : 'valle'), diff = m.diff, heroId = prog.d.hero;
  ui.setRanked(mode === 'ranked');
  clearBattle(); const map = MAPS[mapId], army0 = mode === 'ranked' ? 0 : (c.army ?? 0);
  const armies = [ARMIES[army0], ARMIES[1 - army0]];
  setTeamColors([armies[0].color, armies[1].color]);
  fxQ.length = 0;
  game = new Game({ map: { length: map.length, zHalf: map.zHalf }, difficulty: diff, army: army0, seed: (Math.random() * 1e9) | 0,
    ai: { incomeMul: m.mul }, hero: [heroId, undefined],
    staffLv: [mode === 'ranked' ? 1 + Math.floor(prog.rank.tier / 2) : 1, 1], unlocked: prog.unlockedUnits(), unitMul: prog.unitMuls(), heroMod: prog.heroMod(heroId), perm: prog.perm() });
  W = buildWorld(scene, map, armies, qual); W.setShadows(QUAL[qual].shadow); for (const t of [0, 1]) W.setStaffLevel(t, game.bases[t].lv);
  for (const t of [0, 1]) if (game.hero[t]) makeHero(t, game.hero[t]);
  if (!fx) fx = new Effects(scene, QUAL[qual].parts); fx.setCap(QUAL[qual].parts); fx.clear();
  cam.x = game.bases[0].x + 14; cam.auto = true; cam.all = false; cam.dist = cam.distT = 17; endT = 0; paused = false; res = 1; applyRes();
  ui.attach(game); ui.hud(true); ui.show('none'); running = true; sfx('horn');
}
function toMenu() { running = false; paused = false; game = null; clearBattle(); ui.game = null; ui.hud(false); ui.show('menu'); scene.background = new THREE.Color(0x14110f); scene.fog = null; }
function pause(on) {
  if (!game || game.over) return; paused = on; ui.show(on ? 'pause' : 'none'); if (on) ui.hud(true);
}
document.addEventListener('visibilitychange', () => { if (document.hidden && running && game && !game.over && !paused) pause(true); });

const fxQ = [];   // efectos retardados de habilidades
let sfxT = {};
function snd(name, gap = 0.08) { const t = performance.now() / 1000; if ((sfxT[name] || 0) + gap > t) return; sfxT[name] = t; sfx(name); }
const near = (x) => Math.abs(x - cam.x) < halfView();

function handle(ev) {
  switch (ev.t) {
    case 'spawn': { const v = new UnitView(ev.u, QUAL[qual].shadow > 0); views.set(ev.u.uid, v); scene.add(v.root); fx.dust(ev.u.x, ev.u.z, 4); if (near(ev.u.x)) snd('spawn', 0.12); break; }
    case 'remove': { const v = views.get(ev.u.uid); if (v) { scene.remove(v.root); v.dispose(); views.delete(ev.u.uid); } break; }
    case 'attack': break;
    case 'hit': {
      const v = views.get(ev.u.uid); if (v) v.onHit(ev.dmg);
      if (near(ev.x)) { fx.blood(ev.x, 1.2, ev.z); fx.slash(ev.x, 1.3, ev.z, ev.u.dir, ev.heavy); snd(ev.heavy ? 'heavy' : 'hit', 0.06); } break;
    }
    case 'proj': if (near(ev.p.x0 ?? cam.x)) snd(ev.p.kind === 'fire' ? 'magic' : 'arrow', 0.1); break;
    case 'death': if (near(ev.u.x)) snd('death', 0.1); break;
    case 'skill': {
      const hv = heroViews[ev.team]; if (hv) hv.u.atkT = 0.9;
      const H = HEROES[ev.id]; ui.toast(ev.team === 0 ? H.skill + '!' : 'Enemigo: ' + H.skill);
      if (ev.kind === 'rain') { snd('arrow', 0); for (let i = 0; i < 16; i++) fxQ.push({ t: i * 0.05, f: () => { const x = ev.x + (Math.random() - .5) * 2 * ev.r, z = (Math.random() - .5) * 6; fx.slash(x, 1.2, z, 1, false); fx.dust(x, z, 2); } }); }
      else if (ev.kind === 'fire') ev.spots.forEach((sx, i) => fxQ.push({ t: i * 0.3, f: () => { fx.explosion(sx, (Math.random() - .5) * 3, ev.r, 'fire'); snd('boom', 0); } }));
      else if (ev.kind === 'buff') snd('horn', 0); else snd('upgrade', 0);
      break;
    }
    case 'buffed': if (near(ev.u.x)) fx.burst(ev.u.x, 1.2, ev.u.z, 5, { color: 0xffd070, speed: 1.4, life: .6, size: .22, gravity: -2 }); break;
    case 'heal': if (near(ev.u.x)) { fx.burst(ev.u.x, 1.4, ev.u.z, 7, { color: 0x7bff9a, speed: 1.2, life: .7, size: .22, gravity: -2, up: 2 }); snd('upgrade', 0.3); } break;
    case 'coin': if (ev.team === 0) { fx.coin(ev.x, 1.6, ev.z); snd('coin', 0.15); } break;
    case 'explode': fx.explosion(ev.x, ev.z, ev.r, ev.kind); if (near(ev.x)) snd(ev.kind === 'fire' ? 'boom' : 'heavy', 0.1); break;
    case 'baseHit': { const c = W && W.staffs[ev.team]; if (c) c.userData.shake = ev.blocked ? 0.08 : 0.25; if (ev.blocked) fx.burst(ev.x, 3, ev.z, 3, { color: 0x7fe0ff, speed: 2, life: .35, size: .25 }); else fx.smoke(ev.x, 3 + Math.random() * 2, ev.z); snd(ev.blocked ? 'upgrade' : 'heavy', 0.15); break; }
    case 'staffUp': { if (W) W.setStaffLevel(ev.team, ev.lv); const x = game.bases[ev.team].x; fx.burst(x, 3.5, 0, 24, { color: 0xffd35a, speed: 4, life: 1.1, size: .3, gravity: -1 }); ui.toast(ev.team === 0 ? '¡Tu Bastón sube a nivel ' + ev.lv + '!' : 'El Bastón enemigo sube a nivel ' + ev.lv); snd('upgrade', 0); break; }
    case 'shield': { if (W) W.setShield(ev.team, ev.on); if (ev.on) { ui.toast(ev.team === 0 ? '¡Escudo del Bastón activado!' : 'Escudo enemigo activado'); snd('horn', 0.4); } break; }
    case 'baseDown': { const c = W && W.staffs[ev.team]; if (c) { c.userData.fall = 0.001; c.userData.shieldOn = false; } fx.castleBoom(game.bases[ev.team].x); snd('boom', 0); break; }
    case 'wave': ui.toast('¡OLEADA ' + ev.n + '!'); snd('horn', 1); break;
    case 'upgrade': if (ev.team === 0) snd('upgrade', 0.1); break;
    case 'floor': {
      ui.toast('¡PISO ' + ev.n + '!'); snd('horn', 0);
      { const c = W.staffs[1], u = c.userData; u.fall = 0; c.position.y = u.y0 ?? c.position.y; c.rotation.z = 0; c.scale.y = 1; W.setStaffLevel(1, 1); W.setShield(1, false); }
      break;
    }
    case 'over': endT = 2.4; report = makeReport(); snd(ev.winner === 0 ? 'victory' : 'defeat', 0); break;
  }
}
/** Reparte las recompensas una sola vez, justo al terminar la batalla. */
function makeReport() {
  const mode = selCfg.mode === 'ranked' ? 'ranked' : 'training', win = game.over.winner === 0;
  return mode === 'ranked' ? { ...prog.rankedResult(win), mode } : { ...prog.trainingResult(win), mode };
}
/** Salir al menú. En clasificatoria, abandonar una partida en curso cuenta como derrota (una sola vez). */
function leave() {
  if (game && !game.over && selCfg && selCfg.mode === 'ranked') { prog.rankedResult(false); ui.toast('Te rendiste: derrota'); }
  toMenu();
}
function castleAnim(dt) {
  if (!W) return;
  W.staffs.forEach((c, i) => {
    i %= 2;
    const u = c.userData; if (c.userData.x0 === undefined) { u.x0 = c.position.x; u.y0 = c.position.y; }
    if (u.shake > 0) { u.shake -= dt; c.position.x = u.x0 + (Math.random() - .5) * 0.12; } else c.position.x = u.x0;
    if (u.fall > 0) { u.fall = Math.min(1, u.fall + dt * 0.35); c.position.y = u.y0 - u.fall * (u.sink ?? 3.5); c.rotation.z = (i === 0 ? 1 : -1) * u.fall * 0.12; c.scale.y = 1 - u.fall * 0.25; if (Math.random() < 0.3) fx.smoke(u.x0 + (Math.random() - .5) * 5, 2 + Math.random() * 2, (Math.random() - .5) * 3); }
  });
}

function loop(now) {
  requestAnimationFrame(loop);
  const raw = Math.min(0.1, (now - last) / 1000 || 0.016); last = now;
  if (running && game) {
    if (!paused) {
      if (!game.over) game.update(raw * game.speed); else if (endT > 0) { endT -= raw; if (endT <= 0) ui.end(game, report || {}); }
      for (const ev of game.drain()) handle(ev);
      for (let i = fxQ.length - 1; i >= 0; i--) { fxQ[i].t -= raw; if (fxQ[i].t <= 0) { fxQ[i].f(); fxQ.splice(i, 1); } }
      for (const v of views.values()) v.update(raw * (game.speed), game.over, cam.x, halfView());
      fx.syncProjectiles(game.projectiles); fx.update(raw, camera); fx.bars(game.units, cam.x, halfView());
      W.update(raw, cam.x); castleAnim(raw); updateHeroes(raw); ui.tick(raw); ui.drawMini(cam.x, halfView()); perfTick(raw);
    }
    placeCamera(raw);
  } else { cam.x += raw * 0.6; camera.position.set(cam.x % 20, 6, 26); camera.lookAt(cam.x % 20, 2, 0); }
  renderer.render(scene, camera);
  if (ui.set.fps) { fps.n++; fps.t += raw; if (fps.t > 0.5) { $('fps').textContent = Math.round(fps.n / fps.t) + ' FPS'; fps.n = 0; fps.t = 0; } }
}

// ---------------------------------------------------------------- arranque
(async () => {
  try {
    init(); scene.background = new THREE.Color(0x14110f);
    const failed = await loadModels((f) => ui.progress(f, 'Cargando ejércitos… ' + Math.round(f * 100) + '%'));
    if (failed.length) console.warn('Modelos sin cargar (se usan siluetas):', failed.join(', '));
    ui.progress(0.97, 'Cargando texturas…');
    try { await Tex.init(renderer); texReady = true; await Tex.setLevel(QUAL[qual].tex); } catch (e) { console.warn('[texturas]', e && e.message || e); }
    ui.progress(1); setTimeout(() => ui.show('menu'), 250);
    if (failed.length) setTimeout(() => ui.toast('Faltan ' + failed.length + ' modelos .glb'), 900);
  } catch (e) { document.getElementById('load-txt').textContent = 'Error: ' + (e && e.message || e); console.error(e); }
})();
