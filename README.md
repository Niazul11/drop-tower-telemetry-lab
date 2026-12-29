# Drop Tower

[![CI](https://github.com/Niazul11/drop-tower-telemetry-lab/actions/workflows/ci.yml/badge.svg)](https://github.com/Niazul11/drop-tower-telemetry-lab/actions/workflows/ci.yml)

A drop tower ride simulator that runs in the browser. You choose a world, a height and a weight, let the capsule fall, and see if the magnetic brake can stop it.

**[Try it: drop-tower-niazul.pages.dev](https://drop-tower-niazul.pages.dev)**

![The tower on Earth with the controls below it](Screenshots/home.jpg)

## What you can do

- Drop a capsule on Earth, the Moon, Mars or Jupiter, from 10 to 60 m, with 300 to 1500 kg
- Drop the same capsule on two worlds at once and compare them
- Replay the drop, slow it down, or drag along the graph to any moment
- Ride inside the capsule, and switch between day and night
- Switch the air resistance off
- Copy a link to an experiment, or download its data as CSV

| Two worlds at once | Inside the capsule on the Moon |
|---|---|
| ![Earth and Jupiter side by side](Screenshots/compare.jpg) | ![The view from the capsule at night](Screenshots/inside.jpg) |

## The physics

Three forces act on the capsule: gravity, the brake and the air.

The brake is an eddy-current brake, the kind real drop towers use. Magnets on the capsule pass copper fins on the lowest 40% of the tower. The force depends on the speed *v*:

```
F(v) = 2 · Fmax · (v / vc) / (1 + (v / vc)²)      Fmax = 32 kN, vc = 9 m/s
```

It is strongest at the critical speed *vc* and weaker both below and above it. That has two results you can see in the simulator: a capsule that comes in too fast or too heavy runs through the brake, and the magnets alone never stop it completely. A clamp catches it at 1.5 m/s.

The equation of motion is solved with the fourth-order Runge-Kutta method, 240 steps per second. The whole drop is calculated first and then played back, so the frame rate of the computer cannot change the result.

The same 800 kg capsule from 40 m:

| World | Gravity | Top speed | Highest force | Result |
|---|---:|---:|---:|---|
| Earth | 9.81 m/s² | 76 km/h | 4.1 g | stops with 5.4 m to spare |
| Moon | 1.62 m/s² | 32 km/h | 2.8 g | stops with 13.5 m to spare |
| Mars | 3.72 m/s² | 48 km/h | 4.1 g | stops with 11.9 m to spare |
| Jupiter | 24.79 m/s² | 135 km/h | 2.0 g | crashes |

### What is simplified

- The brake values are chosen to give a believable ride. They do not belong to a real tower.
- Jupiter has no solid ground, so its tower stands on a floating platform.
- The force of a crash itself is not calculated, only the speed at the bottom.
- The shape of the tower and the time of day change the picture, not the physics.

## The code

| Path | What it does |
|---|---|
| `src/lib/simulate.ts` | The physics, without any drawing |
| `src/lib/share.ts` | Links and CSV files |
| `src/lib/words.ts` | Turns a result into a sentence |
| `src/scene/world.ts` | Builds the four worlds and the three towers |
| `src/scene/Stage.ts` | Camera, split view and drawing, only when something changes |
| `src/App.tsx` | The controls and the replay |

Built with React, TypeScript, Three.js and Vite. The 3D models are made in code, so there are no model files to load.

The tests in `test/` compare the simulation with the free fall formulas, check that energy is kept, check that a four times smaller step gives the same answer, and go through every world with different heights and weights.

## Run it

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
git clone https://github.com/Niazul11/drop-tower-telemetry-lab.git
cd drop-tower-telemetry-lab
npm install
npm run dev
```

Then open http://localhost:3000. `npm test` runs the tests and `npm run lint` checks the types.
