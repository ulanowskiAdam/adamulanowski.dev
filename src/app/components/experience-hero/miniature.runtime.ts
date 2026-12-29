import {
  type Group,
  Mesh,
  type Object3D,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const radians = Math.PI / 180;
const center = new Vector3(0.075, 1.61, 0);

// Match the orthographic camera in the three Blender files and their WebP posters.
export class MiniatureRuntime {
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 40);
  private readonly scene = new Scene();
  private readonly renderer: WebGLRenderer;
  private readonly resize: ResizeObserver;
  private readonly loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private readonly motion = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly models = new Map<string, Group>();
  // _LIGHT.r stores light from nearby lamps. _LIGHT.g identifies emissive surfaces.
  // Both are baked in Blender so the day/night fade needs no per-frame lights or shadow maps.
  private readonly dusk = { value: 0 };
  private targetDusk = 0;
  private readonly material = new ShaderMaterial({
    uniforms: { dusk: this.dusk },
    vertexColors: true,
    vertexShader: `
      attribute vec4 _light;
      varying vec3 tint;
      uniform float dusk;
      void main() {
        vec3 ambient = vec3(.105, .17, .31);
        vec3 lamp = vec3(1., .48, .135) * _light.r;
        vec3 night = color.rgb * (ambient + 2.45 * lamp) + lamp * lamp * .115;
        night = mix(night, color.rgb * vec3(1.25, 1.06, .82), _light.g);
        tint = mix(color.rgb, night, dusk);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }
    `,
    fragmentShader: `
      varying vec3 tint;
      void main() {
        gl_FragColor = vec4(tint,1.);
        #include <colorspace_fragment>
      }
    `,
  });
  private entrance?: ReturnType<typeof setTimeout>;
  private compilation?: Promise<unknown>;
  private request?: AbortController;
  private frame = 0;
  private lastFrame = 0;
  private onscreen = false;
  private yaw = 28;
  private pitch = 20;
  private bearing = 28;
  private tilt = 20;
  private dragging = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext('webgl2', {
      antialias: true,
      alpha: true,
      powerPreference: 'low-power',
    });
    if (!context) throw new Error('WebGL 2 unavailable');
    this.renderer = new WebGLRenderer({ canvas, context, alpha: true });
    this.resize = new ResizeObserver(this.fit);
    this.resize.observe(canvas);
    document.addEventListener('visibilitychange', this.invalidate);
    this.motion.addEventListener('change', this.invalidate);
    this.fit();
  }

  private readonly fit = () => {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (!width || !height) return;
    const dpr = Math.min(
      Math.max(1.32, window.devicePixelRatio || 1),
      2,
      1180 / Math.max(width, height),
    );
    this.renderer.setSize(Math.round(width * dpr), Math.round(height * dpr), false);
    const scale = 7.38 / Math.min(width, height / 0.85);
    this.camera.left = (-width * scale) / 2;
    this.camera.right = -this.camera.left;
    this.camera.top = (height * scale) / 2;
    this.camera.bottom = -this.camera.top;
    this.camera.updateProjectionMatrix();
    this.invalidate();
  };

  async show(path: string): Promise<boolean> {
    this.request?.abort();
    clearTimeout(this.entrance);
    this.request = new AbortController();
    const { signal } = this.request;
    this.scene.clear();
    this.yaw = this.bearing = 28;
    this.pitch = this.tilt = 20;
    this.dragging = false;
    let group = this.models.get(path);
    if (!group) {
      const response = await fetch(path, { signal });
      if (!response.ok) throw new Error('Model ' + response.status);
      const data = await response.arrayBuffer();
      if (signal.aborted) return false;
      group = (await this.loader.parseAsync(data, '')).scene;
      if (signal.aborted) {
        this.disposeModel(group);
        return false;
      }
      group.traverse((child) => {
        if (!(child instanceof Mesh)) return;
        child.material.dispose();
        child.material = this.material;
      });
      this.models.set(path, group);
    }
    // All three models share one shader. Wait for it before the first draw.
    this.compilation ??= this.renderer.compileAsync(group, this.camera);
    await this.compilation;
    if (signal.aborted) return false;
    this.scene.add(group);
    this.dusk.value = this.targetDusk;
    // Finish the crossfade at the same camera pose before moving away from the poster.
    if (!this.motion.matches && this.bearing === 28) {
      this.entrance = setTimeout(() => {
        if (!this.motion.matches && this.onscreen && !document.hidden) this.orbit(21);
      }, 200);
    }
    this.fit();
    this.draw();
    this.invalidate();
    return true;
  }

  visible(value: boolean) {
    this.onscreen = value;
    this.invalidate();
  }

  lighting(night: boolean) {
    this.targetDusk = night ? 1 : 0;
    this.invalidate();
  }

  orbit(angle: number, elevation = 20, direct = false) {
    clearTimeout(this.entrance);
    this.bearing = Math.max(-60, Math.min(60, angle));
    this.tilt = Math.max(14, Math.min(27, elevation));
    this.dragging = direct;
    this.invalidate();
  }

  get angle() {
    return this.bearing;
  }

  private readonly invalidate = () => {
    if (!this.onscreen || document.hidden || !this.scene.children.length) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
      return;
    }
    if (!this.frame) this.frame = requestAnimationFrame(this.tick);
  };

  private readonly tick = (now: number) => {
    this.frame = 0;
    const elapsed = Math.min(50, now - this.lastFrame);
    this.lastFrame = now;
    const delta = this.targetDusk - this.dusk.value;
    this.dusk.value += delta * (this.motion.matches ? 1 : 1 - Math.exp(-elapsed / 130));
    const k = this.motion.matches || this.dragging ? 1 : 1 - Math.exp(-elapsed / 155);
    this.yaw += (this.bearing - this.yaw) * k;
    this.pitch += (this.tilt - this.pitch) * k;
    this.draw();
    if (
      Math.abs(delta) > 0.003 ||
      Math.abs(this.yaw - this.bearing) + Math.abs(this.pitch - this.tilt) > 0.04
    )
      this.invalidate();
  };

  private draw() {
    this.camera.position
      .setFromSphericalCoords(15, (90 - this.pitch) * radians, this.yaw * radians)
      .add(center);
    this.camera.lookAt(center);
    this.renderer.render(this.scene, this.camera);
  }

  private disposeModel(model: Object3D) {
    model.traverse((child) => {
      if (!(child instanceof Mesh)) return;
      child.geometry.dispose();
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      for (const material of materials) if (material !== this.material) material.dispose();
    });
  }

  destroy() {
    this.request?.abort();
    clearTimeout(this.entrance);
    this.onscreen = false;
    cancelAnimationFrame(this.frame);
    document.removeEventListener('visibilitychange', this.invalidate);
    this.motion.removeEventListener('change', this.invalidate);
    this.resize.disconnect();
    // Three.js polls the program until compilation settles.
    if (this.compilation) void this.compilation.then(this.dispose, this.dispose);
    else this.dispose();
  }

  private readonly dispose = () => {
    this.models.forEach((model) => this.disposeModel(model));
    this.models.clear();
    this.material.dispose();
    this.scene.clear();
    this.renderer.dispose();
  };
}
