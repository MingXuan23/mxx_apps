import { getMxxDb, type AppDataRecord } from './db';
import {
  getThemePreference,
  getUserProfile,
  setThemePreference,
  setUserProfile,
  type ThemeMode,
  type UserProfile,
} from './preferences';

export interface MxxBackupEnvelope {
  schemaVersion: 1;
  exportedAt: string;
  system: {
    theme: ThemeMode;
    profile: UserProfile;
  };
  apps: AppDataRecord[];
}

export async function exportAllData(): Promise<MxxBackupEnvelope> {
  const db = await getMxxDb();
  const apps = await db.getAll('app_data');

  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    system: {
      theme: getThemePreference(),
      profile: getUserProfile(),
    },
    apps,
  };
}

export async function importAllData(rawJson: string): Promise<{ restoredRecords: number }> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Invalid JSON file. Please select a valid Mxx Apps backup.');
  }

  if (!isValidBackupEnvelope(parsed)) {
    throw new Error('Unsupported or corrupted backup format.');
  }

  setThemePreference(parsed.system.theme);
  setUserProfile(parsed.system.profile);

  const db = await getMxxDb();
  const tx = db.transaction('app_data', 'readwrite');
  await tx.store.clear();
  for (const record of parsed.apps) {
    await tx.store.put({
      appId: record.appId,
      key: record.key,
      value: record.value,
      updatedAt: record.updatedAt || new Date().toISOString(),
    });
  }
  await tx.done;

  return { restoredRecords: parsed.apps.length };
}

function isValidBackupEnvelope(value: unknown): value is MxxBackupEnvelope {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<MxxBackupEnvelope>;
  if (candidate.schemaVersion !== 1) return false;
  if (!candidate.system || typeof candidate.system !== 'object') return false;
  if (!Array.isArray(candidate.apps)) return false;

  const { theme, profile } = candidate.system;
  if (theme !== 'light' && theme !== 'dark' && theme !== 'system') return false;
  if (!profile || typeof profile.displayName !== 'string') return false;

  return candidate.apps.every(
    (item) =>
      item &&
      typeof item === 'object' &&
      typeof item.appId === 'string' &&
      typeof item.key === 'string',
  );
}
