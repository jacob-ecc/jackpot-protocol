import type { RGB } from '../gfx/renderer.ts';
import type { Tag, WeaponClass } from './items.ts';

export type CharId = 'ronin' | 'vektor' | 'joker' | 'nova' | 'dirigent' | 'phantom';
export interface CharDef {
  name: string; role: string; hex: string; hp: number; speed: number; tag: Tag; start: [WeaponClass, WeaponClass];
  parry: number; plays: string; perks: string[];
}
export const CHARS: Record<CharId, CharDef> = {
  ronin: { name: 'RONIN', role: 'Klinge & Parry', hex: '#ff2d55', hp: 110, speed: 128, tag: 'PARRY', start: ['katana', 'pistol'], parry: 1.4,
    plays: 'Geh rein. Jeder Parry macht dich stärker.', perks: ['Parry-Fenster 40 % länger', 'Reflektierte Angriffe +60 % Schaden', 'Kills mit der Klinge laden den Dash auf', 'Schusswaffen −20 % Schaden'] },
  vektor: { name: 'VEKTOR', role: 'Präzision & Nachladen', hex: '#22e6ff', hp: 90, speed: 122, tag: 'CRIT', start: ['smg', 'railgun'], parry: 0.75,
    plays: 'Halte Abstand und triff das Nachladefenster.', perks: ['Perfektes Nachladen stapelt +12 % Schaden (max. 5x)', 'Nachladefenster 35 % größer', '+8 % Crit-Chance', 'Parry-Fenster 25 % kürzer, ein Treffer löscht alle Stapel'] },
  joker: { name: 'JOKER', role: 'Glücksspiel & Chaos', hex: '#ffc531', hp: 85, speed: 130, tag: 'GLÜCK', start: ['shotgun', 'pistol'], parry: 1,
    plays: 'Jedes Magazin ist ein Würfelwurf.', perks: ['Nachladen würfelt: 1 = 60 % Schaden, 6 = 220 % und Explosionen. Klingen würfeln alle 10 s', 'Gewinnbereich am Rad +15 %', 'Startet mit 60 Credits', 'Nur 85 HP'] },
  nova: { name: 'NOVA', role: 'Hitze & Explosionen', hex: '#ff7426', hp: 100, speed: 118, tag: 'BRAND', start: ['smg', 'launcher'], parry: 1,
    plays: 'Heiz dich auf und dashe, bevor du überhitzt.', perks: ['Angriffe erzeugen Hitze: bis zu +50 % Schaden, ab 60 % stecken Treffer Gegner in Brand', 'Dash ab 50 % Hitze: Explosion, die Gegner verletzt und Kugeln löscht', 'Bei 100 % überhitzt du: −10 HP und 1,5 s kein Angriff', 'Etwas langsamer als die anderen'] },
  dirigent: { name: 'DIRIGENT', role: 'Drohnen & Blitze', hex: '#8f7bff', hp: 90, speed: 124, tag: 'SCHOCK', start: ['railgun', 'pistol'], parry: 1,
    plays: 'Deine Drohnen schießen, du gibst den Takt vor.', perks: ['2 Drohnen feuern von selbst, ab Flow 3 sind es 3', 'Parry und Perfect Dodge: Drohnen feuern 4 s lang doppelt so schnell und mit Kettenblitzen', 'Drohnen wachsen mit Protokollen und Schadens-Chips', 'Eigene Waffen −20 % Schaden'] },
  phantom: { name: 'PHANTOM', role: 'Täuschung & Hinterhalt', hex: '#35ffb0', hp: 75, speed: 134, tag: 'DASH', start: ['katana', 'smg'], parry: 1,
    plays: 'Zuschlagen, verschwinden, zuschlagen.', perks: ['Zwei Dash-Ladungen', 'Der erste Treffer nach einem Dash ist immer kritisch und macht +30 % Schaden', 'Dash hinterlässt alle 3 s ein Echo: Es lockt Gegner an und explodiert (Bosse fallen nicht darauf herein)', 'Nur 75 HP'] },
};
export const CHAR_KEYS = Object.keys(CHARS) as CharId[];
export const DIE = [0.6, 0.85, 1.05, 1.3, 1.6, 2.2];

export interface Difficulty { name: string; hex: string; desc: string; dmg: number; speed: number; rate: number; count: number; score: number }
// Beeinflusst bewusst nie Drop-Chancen oder Gewinnbereiche.
export const DIFFICULTIES: Difficulty[] = [
  { name: 'BOOT', hex: '#35ff8a', desc: 'Zum Lernen. Weniger Schaden, langsamere Gegner.', dmg: 0.6, speed: 0.85, rate: 0.85, count: 0.85, score: 0.6 },
  { name: 'ONLINE', hex: '#22e6ff', desc: 'So ist das Spiel gedacht.', dmg: 1, speed: 1, rate: 1, count: 1, score: 1 },
  { name: 'OVERDRIVE', hex: '#ffb020', desc: 'Schnellere Gegner, mehr Druck, 50 % mehr Schaden.', dmg: 1.5, speed: 1.12, rate: 1.2, count: 1.2, score: 1.7 },
  { name: 'BLACKOUT', hex: '#ff2348', desc: 'Doppelter Schaden. Nur Flow rettet dich.', dmg: 2, speed: 1.25, rate: 1.4, count: 1.4, score: 2.8 },
];

export type RuneId = 'chip' | 'crate' | 'hp' | 'credits' | 'revive' | 'flow' | 'dash';
/** malus = Score-Abzug in Sektor 1 in Prozent. In Sektor 2 gilt die Hälfte, ab Sektor 3 nichts mehr. */
export const RUNES: Record<RuneId, { name: string; desc: string; cost: number; malus: number }> = {
  credits: { name: 'Schwarzgeld', desc: 'Starte mit 100 Credits', cost: 30, malus: 5 },
  hp: { name: 'Nanohülle', desc: '+25 max. HP', cost: 50, malus: 7 },
  flow: { name: 'Warmstart', desc: 'Jeder Raum beginnt mit Flow-Stufe 1', cost: 70, malus: 8 },
  chip: { name: 'Vorsprung', desc: 'Starte mit einem zufälligen Chip', cost: 90, malus: 9 },
  dash: { name: 'Zusatztank', desc: '+1 Dash-Ladung', cost: 130, malus: 11 },
  crate: { name: 'Erbstück', desc: 'Im ersten Raum steht eine zusätzliche Waffenkiste', cost: 150, malus: 11 },
  revive: { name: 'Backup', desc: 'Einmal pro Run mit 40 % HP zurückkehren', cost: 220, malus: 14 },
};
export const RUNE_KEYS = Object.keys(RUNES) as RuneId[];
export const RUNE_SLOTS = 2;
export function runeMult(runes: RuneId[], sector: number): number {
  const sum = runes.reduce((a, r) => a + RUNES[r].malus, 0);
  return 1 - (sum / 100) * [1, 0.5, 0][Math.min(2, sector)];
}

export interface SectorDef { name: string; a: RGB; b: RGB; ah: string; bh: string; ambient: RGB; floor: string[] }
export const SECTORS: SectorDef[] = [
  { name: 'NEON-DOCKS', a: [0.08, 0.85, 1], b: [1, 0.12, 0.55], ah: '#16dcff', bh: '#ff2090', ambient: [0.2, 0.21, 0.36], floor: ['#262b47', '#2b3050', '#222741', '#2f3558'] },
  { name: 'CHROM-MARKT', a: [1, 0.55, 0.1], b: [0.6, 0.2, 1], ah: '#ff9a20', bh: '#a040ff', ambient: [0.28, 0.2, 0.3], floor: ['#3a2a3c', '#413043', '#332536', '#4a3649'] },
  { name: 'DAS HAUS', a: [1, 0.1, 0.25], b: [1, 0.75, 0.2], ah: '#ff2348', bh: '#ffc030', ambient: [0.3, 0.17, 0.22], floor: ['#34202e', '#3b2534', '#2d1b28', '#452c3c'] },
];

export type EnemyType = 'skitter' | 'grunt' | 'orbiter' | 'lancer' | 'brute' | 'mortar' | 'mender' | 'boss';
export interface EnemyDef { hp: number; r: number; speed: number; cost: number; score: number; credits: number; fly: boolean; fps: number; hex: string; from: number }
/** HP-Wachstum der Gegner pro Level */
export const HP_GROWTH = 1.28;
export const ENEMIES: Record<EnemyType, EnemyDef> = {
  skitter: { hp: 32, r: 7, speed: 92, cost: 1, score: 50, credits: 2, fly: false, fps: 14, hex: '#ff2348', from: 0 },
  grunt: { hp: 48, r: 7, speed: 52, cost: 1.6, score: 80, credits: 3, fly: false, fps: 7, hex: '#ff4d7a', from: 0 },
  orbiter: { hp: 66, r: 9, speed: 34, cost: 2.6, score: 130, credits: 5, fly: true, fps: 12, hex: '#ff3df0', from: 1 },
  lancer: { hp: 52, r: 7, speed: 46, cost: 2.4, score: 140, credits: 5, fly: false, fps: 4, hex: '#ffa030', from: 2 },
  brute: { hp: 190, r: 12, speed: 46, cost: 4.5, score: 260, credits: 10, fly: false, fps: 6, hex: '#ff6a2f', from: 3 },
  mortar: { hp: 78, r: 9, speed: 30, cost: 3, score: 170, credits: 6, fly: false, fps: 3, hex: '#ff9040', from: 4 },
  mender: { hp: 44, r: 8, speed: 60, cost: 2.4, score: 190, credits: 6, fly: true, fps: 8, hex: '#b8ff4d', from: 5 },
  boss: { hp: 5200, r: 22, speed: 40, cost: 0, score: 4000, credits: 120, fly: true, fps: 3, hex: '#ffb020', from: 99 },
};
