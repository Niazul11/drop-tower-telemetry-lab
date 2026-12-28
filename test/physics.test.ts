import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AVAILABLE_HEIGHTS, calculatePhysicsPreview, CELESTIAL_BODIES, generateFullTelemetrySeries } from '../src/lib/physics';
import type { CelestialBody } from '../src/types';

const bodies = Object.keys(CELESTIAL_BODIES) as CelestialBody[];
const near = (actual: number, expected: number, tolerance: number, what: string) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${what}: ${actual} is not close to ${expected}`);

// Runs a check for every height on every planet.
const everyDrop = (check: (height: number, body: CelestialBody, name: string) => void) =>
  bodies.forEach((body) => AVAILABLE_HEIGHTS.forEach((height) => check(height, body, `${height} m on ${body}`)));

test('the speed before braking agrees with energy conservation, v² = 2gh', () => {
  everyDrop((height, body, name) => {
    const { maxVelocity, celestial } = calculatePhysicsPreview(height, body);
    near(maxVelocity ** 2, 2 * celestial.gravity * height * 0.75, 1e-6, name);
  });
});

test('the brakes stop the capsule exactly at the ground', () => {
  everyDrop((height, body, name) => {
    const last = generateFullTelemetrySeries(height, body).telemetryHistory.filter((p) => p.phase === 'BRAKING').at(-1)!;
    near(last.altitude, 0, 0.01, name);
    near(last.velocity, 0, 0.01, name);
  });
});

test('the rider feels 4 times the local weight while braking, so far less on the Moon', () => {
  near(calculatePhysicsPreview(30, 'earth').peakG, 4, 0.001, 'Earth');
  near(calculatePhysicsPreview(30, 'moon').peakG, 0.661, 0.001, 'Moon');
});

test('the preview, the summary and the recorded samples show the same peak g', () => {
  everyDrop((height, body, name) => {
    const summary = generateFullTelemetrySeries(height, body);
    near(summary.peakG, calculatePhysicsPreview(height, body).peakG, 0.005, name);
    assert.equal(Math.max(...summary.telemetryHistory.map((p) => p.gForce)), summary.peakG, name);
  });
});

test('time never repeats or goes back, and the capsule never rises', () => {
  everyDrop((height, body, name) => {
    const samples = generateFullTelemetrySeries(height, body).telemetryHistory;
    for (let i = 1; i < samples.length; i++) {
      assert.ok(samples[i].time > samples[i - 1].time, `${name}: time at sample ${i}`);
      assert.ok(samples[i].altitude <= samples[i - 1].altitude, `${name}: altitude at sample ${i}`);
    }
  });
});

test('each description gives the same gravity as the numbers', () => {
  for (const body of bodies) {
    const { description, gravity } = CELESTIAL_BODIES[body];
    assert.ok(description.includes(`(${(gravity / 9.81).toFixed(2)}g)`), `${body}: ${description}`);
  }
});
