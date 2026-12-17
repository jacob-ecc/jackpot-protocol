// Alle Sprites entstehen hier per Code. Alpha kodiert das Material:
// 255 = wird beleuchtet, 128 = leuchtet selbst (Neon), 200 = nass (nur Boden).
import type { RGB, UV } from './renderer.ts';

export const LIT = 255, WET = 200, NEON = 128;
export const ATLAS = 1024;

export function rgb(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const parsed = new Map<string, number>();
function hex(c: string) { let n = parsed.get(c); if (n === undefined) parsed.set(c, (n = parseInt(c.slice(c[0] === '*' ? 2 : 1), 16))); return n; }

/** Kleine Pixel-Leinwand. Farben sind '#rrggbb', mit '*' davor leuchten sie. */
export class Pix {
  d: Uint8Array; w: number; h: number;
  constructor(w: number, h: number) { this.w = w; this.h = h; this.d = new Uint8Array(w * h * 4); }
  set(x: number, y: number, c: string, a?: number) {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return this;
    const neon = c[0] === '*', n = hex(c), i = (y * this.w + x) * 4;
    this.d[i] = n >> 16; this.d[i + 1] = (n >> 8) & 255; this.d[i + 2] = n & 255; this.d[i + 3] = a ?? (neon ? NEON : LIT);
    return this;
  }
  alpha(x: number, y: number) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? 0 : this.d[(y * this.w + x) * 4 + 3]; }
  rect(x: number, y: number, w: number, h: number, c: string) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c); return this; }
  disc(cx: number, cy: number, r: number, c: string) {
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) this.set(x, y, c);
    return this;
  }
  line(x0: number, y0: number, x1: number, y1: number, c: string) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) this.set(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), c);
    return this;
  }
  /** Zeichnet aus Textzeilen; Zeichen werden über die Palette aufgelöst */
  map(x: number, y: number, rows: string[], pal: Record<string, string>) {
    rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) if (pal[r[i]]) this.set(x + i, y + j, pal[r[i]]); });
    return this;
  }
  outline(c = '#05060d') {
    const o = new Pix(this.w + 2, this.h + 2);
    for (let y = -1; y <= this.h; y++) for (let x = -1; x <= this.w; x++) {
      if (this.alpha(x, y)) { const i = (y * this.w + x) * 4, k = ((y + 1) * o.w + x + 1) * 4; o.d.set(this.d.subarray(i, i + 4), k); }
      else if (this.alpha(x - 1, y) || this.alpha(x + 1, y) || this.alpha(x, y - 1) || this.alpha(x, y + 1)) o.set(x + 1, y + 1, c);
    }
    return o;
  }
}

export interface Sprite extends UV { pix: Pix }
export const S: Record<string, Sprite> = {};
export const GLYPH: Record<string, Sprite> = {};

// ---------------------------------------------------------------- Helden
type Hero = 'ronin' | 'vektor' | 'joker' | 'nova' | 'dirigent' | 'phantom';
function hero(kind: Hero, f: number, back: boolean): Pix {
  const p = new Pix(18, 23);
  const run = f >= 2, k = f - 2, bob = run ? (k % 2 ? 0 : -1) : f === 1 ? 1 : 0;
  const C = {
    ronin: { coat: '#34203f', dark: '#1d1229', lite: '#5b3566', neon: '*#ff2d55', leg: '#1a1526' },
    vektor: { coat: '#2b4a63', dark: '#18293d', lite: '#4f7f9e', neon: '*#22e6ff', leg: '#16202f' },
    joker: { coat: '#3f2a6b', dark: '#241542', lite: '#6b48a8', neon: '*#ffc531', leg: '#1b1330' },
    nova: { coat: '#6a3322', dark: '#391810', lite: '#a3563a', neon: '*#ff7426', leg: '#2a1612' },
    dirigent: { coat: '#2d2f66', dark: '#191a3d', lite: '#5a5db0', neon: '*#8f7bff', leg: '#15162e' },
    phantom: { coat: '#1f433d', dark: '#102522', lite: '#34786a', neon: '*#35ffb0', leg: '#0e1b1a' },
  }[kind];
  // Beine
  const L = run ? [[-2, 0], [0, -2], [2, 0], [0, -1]][k] : [0, 0], R = run ? [[2, -1], [0, 0], [-2, -2], [0, 0]][k] : [0, 0];
  p.rect(6 + L[0], 17 + L[1], 2, 5, C.leg).rect(5 + L[0] + 1, 21 + L[1], 3, 1, C.neon);
  p.rect(10 + R[0], 17 + R[1], 2, 5, C.leg).rect(10 + R[0], 21 + R[1], 3, 1, C.neon);
  const y = 1 + bob;
  // Torso
  p.rect(4, y + 10, 10, 7, C.coat).rect(4, y + 10, 2, 7, C.dark).rect(12, y + 10, 2, 5, C.lite).rect(5, y + 16, 8, 1, C.dark);
  if (kind === 'ronin') {
    if (!back) p.line(6, y + 10, 10, y + 14, C.lite).line(11, y + 10, 9, y + 12, C.neon);
    p.rect(4, y + 14, 10, 1, C.neon).rect(3, y + 16, 12, 1, C.coat);
    p.rect(6, y + 5, 7, 5, '#c99a7a').rect(6, y + 8, 7, 2, '#20142c');
    if (!back) p.rect(9, y + 6, 4, 1, '*#ffffff').rect(8, y + 6, 1, 1, '*#ff2d55'); else p.rect(6, y + 5, 7, 4, '#20142c');
    for (let i = 0; i < 5; i++) p.rect(9 - i * 1.75, y + i, 1 + i * 3.5, 1, i % 2 ? '#8a6a4a' : '#6f5238');
    p.rect(1, y + 5, 17, 1, '#4d3826').rect(2, y + 5, 2, 1, C.neon).rect(14, y + 5, 2, 1, C.neon);
  } else if (kind === 'vektor') {
    p.rect(2, y + 9, 4, 4, C.lite).rect(12, y + 9, 4, 4, C.lite).rect(2, y + 12, 4, 1, C.neon).rect(12, y + 12, 4, 1, C.neon);
    if (!back) p.rect(8, y + 11, 2, 4, C.neon); else p.rect(6, y + 10, 6, 6, C.dark).rect(7, y + 11, 1, 4, C.neon).rect(10, y + 11, 1, 4, C.neon);
    p.rect(5, y + 2, 8, 7, C.lite).rect(6, y + 1, 6, 1, C.lite).rect(5, y + 2, 2, 7, C.coat).rect(6, y + 9, 6, 1, C.dark);
    if (!back) p.rect(8, y + 4, 6, 2, C.neon).rect(10, y + 6, 2, 2, C.neon).set(13, y + 4, '*#ffffff');
    p.rect(5, y - 1, 1, 3, C.dark).set(5, y - 1, '*#ff2d55');
  } else if (kind === 'nova') {
    p.rect(3, y + 9, 12, 3, C.lite).rect(3, y + 9, 3, 3, C.coat);
    if (!back) p.rect(7, y + 11, 5, 5, C.dark).rect(8, y + 12, 3, 3, C.neon).rect(9, y + 13, 1, 1, '*#fff3c8');
    else p.rect(5, y + 9, 3, 7, '#8d96ad').rect(10, y + 9, 3, 7, '#8d96ad').rect(5, y + 11, 3, 1, C.neon).rect(10, y + 11, 3, 1, C.neon);
    p.rect(5, y + 3, 9, 7, '#c8cede').rect(6, y + 2, 7, 1, '#c8cede').rect(5, y + 3, 2, 7, '#868fa6').rect(6, y + 9, 7, 1, C.dark);
    if (!back) p.rect(8, y + 4, 6, 3, C.neon).rect(9, y + 4, 4, 1, '*#ffe0a0').rect(10, y + 8, 3, 1, C.dark);
    p.rect(8, y, 2, 2, C.neon).rect(7, y + 1, 4, 1, C.neon).set(9, y - 1, '*#ffe0a0').set(11, y, C.neon);
  } else if (kind === 'dirigent') {
    p.rect(3, y + 15, 3, 4, C.coat).rect(12, y + 15, 3, 4, C.coat).rect(3, y + 18, 3, 1, C.neon).rect(12, y + 18, 3, 1, C.neon);
    if (!back) p.rect(8, y + 10, 3, 5, '#eceaff').rect(9, y + 11, 1, 3, C.neon).rect(7, y + 10, 1, 5, C.lite).rect(11, y + 10, 1, 5, C.lite); else p.rect(9, y + 11, 1, 7, C.neon);
    p.rect(6, y + 4, 7, 6, back ? '#dcd8ff' : '#d3a98c').rect(5, y + 1, 8, 4, '#f0eeff').rect(4, y + 2, 2, 6, '#b9b3e6').rect(12, y + 2, 2, 2, '#f0eeff');
    if (!back) p.rect(8, y + 5, 6, 2, C.neon).rect(11, y + 5, 2, 1, '*#ffffff');
    p.rect(5, y + 5, 2, 3, C.dark).set(5, y + 6, C.neon).rect(5, y, 1, 2, C.dark).set(5, y - 1, C.neon);
  } else if (kind === 'phantom') {
    p.rect(3, y + 10, 12, 7, C.coat).rect(3, y + 10, 2, 8, C.dark).rect(13, y + 10, 2, 8, C.lite).rect(5, y + 17, 2, 1, C.coat).rect(9, y + 17, 2, 2, C.dark);
    if (!back) p.line(6, y + 10, 11, y + 15, C.neon); else p.rect(8, y + 11, 2, 6, C.dark);
    p.rect(5, y + 3, 9, 7, C.coat).rect(6, y + 2, 7, 1, C.coat).rect(7, y + 1, 4, 1, C.lite).rect(5, y, 3, 2, C.coat).rect(5, y + 3, 2, 7, C.dark);
    if (!back) p.rect(8, y + 4, 6, 5, '#050b0b').rect(9, y + 5, 2, 1, C.neon).rect(12, y + 5, 2, 1, C.neon).set(9, y + 6, C.neon).set(13, y + 6, C.neon); else p.rect(8, y + 3, 1, 6, C.lite);
  } else {
    p.rect(4, y + 10, 1, 6, C.neon).rect(13, y + 10, 1, 6, C.neon);
    if (!back) p.rect(8, y + 10, 3, 2, '*#ff2fa0').set(9, y + 13, C.neon).set(9, y + 15, C.neon);
    p.rect(6, y + 4, 7, 6, back ? C.dark : '#e9e6f5');
    if (!back) p.rect(8, y + 5, 1, 2, '*#ff2fa0').rect(11, y + 5, 1, 2, '*#ffc531').rect(8, y + 8, 4, 1, '*#ff2fa0').set(7, y + 7, '*#ff2fa0').set(12, y + 7, '*#ff2fa0');
    p.rect(3, y + 3, 12, 1, '#150c28').rect(5, y - 1, 8, 4, '#20133c').rect(5, y + 2, 8, 1, C.neon).rect(11, y - 1, 1, 3, C.coat);
  }
  return p.outline();
}

// ---------------------------------------------------------------- Gegner
const E = { steel: '#4a4f6a', dark: '#23263a', lite: '#7d86a8', red: '*#ff2348', hot: '*#ffd0d8' };
function skitter(f: number): Pix {
  const p = new Pix(20, 14), o = f % 2;
  for (const [x, dx] of [[4, -3], [7, -2], [12, 2], [15, 3]] as const) { const l = (o + x) % 2; p.line(x, 7, x + dx, 9 - l, E.lite).line(x + dx, 9 - l, x + dx + Math.sign(dx), 13 - l, E.steel); }
  p.disc(10, 6.5, 5, E.steel).rect(6, 2, 8, 2, E.lite).rect(5, 8, 10, 2, E.dark).rect(8, 5, 6, 3, '#12131f').rect(10, 5, 3, 2, E.red).set(11, 5, E.hot).line(8, 1, 6, 0, E.red).line(11, 1, 13, 0, E.red);
  return p.outline();
}
function grunt(f: number): Pix {
  const p = new Pix(18, 22), k = f % 4, l = [0, -2, 0, 0][k], r = [0, 0, 0, -2][k], y = k % 2 ? -1 : 0;
  p.rect(5, 16 + l, 3, 6, E.dark).rect(10, 16 + r, 3, 6, E.dark);
  p.rect(3, y + 10, 12, 7, '#6a3350').rect(3, y + 10, 3, 7, '#43203a').rect(12, y + 10, 3, 5, '#93506d').rect(6, y + 12, 6, 1, E.red).rect(6, y + 14, 4, 1, E.red);
  p.rect(2, y + 1, 14, 9, E.steel).rect(2, y + 1, 14, 1, E.lite).rect(2, y + 9, 14, 1, E.dark).rect(4, y + 3, 11, 5, '#170a14').rect(6, y + 4, 2, 2, E.red).rect(11, y + 4, 2, 2, E.red).rect(7, y + 7, 5, 1, E.red).rect(1, y + 4, 1, 3, E.dark);
  return p.outline();
}
function orbiter(f: number): Pix {
  const p = new Pix(22, 22), a = (f * Math.PI) / 8;
  for (let i = 0; i < 4; i++) { const t = a + (i * Math.PI) / 2; p.disc(11 + Math.cos(t) * 8, 11 + Math.sin(t) * 8, 2.4, '#7a5cc0').set(11 + Math.cos(t) * 9, 11 + Math.sin(t) * 9, '*#ff5cf0'); }
  p.disc(11, 11, 7, '#3b2f63').disc(10.5, 10, 5.6, '#55449a').disc(11, 11, 4, '#110a22').disc(11, 11, 2.6, '*#ff3df0').rect(10, 9, 2, 2, '*#ffffff');
  return p.outline();
}
function lancer(f: number): Pix {
  const p = new Pix(18, 26), y = f % 2;
  p.line(6, 18, 3, 25, E.lite).line(11, 18, 14, 25, E.lite).line(8, 18, 8, 25, E.dark).line(9, 18, 9, 25, E.dark);
  p.rect(5, y + 8, 8, 11, '#22384a').rect(5, y + 8, 2, 11, '#142533').rect(11, y + 8, 2, 8, '#3d6179').rect(8, y + 10, 2, 7, '*#ff9b2f');
  p.rect(6, y + 1, 7, 7, '#3d6179').rect(6, y + 1, 2, 7, '#22384a').disc(11, y + 4.5, 2.4, '#0b1119').rect(10, y + 4, 3, 1, '*#ffb340').rect(3, y + 8, 3, 3, '#3d6179').rect(12, y + 8, 3, 3, '#3d6179').rect(9, y - 1, 1, 2, '*#ff9b2f');
  return p.outline();
}
function brute(f: number): Pix {
  const p = new Pix(32, 30), k = f % 4, l = [0, -2, 0, 0][k], r = [0, 0, 0, -2][k], y = k % 2 ? -1 : 0;
  p.rect(7, 23 + l, 6, 7, '#1d1f30').rect(19, 23 + r, 6, 7, '#1d1f30').rect(7, 28 + l, 6, 1, E.red).rect(19, 28 + r, 6, 1, E.red);
  p.disc(16, y + 15, 10.5, '#5a3040').rect(6, y + 14, 5, 9, '#371c2c').rect(9, y + 6, 14, 3, '#8a4c58').rect(8, y + 20, 16, 4, '#371c2c');
  p.rect(0, y + 9, 8, 13, '#6a6f8e').rect(24, y + 9, 8, 13, '#6a6f8e').rect(0, y + 18, 8, 5, '#3a3e58').rect(24, y + 18, 8, 5, '#3a3e58').rect(1, y + 10, 6, 1, '#a5adcf').rect(25, y + 10, 6, 1, '#a5adcf').rect(1, y + 15, 6, 1, E.red).rect(25, y + 15, 6, 1, E.red);
  p.rect(11, y + 2, 10, 7, '#42465f').rect(12, y + 5, 9, 2, '#14070d').rect(13, y + 5, 3, 1, E.red).rect(18, y + 5, 3, 1, E.red).disc(16, y + 15, 3.4, '#14070d').disc(16, y + 15, 2.2, '*#ff6a2f');
  return p.outline();
}
function mortar(f: number): Pix {
  const p = new Pix(24, 24), y = f % 2;
  p.line(6, 16, 1, 23, E.lite).line(17, 16, 22, 23, E.lite).line(11, 17, 11, 23, E.dark).line(12, 17, 12, 23, E.dark);
  p.rect(4, y + 10, 16, 8, '#5b3a2c').rect(4, y + 10, 4, 8, '#38221b').rect(4, y + 10, 16, 1, '#93614a').rect(10, y + 13, 7, 3, '#170c08').rect(11, y + 14, 2, 1, '*#ff9040').rect(14, y + 14, 2, 1, '*#ff9040');
  p.rect(7, y + 1, 9, 10, E.steel).rect(7, y + 1, 3, 10, E.dark).rect(14, y + 1, 2, 9, E.lite).rect(6, y, 11, 3, E.lite).rect(8, y, 7, 2, '#170c08').rect(9, y, 5, 1, '*#ff9040').rect(7, y + 7, 9, 1, '*#ff9040');
  return p.outline();
}
function mender(f: number): Pix {
  const p = new Pix(24, 18), o = f % 2, c = '*#b8ff4d';
  p.rect(o ? 0 : 1, 3, o ? 7 : 5, 1, '#c8d4e8').rect(o ? 17 : 18, 3, o ? 7 : 5, 1, '#c8d4e8').rect(3, 4, 1, 4, E.lite).rect(20, 4, 1, 4, E.lite).rect(3, 8, 18, 2, E.steel);
  p.disc(12, 9, 6.5, '#56607e').rect(8, 3, 8, 1, '#8e9ab8').rect(6, 11, 12, 3, '#394260').rect(11, 5, 2, 7, c).rect(8, 8, 8, 2, c).rect(9, 15, 2, 2, E.steel).rect(13, 15, 2, 2, E.steel).rect(11, 16, 2, 1, c);
  return p.outline();
}
function boss(f: number): Pix {
  const p = new Pix(48, 54), b = f % 2;
  p.rect(14, 36, 20, 12 + b, '#1b1430').rect(17, 46 + b, 14, 4, '#120c22').rect(20, 50 + b, 8, 3, '*#ffb020');
  p.rect(8, 22, 32, 18, '#3a1f4a').rect(8, 22, 6, 18, '#221030').rect(34, 22, 6, 14, '#5c3472').rect(12, 24, 3, 14, '*#ffb020').rect(33, 24, 3, 14, '*#ffb020');
  p.rect(20, 22, 8, 12, '#e8e2f4').rect(22, 22, 4, 3, '*#ff2348').rect(23, 26, 2, 2, '*#ffb020').rect(23, 30, 2, 2, '*#ffb020');
  p.rect(0, 22, 9, 8, '#6d4488').rect(39, 22, 9, 8, '#6d4488').rect(0, 29, 9, 2, '*#ff2348').rect(39, 29, 9, 2, '*#ff2348').rect(1, 31, 6, 9, '#2b2340').rect(41, 31, 6, 9, '#2b2340').rect(1, 40, 6, 4, '#e8e2f4').rect(41, 40, 6, 4, '#e8e2f4');
  p.rect(14, 6, 20, 16, '#d9d2ea').rect(14, 6, 4, 16, '#9d93b8').rect(16, 10, 16, 5, '#14081f').rect(18, 11, 5, 3, '*#ff2348').rect(26, 11, 5, 3, '*#ff2348').rect(19, 12, 2, 1, '*#ffffff').rect(27, 12, 2, 1, '*#ffffff');
  for (let i = 0; i < 6; i++) p.rect(17 + i * 2.5, 17 + (i % 2), 2, 2, '#14081f');
  p.rect(9, 4, 30, 3, '#16102a').rect(14, 0, 20, 5, '#241a40').rect(14, 3, 20, 1, '*#ffb020');
  return p.outline();
}
function roulette(): Pix {
  const p = new Pix(96, 96), n = 16;
  for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) {
    const dx = x - 47.5, dy = y - 47.5, r = Math.hypot(dx, dy), a = ((Math.atan2(dy, dx) / Math.PI / 2 + 1) % 1) * n, i = Math.floor(a), f = a - i;
    if (r > 47 || r < 33) continue;
    if (r > 45 || r < 34.5) p.set(x, y, '*#b8791a');
    else if (f < 0.08) p.set(x, y, '*#8a5a14');
    else if (i === 0) p.set(x, y, '*#17b060');
    else p.set(x, y, i % 2 ? (r > 41 ? '*#c9183a' : '#8c1230') : r > 41 ? '#2a2440' : '#17132a');
  }
  return p;
}

// ---------------------------------------------------------------- Waffen (zeigen nach rechts)
const G = { m: '#8f9bb8', d: '#3a4160', k: '#1a1d2e', w: '#d5def2' };
const WEAPON_ART: Record<string, () => Pix> = {
  pistol: () => new Pix(12, 8).rect(1, 1, 10, 3, G.m).rect(1, 1, 10, 1, G.w).rect(2, 4, 3, 4, G.d).rect(6, 3, 5, 1, '*#b45cff').rect(6, 4, 2, 1, G.k),
  smg: () => new Pix(17, 9).rect(0, 2, 13, 4, G.d).rect(0, 2, 13, 1, G.m).rect(13, 3, 4, 2, G.m).rect(7, 6, 3, 3, G.k).rect(3, 6, 2, 2, G.k).rect(5, 4, 8, 1, '*#22e6ff'),
  shotgun: () => new Pix(20, 8).rect(6, 1, 14, 2, G.m).rect(6, 4, 14, 2, G.d).rect(0, 2, 7, 4, '#6b3a3a').rect(0, 5, 4, 2, '#4a2626').rect(8, 3, 11, 1, '*#ff3b5c').rect(19, 1, 1, 5, G.w),
  railgun: () => new Pix(25, 9).rect(0, 3, 9, 4, G.d).rect(3, 7, 3, 2, G.k).rect(8, 1, 17, 2, G.m).rect(8, 6, 17, 2, G.m).rect(8, 3, 16, 3, '#241540').rect(9, 4, 15, 1, '*#c77dff').rect(12, 0, 2, 9, G.d).rect(18, 0, 2, 9, G.d),
  katana: () => new Pix(28, 5).rect(0, 2, 6, 1, '#7a2a3c').rect(0, 1, 6, 1, '#4c1826').rect(6, 0, 1, 5, '#ffc531').rect(7, 1, 19, 1, '*#d8fbff').rect(7, 2, 20, 1, '*#22e6ff').set(27, 1, '*#22e6ff'),
  launcher: () => new Pix(22, 10).rect(2, 1, 18, 6, G.d).rect(2, 1, 18, 2, G.m).rect(17, 0, 5, 8, G.m).rect(20, 2, 2, 4, '*#ff6a2f').rect(8, 7, 3, 3, G.k).rect(5, 4, 10, 1, '*#ff3b5c').rect(0, 2, 2, 4, G.k),
};

// ---------------------------------------------------------------- Symbole 16x16 (Türen, Protokolle, UI)
const ICONS: Record<string, string[]> = {
  fight: ['1........1', '11......11', '.11....11.', '..11..11..', '...1111...', '....11....', '...1111...', '1.11..11.1', '.11....11.', '11.1..1.11'],
  elite: ['..111111..', '.11111111.', '1111111111', '11..11..11', '11..11..11', '1111111111', '.11111111.', '..1.11.1..', '..1.11.1..', '..........'],
  chest: ['..........', '.11111111.', '1........1', '1.111111.1', '1111..1111', '1...11...1', '1...11...1', '1........1', '1111111111', '..........'],
  chip: ['..1.11.1..', '.11111111.', '11......11', '.1.1111.1.', '11.1..1.11', '11.1..1.11', '.1.1111.1.', '11......11', '.11111111.', '..1.11.1..'],
  scroll: ['....11....', '...1111...', '..11..11..', '.11....11.', '11..11..11', '11..11..11', '.11....11.', '..11..11..', '...1111...', '....11....'],
  shop: ['1.........', '111.......', '.111111111', '.1.1.1.1.1', '.111111111', '.1.1.1.1..', '.11111111.', '..........', '..11..11..', '..11..11..'],
  casino: ['...1111...', '.11.11.11.', '.1..11..1.', '1.1.11.1.1', '1..1111..1', '11111111.1', '1..1111..1', '.1.1..1.1.', '.11....11.', '...1111...'],
  heal: ['...1111...', '...1111...', '...1111...', '1111111111', '1111111111', '1111111111', '1111111111', '...1111...', '...1111...', '...1111...'],
  credit: ['...1111...', '..1....1..', '.1..11..1.', '1..1111..1', '1..11....1', '1..11....1', '1..1111..1', '.1..11..1.', '..1....1..', '...1111...'],
  boss: ['1..1..1..1', '11.11.1.11', '1111111111', '1111111111', '..........', '1111111111', '11.1111.11', '1111111111', '.11.11.11.', '..1.11.1..'],
  corrupt: ['....11....', '....11....', '...1111...', '...1..1...', '..11..11..', '..1.11.1..', '.11.11.11.', '.1......1.', '11..11..11', '1111111111'],
};

let atlasData: Uint8Array;
let cx = 1, cy = 1, rowH = 0;
function add(name: string, p: Pix, into = S) {
  if (cx + p.w + 1 > ATLAS) { cx = 1; cy += rowH + 1; rowH = 0; }
  if (cy + p.h > ATLAS) throw new Error('Atlas voll');
  for (let y = 0; y < p.h; y++) atlasData.set(p.d.subarray(y * p.w * 4, (y + 1) * p.w * 4), ((cy + y) * ATLAS + cx) * 4);
  into[name] = { u0: cx / ATLAS, v0: cy / ATLAS, u1: (cx + p.w) / ATLAS, v1: (cy + p.h) / ATLAS, w: p.w, h: p.h, pix: p };
  cx += p.w + 1; rowH = Math.max(rowH, p.h);
}
function soft(size: number, f: (x: number, y: number) => number): Pix {
  const p = new Pix(size, size), h = size / 2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) p.set(x, y, '#ffffff', Math.max(0, Math.min(255, Math.round(f((x + 0.5 - h) / h, (y + 0.5 - h) / h) * 255))));
  return p;
}

export async function buildAtlas(): Promise<Uint8Array> {
  atlasData = new Uint8Array(ATLAS * ATLAS * 4);
  add('px', new Pix(4, 4).rect(0, 0, 4, 4, '#ffffff'));
  add('glow', soft(128, (x, y) => Math.max(0, 1 - Math.hypot(x, y)) ** 2.2));
  add('ring', soft(96, (x, y) => Math.exp(-(((Math.hypot(x, y) - 0.88) * 16) ** 2))));
  add('slash', soft(96, (x, y) => { const r = Math.hypot(x, y), a = Math.abs(Math.atan2(y, x)); if (a > 1.15 || r > 1) return 0; const inner = 0.52 + 0.4 * (a / 1.15); return r < inner ? 0 : ((r - inner) / (1 - inner)) ** 1.3; }));
  add('beam', (() => { const p = new Pix(4, 32); for (let y = 0; y < 32; y++) p.rect(0, y, 4, 1, '#ffffff'); for (let i = 0; i < p.d.length; i += 4) { const y = Math.floor(i / 16), k = (y - 15.5) / 15.5; p.d[i + 3] = Math.round(255 * Math.max(0, 1 - k * k) ** 3); } return p; })());
  add('streak', (() => { const p = new Pix(32, 4); for (let y = 0; y < 4; y++) for (let x = 0; x < 32; x++) p.set(x, y, '#ffffff', Math.round(255 * (x / 31) ** 2)); return p; })());
  add('shadow', soft(32, (x, y) => (Math.hypot(x, y) < 0.95 ? 0.5 : 0)));
  add('smoke', soft(24, (x, y) => (Math.hypot(x, y) < 0.9 ? 0.5 : 0)));
  add('cross', new Pix(13, 13).rect(6, 0, 1, 4, '#ffffff').rect(6, 9, 1, 4, '#ffffff').rect(0, 6, 4, 1, '#ffffff').rect(9, 6, 4, 1, '#ffffff').set(6, 6, '#ffffff'));
  add('casing', new Pix(3, 2).rect(0, 0, 3, 2, '#ffca5a').rect(0, 1, 3, 1, '#a87420'));
  add('bullet', new Pix(9, 5).rect(1, 0, 7, 5, '#ffffff').rect(0, 1, 9, 3, '#ffffff'));
  add('orb', soft(16, (x, y) => (Math.hypot(x, y) < 0.95 ? 1 : 0)));
  add('coin', new Pix(6, 6).disc(3, 3, 3, '*#ffc531').rect(2, 1, 1, 3, '*#fff6c0'));
  add('heart', new Pix(7, 7).rect(2, 0, 3, 7, '*#35ff8a').rect(0, 2, 7, 3, '*#35ff8a'));
  for (const k of ['ronin', 'vektor', 'joker', 'nova', 'dirigent', 'phantom'] as const) for (let f = 0; f < 6; f++) { add(`${k}_${f}`, hero(k, f, false)); add(`${k}_b_${f}`, hero(k, f, true)); }
  for (let f = 0; f < 4; f++) { add(`skitter_${f}`, skitter(f)); add(`grunt_${f}`, grunt(f)); add(`orbiter_${f}`, orbiter(f)); add(`lancer_${f}`, lancer(f)); add(`brute_${f}`, brute(f)); add(`mortar_${f}`, mortar(f)); add(`mender_${f}`, mender(f)); add(`boss_${f}`, boss(f)); }
  add('drone', new Pix(9, 7).rect(1, 2, 7, 3, '#5a5db0').rect(1, 2, 7, 1, '#b9b3e6').rect(0, 1, 2, 1, '#dcd8ff').rect(7, 1, 2, 1, '#dcd8ff').rect(3, 3, 3, 2, '*#8f7bff').rect(4, 3, 1, 1, '*#ffffff').rect(4, 5, 1, 1, '#191a3d').outline());
  add('roulette', roulette());
  for (const k in WEAPON_ART) add(`w_${k}`, WEAPON_ART[k]().outline());
  for (const k in ICONS) add(`i_${k}`, new Pix(10, 10).map(0, 0, ICONS[k], { 1: '*#ffffff' }));
  // Kiste, Automaten, Türrahmen
  const crate = (open: boolean) => { const p = new Pix(28, 22); p.rect(1, 8, 26, 13, '#2c3350').rect(1, 8, 4, 13, '#1b2036').rect(1, 18, 26, 3, '#151929').rect(3, 11, 22, 1, '*#ffb020').rect(11, 9, 6, 6, '#10131f').rect(12, 10, 4, 4, open ? '#333a55' : '*#ffb020');
    if (open) p.rect(2, 0, 24, 5, '#3d4670').rect(3, 5, 22, 4, '*#fff0b0'); else p.rect(0, 3, 28, 6, '#465081').rect(0, 3, 28, 1, '#8291c9').rect(5, 5, 18, 1, '*#ffb020'); return p.outline(); };
  add('crate', crate(false)); add('crate_open', crate(true));
  const machine = (a: string, b: string, kind: number) => { const p = new Pix(30, 40); p.rect(2, 4, 26, 34, '#262b47').rect(2, 4, 5, 34, '#171a2e').rect(1, 36, 28, 3, '#0f1120').rect(0, 0, 30, 6, '#343b62').rect(2, 2, 26, 2, a).rect(6, 9, 18, 14, '#090a14');
    if (kind === 0) p.disc(15, 16, 6, a).disc(15, 16, 4, b).rect(14, 10, 2, 6, '*#ffffff');
    else if (kind === 1) p.rect(8, 11, 4, 10, a).rect(13, 11, 4, 10, b).rect(18, 11, 4, 10, a);
    else if (kind === 2) p.line(9, 20, 15, 11, a).line(21, 20, 15, 11, a).line(10, 20, 20, 20, a).rect(14, 14, 2, 5, b);
    else p.rect(8, 11, 14, 4, a).rect(8, 17, 14, 4, b);
    return p.rect(6, 26, 18, 4, '#3d4570').rect(8, 27, 3, 2, a).rect(13, 27, 3, 2, b).rect(18, 27, 3, 2, a).outline(); };
  add('m_wheel', machine('*#ffb020', '*#ff2348', 0)); add('m_crate', machine('*#22e6ff', '*#b45cff', 1)); add('m_upgrade', machine('*#35ff8a', '*#ffffff', 2)); add('m_shop', machine('*#ff2fa0', '*#22e6ff', 3));
  const door = new Pix(30, 30); door.rect(0, 0, 30, 30, '#1a1d31').rect(0, 0, 30, 2, '#4a5382').rect(3, 4, 24, 26, '*#ffffff').rect(5, 6, 20, 24, '#05060d').rect(0, 28, 3, 2, '#4a5382').rect(27, 28, 3, 2, '#4a5382'); add('door', door);
  // Schrift für Schadenszahlen: aus der Webfont gerastert
  await document.fonts.load('8px "Press Start 2P"', 'AÄ0');
  const c = document.createElement('canvas'); c.width = 12; c.height = 12;
  const g = c.getContext('2d', { willReadFrequently: true })!; g.font = '8px "Press Start 2P"'; g.textBaseline = 'top'; g.fillStyle = '#fff';
  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ0123456789!?+-%.:/x ') {
    g.clearRect(0, 0, 12, 12); g.fillText(ch, 0, 2);
    const d = g.getImageData(0, 0, 8, 11).data, p = new Pix(8, 11);
    for (let i = 0; i < 88; i++) if (d[i * 4 + 3] > 110) p.set(i % 8, Math.floor(i / 8), '#ffffff');
    add(ch, p, GLYPH);
  }
  return atlasData;
}

const urls: Record<string, string> = {};
/** Sprite als Bild für die HTML-Oberfläche */
export function spriteURL(name: string, tint?: string): string {
  const key = name + (tint ?? '');
  if (urls[key]) return urls[key];
  const p = S[name].pix, c = document.createElement('canvas'); c.width = p.w; c.height = p.h;
  const g = c.getContext('2d')!, im = g.createImageData(p.w, p.h), t = tint ? rgb(tint) : [1, 1, 1];
  for (let i = 0; i < p.d.length; i += 4) { for (let k = 0; k < 3; k++) im.data[i + k] = p.d[i + k] * t[k]; im.data[i + 3] = p.d[i + 3] ? 255 : 0; }
  g.putImageData(im, 0, 0);
  return (urls[key] = c.toDataURL());
}
