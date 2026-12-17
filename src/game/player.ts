import { emptyInput, type Input } from '../core/input.ts';
import { rgb } from '../gfx/art.ts';
import type { RGB } from '../gfx/renderer.ts';
import { CHARS, DIE, type CharDef, type CharId } from './data.ts';
import { CHIPS, WEAPONS, makeWeapon, type AffixId, type Chip, type ChipId, type Color, type CurseId, type Tag, type Weapon } from './items.ts';
import type { Run } from './run.ts';

/** Beginn des perfekten Nachladefensters als Anteil der Nachladezeit */
export const RELOAD_AT = 0.5;
/** So oft würfelt der Joker mit einer Waffe ohne Magazin neu (Sekunden) */
export const BLADE_ROLL = 10;
/** Nova: ab dieser Hitze entlädt ein Dash die Explosion bzw. setzen Treffer in Brand */
export const HEAT_VENT = 50, HEAT_BURN = 60;
/** Phantom: Abstand zwischen zwei Echos (Sekunden) */
export const ECHO_CD = 3;
export interface Drone { x: number; y: number; cd: number; kick: number }
export interface Slot { w: Weapon; ammo: number; skillCd: number }

export class Player {
  id: number; cid: CharId; char: CharDef; c: RGB; run: Run;
  input: Input = emptyInput(); padIndex = -1;
  x = 0; y = 0; vx = 0; vy = 0; r = 6; aim = 0; face = 1; walk = 0;
  hp: number; maxHp: number; dead = false;
  slots: Slot[]; cur = 0; fireCd = 0; recoil = 0; combo = 0; comboT = 0; twinT = -1;
  reloadT = 0; reloadDur = 0; reloadTried = false; reloadBonus = 1; reloadStack = 0; sweet = 0; die = 2; dieT = 0; bladeT = 0;
  dashT = 0; dashA = 0; dashSpeed = 400; dashes = 1; dashCd = 0; sinceDash = 9; perfectUsed = true; slash = false; dashHits = new Set<object>();
  iframes = 0; parryT = 0; parryCd = 0; parryHit = 0; rateT = 0; focusT = 0;
  heat = 0; heatHold = 0; overheat = 0; drones: Drone[] = []; frenzy = 0; ambush = false; echoCd = 0;
  flow = 0; flowHold = 0; safeX = 0; safeY = 0;
  chips: Chip[] = []; stacks: Record<Color, number> = { rot: 0, violett: 0, cyan: 0 };
  scarf: { x: number; y: number }[] = [];

  constructor(id: number, cid: CharId, run: Run) {
    this.id = id; this.cid = cid; this.char = CHARS[cid]; this.c = rgb(this.char.hex); this.run = run;
    // Startwaffen sind bei jedem Lauf gleich stark: der Boost gleicht den Wurf exakt auf z = 0 aus.
    this.slots = this.char.start.map((cls, i) => {
      const uuid = `00000000-0000-4000-8000-00000000000${i}`, w = makeWeapon(uuid, 1, { cls, boost: -makeWeapon(uuid, 1, { cls }).z });
      return { w: { ...w, name: WEAPONS[cls].models[0] }, ammo: WEAPONS[cls].mag, skillCd: 0 };
    });
    this.maxHp = this.calcMaxHp(); this.hp = this.maxHp; this.dashes = this.maxDashes;
  }
  get slot() { return this.slots[this.cur]; }
  get flowLv() { return Math.min(5, Math.floor(this.flow / 20)); }
  private sums: Partial<Record<ChipId, number>> = {}; private sumsFor = 0;
  /** Summe eines Chip-Werts; wird nur neu berechnet, wenn ein Chip dazukommt */
  sum(id: ChipId): number {
    if (this.sumsFor !== this.chips.length) { this.sums = {}; for (const c of this.chips) this.sums[c.id] = (this.sums[c.id] ?? 0) + c.v; this.sumsFor = this.chips.length; }
    return this.sums[id] ?? 0;
  }
  aff(id: AffixId, w = this.slot.w) { let s = 0; for (const a of w.affixes) if (a.id === id) s += a.v; return s; }
  tags(t: Tag) { let n = this.char.tag === t ? 1 : 0; for (const c of this.chips) if (CHIPS[c.id].tag === t) n++; return n; }
  set3(t: Tag) { return this.tags(t) >= 3; }
  cursed(c: CurseId) { return this.slots.some((s) => s.w.curse === c); }
  calcMaxHp() {
    const b = this.char.hp + this.sum('hp') + this.stacks.rot * 8 + (this.run.cfg.runes.includes('hp') ? 25 : 0) + (this.set3('CORE') ? 20 : 0);
    return Math.round(b * 0.75 ** this.chips.filter((c) => c.id === 'glass').length);
  }
  get maxDashes() { return 1 + this.chips.filter((c) => c.id === 'dashCharge').length + (this.run.cfg.runes.includes('dash') ? 1 : 0) + (this.cid === 'phantom' ? 1 : 0); }
  get dashTime() { return (0.85 * (this.cursed('slowdash') ? 1.4 : 1) * (this.set3('DASH') ? 0.7 : 1)) / (1 + this.sum('dashCharge') / 100); }
  get speed() { return this.char.speed * (1 + this.stacks.cyan * 0.02) * (1 + this.flowLv * 0.03); }
  get parryWindow() { return 0.17 * this.char.parry * (1 + this.sum('parryWindow') / 100); }
  get rate() { return (1 + (this.sum('rate') + this.aff('rate') + (this.rateT > 0 ? this.sum('dashRate') : 0)) / 100) * (1 + this.flowLv * 0.04); }
  get critChance() { return 0.05 + (this.cid === 'vektor' ? 0.08 : 0) + (this.sum('critChance') + this.aff('crit')) / 100 + this.stacks.violett * 0.02; }
  get critMult() { return 1.6 + (this.sum('critDmg') + this.aff('critDmg')) / 100; }
  get creditMult() { return (1 + (this.sum('credits') + this.aff('credits')) / 100) * (this.cursed('tax') ? 0.6 : 1); }
  get wheelMult() { return (1 + this.sum('wheel') / 100) * (this.cid === 'joker' ? 1.15 : 1); }
  magSize(w = this.slot.w) { const m = WEAPONS[w.cls].mag; return m ? Math.round(m * (1 + (this.sum('mag') + this.aff('mag', w)) / 100)) : 0; }
  /** allgemeiner Schadensfaktor ohne Waffe */
  get might() {
    const hoard = Math.min(this.sum('hoard'), this.run.credits / 10);
    return (1 + (this.sum('dmg') + this.sum('glass') + hoard + (this.set3('CORE') ? 20 : 0)) / 100) * (1 + this.flowLv * 0.07) * (this.focusT > 0 ? 1.4 : 1);
  }
  weaponDmg(w = this.slot.w) {
    const st = Math.max(...w.colors.map((c) => this.stacks[c])), gun = w.cls !== 'katana';
    return w.dmg * 1.15 ** st * this.might * (w.perk === 'giant' ? 1.35 : w.perk === 'homing' ? 1.15 : 1) * (gun ? this.reloadBonus : 1) * (this.cid === 'joker' ? DIE[this.die] : 1)
      * (this.cid === 'vektor' ? 1 + this.reloadStack * 0.12 : 1) * (this.cid === 'ronin' && gun ? 0.8 : 1)
      * (this.cid === 'nova' ? 1 + this.heat / 200 : 1) * (this.cid === 'dirigent' ? 0.8 : 1);
  }
  /** Schaden von Chips und Parrys wächst mit dem Fortschritt mit */
  chipDmg(base: number) { return base * 1.15 ** (this.run.level - 1) * 1.15 ** Math.max(...Object.values(this.stacks)) * this.might; }
  addChip(c: Chip) {
    this.chips.push(c); const m = this.calcMaxHp(), d = m - this.maxHp; this.maxHp = m; this.hp = Math.max(1, Math.min(m, this.hp + Math.max(0, d))); this.dashes = this.maxDashes;
  }
  addStack(c: Color) { this.stacks[c]++; const m = this.calcMaxHp(); this.hp += m - this.maxHp; this.maxHp = m; }
  /** Ersetzt die aktive Waffe und gibt die alte zurück */
  equip(w: Weapon): Weapon { const old = this.slot.w; this.slots[this.cur] = { w, ammo: this.magSize(w), skillCd: 0 }; this.reloadT = 0; this.reloadBonus = 1; this.fireCd = 0.2; return old; }
  addFlow(v: number) { this.flow = Math.min(100, this.flow + v); this.flowHold = 2.5; }
}
