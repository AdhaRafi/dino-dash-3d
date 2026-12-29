import * as THREE from 'three';
import { PBRTextures } from './PBRTextures';

interface InstancedLayer {
  mesh: THREE.InstancedMesh;
  count: number;
  initialX: Float32Array;
}

/**
 * Procedural instancing system along the single unified wet desert road.
 * Renders 3,200 realistic weathered props (craggy canyon rocks, roadside gravel,
 * multi-blade dry scrub tufts, wooden delineator posts, and subtle amber cat's-eye
 * road studs) using just 5 GPU InstancedMesh draw calls.
 */
export class InstancedScenery {
  private scene: THREE.Scene;
  private layers: InstancedLayer[] = [];
  private catEyeMat!: THREE.MeshStandardMaterial;

  private readonly minX = -22.0;
  private readonly spanX = 160.0; // -22 to +138

  public readonly totalInstances = 3200;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.buildLayers();
  }

  /**
   * Creates a craggy, non-uniform rock geometry from a subdivided icosahedron.
   */
  private createCraggyRockGeometry(radius: number): THREE.BufferGeometry {
    const geo = new THREE.IcosahedronGeometry(radius, 1);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const n =
        0.78 +
        0.22 * Math.sin(vx * 18.0 + vy * 11.0) +
        0.16 * Math.cos(vz * 15.0 - vx * 9.0);
      pos.setXYZ(i, vx * n, vy * n * 0.72, vz * n);
    }
    geo.computeVertexNormals();
    return geo;
  }

  /**
   * Creates a 3-crossed multi-blade grass / dry desert shrub tuft geometry (no toy cones).
   */
  private createScrubTuftGeometry(): THREE.BufferGeometry {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];

    const bladeCount = 6;
    for (let b = 0; b < bladeCount; b++) {
      const angle = (b / bladeCount) * Math.PI * 2 + (b % 2) * 0.25;
      const lean = 0.08 + (b % 3) * 0.05;
      const h = 0.28 + (b % 2) * 0.12;
      const w = 0.045;

      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const rx = -sin * w;
      const rz = cos * w;
      const tx = cos * lean;
      const tz = sin * lean;

      // Two triangles forming a tapered curved grass blade
      positions.push(
        -rx, 0, -rz,
        rx, 0, rz,
        tx, h, tz,

        rx, 0, rz,
        tx + rx * 0.2, h * 0.5, tz + rz * 0.2,
        tx, h, tz
      );
      for (let k = 0; k < 6; k++) {
        normals.push(cos * 0.3, 0.95, sin * 0.3);
      }
      uvs.push(0, 0, 1, 0, 0.5, 1, 1, 0, 0.8, 0.5, 0.5, 1);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
    return geo;
  }

  private buildLayers() {
    const pbr = PBRTextures.getInstance();
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    // 1. Craggy Canyon Boulders lining the road shoulders (900 instances)
    const boulderCount = 900;
    const boulderGeo = this.createCraggyRockGeometry(0.16);
    const boulderMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: pbr.rockMap,
      normalMap: pbr.rockNormalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughness: 0.78,
      metalness: 0.06,
    });
    const boulderMesh = new THREE.InstancedMesh(boulderGeo, boulderMat, boulderCount);
    boulderMesh.frustumCulled = false;
    boulderMesh.receiveShadow = true;
    boulderMesh.castShadow = true;

    const boulderX = new Float32Array(boulderCount);
    const rockPalette = [0x8c735a, 0x736052, 0x9b7a5e, 0x5c4f45, 0xa88a68];

    for (let i = 0; i < boulderCount; i++) {
      const x = this.minX + Math.random() * this.spanX;
      const side = Math.random() < 0.62 ? -1 : 1;
      const z = side * (2.68 + Math.pow(Math.random(), 1.5) * 9.0);
      const sx = 0.6 + Math.random() * 1.4;
      const sy = 0.5 + Math.random() * 1.1;
      const sz = 0.6 + Math.random() * 1.4;

      dummy.position.set(x, sy * 0.04, z);
      dummy.rotation.set(Math.random() * 0.5, Math.random() * Math.PI * 2, Math.random() * 0.5);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();

      boulderMesh.setMatrixAt(i, dummy.matrix);
      color.setHex(rockPalette[i % rockPalette.length]);
      color.offsetHSL((Math.random() - 0.5) * 0.02, 0, (Math.random() - 0.5) * 0.1);
      boulderMesh.setColorAt(i, color);
      boulderX[i] = x;
    }
    boulderMesh.instanceMatrix.needsUpdate = true;
    if (boulderMesh.instanceColor) boulderMesh.instanceColor.needsUpdate = true;
    this.scene.add(boulderMesh);
    this.layers.push({ mesh: boulderMesh, count: boulderCount, initialX: boulderX });

    // 2. Fine Roadside Gravel & Curb Debris (1,300 instances)
    const gravelCount = 1300;
    const gravelGeo = this.createCraggyRockGeometry(0.055);
    const gravelMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      normalMap: pbr.rockNormalMap,
      roughness: 0.72,
      metalness: 0.05,
    });
    const gravelMesh = new THREE.InstancedMesh(gravelGeo, gravelMat, gravelCount);
    gravelMesh.frustumCulled = false;
    gravelMesh.receiveShadow = true;

    const gravelX = new Float32Array(gravelCount);
    const gravelPalette = [0x6e6258, 0x857463, 0x564e48, 0x96826c];

    for (let i = 0; i < gravelCount; i++) {
      const x = this.minX + Math.random() * this.spanX;
      const side = Math.random() < 0.55 ? -1 : 1;
      const z = side * (2.42 + Math.pow(Math.random(), 2.2) * 6.5);
      const s = 0.6 + Math.random() * 1.1;

      dummy.position.set(x, 0.015, z);
      dummy.rotation.set(Math.random(), Math.random() * Math.PI * 2, Math.random());
      dummy.scale.set(s * 1.2, s * 0.45, s);
      dummy.updateMatrix();

      gravelMesh.setMatrixAt(i, dummy.matrix);
      color.setHex(gravelPalette[i % gravelPalette.length]);
      gravelMesh.setColorAt(i, color);
      gravelX[i] = x;
    }
    gravelMesh.instanceMatrix.needsUpdate = true;
    if (gravelMesh.instanceColor) gravelMesh.instanceColor.needsUpdate = true;
    this.scene.add(gravelMesh);
    this.layers.push({ mesh: gravelMesh, count: gravelCount, initialX: gravelX });

    // 3. Dry Desert Grass & Sagebrush Tufts (700 instances)
    const scrubCount = 700;
    const scrubGeo = this.createScrubTuftGeometry();
    const scrubMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.85,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const scrubMesh = new THREE.InstancedMesh(scrubGeo, scrubMat, scrubCount);
    scrubMesh.frustumCulled = false;

    const scrubX = new Float32Array(scrubCount);
    const scrubPalette = [0x6e7340, 0x555e36, 0x857a49, 0x4b5431, 0x766c42];

    for (let i = 0; i < scrubCount; i++) {
      const x = this.minX + Math.random() * this.spanX;
      const side = Math.random() < 0.68 ? -1 : 1;
      const z = side * (2.62 + Math.pow(Math.random(), 1.3) * 10.5);
      const scaleXZ = 0.7 + Math.random() * 1.3;
      const scaleY = 0.65 + Math.random() * 1.45;

      dummy.position.set(x, 0.0, z);
      dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
      dummy.scale.set(scaleXZ, scaleY, scaleXZ);
      dummy.updateMatrix();

      scrubMesh.setMatrixAt(i, dummy.matrix);
      color.setHex(scrubPalette[i % scrubPalette.length]);
      scrubMesh.setColorAt(i, color);
      scrubX[i] = x;
    }
    scrubMesh.instanceMatrix.needsUpdate = true;
    if (scrubMesh.instanceColor) scrubMesh.instanceColor.needsUpdate = true;
    this.scene.add(scrubMesh);
    this.layers.push({ mesh: scrubMesh, count: scrubCount, initialX: scrubX });

    // 4. Weathered Wooden Guard Posts along the road edge (160 instances)
    const postCount = 160;
    const postGeo = new THREE.BoxGeometry(0.09, 0.44, 0.09);
    const postMat = new THREE.MeshStandardMaterial({
      color: 0xb8a28c,
      map: pbr.woodPbr.map,
      normalMap: pbr.woodPbr.normalMap,
      roughnessMap: pbr.woodPbr.roughnessMap,
      roughness: 0.85,
      metalness: 0.03,
    });
    const postMesh = new THREE.InstancedMesh(postGeo, postMat, postCount);
    postMesh.frustumCulled = false;
    postMesh.castShadow = true;

    const postX = new Float32Array(postCount);
    for (let i = 0; i < postCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = this.minX + (Math.floor(i / 2) / (postCount / 2)) * this.spanX;
      dummy.position.set(x, 0.19, side * 2.52);
      dummy.rotation.set((Math.random() - 0.5) * 0.06, 0, (Math.random() - 0.5) * 0.08);
      dummy.scale.set(1, 0.92 + Math.random() * 0.16, 1);
      dummy.updateMatrix();
      postMesh.setMatrixAt(i, dummy.matrix);
      postX[i] = x;
    }
    postMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(postMesh);
    this.layers.push({ mesh: postMesh, count: postCount, initialX: postX });

    // 5. Realistic Cat's-Eye Amber Road Reflector Studs (140 instances - subtle filmic glints)
    const studCount = 140;
    const studGeo = new THREE.BoxGeometry(0.14, 0.018, 0.07);
    this.catEyeMat = new THREE.MeshStandardMaterial({
      color: 0xffd07a,
      emissive: new THREE.Color(0xff9828),
      emissiveIntensity: 1.9,
      roughness: 0.15,
      metalness: 0.5,
      toneMapped: false,
    });
    const studMesh = new THREE.InstancedMesh(studGeo, this.catEyeMat, studCount);
    studMesh.frustumCulled = false;

    const studX = new Float32Array(studCount);
    for (let i = 0; i < studCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = this.minX + (Math.floor(i / 2) / (studCount / 2)) * this.spanX;
      dummy.position.set(x, 0.016, side * 2.24);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      studMesh.setMatrixAt(i, dummy.matrix);
      studX[i] = x;
    }
    studMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(studMesh);
    this.layers.push({ mesh: studMesh, count: studCount, initialX: studX });
  }

  /**
   * Direct X-translation update across all 3,200 instanced world props.
   */
  public update(moveDist: number) {
    if (!Number.isFinite(moveDist) || moveDist === 0) return;

    const maxX = this.minX + this.spanX;
    for (const layer of this.layers) {
      const arr = layer.mesh.instanceMatrix.array as Float32Array;
      const count = layer.count;
      for (let i = 0; i < count; i++) {
        const offset = i * 16 + 12;
        let x = arr[offset] - moveDist;
        if (x < this.minX) {
          x += this.spanX;
        } else if (x > maxX) {
          x -= this.spanX;
        }
        arr[offset] = x;
      }
      layer.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  public updateAtmosphere(glowHex: number, intensity: number) {
    this.catEyeMat.emissive.setHex(glowHex);
    this.catEyeMat.emissiveIntensity = intensity;
  }

  public reset() {
    for (const layer of this.layers) {
      const arr = layer.mesh.instanceMatrix.array as Float32Array;
      for (let i = 0; i < layer.count; i++) {
        arr[i * 16 + 12] = layer.initialX[i];
      }
      layer.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
