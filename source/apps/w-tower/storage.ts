import type { ScopedAppStorage } from '@main/core/storage/storageSdk';
import type {
  ActiveRunSnapshot,
  WTowerCodex,
  WTowerProfile,
  WTowerSettings,
} from './engine/types';

export const DEFAULT_PROFILE: WTowerProfile = {
  bestEndlessWave: 0,
  highestScore: 0,
  campaignClears: 0,
  totalRuns: 0,
  totalBossesDefeated: 0,
  totalMerges: 0,
  totalBooksCast: 0,
};

export const DEFAULT_CODEX: WTowerCodex = {
  stones: ['general'],
  branches: {},
  books: [],
  bosses: [],
};

export const DEFAULT_SETTINGS: WTowerSettings = {
  sfxEnabled: true,
  bgmEnabled: true,
  screenShake: true,
  longPressPausesWave: true,
  tutorialSeen: false,
};

export const STORAGE_KEYS = {
  profile: 'profile',
  codex: 'codex',
  settings: 'settings',
  activeRun: 'active_run',
} as const;

export async function loadProfile(storage: ScopedAppStorage): Promise<WTowerProfile> {
  const saved = await storage.get<WTowerProfile>(STORAGE_KEYS.profile);
  return saved ? { ...DEFAULT_PROFILE, ...saved } : { ...DEFAULT_PROFILE };
}

export async function saveProfile(
  storage: ScopedAppStorage,
  profile: WTowerProfile,
): Promise<void> {
  await storage.set(STORAGE_KEYS.profile, profile);
}

export async function loadCodex(storage: ScopedAppStorage): Promise<WTowerCodex> {
  const saved = await storage.get<WTowerCodex>(STORAGE_KEYS.codex);
  return saved ? { ...DEFAULT_CODEX, ...saved } : { ...DEFAULT_CODEX };
}

export async function saveCodex(storage: ScopedAppStorage, codex: WTowerCodex): Promise<void> {
  await storage.set(STORAGE_KEYS.codex, codex);
}

export async function loadSettings(storage: ScopedAppStorage): Promise<WTowerSettings> {
  const saved = await storage.get<WTowerSettings>(STORAGE_KEYS.settings);
  return saved ? { ...DEFAULT_SETTINGS, ...saved } : { ...DEFAULT_SETTINGS };
}

export async function saveSettings(
  storage: ScopedAppStorage,
  settings: WTowerSettings,
): Promise<void> {
  await storage.set(STORAGE_KEYS.settings, settings);
}

export async function loadActiveRun(
  storage: ScopedAppStorage,
): Promise<ActiveRunSnapshot | null> {
  const saved = await storage.get<ActiveRunSnapshot>(STORAGE_KEYS.activeRun);
  return saved ?? null;
}

export async function saveActiveRun(
  storage: ScopedAppStorage,
  snapshot: ActiveRunSnapshot,
): Promise<void> {
  await storage.set(STORAGE_KEYS.activeRun, snapshot);
}

export async function clearActiveRun(storage: ScopedAppStorage): Promise<void> {
  await storage.remove(STORAGE_KEYS.activeRun);
}
