import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { SYSTEMS, QUALITY_PRESETS, Quality } from './systems';
import * as SH from './shaders';

export type RenderMode = 'cloud' | 'trails' | 'hybrid';
export type SeedShape = 'sphere' | 'cube' | 'cloud';
export type PhaseProj = 'xy' | 'xz' | 'yz';

export interface Settings {
  renderMode: RenderMode;
  palette: number; quality: Quality;
  paused: boolean; timeScale: number; substeps: number;
  pointSize: number; trailWidth: number; glow: number; viewScale: number;
  highlight: number; exposure: number;
  bloomStrength: number; bloomRadius: number; bloomThreshold: number;
  godRays: number; streak: number;
  cinema: boolean; phaseProj: PhaseProj;
}

const CLOUD_ENERGY = 0.025;
const HIST_LEN = 64;
const SCOUT_WARMUP = 3000; // шагов RK4 для прогрева скаута — чтобы λ₁ не начинался с нуля

export const DEFAULT_SETTINGS: Settings = {
  renderMode: 'hybrid',
  palette: 0, quality: 'high',
  paused: false, timeScale: 1, substeps: 2,
  pointSize: 1.4, trailWidth: 2.0, glow: 1.0, viewScale: 1,
  highlight: 0.4, exposure: 1.0,
  bloomStrength: 0.35, bloomRadius: 0.45, bloomThreshold: 1.0,
  godRays: 0.12, streak: 0.12,
  cinema: false, phaseProj: 'xy',
};

export const GLOW_DEFAULTS = {
  glow: 1.0, highlight: 0.4, exposure: 1.0,
  bloomStrength: 0.35, bloomRadius: 0.45, bloomThreshold: 1.0,
  godRays: 0.12, streak: 0.12,
};

export interface Telemetry { fps: number; lambda: number; simTime: number; }

class AccumulationPass extends Pass {
  damp = 0.35;
  private rtPrev: THREE.WebGLRenderTarget;
  private rtNext: THREE.WebGLRenderTarget;
  private quad: FullScreenQuad;
  private mixMat: THREE.ShaderMaterial;
  private copyMat: THREE.ShaderMaterial;
  constructor(w: number, h: number) {
    super();
    this.needsSwap = true;
    const opt = { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false };
    this.rtPrev = new THREE.WebGLRenderTarget(w, h, opt);
    this.rtNext = new THREE.WebGLRenderTarget(w, h, opt);
    this.mixMat = new THREE.ShaderMaterial({
      uniforms: { tNew: { value: null }, tOld: { value: null }, uDamp: { value: 0.35 } },
      vertexShader: SH.PASS_VERT, fragmentShader: SH.ACCUM_FRAG, depthTest: false, depthWrite: false,
    });
    this.copyMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: SH.PASS_VERT, fragmentShader: SH.COPY_FRAG, depthTest: false, depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.mixMat);
  }
  setSize(w: number, h: number) { this.rtPrev.setSize(w, h); this.rtNext.setSize(w, h); }
  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    this.mixMat.uniforms.tNew.value = readBuffer.texture;
    this.mixMat.uniforms.tOld.value = this.rtPrev.texture;
    this.mixMat.uniforms.uDamp.value = this.damp;
    this.quad.material = this.mixMat;
    renderer.setRenderTarget(this.rtNext);
    this.quad.render(renderer);
    this.copyMat.uniforms.tDiffuse.value = this.rtNext.texture;
    this.quad.material = this.copyMat;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
    const t = this.rtPrev; this.rtPrev = this.rtNext; this.rtNext = t;
  }
  dispose() { this.rtPrev.dispose(); this.rtNext.dispose(); this.mixMat.dispose(); this.copyMat.dispose(); this.quad.dispose(); }
}

// ArrayLike<number> принимает и number[], и Float64Array — это лечит ts(2345).
function fieldOfJS(s: number, P: ArrayLike<number>, x: number, y: number, z: number, out: Float64Array) {
  const a = P[0], b = P[1], c = P[2], d = P[3], e = P[4], f = P[5];
  switch (s) {
    case 0: out[0] = a * (y - x); out[1] = x * (b - z) - y; out[2] = x * y - c * z; break;
    case 1: out[0] = Math.sin(y) - a * x; out[1] = Math.sin(z) - a * y; out[2] = Math.sin(x) - a * z; break;
    case 2: out[0] = (z - b) * x - d * y; out[1] = d * x + (z - b) * y;
      out[2] = c + a * z - z * z * z / 3 - (x * x + y * y) * (1 + e * z) + f * z * x * x * x; break;
    case 3: out[0] = -a * x - 4 * y - 4 * z - y * y; out[1] = -a * y - 4 * z - 4 * x - z * z; out[2] = -a * z - 4 * x - 4 * y - x * x; break;
    case 4: out[0] = y - a * x + b * y * z; out[1] = c * y - x * z + z; out[2] = d * x * y - e * z; break;
    case 5: out[0] = a * x - y * z; out[1] = b * y + x * z; out[2] = c * z + x * y / 3; break;
    case 6: out[0] = -y - z; out[1] = x + a * y; out[2] = b + z * (x - c); break;
    case 7: out[0] = a * (y - x); out[1] = -x * z + c * y; out[2] = x * y - b * z; break;
    case 8: out[0] = -a * (x + y); out[1] = -y - a * x * z; out[2] = a * x * y + b; break;
    case 9: out[0] = y; out[1] = z; out[2] = -a * x - b * y - c * z - x * x * x; break;
    case 10: out[0] = a * (y - x) + d * x * z; out[1] = b * x + f * y - x * z; out[2] = c * z + x * y - e * x * x; break;
    default: out[0] = y; out[1] = -x + y * z; out[2] = a - y * y; break;
  }
}

export class AttractorEngine {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private composer!: EffectComposer;
  private bloom!: UnrealBloomPass;
  private lens!: ShaderPass;
  private filmic!: ShaderPass;
  private accum!: AccumulationPass;

  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quadMesh: THREE.Mesh;

  private simRT: THREE.WebGLRenderTarget[] = [];
  private simIdx = 0;
  private histRT!: THREE.WebGLRenderTarget;
  private head = 0;
  private simSize = 1024;
  private trailCount = 12288;

  private stars!: THREE.Points;
  private points!: THREE.Points;
  private trails!: THREE.Mesh;
  private simMat!: THREE.RawShaderMaterial;
  private seedMat!: THREE.RawShaderMaterial;
  private histColMat!: THREE.RawShaderMaterial;
  private histFillMat!: THREE.RawShaderMaterial;
  private pointsMat!: THREE.RawShaderMaterial;
  private trailsMat!: THREE.RawShaderMaterial;

  private u = {
    uSystem: { value: 0 },
    uA: { value: 0 }, uB: { value: 0 }, uC: { value: 0 }, uD: { value: 0 }, uE: { value: 0 }, uF: { value: 0 },
    uScale: { value: 1 }, uCenter: { value: new THREE.Vector3() },
    uSpeedNorm: { value: 1 }, uPalette: { value: 0 }, uGlow: { value: 1.0 },
    uTime: { value: 0 }, uPixelRatio: { value: 1 },
  };

  private settings: Settings = { ...DEFAULT_SETTINGS };
  private sysIndex = 0;
  private cur = { params: [0, 0, 0, 0, 0, 0], scale: 1, center: new THREE.Vector3(), speedNorm: 1, dt: 0.006 };
  private tgt = { params: [0, 0, 0, 0, 0, 0], scale: 1, center: new THREE.Vector3(), speedNorm: 1, dt: 0.006 };
  private lastShape: SeedShape = 'sphere';
  private simTime = 0;

  private sp = new Float64Array(3);
  private sq = new Float64Array(3);
  private eps = 1e-7;
  // Накопительное среднее вместо EMA — λ₁ сразу показывает осмысленное значение.
  private lambdaAccum = 0;
  private lambdaT = 0;
  private lambda = 0;
  private lambdaSeries: number[] = [];
  private phaseRing = new Float32Array(600 * 3);
  private phaseIdx = 0;
  private phaseLen = 0;
  private k = [new Float64Array(3), new Float64Array(3), new Float64Array(3), new Float64Array(3)];
  private tmp = new Float64Array(3);

  private clock = new THREE.Clock();
  private observer: ResizeObserver;
  private canvas: HTMLCanvasElement;
  private onTelemetry: (t: Telemetry) => void;
  private lambdaCanvas: HTMLCanvasElement | null = null;
  private phaseCanvas: HTMLCanvasElement | null = null;
  private frames = 0;
  private acc = 0;
  private frameNo = 0;
  private disposed = false;
  private resolution = new THREE.Vector2(1, 1);

  constructor(canvas: HTMLCanvasElement, systemId: string, settings: Settings, onTelemetry: (t: Telemetry) => void) {
    this.canvas = canvas;
    this.onTelemetry = onTelemetry;
    this.settings = { ...settings };

    this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance',
    });
    if (!this.renderer.extensions.has('EXT_color_buffer_float')) {
      throw new Error('GPU не умеет рендерить в RGBA32F (EXT_color_buffer_float). Обнови драйвер видеокарты или браузер.');
    }
    this.renderer.autoClear = false;
    this.renderer.setClearColor(new THREE.Color(0x04060c), 1);
    this.renderer.toneMapping = THREE.NoToneMapping;

    this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 20000);
    this.camera.position.set(0, 9, 34);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.enableZoom = true;
    this.controls.zoomSpeed = 1.15;
    this.controls.rotateSpeed = 0.85;
    this.controls.panSpeed = 0.7;
    this.controls.minDistance = 2;
    this.controls.maxDistance = 400;
    this.controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };

    const quadGeo = new THREE.PlaneGeometry(2, 2);
    this.quadMesh = new THREE.Mesh(quadGeo);
    this.quadMesh.frustumCulled = false;
    this.quadScene.add(this.quadMesh);

    this.buildStars();
    this.buildMaterials();
    this.buildPost();
    this.setSystem(systemId, true);
    this.rebuildBuffers();
    this.applySettings(this.settings);
    this.resize();
    // Прогрев скаута — чтобы λ₁ сразу показывал реальное значение, а не ноль.
    this.warmupScout(SCOUT_WARMUP);

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas.parentElement ?? canvas);
    canvas.addEventListener('dblclick', this.onDblClick);

    this.renderer.setAnimationLoop(() => this.tick());
  }

  attachCanvases(lambda: HTMLCanvasElement | null, phase: HTMLCanvasElement | null) {
    this.lambdaCanvas = lambda;
    this.phaseCanvas = phase;
  }

  reframe() {
    this.camera.position.set(0, 9, 34);
    this.camera.fov = 55;
    this.camera.updateProjectionMatrix();
    this.controls.target.set(0, 0, 0);
    this.controls.update();
  }

  private onDblClick = () => { this.reframe(); };

  private buildStars() {
    const n = 1400;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, b = Math.random() * 2 - 1;
      const s = Math.sqrt(Math.max(0, 1 - b * b));
      const r = 140 + Math.random() * 160;
      arr[i * 3] = s * Math.cos(a) * r; arr[i * 3 + 1] = s * Math.sin(a) * r; arr[i * 3 + 2] = b * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const mat = new THREE.PointsMaterial({
      size: 1.3, sizeAttenuation: false, color: 0x8fa6c6, transparent: true, opacity: 0.42,
      blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false,
    });
    this.stars = new THREE.Points(geo, mat);
    this.stars.frustumCulled = false;
    this.stars.renderOrder = 0;
    this.scene.add(this.stars);
  }

  private buildMaterials() {
    this.simMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: SH.QUAD_VERT, fragmentShader: SH.SIM_FRAG,
      uniforms: {
        ...this.u, tPos: { value: null }, uDt: { value: 0.006 }, uSubsteps: { value: 2 },
        uSeedCenter: { value: new THREE.Vector3() }, uSeedRadius: { value: 1 },
      },
      depthTest: false, depthWrite: false,
    });
    this.seedMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: SH.QUAD_VERT, fragmentShader: SH.SEED_FRAG,
      uniforms: { tSeed: { value: null } }, depthTest: false, depthWrite: false,
    });
    this.histColMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: SH.QUAD_VERT, fragmentShader: SH.HIST_COLUMN_FRAG,
      uniforms: { ...this.u, tPos: { value: null }, uSimSize: { value: 1024 }, uTrailCount: { value: 12288 } },
      depthTest: false, depthWrite: false,
    });
    this.histFillMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: SH.QUAD_VERT, fragmentShader: SH.HIST_FILL_FRAG,
      uniforms: { tSeed: { value: null }, uSimSize: { value: 1024 }, uTrailCount: { value: 12288 } },
      depthTest: false, depthWrite: false,
    });
    this.pointsMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: SH.POINTS_VERT, fragmentShader: SH.POINTS_FRAG,
      uniforms: {
        ...this.u, tPos: { value: null }, uSize: { value: 1.4 }, uFocusDist: { value: 34 },
        uResolution: { value: this.resolution }, uCount: { value: 1048576 }, uEnergy: { value: CLOUD_ENERGY },
      },
      transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false,
    });
    this.trailsMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: SH.TRAILS_VERT, fragmentShader: SH.TRAILS_FRAG,
      uniforms: {
        ...this.u, tHist: { value: null }, uHead: { value: 0 }, uHistLen: { value: HIST_LEN },
        uTrailCount: { value: 12288 }, uResolution: { value: this.resolution }, uWidth: { value: 2.0 },
      },
      transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    });
  }

  private buildPost() {
    const target = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.accum = new AccumulationPass(2, 2);
    this.composer.addPass(this.accum);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.45, 1.0);
    this.composer.addPass(this.bloom);
    this.lens = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uRays: { value: 0.12 }, uStreak: { value: 0.12 } },
      vertexShader: SH.PASS_VERT, fragmentShader: SH.LENS_FRAG,
    });
    this.composer.addPass(this.lens);
    this.filmic = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null }, uExposure: { value: 1.0 }, uTime: { value: 0 },
        uAberration: { value: 0.001 }, uVignette: { value: 0.4 }, uGrain: { value: 0.04 },
        uHighlight: { value: 0.4 }, uResolution: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader: SH.PASS_VERT, fragmentShader: SH.FILMIC_FRAG,
    });
    this.composer.addPass(this.filmic);
  }

  private rebuildBuffers() {
    const q = QUALITY_PRESETS[this.settings.quality];
    this.simSize = q.sim;
    this.trailCount = Math.min(12288, Math.floor(this.simSize * this.simSize * 0.012));

    for (const rt of this.simRT) rt.dispose();
    this.histRT?.dispose();
    this.points?.geometry.dispose();
    this.trails?.geometry.dispose();
    if (this.points) this.scene.remove(this.points);
    if (this.trails) this.scene.remove(this.trails);

    const opt = {
      type: THREE.FloatType, format: THREE.RGBAFormat,
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
      depthBuffer: false, stencilBuffer: false, generateMipmaps: false,
    };
    this.simRT = [
      new THREE.WebGLRenderTarget(this.simSize, this.simSize, opt),
      new THREE.WebGLRenderTarget(this.simSize, this.simSize, opt),
    ];
    this.simIdx = 0;
    this.histRT = new THREE.WebGLRenderTarget(HIST_LEN, this.trailCount, opt);
    this.trailsMat.uniforms.tHist.value = this.histRT.texture;
    this.trailsMat.uniforms.uTrailCount.value = this.trailCount;
    this.histColMat.uniforms.uSimSize.value = this.simSize;
    this.histColMat.uniforms.uTrailCount.value = this.trailCount;
    this.histFillMat.uniforms.uSimSize.value = this.simSize;
    this.histFillMat.uniforms.uTrailCount.value = this.trailCount;

    const n = this.simSize * this.simSize;
    this.pointsMat.uniforms.uCount.value = n;
    const pArr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pArr[i * 3] = ((i % this.simSize) + 0.5) / this.simSize;
      pArr[i * 3 + 1] = (Math.floor(i / this.simSize) + 0.5) / this.simSize;
      pArr[i * 3 + 2] = Math.random();
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pArr, 3));
    pGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    this.points = new THREE.Points(pGeo, this.pointsMat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 1;
    this.scene.add(this.points);

    const vpt = HIST_LEN * 2;
    const info = new Float32Array(this.trailCount * vpt * 3);
    let ptr = 0;
    for (let t = 0; t < this.trailCount; t++)
      for (let k = 0; k < HIST_LEN; k++)
        for (let s = 0; s < 2; s++) { info[ptr++] = t; info[ptr++] = k; info[ptr++] = s === 0 ? -1 : 1; }
    const idx = new Uint32Array(this.trailCount * (HIST_LEN - 1) * 6);
    let ip = 0;
    for (let t = 0; t < this.trailCount; t++) {
      const base = t * vpt;
      for (let k = 0; k < HIST_LEN - 1; k++) {
        const a = base + k * 2, b = a + 1, c = a + 2, d = a + 3;
        idx[ip++] = a; idx[ip++] = b; idx[ip++] = c;
        idx[ip++] = b; idx[ip++] = d; idx[ip++] = c;
      }
    }
    const tGeo = new THREE.BufferGeometry();
    tGeo.setAttribute('position', new THREE.BufferAttribute(info, 3));
    tGeo.setIndex(new THREE.BufferAttribute(idx, 1));
    tGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    this.trails = new THREE.Mesh(tGeo, this.trailsMat);
    this.trails.frustumCulled = false;
    this.trails.renderOrder = 2;
    this.scene.add(this.trails);

    this.resetDistribution(this.lastShape);
    this.applyRenderMode();
  }

  private renderQuad(mat: THREE.Material, target: THREE.WebGLRenderTarget) {
    this.quadMesh.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.quadCam);
    this.renderer.setRenderTarget(null);
  }

  resetDistribution(shape: SeedShape) {
    this.lastShape = shape;
    const meta = SYSTEMS[this.sysIndex];
    const [cx, cy, cz] = meta.seedCenter;
    const R = meta.seedRadius;
    const n = this.simSize * this.simSize;
    const data = new Float32Array(n * 4);
    const gauss = () => {
      const u = Math.max(Math.random(), 1e-9), v = Math.random();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    };
    for (let i = 0; i < n; i++) {
      let x = 0, y = 0, z = 0;
      if (shape === 'sphere') {
        const a = Math.random() * Math.PI * 2, b = Math.random() * 2 - 1;
        const s = Math.sqrt(Math.max(0, 1 - b * b)), r = R * (0.8 + 0.25 * Math.random());
        x = s * Math.cos(a) * r; y = s * Math.sin(a) * r; z = b * r;
      } else if (shape === 'cube') {
        x = (Math.random() * 2 - 1) * R; y = (Math.random() * 2 - 1) * R; z = (Math.random() * 2 - 1) * R;
      } else {
        x = gauss() * R * 0.45; y = gauss() * R * 0.45; z = gauss() * R * 0.45;
      }
      data[i * 4] = cx + x; data[i * 4 + 1] = cy + y; data[i * 4 + 2] = cz + z;
      data[i * 4 + 3] = Math.random() * 10;
    }
    const seedTex = new THREE.DataTexture(data, this.simSize, this.simSize, THREE.RGBAFormat, THREE.FloatType);
    seedTex.minFilter = THREE.NearestFilter; seedTex.magFilter = THREE.NearestFilter;
    seedTex.needsUpdate = true;

    this.seedMat.uniforms.tSeed.value = seedTex;
    this.renderQuad(this.seedMat, this.simRT[0]);
    this.renderQuad(this.seedMat, this.simRT[1]);
    this.simIdx = 0;

    this.histRT.scissorTest = false;
    this.histRT.viewport.set(0, 0, HIST_LEN, this.trailCount);
    this.histFillMat.uniforms.tSeed.value = seedTex;
    this.renderQuad(this.histFillMat, this.histRT);
    seedTex.dispose();

    this.head = 0;
    this.trailsMat.uniforms.uHead.value = 0;
    this.simTime = 0;
    this.resetScout();
  }

  private resetScout() {
    const meta = SYSTEMS[this.sysIndex];
    const r = meta.seedRadius * 0.3;
    this.sp[0] = meta.seedCenter[0] + (Math.random() - 0.5) * r;
    this.sp[1] = meta.seedCenter[1] + (Math.random() - 0.5) * r;
    this.sp[2] = meta.seedCenter[2] + (Math.random() - 0.5) * r;
    this.eps = 1e-7 * Math.max(1, meta.seedRadius);
    this.sq[0] = this.sp[0] + this.eps; this.sq[1] = this.sp[1]; this.sq[2] = this.sp[2];
    this.lambdaAccum = 0; this.lambdaT = 0; this.lambda = 0;
    this.lambdaSeries = [];
    this.phaseIdx = 0; this.phaseLen = 0;
    // Прогрев — чтобы λ₁ сразу показывал осмысленное значение.
    this.warmupScout(SCOUT_WARMUP);
  }

  // Прогон скаута на N шагов без рендера — для быстрого выхода λ₁ на стационар.
  private warmupScout(n: number) {
    const h = this.cur.dt;
    for (let i = 0; i < n; i++) {
      this.rk4JS(this.sp, h);
      this.rk4JS(this.sq, h);
      const dx = this.sq[0] - this.sp[0], dy = this.sq[1] - this.sp[1], dz = this.sq[2] - this.sp[2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > 1e-300 && isFinite(d)) {
        const inst = Math.log(d / this.eps) / h;
        this.lambdaAccum += inst * h;
        this.lambdaT += h;
        const s = this.eps / d;
        this.sq[0] = this.sp[0] + dx * s;
        this.sq[1] = this.sp[1] + dy * s;
        this.sq[2] = this.sp[2] + dz * s;
      }
    }
    this.lambda = this.lambdaT > 0 ? this.lambdaAccum / this.lambdaT : 0;
  }

  setSystem(id: string, hard = false) {
    const i = SYSTEMS.findIndex(s => s.id === id);
    if (i < 0) return;
    this.sysIndex = i;
    this.u.uSystem.value = i;
    const meta = SYSTEMS[i];
    const defs = meta.params.map(p => p.def);
    for (let j = 0; j < 6; j++) this.tgt.params[j] = j < defs.length ? defs[j] : 0;
    this.tgt.scale = meta.scale;
    this.tgt.center.set(...meta.center);
    this.tgt.speedNorm = meta.speedNorm;
    this.tgt.dt = meta.dt;
    if (hard) {
      this.cur.params = [...this.tgt.params];
      this.cur.scale = meta.scale;
      this.cur.center.set(...meta.center);
      this.cur.speedNorm = meta.speedNorm;
      this.cur.dt = meta.dt;
    }
    this.simMat.uniforms.uSeedCenter.value.set(...meta.seedCenter);
    this.simMat.uniforms.uSeedRadius.value = meta.seedRadius;
    this.resetScout();
  }

  setParamTarget(slot: number, value: number) { this.tgt.params[slot] = value; }
  setParamsTarget(values: number[]) { values.forEach((v, i) => { this.tgt.params[i] = v; }); }

  updateSettings(patch: Partial<Settings>) {
    const prevQuality = this.settings.quality;
    const prevCinema = this.settings.cinema;
    this.settings = { ...this.settings, ...patch };
    if (patch.quality && patch.quality !== prevQuality) this.rebuildBuffers();
    if (patch.cinema !== undefined && patch.cinema !== prevCinema) this.resize();
    this.applySettings(this.settings);
  }

  private applySettings(s: Settings) {
    this.u.uPalette.value = s.palette;
    this.u.uGlow.value = s.glow;
    this.pointsMat.uniforms.uSize.value = s.pointSize;
    this.trailsMat.uniforms.uWidth.value = s.trailWidth;
    this.bloom.strength = s.bloomStrength;
    this.bloom.radius = s.bloomRadius;
    this.bloom.threshold = s.bloomThreshold;
    this.accum.damp = 0.35;
    this.lens.uniforms.uRays.value = s.godRays;
    this.lens.uniforms.uStreak.value = s.streak;
    this.filmic.uniforms.uExposure.value = s.exposure;
    this.filmic.uniforms.uHighlight.value = s.highlight;
    this.applyRenderMode();
  }

  private applyRenderMode() {
    const m = this.settings.renderMode;
    if (this.points) this.points.visible = m !== 'trails';
    if (this.trails) this.trails.visible = m !== 'cloud';
    this.pointsMat.uniforms.uEnergy.value = m === 'hybrid' ? CLOUD_ENERGY * 0.7 : CLOUD_ENERGY;
  }

  private effScale() { return this.cur.scale * this.settings.viewScale; }

  private rk4JS(p: Float64Array, h: number) {
    const P = this.cur.params, s = this.sysIndex, k = this.k, t = this.tmp;
    fieldOfJS(s, P, p[0], p[1], p[2], k[0]);
    t[0] = p[0] + 0.5 * h * k[0][0]; t[1] = p[1] + 0.5 * h * k[0][1]; t[2] = p[2] + 0.5 * h * k[0][2];
    fieldOfJS(s, P, t[0], t[1], t[2], k[1]);
    t[0] = p[0] + 0.5 * h * k[1][0]; t[1] = p[1] + 0.5 * h * k[1][1]; t[2] = p[2] + 0.5 * h * k[1][2];
    fieldOfJS(s, P, t[0], t[1], t[2], k[2]);
    t[0] = p[0] + h * k[2][0]; t[1] = p[1] + h * k[2][1]; t[2] = p[2] + h * k[2][2];
    fieldOfJS(s, P, t[0], t[1], t[2], k[3]);
    p[0] += (h / 6) * (k[0][0] + 2 * k[1][0] + 2 * k[2][0] + k[3][0]);
    p[1] += (h / 6) * (k[0][1] + 2 * k[1][1] + 2 * k[2][1] + k[3][1]);
    p[2] += (h / 6) * (k[0][2] + 2 * k[1][2] + 2 * k[2][2] + k[3][2]);
  }

  private stepScout(h: number, sub: number) {
    for (let i = 0; i < sub; i++) { this.rk4JS(this.sp, h); this.rk4JS(this.sq, h); }
    const dx = this.sq[0] - this.sp[0], dy = this.sq[1] - this.sp[1], dz = this.sq[2] - this.sp[2];
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d > 1e-300 && isFinite(d)) {
      const inst = Math.log(d / this.eps) / (h * sub);
      // Накопительное среднее вместо EMA — λ₁ не «разгоняется» от нуля.
      this.lambdaAccum += inst * h * sub;
      this.lambdaT += h * sub;
      this.lambda = this.lambdaAccum / this.lambdaT;
      const s = this.eps / d;
      this.sq[0] = this.sp[0] + dx * s; this.sq[1] = this.sp[1] + dy * s; this.sq[2] = this.sp[2] + dz * s;
    }
    const sc = this.effScale();
    const i3 = this.phaseIdx * 3;
    this.phaseRing[i3] = (this.sp[0] - this.cur.center.x) * sc;
    this.phaseRing[i3 + 1] = (this.sp[1] - this.cur.center.y) * sc;
    this.phaseRing[i3 + 2] = (this.sp[2] - this.cur.center.z) * sc;
    this.phaseIdx = (this.phaseIdx + 1) % 600;
    this.phaseLen = Math.min(this.phaseLen + 1, 600);
  }

  private tick() {
    if (this.disposed) return;
    const dtFrame = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.elapsedTime;
    this.frameNo++;

    const meta = SYSTEMS[this.sysIndex];
    this.tgt.scale = meta.scale;
    this.tgt.center.set(...meta.center);
    this.tgt.speedNorm = meta.speedNorm;
    this.tgt.dt = meta.dt;

    const k = Math.min(1, dtFrame * 3);
    for (let i = 0; i < 6; i++) this.cur.params[i] += (this.tgt.params[i] - this.cur.params[i]) * k;
    this.cur.scale += (this.tgt.scale - this.cur.scale) * k;
    this.cur.center.lerp(this.tgt.center, k);
    this.cur.speedNorm += (this.tgt.speedNorm - this.cur.speedNorm) * k;
    this.cur.dt += (this.tgt.dt - this.cur.dt) * k;

    this.u.uA.value = this.cur.params[0]; this.u.uB.value = this.cur.params[1]; this.u.uC.value = this.cur.params[2];
    this.u.uD.value = this.cur.params[3]; this.u.uE.value = this.cur.params[4]; this.u.uF.value = this.cur.params[5];
    this.u.uScale.value = this.effScale();
    this.u.uCenter.value.copy(this.cur.center);
    this.u.uSpeedNorm.value = this.cur.speedNorm;
    this.u.uTime.value = t;

    if (!this.settings.paused) {
      const h = this.cur.dt * this.settings.timeScale;
      const sub = this.settings.substeps;
      this.simMat.uniforms.uDt.value = h;
      this.simMat.uniforms.uSubsteps.value = sub;
      const read = this.simRT[this.simIdx], write = this.simRT[1 - this.simIdx];
      this.simMat.uniforms.tPos.value = read.texture;
      this.renderQuad(this.simMat, write);
      this.simIdx = 1 - this.simIdx;

      this.histColMat.uniforms.tPos.value = this.simRT[this.simIdx].texture;
      this.histRT.viewport.set(this.head, 0, 1, this.trailCount);
      this.histRT.scissor.set(this.head, 0, 1, this.trailCount);
      this.histRT.scissorTest = true;
      this.renderQuad(this.histColMat, this.histRT);
      this.histRT.scissorTest = false;
      this.histRT.viewport.set(0, 0, HIST_LEN, this.trailCount);
      this.trailsMat.uniforms.uHead.value = this.head;
      this.head = (this.head + 1) % HIST_LEN;

      this.stepScout(h, sub);
      this.simTime += h * sub;
    }
    this.pointsMat.uniforms.tPos.value = this.simRT[this.simIdx].texture;

    this.controls.update();
    this.pointsMat.uniforms.uFocusDist.value = this.camera.position.distanceTo(this.controls.target);
    this.filmic.uniforms.uTime.value = t;
    this.composer.render();

    this.frames++; this.acc += dtFrame;
    if (this.acc >= 0.25) {
      const fps = this.frames / this.acc;
      this.lambdaSeries.push(this.lambda);
      if (this.lambdaSeries.length > 160) this.lambdaSeries.shift();
      this.onTelemetry({ fps, lambda: this.lambda, simTime: this.simTime });
      this.frames = 0; this.acc = 0;
    }
    if (this.frameNo % 6 === 0) { this.drawLambda(); this.drawPhase(); }
  }

  private drawLambda() {
    const cv = this.lambdaCanvas; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const w = cv.width, h = cv.height;
    ctx.clearRect(0, 0, w, h);
    const s = this.lambdaSeries;
    let m = 0.05;
    for (const v of s) m = Math.max(m, Math.abs(v));
    m *= 1.15;
    const y = (v: number) => h / 2 - (v / m) * (h / 2 - 4);
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath(); ctx.moveTo(0, y(0)); ctx.lineTo(w, y(0)); ctx.stroke();
    if (s.length > 1) {
      ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 1.5;
      ctx.beginPath();
      s.forEach((v, i) => { const x = (i / 159) * w; i === 0 ? ctx.moveTo(x, y(v)) : ctx.lineTo(x, y(v)); });
      ctx.stroke();
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath(); ctx.arc(((s.length - 1) / 159) * w, y(s[s.length - 1]), 2.5, 0, 7); ctx.fill();
    }
  }

  private drawPhase() {
    const cv = this.phaseCanvas; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const w = cv.width, h = cv.height;
    ctx.clearRect(0, 0, w, h);
    const proj = this.settings.phaseProj;
    const ax = proj === 'yz' ? 1 : 0;
    const ay = proj === 'xy' ? 1 : 2;
    const map = (v: number) => Math.min(1, Math.max(0, v / 24 + 0.5));
    const n = this.phaseLen;
    if (n > 1) {
      ctx.strokeStyle = 'rgba(34,211,238,0.75)'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const idx = ((this.phaseIdx - n + i + 600) % 600) * 3;
        const x = map(this.phaseRing[idx + ax]) * w;
        const yy = h - map(this.phaseRing[idx + ay]) * h;
        i === 0 ? ctx.moveTo(x, yy) : ctx.lineTo(x, yy);
      }
      ctx.stroke();
      const last = ((this.phaseIdx - 1 + 600) % 600) * 3;
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(map(this.phaseRing[last + ax]) * w, h - map(this.phaseRing[last + ay]) * h, 2.5, 0, 7);
      ctx.fill();
    }
  }

  private resize() {
    const host = this.canvas.parentElement;
    const w = Math.max(1, host ? host.clientWidth : window.innerWidth);
    const h = Math.max(1, host ? host.clientHeight : window.innerHeight);
    const dpr = window.devicePixelRatio || 1;
    const pr = this.settings.cinema ? Math.min(Math.max(dpr, 1) * 1.5, 2.5) : Math.min(dpr, 1.5);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.resolution.set(w * pr, h * pr);
    this.u.uPixelRatio.value = pr;
    this.filmic.uniforms.uResolution.value.set(w * pr, h * pr);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  dispose() {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.observer.disconnect();
    this.canvas.removeEventListener('dblclick', this.onDblClick);
    this.controls.dispose();
    for (const rt of this.simRT) rt.dispose();
    this.histRT.dispose();
    this.stars.geometry.dispose();
    (this.stars.material as THREE.Material).dispose();
    this.points.geometry.dispose();
    this.trails.geometry.dispose();
    this.quadMesh.geometry.dispose();
    [this.simMat, this.seedMat, this.histColMat, this.histFillMat, this.pointsMat, this.trailsMat].forEach(m => m.dispose());
    this.accum.dispose();
    this.bloom.dispose();
    this.lens.dispose();
    this.filmic.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}