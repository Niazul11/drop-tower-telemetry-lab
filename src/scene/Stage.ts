import * as THREE from 'three';
import type { PlanetId } from '../lib/planets';
import type { Shape } from '../lib/shapes';
import { CAPSULE_LENGTH, type Sample } from '../lib/simulate';
import { MARKS, buildWorld, TRACK_Z, type World } from './world';

export interface Lane {
  planet: PlanetId;
  state: Pick<Sample, 'height'>;
  /** Seconds since the capsule hit the ground, or null if it did not. */
  sinceImpact: number | null;
}

export interface Shot {
  towerHeight: number;
  shape: Shape;
  lanes: Lane[];
  inside: boolean;
  /** Follow the capsule from close by instead of showing the whole tower. */
  follow: boolean;
  night: boolean;
}

/** Below this width a lane shows its numbers in a strip along the bottom. The style sheet uses the same number. */
const NARROW = 640;

const FOV = 32;
const RIDER_FOV = 72;
const START = { yaw: 0.5, pitch: 0.075 };

/** Draws one or two worlds side by side, and only when something has changed. */
export class Stage {
  private renderer: THREE.WebGLRenderer;
  private worlds = new Map<PlanetId, { world: World; built: string }>();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 4000);
  private shot: Shot | null = null;
  private yaw = START.yaw;
  private pitch = START.pitch;
  private zoom = 1;
  private lookX = 0;
  private lookY = 0;
  private closeness = 0;
  /** 0 is day and 1 is night. */
  private dusk: number | null = null;
  private frame = 0;
  private last = 0;
  private observer: ResizeObserver;
  private calm = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.setScissorTest(true);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas);
    canvas.addEventListener('pointerdown', this.press);
    canvas.addEventListener('wheel', this.wheel, { passive: false });
    // The height labels are drawn with the web font, so draw them again once it is here.
    document.fonts?.load('600 42px "Inter Tight"').then(() => {
      this.worlds.forEach((entry) => (entry.built = ''));
      this.draw();
    });
  }

  show(shot: Shot) {
    this.shot = shot;
    this.draw();
  }

  resetView() {
    Object.assign(this, { yaw: START.yaw, pitch: START.pitch, zoom: 1, lookX: 0, lookY: 0 });
    this.draw();
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.canvas.removeEventListener('pointerdown', this.press);
    this.canvas.removeEventListener('wheel', this.wheel);
    this.worlds.forEach(({ world }) => world.dispose());
    this.renderer.dispose();
  }

  private press = (start: PointerEvent) => {
    let { clientX: x, clientY: y } = start;
    this.canvas.setPointerCapture(start.pointerId);
    const move = (e: PointerEvent) => {
      const [dx, dy] = [(e.clientX - x) * 0.006, (e.clientY - y) * 0.006];
      [x, y] = [e.clientX, e.clientY];
      if (this.shot?.inside) {
        this.lookX = THREE.MathUtils.clamp(this.lookX + dx * 0.6, -1.1, 1.1);
        this.lookY = THREE.MathUtils.clamp(this.lookY + dy * 0.6, -0.6, 0.6);
      } else {
        this.yaw -= dx;
        this.pitch = THREE.MathUtils.clamp(this.pitch + dy, 0.01, 1.2);
      }
      this.draw();
    };
    const end = () => {
      this.canvas.removeEventListener('pointermove', move);
      this.canvas.removeEventListener('pointerup', end);
      this.canvas.removeEventListener('pointercancel', end);
    };
    this.canvas.addEventListener('pointermove', move);
    this.canvas.addEventListener('pointerup', end);
    this.canvas.addEventListener('pointercancel', end);
  };

  private wheel = (e: WheelEvent) => {
    e.preventDefault();
    this.zoom = THREE.MathUtils.clamp(this.zoom * Math.exp(e.deltaY * 0.0012), 0.35, 1.7);
    this.draw();
  };

  private resize() {
    const { clientWidth, clientHeight } = this.canvas;
    if (!clientWidth || !clientHeight) return;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(clientWidth, clientHeight, false);
    this.render();
  }

  private draw() {
    if (!this.frame) this.frame = requestAnimationFrame(this.tick);
  }

  private tick = (now: number) => {
    this.frame = 0;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const goal = this.shot?.follow ? 1 : 0;
    this.closeness = this.calm.matches ? goal : THREE.MathUtils.damp(this.closeness, goal, 3.2, dt);
    if (Math.abs(this.closeness - goal) < 0.002) this.closeness = goal;
    const night = this.shot?.night ? 1 : 0;
    this.dusk = this.calm.matches || this.dusk === null ? night : THREE.MathUtils.damp(this.dusk, night, 5, dt);
    if (Math.abs(this.dusk - night) < 0.004) this.dusk = night;
    this.render();
    if (this.closeness !== goal || this.dusk !== night) this.draw();
  };

  private world(planet: PlanetId, height: number, shape: Shape) {
    let entry = this.worlds.get(planet);
    if (!entry) this.worlds.set(planet, (entry = { world: buildWorld(planet), built: '' }));
    const wanted = `${shape} ${height}`;
    if (entry.built !== wanted) {
      entry.world.setTower(height, shape);
      entry.built = wanted;
    }
    return entry.world;
  }

  private render() {
    const { shot, camera } = this;
    if (!shot) return;
    const { clientWidth, clientHeight } = this.canvas;
    // Two lanes go side by side, or one above the other when the view is taller than wide or very small. The style sheet has the same rule.
    const stacked = shot.lanes.length > 1 && (clientWidth <= clientHeight || clientWidth < 520);
    const width = stacked ? clientWidth : clientWidth / shot.lanes.length;
    const height = stacked ? clientHeight / shot.lanes.length : clientHeight;
    const narrow = width < NARROW;

    shot.lanes.forEach((lane, i) => {
      const world = this.world(lane.planet, shot.towerHeight, shot.shape);
      world.setNight(this.dusk ?? (shot.night ? 1 : 0));
      const { group, outside, inside } = world.capsule;
      group.position.y = lane.state.height;
      if (shot.inside) camera.layers.disable(MARKS);
      else camera.layers.enable(MARKS);
      outside.visible = !shot.inside;
      inside.visible = shot.inside;

      const age = lane.sinceImpact;
      world.dust.visible = age !== null && age < 1.6;
      if (age !== null) {
        world.dust.scale.setScalar(1.4 + 7 * (1 - Math.exp(-2.4 * age)));
        world.dust.material.opacity = 0.8 * Math.max(0, 1 - age / 1.6);
      }

      camera.aspect = width / height;
      let shiftX = 0;
      let shiftY = 0;
      if (shot.inside) {
        camera.fov = RIDER_FOV;
        // Turn just far enough from the mast that it rushes by at the edge of the window.
        const halfWidth = Math.atan(Math.tan(THREE.MathUtils.degToRad(RIDER_FOV / 2)) * camera.aspect);
        const yaw = 0.62 + halfWidth * 0.78;
        // The seat is at the back of the cabin, so the whole window is in view.
        camera.position.set(Math.sin(yaw) * 0.55, lane.state.height + 1.42, TRACK_Z + Math.cos(yaw) * 0.55);
        camera.rotation.set(-0.16 + this.lookY, yaw + this.lookX, 0, 'YXZ');
        inside.rotation.y = yaw + Math.PI;
      } else {
        camera.fov = FOV;
        const spread = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
        // Where the buttons would cover the top of the tower, it has to start below them.
        const crowded = width < 1100;
        const above = !crowded ? 44 : stacked ? 14 : 116;
        const below = stacked ? 8 : 20;
        const whole = (shot.towerHeight + 8.5) / (1 - (above + below) / height) / 2 / spread;
        const close = Math.min(whole, 11 / spread);
        const distance = THREE.MathUtils.lerp(whole, close, this.closeness) * this.zoom;
        const targetY = THREE.MathUtils.lerp(shot.towerHeight / 2 + 2.6, Math.max(narrow ? 2 : 6.5, lane.state.height + CAPSULE_LENGTH / 2), this.closeness);
        camera.position.set(
          Math.sin(this.yaw) * Math.cos(this.pitch) * distance,
          Math.max(1.2, targetY + Math.sin(this.pitch) * distance),
          Math.cos(this.yaw) * Math.cos(this.pitch) * distance,
        );
        camera.lookAt(0, targetY, 0.6);
        // Keep the tower clear of the title, and later of the card with the numbers.
        if (narrow) {
          shiftX = shot.lanes.length > 1 ? 0 : -0.22 * (1 - this.closeness) * width;
          shiftY = (stacked ? 0.13 : 0.17) * this.closeness * height;
        } else if (shot.lanes.length > 1) shiftX = -0.12 * this.closeness * width;
        else if (crowded) shiftX = -0.14 * width;
        shiftY -= ((above - below) / 2) * (1 - this.closeness);
      }
      camera.setViewOffset(width, height, shiftX, shiftY, width, height);
      camera.updateProjectionMatrix();

      const x = stacked ? 0 : Math.round(i * width);
      const y = stacked ? Math.round((shot.lanes.length - 1 - i) * height) : 0;
      this.renderer.setViewport(x, y, width, height);
      this.renderer.setScissor(x, y, width, height);
      this.renderer.render(world.scene, camera);
    });
  }
}
