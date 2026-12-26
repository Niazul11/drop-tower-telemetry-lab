import { CelestialBody, CelestialInfo, SimulationSummary, TelemetryDataPoint } from '../types';

export const CELESTIAL_BODIES: Record<CelestialBody, CelestialInfo> = {
  earth: {
    id: 'earth',
    name: 'Earth',
    gravity: 9.81,
    gRatio: 1.0,
    color: '#00A4EF',
    description: 'Standard Earth gravity (1.00g). Baseline environment for human sensation.',
    surfaceType: 'Museum Launch Pad (Sea Level)',
    skyColor: '#1B1B1C',
  },
  moon: {
    id: 'moon',
    name: 'Moon',
    gravity: 1.62,
    gRatio: 0.165,
    color: '#D2D2D2',
    description: 'Lunar gravity (0.165g). Extended float time with low acceleration.',
    surfaceType: 'Regolith Lunar Outpost Base',
    skyColor: '#0F0F10',
  },
  mars: {
    id: 'mars',
    name: 'Mars',
    gravity: 3.72,
    gRatio: 0.379,
    color: '#FF8C00',
    description: 'Martian gravity (0.38g). Moderate acceleration in thin CO2 atmosphere.',
    surfaceType: 'Olympus Mons Research Dome',
    skyColor: '#19120C',
  },
  jupiter: {
    id: 'jupiter',
    name: 'Jupiter',
    gravity: 24.79,
    gRatio: 2.527,
    color: '#00CC6A',
    description: 'Hyper-gravity cloud tops (2.53g). Intense drop with high magnetic braking load.',
    surfaceType: 'Orbital Floating Telemetry Station',
    skyColor: '#121C16',
  },
};

// g-forces are always given in Earth g, whichever planet the tower stands on.
const EARTH_G = 9.81;

export const AVAILABLE_HEIGHTS = [10, 20, 30, 40]; // meters

/**
 * Calculates physics predictions for height and celestial body
 */
export function calculatePhysicsPreview(height: number, bodyKey: CelestialBody = 'earth') {
  const celestial = CELESTIAL_BODIES[bodyKey];
  const g = celestial.gravity;
  
  // Free fall occupies top 75% of height, magnetic braking occupies bottom 25%
  const freeFallDist = height * 0.75;
  const brakingDist = height * 0.25;
  
  const freeFallTime = Math.sqrt((2 * freeFallDist) / g);
  const maxVelocity = g * freeFallTime; // m/s
  const maxVelocityKmH = maxVelocity * 3.6; // km/h
  
  // Deceleration during braking: a = v^2 / (2 * brakingDist)
  const brakeDeceleration = (maxVelocity * maxVelocity) / (2 * brakingDist);
  const brakingTime = maxVelocity / brakeDeceleration;
  
  const totalFallTime = freeFallTime + brakingTime;
  
  // The seat has to stop the rider and also carry the rider's weight on that planet: (a + g) / g_earth.
  // The brakes act over a quarter of the height, so a = 3g and the rider always feels 4 times the local weight.
  const peakG = (brakeDeceleration + g) / EARTH_G;
  
  // Kinetic energy of an 80 kg payload when the brakes engage: E_k = 0.5 * m * v^2
  const payloadMass = 80; // kg
  const impactEnergykJ = (0.5 * payloadMass * maxVelocity * maxVelocity) / 1000;

  return {
    celestial,
    height,
    freeFallTime,
    brakingTime,
    totalFallTime,
    maxVelocity,
    maxVelocityKmH,
    brakeDeceleration,
    peakG,
    impactEnergykJ,
  };
}

// The times of the samples in one phase: every 20 ms, and always one exactly at the end.
function sampleTimes(duration: number): number[] {
  const times: number[] = [];
  for (let i = 1; i * 0.02 < duration - 0.001; i++) times.push(i * 0.02);
  return [...times, duration];
}

/**
 * Generates high-frequency time-series telemetry data for the entire drop.
 */
export function generateFullTelemetrySeries(height: number, bodyKey: CelestialBody = 'earth'): SimulationSummary {
  const preview = calculatePhysicsPreview(height, bodyKey);
  const g = preview.celestial.gravity;
  const { freeFallTime, brakingTime, totalFallTime, maxVelocity, peakG, impactEnergykJ } = preview;
  
  const points: TelemetryDataPoint[] = [];
  const freeFallDist = height * 0.75;
  const brakingDist = height * 0.25;
  const brakeDecel = (maxVelocity * maxVelocity) / (2 * brakingDist);

  // Initial Armed State point
  points.push({
    time: 0,
    altitude: height,
    velocity: 0,
    acceleration: 0,
    gForce: 1.0 * preview.celestial.gRatio,
    apparentWeightlessness: 0,
    phase: 'ARMED',
  });

  // Free fall phase
  for (const currentT of sampleTimes(freeFallTime)) {
    const alt = Math.max(brakingDist, height - 0.5 * g * currentT * currentT);
    const vel = g * currentT;
    const accel = g;
    // During free fall in capsule frame: felt weight = 0g (true weightlessness)
    const gF = 0.0;
    const weightlessness = 100;

    points.push({
      time: Number(currentT.toFixed(3)),
      altitude: Number(alt.toFixed(2)),
      velocity: Number(vel.toFixed(2)),
      acceleration: Number(accel.toFixed(2)),
      gForce: Number(gF.toFixed(2)),
      apparentWeightlessness: weightlessness,
      phase: 'FREE_FALL',
    });
  }

  // Magnetic Braking phase
  for (const currentTBrake of sampleTimes(brakingTime)) {
    const overallT = freeFallTime + currentTBrake;
    
    // v(t) = maxVelocity - brakeDecel * t
    const vel = Math.max(0, maxVelocity - brakeDecel * currentTBrake);
    // h(t) = brakingDist - (maxVelocity * t - 0.5 * brakeDecel * t^2)
    const alt = Math.max(0, brakingDist - (maxVelocity * currentTBrake - 0.5 * brakeDecel * currentTBrake * currentTBrake));
    
    points.push({
      time: Number(overallT.toFixed(3)),
      altitude: Number(alt.toFixed(2)),
      velocity: Number(vel.toFixed(2)),
      acceleration: Number((-brakeDecel).toFixed(2)),
      gForce: Number(peakG.toFixed(2)), // constant, because the deceleration is constant
      apparentWeightlessness: 0,
      phase: 'BRAKING',
    });
  }

  // Final Safe Landing point
  points.push({
    time: Number((totalFallTime + 0.1).toFixed(3)),
    altitude: 0,
    velocity: 0,
    acceleration: 0,
    gForce: 1.0 * preview.celestial.gRatio,
    apparentWeightlessness: 0,
    phase: 'SAFE',
  });

  return {
    height,
    celestial: preview.celestial,
    fallTime: Number(totalFallTime.toFixed(2)),
    freeFallDuration: Number(freeFallTime.toFixed(2)),
    brakingDuration: Number(brakingTime.toFixed(2)),
    maxVelocity: Number(maxVelocity.toFixed(1)),
    maxVelocityKmH: Number((maxVelocity * 3.6).toFixed(1)),
    peakG: Number(peakG.toFixed(2)),
    avgAcceleration: Number(g.toFixed(2)),
    impactEnergykJ: Number(impactEnergykJ.toFixed(1)),
    telemetryHistory: points,
  };
}
