import { PLANETS, type PlanetId } from './planets';
import { LIMITS, ROUGH_G, simulate, type Run, type Setup } from './simulate';

export const kmh = (speed: number) => Math.round(speed * 3.6);

/** "Earth", but "the Moon" inside a sentence. */
export const inSentence = (id: PlanetId) => (id === 'moon' ? 'the Moon' : PLANETS[id].name);

/** The weight closest to the chosen one that would have been stopped gently, or null if there is none. */
export function betterMass(setup: Setup): number | null {
  const { min, max, step } = LIMITS.mass;
  for (let away = step; away <= max - min; away += step) {
    for (const mass of [setup.mass - away, setup.mass + away]) {
      if (mass >= min && mass <= max && simulate({ ...setup, mass }).ending === 'held') return mass;
    }
  }
  return null;
}

export function verdict(run: Run): { title: string; detail: string } {
  const g = run.peakG.toFixed(1);
  if (run.ending === 'held') {
    return { title: `Safe stop, ${run.margin.toFixed(1)} m to spare`, detail: `Fell at up to ${kmh(run.topSpeed)} km/h and braked with ${g} g.` };
  }
  const mass = betterMass(run.setup);
  const advice = mass === null ? `No capsule from ${LIMITS.mass.min} to ${LIMITS.mass.max} kg stops safely from this height.` : `A ${mass} kg capsule would have stopped safely.`;
  if (run.ending === 'hit') return { title: `Crashed at ${kmh(run.impactSpeed)} km/h`, detail: `The brake was too weak. ${advice}` };
  return { title: `Stopped too hard, ${g} g`, detail: `A safe stop stays under ${ROUGH_G} g. ${advice}` };
}

export function raceResult([a, b]: Run[]): string {
  const gap = Math.abs(a.duration - b.duration);
  const [first, second] = a.duration < b.duration ? [a, b] : [b, a];
  const end = (run: Run) => (run.ending === 'hit' ? 'crashed' : 'stopped');
  const name = inSentence(first.setup.planet);
  const start = `${name[0].toUpperCase()}${name.slice(1)} ${end(first)}`;
  if (gap < 0.05) return `${start} just as ${inSentence(second.setup.planet)} ${end(second)}`;
  return `${start} ${gap.toFixed(1)} s before ${inSentence(second.setup.planet)}${end(first) === end(second) ? '' : ` ${end(second)}`}`;
}
