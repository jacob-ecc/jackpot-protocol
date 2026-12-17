import type { CharId, RuneId } from './game/data.ts';

export interface ScoreEntry { score: number; char: string; diff: number; seed: string; daily: boolean; coop: boolean; sector: number; room: number; date: string; won: boolean }
export interface Settings { sfx: number; music: number; shake: number; flashes: number; crt: number; fps: number }
interface Save { v: 1; shards: number; runes: RuneId[]; loadout: RuneId[]; scores: ScoreEntry[]; settings: Settings; lastChar: CharId; lastDiff: number; seenHelp: boolean }

const KEY = 'jackpot-protocol';
const fresh = (): Save => ({ v: 1, shards: 0, runes: [], loadout: [], scores: [], settings: { sfx: 0.7, music: 0.55, shake: 1, flashes: 1, crt: 1, fps: 0 }, lastChar: 'ronin', lastDiff: 1, seenHelp: false });

function load(): Save {
  const f = fresh();
  try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (s?.v === 1) return { ...f, ...s, settings: { ...f.settings, ...s.settings } }; } catch { /* defekter Spielstand: neu beginnen */ }
  return f;
}
export const save = load();
export function persist() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* z. B. privater Modus */ } }

/** Trägt den Lauf ein und liefert den Platz innerhalb seiner Kategorie (Daily bzw. frei). */
export function addScore(e: ScoreEntry): number {
  save.scores.push(e); save.scores.sort((a, b) => b.score - a.score);
  const same = (x: ScoreEntry) => x.coop === e.coop && (e.daily ? x.seed === e.seed : !x.daily);
  const rank = save.scores.filter(same).indexOf(e) + 1;
  save.scores = save.scores.slice(0, 200); persist();
  return rank;
}
