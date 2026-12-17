import { GLYPH, S, rgb as parse, type Sprite } from '../gfx/art.ts';
import { Mode, VIEW_H, type RGB, type Renderer } from '../gfx/renderer.ts';
import { RARITIES } from './items.ts';
import { REWARD_INFO } from './run.ts';
import { PATTERNS, World, type Enemy } from './world.ts';
import { HEAT_VENT, RELOAD_AT, type Player } from './player.ts';

const W1: RGB = [1, 1, 1], BLACK: RGB = [0, 0, 0], ORANGE: RGB = [1, 0.5, 0.08], PINK: RGB = [1, 0.16, 0.42];
// Farben aus Hex-Werten nur einmal umrechnen
const hexes = new Map<string, RGB>();
const rgb = (h: string): RGB => { let c = hexes.get(h); if (!c) hexes.set(h, (c = parse(h))); return c; };
const mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

export function text(R: Renderer, s: string, x: number, y: number, c: RGB, a = 1, scale = 1, shadow = true) {
  let cx = Math.round(x - (s.length * 8 * scale) / 2) + 4 * scale;
  for (const ch of s) { const g = GLYPH[ch]; if (g && ch !== ' ') { if (shadow) R.quad(g, cx + 1, y + 1, 8 * scale, 11 * scale, 0, BLACK, a * 0.8, Mode.Alpha); R.quad(g, cx, y, 8 * scale, 11 * scale, 0, c, a, Mode.Alpha); } cx += 8 * scale; }
}
/** Figur an den Füßen verankert, mit Spiegelung auf nassem Boden */
function body(R: Renderer, s: Sprite, x: number, y: number, flip: boolean, o: { c?: RGB; flash?: number; scale?: number; lift?: number; a?: number; t: number }) {
  const k = o.scale ?? 1, w = s.w * k, h = s.h * k, l = o.lift ?? 0, X = Math.round(x), Y = Math.round(y);
  R.quad(s, X + Math.sin(o.t * 4 + y) * 0.8, Y + h / 2 + l - 2, flip ? -w : w, -h, 0, o.c ?? W1, 0.75, Mode.Reflect);
  return () => { R.quad(S.shadow, X, Y, w * 0.8, w * 0.32, 0, BLACK, 0.8, Mode.Alpha); R.quad(s, X, Y - h / 2 + 2 - l, flip ? -w : w, h, 0, o.c ?? W1, o.a ?? 1, Mode.Lit, o.flash ?? 0); };
}
const glow = (R: Renderer, x: number, y: number, r: number, c: RGB, a: number) => R.quad(S.glow, x, y, r * 2, r * 2, 0, c, a, Mode.Add);
function lineQuad(R: Renderer, x: number, y: number, x2: number, y2: number, w: number, c: RGB, a: number, s = S.px, mode: number = Mode.Add) { const dx = x2 - x, dy = y2 - y; R.quad(s, (x + x2) / 2, (y + y2) / 2, Math.hypot(dx, dy), w, Math.atan2(dy, dx), c, a, mode); }

export function drawWorld(R: Renderer, w: World, o: { crosshair?: { x: number; y: number }; shake: number; flashes: number; hud: boolean }) {
  const fx = w.fx, t = w.time, sec = w.sector;
  R.accentA = sec.a; R.accentB = sec.b; R.ambient = sec.ambient;
  const sh = fx.shake * o.shake, cx = w.camX + (Math.random() - 0.5) * sh, cy = w.camY + (Math.random() - 0.5) * sh;
  R.camX = Math.floor(cx) - 1; R.camY = Math.floor(cy) - 1; R.begin();
  R.waves = fx.waves; R.holes = w.shots.filter((s) => s.kind === 'hole').map((s) => ({ x: s.x, y: s.y, r: 42, s: s.vx || s.vy ? 0.25 : 0.95 }));
  const fl = Math.max(...w.players.map((p) => (p.dead ? 0 : p.flowLv)));
  Object.assign(R.post, { aberration: fx.aberration * o.flashes + fl * 0.02, glitch: fx.glitch * o.flashes, slow: Math.min(1, Math.max(0, w.slowT) * 4), flash: mul(fx.flash, o.flashes), hurt: Math.max(fx.hurt, ...w.players.map((p) => (!p.dead && p.hp / p.maxHp < 0.28 ? 0.35 + 0.2 * Math.sin(t * 6) : 0))), flow: fl / 5 });

  // ---------------------------------------------------------- Lichter
  for (const l of w.room.lights) R.addLight(l.x, l.y, l.r, l.c === 'a' ? sec.a : sec.b, l.k * (0.9 + 0.1 * Math.sin(t * 2 + l.x)) * (Math.sin(t * 31 + l.y) > 0.985 ? 0.4 : 1));
  for (const p of w.players) if (!p.dead) { R.addLight(p.x, p.y - 4, 175, [0.85, 0.88, 1], 0.85, true); R.addLight(p.x, p.y, 80, p.c, 0.25 + p.flowLv * 0.07); }
  for (const e of w.enemies) R.addLight(e.x, e.y - e.r, e.type === 'boss' ? 190 : 46 * e.scale, rgb(e.def.hex), e.type === 'boss' ? 0.55 : 0.75, e.type === 'boss');
  for (const s of w.shots) R.addLight(s.x, s.y, 46 * s.size, s.c, 0.8);
  w.eshots.forEach((b, i) => { if (w.eshots.length < 120 || i % 3 === 0) R.addLight(b.x, b.y, 34, b.c, 0.7); });
  for (const f of fx.flashes) R.addLight(f.x, f.y, f.r, f.c, f.k * (f.t / f.max), f.r > 85);
  for (const b of w.barrels) R.addLight(b.x, b.y, 42, ORANGE, b.fuse >= 0 ? 2.5 : 0.5);

  // ---------------------------------------------------------- Boden
  for (const s of fx.stains) glow(R, s.x, s.y, s.r, s.c, Math.min(1, s.t / 3) * 0.1);
  for (const z of w.zones) { const k = 1 - z.t / z.dur; R.quad(S.ring, z.x, z.y, z.r * 2.2, z.r * 2.2, 0, ORANGE, 0.9, Mode.Add); R.quad(S.orb, z.x, z.y, z.r * 2 * k, z.r * 2 * k, 0, ORANGE, 0.3, Mode.Add); }
  for (const s of w.spawns) {
    const k = Math.max(0, Math.min(1, 1 - s.t)), big = s.type === 'boss' ? 3 : s.elite ? 1.6 : 1, c: RGB = s.elite || big > 2 ? [1, 0.6, 0.1] : [1, 0.1, 0.35];
    R.quad(S.ring, s.x, s.y, (44 - 22 * k) * big, (44 - 22 * k) * big * 0.6, 0, c, 0.4 + k * 0.6, Mode.Add); R.quad(S.beam, s.x, s.y - 60, 120, 12 * big * k + 2, Math.PI / 2, c, 0.35 + 0.3 * Math.random(), Mode.Add); R.addLight(s.x, s.y, 70 * big, c, k);
    if (fx.often(0.5)) fx.part(s.x + (Math.random() - 0.5) * 24 * big, s.y, 0, -70 - Math.random() * 60, 0.5, 1.5, c, 0, 0);
  }
  for (const e of w.enemies) telegraph(R, w, e, t);

  // Münzen und Herzen liegen flach am Boden: ohne Sortierung und ohne Zwischenobjekte
  for (const k of w.pickups) {
    const coin = k.kind === 'coin', s = coin ? S.coin : S.heart, y = k.y - 5 + (k.t > 0.4 ? Math.sin(t * 5 + k.x) * 1.5 : 0);
    R.raw(S.glow, k.x, k.y - 5, 18, 18, 0, coin ? 1 : 0.1, coin ? 0.7 : 1, coin ? 0.1 : 0.4, 0.35, Mode.Add); R.raw(s, Math.round(k.x), Math.round(y), coin ? s.w * Math.max(0.3, Math.abs(Math.cos(t * 4 + k.x))) : s.w, s.h, 0, 1, 1, 1, 1, Mode.Lit);
  }

  // ---------------------------------------------------------- Figuren nach Tiefe sortiert
  const items: { y: number; f: () => void }[] = [];
  for (const q of w.props) items.push({ y: q.kind === 'door' ? 0 : q.y, f: prop(R, w, q, t) });
  for (const b of w.barrels) { const hot = b.fuse >= 0; items.push({ y: b.y, f: () => { R.quad(S.shadow, b.x, b.y, 14, 6, 0, BLACK, 0.8, Mode.Alpha); R.quad(S.px, b.x, b.y - 7, 12, 15, 0, [0.06, 0.06, 0.1], 1, Mode.Alpha); R.quad(S.px, b.x, b.y - 7, 10, 13, 0, [0.42, 0.16, 0.12], 1, Mode.Lit, hot ? 0.8 : 0); R.quad(S.px, b.x - 4, b.y - 7, 2, 13, 0, [0.22, 0.08, 0.1], 1, Mode.Lit); R.quad(S.px, b.x, b.y - 9, 10, 2, 0, mul(ORANGE, 1.6 + 0.5 * Math.sin(t * 5 + b.x)), 1, Mode.Alpha); R.quad(S.px, b.x, b.y - 4, 10, 1, 0, mul(ORANGE, 1.2), 1, Mode.Alpha); } }); }
  for (const e of w.enemies) items.push({ y: e.y, f: enemy(R, e, t) });
  for (const p of w.players) if (!p.dead) items.push({ y: p.y, f: player(R, w, p, t) });
  for (const q of w.echoes) { // Echo des Phantoms: flackernde Kopie, der Ring zeigt die Zeit bis zur Explosion
    const s = S[q.p.cid + '_0'], k = q.t / q.max; R.addLight(q.x, q.y, 70, q.p.c, 0.9);
    items.push({ y: q.y, f: () => { R.quad(S.ring, q.x, q.y, 96 * k + 8, 48 * k + 4, 0, q.p.c, 0.8, Mode.Add); R.quad(s, q.x + Math.sin(t * 60) * 0.7, q.y - s.h / 2 + 2, q.flip ? -s.w : s.w, s.h, 0, mul(q.p.c, 1.5), 0.65 + 0.2 * Math.sin(t * 37), Mode.Add); } });
  }
  for (const g of fx.ghosts) R.quad(g.s, g.x, g.y - g.s.h / 2 + 2, g.flip ? -g.s.w : g.s.w, g.s.h, 0, mul(g.c, 1.6), (g.t / g.max) * 0.55, Mode.Add, 0);
  items.sort((a, b) => a.y - b.y); for (const i of items) i.f();

  // ---------------------------------------------------------- Strahlen und Geschosse
  for (const l of w.lasers) {
    const x = l.from.x, y = l.from.y - l.from.r, x2 = x + Math.cos(l.a) * l.len, y2 = y + Math.sin(l.a) * l.len;
    if (l.warn > 0) lineQuad(R, x, y, x2, y2, 1, ORANGE, 0.4 + 0.4 * Math.sin(t * 40));
    else { lineQuad(R, x, y, x2, y2, 30, ORANGE, 0.5, S.beam); lineQuad(R, x, y, x2, y2, 10 + Math.sin(t * 50) * 2, [1.4, 0.9, 0.4], 1, S.beam); lineQuad(R, x, y, x2, y2, 3, [1.8, 1.7, 1.5], 1); glow(R, x2, y2, 26, ORANGE, 0.9); for (let d = 20; d < l.len; d += 45) R.addLight(x + Math.cos(l.a) * d, y + Math.sin(l.a) * d, 70, ORANGE, 1.3); }
  }
  for (const b of fx.beams) {
    const k = b.t / b.max;
    if (b.jag) { const n = Math.max(2, Math.ceil(Math.hypot(b.x2 - b.x, b.y2 - b.y) / 11)); let px = b.x, py = b.y; for (let i = 1; i <= n; i++) { const j = i === n ? 0 : 9, nx = b.x + ((b.x2 - b.x) * i) / n + (Math.random() - 0.5) * j, ny = b.y + ((b.y2 - b.y) * i) / n + (Math.random() - 0.5) * j; lineQuad(R, px, py, nx, ny, 6, b.c, k * 0.5, S.beam); lineQuad(R, px, py, nx, ny, 1.3, [1.2, 1.6, 1.8], k); px = nx; py = ny; } }
    else { lineQuad(R, b.x, b.y, b.x2, b.y2, b.w * 2.6 * k, b.c, k * 0.7, S.beam); lineQuad(R, b.x, b.y, b.x2, b.y2, b.w * k, mul(b.c, 1.6), k, S.beam); lineQuad(R, b.x, b.y, b.x2, b.y2, Math.max(1, b.w * 0.25 * k), [2, 2, 2], k); }
  }
  for (const s of w.shots) {
    const a = Math.atan2(s.vy, s.vx), v = Math.hypot(s.vx, s.vy);
    if (s.kind === 'orb') { const p = 1 + 0.12 * Math.sin(t * 22); glow(R, s.x, s.y, 34 * p, s.c, 0.9); R.quad(S.orb, s.x, s.y, 14 * p, 14 * p, 0, [1.4, 1.9, 2], 1, Mode.Alpha); R.quad(S.ring, s.x, s.y, 164, 164, t, s.c, 0.16, Mode.Add); }
    else if (s.kind === 'hole') { const r = v ? 8 : 15 + Math.sin(t * 25) * 1.5; glow(R, s.x, s.y, r * 4, s.c, 0.8); R.quad(S.ring, s.x, s.y, r * 3.4, r * 3.4, t * 8, [1.4, 0.7, 2], 1, Mode.Add); R.quad(S.orb, s.x, s.y, r * 2, r * 2, 0, BLACK, 1, Mode.Alpha); R.addLight(s.x, s.y, 150, s.c, 1.6); }
    else { const l = (s.kind === 'rocket' ? 14 : 9 + v * 0.016) * s.size; R.quad(S.streak, s.x - Math.cos(a) * l * 0.8, s.y - Math.sin(a) * l * 0.8, l * 2.4, 4 * s.size, a, s.c, 0.8, Mode.Add); R.quad(S.bullet, s.x, s.y, l, 3.4 * s.size, a, mul(s.c, 1.9), 1, Mode.Alpha); R.quad(S.px, s.x, s.y, l * 0.6, 1.4 * s.size, a, [2.2, 2.2, 2.2], 1, Mode.Alpha); glow(R, s.x, s.y, 11 * s.size, s.c, 0.45); if ((s.kind === 'rocket' || s.kind === 'ricochet') && fx.often(1)) fx.part(s.x, s.y, (Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20, 0.35, 2.5, s.c, 0, 1); }
  }
  for (const s of fx.slashes) { const k = s.t / s.max, sz = s.r * 2 * (1.12 - k * 0.12); R.quad(S.slash, s.x, s.y, sz, s.flip ? -sz : sz, s.a + (s.flip ? -1 : 1) * (0.5 - k) * 0.7, mul(s.c, 2.2), k, Mode.Add); R.quad(S.slash, s.x, s.y, sz * 0.94, s.flip ? -sz * 0.94 : sz * 0.94, s.a + (s.flip ? -1 : 1) * (0.5 - k) * 0.7, [1.5, 1.5, 1.5], k * k, Mode.Add); }
  R.particles(fx, S.px, S.smoke);
  for (const b of w.eshots) { // gegnerische Kugeln über allen Effekten, immer gut lesbar: dunkler Rand, weißer Kern
    const p = 1 + 0.12 * Math.sin(t * 18 + b.x * 0.1), r = b.r * p; glow(R, b.x, b.y, r * 3.6, b.c, 0.6); R.quad(S.orb, b.x, b.y, r * 2 + 3, r * 2 + 3, 0, [0.08, 0, 0.05], 1, Mode.Alpha); R.quad(S.orb, b.x, b.y, r * 2 + 1, r * 2 + 1, 0, mul(b.c, 1.7), 1, Mode.Alpha); R.quad(S.orb, b.x, b.y, r * 1.05, r * 1.05, 0, [2.2, 2, 2.1], 1, Mode.Alpha);
    if (Math.hypot(b.vx, b.vy) > 350) R.quad(S.streak, b.x - b.vx * 0.03, b.y - b.vy * 0.03, 34, 5, Math.atan2(b.vy, b.vx), b.c, 1, Mode.Add);
  }
  // Neonregen
  for (let i = 0; i < 70; i++) { const sp = 250 + ((i * 37) % 130), x = R.camX + ((((i * 97.3 + t * 46 - R.camX * 1.1) % (R.viewW + 60)) + R.viewW + 60) % (R.viewW + 60)) - 30, y = R.camY + ((((i * 61.7 + t * sp - R.camY * 1.1) % 400) + 400) % 400) - 20; R.quad(S.px, x, y, 9 + (i % 6), 0.8, 1.4, i % 2 ? sec.a : sec.b, 0.14, Mode.Add); }
  for (const s of fx.texts) { const k = s.t / s.max, pop = 1 + Math.max(0, k - 0.8) * 2.5; text(R, s.s, s.x, s.y, mul(s.c, 1.3), Math.min(1, k * 2.5), s.scale * pop); }
  if (o.hud) { overlays(R, w, t); if (o.crosshair) { const p = w.players[0], x = o.crosshair.x, y = o.crosshair.y, c = p.focusT > 0 ? ([0.4, 1.8, 2] as RGB) : mul(p.c, 1.8), k = 13 + p.recoil * 2.5; R.quad(S.cross, x, y, k, k, 0, BLACK, 0.7, Mode.Alpha); R.quad(S.cross, x, y, k, k, 0, c, 1, Mode.Alpha); } }
  R.end(cx - Math.floor(cx), cy - Math.floor(cy));
}

function telegraph(R: Renderer, w: World, e: Enemy, t: number) {
  const y = e.y - e.r;
  if (e.type === 'lancer' && e.state === 'aim') { const l = w.rayLen(e.x, y, e.aim, 600), lock = e.t <= 0.24; lineQuad(R, e.x, y, e.x + Math.cos(e.aim) * l, y + Math.sin(e.aim) * l, lock ? 2.5 : 1, lock ? [1.6, 0.7, 1] : PINK, lock ? 1 : 0.6); }
  if (e.type === 'brute' && e.state === 'wind') { const l = 150; for (let i = 0; i < 5; i++) { const d = 18 + ((i * 30 + t * 130) % l); R.quad(S.px, e.x + Math.cos(e.aim) * d, e.y - 4 + Math.sin(e.aim) * d, 9, 16, e.aim, ORANGE, 0.5 * (1 - d / l), Mode.Add); } lineQuad(R, e.x, e.y - 4, e.x + Math.cos(e.aim) * l, e.y - 4 + Math.sin(e.aim) * l, 24, ORANGE, 0.35, S.beam); }
  if (e.type === 'skitter' && e.state === 'wind') lineQuad(R, e.x, y, e.x + Math.cos(e.aim) * 62, y + Math.sin(e.aim) * 62, 10, PINK, 0.6, S.beam);
  if (e.link) { const c = rgb(e.def.hex), q = e.link, ty = q.y - q.r; lineQuad(R, e.x, y - 6, q.x, ty, 8 + 2 * Math.sin(t * 14), c, 0.55, S.beam); lineQuad(R, e.x, y - 6, q.x, ty, 1.2, mul(c, 1.5), 0.9); R.quad(S.ring, q.x, ty, q.r * 3.4, q.r * 3.4, 0, c, 0.5, Mode.Add); }
  if (e.elite) R.quad(S.ring, e.x, e.y, 42 + 3 * Math.sin(t * 5), 24, 0, [1, 0.6, 0.1], 0.8, Mode.Add);
}
function enemy(R: Renderer, e: Enemy, t: number) {
  const f = Math.floor(e.anim) % 4, wind = e.state === 'wind' || e.state === 'aim', boss = e.type === 'boss', lift = e.def.fly ? 6 + Math.sin(t * 3 + e.anim * 0.05) * 2 : 0;
  const jig = e.state === 'wind' ? Math.sin(t * 70) * 1.2 : 0, flip = !boss && (e.state === 'move' ? e.vx < 0 : Math.cos(e.aim) < 0), s = S[`${e.type}_${e.state === 'wind' && e.type === 'skitter' ? 0 : f}`];
  const draw = body(R, s, e.x + jig, e.y, flip, { scale: e.scale, lift, flash: boss ? e.flash * 0.28 : Math.min(1, e.flash + (wind ? 0.25 + 0.25 * Math.sin(t * 34) : 0)), t, c: e.elite ? [1.25, 1.05, 0.75] : W1 });
  return () => {
    if (boss) { const cy = e.y - 34; R.quad(S.roulette, e.x, cy, 116, 116, e.spin, [0.75, 0.75, 0.75], 1, Mode.Lit); }
    draw(); glow(R, e.x, e.y - e.r - lift, e.r * 2.1, rgb(e.def.hex), boss ? 0.08 : wind ? 0.75 : e.type === 'mender' ? 0.08 : 0.2);
    if (wind && !boss) text(R, '!', e.x, e.y - e.r * 2 - 15, e.type === 'brute' || e.type === 'mortar' ? [2, 1, 0.2] : [2, 0.5, 0.9], 1, 1);
    if (boss && e.state !== 'move' && e.pat >= 0) text(R, PATTERNS[e.pat], e.x, e.y - 100, [1.8, 1.2, 0.3], 1);
    if (!boss && e.hp < e.maxHp) { const bw = 10 + e.r * 1.4, y = e.y - s.h * e.scale - 2 - lift; R.quad(S.px, e.x, y, bw + 2, 4, 0, BLACK, 0.8, Mode.Alpha); R.quad(S.px, e.x - (bw * (1 - Math.max(0, e.hp / e.maxHp))) / 2, y, bw * Math.max(0, e.hp / e.maxHp), 2, 0, e.elite ? [1.5, 0.9, 0.2] : [1.4, 0.2, 0.4], 1, Mode.Alpha); }
  };
}
function player(R: Renderer, w: World, p: Player, t: number) {
  const s = S[w.heroSprite(p)], slash = p.dashT > 0, draw = body(R, s, p.x, p.y, p.face < 0, { t, flash: p.dieT > 0.8 ? 0.6 : p.iframes > 0 && !slash && p.iframes > 0.25 && Math.sin(t * 45) > 0 ? 0.5 : 0, a: slash ? 0.65 : 1 }), back = Math.sin(p.aim) < -0.45, g = p.slot.w, gs = S['w_' + g.cls];
  const gun = () => {
    const kat = g.cls === 'katana', d = (kat ? 11 : 7) - p.recoil * 1.2, swing = kat ? (p.comboT > 0.35 ? (p.combo % 2 ? -1.1 : 1.1) : 0.7 * p.face) : 0, a = p.aim + swing, x = p.x + Math.cos(a) * d, y = p.y - 8 + Math.sin(a) * d, c: RGB = g.rarity >= 4 ? [1.35, 1.1, 0.7] : W1;
    R.quad(gs, x, y, gs.w, p.face < 0 ? -gs.h : gs.h, a, c, 1, Mode.Lit, Math.min(0.7, p.recoil * 0.2)); if (g.rarity >= 3) glow(R, x, y, 15, rgb(RARITIES[g.rarity].color), 0.5);
  };
  return () => {
    const q = p.scarf, c = mul(p.c, 1.5 + p.flowLv * 0.25); for (let i = q.length - 1; i > 0; i--) lineQuad(R, q[i].x, q[i].y, q[i - 1].x, q[i - 1].y, 3.2 - i * 0.2, c, 1, S.px, Mode.Alpha);
    if (back) gun(); draw(); if (!back) gun();
    if (p.flowLv > 0) { glow(R, p.x, p.y - 9, 22 + p.flowLv * 5, p.c, 0.05 + p.flowLv * 0.025); if (w.fx.often(p.flowLv * 0.1)) w.fx.part(p.x + (Math.random() - 0.5) * 14, p.y, 0, -40, 0.5, 1.5, p.c, 0, 0); }
    if (p.cid === 'nova' && p.heat >= HEAT_VENT) glow(R, p.x, p.y - 8, 16 + p.heat * 0.2, p.c, 0.2 + 0.1 * Math.sin(t * (8 + p.heat * 0.2)));
    for (const d of p.drones) { const hot = p.frenzy > 0; glow(R, d.x, d.y, hot ? 13 : 10, p.c, hot ? 0.4 : 0.3); R.quad(S.drone, Math.round(d.x), Math.round(d.y - d.kick * 2), p.face < 0 ? -S.drone.w : S.drone.w, S.drone.h, 0, W1, 1, Mode.Lit, d.kick * 0.3); }
    if (p.parryT > 0) R.quad(S.ring, p.x, p.y - 8, 46, 46, 0, [1.5, 1.5, 1.7], 0.8, Mode.Add);
  };
}
function prop(R: Renderer, w: World, q: World['props'][number], t: number): () => void {
  if (q.kind === 'door') {
    const i = REWARD_INFO[q.door!.reward], c = rgb(i.hex), k = Math.min(1, q.t * 2), y = q.y - 15; R.addLight(q.x, q.y + 8, 110, c, 1.5 * k);
    return () => {
      R.quad(S.door, q.x, y, 32, 32, 0, mul(c, 1.1), 1, Mode.Lit); R.quad(S.beam, q.x, y + 2, 26, 46 * k, 0, c, 0.4 + 0.1 * Math.sin(t * 4), Mode.Add); R.quad(S[i.icon], q.x, y + 3 + Math.sin(t * 3) * 1.2, 10, 10, 0, mul(c, 1.3), k, Mode.Lit);
      glow(R, q.x, q.y + 6, 30, c, 0.3); text(R, i.name, q.x, q.y + 11, mul(c, 1.5), k);
    };
  }
  const m = q.kind.startsWith('m_');
  if (m || q.kind === 'crate') {
    const s = S[q.kind === 'crate' && q.used ? 'crate_open' : q.kind], c: RGB = q.curse ? [1, 0.15, 0.6] : [1, 0.7, 0.15], d = body(R, s, q.x, q.y, false, { t }); R.addLight(q.x, q.y + 6, 95, c, q.used ? 0.4 : 1.4);
    return () => { if (!q.used && !m) { R.quad(S.beam, q.x, q.y - 60, 130, 34, Math.PI / 2, c, 0.22 + 0.06 * Math.sin(t * 3), Mode.Add); } d(); if (!q.used) glow(R, q.x, q.y - 8, 34, c, 0.25); };
  }
  if (q.used) return () => {};
  const c: RGB = q.kind === 'chip' ? [0.2, 1, 0.55] : [0.7, 0.35, 1], y = q.y - 14 + Math.sin(t * 3) * 2.5; R.addLight(q.x, q.y, 95, c, 1.5);
  return () => { R.quad(S.beam, q.x, q.y - 55, 120, 26, Math.PI / 2, c, 0.28, Mode.Add); R.quad(S['i_' + q.kind], q.x, y, 20, 20, 0, mul(c, 1.2), 1, Mode.Lit); glow(R, q.x, y, 26, c, 0.5); R.quad(S.ring, q.x, q.y, 34, 17, 0, c, 0.7, Mode.Add); };
}
function overlays(R: Renderer, w: World, t: number) {
  for (const p of w.players) {
    if (p.dead) continue; const y = Math.round(p.y - 33), x = Math.round(p.x);
    if (w.players.length > 1) text(R, 'P' + (p.id + 1), x, y - 6, mul(p.c, 1.4), 0.9);
    if (p.reloadT > 0) {
      const W = 44, k = 1 - p.reloadT / p.reloadDur, L = x - W / 2; R.quad(S.px, x, y, W + 4, 7, 0, BLACK, 0.85, Mode.Alpha); R.quad(S.px, x, y, W, 3, 0, [0.3, 0.32, 0.45], 1, Mode.Alpha);
      R.quad(S.px, L + W * (RELOAD_AT + p.sweet / 2), y, W * p.sweet, 5, 0, p.reloadTried ? [0.5, 0.15, 0.2] : [0.3, 1.6, 0.8], 1, Mode.Alpha); R.quad(S.px, L + W * Math.max(0, Math.min(1, k)), y, 2, 8, 0, [2, 2, 2], 1, Mode.Alpha);
    }
    if (p.cid === 'nova' && (p.heat > 1 || p.overheat > 0)) { // Hitze: Strich bei der Schwelle, blinkt kurz vor dem Überhitzen
      const W = 30, hy = p.y + 11, off = p.overheat > 0, k = off ? p.overheat / 1.5 : p.heat / 100, c: RGB = off ? [0.6, 0.6, 0.7] : p.heat > 80 && Math.sin(t * 30) > 0 ? [2.2, 2, 1.6] : p.heat >= HEAT_VENT ? [1.8, 0.75, 0.15] : [1, 0.45, 0.2];
      R.quad(S.px, x, hy, W + 2, 4, 0, BLACK, 0.85, Mode.Alpha); R.quad(S.px, x - (W * (1 - k)) / 2, hy, W * k, 2, 0, c, 1, Mode.Alpha); R.quad(S.px, x - W / 2 + (W * HEAT_VENT) / 100, hy, 1, 4, 0, [1.6, 1.6, 1.7], 1, Mode.Alpha);
    }
    for (let i = 0, n = p.maxDashes; i < n; i++) if (p.dashes < n) R.quad(S.px, x - (n - 1) * 3.5 + i * 7, p.y + 6, 5, 2, 0, i < p.dashes ? mul(p.c, 1.4) : [0.25, 0.25, 0.35], 1, Mode.Alpha);
  }
  if (w.near && w.state) { const q = w.near; if (q.kind !== 'door') text(R, q.label, q.x, q.y - (q.kind.startsWith('m_') ? 52 : 38), [1.5, 1.5, 1.6], 1); }
  // Pfeile zu den letzten Gegnern außerhalb des Bildes
  if (w.state === 'fight' && w.enemies.length <= 4) for (const e of w.enemies) { const sx = e.x - R.camX, sy = e.y - R.camY; if (sx > 0 && sy > 0 && sx < R.viewW && sy < VIEW_H) continue; const x = Math.max(16, Math.min(R.viewW - 16, sx)), y = Math.max(16, Math.min(VIEW_H - 16, sy)); glow(R, x + R.camX, y + R.camY, 14, [1, 0.1, 0.3], 0.7 + 0.3 * Math.sin(t * 8)); R.quad(S.px, x + R.camX, y + R.camY, 6, 6, Math.PI / 4, [1.8, 0.3, 0.5], 1, Mode.Alpha); }
}
