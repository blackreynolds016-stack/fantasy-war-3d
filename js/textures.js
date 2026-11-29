/* textures.js — sistema de texturas PBR por unidad (albedo, normal, ORM = AO/rugosidad/metal).
   - Rutas: ./textures/manifest.json  →  ./textures/<unidad>/<unidad>_albedo.jpg | _normal.jpg | _orm.jpg
   - Cada textura se descarga UNA sola vez (caché por URL) y se comparte entre todos los soldados y materiales de la clase.
   - Niveles: 0 sin texturas (colores planos), 1 albedo, 2 + normal, 3 + ORM y reflejos de entorno.
   - Si algo falla (manifest, imagen, entorno), esa parte vuelve a color plano: el juego nunca se queda sin modelo ni se ve rosa/blanco.
   - Las UVs vienen de los propios .glb (TEXCOORD_0 generado junto con la malla), no se asumen ni se reutilizan entre clases. */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const KINDS = ['albedo', 'normal', 'orm'];
const state = { base: './textures/', manifest: null, level: 0, renderer: null, env: null, envFailed: false, warned: new Set() };
const cache = new Map();            // url -> Promise<Texture|null>
const tex = new Map();              // `${id}:${kind}` -> Texture (cargadas)
const reg = new Map();              // material -> { id, team }
export const stats = { loaded: 0, failed: 0 };

const warnOnce = (k, msg) => { if (!state.warned.has(k)) { state.warned.add(k); console.warn('[texturas]', msg); } };

function loadTex(url, kind) {
  if (cache.has(url)) return cache.get(url);
  const p = new Promise(res => {
    new THREE.TextureLoader().load(url, t => {
      t.flipY = false; t.colorSpace = kind.startsWith('albedo') ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = Math.min(4, state.renderer ? state.renderer.capabilities.getMaxAnisotropy() : 1);
      stats.loaded++; res(t);
    }, undefined, () => { stats.failed++; warnOnce(url, 'no se pudo cargar ' + url + ' (se usa color plano)'); res(null); });
  });
  cache.set(url, p); return p;
}

export async function init(renderer, base = './textures/') {
  state.renderer = renderer; state.base = base;
  try {
    const r = await fetch(base + 'manifest.json'); if (!r.ok) throw new Error('HTTP ' + r.status);
    state.manifest = await r.json();
  } catch (e) { warnOnce('manifest', 'sin manifest.json (' + (e && e.message || e) + '): el juego usa colores planos'); state.manifest = null; }
  return !!state.manifest;
}

function environment() {
  if (state.env || state.envFailed || !state.renderer) return state.env;
  try { const pm = new THREE.PMREMGenerator(state.renderer); state.env = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); }
  catch (e) { state.envFailed = true; warnOnce('env', 'sin mapa de entorno: metales atenuados'); }
  return state.env;
}

function apply(mat, id, team) {
  const o = mat.userData.fw0 || (mat.userData.fw0 = { color: mat.color.getHex(), metalness: mat.metalness, roughness: mat.roughness });
  const L = state.level, a = tex.get(id + ':albedoHD') || tex.get(id + ':albedo'), n = tex.get(id + ':normal'), orm = tex.get(id + ':orm');
  const useA = L >= 1 && a, useN = L >= 2 && n, useO = L >= 3 && orm;
  mat.map = useA ? a : null;
  if (!team) mat.color.setHex(useA ? 0xffffff : o.color);               // el material 'team' conserva el color del ejército
  mat.normalMap = useN ? n : null; if (useN) mat.normalScale.set(0.8, 0.8);
  mat.aoMap = useO ? orm : null; mat.aoMapIntensity = 0.9;
  mat.roughnessMap = useO ? orm : null; mat.metalnessMap = useO ? orm : null;
  const env = useO ? environment() : null; mat.envMap = env || null; mat.envMapIntensity = 0.55;
  mat.roughness = useO ? 1 : o.roughness;
  mat.metalness = useO ? (env ? 1 : 0.35) : o.metalness;                    // sin entorno un metal puro se ve negro: se atenúa
  mat.needsUpdate = true;
}

/** Registra un material (de plantilla o clon de ejército) para que reciba/pierda texturas al cambiar de nivel. */
export function register(mat, id, team = false) { reg.set(mat, { id, team }); apply(mat, id, team); }
export function unregister(mat) { reg.delete(mat); }

/** Cambia el nivel de calidad de texturas (0-3). Descarga solo lo que falta y libera de la GPU lo que ya no se usa. */
export async function setLevel(level) {
  if (!state.manifest) level = 0;
  const ids = Object.keys(state.manifest ? state.manifest.units : {});
  const wantFor = (id) => { const k = KINDS.slice(0, level), u = state.manifest.units[id] || {}; return level >= 3 && u.albedoHD ? ['albedoHD', ...k.slice(1)] : k; };   // nivel 3: albedo HD 1024
  await Promise.all(ids.flatMap(id => wantFor(id).map(async k => {
    const key = id + ':' + k; if (tex.has(key)) return;
    const f = state.manifest.units[id] && state.manifest.units[id][k]; if (!f) return;
    const t = await loadTex(state.base + f, k); if (t) tex.set(key, t);
  })));
  state.level = level;
  for (const [key, t] of [...tex]) if (!wantFor(key.split(':')[0]).includes(key.split(':')[1])) { t.dispose(); tex.delete(key); cache.delete(state.base + state.manifest.units[key.split(':')[0]][key.split(':')[1]]); }
  for (const [m, r] of reg) apply(m, r.id, r.team);
  if (level < 3 && state.env) { state.env.dispose(); state.env = null; }
}
export const level = () => state.level;
