// Einfacher Autopilot: spielt den Hintergrund des Titelbilds und testet das Spiel automatisch.
import type { Player } from './player.ts';
import { WALL } from './rooms.ts';
import { angDiff, type World } from './world.ts';

export function botInput(w: World, p: Player, skill = 1) {
  const i = p.input, t = w.nearest(p.x, p.y - 8, 900); i.mx = i.my = 0; i.hasAim = true; i.fire = false;
  let fx = 0, fy = 0;
  const push = (x: number, y: number, r: number, k: number) => { const dx = p.x - x, dy = p.y - 8 - y, d = Math.hypot(dx, dy); if (d < r && d > 0.1) { fx += (dx / d) * k * (1 - d / r); fy += (dy / d) * k * (1 - d / r); } };
  for (const b of w.eshots) { // dort ausweichen, wo die Kugel sein wird
    const v = Math.hypot(b.vx, b.vy) || 1, rx = p.x - b.x, ry = p.y - 8 - b.y, along = (rx * b.vx + ry * b.vy) / v, side = (rx * -b.vy + ry * b.vx) / v;
    if (along > 0 && along < 110 && Math.abs(side) < 16) { const s = side >= 0 ? 1 : -1, k = 2.4 * (1 - along / 110); fx += (-b.vy / v) * s * k; fy += (b.vx / v) * s * k;
      if (along < 22 && Math.abs(side) < 9) { if (p.dashes > 0 && Math.random() < 0.16 * skill) i.dash = true; else if (Math.random() < 0.22 * skill) i.parry = true; } }
  }
  for (const z of w.zones) push(z.x, z.y, z.r + 26, 4);
  for (const l of w.lasers) { const a = Math.atan2(p.y - 8 - (l.from.y - l.from.r), p.x - l.from.x), d = angDiff(a, l.a); if (Math.abs(d) < 0.5) { const s = d >= 0 ? 1 : -1; fx += -Math.sin(a) * s * 2; fy += Math.cos(a) * s * 2; if (Math.abs(d) < 0.1 && l.warn <= 0.05 && p.dashes) i.dash = true; } }
  for (const e of w.enemies) { if (e.state === 'lunge' && Math.hypot(e.x - p.x, e.y - p.y) < 34 && Math.random() < 0.4 * skill) i.parry = true; if (e.state === 'charge') push(e.x, e.y, 90, 4); }
  if (p.cid === 'nova' && p.heat > 78 && p.dashes > 0 && Math.random() < 0.3 * skill) i.dash = true;
  if (t) {
    const d = Math.hypot(t.x - p.x, t.y - p.y), cls = p.slot.w.cls, want = cls === 'katana' ? 24 : cls === 'shotgun' ? 70 : 135, a = Math.atan2(t.y - t.r - p.y + 8, t.x - p.x), see = w.sight(p.x, p.y, t.x, t.y);
    i.aim = a; i.aimDist = d; const k = d > want + 15 ? 1 : d < want - 20 ? -1 : 0; fx += Math.cos(a) * k - Math.sin(a) * 0.5 * Math.sin(w.time * 0.7); fy += Math.sin(a) * k + Math.cos(a) * 0.5 * Math.sin(w.time * 0.7);
    i.fire = see && (cls !== 'katana' || d < 60); if (see && p.slot.skillCd <= 0 && d < 170 && Math.random() < 0.05) i.skill = true;
    if (p.reloadT > 0 && !p.reloadTried) { const pr = 1 - p.reloadT / p.reloadDur; if (pr > 0.54 && Math.random() < 0.2 * skill) i.reload = true; }
    if (!see) { const g = Math.atan2(t.y - p.y, t.x - p.x) + Math.sin(w.time * 0.9) * 1.6; fx += Math.cos(g); fy += Math.sin(g); }
  } else { const q = w.props.find((x) => !x.used && x.kind !== 'door' && !x.kind.startsWith('m_')) ?? w.props.find((x) => x.kind === 'door' && !x.used) ?? { ...w.room.center }; const a = Math.atan2(q.y - p.y, q.x - p.x); i.aim = a; if (Math.hypot(q.x - p.x, q.y - p.y) > 14) { fx += Math.cos(a); fy += Math.sin(a); } else i.interact = true; }
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (w.at(p.x + dx * 20, p.y + dy * 18) === WALL) { fx -= dx * 0.7; fy -= dy * 0.7; }
  const l = Math.hypot(fx, fy); if (l > 0.15) { i.mx = fx / Math.max(1, l); i.my = fy / Math.max(1, l); }
}
