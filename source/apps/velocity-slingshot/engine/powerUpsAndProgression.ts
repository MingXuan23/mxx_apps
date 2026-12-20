import {
  ALL_POWER_UP_IDS,
  DIFFICULTIES,
  MAX_POWERUP_SLOTS,
  MAX_POWERUP_STACK,
  SCENES,
  SCENE_BY_ID,
} from '../registries';
import {
  makeCourseKey,
  type DifficultyId,
  type JoystickVector,
  type PowerUpSlot,
  type PowerUpType,
  type SceneId,
  type SlingshotPreferencesData,
  type SlingshotProgressData,
  type SlotAddResult,
  type SlotConsumeResult,
} from '../types';

/**
 * Adds a rolled power-up to the player's 3-slot (max 5 per slot) tray.
 * Returns accepted=false when all 3 slots hold other types or the matching slot is already 5/5.
 */
export function addPowerUpToSlots(
  slots: PowerUpSlot[],
  incomingType: PowerUpType,
  maxSlots: number = MAX_POWERUP_SLOTS,
  maxStack: number = MAX_POWERUP_STACK,
): SlotAddResult {
  const existingIdx = slots.findIndex((s) => s.type === incomingType);
  if (existingIdx !== -1) {
    const existing = slots[existingIdx];
    if (existing.count >= maxStack) {
      return {
        slots,
        accepted: false,
        rejectedReason: 'stack-maxed',
      };
    }
    const next = slots.map((slot, idx) =>
      idx === existingIdx ? { ...slot, count: slot.count + 1 } : slot,
    );
    return { slots: next, accepted: true };
  }

  if (slots.length >= maxSlots) {
    return {
      slots,
      accepted: false,
      rejectedReason: 'slots-full',
    };
  }

  return {
    slots: [...slots, { type: incomingType, count: 1 }],
    accepted: true,
  };
}

/**
 * Consumes 1 charge from the chosen power-up slot. Removes the slot when count reaches 0.
 */
export function consumePowerUpSlot(slots: PowerUpSlot[], slotIndex: number): SlotConsumeResult {
  if (slotIndex < 0 || slotIndex >= slots.length) {
    return { slots, usedType: null };
  }
  const target = slots[slotIndex];
  if (!target || target.count <= 0) {
    return { slots, usedType: null };
  }
  const usedType = target.type;
  const next =
    target.count <= 1
      ? slots.filter((_, idx) => idx !== slotIndex)
      : slots.map((slot, idx) => (idx === slotIndex ? { ...slot, count: slot.count - 1 } : slot));

  return { slots: next, usedType };
}

/**
 * Spins a single (?) or triple (???) mystery box slot machine.
 * Duplicates are allowed on triple spins.
 */
export function spinMysteryBox(
  kind: 'single' | 'triple',
  rng: () => number = Math.random,
): PowerUpType[] {
  const reelCount = kind === 'triple' ? 3 : 1;
  const results: PowerUpType[] = [];
  for (let i = 0; i < reelCount; i += 1) {
    const raw = Math.floor(rng() * ALL_POWER_UP_IDS.length);
    const idx = Math.max(0, Math.min(ALL_POWER_UP_IDS.length - 1, raw));
    results.push(ALL_POWER_UP_IDS[idx]);
  }
  return results;
}

export function createInitialProgress(): SlingshotProgressData {
  const firstScene = SCENES[0];
  return {
    unlockedCourses: {
      [makeCourseKey(firstScene.id, 'easy')]: true,
    },
    completedCourses: {},
    courseBestScores: {},
    collectedStuntIds: [],
    collectedSpecialTokenIds: [],
    endlessBestDistance: {},
  };
}

export function createInitialPreferences(): SlingshotPreferencesData {
  return {
    stickmanColor: 'red',
    vehicleId: 'sled',
    hudLayout: 'bottom-bar',
    soundEnabled: true,
  };
}

export function isCourseUnlocked(
  progress: SlingshotProgressData,
  sceneId: SceneId,
  difficultyId: DifficultyId,
): boolean {
  if (sceneId === SCENES[0].id && difficultyId === 'easy') return true;
  return Boolean(progress.unlockedCourses[makeCourseKey(sceneId, difficultyId)]);
}

/**
 * Computes the next course after clearing a Level Mode run under Dual Unlock rules.
 * Returns null only after clearing the final course (magma-core:difficult).
 */
export function getNextLevelCourse(
  sceneId: SceneId,
  difficultyId: DifficultyId,
  progress?: SlingshotProgressData,
): { sceneId: SceneId; difficultyId: DifficultyId } | null {
  const sceneIdx = SCENES.findIndex((s) => s.id === sceneId);
  const hasNextScene = sceneIdx >= 0 && sceneIdx + 1 < SCENES.length;

  if (difficultyId === 'easy') {
    if (hasNextScene) {
      return { sceneId: SCENES[sceneIdx + 1].id, difficultyId: 'easy' };
    }
    return { sceneId, difficultyId: 'medium' };
  }

  if (difficultyId === 'medium') {
    return { sceneId, difficultyId: 'difficult' };
  }

  // difficultyId === 'difficult'
  if (hasNextScene) {
    const nextSceneId = SCENES[sceneIdx + 1].id;
    if (progress) {
      for (const tier of ['difficult', 'medium', 'easy'] as const) {
        if (isCourseUnlocked(progress, nextSceneId, tier)) {
          return { sceneId: nextSceneId, difficultyId: tier };
        }
      }
    }
    return { sceneId: nextSceneId, difficultyId: 'easy' };
  }

  return null;
}

/**
 * Returns the latest unlocked, uncompleted course for initial load.
 * Falls back to the final course (magma-core:difficult) when all 15 are completed.
 */
export function getLatestUncompletedCourse(progress: SlingshotProgressData): {
  sceneId: SceneId;
  difficultyId: DifficultyId;
} {
  let latest: { sceneId: SceneId; difficultyId: DifficultyId } | null = null;
  for (const scene of SCENES) {
    for (const diff of DIFFICULTIES) {
      if (
        isCourseUnlocked(progress, scene.id, diff.id) &&
        !progress.completedCourses[makeCourseKey(scene.id, diff.id)]
      ) {
        latest = { sceneId: scene.id, difficultyId: diff.id };
      }
    }
  }
  if (latest) return latest;
  const lastScene = SCENES[SCENES.length - 1];
  const lastDiff = DIFFICULTIES[DIFFICULTIES.length - 1];
  return { sceneId: lastScene.id, difficultyId: lastDiff.id };
}

/**
 * Dual Unlock rule:
 * - Clearing Scene N (Easy) unlocks BOTH Scene N+1 (Easy) AND Scene N (Medium).
 * - Clearing Scene N (Medium) unlocks Scene N (Difficult).
 */
export function evaluateDualUnlock(
  progress: SlingshotProgressData,
  completedSceneId: SceneId,
  completedDifficultyId: DifficultyId,
): { progress: SlingshotProgressData; newlyUnlockedKeys: string[] } {
  const unlockedCourses = { ...progress.unlockedCourses };
  const completedCourses = { ...progress.completedCourses };
  const newlyUnlockedKeys: string[] = [];

  const currentKey = makeCourseKey(completedSceneId, completedDifficultyId);
  completedCourses[currentKey] = true;
  unlockedCourses[currentKey] = true;

  const unlock = (sceneId: SceneId, diffId: DifficultyId) => {
    const key = makeCourseKey(sceneId, diffId);
    if (!unlockedCourses[key]) {
      unlockedCourses[key] = true;
      newlyUnlockedKeys.push(key);
    }
  };

  const sceneIdx = SCENES.findIndex((s) => s.id === completedSceneId);
  if (completedDifficultyId === 'easy') {
    unlock(completedSceneId, 'medium');
    if (sceneIdx >= 0 && sceneIdx + 1 < SCENES.length) {
      unlock(SCENES[sceneIdx + 1].id, 'easy');
    }
  } else if (completedDifficultyId === 'medium') {
    unlock(completedSceneId, 'difficult');
  }

  return {
    progress: {
      ...progress,
      unlockedCourses,
      completedCourses,
    },
    newlyUnlockedKeys,
  };
}

/**
 * Returns every scene unlocked in Endless Mode (any scene with Easy unlocked).
 * Always includes Scene 1 (pine-valley).
 */
export function getUnlockedEndlessSceneIds(progress: SlingshotProgressData): SceneId[] {
  const ids = SCENES.filter((scene) => isCourseUnlocked(progress, scene.id, 'easy')).map(
    (s) => s.id,
  );
  if (ids.length === 0) return [SCENES[0].id];
  return ids;
}

/**
 * Weighted random picker for Endless biome transitions.
 * Down-weights immediate repeat scenes when multiple scenes are unlocked.
 */
export function pickWeightedEndlessScene(
  unlockedSceneIds: SceneId[],
  previousSceneId: SceneId | null,
  rng: () => number = Math.random,
): SceneId {
  const pool = unlockedSceneIds.length > 0 ? unlockedSceneIds : [SCENES[0].id];
  if (pool.length === 1) return pool[0];

  const weights = pool.map((id) => {
    const base = SCENE_BY_ID[id]?.endlessWeight ?? 10;
    return previousSceneId && id === previousSceneId ? base * 0.25 : base;
  });

  const total = weights.reduce((sum, w) => sum + w, 0);
  let cursor = rng() * total;
  for (let i = 0; i < pool.length; i += 1) {
    cursor -= weights[i];
    if (cursor <= 0) return pool[i];
  }
  return pool[pool.length - 1];
}

/**
 * Converts pointer delta (dx, dy) from a floating touch anchor into a full 360° analog vector.
 * - Right is +steerX, Left is -steerX
 * - Up (-dy) is +pitchY (Aero-Tuck), Down (+dy) is -pitchY (Foot-Brake)
 * - Magnitude is clamped smoothly to [0, 1] across the full unit circle.
 */
export function compute360JoystickVector(
  dx: number,
  dy: number,
  maxRadius: number = 56,
  deadzone: number = 0.06,
): JoystickVector {
  const radius = Math.max(1, maxRadius);
  const rawDist = Math.hypot(dx, dy);
  const normDist = Math.min(1, rawDist / radius);
  const angleRad = Math.atan2(dy, dx);

  if (normDist < deadzone) {
    return {
      active: true,
      steerX: 0,
      pitchY: 0,
      angleRad,
      magnitude: 0,
    };
  }

  const scaledMag = (normDist - deadzone) / (1 - deadzone);
  return {
    active: true,
    steerX: Math.cos(angleRad) * scaledMag,
    pitchY: -Math.sin(angleRad) * scaledMag,
    angleRad,
    magnitude: scaledMag,
  };
}
