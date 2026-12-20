import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { exportAllData, importAllData } from './backup';
import { clearAllAppData, createScopedStorage, getStorageStats } from './storageSdk';
import { getThemePreference, getUserProfile, setThemePreference, setUserProfile } from './preferences';

describe('Hybrid Storage SDK', () => {
  beforeEach(async () => {
    localStorage.clear();
    await clearAllAppData();
  });

  it('isolates data by mini-app namespace', async () => {
    const appA = createScopedStorage('tic-tac-toe');
    const appB = createScopedStorage('notes');

    await appA.set('score', { xWins: 3, oWins: 1 });
    await appB.set('score', { notesCount: 99 });

    expect(await appA.get('score')).toEqual({ xWins: 3, oWins: 1 });
    expect(await appB.get('score')).toEqual({ notesCount: 99 });

    await appA.clear();
    expect(await appA.get('score')).toBeUndefined();
    expect(await appB.get('score')).toEqual({ notesCount: 99 });
  });

  it('reports per-app storage record counts', async () => {
    const appA = createScopedStorage('tic-tac-toe');
    await appA.set('scoreboard', { xWins: 2 });
    await appA.set('settings', { sound: true });

    const stats = await getStorageStats();
    expect(stats['tic-tac-toe']).toBe(2);
  });

  it('exports and imports a full JSON backup round-trip', async () => {
    setThemePreference('dark');
    setUserProfile({ displayName: 'Alex' });
    const ttt = createScopedStorage('tic-tac-toe');
    await ttt.set('scoreboard', { xWins: 5, oWins: 2, draws: 1 });

    const backup = await exportAllData();
    const serialized = JSON.stringify(backup);

    // Wipe everything to simulate moving to a new device
    localStorage.clear();
    await clearAllAppData();
    expect(await ttt.get('scoreboard')).toBeUndefined();

    const result = await importAllData(serialized);
    expect(result.restoredRecords).toBe(1);
    expect(getThemePreference()).toBe('dark');
    expect(getUserProfile()).toEqual({ displayName: 'Alex' });
    expect(await ttt.get('scoreboard')).toEqual({ xWins: 5, oWins: 2, draws: 1 });
  });

  it('rejects malformed backup JSON', async () => {
    await expect(importAllData('not-json')).rejects.toThrow(/Invalid JSON/);
    await expect(importAllData(JSON.stringify({ schemaVersion: 99 }))).rejects.toThrow(
      /Unsupported/,
    );
  });
});
