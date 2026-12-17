// Komplett synthetischer Sound: Effekte und ein Synthwave-Sequencer, dessen Spuren mit dem Flow zuschalten.
let ac: AudioContext | null = null;
let master: GainNode, sfxBus: GainNode, musBus: GainNode, duck: GainNode, verb: ConvolverNode, noiseBuf: AudioBuffer, lowpass: BiquadFilterNode;
const vol = { sfx: 0.7, music: 0.55 };

export function initAudio() {
  if (ac) { void ac.resume(); return; }
  ac = new AudioContext({ latencyHint: 'interactive' });
  const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5;
  master = ac.createGain(); master.gain.value = 0.8; master.connect(comp).connect(ac.destination);
  lowpass = ac.createBiquadFilter(); lowpass.type = 'lowpass'; lowpass.frequency.value = 20000; lowpass.connect(master);
  sfxBus = ac.createGain(); sfxBus.connect(master);
  musBus = ac.createGain(); musBus.connect(lowpass); duck = ac.createGain(); duck.connect(musBus);
  noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const n = noiseBuf.getChannelData(0); for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
  const ir = ac.createBuffer(2, ac.sampleRate * 1.8, ac.sampleRate);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3; }
  verb = ac.createConvolver(); verb.buffer = ir; const vg = ac.createGain(); vg.gain.value = 0.22; verb.connect(vg).connect(lowpass);
  out = { ac, bus: sfxBus, verb }; setVolumes(vol.sfx, vol.music); void bakeAll(ac, ir);
  next = ac.currentTime + 0.1; setInterval(schedule, 40);
}
export function setVolumes(sfx: number, music: number) {
  vol.sfx = sfx; vol.music = music;
  if (ac) { sfxBus.gain.value = sfx; musBus.gain.value = music * 0.75; }
}

// ---------------------------------------------------------------- Bausteine
// Ziel der Synthese: normalerweise live, beim Vorrendern ein OfflineAudioContext
let out: { ac: BaseAudioContext; bus: AudioNode; verb: AudioNode } | null = null;
let baking = false;
function env(g: GainNode, t: number, a: number, peak: number, dec: number) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
function tone(type: OscillatorType, f0: number, f1: number, dur: number, v: number, at = 0, wet = false) {
  if (!out) return; const { ac, bus, verb } = out, t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  env(g, t, 0.003, v, dur); o.connect(g).connect(bus); if (wet) g.connect(verb); o.start(t); o.stop(t + dur + 0.05);
}
function noise(type: BiquadFilterType, f0: number, f1: number, dur: number, v: number, at = 0, q = 1, wet = false) {
  if (!out) return; const { ac, bus, verb } = out, t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  env(g, t, 0.002, v, dur); s.connect(f).connect(g).connect(bus); if (wet) g.connect(verb); s.start(t, Math.random() * 0.7); s.stop(t + dur + 0.05);
}
const last: Record<string, number> = {};
/** verhindert, dass 30 gleiche Sounds im selben Moment übersteuern */
function gate(k: string, ms: number) { if (baking) return true; const n = performance.now(); if (n - (last[k] ?? -1e9) < ms) return false; last[k] = n; return true; }
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export const sfx = {
  pistol() { if (!gate('sh', 25)) return; tone('square', rnd(820, 900), 170, 0.09, 0.22); noise('highpass', 2500, 900, 0.06, 0.25); },
  smg() { if (!gate('sh', 25)) return; tone('square', rnd(600, 680), 200, 0.05, 0.14); noise('bandpass', 2600, 900, 0.05, 0.25); },
  shotgun() { noise('lowpass', 5200, 250, 0.26, 0.75); tone('sawtooth', 210, 45, 0.2, 0.4); },
  railgun() { tone('sawtooth', 2100, 80, 0.32, 0.3, 0, true); tone('square', 120, 40, 0.28, 0.35); noise('highpass', 5200, 1500, 0.2, 0.3, 0, 1, true); },
  katana() { noise('bandpass', rnd(1500, 2000), 5200, 0.12, 0.45, 0, 2.5); tone('triangle', 1500, 2600, 0.07, 0.06); },
  launcher() { tone('sine', 190, 50, 0.22, 0.6); noise('lowpass', 1300, 220, 0.2, 0.5); },
  hit() { if (!gate('hit', 28)) return; noise('bandpass', rnd(1500, 2100), 700, 0.045, 0.28); tone('square', 320, 120, 0.04, 0.09); },
  crit() { if (!gate('crit', 40)) return; tone('square', 1350, 2300, 0.08, 0.13); noise('highpass', 4200, 2200, 0.07, 0.25); },
  kill() { if (!gate('kill', 35)) return; noise('lowpass', 3600, 160, 0.28, 0.5); tone('sawtooth', rnd(280, 340), 42, 0.24, 0.26); },
  boom() { if (!gate('boom', 50)) return; noise('lowpass', 2300, 60, 0.6, 0.9, 0, 1, true); tone('sine', 125, 28, 0.55, 0.8); },
  zap() { if (!gate('zap', 45)) return; tone('sawtooth', rnd(1500, 2300), 300, 0.1, 0.12); noise('highpass', 6000, 3000, 0.08, 0.16); },
  dash() { noise('bandpass', 700, 3600, 0.17, 0.42, 0, 1.5); tone('sine', 260, 720, 0.12, 0.13); },
  parryMiss() { noise('bandpass', 900, 1900, 0.1, 0.18, 0, 3); },
  parry() { for (const f of [1318, 1975, 2637, 3951]) tone('triangle', f, f * 0.995, 0.5, 0.16, 0, true); noise('highpass', 7000, 4000, 0.12, 0.5, 0, 1, true); tone('sine', 160, 45, 0.25, 0.7); },
  perfect() { tone('sine', 1250, 160, 0.55, 0.3, 0, true); tone('triangle', 620, 80, 0.6, 0.25, 0, true); noise('bandpass', 5200, 300, 0.5, 0.25, 0, 2, true); },
  reload() { noise('bandpass', 2600, 1900, 0.035, 0.28, 0, 4); tone('square', 240, 200, 0.03, 0.08); },
  reloadPerfect() { tone('square', 880, 880, 0.06, 0.12); tone('square', 1318, 1318, 0.12, 0.13, 0.06, true); noise('highpass', 4000, 3000, 0.05, 0.3); },
  jam() { tone('square', 170, 90, 0.14, 0.22); noise('lowpass', 900, 300, 0.1, 0.25); },
  hurt() { tone('sawtooth', 330, 55, 0.28, 0.42); noise('lowpass', 1900, 200, 0.22, 0.6); },
  die() { tone('sawtooth', 420, 24, 1.5, 0.45, 0, true); noise('lowpass', 2500, 50, 1.3, 0.6, 0, 1, true); },
  coin() { if (!gate('coin', 45)) return; tone('square', rnd(1250, 1400), 1900, 0.06, 0.07); },
  heal() { [523, 659, 784].forEach((f, i) => tone('triangle', f, f, 0.16, 0.18, i * 0.06, true)); },
  warn() { if (!gate('warn', 70)) return; tone('square', 720, 720, 0.07, 0.07); tone('square', 960, 960, 0.07, 0.07, 0.08); },
  spawn() { if (!gate('spawn', 80)) return; tone('sawtooth', 90, 620, 0.35, 0.1, 0, true); },
  enemyShot() { if (!gate('es', 40)) return; tone('triangle', 520, 190, 0.1, 0.16); },
  laser() { tone('sawtooth', 1500, 110, 0.24, 0.24, 0, true); noise('highpass', 3200, 800, 0.16, 0.26); },
  door() { tone('sawtooth', 60, 200, 0.5, 0.2, 0, true); noise('bandpass', 400, 2200, 0.45, 0.18, 0, 2, true); },
  clear() { [392, 523, 659, 784, 1046].forEach((f, i) => tone('square', f, f, 0.22, 0.1, i * 0.07, true)); },
  ui() { if (gate('ui', 30)) tone('square', 660, 720, 0.035, 0.05); },
  confirm() { tone('square', 520, 520, 0.05, 0.09); tone('square', 780, 780, 0.09, 0.09, 0.05); },
  deny() { tone('square', 190, 140, 0.16, 0.16); },
  tick(k = 0) { tone('square', 900 + k * 500, 700, 0.025, 0.12); noise('highpass', 5000, 4000, 0.015, 0.18); },
  lose() { [392, 349, 311, 233].forEach((f, i) => tone('sawtooth', f, f * 0.97, 0.3, 0.13, i * 0.15, true)); },
  reveal(rarity: number) {
    const base = [262, 330, 392, 440, 523, 587][rarity], steps = [0, 4, 7, 12, 16, 19, 24].slice(0, 2 + rarity);
    steps.forEach((s, i) => { const f = base * 2 ** (s / 12); tone('square', f, f, 0.3 + rarity * 0.1, 0.12, i * 0.075, true); tone('triangle', f / 2, f / 2, 0.4 + rarity * 0.12, 0.16, i * 0.075, true); });
    if (rarity >= 3) { noise('lowpass', 3500, 60, 0.9, 0.7, 0, 1, true); tone('sine', 110, 30, 0.9, 0.8); }
    if (rarity >= 4) for (let i = 0; i < 14; i++) tone('triangle', 1046 * 2 ** ([0, 4, 7, 11, 12, 16, 19][i % 7] / 12), 1046, 0.35, 0.07, 0.55 + i * 0.07, true);
  },
};

// Diese Effekte laufen im Gefecht dutzendfach pro Sekunde. Statt jedes Mal Oszillatoren, Filter und Hall aufzubauen,
// wird jeder in drei Varianten vorgerendert und dann nur noch abgespielt. [Mindestabstand ms, Länge s, Gruppe]
const BAKE: Partial<Record<keyof typeof sfx, [number, number, string]>> = {
  pistol: [25, 0.2, 'sh'], smg: [25, 0.15, 'sh'], shotgun: [0, 0.35, 'sg'], katana: [0, 0.2, 'kat'], launcher: [0, 0.3, 'la'], railgun: [0, 1.6, 'rail'],
  hit: [28, 0.12, 'hit'], crit: [40, 0.15, 'crit'], kill: [35, 0.4, 'kill'], boom: [50, 1.8, 'boom'], zap: [45, 0.18, 'zap'], enemyShot: [40, 0.18, 'es'], coin: [45, 0.12, 'coin'], warn: [70, 0.25, 'warn'],
};
let voices = 0;
async function bakeAll(live: AudioContext, ir: AudioBuffer) {
  for (const name of Object.keys(BAKE) as (keyof typeof BAKE)[]) {
    const [ms, len, group] = BAKE[name]!, make = sfx[name] as () => void, bufs: AudioBuffer[] = [];
    for (let i = 0; i < 3; i++) {
      const off = new OfflineAudioContext(len > 1 ? 2 : 1, Math.ceil(len * live.sampleRate), live.sampleRate), v = off.createConvolver(), g = off.createGain(), was = out;
      if (len > 1) { v.buffer = ir; g.gain.value = 0.22; v.connect(g).connect(off.destination); }
      out = { ac: off, bus: off.destination, verb: v }; baking = true; make(); baking = false; out = was; bufs.push(await off.startRendering());
    }
    (sfx as unknown as Record<string, () => void>)[name] = () => {
      if (voices > 40 || !gate(group, ms)) return; const s = live.createBufferSource(); s.buffer = bufs[Math.floor(Math.random() * 3)]; s.playbackRate.value = rnd(0.96, 1.04);
      voices++; s.onended = () => voices--; s.connect(sfxBus); s.start();
    };
  }
}

// ---------------------------------------------------------------- Musik
export const music = { on: true, intensity: 0, flow: 0, sector: 0, boss: false, slow: 0, bpm: 124 };
let next = 0, step = 0;
const beatTimes: number[] = [];
const CHORDS = [[0, 3, 7, 10], [-4, 0, 3, 7], [-7, -4, 0, 5], [-2, 2, 5, 8]], CHORDS_B = [[0, 3, 7, 12], [1, 5, 8, 12], [0, 3, 6, 11], [-2, 1, 5, 10]];
const ROOT = [45, 43, 48];
const mtof = (m: number) => 440 * 2 ** ((m - 69) / 12);

function mvoice(type: OscillatorType, f: number, t: number, dur: number, v: number, cut: number, o: { detune?: number; wet?: boolean; res?: number } = {}) {
  const g = ac!.createGain(), fl = ac!.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = o.res ?? 3;
  fl.frequency.setValueAtTime(cut, t); fl.frequency.exponentialRampToValueAtTime(Math.max(80, cut * 0.25), t + dur);
  g.gain.setValueAtTime(v, t); g.gain.setValueAtTime(v, t + dur * 0.6); g.gain.linearRampToValueAtTime(0, t + dur);
  for (const d of o.detune ? [-o.detune, o.detune] : [0]) { const os = ac!.createOscillator(); os.type = type; os.frequency.value = f; os.detune.value = d; os.connect(fl); os.start(t); os.stop(t + dur + 0.02); }
  fl.connect(g).connect(duck); if (o.wet) g.connect(verb);
}
function mnoise(t: number, dur: number, v: number, f: number, type: BiquadFilterType = 'highpass') {
  const s = ac!.createBufferSource(), fl = ac!.createBiquadFilter(), g = ac!.createGain(); s.buffer = noiseBuf; fl.type = type; fl.frequency.value = f;
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); s.connect(fl).connect(g).connect(musBus); s.start(t, Math.random() * 0.8); s.stop(t + dur);
}
function schedule() {
  if (!ac || ac.state !== 'running') return;
  lowpass.frequency.setTargetAtTime(music.slow > 0.1 ? 480 : 20000, ac.currentTime, 0.06);
  if (next < ac.currentTime - 0.3) next = ac.currentTime + 0.05;
  while (next < ac.currentTime + 0.14) {
    const bpm = music.bpm + music.flow * 2.5 + (music.boss ? 10 : 0), d16 = 60 / bpm / 4, t = next, s = step % 16, bar = Math.floor(step / 16);
    if (music.on && vol.music > 0) {
      const I = music.intensity, F = music.flow, root = ROOT[music.sector % 3] + (music.boss ? -1 : 0), ch = (music.boss ? CHORDS_B : CHORDS)[Math.floor(bar / 2) % 4];
      if (s === 0 && bar % 2 === 0) for (const n of ch) mvoice('sawtooth', mtof(root + 12 + n), t, d16 * 31, 0.028, 700 + F * 220, { detune: 9, wet: true, res: 1 });
      if (I > 0.25 && s % 4 === 0) {
        const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.11);
        g.gain.setValueAtTime(0.75, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.26); o.connect(g).connect(musBus); o.start(t); o.stop(t + 0.3);
        duck.gain.cancelScheduledValues(t); duck.gain.setValueAtTime(0.28, t); duck.gain.linearRampToValueAtTime(1, t + d16 * 3.2);
      }
      if (I > 0.15) { const b = [0, 0, 12, 0, 0, 12, 0, 7, 0, 0, 12, 0, 10, 12, 7, 12][s]; mvoice('sawtooth', mtof(root - 12 + ch[0] + b), t, d16 * 0.85, 0.17, 420 + I * 600 + F * 260, { detune: 5, res: 7 }); }
      if (I > 0.45) { if (s % 8 === 4) { mnoise(t, 0.2, 0.28, 1500); mvoice('triangle', 190, t, 0.09, 0.22, 2000); } mnoise(t, s % 4 === 2 ? 0.1 : 0.03, s % 2 ? 0.05 : 0.09, 7500); }
      const arp = [0, 2, 1, 3, 2, 1, 3, 2][s % 8];
      if (I > 0.3 && (F >= 1 || s % 2 === 0)) mvoice('square', mtof(root + 24 + ch[arp] + (F >= 3 && s % 4 === 3 ? 12 : 0)), t, d16 * 0.7, 0.022 + F * 0.005, 1500 + F * 900, { wet: true, res: 4 });
      if (F >= 4 && s % 4 === 0) { const m = [12, 15, 19, 22, 19, 15, 17, 14][(bar * 4 + s / 4) % 8]; mvoice('sawtooth', mtof(root + 24 + m), t, d16 * 3.4, 0.045, 3800, { detune: 12, wet: true, res: 1 }); }
    }
    if (s % 4 === 0) beatTimes.push(t);
    next += d16; step++;
  }
}
/** 1 auf dem Schlag, fällt dann auf 0. Treibt die pulsierenden Neonlinien. */
export function beatPulse(time: number): number {
  if (!ac || ac.state !== 'running') return Math.max(0, 1 - ((time * 2) % 1) * 1.6);
  const n = ac.currentTime; while (beatTimes.length > 1 && beatTimes[1] <= n) beatTimes.shift();
  return beatTimes.length && beatTimes[0] <= n ? Math.max(0, 1 - (n - beatTimes[0]) * 3.2) : 0;
}
