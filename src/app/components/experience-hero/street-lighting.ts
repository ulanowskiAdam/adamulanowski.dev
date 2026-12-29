import {
  AdditiveBlending,
  BufferGeometry,
  Float32BufferAttribute,
  LinearMipmapLinearFilter,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';

export function shopLighting() {
  // The GLBs share baked occlusion, lamp exposure and an emissive mask
  // with the configurator. Mix in cool skylight and a little exterior fill.
  return new ShaderMaterial({
    vertexColors: true,
    vertexShader: `
      attribute vec4 _light;
      varying vec3 tint;
      void main() {
        vec3 lamp = vec3(1., .50, .19) * _light.r;
        vec3 light = vec3(.54, .52, .66) + 1.83 * lamp;
        vec3 lit = color.rgb * light + .105 * lamp * lamp;
        tint = mix(lit, color.rgb * vec3(1.32, 1.04, .85), _light.g);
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
}

// A single transparent pass gives each bulb a soft fringe without a fullscreen bloom pass.
export function haloPoints(bulbs: [number, number, number, number][]) {
  const geo = new BufferGeometry();
  geo.setAttribute(
    'position',
    new Float32BufferAttribute(
      bulbs.flatMap(([x, y, z]) => [x, y, z]),
      3,
    ),
  );
  geo.setAttribute(
    'diameter',
    new Float32BufferAttribute(
      bulbs.map((b) => b[3]),
      1,
    ),
  );
  return new Points(
    geo,
    new ShaderMaterial({
      uniforms: { height: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: `
      attribute float diameter;
      uniform float height;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.);
        mv.xyz -= normalize(mv.xyz) * diameter * .26;
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(height * .5 * projectionMatrix[1][1] * diameter / -mv.z,1.,154.);
      }
    `,
      fragmentShader: `
      void main() {
        float r = length(gl_PointCoord-.5)*2.;
        gl_FragColor = vec4(1.,.51,.19, .45 * pow(max(0.,1.-r),3.));
      }
    `,
    }),
  );
}

const level = -0.566;

// Low resolution planar reflection. The virtual camera is mirrored across
// the asphalt. No reflection pass is needed when the road falls below the shot.
export class WetRoad {
  private readonly mirror = new PerspectiveCamera();
  private readonly target = new WebGLRenderTarget(1, 1, {
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
  });
  private readonly resolution = new Vector2();
  private readonly mesh = new Mesh(
    new PlaneGeometry(160, 160),
    new ShaderMaterial({
      uniforms: {
        reflection: { value: this.target.texture },
        resolution: { value: this.resolution },
      },
      vertexShader: `
      varying vec2 ground;
      void main() {
        vec4 world = modelMatrix * vec4(position,1.);
        ground = world.xz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
      fragmentShader: `
      varying vec2 ground;
      uniform sampler2D reflection;
      uniform vec2 resolution;
      float hash(vec2 p) {
        vec3 p3=fract(p.xyx*.1031);
        p3+=dot(p3,p3.yzx+33.33);
        return fract((p3.x+p3.y)*p3.z);
      }
      float noise(vec2 p) {
        vec2 i=floor(p), f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
                   mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
      }
      void main() {
        vec2 uv=gl_FragCoord.xy / resolution;
        vec2 p=ground*vec2(1.,1.45);
        float grain=noise(p*22.)-.5;
        float ripples=noise(p*4.)-.5;
        float wet=smoothstep(.03,1.,noise(p*.84)+.4*ripples);
        vec2 offset=vec2(ripples*.012+grain*.009,grain*.023+ripples*.032);
        vec3 mirror=textureLod(reflection, vec2(uv.x,1.-uv.y)+offset, 2.3+wet*1.6).rgb;
        float facing=smoothstep(2.6,4.1,ground.y);
        float wash=exp(-pow(abs(ground.x+6.6)*.49,2.))*0.23
                 + exp(-pow(abs(ground.x)*.46,2.))*.19;
        vec3 pool=vec3(1.,.51,.31)*wash + vec3(.34,.66,1.)*.22*exp(-pow(abs(ground.x-6.8)*.46,2.));
        vec3 tint=vec3(.003,.007,.018) + mirror * (.28+.44*wet+.065*grain)*facing;
        tint+=pool*facing*(.33+wet*.71)*(.59+uv.y);
        gl_FragColor=vec4(tint,1.);
        #include <colorspace_fragment>
      }
    `,
    }),
  );

  constructor() {
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.y = level;
  }

  mount(scene: Scene) {
    scene.add(this.mesh);
  }

  resize(width: number, height: number) {
    this.resolution.set(width, height);
    this.target.setSize(Math.ceil(width * 0.38), Math.ceil(height * 0.38));
  }

  reflect(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, aim: Vector3) {
    const mirror = this.mirror;
    mirror.projectionMatrix.copy(camera.projectionMatrix);
    mirror.position.copy(camera.position);
    mirror.position.y = 2 * level - camera.position.y;
    mirror.lookAt(aim.x, 2 * level - aim.y, aim.z);
    this.mesh.visible = false;
    renderer.setRenderTarget(this.target);
    renderer.render(scene, mirror);
    renderer.setRenderTarget(null);
    this.mesh.visible = true;
  }

  dispose() {
    this.target.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
