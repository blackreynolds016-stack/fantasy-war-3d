/* profile.js — progreso del jugador estilo Miragine War: oro, diamantes, tropas compradas y mejoradas, mazo de 9, héroes, rango.
   Lógica pura (sin DOM): se guarda en localStorage con la misma clave 'fw-save'. */
import { Save } from './campaign.js';
import { UNITS, ORDER } from './units.js';
import { HEROES, HERO_ORDER } from './heroes.js';

export const SLOTS = 9;
export const MAX_UNIT_LV = 10, MAX_HERO_LV = 10, MAX_STAR = 5;
export const START = { gold: 600, gems: 30 };
export const START_UNITS = ['recluta', 'escudero', 'lancero', 'arquero'];
/** Oro para comprar cada tropa nueva. */
export const UNIT_PRICE = { recluta: 0, escudero: 0, lancero: 0, arquero: 0, asesino: 300, ballestero: 500, samurai: 800, sacerdote: 1000, barbaro: 1300, caballero: 1700, mago: 2200, gigante: 3000 };
/** Diamantes para desbloquear cada héroe. */
export const HERO_PRICE = { valeria: 0, ignis: 120, sora: 150, aldric: 180 };
export const STAR_COST = [15, 30, 50, 80, 120];                 // diamantes por cada poder del héroe
export const HERO_STAR_TXT = { rain: 'Más radio y menos recarga', fire: 'Más radio y menos recarga', buff: '+0,5 s de duración, más radio y menos recarga', heal: 'Más radio, curación y menos recarga' };

export const TIERS = ['Bronce', 'Plata', 'Oro', 'Platino', 'Diamante', 'Maestro', 'Leyenda'];
export const TIER_COL = ['#c8793a', '#c4ccd6', '#f0c850', '#6fe0d2', '#6fb4ff', '#c07bff', '#ff6a5a'];
export const TIER_ICON = ['🥉', '🥈', '🥇', '🔷', '💎', '👑', '🔥'];
const DIV = 100, TIER_PTS = DIV * 3, LEG = TIER_PTS * 6;       // 100 pts por división, 3 divisiones por rango, Leyenda desde 1800
const MATCH = [{ diff: 'facil', mul: 0.85 }, { diff: 'facil', mul: 1.05 }, { diff: 'normal', mul: 0.95 }, { diff: 'normal', mul: 1.1 }, { diff: 'dificil', mul: 0.85 }, { diff: 'dificil', mul: 1.0 }, { diff: 'dificil', mul: 1.15 }];
export const ROMAN = ['', 'I', 'II', 'III'];

/** Rango a partir de los puntos. */
export function rankOf(rp) {
  rp = Math.max(0, rp | 0); if (rp >= LEG) return { tier: 6, div: 0, name: 'Leyenda', label: 'Leyenda', into: rp - LEG, need: 0, icon: TIER_ICON[6], col: TIER_COL[6], rp };
  const tier = Math.floor(rp / TIER_PTS), div = 3 - Math.floor((rp % TIER_PTS) / DIV);          // III → II → I
  return { tier, div, name: TIERS[tier], label: TIERS[tier] + ' ' + ROMAN[div], into: rp % DIV, need: DIV, icon: TIER_ICON[tier], col: TIER_COL[tier], rp };
}
export const unitCost = (lv, id) => lv >= MAX_UNIT_LV ? null : Math.round(60 * Math.pow(lv, 1.7) * (0.8 + 0.25 * UNITS[id].tier) / 5) * 5;
export const heroCost = (lv) => lv >= MAX_HERO_LV ? null : Math.round(100 * Math.pow(lv, 1.6) / 5) * 5;
export const unitMulFor = (lv) => ({ hp: 1 + 0.07 * (lv - 1), dmg: 1 + 0.06 * (lv - 1) });
export const heroModFor = (lv, star) => ({ power: 1 + 0.05 * (lv - 1), r: 1 + 0.06 * star, cd: 1 - 0.05 * star, dur: 0.5 * star });
export const DAY = 20 * 3600 * 1000;

export class Profile extends Save {
  constructor(storage) {
    super(storage);
    const D = { gold: START.gold, gems: START.gems, owned: START_UNITS.slice(), loadout: START_UNITS.slice(), ulv: {}, hOwned: ['valeria'], hero: 'valeria', hlv: {}, hstar: {},
                rp: 0, bestRp: 0, wins: 0, losses: 0, streak: 0, daily: 0, name: 'Comandante', played: 0 };
    for (const k of Object.keys(D)) if (this.d[k] === undefined) this.d[k] = D[k];
    this.d.owned = ORDER.filter(u => this.d.owned.includes(u)); this.d.loadout = this.d.loadout.filter(u => this.d.owned.includes(u)).slice(0, SLOTS);
    if (!this.d.loadout.length) this.d.loadout = START_UNITS.slice(); if (!this.d.hOwned.includes(this.d.hero)) this.d.hero = this.d.hOwned[0];
  }
  get gold() { return this.d.gold; } get gems() { return this.d.gems; } get rank() { return rankOf(this.d.rp); }
  // --- compatibilidad con la interfaz anterior
  isUnitOpen(id) { return this.d.owned.includes(id); }
  isHeroOpen(id) { return this.d.hOwned.includes(id); }
  unlockedUnits() { return this.d.loadout.slice(); }
  unlockedHeroes() { return this.d.hOwned.slice(); }
  // --- tropas
  ulv(id) { return this.d.ulv[id] || 1; }
  unitMul(id) { return unitMulFor(this.ulv(id)); }
  unitMuls() { const o = {}; for (const id of this.d.owned) o[id] = this.unitMul(id); return o; }
  unitUpCost(id) { return unitCost(this.ulv(id), id); }
  buyUnit(id) { const p = UNIT_PRICE[id]; if (this.d.owned.includes(id) || p == null || this.d.gold < p) return false; this.d.gold -= p; this.d.owned = ORDER.filter(u => u === id || this.d.owned.includes(u)); this.equip(id); this.save(); return true; }
  upgradeUnit(id) { const c = this.unitUpCost(id); if (!this.d.owned.includes(id) || c == null || this.d.gold < c) return false; this.d.gold -= c; this.d.ulv[id] = this.ulv(id) + 1; this.save(); return true; }
  // --- mazo de 9
  inDeck(id) { return this.d.loadout.includes(id); }
  equip(id) { if (!this.d.owned.includes(id) || this.inDeck(id)) return false; if (this.d.loadout.length >= SLOTS) return false; this.d.loadout.push(id); this.save(); return true; }
  unequip(id) { if (!this.inDeck(id) || this.d.loadout.length <= 1) return false; this.d.loadout = this.d.loadout.filter(u => u !== id); this.save(); return true; }
  deckPower() { return this.d.loadout.reduce((a, id) => a + this.ulv(id), 0); }
  // --- héroes
  hlv(id) { return this.d.hlv[id] || 1; } hstar(id) { return this.d.hstar[id] || 0; }
  heroMod(id) { return heroModFor(this.hlv(id), this.hstar(id)); }
  buyHero(id) { const p = HERO_PRICE[id]; if (this.d.hOwned.includes(id) || p == null || this.d.gems < p) return false; this.d.gems -= p; this.d.hOwned.push(id); this.d.hero = id; this.save(); return true; }
  equipHero(id) { if (!this.d.hOwned.includes(id)) return false; this.d.hero = id; this.save(); return true; }
  heroUpCost(id) { return heroCost(this.hlv(id)); }
  upgradeHero(id) { const c = this.heroUpCost(id); if (!this.d.hOwned.includes(id) || c == null || this.d.gold < c) return false; this.d.gold -= c; this.d.hlv[id] = this.hlv(id) + 1; this.save(); return true; }
  starCost(id) { const s = this.hstar(id); return s >= MAX_STAR ? null : STAR_COST[s]; }
  upgradeStar(id) { const c = this.starCost(id); if (!this.d.hOwned.includes(id) || c == null || this.d.gems < c) return false; this.d.gems -= c; this.d.hstar[id] = this.hstar(id) + 1; this.save(); return true; }
  // --- batalla clasificatoria
  winDelta() { return 25 + Math.min(this.d.streak, 5) * 3; }
  lossDelta() { const t = this.rank.tier, f = t >= 6 ? LEG : t * TIER_PTS; return String(-Math.min(15, Math.max(0, this.d.rp - f))); }
  match() { const t = this.rank.tier; return { ...MATCH[t], tier: t }; }
  /** Resultado de una partida clasificatoria: puntos, oro y premios por subir de división o rango. */
  rankedResult(win) {
    const before = this.rank, r = { win, rp0: this.d.rp, gold: 0, gems: 0, up: null, down: false };
    if (win) { this.d.streak++; r.delta = 25 + Math.min(this.d.streak - 1, 5) * 3; this.d.wins++; r.gold = 70 + 15 * before.tier; }
    else { this.d.streak = 0; this.d.losses++; const floor = before.tier >= 6 ? LEG : Math.floor(this.d.rp / TIER_PTS) * TIER_PTS; r.delta = -Math.min(15, Math.max(0, this.d.rp - floor)); r.gold = 25; }
    this.d.rp = Math.max(0, this.d.rp + r.delta); this.d.bestRp = Math.max(this.d.bestRp, this.d.rp); this.d.played++;
    const after = this.rank; r.rank = after;
    if (win && (after.tier > before.tier || (after.tier === before.tier && after.div < before.div))) { const big = after.tier > before.tier; r.up = after.label; r.gems += big ? 10 + 5 * after.tier : 2; r.gold += big ? 300 : 100; }
    this.d.gold += r.gold; this.d.gems += r.gems; this.save(); return r;
  }
  trainingResult(win) { const g = win ? 20 : 8; this.d.gold += g; this.d.played++; this.save(); return { gold: g, win }; }
  // --- cofre diario y cambio
  dailyReady() { return Date.now() - this.d.daily >= DAY; }
  dailyLeft() { return Math.max(0, DAY - (Date.now() - this.d.daily)); }
  claimDaily() { if (!this.dailyReady()) return null; this.d.daily = Date.now(); this.d.gold += 150; this.d.gems += 3; this.save(); return { gold: 150, gems: 3 }; }
  exchange() { if (this.d.gems < 5) return false; this.d.gems -= 5; this.d.gold += 500; this.save(); return true; }
}
