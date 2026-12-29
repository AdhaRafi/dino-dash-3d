import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { AssetLoader } from './AssetLoader';
import { PBRTextures } from './PBRTextures';
import { InstancedScenery } from './InstancedScenery';
import { VolumetricSunbeams } from './VolumetricSunbeams';

export interface AtmosphereState {
  sunDir: THREE.Vector3;
  sunColorHex: number;
  scatterIntensity: number;
  bloomStrength: number;
  warmth: number;
  shadowTintHex: number;
  highlightTintHex: number;
  time: number;
}

export class Environment {
  private scene: THREE.Scene;

  // Static vast desert earth foundation floor
  private baseGroundMesh!: THREE.Mesh;

  // Wet Asphalt Planar Mirror Road + Shadow Catcher
  private mirrorRoad!: Reflector;
  private mirrorUniforms!: Record<string, THREE.IUniform>;
  private shadowPlane!: THREE.Mesh;
  private roadScrollX: number = 0;

  // Procedural Instancing (3,200 realistic desert/roadside props)
  public instancedScenery!: InstancedScenery;

  // Volumetric Sunbeams & Ground Light Pools
  private volumetricSunbeams!: VolumetricSunbeams;

  // Streetlamps & Volumetric Lamp Cones on Utility Poles
  private poleLampMat!: THREE.MeshStandardMaterial;
  private lampConeUniforms!: {
    uColor: { value: THREE.Color };
    uIntensity: { value: number };
  };

  // Drifting atmospheric mist & dust motes
  private mistPoints!: THREE.Points;
  private mistBasePositions!: Float32Array;

  // Dynamic moving parallax layers
  private nearDuneChunks: THREE.Group[] = [];
  private midDuneChunks: THREE.Group[] = [];
  private farMountainChunks: THREE.Group[] = [];
  private utilityPoleChunks: THREE.Group[] = [];
  private clouds: THREE.Group[] = [];
  private distantBirds!: THREE.Group;
  private tumbleweeds: { mesh: THREE.Mesh; speed: number; rotSpeed: number }[] = [];
  private starsGroup!: THREE.Points;
  private celestialBody!: THREE.Mesh;
  private celestialGlow!: THREE.Mesh;
  public dinoShadow!: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;

  // Sky Backdrop
  private skyBackdrop!: THREE.Mesh;
  private skyCanvas!: HTMLCanvasElement;
  private skyContext!: CanvasRenderingContext2D;
  private skyTexture!: THREE.CanvasTexture;
  private desertSkyImage: HTMLImageElement | null = null;
  private isSkyImageLoaded: boolean = false;

  // Lights
  private hemiLight!: THREE.HemisphereLight;
  public sunLight!: THREE.DirectionalLight;
  private skyFillLight!: THREE.DirectionalLight;

  private readonly chunkSize: number = 40.0;
  private readonly numChunks: number = 5;

  // Day / Night Cycle (100s)
  private dayTime: number = 0;
  private totalTime: number = 0;
  private readonly cycleDuration: number = 100.0;
  public currentPhaseName: string = 'Siang';

  // PBR Materials
  private sandMat: THREE.MeshStandardMaterial;
  private trackMarkMat: THREE.MeshStandardMaterial;
  private nearDuneMat: THREE.MeshStandardMaterial;
  private midDuneMat1: THREE.MeshStandardMaterial;
  private midDuneMat2: THREE.MeshStandardMaterial;
  private farMountainMat: THREE.MeshStandardMaterial;
  private poleWoodMat: THREE.MeshStandardMaterial;
  private distantCactusMat: THREE.MeshStandardMaterial;
  private cloudMat: THREE.MeshStandardMaterial;
  private celestialMat: THREE.MeshBasicMaterial;
  private glowMat: THREE.MeshBasicMaterial;

  private readonly sunDirection = new THREE.Vector3(8, 17, -12).normalize();
  private atmosphere: AtmosphereState = {
    sunDir: new THREE.Vector3(8, 17, -12).normalize(),
    sunColorHex: 0xffe0b0,
    scatterIntensity: 0.22,
    bloomStrength: 0.48,
    warmth: 0.06,
    shadowTintHex: 0x141d29,
    highlightTintHex: 0xffdfb0,
    time: 0,
  };

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    const pbr = PBRTextures.getInstance();

    // Weathered PBR Canyon & Desert Materials (filmic earthy tones)
    this.sandMat = new THREE.MeshStandardMaterial({
      color: 0xc2a376,
      map: pbr.sandPbr.map,
      normalMap: pbr.sandPbr.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: pbr.sandPbr.roughnessMap,
      roughness: 0.90,
      metalness: 0.03,
    });
    this.trackMarkMat = new THREE.MeshStandardMaterial({
      color: 0x8f7450,
      normalMap: pbr.rockNormalMap,
      roughness: 0.85,
      metalness: 0.04,
    });
    this.nearDuneMat = new THREE.MeshStandardMaterial({
      color: 0xb08a58,
      map: pbr.rockMap,
      normalMap: pbr.rockNormalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.88,
      metalness: 0.03,
    });
    this.midDuneMat1 = new THREE.MeshStandardMaterial({
      color: 0x995d3c,
      normalMap: pbr.rockNormalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.90,
      metalness: 0.03,
    });
    this.midDuneMat2 = new THREE.MeshStandardMaterial({
      color: 0x82472f,
      normalMap: pbr.rockNormalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.92,
      metalness: 0.03,
    });
    this.farMountainMat = new THREE.MeshStandardMaterial({
      color: 0x5c4c5c,
      normalMap: pbr.rockNormalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.94,
      metalness: 0.02,
    });
    this.poleWoodMat = new THREE.MeshStandardMaterial({
      color: 0x8c735b,
      map: pbr.woodPbr.map,
      normalMap: pbr.woodPbr.normalMap,
      roughnessMap: pbr.woodPbr.roughnessMap,
      roughness: 0.82,
      metalness: 0.05,
    });
    this.distantCactusMat = new THREE.MeshStandardMaterial({
      color: 0x456335,
      map: pbr.cactusMap,
      normalMap: pbr.cactusNormalMap,
      roughness: 0.74,
      metalness: 0.03,
    });
    this.cloudMat = new THREE.MeshStandardMaterial({
      color: 0xd9d4cc,
      roughness: 0.96,
      metalness: 0.0,
    });
    this.celestialMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.45, 1.32, 1.05),
      toneMapped: false,
    });
    this.glowMat = new THREE.MeshBasicMaterial({
      color: 0xffd796,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.setupLighting();
    this.createSkyBackdrop();
    this.createCelestialAndStars();
    this.createDistantBirds();
    this.createBaseVastFloor();
    this.createWetAsphaltMirrorRoad();
    this.instancedScenery = new InstancedScenery(this.scene);
    this.volumetricSunbeams = new VolumetricSunbeams(this.scene);
    this.createUtilityPoles();
    this.createNearDunes();
    this.createMidDesertDunes();
    this.createFarMountains();
    this.createClouds();
    this.createTumbleweeds();
    this.createAtmosphericMist();
    this.createDinoShadow();

    this.updateDayNightCycle(0);
  }

  private setupLighting() {
    this.hemiLight = new THREE.HemisphereLight(0xcdd6de, 0x735c42, 0.72);
    this.hemiLight.position.set(0, 25, 0);
    this.scene.add(this.hemiLight);

    // Warm angled golden key sunlight casting crisp shadows across the wet road
    this.sunLight = new THREE.DirectionalLight(0xffe1b0, 1.38);
    this.sunLight.position.set(14, 17, -12);
    this.sunLight.target.position.set(6, 0, 0);
    this.scene.add(this.sunLight.target);

    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 1.0;
    this.sunLight.shadow.camera.far = 55;
    this.sunLight.shadow.camera.left = -24;
    this.sunLight.shadow.camera.right = 24;
    this.sunLight.shadow.camera.top = 18;
    this.sunLight.shadow.camera.bottom = -14;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);

    // Cool sky ambient fill so dark wet surfaces & Dino keep crisp detail
    this.skyFillLight = new THREE.DirectionalLight(0x88a8cc, 0.44);
    this.skyFillLight.position.set(-10, 12, 14);
    this.scene.add(this.skyFillLight);
  }

  private createSkyBackdrop() {
    this.skyCanvas = document.createElement('canvas');
    this.skyCanvas.width = 512;
    this.skyCanvas.height = 512;
    this.skyContext = this.skyCanvas.getContext('2d')!;

    this.skyTexture = new THREE.CanvasTexture(this.skyCanvas);
    this.skyTexture.generateMipmaps = false;
    this.skyTexture.minFilter = THREE.LinearFilter;
    this.skyTexture.colorSpace = THREE.SRGBColorSpace;

    this.desertSkyImage = new Image();
    this.desertSkyImage.src = '/textures/sky159.jpg';
    this.desertSkyImage.onload = () => {
      this.isSkyImageLoaded = true;
      this.updateDayNightCycle(0);
    };

    const backdropGeo = new THREE.PlaneGeometry(260, 90);
    const backdropMat = new THREE.MeshBasicMaterial({
      map: this.skyTexture,
      depthWrite: false,
    });
    this.skyBackdrop = new THREE.Mesh(backdropGeo, backdropMat);
    this.skyBackdrop.position.set(10, 24, -75);
    this.scene.add(this.skyBackdrop);
  }

  private renderSkyGradient(topColor: string, horizonColor: string, isDay: boolean) {
    if (!this.skyContext) return;
    const ctx = this.skyContext;
    const w = 512;
    const h = 512;

    ctx.clearRect(0, 0, w, h);

    if (this.isSkyImageLoaded && this.desertSkyImage) {
      ctx.drawImage(this.desertSkyImage, 0, 0, w, h);

      ctx.save();
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, topColor);
      grad.addColorStop(0.70, horizonColor);
      grad.addColorStop(1, horizonColor);

      ctx.globalCompositeOperation = isDay ? 'multiply' : 'multiply';
      ctx.globalAlpha = isDay ? 0.58 : 0.88;
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, topColor);
      grad.addColorStop(0.72, horizonColor);
      grad.addColorStop(1, horizonColor);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    this.skyTexture.needsUpdate = true;
  }

  private createCelestialAndStars() {
    const celestialGroup = new THREE.Group();
    celestialGroup.position.set(18, 17, -48);

    const sunGeo = new THREE.CircleGeometry(2.6, 28);
    this.celestialBody = new THREE.Mesh(sunGeo, this.celestialMat);
    celestialGroup.add(this.celestialBody);

    const glowGeo = new THREE.CircleGeometry(6.8, 28);
    this.celestialGlow = new THREE.Mesh(glowGeo, this.glowMat);
    this.celestialGlow.position.z = -0.05;
    celestialGroup.add(this.celestialGlow);

    this.scene.add(celestialGroup);

    const starCount = 220;
    const starGeo = new THREE.BufferGeometry();
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPos[i * 3] = (Math.random() - 0.5) * 120;
      starPos[i * 3 + 1] = 6 + Math.random() * 35;
      starPos[i * 3 + 2] = -40 - Math.random() * 15;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.24,
      transparent: true,
      opacity: 0,
    });
    this.starsGroup = new THREE.Points(starGeo, starMat);
    this.scene.add(this.starsGroup);
  }

  private createDistantBirds() {
    this.distantBirds = new THREE.Group();
    this.distantBirds.position.set(15, 14, -30);

    const birdMat = new THREE.MeshBasicMaterial({ color: 0x3a2a1a });
    const offsets = [
      [0, 0],
      [-0.8, -0.4],
      [-1.6, -0.8],
      [0.8, -0.4],
      [1.6, -0.8],
    ];
    for (const [ox, oy] of offsets) {
      const bird = new THREE.Group();
      bird.position.set(ox * 1.2, oy * 0.8, (Math.random() - 0.5) * 2);

      const wingGeo = new THREE.BoxGeometry(0.4, 0.04, 0.12);
      const leftW = new THREE.Mesh(wingGeo, birdMat);
      leftW.position.set(-0.18, 0, 0);
      leftW.rotation.z = 0.25;
      const rightW = new THREE.Mesh(wingGeo, birdMat);
      rightW.position.set(0.18, 0, 0);
      rightW.rotation.z = -0.25;

      bird.add(leftW);
      bird.add(rightW);
      bird.scale.setScalar(0.7);
      this.distantBirds.add(bird);
    }
    this.scene.add(this.distantBirds);
  }

  private createDinoShadow() {
    const shadowGeo = new THREE.CircleGeometry(0.85, 24);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    this.dinoShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.dinoShadow.rotation.x = -Math.PI / 2;
    this.dinoShadow.position.set(0, 0.018, 0);
    this.scene.add(this.dinoShadow);
  }

  private createBaseVastFloor() {
    const width = 400.0;
    const depth = 160.0;
    const thickness = 15.0;

    const baseGeo = new THREE.BoxGeometry(width, thickness, depth);
    this.baseGroundMesh = new THREE.Mesh(baseGeo, this.sandMat);
    this.baseGroundMesh.position.set(50.0, -thickness / 2, -45.0);
    this.baseGroundMesh.receiveShadow = true;
    this.scene.add(this.baseGroundMesh);
  }

  /**
   * Realistic Rain-Slicked Wet Asphalt Highway with:
   * - Cracked asphalt PBR albedo & normal perturbation
   * - Puddle-masked Planar Reflections (mirror puddles + Fresnel sheen)
   * - Weathered faded road markings & warm streetlamp light reflections on wet tarmac
   * - Exponential misty horizon fade matching THREE.FogExp2
   */
  private createWetAsphaltMirrorRoad() {
    const pbr = PBRTextures.getInstance();

    const wetRoadShader = {
      name: 'WetAsphaltMirrorShader',
      uniforms: {
        color: { value: null },
        tDiffuse: { value: null },
        textureMatrix: { value: null },
        tPbrAlbedo: { value: pbr.roadPbr.map },
        tPbrNormal: { value: pbr.roadPbr.normalMap },
        tPbrRoughness: { value: pbr.roadPbr.roughnessMap },
        uScrollX: { value: 0.0 },
        uTime: { value: 0.0 },
        uSunDir: { value: this.sunDirection.clone() },
        uSunColor: { value: new THREE.Color(0xffe1b0) },
        uLampColor: { value: new THREE.Color(0xff9c38) },
        uLampIntensity: { value: 1.4 },
        uFogColor: { value: new THREE.Color(0xb8a586) },
        uFogDensity: { value: 0.019 },
      },
      vertexShader: /* glsl */ `
        uniform mat4 textureMatrix;
        varying vec4 vUv;
        varying vec3 vWorldPos;
        varying float vFogDepth;

        void main() {
          vUv = textureMatrix * vec4(position, 1.0);
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldPos = worldPos.xyz;
          vec4 mvPos = viewMatrix * worldPos;
          vFogDepth = -mvPos.z;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 color;
        uniform sampler2D tDiffuse;
        uniform sampler2D tPbrAlbedo;
        uniform sampler2D tPbrNormal;
        uniform sampler2D tPbrRoughness;
        uniform float uScrollX;
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uLampColor;
        uniform float uLampIntensity;
        uniform vec3 uFogColor;
        uniform float uFogDensity;

        varying vec4 vUv;
        varying vec3 vWorldPos;
        varying float vFogDepth;

        void main() {
          // Scrolling wet asphalt PBR UVs
          vec2 roadUv = vec2((vWorldPos.x + uScrollX) * 0.22, (vWorldPos.z + 2.4) * 0.20833);
          vec3 pbrAlbedo = texture2D(tPbrAlbedo, roadUv).rgb;
          vec3 pbrNormal = texture2D(tPbrNormal, roadUv).xyz * 2.0 - 1.0;
          float roughness = texture2D(tPbrRoughness, roadUv).r;

          // Puddle mask: smooth organic gradient from damp asphalt to mirror water pools
          float puddleMask = smoothstep(0.56, 0.06, roughness);

          // Planar Mirror Reflection (razor sharp in puddles, diffused on damp tarmac)
          vec2 reflUv = vUv.xy / max(vUv.w, 0.0001);
          vec2 ripple = pbrNormal.xy * (0.0010 + roughness * 0.012);
          vec3 reflColor = texture2D(tDiffuse, clamp(reflUv + ripple, 0.001, 0.999)).rgb;

          // Weathered painted road lines (faded amber-yellow center dashes + worn edge lines)
          float absZ = abs(vWorldPos.z);
          float dashPhase = fract((vWorldPos.x + uScrollX) * 0.16);
          float centerDash = smoothstep(0.068, 0.042, absZ) * smoothstep(0.02, 0.08, dashPhase) * smoothstep(0.52, 0.46, dashPhase);
          float edgeLine = smoothstep(0.055, 0.025, abs(absZ - 2.12));
          float paintWear = smoothstep(0.04, 0.16, pbrAlbedo.r);
          vec3 roadPaint = vec3(0.72, 0.54, 0.20) * centerDash * 0.55 * paintWear
                         + vec3(0.55, 0.54, 0.50) * edgeLine * 0.36 * paintWear;

          // Rich dark weathered wet asphalt base so reflections & highlights pop crisply
          vec3 asphaltSurface = pbrAlbedo * color * 0.55 + roadPaint * (1.0 - puddleMask * 0.35);

          // Physical Fresnel + Puddle Mirror Reflectance
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          vec3 surfNormal = normalize(vec3(pbrNormal.x * 0.28, 1.0, pbrNormal.y * 0.28));
          float ndotv = clamp(dot(surfNormal, viewDir), 0.0, 1.0);
          float fresnel = pow(1.0 - ndotv, 2.8);
          float mirrorMix = clamp(0.14 + fresnel * 0.62 + puddleMask * 0.62, 0.14, 0.88);

          // Sun specular sheen off the wet asphalt & puddles
          vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
          float specPower = mix(24.0, 110.0, puddleMask);
          float spec = pow(max(dot(surfNormal, halfVec), 0.0), specPower) * mix(0.18, 0.75, puddleMask);

          // Warm overhead pole-lamp specular light pools on the wet road every 20 units
          float lampCell = mod(vWorldPos.x + uScrollX - 5.0 + 10.0, 20.0) - 10.0;
          float lampDz = vWorldPos.z + 1.55;
          float lampPool = exp(-(lampCell * lampCell * 0.14 + lampDz * lampDz * 0.48));
          float wetGlint = (0.35 + 0.85 * puddleMask) * (0.75 + 0.25 * (1.0 - roughness));
          vec3 lampGlow = uLampColor * lampPool * wetGlint * uLampIntensity;

          // Subtle roadside glowing edge glint (only near curb studs, NOT Tron neon)
          float curbGlow = exp(-pow((absZ - 2.24) * 14.0, 2.0)) * 0.12 * uLampIntensity;

          vec3 combined = mix(asphaltSurface, reflColor * 0.86, mirrorMix)
                        + uSunColor * spec
                        + lampGlow
                        + uLampColor * curbGlow;

          // Exponential atmospheric mist fog matching THREE.FogExp2
          float fogFactor = 1.0 - exp(-pow(uFogDensity * vFogDepth, 2.0));
          combined = mix(combined, uFogColor, clamp(fogFactor, 0.0, 1.0));

          gl_FragColor = vec4(combined, 1.0);
        }
      `,
    };

    const roadGeo = new THREE.PlaneGeometry(400.0, 4.8);
    this.mirrorRoad = new Reflector(roadGeo, {
      color: 0xffffff,
      textureWidth: 1024,
      textureHeight: 512,
      clipBias: 0.003,
      multisample: 0,
      shader: wetRoadShader,
    });
    this.mirrorRoad.rotation.x = -Math.PI / 2;
    this.mirrorRoad.position.set(50.0, 0.012, 0.0);
    this.scene.add(this.mirrorRoad);

    this.mirrorUniforms = (this.mirrorRoad.material as THREE.ShaderMaterial).uniforms;

    // Crisp Directional Shadow Catcher over the wet asphalt road
    const shadowGeo = new THREE.PlaneGeometry(400.0, 4.8);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.ShadowMaterial({
      opacity: 0.64,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    this.shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadowPlane.position.set(50.0, 0.015, 0.0);
    this.shadowPlane.receiveShadow = true;
    this.scene.add(this.shadowPlane);
  }

  /**
   * Utility poles with:
   * - Weathered wood PBR posts
   * - Cantilevered amber streetlamps (HDR emissive bulbs for bloom & wet-road reflections)
   * - Soft 3D volumetric spotlight cones shining down through the mist
   * - Sagging catenary power cables connecting pole to pole
   */
  private createUtilityPoles() {
    this.poleLampMat = new THREE.MeshStandardMaterial({
      color: 0xffe4b8,
      emissive: new THREE.Color(0xff9d38),
      emissiveIntensity: 2.6,
      roughness: 0.2,
      toneMapped: false,
    });

    this.lampConeUniforms = {
      uColor: { value: new THREE.Color(0xffb454) },
      uIntensity: { value: 0.14 },
    };

    const lampConeMat = new THREE.ShaderMaterial({
      uniforms: this.lampConeUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormalWorld;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vNormalWorld = normalize(mat3(modelMatrix) * normal);
          vViewDir = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uIntensity;
        varying vec2 vUv;
        varying vec3 vNormalWorld;
        varying vec3 vViewDir;
        void main() {
          float edge = pow(abs(dot(normalize(vNormalWorld), normalize(vViewDir))), 1.7);
          float vertical = smoothstep(0.0, 0.3, vUv.y) * pow(vUv.y, 1.15);
          float alpha = edge * vertical * uIntensity;
          gl_FragColor = vec4(uColor * alpha, alpha);
        }
      `,
    });

    const lampHousingMat = new THREE.MeshStandardMaterial({
      color: 0x2b2e33,
      roughness: 0.55,
      metalness: 0.65,
    });

    const wireMat = new THREE.MeshBasicMaterial({ color: 0x1d1d22 });
    const coneGeo = new THREE.CylinderGeometry(0.10, 1.75, 4.1, 16, 1, true);
    coneGeo.translate(0, -2.05, 0);

    for (let i = 0; i < this.numChunks; i++) {
      const chunk = new THREE.Group();
      chunk.position.x = (i - 2.0) * this.chunkSize;

      for (let p = 0; p < 2; p++) {
        const px = p * 20 + 5;
        const pole = new THREE.Group();
        pole.position.set(px, 0, -2.85);

        // Weathered timber pole
        const postH = 8.4;
        const postGeo = new THREE.CylinderGeometry(0.085, 0.13, postH, 8);
        const post = new THREE.Mesh(postGeo, this.poleWoodMat);
        post.position.y = postH / 2 - 3.5;
        post.castShadow = true;
        pole.add(post);

        // Crossbeam
        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 1.35), this.poleWoodMat);
        beam.position.set(0, 4.4, 0);
        pole.add(beam);

        // Ceramic insulators
        const pegMat = new THREE.MeshStandardMaterial({ color: 0xd8d6d0, roughness: 0.3 });
        for (const oz of [-0.52, 0, 0.52]) {
          const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.14, 6), pegMat);
          peg.position.set(0, 4.52, oz);
          pole.add(peg);
        }

        // Cantilevered Streetlamp Arm over the wet road
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 1.45), lampHousingMat);
        arm.position.set(0, 4.10, 0.65);
        arm.rotation.x = -0.14;
        pole.add(arm);

        const fixture = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.10, 0.38), lampHousingMat);
        fixture.position.set(0, 4.18, 1.30);
        pole.add(fixture);

        const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.24), this.poleLampMat);
        bulb.position.set(0, 4.12, 1.30);
        pole.add(bulb);

        // Volumetric spotlight cone beneath streetlamp
        const cone = new THREE.Mesh(coneGeo, lampConeMat);
        cone.position.set(0, 4.10, 1.30);
        pole.add(cone);

        // Footing dirt mound
        const footing = new THREE.Mesh(
          new THREE.CylinderGeometry(0.18, 0.58, 0.20, 8),
          this.trackMarkMat
        );
        footing.position.y = 0.06;
        pole.add(footing);

        chunk.add(pole);

        // Sagging catenary power lines to the next pole (+20 units along X)
        for (const oz of [-0.52, 0.52]) {
          const curve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(px, 4.55, -2.85 + oz),
            new THREE.Vector3(px + 10.0, 3.85, -2.85 + oz),
            new THREE.Vector3(px + 20.0, 4.55, -2.85 + oz),
          ]);
          const wireGeo = new THREE.TubeGeometry(curve, 12, 0.016, 4, false);
          const wire = new THREE.Mesh(wireGeo, wireMat);
          chunk.add(wire);
        }
      }

      this.scene.add(chunk);
      this.utilityPoleChunks.push(chunk);
    }
  }

  private createNearDunes() {
    const loader = AssetLoader.getInstance();

    for (let i = 0; i < this.numChunks; i++) {
      const chunk = new THREE.Group();
      chunk.position.x = (i - 2.0) * this.chunkSize;

      for (let d = 0; d < 3; d++) {
        const duneW = 16 + Math.random() * 5;
        const duneH = 1.9 + Math.random() * 0.9;
        const duneD = 12 + Math.random() * 4;

        const sphereRadius = 4.5;
        const duneGeo = new THREE.SphereGeometry(sphereRadius, 22, 12);
        const dune = new THREE.Mesh(duneGeo, this.nearDuneMat);
        dune.scale.set(duneW / (sphereRadius * 2), duneH / sphereRadius, duneD / (sphereRadius * 2));

        const dx = d * 13 + Math.random() * 2;
        const dz = -8.8 - Math.random() * 3.0;
        dune.position.set(dx, -duneH * 0.35, dz);
        dune.rotation.y = Math.random() * Math.PI;
        dune.receiveShadow = true;
        chunk.add(dune);

        const miniCactus = new THREE.Group();
        miniCactus.position.set(dx + (Math.random() - 0.5) * 2, duneH * 0.62, dz);
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 1.4, 8), this.distantCactusMat);
        stem.position.y = 0.7;
        miniCactus.add(stem);
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.6, 6), this.distantCactusMat);
        arm.position.set(0.24, 0.85, 0);
        arm.rotation.z = -Math.PI / 3;
        miniCactus.add(arm);
        chunk.add(miniCactus);
      }

      loader.loadAll().then(() => {
        const rock = loader.getRandomRock();
        if (rock) {
          rock.scale.setScalar(0.52);
          rock.position.set(Math.random() * this.chunkSize, 0, -6.8 - Math.random() * 2.2);
          chunk.add(rock);
        }
      });

      this.scene.add(chunk);
      this.nearDuneChunks.push(chunk);
    }
  }

  private createMidDesertDunes() {
    for (let i = 0; i < this.numChunks; i++) {
      const chunk = new THREE.Group();
      chunk.position.x = (i - 2.0) * this.chunkSize;

      for (let c = 0; c < 3; c++) {
        const ridgeW = 24 + Math.random() * 8;
        const ridgeH = 4.6 + Math.random() * 1.6;
        const ridgeD = 18 + Math.random() * 5;

        const sphereRadius = 5.5;
        const ridgeGeo = new THREE.SphereGeometry(sphereRadius, 22, 12);
        const mat = c % 2 === 0 ? this.midDuneMat1 : this.midDuneMat2;
        const ridge = new THREE.Mesh(ridgeGeo, mat);
        ridge.scale.set(ridgeW / (sphereRadius * 2), ridgeH / sphereRadius, ridgeD / (sphereRadius * 2));

        const rx = c * 13 + 4 + (Math.random() - 0.5) * 3;
        const rz = -20 - Math.random() * 6;
        ridge.position.set(rx, -ridgeH * 0.4, rz);
        ridge.rotation.y = Math.random() * Math.PI;
        chunk.add(ridge);
      }

      this.scene.add(chunk);
      this.midDuneChunks.push(chunk);
    }
  }

  private createFarMountains() {
    for (let i = 0; i < this.numChunks; i++) {
      const chunk = new THREE.Group();
      chunk.position.x = (i - 2.0) * this.chunkSize;

      for (let m = 0; m < 2; m++) {
        const topR = 9 + Math.random() * 4;
        const botR = topR + 4 + Math.random() * 3;
        const mesaH = 15 + Math.random() * 6;
        const mesaGeo = new THREE.CylinderGeometry(topR, botR, mesaH, 10);
        mesaGeo.scale(1.4, 1.0, 0.65);
        const mesa = new THREE.Mesh(mesaGeo, this.farMountainMat);
        const mx = m * 20 + 8 + (Math.random() - 0.5) * 4;
        mesa.position.set(mx, mesaH * 0.35 - 4.0, -48 - Math.random() * 8);
        mesa.rotation.y = Math.random() * Math.PI;
        chunk.add(mesa);
      }

      for (let r = 0; r < 2; r++) {
        const domeR = 16 + Math.random() * 6;
        const domeGeo = new THREE.SphereGeometry(domeR, 16, 8);
        domeGeo.scale(1.6, 0.75, 0.7);
        const ridge = new THREE.Mesh(domeGeo, this.farMountainMat);
        const rx = r * 20 + (Math.random() - 0.5) * 6;
        ridge.position.set(rx, -domeR * 0.42, -54 - Math.random() * 6);
        chunk.add(ridge);
      }

      this.scene.add(chunk);
      this.farMountainChunks.push(chunk);
    }
  }

  private createClouds() {
    for (let i = 0; i < 6; i++) {
      const cloud = new THREE.Group();
      cloud.position.set(
        (Math.random() - 0.3) * 60,
        10.0 + Math.random() * 5.0,
        -20.0 - Math.random() * 14.0
      );

      const puffCount = 3 + Math.floor(Math.random() * 3);
      for (let p = 0; p < puffCount; p++) {
        const radius = 0.8 + Math.random() * 0.6;
        const puffGeo = new THREE.DodecahedronGeometry(radius, 1);
        const puff = new THREE.Mesh(puffGeo, this.cloudMat);
        puff.position.set((p - puffCount / 2) * 0.9, (Math.random() - 0.5) * 0.3, 0);
        puff.scale.set(1.25, 0.62, 0.9);
        cloud.add(puff);
      }

      this.scene.add(cloud);
      this.clouds.push(cloud);
    }
  }

  private createTumbleweeds() {
    const pbr = PBRTextures.getInstance();
    const tumbleMat = new THREE.MeshStandardMaterial({
      color: 0x7a5f3b,
      normalMap: pbr.rockNormalMap,
      roughness: 0.9,
    });
    for (let i = 0; i < 2; i++) {
      const geo = new THREE.DodecahedronGeometry(0.35 + Math.random() * 0.15, 0);
      const mesh = new THREE.Mesh(geo, tumbleMat);
      mesh.position.set(10 + i * 16, 0.3, -3.8 - Math.random() * 2.0);
      mesh.castShadow = true;
      this.scene.add(mesh);

      this.tumbleweeds.push({
        mesh,
        speed: 1.5 + Math.random() * 1.5,
        rotSpeed: 4.0 + Math.random() * 3.0,
      });
    }
  }

  /**
   * Subtle drifting mist & sunlit desert dust motes across the camera frustum.
   */
  private createAtmosphericMist() {
    const count = 420;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = -12 + Math.random() * 52;
      positions[i * 3 + 1] = 0.25 + Math.random() * 6.5;
      positions[i * 3 + 2] = -10 + Math.random() * 17;
    }
    this.mistBasePositions = positions;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xffe4b8,
      size: 0.055,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.mistPoints = new THREE.Points(geo, mat);
    this.scene.add(this.mistPoints);
  }

  private updateDayNightCycle(delta: number) {
    this.totalTime += delta;
    this.dayTime = (this.dayTime + delta) % this.cycleDuration;
    const progress = this.dayTime / this.cycleDuration;

    let topColor: string;
    let horizonColor: string;
    let fogDensity: number;
    let hemiSky: number;
    let hemiGround: number;
    let sunColor: number;
    let sunIntensity: number;
    let starOpacity = 0;
    let celestialColor: number;
    let lampHex: number;
    let lampIntensity: number;
    let coneIntensity: number;
    let scatterIntensity: number;
    let bloomStrength: number;
    let warmth: number;
    let shadowTintHex: number;
    let highlightTintHex: number;
    let isDay = true;

    if (progress < 0.35) {
      // Siang: Misty golden canyon daylight with realistic damp road reflections
      this.currentPhaseName = 'Siang';
      topColor = '#5b6c7a';
      horizonColor = '#c4b192';
      fogDensity = 0.0185;
      hemiSky = 0xcad3db;
      hemiGround = 0x735c42;
      sunColor = 0xffe1b0;
      sunIntensity = 1.38;
      celestialColor = 0xffebc2;
      lampHex = 0xff9c38;
      lampIntensity = 1.65;
      coneIntensity = 0.22;
      scatterIntensity = 0.24;
      bloomStrength = 0.48;
      warmth = 0.07;
      shadowTintHex = 0x141d29;
      highlightTintHex = 0xffdfb0;
      this.farMountainMat.color.set(0x5c4c5c);
      isDay = true;
    } else if (progress < 0.50) {
      // Senja: Moody sunset haze, blazing amber streetlamps on wet tarmac
      this.currentPhaseName = 'Senja';
      topColor = '#2e2238';
      horizonColor = '#b35c3b';
      fogDensity = 0.022;
      hemiSky = 0xb87556;
      hemiGround = 0x472d20;
      sunColor = 0xff7b38;
      sunIntensity = 0.98;
      celestialColor = 0xff6e2e;
      lampHex = 0xff8c2a;
      lampIntensity = 2.65;
      coneIntensity = 0.32;
      scatterIntensity = 0.26;
      bloomStrength = 0.58;
      warmth = 0.14;
      shadowTintHex = 0x1b1126;
      highlightTintHex = 0xffc896;
      this.farMountainMat.color.set(0x473445);
      isDay = true;
    } else if (progress < 0.85) {
      // Malam: Rainy-night cinematic highway with warm lamps cutting dark indigo mist
      this.currentPhaseName = 'Malam';
      topColor = '#0c121e';
      horizonColor = '#1c2638';
      fogDensity = 0.024;
      hemiSky = 0x26354d;
      hemiGround = 0x111720;
      sunColor = 0x8aa4d4;
      sunIntensity = 0.54;
      celestialColor = 0xdbeaff;
      lampHex = 0xffa642;
      lampIntensity = 3.4;
      coneIntensity = 0.40;
      scatterIntensity = 0.14;
      bloomStrength = 0.66;
      warmth = -0.10;
      shadowTintHex = 0x0a1426;
      highlightTintHex = 0xcfe2ff;
      this.farMountainMat.color.set(0x1f202c);
      isDay = false;
    } else {
      // Fajar: Cool misty dawn with warm horizon glow
      this.currentPhaseName = 'Fajar';
      topColor = '#323452';
      horizonColor = '#bf8c6b';
      fogDensity = 0.021;
      hemiSky = 0xc49c82;
      hemiGround = 0x4b3a2c;
      sunColor = 0xffba75;
      sunIntensity = 1.05;
      celestialColor = 0xffdfa8;
      lampHex = 0xffa245;
      lampIntensity = 1.85;
      coneIntensity = 0.16;
      scatterIntensity = 0.24;
      bloomStrength = 0.52;
      warmth = 0.09;
      shadowTintHex = 0x19182e;
      highlightTintHex = 0xffe0bd;
      this.farMountainMat.color.set(0x4d3f54);
      isDay = true;
    }

    this.renderSkyGradient(topColor, horizonColor, isDay);

    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setStyle(horizonColor);
      this.scene.fog.density = fogDensity;
    }
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.setStyle(horizonColor);
    }

    this.hemiLight.color.setHex(hemiSky);
    this.hemiLight.groundColor.setHex(hemiGround);
    this.sunLight.color.setHex(sunColor);
    this.sunLight.intensity = sunIntensity;
    if (this.skyFillLight) {
      this.skyFillLight.intensity = isDay ? 0.44 : 0.22;
    }

    this.celestialMat.color.setHex(celestialColor).multiplyScalar(1.45);
    this.glowMat.color.setHex(celestialColor);
    (this.starsGroup.material as THREE.PointsMaterial).opacity = starOpacity;

    if (this.mirrorUniforms) {
      (this.mirrorUniforms['uTime'].value as number) = this.totalTime;
      (this.mirrorUniforms['uSunColor'].value as THREE.Color).setHex(sunColor);
      (this.mirrorUniforms['uLampColor'].value as THREE.Color).setHex(lampHex);
      (this.mirrorUniforms['uLampIntensity'].value as number) = lampIntensity * 0.48;
      (this.mirrorUniforms['uFogColor'].value as THREE.Color).setStyle(horizonColor);
      (this.mirrorUniforms['uFogDensity'].value as number) = fogDensity;
    }

    if (this.poleLampMat) {
      this.poleLampMat.emissive.setHex(lampHex);
      this.poleLampMat.emissiveIntensity = Math.max(1.8, lampIntensity * 1.15);
    }
    if (this.lampConeUniforms) {
      this.lampConeUniforms.uColor.value.setHex(lampHex);
      this.lampConeUniforms.uIntensity.value = coneIntensity;
    }
    if (this.instancedScenery) {
      this.instancedScenery.updateAtmosphere(lampHex, Math.max(1.4, lampIntensity * 0.9));
    }

    this.atmosphere.sunDir.copy(this.sunDirection);
    this.atmosphere.sunColorHex = sunColor;
    this.atmosphere.scatterIntensity = scatterIntensity;
    this.atmosphere.bloomStrength = bloomStrength;
    this.atmosphere.warmth = warmth;
    this.atmosphere.shadowTintHex = shadowTintHex;
    this.atmosphere.highlightTintHex = highlightTintHex;
    this.atmosphere.time = this.totalTime;
  }

  public getAtmosphereState(): AtmosphereState {
    return this.atmosphere;
  }

  public update(delta: number, currentSpeed: number, dinoY: number) {
    if (!Number.isFinite(delta) || !Number.isFinite(currentSpeed) || delta <= 0) return;

    this.updateDayNightCycle(delta);

    const safeDinoY = Number.isFinite(dinoY) ? Math.max(0, dinoY) : 0;
    const shadowScale = Math.max(0.35, 1.0 - safeDinoY * 0.28);
    this.dinoShadow.scale.set(shadowScale * 1.3, shadowScale, shadowScale);
    (this.dinoShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0.08, 0.32 - safeDinoY * 0.06);

    const groundMove = currentSpeed * delta;
    this.roadScrollX += groundMove;

    if (this.mirrorUniforms) {
      this.mirrorUniforms['uScrollX'].value = this.roadScrollX;
    }

    // Scroll packed desert earth PBR maps
    const pbr = PBRTextures.getInstance();
    const sandScroll = (groundMove / 400.0) * 48.0;
    pbr.sandPbr.map.offset.x = (pbr.sandPbr.map.offset.x + sandScroll) % 1.0;
    pbr.sandPbr.normalMap.offset.x = pbr.sandPbr.map.offset.x;
    pbr.sandPbr.roughnessMap.offset.x = pbr.sandPbr.map.offset.x;

    // Scroll 3,200 procedural instanced world props
    this.instancedScenery.update(groundMove);

    // Animate 3D volumetric sunbeam shafts & ground light pools
    this.volumetricSunbeams.update(
      delta,
      currentSpeed,
      this.atmosphere.sunColorHex,
      this.atmosphere.scatterIntensity * 0.9
    );

    // Scroll mist dust motes smoothly across the track
    if (this.mistPoints && this.mistBasePositions) {
      const posAttr = this.mistPoints.geometry.attributes.position as THREE.BufferAttribute;
      const arr = this.mistBasePositions;
      const mistMove = currentSpeed * 0.65 * delta;
      for (let i = 0; i < arr.length; i += 3) {
        let x = arr[i] - mistMove;
        if (x < -12) x += 52;
        arr[i] = x;
        arr[i + 1] += Math.sin(this.totalTime * 1.4 + i) * 0.12 * delta;
        if (arr[i + 1] > 6.8) arr[i + 1] = 0.3;
        if (arr[i + 1] < 0.2) arr[i + 1] = 6.4;
      }
      posAttr.needsUpdate = true;
    }

    // Parallax Layer 0: Utility Poles with lamps & power cables (100% speed)
    this.recycleChunkList(this.utilityPoleChunks, groundMove);

    // Parallax Layer 1: Near Sand Dunes (50% speed)
    this.recycleChunkList(this.nearDuneChunks, currentSpeed * delta * 0.50);

    // Parallax Layer 2: Mid Desert Dunes (24% speed)
    this.recycleChunkList(this.midDuneChunks, currentSpeed * delta * 0.24);

    // Parallax Layer 3: Far Mountain Ridge (8% speed)
    this.recycleChunkList(this.farMountainChunks, currentSpeed * delta * 0.08);

    // Clouds drift slowly
    const cloudSpeed = (currentSpeed * 0.04 + 0.3) * delta;
    for (const cloud of this.clouds) {
      cloud.position.x -= cloudSpeed;
      if (cloud.position.x < -35.0) {
        cloud.position.x = 35.0 + Math.random() * 8.0;
        cloud.position.y = 10.0 + Math.random() * 5.0;
      }
    }

    this.distantBirds.position.x -= (currentSpeed * 0.12 + 1.2) * delta;
    this.distantBirds.position.y += Math.sin(this.dayTime * 0.8) * 0.005;
    if (this.distantBirds.position.x < -35.0) {
      this.distantBirds.position.x = 40.0;
    }

    for (const tw of this.tumbleweeds) {
      tw.mesh.position.x -= (currentSpeed * 0.8 + tw.speed) * delta;
      tw.mesh.rotation.z += tw.rotSpeed * delta;
      tw.mesh.position.y = 0.35 + Math.abs(Math.sin(tw.mesh.position.x * 1.2)) * 0.25;

      if (tw.mesh.position.x < -20.0) {
        tw.mesh.position.x = 30.0 + Math.random() * 12.0;
      }
    }
  }

  private recycleChunkList(list: THREE.Group[], moveDist: number) {
    for (const chunk of list) {
      chunk.position.x -= moveDist;
    }
    const leftmost = list[0];
    if (leftmost && leftmost.position.x <= -this.chunkSize * 2.5) {
      const rightmost = list[list.length - 1];
      leftmost.position.x = rightmost.position.x + this.chunkSize;
      list.push(list.shift()!);
    }
  }

  public reset() {
    this.roadScrollX = 0;
    if (this.mirrorUniforms) {
      this.mirrorUniforms['uScrollX'].value = 0;
    }
    this.instancedScenery.reset();
    this.volumetricSunbeams.reset();

    const resetList = (list: THREE.Group[]) => {
      for (let i = 0; i < list.length; i++) {
        list[i].position.x = (i - 2.0) * this.chunkSize;
      }
    };
    resetList(this.utilityPoleChunks);
    resetList(this.nearDuneChunks);
    resetList(this.midDuneChunks);
    resetList(this.farMountainChunks);
  }
}
