import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export interface PBRMapSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

export class PBRTextures {
  private static instance: PBRTextures;

  public roadPbr: PBRMapSet;
  public sandPbr: PBRMapSet;
  public dinoGreenPbr: PBRMapSet;
  public dinoBrownPbr: PBRMapSet;
  public woodPbr: PBRMapSet;
  public rockNormalMap: THREE.Texture;
  public rockMap: THREE.Texture;
  public cactusMap: THREE.Texture;
  public cactusNormalMap: THREE.Texture;
  private envMap: THREE.Texture | null = null;

  private constructor() {
    this.roadPbr = this.generateWetAsphaltPbr(512);
    this.sandPbr = this.generateDesertEarthPbr(512);
    this.dinoGreenPbr = this.generateDinoScalePbr(256, [74, 122, 58], [40, 72, 32]);
    this.dinoBrownPbr = this.generateDinoScalePbr(256, [142, 88, 52], [82, 46, 26]);
    this.woodPbr = this.generateWoodPbr(256);

    const loader = new THREE.TextureLoader();

    // Load authentic desert rock normal & displacement maps
    this.rockNormalMap = loader.load('/textures/rock01_nrm.png', (tex) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = THREE.NoColorSpace;
      tex.needsUpdate = true;
    });
    this.rockNormalMap.wrapS = THREE.RepeatWrapping;
    this.rockNormalMap.wrapT = THREE.RepeatWrapping;
    this.rockNormalMap.colorSpace = THREE.NoColorSpace;

    this.rockMap = loader.load('/textures/red_rock_disp.jpg', (tex) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
    });
    this.rockMap.wrapS = THREE.RepeatWrapping;
    this.rockMap.wrapT = THREE.RepeatWrapping;
    this.rockMap.colorSpace = THREE.SRGBColorSpace;

    // Load authentic saguaro cactus diffuse & normal maps
    this.cactusMap = loader.load('/textures/saguaro_cactus_tile.jpg', (tex) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.repeat.set(2, 2);
      tex.needsUpdate = true;
    });
    this.cactusMap.wrapS = THREE.RepeatWrapping;
    this.cactusMap.wrapT = THREE.RepeatWrapping;
    this.cactusMap.colorSpace = THREE.SRGBColorSpace;
    this.cactusMap.repeat.set(2, 2);

    this.cactusNormalMap = loader.load('/textures/saguaro_cactus_tile_norm.jpg', (tex) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = THREE.NoColorSpace;
      tex.repeat.set(2, 2);
      tex.needsUpdate = true;
    });
    this.cactusNormalMap.wrapS = THREE.RepeatWrapping;
    this.cactusNormalMap.wrapT = THREE.RepeatWrapping;
    this.cactusNormalMap.colorSpace = THREE.NoColorSpace;
    this.cactusNormalMap.repeat.set(2, 2);
  }

  public static getInstance(): PBRTextures {
    if (!PBRTextures.instance) {
      PBRTextures.instance = new PBRTextures();
    }
    return PBRTextures.instance;
  }

  public getEnvironmentMap(renderer: THREE.WebGLRenderer): THREE.Texture {
    if (this.envMap) return this.envMap;
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new RoomEnvironment();
    const renderTarget = pmrem.fromScene(envScene, 0.04);
    this.envMap = renderTarget.texture;
    envScene.dispose();
    pmrem.dispose();
    return this.envMap;
  }

  private pseudoRandom(ix: number, iy: number, period: number): number {
    const wx = ((ix % period) + period) % period;
    const wy = ((iy % period) + period) % period;
    const n = Math.sin(wx * 127.1 + wy * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  }

  private tileableNoise(u: number, v: number, freq: number): number {
    const x = u * freq;
    const y = v * freq;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const sx = fx * fx * (3.0 - 2.0 * fx);
    const sy = fy * fy * (3.0 - 2.0 * fy);

    const a = this.pseudoRandom(ix, iy, freq);
    const b = this.pseudoRandom(ix + 1, iy, freq);
    const c = this.pseudoRandom(ix, iy + 1, freq);
    const d = this.pseudoRandom(ix + 1, iy + 1, freq);

    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }

  private tileableFbm(u: number, v: number): number {
    return (
      0.50 * this.tileableNoise(u, v, 8) +
      0.28 * this.tileableNoise(u, v, 16) +
      0.14 * this.tileableNoise(u, v, 32) +
      0.08 * this.tileableNoise(u, v, 64)
    );
  }

  private buildNormalTextureFromHeight(height: Float32Array, size: number, strength: number): THREE.DataTexture {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;
      for (let x = 0; x < size; x++) {
        const xm = (x - 1 + size) % size;
        const xp = (x + 1) % size;

        const hL = height[y * size + xm];
        const hR = height[y * size + xp];
        const hD = height[ym * size + x];
        const hU = height[yp * size + x];

        const dx = (hL - hR) * strength;
        const dy = (hD - hU) * strength;
        const dz = 1.0;
        const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);

        const idx = (y * size + x) * 4;
        data[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
        data[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
        data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
        data[idx + 3] = 255;
      }
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.NoColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }

  private makeDataTexture(data: Uint8Array<ArrayBuffer>, size: number, isSrgb: boolean, repeatX = 1, repeatY = 1): THREE.DataTexture {
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.repeat.set(repeatX, repeatY);
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }

  /**
   * Generates a realistic wet/damp cracked asphalt highway PBR set:
   * - Dark weathered aggregate asphalt with faint cracked patches & subtle dust
   * - Roughness map encoding glossy rain puddles (roughness ~0.04) vs damp textured asphalt (~0.58)
   * - Normal map flattened inside puddles so reflections stay mirror-sharp in water pools!
   */
  private generateWetAsphaltPbr(size: number): PBRMapSet {
    const height = new Float32Array(size * size);
    const albedoData = new Uint8Array(size * size * 4);
    const roughData = new Uint8Array(size * size * 4);

    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const fbm = this.tileableFbm(u, v);
        const aggregate = this.tileableNoise(u, v, 128);
        const fineGrit = this.tileableNoise(u, v, 256);

        // Organic puddle field + tire-rut troughs where rainwater collects
        const puddleMacro = this.tileableNoise(u, v, 3) * 0.55 + this.tileableNoise(u, v, 6) * 0.30 + this.tileableNoise(u, v, 12) * 0.15;
        const rutBoost = 0.12 * (Math.exp(-Math.pow((v - 0.28) * 7.0, 2.0)) + Math.exp(-Math.pow((v - 0.72) * 7.0, 2.0)));
        const puddleLevel = puddleMacro + rutBoost;
        // Smooth broad transition into water puddles
        const wetness = Math.max(0, Math.min(1, (puddleLevel - 0.38) / 0.36));

        // Subtle asphalt crack veins
        const crackNoise = Math.abs(this.tileableNoise(u + fbm * 0.08, v + fbm * 0.08, 16) - 0.5);
        const crack = crackNoise < 0.018 ? -0.35 * (1.0 - crackNoise / 0.018) : 0.0;

        // Flatten micro-height inside puddles so puddle water reflects like glass
        const grainHeight = (aggregate * 0.55 + fineGrit * 0.3 + fbm * 0.15) * (1.0 - wetness * 0.88);
        height[y * size + x] = grainHeight + crack * (1.0 - wetness * 0.5);

        // Dark charcoal wet asphalt (darker in wet areas, slightly dusty near edges)
        const edgeDust = Math.pow(Math.abs(v - 0.5) * 2.0, 3.0);
        const baseVal = (26 + fbm * 18 + aggregate * 14 + fineGrit * 8 + crack * 22) * (1.0 - wetness * 0.28);
        const idx = (y * size + x) * 4;
        albedoData[idx] = Math.max(10, Math.min(255, Math.round(baseVal * 1.02 + edgeDust * 38)));
        albedoData[idx + 1] = Math.max(10, Math.min(255, Math.round(baseVal * 1.00 + edgeDust * 28)));
        albedoData[idx + 2] = Math.max(10, Math.min(255, Math.round(baseVal * 1.05 + edgeDust * 16)));
        albedoData[idx + 3] = 255;

        // Mirror puddles (0.04) vs damp asphalt (0.48 - 0.72)
        const rough = (0.52 + (1.0 - fbm) * 0.22 + (aggregate - 0.5) * 0.12) * (1.0 - wetness * 0.90) + 0.04 * wetness;
        const rByte = Math.max(8, Math.min(240, Math.round(rough * 255)));
        roughData[idx] = rByte;
        roughData[idx + 1] = rByte;
        roughData[idx + 2] = rByte;
        roughData[idx + 3] = 255;
      }
    }

    const map = this.makeDataTexture(albedoData, size, true);
    const roughnessMap = this.makeDataTexture(roughData, size, false);
    const normalMap = this.buildNormalTextureFromHeight(height, size, 2.8);

    return { map, normalMap, roughnessMap };
  }

  /**
   * Generates weathered desert earth / packed canyon sand PBR maps (more earthy & filmic than bright yellow).
   */
  private generateDesertEarthPbr(size: number): PBRMapSet {
    const height = new Float32Array(size * size);
    const albedoData = new Uint8Array(size * size * 4);
    const roughData = new Uint8Array(size * size * 4);

    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const fbm = this.tileableFbm(u, v);
        const grit = this.tileableNoise(u, v, 128);
        const micro = this.tileableNoise(u, v, 256);

        const warp = fbm * 1.3;
        const ripple = 0.5 + 0.5 * Math.sin((u * 10.0 + v * 3.0 + warp) * Math.PI * 2.0);
        const dampPatch = Math.max(0, Math.min(1, (this.tileableNoise(u, v, 6) - 0.55) / 0.25));

        height[y * size + x] = ripple * 0.35 + fbm * 0.42 + grit * 0.15 + micro * 0.08;

        const shade = (0.72 + ripple * 0.10 + (fbm - 0.5) * 0.18 + (grit - 0.5) * 0.10) * (1.0 - dampPatch * 0.22);
        const idx = (y * size + x) * 4;
        albedoData[idx] = Math.min(255, Math.round(166 * shade));
        albedoData[idx + 1] = Math.min(255, Math.round(132 * shade));
        albedoData[idx + 2] = Math.min(255, Math.round(88 * shade));
        albedoData[idx + 3] = 255;

        const rough = Math.max(0.45, Math.min(0.95, 0.84 - dampPatch * 0.30 + (1.0 - ripple) * 0.08));
        const rByte = Math.round(rough * 255);
        roughData[idx] = rByte;
        roughData[idx + 1] = rByte;
        roughData[idx + 2] = rByte;
        roughData[idx + 3] = 255;
      }
    }

    const map = this.makeDataTexture(albedoData, size, true, 48, 20);
    const roughnessMap = this.makeDataTexture(roughData, size, false, 48, 20);
    const normalMap = this.buildNormalTextureFromHeight(height, size, 3.4);
    normalMap.repeat.set(48, 20);

    return { map, normalMap, roughnessMap };
  }

  /**
   * Generates weathered reptilian scale PBR set (albedo mottling, scale normalMap, roughnessMap).
   */
  private generateDinoScalePbr(size: number, lightRgb: [number, number, number], darkRgb: [number, number, number]): PBRMapSet {
    const height = new Float32Array(size * size);
    const albedoData = new Uint8Array(size * size * 4);
    const roughData = new Uint8Array(size * size * 4);

    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const warp = this.tileableNoise(u, v, 8) * 0.25;
        const sx = Math.sin((u + warp) * Math.PI * 28.0);
        const sy = Math.cos((v + warp) * Math.PI * 28.0);
        const scale = Math.pow(0.5 + 0.5 * (sx * sy), 0.75);
        const mottle = this.tileableFbm(u, v);
        const fine = this.tileableNoise(u, v, 64);

        const h = scale * 0.68 + mottle * 0.22 + fine * 0.10;
        height[y * size + x] = h;

        const mixT = Math.max(0, Math.min(1, scale * 0.6 + mottle * 0.4));
        const idx = (y * size + x) * 4;
        albedoData[idx] = Math.round(darkRgb[0] + (lightRgb[0] - darkRgb[0]) * mixT);
        albedoData[idx + 1] = Math.round(darkRgb[1] + (lightRgb[1] - darkRgb[1]) * mixT);
        albedoData[idx + 2] = Math.round(darkRgb[2] + (lightRgb[2] - darkRgb[2]) * mixT);
        albedoData[idx + 3] = 255;

        const rough = Math.max(0.28, Math.min(0.78, 0.62 - scale * 0.26 + (fine - 0.5) * 0.12));
        const rByte = Math.round(rough * 255);
        roughData[idx] = rByte;
        roughData[idx + 1] = rByte;
        roughData[idx + 2] = rByte;
        roughData[idx + 3] = 255;
      }
    }

    const map = this.makeDataTexture(albedoData, size, true, 2, 2);
    const roughnessMap = this.makeDataTexture(roughData, size, false, 2, 2);
    const normalMap = this.buildNormalTextureFromHeight(height, size, 3.2);
    normalMap.repeat.set(2, 2);

    return { map, normalMap, roughnessMap };
  }

  /**
   * Generates weathered timber wood grain PBR maps for utility poles & posts.
   */
  private generateWoodPbr(size: number): PBRMapSet {
    const height = new Float32Array(size * size);
    const albedoData = new Uint8Array(size * size * 4);
    const roughData = new Uint8Array(size * size * 4);

    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const streak = this.tileableNoise(u, v * 0.25, 32);
        const ring = 0.5 + 0.5 * Math.sin((u * 20.0 + streak * 3.0) * Math.PI * 2.0);
        const h = ring * 0.6 + streak * 0.4;
        height[y * size + x] = h;

        const shade = 0.65 + h * 0.35;
        const idx = (y * size + x) * 4;
        albedoData[idx] = Math.round(92 * shade);
        albedoData[idx + 1] = Math.round(64 * shade);
        albedoData[idx + 2] = Math.round(42 * shade);
        albedoData[idx + 3] = 255;

        const rByte = Math.round((0.76 + (1.0 - h) * 0.16) * 255);
        roughData[idx] = rByte;
        roughData[idx + 1] = rByte;
        roughData[idx + 2] = rByte;
        roughData[idx + 3] = 255;
      }
    }

    const map = this.makeDataTexture(albedoData, size, true);
    const roughnessMap = this.makeDataTexture(roughData, size, false);
    const normalMap = this.buildNormalTextureFromHeight(height, size, 2.6);

    return { map, normalMap, roughnessMap };
  }
}
