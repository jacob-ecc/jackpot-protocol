import { setVolumes, sfx } from '../core/audio.ts';
import { pads } from '../core/input.ts';
import { dailySeed, randomSeed } from '../core/rng.ts';
import { spriteURL } from '../gfx/art.ts';
import { CHARS, CHAR_KEYS, DIFFICULTIES, RUNES, RUNE_KEYS, RUNE_SLOTS, type CharId } from '../game/data.ts';
import { TAGS, WEAPONS } from '../game/items.ts';
import { ROOMS_PER_SECTOR, shardsFor, type Run, type RunConfig } from '../game/run.ts';
import { addScore, persist, save, type ScoreEntry } from '../save.ts';
import { on, open, type Modal } from './ui.ts';
import { colorOf, esc, itemBody, num } from './widgets.ts';

export interface StartOpts { cfg: RunConfig; p2Pad: number }
/** Gamepad von Spieler 2, −1 = kein Koop */
export let coopPad = -1;
let onPad: ((index: number) => void) | null = null;
export const padStart = (index: number) => { if (onPad) { onPad(index); return true; } return false; };

export function title(start: (o: StartOpts) => void) {
  const m = open(`<h1 class="logo">JACKPOT<br><em>PROTOCOL</em></h1><div class="menu"><button data-a="play" autofocus>SPIELEN</button><button data-a="daily">DAILY CHALLENGE</button><button data-a="runes">RUNEN</button><button data-a="scores">HIGHSCORES</button><button data-a="help">STEUERUNG</button><button data-a="opts">OPTIONEN</button></div><p class="foot">${num(save.shards)} Splitter</p>`, 'title');
  const refresh = () => { m.el.querySelector('.foot')!.textContent = `${num(save.shards)} Splitter`; };
  on(m, '.menu button', (b) => { const a = b.dataset.a; if (a === 'play' || a === 'daily') select(a === 'daily', (o) => { m.close(); start(o); }); else if (a === 'runes') runes(refresh); else if (a === 'scores') scores(); else if (a === 'help') help(); else options(); });
}

function select(daily: boolean, start: (o: StartOpts) => void) {
  let c1 = save.lastChar, c2: CharId = CHAR_KEYS[(CHAR_KEYS.indexOf(c1) + 1) % CHAR_KEYS.length], diff = save.lastDiff, seed = daily ? dailySeed() : randomSeed();
  const back = () => { onPad = null; m.close(); }, m = open('', 'modal solid', back);
  const draw = (focus = '.go') => {
    const pad = pads().length > 0; if (coopPad >= 0 && !pads().some((g) => g.index === coopPad)) coopPad = -1;
    const malus = save.loadout.reduce((a, r) => a + RUNES[r].malus, 0), c = CHARS[c1];
    m.el.innerHTML = `<h2>${daily ? 'DAILY CHALLENGE' : 'NEUER LAUF'}</h2><div class="row pick">${CHAR_KEYS.map((k) => `<button class="card hero ${k === c1 ? 'sel' : ''}" style="--c:${CHARS[k].hex}"><h3>${CHARS[k].name}</h3><img src="${spriteURL(k + '_0')}" alt=""><span style="color:${CHARS[k].hex}">${CHARS[k].role}</span></button>`).join('')}</div>
      <div class="card about" style="--c:${c.hex}"><div><div class="big">${c.plays}</div><div class="stats"><span>${c.hp} HP</span>${c.start.map((w) => `<span><img src="${spriteURL('w_' + w)}" alt="">${WEAPONS[w].name}</span>`).join('')}<span class="tag" style="--t:${TAGS[c.tag].hex}">${c.tag}</span></div></div><ul>${c.perks.map((p) => `<li>${p}</li>`).join('')}</ul></div>
      <div class="row">${DIFFICULTIES.map((d, i) => `<button class="btn d ${i === diff ? 'sel' : ''}" style="--c:${d.hex}">${d.name}</button>`).join('')}</div><p>${DIFFICULTIES[diff].desc} <span class="gold">Score x${DIFFICULTIES[diff].score.toLocaleString('de-DE')}</span></p>
      <div class="row" style="align-items:center">${daily ? `<span class="dim">Seed ${seed}. Gleiche Maps und gleiches Loot für alle, beliebig viele Versuche.</span>` : `<span class="dim">Seed</span><input maxlength="16" value="${esc(seed)}" aria-label="Seed"><button class="btn rs">NEU</button>`}</div>
      <div class="row" style="align-items:center"><span class="dim">${save.loadout.length ? `Runen: ${save.loadout.map((r) => RUNES[r].name).join(', ')} (Score −${malus} % in Sektor 1, −${malus / 2} % in Sektor 2)` : 'Keine Runen aktiv'}</span>${coopPad >= 0 ? `<button class="btn p2" style="--c:${CHARS[c2].hex};color:${CHARS[c2].hex}">P2: ${CHARS[c2].name}</button><button class="btn p2x">KOOP AUS</button>` : pad ? `<button class="btn co">KOOP: P2 AM GAMEPAD</button>` : '<span class="dim">Koop: Gamepad anschließen und START drücken</span>'}</div>
      <div class="row"><button class="btn go" autofocus>LOS GEHT'S</button><button class="btn x">ZURÜCK</button></div>`;
    on(m, '.pick button', (_, i) => { c1 = CHAR_KEYS[i]; draw(`.pick button:nth-child(${i + 1})`); }); on(m, '.d', (_, i) => { diff = i; draw(`.d:nth-child(${i + 1})`); }); on(m, '.rs', () => { seed = randomSeed(); draw('.rs'); }); on(m, '.x', back);
    on(m, '.co', () => { coopPad = pads()[0]?.index ?? -1; draw('.p2'); }); on(m, '.p2', () => { c2 = CHAR_KEYS[(CHAR_KEYS.indexOf(c2) + 1) % CHAR_KEYS.length]; draw('.p2'); }); on(m, '.p2x', () => { coopPad = -1; draw(); });
    const inp = m.el.querySelector('input'); inp?.addEventListener('input', () => (seed = inp.value.trim().toUpperCase())); inp?.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') m.el.querySelector<HTMLElement>('.go')!.focus(); });
    on(m, '.go', () => { save.lastChar = c1; save.lastDiff = diff; persist(); onPad = null; m.close(); start({ cfg: { seed: seed || randomSeed(), daily, difficulty: diff, runes: [...save.loadout], chars: coopPad >= 0 ? [c1, c2] : [c1] }, p2Pad: coopPad }); });
    m.el.querySelector<HTMLElement>(focus)?.focus();
  };
  onPad = (i) => { coopPad = coopPad === i ? -1 : i; sfx.confirm(); draw(); }; draw();
}

function runes(refresh: () => void) {
  const back = () => { m.close(); refresh(); }, m = open('', 'modal solid', back);
  const draw = (f = 0) => {
    m.el.innerHTML = `<h2>RUNEN</h2><span class="big gold">${num(save.shards)} Splitter</span><p>Bis zu ${RUNE_SLOTS} Runen gleichzeitig. Der Score-Abzug gilt voll in Sektor 1, halb in Sektor 2 und gar nicht in Sektor 3, wo es die meisten Punkte gibt.</p><div class="row pick">${RUNE_KEYS.map((k) => { const r = RUNES[k], own = save.runes.includes(k), act = save.loadout.includes(k); return `<button class="card ${act ? 'sel' : ''}" style="--c:${act ? '#ffc531' : own ? '#22e6ff' : '#56609a'};width:250px" ${!own && save.shards < r.cost ? 'disabled' : ''}><h3>${r.name}</h3><div>${r.desc}</div><span class="dim">Score −${r.malus} % / −${(r.malus / 2).toLocaleString('de-DE')} % / 0 %</span><span class="foot2">${act ? 'AKTIV' : own ? 'Aktivieren' : r.cost + ' Splitter'}</span></button>`; }).join('')}</div><button class="btn x">ZURÜCK</button>`;
    on(m, '.pick button', (_, i) => { const k = RUNE_KEYS[i]; if (!save.runes.includes(k)) { save.shards -= RUNES[k].cost; save.runes.push(k); sfx.reveal(2); } if (save.loadout.includes(k)) save.loadout = save.loadout.filter((r) => r !== k); else { save.loadout.push(k); if (save.loadout.length > RUNE_SLOTS) save.loadout.shift(); } persist(); draw(i); }); on(m, '.x', back); m.el.querySelectorAll<HTMLElement>('.pick button')[f]?.focus();
  }; draw();
}

const row = (e: ScoreEntry, i: number, me: boolean) => `<tr class="${me ? 'me' : ''}"><td>${i + 1}</td><td class="n">${num(e.score)}</td><td>${esc(e.char)}</td><td style="color:${DIFFICULTIES[e.diff].hex}">${DIFFICULTIES[e.diff].name}</td><td>${e.won ? 'Gewonnen' : `Sektor ${e.sector + 1}, Raum ${e.room + 1}`}</td><td class="dim">${esc(e.seed)}</td></tr>`;
function table(f: (e: ScoreEntry) => boolean, me?: ScoreEntry, n = 8) { const l = save.scores.filter(f).slice(0, n); return l.length ? `<table><thead><tr><th></th><th>Score</th><th>Charakter</th><th>Stufe</th><th>Ergebnis</th><th>Seed</th></tr></thead><tbody>${l.map((e, i) => row(e, i, e === me)).join('')}</tbody></table>` : '<p>Noch keine Einträge.</p>'; }
function scores() {
  const d = dailySeed(), tabs: [string, (e: ScoreEntry) => boolean][] = [['FREIER LAUF', (e) => !e.daily && !e.coop], ['DAILY HEUTE', (e) => e.seed === d && e.daily && !e.coop], ['KOOP', (e) => e.coop]]; let t = 0; const back = () => m.close(), m = open('', 'modal solid', back);
  const draw = () => { m.el.innerHTML = `<h2>HIGHSCORES</h2><div class="row">${tabs.map(([n], i) => `<button class="btn t ${i === t ? 'sel' : ''}">${n}</button>`).join('')}</div>${table(tabs[t][1], undefined, 10)}<button class="btn x">ZURÜCK</button>`; on(m, '.t', (_, i) => { t = i; draw(); }); on(m, '.x', back); m.el.querySelectorAll<HTMLElement>('.t')[t].focus(); }; draw();
}

export function help(done?: () => void) {
  const back = () => { m.close(); done?.(); };
  const m = open(`<h2>STEUERUNG</h2><div class="row" style="gap:70px"><div class="keys"><span>W A S D</span><span>Bewegen</span><span>Linksklick</span><span>Angreifen</span><span>Rechtsklick</span><span>Parry</span><span>Leertaste</span><span>Dash</span><span>E</span><span>Skillshot der Waffe</span><span>R</span><span>Nachladen</span><span>Q / Mausrad</span><span>Waffe wechseln</span><span>F</span><span>Benutzen</span></div>
    <div class="keys"><span>Sticks</span><span>Bewegen und zielen</span><span>RT</span><span>Angreifen</span><span>LT / B</span><span>Parry</span><span>A / LB</span><span>Dash</span><span>RB</span><span>Skillshot</span><span>X</span><span>Nachladen, benutzen</span><span>Y</span><span>Waffe wechseln</span><span>Start</span><span>Pause</span></div></div>
    <div style="max-width:74ch;font-size:25px;display:grid;gap:8px"><div><b style="color:#ff5c93">Pink kannst du parieren</b>, <b style="color:#ffa040">Orange nur ausweichen</b>.</div><div><b class="up">Perfect Dodge:</b> Dashe im letzten Moment durch einen Angriff. Das gibt Zeitlupe, 40 % mehr Schaden und den Dash zurück.</div><div><b class="up">Perfektes Nachladen:</b> Drücke R noch einmal im grünen Bereich. Das Magazin ist sofort voll und macht 25 % mehr Schaden.</div><div><b class="gold">Flow:</b> Kills, Parrys und Perfect Dodges machen dich schneller, stärker und erhöhen den Score. Ein Treffer kostet dich fast zwei Stufen.</div></div><button class="btn go" autofocus>${done ? 'LOS' : 'ZURÜCK'}</button>`, 'modal solid', back); on(m, 'button', back);
}

export function options() {
  const s = save.settings, o: [keyof typeof s, string, number][] = [['sfx', 'Effekte', 1], ['music', 'Musik', 1], ['shake', 'Kamerawackeln', 1.5], ['flashes', 'Blitze & Glitches', 1], ['crt', 'Scanlines', 1]], back = () => m.close();
  const m = open(`<h2>OPTIONEN</h2>${o.map(([k, n, mx]) => `<label class="opt"><span>${n}</span><input type="range" min="0" max="${mx}" step="0.05" value="${s[k]}" data-k="${k}"><span>${Math.round(s[k] * 100)} %</span></label>`).join('')}<div class="row"><button class="btn fs">VOLLBILD</button><button class="btn fp ${s.fps ? 'sel' : ''}">FPS-ANZEIGE</button><button class="btn x" autofocus>ZURÜCK</button></div>`, 'modal solid', back);
  m.el.querySelectorAll<HTMLInputElement>('input').forEach((i) => i.addEventListener('input', () => { s[i.dataset.k as keyof typeof s] = +i.value; i.nextElementSibling!.textContent = `${Math.round(+i.value * 100)} %`; setVolumes(s.sfx, s.music); persist(); }));
  on(m, '.fp', (b) => { s.fps = s.fps ? 0 : 1; b.classList.toggle('sel', !!s.fps); persist(); });
  on(m, '.fs', () => { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen(); }); on(m, '.x', back);
}

export function pause(run: Run, quit: () => void): Modal {
  const m: Modal = open(`<h2>PAUSE</h2><p>Seed ${esc(run.cfg.seed)}</p><div class="menu" style="margin:0"><button autofocus>WEITERSPIELEN</button><button>STEUERUNG</button><button>OPTIONEN</button><button>LAUF BEENDEN</button></div>`, 'modal', () => m.close());
  on(m, 'button', (_, i) => { if (i === 0) m.close(); else if (i === 1) help(); else if (i === 2) options(); else { m.close(); quit(); } }); return m;
}

export function gameOver(run: Run, again: () => void, menu: () => void) {
  const coop = run.cfg.chars.length > 1, shards = shardsFor(run), e: ScoreEntry = { score: run.score, char: run.cfg.chars.map((c) => CHARS[c].name).join(' + '), diff: run.cfg.difficulty, seed: run.cfg.seed, daily: run.cfg.daily, coop, sector: run.sector, room: Math.min(run.index, ROOMS_PER_SECTOR), date: new Date().toISOString(), won: run.won };
  save.shards += shards; const rank = addScore(e), t = Math.round(run.time), it = run.bestItem;
  const m = open(`<h2>${run.won ? 'DAS HAUS HAT VERLOREN' : 'SIGNAL VERLOREN'}</h2><div class="px gold" style="font-size:44px;text-shadow:0 0 30px #ff9a20">${num(run.score)}</div><p>${rank === 1 ? '<span class="gold">Neuer Highscore!</span>' : `Platz ${rank}.`} <span style="color:#22e6ff">+${shards} Splitter</span> für Runen.</p>
    <div class="row"><div class="card" style="--c:#22e6ff"><h3>LAUF</h3><table><tbody><tr><td>Kills</td><td class="n">${run.kills}</td></tr><tr><td>Räume</td><td class="n">${run.rooms}</td></tr><tr><td>Kampfzeit</td><td class="n">${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}</td></tr><tr><td>Treffer kassiert</td><td class="n">${run.hits}</td></tr><tr><td>Höchster Flow</td><td class="n">${run.bestFlow}</td></tr></tbody></table></div>${it ? `<div class="card" style="--c:${colorOf(it)}"><span class="gold px" style="font-size:12px">GLÜCKLICHSTER FUND</span>${itemBody(it)}</div>` : ''}<div class="card" style="--c:#ffc531;width:auto">${table((x) => x.coop === coop && (run.cfg.daily ? x.seed === run.cfg.seed : !x.daily), e, 6)}</div></div>
    <div class="row"><button class="btn go" autofocus>NOCH EIN LAUF</button><button class="btn x">MENÜ</button></div>`, 'modal solid');
  on(m, '.go', () => { m.close(); again(); }); on(m, '.x', () => { m.close(); menu(); });
}
