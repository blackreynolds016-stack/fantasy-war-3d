/* world.js — escenario 3D: cielo, terreno con hierba y camino de tierra, montañas, árboles, arbustos, rocas, nubes y los dos Bastones con Corona (las bases).
   Todo se genera por código (sin imágenes). */
import * as THREE from 'three';
import { STAFF } from './combat.js';

function rng(seed) { let a = seed; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const hex2 = (h) => { h = String(h).replace('#', ''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; };
const rgba = (h, a) => { const c = hex2(h); return `rgba(${c[0]},${c[1]},${c[2]},${a})`; };
const shade = (h, f) => { const c = hex2(h).map(v => Math.max(0, Math.min(255, Math.round(v * f)))); return `rgb(${c[0]},${c[1]},${c[2]})`; };
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const tex = (c, srgb = true) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };

function skyTexture(top, bot) {
  const c = document.createElement('canvas'); c.width = 4; c.height = 256; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, top); gr.addColorStop(1, bot); g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** Terreno: manchas grandes de color, miles de briznas de hierba, flores y tierra. Se repite sin costuras. */
function groundTexture(cols, id) {
  const S = 1024, [c, g] = mk(S, S), R = rng(7); g.fillStyle = cols[0]; g.fillRect(0, 0, S, S);
  const wraps = (x, y, r) => { const o = []; for (const dx of (x < r ? [0, S] : x > S - r ? [0, -S] : [0])) for (const dy of (y < r ? [0, S] : y > S - r ? [0, -S] : [0])) o.push([dx, dy]); return o; };
  for (let i = 0; i < 110; i++) {                                                  // manchas suaves de color
    const x = R() * S, y = R() * S, r = 50 + R() * 130, col = cols[R() < .5 ? 1 : 2];
    for (const [dx, dy] of wraps(x, y, r)) { const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r); gr.addColorStop(0, rgba(col, .55)); gr.addColorStop(1, rgba(col, 0)); g.fillStyle = gr; g.fillRect(x + dx - r, y + dy - r, 2 * r, 2 * r); }
  }
  if (id === 'valle') for (let i = 0; i < 14; i++) {                                // parches de tierra
    const x = R() * S, y = R() * S, r = 20 + R() * 50;
    for (const [dx, dy] of wraps(x, y, r)) { const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r); gr.addColorStop(0, 'rgba(120,96,60,.45)'); gr.addColorStop(1, 'rgba(120,96,60,0)'); g.fillStyle = gr; g.fillRect(x + dx - r, y + dy - r, 2 * r, 2 * r); }
  }
  const blades = id === 'cenizas' ? 5000 : id === 'nieve' ? 3500 : 16000;           // briznas
  g.lineCap = 'round';
  for (let i = 0; i < blades; i++) {
    const x = R() * S, y = R() * S, l = 5 + R() * 11, a = (R() - .5) * .9, k = R(), base = cols[1 + (k < .5 ? 0 : 1)];
    g.strokeStyle = shade(base, k < .33 ? .62 : k < .8 ? 1.0 : 1.3); g.globalAlpha = .35 + R() * .45; g.lineWidth = .8 + R() * 1.1;
    for (const [dx, dy] of wraps(x, y, 16)) { g.beginPath(); g.moveTo(x + dx, y + dy); g.quadraticCurveTo(x + dx + Math.sin(a) * l * .4, y + dy - l * .6, x + dx + Math.sin(a) * l, y + dy - Math.cos(a) * l); g.stroke(); }
  }
  g.globalAlpha = 1;
  if (id === 'valle') for (let i = 0; i < 160; i++) {                                // flores silvestres
    const x = R() * S, y = R() * S, k = R(); g.fillStyle = k < .45 ? '#f4f0e0' : k < .8 ? '#f2d24a' : '#c79ae0'; g.beginPath(); g.arc(x, y, 1.2 + R() * 1.4, 0, 7); g.fill();
  }
  if (id === 'cenizas') { g.strokeStyle = 'rgba(30,20,20,.55)'; g.lineWidth = 1.4; for (let i = 0; i < 60; i++) { let x = R() * S, y = R() * S; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (R() - .5) * 40; y += (R() - .5) * 40; g.lineTo(x, y); } g.stroke(); } g.fillStyle = 'rgba(255,120,40,.5)'; for (let i = 0; i < 90; i++) g.fillRect(R() * S, R() * S, 2, 2); }
  if (id === 'nieve') { g.fillStyle = 'rgba(255,255,255,.8)'; for (let i = 0; i < 500; i++) g.fillRect(R() * S, R() * S, 1.6, 1.6); }
  const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
/** Camino de tierra con bordes irregulares y hierba, periódico en X (sin saltos al repetirse). */
function roadTexture(col, grassCol) {
  const W = 512, H = 160, [c, g] = mk(W, H), R = rng(3), P = Math.PI * 2;
  const top = (x) => 22 + 7 * Math.sin(P * x / W * 3 + 1) + 4 * Math.sin(P * x / W * 7 + 2), bot = (x) => H - 22 + 7 * Math.sin(P * x / W * 4 + 3) + 4 * Math.sin(P * x / W * 9);
  for (let k = 0; k < 4; k++) {                                                      // borde difuminado en capas
    g.beginPath(); g.moveTo(0, top(0) - (3 - k) * 3); for (let x = 0; x <= W; x += 4) g.lineTo(x, top(x) - (3 - k) * 3); for (let x = W; x >= 0; x -= 4) g.lineTo(x, bot(x) + (3 - k) * 3); g.closePath(); g.fillStyle = rgba(col, k === 3 ? 1 : .2 + k * .1); g.fill();
  }
  for (let i = 0; i < 900; i++) { const x = R() * W, y = top(x) + R() * (bot(x) - top(x)); g.fillStyle = R() < .5 ? 'rgba(60,40,20,.14)' : 'rgba(255,240,210,.13)'; g.fillRect(x, y, 1 + R() * 4, 1 + R() * 2); }
  for (let i = 0; i < 120; i++) { const x = R() * W, y = top(x) + 6 + R() * (bot(x) - top(x) - 12), r = .8 + R() * 2.2; g.fillStyle = R() < .5 ? 'rgba(150,140,125,.8)' : 'rgba(90,80,70,.8)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }   // guijarros
  g.strokeStyle = 'rgba(70,50,28,.22)'; g.lineWidth = 3; for (const yy of [H * .4, H * .62]) { g.beginPath(); for (let x = 0; x <= W; x += 4) g.lineTo(x, yy + 2 * Math.sin(P * x / W * 5 + yy)); g.stroke(); }   // surcos de carros
  g.lineWidth = 1.2; for (let i = 0; i < 700; i++) { const x = R() * W, up = R() < .5, y = up ? top(x) : bot(x), l = 4 + R() * 7; g.strokeStyle = shade(grassCol, .7 + R() * .7); g.beginPath(); g.moveTo(x, y + (up ? 3 : -3)); g.lineTo(x + (R() - .5) * 5, y + (up ? -l : l)); g.stroke(); }   // hierba en la orilla
  const t = tex(c); t.wrapS = THREE.RepeatWrapping; t.repeat.set(30, 1); t.anisotropy = 4; return t;
}
/** Mata de hierba con transparencia (dos planos cruzados). */
function grassTexture(cols) {
  const [c, g] = mk(128, 128), R = rng(11);
  for (let i = 0; i < 26; i++) {
    const x = 14 + R() * 100, h = 50 + R() * 70, w = 3 + R() * 4, lean = (R() - .5) * 38; g.fillStyle = shade(cols[1 + (R() < .5 ? 0 : 1)], .55 + R() * .8);
    g.beginPath(); g.moveTo(x - w, 128); g.quadraticCurveTo(x - w * .4 + lean * .3, 128 - h * .6, x + lean, 128 - h); g.quadraticCurveTo(x + w * .4 + lean * .3, 128 - h * .55, x + w, 128); g.closePath(); g.fill();
  }
  return tex(c);
}
function grassGeo() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, .5, 1, 0, -.5, 1, 0, 0, 0, -.5, 0, 0, .5, 0, 1, .5, 0, 1, -.5], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]); return g;
}
function glowTexture() { const [c, g] = mk(128, 128), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.35, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return tex(c, false); }
function runeTexture() {
  const [c, g] = mk(256, 256); g.translate(128, 128); g.strokeStyle = '#fff'; g.shadowColor = '#fff'; g.shadowBlur = 6; g.lineWidth = 3;
  for (const r of [118, 100, 66]) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); }
  g.lineWidth = 2; for (let i = 0; i < 24; i++) { g.save(); g.rotate(i / 24 * Math.PI * 2); g.beginPath(); g.moveTo(0, -100); g.lineTo(0, -118); g.moveTo(-5, -84); g.lineTo(5, -90); g.lineTo(-5, -96); g.stroke(); g.restore(); }
  g.beginPath(); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 - Math.PI / 2; g.lineTo(Math.cos(a) * 66, Math.sin(a) * 66); } g.closePath(); g.stroke();
  return tex(c, false);
}

export function buildWorld(scene, map, army, quality) {
  const R = rng(42), W = { staffs: [], clouds: [], flags: [] }, L = map.length, root = new THREE.Group(); scene.add(root); W.root = root;
  scene.background = skyTexture(map.skyTop, map.skyBot); scene.fog = new THREE.Fog(map.fog, 90, quality === 'low' ? 140 : 190);
  // luces
  const hemi = new THREE.HemisphereLight(0xdfeeff, 0x6a5a40, 1.05); root.add(hemi);
  const sun = new THREE.DirectionalLight(map.sun, map.sunI); sun.position.set(-20, 40, 28); sun.target.position.set(0, 0, 0); root.add(sun, sun.target); W.sun = sun; W.hemi = hemi;
  sun.shadow.camera.left = -34; sun.shadow.camera.right = 34; sun.shadow.camera.top = 18; sun.shadow.camera.bottom = -14; sun.shadow.camera.near = 5; sun.shadow.camera.far = 120; sun.shadow.bias = -0.0006;
  // terreno
  // terreno y camino
  const gt = groundTexture(map.ground, map.id); gt.repeat.set(L / 10, 14);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(L + 140, 140), new THREE.MeshStandardMaterial({ map: gt, roughness: 1 })); ground.rotation.x = -Math.PI / 2; ground.position.z = -25; ground.receiveShadow = true; root.add(ground);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(L, map.zHalf * 2 + 3.6), new THREE.MeshStandardMaterial({ map: roadTexture(map.road, map.ground[1]), roughness: 1, transparent: true, depthWrite: false })); road.rotation.x = -Math.PI / 2; road.position.y = 0.015; road.renderOrder = 1; road.receiveShadow = true; root.add(road);
  // montañas
  const mm = new THREE.MeshStandardMaterial({ color: map.mount, roughness: 1, flatShading: true }), mg = new THREE.ConeGeometry(1, 1, 6, 1);
  for (let i = 0; i < 16; i++) { const m = new THREE.Mesh(mg, mm), h = 16 + R() * 22, w = 18 + R() * 20; m.scale.set(w, h, w * .8); m.position.set(-L * .8 + i * (L * 1.6 / 15) + (R() - .5) * 10, h / 2 - 1, -70 - R() * 25); m.rotation.y = R() * 3; root.add(m); }
  const snow = new THREE.MeshStandardMaterial({ color: 0xf2f6fb, roughness: 1, flatShading: true });
  if (map.id !== 'cenizas') for (let i = 0; i < 16; i++) { const h = 8 + R() * 8, m = new THREE.Mesh(mg, snow), w = 7 + R() * 6; m.scale.set(w, h * .45, w * .8); m.position.set(-L * .8 + i * (L * 1.6 / 15), 0, -70); m.visible = false; }
  // árboles: copas redondeadas (valle) o pinos (nieve/ceniza), con variación de color y tamaño por árbol
  const n = quality === 'low' ? Math.floor(map.trees * .6) : map.trees, pine = map.id !== 'valle', d = new THREE.Object3D(), col = new THREE.Color();
  const tr = new THREE.InstancedMesh(new THREE.CylinderGeometry(.16, .28, 1.8, 7), new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 1 }), n);
  const cr = new THREE.InstancedMesh(pine ? new THREE.ConeGeometry(1.3, 3.4, 8) : new THREE.IcosahedronGeometry(1.45, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: pine }), n);
  for (let i = 0; i < n; i++) {
    const x = (R() - .5) * (L + 30), z = -(6.5 + R() * 34), s = .7 + R() * .9; d.position.set(x, .9 * s, z); d.scale.set(s, s, s); d.rotation.set(0, R() * 3, 0); d.updateMatrix(); tr.setMatrixAt(i, d.matrix);
    d.position.y = (pine ? 3 : 3.1) * s; d.scale.set(s * (.9 + R() * .3), s * (pine ? 1 : .85 + R() * .3), s * (.9 + R() * .3)); d.updateMatrix(); cr.setMatrixAt(i, d.matrix);
    col.setHex(map.tree); col.offsetHSL((R() - .5) * .05, (R() - .5) * .12, (R() - .5) * .12); cr.setColorAt(i, col);
  }
  tr.castShadow = cr.castShadow = quality !== 'low'; root.add(tr, cr);
  // arbustos y rocas (con color propio cada uno)
  const nb = quality === 'low' ? 30 : 70, bush = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.7, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), nb);
  for (let i = 0; i < nb; i++) { const s = .6 + R() * 1.1; d.position.set((R() - .5) * L * 1.05, s * .32, -(map.zHalf + 2 + R() * 14)); d.scale.set(s * 1.3, s * .8, s); d.rotation.set(0, R() * 3, 0); d.updateMatrix(); bush.setMatrixAt(i, d.matrix); col.setHex(map.tree); col.offsetHSL((R() - .5) * .06, (R() - .5) * .1, (R() - .5) * .1 + .03); bush.setColorAt(i, col); }
  root.add(bush);
  const nr = 46, rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(.5, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }), nr);
  for (let i = 0; i < nr; i++) { const s = .3 + R() * .9; d.position.set((R() - .5) * L * .9, s * .25, (R() < .5 ? -1 : 1) * (map.zHalf + 1.6 + R() * 1.5) * (R() < .5 ? 1 : 2.5) + (R() < .5 ? 0 : -3)); if (d.position.z > 6) d.position.z = -d.position.z; d.scale.set(s * (.9 + R() * .5), s * .65, s * (.9 + R() * .5)); d.rotation.set(R() * 3, R() * 3, R() * 3); d.updateMatrix(); rocks.setMatrixAt(i, d.matrix); const g = .45 + R() * .25; col.setRGB(g, g * .98, g * .94); rocks.setColorAt(i, col); }
  rocks.castShadow = quality !== 'low'; root.add(rocks);
  // matas de hierba (planos cruzados con transparencia)
  const nt = quality === 'low' ? 450 : 1500, gm = new THREE.MeshStandardMaterial({ map: grassTexture(map.ground), alphaTest: .45, side: THREE.DoubleSide, roughness: 1 }), tufts = new THREE.InstancedMesh(grassGeo(), gm, nt);
  for (let i = 0; i < nt; i++) {
    let x = (R() - .5) * (L + 24), z = -30 + R() * 36; if (Math.abs(z) < map.zHalf + .2 && R() < .9) z = (R() < .5 ? -1 : 1) * (map.zHalf + .6 + R() * 3);   // casi nada dentro del campo de batalla
    const s = .5 + R() * .8; d.position.set(x, 0, z); d.scale.set(s * 1.1, s * (.6 + R() * .6), s * 1.1); d.rotation.set(0, R() * 3, 0); d.updateMatrix(); tufts.setMatrixAt(i, d.matrix); const k = .75 + R() * .5; col.setRGB(k, k, k); tufts.setColorAt(i, col);
  }
  tufts.frustumCulled = false; root.add(tufts);
  // nubes
  const cmat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .75, fog: false, depthWrite: false }), cg = new THREE.SphereGeometry(1, 8, 6);
  for (let i = 0; i < 9; i++) { const g = new THREE.Group(); for (let k = 0; k < 4; k++) { const m = new THREE.Mesh(cg, cmat); m.scale.set(3 + R() * 2.5, 1.2 + R(), 2); m.position.set(k * 3.2 - 5, R() * .8, 0); g.add(m); } g.position.set((R() - .5) * L * 1.3, 26 + R() * 14, -60 - R() * 20); g.userData.v = .4 + R() * .6; root.add(g); W.clouds.push(g); }
  // Bastones con Corona (las bases)
  for (const team of [0, 1]) { const s = buildStaff(root, team, (team === 0 ? -1 : 1) * (L / 2 - 8), army[team]); W.staffs.push(s); }
  W.setStaffLevel = (team, lv) => W.staffs[team].userData.setLevel(lv);
  W.setShield = (team, on) => { W.staffs[team].userData.shieldOn = !!on; };
  W.update = (dt, camX) => {
    for (const c of W.clouds) { c.position.x += c.userData.v * dt; if (c.position.x > L * .8) c.position.x = -L * .8; }
    sun.position.set(camX - 20, 40, 28); sun.target.position.set(camX, 0, 0); sun.target.updateMatrixWorld();
    const t = performance.now() / 1000; for (const s of W.staffs) s.userData.anim(dt, t);
  };
  W.setShadows = (size) => { sun.castShadow = size > 0; if (size > 0 && sun.shadow.mapSize.x !== size) { sun.shadow.mapSize.set(size, size); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } } ground.receiveShadow = size > 0; road.receiveShadow = size > 0; };
  W.dispose = () => { root.traverse(o => { if (o.geometry) o.geometry.dispose(); const m = o.material; if (m) for (const mm of Array.isArray(m) ? m : [m]) { if (mm.map) mm.map.dispose(); mm.dispose(); } }); scene.remove(root); if (scene.background && scene.background.dispose) scene.background.dispose(); };
  return W;
}

/** Bastón con Corona: un bastón flotante sobre un pedestal con runas. Sube de nivel (más adornos) y tiene un escudo de energía. */
function buildStaff(scene, team, x, army) {
  const g = new THREE.Group(); g.position.x = x; const ud = g.userData;
  const gold = new THREE.MeshStandardMaterial({ color: 0xf0c850, roughness: .28, metalness: .8, emissive: 0x3a2600 }), wood = new THREE.MeshStandardMaterial({ color: 0x6a4524, roughness: .65, metalness: .1 }),
    stone = new THREE.MeshStandardMaterial({ color: 0x7c776f, roughness: .95, flatShading: true }),
    gemM = new THREE.MeshStandardMaterial({ color: army.color, roughness: .12, metalness: .25, emissive: army.color, emissiveIntensity: .75 });
  const add = (p, geo, mat, px = 0, py = 0, pz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.castShadow = true; p.add(m); return m; };
  add(g, new THREE.CylinderGeometry(1.5, 1.85, .4, 16), stone, 0, .2, 0); add(g, new THREE.CylinderGeometry(1.15, 1.2, .14, 16), gold, 0, .47, 0);
  const rune = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 6.6), new THREE.MeshBasicMaterial({ map: runeTexture(), color: army.color, transparent: true, opacity: .8, blending: THREE.AdditiveBlending, depthWrite: false })); rune.rotation.x = -Math.PI / 2; rune.position.y = .04; g.add(rune); ud.rune = rune;
  const fl = new THREE.Group(); fl.position.y = 2.6; g.add(fl); ud.float = fl;
  add(fl, new THREE.CylinderGeometry(.11, .17, 4.3, 10), wood, 0, 0, 0);                                    // asta
  for (const yy of [-1.5, -.6, .35]) add(fl, new THREE.CylinderGeometry(.2, .2, .13, 12), gold, 0, yy, 0);   // anillos dorados
  add(fl, new THREE.ConeGeometry(.15, .55, 8), gold, 0, -2.42, 0).rotation.x = Math.PI;                        // contera
  const crown = new THREE.Group(); crown.position.y = 2.3; fl.add(crown); ud.crown = crown;
  const band = add(crown, new THREE.CylinderGeometry(.68, .5, .36, 16, 1, true), gold); band.material = gold.clone(); band.material.side = THREE.DoubleSide;
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, h = i % 2 ? .55 : .9; add(crown, new THREE.ConeGeometry(.12, h, 6), gold, Math.cos(a) * .6, .18 + h / 2, Math.sin(a) * .6); if (i % 2 === 0) add(crown, new THREE.SphereGeometry(.07, 8, 6), gemM, Math.cos(a) * .6, .22 + h, Math.sin(a) * .6); }
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + Math.PI / 4; add(crown, new THREE.SphereGeometry(.075, 8, 6), gemM, Math.cos(a) * .66, -.02, Math.sin(a) * .66); }
  const gem = add(crown, new THREE.IcosahedronGeometry(.3, 1), gemM, 0, .5, 0); ud.gem = gem;
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: army.color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: .75 })); glow.scale.set(3.2, 3.2, 1); glow.position.set(0, .5, 0); crown.add(glow); ud.glow = glow;
  // adornos por nivel
  const orbs = new THREE.Group(); crown.add(orbs); ud.orbs = []; for (let i = 0; i < 3; i++) { const o = add(orbs, new THREE.SphereGeometry(.12, 10, 8), gemM, Math.cos(i / 3 * 6.283) * 1.15, .3 + i * .1, Math.sin(i / 3 * 6.283) * 1.15); ud.orbs.push(o); } ud.orbGroup = orbs;
  const halo = add(crown, new THREE.TorusGeometry(1.0, .035, 6, 40), gold, 0, .15, 0); halo.rotation.x = Math.PI / 2; ud.halo = halo;
  const halo2 = add(crown, new THREE.TorusGeometry(1.35, .03, 6, 48), gold, 0, .15, 0); halo2.rotation.x = Math.PI / 2; ud.halo2 = halo2;
  ud.outer = []; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; ud.outer.push(add(crown, new THREE.ConeGeometry(.08, .5, 5), gold, Math.cos(a) * .78, .35, Math.sin(a) * .78)); }
  // escudo de energía
  const sh = new THREE.Mesh(new THREE.SphereGeometry(3.4, 24, 16), new THREE.MeshBasicMaterial({ color: 0x7fe0ff, transparent: true, opacity: .2, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); sh.position.y = 2.7; sh.visible = false; g.add(sh); ud.shield = sh; ud.sh = 0; ud.shieldOn = false;
  ud.setLevel = (lv) => { ud.lv = lv; crown.scale.setScalar(1 + .1 * (lv - 1)); ud.orbs.forEach((o, i) => { o.visible = lv >= 2 + i; }); ud.halo.visible = lv >= 3; ud.outer.forEach(o => { o.visible = lv >= 4; }); ud.halo2.visible = lv >= 5; };
  ud.setLevel(1);
  ud.anim = (dt, t) => {
    if (ud.fall > 0) { ud.shield.visible = false; return; }
    fl.position.y = 2.6 + .18 * Math.sin(t * 1.5 + team * 2); crown.rotation.y += dt * .7; ud.orbGroup.rotation.y += dt * 1.7; ud.rune.rotation.z += dt * .15;
    ud.gem.material.emissiveIntensity = .65 + .25 * Math.sin(t * 3 + team); ud.glow.material.opacity = .6 + .2 * Math.sin(t * 2.4);
    ud.sh = Math.max(0, Math.min(1, ud.sh + (ud.shieldOn ? dt * 4 : -dt * 3))); ud.shield.visible = ud.sh > 0.01; if (ud.shield.visible) { ud.shield.scale.setScalar(.55 + .45 * ud.sh); ud.shield.material.opacity = (.14 + .07 * Math.sin(t * 6)) * ud.sh; ud.shield.rotation.y += dt * .5; }
  };
  scene.add(g); ud.fall = 0; ud.sink = 4.5; return g;
}
