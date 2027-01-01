import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { createScopedStorage } from '@main/core/storage/storageSdk';
import { createInitialGameState, serializeActiveRun } from './engine/simulation';
import {
  clearActiveRun,
  loadActiveRun,
  loadCodex,
  loadProfile,
  loadSettings,
  saveActiveRun,
  saveCodex,
  saveProfile,
  saveSettings,
} from './storage';

describe('W Tower IndexedDB Storage', () => {
  it('round-trips profile, codex, and active_run snapshot', async () => {
    const storage = createScopedStorage('w-tower');
    await saveProfile(storage, {
      bestEndlessWave: 7,
      highestScore: 4200,
      campaignClears: 1,
      totalRuns: 2,
      totalBossesDefeated: 8,
      totalMerges: 19,
      totalBooksCast: 5,
    });
    const prof = await loadProfile(storage);
    expect(prof.bestEndlessWave).toBe(7);
    expect(prof.highestScore).toBe(4200);

    await saveCodex(storage, {
      stones: ['general', 'fire', 'ice'],
      branches: { fire: ['A'] },
      books: ['ember-echo', 'thermal-shock'],
      bosses: ['king-gelatin'],
    });
    const codex = await loadCodex(storage);
    expect(codex.books).toContain('thermal-shock');
    expect(codex.branches.fire).toEqual(['A']);

    const state = createInitialGameState();
    state.wave = 2;
    state.score = 999;
    await saveActiveRun(storage, serializeActiveRun(state));
    const resumed = await loadActiveRun(storage);
    expect(resumed?.wave).toBe(2);
    expect(resumed?.score).toBe(999);

    await clearActiveRun(storage);
    expect(await loadActiveRun(storage)).toBeNull();

    await saveSettings(storage, {
      sfxEnabled: true,
      bgmEnabled: false,
      screenShake: true,
      longPressPausesWave: false,
      tutorialSeen: true,
    });
    const settings = await loadSettings(storage);
    expect(settings.longPressPausesWave).toBe(false);
    expect(settings.bgmEnabled).toBe(false);
    expect(settings.tutorialSeen).toBe(true);
  });
});
