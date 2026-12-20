import {
  CRYO_DURATION_SEC,
  getMaxGoldenRingTier,
  getSpecialActionDefinition,
  GLIDER_DURATION_SEC,
  GOLDEN_ACTION_RING_DELAY_SEC,
  GRAVITY_MS2,
  LEVEL_SPEED_RING_MIN_PROGRESS,
  MAX_SPEED_MS,
  ROAD_HALF_WIDTH,
  ROCKET_DURATION_SEC,
  SCENE_BY_ID,
  SHIELD_DURATION_SEC,
  SLINGSHOT_MAX_LAUNCH_MAX_KMH,
  SLINGSHOT_MAX_LAUNCH_MIN_KMH,
  SLINGSHOT_MIN_LAUNCH_KMH,
  SPECIAL_ACTION_SLOWMO_REAL_SEC,
  SPECIAL_ACTION_TIER_CALLOUTS,
  SPEED_RING_CAP_MS,
  SPEED_RING_COOLDOWN_SEC,
  SPEED_RING_DURATION_SEC,
  SPEED_RING_FLOOR_MS,
  SPEED_RING_THRESHOLDS_KMH,
  STALL_GRACE_SEC,
  STUNT_MOVE_LABELS,
  STUNT_SLOWMO_REAL_SEC,
  STUNT_TIMESCALE,
  SUPER_CRYO_DURATION_SEC,
  SUPER_GLIDER_DURATION_SEC,
  SUPER_ROCKET_DURATION_SEC,
  SUPER_SHIELD_DURATION_SEC,
  SUPER_SHIELD_HITS,
  SUPER_TITAN_DURATION_SEC,
  SUPER_TORNADO_DURATION_SEC,
  SUPER_TORNADO_MIN_EXIT_SPEED_MS,
  SUPER_TRIGGER_COUNT,
  SUPER_WINDOW_SEC,
  TITAN_DURATION_SEC,
  TITAN_MAX_SPEED_MS,
  TITAN_SPEED_FLOOR_MS,
  TITAN_SPEED_MULT,
  TORNADO_DURATION_SEC,
  TORNADO_MIN_EXIT_SPEED_MS,
} from '../registries';
import {
  makeSpecialTokenId,
  type ActiveRunState,
  type BridgeSection,
  type ControlState,
  type CourseTrack,
  type DifficultyId,
  type EffectEventType,
  type GameMode,
  type OffRoadSurfaceStyle,
  type PlayerInputState,
  type PowerUpType,
  type SceneId,
  type SpeedRingTier,
  type SurfacePatchKind,
  type TrackEntity,
} from '../types';
import { addPowerUpToSlots, consumePowerUpSlot } from './powerUpsAndProgression';
import { ensureEndlessAhead, sampleRoadPathAt, sampleTrackAt } from './trackGenerator';

const SURFACE_FRICTION_MULT: Record<'road' | SurfacePatchKind, number> = {
  road: 1.0,
  ice: 0.18,
  mud: 2.65,
  sand: 2.15,
  'loose-gravel': 1.15,
  'oil-slick': 0.26,
};

const TRAIL_STYLE_FRICTION_MULT: Record<OffRoadSurfaceStyle, number> = {
  dirt: 1.0,
  gravel: 1.08,
  'wood-plank': 0.78,
  'rock-ledge': 1.06,
  'snow-pack': 0.8,
  'sand-dune': 1.24,
  'cyber-grid': 0.86,
  'basalt-lava': 1.12,
  'ice-glaze': 0.18,
  'washboard-slip': 0.92,
  'black-ice': 0.22,
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function computeGoldenActionSpawnAt(
  track: CourseTrack,
  z: number,
  speed: number,
  floorMs: number,
): number {
  let spawnAt = GOLDEN_ACTION_RING_DELAY_SEC;
  if (track.mode === 'level' && track.totalDistanceM !== null) {
    const remDist = Math.max(0, track.totalDistanceM - 150 - z);
    const estSpeed = Math.max(speed, floorMs);
    const estTimeLeft = remDist / Math.max(1, estSpeed);
    if (estTimeLeft < spawnAt + 2.0) {
      spawnAt = Math.max(2.0, estTimeLeft - 2.0);
    }
  }
  return spawnAt;
}

export function msToKmh(speedMs: number): number {
  return Math.max(0, speedMs * 3.6);
}

export function getEntityLiveX(
  entity: TrackEntity,
  simTime: number,
  cryoActive: boolean,
  superCryo: boolean = false,
): number {
  const pushOffset = entity.pushedOffsetX ?? 0;
  if (!entity.moveAmp || !entity.moveSpeed) {
    return entity.x + pushOffset;
  }
  const speedScale = entity.kind === 'enemy' ? (superCryo ? 0 : cryoActive ? 0.35 : 1.0) : 1.0;
  const phase = entity.movePhase ?? 0;
  return entity.x + Math.sin(simTime * entity.moveSpeed * speedScale + phase) * entity.moveAmp + pushOffset;
}

function emitEffect(
  state: ActiveRunState,
  type: EffectEventType,
  label?: string,
  toast?: { text: string; tone: 'gold' | 'cyan' | 'rose' | 'emerald'; duration?: number },
): void {
  state.pendingEffects.push({
    id: state.nextEventId,
    type,
    time: state.elapsedTime,
    x: state.x,
    y: state.y,
    z: state.z,
    label,
  });
  state.nextEventId += 1;

  if (toast) {
    state.lastToast = {
      text: toast.text,
      tone: toast.tone,
      until: state.elapsedTime + (toast.duration ?? 1.4),
    };
  }
}

export function createRunState(
  mode: GameMode,
  sceneId: SceneId,
  difficultyId: DifficultyId,
  completedStuntIds: string[],
  completedSpecialTokenIds: string[] = [],
): ActiveRunState {
  return {
    phase: 'prelaunch',
    mode,
    sceneId,
    difficultyId,
    elapsedTime: 0,
    simTime: 0,
    z: 0,
    x: 0,
    y: 0,
    speed: 0,
    vx: 0,
    vy: 0,
    airborne: false,
    slopeDeg: 0,
    currentSurface: 'road',
    onHighBridge: false,
    steerVisual: 0,
    pitchVisual: 0,
    spinAngle: 0,
    rocketTimer: 0,
    shieldTimer: 0,
    hasShield: false,
    shieldHits: 0,
    tornadoTimer: 0,
    cryoTimer: 0,
    gliderTimer: 0,
    titanTimer: 0,
    shockwavePulseTimer: 0,
    invulnTimer: 0,
    superRocket: false,
    superShield: false,
    superShockwave: false,
    superTornado: false,
    superCryo: false,
    superGlider: false,
    superTitan: false,
    superFlashTimer: 0,
    lastActiveSuperType: null,
    powerUpTapHistory: {},
    stallTimer: STALL_GRACE_SEC,
    stuntTimer: 0,
    stuntDuration: STUNT_SLOWMO_REAL_SEC,
    activeStuntMove: null,
    completedStuntIds: [...completedStuntIds],
    runCollectedStuntIds: [],
    speedRingTier: 0,
    speedRingTimer: 0,
    speedRingElapsed: 0,
    speedRingTokenSpawned: false,
    speedRingTokenSpawnAt: 0,
    speedRingSpawnCheckTimer: 0,
    speedRingSpawnMisses: 0,
    runSpecialStars: 0,
    runSpecialTierCounts: { 1: 0, 2: 0, 3: 0 },
    runCollectedSpecialTiers: [],
    runCollectedSpecialTokenIds: [],
    completedSpecialTokenIds: [...completedSpecialTokenIds],
    activeSpecialActionLabel: null,
    activeSpecialActionTier: 0,
    goldenChallengeCompleted: false,
    runHighestSpeedRingTier: 0,
    /** Power-up tray (max 3 slots, max 5 each). Every run starts with 2 Rockets! */
    slots: [{ type: 'rocket', count: 2 }],
    pendingMysteryBox: null,
    prelaunchTargetX: 0,
    slingshotPullRatio: 0,
    slingshotAimX: 0,
    slingshotLaunchTargetSpeed: 0,
    slingshotLaunchTargetVx: 0,
    slingshotLaunchDistance: 0,
    launchReleaseTime: -1,
    roadCurvature: 0,
    roadSurfaceStyle: 'dirt',
    controlState: 'normal',
    skidYawOffset: 0,
    score: 0,
    nearMissCombo: 0,
    nearMissDecayTimer: 0,
    airTimeAccum: 0,
    skiJumpStartZ: 0,
    skiJumpDistanceM: 0,
    skiJumpMultiplier: 1,
    nextEventId: 1,
    pendingEffects: [],
    lastToast: null,
    crashReason: null,
  };
}

/**
 * Computes the peak slingshot launch speed in m/s.
 * Full pull (tension = 1) rolls uniformly between 120 and 130 km/h.
 */
function computeSlingshotLaunchSpeedMs(tension: number, rand: () => number = Math.random): number {
  const maxLaunchKmh =
    SLINGSHOT_MAX_LAUNCH_MIN_KMH +
    rand() * (SLINGSHOT_MAX_LAUNCH_MAX_KMH - SLINGSHOT_MAX_LAUNCH_MIN_KMH);
  const launchKmh =
    SLINGSHOT_MIN_LAUNCH_KMH + tension * (maxLaunchKmh - SLINGSHOT_MIN_LAUNCH_KMH);
  return launchKmh / 3.6;
}

/**
 * Fires the rider out of the slingshot launch rig instantaneously.
 * pullRatio in [0.15, 1], aimX in [-1, 1].
 */
export function launchFromSlingshot(
  state: ActiveRunState,
  pullRatio: number,
  aimX: number,
): ActiveRunState {
  if (state.phase !== 'prelaunch') return state;
  const tension = clamp(pullRatio, 0.15, 1);
  const clampedAim = clamp(aimX, -1, 1);

  state.phase = 'running';
  state.slingshotPullRatio = tension;
  state.slingshotAimX = clampedAim;
  state.launchReleaseTime = 0.01;
  state.speed = computeSlingshotLaunchSpeedMs(tension);
  state.vx = clampedAim * (4.2 + tension * 5.0);
  state.stallTimer = STALL_GRACE_SEC;
  emitEffect(state, 'dash-pad', 'LAUNCH!', {
    text: `LAUNCH ${Math.round(msToKmh(state.speed))} KM/H!`,
    tone: 'cyan',
    duration: 1.2,
  });
  return state;
}

/**
 * Initiates a slingshot release at immediate peak launch velocity,
 * then naturally decays under ground friction & air drag across z = -pullDist -> 0.
 */
export function beginSlingshotRelease(
  state: ActiveRunState,
  pullRatio: number,
  aimX: number,
): ActiveRunState {
  if (state.phase !== 'prelaunch') return state;
  const tension = clamp(pullRatio, 0.18, 1);
  const clampedAim = clamp(aimX, -1, 1);
  const pullDistance = Math.max(1.2, tension * 4.4);
  const peakSpeedMs = computeSlingshotLaunchSpeedMs(tension);
  const peakVx = clampedAim * (4.4 + tension * 5.2);

  state.phase = 'launching';
  state.slingshotPullRatio = tension;
  state.slingshotAimX = clampedAim;
  state.slingshotLaunchDistance = pullDistance;
  state.slingshotLaunchTargetSpeed = peakSpeedMs;
  state.slingshotLaunchTargetVx = peakVx;
  state.z = -pullDistance;
  state.x = -clampedAim * 1.15;
  state.speed = peakSpeedMs;
  state.vx = peakVx;
  state.launchReleaseTime = 0;
  state.stallTimer = STALL_GRACE_SEC;
  emitEffect(state, 'dash-pad', 'LAUNCH!', {
    text: `LAUNCH ${Math.round(msToKmh(peakSpeedMs))} KM/H!`,
    tone: 'cyan',
    duration: 1.2,
  });
  return state;
}

/**
 * Applies a single rolled power-up reward to the 3x5 slot tray,
 * emitting a visual rejection burst when slots are full or stack is maxed.
 */
export function awardRolledPowerUp(
  state: ActiveRunState,
  powerUp: PowerUpType,
): { accepted: boolean; rejectedReason?: 'slots-full' | 'stack-maxed' } {
  const result = addPowerUpToSlots(state.slots, powerUp);
  state.slots = result.slots;
  if (!result.accepted) {
    emitEffect(state, 'slot-full', 'SLOT FULL!', {
      text: result.rejectedReason === 'stack-maxed' ? 'STACK MAX (5/5)!' : 'SLOT FULL!',
      tone: 'rose',
      duration: 1.5,
    });
  }
  return {
    accepted: result.accepted,
    rejectedReason: result.rejectedReason,
  };
}

/**
 * Activates a stored power-up from slotIndex (0..2).
 * Handles stall recovery for rocket, shockwave, and tornado.
 */
export function activatePowerUp(
  state: ActiveRunState,
  slotIndex: number,
  track?: CourseTrack,
): PowerUpType | null {
  if (state.phase !== 'running' && state.phase !== 'stalling') return null;

  const { slots, usedType } = consumePowerUpSlot(state.slots, slotIndex);
  if (!usedType) return null;
  state.slots = slots;

  const wasStalling = state.phase === 'stalling';

  // Super Power-Up trigger: tapping the same power-up 3× within 1.0s!
  const prevHistory = state.powerUpTapHistory[usedType] ?? [];
  const recentTaps = prevHistory.filter((t) => state.elapsedTime - t <= SUPER_WINDOW_SEC);
  recentTaps.push(state.elapsedTime);
  let isSuper = false;
  if (recentTaps.length >= SUPER_TRIGGER_COUNT) {
    isSuper = true;
    state.powerUpTapHistory[usedType] = [];
    state.superFlashTimer = 0.65;
    state.lastActiveSuperType = usedType;
    emitEffect(state, 'super-powerup', `SUPER ${usedType.toUpperCase()}!`, {
      text: `★ SUPER ${usedType.toUpperCase()}! ★`,
      tone: 'gold',
      duration: 1.9,
    });
  } else {
    state.powerUpTapHistory[usedType] = recentTaps;
  }

  switch (usedType) {
    case 'rocket': {
      state.superRocket = state.superRocket || isSuper;
      state.rocketTimer = Math.max(
        state.rocketTimer,
        isSuper ? SUPER_ROCKET_DURATION_SEC : ROCKET_DURATION_SEC,
      );
      state.speed = Math.max(state.speed, isSuper ? 32 : 22);
      emitEffect(state, 'powerup-rocket', isSuper ? 'SUPER ROCKET!' : 'ROCKET!', {
        text: isSuper
          ? '★ SUPER ROCKET OVERDRIVE!'
          : wasStalling
            ? 'STALL SAVED! ROCKET!'
            : 'ROCKET BOOST!',
        tone: 'gold',
      });
      break;
    }
    case 'shield': {
      state.hasShield = true;
      state.superShield = state.superShield || isSuper;
      state.shieldHits = isSuper ? SUPER_SHIELD_HITS : Math.max(state.shieldHits, 1);
      state.shieldTimer = Math.max(
        state.shieldTimer,
        isSuper ? SUPER_SHIELD_DURATION_SEC : SHIELD_DURATION_SEC,
      );
      emitEffect(state, 'powerup-shield', isSuper ? 'SUPER SHIELD!' : 'SHIELD!', {
        text: isSuper ? '★ SUPER 3-HIT SHIELD!' : 'BUBBLE SHIELD ON!',
        tone: isSuper ? 'gold' : 'cyan',
      });
      break;
    }
    case 'shockwave': {
      state.superShockwave = isSuper;
      state.vy = Math.max(state.vy, isSuper ? 15.5 : 11.5);
      state.airborne = true;
      state.shockwavePulseTimer = isSuper ? 1.0 : 0.75;
      state.speed = Math.max(state.speed, isSuper ? 18.9 : 13.5);
      if (track) {
        const minDz = isSuper ? -10 : -6;
        const maxDz = isSuper ? 60 : 42;
        for (const entity of track.entities) {
          if (entity.consumed) continue;
          const isEnemy = entity.kind === 'enemy' || entity.kind === 'rolling-stone';
          const isObstacle =
            entity.kind === 'light-obstacle' ||
            entity.kind === 'heavy-obstacle' ||
            entity.kind === 'wall-hazard';
          if (!isEnemy && !(isSuper && isObstacle)) continue;
          const dz = entity.z - state.z;
          if (dz > minDz && dz < maxDz) {
            const liveX = getEntityLiveX(
              entity,
              state.simTime,
              state.cryoTimer > 0,
              state.superCryo,
            );
            const dir = liveX >= state.x ? 1 : -1;
            entity.pushedOffsetX = (entity.pushedOffsetX ?? 0) + dir * (isSuper ? 8.5 : 4.5);
            entity.flung = true;
            entity.flungVx = dir * (isSuper ? 15 : 10);
            entity.flungVy = isSuper ? 11 : 7;
            if (isSuper) {
              entity.consumed = true;
              state.score += 250;
            }
          }
        }
      }
      emitEffect(state, 'powerup-shockwave', isSuper ? 'SUPER LIGHTNING!' : 'SHOCKWAVE!', {
        text: isSuper
          ? '★ 70M CHAIN LIGHTNING!'
          : wasStalling
            ? 'STALL SAVED! HOP!'
            : 'SPRING SHOCKWAVE!',
        tone: 'gold',
      });
      break;
    }
    case 'tornado': {
      state.superTornado = state.superTornado || isSuper;
      state.tornadoTimer = Math.max(
        state.tornadoTimer,
        isSuper ? SUPER_TORNADO_DURATION_SEC : TORNADO_DURATION_SEC,
      );
      state.speed = Math.max(state.speed, isSuper ? 20.5 : 14.5);
      emitEffect(state, 'powerup-tornado', isSuper ? 'SUPER TORNADO!' : 'TORNADO!', {
        text: isSuper
          ? '★ CAT-5 SUPER VORTEX!'
          : wasStalling
            ? 'STALL SAVED! TORNADO!'
            : 'TORNADO SPIN! IMMUNE!',
        tone: isSuper ? 'gold' : 'cyan',
        duration: 1.8,
      });
      break;
    }
    case 'cryo': {
      state.superCryo = state.superCryo || isSuper;
      state.cryoTimer = Math.max(
        state.cryoTimer,
        isSuper ? SUPER_CRYO_DURATION_SEC : CRYO_DURATION_SEC,
      );
      emitEffect(state, 'powerup-cryo', isSuper ? 'SUPER CRYO!' : 'CRYO!', {
        text: isSuper ? '★ ABSOLUTE ZERO FREEZE!' : 'CRYO GLIDE — ZERO DRAG!',
        tone: isSuper ? 'gold' : 'cyan',
      });
      break;
    }
    case 'glider': {
      state.superGlider = state.superGlider || isSuper;
      state.gliderTimer = Math.max(
        state.gliderTimer,
        isSuper ? SUPER_GLIDER_DURATION_SEC : GLIDER_DURATION_SEC,
      );
      state.airborne = true;
      state.vy = Math.max(state.vy, isSuper ? 11.2 : 6.8);
      state.speed = Math.max(state.speed, isSuper ? 20 : 13.5);
      emitEffect(state, 'powerup-glider', isSuper ? 'SUPER GLIDER!' : 'GLIDER!', {
        text: isSuper
          ? '★ THERMAL JET-WINGS!'
          : wasStalling
            ? 'STALL SAVED! GLIDER!'
            : 'HANG-GLIDER DEPLOYED!',
        tone: isSuper ? 'gold' : 'emerald',
      });
      break;
    }
    case 'titan': {
      const wasTitanActive = state.titanTimer > 0;
      const exitedSpeedRing = state.speedRingTier > 0;
      if (exitedSpeedRing) {
        state.speedRingTier = 0;
        state.speedRingTimer = 0;
        state.speedRingElapsed = 0;
        state.speedRingTokenSpawned = false;
        state.speedRingTokenSpawnAt = 0;
        state.speedRingSpawnCheckTimer = Math.max(
          state.speedRingSpawnCheckTimer,
          SPEED_RING_COOLDOWN_SEC,
        );
        emitEffect(state, 'speed-ring-exit', 'LOCK BROKEN!', {
          text: 'TITAN EXITED SPEED LOCK!',
          tone: 'rose',
          duration: 1.7,
        });
      }
      state.superTitan = state.superTitan || isSuper;
      state.titanTimer = Math.max(
        state.titanTimer,
        isSuper ? SUPER_TITAN_DURATION_SEC : TITAN_DURATION_SEC,
      );
      if (!wasTitanActive) {
        if (state.speed > TITAN_SPEED_FLOOR_MS) {
          state.speed = Math.max(TITAN_SPEED_FLOOR_MS, state.speed * TITAN_SPEED_MULT);
        } else if (wasStalling) {
          state.speed = Math.max(state.speed, TITAN_SPEED_FLOOR_MS);
        }
      } else if (wasStalling) {
        state.speed = Math.max(state.speed, TITAN_SPEED_FLOOR_MS);
      }
      state.speed = Math.min(state.speed, TITAN_MAX_SPEED_MS);
      emitEffect(
        state,
        'powerup-titan',
        isSuper ? 'SUPER TITAN!' : 'TITAN!',
        exitedSpeedRing
          ? undefined
          : {
              text: isSuper
                ? '★ 2.75× COLOSSAL JUGGERNAUT!'
                : wasStalling
                  ? 'STALL SAVED! TITAN!'
                  : 'GIANT TITAN MODE!',
              tone: isSuper ? 'gold' : 'rose',
            },
      );
      break;
    }
  }

  if (
    wasStalling &&
    (usedType === 'rocket' ||
      usedType === 'shockwave' ||
      usedType === 'tornado' ||
      usedType === 'glider' ||
      usedType === 'titan')
  ) {
    state.phase = 'running';
    state.stallTimer = STALL_GRACE_SEC;
    emitEffect(state, 'stall-rescue');
  }

  return usedType;
}

function resolveHeavyImpact(
  state: ActiveRunState,
  entity: TrackEntity | null,
  reason: 'heavy-obstacle' | 'enemy' | 'cliff' | 'wall' | 'rolling-stone',
): boolean {
  // Giant Titan Mode crushes obstacles & enemies on contact!
  if (state.titanTimer > 0) {
    if (entity) {
      entity.consumed = true;
      entity.flung = true;
      entity.flungVx = (entity.x >= state.x ? 1 : -1) * (state.superTitan ? 18 : 13);
      entity.flungVy = state.superTitan ? 14 : 10;
    }
    if (!state.superTitan) {
      state.speed *= 0.94;
    }
    state.score += state.superTitan ? 220 : 140;
    emitEffect(state, 'titan-smash', state.superTitan ? 'TITAN CRUSH!' : 'CRUSH!');
    return false;
  }

  // Rocket and Tornado grant full collision/crash immunity and smash/fling hazards
  if (state.tornadoTimer > 0 || state.rocketTimer > 0 || state.phase === 'stunt-slowmo') {
    if (entity) {
      entity.consumed = true;
      entity.flung = true;
      entity.flungVx = (entity.x >= state.x ? 1 : -1) * (state.tornadoTimer > 0 ? 15 : 10);
      entity.flungVy = state.tornadoTimer > 0 ? 12 : 8;
    }
    state.score += state.superTornado || state.superRocket ? 200 : 120;
    emitEffect(state, 'heavy-smash', 'SMASH!');
    return false;
  }

  if (state.invulnTimer > 0) return false;

  if (state.hasShield) {
    state.shieldHits = Math.max(0, state.shieldHits - 1);
    const reflected = state.superShield;
    if (entity) {
      entity.consumed = true;
      entity.flung = true;
      entity.flungVx = (entity.x >= state.x ? 1 : -1) * (reflected ? 14 : 10);
      entity.flungVy = reflected ? 10 : 7;
    }
    if (reflected) {
      state.score += 150;
    }
    if (state.shieldHits <= 0) {
      state.hasShield = false;
      state.shieldTimer = 0;
      state.superShield = false;
      emitEffect(state, 'shield-break', 'SAVED!', {
        text: 'SHIELD ABSORBED!',
        tone: 'cyan',
      });
    } else {
      emitEffect(state, 'shield-break', `${state.shieldHits} LEFT!`, {
        text: `SUPER SHIELD! ${state.shieldHits} HITS LEFT`,
        tone: 'gold',
      });
    }
    state.invulnTimer = 1.05;
    return false;
  }

  state.phase = 'crashed';
  state.speed = 0;
  state.crashReason = reason;
  return true;
}

function findQualifyingBridge(
  bridges: BridgeSection[],
  z: number,
  x: number,
  y: number,
  prevY: number,
  vy: number,
  prevOnBridge: boolean,
): BridgeSection | null {
  let best: BridgeSection | null = null;
  for (const bridge of bridges) {
    if (z >= bridge.startZ - 0.8 && z <= bridge.endZ + 0.5) {
      if (Math.abs(x - bridge.centerX) <= bridge.halfWidth + 0.55) {
        const qualifies =
          y >= bridge.elevation - 0.95 ||
          (prevY >= bridge.elevation - 0.75 && vy <= 0) ||
          (prevOnBridge && Math.abs(prevY - bridge.elevation) <= 0.55);
        if (qualifies && (!best || bridge.elevation > best.elevation)) {
          best = bridge;
        }
      }
    }
  }
  return best;
}

/**
 * Steps the pure simulation by dt seconds (real-time delta).
 * Returns the mutated state reference for zero-allocation 60fps loop usage.
 */
export function stepPhysics(
  state: ActiveRunState,
  input: PlayerInputState,
  track: CourseTrack,
  rawDt: number,
): ActiveRunState {
  const realDt = clamp(rawDt, 0, 0.05);
  state.elapsedTime += realDt;

  // Clear expired toast
  if (state.lastToast && state.elapsedTime > state.lastToast.until) {
    state.lastToast = null;
  }

  if (state.phase === 'finished' || state.phase === 'crashed' || state.phase === 'stalled') {
    return state;
  }

  // Pause simulation motion while mystery slot machine awaits resolution
  if (state.pendingMysteryBox) {
    return state;
  }

  // Pre-launch: oscillate the moving (?) target left and right
  if (state.phase === 'prelaunch') {
    state.simTime += realDt;
    const preTarget = track.entities.find((e) => e.id === 'prelaunch-mystery' && !e.consumed);
    if (preTarget) {
      state.prelaunchTargetX = getEntityLiveX(preTarget, state.simTime, false);
    }
    return state;
  }

  // Advance damped rubber-band snap recoil timer after release
  if (state.launchReleaseTime >= 0) {
    state.launchReleaseTime += realDt;
  }

  // Instant-peak slingshot launch stroke: fast immediately on release, then bleeds speed via friction & drag
  if (state.phase === 'launching') {
    state.simTime += realDt;
    const preTarget = track.entities.find((e) => e.id === 'prelaunch-mystery' && !e.consumed);
    if (preTarget) {
      state.prelaunchTargetX = getEntityLiveX(preTarget, state.simTime, false);
    }
    const launchScene = SCENE_BY_ID[state.sceneId];
    const aFriction = launchScene.baseFriction * GRAVITY_MS2;
    const aAero = 0.00135 * state.speed * state.speed;
    const decel = aFriction + aAero;
    const peakV = Math.max(1, state.slingshotLaunchTargetSpeed);

    state.speed = Math.max(0, state.speed - decel * realDt);
    state.vx = state.slingshotLaunchTargetVx * (state.speed / peakV);
    state.z += state.speed * realDt;
    state.x += state.vx * realDt;

    if (state.z >= 0) {
      state.z = Math.max(0, state.z);
      state.phase = 'running';
      state.launchReleaseTime = 0; // trigger post-release band twang!
    }
    return state;
  }

  // Determine simulation time scaling for slow-motion stunt cutaway
  let simDt = realDt;
  if (state.phase === 'stunt-slowmo') {
    simDt = realDt * STUNT_TIMESCALE;
    state.stuntTimer -= realDt;
    if (state.stuntTimer <= 0) {
      state.phase = 'running';
      state.activeStuntMove = null;
      state.activeSpecialActionLabel = null;
      state.activeSpecialActionTier = 0;
      state.invulnTimer = Math.max(state.invulnTimer, 0.9);
      const activeRingTier = state.speedRingTier;
      const minStuntExit =
        activeRingTier > 0 ? SPEED_RING_FLOOR_MS[activeRingTier as SpeedRingTier] : 13.5;
      state.speed = Math.max(state.speed, minStuntExit);
    }
  }

  state.simTime += simDt;

  // Decrement active timers
  const hadTornado = state.tornadoTimer > 0;
  const wasSuperTornado = state.superTornado;
  state.rocketTimer = Math.max(0, state.rocketTimer - simDt);
  if (state.rocketTimer <= 0) state.superRocket = false;
  state.cryoTimer = Math.max(0, state.cryoTimer - simDt);
  if (state.cryoTimer <= 0) state.superCryo = false;
  state.tornadoTimer = Math.max(0, state.tornadoTimer - simDt);
  if (state.tornadoTimer <= 0) state.superTornado = false;
  state.gliderTimer = Math.max(0, state.gliderTimer - simDt);
  if (state.gliderTimer <= 0) state.superGlider = false;
  state.titanTimer = Math.max(0, state.titanTimer - simDt);
  if (state.titanTimer <= 0) state.superTitan = false;
  state.shockwavePulseTimer = Math.max(0, state.shockwavePulseTimer - realDt);
  if (state.shockwavePulseTimer <= 0) state.superShockwave = false;
  state.superFlashTimer = Math.max(0, state.superFlashTimer - realDt);
  state.invulnTimer = Math.max(0, state.invulnTimer - simDt);
  if (state.hasShield) {
    state.shieldTimer = Math.max(0, state.shieldTimer - simDt);
    if (state.shieldTimer <= 0) {
      state.hasShield = false;
      state.shieldHits = 0;
      state.superShield = false;
    }
  }
  if (state.nearMissDecayTimer > 0) {
    state.nearMissDecayTimer -= realDt;
    if (state.nearMissDecayTimer <= 0) {
      state.nearMissCombo = 0;
    }
  }

  // Advance active Yellow Magic Speed Challenge Ring timer (30s lock window)
  if (state.speedRingTier > 0) {
    state.speedRingTimer -= simDt;
    state.speedRingElapsed += simDt;
    if (state.speedRingTimer <= 0) {
      state.speedRingTier = 0;
      state.speedRingTimer = 0;
      state.speedRingElapsed = 0;
      state.speedRingTokenSpawned = false;
      state.speedRingTokenSpawnAt = 0;
      state.speedRingSpawnCheckTimer = Math.max(
        state.speedRingSpawnCheckTimer,
        SPEED_RING_COOLDOWN_SEC,
      );
      emitEffect(state, 'speed-ring-end', 'LOCK COMPLETE', {
        text: 'SPEED CHALLENGE COMPLETE!',
        tone: 'gold',
        duration: 1.5,
      });
    }
  }

  // When Tornado ends, GUARANTEE a minimum exit speed (~56 km/h normal, ~85 km/h Super)
  const tornadoEndedThisTick = hadTornado && state.tornadoTimer <= 0;
  const tornadoExitFloor = wasSuperTornado
    ? SUPER_TORNADO_MIN_EXIT_SPEED_MS
    : TORNADO_MIN_EXIT_SPEED_MS;
  if (tornadoEndedThisTick) {
    state.spinAngle = 0;
    emitEffect(state, 'tornado-end', 'EXIT BOOST!', {
      text: `${wasSuperTornado ? 'SUPER ' : ''}TORNADO EXIT ${Math.round(msToKmh(Math.max(state.speed, tornadoExitFloor)))} KM/H!`,
      tone: wasSuperTornado ? 'gold' : 'cyan',
    });
  }

  // Sample slope, horizontal curve, width, off-road style, and scene at current z
  const sample = sampleTrackAt(track, state.z);
  const roadPath = sampleRoadPathAt(track, state.z);
  state.sceneId = sample.sceneId;
  state.slopeDeg = sample.slopeDeg;
  state.roadCurvature = roadPath.curvature;
  state.roadSurfaceStyle = roadPath.surfaceStyle;
  const scene = SCENE_BY_ID[state.sceneId];

  // Finish-line ski-jump flight (Level Mode)
  if (state.phase === 'ski-jump') {
    state.z += state.speed * simDt;
    state.vy -= GRAVITY_MS2 * simDt;
    state.y += state.vy * simDt;
    state.score += Math.round(state.speed * simDt * 10);
    if (state.y <= 0 && state.vy < 0) {
      state.y = 0;
      state.vy = 0;
      state.airborne = false;
      state.skiJumpDistanceM = Math.max(0, state.z - state.skiJumpStartZ);
      const mult = clamp(1.5 + Math.floor(state.skiJumpDistanceM / 22) * 0.5, 1.5, 5.0);
      state.skiJumpMultiplier = mult;
      state.score = Math.round(state.score * mult);
      state.phase = 'finished';
      emitEffect(state, 'land', `×${mult.toFixed(1)}!`, {
        text: `JUMP ${Math.round(state.skiJumpDistanceM)}m • ×${mult.toFixed(1)}!`,
        tone: 'emerald',
        duration: 2.5,
      });
    }
    return state;
  }

  // Check active multi-height bridge platforms for surface detection (pick the HIGHEST qualifying deck!)
  const prevY = state.y;
  const prevOnBridge = state.onHighBridge;
  let activeBridge = findQualifyingBridge(
    track.bridges,
    state.z,
    state.x,
    state.y,
    prevY,
    state.vy,
    prevOnBridge,
  );
  const onBridge = activeBridge !== null;
  state.onHighBridge = onBridge;

  let surface: 'road' | SurfacePatchKind = 'road';
  if (!state.airborne && !onBridge) {
    for (const entity of track.entities) {
      if (entity.kind !== 'friction-patch' || !entity.surface) continue;
      const halfLen = (entity.length ?? 28) * 0.5;
      const halfWid = (entity.width ?? 3.6) * 0.5;
      if (Math.abs(state.z - entity.z) <= halfLen && Math.abs(state.x - entity.x) <= halfWid) {
        surface = entity.surface;
        break;
      }
    }
  }

  // Classify effective grip / loss-of-control state from patch + full-road style
  let nextControlState: ControlState = 'normal';
  if (!state.airborne) {
    if (surface === 'oil-slick' || state.roadSurfaceStyle === 'black-ice') {
      nextControlState = 'slip-serious';
    } else if (surface === 'loose-gravel' || state.roadSurfaceStyle === 'washboard-slip') {
      nextControlState = 'slip-slight';
    } else if (surface === 'ice' || state.roadSurfaceStyle === 'ice-glaze') {
      nextControlState = 'low-friction';
    }
  }

  if (nextControlState !== state.controlState && state.speed > 5) {
    if (nextControlState === 'low-friction') {
      emitEffect(state, 'ice-slide', 'LOW FRICTION', {
        text: 'LOW FRICTION — GLIDE FAST!',
        tone: 'cyan',
        duration: 1.0,
      });
    } else if (nextControlState === 'slip-slight') {
      emitEffect(state, 'skid-slight', 'SLIPPERY', {
        text: 'SLIGHT SLIP — LOOSE GRIP!',
        tone: 'gold',
        duration: 1.1,
      });
    } else if (nextControlState === 'slip-serious') {
      emitEffect(state, 'skid-serious', 'SKID!', {
        text: '⚠ SERIOUS SKID — LOST CONTROL!',
        tone: 'rose',
        duration: 1.3,
      });
    }
  }
  if (surface !== state.currentSurface && state.speed > 5) {
    if (surface === 'mud' || surface === 'sand') emitEffect(state, 'mud-drag');
  }
  state.currentSurface = surface;
  state.controlState = nextControlState;

  // Input sanitization & 360° analog joystick response
  const rawSteer = state.phase === 'stunt-slowmo' ? 0 : clamp(input.steerX, -1, 1);
  const rawPitch = state.phase === 'stunt-slowmo' ? 0 : clamp(input.pitchY, -1, 1);
  state.steerVisual += (rawSteer - state.steerVisual) * Math.min(1, realDt * 12);
  state.pitchVisual += (rawPitch - state.pitchVisual) * Math.min(1, realDt * 12);

  // Longitudinal momentum physics (STRICTLY NO engine accelerator on flat/uphill!)
  const slopeRad = (state.slopeDeg * Math.PI) / 180;
  // Downhill (negative slopeDeg) yields positive gravity acceleration
  const baseGravity = GRAVITY_MS2 * Math.sin(-slopeRad) * 1.62;
  const isDownhillDive = state.slopeDeg < -0.5 && rawPitch > 0;

  // Pushing forward on downhill slopes pumps gravity & tucks tightly to build strong momentum
  // for upcoming uphill climbs; on flat/uphill it only mildly trims drag and never thrusts.
  const diveGravityMult = (isDownhillDive ? 1 + 0.9 * rawPitch : 1.0) * (state.superCryo && state.slopeDeg < 0 ? 1.25 : 1.0);
  const aGravity = baseGravity * diveGravityMult;

  const stanceFrictionMult = isDownhillDive
    ? 1 - 0.65 * rawPitch
    : rawPitch > 0
      ? 1 - 0.28 * rawPitch
      : rawPitch < 0
        ? 1 + 1.35 * -rawPitch
        : 1.0;

  let aFriction = 0;
  let aAero = 0;
  if (state.cryoTimer <= 0 && state.phase !== 'stunt-slowmo') {
    const trailStyleMult =
      surface === 'road' ? TRAIL_STYLE_FRICTION_MULT[state.roadSurfaceStyle] : 1.0;
    const mu =
      scene.baseFriction * SURFACE_FRICTION_MULT[surface] * trailStyleMult * stanceFrictionMult;
    if (!state.airborne && state.speed > 0) {
      aFriction = mu * GRAVITY_MS2 * Math.cos(slopeRad);
    }
    const dragMult = isDownhillDive
      ? 1 - 0.62 * rawPitch
      : rawPitch > 0
        ? 1 - 0.28 * rawPitch
        : 1.0;
    aAero = 0.00135 * dragMult * state.speed * state.speed;
  }

  // Rocket / Super Glider supply self-propulsion thrust
  const aBoost =
    (state.rocketTimer > 0 ? (state.superRocket ? 30.0 : 18.5) : 0) +
    (state.superGlider ? 8.5 : 0);
  // Keep Tornado energetic while spinning
  const tornadoTargetFloor = state.tornadoTimer > 0 ? (state.superTornado ? 20.5 : 13.5) : 0;

  const ringActive = state.speedRingTier > 0;
  const ringFloorMs = ringActive ? SPEED_RING_FLOOR_MS[state.speedRingTier as SpeedRingTier] : 0;
  const ringCapMs = ringActive ? SPEED_RING_CAP_MS[state.speedRingTier as SpeedRingTier] : MAX_SPEED_MS;
  if (ringActive) {
    aAero *= 0.3;
  }
  const aRingDash =
    ringActive && rawPitch > 0
      ? rawPitch * (9.8 + (state.speedRingTier - 1) * 2.2)
      : 0;

  const speedCap = ringActive
    ? ringCapMs
    : state.titanTimer > 0
      ? TITAN_MAX_SPEED_MS
      : MAX_SPEED_MS;
  if (state.phase === 'running' || state.phase === 'stalling' || state.phase === 'stunt-slowmo') {
    let netAccel = aGravity - aFriction - aAero + aBoost + aRingDash;
    if (state.titanTimer > 0 && state.speed > TITAN_SPEED_FLOOR_MS && netAccel > 0) {
      netAccel *= TITAN_SPEED_MULT;
    }
    state.speed += netAccel * simDt;
    if (tornadoTargetFloor > 0 && state.speed < tornadoTargetFloor) {
      state.speed += (tornadoTargetFloor - state.speed) * Math.min(1, simDt * 6);
    }
    if (tornadoEndedThisTick && state.speed < tornadoExitFloor) {
      state.speed = tornadoExitFloor;
    }
    state.speed = clamp(state.speed, ringFloorMs, speedCap);
  }

  // Lateral movement: strictly proportional to forward momentum + road-driven loss of control!
  if (state.tornadoTimer > 0) {
    const swirl =
      Math.sin(state.elapsedTime * 7.3) * 6.8 + Math.cos(state.elapsedTime * 11.1) * 3.8;
    const steerAuthority = state.superTornado ? 0.6 : 0.35;
    const dampenedInput = rawSteer * steerAuthority * 9.5;
    state.vx += (dampenedInput + swirl - state.vx * 3.2) * simDt * 4.5;
    state.spinAngle += realDt * (state.superTornado ? 18.5 : 14.5);
    state.skidYawOffset = 0;
  } else {
    if (state.speed <= 0.18) {
      state.vx *= Math.max(0, 1 - simDt * 18);
      if (Math.abs(state.vx) < 0.01) state.vx = 0;
      state.skidYawOffset *= Math.max(0, 1 - realDt * 12);
    } else {
      const speedRatio = clamp(state.speed / 22, 0, 1.2);
      const gliderSteerBonus = state.gliderTimer > 0 && state.airborne ? 1.35 : 1.0;
      const ringSteerBonus = ringActive ? 1.15 : 1.0;
      const maxLateralSpeed =
        Math.min(state.speed * 0.78, 11.5 * Math.pow(speedRatio, 0.85)) *
        gliderSteerBonus *
        ringSteerBonus;
      const tuckSteerTight = rawPitch > 0 ? 0.88 : 1.0;

      // Rocket / Cryo / Titan stabilize slippery road skids (Super Cryo/Titan = 100% locked!)
      const stabilizer =
        state.superCryo || state.superTitan
          ? 0
          : state.titanTimer > 0
            ? 0.2
            : state.rocketTimer > 0 || state.cryoTimer > 0
              ? 0.3
              : 1.0;

      let gripFactor = 1.0;
      let targetSkidYaw = 0;
      if (state.controlState === 'low-friction') {
        gripFactor = 0.65;
      } else if (state.controlState === 'slip-slight') {
        gripFactor = 0.42;
        const wobble =
          Math.sin(state.simTime * 8.5 + state.z * 0.12) *
          3.4 *
          clamp(state.speed / 18, 0.2, 1.2) *
          stabilizer;
        state.vx += wobble * simDt;
        targetSkidYaw = Math.sin(state.simTime * 9.0) * 0.18 * stabilizer;
      } else if (state.controlState === 'slip-serious') {
        gripFactor = 0.16;
        const severeSkid =
          (Math.sin(state.simTime * 6.4) * 7.6 + Math.cos(state.simTime * 10.3) * 4.4) *
          clamp(state.speed / 15, 0.25, 1.35) *
          stabilizer;
        state.vx += severeSkid * simDt;
        targetSkidYaw = Math.sin(state.simTime * 7.5) * 0.5 * stabilizer;
      }

      const targetVx = rawSteer * maxLateralSpeed * tuckSteerTight;
      state.vx += (targetVx - state.vx) * Math.min(1, simDt * 11.0 * gripFactor);
      state.skidYawOffset += (targetSkidYaw - state.skidYawOffset) * Math.min(1, realDt * 9);
    }
    state.spinAngle *= Math.max(0, 1 - realDt * 10);
  }

  // Move forward & sideways (+ realistic centrifugal drift only while moving)
  if (
    !state.airborne &&
    state.tornadoTimer <= 0 &&
    state.speed > 0.5 &&
    Math.abs(roadPath.curvature) > 0.0001
  ) {
    const aCentrifugal = clamp(-roadPath.curvature * state.speed * state.speed * 0.45, -14, 14);
    state.vx += aCentrifugal * simDt;
  }

  const prevZ = state.z;
  state.z += state.speed * simDt;
  state.x += state.vx * simDt;

  // Re-evaluate qualifying bridge at the post-step (z, x) position
  activeBridge = findQualifyingBridge(
    track.bridges,
    state.z,
    state.x,
    state.y,
    prevY,
    state.vy,
    prevOnBridge,
  );

  // Handle organic off-road shoulder berms vs cliff edges on high bridges
  const hasEdgeGuard = !activeBridge;
  if (hasEdgeGuard) {
    let limitX = Math.max(2.6, (roadPath.halfWidth || ROAD_HALF_WIDTH) - 1.15);
    // Keep narrow road choke-points from bouncing riders off bridge ramps or elevated decks
    for (const b of track.bridges) {
      if (state.z >= b.startZ - 24 && state.z <= b.endZ + 4) {
        limitX = Math.max(limitX, Math.abs(b.centerX) + b.halfWidth);
      }
    }
    if (Math.abs(state.x) > limitX) {
      state.x = clamp(state.x, -limitX, limitX);
      state.vx *= -0.22;
      // Scraping outer dirt/rock berm slightly scrubs speed
      if (state.speed > 4) {
        state.speed *= Math.max(0.88, 1 - simDt * 1.4);
      }
    }
  } else if (activeBridge) {
    // Check if rider steered off the narrow high platform edge
    if (Math.abs(state.x - activeBridge.centerX) > activeBridge.halfWidth + 0.55) {
      state.airborne = true;
      state.vy = Math.min(state.vy, -1.5);
    }
  }

  // Jump-ramp ride-up & takeoff-lip launch (processed before vertical gravity/landing)
  let rampGroundY = 0;
  for (const entity of track.entities) {
    if (entity.kind !== 'jump-ramp' || entity.consumed) continue;
    const halfLen = (entity.length ?? 10) * 0.5;
    if (Math.abs(entity.z - state.z) > halfLen + 3) continue;
    const entityY = entity.yOffset ?? 0;
    const halfWidth = (entity.width ?? 3.0) * 0.5;
    const entityX = getEntityLiveX(entity, state.simTime, state.cryoTimer > 0, state.superCryo);
    const dx = Math.abs(state.x - entityX);
    if (dx > halfWidth + 0.55 || state.y > entityY + 1.85 || state.vy > 0.6) continue;

    const rampStart = entity.z - halfLen;
    const rampEnd = entity.z + halfLen;
    if (state.z >= rampStart && state.z <= rampEnd + 1.0) {
      const tRamp = clamp((state.z - rampStart) / Math.max(1, rampEnd - rampStart), 0, 1);
      const rampSurfaceY = entityY + tRamp * (entity.highKick ? 1.45 : 1.1);
      rampGroundY = Math.max(rampGroundY, rampSurfaceY);
      if (tRamp >= 0.65 || (prevZ <= rampEnd && state.z >= entity.z + halfLen * 0.3)) {
        entity.consumed = true;
        state.y = Math.max(state.y, rampSurfaceY);
        state.vy = entity.highKick
          ? Math.max(15.2, state.speed * 0.56)
          : Math.max(10.8, state.speed * 0.45);
        state.airborne = true;
        state.score += entity.highKick ? 90 : 60;
        emitEffect(state, 'jump-ramp', entity.highKick ? 'SKY JUMP!' : 'JUMP!');
      }
    }
  }

  // Vertical elevation & gravity (with Hang-Glider low-gravity glide & Super thermal auto-lift)
  const solidBridgeY =
    activeBridge !== null && (state.vy <= 0 || prevY >= activeBridge.elevation - 0.15 || !state.airborne)
      ? activeBridge.elevation
      : 0;
  const groundY = Math.max(rampGroundY, solidBridgeY);
  if (state.superGlider && state.gliderTimer > 2.5) {
    state.airborne = true;
    const targetAlt = groundY + 3.2;
    if (state.y < targetAlt) {
      state.vy = Math.max(state.vy, (targetAlt - state.y) * 5.2);
    } else {
      state.vy *= Math.max(0, 1 - simDt * 6);
    }
  }

  if (state.airborne || state.y > groundY + 0.02) {
    state.airborne = true;
    const gravMult = state.superGlider ? 0.16 : state.gliderTimer > 0 ? 0.38 : 2.15;
    state.vy -= GRAVITY_MS2 * gravMult * simDt;
    if (state.gliderTimer > 0 && state.vy < -2.4) {
      state.vy = -2.4;
    }
    state.y += state.vy * simDt;
    state.airTimeAccum += simDt;

    if (state.y <= groundY) {
      state.y = groundY;
      state.vy = 0;
      state.airborne = false;
      if (state.airTimeAccum >= 0.45) {
        // Air-time fever landing bonus!
        state.speed = Math.min(speedCap, state.speed + 1.5);
        const airScore = Math.round(
          state.airTimeAccum * 120 * (state.gliderTimer > 0 ? 1.5 : 1.0),
        );
        state.score += airScore;
        emitEffect(state, 'land', 'AIR BONUS!', {
          text: `AIR TIME! +${airScore}`,
          tone: 'cyan',
          duration: 1.0,
        });
      } else {
        emitEffect(state, 'land');
      }
      state.airTimeAccum = 0;
    }
  } else {
    state.y = groundY;
  }

  state.onHighBridge =
    activeBridge !== null && !state.airborne && Math.abs(state.y - activeBridge.elevation) <= 0.25;

  // Score accumulates from distance & momentum
  if (state.z > prevZ) {
    state.score += Math.round((state.z - prevZ) * (1 + state.speed * 0.05));
  }

  // Stream endless chunks ahead when needed
  if (track.mode === 'endless') {
    ensureEndlessAhead(track, state.z);
  }

  // Dynamic Yellow Magic Entry Ring spawning (Tier 1 at >= 100 km/h; Level Mode requires >= 40% distance)
  const levelMinRingZ =
    track.mode === 'level' && track.totalDistanceM !== null
      ? track.totalDistanceM * LEVEL_SPEED_RING_MIN_PROGRESS
      : 0;
  if (
    state.phase === 'running' &&
    state.titanTimer <= 0 &&
    state.speedRingTier === 0 &&
    !state.goldenChallengeCompleted &&
    state.z >= levelMinRingZ &&
    msToKmh(state.speed) >= SPEED_RING_THRESHOLDS_KMH[1]
  ) {
    const hasEntryRingAhead = track.entities.some(
      (e) => !e.consumed && e.kind === 'speed-ring' && !e.isActionRing && e.z > state.z - 5,
    );
    if (!hasEntryRingAhead) {
      state.speedRingSpawnCheckTimer -= simDt;
      if (state.speedRingSpawnCheckTimer <= 0) {
        state.speedRingSpawnCheckTimer = 1.2;
        const h =
          Math.abs(
            Math.sin(
              track.seed * 0.001 +
                state.z * 0.17 +
                13.7 +
                state.speedRingSpawnMisses * 5.3,
            ),
          ) % 1;
        if (h < 0.65 || state.speedRingSpawnMisses >= 2) {
          state.speedRingSpawnMisses = 0;
          const spawnDist = clamp(state.speed * 1.9, 65, 135);
          const spawnZ = state.z + spawnDist;
          if (
            track.mode !== 'level' ||
            track.totalDistanceM === null ||
            spawnZ < track.totalDistanceM - 180
          ) {
            const rpRing = sampleRoadPathAt(track, spawnZ);
            const limitX = Math.max(2.6, (rpRing.halfWidth || ROAD_HALF_WIDTH) - 1.15);
            const ringOffset =
              Math.sin(track.seed * 0.01 + spawnZ * 0.07 + 3.1) * (limitX * 0.52);
            track.entities.push({
              id: `speed-ring-1-${state.nextEventId}`,
              kind: 'speed-ring',
              isActionRing: false,
              z: spawnZ,
              x: clamp(ringOffset, -limitX * 0.52, limitX * 0.52),
              width: 3.4,
              ringTier: 1,
            });
            state.nextEventId += 1;
            state.speedRingSpawnCheckTimer = SPEED_RING_COOLDOWN_SEC;
          }
        } else {
          state.speedRingSpawnMisses += 1;
        }
      }
    }
  }

  // Dynamic 25s Golden Action Ring spawning (carries the Golden Action Token inside the ring!)
  if (
    state.phase === 'running' &&
    state.speedRingTier > 0 &&
    state.speedRingTimer > 0 &&
    !state.speedRingTokenSpawned &&
    !state.goldenChallengeCompleted
  ) {
    const currentTier = state.speedRingTier as SpeedRingTier;
    const readyByTime = state.speedRingElapsed >= state.speedRingTokenSpawnAt;
    const nearFinishEmergency =
      track.mode === 'level' &&
      track.totalDistanceM !== null &&
      state.z >= track.totalDistanceM - Math.max(150, state.speed * 2.2) &&
      state.speedRingElapsed >= 2.0;
    if (readyByTime || nearFinishEmergency) {
      state.speedRingTokenSpawned = true;
      const ahead = clamp(state.speed * 1.35, 55, 115);
      const rawSpawnZ = state.z + ahead;
      const spawnZ =
        track.mode === 'level' && track.totalDistanceM !== null
          ? Math.min(rawSpawnZ, track.totalDistanceM - 65)
          : rawSpawnZ;
      if (spawnZ > state.z + 15) {
        const sceneAtSpawn = sampleTrackAt(track, spawnZ).sceneId;
        const specialTokenId = makeSpecialTokenId(sceneAtSpawn, currentTier);
        track.entities.push({
          id: `golden-action-ring-${currentTier}-${state.nextEventId}`,
          kind: 'speed-ring',
          isActionRing: true,
          z: spawnZ,
          x: clamp(state.x * 0.4, -2.0, 2.0),
          width: 3.6,
          ringTier: currentTier,
          specialTier: currentTier,
          specialTokenId,
          specialSceneId: sceneAtSpawn,
        });
        state.nextEventId += 1;
      }
    }
  }

  let crashed = false;
  // Check collisions with entities in proximity
  const cryoActive = state.cryoTimer > 0;
  const superCryo = state.superCryo;
  const titanExtraReach = state.superTitan ? 2.2 : state.titanTimer > 0 ? 1.15 : 0;
  for (const entity of track.entities) {
    if (entity.consumed) continue;

    // Advance oncoming rolling stones before the narrow collision Z window check
    const prevEntityZ = entity.z;
    if (entity.kind === 'rolling-stone' && !entity.flung) {
      const dzBefore = entity.z - state.z;
      if (!entity.rollActive && dzBefore <= 140 && dzBefore > -5) {
        entity.rollActive = true;
      }
      if (entity.rollActive && dzBefore > -16) {
        const rollScale = superCryo ? 0 : cryoActive ? 0.35 : 1.0;
        const rSpeed = (entity.rollSpeed ?? 12) * rollScale;
        entity.z -= rSpeed * simDt;
        const radius = Math.max(0.6, (entity.width ?? 2.2) * 0.5);
        entity.rollAngle = (entity.rollAngle ?? 0) + (rSpeed / radius) * simDt;
      }
    }

    const dz = entity.z - state.z;
    const sweptCrossed = prevZ <= entity.z + 2.2 && state.z >= entity.z - 2.2;
    if ((dz < -6 || dz > 14) && !sweptCrossed) continue;

    // Entity vertical offset check
    const entityY = entity.yOffset ?? 0;
    const halfWidth = (entity.width ?? 1.5) * 0.5;
    const entityX = getEntityLiveX(entity, state.simTime, cryoActive, superCryo);
    const dx = Math.abs(state.x - entityX);

    if (entity.kind === 'biome-portal') {
      if (state.z >= entity.z - 2.0 && dz > -8) {
        entity.consumed = true;
        const targetScene = entity.portalSceneId ? SCENE_BY_ID[entity.portalSceneId] : null;
        emitEffect(state, 'biome-portal', targetScene?.name ?? 'NEW BIOME', {
          text: targetScene ? `✦ ENTERING ${targetScene.name.toUpperCase()}!` : '✦ NEW BIOME!',
          tone: 'cyan',
          duration: 1.9,
        });
      }
      continue;
    }

    if (entity.kind === 'dash-pad') {
      const halfLen = (entity.length ?? 14) * 0.5;
      if (
        !state.airborne &&
        Math.abs(dz) <= halfLen &&
        dx <= halfWidth + 0.45 &&
        Math.abs(state.y - entityY) <= 1.15
      ) {
        entity.consumed = true;
        const dashBoost =
          state.titanTimer > 0 && state.speed > TITAN_SPEED_FLOOR_MS ? 8.0 * TITAN_SPEED_MULT : 8.0;
        state.speed = Math.min(speedCap, state.speed + dashBoost);
        state.score += 75;
        if (state.phase === 'stalling') {
          state.phase = 'running';
          state.stallTimer = STALL_GRACE_SEC;
        }
        emitEffect(state, 'dash-pad', 'DASH!', {
          text: 'SPEED STRIP! +29 KM/H',
          tone: 'cyan',
          duration: 0.9,
        });
      }
      continue;
    }

    if (entity.kind === 'jump-ramp') continue;

    if (entity.kind === 'friction-patch') continue;

    // Guaranteed full-width Checkpoint Gate — always triggers a power-up slot spin!
    if (entity.kind === 'checkpoint') {
      if (state.z >= entity.z - 1.8 && dz > -8) {
        entity.consumed = true;
        const kind = entity.checkpointGuaranteedKind ?? 'single';
        state.pendingMysteryBox = {
          entityId: entity.id,
          kind,
        };
        state.score += 300;
        const kmLabel = entity.checkpointKm ? `${entity.checkpointKm} KM` : 'CHECKPOINT';
        emitEffect(state, 'checkpoint', kmLabel, {
          text: `★ ${kmLabel} CHECKPOINT! ${kind === 'triple' ? '(???)' : '(?)'} ★`,
          tone: 'emerald',
          duration: 1.8,
        });
        break;
      }
      continue;
    }

    // Yellow Magic Entry Ring OR 25s Golden Action Ring (carrying golden action token inside!)
    if (entity.kind === 'speed-ring') {
      const sweptRingZ =
        Math.abs(dz) <= 2.2 || (prevZ <= entity.z + 2.2 && state.z >= entity.z - 2.2);
      if (entity.isActionRing) {
        if (sweptRingZ && dx <= halfWidth + 0.85 && state.y <= 5.0) {
          entity.consumed = true;
          const tier = (entity.specialTier ?? entity.ringTier ?? 1) as SpeedRingTier;
          const specialSceneId = entity.specialSceneId ?? state.sceneId;
          const tokenId = entity.specialTokenId ?? makeSpecialTokenId(specialSceneId, tier);
          const actionDef = getSpecialActionDefinition(specialSceneId, tier);
          const alreadyDone = state.completedSpecialTokenIds.includes(tokenId);
          if (!alreadyDone) {
            state.completedSpecialTokenIds.push(tokenId);
          }
          if (!state.runCollectedSpecialTokenIds.includes(tokenId)) {
            state.runCollectedSpecialTokenIds.push(tokenId);
          }
          if (!state.runCollectedSpecialTiers.includes(tier)) {
            state.runCollectedSpecialTiers.push(tier);
          }
          state.runSpecialStars += 1;
          state.runSpecialTierCounts[tier] += 1;
          state.runHighestSpeedRingTier = Math.max(
            state.runHighestSpeedRingTier,
            tier,
          ) as 0 | SpeedRingTier;
          state.phase = 'stunt-slowmo';
          state.stuntTimer = SPECIAL_ACTION_SLOWMO_REAL_SEC;
          state.stuntDuration = SPECIAL_ACTION_SLOWMO_REAL_SEC;
          state.activeStuntMove = actionDef.stuntMove;
          state.activeSpecialActionLabel = actionDef.label;
          state.activeSpecialActionTier = tier;
          state.score += (alreadyDone ? 750 : 1200) * tier;

          const maxTier = getMaxGoldenRingTier(track.mode, state.difficultyId);
          if (tier < maxTier) {
            const nextTier = (tier + 1) as SpeedRingTier;
            const nextFloorMs = SPEED_RING_FLOOR_MS[nextTier];
            state.speedRingTier = nextTier;
            state.speedRingTimer = SPEED_RING_DURATION_SEC;
            state.speedRingElapsed = 0;
            state.speedRingTokenSpawned = false;
            state.speedRingSpawnCheckTimer = 1.2;
            state.speedRingSpawnMisses = 0;
            state.speedRingTokenSpawnAt = computeGoldenActionSpawnAt(
              track,
              state.z,
              Math.max(state.speed, nextFloorMs),
              nextFloorMs,
            );
            state.speed = Math.max(state.speed, nextFloorMs);
            state.runHighestSpeedRingTier = Math.max(
              state.runHighestSpeedRingTier,
              nextTier,
            ) as 0 | SpeedRingTier;
            emitEffect(state, 'special-token', SPECIAL_ACTION_TIER_CALLOUTS[tier], {
              text: `${SPECIAL_ACTION_TIER_CALLOUTS[tier]} ★ UPGRADED TO ${nextTier * 100}+ KM/H!`,
              tone: 'gold',
              duration: 2.2,
            });
          } else {
            state.speedRingTier = 0;
            state.speedRingTimer = 0;
            state.speedRingElapsed = 0;
            state.speedRingTokenSpawned = false;
            state.speedRingTokenSpawnAt = 0;
            state.speedRingSpawnCheckTimer = Math.max(
              state.speedRingSpawnCheckTimer,
              SPEED_RING_COOLDOWN_SEC,
            );
            if (track.mode === 'level') {
              state.goldenChallengeCompleted = true;
            }
            emitEffect(state, 'special-token', SPECIAL_ACTION_TIER_CALLOUTS[tier], {
              text: `${SPECIAL_ACTION_TIER_CALLOUTS[tier]} ★ +1 STAR!`,
              tone: 'gold',
              duration: 2.2,
            });
          }
          break;
        }
        continue;
      }

      if (
        state.titanTimer <= 0 &&
        !state.goldenChallengeCompleted &&
        sweptRingZ &&
        dx <= halfWidth + 0.65 &&
        state.y <= 4.5
      ) {
        entity.consumed = true;
        const maxTier = getMaxGoldenRingTier(track.mode, state.difficultyId);
        const tier = Math.min(entity.ringTier ?? 1, maxTier) as SpeedRingTier;
        const floorMs = SPEED_RING_FLOOR_MS[tier];
        state.speedRingTier = tier;
        state.speedRingTimer = SPEED_RING_DURATION_SEC; // Reset to 30s, never stack
        state.speedRingElapsed = 0;
        state.speedRingTokenSpawned = false;
        state.speedRingSpawnCheckTimer = 1.2;
        state.speedRingSpawnMisses = 0;
        state.speedRingTokenSpawnAt = computeGoldenActionSpawnAt(
          track,
          state.z,
          state.speed,
          floorMs,
        );
        state.speed = Math.max(state.speed, floorMs);
        state.runHighestSpeedRingTier = Math.max(
          state.runHighestSpeedRingTier,
          tier,
        ) as 0 | SpeedRingTier;
        state.score += 300 * tier;
        emitEffect(state, 'speed-ring-enter', `${tier * 100}+ KM/H!`, {
          text: `⚡ SPEED LOCK ${tier * 100}+ KM/H! 30s — PUSH ⬆ TO DASH!`,
          tone: 'gold',
          duration: 2.0,
        });
      }
      continue;
    }

    // Special Action Token (grants +1 permanent star for the theme!)
    if (entity.kind === 'special-action-token') {
      const sweptTokenZ =
        Math.abs(dz) <= 2.2 || (prevZ <= entity.z + 2.2 && state.z >= entity.z - 2.2);
      if (sweptTokenZ && Math.abs(state.y - entityY) <= 2.8 && dx <= halfWidth + 1.1) {
        entity.consumed = true;
        const tier = (entity.specialTier ?? 1) as SpeedRingTier;
        const specialSceneId = entity.specialSceneId ?? state.sceneId;
        const tokenId = entity.specialTokenId ?? makeSpecialTokenId(specialSceneId, tier);
        const actionDef = getSpecialActionDefinition(specialSceneId, tier);
        const alreadyDone = state.completedSpecialTokenIds.includes(tokenId);
        if (!alreadyDone) {
          state.completedSpecialTokenIds.push(tokenId);
        }
        if (!state.runCollectedSpecialTokenIds.includes(tokenId)) {
          state.runCollectedSpecialTokenIds.push(tokenId);
        }
        if (!state.runCollectedSpecialTiers.includes(tier)) {
          state.runCollectedSpecialTiers.push(tier);
        }
        state.runSpecialStars += 1;
        state.runSpecialTierCounts[tier] += 1;
        state.phase = 'stunt-slowmo';
        state.stuntTimer = SPECIAL_ACTION_SLOWMO_REAL_SEC;
        state.stuntDuration = SPECIAL_ACTION_SLOWMO_REAL_SEC;
        state.activeStuntMove = actionDef.stuntMove;
        state.activeSpecialActionLabel = actionDef.label;
        state.activeSpecialActionTier = tier;
        state.score += (alreadyDone ? 750 : 1200) * tier;
        emitEffect(state, 'special-token', SPECIAL_ACTION_TIER_CALLOUTS[tier], {
          text: `${SPECIAL_ACTION_TIER_CALLOUTS[tier]} ★ +1 STAR!`,
          tone: 'gold',
          duration: 2.2,
        });
        break;
      }
      continue;
    }

    // Check forward overlap window
    const hitZ = Math.abs(dz) <= 1.35;
    const hitY = Math.abs(state.y - entityY) <= (entity.kind === 'stunt-token' ? 2.4 : 1.75);

    if (entity.kind === 'mystery-single' || entity.kind === 'mystery-triple') {
      if (hitZ && hitY && dx <= halfWidth + 0.85) {
        entity.consumed = true;
        state.pendingMysteryBox = {
          entityId: entity.id,
          kind: entity.kind === 'mystery-triple' ? 'triple' : 'single',
        };
        state.score += entity.kind === 'mystery-triple' ? 250 : 100;
        break;
      }
      continue;
    }

    if (entity.kind === 'stunt-token') {
      if (hitZ && hitY && dx <= halfWidth + 1.0) {
        entity.consumed = true;
        const alreadyDone = state.completedStuntIds.includes(entity.id);
        if (!alreadyDone) {
          state.completedStuntIds.push(entity.id);
        }
        if (!state.runCollectedStuntIds.includes(entity.id)) {
          state.runCollectedStuntIds.push(entity.id);
        }
        const stuntMove = entity.stuntMove ?? 'backflip';
        state.phase = 'stunt-slowmo';
        state.stuntTimer = STUNT_SLOWMO_REAL_SEC;
        state.stuntDuration = STUNT_SLOWMO_REAL_SEC;
        state.activeStuntMove = stuntMove;
        state.score += alreadyDone ? 200 : 500;
        emitEffect(state, 'stunt-start', STUNT_MOVE_LABELS[stuntMove], {
          text: alreadyDone ? `${STUNT_MOVE_LABELS[stuntMove]}` : `NEW STUNT! ${STUNT_MOVE_LABELS[stuntMove]}`,
          tone: 'emerald',
          duration: 1.8,
        });
        break;
      }
      continue;
    }

    if (entity.kind === 'light-obstacle') {
      if (hitZ && hitY && dx <= halfWidth + 0.45 + titanExtraReach) {
        entity.consumed = true;
        entity.flung = true;
        entity.flungVx = (entityX >= state.x ? 1 : -1) * (state.titanTimer > 0 ? 14 : 9);
        entity.flungVy = state.titanTimer > 0 ? 10 : 7;
        if (
          state.titanTimer > 0 ||
          state.tornadoTimer > 0 ||
          state.rocketTimer > 0 ||
          state.phase === 'stunt-slowmo'
        ) {
          state.score += state.superTitan ? 160 : 90;
          if (state.titanTimer > 0) {
            emitEffect(state, 'titan-smash', 'CRUSH!');
          } else {
            emitEffect(state, 'light-smash', 'SMASH!');
          }
        } else {
          state.speed = Math.max(ringFloorMs, state.speed * 0.7); // Light obstacles cost 30% speed (locked floor holds)
          emitEffect(state, 'light-smash', ringActive ? 'SPEED LOCKED!' : '-30% SPD');
        }
      } else if (!entity.nearMissed && dz < -1.1 && dx > halfWidth + 0.45 && dx <= halfWidth + 1.95 && hitY) {
        entity.nearMissed = true;
        state.nearMissCombo += 1;
        state.nearMissDecayTimer = 3.5;
        state.speed = Math.min(state.titanTimer > 0 ? speedCap : MAX_SPEED_MS, state.speed + 1.7);
        state.score += 50 * state.nearMissCombo;
        emitEffect(state, 'near-miss', 'NEAR MISS!', {
          text: `NEAR MISS ×${state.nearMissCombo}! +6 KM/H`,
          tone: 'gold',
          duration: 1.1,
        });
      }
      continue;
    }

    if (entity.kind === 'wall-hazard') {
      const wallH = entity.wallHeight ?? 2.2;
      const hitWallY = state.y - entityY <= wallH - 0.05 && state.y - entityY >= -1.0;
      if (hitZ && hitWallY && dx <= halfWidth + 0.42 + titanExtraReach) {
        crashed = resolveHeavyImpact(state, entity, 'wall');
        if (crashed) break;
      } else if (!entity.nearMissed && dz < -1.1 && dx > halfWidth + 0.42 && dx <= halfWidth + 2.05 && hitWallY) {
        entity.nearMissed = true;
        state.nearMissCombo += 1;
        state.nearMissDecayTimer = 3.5;
        state.speed = Math.min(speedCap, state.speed + 1.7);
        state.score += 90 * state.nearMissCombo;
        emitEffect(state, 'near-miss', 'WALL DODGE!', {
          text: `WALL DODGE ×${state.nearMissCombo}! +6 KM/H`,
          tone: 'gold',
          duration: 1.1,
        });
      }
      continue;
    }

    if (entity.kind === 'rolling-stone') {
      const liveDz = entity.z - state.z;
      const hitStoneZ = Math.abs(liveDz) <= 1.55 || (prevEntityZ - prevZ >= -1.4 && liveDz <= 1.4);
      const hitStoneY = state.y - entityY <= 2.05 && state.y - entityY >= -1.0;
      if (hitStoneZ && hitStoneY && dx <= halfWidth + 0.38 + titanExtraReach) {
        crashed = resolveHeavyImpact(state, entity, 'rolling-stone');
        if (crashed) break;
      } else if (
        !entity.nearMissed &&
        liveDz < -1.2 &&
        liveDz > -8 &&
        dx > halfWidth + 0.38 &&
        dx <= halfWidth + 2.15 &&
        hitStoneY
      ) {
        entity.nearMissed = true;
        state.nearMissCombo += 1;
        state.nearMissDecayTimer = 3.5;
        state.speed = Math.min(speedCap, state.speed + 1.7);
        state.score += 95 * state.nearMissCombo;
        emitEffect(state, 'near-miss', 'BOULDER DODGE!', {
          text: `BOULDER DODGE ×${state.nearMissCombo}! +6 KM/H`,
          tone: 'gold',
          duration: 1.1,
        });
      }
      continue;
    }

    if (entity.kind === 'heavy-obstacle' || entity.kind === 'enemy') {
      if (hitZ && hitY && dx <= halfWidth + 0.42 + titanExtraReach) {
        crashed = resolveHeavyImpact(
          state,
          entity,
          entity.kind === 'enemy' ? 'enemy' : 'heavy-obstacle',
        );
        if (crashed) break;
      } else if (!entity.nearMissed && dz < -1.1 && dx > halfWidth + 0.42 && dx <= halfWidth + 2.05 && hitY) {
        entity.nearMissed = true;
        state.nearMissCombo += 1;
        state.nearMissDecayTimer = 3.5;
        state.speed = Math.min(state.titanTimer > 0 ? speedCap : MAX_SPEED_MS, state.speed + 1.7);
        state.score += 75 * state.nearMissCombo;
        emitEffect(state, 'near-miss', 'NEAR MISS!', {
          text: `NEAR MISS ×${state.nearMissCombo}! +6 KM/H`,
          tone: 'gold',
          duration: 1.1,
        });
      }
    }
  }

  if (crashed) {
    return state;
  }

  // Level Mode 5 km Finish-Line Ski-Jump transition
  if (
    track.mode === 'level' &&
    track.totalDistanceM !== null &&
    state.z >= track.totalDistanceM &&
    state.phase !== 'stunt-slowmo'
  ) {
    state.phase = 'ski-jump';
    state.skiJumpStartZ = track.totalDistanceM;
    state.airborne = true;
    state.speed = Math.max(state.speed, 16);
    state.vy = Math.max(12, state.speed * 0.56);
    emitEffect(state, 'ski-jump-launch', '5KM FINISH!', {
      text: 'MEGA SKI-JUMP LAUNCH!',
      tone: 'emerald',
      duration: 2.0,
    });
    return state;
  }

  // Zero-speed stall detection & 2.5s Stall Save countdown
  if (state.phase === 'running' || state.phase === 'stalling') {
    const canSave =
      !state.airborne &&
      state.rocketTimer <= 0 &&
      state.tornadoTimer <= 0 &&
      state.gliderTimer <= 0 &&
      state.titanTimer <= 0;
    if (canSave && state.speed <= 0.15) {
      if (state.phase !== 'stalling') {
        state.phase = 'stalling';
        state.stallTimer = STALL_GRACE_SEC;
      } else {
        state.stallTimer -= realDt;
        if (state.stallTimer <= 0) {
          state.stallTimer = 0;
          state.phase = 'stalled';
          state.crashReason = 'stall';
        }
      }
    } else if (state.phase === 'stalling' && state.speed > 0.5) {
      state.phase = 'running';
      state.stallTimer = STALL_GRACE_SEC;
    }
  }

  return state;
}
