import { describe, expect, it } from 'vitest';
import {
  ALL_POWER_UP_IDS,
  getStuntMovePool,
  GOLDEN_ACTION_RING_DELAY_SEC,
  SPECIAL_ACTION_TIER_CALLOUTS,
  SPEED_RING_DURATION_SEC,
  SPEED_RING_FLOOR_MS,
  STALL_GRACE_SEC,
  SUPER_SHIELD_HITS,
  SUPER_TORNADO_MIN_EXIT_SPEED_MS,
  TITAN_MAX_SPEED_MS,
  TITAN_SPEED_FLOOR_MS,
  TITAN_SPEED_MULT,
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
  getLatestUncompletedCourse,
  getNextLevelCourse,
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
import { makeSpecialTokenId, type CourseTrack, type PowerUpSlot } from '../types';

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

    // Simulate 50 seconds on flat ground with full Aero-Tuck (pitchY = 1)
    for (let i = 0; i < 2000; i += 1) {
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

  it('launches at immediate peak speed (120-130 km/h at full pull) then decelerates via friction', () => {
    const track = createFlatTestTrack();

    // Check full-pull launch speeds land within [120, 130] km/h across multiple launches
    for (let k = 0; k < 20; k += 1) {
      const full = createRunState('endless', 'pine-valley', 'easy', []);
      beginSlingshotRelease(full, 1, 0);
      const kmh = full.speed * 3.6;
      expect(kmh).toBeGreaterThanOrEqual(120);
      expect(kmh).toBeLessThanOrEqual(130);
    }

    const state = createRunState('endless', 'pine-valley', 'easy', []);
    beginSlingshotRelease(state, 1, 0.25);
    expect(state.phase).toBe('launching');
    expect(state.z).toBeLessThan(-1);
    const peakSpeed = state.speed;
    expect(peakSpeed * 3.6).toBeGreaterThanOrEqual(120);
    expect(peakSpeed * 3.6).toBeLessThanOrEqual(130);

    // Step forward until the rider crosses z=0 and speed strictly decays due to friction/drag
    let prevSpeed = peakSpeed;
    for (let i = 0; i < 40; i += 1) {
      stepPhysics(state, { steerX: 0, pitchY: 0 }, track, 0.02);
      expect(state.speed).toBeLessThanOrEqual(prevSpeed);
      prevSpeed = state.speed;
      if (state.phase === 'running') break;
    }

    expect(state.phase).toBe('running');
    expect(state.z).toBeGreaterThanOrEqual(0);
    expect(state.speed).toBeLessThan(peakSpeed);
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

  it('lands cleanly on both mid (+1.8m) and high sky-deck (+3.6m) platforms from their ramps across speeds', () => {
    for (const speed of [12, 18, 26]) {
      const midTrack = createFlatTestTrack();
      midTrack.bridges.push({
        id: 'test-mid',
        startZ: 200,
        endZ: 320,
        side: 1,
        centerX: 2.7,
        halfWidth: 1.9,
        elevation: 1.8,
        tier: 1,
      });
      midTrack.entities.push({
        id: 'test-mid-ramp',
        kind: 'jump-ramp',
        z: 194,
        x: 2.7,
        length: 12,
        width: 3.1,
      });

      const midState = createRunState('level', 'pine-valley', 'medium', []);
      midState.phase = 'running';
      midState.z = 184;
      midState.x = 2.7;
      midState.speed = speed;

      let landedMid = false;
      for (let i = 0; i < 200; i += 1) {
        stepPhysics(midState, { steerX: 0, pitchY: 0 }, midTrack, 0.025);
        if (midState.onHighBridge && !midState.airborne && Math.abs(midState.y - 1.8) < 0.05) {
          landedMid = true;
          break;
        }
      }
      expect(landedMid).toBe(true);

      const skyTrack = createFlatTestTrack();
      skyTrack.bridges.push({
        id: 'test-sky',
        startZ: 206,
        endZ: 334,
        side: -1,
        centerX: -2.7,
        halfWidth: 1.75,
        elevation: 3.6,
        tier: 2,
      });
      skyTrack.entities.push({
        id: 'test-sky-ramp',
        kind: 'jump-ramp',
        z: 200,
        x: -2.7,
        length: 13,
        width: 3.0,
        highKick: true,
      });

      const skyState = createRunState('level', 'scorched-canyon', 'medium', []);
      skyState.phase = 'running';
      skyState.z = 188;
      skyState.x = -2.7;
      skyState.speed = speed;

      let landedSky = false;
      for (let i = 0; i < 220; i += 1) {
        stepPhysics(skyState, { steerX: 0, pitchY: 0 }, skyTrack, 0.025);
        if (skyState.onHighBridge && !skyState.airborne && Math.abs(skyState.y - 3.6) < 0.05) {
          landedSky = true;
          break;
        }
      }
      expect(landedSky).toBe(true);
    }

    // Narrow road bottleneck must not bounce riders away from a bridge ramp
    const narrowTrack = createFlatTestTrack();
    narrowTrack.chunks[0].wave.curveAmp1 = 1;
    narrowTrack.chunks[0].wave.widthZones = [
      { startZ: 150, endZ: 350, targetHalfWidth: 2.3 },
    ];
    narrowTrack.bridges.push({
      id: 'narrow-sky',
      startZ: 206,
      endZ: 320,
      side: 1,
      centerX: 2.7,
      halfWidth: 1.75,
      elevation: 3.6,
      tier: 2,
    });
    narrowTrack.entities.push({
      id: 'narrow-sky-ramp',
      kind: 'jump-ramp',
      z: 200,
      x: 2.7,
      length: 13,
      width: 3.0,
      highKick: true,
    });
    const narrowState = createRunState('level', 'scorched-canyon', 'difficult', []);
    narrowState.phase = 'running';
    narrowState.z = 190;
    narrowState.x = 2.7;
    narrowState.speed = 18;
    let landedNarrow = false;
    for (let i = 0; i < 220; i += 1) {
      stepPhysics(narrowState, { steerX: 0, pitchY: 0 }, narrowTrack, 0.025);
      if (narrowState.onHighBridge && !narrowState.airborne && Math.abs(narrowState.y - 3.6) < 0.05) {
        landedNarrow = true;
        break;
      }
    }
    expect(landedNarrow).toBe(true);
  });

  it('reduces Titan speed by 20% above 50 km/h with no reduction at or below 50 km/h', () => {
    const track = createFlatTestTrack();

    // 100 km/h -> 80 km/h
    const fast = createRunState('endless', 'pine-valley', 'easy', []);
    fast.phase = 'running';
    fast.speed = 100 / 3.6;
    fast.slots = [{ type: 'titan', count: 1 }];
    activatePowerUp(fast, 0, track);
    expect(fast.speed).toBeCloseTo((100 / 3.6) * TITAN_SPEED_MULT, 3);

    // 150 km/h -> 120 km/h after -20%, clamped to max 80 km/h
    const veryFast = createRunState('endless', 'pine-valley', 'easy', []);
    veryFast.phase = 'running';
    veryFast.speed = 150 / 3.6;
    veryFast.slots = [{ type: 'titan', count: 1 }];
    activatePowerUp(veryFast, 0, track);
    expect(veryFast.speed).toBeCloseTo(TITAN_MAX_SPEED_MS, 3);

    // 55 km/h -> clamped to 50 km/h floor
    const nearFloor = createRunState('endless', 'pine-valley', 'easy', []);
    nearFloor.phase = 'running';
    nearFloor.speed = 55 / 3.6;
    nearFloor.slots = [{ type: 'titan', count: 1 }];
    activatePowerUp(nearFloor, 0, track);
    expect(nearFloor.speed).toBeCloseTo(TITAN_SPEED_FLOOR_MS, 3);

    // Exactly 50 km/h and 36 km/h -> zero reduction
    const atFloor = createRunState('endless', 'pine-valley', 'easy', []);
    atFloor.phase = 'running';
    atFloor.speed = TITAN_SPEED_FLOOR_MS;
    atFloor.slots = [{ type: 'titan', count: 1 }];
    activatePowerUp(atFloor, 0, track);
    expect(atFloor.speed).toBeCloseTo(TITAN_SPEED_FLOOR_MS, 3);

    const belowFloor = createRunState('endless', 'pine-valley', 'easy', []);
    belowFloor.phase = 'running';
    belowFloor.speed = 10; // 36 km/h
    belowFloor.slots = [{ type: 'titan', count: 1 }];
    activatePowerUp(belowFloor, 0, track);
    expect(belowFloor.speed).toBeCloseTo(10, 3);

    // Triple-tap Super Titan must NOT compound the 20% reduction
    const superTi = createRunState('endless', 'pine-valley', 'easy', []);
    superTi.phase = 'running';
    superTi.speed = 100 / 3.6;
    superTi.slots = [{ type: 'titan', count: 3 }];
    activatePowerUp(superTi, 0, track);
    activatePowerUp(superTi, 0, track);
    activatePowerUp(superTi, 0, track);
    expect(superTi.superTitan).toBe(true);
    expect(superTi.speed).toBeCloseTo((100 / 3.6) * TITAN_SPEED_MULT, 3);

    // Downhill acceleration: reduced above 50 km/h, unreduced below 50 km/h
    const hillTrack = createConstantSlopeTrack(-18);
    const normHigh = createRunState('endless', 'pine-valley', 'easy', []);
    const titanHigh = createRunState('endless', 'pine-valley', 'easy', []);
    normHigh.phase = 'running';
    titanHigh.phase = 'running';
    normHigh.z = 120;
    titanHigh.z = 120;
    normHigh.speed = 20; // 72 km/h
    titanHigh.speed = 20;
    titanHigh.titanTimer = 4;
    stepPhysics(normHigh, { steerX: 0, pitchY: 0 }, hillTrack, 0.04);
    stepPhysics(titanHigh, { steerX: 0, pitchY: 0 }, hillTrack, 0.04);
    expect(titanHigh.speed - 20).toBeLessThan((normHigh.speed - 20) * 0.85);

    const normLow = createRunState('endless', 'pine-valley', 'easy', []);
    const titanLow = createRunState('endless', 'pine-valley', 'easy', []);
    normLow.phase = 'running';
    titanLow.phase = 'running';
    normLow.z = 120;
    titanLow.z = 120;
    normLow.speed = 10; // 36 km/h
    titanLow.speed = 10;
    titanLow.titanTimer = 4;
    stepPhysics(normLow, { steerX: 0, pitchY: 0 }, hillTrack, 0.04);
    stepPhysics(titanLow, { steerX: 0, pitchY: 0 }, hillTrack, 0.04);
    expect(titanLow.speed).toBeCloseTo(normLow.speed, 4);

    // Active Titan speed must stay capped at 80 km/h even with downhill dive + rocket
    const capped = createRunState('endless', 'pine-valley', 'easy', []);
    capped.phase = 'running';
    capped.z = 120;
    capped.speed = TITAN_MAX_SPEED_MS;
    capped.titanTimer = 4;
    capped.rocketTimer = 3;
    capped.superRocket = true;
    stepPhysics(capped, { steerX: 0, pitchY: 1 }, hillTrack, 0.05);
    expect(capped.speed).toBeCloseTo(TITAN_MAX_SPEED_MS, 3);
  });

  it('spawns wall hazards starting at mid-journey in medium with passable gaps and proper collision rules', () => {
    const easy = generateLevelTrack('pine-valley', 'easy');
    expect(easy.entities.filter((e) => e.kind === 'wall-hazard')).toHaveLength(0);

    const medium = generateLevelTrack('pine-valley', 'medium');
    const medWalls = medium.entities.filter((e) => e.kind === 'wall-hazard');
    expect(medWalls.length).toBeGreaterThan(0);
    for (const wall of medWalls) {
      expect(wall.z).toBeGreaterThanOrEqual(2500);
      const rp = sampleRoadPathAt(medium, wall.z);
      const limitX = Math.max(2.6, rp.halfWidth - 1.15);
      const halfW = (wall.width ?? 0) * 0.5;
      const wallLeft = wall.x - halfW;
      const wallRight = wall.x + halfW;
      const leftGap = wallLeft - -limitX;
      const rightGap = limitX - wallRight;
      expect(Math.max(leftGap, rightGap)).toBeGreaterThanOrEqual(2.0);
    }

    // Crash on wall
    const wTrack = createFlatTestTrack();
    wTrack.entities.push({ id: 'w1', kind: 'wall-hazard', z: 50, x: 0, width: 4, wallHeight: 2.2 });
    const crashState = createRunState('endless', 'pine-valley', 'medium', []);
    crashState.phase = 'running';
    crashState.z = 49.5;
    crashState.speed = 18;
    stepPhysics(crashState, { steerX: 0, pitchY: 0 }, wTrack, 0.03);
    expect(crashState.phase).toBe('crashed');
    expect(crashState.crashReason).toBe('wall');

    // Jump over wall
    const jumpState = createRunState('endless', 'pine-valley', 'medium', []);
    jumpState.phase = 'running';
    jumpState.z = 49.5;
    jumpState.y = 2.6;
    jumpState.airborne = true;
    jumpState.vy = 2;
    jumpState.speed = 18;
    stepPhysics(jumpState, { steerX: 0, pitchY: 0 }, wTrack, 0.03);
    expect(jumpState.phase).toBe('running');

    // Titan smashes through wall
    const smashState = createRunState('endless', 'pine-valley', 'medium', []);
    smashState.phase = 'running';
    smashState.z = 49.5;
    smashState.speed = 18;
    smashState.titanTimer = 3;
    stepPhysics(smashState, { steerX: 0, pitchY: 0 }, wTrack, 0.03);
    expect(smashState.phase).toBe('running');
    expect(wTrack.entities[0].consumed).toBe(true);
  });

  it('spawns oncoming rolling stones that roll toward the rider and interact with Cryo, Titan, Shield, and jumps', () => {
    const medium = generateLevelTrack('pine-valley', 'medium');
    expect(medium.entities.some((e) => e.kind === 'rolling-stone')).toBe(true);

    // Rolls forward toward rider on approach & increases rollAngle
    const sTrack = createFlatTestTrack();
    const stone = {
      id: 'st-1',
      kind: 'rolling-stone' as const,
      z: 100,
      x: 0,
      width: 2.2,
      rollSpeed: 12,
      rollActive: false,
      rollAngle: 0,
    };
    sTrack.entities.push(stone);

    const approach = createRunState('endless', 'pine-valley', 'medium', []);
    approach.phase = 'running';
    approach.z = 20;
    approach.speed = 10;
    stepPhysics(approach, { steerX: 0, pitchY: 0 }, sTrack, 0.04);
    expect(stone.rollActive).toBe(true);
    expect(stone.z).toBeLessThan(100);
    expect(stone.rollAngle).toBeGreaterThan(0);

    // Cryo slows rolling stone to 35%; Super Cryo freezes it to 0%
    const zBeforeCryo = stone.z;
    approach.cryoTimer = 3;
    stepPhysics(approach, { steerX: 0, pitchY: 0 }, sTrack, 0.04);
    const cryoDelta = zBeforeCryo - stone.z;
    expect(cryoDelta).toBeCloseTo(12 * 0.35 * 0.04, 3);

    const zBeforeSuperCryo = stone.z;
    approach.superCryo = true;
    stepPhysics(approach, { steerX: 0, pitchY: 0 }, sTrack, 0.04);
    expect(stone.z).toBeCloseTo(zBeforeSuperCryo, 5);

    // Crash sets crashReason === 'rolling-stone'
    const cTrack = createFlatTestTrack();
    cTrack.entities.push({
      id: 'st-crash',
      kind: 'rolling-stone',
      z: 50.6,
      x: 0,
      width: 2.2,
      rollSpeed: 12,
      rollActive: true,
      rollAngle: 0,
    });
    const cState = createRunState('endless', 'pine-valley', 'medium', []);
    cState.phase = 'running';
    cState.z = 49.5;
    cState.speed = 18;
    stepPhysics(cState, { steerX: 0, pitchY: 0 }, cTrack, 0.03);
    expect(cState.phase).toBe('crashed');
    expect(cState.crashReason).toBe('rolling-stone');

    // Shield absorbs rolling stone hit
    const shTrack = createFlatTestTrack();
    shTrack.entities.push({
      id: 'st-shield',
      kind: 'rolling-stone',
      z: 50.6,
      x: 0,
      width: 2.2,
      rollSpeed: 12,
      rollActive: true,
      rollAngle: 0,
    });
    const shState = createRunState('endless', 'pine-valley', 'medium', []);
    shState.phase = 'running';
    shState.z = 49.5;
    shState.speed = 18;
    shState.hasShield = true;
    shState.shieldHits = 1;
    shState.shieldTimer = 10;
    stepPhysics(shState, { steerX: 0, pitchY: 0 }, shTrack, 0.03);
    expect(shState.phase).toBe('running');
    expect(shState.hasShield).toBe(false);
    expect(shTrack.entities[0].consumed).toBe(true);

    // Titan smashes rolling stone
    const tTrack = createFlatTestTrack();
    tTrack.entities.push({
      id: 'st-titan',
      kind: 'rolling-stone',
      z: 50.6,
      x: 0,
      width: 2.2,
      rollSpeed: 12,
      rollActive: true,
      rollAngle: 0,
    });
    const tState = createRunState('endless', 'pine-valley', 'medium', []);
    tState.phase = 'running';
    tState.z = 49.5;
    tState.speed = 18;
    tState.titanTimer = 3;
    stepPhysics(tState, { steerX: 0, pitchY: 0 }, tTrack, 0.03);
    expect(tState.phase).toBe('running');
    expect(tTrack.entities[0].consumed).toBe(true);

    // Jumping over rolling stone avoids collision
    const jTrack = createFlatTestTrack();
    jTrack.entities.push({
      id: 'st-jump',
      kind: 'rolling-stone',
      z: 50.6,
      x: 0,
      width: 2.2,
      rollSpeed: 12,
      rollActive: true,
      rollAngle: 0,
    });
    const jState = createRunState('endless', 'pine-valley', 'medium', []);
    jState.phase = 'running';
    jState.z = 49.5;
    jState.y = 2.4;
    jState.airborne = true;
    jState.vy = 2;
    jState.speed = 18;
    stepPhysics(jState, { steerX: 0, pitchY: 0 }, jTrack, 0.03);
    expect(jState.phase).toBe('running');
  });

  it('spawns yellow magic rings at 100/200/300 km/h, locks speed for 30s with timer reset & forward dash, and lets Titan exit', () => {
    const uphill = createConstantSlopeTrack(14);
    const state = createRunState('endless', 'pine-valley', 'difficult', []);
    state.phase = 'running';
    state.z = 120;
    state.speed = 105 / 3.6;

    // Reaching >= 100 km/h dynamically spawns a Tier 1 speed ring ahead
    let tier1Ring = undefined as typeof uphill.entities[number] | undefined;
    for (let i = 0; i < 160; i += 1) {
      state.speed = Math.max(state.speed, 105 / 3.6);
      stepPhysics(state, { steerX: 0, pitchY: 0 }, uphill, 0.03);
      tier1Ring = uphill.entities.find((e) => e.kind === 'speed-ring' && e.ringTier === 1);
      if (tier1Ring) break;
    }
    expect(tier1Ring).toBeDefined();

    // Enter Tier 1 ring -> locks >= 100 km/h for 30s even while braking uphill
    const rTrack = createConstantSlopeTrack(14);
    rTrack.entities.push({
      id: 'ring-1',
      kind: 'speed-ring',
      z: 102,
      x: 0,
      width: 3.4,
      ringTier: 1,
    });
    const rState = createRunState('endless', 'pine-valley', 'difficult', []);
    rState.phase = 'running';
    rState.z = 100;
    rState.speed = SPEED_RING_FLOOR_MS[1] + 0.5;
    stepPhysics(rState, { steerX: 0, pitchY: -1 }, rTrack, 0.05);
    expect(rState.speedRingTier).toBe(1);
    expect(rState.speedRingTimer).toBeCloseTo(SPEED_RING_DURATION_SEC, 2);

    // Braking uphill cannot drop speed below 100 km/h
    for (let i = 0; i < 40; i += 1) {
      stepPhysics(rState, { steerX: 0, pitchY: -1 }, rTrack, 0.05);
    }
    expect(rState.speed).toBeGreaterThanOrEqual(SPEED_RING_FLOOR_MS[1] - 0.001);

    // Holding joystick forward dashes rapidly above 200 km/h
    const dashTrack = createFlatTestTrack();
    const dState = createRunState('endless', 'pine-valley', 'difficult', []);
    dState.phase = 'running';
    dState.speedRingTier = 1;
    dState.speedRingTimer = 25;
    dState.speed = SPEED_RING_FLOOR_MS[1];
    for (let i = 0; i < 100; i += 1) {
      stepPhysics(dState, { steerX: 0, pitchY: 1 }, dashTrack, 0.05);
    }
    expect(dState.speed).toBeGreaterThanOrEqual(SPEED_RING_FLOOR_MS[2]);

    // Entering Tier 2 ring locks >= 200 km/h and RESETS timer to 30s (never stacks!)
    dashTrack.entities.push({
      id: 'ring-2',
      kind: 'speed-ring',
      z: dState.z + 2,
      x: dState.x,
      width: 3.4,
      ringTier: 2,
    });
    dState.speedRingTimer = 11.4;
    stepPhysics(dState, { steerX: 0, pitchY: 0 }, dashTrack, 0.05);
    expect(dState.speedRingTier).toBe(2);
    expect(dState.speedRingTimer).toBeCloseTo(SPEED_RING_DURATION_SEC, 2);
    expect(dState.speedRingTimer).toBeLessThanOrEqual(SPEED_RING_DURATION_SEC);

    // Entering Tier 3 ring locks >= 300 km/h and RESETS timer to 30s
    dashTrack.entities.push({
      id: 'ring-3',
      kind: 'speed-ring',
      z: dState.z + 2,
      x: dState.x,
      width: 3.4,
      ringTier: 3,
    });
    dState.speedRingTimer = 8.2;
    dState.speed = SPEED_RING_FLOOR_MS[3] + 1;
    stepPhysics(dState, { steerX: 0, pitchY: 0 }, dashTrack, 0.05);
    expect(dState.speedRingTier).toBe(3);
    expect(dState.speedRingTimer).toBeCloseTo(SPEED_RING_DURATION_SEC, 2);
    expect(dState.speed).toBeGreaterThanOrEqual(SPEED_RING_FLOOR_MS[3]);

    // Activating Titan exits the active speed lock ring
    dState.slots = [{ type: 'titan', count: 1 }];
    activatePowerUp(dState, 0, dashTrack);
    expect(dState.speedRingTier).toBe(0);
    expect(dState.speedRingTimer).toBe(0);
    expect(dState.titanTimer).toBeGreaterThan(0);
  });

  it('spawns golden action rings after 25s (40% gate in Level Mode), enforces Easy/Medium/Difficult caps, locks after completion, and allows unlimited Endless', () => {
    // 1. Latest uncompleted course initial load helper
    let prog = createInitialProgress();
    expect(getLatestUncompletedCourse(prog)).toEqual({
      sceneId: 'pine-valley',
      difficultyId: 'easy',
    });
    prog = evaluateDualUnlock(prog, 'pine-valley', 'easy').progress;
    expect(getLatestUncompletedCourse(prog)).toEqual({
      sceneId: 'frostbite-peak',
      difficultyId: 'easy',
    });
    prog = evaluateDualUnlock(prog, 'frostbite-peak', 'easy').progress;
    prog = evaluateDualUnlock(prog, 'scorched-canyon', 'easy').progress;
    prog = evaluateDualUnlock(prog, 'neon-highway', 'easy').progress;
    prog = evaluateDualUnlock(prog, 'magma-core', 'easy').progress;
    expect(getLatestUncompletedCourse(prog)).toEqual({
      sceneId: 'magma-core',
      difficultyId: 'medium',
    });

    // 2. Level Mode 40% gate: NO entry ring below 2000m even at >= 100 km/h
    const gateTrack = generateLevelTrack('pine-valley', 'easy');
    const gateState = createRunState('level', 'pine-valley', 'easy', []);
    gateState.phase = 'running';
    gateState.z = 1200;
    gateState.speed = 115 / 3.6;
    for (let i = 0; i < 120; i += 1) {
      gateState.speed = Math.max(gateState.speed, 115 / 3.6);
      stepPhysics(gateState, { steerX: 0, pitchY: 0 }, gateTrack, 0.03);
    }
    expect(gateState.z).toBeLessThan(2000);
    expect(gateTrack.entities.some((e) => e.kind === 'speed-ring')).toBe(false);

    // At >= 2000m (40% of 5000m), Tier 1 entry ring spawns
    gateState.z = 2050;
    for (let i = 0; i < 160; i += 1) {
      gateState.speed = Math.max(gateState.speed, 115 / 3.6);
      stepPhysics(gateState, { steerX: 0, pitchY: 0 }, gateTrack, 0.03);
      if (gateTrack.entities.some((e) => e.kind === 'speed-ring' && !e.isActionRing)) break;
    }
    expect(gateTrack.entities.some((e) => e.kind === 'speed-ring' && !e.isActionRing)).toBe(true);

    // 3. Easy Level Mode: 25s -> Golden Action Ring 1 (NICE!) -> completes challenge, NO 2nd ring ever
    const easyTrack = generateLevelTrack('pine-valley', 'easy');
    const easyState = createRunState('level', 'pine-valley', 'easy', []);
    easyState.phase = 'running';
    easyState.z = 2100;
    easyState.speed = SPEED_RING_FLOOR_MS[1] + 2;
    easyState.speedRingTier = 1;
    easyState.speedRingTimer = SPEED_RING_DURATION_SEC;
    easyState.speedRingTokenSpawnAt = GOLDEN_ACTION_RING_DELAY_SEC;

    easyState.speedRingElapsed = GOLDEN_ACTION_RING_DELAY_SEC - 1;
    stepPhysics(easyState, { steerX: 0, pitchY: 0 }, easyTrack, 0.05);
    expect(easyTrack.entities.some((e) => e.kind === 'speed-ring' && e.isActionRing)).toBe(false);

    easyState.speedRingElapsed = GOLDEN_ACTION_RING_DELAY_SEC + 0.1;
    stepPhysics(easyState, { steerX: 0, pitchY: 0 }, easyTrack, 0.05);
    const easyActionRing = easyTrack.entities.find(
      (e) => e.kind === 'speed-ring' && e.isActionRing,
    )!;
    expect(easyActionRing).toBeDefined();
    expect(easyActionRing.specialTier).toBe(1);
    expect(easyActionRing.specialTokenId).toBe(makeSpecialTokenId('pine-valley', 1));

    easyState.z = easyActionRing.z - 0.5;
    easyState.x = easyActionRing.x;
    stepPhysics(easyState, { steerX: 0, pitchY: 0 }, easyTrack, 0.04);
    expect(easyState.phase).toBe('stunt-slowmo');
    expect(easyState.activeSpecialActionTier).toBe(1);
    expect(easyState.runSpecialStars).toBe(1);
    expect(easyState.speedRingTier).toBe(0);
    expect(easyState.goldenChallengeCompleted).toBe(true);
    expect(easyState.completedSpecialTokenIds).toContain(makeSpecialTokenId('pine-valley', 1));

    // After completion, NO further golden ring can ever spawn on Easy
    easyState.phase = 'running';
    easyState.stuntTimer = 0;
    easyState.speed = 120 / 3.6;
    easyState.speedRingSpawnCheckTimer = 0;
    for (let i = 0; i < 160; i += 1) {
      easyState.speed = Math.max(easyState.speed, 120 / 3.6);
      stepPhysics(easyState, { steerX: 0, pitchY: 0 }, easyTrack, 0.03);
    }
    expect(
      easyTrack.entities.filter((e) => e.kind === 'speed-ring' && !e.consumed),
    ).toHaveLength(0);

    // 4. Medium Level Mode: Action Ring 1 upgrades to 200+ km/h; Action Ring 2 finishes (no 3rd ring!)
    const medTrack = generateLevelTrack('pine-valley', 'medium');
    medTrack.entities.push({
      id: 'med-action-1',
      kind: 'speed-ring',
      isActionRing: true,
      z: 2202,
      x: 0,
      width: 3.6,
      ringTier: 1,
      specialTier: 1,
      specialTokenId: makeSpecialTokenId('pine-valley', 1),
      specialSceneId: 'pine-valley',
    });
    const medState = createRunState('level', 'pine-valley', 'medium', []);
    medState.phase = 'running';
    medState.z = 2200;
    medState.speedRingTier = 1;
    medState.speedRingTimer = 5;
    medState.speed = SPEED_RING_FLOOR_MS[1];
    stepPhysics(medState, { steerX: 0, pitchY: 0 }, medTrack, 0.04);
    expect(medState.activeSpecialActionTier).toBe(1);
    expect(medState.speedRingTier).toBe(2);
    expect(medState.speedRingTimer).toBeCloseTo(SPEED_RING_DURATION_SEC, 2);
    expect(medState.speed).toBeGreaterThanOrEqual(SPEED_RING_FLOOR_MS[2]);
    expect(medState.goldenChallengeCompleted).toBe(false);

    medState.phase = 'running';
    medState.stuntTimer = 0;
    medTrack.entities.push({
      id: 'med-action-2',
      kind: 'speed-ring',
      isActionRing: true,
      z: medState.z + 2,
      x: medState.x,
      width: 3.6,
      ringTier: 2,
      specialTier: 2,
      specialTokenId: makeSpecialTokenId('pine-valley', 2),
      specialSceneId: 'pine-valley',
    });
    stepPhysics(medState, { steerX: 0, pitchY: 0 }, medTrack, 0.04);
    expect(medState.activeSpecialActionTier).toBe(2);
    expect(medState.speedRingTier).toBe(0);
    expect(medState.goldenChallengeCompleted).toBe(true);
    expect(medState.runSpecialStars).toBe(2);

    // 5. Difficult Level Mode: chains 1 -> 200+ -> 2 -> 300+ -> 3 -> complete!
    const diffTrack = generateLevelTrack('pine-valley', 'difficult');
    const diffState = createRunState('level', 'pine-valley', 'difficult', []);
    diffState.phase = 'running';
    diffState.z = 2200;
    diffState.speedRingTier = 1;
    diffState.speedRingTimer = 5;
    diffState.speed = SPEED_RING_FLOOR_MS[1];
    for (const tier of [1, 2, 3] as const) {
      diffState.phase = 'running';
      diffState.stuntTimer = 0;
      diffTrack.entities.push({
        id: `diff-action-${tier}`,
        kind: 'speed-ring',
        isActionRing: true,
        z: diffState.z + 2,
        x: diffState.x,
        width: 3.6,
        ringTier: tier,
        specialTier: tier,
        specialTokenId: makeSpecialTokenId('pine-valley', tier),
        specialSceneId: 'pine-valley',
      });
      stepPhysics(diffState, { steerX: 0, pitchY: 0 }, diffTrack, 0.04);
      expect(diffState.activeSpecialActionTier).toBe(tier);
      if (tier < 3) {
        expect(diffState.speedRingTier).toBe(tier + 1);
        expect(diffState.goldenChallengeCompleted).toBe(false);
      } else {
        expect(diffState.speedRingTier).toBe(0);
        expect(diffState.goldenChallengeCompleted).toBe(true);
      }
    }
    expect(diffState.runSpecialStars).toBe(3);

    // 6. Endless Mode (even on Easy!): NO 40% gate, chains all the way to Tier 3 without locking out!
    const endTrack = createFlatTestTrack();
    endTrack.difficultyId = 'easy';
    const endState = createRunState('endless', 'pine-valley', 'easy', []);
    endState.phase = 'running';
    endState.z = 200;
    endState.speed = SPEED_RING_FLOOR_MS[1];
    for (const tier of [1, 2, 3] as const) {
      endState.phase = 'running';
      endState.stuntTimer = 0;
      endTrack.entities.push({
        id: `end-action-${tier}`,
        kind: 'speed-ring',
        isActionRing: true,
        z: endState.z + 2,
        x: endState.x,
        width: 3.6,
        ringTier: tier,
        specialTier: tier,
        specialTokenId: makeSpecialTokenId('pine-valley', tier),
        specialSceneId: 'pine-valley',
      });
      stepPhysics(endState, { steerX: 0, pitchY: 0 }, endTrack, 0.04);
      expect(endState.activeSpecialActionTier).toBe(tier);
    }
    expect(endState.goldenChallengeCompleted).toBe(false);
    expect(endState.runHighestSpeedRingTier).toBe(3);
    expect(endState.runSpecialStars).toBe(3);
    expect(endState.runSpecialTierCounts).toEqual({ 1: 1, 2: 1, 3: 1 });
  });

  it('computes next level progression under Dual Unlock and sets Nice/Awesome/Legendary callout tiers', () => {
    expect(getNextLevelCourse('pine-valley', 'easy')).toEqual({
      sceneId: 'frostbite-peak',
      difficultyId: 'easy',
    });
    expect(getNextLevelCourse('magma-core', 'easy')).toEqual({
      sceneId: 'magma-core',
      difficultyId: 'medium',
    });
    expect(getNextLevelCourse('pine-valley', 'medium')).toEqual({
      sceneId: 'pine-valley',
      difficultyId: 'difficult',
    });
    expect(getNextLevelCourse('magma-core', 'difficult')).toBeNull();

    expect(SPECIAL_ACTION_TIER_CALLOUTS).toEqual({
      1: 'NICE!',
      2: 'AWESOME!',
      3: 'LEGENDARY!',
    });

    const track = createFlatTestTrack();
    track.difficultyId = 'difficult';
    const state = createRunState('endless', 'pine-valley', 'difficult', []);
    state.phase = 'running';
    state.z = 100;
    state.y = 1.1;
    state.speed = SPEED_RING_FLOOR_MS[1];

    for (const tier of [1, 2, 3] as const) {
      track.entities.push({
        id: `callout-token-${tier}`,
        kind: 'special-action-token',
        z: state.z + 1,
        x: state.x,
        yOffset: 1.1,
        width: 2.5,
        specialTier: tier,
        specialTokenId: makeSpecialTokenId('pine-valley', tier),
        specialSceneId: 'pine-valley',
      });
      stepPhysics(state, { steerX: 0, pitchY: 0 }, track, 0.04);
      expect(state.phase).toBe('stunt-slowmo');
      expect(state.activeSpecialActionTier).toBe(tier);
      // Wait out slow-mo and confirm tier resets cleanly to 0
      for (let i = 0; i < 40; i += 1) {
        stepPhysics(state, { steerX: 0, pitchY: 0 }, track, 0.05);
        if (state.phase === 'running') break;
      }
      expect(state.phase).toBe('running');
      expect(state.activeSpecialActionTier).toBe(0);
    }
  });

  it('keeps road slope and curve continuous approaching and past the 5 km Level Mode finish', () => {
    const track = generateLevelTrack('pine-valley', 'medium');
    const endZ = track.totalDistanceM!;
    let prevSlope = sampleTrackAt(track, endZ - 100).slopeDeg;
    let prevPath = sampleRoadPathAt(track, endZ - 100);
    for (let z = endZ - 99; z <= endZ + 60; z += 1) {
      const slope = sampleTrackAt(track, z).slopeDeg;
      const path = sampleRoadPathAt(track, z);
      // No sudden slope cliff/kink (at 4935, 4965, or 5000m)
      expect(Math.abs(slope - prevSlope)).toBeLessThan(2.5);
      // No sudden lateral kink or tangent jump
      expect(Math.abs(path.centerX - prevPath.centerX)).toBeLessThan(0.5);
      expect(Math.abs(path.dxDz - prevPath.dxDz)).toBeLessThan(0.08);
      prevSlope = slope;
      prevPath = path;
    }
    const finishPath = sampleRoadPathAt(track, endZ);
    expect(finishPath.centerX).toBeCloseTo(0, 5);
    expect(finishPath.dxDz).toBeCloseTo(0, 5);
    expect(sampleTrackAt(track, endZ).slopeDeg).toBeCloseTo(18, 5);
  });

  it('waits at least 15 seconds before spawning another golden entry ring', () => {
    const track = createConstantSlopeTrack(14);
    const state = createRunState('endless', 'pine-valley', 'difficult', []);
    state.phase = 'running';
    state.z = 120;
    state.speed = 115 / 3.6;

    // Wait for first ring to spawn
    for (let i = 0; i < 160; i += 1) {
      state.speed = Math.max(state.speed, 115 / 3.6);
      stepPhysics(state, { steerX: 0, pitchY: 0 }, track, 0.03);
      if (track.entities.some((e) => e.kind === 'speed-ring')) break;
    }
    const firstRing = track.entities.find((e) => e.kind === 'speed-ring');
    expect(firstRing).toBeDefined();

    // Mark first ring passed/consumed without entering it
    firstRing!.consumed = true;

    // For 14.5 seconds, NO second golden ring should spawn
    for (let i = 0; i < 290; i += 1) {
      state.speed = Math.max(state.speed, 115 / 3.6);
      stepPhysics(state, { steerX: 0, pitchY: 0 }, track, 0.05);
    }
    expect(track.entities.filter((e) => e.kind === 'speed-ring')).toHaveLength(1);

    // After passing the 15s cooldown, a second golden ring can spawn
    for (let i = 0; i < 120; i += 1) {
      state.speed = Math.max(state.speed, 115 / 3.6);
      stepPhysics(state, { steerX: 0, pitchY: 0 }, track, 0.05);
      if (track.entities.filter((e) => e.kind === 'speed-ring').length >= 2) break;
    }
    expect(track.entities.filter((e) => e.kind === 'speed-ring').length).toBeGreaterThanOrEqual(2);
  });
});
