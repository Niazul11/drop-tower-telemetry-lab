import * as THREE from 'three';
import type { PlanetId } from '../lib/planets';
import type { Shape } from '../lib/shapes';
import { brakeTop, CAPSULE_LENGTH } from '../lib/simulate';

interface Look {
  top: string;
  horizon: string;
  ground: string;
  groundFar: string;
  sun: string;
  sunPower: number;
  skyPower: number;
  sunFrom: [number, number, number];
  fog: number;
}

const LOOKS: Record<PlanetId, Look> = {
  earth: { top: '#6fb0e0', horizon: '#e4f1f8', ground: '#7d9d63', groundFar: '#a9c39a', sun: '#fff3dc', sunPower: 2.9, skyPower: 1.5, sunFrom: [38, 70, 46], fog: 420 },
  moon: { top: '#050609', horizon: '#0b0d12', ground: '#a3a29c', groundFar: '#84837f', sun: '#ffffff', sunPower: 3.6, skyPower: 0.28, sunFrom: [60, 42, 34], fog: 1400 },
  mars: { top: '#c08a63', horizon: '#efd3b1', ground: '#ab5b36', groundFar: '#cf9468', sun: '#ffe6c8', sunPower: 2.6, skyPower: 1.3, sunFrom: [44, 52, 40], fog: 380 },
  jupiter: { top: '#b98f63', horizon: '#f3e4c8', ground: '#dcc19a', groundFar: '#ecd9b8', sun: '#fff0d6', sunPower: 2.4, skyPower: 1.7, sunFrom: [40, 60, 44], fog: 520 },
};

interface Night {
  top: string;
  horizon: string;
  /** What still lights the ground: the Moon on Earth, Earth on the Moon, a moon elsewhere. */
  light: string;
  lightPower: number;
  skyPower: number;
  /** How bright the stars are by day and by night. */
  stars: [number, number];
}

const NIGHTS: Record<PlanetId, Night> = {
  earth: { top: '#050a1a', horizon: '#22355a', light: '#a9c2ff', lightPower: 0.9, skyPower: 0.5, stars: [0, 1] },
  moon: { top: '#020305', horizon: '#05070b', light: '#a8c8ff', lightPower: 0.7, skyPower: 0.2, stars: [0.3, 1] },
  mars: { top: '#07070d', horizon: '#33221f', light: '#d5cbd8', lightPower: 0.6, skyPower: 0.42, stars: [0, 1] },
  jupiter: { top: '#0c0908', horizon: '#3d2d20', light: '#ffdcb0', lightPower: 0.7, skyPower: 0.4, stars: [0, 0.6] },
};
const NIGHT_LIGHT_FROM = new THREE.Vector3(-40, 95, -115);

/** The height labels have their own layer: from inside the capsule they would be in the way. */
export const MARKS = 1;
const PAINT = '#ffb70a';
const COPPER = '#b8683a';
export const TRACK_Z = 2.35;
const HALF = 1.05;

/** The same numbers every time, so a world never changes between two visits. */
function randomFrom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function sky(look: Look) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { top: { value: new THREE.Color(look.top) }, horizon: { value: new THREE.Color(look.horizon) } },
    vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader:
      'uniform vec3 top; uniform vec3 horizon; varying vec3 p; void main(){ gl_FragColor = vec4(mix(horizon, top, pow(clamp(p.y, 0.0, 1.0), 0.55)), 1.0); \n#include <colorspace_fragment>\n }',
  });
  return new THREE.Mesh(new THREE.SphereGeometry(1800, 32, 20), material);
}

function groundHeight(planet: PlanetId, x: number, z: number, craters: [number, number, number][]) {
  const distance = Math.hypot(x, z);
  const away = THREE.MathUtils.smoothstep(distance, 26, 160);
  const waves = Math.sin(x * 0.021 + 1.3) * Math.cos(z * 0.017) + 0.5 * Math.sin(x * 0.047 + z * 0.038);
  const far = THREE.MathUtils.smoothstep(distance, 180, 620);
  if (planet === 'earth') return away * waves * 2.2 + far * (18 + waves * 14);
  if (planet === 'mars') return away * waves * 3.2 + far * (20 + 26 * Math.max(0, Math.sin(x * 0.011) * Math.cos(z * 0.013)));
  let h = away * waves * 1.8 + far * (14 + waves * 16);
  for (const [cx, cz, r] of craters) {
    const d = Math.hypot(x - cx, z - cz) / r;
    if (d < 1.5) h += r * (d < 1 ? 0.26 * (d * d - 1) + 0.09 : 0.09 * (1 - (d - 1) * 2));
  }
  return h;
}

function ground(planet: PlanetId, look: Look) {
  const random = randomFrom(11);
  const craters: [number, number, number][] = [];
  if (planet === 'moon') {
    for (let i = 0; i < 46; i++) {
      const angle = random() * Math.PI * 2;
      const distance = 34 + random() ** 1.4 * 320;
      craters.push([Math.cos(angle) * distance, Math.sin(angle) * distance, Math.min(4 + random() * 22, distance * 0.42)]);
    }
  }
  const rings = new THREE.RingGeometry(0.01, 1, 160, 120);
  const position = rings.attributes.position as THREE.BufferAttribute;
  const near = new THREE.Color(look.ground);
  const far = new THREE.Color(look.groundFar);
  const colors: number[] = [];
  const color = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const r = Math.hypot(position.getX(i), position.getY(i));
    const spread = (r * r * 900) / Math.max(r, 1e-6);
    const x = position.getX(i) * spread;
    const z = -position.getY(i) * spread;
    position.setXYZ(i, x, groundHeight(planet, x, z, craters), z);
    color.copy(near).lerp(far, THREE.MathUtils.smoothstep(Math.hypot(x, z), 20, 420));
    color.offsetHSL(0, 0, (random() - 0.5) * 0.018);
    colors.push(color.r, color.g, color.b);
  }
  rings.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  rings.computeVertexNormals();
  const mesh = new THREE.Mesh(rings, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  mesh.receiveShadow = true;
  return { mesh, heightAt: (x: number, z: number) => groundHeight(planet, x, z, craters) };
}

/** Jupiter has no ground: a sea of cloud bands far below a floating platform. */
function cloudSea() {
  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 512;
  const c = canvas.getContext('2d')!;
  const tones = ['#efe0c4', '#c9935f', '#f8efdd', '#a96f45', '#e3c497', '#f5e8d0', '#b98153', '#efdfc3'];
  const gradient = c.createLinearGradient(0, 0, 0, 512);
  for (let i = 0; i <= 28; i++) gradient.addColorStop(i / 28, tones[(i * 5) % tones.length]);
  c.fillStyle = gradient;
  c.fillRect(0, 0, 8, 512);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1, 2.4);
  const plane = new THREE.PlaneGeometry(2600, 2600, 90, 90);
  const position = plane.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    position.setY(i, y + Math.sin(x * 0.012 + y * 0.004) * 26);
    position.setZ(i, Math.sin(x * 0.01) * 5 + Math.cos(y * 0.014) * 6);
  }
  plane.computeVertexNormals();
  const mesh = new THREE.Mesh(plane, new THREE.MeshLambertMaterial({ map }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.rotation.z = 0.12;
  mesh.position.y = -46;
  return mesh;
}

function scatter(planet: PlanetId, heightAt: (x: number, z: number) => number) {
  const random = randomFrom(5);
  const group = new THREE.Group();
  const place = (geometry: THREE.BufferGeometry, color: string, count: number, from: number, to: number, size: () => number, lift: number) => {
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 1, flatShading: true }), count);
    const dummy = new THREE.Object3D();
    const spin = randomFrom(count);
    const spots = randomFrom(9);
    for (let i = 0; i < count; i++) {
      const angle = spots() * Math.PI * 2;
      const distance = from + spots() * (to - from);
      const x = Math.cos(angle) * distance;
      const z = Math.sin(angle) * distance;
      const s = size();
      dummy.position.set(x, heightAt(x, z) + lift * s, z);
      dummy.rotation.set(planet === 'earth' ? 0 : spin() * 3, spin() * 6, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.castShadow = true;
    group.add(mesh);
  };
  if (planet === 'earth') {
    const sizes = randomFrom(3);
    const again = randomFrom(3);
    place(new THREE.ConeGeometry(1.7, 5.4, 7), '#4f7a4b', 170, 42, 260, () => 0.8 + sizes() * 0.9, 3.4);
    place(new THREE.CylinderGeometry(0.22, 0.3, 1.6, 5), '#6e5a45', 170, 42, 260, () => 0.8 + again() * 0.9, 0.5);
  } else {
    place(new THREE.DodecahedronGeometry(0.8, 0), planet === 'mars' ? '#8c4527' : '#74736f', 90, 14, 170, () => 0.25 + random() ** 2 * 2.2, 0.2);
  }
  return group;
}

function stars() {
  const random = randomFrom(21);
  const points: number[] = [];
  for (let i = 0; i < 900; i++) {
    const v = new THREE.Vector3(random() * 2 - 1, random() * 0.98 + 0.02, random() * 2 - 1).normalize().multiplyScalar(1500);
    points.push(v.x, v.y, v.z);
  }
  const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  return new THREE.Points(geometry, new THREE.PointsMaterial({ color: '#dfe5f2', size: 1.6, sizeAttenuation: false, fog: false, transparent: true, depthWrite: false }));
}

/** A moon or planet in the sky, lit from one side. */
function body(size: number, at: [number, number, number], base: string, patches: [string, number, number, number][]) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const c = canvas.getContext('2d')!;
  c.fillStyle = base;
  c.fillRect(0, 0, 256, 128);
  const random = randomFrom(8);
  for (const [color, count, w, h] of patches) {
    c.fillStyle = color;
    for (let i = 0; i < count; i++) {
      c.beginPath();
      c.ellipse(random() * 256, 14 + random() * 100, 3 + random() * w, 2 + random() * h, random(), 0, 7);
      c.fill();
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { map: { value: map }, opacity: { value: 1 } },
    vertexShader: 'varying vec2 at; varying vec3 n; void main(){ at = uv; n = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader:
      'uniform sampler2D map; uniform float opacity; varying vec2 at; varying vec3 n; void main(){ float lit = smoothstep(-0.12, 0.75, dot(normalize(n), normalize(vec3(0.75, 0.42, 0.75)))); gl_FragColor = vec4(texture2D(map, at).rgb * lit, opacity * smoothstep(0.0, 0.25, lit)); \n#include <colorspace_fragment>\n }',
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(size, 48, 32), material);
  mesh.position.set(...at);
  return mesh;
}

/** What hangs in the sky of each world, larger than in reality so that it can be recognised. */
function bodies(planet: PlanetId) {
  const grey: [string, number, number, number][] = [['rgba(120,122,130,.55)', 16, 24, 14], ['rgba(250,250,255,.5)', 18, 5, 4]];
  if (planet === 'earth') return [body(20, [-240, 132, -810], '#d9dbe0', grey)];
  if (planet === 'moon') return [body(34, [-235, 128, -810], '#2d64a8', [['#5d8a58', 16, 20, 14], ['rgba(255,255,255,.75)', 34, 26, 3]])];
  if (planet === 'mars') return [body(8, [-250, 135, -810], '#b3a596', grey), body(3.2, [-90, 165, -840], '#cbbdab', [])];
  return [body(24, [-240, 132, -810], '#f0d68c', [['rgba(196,120,50,.55)', 22, 12, 8], ['rgba(255,250,225,.6)', 14, 14, 6]]), body(6, [-100, 172, -840], '#e6dccb', [])];
}

function label(text: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 64;
  const c = canvas.getContext('2d')!;
  c.font = '600 42px "Inter Tight", system-ui, sans-serif';
  c.fillStyle = '#ffffff';
  c.textAlign = 'right';
  c.textBaseline = 'middle';
  c.fillText(text, 184, 33);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, fog: false, depthWrite: false }));
  sprite.center.set(1, 0.5);
  return sprite;
}

function bars(geometry: THREE.BufferGeometry, material: THREE.Material, matrices: THREE.Matrix4[]) {
  const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
  matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** A bar of a given thickness between two points. */
function between(a: THREE.Vector3, b: THREE.Vector3, thickness: number) {
  const direction = b.clone().sub(a);
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize());
  return new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), turn, new THREE.Vector3(thickness, direction.length(), thickness));
}

/** Half the width of the tower at height y. The wide one curves in and is as slim as the others at the top. */
function halfWidth(shape: Shape, y: number, top: number) {
  return shape === 'wide' ? HALF + 2.9 * Math.max(0, 1 - y / (top * 0.7)) ** 1.7 : HALF;
}

function tower(height: number, shape: Shape) {
  const group = new THREE.Group();
  const top = height + CAPSULE_LENGTH + 1.6;
  const steel = new THREE.MeshStandardMaterial({ color: '#eceef0', roughness: 0.55, metalness: 0.15 });
  const dark = new THREE.MeshStandardMaterial({ color: '#59616b', roughness: 0.6, metalness: 0.3 });
  const box = new THREE.BoxGeometry(1, 1, 1);
  const half = HALF;
  const parts: THREE.Matrix4[] = [];
  const small: THREE.Matrix4[] = [];
  const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const bays = Math.round(top / 2.1);

  if (shape === 'column') {
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.12, top, 48), steel);
    column.position.y = top / 2;
    column.castShadow = true;
    column.receiveShadow = true;
    group.add(column);
    // The column comes in sections, bolted together at the flanges.
    for (let y = 0.2; y < top - 1; y += 6) {
      const flange = new THREE.Mesh(new THREE.CylinderGeometry(1.24, 1.24, 0.22, 48), steel);
      flange.position.y = y;
      flange.castShadow = true;
      group.add(flange);
    }
    for (let y = 1; y < top; y += 2) {
      for (const x of [-0.62, 0.62]) parts.push(between(at(x, y, 0.5), at(x, y, half + 0.22), 0.12));
    }
  } else {
    // The front stays straight for the rails; the other sides may lean out.
    const corners = (y: number) => {
      const w = halfWidth(shape, y, top);
      return [at(-w, y, half - 2 * w), at(w, y, half - 2 * w), at(w, y, half), at(-w, y, half)];
    };
    for (let bay = 0; bay < bays; bay++) {
      const low = corners((bay * top) / bays);
      const high = corners(((bay + 1) * top) / bays);
      for (let i = 0; i < 4; i++) {
        const next = (i + 1) % 4;
        parts.push(between(low[i], high[i], 0.24), between(high[i], high[next], 0.12));
        parts.push((bay + i) % 2 ? between(high[i], low[next], 0.1) : between(low[i], high[next], 0.1));
      }
    }
    for (const foot of corners(0)) {
      const block = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.9), new THREE.MeshStandardMaterial({ color: '#b3b6ba', roughness: 1 }));
      block.position.set(foot.x, 0.2, foot.z);
      block.receiveShadow = true;
      group.add(block);
    }
  }
  // The two rails the capsule runs on.
  for (const x of [-0.62, 0.62]) parts.push(between(at(x, 0.6, half + 0.22), at(x, top, half + 0.22), 0.13));

  // A ladder for the people who look after the ride.
  const side = (y: number) => (shape === 'column' ? 1.32 : halfWidth(shape, y, top) + 0.2);
  const middle = (y: number) => (shape === 'column' ? 0 : half - halfWidth(shape, y, top));
  const rungs = Math.floor((top - 0.6) / 0.42);
  for (let i = 0; i < rungs; i++) {
    const y = 0.5 + i * 0.42;
    small.push(between(at(side(y), y, middle(y) - 0.26), at(side(y), y, middle(y) + 0.26), 0.05));
  }
  for (let bay = 0; bay < bays; bay++) {
    const [y0, y1] = [(bay * top) / bays, ((bay + 1) * top) / bays];
    for (const z of [-0.26, 0.26]) small.push(between(at(side(y0), y0, middle(y0) + z), at(side(y1), y1, middle(y1) + z), 0.07));
  }

  // The deck on top, with its railing and the winch that lifts the capsule.
  for (const y of [top + 1.15, top + 1.65]) {
    small.push(between(at(-1.45, y, -1.25), at(1.45, y, -1.25), 0.06), between(at(-1.45, y, 2.85), at(1.45, y, 2.85), 0.06));
    for (const x of [-1.45, 1.45]) small.push(between(at(x, y, -1.25), at(x, y, 2.85), 0.06));
  }
  for (const x of [-1.45, 1.45]) for (let i = 0; i < 4; i++) small.push(between(at(x, top + 0.6, -1.25 + (i * 4.1) / 3), at(x, top + 1.65, -1.25 + (i * 4.1) / 3), 0.07));
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.5, 28), dark);
  drum.rotation.z = Math.PI / 2;
  drum.position.set(0, top + 1.15, 1.7);
  drum.castShadow = true;
  const motor = new THREE.Mesh(new THREE.BoxGeometry(1, 0.7, 0.9), dark);
  motor.position.set(0, top + 1.05, 0.3);
  motor.castShadow = true;
  group.add(drum, motor);

  // A fence keeps the visitors away from the capsule. The gap in front is the gate.
  const posts = 30;
  const post = (i: number, y: number) => {
    const angle = 0.2 + (i / posts) * (Math.PI * 2 - 0.4);
    return at(Math.sin(angle) * 6.5, y, Math.cos(angle) * 6.5);
  };
  for (let i = 0; i <= posts; i++) {
    small.push(between(post(i, 0), post(i, 1.15), 0.07));
    if (i < posts) for (const y of [0.6, 1.12]) small.push(between(post(i, y), post(i + 1, y), 0.05));
  }
  group.add(bars(box, steel, parts), bars(box, dark, small));

  // Copper fins mark where the magnets start to work.
  const copper = new THREE.MeshStandardMaterial({ color: COPPER, roughness: 0.38, metalness: 0.45 });
  const fins: THREE.Matrix4[] = [];
  for (let y = 0.7; y < brakeTop(height) - 0.4; y += 1) {
    fins.push(new THREE.Matrix4().compose(new THREE.Vector3(0, y + 0.42, half + 0.3), new THREE.Quaternion(), new THREE.Vector3(0.78, 0.84, 0.1)));
  }
  group.add(bars(box, copper, fins));

  const cap = new THREE.Mesh(new THREE.BoxGeometry(3, 0.7, 4.2), steel);
  cap.position.set(0, top + 0.35, 0.8);
  cap.castShadow = true;
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(7, 7.3, 0.5, 48), new THREE.MeshStandardMaterial({ color: '#c9ccd0', roughness: 0.95 }));
  pad.position.y = -0.2;
  pad.receiveShadow = true;
  group.add(cap, pad);

  const inks: { color: THREE.Color }[] = [];
  const tickMaterial = new THREE.MeshBasicMaterial({ fog: false });
  inks.push(tickMaterial);
  for (let y = 10; y <= height; y += 10) {
    const mark = label(`${y} m`);
    inks.push(mark.material);
    const edge = -halfWidth(shape, y, top);
    mark.position.set(edge - 1.45, y, half);
    mark.scale.set(3.6, 1.2, 1);
    const tick = new THREE.Mesh(box, tickMaterial);
    tick.scale.set(0.9, 0.07, 0.07);
    tick.position.set(edge - 0.7, y, half);
    mark.layers.set(MARKS);
    tick.layers.set(MARKS);
    group.add(mark, tick);
  }
  // The red lamp that every tall mast carries at night.
  const lamp = new THREE.MeshBasicMaterial({ fog: false });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 12), lamp);
  bulb.position.set(0, top + 1.95, -1.25);
  group.add(bulb);
  return { group, inks, lamp };
}

function capsule() {
  const group = new THREE.Group();
  const outside = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: PAINT, roughness: 0.42, metalness: 0.05 });
  const pale = new THREE.MeshStandardMaterial({ color: '#f4f5f6', roughness: 0.5 });
  const glass = new THREE.MeshStandardMaterial({ color: '#10151d', roughness: 0.15, metalness: 0.4, emissive: '#ffc877', emissiveIntensity: 0 });
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, y: number, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(0, y, z);
    mesh.castShadow = true;
    outside.add(mesh);
  };
  add(new THREE.CylinderGeometry(1.12, 1.12, 0.85, 40), paint, 0.62);
  add(new THREE.CylinderGeometry(1.08, 1.08, 0.62, 40), glass, 1.35);
  add(new THREE.CylinderGeometry(1.12, 1.12, 0.34, 40), paint, 1.83);
  add(new THREE.CylinderGeometry(0.7, 1.12, 0.32, 40), pale, 2.16);
  add(new THREE.CylinderGeometry(1.12, 0.8, 0.2, 40), pale, 0.1);
  add(new THREE.BoxGeometry(1.5, 1.9, 0.5), pale, 1.1, -1);
  group.add(outside);

  // What the rider sees: a window frame and a rail to hold on to.
  const inside = new THREE.Group();
  const wall = new THREE.MeshStandardMaterial({ color: '#e7e9ec', roughness: 0.7, side: THREE.DoubleSide });
  const ring = (from: number, to: number, material: THREE.Material, radius = 0.86) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, to - from, 64, 1, true), material);
    mesh.position.y = (from + to) / 2;
    inside.add(mesh);
  };
  ring(-1.2, 0.72, wall);
  ring(2.32, 3.6, wall);
  const rail = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.022, 12, 80), paint);
  rail.rotation.x = Math.PI / 2;
  rail.position.y = 0.8;
  inside.add(rail);
  for (const angle of [-0.95, 0.95]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.8, 0.05), wall);
    post.position.set(Math.sin(angle) * 0.85, 1.5, Math.cos(angle) * 0.85);
    post.rotation.y = angle;
    inside.add(post);
  }
  inside.visible = false;
  group.add(inside);
  group.position.z = TRACK_Z;
  return { group, outside, inside, glass };
}

export interface World {
  scene: THREE.Scene;
  capsule: ReturnType<typeof capsule>;
  setTower: (height: number, shape: Shape) => void;
  /** 0 is day, 1 is night, and anything between is dusk. */
  setNight: (night: number) => void;
  dust: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  dispose: () => void;
}

export function buildWorld(planet: PlanetId): World {
  const look = LOOKS[planet];
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(look.horizon, look.fog * 0.35, look.fog * 2);
  const dome = sky(look);
  scene.add(dome);

  if (planet === 'jupiter') {
    scene.add(cloudSea());
    const underside = new THREE.Mesh(new THREE.CylinderGeometry(7.3, 2.2, 5, 48), new THREE.MeshStandardMaterial({ color: '#a7a4a0', roughness: 0.9 }));
    underside.position.y = -2.95;
    scene.add(underside);
  } else {
    const land = ground(planet, look);
    land.mesh.position.y = -0.12;
    scene.add(land.mesh, scatter(planet, land.heightAt));
  }
  const starField = stars();
  const companions = bodies(planet);
  scene.add(starField, ...companions);

  const skyLight = new THREE.HemisphereLight('#ffffff', new THREE.Color(look.ground).lerp(new THREE.Color('#ffffff'), 0.45), look.skyPower);
  scene.add(skyLight);
  const sun = new THREE.DirectionalLight(look.sun, look.sunPower);
  sun.position.set(...look.sunFrom).multiplyScalar(1.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.04;
  Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 72, bottom: -48, near: 10, far: 340 });
  scene.add(sun);
  const flood = new THREE.SpotLight('#fff0d8', 0, 0, 0.62, 0.7, 0);
  flood.position.set(16, 2, 26);
  scene.add(flood, flood.target);

  const cabin = capsule();
  scene.add(cabin.group);
  const dust = new THREE.Mesh(
    new THREE.RingGeometry(0.75, 1, 64),
    new THREE.MeshBasicMaterial({ color: planet === 'jupiter' ? '#ffffff' : look.groundFar, transparent: true, opacity: 0, depthWrite: false }),
  );
  dust.rotation.x = -Math.PI / 2;
  dust.position.set(0, 0.12, TRACK_Z);
  scene.add(dust);

  let mast: ReturnType<typeof tower> | null = null;
  let night = 0;
  const after = NIGHTS[planet];
  const between = (day: string, dark: string) => new THREE.Color(day).lerp(new THREE.Color(dark), night);
  const dayLightFrom = new THREE.Vector3(...look.sunFrom).multiplyScalar(1.6);
  const light = () => {
    const horizon = between(look.horizon, after.horizon);
    dome.material.uniforms.top.value.copy(between(look.top, after.top));
    dome.material.uniforms.horizon.value.copy(horizon);
    scene.fog!.color.copy(horizon);
    sun.color.copy(between(look.sun, after.light));
    sun.intensity = THREE.MathUtils.lerp(look.sunPower, after.lightPower, night);
    sun.position.lerpVectors(dayLightFrom, NIGHT_LIGHT_FROM, night);
    skyLight.color.copy(between('#ffffff', after.light));
    skyLight.intensity = THREE.MathUtils.lerp(look.skyPower, after.skyPower, night);
    flood.intensity = night * 2.4;
    starField.material.opacity = THREE.MathUtils.lerp(after.stars[0], after.stars[1], night);
    // On Earth and Mars the daylight hides the moons.
    for (const body of companions) body.material.uniforms.opacity.value = planet === 'moon' || planet === 'jupiter' ? 1 : night;
    cabin.glass.emissiveIntensity = night * 1.2;
    mast?.inks.forEach((ink) => ink.color.set(planet === 'moon' || night > 0.5 ? '#ffffff' : '#14181d'));
    mast?.lamp.color.copy(between('#8c2f2a', '#ff4a3d'));
  };
  const drop = (object: THREE.Object3D) =>
    object.traverse((o) => {
      const mesh = o as THREE.Mesh;
      mesh.geometry?.dispose();
      for (const m of [mesh.material].flat().filter(Boolean) as THREE.MeshBasicMaterial[]) {
        m.map?.dispose();
        m.dispose();
      }
    });

  return {
    scene,
    capsule: cabin,
    dust,
    setTower(height, shape) {
      if (mast) {
        scene.remove(mast.group);
        drop(mast.group);
      }
      mast = tower(height, shape);
      flood.target.position.y = height * 0.5;
      scene.add(mast.group);
      light();
    },
    setNight(value) {
      if (value === night) return;
      night = value;
      light();
    },
    dispose: () => drop(scene),
  };
}
