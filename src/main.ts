import '@fontsource/press-start-2p/latin-400.css';
import '@fontsource/vt323/latin-400.css';
import './ui/style.css';
import { beatPulse, initAudio, music, setVolumes, sfx } from './core/audio.ts';
import { clearPressed, endPadFrame, flushInput, initInput, lastDevice, mouse, padMenu, pads, readKbm, readPad } from './core/input.ts';
import { randomSeed } from './core/rng.ts';
import { ATLAS, buildAtlas } from './gfx/art.ts';
import { Renderer, VIEW_H } from './gfx/renderer.ts';
import { botInput } from './game/bot.ts';
import { CHAR_KEYS } from './game/data.ts';
import { drawWorld } from './game/draw.ts';
import { Player } from './game/player.ts';
import { Run, SECTOR_COUNT } from './game/run.ts';
import { World, type Prop } from './game/world.ts';
import { persist, save } from './save.ts';
import { chipProp, crateProp, crateShop, moneyWheel, scrollProp, shopProp, upgradeWheel } from './ui/loot.ts';
import { gameOver, help, padStart, pause, title, type StartOpts } from './ui/screens.ts';
import { banner, closeAll, drawFps, drawHud, initUi, menuKey, modalOpen, showHud } from './ui/ui.ts';

const canvas = document.getElementById('game') as HTMLCanvasElement;
let R: Renderer, world: World, mode: 'title' | 'run' = 'title', fade = 0, fadeTo = 1, uploaded: object | null = null, last: StartOpts | null = null, botPlays = false;

let idle = 0;
function attract() {
  idle = 0; const i = Math.floor(Math.random() * CHAR_KEYS.length), a = CHAR_KEYS[i], b = CHAR_KEYS[(i + 1 + Math.floor(Math.random() * (CHAR_KEYS.length - 1))) % CHAR_KEYS.length];
  const run = new Run({ seed: randomSeed(), daily: false, difficulty: 0, runes: [], chars: [a, b] }); run.sector = Math.floor(Math.random() * 3); run.index = 2 + Math.floor(Math.random() * 3);
  world = new World(run, [new Player(0, a, run), new Player(1, b, run)], true); for (const p of world.players) { p.maxHp = p.hp = 900; for (const s of p.slots) s.w = { ...s.w, dmg: s.w.dmg * 2.4 }; }
  world.onGameOver = attract; world.onInteract = attract; fade = 0;
}
function toTitle() { mode = 'title'; showHud(false); attract(); title(start); }
function start(o: StartOpts) {
  last = o; const run = new Run(o.cfg), players = o.cfg.chars.map((c, i) => new Player(i, c, run)); if (players[1]) players[1].padIndex = o.p2Pad;
  if (o.cfg.runes.includes('chip')) players[0].addChip(run.chip(run.lootRng('rune')));
  world = new World(run, players); world.onBanner = banner; world.onInteract = interact; world.onGameOver = () => finish(); mode = 'run'; fade = 0; flushInput(); showHud(true); banner(world.sector.name, `Seed ${o.cfg.seed}`.replace(/[<>&]/g, ''), world.sector.ah);
  if (!save.seenHelp) { save.seenHelp = true; persist(); help(() => flushInput()); }
}
function finish() { showHud(false); gameOver(world.run, () => start({ ...last!, cfg: { ...last!.cfg, seed: last!.cfg.daily ? last!.cfg.seed : randomSeed() } }), toTitle); }

async function interact(q: Prop, p: Player) {
  const run = world.run; flushInput();
  switch (q.kind) {
    case 'door': {
      sfx.door(); q.used = true; fadeTo = 0; await new Promise((r) => setTimeout(r, 260)); fadeTo = 1; run.enter(q.door!);
      if (run.sector >= SECTOR_COUNT) { run.sector = SECTOR_COUNT - 1; run.won = true; run.score += Math.round(20000 * run.diff.score); finish(); return; }
      world.loadRoom(q.door!); fade = 0; if (run.index === 0) banner(world.sector.name, `Sektor ${run.sector + 1}`, world.sector.ah); return;
    }
    case 'crate': await crateProp(run, p, q); break;
    case 'chip': await chipProp(run, p, q); break;
    case 'scroll': await scrollProp(p, q); break;
    case 'm_shop': await shopProp(run, p, q); break;
    case 'm_crate': await crateShop(run, p); break;
    case 'm_wheel': await moneyWheel(run, p, q); break;
    case 'm_upgrade': await upgradeWheel(run, p); break;
  }
  flushInput();
}
function doPause() { if (mode === 'run' && !modalOpen() && world.overT <= 0 && fadeTo > 0) { flushInput(); pause(world.run, finish); } }

function readInputs() {
  if (mode === 'title' || botPlays) { for (const p of world.players) botInput(world, p); return; }
  const list = pads(), sx = innerWidth / R.viewW, sy = innerHeight / VIEW_H, p2 = world.players[1]?.padIndex ?? -1;
  for (const p of world.players) {
    if (p.padIndex >= 0) { const g = list.find((x) => x.index === p.padIndex); if (g) p.input = readPad(g); continue; }
    const g = list.find((x) => x.index !== p2), pad = g && readPad(g); if (pad && lastDevice === 'pad') { p.input = pad; continue; }
    p.input = readKbm((p.x - world.camX) * sx, (p.y - 8 - world.camY) * sy, sy);
  }
}

let prev = 0, cursor: boolean | null = null; const perf = { ms: 0, sprites: 0 };
function frame(now: number) {
  requestAnimationFrame(frame); const gap = now - prev, dt = Math.min(0.05, gap / 1000 || 0.016); prev = now; const t0 = performance.now();
  for (const c of padMenu()) { if (c.startsWith('Start')) { if (!padStart(+c.slice(5))) { if (modalOpen()) menuKey('Escape'); else doPause(); } } else if (modalOpen()) menuKey(c); }
  world.viewW = R.viewW; const live = mode === 'title' || !modalOpen();
  if (live && fadeTo > 0) { readInputs(); world.update(dt); if (mode === 'title' && world.state === 'clear' && (idle += dt) > 2.5) attract(); }
  clearPressed(); endPadFrame();
  if (uploaded !== world.room) { uploaded = world.room; const r = world.room; R.setRoom(r.px.d, r.px.w, r.px.h, r.occ, r.w, r.h); }
  fade += (fadeTo - fade) * Math.min(1, dt * (fadeTo ? 5 : 16)); R.time = world.time; R.beat = beatPulse(now / 1000); R.post.crt = save.settings.crt; R.post.fade = fade * (mode === 'title' ? 0.85 : 1);
  const play = mode === 'run', kbm = lastDevice === 'kbm'; if (cursor !== play) { cursor = play; canvas.style.cursor = play ? 'none' : 'default'; } if (!live) music.intensity += (0.2 - music.intensity) * dt * 2;
  drawWorld(R, world, { hud: play && !modalOpen(), crosshair: play && kbm ? { x: world.camX + (mouse.x / innerWidth) * R.viewW, y: world.camY + (mouse.y / innerHeight) * VIEW_H } : undefined, shake: live ? save.settings.shake : 0, flashes: save.settings.flashes });
  if (play) drawHud(world, !kbm, now); const work = performance.now() - t0; drawFps(!!save.settings.fps, gap, work); perf.ms = perf.ms * 0.95 + work * 0.05; perf.sprites = R.spriteCount;
}

async function boot() {
  R = new Renderer(canvas); await document.fonts.load('22px VT323'); R.setAtlas(await buildAtlas(), ATLAS); initInput(canvas); initUi(doPause); setVolumes(save.settings.sfx, save.settings.music);
  // Browser erlauben Ton erst nach der ersten Eingabe
  for (const e of ['pointerdown', 'keydown']) addEventListener(e, initAudio); addEventListener('blur', doPause); toTitle(); requestAnimationFrame(frame);
  if (import.meta.env.DEV) Object.assign(window, { __dev: { get world() { return world; }, get R() { return R; }, perf, start, closeAll, bot: (v: boolean) => (botPlays = v), interact } });
}
boot().catch((e: unknown) => { const d = document.createElement('div'); d.className = 'screen modal solid'; const h = document.createElement('h2'), p = document.createElement('p'); h.textContent = 'START FEHLGESCHLAGEN'; p.textContent = e instanceof Error ? e.message : String(e); d.append(h, p); document.getElementById('ui')!.append(d); console.error(e); });
