import * as THREE from 'three';
import { STICKMAN_COLOR_BY_ID } from '../registries';
import type { StickmanColorId, VehicleId } from '../types';

export interface StickmanRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  head: THREE.Mesh;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  scarfA: THREE.Group;
  scarfB: THREE.Group;
  updateColor: (colorId: StickmanColorId) => void;
}

export interface RiderVfxRig {
  root: THREE.Group;
  rocketGroup: THREE.Group;
  flameLeft: THREE.Mesh;
  flameRight: THREE.Mesh;
  flameCoreLeft: THREE.Mesh;
  flameCoreRight: THREE.Mesh;
  shieldMesh: THREE.Mesh;
  shieldWire: THREE.Mesh;
  shieldRing: THREE.Mesh;
  tornadoGroup: THREE.Group;
  tornadoRings: THREE.Mesh[];
  cryoRing: THREE.Mesh;
  shockwaveRing: THREE.Mesh;
  lightningGroup: THREE.Group;
  lightningBolts: THREE.Line[];
  gliderGroup: THREE.Group;
  gliderSuperStreaks: THREE.Mesh[];
  titanRing: THREE.Mesh;
  titanSlamRing: THREE.Mesh;
  superAuraRing: THREE.Mesh;
  slotFullRing: THREE.Mesh;
}

function enableShadows(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = false;
    }
  });
}

/**
 * Builds an articulated, stylized 3D racing stickman equipped with:
 * helmet + crest ridge, glossy ski goggles, racing harness vest, gloves, boots,
 * and an animated 2-segment fluttering wind scarf!
 */
export function buildStickmanRig(colorId: StickmanColorId): StickmanRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.45;
  root.add(bodyPivot);

  const def = STICKMAN_COLOR_BY_ID[colorId];
  const bodyMat = new THREE.MeshStandardMaterial({
    color: def.hex,
    roughness: 0.32,
    metalness: 0.12,
  });
  const limbMat = new THREE.MeshStandardMaterial({
    color: def.hex,
    roughness: 0.38,
    metalness: 0.08,
  });
  const vestMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.55,
    metalness: 0.25,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    roughness: 0.25,
    metalness: 0.3,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: '#0284c7',
    roughness: 0.08,
    metalness: 0.9,
    emissive: '#0c4a6e',
    emissiveIntensity: 0.35,
  });
  const scarfMat = new THREE.MeshStandardMaterial({
    color: '#fbbf24',
    roughness: 0.65,
    side: THREE.DoubleSide,
  });

  // Torso + dark racing harness vest
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.66, 12), bodyMat);
  torso.position.y = 0.42;
  bodyPivot.add(torso);

  const vest = new THREE.Mesh(new THREE.CylinderGeometry(0.148, 0.162, 0.42, 12), vestMat);
  vest.position.y = 0.48;
  bodyPivot.add(vest);

  const chestStripe = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 0.29), accentMat);
  chestStripe.position.y = 0.5;
  bodyPivot.add(chestStripe);

  // Helmeted Head + crest stripe + curved ski goggles
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 18, 14), bodyMat);
  head.position.y = 0.94;

  const helmetCrest = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.46), accentMat);
  helmetCrest.position.set(0, 0.24, 0);
  head.add(helmetCrest);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.13, 0.18), visorMat);
  visor.position.set(0, 0.02, -0.18);
  head.add(visor);

  const goggleStrap = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.025, 8, 22), vestMat);
  goggleStrap.rotation.x = Math.PI / 2;
  goggleStrap.position.y = 0.02;
  head.add(goggleStrap);
  bodyPivot.add(head);

  // Neck scarf collar + 2-segment fluttering tail
  const scarfCollar = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.05, 8, 16), scarfMat);
  scarfCollar.rotation.x = Math.PI / 2;
  scarfCollar.position.y = 0.72;
  bodyPivot.add(scarfCollar);

  const scarfA = new THREE.Group();
  scarfA.position.set(0.06, 0.71, 0.16);
  const segA = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.42), scarfMat);
  segA.position.z = 0.21;
  scarfA.add(segA);

  const scarfB = new THREE.Group();
  scarfB.position.set(0, 0, 0.42);
  const segB = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.035, 0.36), scarfMat);
  segB.position.z = 0.18;
  scarfB.add(segB);
  scarfA.add(scarfB);
  bodyPivot.add(scarfA);

  const makeArm = (side: -1 | 1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.19, 0.68, 0);
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), vestMat);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.05, 0.46, 10), limbMat);
    mesh.position.y = -0.22;
    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), vestMat);
    glove.position.y = -0.45;
    pivot.add(shoulder, mesh, glove);
    bodyPivot.add(pivot);
    return pivot;
  };

  const makeLeg = (side: -1 | 1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.11, 0.14, 0);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.056, 0.46, 10), limbMat);
    mesh.position.y = -0.22;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.1, 0.24), vestMat);
    boot.position.set(0, -0.44, -0.05);
    pivot.add(mesh, boot);
    bodyPivot.add(pivot);
    return pivot;
  };

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  enableShadows(root);

  return {
    root,
    bodyPivot,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    scarfA,
    scarfB,
    updateColor(nextColorId: StickmanColorId) {
      const next = STICKMAN_COLOR_BY_ID[nextColorId];
      bodyMat.color.set(next.hex);
      limbMat.color.set(next.hex);
      scarfMat.color.set(next.id === 'yellow' ? '#ef4444' : '#fbbf24');
    },
  };
}

function makeDetailedWheel(radius: number, width: number, rimColor = '#e2e8f0'): THREE.Group {
  const wg = new THREE.Group();
  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width, 16),
    new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.88, metalness: 0.08 }),
  );
  tire.rotation.z = Math.PI / 2;

  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.02, 10),
    new THREE.MeshStandardMaterial({ color: rimColor, metalness: 0.85, roughness: 0.22 }),
  );
  rim.rotation.z = Math.PI / 2;

  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.22, radius * 0.22, width + 0.05, 8),
    new THREE.MeshStandardMaterial({ color: '#f59e0b', metalness: 0.65, roughness: 0.25 }),
  );
  hub.rotation.z = Math.PI / 2;

  wg.add(tire, rim, hub);
  return wg;
}

/**
 * Builds one of the 6 high-detail miniature 3D cosmetic vehicles (identical physics).
 */
export function buildVehicleMesh(vehicleId: VehicleId): THREE.Group {
  const group = new THREE.Group();

  switch (vehicleId) {
    case 'sled': {
      const woodMat = new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.55 });
      const darkWoodMat = new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.7 });
      const runnerMat = new THREE.MeshStandardMaterial({
        color: '#e2e8f0',
        metalness: 0.85,
        roughness: 0.18,
      });
      const brassMat = new THREE.MeshStandardMaterial({
        color: '#f59e0b',
        metalness: 0.8,
        roughness: 0.28,
      });
      const seatMat = new THREE.MeshStandardMaterial({ color: '#991b1b', roughness: 0.65 });

      // Individual hardwood slats
      for (let i = -2; i <= 2; i += 1) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 1.85), woodMat);
        slat.position.set(i * 0.2, 0.24, 0);
        group.add(slat);
      }
      // Cross braces & cushioned leather seat pad
      for (const cz of [-0.62, 0, 0.62]) {
        const brace = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.07, 0.12), darkWoodMat);
        brace.position.set(0, 0.18, cz);
        group.add(brace);
      }
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.09, 0.68), seatMat);
      seat.position.set(0, 0.3, 0.18);
      group.add(seat);

      // Curved steel runners & front brass scroll bumpers
      for (const side of [-0.44, 0.44]) {
        const runner = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 2.08), runnerMat);
        runner.position.set(side, 0.06, 0);
        group.add(runner);
        const nose = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.34, 0.11), runnerMat);
        nose.position.set(side, 0.22, -1.04);
        nose.rotation.x = -0.52;
        group.add(nose);
        const curl = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.038, 8, 12, Math.PI), brassMat);
        curl.position.set(side, 0.38, -1.14);
        curl.rotation.y = Math.PI / 2;
        group.add(curl);
        // Struts
        for (const sz of [-0.62, 0.62]) {
          const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.2, 6), brassMat);
          strut.position.set(side, 0.14, sz);
          group.add(strut);
        }
      }
      break;
    }
    case 'kart': {
      const bodyMat = new THREE.MeshStandardMaterial({
        color: '#0284c7',
        roughness: 0.28,
        metalness: 0.38,
      });
      const darkMat = new THREE.MeshStandardMaterial({
        color: '#1e293b',
        roughness: 0.5,
        metalness: 0.65,
      });
      const chromeMat = new THREE.MeshStandardMaterial({
        color: '#e2e8f0',
        metalness: 0.9,
        roughness: 0.15,
      });
      const accentMat = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.35 });

      // Lower chassis tray + tapered nose cone
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.22, 1.88), darkMat);
      chassis.position.y = 0.24;
      const bodyShell = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.24, 1.5), bodyMat);
      bodyShell.position.set(0, 0.34, 0.05);
      const nose = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.2, 0.62), bodyMat);
      nose.position.set(0, 0.3, -0.92);
      nose.rotation.x = 0.16;
      const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.09, 0.14), chromeMat);
      frontBumper.position.set(0, 0.22, -1.2);
      group.add(chassis, bodyShell, nose, frontBumper);

      // Side racing pods with yellow livery stripe
      for (const sx of [-0.56, 0.56]) {
        const pod = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.95), bodyMat);
        pod.position.set(sx, 0.3, 0);
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.06, 0.8), accentMat);
        stripe.position.set(sx, 0.35, 0);
        group.add(pod, stripe);
      }

      // Cockpit backrest roll-bar & rear wing with endplates
      const rollBar = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.045, 8, 16, Math.PI), chromeMat);
      rollBar.position.set(0, 0.48, 0.52);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.07, 0.34), bodyMat);
      wing.position.set(0, 0.78, 0.86);
      wing.rotation.x = -0.14;
      group.add(rollBar, wing);
      for (const sx of [-0.62, 0.62]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.14), darkMat);
        strut.position.set(sx * 0.7, 0.56, 0.82);
        const plate = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.42), accentMat);
        plate.position.set(sx, 0.78, 0.86);
        group.add(strut, plate);
      }

      // Twin rear exhaust pipes
      for (const ex of [-0.26, 0.26]) {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.46, 8), chromeMat);
        pipe.rotation.x = Math.PI / 2 - 0.15;
        pipe.position.set(ex, 0.36, 1.02);
        group.add(pipe);
      }

      // 4 detailed wide off-road tires with alloy hubs
      for (const [wx, wz, r] of [
        [-0.68, -0.68, 0.24],
        [0.68, -0.68, 0.24],
        [-0.72, 0.62, 0.28],
        [0.72, 0.62, 0.28],
      ]) {
        const wheel = makeDetailedWheel(r, 0.24);
        wheel.position.set(wx, r, wz);
        group.add(wheel);
      }
      break;
    }
    case 'tube': {
      const tubeMat = new THREE.MeshStandardMaterial({
        color: '#f43f5e',
        roughness: 0.18,
        metalness: 0.08,
      });
      const stripeMat = new THREE.MeshStandardMaterial({ color: '#fef08a', roughness: 0.25 });
      const handleMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.6 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.27, 16, 28), tubeMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.27;
      const innerSeat = new THREE.Mesh(
        new THREE.CylinderGeometry(0.55, 0.55, 0.08, 18),
        new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.7 }),
      );
      innerSeat.position.y = 0.2;
      const trim = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.08, 10, 28), stripeMat);
      trim.rotation.x = Math.PI / 2;
      trim.position.y = 0.5;
      group.add(ring, innerSeat, trim);
      for (let i = 0; i < 4; i += 1) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const h = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.028, 6, 10, Math.PI), handleMat);
        h.position.set(Math.cos(a) * 0.76, 0.53, Math.sin(a) * 0.76);
        h.rotation.y = -a;
        group.add(h);
      }
      break;
    }
    case 'luge': {
      const boardMat = new THREE.MeshStandardMaterial({
        color: '#10b981',
        metalness: 0.5,
        roughness: 0.24,
      });
      const carbonMat = new THREE.MeshStandardMaterial({
        color: '#0f172a',
        metalness: 0.45,
        roughness: 0.4,
      });
      const goldMat = new THREE.MeshStandardMaterial({
        color: '#facc15',
        metalness: 0.8,
        roughness: 0.22,
      });
      const deck = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.09, 2.25), boardMat);
      deck.position.y = 0.2;
      const spine = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 1.5), carbonMat);
      spine.position.set(0, 0.28, 0.15);
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.62, 4), goldMat);
      nose.rotation.x = -Math.PI / 2;
      nose.rotation.y = Math.PI / 4;
      nose.position.set(0, 0.2, -1.35);
      group.add(deck, spine, nose);
      for (const tz of [-0.72, 0.72]) {
        const truck = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.08, 0.12), goldMat);
        truck.position.set(0, 0.15, tz);
        group.add(truck);
        for (const sx of [-0.46, 0.46]) {
          const w = makeDetailedWheel(0.16, 0.14, '#fef08a');
          w.position.set(sx, 0.16, tz);
          group.add(w);
        }
      }
      break;
    }
    case 'cart': {
      const chromeMat = new THREE.MeshStandardMaterial({
        color: '#e2e8f0',
        metalness: 0.9,
        roughness: 0.16,
      });
      const redMat = new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.35 });
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.1, 1.52), chromeMat);
      base.position.y = 0.22;
      group.add(base);

      // Clean horizontal tubular cage rings instead of messy wireframe diagonals
      for (const ry of [0.42, 0.64, 0.86]) {
        const f = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.04, 0.04), chromeMat);
        f.position.set(0, ry, -0.68);
        const b = f.clone();
        b.position.z = 0.56;
        const l = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 1.24), chromeMat);
        l.position.set(-0.48, ry, -0.06);
        const r = l.clone();
        r.position.x = 0.48;
        group.add(f, b, l, r);
      }
      // Vertical corner posts + handle
      for (const [px, pz] of [
        [-0.48, -0.68],
        [0.48, -0.68],
        [-0.48, 0.56],
        [0.48, 0.56],
      ]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.68, 8), chromeMat);
        post.position.set(px, 0.54, pz);
        group.add(post);
      }
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.04, 10), redMat);
      handle.rotation.z = Math.PI / 2;
      handle.position.set(0, 0.98, 0.64);
      const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.1, 0.12), redMat);
      bumper.position.set(0, 0.3, -0.72);
      const cargo = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 0.32, 0.4),
        new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.4 }),
      );
      cargo.position.set(-0.18, 0.44, -0.35);
      group.add(handle, bumper, cargo);

      for (const [wx, wz] of [
        [-0.42, -0.58],
        [0.42, -0.58],
        [-0.42, 0.55],
        [0.42, 0.55],
      ]) {
        const w = makeDetailedWheel(0.14, 0.1);
        w.position.set(wx, 0.14, wz);
        group.add(w);
      }
      break;
    }
    case 'hover': {
      const hullMat = new THREE.MeshStandardMaterial({
        color: '#0f172a',
        metalness: 0.78,
        roughness: 0.18,
      });
      const trimMat = new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        metalness: 0.65,
        roughness: 0.25,
      });
      const glowMat = new THREE.MeshBasicMaterial({ color: '#22d3ee' });

      const deck = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.16, 2.08), hullMat);
      deck.position.y = 0.36;
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.18, 1.05), trimMat);
      canopy.position.set(0, 0.48, -0.25);
      const finL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.52), trimMat);
      finL.position.set(-0.56, 0.48, 0.74);
      finL.rotation.z = 0.32;
      const finR = finL.clone();
      finR.position.x = 0.56;
      finR.rotation.z = -0.32;
      group.add(deck, canopy, finL, finR);

      for (const tz of [-0.52, 0.52]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.06, 10, 24), glowMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(0, 0.2, tz);
        group.add(ring);
      }
      break;
    }
  }

  enableShadows(group);
  return group;
}

/**
 * Builds high-impact reusable 3D VFX meshes attached around the rider for all 5 power-ups.
 */
export function buildRiderVfxRig(): RiderVfxRig {
  const root = new THREE.Group();

  // Dual-layered Rocket thrusters (white-hot inner core + orange outer plume + finned pods)
  const rocketGroup = new THREE.Group();
  rocketGroup.visible = false;
  const nozzleMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    metalness: 0.85,
    roughness: 0.25,
  });
  const finMat = new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.4 });
  const flameOuterMat = new THREE.MeshBasicMaterial({
    color: '#fb923c',
    transparent: true,
    opacity: 0.9,
  });
  const flameCoreMat = new THREE.MeshBasicMaterial({
    color: '#fef9c3',
    transparent: true,
    opacity: 0.98,
  });

  const flameLeft = new THREE.Mesh(new THREE.ConeGeometry(0.26, 1.55, 12), flameOuterMat);
  flameLeft.rotation.x = Math.PI / 2;
  flameLeft.position.set(-0.36, 0.48, 1.75);
  const flameRight = flameLeft.clone();
  flameRight.position.x = 0.36;

  const flameCoreLeft = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.0, 10), flameCoreMat);
  flameCoreLeft.rotation.x = Math.PI / 2;
  flameCoreLeft.position.set(-0.36, 0.48, 1.48);
  const flameCoreRight = flameCoreLeft.clone();
  flameCoreRight.position.x = 0.36;

  for (const sx of [-0.36, 0.36]) {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 0.82, 12), nozzleMat);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(sx, 0.48, 0.8);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.28), finMat);
    fin.position.set(sx + (sx < 0 ? -0.14 : 0.14), 0.48, 1.0);
    rocketGroup.add(pod, fin);
  }
  rocketGroup.add(flameLeft, flameRight, flameCoreLeft, flameCoreRight);
  root.add(rocketGroup);

  // Bubble shield sphere + geodesic wireframe + equatorial energy ring
  const shieldMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1.52, 22, 18),
    new THREE.MeshBasicMaterial({
      color: '#22d3ee',
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    }),
  );
  shieldMesh.position.y = 0.82;
  shieldMesh.visible = false;
  root.add(shieldMesh);

  const shieldWire = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.58, 1),
    new THREE.MeshBasicMaterial({
      color: '#a5f3fc',
      wireframe: true,
      transparent: true,
      opacity: 0.45,
    }),
  );
  shieldWire.position.y = 0.82;
  shieldWire.visible = false;
  root.add(shieldWire);

  const shieldRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.62, 0.055, 8, 32),
    new THREE.MeshBasicMaterial({ color: '#67e8f9', transparent: true, opacity: 0.85 }),
  );
  shieldRing.rotation.x = Math.PI / 2;
  shieldRing.position.y = 0.82;
  shieldRing.visible = false;
  root.add(shieldRing);

  // Spinning 3D Tornado vortex funnel + wind rings + orbiting debris chunks
  const tornadoGroup = new THREE.Group();
  tornadoGroup.visible = false;
  const tornadoRings: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i += 1) {
    const t = i / 5;
    const radius = 0.62 + t * 1.65;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(radius, 0.085 + (1 - t) * 0.04, 8, 24),
      new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? '#a855f7' : '#f0abfc',
        transparent: true,
        opacity: 0.78 - t * 0.24,
      }),
    );
    ring.rotation.x = Math.PI / 2 + (i % 2 === 0 ? 0.14 : -0.12);
    ring.position.y = 0.25 + i * 0.5;
    tornadoRings.push(ring);
    tornadoGroup.add(ring);
  }
  root.add(tornadoGroup);

  // Cryo zero-friction crystalline halo
  const cryoRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.32, 0.1, 8, 28),
    new THREE.MeshBasicMaterial({
      color: '#7dd3fc',
      transparent: true,
      opacity: 0.82,
    }),
  );
  cryoRing.rotation.x = Math.PI / 2;
  cryoRing.position.y = 0.14;
  cryoRing.visible = false;
  root.add(cryoRing);

  // Expanding golden shockwave pulse ring
  const shockwaveRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.1, 0.15, 10, 32),
    new THREE.MeshBasicMaterial({
      color: '#facc15',
      transparent: true,
      opacity: 0.92,
    }),
  );
  shockwaveRing.rotation.x = Math.PI / 2;
  shockwaveRing.position.y = 0.2;
  shockwaveRing.visible = false;
  root.add(shockwaveRing);

  // Jagged 3D lightning bolt arcs radiating outward during Shockwave / Super Shockwave (IMP-5)
  const lightningGroup = new THREE.Group();
  lightningGroup.visible = false;
  const lightningBolts: THREE.Line[] = [];
  const lightningMat = new THREE.LineBasicMaterial({
    color: '#fef08a',
    transparent: true,
    opacity: 0.95,
  });
  for (let i = 0; i < 6; i += 1) {
    const geo = new THREE.BufferGeometry();
    const pts = new Float32Array(7 * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    const bolt = new THREE.Line(geo, lightningMat);
    lightningBolts.push(bolt);
    lightningGroup.add(bolt);
  }
  root.add(lightningGroup);

  // Deployable Hang-Glider Wings frame + sail canopy + thermal streaks (NP1)
  const gliderGroup = new THREE.Group();
  gliderGroup.position.set(0, 2.05, 0.15);
  gliderGroup.visible = false;
  const wingSailMat = new THREE.MeshStandardMaterial({
    color: '#10b981',
    emissive: '#059669',
    emissiveIntensity: 0.25,
    roughness: 0.35,
    side: THREE.DoubleSide,
  });
  const wingTrimMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    metalness: 0.85,
    roughness: 0.2,
  });
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, -1.0);
  wingShape.lineTo(-2.35, 0.85);
  wingShape.lineTo(-0.55, 0.55);
  wingShape.lineTo(0, 0.92);
  wingShape.lineTo(0.55, 0.55);
  wingShape.lineTo(2.35, 0.85);
  wingShape.closePath();
  const sailGeo = new THREE.ShapeGeometry(wingShape);
  const sailMesh = new THREE.Mesh(sailGeo, wingSailMat);
  sailMesh.rotation.x = Math.PI / 2;
  gliderGroup.add(sailMesh);

  for (const sx of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.35, 6), wingTrimMat);
    strut.position.set(sx * 0.42, -0.55, 0);
    strut.rotation.z = sx * 0.46;
    gliderGroup.add(strut);
  }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.15, 6), wingTrimMat);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, -1.05, 0);
  gliderGroup.add(bar);

  const gliderSuperStreaks: THREE.Mesh[] = [];
  const streakMat = new THREE.MeshBasicMaterial({
    color: '#fde047',
    transparent: true,
    opacity: 0.85,
  });
  for (const sx of [-2.25, 2.25]) {
    const streak = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 2.6), streakMat);
    streak.position.set(sx, 0.05, 1.75);
    streak.visible = false;
    gliderSuperStreaks.push(streak);
    gliderGroup.add(streak);
  }
  root.add(gliderGroup);

  // Giant Titan metallic base aura & seismic ground-slam ripple ring (NP4)
  const titanRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.75, 0.14, 10, 32),
    new THREE.MeshBasicMaterial({
      color: '#f43f5e',
      transparent: true,
      opacity: 0.82,
    }),
  );
  titanRing.rotation.x = Math.PI / 2;
  titanRing.position.y = 0.18;
  titanRing.visible = false;
  root.add(titanRing);

  const titanSlamRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.6, 0.2, 10, 32),
    new THREE.MeshBasicMaterial({
      color: '#fda4af',
      transparent: true,
      opacity: 0.9,
    }),
  );
  titanSlamRing.rotation.x = Math.PI / 2;
  titanSlamRing.position.y = 0.22;
  titanSlamRing.visible = false;
  root.add(titanSlamRing);

  // Universal prism-gold Super Power-Up halo (IMP-2)
  const superAuraRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.15, 0.1, 10, 36),
    new THREE.MeshBasicMaterial({
      color: '#fde047',
      transparent: true,
      opacity: 0.9,
    }),
  );
  superAuraRing.rotation.x = Math.PI / 2;
  superAuraRing.position.y = 1.05;
  superAuraRing.visible = false;
  root.add(superAuraRing);

  // Slot-full rebounding red/amber barrier ring
  const slotFullRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.35, 0.13, 8, 26),
    new THREE.MeshBasicMaterial({
      color: '#fb7185',
      transparent: true,
      opacity: 0.92,
    }),
  );
  slotFullRing.position.y = 1.95;
  slotFullRing.visible = false;
  root.add(slotFullRing);

  return {
    root,
    rocketGroup,
    flameLeft,
    flameRight,
    flameCoreLeft,
    flameCoreRight,
    shieldMesh,
    shieldWire,
    shieldRing,
    tornadoGroup,
    tornadoRings,
    cryoRing,
    shockwaveRing,
    lightningGroup,
    lightningBolts,
    gliderGroup,
    gliderSuperStreaks,
    titanRing,
    titanSlamRing,
    superAuraRing,
    slotFullRing,
  };
}
