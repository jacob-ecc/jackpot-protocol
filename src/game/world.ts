import { music, sfx } from '../core/audio.ts';
import { rumble } from '../core/input.ts';
import { S, rgb } from '../gfx/art.ts';
import type { RGB } from '../gfx/renderer.ts';
import { DIE, ENEMIES, HP_GROWTH, SECTORS, type EnemyDef, type EnemyType } from './data.ts';
import { Fx } from './fx.ts';
import { WEAPONS, type Weapon } from './items.ts';
import { BLADE_ROLL, ECHO_CD, HEAT_BURN, HEAT_VENT, RELOAD_AT, type Player } from './player.ts';
import { FLOOR, PIT, T, WALL, genRoom, type Room } from './rooms.ts';
import type { DoorChoice, Run } from './run.ts';

const PI = Math.PI, TAU = PI * 2, R = Math.random;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const angDiff = (a: number, b: number) => ((((a - b) % TAU) + TAU * 1.5) % TAU) - PI;
// Farbsprache: PINK = parierbar, ORANGE = nur ausweichen.
const PINK: RGB = [1, 0.16, 0.42], ORANGE: RGB = [1, 0.5, 0.08], WHITE: RGB = [1.3, 1.3, 1.4], CYAN: RGB = [0.2, 0.9, 1], GOLD: RGB = [1, 0.74, 0.16], GREEN: RGB = [0.2, 1, 0.5];
export const PATTERNS = ['SPIRALE', 'KARTENFÄCHER', 'LASERRAD', 'WÜRFELBOMBEN', 'DOPPELRING'];

export interface Enemy {
  type: EnemyType; def: EnemyDef; x: number; y: number; vx: number; vy: number; kx: number; ky: number;
  hp: number; maxHp: number; r: number; scale: number; elite: boolean;
  state: string; t: number; cd: number; aim: number; n: number; side: number; hitBy: Set<Player>;
  flash: number; burn: number; burnDps: number; burnT: number; stun: number; anim: number; dead: boolean;
  spin: number; pat: number; phase: number; detour: number;
  /** Sanitäter: wen er gerade heilt */
  link: Enemy | null;
}
/** Worauf Gegner zielen: ein Spieler oder das Echo des Phantoms */
type Prey = Pick<Player, 'x' | 'y' | 'vx' | 'vy' | 'dead'>;
export interface Echo extends Prey { p: Player; t: number; max: number; flip: boolean }
export type ShotKind = 'bullet' | 'rocket' | 'ricochet' | 'orb' | 'hole' | 'splinter' | 'reflect';
export interface Shot { kind: ShotKind; x: number; y: number; vx: number; vy: number; r: number; dmg: number; life: number; c: RGB; p: Player; w: Weapon | null; hits: Set<Enemy>; homing: number; bounce: number; size: number; t: number; dist: number }
export interface EShot { x: number; y: number; vx: number; vy: number; r: number; dmg: number; life: number; c: RGB; from: Enemy | null }
export interface Zone { x: number; y: number; r: number; t: number; dur: number; dmg: number }
export interface Laser { from: Enemy; a: number; va: number; len: number; w: number; warn: number; t: number; dmg: number }
export interface Pickup { kind: 'coin' | 'heart'; x: number; y: number; vx: number; vy: number; v: number; t: number }
export type PropKind = 'crate' | 'chip' | 'scroll' | 'door' | 'm_wheel' | 'm_crate' | 'm_upgrade' | 'm_shop';
export interface Prop { kind: PropKind; x: number; y: number; used: boolean; label: string; t: number; door?: DoorChoice; rolls?: number; curse?: boolean }
interface HitOpts { dir?: number; knock?: number; w?: Weapon | null; proc?: boolean; crit?: boolean; quiet?: boolean }

export class World {
  run: Run; players: Player[]; room!: Room; fx = new Fx(); demo: boolean;
  enemies: Enemy[] = []; shots: Shot[] = []; eshots: EShot[] = []; zones: Zone[] = []; lasers: Laser[] = []; pickups: Pickup[] = []; props: Prop[] = []; echoes: Echo[] = [];
  barrels: { x: number; y: number; hp: number; fuse: number }[] = [];
  spawns: { x: number; y: number; t: number; type: EnemyType; elite: boolean }[] = [];
  waves: { type: EnemyType; elite: boolean }[][] = [];
  state: 'fight' | 'clear' = 'fight';
  time = 0; roomTime = 0; roomHits = 0; hitstop = 0; private stopBudget = 0.09; slowT = 0; overT = 0; introT = 0;
  camX = 0; camY = 0; viewW = 640; viewH = 324;
  near: Prop | null = null; nearP: Player | null = null;
  private field = new Int16Array(0); private fieldT = 0;
  onInteract: (p: Prop, pl: Player) => void = () => {};
  onGameOver: () => void = () => {};
  onBanner: (title: string, sub: string, hex: string) => void = () => {};

  constructor(run: Run, players: Player[], demo = false) {
    this.run = run; this.players = players; this.demo = demo;
    this.loadRoom({ reward: 'chest', kind: 'fight' });
  }
  get sector() { return SECTORS[Math.min(2, this.run.sector)]; }
  get alive() { return this.players.every((p) => !p.dead) ? this.players : this.players.filter((p) => !p.dead); }
  get boss() { return this.enemies.find((e) => e.type === 'boss') ?? null; }

  // ============================================================ Raum
  loadRoom(d: DoorChoice) {
    this.room = genRoom(this.run.mapRng('room'), d.kind, this.sector);
    this.enemies = []; this.shots = []; this.eshots = []; this.zones = []; this.lasers = []; this.pickups = []; this.props = []; this.spawns = []; this.waves = []; this.echoes = [];
    this.fx = new Fx();
    this.barrels = this.room.barrels.map((b) => ({ ...b, hp: 10, fuse: -1 }));
    this.field = new Int16Array(this.room.w * this.room.h); this.fieldT = 0;
    this.roomTime = 0; this.roomHits = 0; this.slowT = 0; this.hitstop = 0; this.introT = 1.1; this.near = null;
    const sp = this.room.spawn;
    this.players.forEach((p, i) => {
      p.x = sp.x + (this.players.length > 1 ? (i ? 18 : -18) : 0); p.y = sp.y; p.vx = p.vy = 0; p.safeX = p.x; p.safeY = p.y;
      p.dashT = 0; p.reloadT = 0; p.parryT = 0; p.dashes = p.maxDashes; p.heat = 0; p.overheat = 0; p.frenzy = 0; p.ambush = false; p.echoCd = 0; p.drones = [];
      for (const s of p.slots) s.ammo = p.magSize(s.w);
      p.scarf = Array.from({ length: 10 }, () => ({ x: p.x, y: p.y - 14 }));
      p.flow = Math.max(p.flow * 0.6, this.run.cfg.runes.includes('flow') ? 25 : 0);
    });
    this.camX = sp.x - this.viewW / 2; this.camY = sp.y - this.viewH * 0.7;
    const c = this.room.center;
    this.state = 'fight';
    if (d.kind === 'fight' || d.kind === 'elite') this.planWaves(d.kind === 'elite');
    else if (d.kind === 'boss') this.waves = [[{ type: 'boss', elite: false }]];
    else {
      if (d.kind === 'shop') this.props.push(this.prop('m_shop', c.x - 60, c.y - 20, 'MARKT'), this.prop('m_crate', c.x + 60, c.y - 20, 'KISTEN KAUFEN'));
      else this.props.push(this.prop('m_wheel', c.x - 90, c.y - 20, 'GELDRAD'), this.prop('m_upgrade', c.x, c.y - 30, 'ALLES ODER NICHTS'), this.prop('m_crate', c.x + 90, c.y - 20, 'KISTEN KAUFEN'));
      this.state = 'clear'; this.openDoors();
    }
    if (!this.demo && this.run.sector === 0 && this.run.index === 0 && this.run.cfg.runes.includes('crate')) this.props.push({ ...this.prop('crate', sp.x + 50, sp.y - 10, 'ERBSTÜCK'), rolls: 1 });
  }
  private prop(kind: PropKind, x: number, y: number, label: string): Prop { return { kind, x, y, used: false, label, t: 0 }; }
  private planWaves(elite: boolean) {
    const r = this.run.mapRng('waves'), lvl = this.run.index + this.run.sector * 2;
    const total = (8.5 + this.run.index * 2.1 + this.run.sector * 5.5) * this.run.diff.count * (1 + 0.45 * (this.players.length - 1));
    const pool = (Object.keys(ENEMIES) as EnemyType[]).filter((e) => ENEMIES[e].from <= lvl), n = lvl < 1 ? 2 : lvl < 7 ? 3 : 4;
    for (let w = 0; w < n; w++) {
      const wave: { type: EnemyType; elite: boolean }[] = []; let b = total * (0.7 + 0.3 * w);
      while (b > 0.5) {
        const type = r.pick(pool);
        if (ENEMIES[type].cost > b + 0.6 || wave.filter((e) => e.type === type).length > (type === 'mender' ? 0 : type === 'mortar' ? 2 : 6)) { b -= 0.4; continue; }
        wave.push({ type, elite: false }); b -= ENEMIES[type].cost;
      }
      if (elite && wave.length) wave[0] = { type: r.pick(pool.filter((p) => ENEMIES[p].cost > 1.2 && p !== 'mender')), elite: true };
      this.waves.push(wave);
    }
  }
  private nextWave() {
    const w = this.waves.shift(); if (!w) return;
    const r = this.run.mapRng('spawn' + this.waves.length);
    for (const e of w) {
      let x = this.room.center.x, y = this.room.center.y - 40;
      if (e.type !== 'boss') for (let k = 0; k < 60; k++) {
        const tx = r.int(3, this.room.w - 4), ty = r.int(4, this.room.h - 4);
        if (this.tile(tx, ty) !== FLOOR || this.tile(tx, ty - 1) !== FLOOR) continue;
        x = tx * T + 8; y = ty * T + 10;
        if (this.alive.every((p) => Math.hypot(p.x - x, p.y - y) > 105)) break;
      }
      this.spawns.push({ x, y, t: e.type === 'boss' ? 1.6 : 0.75 + r.next() * 0.5, type: e.type, elite: e.elite });
    }
    sfx.spawn();
  }
  spawn(type: EnemyType, x: number, y: number, elite = false): Enemy {
    const def = ENEMIES[type], s = elite ? 1.3 : 1;
    const hp = def.hp * HP_GROWTH ** (this.run.level - 1) * (elite ? 2.6 : 1) * (type === 'boss' ? (1 + (this.players.length - 1) * 0.7) * [1, 1.6, 2.4][Math.min(2, this.run.sector)] : 1);
    const e: Enemy = {
      type, def, x, y, vx: 0, vy: 0, kx: 0, ky: 0, hp, maxHp: hp, r: def.r * s, scale: s, elite,
      state: 'move', t: 0, cd: 0.5 + R() * 1.3, aim: 0, n: 0, side: R() < 0.5 ? -1 : 1, hitBy: new Set(),
      flash: 0, burn: 0, burnDps: 0, burnT: 0, stun: 0, anim: R() * 4, dead: false, spin: 0, pat: -1, phase: 0, detour: 0, link: null,
    };
    this.enemies.push(e);
    const c = rgb(def.hex); this.fx.light(x, y, 110, c, 2.2, 0.3); this.fx.sparks(x, y - 8, 14, c, 130);
    if (type === 'boss') { this.fx.wave(x, y, 16, 420, 2.5); this.fx.shake = 9; sfx.boom(); this.onBanner('CROUPIER', 'Das Haus gewinnt immer', '#ffb020'); }
    return e;
  }
  private clearRoom() {
    this.state = 'clear'; this.run.rooms++;
    for (const b of this.eshots) this.fx.sparks(b.x, b.y, 2, b.c, 60);
    this.eshots = []; this.zones = []; this.lasers = [];
    const boss = this.room.kind === 'boss', par = boss ? 110 : 60;
    const tempo = Math.max(0, Math.round((par - this.roomTime) * 14)), clean = this.roomHits === 0 ? (boss ? 3000 : 400) : 0;
    this.score((boss ? 2500 : 300) + tempo + clean); if (boss) this.run.bosses++;
    sfx.clear(); this.slowT = 0.5; this.fx.pulse(0.1, 0.14, 0.18);
    this.onBanner(boss ? 'SEKTOR GEKNACKT' : 'RAUM GESÄUBERT', [tempo ? 'Tempobonus' : '', clean ? 'Kein Treffer' : ''].filter(Boolean).join(' + '), this.sector.ah);
    for (const p of this.players) if (p.dead) { p.dead = false; p.hp = Math.round(p.maxHp * 0.4); p.iframes = 1.5; p.x = this.alive[0].x; p.y = this.alive[0].y; }
    const c = this.room.center;
    const add = (kind: PropKind, dx: number, label: string, o: Partial<Prop> = {}) => {
      this.props.push({ ...this.prop(kind, c.x + dx, c.y + 8, label), ...o });
      this.fx.light(c.x + dx, c.y, 140, GOLD, 2.4, 0.5); this.fx.sparks(c.x + dx, c.y, 24, GOLD, 170);
    };
    const rw = this.run.reward;
    if (boss) { add('crate', 0, 'BOSSKISTE', { rolls: 5 }); add('scroll', -54, 'PROTOKOLL'); add('chip', 54, 'CHIP', { rolls: 2 }); this.heal(0.5); }
    else if (rw === 'chest') add('crate', 0, 'WAFFENKISTE', { rolls: 2 });
    else if (rw === 'elite') { add('crate', -34, 'ELITEKISTE', { rolls: 4 }); add('chip', 34, 'CHIP', { rolls: 2 }); }
    else if (rw === 'corrupt') add('crate', 0, 'KORRUPTE KISTE', { rolls: 2, curse: true });
    else if (rw === 'chip') add('chip', 0, 'CHIP');
    else if (rw === 'scroll') add('scroll', 0, 'PROTOKOLL');
    else if (rw === 'credit') this.coins(c.x, c.y, Math.round(55 * 1.13 ** (this.run.level - 1)), 22);
    else if (rw === 'heal') this.heal(0.4);
    this.openDoors();
  }
  private heal(f: number) {
    for (const p of this.alive) { const v = Math.round(p.maxHp * f); p.hp = Math.min(p.maxHp, p.hp + v); this.fx.text(p.x, p.y - 26, '+' + v, GREEN, 1, 1); }
    sfx.heal();
  }
  private openDoors() {
    const ds = this.run.doors(), pos = ds.length === 1 ? [this.room.doors[1]] : this.room.doors;
    ds.forEach((d, i) => this.props.push({ kind: 'door', x: pos[i].x, y: pos[i].y, used: false, label: '', t: 0, door: d }));
    if (this.roomTime > 0) sfx.door();
  }
  /**
   * Kurze Trefferpause für mehr Wucht. Normale Treffer teilen sich ein kleines Budget (dauerhaft höchstens ca. 8 % der Zeit),
   * sonst friert eine Schnellfeuerwaffe mit viel Crit das Spiel praktisch ein. big = seltene Momente wie Parry oder eigener Schaden.
   */
  private freeze(t: number, big = false) {
    if (!big) { t = Math.min(t, this.stopBudget); if (t < 0.008) return; }
    this.hitstop = Math.max(this.hitstop, t);
  }
  score(v: number) {
    const f = Math.max(...this.players.map((p) => p.flowLv));
    this.run.score += Math.round(v * (1 + 0.35 * (this.run.level - 1)) * (1 + f * 0.5) * this.run.diff.score * this.run.runeMult);
  }

  // ============================================================ Geometrie
  tile(tx: number, ty: number) { return tx < 0 || ty < 0 || tx >= this.room.w || ty >= this.room.h ? WALL : this.room.grid[ty * this.room.w + tx]; }
  at(x: number, y: number) { return this.tile(Math.floor(x / T), Math.floor(y / T)); }
  private blocked(x: number, y: number, r: number, air: boolean) {
    const h = r * 0.6;
    for (let i = 0; i < 4; i++) { const t = this.at(x + (i & 1 ? r : -r), y + (i & 2 ? h : -h)); if (t === WALL || (t === PIT && !air)) return true; }
    return false;
  }
  /** Bewegt mit Wandkontakt, liefert true bei Kollision */
  move(e: { x: number; y: number }, dx: number, dy: number, r: number, air = false): boolean {
    let hit = false; const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 5)); dx /= n; dy /= n;
    for (let i = 0; i < n; i++) {
      if (!this.blocked(e.x + dx, e.y, r, air)) e.x += dx; else hit = true;
      if (!this.blocked(e.x, e.y + dy, r, air)) e.y += dy; else hit = true;
    }
    return hit;
  }
  private lineHits(x: number, y: number, x2: number, y2: number, kind: number) {
    const n = Math.ceil(Math.hypot(x2 - x, y2 - y) / 7);
    for (let i = 1; i < n; i++) if (this.at(x + ((x2 - x) * i) / n, y + ((y2 - y) * i) / n) === kind) return true;
    return false;
  }
  sight(x: number, y: number, x2: number, y2: number) { return !this.lineHits(x, y, x2, y2, WALL); }
  rayLen(x: number, y: number, a: number, max: number) { for (let d = 0; d < max; d += 5) if (this.at(x + Math.cos(a) * d, y + 6 + Math.sin(a) * d) === WALL) return d; return max; }
  /** Entfernungsfeld von den Spielern aus, daran laufen Gegner um Wände und Abgründe herum */
  private updateField() {
    const { w, h, grid } = this.room, f = this.field.fill(9999), q: number[] = [];
    for (const p of [...this.alive, ...this.echoes]) { const i = Math.floor(p.y / T) * w + Math.floor(p.x / T); if (f[i] !== 0) { f[i] = 0; q.push(i); } }
    for (let k = 0; k < q.length; k++) for (const d of [1, -1, w, -w]) { const n = q[k] + d; if (n >= 0 && n < w * h && grid[n] === FLOOR && f[n] === 9999) { f[n] = f[q[k]] + 1; q.push(n); } }
  }
  private pathDir(e: Enemy, p: Prey): number {
    if (e.detour <= 0 && this.sight(e.x, e.y, p.x, p.y) && (e.def.fly || !this.lineHits(e.x, e.y, p.x, p.y, PIT))) return Math.atan2(p.y - e.y, p.x - e.x);
    const w = this.room.w, tx = Math.floor(e.x / T), ty = Math.floor(e.y / T); let best = this.field[ty * w + tx] ?? 9999, bx = tx, by = ty;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const v = this.field[(ty + dy) * w + tx + dx] ?? 9999; if (v < best) { best = v; bx = tx + dx; by = ty + dy; } }
    return Math.atan2(by * T + 9 - e.y, bx * T + 8 - e.x);
  }
  nearest(x: number, y: number, max: number, skip?: Set<Enemy>): Enemy | null {
    let b: Enemy | null = null, bd = max;
    for (const e of this.enemies) { if (e.dead || skip?.has(e)) continue; const d = Math.hypot(e.x - x, e.y - e.r - y); if (d < bd) { bd = d; b = e; } }
    return b;
  }
  private target(e: { x: number; y: number }): Player {
    let b = this.players[0], bd = 1e9;
    for (const p of this.players) if (!p.dead) { const d = Math.hypot(p.x - e.x, p.y - e.y); if (d < bd) { bd = d; b = p; } }
    return b;
  }

  /** Ziel eines Gegners: Echos lenken alle außer Bosse ab */
  private prey(e: Enemy): Prey {
    let b: Echo | null = null, bd = 230;
    if (e.type !== 'boss') for (const q of this.echoes) { const d = Math.hypot(q.x - e.x, q.y - e.y); if (d < bd) { bd = d; b = q; } }
    return b ?? this.target(e);
  }

  // ============================================================ Schaden an Gegnern
  hit(e: Enemy, dmg: number, p: Player, o: HitOpts = {}) {
    if (e.dead) return;
    const w = o.w ?? null, cy = e.y - e.r;
    let crit = o.crit || (!o.quiet && R() < p.critChance), mega = false;
    if (w && !o.proc && p.ambush) { p.ambush = false; crit = true; dmg *= 1.3; this.fx.slashes.push({ x: e.x, y: cy, a: R() * TAU, r: 30, c: p.c, t: 0.16, max: 0.16, flip: false }); }
    if (crit) { dmg *= p.critMult; if (p.set3('CRIT') && R() < 0.25) { dmg *= 2; mega = true; } }
    if (w && p.set3('GLÜCK') && R() < 0.03) { dmg *= 7; crit = mega = true; this.fx.text(e.x, cy - 22, 'JACKPOT', GOLD, 1, 1.1); this.fx.wave(e.x, cy, 9); sfx.reveal(2); }
    if (e.burn > 0) dmg *= 1 + p.sum('burnAmp') / 100;
    if (e.stun > 0) dmg *= 1.5;
    e.hp -= dmg;
    if (!o.quiet) {
      e.flash = 1;
      this.fx.text(e.x, cy - 8, String(Math.max(1, Math.round(dmg))), crit ? (mega ? [1.6, 0.5, 1.4] : [1.6, 1.3, 0.3]) : [1, 1, 1.1], mega ? 2 : crit ? 1.5 : 1);
      if (crit) { sfx.crit(); this.freeze(0.022); } else sfx.hit();
      this.fx.sparks(e.x, cy, crit ? 9 : 4, crit ? GOLD : rgb(e.def.hex), 160, o.dir, 0.9);
    } else if (dmg >= 1) this.fx.text(e.x, cy - 6, String(Math.round(dmg)), o.proc && e.burn > 0 ? ORANGE : CYAN, 1, 0.4);
    if (o.dir !== undefined) { const k = (o.knock ?? 60) / (e.type === 'boss' ? 14 : e.type === 'brute' ? 5 : e.elite ? 2 : 1); e.kx += Math.cos(o.dir) * k; e.ky += Math.sin(o.dir) * k; }
    if (w && !o.proc) {
      if (crit && p.sum('critSplinter')) this.splinters(e, p, 2, dmg * (p.sum('critSplinter') / 100));
      if (R() * 100 < p.sum('shockChance') + p.aff('shock', w)) this.zap(e, p, dmg * 0.5);
      if (R() * 100 < p.sum('burnChance') + p.aff('burn', w)) this.ignite(e, dmg * 0.3);
      if (w.perk === 'split') this.splinters(e, p, 3, dmg * 0.3);
      else if (w.perk === 'boom') this.explode(e.x, cy, 30, dmg * 0.4, p, null, true);
      else if (w.perk === 'chain') this.zap(e, p, dmg * 0.4);
      else if (w.perk === 'vampire') p.hp = Math.min(p.maxHp, p.hp + (dmg * 0.015) / 1.15 ** (this.run.level - 1));
      if (p.cid === 'nova' && p.heat >= HEAT_BURN && R() < 0.25) this.ignite(e, dmg * 0.3);
      if (p.cid === 'joker' && p.die === 5) this.explode(e.x, cy, 24, dmg * 0.3, p, null, true);
    }
    if (e.hp <= 0) this.kill(e, p, o);
  }
  private ignite(e: Enemy, dps: number) { e.burn = 3; e.burnDps = Math.max(e.burnDps, dps); }
  private splinters(e: Enemy, p: Player, n: number, dmg: number) {
    for (let i = 0; i < n; i++) this.shot('splinter', e.x, e.y - e.r, R() * TAU, 330, dmg, p, null, { life: 0.35, hits: new Set([e]), homing: 4, c: GOLD, size: 0.7 });
  }
  zap(from: Enemy, p: Player, dmg: number) {
    const seen = new Set([from]); let x = from.x, y = from.y - from.r; dmg *= 1 + p.sum('shockAmp') / 100; sfx.zap();
    for (let i = 0, n = p.set3('SCHOCK') ? 6 : 3; i < n; i++) {
      const t = this.nearest(x, y, 95, seen); if (!t) break;
      seen.add(t); this.fx.bolt(x, y, t.x, t.y - t.r, CYAN); x = t.x; y = t.y - t.r; t.flash = 1;
      this.hit(t, dmg, p, { proc: true, knock: 0, quiet: true });
    }
  }
  explode(x: number, y: number, r: number, dmg: number, p: Player, w: Weapon | null, proc = false) {
    this.fx.boom(x, y, r, w?.cls === 'launcher' ? [1, 0.42, 0.14] : GOLD);
    if (r > 35) { sfx.boom(); this.fx.shake = Math.max(this.fx.shake, r * 0.09); this.fx.aberration = Math.max(this.fx.aberration, 0.35); }
    for (const e of this.enemies.slice()) {
      const d = Math.hypot(e.x - x, e.y - e.r - y);
      if (d < r + e.r) this.hit(e, dmg * (1 - 0.4 * (d / (r + e.r))), p, { dir: Math.atan2(e.y - e.r - y, e.x - x), knock: 170, w, proc });
    }
    for (const b of this.barrels) if (b.fuse < 0 && Math.hypot(b.x - x, b.y - y) < r + 8) b.fuse = 0.12;
  }
  private kill(e: Enemy, p: Player, o: HitOpts) {
    if (e.dead) return; e.dead = true;
    const cy = e.y - e.r, c = rgb(e.def.hex), dir = o.dir ?? R() * TAU, big = e.elite || e.type === 'brute';
    this.run.kills++; this.score(e.def.score * (e.elite ? 3 : 1)); sfx.kill();
    this.fx.shatter(S[`${e.type}_0`], e.x, e.y, dir, big ? 60 : 120, e.scale);
    this.fx.light(e.x, cy, 100 * e.scale, c, 2.6, 0.25); this.fx.wave(e.x, cy, big ? 9 : 3.5, 260, 6);
    this.fx.stains.push({ x: e.x, y: e.y, r: 20 * e.scale, c, t: 9 });
    this.freeze(big ? 0.07 : 0.028); this.fx.shake = Math.max(this.fx.shake, big ? 5 : 1.8);
    if (e.type === 'boss') {
      this.hitstop = 0.35; this.slowT = 1.6; this.fx.shake = 14; this.fx.pulse(0.9, 0.7, 0.3); this.fx.glitch = 1; sfx.boom(); sfx.reveal(4);
      for (let i = 0; i < 6; i++) this.fx.boom(e.x + (R() - 0.5) * 70, cy + (R() - 0.5) * 60, 40, GOLD);
      for (const x of this.enemies) if (!x.dead) { x.dead = true; this.fx.shatter(S[`${x.type}_0`], x.x, x.y, R() * TAU, 90); }
      this.spawns = [];
    }
    p.addFlow(e.elite ? 14 : 4);
    if (p.cid === 'ronin' && o.w?.cls === 'katana') p.dashes = Math.min(p.maxDashes, p.dashes + 1);
    if (R() * 100 < p.sum('lifesteal')) { p.hp = Math.min(p.maxHp, p.hp + 5); this.fx.text(p.x, p.y - 24, '+5', GREEN); }
    if (e.burn > 0) {
      if (p.sum('burnBoom')) this.explode(e.x, cy, 44, e.maxHp * (p.sum('burnBoom') / 100), p, null, true);
      if (p.set3('BRAND')) for (const n of this.enemies) if (!n.dead && Math.hypot(n.x - e.x, n.y - e.y) < 70) this.ignite(n, e.burnDps);
    }
    this.coins(e.x, e.y, Math.round(e.def.credits * (e.elite ? 5 : 1) * 1.13 ** (this.run.level - 1) * (0.8 + R() * 0.4)), e.type === 'boss' ? 40 : big ? 8 : 3);
    if (R() < (e.elite ? 0.5 : 0.028)) this.pickups.push({ kind: 'heart', x: e.x, y: e.y, vx: 0, vy: 0, v: 15, t: 0 });
  }
  coins(x: number, y: number, total: number, n: number) {
    n = Math.min(n, Math.max(1, total));
    // Liegt schon sehr viel Geld herum, wandert der Wert in vorhandene Münzen. Es geht kein Credit verloren.
    if (this.pickups.length > 180) { const old = this.pickups.find((k) => k.kind === 'coin'); if (old) { old.v += total; return; } }
    for (let i = 0; i < n; i++) { const a = R() * TAU, s = 40 + R() * 110; this.pickups.push({ kind: 'coin', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, v: total / n, t: 0 }); }
  }

  // ============================================================ Schaden am Spieler
  /** heavy = orange, nicht parierbar */
  strike(p: Player, dmg: number, heavy: boolean, from: Enemy | null, ang: number): 'hit' | 'parry' | 'dodge' | 'none' {
    if (p.dead || this.state === 'clear') return 'none';
    if (!heavy && p.parryT > 0) { this.parried(p, from, true); return 'parry'; }
    if (p.sinceDash < 0.24) { this.perfect(p); return 'dodge'; }
    if (p.iframes > 0) return 'none';
    dmg *= this.run.diff.dmg * (1 + 0.05 * (this.run.level - 1)) * (p.cursed('brittle') ? 1.3 : 1);
    p.hp -= dmg; p.iframes = 0.65; p.flow = Math.max(0, p.flow - 38); p.reloadStack = 0;
    p.vx += Math.cos(ang) * 150; p.vy += Math.sin(ang) * 150; this.roomHits++; this.run.hits++;
    sfx.hurt(); this.fx.hurt = 1; this.fx.shake = Math.max(this.fx.shake, 7); this.fx.aberration = 1; this.fx.glitch = Math.max(this.fx.glitch, 0.55);
    this.freeze(0.07, true); this.fx.text(p.x, p.y - 26, '-' + Math.round(dmg), [1.5, 0.15, 0.25], 1.5); this.fx.sparks(p.x, p.y - 8, 16, p.c, 190, ang);
    if (p.padIndex >= 0) rumble(p.padIndex, 0.9, 0.5, 180);
    if (p.hp <= 0) this.down(p);
    return 'hit';
  }
  private down(p: Player) {
    if (this.run.revives > 0) {
      this.run.revives--; p.hp = Math.round(p.maxHp * 0.4); p.iframes = 2.5; this.slowT = 1; this.fx.pulse(0.2, 0.8, 0.9); this.fx.wave(p.x, p.y, 18, 420, 2);
      this.eshots = []; this.onBanner('BACKUP GELADEN', 'Letzte Chance', '#22e6ff'); sfx.reveal(3); return;
    }
    p.dead = true; p.hp = 0; this.fx.shatter(S[`${p.cid}_0`], p.x, p.y, -PI / 2, 70); this.fx.wave(p.x, p.y, 16, 380, 2.5); this.fx.glitch = 1; this.slowT = 1.4; sfx.die();
    if (!this.alive.length) this.overT = 1.9;
  }
  private perfect(p: Player) {
    if (p.perfectUsed) return; p.perfectUsed = true;
    this.slowT = 0.75; p.focusT = 2.5; p.dashes = Math.min(p.maxDashes, p.dashes + 1); p.addFlow(18); this.score(60); p.frenzy = 4;
    sfx.perfect(); this.fx.text(p.x, p.y - 30, 'PERFECT', [0.4, 1.5, 1.7], 1, 1); this.fx.wave(p.x, p.y - 8, 12, 300, 3); this.fx.aberration = 0.9; this.fx.pulse(0.02, 0.1, 0.14);
    if (p.padIndex >= 0) rumble(p.padIndex, 0.2, 0.8, 120);
  }
  private parried(p: Player, from: Enemy | null, melee: boolean) {
    const first = p.parryHit <= 0;
    p.parryHit = 0.25; p.parryT = Math.max(p.parryT, 0.1); p.parryCd = 0; p.iframes = Math.max(p.iframes, 0.3);
    if (melee && from) {
      const a = Math.atan2(from.y - p.y, from.x - p.x);
      from.stun = from.type === 'boss' ? 0.5 : 1.7; from.state = 'move'; from.cd = 1; from.kx = Math.cos(a) * 190; from.ky = Math.sin(a) * 190;
      this.hit(from, p.chipDmg(38) * this.reflectMult(p), p, { dir: a, crit: true });
    }
    if (!first) return;
    sfx.parry(); this.freeze(0.085, true); this.fx.shake = Math.max(this.fx.shake, 4); this.fx.pulse(0.2, 0.2, 0.25); this.fx.aberration = 0.8;
    this.fx.wave(p.x, p.y - 8, 13, 360, 4); this.fx.light(p.x, p.y, 190, WHITE, 1.7, 0.25);
    this.fx.sparks(p.x + Math.cos(p.aim) * 12, p.y - 8 + Math.sin(p.aim) * 12, 26, WHITE, 280, p.aim, 1.2); this.fx.text(p.x, p.y - 30, 'PARRY', WHITE, 1, 0.9);
    p.addFlow(18); this.score(60); p.frenzy = 4; if (p.padIndex >= 0) rumble(p.padIndex, 0.7, 0.9, 110);
    if (p.sum('parryHeal')) { p.hp = Math.min(p.maxHp, p.hp + p.sum('parryHeal')); this.fx.text(p.x, p.y - 40, '+' + p.sum('parryHeal'), GREEN); }
    if (p.sum('parryNova')) this.explode(p.x, p.y - 8, 62, p.chipDmg(p.sum('parryNova')), p, null, true);
  }
  private reflectMult(p: Player) { return (p.cid === 'ronin' ? 1.6 : 1) * (p.set3('PARRY') ? 2 : 1); }

  // ============================================================ Waffen
  shot(kind: ShotKind, x: number, y: number, a: number, speed: number, dmg: number, p: Player, w: Weapon | null, o: Partial<Shot> = {}) {
    this.shots.push({ kind, x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, r: 3, dmg, life: 1, c: CYAN, p, w, hits: new Set(), homing: 0, bounce: 0, size: 1, t: 0, dist: 0, ...o });
  }
  muzzle(p: Player): [number, number] { const l = p.slot.w.cls === 'pistol' ? 13 : 18; return [p.x + Math.cos(p.aim) * l, p.y - 8 + Math.sin(p.aim) * l]; }
  static wcolor(w: Weapon): RGB { return w.rarity === 5 ? [1.2, 0.2, 0.75] : w.rarity === 4 ? [1.15, 0.7, 0.15] : w.colors[0] === 'rot' ? [1, 0.3, 0.3] : w.colors[0] === 'violett' ? [0.75, 0.38, 1] : [0.2, 0.92, 1]; }
  private fire(p: Player, echo = false) {
    const s = p.slot, w = s.w, d = WEAPONS[w.cls], c = World.wcolor(w), giant = w.perk === 'giant' ? 1.7 : 1, dmg = p.weaponDmg();
    const [mx, my] = this.muzzle(p), homing = w.perk === 'homing' ? 7 : 0;
    sfx[w.cls](); p.recoil = d.kick; this.fx.shake = Math.max(this.fx.shake, d.kick * 0.7);
    if (w.perk === 'twin' && !echo) p.twinT = 0.07;
    if (w.cls === 'katana') {
      p.combo = p.comboT > 0 ? (p.combo + 1) % 3 : 0; p.comboT = 0.7;
      const fin = p.combo === 2, rad = d.range * giant * (fin ? 1.3 : 1), arc = fin ? 1.5 : 1.05; let any = false;
      this.fx.slashes.push({ x: p.x, y: p.y - 8, a: p.aim, r: rad * 1.15, c, t: 0.17, max: 0.17, flip: p.combo % 2 === 1 });
      this.fx.light(p.x + Math.cos(p.aim) * 20, p.y + Math.sin(p.aim) * 20, 90, c, 1.5, 0.12); p.vx += Math.cos(p.aim) * 85; p.vy += Math.sin(p.aim) * 85;
      for (const e of this.enemies.slice()) {
        const dx = e.x - p.x, dy = e.y - e.r - p.y + 8, di = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
        if (di < rad + e.r && (di < 14 || Math.abs(angDiff(a, p.aim)) < arc) && this.sight(p.x, p.y, e.x, e.y)) { any = true; this.hit(e, dmg * (fin ? 1.7 : 1), p, { dir: a, knock: fin ? 210 : 90, w }); }
      }
      for (const b of this.barrels) if (b.fuse < 0 && Math.hypot(b.x - p.x, b.y - p.y) < rad + 6) b.fuse = 0.5;
      if (any) this.freeze(fin ? 0.055 : 0.03);
      return;
    }
    this.fx.light(mx, my, 95, c, 2, 0.06); this.fx.sparks(mx, my, w.cls === 'shotgun' ? 12 : 4, c, 190, p.aim, 0.4);
    if (w.cls === 'railgun') this.ray(p, mx, my, p.aim, d.range, 4 * giant, dmg, w, false, c);
    else {
      this.fx.part(p.x, p.y, -Math.cos(p.aim) * 40 - Math.sin(p.aim) * 50 * p.face, -Math.sin(p.aim) * 30, 1.4, 1.4, [0.9, 0.65, 0.25], 3, 2, 10, 90);
      for (let i = 0; i < d.pellets; i++) {
        const multi = d.pellets > 1, a = p.aim + d.spread * (multi ? ((i + 0.5) / d.pellets) * 2 - 1 + (R() - 0.5) * 0.25 : (R() - 0.5) * 2), sp = d.speed * (multi ? 0.85 + R() * 0.3 : 1);
        this.shot(w.cls === 'launcher' ? 'rocket' : 'bullet', mx, my, a, sp, dmg, p, w, { life: d.range / sp, c, size: giant * (w.cls === 'smg' ? 0.8 : 1), r: 3 * giant, homing });
      }
    }
    p.vx -= Math.cos(p.aim) * d.kick * 13; p.vy -= Math.sin(p.aim) * d.kick * 13; if (!echo) s.ammo--;
  }
  /** Sofortiger Strahl, trifft alles auf der Linie */
  private ray(p: Player, x: number, y: number, a: number, max: number, width: number, dmg: number, w: Weapon, walls: boolean, c: RGB) {
    const len = walls ? max : this.rayLen(x, y, a, max), ux = Math.cos(a), uy = Math.sin(a), t0 = walls ? 0.4 : 0.2;
    this.fx.beams.push({ x, y, x2: x + ux * len, y2: y + uy * len, w: width * 2.6, c, t: t0, max: t0 });
    for (let d = 0; d < len; d += 9) { if (d % 45 === 0) this.fx.light(x + ux * d, y + uy * d, 80, c, 1.2, 0.18); this.fx.part(x + ux * d, y + uy * d, (R() - 0.5) * 50, (R() - 0.5) * 50, 0.2 + R() * 0.4, 1.5, c, 0, 3); }
    const on = (ex: number, ey: number, r: number) => { const dx = ex - x, dy = ey - y, t = dx * ux + dy * uy; return t > -r && t < len + r && Math.abs(dx * uy - dy * ux) < r + width; };
    for (const e of this.enemies.slice()) if (on(e.x, e.y - e.r, e.r)) this.hit(e, dmg, p, { dir: a, knock: 130, w });
    for (const b of this.barrels) if (b.fuse < 0 && on(b.x, b.y - 8, 8)) b.fuse = 0.1;
    this.fx.sparks(x + ux * len, y + uy * len, 12, c, 190, a + PI, 1);
  }
  private skill(p: Player) {
    const s = p.slot, w = s.w, d = WEAPONS[w.cls]; if (s.skillCd > 0) return;
    s.skillCd = d.skillCd / (1 + p.aff('skill') / 100);
    const dmg = p.weaponDmg(), c = World.wcolor(w), [mx, my] = this.muzzle(p), ux = Math.cos(p.aim), uy = Math.sin(p.aim);
    this.fx.light(p.x, p.y, 150, c, 2, 0.2); this.fx.aberration = Math.max(this.fx.aberration, 0.4);
    switch (w.cls) {
      case 'pistol': sfx.railgun(); this.shot('ricochet', mx, my, p.aim, 560, dmg * 2, p, w, { bounce: 6, life: 2.2, c: GOLD, size: 1.7, r: 5 }); break;
      case 'smg': sfx.zap(); sfx.launcher(); this.shot('orb', mx, my, p.aim, 85, dmg * 1.7, p, w, { life: 3.2, c: CYAN, size: 2.2, r: 8 }); break;
      case 'shotgun': {
        sfx.shotgun(); sfx.boom(); this.fx.wave(mx, my, 15, 420, 5); this.fx.shake = 8; p.vx -= ux * 430; p.vy -= uy * 430; p.iframes = Math.max(p.iframes, 0.25); this.fx.sparks(mx, my, 50, c, 420, p.aim, 0.65);
        const inCone = (x: number, y: number) => { const dx = x - p.x, dy = y - p.y + 8; return Math.hypot(dx, dy) < 115 && Math.abs(angDiff(Math.atan2(dy, dx), p.aim)) < 0.75; };
        for (const e of this.enemies.slice()) if (inCone(e.x, e.y - e.r)) this.hit(e, dmg * 8, p, { dir: p.aim, knock: 420, w });
        this.eshots = this.eshots.filter((b) => { if (!inCone(b.x, b.y)) return true; this.fx.sparks(b.x, b.y, 3, b.c, 90); return false; });
        break;
      }
      case 'railgun': sfx.railgun(); sfx.boom(); this.fx.shake = 11; this.fx.pulse(0.15, 0.06, 0.25); p.vx -= ux * 230; p.vy -= uy * 230; this.ray(p, mx, my, p.aim, 760, 15, dmg * 3.2, w, true, c); this.fx.wave(mx, my, 14, 520, 4); this.freeze(0.06); break;
      case 'katana': sfx.katana(); sfx.dash(); p.dashA = p.aim; p.dashT = 0.2; p.dashSpeed = 660; p.slash = true; p.dashHits.clear(); p.iframes = Math.max(p.iframes, 0.32); break;
      case 'launcher': sfx.launcher(); this.shot('hole', mx, my, p.aim, 270, dmg * 2.6, p, w, { life: 2.2, c: [0.7, 0.25, 1], size: 1.6, r: 5, dist: clamp(p.input.aimDist, 40, 200) }); break;
    }
  }
  // ============================================================ Eigenheiten der Charaktere
  private updateKit(p: Player, dt: number) {
    if (p.cid === 'nova') {
      if (p.heatHold > 0) p.heatHold -= dt; else p.heat = Math.max(0, p.heat - 14 * dt);
      if (p.heat >= HEAT_VENT && R() < dt * p.heat * 0.4) this.fx.part(p.x + (R() - 0.5) * 12, p.y - 6 - R() * 12, (R() - 0.5) * 20, -45, 0.4, 2, ORANGE, 0, 1);
      if (p.overheat > 0 && R() < dt * 40) this.fx.part(p.x + (R() - 0.5) * 10, p.y - 12, (R() - 0.5) * 30, -50, 0.6, 3.5, [0.5, 0.5, 0.55], 0, 1);
    } else if (p.cid === 'dirigent') this.updateDrones(p, dt);
  }
  /** Hitze gibt es nur im Kampf. Pro Magazin unabhängig von der Waffe ähnlich viel, weil langsame Waffen mehr erzeugen. */
  private heatUp(p: Player, v: number) {
    if (this.state !== 'fight') return;
    p.heat += v; p.heatHold = 0.6; if (p.heat < 100) return;
    p.heat = 0; p.overheat = 1.5; p.hp = Math.max(1, p.hp - 10);
    this.fx.hurt = 0.6; this.fx.shake = Math.max(this.fx.shake, 5); this.fx.sparks(p.x, p.y - 8, 24, ORANGE, 170); sfx.jam(); sfx.boom();
    this.fx.text(p.x, p.y - 30, 'ÜBERHITZT', [1.6, 0.4, 0.15], 1, 1);
  }
  private vent(p: Player) {
    const k = p.heat / 100, r = 46 + 44 * k, y = p.y - 8; p.heat = 0;
    this.eshots = this.eshots.filter((b) => { if (Math.hypot(b.x - p.x, b.y - y) > r) return true; this.fx.sparks(b.x, b.y, 3, b.c, 90); return false; });
    this.fx.wave(p.x, y, 15, 420, 4); this.fx.light(p.x, p.y, r * 3, p.c, 2, 0.3); this.explode(p.x, y, r, p.chipDmg(20 + 65 * k), p, null, true);
  }
  private updateDrones(p: Player, dt: number) {
    const n = p.flowLv >= 3 ? 3 : 2, follow = 1 - Math.exp(-9 * dt);
    while (p.drones.length < n) p.drones.push({ x: p.x, y: p.y - 18, cd: 0.3 + R() * 0.3, kick: 0 });
    p.drones.length = n;
    p.drones.forEach((d, i) => {
      const a = this.time * (p.frenzy > 0 ? 4 : 1.7) + (i / n) * TAU;
      d.x += (p.x + Math.cos(a) * 25 - d.x) * follow; d.y += (p.y - 16 + Math.sin(a) * 13 - d.y) * follow; d.kick = Math.max(0, d.kick - dt * 6); d.cd -= dt;
      if (d.cd > 0 || this.state !== 'fight') return;
      const skip = new Set<Enemy>(); let t = this.nearest(d.x, d.y, 210);
      while (t && !this.sight(p.x, p.y, t.x, t.y)) { skip.add(t); t = this.nearest(d.x, d.y, 210, skip); }
      if (!t) { d.cd = 0.1; return; }
      const dmg = p.chipDmg(8); d.kick = 1; this.fx.light(d.x, d.y, 45, p.c, p.frenzy > 0 ? 0.4 : 0.8, 0.06);
      if (p.frenzy > 0) { d.cd = 0.25; this.fx.bolt(d.x, d.y, t.x, t.y - t.r, p.c); this.hit(t, dmg, p); this.zap(t, p, dmg * 0.6); }
      else { d.cd = 0.5; this.shot('splinter', d.x, d.y, Math.atan2(t.y - t.r - d.y, t.x - d.x), 400, dmg, p, null, { life: 0.6, homing: 4, c: p.c, size: 0.75 }); }
    });
  }
  private dropEcho(p: Player) {
    p.echoCd = ECHO_CD; this.echoes.push({ p, x: p.x, y: p.y, vx: 0, vy: 0, dead: false, t: 1.4, max: 1.4, flip: p.face < 0 }); this.fieldT = 0;
    this.fx.wave(p.x, p.y - 8, 6, 220, 6); this.fx.light(p.x, p.y, 80, p.c, 1.6, 0.25);
  }
  private updateEchoes(dt: number) {
    if (!this.echoes.length) return;
    const done = this.echoes.filter((q) => (q.t -= dt) <= 0); this.echoes = this.echoes.filter((q) => q.t > 0);
    for (const q of done) { this.fx.light(q.x, q.y, 130, q.p.c, 2, 0.25); this.explode(q.x, q.y - 8, 48, q.p.chipDmg(32), q.p, null, true); }
  }

  private startReload(p: Player) {
    const s = p.slot, d = WEAPONS[s.w.cls]; if (!d.mag || p.reloadT > 0 || s.ammo >= p.magSize()) return;
    p.reloadDur = d.reload / (1 + (p.sum('mag') + p.aff('mag')) / 100); p.reloadT = p.reloadDur; p.reloadTried = false;
    // Das Fenster hat eine Mindestdauer, damit schnelles Nachladen es nicht unspielbar klein macht
    p.sweet = Math.min(0.4, p.cid === 'vektor' ? Math.max(0.23, 0.27 / p.reloadDur) : Math.max(0.17, 0.2 / p.reloadDur)); sfx.reload();
  }
  private finishReload(p: Player, good: boolean) {
    p.reloadT = 0; p.slot.ammo = p.magSize(); p.reloadBonus = good ? 1.25 : 1;
    if (good) { sfx.reloadPerfect(); p.addFlow(9); this.fx.text(p.x, p.y - 28, 'PERFEKT', [1.4, 1.1, 0.3]); this.fx.light(p.x, p.y, 90, GOLD, 1.4, 0.2); if (p.cid === 'vektor') p.reloadStack = Math.min(5, p.reloadStack + 1); } else sfx.reload();
    if (p.cid === 'joker') this.rollDie(p);
  }
  private rollDie(p: Player) {
    p.die = Math.floor(R() * DIE.length); p.bladeT = 0; p.dieT = 1; this.fx.text(p.x, p.y - 38, String(p.die + 1), p.die === 5 ? GOLD : p.die === 0 ? [1.4, 0.2, 0.3] : WHITE, 2, 0.9); if (p.die === 5) { sfx.reveal(2); this.fx.wave(p.x, p.y, 8); }
  }

  // ============================================================ Spieler
  private updatePlayer(p: Player, dt: number) {
    // In Zeitlupe bleibt der Spieler deutlich schneller als die Gegner
    const i = p.input, d = WEAPONS[p.slot.w.cls], fdt = dt * (this.slowT > 0 ? 1.55 : 1);
    p.aim = i.aim; p.face = Math.cos(p.aim) >= 0 ? 1 : -1;
    p.fireCd = Math.max(-fdt, p.fireCd - fdt); // Rest mitnehmen, damit die Feuerrate nicht von den FPS abhängt
    for (const k of ['iframes', 'parryT', 'parryCd', 'parryHit', 'rateT', 'focusT', 'comboT', 'dieT', 'overheat', 'frenzy', 'echoCd'] as const) p[k] = Math.max(0, p[k] - fdt);
    p.recoil *= Math.exp(-14 * dt); p.sinceDash += fdt;
    for (const q of p.slots) q.skillCd = Math.max(0, q.skillCd - fdt);
    if (p.dashes < p.maxDashes) { p.dashCd += fdt; if (p.dashCd >= p.dashTime) { p.dashCd = 0; p.dashes++; } } else p.dashCd = 0;
    if (p.flowHold > 0) p.flowHold -= dt; else if (this.state === 'fight') p.flow = Math.max(0, p.flow - ((4 + p.flowLv * 1.6) * dt) / (1 + p.sum('flow') / 100));
    this.run.bestFlow = Math.max(this.run.bestFlow, p.flowLv);
    this.updateKit(p, fdt);
    if (i.dash && p.dashes > 0 && p.dashT <= 0) this.startDash(p);
    if (p.dashT > 0) this.updateDash(p, fdt);
    else {
      const sp = p.speed, k = 1 - Math.exp(-16 * fdt); p.vx += (i.mx * sp - p.vx) * k; p.vy += (i.my * sp - p.vy) * k;
      this.move(p, p.vx * fdt, p.vy * fdt, p.r); p.safeX = p.x; p.safeY = p.y;
    }
    p.walk += Math.hypot(p.vx, p.vy) * fdt * 0.085;
    if (i.parry && p.parryCd <= 0 && p.dashT <= 0) {
      p.parryT = p.parryWindow; p.parryCd = p.parryWindow + 0.42; sfx.parryMiss();
      this.fx.slashes.push({ x: p.x, y: p.y - 8, a: p.aim, r: 24, c: WHITE, t: p.parryWindow, max: p.parryWindow, flip: false });
    }
    if (p.parryT > 0) for (const b of this.eshots) {
      if (b.life <= 0) continue;
      const dx = b.x - p.x, dy = b.y - p.y + 8, dist = Math.hypot(dx, dy);
      if (dist > 27 || (dist > 15 && Math.abs(angDiff(Math.atan2(dy, dx), p.aim)) > 1.7)) continue;
      b.life = 0; this.parried(p, b.from, false);
      const t = b.from && !b.from.dead ? b.from : null, a = t ? Math.atan2(t.y - t.r - b.y, t.x - b.x) : p.aim;
      this.shot('reflect', b.x, b.y, a, 480, p.chipDmg(14 + b.dmg * 2.2) * this.reflectMult(p), p, null, { life: 1.4, homing: 5, c: WHITE, size: 1.3, r: 5 });
    }
    if (i.swap) { p.cur = 1 - p.cur; p.reloadT = 0; p.fireCd = Math.min(p.fireCd, 0.12); p.reloadBonus = 1; sfx.reload(); }
    if (p.reloadT > 0) {
      const prog = 1 - p.reloadT / p.reloadDur;
      if (i.reload && !p.reloadTried) {
        // Kulanz für Reaktions- und Anzeigeverzögerung. Ganz frühe Drücker gehören noch zum Start des Nachladens.
        const early = RELOAD_AT - 0.06 / p.reloadDur - 0.03, late = RELOAD_AT + p.sweet + 0.06 / p.reloadDur + 0.03;
        if (prog >= early && prog <= late) this.finishReload(p, true);
        else if (prog > 0.25) { p.reloadTried = true; p.reloadT += p.reloadDur * 0.2; sfx.jam(); this.fx.text(p.x, p.y - 40, prog < early ? 'ZU FRÜH' : 'ZU SPÄT', [1.4, 0.25, 0.35], 1, 0.6); }
      }
      if (p.reloadT > 0) { p.reloadT -= fdt; if (p.reloadT <= 0) this.finishReload(p, false); }
    } else if (i.reload) this.startReload(p);
    if (p.twinT >= 0) { p.twinT -= fdt; if (p.twinT < 0) this.fire(p, true); }
    if (i.fire && p.fireCd <= 0 && p.dashT <= 0 && p.reloadT <= 0 && p.overheat <= 0) {
      const def = WEAPONS[p.slot.w.cls];
      if (def.mag && p.slot.ammo <= 0) this.startReload(p); else { this.fire(p); p.fireCd += 1 / (def.rate * p.rate); if (p.cid === 'nova') this.heatUp(p, 22 / def.rate); }
    }
    if (d.mag && p.slot.ammo <= 0 && p.fireCd <= 0) this.startReload(p);
    if (i.skill && p.dashT <= 0 && p.overheat <= 0) this.skill(p);
    // Joker ohne Magazin (Klinge): der Würfel rollt im Kampf von selbst
    if (p.cid === 'joker' && this.state === 'fight' && !WEAPONS[p.slot.w.cls].mag && (p.bladeT += fdt) >= BLADE_ROLL) { this.rollDie(p); sfx.tick(0.6); }
    const q = p.scarf, wind = Math.sin(this.time * 5 + p.id) * 4; q[0].x = p.x - p.face * 3; q[0].y = p.y - 13;
    for (let k = 1; k < q.length; k++) {
      const a = q[k - 1], b = q[k]; b.x += -p.face * 16 * dt; b.y += (14 + wind * k * 0.5) * dt;
      const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1; if (l > 2.6) { b.x = a.x + (dx / l) * 2.6; b.y = a.y + (dy / l) * 2.6; }
    }
  }
  private startDash(p: Player) {
    const i = p.input; p.dashes--; p.dashA = Math.hypot(i.mx, i.my) > 0.2 ? Math.atan2(i.my, i.mx) : p.aim; p.dashT = 0.17; p.dashSpeed = 410; p.slash = false;
    p.sinceDash = 0; p.perfectUsed = false; p.dashHits.clear(); p.iframes = Math.max(p.iframes, 0.23); p.rateT = 1.5; sfx.dash(); this.fx.sparks(p.x, p.y, 10, p.c, 130, p.dashA + PI, 0.6);
    if (p.cid === 'nova' && p.heat >= HEAT_VENT) this.vent(p);
    if (p.cid === 'phantom') { p.ambush = true; if (p.echoCd <= 0 && this.state === 'fight') this.dropEcho(p); }
    if (!p.sum('shockDash')) return;
    let n = 0;
    for (const e of this.enemies.slice()) if (n < 5 && Math.hypot(e.x - p.x, e.y - p.y) < 85) { n++; this.fx.bolt(p.x, p.y - 8, e.x, e.y - e.r, CYAN); this.hit(e, p.chipDmg(p.sum('shockDash')) * (1 + p.sum('shockAmp') / 100), p, { knock: 20 }); }
    if (n) sfx.zap();
  }
  private updateDash(p: Player, dt: number) {
    const w = p.slot.w, c = World.wcolor(w), ox = p.x, oy = p.y, ux = Math.cos(p.dashA), uy = Math.sin(p.dashA);
    p.dashT -= dt; this.move(p, ux * p.dashSpeed * dt, uy * p.dashSpeed * dt, p.r, true);
    const g = this.fx.ghosts.at(-1); if (!g || Math.hypot(g.x - p.x, g.y - p.y) > 9) this.fx.ghosts.push({ s: S[this.heroSprite(p)], x: p.x, y: p.y, flip: p.face < 0, c: p.slash ? c : p.c, t: 0.32, max: 0.32 });
    const dmg = p.slash ? p.weaponDmg() * 2.6 : p.sum('dashDmg') ? p.chipDmg(p.sum('dashDmg')) : 0;
    if (dmg) for (const e of this.enemies.slice()) if (!p.dashHits.has(e) && Math.hypot(e.x - p.x, e.y - p.y) < e.r + (p.slash ? 26 : 14)) {
      p.dashHits.add(e); this.hit(e, dmg, p, { dir: p.dashA, knock: 60, w: p.slash ? w : null }); this.freeze(0.035);
      this.fx.slashes.push({ x: e.x, y: e.y - e.r, a: R() * TAU, r: 26, c: WHITE, t: 0.14, max: 0.14, flip: false });
    }
    if (p.slash) this.fx.beams.push({ x: ox, y: oy - 8, x2: p.x, y2: p.y - 8, w: 9, c, t: 0.22, max: 0.22 });
    p.vx = ux * 110; p.vy = uy * 110;
    if (p.dashT > 0) return;
    p.slash = false;
    if (!this.blocked(p.x, p.y, p.r, false)) return;
    // Über einem Abgrund geendet: kurz weitergleiten, sonst zurück zum letzten sicheren Punkt
    for (let k = 1; k < 10; k++) { const t = { x: p.x, y: p.y }; this.move(t, ux * k * 5, uy * k * 5, p.r, true); if (!this.blocked(t.x, t.y, p.r, false)) { p.x = t.x; p.y = t.y; return; } }
    p.x = p.safeX; p.y = p.safeY; this.fx.glitch = 0.5; this.fx.light(p.x, p.y, 90, p.c, 2, 0.3); sfx.jam();
  }
  heroSprite(p: Player) {
    const back = Math.sin(p.aim) < -0.45, mv = Math.hypot(p.vx, p.vy) > 25;
    return `${p.cid}${back ? '_b' : ''}_${mv ? 2 + (Math.floor(p.walk) % 4) : Math.floor(this.time * 2.5) % 2}`;
  }

  // ============================================================ Gegner-KI
  private efire(e: Enemy, a: number, speed: number, dmg: number, o: Partial<EShot> = {}) {
    if (this.eshots.length < 700) this.eshots.push({ x: e.x + Math.cos(a) * e.r, y: e.y - e.r + Math.sin(a) * e.r, vx: Math.cos(a) * speed * this.espeed, vy: Math.sin(a) * speed * this.espeed, r: 3.5, dmg, life: 6, c: PINK, from: e, ...o });
  }
  private get espeed() { return this.run.diff.speed * (this.players.some((p) => p.cursed('haste')) ? 1.15 : 1); }
  /** Standfläche: höchstens 7, damit auch große Gegner durch 1 Feld breite Gänge passen */
  private static foot(e: Enemy) { return Math.min(7, e.r * 0.8); }
  private touch(e: Enemy, dmg: number, heavy: boolean) {
    for (const p of this.alive) if (!e.hitBy.has(p) && Math.hypot(p.x - e.x, p.y - e.y) < e.r + p.r + 3 && this.strike(p, dmg, heavy, e, e.aim) !== 'none') e.hitBy.add(p);
  }
  private updateEnemy(e: Enemy, dt: number) {
    e.link = null;
    e.flash = Math.max(0, e.flash - dt * 9); e.anim += dt * e.def.fps; e.t -= dt;
    if (e.burn > 0) {
      e.burn -= dt; e.burnT += dt; if (R() < dt * 22) this.fx.part(e.x + (R() - 0.5) * e.r * 2, e.y - R() * e.r * 2, 0, -30, 0.4, 2.5, [1.3, 0.5, 0.1], 0, 1);
      if (e.burnT > 0.25) { e.burnT = 0; this.hit(e, e.burnDps * 0.25, this.players[0], { quiet: true, proc: true, knock: 0 }); if (e.dead) return; }
    } else e.burnDps = 0;
    const kd = Math.exp(-9 * dt); this.move(e, e.kx * dt, e.ky * dt, World.foot(e), e.def.fly); e.kx *= kd; e.ky *= kd;
    if (e.stun > 0) { e.stun -= dt; if (R() < dt * 9) this.fx.part(e.x, e.y - e.r * 2.4, (R() - 0.5) * 50, -20, 0.4, 1.6, GOLD, 0, 1); return; }
    const p = this.prey(e); if (p.dead) return;
    const dx = p.x - e.x, dy = p.y - e.y, dist = Math.hypot(dx, dy), a = Math.atan2(dy, dx), sp = e.def.speed * this.espeed * (e.elite ? 1.15 : 1), rate = this.run.diff.rate * (e.elite ? 1.3 : 1);
    let mx = 0, my = 0; const go = (ang: number, k = 1) => { mx += Math.cos(ang) * sp * k; my += Math.sin(ang) * sp * k; };
    e.cd -= dt * rate;
    switch (e.type) {
      case 'skitter':
        if (e.state === 'move') {
          go(this.pathDir(e, p)); go(a + (PI / 2) * e.side, 0.35 * Math.sin(this.time * 3 + e.anim * 0.1));
          if (dist < 58 && e.cd <= 0 && this.sight(e.x, e.y, p.x, p.y)) { e.state = 'wind'; e.t = 0.4 / rate; sfx.warn(); }
        } else if (e.state === 'wind') { e.aim = a; if (e.t <= 0) { e.state = 'lunge'; e.t = 0.24; e.hitBy.clear(); } }
        else {
          this.move(e, Math.cos(e.aim) * 330 * dt, Math.sin(e.aim) * 330 * dt, World.foot(e)); this.touch(e, 13, false);
          if (e.t <= 0 && e.state === 'lunge') { e.state = 'move'; e.cd = 0.9 + R() * 0.5; }
        }
        break;
      case 'grunt':
        if (e.state === 'move') {
          const see = dist < 270 && this.sight(e.x, e.y, p.x, p.y);
          if (!see || dist > 165) go(this.pathDir(e, p)); else if (dist < 85) go(a + PI, 0.9); else go(a + (PI / 2) * e.side, 0.7);
          if (R() < dt * 0.5) e.side *= -1;
          if (see && e.cd <= 0) { e.state = 'wind'; e.t = 0.42 / rate; sfx.warn(); }
        } else if (e.state === 'wind') { e.aim = a; if (e.t <= 0) { e.state = 'shoot'; e.n = 0; e.t = 0; } }
        else if (e.t <= 0) {
          for (const o of e.elite ? [-0.28, 0, 0.28] : [(R() - 0.5) * 0.12]) this.efire(e, e.aim + o, 160, 9);
          sfx.enemyShot(); e.t = 0.13; if (++e.n >= 3) { e.state = 'move'; e.cd = 1.5 + R() * 0.9; }
        }
        break;
      case 'orbiter':
        if (e.state === 'move') { const see = this.sight(e.x, e.y, p.x, p.y); go(this.pathDir(e, p), dist > 120 || !see ? 1.2 : 0.1); if (see) go(a + (PI / 2) * e.side, 0.6); if (e.cd <= 0) { e.state = 'wind'; e.t = 0.6 / rate; sfx.warn(); } }
        else if (e.t <= 0) {
          const n = e.elite ? 18 : 12, o = R() * TAU, c: RGB = [1, 0.2, 0.9];
          for (let i = 0; i < n; i++) { this.efire(e, o + (i / n) * TAU, 92, 9, { c }); if (e.elite) this.efire(e, o + ((i + 0.5) / n) * TAU, 62, 9, { c }); }
          sfx.enemyShot(); e.state = 'move'; e.cd = 2.2 + R();
        }
        break;
      case 'lancer':
        if (e.state === 'move') {
          const see = this.sight(e.x, e.y - 8, p.x, p.y - 8);
          if (!see) go(this.pathDir(e, p)); else if (dist < 150) go(a + PI); else go(a + (PI / 2) * e.side, 0.4);
          if (see && e.cd <= 0) { e.state = 'aim'; e.t = 1 / rate; e.aim = a; }
        } else {
          if (e.t > 0.24) { e.aim += angDiff(Math.atan2(p.y - 8 - (e.y - e.r), dx), e.aim) * Math.min(1, dt * 9); if (e.t - dt <= 0.24) sfx.warn(); }
          if (e.t <= 0) {
            for (const o of e.elite ? [-0.16, 0, 0.16] : [0]) this.efire(e, e.aim + o, 560, 20, { c: [1, 0.3, 0.6], r: 4.5 });
            sfx.laser(); this.fx.light(e.x, e.y, 100, PINK, 2, 0.12); e.state = 'move'; e.cd = 2.1 + R();
          }
        }
        break;
      case 'brute':
        if (e.state === 'move') {
          go(this.pathDir(e, p));
          if (dist < 210 && e.cd <= 0 && this.sight(e.x, e.y, p.x, p.y) && !this.lineHits(e.x, e.y, p.x, p.y, PIT)) { e.state = 'wind'; e.t = 0.72 / rate; e.aim = a; sfx.warn(); }
        } else if (e.state === 'wind') { if (e.t > 0.2) e.aim = a; if (e.t <= 0) { e.state = 'charge'; e.t = 1; e.hitBy.clear(); sfx.dash(); } }
        else {
          if (R() < dt * 60) this.fx.part(e.x, e.y, (R() - 0.5) * 40, (R() - 0.5) * 40, 0.4, 3, ORANGE, 0, 2);
          const ox = e.x, oy = e.y, wall = this.move(e, Math.cos(e.aim) * 310 * dt, Math.sin(e.aim) * 310 * dt, World.foot(e)); this.touch(e, 24, true);
          if (wall && Math.hypot(e.x - ox, e.y - oy) < 310 * dt * 0.6) {
            e.state = 'move'; e.stun = 1.4; e.cd = 1.4; this.fx.shake = Math.max(this.fx.shake, 6); this.fx.wave(e.x, e.y - 8, 9); sfx.boom();
            const n = e.elite ? 16 : 9; for (let i = 0; i < n; i++) this.efire(e, (i / n) * TAU, 120, 9);
          } else if (e.t <= 0) { e.state = 'move'; e.cd = 1.6; }
        }
        break;
      case 'mortar':
        if (e.state === 'move') {
          // Ohne Sicht rückt er nach, sonst bliebe er hinter einer Wand stehen und man müsste ihn suchen
          if (R() < dt * 0.5) e.side *= -1;
          if (dist > 200 || !this.sight(e.x, e.y, p.x, p.y)) go(this.pathDir(e, p)); else if (dist < 95) go(a + PI, 0.9); else go(a + (PI / 2) * e.side, 0.4);
          if (dist < 240 && e.cd <= 0) { e.state = 'wind'; e.t = 0.55 / rate; e.aim = a; sfx.warn(); }
        } else if (e.t <= 0) {
          // Fliegt über Wände. Zielt leicht voraus, also hilft Richtungswechsel.
          for (let i = 0, n = e.elite ? 3 : 1; i < n; i++) this.zones.push({ x: p.x + p.vx * 0.4 + (i ? (R() - 0.5) * 110 : 0), y: p.y + p.vy * 0.4 + (i ? (R() - 0.5) * 90 : 0), r: 30, t: 1.05, dur: 1.05, dmg: 18 });
          for (let i = 0; i < 12; i++) this.fx.part(e.x + (R() - 0.5) * 6, e.y - e.r * 2.2, (R() - 0.5) * 30, -90 - R() * 130, 0.5, 2.5, ORANGE, 0, 1);
          this.fx.light(e.x, e.y - 16, 90, ORANGE, 2, 0.12); sfx.launcher(); e.state = 'move'; e.cd = 2.3 + R();
        }
        break;
      case 'mender': this.updateMender(e, p, dt, a, dist, rate, go); break;
      case 'boss': this.updateBoss(e, p, dt, a, dist, go); break;
    }
    for (const o of this.enemies) if (o !== e && !o.dead) { const ox = e.x - o.x, oy = e.y - o.y, od = Math.hypot(ox, oy), min = e.r + o.r; if (od < min && od > 0.01) { mx += (ox / od) * (min - od) * 12; my += (oy / od) * (min - od) * 12; } }
    e.vx = mx; e.vy = my; e.detour -= dt;
    if (!mx && !my) return;
    // An einer Ecke hängen geblieben: kurz dem Entfernungsfeld folgen statt der Luftlinie
    const ox = e.x, oy = e.y; if (this.move(e, mx * dt, my * dt, World.foot(e), e.def.fly) && Math.hypot(e.x - ox, e.y - oy) < Math.hypot(mx, my) * dt * 0.4) e.detour = 0.7;
  }
  /** Heilt den nächsten verletzten Verbündeten und hält Abstand. Allein wehrt er sich schwach. */
  private updateMender(e: Enemy, p: Prey, dt: number, a: number, dist: number, rate: number, go: (a: number, k?: number) => void) {
    let hurt: Enemy | null = null, friend: Enemy | null = null, hd = 190, fd = 1e9;
    for (const o of this.enemies) {
      if (o === e || o.dead || o.type === 'mender' || o.type === 'boss') continue;
      const d = Math.hypot(o.x - e.x, o.y - e.y); if (d < fd) { fd = d; friend = o; } if (o.hp < o.maxHp && d < hd) { hd = d; hurt = o; }
    }
    if (e.state === 'wind') {
      if (e.t > 0) return;
      for (let i = 0, o = R() * TAU; i < 7; i++) this.efire(e, o + (i / 7) * TAU, 100, 8); sfx.enemyShot(); e.state = 'move'; e.cd = 2.2 + R(); return;
    }
    if (hurt) {
      e.link = hurt; hurt.hp = Math.min(hurt.maxHp, hurt.hp + hurt.maxHp * (hurt.elite ? 0.05 : 0.1) * rate * dt);
      if (R() < dt * 12) this.fx.part(hurt.x + (R() - 0.5) * hurt.r * 2, hurt.y - R() * hurt.r * 2, 0, -35, 0.5, 1.8, rgb(e.def.hex), 0, 1);
    }
    const f = hurt ?? friend;
    if (dist < 120) go(a + PI, 1.1); else if (!f) go(this.pathDir(e, p), dist > 170 || !this.sight(e.x, e.y, p.x, p.y) ? 1 : 0.1); else if (Math.hypot(f.x - e.x, f.y - e.y) > 55) go(this.sight(e.x, e.y, f.x, f.y) ? Math.atan2(f.y - e.y, f.x - e.x) : this.pathDir(e, p)); else go(a + (PI / 2) * e.side, 0.4);
    if (!friend && e.cd <= 0 && dist < 220) { e.state = 'wind'; e.t = 0.6 / rate; sfx.warn(); }
  }
  private updateBoss(e: Enemy, p: Prey, dt: number, a: number, dist: number, go: (a: number, k?: number) => void) {
    const f = e.hp / e.maxHp, ph = f < 0.34 ? 2 : f < 0.67 ? 1 : 0, sec = this.run.sector, pale: RGB = [1, 0.42, 0.75];
    e.spin += dt * (e.state === 'pick' ? 14 : 1.2 + ph);
    if (ph > e.phase) {
      e.phase = ph; e.state = 'move'; e.cd = 1.2; this.eshots = []; this.lasers = [];
      this.fx.wave(e.x, e.y - e.r, 18, 420, 2.5); this.fx.shake = 9; this.fx.glitch = 0.7; sfx.boom(); this.onBanner(ph === 1 ? 'EINSATZ ERHÖHT' : 'ALL IN', '', '#ffb020');
      for (let i = 0; i < 2 + ph; i++) this.spawns.push({ x: this.room.center.x + (i - 1) * 60, y: this.room.center.y + 60, t: 0.9, type: ph === 1 ? 'skitter' : 'grunt', elite: false });
    }
    if (e.state === 'move') {
      if (dist > 130) go(a, 1.3); else go(a + (PI / 2) * e.side, 1.1); if (R() < dt * 0.4) e.side *= -1;
      if (e.cd <= 0) { e.state = 'pick'; e.t = 0.75; sfx.tick(); let n = e.pat; while (n === e.pat) n = Math.floor(R() * PATTERNS.length); e.pat = n; }
    } else if (e.state === 'pick') {
      if (e.t > 0) return;
      e.state = 'act'; e.n = 0; e.t = [3.2, 2.2, 3.6, 2.6, 2.4][e.pat];
      if (e.pat === 2) for (let i = 0, n = 3 + (ph > 1 ? 1 : 0); i < n; i++) this.lasers.push({ from: e, a: a + PI / n + (i / n) * TAU, va: (0.55 + ph * 0.12) * e.side * this.espeed, len: 0, w: 6, warn: 0.9, t: 3.4, dmg: 22 });
    } else {
      const before = e.n; e.n += dt; const every = (s: number) => Math.floor(e.n / s) !== Math.floor(before / s);
      if (e.pat === 0 && every(0.085 / (1 + 0.15 * ph))) { const arms = 3 + ph; for (let i = 0; i < arms; i++) this.efire(e, e.n * 2.1 * e.side + (i / arms) * TAU, 105 + sec * 8, 10, { c: i % 2 ? PINK : pale }); sfx.enemyShot(); }
      if (e.pat === 1 && every(0.48)) { const n = 7 + ph * 2; for (let i = 0; i < n; i++) this.efire(e, a + (i - (n - 1) / 2) * 0.15, 175 + sec * 10, 11); sfx.laser(); }
      if (e.pat === 3 && every(0.42)) { for (let i = 0; i < 2 + ph; i++) this.zones.push({ x: p.x + (i ? (R() - 0.5) * 190 : p.vx * 0.5), y: p.y + (i ? (R() - 0.5) * 150 : p.vy * 0.5), r: 32, t: 0.95, dur: 0.95, dmg: 22 }); sfx.warn(); }
      if (e.pat === 4 && every(0.75)) { const n = 20 + ph * 4, o = R() * TAU; for (let i = 0; i < n; i++) if (i % 5) { this.efire(e, o + (i / n) * TAU, 118, 10); this.efire(e, o + ((i + 0.5) / n) * TAU, 84, 10, { c: pale }); } sfx.enemyShot(); }
      if (e.t <= 0) { e.state = 'move'; e.cd = 1.25 - ph * 0.25; }
    }
  }

  // ============================================================ Schritt
  update(real: number) {
    this.time += real; let ts = 1;
    this.stopBudget = this.hitstop > 0 ? Math.max(0, this.stopBudget - real) : Math.min(0.09, this.stopBudget + real * 0.08);
    if (this.hitstop > 0) { this.hitstop -= real; ts = 0.04; } else if (this.slowT > 0) { this.slowT -= real; ts = 0.32; }
    const total = real * ts, n = Math.max(1, Math.ceil(total * 90));
    for (let i = 0; i < n; i++) { this.step(total / n); for (const p of this.players) Object.assign(p.input, { parry: false, dash: false, skill: false, reload: false, swap: false, interact: false }); }
    this.fx.update(total, real); this.camera(real);
    music.flow = Math.max(0, ...this.alive.map((p) => p.flowLv)); music.slow = this.slowT > 0 ? 1 : 0; music.sector = this.run.sector; music.boss = this.room.kind === 'boss' && this.state === 'fight';
    music.intensity += ((this.demo ? 0.35 : this.state === 'fight' ? 0.75 : 0.28) - music.intensity) * Math.min(1, real * 1.5);
    if (this.overT > 0) { this.overT -= real; if (this.overT <= 0) this.onGameOver(); }
  }
  private step(dt: number) {
    if (this.introT > 0) this.introT -= dt;
    if (this.state === 'fight') { this.roomTime += dt; this.run.time += dt; }
    this.fieldT -= dt; if (this.fieldT <= 0) { this.fieldT = 0.18; this.updateField(); }
    // Interaktion zuerst, damit X auf dem Gamepad nicht gleichzeitig nachlädt
    this.near = null; let nd = 1e9;
    for (const p of this.alive) for (const q of this.props) { if (q.used) continue; const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < (q.kind === 'door' ? 26 : 34) && d < nd) { nd = d; this.near = q; this.nearP = p; } }
    if (this.near && this.nearP?.input.interact) { const q = this.near, p = this.nearP; p.input.interact = p.input.reload = false; this.near = null; this.onInteract(q, p); return; }
    for (const p of this.alive) this.updatePlayer(p, dt);
    if (this.alive.length > 1) this.keepTogether(240 * dt);
    if (this.alive.length) for (const e of this.enemies) if (!e.dead) this.updateEnemy(e, dt);
    this.enemies = this.enemies.filter((e) => !e.dead);
    const due = this.spawns.filter((s) => (s.t -= dt) <= 0); if (due.length) { this.spawns = this.spawns.filter((s) => s.t > 0); for (const s of due) this.spawn(s.type, s.x, s.y, s.elite); }
    this.updateEchoes(dt); this.updateShots(dt); this.updateHostile(dt); this.updatePickups(dt); this.updateBarrels(dt);
    for (const q of this.props) q.t += dt;
    if (this.state === 'fight' && !this.enemies.length && !this.spawns.length && this.introT <= 0 && this.alive.length) { if (this.waves.length) this.nextWave(); else this.clearRoom(); }
  }
  /** Koop: niemand verlässt den gemeinsamen Bildschirm */
  private keepTogether(step: number) {
    const [a, b] = this.alive, mx = this.viewW - 70, my = this.viewH - 70;
    for (const [p, q] of [[a, b], [b, a]]) { if (Math.abs(p.x - q.x) > mx) this.move(p, Math.sign(q.x - p.x) * step, 0, p.r, true); if (Math.abs(p.y - q.y) > my) this.move(p, 0, Math.sign(q.y - p.y) * step, p.r, true); }
  }
  private updateBarrels(dt: number) {
    for (const b of this.barrels) {
      if (b.fuse < 0) continue; b.fuse -= dt; if (b.fuse >= 0) continue;
      b.hp = 0; this.explode(b.x, b.y - 8, 58, 46 * HP_GROWTH ** (this.run.level - 1), this.players[0], null, true); this.fx.shake = Math.max(this.fx.shake, 6);
      for (const q of this.alive) if (Math.hypot(q.x - b.x, q.y - b.y) < 46) this.strike(q, 12, true, null, Math.atan2(q.y - b.y, q.x - b.x));
    }
    this.barrels = this.barrels.filter((b) => b.hp > 0);
  }
  private updateShots(dt: number) {
    // Treffer können neue Geschosse erzeugen, die landen in der frischen Liste
    const list = this.shots; this.shots = [];
    for (const s of list) if (this.stepShot(s, dt)) this.shots.push(s);
  }
  private stepShot(s: Shot, dt: number): boolean {
    s.life -= dt; s.t += dt;
    if (s.homing || s.kind === 'ricochet') {
      const t = this.nearest(s.x, s.y, s.kind === 'ricochet' ? 200 : 130, s.hits);
      if (t) { const v = Math.hypot(s.vx, s.vy), a = Math.atan2(s.vy, s.vx), k = s.kind === 'ricochet' ? (s.hits.size ? 30 : 0) : s.homing, na = a + clamp(angDiff(Math.atan2(t.y - t.r - s.y, t.x - s.x), a), -1, 1) * Math.min(1, k * dt); s.vx = Math.cos(na) * v; s.vy = Math.sin(na) * v; }
    }
    const ox = s.x, oy = s.y; s.x += s.vx * dt; s.y += s.vy * dt;
    if (s.kind === 'hole') return this.stepHole(s, dt, ox, oy);
    if (s.kind === 'orb') {
      s.bounce += dt;
      if (s.bounce > 0.17) { s.bounce = 0; const seen = new Set<Enemy>(); for (let i = 0; i < 3; i++) { const t = this.nearest(s.x, s.y, 82, seen); if (!t) break; seen.add(t); this.fx.bolt(s.x, s.y, t.x, t.y - t.r, CYAN); this.hit(t, s.dmg * (1 + s.p.sum('shockAmp') / 100), s.p, { knock: 10, w: s.w, proc: true }); } if (seen.size) sfx.zap(); }
    }
    if (this.at(s.x, s.y + 6) === WALL) {
      if (s.kind !== 'ricochet' && s.kind !== 'orb') { this.fx.sparks(ox, oy, 5, s.c, 120, Math.atan2(-s.vy, -s.vx), 1); if (s.kind === 'rocket') this.explode(ox, oy, 44 * s.size, s.dmg, s.p, s.w); return false; }
      if (this.at(ox, s.y + 6) === WALL) s.vy *= -1; if (this.at(s.x, oy + 6) === WALL) s.vx *= -1; s.x = ox; s.y = oy;
    }
    if (s.life <= 0) { if (s.kind === 'rocket') this.explode(s.x, s.y, 44 * s.size, s.dmg, s.p, s.w); return false; }
    if (s.kind === 'orb') return true;
    const lx = s.x - ox, ly = s.y - oy, L = lx * lx + ly * ly || 1;
    for (const e of this.enemies) {
      if (e.dead || s.hits.has(e)) continue;
      const ey = e.y - e.r, t = clamp(((e.x - ox) * lx + (ey - oy) * ly) / L, 0, 1); if (Math.hypot(ox + lx * t - e.x, oy + ly * t - ey) > e.r + s.r + 1) continue;
      if (s.kind === 'rocket') { this.explode(s.x, s.y, 44 * s.size, s.dmg, s.p, s.w); return false; }
      s.hits.add(e); this.hit(e, s.dmg, s.p, { dir: Math.atan2(s.vy, s.vx), w: s.w, knock: s.kind === 'splinter' ? 10 : 55, crit: s.kind === 'reflect' });
      if (s.kind !== 'ricochet' || s.bounce-- <= 0) return false;
      const n = this.nearest(s.x, s.y, 200, s.hits); if (n) { const a = Math.atan2(n.y - n.r - s.y, n.x - s.x); s.vx = Math.cos(a) * 560; s.vy = Math.sin(a) * 560; } else s.hits = new Set([e]);
      return true;
    }
    for (const b of this.barrels) if (b.fuse < 0 && Math.hypot(b.x - s.x, b.y - 8 - s.y) < 10) { b.fuse = 0.08; return s.kind === 'ricochet'; }
    return true;
  }
  private stepHole(s: Shot, dt: number, ox: number, oy: number): boolean {
    if (s.vx || s.vy) { s.dist -= Math.hypot(s.vx, s.vy) * dt; const wall = this.at(s.x, s.y + 6) === WALL; if (wall) { s.x = ox; s.y = oy; } if (s.dist <= 0 || wall) { s.vx = s.vy = 0; s.life = 1.3; } return true; }
    for (const e of this.enemies) { const dx = s.x - e.x, dy = s.y - e.y + e.r, d = Math.hypot(dx, dy); if (d < 125 && d > 5 && e.type !== 'boss') this.move(e, (dx / d) * 135 * dt, (dy / d) * 135 * dt, World.foot(e), e.def.fly); }
    if (R() < dt * 90) { const a = R() * TAU, d = 50 + R() * 40; this.fx.part(s.x + Math.cos(a) * d, s.y + Math.sin(a) * d, -Math.cos(a) * 170 - Math.sin(a) * 90, -Math.sin(a) * 170 + Math.cos(a) * 90, 0.4, 1.6, s.c, 1, 0.5); }
    if (s.life > 0) return true;
    this.explode(s.x, s.y, 78, s.dmg, s.p, s.w); this.fx.wave(s.x, s.y, 20, 460, 3); return false;
  }
  private updateHostile(dt: number) {
    const keep: EShot[] = [], src = this.eshots;
    for (const b of src) {
      b.life -= dt; if (b.life <= 0) continue; b.x += b.vx * dt; b.y += b.vy * dt;
      if (this.at(b.x, b.y + 6) === WALL) { this.fx.sparks(b.x, b.y, 2, b.c, 70); continue; }
      let gone = false;
      for (const p of this.alive) {
        const d = Math.hypot(p.x - b.x, p.y - 8 - b.y);
        if (d < b.r + 4.5) { if (this.strike(p, b.dmg, false, b.from, Math.atan2(b.vy, b.vx)) === 'hit') gone = true; }
        else if (d < b.r + (p.set3('DASH') ? 20 : 11) && p.sinceDash < 0.2) this.perfect(p);
      }
      if (!gone) keep.push(b);
    }
    if (this.eshots === src) this.eshots = keep; // sonst hat ein Effekt (z. B. Backup) alle Kugeln gelöscht
    this.zones = this.zones.filter((z) => {
      z.t -= dt; if (z.t > 0) return true;
      this.fx.boom(z.x, z.y, z.r, ORANGE); sfx.boom(); this.fx.shake = Math.max(this.fx.shake, 4);
      for (const p of this.alive) if (Math.hypot(p.x - z.x, p.y - z.y) < z.r + 3) this.strike(p, z.dmg, true, null, Math.atan2(p.y - z.y, p.x - z.x));
      return false;
    });
    this.lasers = this.lasers.filter((l) => {
      if (l.from.dead) return false; l.warn -= dt; l.t -= dt;
      const x = l.from.x, y = l.from.y - l.from.r; l.len = this.rayLen(x, y, l.a, 520); if (l.warn > 0) return true;
      l.a += l.va * dt; const ux = Math.cos(l.a), uy = Math.sin(l.a); if (R() < dt * 50) this.fx.sparks(x + ux * l.len, y + uy * l.len, 2, ORANGE, 130, l.a + PI, 1);
      for (const p of this.alive) { const dx = p.x - x, dy = p.y - 8 - y, t = dx * ux + dy * uy; if (t > 0 && t < l.len && Math.abs(dx * uy - dy * ux) < l.w + 4) this.strike(p, l.dmg, true, l.from, l.a); }
      return l.t > 0;
    });
  }
  private updatePickups(dt: number) {
    this.pickups = this.pickups.filter((k) => {
      k.t += dt; const p = this.target(k), dx = p.x - k.x, dy = p.y - 6 - k.y, l = Math.hypot(dx, dy) || 1, want = !p.dead && (k.kind === 'coin' || p.hp < p.maxHp);
      if (want && k.t > 0.45 && (l < 75 || this.state === 'clear')) { const s = Math.min(l / dt, 190 + k.t * 120); k.x += (dx / l) * s * dt; k.y += (dy / l) * s * dt; }
      else if (Math.abs(k.vx) + Math.abs(k.vy) > 1) { const d = Math.exp(-5 * dt); this.move(k, k.vx * dt, k.vy * dt, 2, true); k.vx *= d; k.vy *= d; }
      if (!want || l > 11 || k.t < 0.3) return true;
      if (k.kind === 'coin') { this.run.credits += k.v * p.creditMult; sfx.coin(); } else { p.hp = Math.min(p.maxHp, p.hp + k.v); sfx.heal(); this.fx.text(p.x, p.y - 24, '+' + k.v, GREEN); }
      return false;
    });
  }
  private camera(dt: number) {
    const a = this.alive.length ? this.alive : this.players, solo = this.players.length === 1; let x = 0, y = 0;
    for (const p of a) { const d = p.input.hasAim ? Math.min(p.input.aimDist * 0.22, solo ? 46 : 12) : 10; x += p.x + Math.cos(p.aim) * d; y += p.y - 8 + Math.sin(p.aim) * d; }
    x = x / a.length - this.viewW / 2; y = y / a.length - this.viewH / 2;
    const mg = 52, lim = (v: number, s: number, vs: number) => (s + mg * 2 < vs ? (s - vs) / 2 : clamp(v, -mg, s + mg - vs)), k = 1 - Math.exp(-7 * dt);
    this.camX += (lim(x, this.room.w * T, this.viewW) - this.camX) * k; this.camY += (lim(y, this.room.h * T, this.viewH) - this.camY) * k;
  }
}
