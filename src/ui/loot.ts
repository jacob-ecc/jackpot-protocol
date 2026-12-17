// Alles, was Items, Geld oder Glück betrifft: Kisten, Chips, Protokolle, Markt und Räder.
import { sfx } from '../core/audio.ts';
import { Rng } from '../core/rng.ts';
import { spriteURL } from '../gfx/art.ts';
import { CHIPS, COLORS, COLOR_KEYS, RARITIES, Z_MAX, bestOf, makeChip, makeWeapon, priceOf, tail, type Color, type Item, type Weapon } from '../game/items.ts';
import type { Player } from '../game/player.ts';
import type { Run } from '../game/run.ts';
import type { Prop } from '../game/world.ts';
import { open, on, focusFirst, type Modal } from './ui.ts';
import { Wheel, chipBody, colorOf, dps, iconOf, num, weaponBody } from './widgets.ts';

const scaleCost = (run: Run, c: number) => Math.round(c * 1.13 ** (run.level - 1));
const pay = (run: Run, c: number) => { if (Math.floor(run.credits) < c) { sfx.deny(); return false; } run.credits -= c; return true; };
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const sellPrice = (w: Weapon, run: Run) => Math.round(priceOf(w, run.level) * 0.35);

// ---------------------------------------------------------------- Kiste
const STOP = 44;
async function spinCase(item: Item, level: number, title: string, rolls: number): Promise<Modal> {
  // Nur Deko: die übrigen Karten. Gewonnen wird immer das vorher gezogene Item.
  const r = new Rng(String(Math.random())), filler = () => (item.kind === 'chip' || r.chance(0.2) ? bestOf(2, () => makeChip(r.uuid())) : bestOf(4, () => makeWeapon(r.uuid(), level)));
  const list = Array.from({ length: 52 }, (_, i) => (i === STOP ? item : filler())), odds = (z: number) => `${((1 - (1 - tail(z)) ** rolls) * 100).toLocaleString('de-DE', { maximumSignificantDigits: 2 })} %`;
  const m = open(`<h2>${title}</h2><div class="case"><b></b><div class="strip">${list.map((x) => `<div class="slot" style="--c:${colorOf(x)}"><img src="${iconOf(x)}" alt=""><span>${RARITIES[x.rarity].name}</span></div>`).join('')}</div></div>
    <div class="odds">${RARITIES.slice(2).map((q) => `<span style="color:${q.color}">${q.name} ${odds(q.min)}</span>`).join('')}</div><button class="btn" autofocus>ÜBERSPRINGEN</button>`, 'modal solid');
  const strip = m.el.querySelector<HTMLElement>('.strip')!, W = 158, end = -(STOP * W + 75 + (Math.random() - 0.5) * 110), t0 = performance.now(), dur = 5200; let skip = false, last = 0; on(m, 'button', () => (skip = true));
  await new Promise<void>((res) => { const f = (now: number) => { const k = skip ? 1 : Math.min(1, (now - t0) / dur), e = 1 - (1 - k) ** 4, x = end * e; strip.style.transform = `translateX(${x}px)`; const n = Math.floor(-x / W); if (n !== last) { last = n; sfx.tick(k); } if (k >= 1) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
  await wait(skip ? 60 : 420); return m;
}
export async function openCrate(run: Run, p: Player, item: Item, title: string, rolls: number) {
  const s = await spinCase(item, run.level, title, rolls); s.close(); sfx.reveal(item.rarity); run.note(item); await takeItem(run, p, item);
}
/** Zeigt ein gezogenes Item. Chips wirken sofort, Waffen kann man ausrüsten oder verkaufen. */
export async function takeItem(run: Run, p: Player, item: Item) {
  const c = colorOf(item), cls = `card reveal ${item.rarity >= 4 ? 'leg' : ''}`;
  if (item.kind === 'chip') {
    p.addChip(item);
    await new Promise<void>((res) => { const done = () => { m.close(); res(); }, m = open(`<h2 style="color:${c}">${RARITIES[item.rarity].name}</h2><div class="${cls}" style="--c:${c}">${chipBody(item, ownedOf(p, item.id) - 1)}</div><button class="btn go" autofocus>EINBAUEN</button>`, 'modal', done); on(m, 'button', done); }); return;
  }
  const price = sellPrice(item, run), better = dps(item) >= dps(p.slot.w); // schlechtere Waffe: Verkaufen ist vorausgewählt
  await new Promise<void>((res) => {
    const sell = () => { run.credits += price; sfx.coin(); m.close(); res(); };
    const m = open(`<h2 style="color:${c}">${RARITIES[item.rarity].name}</h2><div class="row"><div class="${cls}" style="--c:${c}">${weaponBody(item, p.slot.w)}</div>
      <div class="row pick">${p.slots.map((s, i) => `<button class="card" data-i="${i}" style="--c:${colorOf(s.w)}" ${i === p.cur && better ? 'autofocus' : ''}><span class="gold px" style="font-size:12px">ERSETZEN</span>${weaponBody(s.w)}</button>`).join('')}</div></div><button class="btn sell" ${better ? '' : 'autofocus'}>VERKAUFEN: ${num(price)} ¢</button>`);
    on(m, '.pick button', (b) => { p.cur = +b.dataset.i!; const old = p.equip(item); run.credits += sellPrice(old, run); sfx.coin(); m.close(); res(); }); on(m, '.sell', sell);
  });
}
export async function crateProp(run: Run, p: Player, q: Prop) {
  q.used = true; const rolls = q.rolls ?? 1, r = run.lootRng('crate'); await openCrate(run, p, run.weapon(r, rolls, { curse: q.curse, boost: q.curse ? 1.2 : 0 }), q.label, rolls);
  if (Math.random() * 100 < p.sum('double')) await openCrate(run, p, run.chip(run.lootRng('double')), 'DOPPELGÄNGER', 1);
}

// ---------------------------------------------------------------- Auswahl
export function chipProp(run: Run, p: Player, q: Prop): Promise<void> {
  const list = run.chipChoices(run.lootRng('chips'), q.rolls ?? 1); q.used = true;
  return new Promise((res) => { const m = open(`<h2>WÄHLE EINEN CHIP</h2><div class="row pick">${list.map((c) => `<button class="card" style="--c:${colorOf(c)}">${chipBody(c, ownedOf(p, c.id))}</button>`).join('')}</div>`); on(m, '.pick button', (_, i) => { p.addChip(list[i]); run.note(list[i]); sfx.reveal(list[i].rarity); m.close(); res(); }); });
}
const ownedOf = (p: Player, id: keyof typeof CHIPS) => p.tags(CHIPS[id].tag);
export function scrollProp(p: Player, q: Prop): Promise<void> {
  q.used = true;
  return new Promise((res) => { const m = open(`<h2>PROTOKOLL LADEN</h2><p>Jede Stufe verstärkt alle Waffen dieser Farbe, auch künftige.</p><div class="row pick">${COLOR_KEYS.map((c) => { const mine = p.slots.filter((s) => s.w.colors.includes(c)).map((s) => s.w.name); return `<button class="card" style="--c:${COLORS[c].hex}"><div class="r"><span>Stufe ${p.stacks[c]} → ${p.stacks[c] + 1}</span></div><h3>${COLORS[c].name}</h3><img src="${spriteURL('i_scroll', COLORS[c].hex)}" alt=""><div>${COLORS[c].desc}</div><span class="foot2" style="font-size:21px">${mine.length ? 'Verstärkt: ' + mine.join(', ') : '<span class="dim">Keine deiner Waffen</span>'}</span></button>`; }).join('')}</div>`); on(m, '.pick button', (_, i) => { p.addStack(COLOR_KEYS[i]); sfx.reveal(2); m.close(); res(); }); });
}

// ---------------------------------------------------------------- Markt
type Offer = { kind: 'item'; it: Item; cost: number; sold: boolean } | { kind: 'scroll'; c: Color; cost: number; sold: boolean } | { kind: 'heal'; cost: number; sold: boolean };
const shops = new WeakMap<Prop, { offers: Offer[]; reroll: number }>();
function stock(run: Run): Offer[] {
  const r = run.lootRng('shop'), item = (it: Item): Offer => ({ kind: 'item', it, cost: priceOf(it, run.level), sold: false });
  return [item(run.weapon(r, 1)), item(run.weapon(r, 2)), item(run.chip(r)), item(run.chip(r)), { kind: 'scroll', c: r.pick(COLOR_KEYS), cost: scaleCost(run, 75), sold: false }, { kind: 'heal', cost: scaleCost(run, 30), sold: false }];
}
export function shopProp(run: Run, p: Player, q: Prop): Promise<void> {
  const st = shops.get(q) ?? { offers: stock(run), reroll: scaleCost(run, 12) }; shops.set(q, st);
  return new Promise((res) => {
    const done = () => { m.close(); res(); }, m = open('', 'modal solid', done);
    const draw = () => {
      m.el.innerHTML = `<h2>MARKT</h2><span class="big gold">${num(Math.floor(run.credits))} ¢</span><div class="row pick six">${st.offers.map((o) => { const no = o.sold || Math.floor(run.credits) < o.cost || (o.kind === 'heal' && p.hp >= p.maxHp), foot = `<span class="foot2">${o.sold ? 'VERKAUFT' : num(o.cost) + ' ¢'}</span>`;
        return o.kind === 'item' ? `<button class="card" style="--c:${colorOf(o.it)}" ${no ? 'disabled' : ''}>${o.it.kind === 'weapon' ? weaponBody(o.it, p.slot.w) : chipBody(o.it, ownedOf(p, o.it.id))}${foot}</button>` : o.kind === 'scroll' ? `<button class="card" style="--c:${COLORS[o.c].hex}" ${no ? 'disabled' : ''}><h3>PROTOKOLL ${COLORS[o.c].name}</h3><img src="${spriteURL('i_scroll', COLORS[o.c].hex)}" alt=""><div>${COLORS[o.c].desc}</div>${foot}</button>` : `<button class="card" style="--c:#35ff8a" ${no ? 'disabled' : ''}><h3>REPARATUR</h3><img src="${spriteURL('i_heal', '#35ff8a')}" alt=""><div>Heilt 35 % deiner HP</div>${foot}</button>`; }).join('')}</div>
        <div class="row"><button class="btn re" ${Math.floor(run.credits) < st.reroll ? 'disabled' : ''}>NEUE WARE: ${num(st.reroll)} ¢</button><button class="btn go x">WEITER</button></div>`;
      on(m, '.pick button', async (_, i) => { const o = st.offers[i]; if (o.sold || !pay(run, o.cost)) return; o.sold = true; if (o.kind === 'item') { run.note(o.it); sfx.reveal(o.it.rarity); await takeItem(run, p, o.it); } else if (o.kind === 'scroll') { p.addStack(o.c); sfx.reveal(1); } else { p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.35); sfx.heal(); } draw(); });
      on(m, '.re', () => { if (pay(run, st.reroll)) { st.reroll = Math.round(st.reroll * 1.6); st.offers = stock(run); draw(); } }); on(m, '.x', done); focusFirst();
    }; draw();
  });
}
const TIERS = [{ name: 'STANDARD', rolls: 1, cost: 32, hex: '#9fb4c8' }, { name: 'PREMIUM', rolls: 3, cost: 80, hex: '#2fb8ff' }, { name: 'HIGH ROLLER', rolls: 7, cost: 170, hex: '#ffb020' }];
export function crateShop(run: Run, p: Player): Promise<void> {
  return new Promise((res) => {
    const done = () => { m.close(); res(); }, m = open('', 'modal solid', done);
    const draw = () => {
      m.el.innerHTML = `<h2>KISTEN</h2><span class="big gold">${num(Math.floor(run.credits))} ¢</span><div class="row pick">${TIERS.map((t) => { const c = scaleCost(run, t.cost), ch = (z: number) => `${((1 - (1 - tail(z)) ** t.rolls) * 100).toLocaleString('de-DE', { maximumSignificantDigits: 2 })} %`; return `<button class="card" style="--c:${t.hex}" ${Math.floor(run.credits) < c ? 'disabled' : ''}><h3>${t.name}</h3><img src="${spriteURL('crate')}" alt=""><div>${t.rolls === 1 ? 'Ein Wurf' : `Das beste von ${t.rolls}`}</div><ul>${RARITIES.slice(2, 5).map((q) => `<li style="color:${q.color}">${q.name} ${ch(q.min)}</li>`).join('')}</ul><span class="foot2">${num(c)} ¢</span></button>`; }).join('')}</div><button class="btn x">WEITER</button>`;
      on(m, '.pick button', async (_, i) => { const t = TIERS[i]; if (!pay(run, scaleCost(run, t.cost))) return; const r = run.lootRng('tier' + i), chip = r.chance(0.25); await openCrate(run, p, chip ? run.chip(r, t.rolls) : run.weapon(r, t.rolls), t.name, t.rolls); draw(); }); on(m, '.x', done); focusFirst();
    }; draw();
  });
}

// ---------------------------------------------------------------- Räder
const cap = (c: number, p: Player) => Math.min(0.92, c * p.wheelMult);
const BETS = [{ x: 1.5, p: 0.6 }, { x: 2, p: 0.45 }, { x: 3, p: 0.29 }, { x: 5, p: 0.17 }, { x: 10, p: 0.08 }], STAKES = [0.1, 0.25, 0.5, 1];
const MAX_SPINS = 3, spins = new WeakMap<Prop, number>();
export function moneyWheel(run: Run, p: Player, q: Prop): Promise<void> {
  return new Promise((res) => {
    let bet = 1, st = 1, busy = false; const wheel = new Wheel(), done = () => { if (!busy) { m.close(); res(); } }, m = open('', 'modal solid', done), stake = () => Math.floor(run.credits * STAKES[st]), left = () => MAX_SPINS - (spins.get(q) ?? 0); let msg = 'Triffst du den leuchtenden Bereich, gewinnst du.';
    const draw = (f = '.spin') => {
      const b = BETS[bet]; wheel.set(cap(b.p, p), '#ffc531'); m.el.innerHTML = `<h2>GELDRAD</h2><span class="big gold">${num(Math.floor(run.credits))} ¢</span><p>${left() ? `Noch ${left()} von ${MAX_SPINS} Drehungen` : 'Keine Drehungen mehr. Im nächsten Casino geht es weiter.'}</p><div class="w"></div><p>${msg}</p><div class="row">${BETS.map((q, i) => `<button class="btn b ${i === bet ? 'sel' : ''}" style="--c:#ffc531">x${String(q.x).replace('.', ',')}</button>`).join('')}</div><div class="row">${STAKES.map((q, i) => `<button class="btn s ${i === st ? 'sel' : ''}">${q === 1 ? 'ALLES' : q * 100 + ' %'}</button>`).join('')}</div><div class="row"><button class="btn go spin" ${stake() < 1 || !left() ? 'disabled' : ''}>${num(stake())} ¢ SETZEN</button><button class="btn x">WEITER</button></div>`;
      m.el.querySelector('.w')!.append(wheel.canvas); on(m, '.b', (_, i) => { if (!busy) { bet = i; draw(`.b:nth-child(${i + 1})`); } }); on(m, '.s', (_, i) => { if (!busy) { st = i; draw(`.s:nth-child(${i + 1})`); } }); on(m, '.x', done);
      on(m, '.spin', async () => { const s = stake(); if (busy || s < 1 || !left()) return; busy = true; spins.set(q, MAX_SPINS - left() + 1); run.credits -= s; const win = await wheel.spin(run.lootRng('money').next(), () => sfx.tick(0.4)); busy = false; if (win) { run.credits += s * BETS[bet].x; sfx.reveal(Math.min(4, 1 + bet)); msg = `<span class="up">GEWONNEN: ${num(s * BETS[bet].x)} ¢</span>`; } else { sfx.lose(); msg = `<span class="down">VERLOREN: ${num(s)} ¢</span>`; } await wait(650); if (m.el.isConnected) draw(); });
      (m.el.querySelector<HTMLElement>(f + ':not(:disabled)') ?? m.el.querySelector<HTMLElement>('.x'))?.focus();
    }; draw();
  });
}
const UPS = [{ name: '+1 LEVEL', p: 0.62, lv: 1, z: 0 }, { name: '+3 LEVEL', p: 0.34, lv: 3, z: 0 }, { name: '+1 GLÜCKSWERT', p: 0.24, lv: 0, z: 1 }];
export function upgradeWheel(run: Run, p: Player): Promise<void> {
  return new Promise((res) => {
    let slot = p.cur, u = 0, busy = false; const wheel = new Wheel(), done = () => { if (!busy) { m.close(); res(); } }, m = open('', 'modal solid', done); let msg = 'Gewinnst du, wird die Waffe stärker. Verlierst du, ist sie weg.';
    const next = () => { const w = p.slots[slot].w, q = UPS[u]; return { ...makeWeapon(w.uuid, w.level + q.lv, { cls: w.cls, boost: w.boost + q.z, curse: !!w.curse }), name: w.name }; };
    const draw = (f = '.spin') => {
      const w = p.slots[slot].w, c = scaleCost(run, 18), maxed = UPS[u].z > 0 && w.z >= Z_MAX; wheel.set(cap(UPS[u].p, p), '#35ff9a');
      m.el.innerHTML = `<h2>ALLES ODER NICHTS</h2><div class="row"><div class="row">${p.slots.map((s, i) => `<button class="card w0 ${i === slot ? 'sel' : ''}" style="--c:${colorOf(s.w)}">${weaponBody(s.w)}</button>`).join('')}</div><div style="display:grid;place-items:center"><div class="w"></div></div><div class="card" style="--c:${colorOf(next())}"><span class="up px" style="font-size:12px">BEI GEWINN</span>${weaponBody(next(), w)}</div></div><p>${msg}</p>
        <div class="row">${UPS.map((q, i) => `<button class="btn u ${i === u ? 'sel' : ''}" style="--c:#35ff9a">${q.name}</button>`).join('')}<button class="btn go spin" ${Math.floor(run.credits) < c || maxed ? 'disabled' : ''}>DREHEN: ${num(c)} ¢</button><button class="btn x">WEITER</button></div>`;
      m.el.querySelector('.w')!.append(wheel.canvas); on(m, '.w0', (_, i) => { if (!busy) { slot = i; draw('.spin'); } }); on(m, '.u', (_, i) => { if (!busy) { u = i; draw(`.u:nth-child(${i + 1})`); } }); on(m, '.x', done);
      on(m, '.spin', async () => {
        if (busy || !pay(run, c)) return; busy = true; const win = await wheel.spin(run.lootRng('upgrade').next(), () => sfx.tick(0.8)); busy = false; const s = p.slots[slot];
        if (win) { s.w = next(); run.note(s.w); sfx.reveal(Math.max(2, s.w.rarity)); msg = '<span class="up">AUFGEWERTET</span>'; } else { const scrap = '00000000-0000-4000-8000-000000000009'; s.w = { ...makeWeapon(scrap, Math.max(1, run.level - 2), { cls: 'pistol', boost: -1 - makeWeapon(scrap, 1, { cls: 'pistol' }).z }), name: 'Schrottpistole' }; sfx.lose(); msg = '<span class="down">ZERSTÖRT. Du bekommst eine Schrottpistole.</span>'; }
        s.ammo = p.magSize(s.w); s.skillCd = 0; p.reloadT = 0; await wait(700); if (m.el.isConnected) draw();
      });
      (m.el.querySelector<HTMLElement>(f + ':not(:disabled)') ?? m.el.querySelector<HTMLElement>('.x'))?.focus();
    }; draw();
  });
}
