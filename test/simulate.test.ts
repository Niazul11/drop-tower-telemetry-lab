import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLANETS, PLANET_IDS } from '../src/lib/planets';
import { BRAKE, brakeForce, brakeTop, CLAMP_SPEED, LIMITS, simulate, stateAt, step, upwardForce, type Setup } from '../src/lib/simulate';

const near = (actual: number, expected: number, tolerance: number, what = '') =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${what} ${actual} is not close to ${expected}`);

const base: Setup = { planet: 'earth', height: 40, mass: 800, air: false };

const setups = PLANET_IDS.flatMap((planet) =>
  [10, 30, 60].flatMap((height) => [300, 800, 1500].flatMap((mass) => [true, false].map((air): Setup => ({ planet, height, mass, air })))),
);

test('without air the fall follows h = h0 - gt²/2 and v = gt until the brake', () => {
  for (const planet of PLANET_IDS) {
    const g = PLANETS[planet].gravity;
    for (const s of simulate({ ...base, planet }).samples.filter((x) => !x.braking)) {
      near(s.speed, g * s.time, 1e-9, planet);
      near(s.height, 40 - (g * s.time ** 2) / 2, 1e-9, planet);
      assert.equal(s.feltG, 0);
    }
  }
});

test('without air a heavy and a light capsule fall together until the brake', () => {
  const light = simulate({ ...base, mass: 300 }).samples;
  const heavy = simulate({ ...base, mass: 1500 }).samples;
  for (let i = 0; !light[i].braking; i++) near(light[i].height, heavy[i].height, 1e-9);
});

test('energy is kept: height energy turns into motion plus the work of the brake and the air', () => {
  for (const setup of setups) {
    const { samples } = simulate(setup);
    const energy = (h: number, v: number) => setup.mass * (PLANETS[setup.planet].gravity * h + v ** 2 / 2);
    let work = 0;
    for (let i = 1; i < samples.length; i++) {
      const [a, b] = [samples[i - 1], samples[i]];
      work += ((upwardForce(setup, a.height, a.speed) + upwardForce(setup, b.height, b.speed)) / 2) * (a.height - b.height);
    }
    const last = samples.at(-1)!;
    const start = energy(setup.height, 0);
    near((energy(last.height, last.speed) + work) / start, 1, 0.001, JSON.stringify(setup));
  }
});

test('a step four times smaller gives the same answer', () => {
  for (const setup of setups) {
    const [normal, fine] = [simulate(setup), simulate(setup, 1 / 960)];
    near(normal.topSpeed, fine.topSpeed, 0.01, JSON.stringify(setup));
    near(normal.peakG, fine.peakG, 0.01, JSON.stringify(setup));
    assert.equal(normal.ending, fine.ending, JSON.stringify(setup));
  }
});

test('the brake is strongest at its critical speed', () => {
  assert.equal(brakeForce(0), 0);
  near(brakeForce(BRAKE.criticalSpeed), BRAKE.maxForce, 1e-6);
  assert.ok(brakeForce(BRAKE.criticalSpeed / 3) < BRAKE.maxForce);
  assert.ok(brakeForce(BRAKE.criticalSpeed * 3) < BRAKE.maxForce);
});

test('at the speed where brake and weight are equal the capsule stops slowing down', () => {
  const weight = base.mass * PLANETS.earth.gravity;
  const x = BRAKE.maxForce / weight - Math.sqrt((BRAKE.maxForce / weight) ** 2 - 1);
  const creep = x * BRAKE.criticalSpeed;
  near(step(base, 5, creep, 0.01)[1], creep, 1e-9);
  assert.ok(creep < CLAMP_SPEED, 'the clamp must be able to catch the standard capsule');
});

test('air slows the fall on Earth and changes nothing on the Moon', () => {
  assert.ok(simulate({ ...base, air: true }).topSpeed < simulate(base).topSpeed);
  assert.deepEqual(simulate({ ...base, planet: 'moon', air: true }).samples, simulate({ ...base, planet: 'moon' }).samples);
});

test('the standard capsule is held on Earth, the Moon and Mars, but the brake is too weak on Jupiter', () => {
  for (const planet of ['earth', 'moon', 'mars'] as const) assert.equal(simulate({ ...base, planet }).ending, 'held', planet);
  assert.equal(simulate({ ...base, planet: 'jupiter' }).ending, 'hit');
});

test('every setting ends in time, and height, speed and clock always make sense', () => {
  for (const setup of setups) {
    const run = simulate(setup);
    const name = JSON.stringify(setup);
    assert.ok(run.duration < 60, `${name} takes ${run.duration} s`);
    assert.equal(run.margin > 0, run.impactSpeed === 0, name);
    assert.ok(run.margin < brakeTop(setup.height), name);
    for (let i = 1; i < run.samples.length; i++) {
      assert.ok(run.samples[i].time > run.samples[i - 1].time, name);
      assert.ok(run.samples[i].height <= run.samples[i - 1].height, name);
    }
  }
});

test('the replay shows the recorded samples and stands still at the end', () => {
  const run = simulate(base);
  for (const i of [0, 100, 350]) near(stateAt(run, run.samples[i].time).height, run.samples[i].height, 1e-9);
  const end = stateAt(run, run.duration + 5);
  assert.deepEqual([end.height, end.speed], [run.margin, 0]);
  near(end.feltG, 1, 1e-9);
});

test('the limits offer the standard capsule', () => {
  assert.equal((base.mass - LIMITS.mass.min) % LIMITS.mass.step, 0);
  assert.equal((base.height - LIMITS.height.min) % LIMITS.height.step, 0);
});
