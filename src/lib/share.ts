import { PLANETS, type PlanetId } from './planets';
import { SHAPES, type Shape } from './shapes';
import { LIMITS, type Run, type Setup } from './simulate';

export interface Experiment {
  setup: Setup;
  /** The second world in a race, or null for a single drop. */
  rival: PlanetId | null;
  night: boolean;
  shape: Shape;
}

export const DEFAULT: Experiment = { setup: { planet: 'earth', height: 40, mass: 800, air: true }, rival: null, night: false, shape: 'frame' };

const isPlanet = (value: string | null): value is PlanetId => value !== null && Object.hasOwn(PLANETS, value);

function within(value: string | null, { min, max, step }: { min: number; max: number; step: number }, fallback: number) {
  const number = value === null || value.trim() === '' ? NaN : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, min + Math.round((number - min) / step) * step));
}

export function toQuery({ setup, rival, night, shape }: Experiment): string {
  const query = new URLSearchParams({ on: setup.planet, height: `${setup.height}`, mass: `${setup.mass}`, air: setup.air ? '1' : '0' });
  if (rival) query.set('against', rival);
  if (night) query.set('sky', 'night');
  if (shape !== DEFAULT.shape) query.set('tower', shape);
  return query.toString();
}

/** Reads a shared link. Anything missing or impossible falls back to the standard drop. */
export function fromQuery(text: string): Experiment {
  const query = new URLSearchParams(text);
  const on = query.get('on');
  const against = query.get('against');
  const tower = query.get('tower');
  const planet = isPlanet(on) ? on : DEFAULT.setup.planet;
  return {
    setup: {
      planet,
      height: within(query.get('height'), LIMITS.height, DEFAULT.setup.height),
      mass: within(query.get('mass'), LIMITS.mass, DEFAULT.setup.mass),
      air: query.get('air') !== '0',
    },
    rival: isPlanet(against) && against !== planet ? against : null,
    night: query.get('sky') === 'night',
    shape: tower !== null && Object.hasOwn(SHAPES, tower) ? (tower as Shape) : DEFAULT.shape,
  };
}

export function toCsv(runs: Run[]): string {
  const rows = runs.flatMap((run) =>
    run.samples
      .filter((_, i) => i % 4 === 0 || i === run.samples.length - 1)
      .map((s) => [PLANETS[run.setup.planet].name, s.time.toFixed(4), s.height.toFixed(3), s.speed.toFixed(3), s.feltG.toFixed(3), s.braking ? 'yes' : 'no'].join(',')),
  );
  return ['world,time_s,height_m,speed_m_per_s,felt_g,in_brake', ...rows].join('\n') + '\n';
}
