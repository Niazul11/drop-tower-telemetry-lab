import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLANET_IDS } from '../src/lib/planets';
import { DEFAULT, fromQuery, toCsv, toQuery, type Experiment } from '../src/lib/share';
import { simulate } from '../src/lib/simulate';
import { betterMass, raceResult, verdict } from '../src/lib/words';

const at = { ...DEFAULT.setup };

test('a shared link opens the same experiment', () => {
  for (const planet of PLANET_IDS) {
    for (const rival of [null, ...PLANET_IDS.filter((id) => id !== planet)]) {
      const experiment: Experiment = { setup: { planet, height: 25, mass: 1100, air: false }, rival, night: rival !== null, shape: rival ? 'wide' : 'column' };
      assert.deepEqual(fromQuery(toQuery(experiment)), experiment);
    }
  }
});

test('a broken link falls back to something that works', () => {
  assert.deepEqual(fromQuery(''), DEFAULT);
  assert.deepEqual(fromQuery('?on=pluto&height=abc&mass=&against=__proto__&tower=toString'), DEFAULT);
  const { setup } = fromQuery('?height=9999&mass=-5');
  assert.deepEqual([setup.height, setup.mass], [60, 300]);
  assert.equal(fromQuery('?height=33').setup.height, 35);
  assert.equal(fromQuery('?on=mars&against=mars').rival, null);
});

test('advice about another weight is true', () => {
  for (const planet of PLANET_IDS) {
    for (const height of [10, 30, 60]) {
      for (const mass of [300, 1500]) {
        const setup = { ...at, planet, height, mass };
        const better = betterMass(setup);
        if (better !== null) assert.equal(simulate({ ...setup, mass: better }).ending, 'held');
      }
    }
  }
});

test('the result says what happened', () => {
  assert.match(verdict(simulate(at)).title, /^Safe stop, 5\.\d m to spare$/);
  assert.match(verdict(simulate({ ...at, planet: 'jupiter' })).title, /^Crashed at \d+ km\/h$/);
  assert.match(verdict(simulate({ ...at, mass: 300 })).title, /^Stopped too hard, \d+\.\d g$/);
  assert.match(raceResult([simulate({ ...at, planet: 'moon' }), simulate(at)]), /^Earth stopped \d\.\d s before the Moon$/);
  assert.match(raceResult([simulate(at), simulate({ ...at, planet: 'jupiter' })]), /^Jupiter crashed \d\.\d s before Earth stopped$/);
});

test('the data file has one full row per moment, up to the end', () => {
  const run = simulate(at);
  const rows = toCsv([run]).trim().split('\n');
  assert.ok(rows.every((row) => row.split(',').length === 6));
  assert.ok(rows.at(-1)!.startsWith(`Earth,${run.duration.toFixed(4)}`));
});
