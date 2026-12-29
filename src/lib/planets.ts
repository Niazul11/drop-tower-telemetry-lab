export type PlanetId = 'earth' | 'moon' | 'mars' | 'jupiter';

export interface Planet {
  id: PlanetId;
  name: string;
  /** m/s² */
  gravity: number;
  /** kg/m³ near the ground; for Jupiter at the level where the pressure is 1 bar */
  airDensity: number;
}

export const PLANETS: Record<PlanetId, Planet> = {
  earth: { id: 'earth', name: 'Earth', gravity: 9.81, airDensity: 1.225 },
  moon: { id: 'moon', name: 'Moon', gravity: 1.62, airDensity: 0 },
  mars: { id: 'mars', name: 'Mars', gravity: 3.72, airDensity: 0.02 },
  jupiter: { id: 'jupiter', name: 'Jupiter', gravity: 24.79, airDensity: 0.16 },
};

export const PLANET_IDS = Object.keys(PLANETS) as PlanetId[];
