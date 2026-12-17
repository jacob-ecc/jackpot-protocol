// Deterministischer Zufall. Jeder Bereich (Map, Loot, Gegner) bekommt einen eigenen Strom,
// damit z. B. ein zusätzlicher Schuss niemals das Loot oder die Map verändert.

export function hash32(s: string, h = 0x811c9dc5): number {
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export class Rng {
  private a: number; private b: number; private c: number; private d = 1;
  constructor(seed: string) {
    this.a = hash32(seed, 0x9e3779b9);
    this.b = hash32(seed, 0x243f6a88);
    this.c = hash32(seed, 0xb7e15162);
    for (let i = 0; i < 12; i++) this.next();
  }
  /** sfc32, liefert [0, 1) */
  next(): number {
    const t = (((this.a + this.b) | 0) + this.d) | 0;
    this.d = (this.d + 1) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = (this.c << 21) | (this.c >>> 11);
    this.c = (this.c + t) | 0;
    return (t >>> 0) / 4294967296;
  }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
  int(a: number, b: number) { return Math.floor(this.range(a, b + 1)); }
  chance(p: number) { return this.next() < p; }
  pick<T>(arr: readonly T[]): T { return arr[Math.floor(this.next() * arr.length)]; }
  /** Standardnormalverteilung (Box-Muller) */
  normal(): number {
    const u = 1 - this.next(), v = this.next();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
  uuid(): string {
    let s = '';
    for (let i = 0; i < 32; i++) {
      if (i === 8 || i === 12 || i === 16 || i === 20) s += '-';
      const n = i === 12 ? 4 : i === 16 ? 8 + Math.floor(this.next() * 4) : Math.floor(this.next() * 16);
      s += n.toString(16);
    }
    return s;
  }
}

export function randomSeed(): string {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const r = crypto.getRandomValues(new Uint32Array(8));
  return Array.from(r, (n) => abc[n % abc.length]).join('');
}

export function dailySeed(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `DAILY-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
