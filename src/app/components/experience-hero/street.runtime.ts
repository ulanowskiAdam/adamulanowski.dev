import {
  Box3,
  Color,
  Group,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  Ray,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { IndustryId } from './configurator.store';
import { miniatures, streetOrder } from './miniature-data';
import {
  destination,
  focalLength,
  overview,
  travel,
  type Pose,
  type Storefronts,
  type StreetView,
} from './street-camera';
import { haloPoints, shopLighting, WetRoad } from './street-lighting';

const radians = Math.PI / 180;
const facade = new Box3(new Vector3(-2.51, 0.05, -2.05), new Vector3(2.53, 3.98, 0.55));
const terrace = new Box3(new Vector3(-2.73, -0.46, -0.1), new Vector3(2.73, 1.66, 2.16));
const signs: Record<IndustryId, Box3> = {
  gastronomia: new Box3(new Vector3(2.26, 2.16, -0.7), new Vector3(3.43, 3.4, 0.02)),
  wizyty: new Box3(new Vector3(2.25, 1.44, -0.5), new Vector3(2.99, 3.16, 0.22)),
  fachowcy: new Box3(new Vector3(2.25, 1.86, -1.23), new Vector3(3.13, 3.32, -0.13)),
};

export class StreetRuntime {
  private readonly camera = new PerspectiveCamera(35, 1, 0.12, 115);
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly aim = new Vector3();
  private readonly raycaster = new Raycaster();
  private readonly shopSpace = new Map<IndustryId, Matrix4>();
  private readonly loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private readonly resize: ResizeObserver;
  private readonly motion = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly request = new AbortController();
  private readonly road = new WetRoad();
  private readonly shared = shopLighting();
  private readonly models: Group[] = [];
  private lights?: ReturnType<typeof haloPoints>;
  private shops!: Storefronts;
  private frame = 0;
  private onscreen = false;
  private ready = false;
  private pose = overview;
  private view: StreetView = null;
  private flight?: { from: Pose; to: Pose; start: number; duration: number };
  private compiling?: Promise<unknown>;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext('webgl2', { antialias: true, powerPreference: 'low-power' });
    if (!context) throw new Error('WebGL 2 unavailable');
    this.renderer = new WebGLRenderer({ canvas, context });
    this.scene.background = new Color(0x223653);
    this.resize = new ResizeObserver(this.fit);
    this.resize.observe(canvas);
    document.addEventListener('visibilitychange', this.invalidate);
    this.motion.addEventListener('change', this.invalidate);
  }

  private async load(file: string) {
    const signal = this.request.signal;
    const response = await fetch('/miniatures/' + file + '-v1.glb', { signal });
    if (!response.ok) throw new Error('Street asset ' + response.status);
    const bytes = await response.arrayBuffer();
    signal.throwIfAborted();
    const model = (await this.loader.parseAsync(bytes, '')).scene;
    if (signal.aborted) {
      this.disposeModel(model);
      signal.throwIfAborted();
    }
    this.models.push(model);
    return model;
  }

  async init() {
    const [set, ...stores] = await Promise.all([
      this.load('street'),
      ...streetOrder.map((id) => this.load(miniatures[id].file)),
    ]);
    this.request.signal.throwIfAborted();
    const data = set.children[0].userData;
    this.shops = data['shops'];
    const bulbs: [number, number, number, number][] = data['bulbs'];
    // Broad, overlapping glows along each illuminated sign in shop space.
    for (const [x, z, turn] of Object.values(this.shops)) {
      for (const u of [-1.12, -0.56, 0, 0.56, 1.12]) {
        bulbs.push([x + u * Math.cos(turn), 3.12, z + 0.08 - u * Math.sin(turn), 1.65]);
      }
    }
    this.lights = haloPoints(bulbs);
    this.scene.add(set, this.lights);
    this.road.mount(this.scene);
    streetOrder.forEach((id, i) => {
      const group = stores[i];
      group.traverse((object) => {
        if (!(object instanceof Mesh)) return;
        object.material.dispose();
        object.material = this.shared;
      });
      const [x, z, turn] = this.shops[id];
      group.position.set(x, 0, z);
      group.rotation.y = turn;
      group.updateMatrix();
      this.shopSpace.set(id, group.matrix.clone().invert());
      this.scene.add(group);
    });
    this.fit();
    this.position();
    this.compiling = this.renderer.compileAsync(this.scene, this.camera);
    await this.compiling;
    this.request.signal.throwIfAborted();
    this.ready = true;
    this.draw();
  }

  // Test in each store's local coordinates, including its hanging sign and
  // terrace. This avoids raycasting over 100k triangles on every pointermove.
  pick(x: number, y: number): StreetView {
    this.raycaster.setFromCamera(new Vector2(2 * x - 1, 1 - 2 * y), this.camera);
    const ray = new Ray();
    const hit = new Vector3();
    let closest = Infinity;
    let id: StreetView = null;
    for (const [shop, inverse] of this.shopSpace) {
      ray.copy(this.raycaster.ray).applyMatrix4(inverse);
      for (const box of [facade, terrace, signs[shop]]) {
        if (!ray.intersectBox(box, hit)) continue;
        const distance = hit.distanceToSquared(ray.origin);
        if (distance < closest) {
          id = shop;
          closest = distance;
        }
      }
    }
    return id;
  }

  focus(id: StreetView) {
    if (id === this.view) return;
    const to = destination(id, this.shops);
    const duration = this.view && id ? 1250 : 1080;
    this.view = id;
    this.flight = { from: this.pose, to, start: 0, duration };
    this.invalidate();
  }

  visible(value: boolean) {
    this.onscreen = value;
    this.invalidate();
  }

  private readonly fit = () => {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    const dpr = Math.min(2, Math.max(1.35, window.devicePixelRatio || 1), 1512 / w);
    const width = Math.round(w * dpr),
      height = Math.round(h * dpr);
    this.renderer.setSize(width, height, false);
    this.road.resize(width, height);
    if (this.lights) this.lights.material.uniforms['height'].value = height;
    this.camera.aspect = w / h;
    this.camera.fov = (2 * Math.atan(18 / (focalLength * this.camera.aspect))) / radians;
    this.camera.updateProjectionMatrix();
    this.invalidate();
  };

  private readonly invalidate = () => {
    if (!this.onscreen || document.hidden || !this.ready) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    } else if (!this.frame) {
      this.frame = requestAnimationFrame(this.tick);
    }
  };

  private readonly tick = (now: number) => {
    this.frame = 0;
    const flight = this.flight;
    if (flight) {
      flight.start ||= now;
      const t = this.motion.matches ? 1 : (now - flight.start) / flight.duration;
      this.pose = travel(flight.from, flight.to, t);
      if (t >= 1) this.flight = undefined;
    }
    this.draw();
    if (this.flight) this.invalidate();
  };

  private position() {
    const p = this.pose;
    this.aim.set(p.x, p.y, p.z);
    this.camera.position
      .setFromSphericalCoords(p.distance, (90 - p.pitch) * radians, p.yaw * radians)
      .add(this.aim);
    this.camera.lookAt(this.aim);
    this.camera.updateMatrixWorld();
  }

  private draw() {
    this.position();
    if (this.pose.distance > 13) {
      this.road.reflect(this.renderer, this.scene, this.camera, this.aim);
    }
    this.renderer.render(this.scene, this.camera);
  }

  private disposeModel(model: Group) {
    model.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.geometry.dispose();
      if (o.material !== this.shared) o.material.dispose();
    });
  }

  destroy() {
    if (this.request.signal.aborted) return;
    this.request.abort();
    this.ready = false;
    cancelAnimationFrame(this.frame);
    this.resize.disconnect();
    this.motion.removeEventListener('change', this.invalidate);
    document.removeEventListener('visibilitychange', this.invalidate);
    const dispose = () => {
      this.models.forEach((model) => this.disposeModel(model));
      this.shared.dispose();
      this.lights?.material.dispose();
      this.lights?.geometry.dispose();
      this.road.dispose();
      this.scene.clear();
      this.renderer.dispose();
    };
    if (this.compiling) void this.compiling.then(dispose, dispose);
    else dispose();
  }
}
