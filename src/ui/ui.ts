import { sfx } from '../core/audio.ts';
import { hooks } from '../core/input.ts';
import { spriteURL } from '../gfx/art.ts';
import { CHIPS, RARITIES, TAGS, WEAPONS, type Tag } from '../game/items.ts';
import { BLADE_ROLL, HEAT_VENT, type Player, type Slot } from '../game/player.ts';
import { ROOMS_PER_SECTOR, SECTOR_COUNT } from '../game/run.ts';
import type { World } from '../game/world.ts';
import { num, num2 } from './widgets.ts';

export interface Modal { el: HTMLElement; cancel?: () => void; close: () => void }
const root = document.getElementById('ui')!;
const stack: Modal[] = [];
export const modalOpen = () => stack.length > 0;

export function open(html: string, cls = 'modal', cancel?: () => void): Modal {
  const el = document.createElement('div'); el.className = 'screen ' + cls; el.innerHTML = html; root.append(el);
  const m: Modal = { el, cancel, close: () => { el.remove(); const i = stack.indexOf(m); if (i >= 0) stack.splice(i, 1); focusFirst(); } };
  stack.push(m); focusFirst(); return m;
}
export function closeAll() { while (stack.length) stack[stack.length - 1].close(); }
export const buttons = (el: HTMLElement) => [...el.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')].filter((b) => b.offsetParent);
export function focusFirst() { const m = stack.at(-1); if (!m) { (document.activeElement as HTMLElement)?.blur(); return; } if (!m.el.contains(document.activeElement)) (m.el.querySelector<HTMLElement>('[autofocus]:not(:disabled)') ?? buttons(m.el)[0])?.focus({ preventScroll: true }); }
export function on(m: Modal, sel: string, fn: (b: HTMLButtonElement, i: number) => void) {
  m.el.querySelectorAll<HTMLButtonElement>(sel).forEach((b, i) => { b.addEventListener('click', () => { sfx.confirm(); fn(b, i); }); b.addEventListener('mouseenter', () => { if (!b.disabled && document.activeElement !== b && !(document.activeElement instanceof HTMLInputElement)) { b.focus({ preventScroll: true }); sfx.ui(); } }); });
}
const DIR: Record<string, [number, number]> = { ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };
/** Tasten für Menüs; Gamepads liefern dieselben Codes */
export function menuKey(code: string): boolean {
  const m = stack.at(-1); if (!m) return false;
  const cur = document.activeElement as HTMLElement | null, list = buttons(m.el);
  if (code in DIR) {
    const [dx, dy] = DIR[code], c = cur && m.el.contains(cur) ? cur.getBoundingClientRect() : null; if (!c) { list[0]?.focus(); return true; }
    let best: HTMLElement | null = null, bd = 1e9;
    for (const b of list) { if (b === cur) continue; const r = b.getBoundingClientRect(), x = r.x + r.width / 2 - c.x - c.width / 2, y = r.y + r.height / 2 - c.y - c.height / 2, f = x * dx + y * dy, s = Math.abs(x * dy) + Math.abs(y * dx); if (f > 8 && f + s * 2.2 < bd) { bd = f + s * 2.2; best = b; } }
    if (best) { best.focus(); best.scrollIntoView({ block: 'nearest' }); sfx.ui(); } return true;
  }
  if (code === 'Enter' || code === 'Space' || code === 'KeyF') { if (cur instanceof HTMLButtonElement && m.el.contains(cur)) cur.click(); return true; }
  if (code === 'Escape') { m.cancel?.(); return true; }
  if (/^Digit[1-9]$/.test(code)) { m.el.querySelectorAll<HTMLButtonElement>('.pick > button')[+code[5] - 1]?.click(); return true; }
  return true;
}
export function initUi(onPause: () => void) { hooks.key = (c) => { if (menuKey(c)) return true; if (c === 'Escape' || c === 'KeyP') { onPause(); return true; } return false; }; }

// ---------------------------------------------------------------- HUD
const hud = document.createElement('div'); hud.id = 'hud'; hud.className = 'hidden';
hud.innerHTML = `<div id="pls"></div><div class="right"><div id="score" class="px"></div><div id="mult"></div><div id="cred"></div><div id="steps"></div><div id="where"></div></div><div id="boss" class="hidden"><span class="px" style="font-size:15px">CROUPIER</span><div class="bar"><i></i><u style="left:34%"></u><u style="left:67%"></u></div></div><div id="weapons"></div><div id="chips"></div><div id="prompt" class="hidden"></div><div id="banner"></div>`;
root.append(hud);
const $ = (id: string) => hud.querySelector<HTMLElement>('#' + id)!;
const E = { score: $('score'), mult: $('mult'), cred: $('cred'), steps: $('steps'), where: $('where'), boss: $('boss'), bossBar: $('boss').querySelector<HTMLElement>('.bar i')!, weapons: $('weapons'), chips: $('chips'), prompt: $('prompt'), banner: $('banner'), pls: $('pls') };
// Merkt sich pro Element den letzten Wert. Unveränderte Werte kosten so keinen DOM-Zugriff.
const seen = new Map<HTMLElement, Record<string, string>>();
function changed(el: HTMLElement, key: string, v: string) { let m = seen.get(el); if (!m) seen.set(el, (m = {})); if (m[key] === v) return false; m[key] = v; return true; }
const txt = (el: HTMLElement, v: string) => { if (changed(el, 'text', v)) el.textContent = v; };
const html = (el: HTMLElement, v: string) => { if (changed(el, 'html', v)) el.innerHTML = v; };
const show = (el: HTMLElement, v: boolean) => { if (changed(el, 'show', String(v))) el.classList.toggle('hidden', !v); };
/** Balken über transform: braucht weder Layout noch Neuzeichnen */
const fill = (el: HTMLElement, f: number) => { const v = `scaleX(${Math.max(0, Math.min(1, f)).toFixed(3)})`; if (changed(el, 'fill', v)) el.style.transform = v; };
export function showHud(v: boolean) { hud.classList.toggle('hidden', !v); }
export function banner(t: string, s: string, hex: string) { E.banner.style.setProperty('--c', hex); E.banner.innerHTML = `<h2>${t}</h2><p>${s}</p>`; }

interface PlUi { key: string; el: HTMLElement; hp: HTMLElement; lag: HTMLElement; hpText: HTMLElement; flows: HTMLElement[]; flowText: HTMLElement }
const pls: PlUi[] = [];
function buildPlayer(p: Player, key: string): PlUi {
  const el = document.createElement('div'); el.className = 'pl'; el.style.setProperty('--c', p.char.hex);
  el.innerHTML = `<div class="face"><img src="${spriteURL(p.cid + '_0')}" alt=""></div><div><div class="bar"><i class="lag"></i><i class="v"></i><b></b></div><div class="flow">${'<i><u></u></i>'.repeat(5)}<span class="px"></span></div></div>`;
  const q = (s: string) => el.querySelector<HTMLElement>(s)!;
  return { key, el, hp: q('.v'), lag: q('.lag'), hpText: q('b'), flows: [...el.querySelectorAll<HTMLElement>('.flow u')], flowText: q('.flow span') };
}
interface WpUi { key: string; el: HTMLElement; ammo: HTMLElement; cd: HTMLElement }
const wps: WpUi[] = [];
function buildWeapon(s: Slot, key: string): WpUi {
  const el = document.createElement('div'); el.className = 'wp'; el.style.setProperty('--c', RARITIES[s.w.rarity].color);
  el.innerHTML = `<img src="${spriteURL('w_' + s.w.cls)}" alt=""><span class="ammo"></span><div class="nm"></div><div class="sk"><i></i></div>`; el.querySelector('.nm')!.textContent = `${s.w.name} · ${s.w.level}`;
  return { key, el, ammo: el.querySelector<HTMLElement>('.ammo')!, cd: el.querySelector<HTMLElement>('.sk i')! };
}
/** Tauscht ein HUD-Element nur aus, wenn sich sein Inhalt grundsätzlich ändert (z. B. neue Waffe) */
function slotUi<T extends { key: string; el: HTMLElement }>(list: T[], i: number, parent: HTMLElement, key: string, build: () => T): T {
  if (list[i]?.key !== key) { const n = build(); if (list[i]) list[i].el.replaceWith(n.el); else parent.append(n.el); list[i] = n; }
  return list[i];
}
let nextHud = 0;
export function drawHud(w: World, pad: boolean, now: number) {
  if (now < nextHud) return; nextHud = now + 33; // 30 Aktualisierungen pro Sekunde reichen für Text und Balken
  const run = w.run, p = w.players[0];
  while (pls.length > w.players.length) pls.pop()!.el.remove();
  w.players.forEach((x, i) => {
    const el = slotUi(pls, i, E.pls, x.cid + i, () => buildPlayer(x, x.cid + i)), f = x.hp / x.maxHp; fill(el.hp, f); fill(el.lag, f);
    txt(el.hpText, x.dead ? 'AUSGEFALLEN' : `${Math.ceil(x.hp)} / ${x.maxHp}`); el.flows.forEach((q, k) => fill(q, Math.round((x.flow - k * 20) * 5) / 100)); txt(el.flowText, x.flowLv ? 'FLOW ' + x.flowLv : '');
  });
  txt(E.score, num(run.score)); txt(E.mult, 'x ' + num2((1 + Math.max(...w.players.map((x) => x.flowLv)) * 0.5) * run.diff.score * run.runeMult)); txt(E.cred, num(Math.floor(run.credits)) + ' ¢');
  if (changed(E.steps, 'key', String(run.index))) E.steps.innerHTML = Array.from({ length: ROOMS_PER_SECTOR + 1 }, (_, i) => `<i class="${i <= run.index ? 'on' : ''} ${i === ROOMS_PER_SECTOR ? 'boss' : ''}"></i>`).join('');
  txt(E.where, `${w.sector.name} ${run.sector + 1}/${SECTOR_COUNT} · Level ${run.level} · ${run.diff.name}`);
  const b = w.boss; show(E.boss, !!b); if (b) fill(E.bossBar, b.hp / b.maxHp);
  const coop = w.players.length > 1, ps = coop ? w.players.map((x) => ({ x, s: x.slot, cur: true })) : p.slots.map((s, i) => ({ x: p, s, cur: i === p.cur }));
  ps.forEach(({ x, s, cur }, i) => {
    const d = WEAPONS[s.w.cls], key = `${s.w.uuid}|${s.w.level}|${s.w.boost}|${s.w.name}`, el = slotUi(wps, i, E.weapons, key, () => buildWeapon(s, key)), cd = s.skillCd / d.skillCd;
    if (changed(el.el, 'cur', String(cur))) el.el.classList.toggle('cur', cur); txt(el.ammo, d.mag ? (cur && x.reloadT > 0 ? '…' : String(s.ammo)) : '∞');
    if (changed(el.cd, 'cd', String(cd > 0))) el.cd.classList.toggle('cd', cd > 0); fill(el.cd, 1 - cd);
  });
  html(E.chips, (Object.keys(TAGS) as Tag[]).map((t) => [t, Math.max(...w.players.map((x) => (x.chips.some((c) => CHIPS[c.id].tag === t) || x.char.tag === t ? x.tags(t) : 0)))] as const).filter(([, n]) => n > 0).map(([t, n]) => `<span class="${n >= 3 ? 'set' : ''}" style="--c:${TAGS[t].hex}">${t} ${n}</span>`).join('')
    + w.players.map((x) => (x.cid === 'joker' ? `<span style="--c:#ffc531">WÜRFEL ${x.die + 1}${WEAPONS[x.slot.w.cls].mag ? '' : ` · ${Math.ceil(BLADE_ROLL - x.bladeT)} s`}</span>` : x.cid === 'nova' && (x.heat >= 1 || x.overheat > 0) ? `<span class="${x.heat >= HEAT_VENT ? 'set' : ''}" style="--c:#ff7426">${x.overheat > 0 ? 'ÜBERHITZT' : `HITZE ${Math.floor(x.heat / 5) * 5} %`}</span>` : x.cid === 'dirigent' && x.frenzy > 0 ? `<span class="set" style="--c:#8f7bff">DROHNEN IM TAKT ${Math.ceil(x.frenzy)} s</span>` : x.cid === 'phantom' ? `<span class="${x.echoCd > 0 ? '' : 'set'}" style="--c:#35ffb0">${x.echoCd > 0 ? `ECHO ${Math.ceil(x.echoCd)} s` : 'ECHO BEREIT'}</span>` : x.cid === 'vektor' && x.reloadStack ? `<span style="--c:#22e6ff">PRÄZISION x${x.reloadStack}</span>` : '')).join(''));
  const n = w.near; show(E.prompt, !!n); if (n) html(E.prompt, `<kbd>${pad || (w.nearP?.padIndex ?? -1) >= 0 ? 'X' : 'F'}</kbd>${n.kind === 'door' ? 'Weiter' : n.kind === 'crate' ? 'Öffnen' : n.kind.startsWith('m_') ? 'Benutzen' : 'Wählen'}`);
}

// ---------------------------------------------------------------- FPS-Anzeige
const fps = document.createElement('div'); fps.id = 'fps'; fps.className = 'hidden'; root.append(fps);
const meter = { n: 0, t: 0, work: 0, worst: 0 };
/** gap = Abstand zum letzten Bild, work = reine Rechenzeit pro Bild (beides ms) */
export function drawFps(on: boolean, gap: number, work: number) {
  show(fps, on); if (!on) return; meter.n++; meter.t += gap; meter.work += work; meter.worst = Math.max(meter.worst, gap); if (meter.t < 500) return;
  fps.textContent = `${Math.round((meter.n * 1000) / meter.t)} FPS · ${num2(meter.work / meter.n)} ms CPU · längstes Bild ${num2(meter.worst)} ms`; meter.n = meter.t = meter.work = meter.worst = 0;
}
