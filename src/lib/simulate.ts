import { PLANETS, type PlanetId } from './planets';

export interface Setup {
  planet: PlanetId;
  /** m */
  height: number;
  /** kg */
  mass: number;
  air: boolean;
}

export interface Sample {
  /** s since release */
  time: number;
  /** m above the ground */
  height: number;
  /** m/s, downwards */
  speed: number;
  /** What a scale under the rider would show, in Earth g */
  feltG: number;
  braking: boolean;
}

/** held: the clamp caught it. rough: caught, but with more than a ride should do to people. hit: it reached the ground. */
export type Ending = 'held' | 'rough' | 'hit';

export interface Run {
  setup: Setup;
  samples: Sample[];
  duration: number;
  topSpeed: number;
  peakG: number;
  /** m left below the capsule when the clamp caught it, 0 if it hit the ground */
  margin: number;
  /** m/s at the ground, 0 if it was caught */
  impactSpeed: number;
  ending: Ending;
}

export const LIMITS = {
  height: { min: 10, max: 60, step: 5 },
  mass: { min: 300, max: 1500, step: 100 },
};

export const EARTH_G = 9.81;

/** The lowest part of the tower that carries the brake. */
export const BRAKE_SHARE = 0.4;

/** The magnets cover the capsule little by little, over its own length. */
export const CAPSULE_LENGTH = 2.4;

// One brake for every planet. It is strongest at its critical speed and weaker both below and above it.
export const BRAKE = { maxForce: 32_000, criticalSpeed: 9 };

/** Magnets alone never stop anything completely, so a clamp catches the capsule at walking pace. */
export const CLAMP_SPEED = 1.5;

/** Above this a ride is no longer fit for people. */
export const ROUGH_G = 6;

const DRAG_AREA = 4; // drag coefficient times frontal area, m²
export const STEP = 1 / 240;
const LONGEST_RUN = 120;

/** Force of an eddy-current brake: F(v) = 2 F_max (v/v_c) / (1 + (v/v_c)²) */
export function brakeForce(speed: number): number {
  const x = speed / BRAKE.criticalSpeed;
  return (2 * BRAKE.maxForce * x) / (1 + x * x);
}

export const brakeTop = (height: number) => height * BRAKE_SHARE;

/** Everything that pushes the capsule up, in newtons. The rider feels exactly this, divided by the mass. */
export function upwardForce({ planet, height: towerHeight, air }: Setup, height: number, speed: number): number {
  const covered = Math.min(1, Math.max(0, (brakeTop(towerHeight) - height) / CAPSULE_LENGTH));
  const drag = air ? 0.5 * PLANETS[planet].airDensity * DRAG_AREA * speed * speed : 0;
  return covered * brakeForce(speed) + drag;
}

/** One Runge-Kutta step of fourth order for height' = -speed and speed' = g - F/m. */
export function step(setup: Setup, height: number, speed: number, dt: number): [number, number] {
  const g = PLANETS[setup.planet].gravity;
  const accel = (h: number, v: number) => g - upwardForce(setup, h, v) / setup.mass;
  const h1 = -speed;
  const v1 = accel(height, speed);
  const h2 = -(speed + (dt / 2) * v1);
  const v2 = accel(height + (dt / 2) * h1, speed + (dt / 2) * v1);
  const h3 = -(speed + (dt / 2) * v2);
  const v3 = accel(height + (dt / 2) * h2, speed + (dt / 2) * v2);
  const h4 = -(speed + dt * v3);
  const v4 = accel(height + dt * h3, speed + dt * v3);
  return [height + (dt / 6) * (h1 + 2 * h2 + 2 * h3 + h4), speed + (dt / 6) * (v1 + 2 * v2 + 2 * v3 + v4)];
}

export function simulate(setup: Setup, dt = STEP): Run {
  const sampleAt = (time: number, height: number, speed: number): Sample => ({
    time,
    height,
    speed,
    feltG: upwardForce(setup, height, speed) / setup.mass / EARTH_G,
    braking: height < brakeTop(setup.height),
  });

  let time = 0;
  let height = setup.height;
  let speed = 0;
  const samples = [sampleAt(time, height, speed)];

  let caught = false;
  while (height > 0 && !caught && time < LONGEST_RUN) {
    const [nextHeight, nextSpeed] = step(setup, height, speed, dt);
    if (nextHeight <= 0) {
      // The ground lies inside this step, so shorten the step to end exactly there.
      let low = 0;
      let high = dt;
      for (let i = 0; i < 40; i++) {
        const middle = (low + high) / 2;
        if (step(setup, height, speed, middle)[0] > 0) low = middle;
        else high = middle;
      }
      speed = step(setup, height, speed, high)[1];
      height = 0;
      time += high;
    } else {
      [height, speed] = [nextHeight, nextSpeed];
      time += dt;
      caught = height < brakeTop(setup.height) - CAPSULE_LENGTH && speed <= CLAMP_SPEED;
    }
    samples.push(sampleAt(time, height, speed));
  }

  const peakG = samples.reduce((top, s) => Math.max(top, s.feltG), 0);
  return {
    setup,
    samples,
    duration: time,
    topSpeed: samples.reduce((top, s) => Math.max(top, s.speed), 0),
    peakG,
    margin: height,
    impactSpeed: caught ? 0 : speed,
    ending: !caught ? 'hit' : peakG > ROUGH_G ? 'rough' : 'held',
  };
}

/** The state at any moment, between two samples if needed. At the end the capsule stands still. */
export function stateAt(run: Run, time: number): Sample {
  const { samples, duration, setup } = run;
  if (time >= duration) {
    return { time: duration, height: run.margin, speed: 0, feltG: PLANETS[setup.planet].gravity / EARTH_G, braking: false };
  }
  const position = Math.max(0, time) / STEP;
  const index = Math.min(Math.floor(position), samples.length - 2);
  const a = samples[index];
  const b = samples[index + 1];
  const part = Math.min(1, Math.max(0, (time - a.time) / (b.time - a.time)));
  const mix = (x: number, y: number) => x + (y - x) * part;
  return {
    time: Math.max(0, time),
    height: mix(a.height, b.height),
    speed: mix(a.speed, b.speed),
    feltG: mix(a.feltG, b.feltG),
    braking: a.braking,
  };
}
