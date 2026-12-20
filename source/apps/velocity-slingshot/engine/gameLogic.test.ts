import { describe, expect, it } from 'vitest';
import {
  ALL_POWER_UP_IDS,
  getStuntMovePool,
  STALL_GRACE_SEC,
  SUPER_SHIELD_HITS,
  SUPER_TORNADO_MIN_EXIT_SPEED_MS,
  TORNADO_MIN_EXIT_SPEED_MS,
} from '../registries';
import {
  activatePowerUp,
  awardRolledPowerUp,
  beginSlingshotRelease,
  createRunState,
  getEntityLiveX,
  launchFromSlingshot,
  stepPhysics,
} from './physics';
import {
  addPowerUpToSlots,
  compute360JoystickVector,
  consumePowerUpSlot,
  createInitialProgress,
  evaluateDualUnlock,
  getUnlockedEndlessSceneIds,
  isCourseUnlocked,
  pickWeightedEndlessScene,
  spinMysteryBox,
} from './powerUpsAndProgression';
import {
  createEndlessTrack,
  ensureEndlessAhead,
  generateLevelTrack,
  sampleBiomeBlendAt,
  sampleRoadPathAt,
  sampleTrackAt,
} from './trackGenerator';
import type { CourseTrack, PowerUpSlot } from '../types';

function createFlatTestTrack(): CourseTrack {
  return {
    mode: 'endless',
    difficultyId: 'easy',
    totalDistanceM: null,
    seed: 1,
    chunks: [
      {
        index: 0,
        sceneId: 'pine-valley',
        startZ: 0,
        endZ: 1500,
        wave: {
          startZ: 0,
          endZ: 1500,
          sceneId: 'pine-valley',
          amp1: 0,
          freq1: 0.01,
          phase1: 0,
          amp2: 0,
          freq2: 0.02,
          phase2: 0,
          minSlopeDeg: -10,
          maxSlopeDeg: 10,
        },
        entities: [],
        bridges: [],
      },
    ],
    entities: [],
    bridges: [],
    stuntTokens: [],
    unlockedEndlessScenes: ['pine-valley'],
  };
}

function createConstantSlopeTrack(slopeDeg: number): CourseTrack {
  const track = createFlatTestTrack();
  track.chunks[0].wave.amp1 = 10;
  track.chunks[0].wave.phase1 = slopeDeg < 0 ? -Math.PI / 2 : Math.PI / 2;
  track.chunks[0].wave.amp2 = 0;
  track.chunks[0].wave.freq1 = 0.0001;
  track.chunks[0].wave.minSlopeDeg = Math.min(-5, slopeDeg);
  track.chunks[0].wave.maxSlopeDeg = Math.max(5, slopeDeg);
  return track;
}

describe('Velocity Slingshot — Physics & Momentum', () => {
  it('slows down to 0 on flat ground via friction even when holding Up (Aero-Tuck)', () => {
    const track = createFlatTestTrack();
    const state = createRunState('endless', 'pine-valley', 'easy', []);
    launchFromSlingshot(state, 0.5, 0);
    const startSpeed = state.speed;

    // Simulate 40 seconds on flat ground with full Aero-Tuck (pitchY = 1)
    for (let i = 0; i < 1600; i += 1) {
      stepPhysics(state, { steerX: 0, pitchY: 1 }, track, 0.025);
    }

    expect(startSpeed).toBeGreaterThan(10);
    expect(state.speed).toBeLessThan(startSpeed);
    expect(state.speed).toBe(0);
  });

  it('accelerates on downhill slope and decelerates on uphill slope', () => {
    const downhillTrack = createConstantSlopeTrack(-18);
    const uphillTrack = createConstantSlopeTrack(12);

    const downState = createRunState('endless', 'pine-valley', 'easy', []);
    downState.phase = 'running';
    downState.z = 120;
    downState.speed = 14;

    const upState = createRunState('endless', 'pine-valley', 'easy', []);
    upState.phase = 'running';
    upState.z = 120;
    upState.speed = 14;

    for (let i = 0; i < 60; i += 1) {
      stepPhysics(downState, { steerX: 0, pitchY: 0 }, downhillTrack, 0.03);
      stepPhysics(upState, { steerX: 0, pitchY: 0 }, uphillTrack, 0.03);
    }

    expect(downState.speed).toBeGreaterThan(18);
    expect(upState.speed).toBeLessThan(10);
  });

  it('gives steeper maps like magma-core larger slope extremes than pine-valley', () => {
    const pine = generateLevelTrack('pine-valley', 'difficult');
    const magma = generateLevelTrack('magma-core', 'difficult');

    let pineMin = 0;
    let magmaMin = 0;
    for (let z = 120; z < 4800; z += 40) {
      pineMin = Math.min(pineMin, sampleTrackAt(pine, z).slopeDeg);
      magmaMin = Math.min(magmaMin, sampleTrackAt(magma, z).slopeDeg);
    }
    expect(magmaMin).toBeLessThan(pineMin - 10);
  });

  it('accelerates through a realistic spring catapult stroke when releasing the slingshot', () => {
    const track = createFlatTestTrack();
    const state = createRunState('endless', 'pine-valley', 'easy', []);

    beginSlingshotRelease(state, 0.85, 0.25);
    expect(state.phase).toBe('launching');
    expect(state.z).toBeLessThan(-1);
    expect(state.speed).toBe(0);

    // Step forward until the pouch crosses z=0 and releases the rider
    for (let i = 0; i < 40; i += 1) {
      stepPhysics(state, { steerX: 0, pitchY: 0 }, track, 0.02);
      if (state.phase === 'running') break;
    }

    expect(state.phase).toBe('running');
    expect(state.z).toBeGreaterThanOrEqual(0);
    expect(state.speed).toBeGreaterThan(20);
    expect(state.launchReleaseTime).toBeGreaterThanOrEqual(0);
  });

  it('generates winding off-road curves with varying widths, surface styles & centrifugal drift', () => {
    const track = generateLevelTrack('pine-valley', 'medium');
    const seenStyles = new Set<string>();
    const widths = new Set<number>();
    let maxCenterX = 0;

    for (let z = 100; z < 4500; z += 45) {
      const rp = sampleRoadPathAt(track, z);
      seenStyles.add(rp.surfaceStyle);
      widths.add(Math.round(rp.halfWidth * 10));
      maxCenterX = Math.max(maxCenterX, Math.abs(rp.centerX));
    }

    expect(maxCenterX).toBeGreaterThan(6);
    expect(seenStyles.size).toBeGreaterThanOrEqual(3);
    expect(widths.size).toBeGreaterThanOrEqual(3);

    // Find a high-curvature spot and verify centrifugal force pushes lateral velocity
    let curveZ = 200;
    for (let z = 150; z < 2000; z += 15) {
      if (Math.abs(sampleRoadPathAt(track, z).curvature) > 0.002) {
        curveZ = z;
        break;
      }
    }
    const state = createRunState('level', 'pine-valley', 'medium', []);
    state.phase = 'running';
    state.z = curveZ;
    state.speed = 24;
    state.vx = 0;
    stepPhysics(state, { steerX: 0, pitchY: 0 }, track, 0.03);
    expect(Math.abs(state.vx)).toBeGreaterThan(0.01);
  });
});

describe('Velocity Slingshot — 360° Joystick Math', () => {
  it('computes normalized 360° vectors across quadrants and clamps magnitude', () => {
    const right = compute360JoystickVector(50, 0, 50);
    expect(right.steerX).toBeCloseTo(1, 3);
    expect(right.pitchY).toBeCloseTo(0, 3);
    expect(right.magnitude).toBeCloseTo(1, 3);

    const up = compute360JoystickVector(0, -50, 50);
    expect(up.steerX).toBeCloseTo(0, 3);
    expect(up.pitchY).toBeCloseTo(1, 3);

    const diag = compute360JoystickVector(-100, 100, 50);
    expect(diag.magnitude).toBeCloseTo(1, 3);
    expect(diag.steerX).toBeCloseTo(-Math.SQRT1_2, 3);
    expect(diag.pitchY).toBeCloseTo(-Math.SQRT1_2, 3);

    const tiny = compute360JoystickVector(1, 1, 50);
    expect(tiny.magnitude).toBe(0);
    expect(tiny.steerX).toBe(0);
    expect(tiny.pitchY).toBe(0);
  });
});

describe('Velocity Slingshot — Power-Ups, Tornado & 3×5 Slot Tray', () => {
  it('stacks up to 5 per slot across max 3 slots and rejects overflow', () => {
    let slots: PowerUpSlot[] = [];
    for (let i = 0; i < 5; i += 1) {
      const res = addPowerUpToSlots(slots, 'rocket');
      expect(res.accepted).toBe(true);
      slots = res.slots;
    }
    expect(slots).toEqual([{ type: 'rocket', count: 5 }]);

    // 6th rocket should be rejected (stack-maxed)
    const sixth = addPowerUpToSlots(slots, 'rocket');
    expect(sixth.accepted).toBe(false);
    expect(sixth.rejectedReason).toBe('stack-maxed');

    slots = addPowerUpToSlots(slots, 'shield').slots;
    slots = addPowerUpToSlots(slots, 'tornado').slots;
    expect(slots).toHaveLength(3);

    // 4th distinct type rejected (slots-full)
    const fourthType = addPowerUpToSlots(slots, 'cryo');
    expect(fourthType.accepted).toBe(false);
    expect(fourthType.rejectedReason).toBe('slots-full');

    // Consuming decrements and removes empty slot
    const afterUse = consumePowerUpSlot(slots, 1);
    expect(afterUse.usedType).toBe('shield');
    expect(afterUse.slots).toHaveLength(2);
  });

  it('spins (?) for 1 reward and (???) for 3 rewards including duplicates', () => {
    expect(ALL_POWER_UP_IDS).toEqual([
      'rocket',
      'shield',
      'shockwave',
      'tornado',
      'cryo',
      'glider',
      'titan',
    ]);
    expect(ALL_POWER_UP_IDS).not.toContain('magnet');

    // Index 3 of 7 -> tornado (3/7 = 0.428..0.571)
    const single = spinMysteryBox('single', () => 0.48);
    expect(single).toHaveLength(1);
    expect(single[0]).toBe('tornado');

    const tripleDup = spinMysteryBox('triple', () => 0.05);
    expect(tripleDup).toEqual(['rocket', 'rocket', 'rocket']);
  });

  it('starts every run with at least 2 rocket charges in slot 1', () => {
    const levelState = createRunState('level', 'pine-valley', 'easy', []);
    expect(levelState.slots).toEqual([{ type: 'rocket', count: 2 }]);
    const endlessState = createRunState('endless', 'pine-valley', 'medium', []);
    expect(endlessState.slots).toEqual([{ type: 'rocket', count: 2 }]);
  });

  it('prevents lateral crab-sliding at 0 speed and scales turning with forward speed', () => {
    const track = createFlatTestTrack();
    const stopped = createRunState('endless', 'pine-valley', 'easy', []);
    stopped.phase = 'running';
    stopped.speed = 0;
    stopped.x = 0;
    stopped.vx = 0;

    // Hold full right steer with zero momentum — must NOT move sideways!
    for (let i = 0; i < 20; i += 1) {
      stopped.speed = 0;
      stepPhysics(stopped, { steerX: 1, pitchY: 0 }, track, 0.02);
    }
    expect(stopped.vx).toBe(0);
    expect(stopped.x).toBe(0);

    // Compare lateral speed at low speed (4 m/s) vs high speed (22 m/s)
    const slow = createRunState('endless', 'pine-valley', 'easy', []);
    slow.phase = 'running';
    slow.speed = 4;
    const fast = createRunState('endless', 'pine-valley', 'easy', []);
    fast.phase = 'running';
    fast.speed = 22;

    for (let i = 0; i < 15; i += 1) {
      stepPhysics(slow, { steerX: 1, pitchY: 0 }, track, 0.02);
      stepPhysics(fast, { steerX: 1, pitchY: 0 }, track, 0.02);
    }
    expect(Math.abs(fast.vx)).toBeGreaterThan(Math.abs(slow.vx) * 2);
  });

  it('accelerates faster when pushing joystick forward on a downhill slope', () => {
    const gentleDownhill = createConstantSlopeTrack(-8);
    const neutral = createRunState('endless', 'pine-valley', 'easy', []);
    neutral.phase = 'running';
    neutral.z = 120;
    neutral.speed = 20;

    const dive = createRunState('endless', 'pine-valley', 'easy', []);
    dive.phase = 'running';
    dive.z = 120;
    dive.speed = 20;

    for (let i = 0; i < 40; i += 1) {
      stepPhysics(neutral, { steerX: 0, pitchY: 0 }, gentleDownhill, 0.025);
      stepPhysics(dive, { steerX: 0, pitchY: 1 }, gentleDownhill, 0.025);
    }

    expect(dive.speed).toBeGreaterThan(neutral.speed + 2.5);
  });

  it('tapers (?) power-ups from abundant early to scarce late, with guaranteed checkpoints', () => {
    const track = generateLevelTrack('pine-valley', 'medium');
    const mysteryBoxes = track.entities.filter(
      (e) => e.kind === 'mystery-single' || e.kind === 'mystery-triple',
    );
    const earlyCount = mysteryBoxes.filter((e) => e.z > 60 && e.z <= 1600).length;
    const lateCount = mysteryBoxes.filter((e) => e.z >= 3400 && e.z <= 4900).length;
    expect(earlyCount).toBeGreaterThan(lateCount);

    const checkpoints = track.entities.filter((e) => e.kind === 'checkpoint');
    expect(checkpoints.map((c) => c.z)).toEqual([1000, 2000, 3000, 4000]);

    // Verify crossing a checkpoint guarantees a mystery slot spin!
    const state = createRunState('level', 'pine-valley', 'medium', []);
    state.phase = 'running';
    state.z = 999;
    state.speed = 18;
    stepPhysics(state, { steerX: 0, pitchY: 0 }, track, 0.03);
    expect(state.pendingMysteryBox).not.toBeNull();
    expect(state.pendingMysteryBox?.kind).toBe('single');
  });

  it('creates dramatic wide clearings and narrow choke-points inside road bounds', () => {
    const track = generateLevelTrack('scorched-canyon', 'difficult');
    let minHw = Infinity;
    let maxHw = 0;
    for (let z = 100; z < 4800; z += 25) {
      const hw = sampleRoadPathAt(track, z).halfWidth;
      minHw = Math.min(minHw, hw);
      maxHw = Math.max(maxHw, hw);
    }
    expect(maxHw).toBeGreaterThan(6.6);
    expect(minHw).toBeLessThan(3.1);
  });

  it('applies low-friction glide, slight slip & serious skid loss of control across road types', () => {
    const makeSurfaceTrack = (surface: 'ice' | 'loose-gravel' | 'oil-slick') => {
      const t = createFlatTestTrack();
      t.entities.push({
        id: 'surf-test',
        kind: 'friction-patch',
        z: 100,
        x: 0,
        length: 200,
        width: 10,
        surface,
      });
      return t;
    };

    // Low-friction ice keeps significantly more speed than normal dirt
    const normalTrack = createFlatTestTrack();
    const iceTrack = makeSurfaceTrack('ice');
    const sNormal = createRunState('endless', 'pine-valley', 'easy', []);
    const sIce = createRunState('endless', 'pine-valley', 'easy', []);
    sNormal.phase = 'running';
    sIce.phase = 'running';
    sNormal.z = 80;
    sIce.z = 80;
    sNormal.speed = 20;
    sIce.speed = 20;
    for (let i = 0; i < 60; i += 1) {
      stepPhysics(sNormal, { steerX: 0, pitchY: 0 }, normalTrack, 0.025);
      stepPhysics(sIce, { steerX: 0, pitchY: 0 }, iceTrack, 0.025);
    }
    expect(sIce.controlState).toBe('low-friction');
    expect(sIce.speed).toBeGreaterThan(sNormal.speed);

    // Slight slip vs serious skid inject distinct loss of control & lateral perturbation
    const slightTrack = makeSurfaceTrack('loose-gravel');
    const seriousTrack = makeSurfaceTrack('oil-slick');
    const sSlight = createRunState('endless', 'pine-valley', 'easy', []);
    const sSerious = createRunState('endless', 'pine-valley', 'easy', []);
    sSlight.phase = 'running';
    sSerious.phase = 'running';
    sSlight.z = 80;
    sSerious.z = 80;
    sSlight.speed = 20;
    sSerious.speed = 20;
    sSlight.simTime = 0.25;
    sSerious.simTime = 0.25;
    stepPhysics(sSlight, { steerX: 0, pitchY: 0 }, slightTrack, 0.04);
    stepPhysics(sSerious, { steerX: 0, pitchY: 0 }, seriousTrack, 0.04);

    expect(sSlight.controlState).toBe('slip-slight');
    expect(sSerious.controlState).toBe('slip-serious');
    expect(Math.abs(sSlight.vx)).toBeGreaterThan(0.05);
    expect(Math.abs(sSerious.vx)).toBeGreaterThan(Math.abs(sSlight.vx));
  });

  it('tornado grants collision immunity, swirls movement, and guarantees min exit speed', () => {
    const track = createFlatTestTrack();
    track.entities.push({
      id: 'heavy-1',
      kind: 'heavy-obstacle',
      z: 10,
      x: 0,
      width: 3,
    });

    const state = createRunState('endless', 'pine-valley', 'easy', []);
    state.slots = []; // Clear starting rockets so tornado sits at index 0
    state.phase = 'running';
    state.z = 5;
    state.speed = 6;
    awardRolledPowerUp(state, 'tornado');

    const used = activatePowerUp(state, 0, track);
    expect(used).toBe('tornado');
    expect(state.tornadoTimer).toBeGreaterThan(3);

    // Drive straight through heavy obstacle — must NOT crash
    let sawLateralSwirl = false;
    for (let i = 0; i < 40; i += 1) {
      stepPhysics(state, { steerX: 0, pitchY: 0 }, track, 0.03);
      if (Math.abs(state.vx) > 0.5) sawLateralSwirl = true;
    }
    expect(state.phase).toBe('running');
    expect(sawLateralSwirl).toBe(true);
    expect(track.entities[0].consumed).toBe(true);

    // Force tornado right before end at low speed and verify guaranteed min exit speed
    state.tornadoTimer = 0.01;
    state.speed = 4;
    stepPhysics(state, { steerX: 0, pitchY: 0 }, track, 0.02);
    expect(state.tornadoTimer).toBe(0);
    expect(state.speed).toBeGreaterThanOrEqual(TORNADO_MIN_EXIT_SPEED_MS);
  });
});

describe('Velocity Slingshot — Stall Save & Progression', () => {
  it('triggers 2.5s stall save at 0 km/h and rescues with rocket, shockwave, or tornado', () => {
    const track = createFlatTestTrack();
    const state = createRunState('endless', 'pine-valley', 'easy', []);
    state.phase = 'running';
    state.z = 100;
    state.speed = 0;

    stepPhysics(state, { steerX: 0, pitchY: 0 }, track, 0.02);
    expect(state.phase).toBe('stalling');
    expect(state.stallTimer).toBeCloseTo(STALL_GRACE_SEC, 2);

    // Activate starting rocket (slot 0) to rescue
    activatePowerUp(state, 0, track);
    expect(state.phase).toBe('running');
    expect(state.speed).toBeGreaterThan(15);

    // Without active boost or power-up, timing out ends run as stalled
    state.rocketTimer = 0;
    state.speed = 0;
    stepPhysics(state, { steerX: 0, pitchY: 0 }, track, 0.02);
    expect(state.phase).toBe('stalling');
    for (let i = 0; i < 60; i += 1) {
      stepPhysics(state, { steerX: 0, pitchY: 0 }, track, 0.05);
    }
    expect(state.phase).toBe('stalled');
  });

  it('applies Dual Unlock rule: Easy clear unlocks next scene Easy + current Medium', () => {
    let progress = createInitialProgress();
    expect(isCourseUnlocked(progress, 'pine-valley', 'easy')).toBe(true);
    expect(isCourseUnlocked(progress, 'pine-valley', 'medium')).toBe(false);
    expect(isCourseUnlocked(progress, 'frostbite-peak', 'easy')).toBe(false);

    const afterEasy = evaluateDualUnlock(progress, 'pine-valley', 'easy');
    progress = afterEasy.progress;
    expect(isCourseUnlocked(progress, 'frostbite-peak', 'easy')).toBe(true);
    expect(isCourseUnlocked(progress, 'pine-valley', 'medium')).toBe(true);
    expect(isCourseUnlocked(progress, 'pine-valley', 'difficult')).toBe(false);

    const afterMedium = evaluateDualUnlock(progress, 'pine-valley', 'medium');
    progress = afterMedium.progress;
    expect(isCourseUnlocked(progress, 'pine-valley', 'difficult')).toBe(true);

    const endlessPool = getUnlockedEndlessSceneIds(progress);
    expect(endlessPool).toEqual(['pine-valley', 'frostbite-peak']);
  });

  it('always starts Endless Mode in Scene 1 and only samples unlocked scenes thereafter', () => {
    const unlocked = ['pine-valley', 'frostbite-peak'] as const;
    const track = createEndlessTrack('medium', [...unlocked], 42);
    expect(track.chunks[0].sceneId).toBe('pine-valley');

    for (let i = 0; i < 20; i += 1) {
      const picked = pickWeightedEndlessScene([...unlocked], 'pine-valley', () => i / 20);
      expect(unlocked).toContain(picked);
    }
  });
});

describe('Velocity Slingshot — Approved Improvements (IMP-1..IMP-9)', () => {
  it('IMP-1: keeps Endless chunk seams C¹-continuous, cross-fades biomes & prunes old entities', () => {
    const track = createEndlessTrack('medium', ['pine-valley', 'frostbite-peak', 'scorched-canyon'], 77);
    const seamZ = 1500;
    const before = sampleRoadPathAt(track, seamZ - 0.5);
    const after = sampleRoadPathAt(track, seamZ + 0.5);
    expect(Math.abs(after.centerX - before.centerX)).toBeLessThan(0.6);

    const slopeBefore = sampleTrackAt(track, seamZ - 0.5).slopeDeg;
    const slopeAfter = sampleTrackAt(track, seamZ + 0.5).slopeDeg;
    expect(Math.abs(slopeAfter - slopeBefore)).toBeLessThan(1.2);

    const blendMid = sampleBiomeBlendAt(track, seamZ);
    expect(blendMid.blend).toBeGreaterThan(0.2);
    expect(blendMid.blend).toBeLessThan(0.8);

    // Portal spawned at seamZ
    const portal = track.entities.find((e) => e.kind === 'biome-portal' && e.z === seamZ);
    expect(portal).toBeDefined();

    // Advance far ahead and confirm pruning drops objects behind currentZ - 60
    ensureEndlessAhead(track, 2200);
    const earliestZ = Math.min(...track.entities.map((e) => e.z));
    expect(earliestZ).toBeGreaterThanOrEqual(2140);
  });

  it('IMP-2: upgrades same power-up to Super when triggered 3× within 1.0s (and skips if spread > 1.0s)', () => {
    const track = createFlatTestTrack();
    track.entities.push(
      { id: 'h1', kind: 'heavy-obstacle', z: 5, x: 0, width: 3 },
      { id: 'h2', kind: 'heavy-obstacle', z: 50, x: 0, width: 3 },
      { id: 'h3', kind: 'heavy-obstacle', z: 95, x: 0, width: 3 },
      { id: 'e1', kind: 'enemy', z: 30, x: 0, moveAmp: 2, moveSpeed: 2, width: 1.5 },
    );

    // Super Rocket
    const rState = createRunState('endless', 'pine-valley', 'easy', []);
    rState.phase = 'running';
    rState.slots = [{ type: 'rocket', count: 3 }];
    activatePowerUp(rState, 0, track);
    rState.elapsedTime += 0.25;
    activatePowerUp(rState, 0, track);
    rState.elapsedTime += 0.25;
    activatePowerUp(rState, 0, track);
    expect(rState.superRocket).toBe(true);
    expect(rState.rocketTimer).toBeCloseTo(5.0, 1);
    expect(rState.speed).toBeGreaterThanOrEqual(32);

    // Spread > 1.0s must NOT trigger Super
    const slowState = createRunState('endless', 'pine-valley', 'easy', []);
    slowState.phase = 'running';
    slowState.slots = [{ type: 'rocket', count: 3 }];
    activatePowerUp(slowState, 0, track);
    slowState.elapsedTime += 0.65;
    activatePowerUp(slowState, 0, track);
    slowState.elapsedTime += 0.65;
    activatePowerUp(slowState, 0, track);
    expect(slowState.superRocket).toBe(false);

    // Super Shield absorbs 3 hits
    const shState = createRunState('endless', 'pine-valley', 'easy', []);
    shState.phase = 'running';
    shState.slots = [{ type: 'shield', count: 3 }];
    activatePowerUp(shState, 0, track);
    activatePowerUp(shState, 0, track);
    activatePowerUp(shState, 0, track);
    expect(shState.superShield).toBe(true);
    expect(shState.shieldHits).toBe(SUPER_SHIELD_HITS);

    // Super Tornado guarantees >= 85 km/h exit floor
    const tState = createRunState('endless', 'pine-valley', 'easy', []);
    tState.phase = 'running';
    tState.slots = [{ type: 'tornado', count: 3 }];
    activatePowerUp(tState, 0, track);
    activatePowerUp(tState, 0, track);
    activatePowerUp(tState, 0, track);
    expect(tState.superTornado).toBe(true);
    tState.tornadoTimer = 0.01;
    tState.speed = 6;
    stepPhysics(tState, { steerX: 0, pitchY: 0 }, track, 0.02);
    expect(tState.speed).toBeGreaterThanOrEqual(SUPER_TORNADO_MIN_EXIT_SPEED_MS);

    // Super Shockwave clears 70m ahead including heavy obstacles & enemies
    const swTrack = createFlatTestTrack();
    swTrack.entities.push(
      { id: 'sw-enemy', kind: 'enemy', z: 45, x: 0, width: 1.5 },
      { id: 'sw-heavy', kind: 'heavy-obstacle', z: 52, x: 0, width: 1.5 },
    );
    const swState = createRunState('endless', 'pine-valley', 'easy', []);
    swState.phase = 'running';
    swState.slots = [{ type: 'shockwave', count: 3 }];
    activatePowerUp(swState, 0, swTrack);
    activatePowerUp(swState, 0, swTrack);
    activatePowerUp(swState, 0, swTrack);
    expect(swState.superShockwave).toBe(true);
    expect(swTrack.entities.every((e) => e.consumed && e.flung)).toBe(true);

    // Super Cryo freezes enemies solid (0% movement speed)
    const enemy = track.entities.find((e) => e.id === 'e1')!;
    const xA = getEntityLiveX(enemy, 0.2, true, true);
    const xB = getEntityLiveX(enemy, 1.5, true, true);
    expect(xA).toBe(xB);
  });

  it('IMP-3: supports Hang-Glider Wings (glider) and Giant Titan Mode (titan)', () => {
    const track = createFlatTestTrack();
    track.entities.push({ id: 'titan-boulder', kind: 'heavy-obstacle', z: 12, x: 0, width: 2 });

    const gState = createRunState('endless', 'pine-valley', 'easy', []);
    gState.phase = 'running';
    gState.slots = [{ type: 'glider', count: 3 }];
    activatePowerUp(gState, 0, track);
    expect(gState.airborne).toBe(true);
    expect(gState.gliderTimer).toBeGreaterThan(3.5);
    // Super Glider lifts altitude toward +3.2m
    activatePowerUp(gState, 0, track);
    activatePowerUp(gState, 0, track);
    expect(gState.superGlider).toBe(true);
    for (let i = 0; i < 20; i += 1) {
      stepPhysics(gState, { steerX: 0, pitchY: 0 }, track, 0.03);
    }
    expect(gState.y).toBeGreaterThan(1.5);

    const tiState = createRunState('endless', 'pine-valley', 'easy', []);
    tiState.phase = 'running';
    tiState.z = 10;
    tiState.speed = 20;
    tiState.slots = [{ type: 'titan', count: 1 }];
    activatePowerUp(tiState, 0, track);
    expect(tiState.titanTimer).toBeGreaterThan(4);
    stepPhysics(tiState, { steerX: 0, pitchY: 0 }, track, 0.05);
    expect(tiState.phase).toBe('running');
    expect(track.entities[0].consumed).toBe(true);
  });

  it('IMP-8: builds multi-height platforms (+1.8m & +3.6m) on high difficulty / special worlds', () => {
    const canyon = generateLevelTrack('scorched-canyon', 'easy');
    const tiers = new Set(canyon.bridges.map((b) => b.tier));
    expect(tiers.has(1)).toBe(true);
    expect(tiers.has(2)).toBe(true);

    const sky = canyon.bridges.find((b) => b.tier === 2)!;
    const state = createRunState('level', 'scorched-canyon', 'easy', []);
    state.phase = 'running';
    state.z = sky.startZ + 10;
    state.x = sky.centerX;
    state.y = sky.elevation;
    state.speed = 18;
    stepPhysics(state, { steerX: 0, pitchY: 0 }, canyon, 0.02);
    expect(state.onHighBridge).toBe(true);
    expect(state.y).toBeCloseTo(3.6, 2);
  });

  it('IMP-9: expands stunt trick pool to 10 progressively while keeping spawn frequency', () => {
    expect(getStuntMovePool('level', 'pine-valley')).toHaveLength(4);
    expect(getStuntMovePool('level', 'frostbite-peak')).toContain('tail-whip');
    expect(getStuntMovePool('level', 'frostbite-peak')).toContain('frontflip-tuck');
    expect(getStuntMovePool('endless', 'pine-valley')).toHaveLength(10);

    const w1 = generateLevelTrack('pine-valley', 'easy');
    const w2 = generateLevelTrack('frostbite-peak', 'medium');
    expect(w1.stuntTokens).toHaveLength(4);
    expect(w2.stuntTokens).toHaveLength(4);
    const w2Moves = w2.entities.filter((e) => e.kind === 'stunt-token').map((e) => e.stuntMove);
    expect(w2Moves.some((m) => m === 'tail-whip' || m === 'frontflip-tuck')).toBe(true);

    const endless = createEndlessTrack('medium', ['pine-valley', 'frostbite-peak'], 123);
    expect(endless.chunks[0].entities.filter((e) => e.kind === 'stunt-token')).toHaveLength(2);
  });
});
