import * as THREE from 'three';
import type { BiomeId, DamageType, EnemyDefinition } from '../types';

export const ELEMENT_COLORS: Record<DamageType, number> = {
  fire: 0xff6b2b,
  ice: 0x38bdf8,
  electric: 0xfacc15,
  earth: 0xa16207,
  general: 0xa855f7,
  chaos: 0xec4899,
};

export interface BiomePalette {
  bg: number;
  fog: number;
  hemiSky: number;
  hemiGround: number;
  keyLight: number;
  keyIntensity: number;
  accentLight: number;
  accentIntensity: number;
  cssBg: string;
}

export const BIOME_PALETTES: Record<BiomeId, BiomePalette> = {
  courtyard: {
    bg: 0x0f172a,
    fog: 0x0f172a,
    hemiSky: 0x93c5fd,
    hemiGround: 0x1e293b,
    keyLight: 0xffedd5,
    keyIntensity: 2.1,
    accentLight: 0xf97316,
    accentIntensity: 1.4,
    cssBg: 'linear-gradient(180deg, #131c31 0%, #0f172a 60%, #1c1917 100%)',
  },
  frostspire: {
    bg: 0x081726,
    fog: 0x081726,
    hemiSky: 0xbae6fd,
    hemiGround: 0x0f2942,
    keyLight: 0xe0f2fe,
    keyIntensity: 2.3,
    accentLight: 0x22d3ee,
    accentIntensity: 1.5,
    cssBg: 'linear-gradient(180deg, #0b2440 0%, #081726 60%, #0b192c 100%)',
  },
  astral_sanctum: {
    bg: 0x090717,
    fog: 0x090717,
    hemiSky: 0xc4b5fd,
    hemiGround: 0x1e1b4b,
    keyLight: 0xfef3c7,
    keyIntensity: 2.0,
    accentLight: 0xfbbf24,
    accentIntensity: 1.35,
    cssBg: 'linear-gradient(180deg, #181038 0%, #090717 62%, #05040d 100%)',
  },
};

/**
 * Deterministic isometric positions for Wizard (left-front) and 1-3 enemies (right-rear).
 * Separated along the camera's screen-X axis (x - z) so projected Intent Badges never overlap
 * on 430px portrait phones.
 */
export const WIZARD_WORLD_POS = new THREE.Vector3(-1.95, 0, 1.55);

export function getEnemyPositions(count: number): THREE.Vector3[] {
  if (count <= 1) {
    return [new THREE.Vector3(1.55, 0, -1.65)];
  }
  if (count === 2) {
    return [new THREE.Vector3(0.15, 0, -1.55), new THREE.Vector3(2.15, 0, -1.95)];
  }
  return [
    new THREE.Vector3(-0.85, 0, -1.25),
    new THREE.Vector3(1.05, 0, -1.25),
    new THREE.Vector3(1.7, 0, -3.0),
  ];
}

export interface ArenaBuild {
  group: THREE.Group;
  flames: THREE.Mesh[];
  crystals: THREE.Mesh[];
  clockRings: THREE.Object3D[];
  torchLights: THREE.PointLight[];
}

export interface MaterialFlashEntry {
  mat: THREE.MeshStandardMaterial;
  baseHex: number;
  baseIntensity: number;
}

export interface WizardRig {
  group: THREE.Group;
  body: THREE.Group;
  staffGroup: THREE.Group;
  staffOrb: THREE.Mesh;
  staffOrbMat: THREE.MeshStandardMaterial;
  staffHalo: THREE.Mesh;
  shieldShell: THREE.Mesh;
  shieldRing: THREE.Mesh;
  shieldDomeFlash: THREE.Mesh;
  hatGroup: THREE.Group;
  bodyMats: MaterialFlashEntry[];
}

export interface EnemyRig {
  group: THREE.Group;
  body: THREE.Group;
  hitbox: THREE.Mesh;
  coreMesh: THREE.Mesh | null;
  crownOrRings: THREE.Object3D[];
  shieldShell: THREE.Mesh;
  freezeBlock: THREE.Mesh;
  enrageRing: THREE.Mesh;
  markedReticle: THREE.Mesh;
  targetRing: THREE.Mesh;
  burnHalo: THREE.Mesh;
  badgeHeight: number;
  baseScale: number;
  bodyMats: MaterialFlashEntry[];
}

function stdMat(
  color: number,
  roughness = 0.72,
  metalness = 0.12,
  emissive = 0x000000,
  emissiveIntensity = 0,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    emissive,
    emissiveIntensity,
  });
}

function addContactShadow(parent: THREE.Object3D, radius: number, opacity = 0.38): THREE.Mesh {
  const geo = new THREE.CircleGeometry(radius, 20);
  const mat = new THREE.MeshBasicMaterial({
    color: 0x020617,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  const shadow = new THREE.Mesh(geo, mat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  parent.add(shadow);
  return shadow;
}

/** Disposes all geometries & materials inside an Object3D subtree cleanly. */
export function disposeObject3D(root: THREE.Object3D): void {
  const seenGeos = new Set<THREE.BufferGeometry>();
  const seenMats = new Set<THREE.Material>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !seenGeos.has(mesh.geometry)) {
      seenGeos.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      for (const m of mat) {
        if (!seenMats.has(m)) {
          seenMats.add(m);
          m.dispose();
        }
      }
    } else if (mat && !seenMats.has(mat)) {
      seenMats.add(mat);
      mat.dispose();
    }
  });
}

/** Builds one of the 3 themed procedural isometric battle arenas. */
export function buildBiomeArena(biome: BiomeId): ArenaBuild {
  const group = new THREE.Group();
  const flames: THREE.Mesh[] = [];
  const crystals: THREE.Mesh[] = [];
  const clockRings: THREE.Object3D[] = [];
  const torchLights: THREE.PointLight[] = [];

  if (biome === 'courtyard') {
    // Base stepped mossy stone plinth
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(8.6, 0.9, 8.2),
      stdMat(0x27303d, 0.9, 0.08),
    );
    base.position.set(0.2, -0.5, -0.4);
    group.add(base);

    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(8.9, 0.18, 8.5),
      stdMat(0x3f4a5a, 0.85, 0.12),
    );
    trim.position.set(0.2, -0.09, -0.4);
    group.add(trim);

    // Ruined stone slab tiles
    const slabMatA = stdMat(0x475569, 0.88, 0.06);
    const slabMatB = stdMat(0x3b4757, 0.92, 0.05);
    const mossMat = stdMat(0x3f6212, 0.95, 0.02);
    for (let x = -3; x <= 3; x += 1) {
      for (let z = -3; z <= 3; z += 1) {
        const checker = (x + z) & 1;
        const slab = new THREE.Mesh(
          new THREE.BoxGeometry(0.96, 0.12, 0.96),
          checker ? slabMatA : slabMatB,
        );
        const jitterY = Math.sin(x * 2.1 + z * 1.7) * 0.025;
        slab.position.set(x * 1.05 + 0.2, -0.02 + jitterY, z * 1.05 - 0.5);
        group.add(slab);

        if ((x * 7 + z * 13) % 5 === 0) {
          const moss = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.06, 0.28), mossMat);
          moss.position.set(
            x * 1.05 + 0.45,
            0.05 + jitterY,
            z * 1.05 - 0.25,
          );
          group.add(moss);
        }
      }
    }

    // Subtle arcane floor circle
    const inlay = new THREE.Mesh(
      new THREE.RingGeometry(1.15, 1.32, 32),
      new THREE.MeshBasicMaterial({
        color: 0x64748b,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
      }),
    );
    inlay.rotation.x = -Math.PI / 2;
    inlay.position.set(-1.95, 0.055, 1.55);
    group.add(inlay);

    // Broken stone pillars along rear edges
    const pillarPositions: Array<[number, number, number]> = [
      [-3.4, -3.6, 2.5],
      [-0.8, -3.9, 1.6],
      [3.6, -3.5, 2.9],
      [-3.7, -0.5, 1.3],
    ];
    for (const [px, pz, h] of pillarPositions) {
      const col = new THREE.Mesh(
        new THREE.CylinderGeometry(0.3, 0.36, h, 8),
        stdMat(0x525f70, 0.88, 0.08),
      );
      col.position.set(px, h / 2 - 0.05, pz);
      group.add(col);
      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(0.76, 0.18, 0.76),
        stdMat(0x64748b, 0.82, 0.1),
      );
      cap.position.set(px, 0.05, pz);
      group.add(cap);
    }

    // Warm standing braziers with animated flame cones
    const brazierPos: Array<[number, number]> = [
      [-3.25, 0.3],
      [-2.1, -3.55],
      [3.35, -1.45],
    ];
    for (const [bx, bz] of brazierPos) {
      const stand = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.28, 0.9, 6),
        stdMat(0x334155, 0.55, 0.55),
      );
      stand.position.set(bx, 0.45, bz);
      group.add(stand);

      const bowl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.3, 0.16, 0.22, 6),
        stdMat(0x1f2937, 0.45, 0.7),
      );
      bowl.position.set(bx, 0.95, bz);
      group.add(bowl);

      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.19, 0.52, 6),
        new THREE.MeshBasicMaterial({ color: 0xfb923c }),
      );
      flame.position.set(bx, 1.25, bz);
      group.add(flame);
      flames.push(flame);

      const innerFlame = new THREE.Mesh(
        new THREE.ConeGeometry(0.1, 0.32, 5),
        new THREE.MeshBasicMaterial({ color: 0xfef08a }),
      );
      innerFlame.position.set(0, -0.06, 0);
      flame.add(innerFlame);
    }

    const warmLight = new THREE.PointLight(0xf97316, 2.2, 9);
    warmLight.position.set(-2.6, 1.8, -1.5);
    group.add(warmLight);
    torchLights.push(warmLight);
  } else if (biome === 'frostspire') {
    // Deep frosted cavern dais
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(5.1, 4.4, 1.2, 8),
      stdMat(0x0e2c44, 0.55, 0.25),
    );
    base.position.set(0.2, -0.64, -0.6);
    base.rotation.y = Math.PI / 8;
    group.add(base);

    const iceTop = new THREE.Mesh(
      new THREE.CylinderGeometry(4.85, 5.05, 0.16, 8),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        roughness: 0.22,
        metalness: 0.18,
        transparent: true,
        opacity: 0.65,
      }),
    );
    iceTop.position.set(0.2, -0.02, -0.6);
    iceTop.rotation.y = Math.PI / 8;
    group.add(iceTop);

    // Inner snow/frost slabs
    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(1.1, 1.26, 24),
      new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      }),
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.set(-1.95, 0.08, 1.55);
    group.add(innerRing);

    const snowMat = stdMat(0xcbe8fa, 0.85, 0.05);
    for (let i = 0; i < 6; i += 1) {
      const ang = (i / 6) * Math.PI * 2;
      const patch = new THREE.Mesh(
        new THREE.CylinderGeometry(0.95, 1.05, 0.08, 7),
        snowMat,
      );
      patch.position.set(Math.cos(ang) * 2.1 + 0.3, 0.05, Math.sin(ang) * 1.9 - 0.7);
      group.add(patch);
    }

    // Tall jagged cyan crystal spires around the rear cavern rim
    const crystalDefs: Array<[number, number, number, number, number]> = [
      [-3.3, -3.1, 2.7, 0.42, 0.15],
      [-2.1, -3.8, 1.9, 0.32, -0.18],
      [-0.2, -4.1, 3.1, 0.48, 0.08],
      [1.9, -4.2, 2.2, 0.36, -0.14],
      [3.5, -2.9, 2.8, 0.4, 0.2],
      [3.7, -0.8, 1.6, 0.28, -0.12],
      [-3.8, -0.3, 1.5, 0.3, 0.18],
    ];
    for (const [cx, cz, h, r, tilt] of crystalDefs) {
      const shard = new THREE.Mesh(
        new THREE.ConeGeometry(r, h, 5),
        new THREE.MeshStandardMaterial({
          color: 0x22d3ee,
          emissive: 0x0284c7,
          emissiveIntensity: 0.45,
          roughness: 0.15,
          metalness: 0.25,
          transparent: true,
          opacity: 0.88,
        }),
      );
      shard.position.set(cx, h / 2 - 0.15, cz);
      shard.rotation.z = tilt;
      shard.rotation.x = tilt * 0.6;
      group.add(shard);
      crystals.push(shard);
    }

    const iceGlow = new THREE.PointLight(0x22d3ee, 2.4, 11);
    iceGlow.position.set(0.5, 2.2, -3.2);
    group.add(iceGlow);
    torchLights.push(iceGlow);
  } else {
    // Astral Void Sanctum — dark obsidian platform + golden clockwork rings
    const voidBase = new THREE.Mesh(
      new THREE.CylinderGeometry(4.7, 3.9, 0.85, 8),
      stdMat(0x0f0c20, 0.32, 0.65),
    );
    voidBase.position.set(0.2, -0.46, -0.6);
    voidBase.rotation.y = Math.PI / 8;
    group.add(voidBase);

    const goldRim = new THREE.Mesh(
      new THREE.TorusGeometry(4.72, 0.08, 8, 8),
      stdMat(0xfbbf24, 0.28, 0.9, 0x92400e, 0.35),
    );
    goldRim.rotation.x = Math.PI / 2;
    goldRim.rotation.z = Math.PI / 8;
    goldRim.position.set(0.2, -0.02, -0.6);
    group.add(goldRim);

    // Compass rings inlaid on obsidian surface
    const compassA = new THREE.Mesh(
      new THREE.RingGeometry(2.4, 2.55, 48),
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
      }),
    );
    compassA.rotation.x = -Math.PI / 2;
    compassA.position.set(0.2, 0.015, -0.6);
    group.add(compassA);

    const compassB = new THREE.Mesh(
      new THREE.RingGeometry(1.15, 1.24, 32),
      new THREE.MeshBasicMaterial({
        color: 0xa78bfa,
        transparent: true,
        opacity: 0.6,
        side: THREE.DoubleSide,
      }),
    );
    compassB.rotation.x = -Math.PI / 2;
    compassB.position.set(-1.95, 0.02, 1.55);
    group.add(compassB);

    // Giant tilted rotating golden clockwork rings framing the void behind the arena
    const outerClock = new THREE.Group();
    outerClock.position.set(0.5, 2.0, -3.2);
    const ringMeshA = new THREE.Mesh(
      new THREE.TorusGeometry(2.9, 0.07, 10, 48),
      stdMat(0xfbbf24, 0.25, 0.92, 0xb45309, 0.4),
    );
    outerClock.add(ringMeshA);
    // Clockwork gear teeth nodes
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2;
      const tooth = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.34, 0.12),
        stdMat(0xd97706, 0.3, 0.88, 0x78350f, 0.25),
      );
      tooth.position.set(Math.cos(a) * 2.9, Math.sin(a) * 2.9, 0);
      tooth.rotation.z = a + Math.PI / 2;
      outerClock.add(tooth);
    }
    outerClock.rotation.set(0.2, -0.6, 0.1);
    group.add(outerClock);
    clockRings.push(outerClock);

    const innerClock = new THREE.Group();
    innerClock.position.set(0.5, 2.0, -3.2);
    const ringMeshB = new THREE.Mesh(
      new THREE.TorusGeometry(2.15, 0.055, 8, 36),
      stdMat(0xa78bfa, 0.25, 0.8, 0x6d28d9, 0.55),
    );
    innerClock.add(ringMeshB);
    innerClock.rotation.set(-0.3, -0.5, 0.4);
    group.add(innerClock);
    clockRings.push(innerClock);

    // Floating obsidian shards around perimeter
    const shardCoords: Array<[number, number, number]> = [
      [-3.7, 1.3, -2.5],
      [3.9, 1.8, -1.6],
      [-2.8, 2.2, -3.4],
      [3.2, 0.9, 0.8],
    ];
    for (const [sx, sy, sz] of shardCoords) {
      const ob = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.32, 0),
        stdMat(0x312e81, 0.25, 0.75, 0x4c1d95, 0.35),
      );
      ob.scale.set(0.7, 1.8, 0.7);
      ob.position.set(sx, sy, sz);
      group.add(ob);
      crystals.push(ob);
    }

    const goldGlow = new THREE.PointLight(0xfbbf24, 2.2, 10);
    goldGlow.position.set(0.5, 2.2, -2.6);
    group.add(goldGlow);
    torchLights.push(goldGlow);
  }

  return { group, flames, crystals, clockRings, torchLights };
}

/** Builds the stylized player Wizard rig with toggleable floating shield ring. */
export function buildWizardRig(): WizardRig {
  const group = new THREE.Group();
  addContactShadow(group, 0.78, 0.42);

  const body = new THREE.Group();
  group.add(body);

  // Flowing indigo cloak base
  const cloak = new THREE.Mesh(
    new THREE.ConeGeometry(0.56, 1.25, 10),
    stdMat(0x4338ca, 0.72, 0.15, 0x1e1b4b, 0.2),
  );
  cloak.position.y = 0.62;
  body.add(cloak);

  // Gold cloak trim collar
  const trim = new THREE.Mesh(
    new THREE.TorusGeometry(0.28, 0.055, 8, 16),
    stdMat(0xfbbf24, 0.3, 0.85, 0x92400e, 0.2),
  );
  trim.rotation.x = Math.PI / 2;
  trim.position.y = 1.12;
  body.add(trim);

  // Head silhouette with warm glowing eyes
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.25, 12, 10),
    stdMat(0x1e1b4b, 0.6, 0.1),
  );
  head.position.y = 1.32;
  body.add(head);

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.042, 6, 6), eyeMat);
  eyeL.position.set(0.11, 1.34, -0.18);
  const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.042, 6, 6), eyeMat);
  eyeR.position.set(0.2, 1.34, -0.1);
  body.add(eyeL, eyeR);

  // Pointed wizard hat with brim & band
  const hatGroup = new THREE.Group();
  hatGroup.position.y = 1.48;
  const brim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.56, 0.6, 0.06, 14),
    stdMat(0x312e81, 0.7, 0.15),
  );
  hatGroup.add(brim);
  const hatBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.27, 0.3, 0.1, 12),
    stdMat(0xf59e0b, 0.3, 0.85),
  );
  hatBand.position.y = 0.08;
  hatGroup.add(hatBand);
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(0.29, 0.78, 12),
    stdMat(0x3730a3, 0.68, 0.15, 0x312e81, 0.18),
  );
  cone.position.set(-0.04, 0.44, 0.03);
  cone.rotation.z = 0.14;
  hatGroup.add(cone);
  body.add(hatGroup);

  // Staff held toward right-rear enemies
  const staffGroup = new THREE.Group();
  staffGroup.position.set(0.42, 0.88, -0.34);
  staffGroup.rotation.z = -0.18;
  staffGroup.rotation.x = -0.12;
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.048, 1.75, 8),
    stdMat(0x78350f, 0.75, 0.2),
  );
  staffGroup.add(shaft);
  const crown = new THREE.Mesh(
    new THREE.TorusGeometry(0.14, 0.028, 6, 12),
    stdMat(0xfbbf24, 0.25, 0.9),
  );
  crown.position.y = 0.86;
  staffGroup.add(crown);
  const staffOrbMat = new THREE.MeshStandardMaterial({
    color: 0xa855f7,
    emissive: 0x7c3aed,
    emissiveIntensity: 1.5,
    roughness: 0.15,
    metalness: 0.2,
  });
  const staffOrb = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.17, 1),
    staffOrbMat,
  );
  staffOrb.position.y = 0.94;
  staffGroup.add(staffOrb);
  const staffHalo = new THREE.Mesh(
    new THREE.TorusGeometry(0.26, 0.022, 6, 20),
    new THREE.MeshBasicMaterial({ color: 0xddd6fe, transparent: true, opacity: 0.8 }),
  );
  staffHalo.position.y = 0.94;
  staffHalo.rotation.x = Math.PI / 3;
  staffGroup.add(staffHalo);
  body.add(staffGroup);

  // Floating shield shell & orbiting runic ring (visible only when wizardShield > 0)
  const shieldShell = new THREE.Mesh(
    new THREE.SphereGeometry(0.95, 16, 12),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.16,
      wireframe: true,
      depthWrite: false,
    }),
  );
  shieldShell.position.y = 1.0;
  shieldShell.visible = false;
  group.add(shieldShell);

  const shieldRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.02, 0.045, 8, 28),
    new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.85,
    }),
  );
  shieldRing.rotation.x = Math.PI / 2;
  shieldRing.position.y = 0.75;
  shieldRing.visible = false;
  group.add(shieldRing);

  const shieldDomeFlash = new THREE.Mesh(
    new THREE.SphereGeometry(1.12, 18, 14),
    new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  );
  shieldDomeFlash.position.y = 1.02;
  shieldDomeFlash.visible = false;
  group.add(shieldDomeFlash);

  const bodyMats: MaterialFlashEntry[] = [];
  const seenMats = new Set<THREE.MeshStandardMaterial>();
  body.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (
      m.material instanceof THREE.MeshStandardMaterial &&
      m.material !== staffOrbMat &&
      !seenMats.has(m.material)
    ) {
      seenMats.add(m.material);
      bodyMats.push({
        mat: m.material,
        baseHex: m.material.emissive.getHex(),
        baseIntensity: m.material.emissiveIntensity,
      });
    }
  });

  return {
    group,
    body,
    staffGroup,
    staffOrb,
    staffOrbMat,
    staffHalo,
    shieldShell,
    shieldRing,
    shieldDomeFlash,
    hatGroup,
    bodyMats,
  };
}

function addBossCrown(parent: THREE.Object3D, y: number, color: number, radius = 0.45): THREE.Group {
  const crown = new THREE.Group();
  crown.position.y = y;
  const band = new THREE.Mesh(
    new THREE.TorusGeometry(radius, 0.055, 6, 16),
    stdMat(color, 0.25, 0.88, color, 0.4),
  );
  band.rotation.x = Math.PI / 2;
  crown.add(band);
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    const spike = new THREE.Mesh(
      new THREE.ConeGeometry(0.08, 0.34, 4),
      stdMat(color, 0.25, 0.9, color, 0.45),
    );
    spike.position.set(Math.cos(a) * radius, 0.18, Math.sin(a) * radius);
    crown.add(spike);
  }
  parent.add(crown);
  return crown;
}

/** Builds a distinct procedural silhouette for any of the 21 enemy IDs. */
export function buildEnemyRig(def: EnemyDefinition, uid: string): EnemyRig {
  const group = new THREE.Group();
  group.userData = { enemyUid: uid };

  const baseScale = def.rank === 'boss' ? 1.24 : def.rank === 'elite' ? 1.08 : 0.96;
  const body = new THREE.Group();
  body.scale.setScalar(baseScale);
  group.add(body);

  let coreMesh: THREE.Mesh | null = null;
  const crownOrRings: THREE.Object3D[] = [];
  let badgeHeight = def.rank === 'boss' ? 3.25 : def.rank === 'elite' ? 2.6 : 1.95;

  const addCore = (pos: [number, number, number], r: number, color: number) => {
    const m = new THREE.Mesh(
      new THREE.OctahedronGeometry(r, 1),
      new THREE.MeshBasicMaterial({ color }),
    );
    m.position.set(pos[0], pos[1], pos[2]);
    body.add(m);
    coreMesh = m;
    return m;
  };

  switch (def.id) {
    // ── Stage 1: Courtyard ─────────────────────────────────────────────
    case 'enemy_rubble_imp': {
      const torso = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.42, 0),
        stdMat(0x64748b, 0.9, 0.05),
      );
      torso.position.y = 0.5;
      body.add(torso);
      const mossCap = new THREE.Mesh(
        new THREE.ConeGeometry(0.32, 0.28, 6),
        stdMat(0x4d7c0f, 0.95, 0.02),
      );
      mossCap.position.y = 0.92;
      body.add(mossCap);
      const eyeMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
      const eL = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), eyeMat);
      eL.position.set(-0.28, 0.58, 0.24);
      const eR = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), eyeMat);
      eR.position.set(-0.14, 0.58, 0.34);
      body.add(eL, eR);
      badgeHeight = 1.65;
      break;
    }

    case 'enemy_cinder_hound': {
      const torso = new THREE.Mesh(
        new THREE.BoxGeometry(0.86, 0.42, 0.42),
        stdMat(0x292524, 0.75, 0.2, 0x9a3412, 0.4),
      );
      torso.position.y = 0.56;
      body.add(torso);
      const snout = new THREE.Mesh(
        new THREE.ConeGeometry(0.24, 0.48, 5),
        stdMat(0x44403c, 0.7, 0.25, 0xea580c, 0.35),
      );
      snout.rotation.z = Math.PI / 2;
      snout.position.set(-0.56, 0.68, 0);
      body.add(snout);
      for (let i = 0; i < 3; i += 1) {
        const ridge = new THREE.Mesh(
          new THREE.ConeGeometry(0.09, 0.28, 4),
          new THREE.MeshBasicMaterial({ color: 0xf97316 }),
        );
        ridge.position.set(-0.2 + i * 0.24, 0.88, 0);
        body.add(ridge);
      }
      for (const [lx, lz] of [
        [-0.28, -0.14],
        [-0.28, 0.14],
        [0.28, -0.14],
        [0.28, 0.14],
      ]) {
        const leg = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, 0.38, 0.14),
          stdMat(0x1c1917, 0.8, 0.2),
        );
        leg.position.set(lx, 0.2, lz);
        body.add(leg);
      }
      badgeHeight = 1.6;
      break;
    }

    case 'enemy_crag_beetle': {
      const shell = new THREE.Mesh(
        new THREE.SphereGeometry(0.55, 8, 6),
        stdMat(0x475569, 0.65, 0.35),
      );
      shell.scale.set(1.15, 0.72, 0.92);
      shell.position.y = 0.46;
      body.add(shell);
      const hornL = new THREE.Mesh(
        new THREE.ConeGeometry(0.09, 0.42, 4),
        stdMat(0xd97706, 0.4, 0.45),
      );
      hornL.rotation.z = Math.PI / 2.6;
      hornL.position.set(-0.68, 0.38, 0.18);
      const hornR = hornL.clone();
      hornR.position.z = -0.18;
      body.add(hornL, hornR);
      badgeHeight = 1.55;
      break;
    }

    case 'enemy_runic_acolyte': {
      const robe = new THREE.Mesh(
        new THREE.ConeGeometry(0.46, 1.28, 8),
        stdMat(0x581c87, 0.72, 0.2),
      );
      robe.position.y = 0.72;
      body.add(robe);
      const hood = new THREE.Mesh(
        new THREE.ConeGeometry(0.28, 0.48, 7),
        stdMat(0x3b0764, 0.7, 0.18),
      );
      hood.position.y = 1.48;
      body.add(hood);
      const glyph = new THREE.Mesh(
        new THREE.TorusGeometry(0.32, 0.035, 6, 6),
        new THREE.MeshBasicMaterial({ color: 0xfbbf24 }),
      );
      glyph.position.set(-0.48, 1.15, 0.22);
      body.add(glyph);
      crownOrRings.push(glyph);
      badgeHeight = 2.05;
      break;
    }

    case 'enemy_magma_warder': {
      const torso = new THREE.Mesh(
        new THREE.BoxGeometry(0.92, 1.1, 0.72),
        stdMat(0x1c1917, 0.55, 0.55, 0x7c2d12, 0.3),
      );
      torso.position.y = 0.96;
      body.add(torso);
      const helm = new THREE.Mesh(
        new THREE.CylinderGeometry(0.26, 0.34, 0.46, 6),
        stdMat(0x292524, 0.45, 0.65),
      );
      helm.position.y = 1.72;
      body.add(helm);
      const paulL = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.44, 0.62),
        stdMat(0x44403c, 0.5, 0.6),
      );
      paulL.position.set(-0.6, 1.32, 0);
      const paulR = paulL.clone();
      paulR.position.x = 0.6;
      body.add(paulL, paulR);
      addCore([-0.08, 1.0, 0.38], 0.22, 0xfb923c);
      badgeHeight = 2.55;
      break;
    }

    case 'enemy_ironbound_golem': {
      const chest = new THREE.Mesh(
        new THREE.BoxGeometry(1.12, 1.02, 0.78),
        stdMat(0x475569, 0.45, 0.75),
      );
      chest.position.y = 1.08;
      body.add(chest);
      const fistL = new THREE.Mesh(
        new THREE.BoxGeometry(0.46, 0.52, 0.46),
        stdMat(0x334155, 0.4, 0.8),
      );
      fistL.position.set(-0.78, 0.72, 0.14);
      const fistR = fistL.clone();
      fistR.position.set(0.78, 0.72, -0.14);
      body.add(fistL, fistR);
      const head = new THREE.Mesh(
        new THREE.BoxGeometry(0.44, 0.36, 0.42),
        stdMat(0x64748b, 0.4, 0.82),
      );
      head.position.y = 1.74;
      body.add(head);
      addCore([0, 1.12, 0.4], 0.2, 0xfacc15);
      badgeHeight = 2.55;
      break;
    }

    case 'enemy_obsidian_monarch': {
      const mantle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.76, 0.92, 1.48, 8),
        stdMat(0x18181b, 0.4, 0.7, 0x7c2d12, 0.28),
      );
      mantle.position.y = 0.88;
      body.add(mantle);
      const chest = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.68, 0),
        stdMat(0x27272a, 0.35, 0.75),
      );
      chest.position.y = 1.56;
      body.add(chest);
      const hornL = new THREE.Mesh(
        new THREE.ConeGeometry(0.14, 0.72, 5),
        stdMat(0xf97316, 0.3, 0.65, 0xea580c, 0.55),
      );
      hornL.position.set(-0.42, 2.25, 0.1);
      hornL.rotation.z = 0.45;
      const hornR = hornL.clone();
      hornR.position.set(0.42, 2.25, -0.1);
      hornR.rotation.z = -0.45;
      body.add(hornL, hornR);
      crownOrRings.push(addBossCrown(body, 2.08, 0xf97316, 0.48));
      addCore([-0.05, 1.4, 0.52], 0.26, 0xfb923c);
      badgeHeight = 3.35;
      break;
    }

    // ── Stage 2: Frostspire ────────────────────────────────────────────
    case 'enemy_rime_wisp': {
      const lantern = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.38, 1),
        new THREE.MeshStandardMaterial({
          color: 0xbae6fd,
          emissive: 0x38bdf8,
          emissiveIntensity: 0.9,
          roughness: 0.15,
          transparent: true,
          opacity: 0.9,
        }),
      );
      lantern.position.y = 1.1;
      body.add(lantern);
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.56, 0.032, 6, 18),
        new THREE.MeshBasicMaterial({ color: 0x7dd3fc }),
      );
      halo.position.y = 1.1;
      halo.rotation.x = Math.PI / 2.5;
      body.add(halo);
      crownOrRings.push(halo);
      badgeHeight = 1.9;
      break;
    }

    case 'enemy_volt_bat': {
      const core = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.28, 0),
        stdMat(0x0284c7, 0.4, 0.5, 0x38bdf8, 0.4),
      );
      core.position.y = 1.25;
      body.add(core);
      const wingL = new THREE.Mesh(
        new THREE.ConeGeometry(0.32, 0.92, 4),
        stdMat(0x22d3ee, 0.35, 0.45, 0xfacc15, 0.3),
      );
      wingL.rotation.z = Math.PI / 2.2;
      wingL.position.set(-0.56, 1.32, 0.08);
      const wingR = wingL.clone();
      wingR.rotation.z = -Math.PI / 2.2;
      wingR.position.set(0.56, 1.32, -0.08);
      body.add(wingL, wingR);
      addCore([0, 1.25, 0.25], 0.12, 0xfef08a);
      badgeHeight = 1.95;
      break;
    }

    case 'enemy_glacier_lurker': {
      const hulk = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.56, 0),
        stdMat(0x0ea5e9, 0.3, 0.35, 0x0369a1, 0.25),
      );
      hulk.scale.set(1.2, 0.78, 0.95);
      hulk.position.y = 0.52;
      body.add(hulk);
      for (let i = 0; i < 4; i += 1) {
        const sp = new THREE.Mesh(
          new THREE.ConeGeometry(0.14, 0.58, 4),
          stdMat(0xe0f2fe, 0.18, 0.25, 0x38bdf8, 0.4),
        );
        sp.position.set(-0.32 + i * 0.22, 0.95 + (i % 2) * 0.12, -0.08);
        sp.rotation.z = -0.15 + i * 0.1;
        body.add(sp);
      }
      badgeHeight = 1.75;
      break;
    }

    case 'enemy_storm_chanter': {
      const cloak = new THREE.Mesh(
        new THREE.ConeGeometry(0.45, 1.32, 8),
        stdMat(0x0c4a6e, 0.65, 0.25, 0x0284c7, 0.2),
      );
      cloak.position.y = 0.85;
      body.add(cloak);
      const mask = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.24, 0),
        stdMat(0xbae6fd, 0.3, 0.5),
      );
      mask.position.y = 1.62;
      body.add(mask);
      const staff = new THREE.Mesh(
        new THREE.CylinderGeometry(0.035, 0.035, 1.6, 6),
        stdMat(0x7dd3fc, 0.3, 0.7),
      );
      staff.position.set(-0.52, 1.15, 0.15);
      body.add(staff);
      addCore([-0.52, 1.98, 0.15], 0.15, 0xfacc15);
      badgeHeight = 2.3;
      break;
    }

    case 'enemy_cryo_executioner': {
      const armor = new THREE.Mesh(
        new THREE.BoxGeometry(0.76, 1.32, 0.56),
        stdMat(0x1e3a5f, 0.4, 0.7, 0x0284c7, 0.22),
      );
      armor.position.y = 1.02;
      body.add(armor);
      const helm = new THREE.Mesh(
        new THREE.ConeGeometry(0.28, 0.56, 5),
        stdMat(0xe0f2fe, 0.25, 0.55),
      );
      helm.position.y = 1.92;
      body.add(helm);
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 1.65, 0.09),
        stdMat(0x7dd3fc, 0.15, 0.4, 0x38bdf8, 0.6),
      );
      blade.position.set(-0.68, 1.05, 0.2);
      blade.rotation.z = 0.25;
      body.add(blade);
      addCore([0, 1.25, 0.32], 0.18, 0x38bdf8);
      badgeHeight = 2.65;
      break;
    }

    case 'enemy_tempest_spire': {
      const pylon = new THREE.Mesh(
        new THREE.ConeGeometry(0.42, 2.0, 6),
        stdMat(0x0369a1, 0.28, 0.65, 0x0284c7, 0.45),
      );
      pylon.position.y = 1.32;
      body.add(pylon);
      const r1 = new THREE.Mesh(
        new THREE.TorusGeometry(0.66, 0.04, 6, 20),
        new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
      );
      r1.position.y = 1.2;
      r1.rotation.x = Math.PI / 2.2;
      body.add(r1);
      crownOrRings.push(r1);
      addCore([0, 2.38, 0], 0.22, 0xfef08a);
      badgeHeight = 2.85;
      break;
    }

    case 'enemy_glacial_stormweaver': {
      const mantle = new THREE.Mesh(
        new THREE.ConeGeometry(0.72, 1.85, 9),
        stdMat(0x075985, 0.42, 0.4, 0x0284c7, 0.32),
      );
      mantle.position.y = 1.02;
      body.add(mantle);
      const head = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.36, 1),
        stdMat(0xe0f2fe, 0.2, 0.5, 0x38bdf8, 0.45),
      );
      head.position.y = 2.1;
      body.add(head);
      const stormRingA = new THREE.Mesh(
        new THREE.TorusGeometry(1.05, 0.045, 8, 28),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
      );
      stormRingA.position.y = 1.4;
      stormRingA.rotation.x = Math.PI / 2.4;
      const stormRingB = new THREE.Mesh(
        new THREE.TorusGeometry(0.86, 0.038, 8, 24),
        new THREE.MeshBasicMaterial({ color: 0xfde047 }),
      );
      stormRingB.position.y = 1.65;
      stormRingB.rotation.y = Math.PI / 3;
      body.add(stormRingA, stormRingB);
      crownOrRings.push(stormRingA, stormRingB, addBossCrown(body, 2.38, 0x7dd3fc, 0.4));
      addCore([0, 1.5, 0.52], 0.24, 0x22d3ee);
      badgeHeight = 3.55;
      break;
    }

    // ── Stage 3: Astral Void Sanctum ───────────────────────────────────
    case 'enemy_void_thrall': {
      const torso = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.44, 1.25, 7),
        stdMat(0x1e1b4b, 0.65, 0.25, 0x312e81, 0.35),
      );
      torso.position.y = 0.72;
      body.add(torso);
      const slit = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.07, 0.08),
        new THREE.MeshBasicMaterial({ color: 0xf472b6 }),
      );
      slit.position.set(-0.08, 1.18, 0.28);
      body.add(slit);
      badgeHeight = 1.85;
      break;
    }

    case 'enemy_prism_stalker': {
      const bodyGeo = new THREE.OctahedronGeometry(0.46, 0);
      const prism = new THREE.Mesh(
        bodyGeo,
        new THREE.MeshStandardMaterial({
          color: 0xfef3c7,
          emissive: 0xf59e0b,
          emissiveIntensity: 0.4,
          roughness: 0.1,
          metalness: 0.85,
        }),
      );
      prism.scale.set(1.3, 0.75, 0.75);
      prism.position.y = 0.75;
      body.add(prism);
      const shard = new THREE.Mesh(
        new THREE.TetrahedronGeometry(0.26, 0),
        stdMat(0xa78bfa, 0.18, 0.8, 0x7c3aed, 0.5),
      );
      shard.position.set(-0.56, 0.96, 0);
      body.add(shard);
      badgeHeight = 1.75;
      break;
    }

    case 'enemy_aether_siphoner': {
      const bell = new THREE.Mesh(
        new THREE.SphereGeometry(0.42, 10, 8),
        stdMat(0x312e81, 0.4, 0.5, 0x7c3aed, 0.4),
      );
      bell.position.y = 1.18;
      body.add(bell);
      for (let i = 0; i < 4; i += 1) {
        const a = (i / 4) * Math.PI * 2;
        const t = new THREE.Mesh(
          new THREE.ConeGeometry(0.08, 0.78, 5),
          stdMat(0x4c1d95, 0.5, 0.4, 0xc084fc, 0.3),
        );
        t.rotation.x = Math.PI;
        t.position.set(Math.cos(a) * 0.24, 0.58, Math.sin(a) * 0.24);
        body.add(t);
      }
      addCore([0, 1.18, 0.36], 0.16, 0xfbbf24);
      badgeHeight = 1.95;
      break;
    }

    case 'enemy_chrono_shardling': {
      const shard = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.42, 0),
        stdMat(0xf59e0b, 0.22, 0.92, 0xb45309, 0.35),
      );
      shard.scale.set(0.6, 1.45, 0.6);
      shard.position.y = 1.08;
      body.add(shard);
      const gear = new THREE.Mesh(
        new THREE.TorusGeometry(0.54, 0.04, 6, 12),
        stdMat(0xfde68a, 0.25, 0.9),
      );
      gear.position.y = 1.08;
      body.add(gear);
      crownOrRings.push(gear);
      badgeHeight = 2.05;
      break;
    }

    case 'enemy_null_inquisitor': {
      const cloak = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.58, 1.65, 8),
        stdMat(0x111827, 0.45, 0.6, 0x4c1d95, 0.3),
      );
      cloak.position.y = 0.92;
      body.add(cloak);
      const mask = new THREE.Mesh(
        new THREE.BoxGeometry(0.34, 0.44, 0.26),
        stdMat(0xfef3c7, 0.25, 0.85),
      );
      mask.position.y = 1.88;
      body.add(mask);
      const glaive = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.03, 2.0, 6),
        stdMat(0xfbbf24, 0.25, 0.92),
      );
      glaive.position.set(-0.62, 1.2, 0.1);
      glaive.rotation.z = 0.22;
      body.add(glaive);
      addCore([0, 1.38, 0.42], 0.2, 0xc084fc);
      badgeHeight = 2.65;
      break;
    }

    case 'enemy_eclipse_colossus': {
      const sun = new THREE.Mesh(
        new THREE.SphereGeometry(0.72, 14, 12),
        stdMat(0x09090b, 0.25, 0.85),
      );
      sun.position.y = 1.35;
      body.add(sun);
      const corona = new THREE.Mesh(
        new THREE.TorusGeometry(0.96, 0.09, 10, 32),
        new THREE.MeshBasicMaterial({ color: 0xfbbf24 }),
      );
      corona.position.y = 1.35;
      body.add(corona);
      crownOrRings.push(corona);
      addCore([0, 1.35, 0.68], 0.22, 0xf59e0b);
      badgeHeight = 2.75;
      break;
    }

    case 'enemy_archon_fractured_wheel':
    default: {
      const torso = new THREE.Mesh(
        new THREE.CylinderGeometry(0.55, 0.85, 1.85, 8),
        stdMat(0x181038, 0.3, 0.78, 0x5b21b6, 0.4),
      );
      torso.position.y = 1.08;
      body.add(torso);
      const wheelOuter = new THREE.Group();
      wheelOuter.position.y = 1.72;
      const wMesh = new THREE.Mesh(
        new THREE.TorusGeometry(1.18, 0.075, 10, 32),
        stdMat(0xfbbf24, 0.22, 0.95, 0xd97706, 0.5),
      );
      wheelOuter.add(wMesh);
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2;
        const spoke = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, 0.32, 0.14),
          stdMat(0xfef3c7, 0.25, 0.9),
        );
        spoke.position.set(Math.cos(a) * 1.18, Math.sin(a) * 1.18, 0);
        spoke.rotation.z = a + Math.PI / 2;
        wheelOuter.add(spoke);
      }
      body.add(wheelOuter);
      crownOrRings.push(wheelOuter, addBossCrown(body, 2.38, 0xfbbf24, 0.52));
      addCore([0, 1.65, 0.62], 0.3, 0xfde047);
      badgeHeight = 3.55;
      break;
    }
  }

  // Contact shadow disc
  addContactShadow(group, def.rank === 'boss' ? 1.15 : def.rank === 'elite' ? 0.92 : 0.72, 0.42);

  // Invisible oversized tap hitbox for comfortable mobile target selection
  const hitbox = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95 * baseScale, 0.95 * baseScale, badgeHeight, 8),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
  );
  hitbox.position.y = badgeHeight * 0.5;
  hitbox.userData = { enemyUid: uid };
  group.add(hitbox);

  // Status visual shells
  const shieldShell = new THREE.Mesh(
    new THREE.SphereGeometry(0.88 * baseScale, 12, 10),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.18,
      wireframe: true,
      depthWrite: false,
    }),
  );
  shieldShell.position.y = 1.0 * baseScale;
  shieldShell.visible = false;
  group.add(shieldShell);

  const freezeBlock = new THREE.Mesh(
    new THREE.BoxGeometry(1.35 * baseScale, 1.9 * baseScale, 1.35 * baseScale),
    new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x0284c7,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.42,
      roughness: 0.12,
      depthWrite: false,
    }),
  );
  freezeBlock.position.y = 0.95 * baseScale;
  freezeBlock.visible = false;
  group.add(freezeBlock);

  const enrageRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.86 * baseScale, 0.045, 6, 24),
    new THREE.MeshBasicMaterial({ color: 0xef4444 }),
  );
  enrageRing.rotation.x = Math.PI / 2;
  enrageRing.position.y = 0.12;
  enrageRing.visible = false;
  group.add(enrageRing);

  const targetRing = new THREE.Mesh(
    new THREE.RingGeometry(0.86 * baseScale, 1.08 * baseScale, 32),
    new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  targetRing.rotation.x = -Math.PI / 2;
  targetRing.position.y = 0.06;
  targetRing.visible = false;
  group.add(targetRing);

  const markedReticle = new THREE.Mesh(
    new THREE.TorusGeometry(0.68 * baseScale, 0.032, 6, 4),
    new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
  );
  markedReticle.position.y = 1.2 * baseScale;
  markedReticle.visible = false;
  group.add(markedReticle);

  const burnHalo = new THREE.Mesh(
    new THREE.TorusGeometry(0.62 * baseScale, 0.04, 6, 16),
    new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.8 }),
  );
  burnHalo.rotation.x = Math.PI / 2;
  burnHalo.position.y = 0.55 * baseScale;
  burnHalo.visible = false;
  group.add(burnHalo);

  const bodyMats: MaterialFlashEntry[] = [];
  const seenMats = new Set<THREE.MeshStandardMaterial>();
  body.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.material instanceof THREE.MeshStandardMaterial && !seenMats.has(m.material)) {
      seenMats.add(m.material);
      bodyMats.push({
        mat: m.material,
        baseHex: m.material.emissive.getHex(),
        baseIntensity: m.material.emissiveIntensity,
      });
    }
  });

  return {
    group,
    body,
    hitbox,
    coreMesh,
    crownOrRings,
    shieldShell,
    freezeBlock,
    enrageRing,
    markedReticle,
    targetRing,
    burnHalo,
    badgeHeight: badgeHeight * baseScale,
    baseScale,
    bodyMats,
  };
}

export interface ParticlePool {
  mesh: THREE.InstancedMesh;
  spawnBurst: (
    origin: THREE.Vector3,
    element: DamageType | 'heal' | 'shield' | 'crit',
    count: number,
    speed?: number,
  ) => void;
  update: (dt: number) => boolean;
  dispose: () => void;
}

const POOL_SIZE = 120;

const BURST_COLORS: Record<DamageType | 'heal' | 'shield' | 'crit', number> = {
  ...ELEMENT_COLORS,
  heal: 0x34d399,
  shield: 0x38bdf8,
  crit: 0xfef08a,
};

/** Pre-allocated ring-buffer pool of 120 instanced low-poly particles (zero GC churn). */
export function createParticlePool(scene: THREE.Scene): ParticlePool {
  const geo = new THREE.OctahedronGeometry(0.11, 0);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.92,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, POOL_SIZE);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;

  const pos = new Float32Array(POOL_SIZE * 3);
  const vel = new Float32Array(POOL_SIZE * 3);
  const life = new Float32Array(POOL_SIZE);
  const maxLife = new Float32Array(POOL_SIZE);
  const baseScale = new Float32Array(POOL_SIZE);
  const tempColor = new THREE.Color();
  const dummy = new THREE.Object3D();

  // Initialize hidden at origin
  dummy.scale.setScalar(0);
  dummy.updateMatrix();
  for (let i = 0; i < POOL_SIZE; i += 1) {
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, tempColor.setHex(0xffffff));
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  scene.add(mesh);

  let cursor = 0;

  const spawnBurst = (
    origin: THREE.Vector3,
    element: DamageType | 'heal' | 'shield' | 'crit',
    count: number,
    speed = 4.2,
  ) => {
    const hex = BURST_COLORS[element] ?? 0xffffff;
    tempColor.setHex(hex);
    for (let i = 0; i < count; i += 1) {
      const idx = cursor;
      cursor = (cursor + 1) % POOL_SIZE;
      const i3 = idx * 3;
      const theta = Math.random() * Math.PI * 2;
      const elev = Math.random() * Math.PI * 0.65 - 0.15;
      const spd = speed * (0.45 + Math.random() * 0.85);
      pos[i3] = origin.x + (Math.random() - 0.5) * 0.35;
      pos[i3 + 1] = origin.y + (Math.random() - 0.5) * 0.35;
      pos[i3 + 2] = origin.z + (Math.random() - 0.5) * 0.35;
      vel[i3] = Math.cos(theta) * Math.cos(elev) * spd;
      vel[i3 + 1] = Math.abs(Math.sin(elev)) * spd + 1.4;
      vel[i3 + 2] = Math.sin(theta) * Math.cos(elev) * spd;
      const dur = 0.38 + Math.random() * 0.32;
      life[idx] = dur;
      maxLife[idx] = dur;
      baseScale[idx] = 0.65 + Math.random() * 0.9;
      mesh.setColorAt(idx, tempColor);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  };

  const update = (dt: number): boolean => {
    let anyAlive = false;
    for (let i = 0; i < POOL_SIZE; i += 1) {
      if (life[i] <= 0) continue;
      anyAlive = true;
      life[i] -= dt;
      const i3 = i * 3;
      if (life[i] <= 0) {
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        continue;
      }
      vel[i3 + 1] -= 7.2 * dt; // subtle gravity arc
      pos[i3] += vel[i3] * dt;
      pos[i3 + 1] += vel[i3 + 1] * dt;
      pos[i3 + 2] += vel[i3 + 2] * dt;
      const t = life[i] / maxLife[i];
      dummy.position.set(pos[i3], pos[i3 + 1], pos[i3 + 2]);
      dummy.rotation.set(t * 5, t * 3.5, 0);
      dummy.scale.setScalar(baseScale[i] * t);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    if (anyAlive) {
      mesh.instanceMatrix.needsUpdate = true;
    }
    return anyAlive;
  };

  const dispose = () => {
    scene.remove(mesh);
    geo.dispose();
    mat.dispose();
  };

  return { mesh, spawnBurst, update, dispose };
}
