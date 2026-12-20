import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { soundEngine } from '../audio/soundEngine';
import { getEntityLiveX, stepPhysics } from '../engine/physics';
import {
  sampleBiomeBlendAt,
  sampleRelativeElevation,
  sampleRoadPathAt,
} from '../engine/trackGenerator';
import {
  PRELAUNCH_TARGET_Z,
  SCENE_BY_ID,
  SUPER_TITAN_SCALE,
  TITAN_SCALE,
} from '../registries';
import type {
  ActiveRunState,
  CourseTrack,
  EffectEvent,
  OffRoadSurfaceStyle,
  PlayerInputState,
  SceneDefinition,
  StickmanColorId,
  TrackEntity,
  VehicleId,
} from '../types';
import { buildEnvironmentRig, createTrailGrainTexture } from './environmentBuilders';
import {
  buildRiderVfxRig,
  buildStickmanRig,
  buildVehicleMesh,
  type StickmanRig,
} from './vehicleBuilders';

interface Scene3DCanvasProps {
  runStateRef: React.MutableRefObject<ActiveRunState>;
  trackRef: React.MutableRefObject<CourseTrack>;
  inputRef: React.MutableRefObject<PlayerInputState>;
  slingshotDragRef: React.MutableRefObject<{ active: boolean; pullRatio: number; aimX: number }>;
  stickmanColor: StickmanColorId;
  vehicleId: VehicleId;
  paused: boolean;
  cameraFocus?: 'trail' | 'rider';
  onHudSnapshot: (snapshot: ActiveRunState) => void;
  onMysteryBoxHit: (kind: 'single' | 'triple') => void;
  onSlotFullPulse: () => void;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

const TRAIL_SAMPLES = 76;
const TRAIL_STEP_M = 3.0;
const TRAIL_CROSS_VERTS = 7;
const TERRAIN_CROSS_VERTS = 4;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function makeQuestionTexture(
  label: string,
  bgA: string,
  bgB: string,
  border: string,
  fg: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 256, 256);
    grad.addColorStop(0, bgA);
    grad.addColorStop(1, bgB);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = border;
    ctx.lineWidth = 22;
    ctx.strokeRect(11, 11, 234, 234);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 6;
    ctx.strokeRect(28, 28, 200, 200);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.font = '900 104px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 132, 138);
    ctx.fillStyle = fg;
    ctx.fillText(label, 128, 132);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function buildEntityMesh(
  entity: TrackEntity,
  completedStunts: Set<string>,
  completedSpecials: Set<string>,
  texSingle: THREE.CanvasTexture,
  texTriple: THREE.CanvasTexture,
): THREE.Object3D {
  const group = new THREE.Group();

  switch (entity.kind) {
    case 'mystery-single': {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(1.38, 1.38, 1.38),
        new THREE.MeshStandardMaterial({
          map: texSingle,
          emissive: '#0ea5e9',
          emissiveIntensity: 0.28,
          roughness: 0.2,
          metalness: 0.25,
        }),
      );
      box.position.y = 1.15;
      box.castShadow = true;
      const trimMat = new THREE.MeshStandardMaterial({
        color: '#fef08a',
        metalness: 0.85,
        roughness: 0.2,
      });
      const frame = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.06, 8, 28), trimMat);
      frame.position.y = 1.15;
      frame.rotation.x = Math.PI / 2;
      group.add(box, frame);
      break;
    }
    case 'mystery-triple': {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(1.68, 1.68, 1.68),
        new THREE.MeshStandardMaterial({
          map: texTriple,
          emissive: '#d946ef',
          emissiveIntensity: 0.45,
          roughness: 0.16,
          metalness: 0.35,
        }),
      );
      box.position.y = 1.32;
      box.castShadow = true;
      const haloA = new THREE.Mesh(
        new THREE.TorusGeometry(1.32, 0.07, 8, 28),
        new THREE.MeshBasicMaterial({ color: '#f0abfc' }),
      );
      haloA.position.y = 1.32;
      const haloB = new THREE.Mesh(
        new THREE.TorusGeometry(1.32, 0.06, 8, 28),
        new THREE.MeshBasicMaterial({ color: '#fde047' }),
      );
      haloB.position.y = 1.32;
      haloB.rotation.x = Math.PI / 2;
      group.add(box, haloA, haloB);
      break;
    }
    case 'stunt-token': {
      const done = completedStunts.has(entity.id);
      const color = done ? '#34d399' : '#fbbf24';
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.66, 0),
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: done ? 0.5 : 0.95,
          metalness: 0.65,
          roughness: 0.15,
          transparent: done,
          opacity: done ? 0.68 : 1.0,
        }),
      );
      core.position.y = 1.2;
      core.castShadow = true;
      const ringA = new THREE.Mesh(
        new THREE.TorusGeometry(1.04, 0.075, 8, 26),
        new THREE.MeshBasicMaterial({
          color: done ? '#a7f3d0' : '#fef08a',
          transparent: done,
          opacity: done ? 0.65 : 0.95,
        }),
      );
      ringA.position.y = 1.2;
      const ringB = ringA.clone();
      ringB.rotation.y = Math.PI / 2;
      group.add(core, ringA, ringB);
      break;
    }
    case 'light-obstacle': {
      // Banded wooden supply barrel + traffic cone topper
      const woodMat = new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.7 });
      const hoopMat = new THREE.MeshStandardMaterial({
        color: '#334155',
        metalness: 0.8,
        roughness: 0.3,
      });
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.52, 1.05, 12), woodMat);
      barrel.position.y = 0.52;
      barrel.castShadow = true;
      const hoopA = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.045, 6, 16), hoopMat);
      hoopA.rotation.x = Math.PI / 2;
      hoopA.position.y = 0.25;
      const hoopB = hoopA.clone();
      hoopB.position.y = 0.8;
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.32, 0.55, 10),
        new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.4 }),
      );
      cone.position.y = 1.3;
      cone.castShadow = true;
      group.add(barrel, hoopA, hoopB, cone);
      break;
    }
    case 'heavy-obstacle': {
      // Craggy crystal-veined rock cluster with hazard perimeter glow
      const rockMat = new THREE.MeshStandardMaterial({
        color: '#334155',
        roughness: 0.88,
        metalness: 0.14,
      });
      const main = new THREE.Mesh(new THREE.DodecahedronGeometry(0.92, 0), rockMat);
      main.position.y = 0.82;
      main.castShadow = true;
      const sub = new THREE.Mesh(new THREE.DodecahedronGeometry(0.52, 0), rockMat);
      sub.position.set(0.62, 0.42, 0.25);
      sub.castShadow = true;
      const warning = new THREE.Mesh(
        new THREE.TorusGeometry(1.06, 0.075, 8, 22),
        new THREE.MeshBasicMaterial({ color: '#ef4444' }),
      );
      warning.rotation.x = Math.PI / 2;
      warning.position.y = 0.12;
      group.add(main, sub, warning);
      break;
    }
    case 'enemy': {
      // Detailed rival hover-bot racer with glowing visor & fins
      const hull = new THREE.Mesh(
        new THREE.BoxGeometry(1.05, 0.48, 1.38),
        new THREE.MeshStandardMaterial({ color: '#be123c', roughness: 0.3, metalness: 0.55 }),
      );
      hull.position.y = 0.46;
      hull.castShadow = true;
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.36, 12, 10),
        new THREE.MeshStandardMaterial({
          color: '#0f172a',
          emissive: '#fb7185',
          emissiveIntensity: 0.6,
          metalness: 0.8,
          roughness: 0.15,
        }),
      );
      dome.position.set(0, 0.82, -0.1);
      const bladeL = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.18, 0.9),
        new THREE.MeshStandardMaterial({ color: '#fb7185', roughness: 0.4 }),
      );
      bladeL.position.set(-0.62, 0.38, 0);
      const bladeR = bladeL.clone();
      bladeR.position.x = 0.62;
      group.add(hull, dome, bladeL, bladeR);
      break;
    }
    case 'dash-pad': {
      // Flush beveled metallic boost deck with glowing energy rails & clean flat chevrons
      const len = entity.length ?? 14;
      const wid = entity.width ?? 3.1;
      const deck = new THREE.Mesh(
        new THREE.BoxGeometry(wid, 0.08, len),
        new THREE.MeshStandardMaterial({
          color: '#0f172a',
          metalness: 0.75,
          roughness: 0.25,
        }),
      );
      deck.position.y = 0.12;
      deck.receiveShadow = true;
      group.add(deck);

      const railMat = new THREE.MeshBasicMaterial({ color: '#22d3ee' });
      for (const sx of [-wid * 0.47, wid * 0.47]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, len), railMat);
        rail.position.set(sx, 0.16, 0);
        group.add(rail);
      }

      const chevMat = new THREE.MeshBasicMaterial({ color: '#fef08a', side: THREE.DoubleSide });
      for (let i = -2; i <= 2; i += 1) {
        const zOff = i * (len * 0.18);
        const armL = new THREE.Mesh(new THREE.PlaneGeometry(wid * 0.4, 0.42), chevMat);
        armL.rotation.x = -Math.PI / 2;
        armL.rotation.z = 0.55;
        armL.position.set(-wid * 0.15, 0.18, zOff);
        const armR = new THREE.Mesh(new THREE.PlaneGeometry(wid * 0.4, 0.42), chevMat);
        armR.rotation.x = -Math.PI / 2;
        armR.rotation.z = -0.55;
        armR.position.set(wid * 0.15, 0.18, zOff);
        group.add(armL, armR);
      }
      break;
    }
    case 'jump-ramp': {
      // Engineered timber & iron off-road kicker ramp with side trusses
      const len = entity.length ?? 10;
      const wid = entity.width ?? 3.0;
      const isHighKick = Boolean(entity.highKick);
      const deck = new THREE.Mesh(
        new THREE.BoxGeometry(wid, 0.36, len),
        new THREE.MeshStandardMaterial({
          color: isHighKick ? '#0e7490' : '#92400e',
          roughness: isHighKick ? 0.45 : 0.72,
          metalness: isHighKick ? 0.35 : 0.05,
        }),
      );
      deck.rotation.x = isHighKick ? 0.24 : 0.2;
      deck.position.y = isHighKick ? 0.68 : 0.56;
      deck.castShadow = true;
      deck.receiveShadow = true;
      group.add(deck);

      const trussMat = new THREE.MeshStandardMaterial({ color: '#451a03', roughness: 0.85 });
      for (const sx of [-wid * 0.46, wid * 0.46]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, isHighKick ? 1.65 : 1.35, 0.28), trussMat);
        leg.position.set(sx, isHighKick ? 0.8 : 0.65, -len * 0.4);
        group.add(leg);
        if (isHighKick) {
          const railStrip = new THREE.Mesh(
            new THREE.BoxGeometry(0.16, 0.14, len),
            new THREE.MeshBasicMaterial({ color: '#22d3ee' }),
          );
          railStrip.rotation.x = 0.24;
          railStrip.position.set(sx, 0.88, 0);
          group.add(railStrip);
        }
      }
      const lip = new THREE.Mesh(
        new THREE.BoxGeometry(wid + 0.14, isHighKick ? 0.22 : 0.16, 0.6),
        new THREE.MeshBasicMaterial({ color: isHighKick ? '#22d3ee' : '#facc15' }),
      );
      lip.position.set(0, isHighKick ? 1.82 : 1.48, -len * 0.44);
      group.add(lip);
      break;
    }
    case 'wall-hazard': {
      // Reinforced concrete/steel barrier wall with high-contrast warning stripes & top beacons
      const wid = entity.width ?? 5.5;
      const wallH = entity.wallHeight ?? 2.2;
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(wid, wallH, 1.15),
        new THREE.MeshStandardMaterial({
          color: '#1e293b',
          roughness: 0.72,
          metalness: 0.35,
        }),
      );
      slab.position.y = wallH * 0.5;
      slab.castShadow = true;
      slab.receiveShadow = true;
      group.add(slab);

      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(wid + 0.18, 0.26, 1.34),
        new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.75, roughness: 0.3 }),
      );
      cap.position.y = wallH + 0.08;
      cap.castShadow = true;
      group.add(cap);

      // Alternating bold yellow/red hazard stripe blocks across the rider-facing (+z) face
      const stripeCount = Math.max(4, Math.floor(wid / 0.85));
      const stripeW = (wid - 0.2) / stripeCount;
      const yellowMat = new THREE.MeshBasicMaterial({ color: '#facc15' });
      const redMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
      for (let i = 0; i < stripeCount; i += 1) {
        const sx = -wid * 0.5 + 0.1 + (i + 0.5) * stripeW;
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(stripeW * 0.92, 0.52, 0.08),
          i % 2 === 0 ? yellowMat : redMat,
        );
        stripe.position.set(sx, wallH * 0.54, 0.6);
        group.add(stripe);
      }

      // Vertical steel buttresses & glowing red top beacons
      const buttressMat = new THREE.MeshStandardMaterial({
        color: '#334155',
        metalness: 0.65,
        roughness: 0.35,
      });
      const beaconMat = new THREE.MeshBasicMaterial({ color: '#ff3b5c' });
      for (const bx of [-wid * 0.42, 0, wid * 0.42]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, wallH + 0.2, 1.38), buttressMat);
        post.position.set(bx, wallH * 0.5, 0);
        group.add(post);
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), beaconMat);
        beacon.position.set(bx, wallH + 0.38, 0);
        group.add(beacon);
      }
      break;
    }
    case 'rolling-stone': {
      // Oncoming giant jagged boulder with ember crack bands & ground warning halo
      const radius = Math.max(0.9, (entity.width ?? 2.2) * 0.5);
      const warning = new THREE.Mesh(
        new THREE.TorusGeometry(radius + 0.1, 0.085, 8, 22),
        new THREE.MeshBasicMaterial({ color: '#f97316' }),
      );
      warning.rotation.x = Math.PI / 2;
      warning.position.y = 0.12;
      group.add(warning);

      const boulderSpin = new THREE.Group();
      boulderSpin.position.y = radius;
      const stoneMat = new THREE.MeshStandardMaterial({
        color: '#57534e',
        roughness: 0.88,
        metalness: 0.12,
      });
      const core = new THREE.Mesh(new THREE.DodecahedronGeometry(radius * 0.98, 1), stoneMat);
      core.castShadow = true;
      core.receiveShadow = true;
      boulderSpin.add(core);

      // Jagged protruding stone chunks so rolling spin reads sharply
      const chunkMat = new THREE.MeshStandardMaterial({ color: '#44403c', roughness: 0.92 });
      const offsets: Array<[number, number, number]> = [
        [radius * 0.65, radius * 0.25, 0],
        [-radius * 0.62, -radius * 0.2, radius * 0.22],
        [0, radius * 0.58, -radius * 0.48],
        [0.18, -radius * 0.55, radius * 0.45],
      ];
      for (const [ox, oy, oz] of offsets) {
        const chunk = new THREE.Mesh(new THREE.DodecahedronGeometry(radius * 0.36, 0), chunkMat);
        chunk.position.set(ox, oy, oz);
        chunk.castShadow = true;
        boulderSpin.add(chunk);
      }

      // Glowing amber/ember crack bands encircling the boulder
      const bandMat = new THREE.MeshBasicMaterial({ color: '#fb923c' });
      const bandA = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.95, 0.055, 6, 18), bandMat);
      const bandB = bandA.clone();
      bandB.rotation.y = Math.PI / 2;
      boulderSpin.add(bandA, bandB);

      group.add(boulderSpin);
      group.userData.boulderSpin = boulderSpin;
      break;
    }
    case 'friction-patch': {
      const len = entity.length ?? 28;
      const wid = entity.width ?? 3.6;
      const color =
        entity.surface === 'ice'
          ? '#7dd3fc'
          : entity.surface === 'oil-slick'
            ? '#3b0764'
            : entity.surface === 'loose-gravel'
              ? '#a8a29e'
              : entity.surface === 'sand'
                ? '#f59e0b'
                : '#57280a';
      const isGlossy = entity.surface === 'ice' || entity.surface === 'oil-slick';
      const patch = new THREE.Mesh(
        new THREE.PlaneGeometry(wid, len),
        new THREE.MeshStandardMaterial({
          color,
          transparent: true,
          opacity: entity.surface === 'ice' ? 0.74 : entity.surface === 'oil-slick' ? 0.88 : 0.82,
          roughness: isGlossy ? 0.08 : 0.95,
          metalness: entity.surface === 'oil-slick' ? 0.85 : entity.surface === 'ice' ? 0.45 : 0,
          side: THREE.DoubleSide,
        }),
      );
      patch.rotation.x = -Math.PI / 2;
      patch.position.y = 0.14;
      patch.receiveShadow = true;
      group.add(patch);
      break;
    }
    case 'checkpoint': {
      // Grand full-width guaranteed Checkpoint Gate archway with glowing beacon & (?) / (???) emblem
      const isJackpot = entity.checkpointGuaranteedKind === 'triple';
      const accentHex = isJackpot ? '#e879f9' : '#22d3ee';
      const postMat = new THREE.MeshStandardMaterial({
        color: '#0f172a',
        metalness: 0.7,
        roughness: 0.25,
      });
      const glowMat = new THREE.MeshBasicMaterial({ color: accentHex });
      for (const sx of [-7.8, 7.8]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.62, 7.8, 0.62), postMat);
        pillar.position.set(sx, 3.9, 0);
        pillar.castShadow = true;
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.24, 7.2, 0.68), glowMat);
        strip.position.set(sx, 3.6, 0);
        group.add(pillar, strip);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(16.4, 0.92, 0.65), postMat);
      beam.position.set(0, 7.45, 0);
      const beamGlow = new THREE.Mesh(new THREE.BoxGeometry(16.0, 0.28, 0.72), glowMat);
      beamGlow.position.set(0, 7.05, 0);
      const core = new THREE.Mesh(
        new THREE.BoxGeometry(1.55, 1.55, 1.55),
        new THREE.MeshStandardMaterial({
          map: isJackpot ? texTriple : texSingle,
          emissive: accentHex,
          emissiveIntensity: 0.55,
          roughness: 0.2,
        }),
      );
      core.position.set(0, 4.9, 0);
      const ribbon = new THREE.Mesh(
        new THREE.PlaneGeometry(15.2, 0.55),
        new THREE.MeshBasicMaterial({
          color: accentHex,
          transparent: true,
          opacity: 0.45,
          side: THREE.DoubleSide,
        }),
      );
      ribbon.position.set(0, 1.4, 0);
      group.add(beam, beamGlow, core, ribbon);
      break;
    }
    case 'biome-portal': {
      // Glowing Endless Mode Biome Transition Portal archway (IMP-1)
      const portalScene = entity.portalSceneId ? SCENE_BY_ID[entity.portalSceneId] : null;
      const accentHex = portalScene?.edgeColor ?? '#38bdf8';
      const postMat = new THREE.MeshStandardMaterial({
        color: '#0f172a',
        metalness: 0.75,
        roughness: 0.22,
      });
      const glowMat = new THREE.MeshBasicMaterial({
        color: accentHex,
        transparent: true,
        opacity: 0.85,
      });
      for (const sx of [-8.2, 8.2]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.58, 8.4, 0.58), postMat);
        pillar.position.set(sx, 4.2, 0);
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.24, 7.8, 0.64), glowMat);
        strip.position.set(sx, 4.0, 0);
        group.add(pillar, strip);
      }
      const archBeam = new THREE.Mesh(new THREE.BoxGeometry(17.2, 0.7, 0.62), glowMat);
      archBeam.position.set(0, 8.1, 0);
      const veil = new THREE.Mesh(
        new THREE.PlaneGeometry(15.8, 7.6),
        new THREE.MeshBasicMaterial({
          color: accentHex,
          transparent: true,
          opacity: 0.14,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      veil.position.set(0, 4.0, 0);
      group.add(archBeam, veil);
      break;
    }
    case 'speed-ring': {
      // Hovering golden Yellow Magic Ring portal (100 / 200 / 300+ km/h challenge)
      const tier = entity.ringTier ?? 1;
      const ringMat = new THREE.MeshStandardMaterial({
        color: '#facc15',
        emissive: '#f59e0b',
        emissiveIntensity: 0.9,
        metalness: 0.75,
        roughness: 0.16,
      });
      const mainRing = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.22, 12, 36), ringMat);
      mainRing.position.y = 2.4;
      group.add(mainRing);

      const outerAura = new THREE.Mesh(
        new THREE.TorusGeometry(2.72, 0.085, 8, 32),
        new THREE.MeshBasicMaterial({
          color: '#f59e0b',
          transparent: true,
          opacity: 0.72,
        }),
      );
      outerAura.position.y = 2.4;
      group.add(outerAura);

      const magicHalo = new THREE.Mesh(
        new THREE.TorusGeometry(1.9, 0.1, 8, 28),
        new THREE.MeshBasicMaterial({
          color: '#fef08a',
          transparent: true,
          opacity: 0.88,
        }),
      );
      magicHalo.position.y = 2.4;
      group.add(magicHalo);

      const portalDiscMat = new THREE.MeshBasicMaterial({
        color: '#fde047',
        transparent: true,
        opacity: entity.isActionRing ? 0.24 : 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const portalDisc = new THREE.Mesh(new THREE.CircleGeometry(1.88, 28), portalDiscMat);
      portalDisc.position.y = 2.4;
      group.add(portalDisc);

      // Tier crystal gems along the top rim (1 / 2 / 3 gems)
      const gemMat = new THREE.MeshBasicMaterial({
        color: tier === 3 ? '#f472b6' : tier === 2 ? '#fb923c' : '#fef08a',
      });
      for (let g = 0; g < tier; g += 1) {
        const angle = Math.PI * 0.5 + (g - (tier - 1) * 0.5) * 0.42;
        const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), gemMat);
        gem.position.set(Math.cos(angle) * 2.55, 2.4 + Math.sin(angle) * 2.55, 0);
        group.add(gem);
      }

      // Golden Action Ring carries a radiant rotating Golden Action Token inside its center!
      if (entity.isActionRing) {
        outerAura.scale.setScalar(1.08);
        const tokenTier = entity.specialTier ?? tier;
        const tokenColor = tokenTier === 3 ? '#f472b6' : tokenTier === 2 ? '#fb923c' : '#facc15';
        const innerToken = new THREE.Group();
        innerToken.position.y = 2.4;

        const tokenCore = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.78, 0),
          new THREE.MeshStandardMaterial({
            color: '#fde047',
            emissive: tokenColor,
            emissiveIntensity: 1.25,
            metalness: 0.8,
            roughness: 0.1,
          }),
        );
        const tokenRingA = new THREE.Mesh(
          new THREE.TorusGeometry(1.12, 0.08, 8, 24),
          new THREE.MeshBasicMaterial({ color: tokenColor }),
        );
        const tokenRingB = new THREE.Mesh(
          new THREE.TorusGeometry(1.12, 0.07, 8, 24),
          new THREE.MeshBasicMaterial({ color: '#fef08a' }),
        );
        tokenRingB.rotation.y = Math.PI / 2;
        innerToken.add(tokenCore, tokenRingA, tokenRingB);
        group.add(innerToken);
        group.userData.innerToken = innerToken;
      }

      group.userData.magicHalo = magicHalo;
      break;
    }
    case 'special-action-token': {
      // Radiant Star-Emblem Special Action Token colored by ring stage (1 / 2 / 3)
      const tier = entity.specialTier ?? 1;
      const done = Boolean(entity.specialTokenId && completedSpecials.has(entity.specialTokenId));
      const baseColor = tier === 3 ? '#f472b6' : tier === 2 ? '#fb923c' : '#facc15';
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.82, 0),
        new THREE.MeshStandardMaterial({
          color: '#fde047',
          emissive: baseColor,
          emissiveIntensity: done ? 0.6 : 1.15,
          metalness: 0.78,
          roughness: 0.12,
          transparent: done,
          opacity: done ? 0.78 : 1.0,
        }),
      );
      core.position.y = 1.35;
      core.castShadow = true;

      const specialSpin = new THREE.Group();
      specialSpin.position.y = 1.35;
      const ringA = new THREE.Mesh(
        new THREE.TorusGeometry(1.24, 0.085, 8, 28),
        new THREE.MeshBasicMaterial({ color: baseColor }),
      );
      const ringB = new THREE.Mesh(
        new THREE.TorusGeometry(1.24, 0.08, 8, 28),
        new THREE.MeshBasicMaterial({ color: '#fef08a' }),
      );
      ringB.rotation.y = Math.PI / 2;
      const sparkle = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.24, 0),
        new THREE.MeshBasicMaterial({ color: '#ffffff' }),
      );
      sparkle.position.set(1.24, 0, 0);
      specialSpin.add(ringA, ringB, sparkle);

      group.add(core, specialSpin);
      group.userData.specialSpin = specialSpin;
      break;
    }
  }

  return group;
}

function buildRibbonGeometry(numRows: number, numCols: number): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const vertCount = numRows * numCols;
  const positions = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  for (let r = 0; r < numRows - 1; r += 1) {
    for (let c = 0; c < numCols - 1; c += 1) {
      const a = r * numCols + c;
      const b = a + 1;
      const d = (r + 1) * numCols + c;
      const e = d + 1;
      indices.push(a, d, b, b, d, e);
    }
  }

  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function pickSurfaceColors(
  sceneDef: SceneDefinition,
  style: OffRoadSurfaceStyle,
  worldZ: number,
  tmpCenter: THREE.Color,
  tmpRut: THREE.Color,
  tmpBerm: THREE.Color,
): void {
  tmpBerm.set(sceneDef.bermColor);

  switch (style) {
    case 'wood-plank': {
      const isDarkPlank = Math.floor(worldZ / 2.2) % 2 === 0;
      tmpCenter.set(sceneDef.plankColor).offsetHSL(0, 0, isDarkPlank ? -0.05 : 0.06);
      tmpRut.set(sceneDef.plankColor).offsetHSL(0, 0, -0.14);
      break;
    }
    case 'gravel':
      tmpCenter.set(sceneDef.trailSecondaryColor);
      tmpRut.set(sceneDef.rutColor).lerp(tmpCenter, 0.35);
      break;
    case 'rock-ledge': {
      const speckle = Math.sin(worldZ * 0.65) * 0.04;
      tmpCenter.set('#78716c').offsetHSL(0, 0, speckle);
      tmpRut.set('#57534e');
      break;
    }
    case 'snow-pack':
      tmpCenter.set('#e2e8f0');
      tmpRut.set('#7dd3fc');
      break;
    case 'sand-dune':
      tmpCenter.set('#d97706').offsetHSL(0, 0, Math.sin(worldZ * 0.3) * 0.04);
      tmpRut.set('#b45309');
      break;
    case 'cyber-grid': {
      const pulse = Math.floor(worldZ / 4.5) % 2 === 0;
      tmpCenter.set(pulse ? '#1e1b4b' : '#312e81');
      tmpRut.set('#22d3ee').lerp(tmpCenter, 0.55);
      break;
    }
    case 'basalt-lava': {
      const vein = Math.sin(worldZ * 0.45) > 0.72;
      tmpCenter.set(sceneDef.trailPrimaryColor);
      tmpRut.set(vein ? '#ea580c' : sceneDef.rutColor);
      break;
    }
    case 'ice-glaze': {
      // Mirror-smooth low-friction glacial sheen
      const glint = Math.sin(worldZ * 0.4) > 0.5 ? 0.06 : 0;
      tmpCenter.set('#bae6fd').offsetHSL(0, 0, glint);
      tmpRut.set('#38bdf8');
      break;
    }
    case 'washboard-slip': {
      // Slight loss-of-control: corrugated loose gravel washboard stripes
      const ridge = Math.floor(worldZ / 1.5) % 2 === 0;
      tmpCenter.set(ridge ? '#a8a29e' : '#78716c');
      tmpRut.set(ridge ? '#d6d3d1' : '#57534e');
      break;
    }
    case 'black-ice': {
      // Serious loss-of-control: glossy dark obsidian oil/black-ice sheen
      const sheen = Math.floor(worldZ / 2.6) % 2 === 0;
      tmpCenter.set(sheen ? '#1e1b4b' : '#0f172a');
      tmpRut.set(sheen ? '#a855f7' : '#0284c7');
      break;
    }
    default: {
      const grain = Math.sin(worldZ * 0.35) * 0.04;
      tmpCenter.set(sceneDef.trailPrimaryColor).offsetHSL(0, 0, grain);
      tmpRut.set(sceneDef.rutColor);
      break;
    }
  }
}

function buildSlingshotRig() {
  const group = new THREE.Group();

  const timberMat = new THREE.MeshStandardMaterial({ color: '#6b3e26', roughness: 0.85 });
  const ironMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    metalness: 0.8,
    roughness: 0.28,
  });
  const moundMat = new THREE.MeshStandardMaterial({ color: '#57534e', roughness: 0.94 });
  const bandMat = new THREE.MeshStandardMaterial({
    color: '#eab308',
    roughness: 0.42,
    metalness: 0.12,
  });
  const pouchMat = new THREE.MeshStandardMaterial({ color: '#451a03', roughness: 0.82 });

  const makeForkPost = (side: -1 | 1) => {
    const post = new THREE.Group();
    post.position.set(side * 3.15, 0, -0.5);

    const mound = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 0), moundMat);
    mound.scale.set(1.22, 0.58, 1.1);
    mound.position.y = 0.2;
    mound.castShadow = true;
    mound.receiveShadow = true;
    post.add(mound);

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 1.55, 10), timberMat);
    shaft.position.y = 0.95;
    shaft.castShadow = true;
    post.add(shaft);

    const braceRing = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.2, 10), ironMat);
    braceRing.position.y = 1.48;
    post.add(braceRing);

    const upperPivot = new THREE.Group();
    upperPivot.position.y = 1.6;
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.27, 2.05, 10), timberMat);
    arm.position.set(side * 0.18, 0.95, 0);
    arm.rotation.z = -side * 0.18;
    arm.castShadow = true;
    upperPivot.add(arm);

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.3, 12), ironMat);
    collar.position.set(side * 0.35, 1.85, 0);
    upperPivot.add(collar);

    const eyelet = new THREE.Object3D();
    eyelet.position.set(side * 0.35, 1.85, 0);
    upperPivot.add(eyelet);

    post.add(upperPivot);
    group.add(post);
    return { post, upperPivot, eyelet };
  };

  const leftFork = makeForkPost(-1);
  const rightFork = makeForkPost(1);

  const unitCylGeo = new THREE.CylinderGeometry(1, 1, 1, 12);
  const leftBand = new THREE.Mesh(unitCylGeo, bandMat);
  const rightBand = new THREE.Mesh(unitCylGeo, bandMat);
  leftBand.castShadow = true;
  rightBand.castShadow = true;
  group.add(leftBand, rightBand);

  const pouchGroup = new THREE.Group();
  const pouchBack = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.55, 0.18), pouchMat);
  pouchBack.position.y = 0.18;
  pouchBack.castShadow = true;
  const pouchLipL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.55, 0.52), pouchMat);
  pouchLipL.position.set(-0.66, 0.18, -0.2);
  const pouchLipR = pouchLipL.clone();
  pouchLipR.position.x = 0.66;
  pouchGroup.add(pouchBack, pouchLipL, pouchLipR);
  group.add(pouchGroup);

  const aimDots: THREE.Mesh[] = [];
  for (let i = 0; i < 10; i += 1) {
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.14 + (1 - i / 10) * 0.06, 10, 8),
      new THREE.MeshBasicMaterial({
        color: '#fde047',
        transparent: true,
        opacity: 0.92 - i * 0.065,
      }),
    );
    aimDots.push(dot);
    group.add(dot);
  }

  return {
    group,
    leftFork,
    rightFork,
    leftBand,
    rightBand,
    bandMat,
    pouchGroup,
    aimDots,
    dispose: () => unitCylGeo.dispose(),
  };
}

function buildLayeredTreeMesh(propMat: THREE.MeshStandardMaterial, trunkMat: THREE.MeshStandardMaterial): THREE.Group {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 1.3, 8), trunkMat);
  trunk.position.y = 0.65;
  trunk.castShadow = true;
  g.add(trunk);

  const tiers = [
    { r: 1.45, h: 1.9, y: 1.9 },
    { r: 1.12, h: 1.7, y: 2.95 },
    { r: 0.74, h: 1.45, y: 3.9 },
  ];
  for (const t of tiers) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 7), propMat);
    cone.position.y = t.y;
    cone.castShadow = true;
    g.add(cone);
  }
  return g;
}

/**
 * Self-contained 60fps Three.js procedural 3D off-road downhill scene with
 * gradient sky dome, distant mountains, clouds, shadows, textured scrolling off-road trail,
 * multi-tier props, detailed vehicles, helmeted/scarfed stickman, and volumetric slingshot rig.
 */
export function Scene3DCanvas({
  runStateRef,
  trackRef,
  inputRef,
  slingshotDragRef,
  stickmanColor,
  vehicleId,
  paused,
  cameraFocus = 'trail',
  onHudSnapshot,
  onMysteryBoxHit,
  onSlotFullPulse,
}: Scene3DCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState(false);

  const stickmanRigRef = useRef<StickmanRig | null>(null);
  const vehicleSlotRef = useRef<THREE.Group | null>(null);
  const propsRef = useRef({
    paused,
    cameraFocus,
    onHudSnapshot,
    onMysteryBoxHit,
    onSlotFullPulse,
  });
  propsRef.current = {
    paused,
    cameraFocus,
    onHudSnapshot,
    onMysteryBoxHit,
    onSlotFullPulse,
  };

  useEffect(() => {
    stickmanRigRef.current?.updateColor(stickmanColor);
  }, [stickmanColor]);

  useEffect(() => {
    const slot = vehicleSlotRef.current;
    if (!slot) return;
    while (slot.children.length > 0) {
      slot.remove(slot.children[0]);
    }
    slot.add(buildVehicleMesh(vehicleId));
  }, [vehicleId]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(host.clientWidth || 390, host.clientHeight || 780);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const initialSceneDef = SCENE_BY_ID[runStateRef.current.sceneId];
    scene.background = new THREE.Color(initialSceneDef.skyTop);
    scene.fog = new THREE.FogExp2(initialSceneDef.fogColor, 0.0052);

    const camera = new THREE.PerspectiveCamera(
      60,
      (host.clientWidth || 390) / (host.clientHeight || 780),
      0.5,
      380,
    );
    camera.position.set(0, 5.8, 11.5);

    // Rich 3-point sunlit outdoor lighting with soft real-time shadows
    const hemiLight = new THREE.HemisphereLight('#f0f9ff', '#3f3f46', 1.15);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight('#fffbeb', 1.25);
    dirLight.position.set(18, 32, 22);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(1024, 1024);
    dirLight.shadow.camera.near = 5;
    dirLight.shadow.camera.far = 95;
    dirLight.shadow.camera.left = -22;
    dirLight.shadow.camera.right = 22;
    dirLight.shadow.camera.top = 24;
    dirLight.shadow.camera.bottom = -28;
    dirLight.shadow.bias = -0.0008;
    scene.add(dirLight);
    scene.add(dirLight.target);

    // Panoramic environment (sky dome, sun & halo, jagged mountains, drifting clouds)
    const envRig = buildEnvironmentRig(initialSceneDef);
    scene.add(envRig.root);

    // Procedural textures
    const trailGrainTex = createTrailGrainTexture();
    const texSingle = makeQuestionTexture('?', '#38bdf8', '#0284c7', '#fde047', '#ffffff');
    const texTriple = makeQuestionTexture('???', '#f0abfc', '#9333ea', '#fde047', '#ffffff');

    // Rider hierarchy
    const riderRoot = new THREE.Group();
    const riderSpinGroup = new THREE.Group();
    riderRoot.add(riderSpinGroup);

    const vehicleSlot = new THREE.Group();
    vehicleSlot.add(buildVehicleMesh(vehicleId));
    vehicleSlotRef.current = vehicleSlot;
    riderSpinGroup.add(vehicleSlot);

    const stickman = buildStickmanRig(stickmanColor);
    stickmanRigRef.current = stickman;
    riderSpinGroup.add(stickman.root);

    const vfx = buildRiderVfxRig();
    riderRoot.add(vfx.root);
    scene.add(riderRoot);

    // Realistic 3D Slingshot Rig
    const slingshotRig = buildSlingshotRig();
    scene.add(slingshotRig.group);

    // Textured Continuous Winding Off-Road Trail Ribbon
    const trailGeo = buildRibbonGeometry(TRAIL_SAMPLES, TRAIL_CROSS_VERTS);
    const trailMat = new THREE.MeshStandardMaterial({
      map: trailGrainTex,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    const trailMesh = new THREE.Mesh(trailGeo, trailMat);
    trailMesh.receiveShadow = true;
    scene.add(trailMesh);

    // Textured Continuous Undulating Off-Road Wilderness Terrain Banks
    const terrainGeoL = buildRibbonGeometry(TRAIL_SAMPLES, TERRAIN_CROSS_VERTS);
    const terrainGeoR = buildRibbonGeometry(TRAIL_SAMPLES, TERRAIN_CROSS_VERTS);
    const terrainMat = new THREE.MeshStandardMaterial({
      map: trailGrainTex,
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const terrainMeshL = new THREE.Mesh(terrainGeoL, terrainMat);
    const terrainMeshR = new THREE.Mesh(terrainGeoR, terrainMat);
    terrainMeshL.receiveShadow = true;
    terrainMeshR.receiveShadow = true;
    scene.add(terrainMeshL, terrainMeshR);

    // Glitch-free Modulo World-Slot Ring-Buffer for roadside props!
    // Each world slot index maps permanently to the SAME mesh pair so trees NEVER morph or swap!
    const propMat = new THREE.MeshStandardMaterial({
      color: initialSceneDef.propColor,
      roughness: 0.8,
    });
    const rockMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.92 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.9 });
    const NUM_PROP_ROWS = 24;
    const PROP_ROW_SPACING = 10;

    interface PropPair {
      left: THREE.Group;
      right: THREE.Group;
      leftExtra: number;
      rightExtra: number;
      leftScale: number;
      rightScale: number;
    }

    const buildPropBySeed = (seedVal: number): THREE.Group => {
      const mod = seedVal % 11;
      let g: THREE.Group;
      if (mod === 0 || mod === 5) {
        g = new THREE.Group();
        const r1 = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.95 + (seedVal % 3) * 0.22, 0),
          rockMat,
        );
        r1.scale.set(1.25, 0.72, 1.0);
        r1.position.y = 0.52;
        r1.castShadow = true;
        const r2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 0), rockMat);
        r2.position.set(0.75, 0.35, 0.28);
        r2.castShadow = true;
        g.add(r1, r2);
      } else if (mod === 3) {
        g = new THREE.Group();
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 2.2, 8), trunkMat);
        post.position.y = 1.1;
        post.castShadow = true;
        const sign = new THREE.Mesh(
          new THREE.BoxGeometry(0.75, 0.36, 0.12),
          new THREE.MeshBasicMaterial({ color: '#f59e0b' }),
        );
        sign.position.set(0.28, 1.9, 0);
        g.add(post, sign);
      } else {
        g = buildLayeredTreeMesh(propMat, trunkMat);
      }
      g.rotation.y = (seedVal * 2.39996) % (Math.PI * 2);
      return g;
    };

    const propRows: PropPair[] = [];
    for (let r = 0; r < NUM_PROP_ROWS; r += 1) {
      const left = buildPropBySeed(r * 7 + 1);
      const right = buildPropBySeed(r * 13 + 4);
      const leftExtra = (r % 3 === 0 ? 1.5 : 3.2) + ((r * 37) % 7) * 1.15;
      const rightExtra = ((r + 1) % 3 === 0 ? 1.5 : 3.2) + ((r * 53) % 7) * 1.15;
      const leftScale = 0.85 + ((r * 17) % 5) * 0.09;
      const rightScale = 0.85 + ((r * 23) % 5) * 0.09;
      scene.add(left, right);
      propRows.push({ left, right, leftExtra, rightExtra, leftScale, rightScale });
    }

    // Finish line arch (Level Mode 5 km)
    const finishArch = new THREE.Group();
    const archMat = new THREE.MeshBasicMaterial({ color: '#10b981' });
    const pillarL = new THREE.Mesh(new THREE.BoxGeometry(0.75, 8.2, 0.75), archMat);
    pillarL.position.set(-5.8, 4.1, 0);
    const pillarR = pillarL.clone();
    pillarR.position.x = 5.8;
    const crossBar = new THREE.Mesh(new THREE.BoxGeometry(12.6, 1.25, 0.6), archMat);
    crossBar.position.set(0, 7.8, 0);
    finishArch.add(pillarL, pillarR, crossBar);
    scene.add(finishArch);

    const BRIDGE_ROWS = 24;
    const BRIDGE_PILLARS = 5;
    interface BridgeRenderRig {
      group: THREE.Group;
      deckGeo: THREE.BufferGeometry;
      railLGeo: THREE.BufferGeometry;
      railRGeo: THREE.BufferGeometry;
      pillars: THREE.Mesh[];
    }
    const entityMeshes = new Map<string, THREE.Object3D>();
    const bridgeMeshes = new Map<string, BridgeRenderRig>();
    const particles: BurstParticle[] = [];
    const particleGeo = new THREE.BoxGeometry(0.22, 0.22, 0.22);

    // Pooled grounded Cryo Glide 3D ice-path trail segments (IMP-7)
    interface CryoTrailStamp {
      mesh: THREE.Mesh;
      worldZ: number;
      worldX: number;
      worldYOffset: number;
      age: number;
      maxAge: number;
      widthScale: number;
      yaw: number;
      pitch: number;
    }
    const CRYO_TRAIL_POOL = 28;
    const cryoTrailGeo = new THREE.BoxGeometry(1.8, 0.05, 2.75);
    const cryoStamps: CryoTrailStamp[] = [];
    const cryoFreePool: THREE.Mesh[] = [];
    for (let i = 0; i < CRYO_TRAIL_POOL; i += 1) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? '#bae6fd' : '#38bdf8',
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      });
      const m = new THREE.Mesh(cryoTrailGeo, mat);
      m.visible = false;
      scene.add(m);
      cryoFreePool.push(m);
    }
    let lastCryoStampZ = -999;

    const spawnBurst = (color: string, count: number, x: number, y: number, z: number, speed = 8) => {
      for (let i = 0; i < count; i += 1) {
        if (particles.length > 90) break;
        const m = new THREE.Mesh(particleGeo, new THREE.MeshBasicMaterial({ color }));
        m.position.set(x, y + 0.5, z);
        scene.add(m);
        particles.push({
          mesh: m,
          vx: (Math.random() - 0.5) * speed * 1.4,
          vy: Math.random() * speed + 2,
          vz: (Math.random() - 0.5) * speed,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.4,
        });
      }
    };

    const upVec = new THREE.Vector3(0, 1, 0);
    const tmpA = new THREE.Vector3();
    const tmpB = new THREE.Vector3();
    const tmpDir = new THREE.Vector3();
    const tmpMid = new THREE.Vector3();
    const tmpColorCenter = new THREE.Color();
    const tmpColorRut = new THREE.Color();
    const tmpColorBerm = new THREE.Color();
    const tmpColorCenterB = new THREE.Color();
    const tmpColorRutB = new THREE.Color();
    const tmpColorBermB = new THREE.Color();
    const tmpTerrainBase = new THREE.Color();
    const tmpTerrainHill = new THREE.Color();
    const tmpTerrainBaseB = new THREE.Color();
    const tmpTerrainHillB = new THREE.Color();
    const tmpTargetBg = new THREE.Color();
    const tmpTargetFog = new THREE.Color();
    const tmpTargetProp = new THREE.Color();
    const tmpBandColor = new THREE.Color();
    const colYellow = new THREE.Color('#eab308');
    const colOrange = new THREE.Color('#f97316');
    const colRed = new THREE.Color('#ef4444');
    const colPlasmaOuter = new THREE.Color('#38bdf8');
    const colPlasmaCore = new THREE.Color('#e0f2fe');
    const colFlameOuter = new THREE.Color('#fb923c');
    const colFlameCore = new THREE.Color('#fef9c3');
    const colShieldNormal = new THREE.Color('#22d3ee');
    const colShieldSuper = new THREE.Color('#facc15');
    const colTornadoEven = new THREE.Color('#a855f7');
    const colTornadoOdd = new THREE.Color('#f0abfc');
    const colTornadoSuperEven = new THREE.Color('#ef4444');
    const colTornadoSuperOdd = new THREE.Color('#fbbf24');

    const updateBandMesh = (
      mesh: THREE.Mesh,
      start: THREE.Vector3,
      end: THREE.Vector3,
      radius: number,
    ) => {
      tmpDir.subVectors(end, start);
      const len = Math.max(0.05, tmpDir.length());
      tmpMid.addVectors(start, end).multiplyScalar(0.5);
      mesh.position.copy(tmpMid);
      tmpDir.normalize();
      mesh.quaternion.setFromUnitVectors(upVec, tmpDir);
      mesh.scale.set(radius, len, radius);
    };

    let shakeMag = 0;
    let slotFullAnim = 0;
    let titanSlamAnim = 0;
    let lastHudPush = 0;
    let lastFrameTime = performance.now();
    let rafId = 0;
    const camPosTarget = new THREE.Vector3();
    const camLookTarget = new THREE.Vector3();

    const handleResize = () => {
      if (!host) return;
      const w = host.clientWidth || 390;
      const h = host.clientHeight || 780;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(host);

    const handleEffectEvent = (ev: EffectEvent) => {
      soundEngine.playEffect(ev.type);
      switch (ev.type) {
        case 'powerup-rocket':
          spawnBurst('#fb923c', 16, ev.x, ev.y, 0, 11);
          shakeMag = Math.max(shakeMag, 0.3);
          break;
        case 'powerup-shield':
          spawnBurst('#22d3ee', 12, ev.x, ev.y, 0, 8);
          break;
        case 'shield-break':
          spawnBurst('#67e8f9', 20, ev.x, ev.y, 0, 14);
          shakeMag = Math.max(shakeMag, 0.55);
          break;
        case 'powerup-shockwave':
          spawnBurst('#facc15', 18, ev.x, ev.y, 0, 12);
          spawnBurst('#fef08a', 10, ev.x, ev.y + 0.8, 0, 15);
          shakeMag = Math.max(shakeMag, 0.55);
          break;
        case 'powerup-tornado':
          spawnBurst('#c084fc', 20, ev.x, ev.y, 0, 12);
          shakeMag = Math.max(shakeMag, 0.35);
          break;
        case 'tornado-end':
          spawnBurst('#e9d5ff', 14, ev.x, ev.y, 0, 10);
          break;
        case 'powerup-cryo':
          spawnBurst('#7dd3fc', 18, ev.x, ev.y, 0, 9);
          break;
        case 'powerup-glider':
          spawnBurst('#34d399', 16, ev.x, ev.y + 1.2, 0, 9);
          break;
        case 'powerup-titan':
          spawnBurst('#f43f5e', 18, ev.x, ev.y, 0, 12);
          titanSlamAnim = 0.7;
          shakeMag = Math.max(shakeMag, 0.45);
          break;
        case 'titan-smash':
          spawnBurst('#fda4af', 18, ev.x, ev.y, 0, 14);
          titanSlamAnim = 0.55;
          shakeMag = Math.max(shakeMag, 0.55);
          break;
        case 'super-powerup':
          spawnBurst('#fde047', 26, ev.x, ev.y + 0.8, 0, 16);
          spawnBurst('#ffffff', 12, ev.x, ev.y + 1.0, 0, 13);
          shakeMag = Math.max(shakeMag, 0.65);
          break;
        case 'biome-portal':
          spawnBurst('#38bdf8', 22, ev.x, ev.y + 1.5, 0, 12);
          spawnBurst('#e879f9', 14, ev.x, ev.y + 1.5, 0, 11);
          break;
        case 'dash-pad':
          spawnBurst('#22d3ee', 14, ev.x, ev.y, 0, 9);
          break;
        case 'jump-ramp':
          spawnBurst('#facc15', 10, ev.x, ev.y, 0, 7);
          break;
        case 'light-smash':
          spawnBurst('#f59e0b', 14, ev.x, ev.y, 0, 11);
          shakeMag = Math.max(shakeMag, 0.35);
          break;
        case 'heavy-smash':
          spawnBurst('#ef4444', 18, ev.x, ev.y, 0, 14);
          shakeMag = Math.max(shakeMag, 0.5);
          break;
        case 'ice-slide':
          spawnBurst('#bae6fd', 6, ev.x, ev.y, 0, 5);
          break;
        case 'mud-drag':
          spawnBurst('#92400e', 8, ev.x, ev.y, 0, 5);
          break;
        case 'skid-slight':
          spawnBurst('#d6d3d1', 10, ev.x, ev.y, 0, 7);
          break;
        case 'skid-serious':
          spawnBurst('#a855f7', 16, ev.x, ev.y, 0, 10);
          shakeMag = Math.max(shakeMag, 0.35);
          break;
        case 'checkpoint':
          spawnBurst('#22d3ee', 20, ev.x, ev.y + 1, 0, 12);
          spawnBurst('#facc15', 14, ev.x, ev.y + 1, 0, 10);
          break;
        case 'stunt-start':
          spawnBurst('#34d399', 22, ev.x, ev.y, 0, 12);
          break;
        case 'slot-full':
          slotFullAnim = 0.85;
          spawnBurst('#fb7185', 14, ev.x, ev.y + 1.5, 0, 9);
          propsRef.current.onSlotFullPulse();
          break;
        case 'ski-jump-launch':
          spawnBurst('#34d399', 24, ev.x, ev.y, 0, 14);
          break;
        case 'speed-ring-enter':
          spawnBurst('#facc15', 28, ev.x, ev.y + 1.4, 0, 15);
          spawnBurst('#fef08a', 14, ev.x, ev.y + 1.8, 0, 12);
          shakeMag = Math.max(shakeMag, 0.5);
          break;
        case 'speed-ring-exit':
          spawnBurst('#f43f5e', 22, ev.x, ev.y + 1.2, 0, 14);
          spawnBurst('#facc15', 14, ev.x, ev.y + 1.2, 0, 11);
          shakeMag = Math.max(shakeMag, 0.55);
          break;
        case 'speed-ring-end':
          spawnBurst('#fde047', 16, ev.x, ev.y + 1.2, 0, 10);
          break;
        case 'special-token':
          spawnBurst('#fde047', 30, ev.x, ev.y + 1.3, 0, 16);
          spawnBurst('#f472b6', 16, ev.x, ev.y + 1.5, 0, 14);
          shakeMag = Math.max(shakeMag, 0.6);
          break;
      }
    };

    const animate = (now: number) => {
      rafId = window.requestAnimationFrame(animate);
      const rawDt = Math.min(0.05, (now - lastFrameTime) / 1000);
      lastFrameTime = now;

      const state = runStateRef.current;
      const track = trackRef.current;

      if (!propsRef.current.paused) {
        const hadPending = Boolean(state.pendingMysteryBox);
        stepPhysics(state, inputRef.current, track, rawDt);

        if (state.pendingEffects.length > 0) {
          for (const ev of state.pendingEffects) {
            handleEffectEvent(ev);
          }
          state.pendingEffects.length = 0;
        }

        if (!hadPending && state.pendingMysteryBox) {
          propsRef.current.onMysteryBoxHit(state.pendingMysteryBox.kind);
        }
      }

      // Update continuous wind, tire-skid, rocket roar, tornado vortex, cryo ice-skate & glider loops
      soundEngine.updateContinuousAudio({
        speedMs: state.speed,
        airborne: state.airborne,
        controlState: state.controlState,
        active:
          !propsRef.current.paused &&
          (state.phase === 'running' || state.phase === 'launching'),
        rocketActive: state.rocketTimer > 0,
        superRocket: state.superRocket,
        tornadoActive: state.tornadoTimer > 0,
        superTornado: state.superTornado,
        cryoActive: state.cryoTimer > 0,
        gliderActive: state.gliderTimer > 0,
      });

      // Emit subtle gravel/spark skid puffs while losing grip
      if (
        !propsRef.current.paused &&
        state.phase === 'running' &&
        !state.airborne &&
        state.speed > 6 &&
        (state.controlState === 'slip-slight' || state.controlState === 'slip-serious') &&
        Math.random() < (state.controlState === 'slip-serious' ? 0.55 : 0.25)
      ) {
        spawnBurst(
          state.controlState === 'slip-serious' ? '#c084fc' : '#d6d3d1',
          1,
          state.x + (Math.random() - 0.5) * 0.8,
          state.y,
          0.6,
          4.5,
        );
      }

      // Golden speed-ring rush particles around the rider
      if (
        !propsRef.current.paused &&
        state.phase === 'running' &&
        state.speedRingTier > 0 &&
        Math.random() < (state.pitchVisual > 0.2 ? 0.72 : 0.35)
      ) {
        spawnBurst(
          Math.random() < 0.5 ? '#facc15' : '#fef08a',
          1,
          state.x + (Math.random() - 0.5) * 2.2,
          state.y + 0.4 + Math.random() * 1.4,
          -0.6,
          6.5,
        );
      }

      // Radiant starburst particles around the rider during Special Action slow-mo
      if (
        !propsRef.current.paused &&
        state.phase === 'stunt-slowmo' &&
        state.activeSpecialActionTier > 0 &&
        Math.random() < 0.75
      ) {
        const burstColor =
          state.activeSpecialActionTier >= 3
            ? Math.random() < 0.5
              ? '#fde047'
              : '#f472b6'
            : Math.random() < 0.6
              ? '#facc15'
              : '#fef08a';
        spawnBurst(
          burstColor,
          2,
          state.x + (Math.random() - 0.5) * 1.8,
          state.y + 1.0 + Math.random() * 1.6,
          (Math.random() - 0.5) * 1.4,
          9.5,
        );
      }

      // Sync theme colors & panoramic sky dome smoothly over ~1.8s (IMP-1)
      const activeScene = SCENE_BY_ID[state.sceneId];
      tmpTargetBg.set(activeScene.skyTop);
      tmpTargetFog.set(activeScene.fogColor);
      tmpTargetProp.set(activeScene.propColor);
      const envLerp = Math.min(1, rawDt * 2.2);
      (scene.background as THREE.Color).lerp(tmpTargetBg, envLerp);
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.lerp(tmpTargetFog, envLerp);
      }
      propMat.color.lerp(tmpTargetProp, envLerp);
      envRig.updateTheme(activeScene, rawDt);
      envRig.updatePosition(now, state.x, state.speed);

      const riderRoad = sampleRoadPathAt(track, Math.max(0, state.z));
      const riderCenterX = riderRoad.centerX;

      // Update Continuous Winding Off-Road Trail & Wilderness Terrain WITH scrolling UVs!
      const trailPos = trailGeo.attributes.position as THREE.BufferAttribute;
      const trailCol = trailGeo.attributes.color as THREE.BufferAttribute;
      const trailUv = trailGeo.attributes.uv as THREE.BufferAttribute;
      const terrPosL = terrainGeoL.attributes.position as THREE.BufferAttribute;
      const terrColL = terrainGeoL.attributes.color as THREE.BufferAttribute;
      const terrUvL = terrainGeoL.attributes.uv as THREE.BufferAttribute;
      const terrPosR = terrainGeoR.attributes.position as THREE.BufferAttribute;
      const terrColR = terrainGeoR.attributes.color as THREE.BufferAttribute;
      const terrUvR = terrainGeoR.attributes.uv as THREE.BufferAttribute;

      const startZ = Math.floor(Math.max(0, state.z) / TRAIL_STEP_M) * TRAIL_STEP_M - 15;
      for (let r = 0; r < TRAIL_SAMPLES; r += 1) {
        const worldZ = startZ + r * TRAIL_STEP_M;
        const clampedWorldZ = Math.max(0, worldZ);
        const relZ = state.z - worldZ;
        const elev = sampleRelativeElevation(track, clampedWorldZ, Math.max(0, state.z));
        const rp = sampleRoadPathAt(track, clampedWorldZ);
        const relCenterX = rp.centerX - riderCenterX;
        const hw = rp.halfWidth;
        const bank = clamp(-rp.curvature * 14, -0.14, 0.14);
        const vCoord = worldZ * 0.085;

        // Per-worldZ biome cross-fade across 80m Endless seam zones (IMP-1)
        const bio = sampleBiomeBlendAt(track, clampedWorldZ);
        const sceneA = SCENE_BY_ID[bio.sceneA];
        pickSurfaceColors(sceneA, rp.surfaceStyle, worldZ, tmpColorCenter, tmpColorRut, tmpColorBerm);
        tmpTerrainBase.set(sceneA.terrainColor);
        tmpTerrainHill.set(sceneA.terrainColor).offsetHSL(0, -0.04, -0.1);
        if (bio.blend > 0.001 && bio.sceneB !== bio.sceneA) {
          const sceneB = SCENE_BY_ID[bio.sceneB];
          pickSurfaceColors(sceneB, rp.surfaceStyle, worldZ, tmpColorCenterB, tmpColorRutB, tmpColorBermB);
          tmpColorCenter.lerp(tmpColorCenterB, bio.blend);
          tmpColorRut.lerp(tmpColorRutB, bio.blend);
          tmpColorBerm.lerp(tmpColorBermB, bio.blend);
          tmpTerrainBaseB.set(sceneB.terrainColor);
          tmpTerrainHillB.set(sceneB.terrainColor).offsetHSL(0, -0.04, -0.1);
          tmpTerrainBase.lerp(tmpTerrainBaseB, bio.blend);
          tmpTerrainHill.lerp(tmpTerrainHillB, bio.blend);
        }

        const profile: Array<[number, number, THREE.Color, number]> = [
          [-hw - 1.35, -0.32, tmpColorBerm, 0],
          [-hw - 0.15, 0.44, tmpColorBerm, 0.12],
          [-hw * 0.46, -0.06, tmpColorRut, 0.3],
          [0, 0.1, tmpColorCenter, 0.5],
          [hw * 0.46, -0.06, tmpColorRut, 0.7],
          [hw + 0.15, 0.44, tmpColorBerm, 0.88],
          [hw + 1.35, -0.32, tmpColorBerm, 1],
        ];

        for (let c = 0; c < TRAIL_CROSS_VERTS; c += 1) {
          const [dx, dy, col, uCoord] = profile[c];
          const idx = r * TRAIL_CROSS_VERTS + c;
          trailPos.setXYZ(idx, relCenterX + dx, elev + dy + dx * bank, relZ);
          trailCol.setXYZ(idx, col.r, col.g, col.b);
          trailUv.setXY(idx, uCoord, vCoord);
        }

        const hillL = Math.sin(worldZ * 0.045) * 1.4 + Math.cos(worldZ * 0.11) * 0.8;
        const hillR = Math.cos(worldZ * 0.042 + 1.1) * 1.5 + Math.sin(worldZ * 0.095) * 0.9;
        const offsetsL = [-50, -26, -12, -(hw + 1.1)];
        const offsetsR = [hw + 1.1, 12, 26, 50];
        const heightsL = [7.4 + hillL * 1.6, 2.8 + hillL * 0.8, 0.5 + hillL * 0.25, -0.35];
        const heightsR = [-0.35, 0.5 + hillR * 0.25, 2.9 + hillR * 0.8, 7.6 + hillR * 1.6];

        for (let c = 0; c < TERRAIN_CROSS_VERTS; c += 1) {
          const idx = r * TERRAIN_CROSS_VERTS + c;
          const tColL = c <= 1 ? tmpTerrainHill : tmpTerrainBase;
          const tColR = c >= 2 ? tmpTerrainHill : tmpTerrainBase;
          terrPosL.setXYZ(idx, relCenterX + offsetsL[c], elev + heightsL[c], relZ);
          terrColL.setXYZ(idx, tColL.r, tColL.g, tColL.b);
          terrUvL.setXY(idx, c * 0.8, vCoord * 0.7);
          terrPosR.setXYZ(idx, relCenterX + offsetsR[c], elev + heightsR[c], relZ);
          terrColR.setXYZ(idx, tColR.r, tColR.g, tColR.b);
          terrUvR.setXY(idx, c * 0.8, vCoord * 0.7);
        }
      }

      trailPos.needsUpdate = true;
      trailCol.needsUpdate = true;
      trailUv.needsUpdate = true;
      trailGeo.computeVertexNormals();
      terrPosL.needsUpdate = true;
      terrColL.needsUpdate = true;
      terrUvL.needsUpdate = true;
      terrainGeoL.computeVertexNormals();
      terrPosR.needsUpdate = true;
      terrColR.needsUpdate = true;
      terrUvR.needsUpdate = true;
      terrainGeoR.computeVertexNormals();

      // Glitch-free Modulo World-Slot Ring-Buffer for roadside props!
      // Every worldZ slot maps permanently to the SAME mesh instance until exiting behind camera.
      const baseSlot = Math.floor(Math.max(0, state.z) / PROP_ROW_SPACING) - 2;
      for (let offset = 0; offset < NUM_PROP_ROWS; offset += 1) {
        const slotIndex = baseSlot + offset;
        const slotMod = ((slotIndex % NUM_PROP_ROWS) + NUM_PROP_ROWS) % NUM_PROP_ROWS;
        const pair = propRows[slotMod];
        if (slotIndex < 0) {
          pair.left.visible = false;
          pair.right.visible = false;
          continue;
        }

        const worldZ = slotIndex * PROP_ROW_SPACING;
        const dz = worldZ - state.z;
        const rp = sampleRoadPathAt(track, worldZ);
        const elev = sampleRelativeElevation(track, worldZ, Math.max(0, state.z));
        // Smoothly scale up from zero beyond 180m so props emerge gently from horizon mist
        const fade = clamp((225 - dz) / 40, 0, 1);

        pair.left.visible = fade > 0.02;
        pair.right.visible = fade > 0.02;

        const hillOffsetL = Math.max(0, pair.leftExtra - 2.0) * 0.14;
        const hillOffsetR = Math.max(0, pair.rightExtra - 2.0) * 0.14;

        pair.left.position.set(
          rp.centerX - riderCenterX - (rp.halfWidth + pair.leftExtra),
          elev - 0.15 + hillOffsetL,
          state.z - worldZ,
        );
        pair.left.scale.setScalar(pair.leftScale * fade);

        pair.right.position.set(
          rp.centerX - riderCenterX + (rp.halfWidth + pair.rightExtra),
          elev - 0.15 + hillOffsetR,
          state.z - worldZ,
        );
        pair.right.scale.setScalar(pair.rightScale * fade);
      }

      // Finish arch
      if (track.mode === 'level' && track.totalDistanceM !== null) {
        const dz = track.totalDistanceM - state.z;
        finishArch.visible = dz > -15 && dz < 180;
        if (finishArch.visible) {
          const rp = sampleRoadPathAt(track, track.totalDistanceM);
          finishArch.position.set(
            rp.centerX - riderCenterX,
            sampleRelativeElevation(track, track.totalDistanceM, Math.max(0, state.z)),
            -dz,
          );
          finishArch.rotation.y = -Math.atan(rp.dxDz);
        }
      } else {
        finishArch.visible = false;
      }

      // Multi-height curving & sloping ribbon trestle platforms & sky-decks (IMP-8)
      const activeBridgeIds = new Set<string>();
      for (const b of track.bridges) {
        const dzStart = b.startZ - state.z;
        const dzEnd = b.endZ - state.z;
        if (dzEnd < -15 || dzStart > 180) continue;
        activeBridgeIds.add(b.id);
        let rig = bridgeMeshes.get(b.id);
        if (!rig) {
          const group = new THREE.Group();
          const isSky = b.tier === 2;
          const deckGeo = buildRibbonGeometry(BRIDGE_ROWS, 4);
          const deck = new THREE.Mesh(
            deckGeo,
            new THREE.MeshStandardMaterial({
              color: b.deckColor ?? (isSky ? '#d97706' : '#92400e'),
              roughness: isSky ? 0.35 : 0.72,
              metalness: isSky ? 0.45 : 0.08,
              side: THREE.DoubleSide,
            }),
          );
          deck.castShadow = true;
          deck.receiveShadow = true;
          group.add(deck);

          const railMat = new THREE.MeshBasicMaterial({
            color: isSky ? '#fde047' : '#38bdf8',
            side: THREE.DoubleSide,
          });
          const railLGeo = buildRibbonGeometry(BRIDGE_ROWS, 2);
          const railRGeo = buildRibbonGeometry(BRIDGE_ROWS, 2);
          const railL = new THREE.Mesh(railLGeo, railMat);
          const railR = new THREE.Mesh(railRGeo, railMat);
          group.add(railL, railR);

          const pillarMat = new THREE.MeshStandardMaterial({
            color: isSky ? '#334155' : '#573620',
            roughness: 0.8,
          });
          const pillars: THREE.Mesh[] = [];
          for (let pi = 0; pi < BRIDGE_PILLARS; pi += 1) {
            const pillar = new THREE.Mesh(
              new THREE.BoxGeometry(0.34, b.elevation, 0.34),
              pillarMat,
            );
            pillar.castShadow = true;
            pillars.push(pillar);
            group.add(pillar);
          }

          rig = { group, deckGeo, railLGeo, railRGeo, pillars };
          bridgeMeshes.set(b.id, rig);
          scene.add(group);
        }

        const deckPos = rig.deckGeo.attributes.position as THREE.BufferAttribute;
        const railLPos = rig.railLGeo.attributes.position as THREE.BufferAttribute;
        const railRPos = rig.railRGeo.attributes.position as THREE.BufferAttribute;
        const bLen = b.endZ - b.startZ;
        const refZ = Math.max(0, state.z);
        const cols = [-b.halfWidth, -b.halfWidth * 0.33, b.halfWidth * 0.33, b.halfWidth];

        for (let r = 0; r < BRIDGE_ROWS; r += 1) {
          const frac = r / (BRIDGE_ROWS - 1);
          const pz = b.startZ + frac * bLen;
          const rp = sampleRoadPathAt(track, pz);
          const elev = sampleRelativeElevation(track, pz, refZ);
          const cx = rp.centerX - riderCenterX + b.centerX;
          const yTop = elev + b.elevation;
          const rz = state.z - pz;

          for (let c = 0; c < 4; c += 1) {
            deckPos.setXYZ(r * 4 + c, cx + cols[c], yTop, rz);
          }

          railLPos.setXYZ(r * 2, cx - b.halfWidth + 0.04, yTop, rz);
          railLPos.setXYZ(r * 2 + 1, cx - b.halfWidth + 0.04, yTop + 0.32, rz);
          railRPos.setXYZ(r * 2, cx + b.halfWidth - 0.04, yTop, rz);
          railRPos.setXYZ(r * 2 + 1, cx + b.halfWidth - 0.04, yTop + 0.32, rz);
        }

        deckPos.needsUpdate = true;
        rig.deckGeo.computeVertexNormals();
        railLPos.needsUpdate = true;
        railRPos.needsUpdate = true;

        for (let pi = 0; pi < rig.pillars.length; pi += 1) {
          const frac = 0.04 + (pi / Math.max(1, rig.pillars.length - 1)) * 0.92;
          const pz = b.startZ + frac * bLen;
          const rp = sampleRoadPathAt(track, pz);
          const elev = sampleRelativeElevation(track, pz, refZ);
          rig.pillars[pi].position.set(
            rp.centerX - riderCenterX + b.centerX,
            elev + b.elevation * 0.5,
            state.z - pz,
          );
        }
      }
      for (const [id, rig] of bridgeMeshes) {
        if (!activeBridgeIds.has(id)) {
          scene.remove(rig.group);
          rig.group.traverse((child) => {
            if (child instanceof THREE.Mesh) {
              child.geometry.dispose();
              if (Array.isArray(child.material)) {
                child.material.forEach((m) => m.dispose());
              } else {
                child.material.dispose();
              }
            }
          });
          bridgeMeshes.delete(id);
        }
      }

      // Track entities aligned to curving trail & local slope
      const completedStunts = new Set(state.completedStuntIds);
      const completedSpecials = new Set(state.completedSpecialTokenIds);
      const visibleIds = new Set<string>();
      const cryoActive = state.cryoTimer > 0;
      const superCryo = state.superCryo;
      for (const entity of track.entities) {
        if (entity.consumed && !entity.flung) continue;
        const dz = entity.z - state.z;
        if (dz < -14 || dz > 210) continue;

        visibleIds.add(entity.id);
        let obj = entityMeshes.get(entity.id);
        if (!obj) {
          obj = buildEntityMesh(entity, completedStunts, completedSpecials, texSingle, texTriple);
          entityMeshes.set(entity.id, obj);
          scene.add(obj);
        }

        const rp = sampleRoadPathAt(track, entity.z);
        const relY = sampleRelativeElevation(track, entity.z, Math.max(0, state.z)) + (entity.yOffset ?? 0);
        const liveX = getEntityLiveX(entity, state.simTime, cryoActive, superCryo);
        const worldRelX = rp.centerX - riderCenterX + liveX;

        if (entity.flung) {
          obj.position.x += (entity.flungVx ?? 8) * rawDt;
          obj.position.y += (entity.flungVy ?? 7) * rawDt;
          obj.position.z = -dz;
          obj.rotation.x += rawDt * 8;
          obj.rotation.z += rawDt * 6;
        } else {
          obj.position.set(worldRelX, relY, -dz);
          if (entity.kind === 'dash-pad' || entity.kind === 'jump-ramp' || entity.kind === 'friction-patch') {
            const aheadElev = sampleRelativeElevation(track, entity.z + 3, Math.max(0, state.z));
            const behindElev = sampleRelativeElevation(track, Math.max(0, entity.z - 3), Math.max(0, state.z));
            obj.rotation.order = 'YXZ';
            obj.rotation.y = -Math.atan(rp.dxDz);
            obj.rotation.x = Math.atan2(aheadElev - behindElev, 6);
          } else if (entity.kind === 'wall-hazard') {
            obj.rotation.order = 'YXZ';
            obj.rotation.y = -Math.atan(rp.dxDz);
          } else if (entity.kind === 'rolling-stone') {
            obj.rotation.order = 'YXZ';
            obj.rotation.y = -Math.atan(rp.dxDz);
            const boulderSpin = obj.userData.boulderSpin as THREE.Object3D | undefined;
            if (boulderSpin) {
              boulderSpin.rotation.x = entity.rollAngle ?? 0;
            }
            if (entity.rollActive && dz > 0 && dz < 65 && Math.random() < 0.22) {
              spawnBurst('#a8a29e', 1, worldRelX + (Math.random() - 0.5) * 1.1, relY + 0.15, -dz + 0.6, 3.5);
            }
          } else if (entity.kind === 'mystery-single' || entity.kind === 'mystery-triple') {
            obj.rotation.y += rawDt * (entity.kind === 'mystery-triple' ? 2.6 : 1.7);
            obj.position.y += Math.sin(now * 0.005 + entity.z) * 0.16;
          } else if (entity.kind === 'stunt-token') {
            obj.rotation.y += rawDt * 2.4;
            obj.position.y += Math.sin(now * 0.006 + entity.z) * 0.22;
          } else if (entity.kind === 'speed-ring') {
            obj.rotation.order = 'YXZ';
            obj.rotation.y = -Math.atan(rp.dxDz);
            const pulse = 1 + Math.sin(now * 0.007 + entity.z) * 0.045;
            obj.scale.setScalar(pulse);
            const magicHalo = obj.userData.magicHalo as THREE.Object3D | undefined;
            if (magicHalo) {
              magicHalo.rotation.z += rawDt * (2.6 + (entity.ringTier ?? 1) * 0.8);
            }
            const innerToken = obj.userData.innerToken as THREE.Object3D | undefined;
            if (innerToken) {
              innerToken.rotation.y += rawDt * 3.0;
              innerToken.rotation.x += rawDt * 1.8;
            }
          } else if (entity.kind === 'special-action-token') {
            obj.rotation.y += rawDt * 2.8;
            obj.position.y += Math.sin(now * 0.0075 + entity.z) * 0.26;
            const specialSpin = obj.userData.specialSpin as THREE.Object3D | undefined;
            if (specialSpin) {
              specialSpin.rotation.x += rawDt * 2.4;
              specialSpin.rotation.z += rawDt * 1.9;
            }
          }
        }
      }

      for (const [id, obj] of entityMeshes) {
        if (!visibleIds.has(id)) {
          scene.remove(obj);
          entityMeshes.delete(id);
        }
      }

      // Grounded Cryo Glide 3D ice-path trail ribbon behind the vehicle (IMP-7)
      if (
        !propsRef.current.paused &&
        state.phase === 'running' &&
        cryoActive &&
        !state.airborne &&
        state.speed > 1.5 &&
        state.z - lastCryoStampZ >= 1.6 &&
        cryoFreePool.length > 0
      ) {
        lastCryoStampZ = state.z;
        const mesh = cryoFreePool.pop()!;
        mesh.visible = true;
        const rpCur = sampleRoadPathAt(track, Math.max(0, state.z));
        const aheadElev = sampleRelativeElevation(track, Math.max(0, state.z + 3), Math.max(0, state.z));
        const behindElev = sampleRelativeElevation(track, Math.max(0, state.z - 3), Math.max(0, state.z));
        cryoStamps.push({
          mesh,
          worldZ: state.z,
          worldX: rpCur.centerX + state.x,
          worldYOffset: state.y + 0.14,
          age: 0,
          maxAge: superCryo ? 1.9 : 1.4,
          widthScale: superCryo ? 1.65 : 1.0,
          yaw: -Math.atan(rpCur.dxDz),
          pitch: Math.atan2(aheadElev - behindElev, 6),
        });
        if (Math.random() < 0.75) {
          spawnBurst('#bae6fd', 1, state.x + (Math.random() - 0.5) * 1.1, state.y + 0.1, 0.8, 3.8);
        }
      }
      for (let i = cryoStamps.length - 1; i >= 0; i -= 1) {
        const st = cryoStamps[i];
        st.age += rawDt;
        const dz = st.worldZ - state.z;
        if (st.age >= st.maxAge || dz < -16) {
          st.mesh.visible = false;
          cryoFreePool.push(st.mesh);
          cryoStamps.splice(i, 1);
          continue;
        }
        const elev = sampleRelativeElevation(track, Math.max(0, st.worldZ), Math.max(0, state.z));
        st.mesh.position.set(st.worldX - riderCenterX, elev + st.worldYOffset, -dz);
        st.mesh.rotation.order = 'YXZ';
        st.mesh.rotation.set(st.pitch, st.yaw, 0);
        st.mesh.scale.set(st.widthScale, 1, 1);
        (st.mesh.material as THREE.MeshBasicMaterial).opacity =
          Math.max(0, (1 - st.age / st.maxAge) * (superCryo ? 0.9 : 0.75));
      }

      // Realistic 3D Slingshot Catapult Rig
      const showRig = state.phase === 'prelaunch' || state.phase === 'launching' || state.z < 26;
      slingshotRig.group.visible = showRig;
      if (showRig) {
        slingshotRig.group.position.set(
          -riderCenterX,
          sampleRelativeElevation(track, 0, Math.max(0, state.z)),
          state.z,
        );

        let pouchX = 0;
        let pouchZ = 0.65;
        let pouchY = 0.72;
        let tensionRatio = 0;

        if (state.phase === 'prelaunch') {
          const drag = slingshotDragRef.current;
          tensionRatio = drag.active ? drag.pullRatio : 0.12;
          const vib = tensionRatio > 0.72 ? Math.sin(now * 0.09) * 0.06 * tensionRatio : 0;
          pouchX = drag.active ? -drag.aimX * 1.15 + vib : 0;
          pouchZ = drag.active ? 0.55 + tensionRatio * 4.4 : 0.75;
          pouchY = 0.72 - tensionRatio * 0.1;

          riderRoot.position.set(pouchX, 0.02, pouchZ - 0.55);
          riderSpinGroup.rotation.set(-tensionRatio * 0.08, -drag.aimX * 0.22, 0);

          const launchAimX = drag.active ? drag.aimX : 0;
          for (let i = 0; i < slingshotRig.aimDots.length; i += 1) {
            const t = (i + 1) / slingshotRig.aimDots.length;
            const aimZ = -t * (PRELAUNCH_TARGET_Z - 1);
            const curveSample = sampleRoadPathAt(track, -aimZ);
            slingshotRig.aimDots[i].position.set(
              pouchX * (1 - t) + launchAimX * t * 10.5 + curveSample.centerX * 0.35,
              0.55 + Math.sin(t * Math.PI) * (0.4 + tensionRatio * 0.65),
              aimZ,
            );
            slingshotRig.aimDots[i].visible = drag.active || i < 4;
          }
        } else if (state.phase === 'launching') {
          tensionRatio = clamp(-state.z / Math.max(1, state.slingshotLaunchDistance), 0, 1);
          pouchX = state.x;
          pouchZ = -state.z + 0.55;
          riderRoot.position.set(state.x, state.y, 0);
          for (const d of slingshotRig.aimDots) d.visible = false;
        } else {
          const tRel = Math.max(0, state.launchReleaseTime);
          const amp = 3.1 * Math.max(0.25, state.slingshotPullRatio);
          pouchZ = -amp * Math.exp(-6.2 * tRel) * Math.cos(25 * tRel);
          pouchX = Math.sin(18 * tRel) * 0.25 * Math.exp(-7 * tRel);
          tensionRatio = Math.min(0.6, Math.abs(pouchZ) / 4.2);
          riderRoot.position.set(state.x, state.y, 0);
          for (const d of slingshotRig.aimDots) d.visible = false;
        }

        const flex = tensionRatio * 0.14;
        slingshotRig.leftFork.upperPivot.rotation.set(flex, 0, -flex * 0.45);
        slingshotRig.rightFork.upperPivot.rotation.set(flex, 0, flex * 0.45);

        slingshotRig.pouchGroup.position.set(pouchX, pouchY, pouchZ);
        slingshotRig.pouchGroup.rotation.y = Math.atan2(pouchX, Math.max(1, pouchZ)) * 0.45;

        slingshotRig.group.updateMatrixWorld(true);
        slingshotRig.leftFork.eyelet.getWorldPosition(tmpA);
        slingshotRig.group.worldToLocal(tmpA);
        tmpB.set(pouchX - 0.65, pouchY + 0.15, pouchZ);

        const bandRadius = Math.max(0.055, 0.125 * (1 - 0.45 * tensionRatio));
        if (tensionRatio < 0.55) {
          tmpBandColor.copy(colYellow).lerp(colOrange, tensionRatio / 0.55);
        } else {
          tmpBandColor.copy(colOrange).lerp(colRed, (tensionRatio - 0.55) / 0.45);
        }
        slingshotRig.bandMat.color.copy(tmpBandColor);

        updateBandMesh(slingshotRig.leftBand, tmpA, tmpB, bandRadius);

        slingshotRig.rightFork.eyelet.getWorldPosition(tmpA);
        slingshotRig.group.worldToLocal(tmpA);
        tmpB.set(pouchX + 0.65, pouchY + 0.15, pouchZ);
        updateBandMesh(slingshotRig.rightBand, tmpA, tmpB, bandRadius);
      } else {
        riderRoot.position.set(state.x, state.y, 0);
      }

      // Shadow light tracks rider for crisp local shadows
      dirLight.position.set(riderRoot.position.x + 16, riderRoot.position.y + 30, riderRoot.position.z + 18);
      dirLight.target.position.copy(riderRoot.position);

      // Rider lean, Giant Titan scaling, tornado spin, and all 10 slow-mo stunt acrobatics (IMP-9)
      const targetScale = state.superTitan
        ? SUPER_TITAN_SCALE
        : state.titanTimer > 0
          ? TITAN_SCALE
          : 1.0;
      const nextScale = riderSpinGroup.scale.x + (targetScale - riderSpinGroup.scale.x) * Math.min(1, rawDt * 8);
      riderSpinGroup.scale.setScalar(nextScale);

      if (state.phase === 'stunt-slowmo') {
        const prog = 1 - state.stuntTimer / Math.max(0.01, state.stuntDuration);
        vehicleSlot.rotation.set(0, 0, 0);
        stickman.root.position.set(0, 0, 0);
        switch (state.activeStuntMove) {
          case 'backflip':
            riderSpinGroup.rotation.set(prog * Math.PI * 2, 0, 0);
            break;
          case 'corkscrew':
            riderSpinGroup.rotation.set(prog * Math.PI * 2, prog * Math.PI * 2, prog * Math.PI);
            break;
          case 'handstand':
            riderSpinGroup.rotation.set(Math.sin(prog * Math.PI) * Math.PI, prog * Math.PI, 0);
            break;
          case 'tail-whip':
            riderSpinGroup.rotation.set(0.18, 0, Math.sin(prog * Math.PI) * 0.25);
            vehicleSlot.rotation.y = Math.sin(prog * Math.PI) * Math.PI * 1.5;
            break;
          case 'frontflip-tuck':
            riderSpinGroup.rotation.set(-prog * Math.PI * 2, 0, 0);
            break;
          case 'rodeo-spin':
            riderSpinGroup.rotation.set(
              Math.sin(prog * Math.PI * 2) * 1.15,
              prog * Math.PI * 2,
              Math.sin(prog * Math.PI) * 1.2,
            );
            break;
          case 'no-hand-surf':
            riderSpinGroup.rotation.set(-0.1, prog * Math.PI * 0.5, 0);
            stickman.root.position.y = Math.sin(prog * Math.PI) * 0.65;
            break;
          case 'sky-orbit':
            riderSpinGroup.rotation.set(prog * Math.PI * 2, prog * Math.PI * 4, Math.sin(prog * Math.PI) * 0.7);
            break;
          case 'meteor-dive':
            riderSpinGroup.rotation.set(-prog * Math.PI * 3, 0, prog * Math.PI * 2);
            break;
          default:
            riderSpinGroup.rotation.set(-0.6, prog * Math.PI * 2, Math.sin(prog * Math.PI) * 0.5);
            break;
        }
        riderRoot.position.y = state.y + Math.sin(prog * Math.PI) * 2.5;
      } else if (state.tornadoTimer > 0) {
        vehicleSlot.rotation.set(0, 0, 0);
        stickman.root.position.set(0, 0, 0);
        riderSpinGroup.rotation.set(0.08, state.spinAngle, Math.sin(now * 0.025) * 0.22);
      } else if (state.phase !== 'prelaunch') {
        vehicleSlot.rotation.set(0, 0, 0);
        stickman.root.position.set(0, 0, 0);
        const curveBank = clamp(-riderRoad.curvature * state.speed * 0.018, -0.22, 0.22);
        riderSpinGroup.rotation.set(
          state.rocketTimer > 0 ? 0.14 : state.gliderTimer > 0 ? -0.14 : state.airborne ? 0.2 : 0,
          -state.steerVisual * 0.28 - Math.atan(riderRoad.dxDz) * 0.35 + state.skidYawOffset,
          -state.steerVisual * 0.32 + curveBank + state.skidYawOffset * 0.22,
        );
      } else {
        vehicleSlot.rotation.set(0, 0, 0);
        stickman.root.position.set(0, 0, 0);
      }

      // Stickman dynamic posture + animated fluttering wind scarf!
      const bp = stickman.bodyPivot;
      if (state.phase === 'prelaunch' && slingshotDragRef.current.active) {
        bp.rotation.x = 0.28 * slingshotDragRef.current.pullRatio;
        stickman.leftArm.rotation.set(-0.7, 0, -0.3);
        stickman.rightArm.rotation.set(-0.7, 0, 0.3);
      } else if (state.pitchVisual > 0.25 && state.phase === 'running') {
        bp.rotation.x = -0.68 * state.pitchVisual;
        stickman.leftArm.rotation.x = -0.85;
        stickman.rightArm.rotation.x = -0.85;
      } else if (state.pitchVisual < -0.25 && state.phase === 'running') {
        bp.rotation.x = 0.45 * -state.pitchVisual;
        stickman.leftLeg.rotation.x = -0.5;
        stickman.rightLeg.rotation.x = -0.5;
      } else if (state.airborne || state.shockwavePulseTimer > 0.25) {
        bp.rotation.x = -0.15;
        stickman.leftArm.rotation.z = -1.6 + Math.sin(now * 0.02) * 0.3;
        stickman.rightArm.rotation.z = 1.6 - Math.sin(now * 0.02) * 0.3;
      } else {
        bp.rotation.x = state.rocketTimer > 0 ? 0.38 : -0.12;
        stickman.leftArm.rotation.set(-0.3, 0, -0.25);
        stickman.rightArm.rotation.set(-0.3, 0, 0.25);
        stickman.leftLeg.rotation.x = 0.2;
        stickman.rightLeg.rotation.x = 0.2;
      }

      // Scarf flutter physics proportional to speed
      const windFreq = 0.006 + state.speed * 0.0014;
      const windAmp = 0.08 + Math.min(0.42, state.speed * 0.015);
      stickman.scarfA.rotation.y = Math.sin(now * windFreq) * windAmp;
      stickman.scarfA.rotation.x = 0.12 + Math.min(0.28, state.speed * 0.008);
      stickman.scarfB.rotation.y = Math.sin(now * windFreq - 1.1) * windAmp * 1.45;

      // Update rider VFX rigs (with Super Power-Up upgrades, Lightning, Glider, Titan & Aura)
      vfx.rocketGroup.visible = state.rocketTimer > 0;
      if (vfx.rocketGroup.visible) {
        const superBoost = state.superRocket ? 1.45 : 1.0;
        const flick = (0.85 + Math.random() * 0.48) * superBoost;
        vfx.flameLeft.scale.set(superBoost * 0.9, flick, superBoost * 0.9);
        vfx.flameRight.scale.set(superBoost * 0.9, flick * 0.94, superBoost * 0.9);
        vfx.flameCoreLeft.scale.set(superBoost * 0.9, (0.9 + Math.random() * 0.35) * superBoost, superBoost * 0.9);
        vfx.flameCoreRight.scale.set(superBoost * 0.9, (0.9 + Math.random() * 0.35) * superBoost, superBoost * 0.9);
        (vfx.flameLeft.material as THREE.MeshBasicMaterial).color.copy(
          state.superRocket ? colPlasmaOuter : colFlameOuter,
        );
        (vfx.flameCoreLeft.material as THREE.MeshBasicMaterial).color.copy(
          state.superRocket ? colPlasmaCore : colFlameCore,
        );
      }

      vfx.shieldMesh.visible = state.hasShield;
      vfx.shieldWire.visible = state.hasShield;
      vfx.shieldRing.visible = state.hasShield;
      if (state.hasShield) {
        vfx.shieldWire.rotation.y += rawDt * (state.superShield ? 2.4 : 1.5);
        vfx.shieldRing.rotation.z += rawDt * (state.superShield ? 3.2 : 2.1);
        const pulse = (state.superShield ? 1.12 : 1.0) + Math.sin(now * 0.008) * 0.04;
        vfx.shieldMesh.scale.setScalar(pulse);
        (vfx.shieldMesh.material as THREE.MeshBasicMaterial).color.copy(
          state.superShield ? colShieldSuper : colShieldNormal,
        );
        (vfx.shieldRing.material as THREE.MeshBasicMaterial).color.copy(
          state.superShield ? colShieldSuper : colShieldNormal,
        );
      }

      vfx.tornadoGroup.visible = state.tornadoTimer > 0;
      if (vfx.tornadoGroup.visible) {
        vfx.tornadoGroup.rotation.y += rawDt * (state.superTornado ? 17 : 12.5);
        vfx.tornadoGroup.scale.setScalar(state.superTornado ? 1.4 : 1.0);
        vfx.tornadoRings.forEach((ring, i) => {
          ring.position.x = Math.sin(now * 0.016 + i * 1.1) * 0.18;
          (ring.material as THREE.MeshBasicMaterial).color.copy(
            state.superTornado
              ? i % 2 === 0
                ? colTornadoSuperEven
                : colTornadoSuperOdd
              : i % 2 === 0
                ? colTornadoEven
                : colTornadoOdd,
          );
        });
      }

      vfx.cryoRing.visible = state.cryoTimer > 0;
      if (vfx.cryoRing.visible) {
        vfx.cryoRing.scale.setScalar((state.superCryo ? 1.45 : 1.0) + Math.sin(now * 0.012) * 0.1);
      }

      const shockMax = state.superShockwave ? 1.0 : 0.75;
      vfx.shockwaveRing.visible = state.shockwavePulseTimer > 0;
      vfx.lightningGroup.visible = state.shockwavePulseTimer > 0.12;
      if (vfx.shockwaveRing.visible) {
        const p = 1 - state.shockwavePulseTimer / shockMax;
        vfx.shockwaveRing.scale.setScalar(1 + p * (state.superShockwave ? 10.5 : 6.5));
        (vfx.shockwaveRing.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - p);
      }
      if (vfx.lightningGroup.visible) {
        const radiusMax = state.superShockwave ? 9.5 : 5.4;
        vfx.lightningBolts.forEach((bolt, bi) => {
          const baseAngle = (bi / vfx.lightningBolts.length) * Math.PI * 2 + now * 0.008;
          const posAttr = bolt.geometry.attributes.position as THREE.BufferAttribute;
          for (let k = 0; k < 7; k += 1) {
            const frac = k / 6;
            const r = frac * radiusMax;
            const jitter = (k === 0 || k === 6 ? 0 : (Math.random() - 0.5) * 1.15);
            const yJitter = k === 0 ? 1.0 : Math.max(0.15, (1 - frac * 0.6) * 1.1 + (Math.random() - 0.5) * 0.65);
            posAttr.setXYZ(
              k,
              Math.cos(baseAngle) * r + Math.sin(baseAngle) * jitter,
              yJitter,
              Math.sin(baseAngle) * r - Math.cos(baseAngle) * jitter,
            );
          }
          posAttr.needsUpdate = true;
        });
      }

      // Deployable Hang-Glider Wings (NP1)
      vfx.gliderGroup.visible = state.gliderTimer > 0;
      if (vfx.gliderGroup.visible) {
        vfx.gliderGroup.rotation.z = -state.steerVisual * 0.35;
        vfx.gliderGroup.rotation.x = state.superGlider ? -0.1 : -0.04;
        vfx.gliderSuperStreaks.forEach((streak) => {
          streak.visible = state.superGlider;
        });
      }

      // Giant Titan Mode ring & seismic ground slam ripple (NP4)
      vfx.titanRing.visible = state.titanTimer > 0;
      if (vfx.titanRing.visible) {
        vfx.titanRing.scale.setScalar((state.superTitan ? 1.95 : 1.5) + Math.sin(now * 0.015) * 0.08);
      }
      if (titanSlamAnim > 0) {
        titanSlamAnim = Math.max(0, titanSlamAnim - rawDt);
        vfx.titanSlamRing.visible = true;
        const p = 1 - titanSlamAnim / 0.7;
        vfx.titanSlamRing.scale.setScalar(1 + p * (state.superTitan ? 6.5 : 4.2));
        (vfx.titanSlamRing.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - p);
      } else {
        vfx.titanSlamRing.visible = false;
      }

      // Universal prism-gold Super Power-Up halo (IMP-2)
      const anySuperActive =
        state.superRocket ||
        state.superShield ||
        state.superShockwave ||
        state.superTornado ||
        state.superCryo ||
        state.superGlider ||
        state.superTitan ||
        state.superFlashTimer > 0;
      vfx.superAuraRing.visible = anySuperActive;
      if (anySuperActive) {
        vfx.superAuraRing.rotation.z += rawDt * 4.5;
        vfx.superAuraRing.scale.setScalar(1.0 + Math.sin(now * 0.02) * 0.12);
      }

      if (slotFullAnim > 0) {
        slotFullAnim = Math.max(0, slotFullAnim - rawDt);
        vfx.slotFullRing.visible = true;
        const p = 1 - slotFullAnim / 0.85;
        vfx.slotFullRing.scale.setScalar(1 + p * 2.2);
        vfx.slotFullRing.position.y = 1.9 + p * 0.9;
        (vfx.slotFullRing.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - p);
      } else {
        vfx.slotFullRing.visible = false;
      }

      // Burst particles
      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const pt = particles[i];
        pt.life += rawDt;
        if (pt.life >= pt.maxLife) {
          scene.remove(pt.mesh);
          particles.splice(i, 1);
          continue;
        }
        pt.vy -= 18 * rawDt;
        pt.mesh.position.x += pt.vx * rawDt;
        pt.mesh.position.y += pt.vy * rawDt;
        pt.mesh.position.z += pt.vz * rawDt;
        pt.mesh.scale.setScalar(Math.max(0.05, 1 - pt.life / pt.maxLife));
      }

      // Dynamic Camera
      shakeMag = Math.max(0, shakeMag - rawDt * 2.4);
      const sx = (Math.random() - 0.5) * shakeMag;
      const sy = (Math.random() - 0.5) * shakeMag;

      if (state.phase === 'stunt-slowmo') {
        const orbit = (1 - state.stuntTimer / Math.max(0.01, state.stuntDuration)) * Math.PI * 1.1;
        camPosTarget.set(
          riderRoot.position.x + Math.sin(orbit) * 7.2,
          riderRoot.position.y + 3.2,
          Math.cos(orbit) * 7.2,
        );
        camLookTarget.set(riderRoot.position.x, riderRoot.position.y + 1.0, 0);
        camera.position.copy(camPosTarget);
        camera.lookAt(camLookTarget);
      } else if (state.phase === 'prelaunch' && propsRef.current.cameraFocus === 'rider') {
        const orbit = Math.sin(now * 0.0008) * 0.65 + 0.55;
        camPosTarget.set(
          riderRoot.position.x + Math.sin(orbit) * 4.4,
          2.15,
          riderRoot.position.z + Math.cos(orbit) * 4.4,
        );
        camLookTarget.set(riderRoot.position.x, 0.72, riderRoot.position.z);
        camera.position.lerp(camPosTarget, 0.1);
        camera.lookAt(camLookTarget);
      } else if (state.phase === 'prelaunch') {
        const drag = slingshotDragRef.current;
        camPosTarget.set(
          riderRoot.position.x * 0.35,
          5.9 + (drag.active ? drag.pullRatio * 0.9 : 0),
          12.0 + (drag.active ? drag.pullRatio * 2.2 : 0),
        );
        camLookTarget.set(drag.active ? drag.aimX * 3.5 : 0, 1.0, -16);
        camera.position.lerp(camPosTarget, 0.14);
        camera.lookAt(camLookTarget);
      } else {
        const targetFov =
          58 +
          Math.min(30, state.speed * 0.34) +
          (state.rocketTimer > 0 ? 6 : 0) +
          (state.speedRingTier > 0 ? 4 : 0) +
          (anySuperActive ? 3 : 0);
        if (Math.abs(camera.fov - targetFov) > 0.2) {
          camera.fov += (targetFov - camera.fov) * 0.1;
          camera.updateProjectionMatrix();
        }
        const aheadRoad = sampleRoadPathAt(track, Math.max(0, state.z + 22));
        const aheadRelX = aheadRoad.centerX - riderCenterX;
        camPosTarget.set(
          state.x * 0.55 + sx,
          state.y + 5.6 + Math.min(2.2, Math.abs(state.slopeDeg) * 0.05) + sy,
          10.6 + (state.rocketTimer > 0 ? 1.4 : 0),
        );
        camera.position.lerp(camPosTarget, 0.25);
        camera.lookAt(state.x * 0.38 + aheadRelX * 0.55, state.y + 1.05, -20);
        camera.rotation.z = clamp(riderRoad.curvature * state.speed * 0.015, -0.09, 0.09);
      }

      renderer.render(scene, camera);

      if (now - lastHudPush > 66) {
        lastHudPush = now;
        propsRef.current.onHudSnapshot({ ...state });
      }
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      texSingle.dispose();
      texTriple.dispose();
      trailGrainTex.dispose();
      particleGeo.dispose();
      cryoTrailGeo.dispose();
      trailGeo.dispose();
      terrainGeoL.dispose();
      terrainGeoR.dispose();
      envRig.dispose();
      slingshotRig.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, [runStateRef, trackRef, inputRef, slingshotDragRef]);

  if (webglError) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-slate-900 p-6 text-center text-white">
        <div>
          <p className="text-3xl">🛷</p>
          <p className="mt-2 text-sm font-bold">WebGL 3D is unavailable on this browser.</p>
          <p className="mt-1 text-xs text-slate-400">
            Enable hardware acceleration or try a modern Chromium / Safari browser.
          </p>
        </div>
      </div>
    );
  }

  return <div ref={hostRef} className="h-full w-full" />;
}
