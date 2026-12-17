import { Rng } from '../core/rng.ts';
import { DIFFICULTIES, runeMult, type CharId, type Difficulty, type RuneId } from './data.ts';
import { bestOf, makeChip, makeWeapon, type Chip, type Item, type Weapon, type WeaponClass } from './items.ts';
import type { RoomKind } from './rooms.ts';

export type Reward = 'chest' | 'chip' | 'scroll' | 'credit' | 'heal' | 'elite' | 'corrupt' | 'shop' | 'casino' | 'boss' | 'next';
export interface DoorChoice { reward: Reward; kind: RoomKind }
export const REWARD_INFO: Record<Reward, { name: string; hex: string; icon: string }> = {
  chest: { name: 'WAFFENKISTE', hex: '#22e6ff', icon: 'i_chest' }, chip: { name: 'CHIP', hex: '#35ff8a', icon: 'i_chip' }, scroll: { name: 'PROTOKOLL', hex: '#b45cff', icon: 'i_scroll' },
  credit: { name: 'CREDITS', hex: '#ffc531', icon: 'i_credit' }, heal: { name: 'REPARATUR', hex: '#35ff8a', icon: 'i_heal' }, elite: { name: 'ELITE', hex: '#ff2348', icon: 'i_elite' },
  corrupt: { name: 'KORRUPT', hex: '#ff2fa0', icon: 'i_corrupt' }, shop: { name: 'MARKT', hex: '#ff2fa0', icon: 'i_shop' }, casino: { name: 'CASINO', hex: '#ffb020', icon: 'i_casino' }, boss: { name: 'BOSS', hex: '#ff2348', icon: 'i_boss' }, next: { name: 'WEITER', hex: '#22e6ff', icon: 'i_scroll' },
};
export const ROOMS_PER_SECTOR = 6;
export const SECTOR_COUNT = 3;

export interface RunConfig { seed: string; daily: boolean; difficulty: number; runes: RuneId[]; chars: CharId[] }

/** Zustand eines Laufs: Fortschritt, Geld, Punkte und alle Zufallsströme außerhalb des Kampfes. */
export class Run {
  cfg: RunConfig; diff: Difficulty;
  sector = 0; index = 0; reward: Reward = 'chest';
  credits = 0; score = 0; kills = 0; rooms = 0; bosses = 0; time = 0; bestFlow = 0; hits = 0;
  bestItem: Item | null = null; revives = 0; won = false;
  private counters: Record<string, number> = {};

  constructor(cfg: RunConfig) {
    this.cfg = cfg; this.diff = DIFFICULTIES[cfg.difficulty];
    if (cfg.runes.includes('credits')) this.credits += 100;
    if (cfg.chars.includes('joker')) this.credits += 60;
    if (cfg.runes.includes('revive')) this.revives = 1;
  }
  get level() { return 1 + this.sector * 3 + Math.floor(this.index / 2.4); }
  get runeMult() { return runeMult(this.cfg.runes, this.sector); }
  /** Map und Gegner: kommen immer aus dem Seed */
  mapRng(what: string) { return new Rng(`${this.cfg.seed}:${this.sector}:${this.index}:${what}`); }
  /** Loot: in der Daily Challenge aus dem Seed, sonst bei jedem Lauf neu. Der Schlüssel macht die Reihenfolge egal. */
  lootRng(what: string) {
    if (!this.cfg.daily) return new Rng(crypto.getRandomValues(new Uint32Array(4)).join('-'));
    const key = `${this.sector}:${this.index}:${what}`, n = (this.counters[key] = (this.counters[key] ?? 0) + 1);
    return new Rng(`${this.cfg.seed}:loot:${key}:${n}`);
  }
  weapon(r: Rng, rolls = 1, o: { level?: number; curse?: boolean; boost?: number; cls?: WeaponClass } = {}): Weapon {
    return bestOf(rolls, () => makeWeapon(r.uuid(), o.level ?? this.level, o));
  }
  chip(r: Rng, rolls = 1): Chip { return bestOf(rolls, () => makeChip(r.uuid())); }
  chipChoices(r: Rng, rolls = 1): Chip[] {
    const out: Chip[] = [];
    while (out.length < 3) { const c = this.chip(r, rolls); if (!out.some((o) => o.id === c.id)) out.push(c); }
    return out;
  }
  doors(): DoorChoice[] {
    const r = this.mapRng('doors'), next = this.index + 1;
    if (next === ROOMS_PER_SECTOR) return [{ reward: 'boss', kind: 'boss' }];
    if (next > ROOMS_PER_SECTOR) return [{ reward: 'next', kind: 'fight' }];
    const pool: Reward[] = r.shuffle(['chest', 'chest', 'chip', 'chip', 'scroll', 'scroll', 'credit', 'heal', 'corrupt']);
    if (next >= 2) pool.unshift(r.pick(['elite', 'casino', 'shop'] as Reward[]));
    if (next === 2) pool.unshift('casino');
    if (next === ROOMS_PER_SECTOR - 1) pool.unshift('shop', 'casino');
    const calm = (x: Reward) => x === 'shop' || x === 'casino', picks: Reward[] = [];
    // Nach Markt oder Casino folgt immer ein Kampf
    for (const p of pool) if (!(calm(p) && calm(this.reward)) && !picks.includes(p) && picks.length < 3) picks.push(p);
    return r.shuffle(picks).map((reward) => ({ reward, kind: reward === 'shop' ? 'shop' : reward === 'casino' ? 'casino' : reward === 'elite' || reward === 'corrupt' ? 'elite' : 'fight' }));
  }
  enter(d: DoorChoice) {
    this.index++; this.reward = d.reward === 'next' ? 'chest' : d.reward;
    if (this.index > ROOMS_PER_SECTOR) { this.index = 0; this.sector++; }
  }
  note(it: Item) { if (!this.bestItem || it.z > this.bestItem.z) this.bestItem = it; }
}

/** Splitter: Meta-Währung für Runen */
export const shardsFor = (run: Run) => Math.floor(run.score / 1500) + run.rooms * 3 + run.bosses * 20;
