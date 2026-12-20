import {
  DIFFICULTY_BY_ID,
  ENDLESS_CHUNK_M,
  getStuntMovePool,
  LEVEL_DISTANCE_M,
  PRELAUNCH_TARGET_Z,
  ROAD_HALF_WIDTH,
  SCENE_BY_ID,
  SCENES,
} from '../registries';
import type {
  BridgeSection,
  CourseTrack,
  DifficultyId,
  GameMode,
  OffRoadSurfaceStyle,
  RoadPathSample,
  SceneId,
  SlopeWave,
  SurfacePatchKind,
  SurfaceZone,
  TrackChunk,
  TrackEntity,
  WidthZone,
} from '../types';
import { pickWeightedEndlessScene } from './powerUpsAndProgression';

const CHUNK_BLEND_HALF_M = 70;
const BIOME_FADE_HALF_M = 40;

/** Quintic C² smoothstep easing in [0, 1] with zero first & second derivatives at endpoints. */
function quinticSmooth(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

function quinticSmoothDeriv(t: number): number {
  const x = clamp(t, 0, 1);
  return 30 * x * x * (x - 1) * (x - 1);
}

function quinticSmoothDeriv2(t: number): number {
  const x = clamp(t, 0, 1);
  return 60 * x * (2 * x * x - 3 * x + 1);
}

/**
 * Deterministic fast PRNG (Mulberry32).
 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function chooseSurfaceSequence(sceneId: SceneId, difficultyId: DifficultyId): OffRoadSurfaceStyle[] {
  const isHard = difficultyId === 'difficult';
  switch (sceneId) {
    case 'frostbite-peak':
      return isHard
        ? ['snow-pack', 'ice-glaze', 'black-ice', 'washboard-slip', 'wood-plank']
        : ['snow-pack', 'ice-glaze', 'washboard-slip', 'black-ice', 'wood-plank'];
    case 'scorched-canyon':
      return isHard
        ? ['sand-dune', 'washboard-slip', 'rock-ledge', 'black-ice', 'ice-glaze']
        : ['sand-dune', 'washboard-slip', 'rock-ledge', 'ice-glaze', 'black-ice'];
    case 'neon-highway':
      return ['cyber-grid', 'ice-glaze', 'washboard-slip', 'black-ice', 'wood-plank'];
    case 'magma-core':
      return ['basalt-lava', 'washboard-slip', 'black-ice', 'rock-ledge', 'ice-glaze'];
    default:
      return isHard
        ? ['dirt', 'washboard-slip', 'ice-glaze', 'black-ice', 'wood-plank']
        : ['dirt', 'gravel', 'ice-glaze', 'washboard-slip', 'wood-plank', 'black-ice'];
  }
}

function buildSlopeWave(
  startZ: number,
  endZ: number,
  sceneId: SceneId,
  difficultyId: DifficultyId,
  rng: () => number,
): SlopeWave {
  const scene = SCENE_BY_ID[sceneId];
  const diff = DIFFICULTY_BY_ID[difficultyId];

  // Steeper scenes get steeper wave ranges, safely clamped to [-42°, +25°]
  const minSlopeDeg = clamp(scene.minSlopeDeg * diff.steepnessScale, -42, -8);
  const maxSlopeDeg = clamp(scene.maxSlopeDeg * diff.steepnessScale, 4, 25);

  const curveScale = scene.curveIntensity * (0.9 + diff.order * 0.14);
  const palette = chooseSurfaceSequence(sceneId, difficultyId);
  const surfaceZones: SurfaceZone[] = [];
  let cursorZ = startZ;
  let zoneIdx = 0;
  while (cursorZ < endZ) {
    const zoneLen = 78 + rng() * 58;
    surfaceZones.push({
      startZ: cursorZ,
      endZ: Math.min(endZ, cursorZ + zoneLen),
      style: palette[zoneIdx % palette.length],
    });
    cursorZ += zoneLen;
    zoneIdx += 1;
  }

  // Dramatic wide clearings & challenging narrow canyon choke-points
  const widthZones: WidthZone[] = [];
  let wCursor = startZ + 80;
  let wIdx = 0;
  const narrowMin = difficultyId === 'difficult' ? 2.25 : difficultyId === 'medium' ? 2.55 : 3.1;
  const narrowMax = difficultyId === 'difficult' ? 2.6 : difficultyId === 'medium' ? 2.9 : 3.45;
  while (wCursor < endZ - 60) {
    const len = 145 + rng() * 90;
    const mod = wIdx % 3;
    let targetHalfWidth = ROAD_HALF_WIDTH;
    if (mod === 0) {
      // Wide open basin clearing
      targetHalfWidth = 7.2 + rng() * 1.1;
    } else if (mod === 1) {
      // Challenging narrow squeeze / bottleneck
      targetHalfWidth = narrowMin + rng() * (narrowMax - narrowMin);
    } else {
      targetHalfWidth = 5.0 + rng() * 0.7;
    }
    widthZones.push({
      startZ: wCursor,
      endZ: Math.min(endZ, wCursor + len),
      targetHalfWidth,
    });
    wCursor += len;
    wIdx += 1;
  }

  return {
    startZ,
    endZ,
    sceneId,
    amp1: 0.72 + rng() * 0.28,
    freq1: 0.011 + rng() * 0.005,
    phase1: rng() * Math.PI * 2,
    amp2: 0.25 + rng() * 0.2,
    freq2: 0.025 + rng() * 0.012,
    phase2: rng() * Math.PI * 2,
    minSlopeDeg,
    maxSlopeDeg,
    curveAmp1: (11 + rng() * 7) * curveScale,
    curveFreq1: 0.009 + rng() * 0.0045,
    curvePhase1: rng() * Math.PI * 2,
    curveAmp2: (4.2 + rng() * 3.8) * curveScale,
    curveFreq2: 0.022 + rng() * 0.009,
    curvePhase2: rng() * Math.PI * 2,
    widthAmp: 0.55 + rng() * 0.25,
    widthFreq: 0.018 + rng() * 0.01,
    widthPhase: rng() * Math.PI * 2,
    widthZones,
    surfaceZones,
  };
}

function sampleWaveHalfWidth(w: SlopeWave, clampedZ: number, env: number): number {
  let baseWidth = ROAD_HALF_WIDTH;
  if (w.widthZones && w.widthZones.length > 0) {
    const ramp = 28;
    for (let i = 0; i < w.widthZones.length; i += 1) {
      const zZone = w.widthZones[i];
      if (clampedZ >= zZone.startZ && clampedZ <= zZone.endZ) {
        const prevTarget = i > 0 ? w.widthZones[i - 1].targetHalfWidth : ROAD_HALF_WIDTH;
        const tIn = clamp((clampedZ - zZone.startZ) / ramp, 0, 1);
        const smooth = 0.5 - 0.5 * Math.cos(Math.PI * tIn);
        baseWidth = prevTarget + (zZone.targetHalfWidth - prevTarget) * smooth;
        break;
      }
      if (clampedZ > zZone.endZ && i === w.widthZones.length - 1) {
        baseWidth = zZone.targetHalfWidth;
      }
    }
  }
  const wAmp = w.widthAmp ?? 0;
  const wFreq = w.widthFreq ?? 0.02;
  const wPhase = w.widthPhase ?? 0;
  const waveTarget = baseWidth + Math.sin(clampedZ * wFreq + wPhase) * wAmp;
  const blended = ROAD_HALF_WIDTH + (waveTarget - ROAD_HALF_WIDTH) * env;
  return clamp(blended, 2.25, 8.35);
}

function evalWaveRoad(
  w: SlopeWave,
  clampedZ: number,
  mode: GameMode,
  totalDistanceM: number | null,
): RoadPathSample {
  const cAmp1 = w.curveAmp1 ?? 0;
  const cAmp2 = w.curveAmp2 ?? 0;

  let surfaceStyle: OffRoadSurfaceStyle = 'dirt';
  if (w.surfaceZones && w.surfaceZones.length > 0) {
    for (let i = 0; i < w.surfaceZones.length; i += 1) {
      const zone = w.surfaceZones[i];
      if (clampedZ >= zone.startZ && clampedZ <= zone.endZ) {
        surfaceStyle = zone.style;
        break;
      }
      if (i === w.surfaceZones.length - 1) {
        surfaceStyle = zone.style;
      }
    }
  }

  if (cAmp1 === 0 && cAmp2 === 0) {
    return {
      centerX: 0,
      dxDz: 0,
      curvature: 0,
      halfWidth: ROAD_HALF_WIDTH,
      surfaceStyle,
    };
  }

  const cFreq1 = w.curveFreq1 ?? 0.01;
  const cPhase1 = w.curvePhase1 ?? 0;
  const cFreq2 = w.curveFreq2 ?? 0.025;
  const cPhase2 = w.curvePhase2 ?? 0;

  // Keep slingshot launch pad straight (0..26m) then ease smoothly into sweeping curves
  const env = clampedZ <= 26 ? 0 : clampedZ >= 72 ? 1 : (clampedZ - 26) / 46;
  const rawX =
    Math.sin(clampedZ * cFreq1 + cPhase1) * cAmp1 +
    Math.sin(clampedZ * cFreq2 + cPhase2) * cAmp2;
  const rawDx =
    Math.cos(clampedZ * cFreq1 + cPhase1) * cAmp1 * cFreq1 +
    Math.cos(clampedZ * cFreq2 + cPhase2) * cAmp2 * cFreq2;
  const rawD2x =
    -Math.sin(clampedZ * cFreq1 + cPhase1) * cAmp1 * cFreq1 * cFreq1 -
    Math.sin(clampedZ * cFreq2 + cPhase2) * cAmp2 * cFreq2 * cFreq2;

  // Smooth dramatic wide/narrow width variation for organic off-road trail challenge
  const halfWidth = sampleWaveHalfWidth(w, clampedZ, env);

  // Taper off smoothly (C² quintic) right before the Level Mode 5 km finish ramp
  let finishEnv = 1;
  let dFinishEnv = 0;
  let d2FinishEnv = 0;
  if (mode === 'level' && totalDistanceM !== null) {
    const taperLen = 80;
    const taperStart = totalDistanceM - taperLen;
    if (clampedZ >= totalDistanceM) {
      finishEnv = 0;
    } else if (clampedZ > taperStart) {
      const u = clamp((totalDistanceM - clampedZ) / taperLen, 0, 1);
      const duDz = -1 / taperLen;
      finishEnv = quinticSmooth(u);
      dFinishEnv = quinticSmoothDeriv(u) * duDz;
      d2FinishEnv = quinticSmoothDeriv2(u) * duDz * duDz;
    }
  }
  const combinedEnv = env * finishEnv;

  return {
    centerX: rawX * combinedEnv,
    dxDz: (rawDx * finishEnv + rawX * dFinishEnv) * env,
    curvature: (rawD2x * finishEnv + 2 * rawDx * dFinishEnv + rawX * d2FinishEnv) * env,
    halfWidth,
    surfaceStyle,
  };
}

function findChunkPairForZ(
  track: CourseTrack,
  clampedZ: number,
  halfBlend: number,
): { chunk: TrackChunk; prev: TrackChunk | null; next: TrackChunk | null; seamBorder: number | null } {
  let idx = 0;
  for (let i = 0; i < track.chunks.length; i += 1) {
    const c = track.chunks[i];
    if (clampedZ >= c.startZ && clampedZ <= c.endZ) {
      idx = i;
      break;
    }
    if (clampedZ > c.endZ) {
      idx = i;
    }
  }
  const chunk = track.chunks[idx];
  const prev = idx > 0 ? track.chunks[idx - 1] : null;
  const next = idx + 1 < track.chunks.length ? track.chunks[idx + 1] : null;

  if (prev && Math.abs(clampedZ - chunk.startZ) < halfBlend && chunk.startZ > 0) {
    return { chunk, prev, next: null, seamBorder: chunk.startZ };
  }
  if (next && Math.abs(clampedZ - next.startZ) < halfBlend && next.startZ > 0) {
    return { chunk, prev: null, next, seamBorder: next.startZ };
  }
  return { chunk, prev: null, next: null, seamBorder: null };
}

/**
 * Samples the horizontal curving centerX, tangent dx/dz, curvature d²x/dz²,
 * organic off-road trail half-width, and alternating surface style at z.
 * Blends C¹/C²-smoothly across Endless chunk seams so roads never snap sideways.
 */
export function sampleRoadPathAt(track: CourseTrack, z: number): RoadPathSample {
  const clampedZ = Math.max(0, z);
  const { chunk, prev, next, seamBorder } = findChunkPairForZ(track, clampedZ, CHUNK_BLEND_HALF_M);

  if (seamBorder !== null && (prev || next)) {
    const chunkA = prev ?? chunk;
    const chunkB = next ?? chunk;
    const u = (clampedZ - (seamBorder - CHUNK_BLEND_HALF_M)) / (CHUNK_BLEND_HALF_M * 2);
    const s = quinticSmooth(u);
    const invSpan = 1 / (CHUNK_BLEND_HALF_M * 2);
    const dsDz = quinticSmoothDeriv(u) * invSpan;
    const d2sDz2 = quinticSmoothDeriv2(u) * invSpan * invSpan;

    const a = evalWaveRoad(chunkA.wave, clampedZ, track.mode, track.totalDistanceM);
    const b = evalWaveRoad(chunkB.wave, clampedZ, track.mode, track.totalDistanceM);

    const centerX = a.centerX + (b.centerX - a.centerX) * s;
    const dxDz = a.dxDz + (b.dxDz - a.dxDz) * s + (b.centerX - a.centerX) * dsDz;
    const curvature =
      a.curvature +
      (b.curvature - a.curvature) * s +
      2 * (b.dxDz - a.dxDz) * dsDz +
      (b.centerX - a.centerX) * d2sDz2;
    const halfWidth = a.halfWidth + (b.halfWidth - a.halfWidth) * s;

    return {
      centerX,
      dxDz,
      curvature,
      halfWidth,
      surfaceStyle: u < 0.5 ? a.surfaceStyle : b.surfaceStyle,
    };
  }

  return evalWaveRoad(chunk.wave, clampedZ, track.mode, track.totalDistanceM);
}

/**
 * Returns the two blending scenes & [0..1] fade factor for per-worldZ biome ribbon blending.
 */
export function sampleBiomeBlendAt(
  track: CourseTrack,
  z: number,
): { sceneA: SceneId; sceneB: SceneId; blend: number } {
  const clampedZ = Math.max(0, z);
  const { chunk, prev, next, seamBorder } = findChunkPairForZ(track, clampedZ, BIOME_FADE_HALF_M);
  if (seamBorder !== null && (prev || next)) {
    const chunkA = prev ?? chunk;
    const chunkB = next ?? chunk;
    const u = clamp((clampedZ - (seamBorder - BIOME_FADE_HALF_M)) / (BIOME_FADE_HALF_M * 2), 0, 1);
    return {
      sceneA: chunkA.sceneId,
      sceneB: chunkB.sceneId,
      blend: quinticSmooth(u),
    };
  }
  return {
    sceneA: chunk.sceneId,
    sceneB: chunk.sceneId,
    blend: 0,
  };
}

function computeChunkSlopeDeg(wave: SlopeWave, z: number): number {
  if (wave.amp1 === 0 && wave.amp2 === 0) {
    return 0;
  }

  // Smooth ramp-in on launch pad (0..40m)
  const raw =
    Math.sin(z * wave.freq1 + wave.phase1) * wave.amp1 +
    Math.sin(z * wave.freq2 + wave.phase2) * wave.amp2;

  // Bias downhill so courses maintain exhilarating forward momentum without a gas pedal
  const biased = clamp((raw - 0.4) / 1.12, -1, 1);
  let slopeDeg: number;
  if (biased < 0) {
    slopeDeg = Math.abs(biased) * wave.minSlopeDeg; // negative = downhill
  } else {
    slopeDeg = biased * wave.maxSlopeDeg; // positive = uphill
  }

  if (z < 36) {
    return 0;
  }
  if (z < 90) {
    return slopeDeg * ((z - 36) / 54);
  }
  return clamp(slopeDeg, wave.minSlopeDeg, wave.maxSlopeDeg);
}

/**
 * Samples the active chunk's scene ID and instantaneous road slope angle in degrees.
 * Negative degrees = downhill (accelerates rider); positive = uphill (slows rider).
 */
export function sampleTrackAt(
  track: CourseTrack,
  z: number,
): { sceneId: SceneId; slopeDeg: number; chunkIndex: number } {
  const clampedZ = Math.max(0, z);
  const { chunk, prev, next, seamBorder } = findChunkPairForZ(track, clampedZ, CHUNK_BLEND_HALF_M);

  if (track.mode === 'level' && track.totalDistanceM !== null) {
    const endZ = track.totalDistanceM;
    const blendStart = endZ - 65;
    const kickerStart = endZ - 35;
    const runoutEnd = endZ + 45;
    if (clampedZ >= blendStart && clampedZ < kickerStart) {
      // Smoothly blend from the natural road slope into the kicker entry (-10°)
      const baseSlope = computeChunkSlopeDeg(chunk.wave, clampedZ);
      const s = quinticSmooth((clampedZ - blendStart) / (kickerStart - blendStart));
      return {
        sceneId: chunk.sceneId,
        slopeDeg: baseSlope + (-10 - baseSlope) * s,
        chunkIndex: chunk.index,
      };
    }
    // Mega ski-jump kicker ramp at the 5 km finish line (-10° -> +18°)
    if (clampedZ >= kickerStart && clampedZ <= endZ) {
      const t = (clampedZ - kickerStart) / (endZ - kickerStart);
      return {
        sceneId: chunk.sceneId,
        slopeDeg: -10 + t * 28,
        chunkIndex: chunk.index,
      };
    }
    // Smooth post-finish ski-jump landing runout (+18° -> -4°) instead of snapping back to wave slope
    if (clampedZ > endZ) {
      const s = quinticSmooth((clampedZ - endZ) / (runoutEnd - endZ));
      return {
        sceneId: chunk.sceneId,
        slopeDeg: 18 + (-4 - 18) * s,
        chunkIndex: chunk.index,
      };
    }
  }

  if (seamBorder !== null && (prev || next)) {
    const chunkA = prev ?? chunk;
    const chunkB = next ?? chunk;
    const u = (clampedZ - (seamBorder - CHUNK_BLEND_HALF_M)) / (CHUNK_BLEND_HALF_M * 2);
    const s = quinticSmooth(u);
    const slopeA = computeChunkSlopeDeg(chunkA.wave, clampedZ);
    const slopeB = computeChunkSlopeDeg(chunkB.wave, clampedZ);
    return {
      sceneId: chunk.sceneId,
      slopeDeg: slopeA + (slopeB - slopeA) * s,
      chunkIndex: chunk.index,
    };
  }

  return {
    sceneId: chunk.sceneId,
    slopeDeg: computeChunkSlopeDeg(chunk.wave, clampedZ),
    chunkIndex: chunk.index,
  };
}

/**
 * Integrates road elevation relative to z=0 for 3D ribbon rendering.
 * Uses coarse cached step integration for crisp performance.
 */
export function sampleRelativeElevation(track: CourseTrack, z: number, refZ: number): number {
  if (Math.abs(z - refZ) < 0.01) return 0;
  const step = 4;
  const dir = z > refZ ? 1 : -1;
  let y = 0;
  let cursor = refZ;
  while ((dir > 0 && cursor < z) || (dir < 0 && cursor > z)) {
    const next = dir > 0 ? Math.min(z, cursor + step) : Math.max(z, cursor - step);
    const mid = (cursor + next) * 0.5;
    const { slopeDeg } = sampleTrackAt(track, mid);
    const dz = next - cursor;
    y += Math.tan((slopeDeg * Math.PI) / 180) * dz;
    cursor = next;
  }
  return y;
}

function chooseSurfacePatch(sceneId: SceneId, difficultyId: DifficultyId, rng: () => number): SurfacePatchKind {
  const r = rng();
  // Every scene features low-friction ice, high-drag mud/sand, slight-slip loose gravel & serious-slip oil slick!
  if (sceneId === 'frostbite-peak') {
    if (r < 0.4) return 'ice';
    if (r < 0.65) return 'loose-gravel';
    if (r < 0.88) return 'oil-slick';
    return 'mud';
  }
  if (sceneId === 'scorched-canyon') {
    if (r < 0.35) return 'sand';
    if (r < 0.62) return 'loose-gravel';
    if (r < 0.84) return 'oil-slick';
    return 'ice';
  }
  if (sceneId === 'neon-highway' || sceneId === 'magma-core') {
    if (r < 0.32) return 'ice';
    if (r < 0.58) return 'loose-gravel';
    if (r < (difficultyId === 'easy' ? 0.78 : 0.88)) return 'oil-slick';
    return 'sand';
  }
  // Sunny Pine Trail (starter)
  if (r < 0.28) return 'ice';
  if (r < 0.55) return 'loose-gravel';
  if (r < 0.76) return 'oil-slick';
  return 'mud';
}

function populateChunk(
  chunkIndex: number,
  startZ: number,
  endZ: number,
  sceneId: SceneId,
  difficultyId: DifficultyId,
  mode: GameMode,
  rng: () => number,
  stuntIdPrefix: string,
  stuntCount: number,
  isFirstChunk: boolean,
): TrackChunk {
  const diff = DIFFICULTY_BY_ID[difficultyId];
  const wave = buildSlopeWave(startZ, endZ, sceneId, difficultyId, rng);
  const entities: TrackEntity[] = [];
  const bridges: BridgeSection[] = [];
  const length = endZ - startZ;

  // Biome Transition Portal archway marking every Endless chunk theme shift
  if (!isFirstChunk && startZ > 0) {
    entities.push({
      id: `biome-portal-${chunkIndex}`,
      kind: 'biome-portal',
      z: startZ,
      x: 0,
      width: 18,
      portalSceneId: sceneId,
    });
  }

  // Pre-launch oscillating (?) target right ahead of the slingshot
  if (isFirstChunk) {
    entities.push({
      id: 'prelaunch-mystery',
      kind: 'mystery-single',
      z: PRELAUNCH_TARGET_Z,
      x: 0,
      moveAmp: 3.1,
      moveSpeed: 1.55,
      movePhase: 0.3,
      width: 1.6,
    });
  }

  // Multi-height branching platforms on medium/difficult, special worlds, or Endless chunk 1+
  const enableMultiTier =
    difficultyId !== 'easy' ||
    sceneId === 'scorched-canyon' ||
    sceneId === 'neon-highway' ||
    sceneId === 'magma-core' ||
    chunkIndex >= 1;

  const bridgePositions: number[] = [];
  const numBridges = rng() < diff.narrowBridgeChance ? 2 : 1;
  for (let b = 0; b < numBridges; b += 1) {
    const segStart = startZ + length * (0.28 + b * 0.38);
    if (segStart < 140 || segStart + 140 > endZ - 90) continue;
    const side: -1 | 1 = rng() < 0.5 ? -1 : 1;
    const bridgeLen = 110 + rng() * 35;

    if (enableMultiTier) {
      // Tier 1: Mid Risk Ledge (+1.8m) on `side`
      const midBridge: BridgeSection = {
        id: `bridge-${chunkIndex}-${b}-mid`,
        startZ: segStart,
        endZ: segStart + bridgeLen,
        side,
        centerX: side * (ROAD_HALF_WIDTH * 0.5),
        halfWidth: 1.9,
        elevation: 1.8,
        tier: 1,
        deckColor: '#b45309',
        unguardedSide: side,
      };
      bridges.push(midBridge);

      // Tier 2: High Sky-Deck (+3.6m) on `-side` (parallel multi-path route choice!)
      const highSide: -1 | 1 = side === 1 ? -1 : 1;
      const skyBridge: BridgeSection = {
        id: `bridge-${chunkIndex}-${b}-sky`,
        startZ: segStart + 6,
        endZ: segStart + bridgeLen + 14,
        side: highSide,
        centerX: highSide * (ROAD_HALF_WIDTH * 0.5),
        halfWidth: 1.75,
        elevation: 3.6,
        tier: 2,
        deckColor: sceneId === 'neon-highway' ? '#0891b2' : '#d97706',
        unguardedSide: highSide,
      };
      bridges.push(skyBridge);
      bridgePositions.push(segStart + bridgeLen * 0.5);

      // Entry ramp for Mid Ledge (+1.8m) — flush with midBridge.startZ
      entities.push({
        id: `bridge-ramp-${chunkIndex}-${b}-mid`,
        kind: 'jump-ramp',
        z: segStart - 6,
        x: midBridge.centerX,
        length: 12,
        width: 3.1,
      });
      // High-kick entry ramp for Sky-Deck (+3.6m) — lip ends flush at skyBridge.startZ
      entities.push({
        id: `bridge-ramp-${chunkIndex}-${b}-sky`,
        kind: 'jump-ramp',
        z: segStart,
        x: skyBridge.centerX,
        length: 13,
        width: 3.0,
        highKick: true,
      });
      // Mid Ledge reward: speed strip + single (?) box
      entities.push(
        {
          id: `bridge-dash-${chunkIndex}-${b}-mid`,
          kind: 'dash-pad',
          z: segStart + bridgeLen * 0.34,
          x: midBridge.centerX,
          yOffset: midBridge.elevation,
          length: 12,
          width: 2.6,
        },
        {
          id: `mystery-single-bridge-${chunkIndex}-${b}`,
          kind: 'mystery-single',
          z: segStart + bridgeLen * 0.68,
          x: midBridge.centerX,
          yOffset: midBridge.elevation,
          width: 1.65,
        },
      );
      // High Sky-Deck jackpot: triple (???) box!
      entities.push({
        id: `mystery-triple-${chunkIndex}-${b}`,
        kind: 'mystery-triple',
        z: skyBridge.startZ + (skyBridge.endZ - skyBridge.startZ) * 0.56,
        x: skyBridge.centerX,
        yOffset: skyBridge.elevation,
        width: 1.85,
      });
    } else {
      const bridge: BridgeSection = {
        id: `bridge-${chunkIndex}-${b}`,
        startZ: segStart,
        endZ: segStart + bridgeLen,
        side,
        centerX: side * (ROAD_HALF_WIDTH * 0.5),
        halfWidth: 1.85,
        elevation: 1.65,
        tier: 1,
        deckColor: '#92400e',
        unguardedSide: side,
      };
      bridges.push(bridge);
      bridgePositions.push(segStart + bridgeLen * 0.5);

      // Reward at midpoint of high bridge (triple ??? jackpot!)
      entities.push({
        id: `mystery-triple-${chunkIndex}-${b}`,
        kind: 'mystery-triple',
        z: segStart + bridgeLen * 0.58,
        x: bridge.centerX,
        yOffset: bridge.elevation,
        width: 1.85,
      });

      // Entry jump ramp guiding player up onto the high bridge — flush with bridge.startZ
      entities.push({
        id: `bridge-ramp-${chunkIndex}-${b}`,
        kind: 'jump-ramp',
        z: segStart - 6,
        x: bridge.centerX,
        length: 12,
        width: 3.0,
      });
    }
  }

  // Puzzle Stunt Tokens (same frequency; trick pool expands progressively in World 2+ & Endless!)
  const stuntPool = getStuntMovePool(mode, sceneId);
  for (let s = 0; s < stuntCount; s += 1) {
    const frac = (s + 0.6) / (stuntCount + 0.2);
    const tokenZ = startZ + (isFirstChunk ? 240 : 120) + frac * (length - (isFirstChunk ? 360 : 240));
    const useBridge = s === 1 && bridges.length > 0;
    const targetBridge = useBridge
      ? bridges.find((br) => br.tier === 2) ?? bridges[0]
      : null;
    const x = targetBridge
      ? targetBridge.centerX
      : (rng() * 2 - 1) * (ROAD_HALF_WIDTH - 1.8);
    const z = targetBridge
      ? targetBridge.startZ + (targetBridge.endZ - targetBridge.startZ) * 0.36
      : tokenZ;
    const yOffset = targetBridge ? targetBridge.elevation : 1.05;
    const stuntMove = stuntPool[(chunkIndex * 2 + s) % stuntPool.length];

    entities.push({
      id: `${stuntIdPrefix}-${s + 1}`,
      kind: 'stunt-token',
      z,
      x,
      yOffset,
      width: 1.8,
      stuntMove,
    });
  }

  // Populate hazards, dash pads, jumps, friction/slip patches & TAPERED (?) mystery boxes
  // More (?) power-ups near the start (~36%), tapering down smoothly near the end (~4%)!
  const spawnStart = isFirstChunk ? 82 : startZ + 40;
  const spawnEnd = endZ - (length > 2000 ? 110 : 50);
  const spacing = Math.max(22, 39 / diff.obstacleDensity);

  const wallStartZ =
    difficultyId === 'easy'
      ? Infinity
      : difficultyId === 'medium'
        ? mode === 'level'
          ? LEVEL_DISTANCE_M * 0.5
          : ENDLESS_CHUNK_M
        : mode === 'level'
          ? 900
          : 600;
  let spawnedWallCount = 0;

  let z = spawnStart;
  let seq = 0;
  while (z < spawnEnd) {
    seq += 1;
    const env = z <= 26 ? 0 : z >= 72 ? 1 : (z - 26) / 46;
    const localHalfWidth = sampleWaveHalfWidth(wave, z, env);
    const maxLaneX = Math.max(1.0, localHalfWidth - 1.35);
    const laneX = (rng() * 2 - 1) * maxLaneX;
    const roll = rng();

    // Avoid piling right on top of a bridge ramp entry, bridge span, or checkpoint gate
    const nearAnyBridge = bridges.some((b) => z >= b.startZ - 26 && z <= b.endZ + 16);
    const nearBridgeCenter = nearAnyBridge || bridgePositions.some((bz) => Math.abs(z - bz) < 28);
    const nearCheckpoint = z >= 970 && ((z % 1000) < 30 || (z % 1000) > 970);

    // Tapered progress ratio (0 = start, 1 = end)
    const progressRatio =
      length > 2000 ? clamp(z / LEVEL_DISTANCE_M, 0, 1) : 1 - Math.exp(-z / 3200);
    const mysteryProb = 0.36 * Math.pow(1 - progressRatio, 1.55) + 0.04;

    if (roll < mysteryProb) {
      const isTriple = !nearBridgeCenter && rng() < (progressRatio < 0.45 ? 0.34 : 0.22);
      entities.push({
        id: `box-${chunkIndex}-${seq}`,
        kind: isTriple ? 'mystery-triple' : 'mystery-single',
        z,
        x: laneX * 0.72,
        moveAmp: rng() < 0.45 ? Math.min(2.0, maxLaneX * 0.55) : 0,
        moveSpeed: 1.1 + rng() * 0.75,
        movePhase: rng() * Math.PI * 2,
        width: isTriple ? 1.85 : 1.65,
      });
    } else if (roll < mysteryProb + 0.14) {
      entities.push({
        id: `dash-${chunkIndex}-${seq}`,
        kind: 'dash-pad',
        z,
        x: laneX * 0.65,
        length: 14,
        width: Math.min(3.1, localHalfWidth * 0.9),
      });
    } else if (roll < mysteryProb + 0.22) {
      entities.push({
        id: `ramp-${chunkIndex}-${seq}`,
        kind: 'jump-ramp',
        z,
        x: laneX * 0.6,
        length: 10,
        width: Math.min(3.0, localHalfWidth * 0.85),
      });
    } else if (roll < mysteryProb + 0.36) {
      entities.push({
        id: `patch-${chunkIndex}-${seq}`,
        kind: 'friction-patch',
        z,
        x: laneX * 0.5,
        length: 26 + rng() * 20,
        width: Math.min(4.2, localHalfWidth * 1.15),
        surface: chooseSurfacePatch(sceneId, difficultyId, rng),
      });
    } else if (!nearBridgeCenter && roll < mysteryProb + 0.36 + 0.14 * diff.enemyFrequency) {
      entities.push({
        id: `enemy-${chunkIndex}-${seq}`,
        kind: 'enemy',
        z,
        x: laneX * 0.45,
        moveAmp: Math.min(2.2 + rng() * 1.4, maxLaneX * 0.65),
        moveSpeed: 0.95 + diff.enemyFrequency * 1.05 + rng() * 0.45,
        movePhase: rng() * Math.PI * 2,
        width: 1.3,
        pushedOffsetX: 0,
      });
    } else {
      const hazardRoll = rng();
      const wallProb =
        !nearAnyBridge && !nearCheckpoint && z >= wallStartZ
          ? difficultyId === 'difficult'
            ? 0.16
            : 0.12
          : 0;
      const stoneProb =
        !nearAnyBridge && !nearCheckpoint && z >= 260 ? 0.09 + diff.order * 0.03 : 0;

      if (hazardRoll < wallProb) {
        const limitX = Math.max(2.6, localHalfWidth - 1.15);
        const gapWidth = clamp(limitX * 0.68, 2.35, 3.6);
        const outerEdge = localHalfWidth + 0.35;
        const innerEdge = limitX - gapWidth;
        const side: -1 | 1 = rng() < 0.5 ? -1 : 1;
        const wallWidth = outerEdge + innerEdge;
        const wallCenterX = side * ((outerEdge - innerEdge) * 0.5);
        entities.push({
          id: `wall-${chunkIndex}-${seq}`,
          kind: 'wall-hazard',
          z,
          x: wallCenterX,
          width: wallWidth,
          wallHeight: 2.2,
        });
        spawnedWallCount += 1;
      } else if (hazardRoll < wallProb + stoneProb) {
        entities.push({
          id: `stone-${chunkIndex}-${seq}`,
          kind: 'rolling-stone',
          z,
          x: clamp(laneX * 0.78, -maxLaneX * 0.85, maxLaneX * 0.85),
          width: 2.2,
          rollSpeed: 9.5 + diff.order * 2.5 + rng() * 3.5,
          rollActive: false,
          rollAngle: 0,
        });
      } else if (hazardRoll < wallProb + stoneProb + (1 - wallProb - stoneProb) * 0.6) {
        entities.push({
          id: `light-${chunkIndex}-${seq}`,
          kind: 'light-obstacle',
          z,
          x: laneX,
          width: 1.3,
        });
      } else {
        entities.push({
          id: `heavy-${chunkIndex}-${seq}`,
          kind: 'heavy-obstacle',
          z,
          x: laneX,
          width: 1.48,
        });
      }
    }

    z += spacing * (0.76 + rng() * 0.42);
  }

  // Ensure at least one wall hazard appears when a chunk extends well past wallStartZ
  if (spawnedWallCount === 0 && endZ > wallStartZ + 400) {
    let fallbackZ = wallStartZ + 220;
    for (let attempt = 0; attempt < 8 && fallbackZ < spawnEnd; attempt += 1) {
      const blocked =
        bridges.some((b) => fallbackZ >= b.startZ - 26 && fallbackZ <= b.endZ + 16) ||
        (fallbackZ >= 970 && ((fallbackZ % 1000) < 30 || (fallbackZ % 1000) > 970));
      if (!blocked) break;
      fallbackZ += 90;
    }
    const env = fallbackZ <= 26 ? 0 : fallbackZ >= 72 ? 1 : (fallbackZ - 26) / 46;
    const localHalfWidth = sampleWaveHalfWidth(wave, fallbackZ, env);
    const limitX = Math.max(2.6, localHalfWidth - 1.15);
    const gapWidth = clamp(limitX * 0.68, 2.35, 3.6);
    const outerEdge = localHalfWidth + 0.35;
    const innerEdge = limitX - gapWidth;
    const side: -1 | 1 = rng() < 0.5 ? -1 : 1;
    entities.push({
      id: `wall-${chunkIndex}-fallback`,
      kind: 'wall-hazard',
      z: fallbackZ,
      x: side * ((outerEdge - innerEdge) * 0.5),
      width: outerEdge + innerEdge,
      wallHeight: 2.2,
    });
  }

  // Two generous early bonus (?) mystery boxes near the start of each course
  if (isFirstChunk) {
    entities.push(
      {
        id: `early-box-1`,
        kind: 'mystery-single',
        z: 145,
        x: -1.4,
        moveAmp: 1.0,
        moveSpeed: 1.0,
        movePhase: 0.5,
        width: 1.75,
      },
      {
        id: `early-box-2`,
        kind: 'mystery-triple',
        z: 315,
        x: 1.1,
        moveAmp: 1.1,
        moveSpeed: 1.15,
        movePhase: 1.7,
        width: 1.85,
      },
    );
  }

  // GUARANTEED full-width Checkpoint Gates every 1,000 m granting a power-up slot spin!
  const firstCpZ = Math.ceil((startZ + 200) / 1000) * 1000;
  for (let cpZ = firstCpZ; cpZ < endZ - 120; cpZ += 1000) {
    const km = Math.round(cpZ / 1000);
    const isJackpot = km >= 3 || km % 3 === 0;
    entities.push({
      id: `checkpoint-${chunkIndex}-${km}km`,
      kind: 'checkpoint',
      z: cpZ,
      x: 0,
      width: 20, // Full-width gate: player is 100% guaranteed to collect!
      checkpointKm: km,
      checkpointGuaranteedKind: isJackpot ? 'triple' : 'single',
    });
  }

  // Guaranteed boost dash-pads right before steep uphill crests to ensure courses are completable
  let prevSlope = computeChunkSlopeDeg(wave, startZ);
  let lastHillDashZ = -999;
  for (let probeZ = startZ + 110; probeZ < endZ - 100; probeZ += 28) {
    const sDeg = computeChunkSlopeDeg(wave, probeZ);
    if (prevSlope <= 1.5 && sDeg > 3.5 && probeZ - lastHillDashZ > 150) {
      entities.push({
        id: `hill-dash-${chunkIndex}-${probeZ}`,
        kind: 'dash-pad',
        z: Math.max(startZ + 60, probeZ - 18),
        x: 0,
        length: 15,
        width: 3.4,
      });
      lastHillDashZ = probeZ;
    }
    prevSlope = sDeg;
  }

  // Ensure a clear starter boost strip at launch
  if (isFirstChunk) {
    entities.push({
      id: 'starter-dash',
      kind: 'dash-pad',
      z: 62,
      x: 0,
      length: 15,
      width: 3.2,
    });
  }

  entities.sort((a, b) => a.z - b.z);

  return {
    index: chunkIndex,
    sceneId,
    startZ,
    endZ,
    wave,
    entities,
    bridges,
  };
}

/**
 * Generates a reproducible 5 km course for Level Mode (single scene theme).
 * Includes 4 fixed Puzzle Stunt Tokens along the route.
 */
export function generateLevelTrack(sceneId: SceneId, difficultyId: DifficultyId): CourseTrack {
  const seed = hashString(`level:${sceneId}:${difficultyId}:v1`);
  const rng = mulberry32(seed);
  const chunk = populateChunk(
    0,
    0,
    LEVEL_DISTANCE_M,
    sceneId,
    difficultyId,
    'level',
    rng,
    `${sceneId}:${difficultyId}:stunt`,
    4,
    true,
  );

  const stuntTokens = chunk.entities
    .filter((e) => e.kind === 'stunt-token')
    .map((e) => ({ id: e.id, z: e.z }))
    .sort((a, b) => a.z - b.z);

  return {
    mode: 'level',
    difficultyId,
    totalDistanceM: LEVEL_DISTANCE_M,
    seed,
    chunks: [chunk],
    entities: chunk.entities,
    bridges: chunk.bridges,
    stuntTokens,
    unlockedEndlessScenes: [sceneId],
  };
}

/**
 * Creates an Endless Mode track.
 * ALWAYS starts in Scene 1 (pine-valley) and then streams weighted random unlocked scenes.
 */
export function createEndlessTrack(
  difficultyId: DifficultyId,
  unlockedSceneIds: SceneId[],
  seed: number = Date.now(),
): CourseTrack {
  const pool = unlockedSceneIds.length > 0 ? unlockedSceneIds : [SCENES[0].id];
  const rng = mulberry32(seed);
  const firstChunk = populateChunk(
    0,
    0,
    ENDLESS_CHUNK_M,
    SCENES[0].id, // Always start Endless in Scene 1 theme
    difficultyId,
    'endless',
    rng,
    'endless:chunk-0:stunt',
    2,
    true,
  );

  const track: CourseTrack = {
    mode: 'endless',
    difficultyId,
    totalDistanceM: null,
    seed,
    chunks: [firstChunk],
    entities: [...firstChunk.entities],
    bridges: [...firstChunk.bridges],
    stuntTokens: firstChunk.entities
      .filter((e) => e.kind === 'stunt-token')
      .map((e) => ({ id: e.id, z: e.z })),
    unlockedEndlessScenes: pool,
  };

  ensureEndlessAhead(track, 0);
  return track;
}

/**
 * Appends new weighted biome chunks ahead of the rider in Endless Mode.
 */
export function ensureEndlessAhead(track: CourseTrack, currentZ: number): void {
  if (track.mode !== 'endless') return;
  const horizonZ = currentZ + ENDLESS_CHUNK_M * 1.4;

  while (track.chunks[track.chunks.length - 1].endZ < horizonZ) {
    const prev = track.chunks[track.chunks.length - 1];
    const nextIndex = prev.index + 1;
    const rng = mulberry32(track.seed + nextIndex * 7919);
    const nextSceneId = pickWeightedEndlessScene(
      track.unlockedEndlessScenes,
      prev.sceneId,
      rng,
    );

    const chunk = populateChunk(
      nextIndex,
      prev.endZ,
      prev.endZ + ENDLESS_CHUNK_M,
      nextSceneId,
      track.difficultyId,
      'endless',
      rng,
      `endless:chunk-${nextIndex}:stunt`,
      2,
      false,
    );

    track.chunks.push(chunk);
    track.entities.push(...chunk.entities);
    track.bridges.push(...chunk.bridges);
    for (const e of chunk.entities) {
      if (e.kind === 'stunt-token') {
        track.stuntTokens.push({ id: e.id, z: e.z });
      }
    }
  }

  // Prune passed Endless objects behind the camera so long runs never lag or leak memory
  const entityCutoff = currentZ - 60;
  if (track.entities.length > 0 && track.entities[0].z < entityCutoff) {
    track.entities = track.entities.filter((e) => e.z >= entityCutoff);
  }
  const bridgeCutoff = currentZ - 80;
  if (track.bridges.length > 0 && track.bridges[0].endZ < bridgeCutoff) {
    track.bridges = track.bridges.filter((b) => b.endZ >= bridgeCutoff);
  }
  const stuntCutoff = currentZ - 140;
  if (track.stuntTokens.length > 0 && track.stuntTokens[0].z < stuntCutoff) {
    track.stuntTokens = track.stuntTokens.filter((t) => t.z >= stuntCutoff);
  }
  const chunkCutoff = currentZ - 160;
  while (track.chunks.length > 2 && track.chunks[0].endZ < chunkCutoff) {
    track.chunks.shift();
  }
}
