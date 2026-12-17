import type { Rng } from '../core/rng.ts';
import { GLYPH, Pix, WET } from '../gfx/art.ts';
import type { SectorDef } from './data.ts';

export const T = 16;
export const FLOOR = 0, WALL = 1, PIT = 2;
export type RoomKind = 'fight' | 'elite' | 'shop' | 'casino' | 'boss' | 'rest';

export interface RoomLight { x: number; y: number; r: number; c: 'a' | 'b'; k: number }
export interface Room {
  kind: RoomKind; w: number; h: number; grid: Uint8Array; px: Pix; occ: Uint8Array; lights: RoomLight[];
  spawn: { x: number; y: number }; center: { x: number; y: number }; doors: { x: number; y: number }[]; barrels: { x: number; y: number }[];
}

/** Nur Geometrie: deterministisch aus dem Zufallsstrom, ohne Grafik (auch in Tests nutzbar). */
export function genLayout(r: Rng, kind: RoomKind) {
  const small = kind === 'shop' || kind === 'casino' || kind === 'rest';
  const w = small ? 28 : kind === 'boss' ? 40 : r.int(17, 23) * 2, h = small ? 18 : kind === 'boss' ? 28 : r.int(22, 30);
  const g = new Uint8Array(w * h).fill(WALL);
  const fill = (x0: number, y0: number, fw: number, fh: number, v: number) => { for (let y = y0; y < y0 + fh; y++) for (let x = x0; x < x0 + fw; x++) if (x > 1 && y > 1 && x < w - 2 && y < h - 2) g[y * w + x] = v; };
  const mirror = (x: number, y: number, fw: number, fh: number, v: number) => { fill(x, y, fw, fh, v); fill(w - x - fw, y, fw, fh, v); };
  fill(2, 3, w - 4, h - 5, FLOOR);
  const cx = w / 2, cy = h >> 1;
  if (!small) {
    const corner = r.int(0, 3);
    if (corner === 1) { const a = r.int(4, 7), b = r.int(3, 5); mirror(2, 2, a, b, WALL); mirror(2, h - 2 - b, a, b, WALL); }
    else if (corner === 2) mirror(2, 2, r.int(5, 8), r.int(4, 6), WALL);
    else if (corner === 3) mirror(2, h - 7, r.int(5, 8), 5, WALL);
    if (kind === 'boss') { for (const [px, py] of [[8, 8], [8, h - 11]]) mirror(px, py, 2, 3, WALL); mirror(3, cy - 2, 2, 4, PIT); }
    else {
      // Symmetrische Deckung, aus Bausteinen kombiniert
      const parts = r.shuffle(['pillars', 'bars', 'pits', 'ells', 'ring', 'columns']).slice(0, r.int(2, 3));
      for (const p of parts) {
        const ox = r.int(5, Math.max(6, cx - 7)), oy = r.int(6, Math.max(7, cy - 3));
        if (p === 'pillars') { mirror(ox, oy, 2, 3, WALL); mirror(ox, h - oy - 3, 2, 3, WALL); }
        else if (p === 'bars') { mirror(ox, cy - 1, r.int(3, 5), 2, WALL); }
        else if (p === 'pits') { const pw = r.int(3, 5), ph = r.int(2, 4); mirror(ox, oy, pw, ph, PIT); if (r.chance(0.6)) mirror(ox, h - oy - ph, pw, ph, PIT); }
        else if (p === 'ells') { mirror(ox, oy, 2, 4, WALL); mirror(ox, oy, 4, 2, WALL); }
        else if (p === 'ring') { mirror(cx - 6, cy - 5, 3, 2, r.chance(0.5) ? WALL : PIT); mirror(cx - 6, cy + 3, 3, 2, r.chance(0.5) ? WALL : PIT); }
        else for (let y = 6; y < h - 6; y += 6) mirror(ox, y, 2, 2, WALL);
      }
    }
  }
  fill(cx - 3, cy - 2, 6, 5, FLOOR); fill(cx - 3, h - 7, 6, 5, FLOOR); fill(cx - 7, 3, 14, 3, FLOOR);
  // Nicht erreichbare Flächen schließen
  const seen = new Uint8Array(w * h), st = [(h - 5) * w + cx]; seen[st[0]] = 1;
  while (st.length) { const i = st.pop()!; for (const d of [1, -1, w, -w]) { const n = i + d; if (!seen[n] && g[n] === FLOOR) { seen[n] = 1; st.push(n); } } }
  for (let i = 0; i < g.length; i++) if (g[i] === FLOOR && !seen[i]) g[i] = WALL;
  const barrels: { x: number; y: number }[] = [];
  if (kind === 'fight' || kind === 'elite') for (let k = 0, n = r.int(2, 5); k < 60 && barrels.length < n; k++) {
    const x = r.int(4, w - 5), y = r.int(6, h - 6), i = y * w + x;
    if (g[i] === FLOOR && g[i - 1] === FLOOR && g[i + 1] === FLOOR && Math.hypot(x - cx, y - (h - 5)) > 5 && Math.hypot(x - cx, y - cy) > 4) barrels.push({ x: x * T + 8, y: y * T + 12 });
  }
  return { w, h, grid: g, barrels };
}

export function genRoom(r: Rng, kind: RoomKind, sec: SectorDef): Room {
  const { w, h, grid: g, barrels } = genLayout(r, kind);
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? WALL : g[y * w + x]);
  const px = new Pix(w * T, h * T), lights: RoomLight[] = [];
  const [f0, f1, f2, f3] = sec.floor, A = '*' + sec.ah, B = '*' + sec.bh;
  // Pfützen: weiches Rauschen aus ein paar Wellen
  const ph = Array.from({ length: 6 }, () => r.range(0, 6.28)), puddle = (x: number, y: number) =>
    Math.sin(x * 0.031 + ph[0]) + Math.sin(y * 0.041 + ph[1]) + Math.sin((x + y) * 0.027 + ph[2]) + Math.sin((x - y) * 0.053 + ph[3]) * 0.6 + Math.sin(x * 0.11 + ph[4]) * 0.25 + Math.sin(y * 0.13 + ph[5]) * 0.25;
  for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) {
    const t = at(tx, ty), X = tx * T, Y = ty * T;
    if (t === FLOOR) {
      const plate = ((tx >> 1) * 7 + (ty >> 1) * 13) % 5, base = plate === 0 ? f1 : plate === 3 ? f2 : f0, v = r.next();
      px.rect(X, Y, T, T, base);
      if (tx % 2 === 0) px.rect(X, Y, 1, T, f2); if (ty % 2 === 0) { px.rect(X, Y, T, 1, f2); px.rect(X, Y + 1, T, 1, f3); }
      if (tx % 2 === 0 && ty % 2 === 0) px.set(X + 2, Y + 3, f3);
      if (v < 0.06) for (let i = 3; i < 13; i += 2) px.rect(X + 3, Y + i, 10, 1, '#12141f');
      else if (v < 0.1) { px.rect(X + 4, Y + 4, 8, 8, f2); px.rect(X + 6, Y + 6, 4, 1, r.chance(0.5) ? A : B); }
      else if (v < 0.2) for (let i = 0; i < 5; i++) px.set(X + r.int(1, 14), Y + r.int(1, 14), f3);
      else if (v < 0.25) px.line(X + r.int(1, 14), Y + r.int(1, 14), X + r.int(1, 14), Y + r.int(1, 14), f2);
    } else if (t === WALL) {
      let near = false;
      for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2; dx++) if (at(tx + dx, ty + dy) !== WALL) { near = true; break; }
      if (!near) continue;
      if (at(tx, ty + 1) !== WALL) { // Vorderseite
        px.rect(X, Y, T, T, '#2a3052').rect(X, Y, T, 2, '#46507e').rect(X, Y + 13, T, 3, '#15182b'); if (tx % 2 === 0) px.rect(X, Y + 2, 1, 11, '#1b2038');
        const v = r.next();
        if (v < 0.16) { for (let i = 4; i < 11; i += 2) px.rect(X + 3, Y + i, 10, 1, '#11131f'); }
        else if (v < 0.3) { px.rect(X + 2, Y + 3, 12, 9, '#0a0c16').rect(X + 2, Y + 3, 12, 1, '#5d68a0'); const c = r.chance(0.5) ? A : B; for (let i = 0; i < 4; i++) px.rect(X + 4, Y + 5 + i * 2, r.int(2, 8), 1, c); lights.push({ x: X + 8, y: Y + 12, r: 70, c: c === A ? 'a' : 'b', k: 0.5 }); }
        else if (v < 0.4) { px.rect(X + 5, Y + 2, 2, 12, '#4b557f').rect(X + 10, Y + 2, 2, 12, '#39426a').rect(X + 4, Y + 6, 9, 2, '#5d68a0'); }
        px.rect(X, Y + 12, T, 1, A);
      } else {
        const inner = at(tx - 1, ty) === WALL && at(tx + 1, ty) === WALL && at(tx, ty - 1) === WALL && at(tx, ty + 2) === WALL;
        // Dächer sind deutlich heller als Abgründe, damit man beides nie verwechselt
        px.rect(X, Y, T, T, inner ? '#232a4c' : '#3a4578').rect(X, Y, T, 1, inner ? '#2c3560' : '#5d6cab').rect(X, Y + 15, T, 1, '#1b2140'); if ((tx + ty) % 2 === 0) px.rect(X + 3, Y + 3, 10, 10, inner ? '#1e2443' : '#313b68'); if (r.chance(0.07)) px.rect(X + 7, Y + 7, 2, 2, B);
      }
      if (at(tx, ty + 1) === WALL) {
        if (at(tx - 1, ty) !== WALL) px.rect(X, Y, 1, T, B); if (at(tx + 1, ty) !== WALL) px.rect(X + 15, Y, 1, T, B); if (at(tx, ty - 1) !== WALL) px.rect(X, Y, T, 1, B);
      }
    }
  }
  // Leuchtende Leitungen im Boden
  for (let k = 0, n = Math.round((w * h) / 130); k < n; k++) {
    let x = r.int(3, w - 4), y = r.int(4, h - 4); const c = r.chance(0.6) ? A : B; let d = r.int(0, 3);
    for (let s = r.int(4, 12); s > 0; s--) {
      const [dx, dy] = [[1, 0], [0, 1], [-1, 0], [0, -1]][d];
      if (at(x, y) !== FLOOR || at(x + dx, y + dy) !== FLOOR) break;
      for (let i = 0; i < T; i++) if ((i & 7) < 6) px.set(x * T + 8 + dx * i, y * T + 8 + dy * i, c);
      x += dx; y += dy; if (r.chance(0.3)) d = (d + (r.chance(0.5) ? 1 : 3)) % 4;
    }
    if (at(x, y) === FLOOR) px.rect(x * T + 7, y * T + 7, 3, 3, c);
  }
  // Schatten an Wänden, Nässe, Abgrundkanten
  for (let y = 0; y < px.h; y++) for (let x = 0; x < px.w; x++) {
    const tx = x >> 4, ty = y >> 4; if (at(tx, ty) !== FLOOR) continue;
    const i = (y * px.w + x) * 4, lit = px.d[i + 3] === 255;
    const ao = at(tx, ty - 1) === WALL && (y & 15) < 5 ? 0.5 + (y & 15) * 0.1 : 1;
    if (lit && ao < 1) for (let k = 0; k < 3; k++) px.d[i + k] *= ao;
    if (lit && puddle(x, y) > 1.7) { px.d[i + 3] = WET; px.d[i + 2] = Math.min(255, px.d[i + 2] + 14); }
  }
  for (let ty = 1; ty < h - 1; ty++) for (let tx = 1; tx < w - 1; tx++) if (at(tx, ty) === PIT) {
    const X = tx * T, Y = ty * T;
    if (at(tx, ty - 1) !== PIT) { px.rect(X, Y, T, 6, '#1a1d30').rect(X, Y, T, 1, '#5a659a').rect(X, Y + 5, T, 1, '#0b0d17'); for (let i = 0; i < 16; i += 8) px.rect(X + i, Y + 2, 4, 2, '*#8a6a10'); }
    if (at(tx - 1, ty) !== PIT) px.rect(X, Y, 1, T, A); if (at(tx + 1, ty) !== PIT) px.rect(X + 15, Y, 1, T, A); if (at(tx, ty + 1) !== PIT) px.rect(X, Y + 15, T, 1, A);
  }
  // Neonschilder an der Nordwand
  const signs = { shop: ['MARKT', '24/7'], casino: ['CASINO', 'JACKPOT'], boss: ['DAS HAUS', 'GEWINNT'], rest: ['START', 'GLÜCK'], fight: ['BAR', 'ROOMS', 'SUSHI', 'TECH', 'LOANS', 'NOODLE', 'CHROME'], elite: ['DANGER', 'SEKTOR X'] }[kind];
  const topY = (x: number) => { for (let y = 1; y < h - 1; y++) if (at(x, y) === WALL && at(x, y + 1) !== WALL) return y; return 2; };
  const cxT = w / 2, doors = [-5, 0, 5].map((o) => ({ x: (cxT + o) * T, y: (topY(cxT + o) + 1) * T }));
  r.shuffle(signs.slice()).slice(0, 2).forEach((s, i) => {
    const gx = (i ? w * 0.8 : w * 0.2) * T - s.length * 4, ty = topY(Math.floor(i ? w * 0.8 : w * 0.2)), gy = ty * T - 10, c = i ? A : B;
    px.rect(gx - 4, gy - 3, s.length * 8 + 7, 16, '#0a0c16').rect(gx - 4, gy - 3, s.length * 8 + 7, 1, c).rect(gx - 4, gy + 12, s.length * 8 + 7, 1, c);
    [...s].forEach((ch, k) => { const p = GLYPH[ch]?.pix; if (p) for (let y = 0; y < 11; y++) for (let x = 0; x < 8; x++) if (p.alpha(x, y)) px.set(gx + k * 8 + x, gy + y - 1, c); });
    lights.push({ x: gx + s.length * 4, y: gy + 26, r: 150, c: i ? 'a' : 'b', k: 1.1 });
  });
  // Grundlichter
  for (let y = 5; y < h - 3; y += 8) for (let x = 6; x < w - 4; x += 10) if (at(x, y) === FLOOR) lights.push({ x: x * T + 8, y: y * T + 8, r: 130, c: (x + y) % 3 ? 'a' : 'b', k: 0.34 });
  const occ = new Uint8Array(w * h); for (let i = 0; i < occ.length; i++) occ[i] = g[i] === WALL ? 1 : 0;
  return { kind, w, h, grid: g, px, occ, lights, barrels, doors, spawn: { x: cxT * T, y: (h - 4) * T }, center: { x: cxT * T, y: (h >> 1) * T } };
}
