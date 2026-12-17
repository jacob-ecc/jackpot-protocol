import test from 'node:test';
import assert from 'node:assert/strict';
import { Rng } from '../src/core/rng.ts';
import { makeWeapon, makeChip, power, rarityOf, tail, Z_MAX } from '../src/game/items.ts';

test('gleiche UUID ergibt das gleiche Item, Level ändert nur die Stärke', () => {
  const id = new Rng('a').uuid();
  assert.deepEqual(makeWeapon(id, 3), makeWeapon(id, 3));
  const lo = makeWeapon(id, 1), hi = makeWeapon(id, 5);
  assert.equal(lo.cls, hi.cls);
  assert.ok(Math.abs(hi.dmg / lo.dmg - 1.15 ** 4) < 1e-9);
  assert.deepEqual(makeChip(id), makeChip(id));
});

test('z ist standardnormalverteilt und die Seltenheiten passen zur Tabelle', () => {
  const r = new Rng('verteilung'), n = 200_000;
  let sum = 0, sq = 0; const at = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    const { z } = makeWeapon(r.uuid(), 1);
    sum += z; sq += z * z;
    for (let k = 0; k <= rarityOf(z); k++) at[k]++;
  }
  assert.ok(Math.abs(sum / n) < 0.01, `Mittel ${sum / n}`);
  assert.ok(Math.abs(sq / n - 1) < 0.02, `Varianz ${sq / n}`);
  assert.ok(Math.abs(at[2] / n - 0.1003) < 0.004);
  assert.ok(Math.abs(at[4] / n - 0.00494) < 0.0009, `legendär ${at[4] / n}`);
});

test('Level 1 kann Level 5 schlagen, aber nie ein durchschnittliches Level 6', () => {
  const need = (power(5, 0) - 1) / 0.18;
  const odds = 1 / tail(need);
  assert.ok(odds > 40_000 && odds < 90_000, `1 zu ${odds}`);
  assert.ok(power(1, Z_MAX) > power(5, 0));
  assert.ok(power(1, Z_MAX) < power(6, 0));
});
