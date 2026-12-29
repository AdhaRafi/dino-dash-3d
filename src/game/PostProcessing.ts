import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';

const VolumetricLightShader = {
  name: 'VolumetricLightShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    tShadowMap: { value: null as THREE.Texture | null },
    uShadowMatrix: { value: new THREE.Matrix4() },
    uInvProjection: { value: new THREE.Matrix4() },
    uCameraWorld: { value: new THREE.Matrix4() },
    uCameraPos: { value: new THREE.Vector3() },
    uSunDir: { value: new THREE.Vector3(8, 17, -12).normalize() },
    uSunColor: { value: new THREE.Color(0xffe0a0) },
    uScatterIntensity: { value: 0.16 },
    uHasShadowMap: { value: 0.0 },
    uTime: { value: 0.0 },
    uResolution: { value: new THREE.Vector2(1280, 720) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    #include <packing>

    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform sampler2D tShadowMap;
    uniform mat4 uShadowMatrix;
    uniform mat4 uInvProjection;
    uniform mat4 uCameraWorld;
    uniform vec3 uCameraPos;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform float uScatterIntensity;
    uniform float uHasShadowMap;
    uniform float uTime;
    uniform vec2 uResolution;

    varying vec2 vUv;

    float ign(vec2 p) {
      return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
    }

    float henyeyGreenstein(float cosTheta, float g) {
      float g2 = g * g;
      return (1.0 - g2) / (4.0 * 3.14159265 * pow(max(0.05, 1.0 + g2 - 2.0 * g * cosTheta), 1.5));
    }

    void main() {
      vec4 baseColor = texture2D(tDiffuse, vUv);
      if (uScatterIntensity <= 0.001 || uHasShadowMap < 0.5) {
        gl_FragColor = baseColor;
        return;
      }

      float depth = texture2D(tDepth, vUv).x;
      vec4 clipPos = vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
      vec4 viewPos = uInvProjection * clipPos;
      viewPos /= max(viewPos.w, 0.0001);
      vec3 worldPos = (uCameraWorld * vec4(viewPos.xyz, 1.0)).xyz;

      vec3 rayVec = worldPos - uCameraPos;
      float totalDist = length(rayVec);
      vec3 rayDir = rayVec / max(totalDist, 0.0001);
      float marchDist = min(totalDist, 38.0);

      const int STEPS = 14;
      float stepSize = marchDist / float(STEPS);
      float jitter = ign(vUv * uResolution + fract(uTime * 17.0) * 32.0);

      vec3 sunN = normalize(uSunDir);
      vec3 sunRight = normalize(cross(sunN, vec3(0.0, 0.0, 1.0)));

      float accum = 0.0;
      for (int i = 0; i < STEPS; i++) {
        float t = (float(i) + jitter) * stepSize;
        vec3 samplePos = uCameraPos + rayDir * t;

        // Height attenuation keeps volumetric light dense close to the ground & shadows
        float heightWeight = exp(-max(samplePos.y, 0.0) * 0.18);

        // Natural diagonal sunbeam shaft bands projected perpendicular to sun direction
        float beamCoord = dot(samplePos, sunRight) * 0.42 + samplePos.z * 0.22;
        float shaftBands = 0.18 + 0.82 * pow(0.5 + 0.5 * sin(beamCoord * 1.55 + uTime * 0.14), 2.4);

        vec4 shadowCoord = uShadowMatrix * vec4(samplePos, 1.0);
        shadowCoord.xyz /= max(shadowCoord.w, 0.0001);

        float lit = 0.55;
        if (
          shadowCoord.x >= 0.0 && shadowCoord.x <= 1.0 &&
          shadowCoord.y >= 0.0 && shadowCoord.y <= 1.0 &&
          shadowCoord.z >= 0.0 && shadowCoord.z <= 1.0
        ) {
          float shadowDepth = unpackRGBAToDepth(texture2D(tShadowMap, shadowCoord.xy));
          lit = (shadowCoord.z - 0.0025 <= shadowDepth) ? 1.0 : 0.02;
        }

        accum += lit * heightWeight * shaftBands;
      }

      accum /= float(STEPS);

      float cosTheta = dot(rayDir, sunN);
      float phase = 0.40 + 1.15 * henyeyGreenstein(cosTheta, 0.55);
      float distFactor = smoothstep(2.0, 26.0, marchDist);

      vec3 volumetric = uSunColor * accum * phase * distFactor * uScatterIntensity;
      gl_FragColor = vec4(baseColor.rgb + volumetric, baseColor.a);
    }
  `,
};

const ColorGradingShader = {
  name: 'ColorGradingShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uContrast: { value: 1.12 },
    uVibrance: { value: 0.22 },
    uWarmth: { value: 0.06 },
    uShadowTint: { value: new THREE.Color(0x141d29) },
    uHighlightTint: { value: new THREE.Color(0xffdfb0) },
    uVignette: { value: 0.24 },
    uTime: { value: 0.0 },
    uGrain: { value: 0.016 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uContrast;
    uniform float uVibrance;
    uniform float uWarmth;
    uniform vec3 uShadowTint;
    uniform vec3 uHighlightTint;
    uniform float uVignette;
    uniform float uTime;
    uniform float uGrain;

    varying vec2 vUv;

    float filmHash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = max(tex.rgb, vec3(0.0));

      // 1. Color temperature shift (cinematic amber highlights vs cool slate shadows)
      col.r *= (1.0 + uWarmth * 0.42);
      col.b *= (1.0 - uWarmth * 0.38);

      // 2. Lift / Gain film split-toning
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float shadowMask = pow(1.0 - clamp(luma, 0.0, 1.0), 2.1);
      float highlightMask = pow(clamp(luma, 0.0, 1.0), 1.65);
      col = mix(col, col + uShadowTint * 0.16, shadowMask);
      col = mix(col, col * uHighlightTint, highlightMask * 0.36);

      // 3. Smart Vibrance
      float maxC = max(col.r, max(col.g, col.b));
      float minC = min(col.r, min(col.g, col.b));
      float sat = maxC - minC;
      float avg = (col.r + col.g + col.b) / 3.0;
      float vibAmt = (1.0 - clamp(sat, 0.0, 1.0)) * uVibrance;
      col = mix(vec3(avg), col, 1.0 + vibAmt);

      // 4. Filmic S-curve contrast
      vec3 graded = (col - 0.18) * uContrast + 0.18;
      col = max(mix(col, graded, 0.78), vec3(0.0));

      // 5. Subtle organic film grain (removes sterile plastic CG look)
      float grain = (filmHash(vUv * 1200.0 + fract(uTime * 13.7)) - 0.5) * uGrain;
      col = max(col + vec3(grain), vec3(0.0));

      // 6. Smooth cinema lens vignette
      vec2 centered = vUv - 0.5;
      float vig = 1.0 - dot(centered, centered) * uVignette * 1.45;
      col *= clamp(vig, 0.45, 1.0);

      gl_FragColor = vec4(col, tex.a);
    }
  `,
};

class DepthAwareShaderPass extends ShaderPass {
  public sunLightRef: THREE.DirectionalLight | null = null;

  public override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
    deltaTime?: number,
    maskActive?: boolean
  ) {
    if (this.uniforms['tDepth']) {
      this.uniforms['tDepth'].value = readBuffer.depthTexture;
    }
    if (this.sunLightRef && this.sunLightRef.shadow.map) {
      this.uniforms['tShadowMap'].value = this.sunLightRef.shadow.map.texture;
      this.uniforms['uShadowMatrix'].value.copy(this.sunLightRef.shadow.matrix);
      this.uniforms['uHasShadowMap'].value = 1.0;
    } else {
      this.uniforms['uHasShadowMap'].value = 0.0;
    }
    super.render(renderer, writeBuffer, readBuffer, deltaTime!, maskActive!);
  }
}

export class PostProcessingPipeline {
  private composer: EffectComposer;
  private renderPass: RenderPass;
  private volumetricPass: DepthAwareShaderPass;
  private bloomPass: UnrealBloomPass;
  private colorGradingPass: ShaderPass;
  private outputPass: OutputPass;
  private fxaaPass: ShaderPass;
  private depthTex1: THREE.DepthTexture;
  private depthTex2: THREE.DepthTexture;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, width: number, height: number) {
    const pixelRatio = renderer.getPixelRatio();
    const rtW = Math.max(1, Math.floor(width * pixelRatio));
    const rtH = Math.max(1, Math.floor(height * pixelRatio));

    this.depthTex1 = new THREE.DepthTexture(rtW, rtH, THREE.UnsignedIntType);
    this.depthTex2 = new THREE.DepthTexture(rtW, rtH, THREE.UnsignedIntType);

    const rt = new THREE.WebGLRenderTarget(rtW, rtH, {
      type: THREE.HalfFloatType,
      depthTexture: this.depthTex1,
    });

    this.composer = new EffectComposer(renderer, rt);
    this.composer.renderTarget2.depthTexture = this.depthTex2;

    // 1. Base HDR scene render + depth buffer
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    // 2. Shadow-aware Volumetric Light God-Ray Raymarcher
    this.volumetricPass = new DepthAwareShaderPass(VolumetricLightShader);
    this.volumetricPass.uniforms['uResolution'].value.set(rtW, rtH);
    this.composer.addPass(this.volumetricPass);

    // 3. Emissive HDR Bloom (soft cinematic halation around lamps, sun haze, & wet road highlights)
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.48, 0.58, 1.02);
    this.composer.addPass(this.bloomPass);

    // 4. Cinematic Color Grading
    this.colorGradingPass = new ShaderPass(ColorGradingShader);
    this.composer.addPass(this.colorGradingPass);

    // 5. ACES Filmic Tone Mapping + sRGB Output
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    // 6. FXAA Anti-Aliasing
    this.fxaaPass = new ShaderPass(FXAAShader);
    this.fxaaPass.uniforms['resolution'].value.set(1 / rtW, 1 / rtH);
    this.composer.addPass(this.fxaaPass);
  }

  public updateAtmosphere(params: {
    sunLight: THREE.DirectionalLight;
    camera: THREE.PerspectiveCamera;
    sunDir: THREE.Vector3;
    sunColorHex: number;
    scatterIntensity: number;
    bloomStrength: number;
    warmth: number;
    shadowTintHex: number;
    highlightTintHex: number;
    time: number;
  }) {
    const vu = this.volumetricPass.uniforms;
    this.volumetricPass.sunLightRef = params.sunLight;
    vu['uSunDir'].value.copy(params.sunDir).normalize();
    vu['uSunColor'].value.setHex(params.sunColorHex);
    vu['uScatterIntensity'].value = params.scatterIntensity;
    vu['uCameraPos'].value.copy(params.camera.position);
    vu['uCameraWorld'].value.copy(params.camera.matrixWorld);
    vu['uInvProjection'].value.copy(params.camera.projectionMatrixInverse);
    vu['uTime'].value = params.time;

    this.bloomPass.strength = params.bloomStrength;

    const cu = this.colorGradingPass.uniforms;
    cu['uWarmth'].value = params.warmth;
    cu['uShadowTint'].value.setHex(params.shadowTintHex);
    cu['uHighlightTint'].value.setHex(params.highlightTintHex);
    cu['uTime'].value = params.time;
  }

  public render(delta?: number) {
    this.composer.render(delta);
  }

  public setSize(renderer: THREE.WebGLRenderer, width: number, height: number) {
    if (width <= 0 || height <= 0) return;
    const pixelRatio = renderer.getPixelRatio();
    const rtW = Math.max(1, Math.floor(width * pixelRatio));
    const rtH = Math.max(1, Math.floor(height * pixelRatio));

    this.depthTex1.image.width = rtW;
    this.depthTex1.image.height = rtH;
    this.depthTex1.dispose();

    this.depthTex2.image.width = rtW;
    this.depthTex2.image.height = rtH;
    this.depthTex2.dispose();

    this.composer.setSize(width, height);
    this.bloomPass.setSize(width, height);
    this.volumetricPass.uniforms['uResolution'].value.set(rtW, rtH);
    this.fxaaPass.uniforms['resolution'].value.set(1 / rtW, 1 / rtH);
  }

  public dispose() {
    this.depthTex1.dispose();
    this.depthTex2.dispose();
    this.volumetricPass.dispose();
    this.bloomPass.dispose();
    this.colorGradingPass.dispose();
    this.outputPass.dispose();
    this.fxaaPass.dispose();
    this.composer.dispose();
  }
}
