import * as THREE from 'three';

/**
 * 3D Volumetric Sunbeams & Ground Light Pools.
 * Renders soft additive light shafts aligned with the directional sun angle,
 * creating glowing sunbeam pools across the mirror road and ground shadows.
 */
export class VolumetricSunbeams {
  private group: THREE.Group;
  private shafts: { mesh: THREE.Mesh; pool: THREE.Mesh; baseX: number; speed: number; phase: number }[] = [];
  private shaftUniforms: {
    uColor: { value: THREE.Color };
    uIntensity: { value: number };
    uTime: { value: number };
  };
  private poolUniforms: {
    uColor: { value: THREE.Color };
    uIntensity: { value: number };
    uTime: { value: number };
  };

  private readonly sunDirection = new THREE.Vector3(8, 17, -12).normalize();

  constructor(scene: THREE.Scene) {
    this.group = new THREE.Group();
    scene.add(this.group);

    this.shaftUniforms = {
      uColor: { value: new THREE.Color(0xffe2a0) },
      uIntensity: { value: 0.24 },
      uTime: { value: 0 },
    };

    this.poolUniforms = {
      uColor: { value: new THREE.Color(0xffdfa0) },
      uIntensity: { value: 0.34 },
      uTime: { value: 0 },
    };

    const shaftMat = new THREE.ShaderMaterial({
      uniforms: this.shaftUniforms,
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
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vNormalWorld = normalize(mat3(modelMatrix) * normal);
          vViewDir = normalize(cameraPosition - worldPos.xyz);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uIntensity;
        uniform float uTime;

        varying vec2 vUv;
        varying vec3 vNormalWorld;
        varying vec3 vViewDir;

        void main() {
          // Soft Fresnel edge fade so cylinder silhouette completely disappears
          float edge = pow(abs(dot(normalize(vNormalWorld), normalize(vViewDir))), 1.85);

          // Strongest near the ground intersection (vUv.y = 0) and fading upward
          float verticalFade = smoothstep(0.0, 0.14, vUv.y) * pow(1.0 - vUv.y, 1.35);

          // Crisp diagonal desert dust streaks inside the volumetric shaft
          float streak = 0.50 + 0.50 * sin(vUv.x * 31.4159 + uTime * 0.55) * cos(vUv.y * 8.0 - uTime * 0.9);
          float alpha = edge * verticalFade * streak * uIntensity;

          gl_FragColor = vec4(uColor * (1.45 * alpha), alpha);
        }
      `,
    });

    const poolMat = new THREE.ShaderMaterial({
      uniforms: this.poolUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uIntensity;
        uniform float uTime;
        varying vec2 vUv;

        void main() {
          vec2 d = (vUv - 0.5) * 2.0;
          float r2 = dot(d, d);
          float falloff = exp(-r2 * 2.6) * smoothstep(1.0, 0.25, sqrt(r2));
          float shimmer = 0.85 + 0.15 * sin(vUv.x * 16.0 + uTime * 1.4) * cos(vUv.y * 16.0 - uTime * 0.9);
          float alpha = falloff * shimmer * uIntensity;
          gl_FragColor = vec4(uColor * alpha, alpha);
        }
      `,
    });

    const shaftLength = 22.0;
    const shaftGeo = new THREE.CylinderGeometry(0.55, 2.75, shaftLength, 20, 1, true);
    // Shift geometry so local y=0 is bottom (ground contact) and y=shaftLength is top
    shaftGeo.translate(0, shaftLength * 0.5, 0);

    const poolGeo = new THREE.CircleGeometry(2.85, 24);
    poolGeo.rotateX(-Math.PI / 2);

    const up = new THREE.Vector3(0, 1, 0);
    const beamQuat = new THREE.Quaternion().setFromUnitVectors(up, this.sunDirection);

    const positions = [-1.5, 6.5, 14.5, 23.0, 32.0];
    positions.forEach((bx, idx) => {
      const shaft = new THREE.Mesh(shaftGeo, shaftMat);
      const zOffset = (idx % 2 === 0 ? -0.3 : 0.45);
      shaft.position.set(bx, 0.01, zOffset);
      shaft.quaternion.copy(beamQuat);
      shaft.scale.set(0.85 + (idx % 3) * 0.2, 1.0, 0.85 + (idx % 3) * 0.2);
      this.group.add(shaft);

      const pool = new THREE.Mesh(poolGeo, poolMat);
      pool.position.set(bx, 0.018, zOffset);
      pool.scale.set(1.15, 1.0, 0.82);
      this.group.add(pool);

      this.shafts.push({
        mesh: shaft,
        pool,
        baseX: bx,
        speed: 0.14 + (idx % 2) * 0.04,
        phase: idx * 1.4,
      });
    });
  }

  public update(delta: number, currentSpeed: number, sunColorHex: number, intensity: number) {
    if (!Number.isFinite(delta) || delta <= 0) return;

    this.shaftUniforms.uTime.value += delta;
    this.poolUniforms.uTime.value += delta;
    this.shaftUniforms.uColor.value.setHex(sunColorHex);
    this.poolUniforms.uColor.value.setHex(sunColorHex);
    this.shaftUniforms.uIntensity.value = intensity * 1.10;
    this.poolUniforms.uIntensity.value = intensity * 1.15;

    for (const s of this.shafts) {
      const move = currentSpeed * s.speed * delta;
      s.mesh.position.x -= move;
      s.pool.position.x = s.mesh.position.x;

      if (s.mesh.position.x < -12.0) {
        s.mesh.position.x += 48.0;
        s.pool.position.x = s.mesh.position.x;
      }
    }
  }

  public reset() {
    for (const s of this.shafts) {
      s.mesh.position.x = s.baseX;
      s.pool.position.x = s.baseX;
    }
  }
}
