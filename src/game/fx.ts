// Reine Optik: Partikel, Druckwellen, Strahlen, Lichter, Schadenszahlen. Hat nie Einfluss auf das Gameplay.
import type { RGB } from '../gfx/renderer.ts';
import type { Sprite } from '../gfx/art.ts';

// Partikel leben auf der Grafikkarte: Die CPU schreibt nur die Startwerte in einen Ringpuffer,
// Flugbahn, Abprallen und Verblassen berechnet der Shader aus dem Alter. Tausende kosten so fast nichts.
// Felder: x y vx vy | Geburt Lebensdauer Größe Bremsung | Art z vz - | r g b -
export const P_STRIDE = 16, P_MAX = 16384;
/** 0 = Glut/Rauch, 1 = Funke, 2 = leuchtendes Bruchstück, 3 = beleuchtetes Bruchstück */
export type PartKind = 0 | 1 | 2 | 3;
const pool = new Float32Array(P_MAX * P_STRIDE);
export interface Beam { x: number; y: number; x2: number; y2: number; w: number; c: RGB; t: number; max: number; jag?: boolean }
export interface Text { x: number; y: number; vy: number; s: string; c: RGB; t: number; max: number; scale: number }
export interface Flash { x: number; y: number; r: number; c: RGB; k: number; t: number; max: number }
export interface Slash { x: number; y: number; a: number; r: number; c: RGB; t: number; max: number; flip: boolean }
export interface Ghost { s: Sprite; x: number; y: number; flip: boolean; c: RGB; t: number; max: number }
export interface Wave { x: number; y: number; r: number; s: number; v: number; d: number }
export interface Stain { x: number; y: number; r: number; c: RGB; t: number }

const R = Math.random;
export class Fx {
  parts = pool; clock = 0; head = 0; used = 0; total = 0; lastDeath = 0; beams: Beam[] = []; texts: Text[] = []; flashes: Flash[] = []; slashes: Slash[] = []; ghosts: Ghost[] = []; waves: Wave[] = []; stains: Stain[] = [];
  shake = 0; aberration = 0; glitch = 0; flash: [number, number, number] = [0, 0, 0]; hurt = 0;

  part(x: number, y: number, vx: number, vy: number, life: number, size: number, c: RGB, kind: PartKind = 0, drag = 3, z = 0, vz = 0) {
    const d = this.parts; let i = this.head * P_STRIDE; this.head = (this.head + 1) % P_MAX; this.total++; if (this.used < P_MAX) this.used++;
    d[i++] = x; d[i++] = y; d[i++] = vx; d[i++] = vy; d[i++] = this.clock; d[i++] = life; d[i++] = size; d[i++] = drag; d[i++] = kind; d[i++] = z; d[i++] = vz; i++; d[i++] = c[0]; d[i++] = c[1]; d[i] = c[2];
    if (this.clock + life > this.lastDeath) this.lastDeath = this.clock + life;
  }
  sparks(x: number, y: number, n: number, c: RGB, speed = 180, dir?: number, cone = 0.7) {
    for (let i = 0; i < n; i++) { const a = dir === undefined ? R() * 6.283 : dir + (R() - 0.5) * 2 * cone, s = speed * (0.3 + R() * 0.9); this.part(x, y, Math.cos(a) * s, Math.sin(a) * s, 0.15 + R() * 0.35, 1 + R() * 1.4, c, 1, 4); }
  }
  /** Zerlegt ein Sprite in seine eigenen Pixel */
  shatter(s: Sprite, x: number, y: number, dir: number, force: number, scale = 1) {
    const p = s.pix, step = p.w > 40 ? 2 : 1;
    for (let j = 0; j < p.h; j += step) for (let i = 0; i < p.w; i += step) {
      const k = (j * p.w + i) * 4; if (!p.d[k + 3] || p.d[k] + p.d[k + 1] + p.d[k + 2] < 60 || (step === 1 && R() < 0.35)) continue;
      const ox = (i - p.w / 2) * scale, oy = (j - p.h) * scale, a = Math.atan2(oy + (p.h * scale) / 2, ox), f = force * (0.2 + R()), neon = p.d[k + 3] < 200, m = neon ? 1.6 : 1;
      this.part(x + ox, y, Math.cos(a) * 50 * R() + Math.cos(dir) * f, Math.sin(a) * 25 * R() + Math.sin(dir) * f, 0.45 + R() * 0.8, step * scale, [(p.d[k] / 255) * m, (p.d[k + 1] / 255) * m, (p.d[k + 2] / 255) * m], neon ? 2 : 3, 2.6, -oy, 40 + R() * 110);
    }
  }
  light(x: number, y: number, r: number, c: RGB, k: number, t: number) { this.flashes.push({ x, y, r, c, k, t, max: t }); }
  wave(x: number, y: number, s: number, v = 320, d = 5) { this.waves.push({ x, y, r: 6, s, v, d }); if (this.waves.length > 8) this.waves.shift(); }
  boom(x: number, y: number, r: number, c: RGB) {
    this.light(x, y, r * 3.4, c, 1.9, 0.35); this.wave(x, y, Math.min(16, r * 0.22)); this.sparks(x, y, 14 + r * 0.5, c, 200 + r * 2);
    for (let i = 0; i < r * 0.45; i++) { const a = R() * 6.283, d = R() * r * 0.7; this.part(x + Math.cos(a) * d, y + Math.sin(a) * d, Math.cos(a) * 30, Math.sin(a) * 30 - 18, 0.25 + R() * 0.4, 4 + R() * 7, i % 3 ? c : [1.2, 1.05, 0.9], 0, 2); }
    this.stains.push({ x, y, r: r * 1.1, c, t: 9 }); if (this.stains.length > 60) this.stains.shift();
  }
  /** Bildrate-unabhängige Zufallschance: p gilt pro 1/60 s */
  tick = 1; often(p: number) { return R() < p * this.tick; }
  text(x: number, y: number, s: string, c: RGB, scale = 1, max = 0.7) { if (this.texts.length < 120) this.texts.push({ x: x + (R() - 0.5) * 12, y, vy: -46, s, c, t: max, max, scale }); }
  bolt(x: number, y: number, x2: number, y2: number, c: RGB) { this.beams.push({ x, y, x2, y2, w: 2, c, t: 0.16, max: 0.16, jag: true }); this.light((x + x2) / 2, (y + y2) / 2, 70, c, 1.3, 0.14); }
  pulse(r: number, g: number, b: number) { this.flash[0] += r; this.flash[1] += g; this.flash[2] += b; }

  update(dt: number, real: number) {
    const keep = <T extends { t: number }>(a: T[]) => { let n = 0; for (const e of a) { e.t -= dt; if (e.t > 0) a[n++] = e; } a.length = n; };
    this.clock += dt;
    for (const t of this.texts) { t.y += t.vy * dt; t.vy *= Math.exp(-4 * dt); }
    for (const w of this.waves) { w.r += w.v * dt; w.s *= Math.exp(-w.d * dt); }
    this.waves = this.waves.filter((w) => w.s > 0.15);
    keep(this.beams); keep(this.texts); keep(this.flashes); keep(this.slashes); keep(this.ghosts); keep(this.stains);
    this.tick = real * 60; const d = (v: number, s: number) => v * Math.exp(-s * real);
    this.shake = d(this.shake, 7); this.aberration = d(this.aberration, 6); this.glitch = d(this.glitch, 5); this.hurt = d(this.hurt, 2.6); for (let i = 0; i < 3; i++) this.flash[i] = d(this.flash[i], 11);
  }
}
