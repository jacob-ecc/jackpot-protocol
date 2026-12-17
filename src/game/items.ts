import { Rng } from '../core/rng.ts';

// ---------------------------------------------------------------- Item-Mathematik
// Alles an einem Item folgt aus (UUID, Level, Boost). Gleiche UUID + gleiches Level = gleiches Item.

export const LEVEL_GROWTH = 1.15;
export const SIGMA = 0.18;
export const Z_MIN = -3;
export const Z_MAX = 5;

export const power = (level: number, z: number) => LEVEL_GROWTH ** (level - 1) * (1 + SIGMA * z);

export const RARITIES = [
  { name: 'Standard', min: -Infinity, color: '#9fb4c8' },
  { name: 'Verbessert', min: 0.5, color: '#3dff9a' },
  { name: 'Selten', min: 1.28, color: '#2fb8ff' },
  { name: 'Episch', min: 1.88, color: '#c04dff' },
  { name: 'Legendär', min: 2.58, color: '#ffb020' },
  { name: 'GLITCHED', min: 4, color: '#ff2fa0' },
] as const;

export function rarityOf(z: number): number {
  let r = 0;
  for (let i = 0; i < RARITIES.length; i++) if (z >= RARITIES[i].min) r = i;
  return r;
}

/** Wahrscheinlichkeit, mindestens diesen z-Wert zu würfeln (für die "Top x %"-Anzeige). */
export function tail(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804014327 * Math.exp((-z * z) / 2);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z >= 0 ? p : 1 - p;
}

// ---------------------------------------------------------------- Farben (Protokolle)
export type Color = 'rot' | 'violett' | 'cyan';
export const COLORS: Record<Color, { name: string; hex: string; desc: string }> = {
  rot: { name: 'GEWALT', hex: '#ff3b5c', desc: '+15 % Schaden für rote Waffen, +8 max. HP' },
  violett: { name: 'PRÄZISION', hex: '#b45cff', desc: '+15 % Schaden für violette Waffen, +2 % Crit' },
  cyan: { name: 'TEMPO', hex: '#22e6ff', desc: '+15 % Schaden für cyane Waffen, +2 % Lauftempo' },
};
export const COLOR_KEYS = Object.keys(COLORS) as Color[];

// ---------------------------------------------------------------- Waffenklassen
export type WeaponClass = 'pistol' | 'smg' | 'shotgun' | 'railgun' | 'katana' | 'launcher';
export interface WeaponDef {
  name: string; color: Color; dmg: number; rate: number; mag: number; reload: number;
  spread: number; speed: number; pellets: number; pierce: number; range: number;
  kick: number; skill: string; skillDesc: string; skillCd: number; models: string[];
}
export const WEAPONS: Record<WeaponClass, WeaponDef> = {
  pistol: { name: 'Pistole', color: 'violett', dmg: 15, rate: 5, mag: 12, reload: 1.0, spread: 0.03, speed: 460, pellets: 1, pierce: 0, range: 420, kick: 1.2,
    skill: 'Querschläger', skillDesc: 'Schuss, der zwischen 6 Gegnern springt', skillCd: 5, models: ['Nadel', 'Vesper', 'Kobra', 'Echo-9'] },
  smg: { name: 'SMG', color: 'cyan', dmg: 7.5, rate: 13, mag: 38, reload: 1.35, spread: 0.11, speed: 430, pellets: 1, pierce: 0, range: 330, kick: 0.7,
    skill: 'Tesla-Orb', skillDesc: 'Langsame Kugel, die alles in der Nähe schockt', skillCd: 7, models: ['Hornisse', 'Zikade', 'Taktgeber', 'Rausch'] },
  shotgun: { name: 'Shotgun', color: 'rot', dmg: 8.5, rate: 1.6, mag: 6, reload: 1.5, spread: 0.36, speed: 400, pellets: 8, pierce: 0, range: 150, kick: 4,
    skill: 'Druckwelle', skillDesc: 'Löscht Kugeln vor dir und schleudert dich zurück', skillCd: 5.5, models: ['Abriss', 'Donner', 'Türöffner', 'Brecher'] },
  railgun: { name: 'Railgun', color: 'violett', dmg: 62, rate: 1.35, mag: 5, reload: 1.7, spread: 0, speed: 1500, pellets: 1, pierce: 99, range: 620, kick: 4,
    skill: 'Überladung', skillDesc: 'Breiter Strahl durch den ganzen Raum', skillCd: 7, models: ['Lanze', 'Horizont', 'Nullpunkt', 'Urteil'] },
  katana: { name: 'Klinge', color: 'cyan', dmg: 27, rate: 3.1, mag: 0, reload: 0, spread: 1.0, speed: 0, pellets: 1, pierce: 99, range: 42, kick: 1.4,
    skill: 'Blitzschnitt', skillDesc: 'Dash-Schnitt durch alle Gegner, unverwundbar', skillCd: 4, models: ['Kage', 'Monofil', 'Seidenriss', 'Mondschnitt'] },
  launcher: { name: 'Launcher', color: 'rot', dmg: 42, rate: 1.4, mag: 4, reload: 1.9, spread: 0.03, speed: 260, pellets: 1, pierce: 0, range: 360, kick: 4,
    skill: 'Singularität', skillDesc: 'Saugt Gegner an und implodiert', skillCd: 8, models: ['Komet', 'Krater', 'Supernova', 'Amboss'] },
};
export const WEAPON_KEYS = Object.keys(WEAPONS) as WeaponClass[];

export type AffixId = 'crit' | 'critDmg' | 'rate' | 'mag' | 'shock' | 'burn' | 'skill' | 'credits';
export const AFFIXES: Record<AffixId, { base: number; text: (v: number) => string }> = {
  crit: { base: 10, text: (v) => `+${v} % Crit-Chance` },
  critDmg: { base: 35, text: (v) => `+${v} % Crit-Schaden` },
  rate: { base: 12, text: (v) => `+${v} % Angriffstempo` },
  mag: { base: 30, text: (v) => `+${v} % Magazin & Nachladen` },
  shock: { base: 12, text: (v) => `${v} % Schock-Chance` },
  burn: { base: 15, text: (v) => `${v} % Brand-Chance` },
  skill: { base: 22, text: (v) => `${v} % schnellerer Skillshot` },
  credits: { base: 20, text: (v) => `+${v} % Credits` },
};

export type PerkId = 'split' | 'boom' | 'chain' | 'homing' | 'twin' | 'vampire' | 'giant';
export const PERKS: Record<PerkId, { name: string; desc: string }> = {
  split: { name: 'FRAKTAL', desc: 'Treffer zersplittern in 3 Geschosse' },
  boom: { name: 'NITRO-KERN', desc: 'Jeder Treffer explodiert' },
  chain: { name: 'GEWITTERFRONT', desc: 'Jeder Treffer löst Kettenblitze aus' },
  homing: { name: 'AIMBOT', desc: 'Angriffe suchen ihr Ziel, +15 % Schaden' },
  twin: { name: 'DOPPELLÄUFER', desc: 'Jeder Angriff wird verdoppelt' },
  vampire: { name: 'BLUTVERTRAG', desc: '1,5 % des Schadens heilt dich' },
  giant: { name: 'ÜBERGRÖSSE', desc: 'Riesige Angriffe, +35 % Schaden' },
};

export type CurseId = 'brittle' | 'slowdash' | 'haste' | 'tax';
export const CURSES: Record<CurseId, { name: string; desc: string }> = {
  brittle: { name: 'SPRÖDE', desc: 'Du nimmst 30 % mehr Schaden' },
  slowdash: { name: 'BLEIFÜSSE', desc: 'Dash lädt 40 % langsamer' },
  haste: { name: 'ALARMSIGNAL', desc: 'Gegner sind 15 % schneller' },
  tax: { name: 'SCHULDEN', desc: 'Du erhältst 40 % weniger Credits' },
};

export interface Weapon {
  kind: 'weapon'; uuid: string; level: number; boost: number; z: number; rarity: number;
  cls: WeaponClass; colors: Color[]; name: string; dmg: number;
  affixes: { id: AffixId; v: number }[]; perk?: PerkId; curse?: CurseId;
}
export interface WeaponOpts { cls?: WeaponClass; boost?: number; curse?: boolean }

export function makeWeapon(uuid: string, level: number, o: WeaponOpts = {}): Weapon {
  const r = new Rng(uuid);
  const boost = o.boost ?? 0;
  // Reihenfolge der Würfe ist Teil des Item-Formats: nur hinten anhängen, nie umsortieren.
  const z = Math.max(Z_MIN, Math.min(Z_MAX, r.normal() + boost));
  const rolled = r.pick(WEAPON_KEYS);
  const cls = o.cls ?? rolled;
  const def = WEAPONS[cls];
  const rarity = rarityOf(z);
  const model = r.pick(def.models);
  const colors: Color[] = [def.color];
  const second = r.pick(COLOR_KEYS);
  if (r.chance(0.22) && second !== def.color) colors.push(second);
  const pool = r.shuffle((Object.keys(AFFIXES) as AffixId[]).filter((a) => cls !== 'katana' || a !== 'mag'));
  const affixes = pool.slice(0, Math.min(4, rarity)).map((id) => ({ id, v: Math.round(AFFIXES[id].base * r.range(0.75, 1.25) * (1 + 0.1 * rarity)) }));
  const perkRoll = r.pick(Object.keys(PERKS) as PerkId[]);
  const curseRoll = r.pick(Object.keys(CURSES) as CurseId[]);
  const suffix = uuid.slice(0, 4).toUpperCase();
  return {
    kind: 'weapon', uuid, level, boost, z, rarity, cls, colors, name: `${model} ${suffix}`,
    dmg: def.dmg * power(level, z), affixes,
    perk: rarity >= 4 ? perkRoll : undefined, curse: o.curse ? curseRoll : undefined,
  };
}

// ---------------------------------------------------------------- Chips (Buffs)
export type Tag = 'CRIT' | 'SCHOCK' | 'BRAND' | 'DASH' | 'PARRY' | 'GLÜCK' | 'CORE';
export const TAGS: Record<Tag, { hex: string; bonus: string }> = {
  CRIT: { hex: '#ffe14d', bonus: '25 % deiner Crits treffen doppelt so hart' },
  SCHOCK: { hex: '#4dd8ff', bonus: 'Blitze springen auf 3 weitere Ziele' },
  BRAND: { hex: '#ff7a2f', bonus: 'Brennende Gegner stecken andere an' },
  DASH: { hex: '#35ffb0', bonus: 'Dash lädt 30 % schneller, Perfect Dodge ist leichter' },
  PARRY: { hex: '#f4f7ff', bonus: 'Reflektierte Angriffe treffen doppelt so hart' },
  'GLÜCK': { hex: '#ffb020', bonus: '3 % Chance auf einen Jackpot-Treffer (x7)' },
  CORE: { hex: '#ff4d88', bonus: '+20 % Schaden und +20 max. HP' },
};

export type ChipId =
  | 'critChance' | 'critDmg' | 'critSplinter' | 'shockChance' | 'shockDash' | 'shockAmp'
  | 'burnChance' | 'burnBoom' | 'burnAmp' | 'dashCharge' | 'dashDmg' | 'dashRate'
  | 'parryNova' | 'parryHeal' | 'parryWindow' | 'wheel' | 'credits' | 'hoard' | 'double'
  | 'hp' | 'lifesteal' | 'rate' | 'dmg' | 'mag' | 'glass' | 'flow';
export const CHIPS: Record<ChipId, { name: string; tag: Tag; base: number; text: (v: number) => string }> = {
  critChance: { name: 'Zielhilfe', tag: 'CRIT', base: 12, text: (v) => `+${v} % Crit-Chance` },
  critDmg: { name: 'Overkill.exe', tag: 'CRIT', base: 45, text: (v) => `+${v} % Crit-Schaden` },
  critSplinter: { name: 'Splitterkern', tag: 'CRIT', base: 35, text: (v) => `Crits verschießen 2 Splitter mit ${v} % Schaden` },
  shockChance: { name: 'Teslaspule', tag: 'SCHOCK', base: 18, text: (v) => `${v} % Chance auf Kettenblitz (50 % Schaden)` },
  shockDash: { name: 'Stromschlag', tag: 'SCHOCK', base: 30, text: (v) => `Dash entlädt Blitze mit ${v} Grundschaden` },
  shockAmp: { name: 'Überspannung', tag: 'SCHOCK', base: 55, text: (v) => `Blitze machen +${v} % Schaden` },
  burnChance: { name: 'Thermit', tag: 'BRAND', base: 24, text: (v) => `${v} % Chance auf Brand (90 % Schaden in 3 s)` },
  burnBoom: { name: 'Kettenreaktion', tag: 'BRAND', base: 25, text: (v) => `Brennende Gegner explodieren beim Tod (${v} % ihrer HP)` },
  burnAmp: { name: 'Brandbeschleuniger', tag: 'BRAND', base: 28, text: (v) => `+${v} % Schaden gegen brennende Gegner` },
  dashCharge: { name: 'Doppelsprung', tag: 'DASH', base: 10, text: (v) => `+1 Dash-Ladung, Dash lädt ${v} % schneller` },
  dashDmg: { name: 'Schnittkante', tag: 'DASH', base: 40, text: (v) => `Dash verletzt Gegner (${v} Grundschaden)` },
  dashRate: { name: 'Nachbrenner', tag: 'DASH', base: 35, text: (v) => `Nach einem Dash 1,5 s lang +${v} % Angriffstempo` },
  parryNova: { name: 'Echo-Schild', tag: 'PARRY', base: 65, text: (v) => `Parry löst eine Nova aus (${v} Grundschaden)` },
  parryHeal: { name: 'Rückkopplung', tag: 'PARRY', base: 4, text: (v) => `Parry heilt ${v} HP` },
  parryWindow: { name: 'Reflexchip', tag: 'PARRY', base: 35, text: (v) => `Parry-Fenster ${v} % länger` },
  wheel: { name: 'Gezinkt', tag: 'GLÜCK', base: 14, text: (v) => `Gewinnbereich am Rad ${v} % größer` },
  credits: { name: 'Skimmer', tag: 'GLÜCK', base: 30, text: (v) => `+${v} % Credits` },
  hoard: { name: 'Hochstapler', tag: 'GLÜCK', base: 40, text: (v) => `+1 % Schaden je 10 Credits (max. ${v} %)` },
  double: { name: 'Doppelgänger', tag: 'GLÜCK', base: 20, text: (v) => `${v} % Chance auf ein zweites Item aus Kisten` },
  hp: { name: 'Titanplatte', tag: 'CORE', base: 25, text: (v) => `+${v} max. HP, heilt dich darum` },
  lifesteal: { name: 'Blutlinie', tag: 'CORE', base: 12, text: (v) => `${v} % Chance, bei einem Kill 5 HP zu heilen` },
  rate: { name: 'Übertakter', tag: 'CORE', base: 14, text: (v) => `+${v} % Angriffstempo` },
  dmg: { name: 'Rohgewalt', tag: 'CORE', base: 15, text: (v) => `+${v} % Schaden` },
  mag: { name: 'Speicherbank', tag: 'CORE', base: 35, text: (v) => `+${v} % Magazin & Nachladen` },
  glass: { name: 'Glaskanone', tag: 'CRIT', base: 45, text: (v) => `+${v} % Schaden, aber −25 % max. HP` },
  flow: { name: 'Tunnelblick', tag: 'PARRY', base: 40, text: (v) => `Flow sinkt ${v} % langsamer` },
};
export const CHIP_KEYS = Object.keys(CHIPS) as ChipId[];

export interface Chip { kind: 'chip'; uuid: string; id: ChipId; z: number; rarity: number; v: number; name: string }
export function makeChip(uuid: string): Chip {
  const r = new Rng(uuid);
  const z = Math.max(Z_MIN, Math.min(Z_MAX, r.normal()));
  const id = r.pick(CHIP_KEYS);
  const d = CHIPS[id];
  return { kind: 'chip', uuid, id, z, rarity: rarityOf(z), v: Math.max(1, Math.round(d.base * (1 + 0.22 * z))), name: d.name };
}

export type Item = Weapon | Chip;

/** Zieht n Items und behält das beste. So sind gute Kisten besser, ohne die Normalverteilung zu verbiegen. */
export function bestOf<T extends Item>(n: number, make: () => T): T {
  let best = make();
  for (let i = 1; i < n; i++) { const c = make(); if (c.z > best.z) best = c; }
  return best;
}

export function priceOf(it: Item, level: number): number {
  const base = it.kind === 'weapon' ? 55 : 48;
  const lvl = it.kind === 'weapon' ? it.level : level;
  return Math.round(base * 1.13 ** (lvl - 1) * (1 + 0.35 * it.rarity));
}
