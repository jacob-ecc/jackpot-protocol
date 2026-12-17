import { spriteURL } from '../gfx/art.ts';
import { AFFIXES, CHIPS, COLORS, CURSES, PERKS, RARITIES, TAGS, WEAPONS, tail, type Chip, type Item, type Weapon } from '../game/items.ts';

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const intFmt = new Intl.NumberFormat('de-DE'), decFmt = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
export const num = (n: number) => intFmt.format(Math.round(n));
export const num2 = (n: number) => decFmt.format(n);
const top = (z: number) => { const p = tail(z); return z < 0.5 ? '' : p > 0.001 ? `Top ${(p * 100).toLocaleString('de-DE', { maximumSignificantDigits: 2 })} %` : `1 zu ${num(1 / p)}`; };
export const dps = (w: Weapon) => w.dmg * WEAPONS[w.cls].rate * WEAPONS[w.cls].pellets;
export const iconOf = (it: Item) => (it.kind === 'weapon' ? spriteURL('w_' + it.cls) : spriteURL('i_chip', TAGS[CHIPS[it.id].tag].hex));
export const colorOf = (it: Item) => RARITIES[it.rarity].color;

export function weaponBody(w: Weapon, vs?: Weapon): string {
  const d = WEAPONS[w.cls], diff = vs ? Math.round((dps(w) / dps(vs) - 1) * 100) : 0;
  return `<div class="r"><span>${RARITIES[w.rarity].name}</span><span>${top(w.z)}</span></div><h3>${esc(w.name)}</h3><span class="dim">${d.name} · Level ${w.level}</span>
    <img src="${iconOf(w)}" alt=""><div><span class="big">${num(dps(w))}</span> <span class="dim">Schaden/s</span>${vs ? ` <span class="${diff >= 0 ? 'up' : 'down'}">${diff >= 0 ? '+' : '−'}${Math.abs(diff)} %</span>` : ''}</div>
    <div class="dots">${w.colors.map((c) => `<span style="--t:${COLORS[c].hex}">${COLORS[c].name}</span>`).join('')}</div>
    <ul>${w.affixes.map((a) => `<li>${AFFIXES[a.id].text(a.v)}</li>`).join('')}</ul><span class="dim">E: ${d.skill}. ${d.skillDesc}.</span>
    ${w.perk ? `<div class="perk"><b>${PERKS[w.perk].name}</b><br>${PERKS[w.perk].desc}</div>` : ''}${w.curse ? `<div class="curse"><b>${CURSES[w.curse].name}</b><br>${CURSES[w.curse].desc}</div>` : ''}`;
}
export function chipBody(c: Chip, owned = 0): string {
  const t = CHIPS[c.id].tag;
  return `<div class="r"><span>${RARITIES[c.rarity].name}</span><span>${top(c.z)}</span></div><h3>${esc(c.name)}</h3><img src="${iconOf(c)}" alt=""><div style="font-size:26px;color:#fff">${CHIPS[c.id].text(c.v)}</div>
    <span class="tag" style="--t:${TAGS[t].hex}">${t} ${Math.min(3, owned + 1)}/3</span><span class="dim">3x ${t}: ${TAGS[t].bonus}</span>`;
}

/** Rad: der Gewinnbereich ist exakt so groß wie die Chance, der Zeiger landet exakt auf dem gezogenen Wert. */
export class Wheel {
  canvas = document.createElement('canvas'); private angle = -Math.PI / 2; chance = 0.5; hex = '#35ff9a'; private state: 'idle' | 'win' | 'lose' = 'idle';
  constructor() { this.canvas.width = this.canvas.height = 420; this.canvas.className = 'wheel'; }
  set(chance: number, hex: string) { this.chance = chance; this.hex = hex; this.state = 'idle'; this.draw(); }
  draw() {
    const g = this.canvas.getContext('2d')!, c = 210, r = 180; g.clearRect(0, 0, 420, 420); g.lineWidth = 34;
    const arc = (a: number, b: number, col: string, blur: number) => { g.beginPath(); g.arc(c, c, r - 10, a, b); g.strokeStyle = col; g.shadowColor = col; g.shadowBlur = blur; g.stroke(); };
    const s = -Math.PI / 2, w = this.chance * Math.PI * 2; arc(0, 7, '#2a1226', 0); arc(s, s + w, this.hex, 26); g.shadowBlur = 0; g.lineWidth = 2; g.strokeStyle = '#05060e';
    for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; g.beginPath(); g.moveTo(c + Math.cos(a) * (r - 27), c + Math.sin(a) * (r - 27)); g.lineTo(c + Math.cos(a) * (r + 7), c + Math.sin(a) * (r + 7)); g.stroke(); }
    const col = this.state === 'lose' ? '#ff4d68' : this.state === 'win' ? this.hex : '#ffffff'; g.save(); g.translate(c, c); g.rotate(this.angle); g.fillStyle = col; g.shadowColor = col; g.shadowBlur = 24; g.beginPath(); g.moveTo(r - 2, 0); g.lineTo(96, -11); g.lineTo(96, 11); g.fill(); g.restore(); g.shadowBlur = 18; g.shadowColor = col;
    g.fillStyle = col; g.textAlign = 'center'; g.font = '38px "Press Start 2P"'; g.fillText(Math.round(this.chance * 100) + '%', c + 3, c + 20); g.shadowBlur = 0;
  }
  spin(roll: number, tick: () => void): Promise<boolean> {
    const from = this.angle, base = -Math.PI / 2 + roll * Math.PI * 2, turns = Math.ceil((from - base) / (Math.PI * 2)) + 6, to = base + turns * Math.PI * 2, t0 = performance.now(), dur = 3600; let last = 0; this.state = 'idle';
    return new Promise((res) => { const f = (now: number) => { const k = Math.min(1, (now - t0) / dur), e = 1 - (1 - k) ** 3.6; this.angle = from + (to - from) * e; const n = Math.floor(this.angle / (Math.PI / 20)); if (n !== last) { last = n; tick(); } if (k >= 1) { const win = roll < this.chance; this.state = win ? 'win' : 'lose'; this.angle = base; this.draw(); res(win); } else { this.draw(); requestAnimationFrame(f); } }; requestAnimationFrame(f); });
  }
}
export const itemBody = (it: Item) => (it.kind === 'weapon' ? weaponBody(it) : chipBody(it));
