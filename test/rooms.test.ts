import test from 'node:test';
import assert from 'node:assert/strict';
import { Rng } from '../src/core/rng.ts';
import { FLOOR, genLayout } from '../src/game/rooms.ts';
import { Run } from '../src/game/run.ts';

test('gleicher Seed, gleiche Map; jede Bodenfläche ist erreichbar', () => {
  for (let i = 0; i < 300; i++) {
    const kind = (['fight', 'elite', 'boss', 'shop'] as const)[i % 4], a = genLayout(new Rng('m' + i), kind);
    assert.deepEqual(a, genLayout(new Rng('m' + i), kind));
    const { w, h, grid } = a, start = (h - 5) * w + w / 2, seen = new Set([start]), st = [start];
    assert.equal(grid[start], FLOOR);
    while (st.length) { const c = st.pop()!; for (const d of [1, -1, w, -w]) if (grid[c + d] === FLOOR && !seen.has(c + d)) { seen.add(c + d); st.push(c + d); } }
    assert.equal(seen.size, grid.filter((t) => t === FLOOR).length);
    assert.ok(seen.size > 150);
  }
});

test('Daily: Loot hängt nur von Seed und Raum ab, freie Läufe würfeln neu', () => {
  const cfg = { seed: 'DAILY-X', daily: true, difficulty: 1, runes: [], chars: ['ronin' as const] };
  const a = new Run(cfg), b = new Run({ ...cfg, difficulty: 3 });
  assert.equal(a.weapon(a.lootRng('crate')).uuid, b.weapon(b.lootRng('crate')).uuid);
  const c = new Run({ ...cfg, daily: false }), d = new Run({ ...cfg, daily: false });
  assert.notEqual(c.weapon(c.lootRng('crate')).uuid, d.weapon(d.lootRng('crate')).uuid);
  assert.deepEqual(c.doors(), d.doors());
});
