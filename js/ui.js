/* ui.js — menús estilo móvil (inicio, clasificatoria, entrenamiento, tropas, héroes, tienda), HUD y botones de reclutamiento. No toca Three.js. */
import { UNITS, ORDER, ARMY_CAP, DAMAGE_MULT, counters } from './units.js';
import { UPGRADES } from './economy.js';
import { MAPS, MAP_ORDER, ARMIES } from './maps.js';
import { HEROES, HERO_ORDER } from './heroes.js';
import { STAFF } from './combat.js';
import { SLOTS, MAX_UNIT_LV, MAX_HERO_LV, MAX_STAR, UNIT_PRICE, HERO_PRICE, STAR_COST, HERO_STAR_TXT, unitMulFor, rankOf, TIERS, TIER_COL, TIER_ICON } from './profile.js';

const $ = (id) => document.getElementById(id);
const DIFFS = [['facil', 'Fácil', 'Enemigo lento y torpe'], ['normal', 'Normal', 'Pelea pareja'], ['dificil', 'Difícil', 'Enemigo rápido y listo']];
const DIFF_NAME = { facil: 'Fácil', normal: 'Normal', dificil: 'Difícil' };
const ARM = { ligera: 'LIG', pesada: 'PES', grande: 'GRA' }, DT = { filo: 'filo', perforante: 'perforante', contundente: 'contundente', magico: 'mágico' };
const REASON = { limite: 'Ejército completo (9)', monedas: 'Faltan monedas', poblacion: 'Población llena', cola: 'Cola llena (máx. 4)', bloqueada: 'No está en tu mazo', fin: '' };
const fmtTime = (s) => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const APP = ['menu', 'troops', 'heroes', 'shop'];       // pantallas con barra superior e inferior fijas
const NAV = { menu: 'menu', play: 'menu', setup: 'menu', troops: 'troops', heroes: 'heroes', shop: 'shop' };
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const rarity = (d) => 'r' + Math.min(4, d.tier || 1);

export class UI {
  constructor(h, prog) {
    this.h = h; this.prog = prog; this.game = null; this.acc = 0; this.btns = {}; this.ups = {}; this.toastT = 0; this.miniT = 0; this.longFlag = false;
    this.deck = []; this.cur = 'loading'; this.selU = prog.d.loadout[0]; this.selH = prog.d.hero; this.ranked = false;
    let sel = {}; try { sel = JSON.parse(localStorage.getItem('fw-sel') || '{}'); } catch (e) {}
    this.sel = { diff: 'normal', army: 0, map: 'valle', ...sel }; delete this.sel.hero;
    let set = {}; try { set = JSON.parse(localStorage.getItem('fw-set') || '{}'); } catch (e) {}
    this.set = { quality: 'auto', sound: 1, vol: 70, fps: 0, ...set };
    this.buildSetup(); this.buildUpgrades(); this.bind();
  }
  save() { try { localStorage.setItem('fw-sel', JSON.stringify(this.sel)); localStorage.setItem('fw-set', JSON.stringify(this.set)); } catch (e) {} }
  show(id) {
    this.cur = id; for (const s of document.querySelectorAll('.screen')) s.classList.toggle('show', s.id === id);
    const app = !!NAV[id]; $('appbar').classList.toggle('hidden', !app); $('navbar').classList.toggle('hidden', !APP.includes(id));
    for (const b of document.querySelectorAll('#navbar button')) b.classList.toggle('on', b.dataset.go === NAV[id]);
    if (app) this.refresh();
  }
  hud(on) { $('hud').classList.toggle('hidden', !on); }
  progress(f, txt) { $('load-bar').style.width = Math.round(f * 100) + '%'; if (txt) $('load-txt').textContent = txt; }
  /** Refresca la barra superior (rango, oro, diamantes) y el botón de cofre. */
  refresh() {
    const p = this.prog, r = p.rank; $('ab-icon').textContent = r.icon; $('ab-icon').style.setProperty('--c', r.col); $('ab-name').textContent = p.d.name; $('ab-rank').textContent = r.label;
    $('ab-bar').style.width = (r.need ? 100 * r.into / r.need : 100) + '%'; $('ab-bar').style.background = r.col; $('ab-gold').textContent = p.gold.toLocaleString('es'); $('ab-gems').textContent = p.gems.toLocaleString('es');
    $('m-play-sub').textContent = 'Clasificatoria · ' + r.label; $('m-daily').classList.toggle('ready', p.dailyReady()); $('m-daily').textContent = p.dailyReady() ? '🎁 COFRE DIARIO · ¡LISTO!' : '🎁 Cofre diario en ' + Math.ceil(p.dailyLeft() / 3600000) + ' h';
  }
  opts(box, list, key) {
    box.innerHTML = '';
    for (const [v, name, sub] of list) {
      const b = el('button', 'opt' + (this.sel[key] === v ? ' on' : ''), name + (sub ? '<small>' + sub + '</small>' : ''));
      b.onclick = () => { this.sel[key] = v; this.save(); for (const o of box.children) o.classList.remove('on'); b.classList.add('on'); this.h.onClick && this.h.onClick(); };
      box.appendChild(b);
    }
  }
  buildSetup() {
    this.opts($('s-diff'), DIFFS, 'diff'); this.opts($('s-army'), ARMIES.map(a => [a.id, a.name, a.perk]), 'army'); this.opts($('s-map'), MAP_ORDER.map(m => [m, MAPS[m].name, '']), 'map');
  }
  icon(id, lv) { const d = UNITS[id]; return `<div class="ic ${rarity(d)}" style="background:${d.color}">${d.name[0]}${lv ? '<em>' + lv + '</em>' : ''}</div>`; }

  // ---------------------------------------------------------------- JUGAR (clasificatoria)
  openPlay() {
    const p = this.prog, r = p.rank, m = p.match();
    $('pl-icon').textContent = r.icon; $('pl-icon').style.setProperty('--c', r.col); $('pl-rank').textContent = r.label; $('pl-rank').style.color = r.col;
    $('pl-bar').style.width = (r.need ? 100 * r.into / r.need : 100) + '%'; $('pl-bar').style.background = r.col; $('pl-pts').textContent = r.need ? r.into + ' / ' + r.need + ' pts' : r.into + ' pts de Leyenda';
    $('pl-wl').textContent = p.d.wins + ' V · ' + p.d.losses + ' D'; $('pl-streak').textContent = 'Racha ' + p.d.streak;
    $('pl-rival').textContent = DIFF_NAME[m.diff]; $('pl-win').textContent = '+' + p.winDelta(); $('pl-lose').textContent = p.lossDelta();
    this.deckRow($('pl-deck'), false); this.show('play');
  }
  /** Fila de 9 casillas del mazo. `edit`: al tocar una tropa se selecciona. */
  deckRow(box, edit) {
    box.innerHTML = ''; const L = this.prog.d.loadout;
    for (let i = 0; i < SLOTS; i++) {
      const id = L[i], s = el('button', 'slot' + (id ? '' : ' empty'), id ? this.icon(id, this.prog.ulv(id)) + '<span>' + UNITS[id].name + '</span>' : '<div class="plus">＋</div><span>vacío</span>');
      if (id && edit) { if (id === this.selU) s.classList.add('on'); s.onclick = () => { this.selU = id; this.h.onClick && this.h.onClick(); this.openTroops(); }; }
      else if (!id && edit) s.onclick = () => this.toast('Toca una tropa de abajo y pulsa EQUIPAR');
      box.appendChild(s);
    }
  }
  // ---------------------------------------------------------------- TROPAS
  openTroops() {
    const p = this.prog; if (!UNITS[this.selU]) this.selU = ORDER[0];
    $('t-count').textContent = p.d.loadout.length + '/' + SLOTS; this.deckRow($('t-deck'), true);
    const box = $('t-roster'); box.innerHTML = '';
    for (const id of ORDER) {
      const d = UNITS[id], own = p.isUnitOpen(id), c = el('button', 'rc2 ' + rarity(d) + (id === this.selU ? ' on' : '') + (own ? '' : ' lock'),
        this.icon(id, own ? p.ulv(id) : 0) + `<b>${d.name}</b><small>${own ? (p.inDeck(id) ? 'EN MAZO' : 'Nv ' + p.ulv(id)) : '🔒 ' + UNIT_PRICE[id] + ' oro'}</small>`);
      c.onclick = () => { this.selU = id; this.h.onClick && this.h.onClick(); this.openTroops(); }; box.appendChild(c);
    }
    this.unitDetail(); this.show('troops');
  }
  unitDetail() {
    const p = this.prog, id = this.selU, d = UNITS[id], own = p.isUnitOpen(id), lv = p.ulv(id), m = p.unitMul(id), nx = unitMulFor(lv + 1), box = $('t-detail');
    const row = (n, v, bonus) => `<span>${n} <b>${v}${bonus ? ' <i>+' + bonus + '%</i>' : ''}</b></span>`;
    const hpB = Math.round((m.hp - 1) * 100), dmB = Math.round((m.dmg - 1) * 100);
    box.innerHTML = `<div class="dh">${this.icon(id, own ? lv : 0)}<div><b>${d.name}</b><small>${d.role} · ${ARM[d.armor]} · ${DT[d.dtype]}</small></div></div><p>${d.desc}</p>
      <div class="stat big">${row('Vida', Math.round(d.hp * m.hp), hpB)}${row('Daño', (d.dmg * m.dmg).toFixed(1), dmB)}${row('Defensa', d.def)}${row('Veloc.', d.speed)}${row('Alcance', d.range)}${row('Precio', d.cost)}</div>`;
    const acts = el('div', 'acts');
    if (!own) { const b = el('button', 'btn gold', 'COMPRAR · ' + UNIT_PRICE[id] + ' 🪙'); b.disabled = p.gold < UNIT_PRICE[id]; b.onclick = () => { if (p.buyUnit(id)) { this.h.onBuy && this.h.onBuy(); this.toast(d.name + ' desbloqueado'); this.openTroops(); } }; acts.appendChild(b); }
    else {
      const c = p.unitUpCost(id), up = el('button', 'btn gold', c == null ? 'NIVEL MÁXIMO' : `MEJORAR Nv ${lv} → ${lv + 1} · ${c} 🪙<small>+${Math.round((nx.hp - m.hp) * 100)}% vida · +${Math.round((nx.dmg - m.dmg) * 100)}% daño</small>`);
      up.disabled = c == null || p.gold < c; up.onclick = () => { if (p.upgradeUnit(id)) { this.h.onBuy && this.h.onBuy(); this.openTroops(); } }; acts.appendChild(up);
      const inD = p.inDeck(id), eq = el('button', 'btn', inD ? 'QUITAR DEL MAZO' : 'EQUIPAR EN EL MAZO');
      eq.onclick = () => { const ok = inD ? p.unequip(id) : p.equip(id); if (!ok) this.toast(inD ? 'El mazo necesita al menos 1 tropa' : 'Mazo lleno (9): quita una primero'); else this.h.onClick && this.h.onClick(); this.openTroops(); }; acts.appendChild(eq);
    }
    box.appendChild(acts);
  }
  // ---------------------------------------------------------------- HÉROES
  openHeroes() {
    const p = this.prog; if (!HEROES[this.selH]) this.selH = 'valeria'; const box = $('h-roster'); box.innerHTML = '';
    for (const id of HERO_ORDER) {
      const H = HEROES[id], own = p.isHeroOpen(id), c = el('button', 'rc2 hh2' + (id === this.selH ? ' on' : '') + (own ? '' : ' lock'),
        `<div class="ic" style="background:${H.color}">${H.name[0]}${own ? '<em>' + p.hlv(id) + '</em>' : ''}</div><b>${H.name}</b><small>${own ? (p.d.hero === id ? 'EQUIPADO' : H.skill) : '🔒 ' + HERO_PRICE[id] + ' 💎'}</small>`);
      c.onclick = () => { this.selH = id; this.h.onClick && this.h.onClick(); this.openHeroes(); }; box.appendChild(c);
    }
    this.heroDetail(); this.show('heroes');
  }
  heroDetail() {
    const p = this.prog, id = this.selH, H = HEROES[id], own = p.isHeroOpen(id), lv = p.hlv(id), st = p.hstar(id), box = $('h-detail'), M = p.heroMod(id);
    const stars = '★'.repeat(st) + '☆'.repeat(MAX_STAR - st);
    box.innerHTML = `<div class="dh"><div class="ic big" style="background:${H.color}">${H.name[0]}</div><div><b>${H.name}</b><small>${H.title}</small><div class="stars">${stars}</div></div></div>
      <p><b style="color:#fff">${H.skill}.</b> ${H.desc}</p>
      <div class="stat big"><span>Nivel <b>${lv}/${MAX_HERO_LV}</b></span><span>Potencia <b>+${Math.round((M.power - 1) * 100)}%</b></span><span>Radio <b>${(H.r * M.r).toFixed(1)} m</b></span><span>Recarga <b>${(H.cd * M.cd).toFixed(0)} s</b></span>${H.kind === 'buff' ? `<span>Duración <b>${(H.dur + M.dur).toFixed(1)} s</b></span>` : ''}</div>`;
    const acts = el('div', 'acts');
    if (!own) { const b = el('button', 'btn gold', 'DESBLOQUEAR · ' + HERO_PRICE[id] + ' 💎'); b.disabled = p.gems < HERO_PRICE[id]; b.onclick = () => { if (p.buyHero(id)) { this.h.onBuy && this.h.onBuy(); this.toast(H.name + ' desbloqueado'); this.openHeroes(); } }; acts.appendChild(b); }
    else {
      const eq = el('button', 'btn', p.d.hero === id ? 'HÉROE EQUIPADO ✔' : 'EQUIPAR HÉROE'); eq.disabled = p.d.hero === id; eq.onclick = () => { p.equipHero(id); this.h.onClick && this.h.onClick(); this.openHeroes(); }; acts.appendChild(eq);
      const c = p.heroUpCost(id), up = el('button', 'btn gold', c == null ? 'NIVEL MÁXIMO' : `MEJORAR Nv ${lv} → ${lv + 1} · ${c} 🪙<small>+5% de potencia</small>`); up.disabled = c == null || p.gold < c;
      up.onclick = () => { if (p.upgradeHero(id)) { this.h.onBuy && this.h.onBuy(); this.openHeroes(); } }; acts.appendChild(up);
      const sc = p.starCost(id), sb = el('button', 'btn gem', sc == null ? 'PODERES AL MÁXIMO ★' : `POTENCIAR ★${st + 1} · ${sc} 💎<small>${HERO_STAR_TXT[H.kind]}</small>`); sb.disabled = sc == null || p.gems < sc;
      sb.onclick = () => { if (p.upgradeStar(id)) { this.h.onBuy && this.h.onBuy(); this.openHeroes(); } }; acts.appendChild(sb);
    }
    box.appendChild(acts);
  }
  // ---------------------------------------------------------------- TIENDA
  openShop() {
    const p = this.prog, d = $('sh-daily'); d.disabled = !p.dailyReady(); d.textContent = p.dailyReady() ? 'RECLAMAR' : 'En ' + Math.ceil(p.dailyLeft() / 3600000) + ' h'; $('sh-ex').disabled = p.gems < 5;
    const box = $('sh-packs'); box.innerHTML = '';
    for (const [n, name] of [[100, 'Puñado'], [550, 'Bolsa'], [1200, 'Cofre'], [2600, 'Tesoro']]) box.appendChild(el('div', 'pack', `<div class="pi">💎</div><b>${n}</b><small>${name}</small><button class="btn" disabled>PRÓXIMAMENTE</button>`));
    this.show('shop');
  }
  buildUpgrades() {
    const box = $('upgrades'); box.innerHTML = '';
    for (const k of Object.keys(UPGRADES)) {
      const u = UPGRADES[k], b = document.createElement('button'); b.className = 'up';
      b.innerHTML = `<div><b>${u.name}</b><small>${u.desc}</small><div class="pips"></div></div><span class="c"></span>`;
      b.onclick = () => this.h.onUpgrade(k); box.appendChild(b); this.ups[k] = { b, pips: b.querySelector('.pips'), c: b.querySelector('.c') };
    }
  }
  bind() {
    const go = (id, f) => { $(id).onclick = () => { this.h.onClick && this.h.onClick(); f(); }; };
    const home = () => this.show('menu');
    go('m-play', () => this.openPlay()); go('m-train', () => this.show('setup')); go('m-daily', () => { const r = this.prog.claimDaily(); if (r) { this.toast('+' + r.gold + ' 🪙  +' + r.gems + ' 💎'); this.h.onBuy && this.h.onBuy(); this.refresh(); } else this.toast('El cofre estará listo en ' + Math.ceil(this.prog.dailyLeft() / 3600000) + ' h'); });
    for (const b of document.querySelectorAll('#navbar button')) b.onclick = () => { this.h.onClick && this.h.onClick(); const t = b.dataset.go; if (t === 'menu') home(); else if (t === 'troops') this.openTroops(); else if (t === 'heroes') this.openHeroes(); else this.openShop(); };
    go('ab-set', () => { this.from = 'menu'; this.show('settings'); }); go('ab-prof', () => this.toast(this.prog.rank.label + ' · ' + this.prog.d.rp + ' pts'));
    go('pl-back', home); go('s-back', home); go('pl-go', () => this.h.onPlay({ mode: 'ranked' })); go('s-go', () => this.h.onPlay({ ...this.sel, mode: 'training' }));
    go('sh-daily', () => { const r = this.prog.claimDaily(); if (r) { this.toast('+' + r.gold + ' 🪙  +' + r.gems + ' 💎'); this.h.onBuy && this.h.onBuy(); this.openShop(); } });
    go('sh-ex', () => { if (this.prog.exchange()) { this.toast('+500 🪙'); this.h.onBuy && this.h.onBuy(); this.openShop(); } });
    go('o-back', () => { this.show(this.from === 'pause' ? 'pause' : 'menu'); });
    go('h-pause', () => this.h.onPause()); go('p-resume', () => this.h.onResume()); go('p-restart', () => this.h.onRestart());
    go('p-settings', () => { this.from = 'pause'; this.show('settings'); }); go('p-menu', () => this.h.onMenu());
    go('e-again', () => this.h.onRestart()); go('e-menu', () => this.h.onMenu());
    go('h-all', () => this.h.onAll()); go('h-hero', () => this.h.onHero()); go('h-speed', () => this.h.onSpeed()); go('h-center', () => this.h.onCenter());
    go('h-up', () => { $('upgrades').classList.toggle('hidden'); $('h-up').classList.toggle('on'); });
    const mc = $('mini'); let drag = false; const mv = (e) => { const r = mc.getBoundingClientRect(), f = (e.clientX - r.left) / r.width; if (this.game) this.h.onMini(((f * mc.width - 6) / (mc.width - 12) - 0.5) * this.game.map.length); };
    mc.onpointerdown = (e) => { drag = true; mc.setPointerCapture(e.pointerId); mv(e); }; mc.onpointermove = (e) => { if (drag) mv(e); }; mc.onpointerup = mc.onpointercancel = () => { drag = false; };
    const q = $('o-quality'), s = $('o-sound'), v = $('o-vol'), f = $('o-fps');
    q.value = this.set.quality === 'auto' ? 'mid' : this.set.quality; s.value = this.set.sound; v.value = this.set.vol; f.value = this.set.fps;
    const ch = () => { this.set = { quality: q.value, sound: +s.value, vol: +v.value, fps: +f.value }; this.save(); this.h.onSettings(this.set); };
    q.onchange = s.onchange = v.oninput = f.onchange = ch;
    addEventListener('keydown', (e) => {
      if (!this.game || e.repeat) return; const i = '123456789'.indexOf(e.key);
      if (i >= 0 && this.deck[i]) this.h.onRecruit(this.deck[i]); else if (e.key === 'q' || e.key === 'Q') this.h.onHero(); else if (e.key === 'Escape' || e.key === 'p') this.h.onPause();
    });
  }
  /** Barra de reclutamiento: 9 botones = el mazo del jugador. */
  buildBar() {
    const bar = $('bar'); bar.innerHTML = ''; this.btns = {}; this.deck = this.prog.d.loadout.slice();
    for (let i = 0; i < SLOTS; i++) {
      const id = this.deck[i];
      if (!id) { bar.appendChild(el('div', 'rbtn empty', '<div class="ic">＋</div>')); continue; }
      const d = UNITS[id], b = el('button', 'rbtn ' + rarity(d));
      b.innerHTML = `<span class="k">${i + 1}</span><span class="q" style="display:none"></span><div class="ic" style="background:${d.color}">${d.name[0]}<em>${this.prog.ulv(id)}</em></div><span class="nm">${d.name}</span><span class="cs">${d.cost}</span><span class="tp">${ARM[d.armor]}</span><span class="pg"></span>`;
      let tm = 0;
      b.onpointerdown = (e) => { this.longFlag = false; clearTimeout(tm); tm = setTimeout(() => { this.longFlag = true; this.info(id); }, e.pointerType === 'mouse' ? 99999 : 380); };
      const end = () => { clearTimeout(tm); this.info(null); };
      b.onpointerup = end; b.onpointerleave = end; b.onpointercancel = end;
      b.onmouseenter = () => this.info(id); b.onmouseleave = () => this.info(null);
      b.onclick = () => { if (this.longFlag) { this.longFlag = false; return; } this.h.onRecruit(id); };
      bar.appendChild(b); this.btns[id] = { b, q: b.querySelector('.q'), cs: b.querySelector('.cs') };
    }
  }
  /** Ficha de una tropa: estadísticas, a qué armaduras daña más, quién la vence y a quién vence. */
  info(id) {
    const box = $('info'); if (!id) { box.classList.add('hidden'); return; }
    const d = UNITS[id], c = counters(id), M = DAMAGE_MULT[d.dtype];
    const good = Object.keys(M).filter(k => M[k] >= 1.2).map(k => k + 's'), bad = Object.keys(M).filter(k => M[k] <= 0.8).map(k => k + 's');
    const nm = (l) => l.map(u => u.name).join(', ') || '—';
    box.innerHTML = `<b class="t">${d.name} <small>${d.role}</small></b><div class="st"><span>Vida ${d.hp}</span><span>Daño ${d.dmg}</span><span>Def ${d.def}</span><span>Alcance ${d.range}</span><span>Armadura ${d.armor}</span><span>Ingresos +${d.inc}/s</span></div>`
      + (d.heal ? `<div class="g">Cura ${d.heal} de vida al aliado más herido.</div>` : `<div>Daño ${DT[d.dtype]}: <span class="g">fuerte contra ${good.join(', ') || '—'}</span>${bad.length ? ', <span class="r">débil contra ' + bad.join(', ') + '</span>' : ''}</div><div><span class="r">La vencen:</span> ${nm(c.beatenBy)}</div><div><span class="g">Vence a:</span> ${nm(c.beats)}</div>`);
    box.classList.remove('hidden');
  }
  /** Minimapa: muestra tu ejército y solo los enemigos que tus tropas o tu base ven de cerca (no regala dónde salen). Arrastrar mueve la cámara. */
  drawMini(camX, halfW) {
    const g = this.game, cv = $('mini'); if (!g || !cv) return; const now = performance.now(); if (now - this.miniT < 110) return; this.miniT = now;
    const ctx = cv.getContext('2d'), W = cv.width, H = cv.height, L = g.map.length, X = (x) => 6 + (x + L / 2) / L * (W - 12);
    const c0 = ARMIES[g.army].css, c1 = ARMIES[1 - g.army].css;
    ctx.clearRect(0, 0, W, H); ctx.fillStyle = '#2b3a22'; ctx.fillRect(4, H / 2 - 3, W - 8, 6);
        for (const [b, col] of [[g.bases[0], c0], [g.bases[1], c1]]) { ctx.fillStyle = col; ctx.fillRect(X(b.x) - 4, H / 2 - 10, 8, 20); ctx.fillStyle = '#f0c850'; ctx.fillRect(X(b.x) - 4, H / 2 - 10, 8, 4); }   // bastón con corona
    for (const u of g.alive[0]) { ctx.fillStyle = c0; ctx.fillRect(X(u.x) - 1.5, H / 2 - 1.5 + (u.z / g.map.zHalf) * 4, 3, 3); }
    for (const u of g.alive[1]) { let seen = false; for (const f of fr) if (Math.abs(f.x - u.x) < 24) { seen = true; break; } if (!seen) continue; ctx.fillStyle = c1; ctx.fillRect(X(u.x) - 1.5, H / 2 - 1.5 + (u.z / g.map.zHalf) * 4, 3, 3); }
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.strokeRect(X(camX - halfW), 3, Math.max(8, X(camX + halfW) - X(camX - halfW)), H - 6);
  }
  toast(txt) { const t = $('toast'); t.textContent = txt; t.classList.add('on'); clearTimeout(this.toastT); this.toastT = setTimeout(() => t.classList.remove('on'), 1300); }
  denied(reason) { if (REASON[reason]) this.toast(REASON[reason]); }

  attach(game) {
    this.game = game; this.acc = 99; this.buildBar(); $('upgrades').classList.add('hidden'); $('h-up').classList.remove('on');
    $('h-n0').textContent = ARMIES[game.army].name.toUpperCase(); $('h-n1').textContent = ARMIES[1 - game.army].name.toUpperCase();
    document.documentElement.style.setProperty('--c0', ARMIES[game.army].css);
    $('h-b0').style.background = ARMIES[game.army].css; $('h-b1').style.background = ARMIES[1 - game.army].css;
    $('h-speed').textContent = 'x1'; this.tick(0);
  }
  /** Se llama cada fotograma; refresca el DOM como máximo ~8 veces por segundo. */
  tick(dt) {
    const g = this.game; if (!g) return; this.acc += dt; if (this.acc < 0.12) return; this.acc = 0;
    const e = g.eco[0];
    $('h-gold').textContent = Math.floor(e.gold); $('h-inc').textContent = '+' + e.income.toFixed(0) + '/s';
    $('h-pop').textContent = e.popUsed + '/' + e.popCap;
    const live = g.liveCount(0), full = live + g.queued(0) >= ARMY_CAP; $('h-army').textContent = live + '/' + ARMY_CAP; $('h-army').style.color = full ? '#ff9a6a' : '';
    $('h-b0').style.width = (100 * g.bases[0].hp / g.bases[0].maxHp) + '%'; $('h-b1').style.width = (100 * g.bases[1].hp / g.bases[1].maxHp) + '%';
    for (const k of [0, 1]) {   // escudo del Bastón: azul y vaciándose si está activo; si no, barra de recarga
      const b = g.bases[k], s = b.shield, el = $('h-t' + k), act = s.t > 0;
      el.style.width = (act ? 100 * s.hp / Math.max(1, b.maxHp * STAFF.shield(b.lv)) : 100 * (1 - Math.max(0, s.cd) / STAFF.cd(b.lv))) + '%'; el.parentNode?.classList?.toggle('on', act);
      $('h-n' + k).textContent = (k === 0 ? 'TU BASTÓN' : 'BASTÓN ENEMIGO') + ' · Nv ' + b.lv;
    }
    const hb = $('h-hero'), hid = g.hero[0];
    if (!hid) hb.classList.add('hidden'); else {
      const H = HEROES[hid], cd = g.heroCd[0]; hb.classList.remove('hidden'); hb.classList.toggle('rdy', cd <= 0); hb.classList.toggle('cd', cd > 0);
      hb.querySelector('.hi').textContent = H.name[0]; hb.querySelector('.hi').style.background = H.color; hb.querySelector('.hn').textContent = H.skill;
      hb.querySelector('.hc').textContent = cd <= 0 ? 'LISTA' : Math.ceil(cd) + ' s'; hb.style.setProperty('--p', 1 - cd / H.cd);
    }
    $('h-wave').textContent = (g.abyss ? 'PISO ' + g.floor + ' · ' : '') + 'OLEADA ' + g.wave; $('h-time').textContent = fmtTime(g.time);
    for (const id of this.deck) {
      const w = this.btns[id], tr = g.train[0][id], why = g.canRecruit(0, id), lock = !g.unlocked.includes(id);
      w.b.classList.toggle('no', !!why); w.b.classList.toggle('lock', lock); w.cs.textContent = lock ? '🔒' : UNITS[id].cost;
      w.q.style.display = tr.queue ? '' : 'none'; w.q.textContent = tr.queue;
      w.b.style.setProperty('--p', tr.queue ? Math.min(1, tr.t / UNITS[id].recruit) : 0);
    }
    for (const k of Object.keys(UPGRADES)) {
      const w = this.ups[k], lv = e.level[k], u = UPGRADES[k], max = lv >= u.max;
      w.pips.textContent = '■'.repeat(lv) + '□'.repeat(u.max - lv); w.c.textContent = max ? 'MAX' : u.costs[lv];
      w.b.classList.toggle('no', max || e.gold < u.costs[lv]);
    }
  }
  /** Modo clasificatoria: no hay reinicio y "salir" cuenta como rendirse. */
  setRanked(on) { this.ranked = on; $('p-restart').classList.toggle('hidden', on); $('p-menu').textContent = on ? 'RENDIRSE (cuenta como derrota)' : 'SALIR AL MENÚ'; }
  end(g, rep = {}) {
    const win = g.over.winner === 0, t = $('e-title');
    t.textContent = win ? 'VICTORIA' : 'DERROTA'; t.className = win ? '' : 'lose';
    $('e-sub').textContent = win ? 'La base enemiga ha caído' : 'Tu base ha sido destruida';
    const s = g.stats[0]; $('e-stats').innerHTML = `<div><b>${fmtTime(g.time)}</b>Duración</div><div><b>${s.kills}</b>Bajas</div><div><b>${s.lost}</b>Pérdidas</div><div><b>${s.spawned}</b>Reclutados</div><div><b>${g.wave}</b>Oleada</div>`;
    const L = [];
    if (rep.mode === 'ranked') {
      L.push(`Puntos: <b style="color:${win ? '#8fe08f' : '#ff9a8a'}">${rep.delta >= 0 ? '+' : ''}${rep.delta}</b> · Rango: <b style="color:${rep.rank.col}">${rep.rank.icon} ${rep.rank.label}</b>`);
      if (rep.up) L.push('<b>¡SUBES A ' + rep.up.toUpperCase() + '!</b>');
    }
    if (rep.gold) L.push('Oro: <b>+' + rep.gold + ' 🪙</b>'); if (rep.gems) L.push('Diamantes: <b>+' + rep.gems + ' 💎</b>');
    if (rep.mode === 'training') L.push('Entrenamiento: no cambia tu rango.');
    $('e-reward').innerHTML = L.join('<br>'); $('e-again').textContent = rep.mode === 'ranked' ? 'OTRA CLASIFICATORIA' : 'OTRA BATALLA';
    this.show('end'); this.hud(false);
  }
}
