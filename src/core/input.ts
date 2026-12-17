// Eingabe wird zu einem neutralen Zustand pro Spieler. Tastatur, Gamepad und Bot sind austauschbar.
export interface Input {
  mx: number; my: number; aim: number; aimDist: number; hasAim: boolean;
  fire: boolean; parry: boolean; dash: boolean; skill: boolean; reload: boolean; swap: boolean; interact: boolean;
}
export const emptyInput = (): Input => ({ mx: 0, my: 0, aim: 0, aimDist: 80, hasAim: false, fire: false, parry: false, dash: false, skill: false, reload: false, swap: false, interact: false });

const down = new Set<string>(), pressed = new Set<string>();
export const mouse = { x: 0, y: 0 };
export let lastDevice: 'kbm' | 'pad' = 'kbm';
/** wird vor allem anderen gefragt; true = Taste verbraucht (Menüs) */
export const hooks: { key?: (code: string) => boolean } = {};

export function initInput(canvas: HTMLElement) {
  addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement) return;
    if (e.repeat) { if (e.code === 'Space' || e.code === 'Tab') e.preventDefault(); return; }
    lastDevice = 'kbm';
    if (hooks.key?.(e.code)) { e.preventDefault(); return; }
    if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    down.add(e.code); pressed.add(e.code);
  });
  addEventListener('keyup', (e) => down.delete(e.code));
  addEventListener('blur', () => down.clear());
  addEventListener('mousemove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; lastDevice = 'kbm'; });
  canvas.addEventListener('mousedown', (e) => { down.add('M' + e.button); pressed.add('M' + e.button); e.preventDefault(); });
  addEventListener('mouseup', (e) => down.delete('M' + e.button));
  addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', () => pressed.add('Wheel'), { passive: true });
}
export function clearPressed() { pressed.clear(); }
export function flushInput() { pressed.clear(); down.clear(); }

/** aim wird aus der Mausposition relativ zum Spieler (Bildschirmpixel sx/sy) berechnet */
export function readKbm(sx: number, sy: number, pxScale: number): Input {
  const i = emptyInput(), k = (c: string) => (down.has(c) ? 1 : 0), p = (c: string) => pressed.has(c);
  i.mx = Math.max(k('KeyD'), k('ArrowRight')) - Math.max(k('KeyA'), k('ArrowLeft')); i.my = Math.max(k('KeyS'), k('ArrowDown')) - Math.max(k('KeyW'), k('ArrowUp'));
  const l = Math.hypot(i.mx, i.my); if (l > 1) { i.mx /= l; i.my /= l; }
  const dx = mouse.x - sx, dy = mouse.y - sy; i.aim = Math.atan2(dy, dx); i.aimDist = Math.hypot(dx, dy) / pxScale; i.hasAim = true;
  i.fire = down.has('M0'); i.parry = p('M2'); i.dash = p('Space'); i.skill = p('KeyE'); i.reload = p('KeyR'); i.swap = p('KeyQ') || p('Wheel'); i.interact = p('KeyF');
  return i;
}

const prev: boolean[][] = [];
const lastAim: number[] = [];
export function pads(): Gamepad[] { return (navigator.getGamepads?.() ?? []).filter((g): g is Gamepad => !!g && g.connected); }
function edge(g: Gamepad, b: number) { const now = !!g.buttons[b]?.pressed, was = !!prev[g.index]?.[b]; return now && !was; }
export function endPadFrame() { for (const g of pads()) prev[g.index] = g.buttons.map((b) => b.pressed); }
const dz = (v: number) => (Math.abs(v) < 0.2 ? 0 : (v - Math.sign(v) * 0.2) / 0.8);

export function readPad(g: Gamepad): Input {
  const i = emptyInput(); i.mx = dz(g.axes[0] ?? 0); i.my = dz(g.axes[1] ?? 0);
  const ax = dz(g.axes[2] ?? 0), ay = dz(g.axes[3] ?? 0);
  if (Math.hypot(ax, ay) > 0.25) { lastAim[g.index] = Math.atan2(ay, ax); i.hasAim = true; } else if (Math.hypot(i.mx, i.my) > 0.3) lastAim[g.index] = Math.atan2(i.my, i.mx);
  i.aim = lastAim[g.index] ?? 0; i.aimDist = 110;
  i.fire = (g.buttons[7]?.value ?? 0) > 0.35; i.parry = edge(g, 6) || edge(g, 1); i.dash = edge(g, 0) || edge(g, 4); i.skill = edge(g, 5); i.reload = edge(g, 2); i.swap = edge(g, 3); i.interact = edge(g, 2);
  if (g.buttons.some((b) => b.pressed) || i.mx || i.my) lastDevice = 'pad';
  return i;
}
/** Menünavigation per Gamepad, als Tastencodes */
export function padMenu(): string[] {
  const out: string[] = [];
  for (const g of pads()) {
    if (edge(g, 12)) out.push('ArrowUp'); if (edge(g, 13)) out.push('ArrowDown'); if (edge(g, 14)) out.push('ArrowLeft'); if (edge(g, 15)) out.push('ArrowRight');
    if (edge(g, 0)) out.push('Enter'); if (edge(g, 1)) out.push('Escape'); if (edge(g, 9)) out.push('Start' + g.index);
    const st = stick[g.index] ?? false, x = g.axes[0] ?? 0, y = g.axes[1] ?? 0, on = Math.hypot(x, y) > 0.6;
    if (on && !st) out.push(Math.abs(x) > Math.abs(y) ? (x > 0 ? 'ArrowRight' : 'ArrowLeft') : y > 0 ? 'ArrowDown' : 'ArrowUp');
    stick[g.index] = on;
  }
  if (out.length) lastDevice = 'pad';
  return out;
}
const stick: boolean[] = [];
export function rumble(index: number, strong: number, weak: number, ms: number) {
  const g = navigator.getGamepads?.()[index] as (Gamepad & { vibrationActuator?: { playEffect(t: string, o: object): Promise<unknown> } }) | null;
  g?.vibrationActuator?.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {});
}
