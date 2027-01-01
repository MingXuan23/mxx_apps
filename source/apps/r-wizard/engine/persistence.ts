/**
 * ScopedAppStorage persistence helpers for R Wizard (`r-wizard`) v3.0.
 * Pure TypeScript — works in both browser IndexedDB and Vitest fake-indexeddb.
 */

import type { ScopedAppStorage } from '@main/core/storage/storageSdk';
import {
  DEFAULT_COMPENDIUM,
  DEFAULT_PREFERENCES,
  DEFAULT_RECORDS,
  R_WIZARD_SCHEMA_VERSION,
  STORAGE_KEYS,
} from '../registries';
import type {
  ActiveRunSave,
  RWizardCompendium,
  RWizardPreferences,
  RWizardRecords,
} from '../types';

export async function loadActiveRun(
  storage: ScopedAppStorage,
): Promise<ActiveRunSave | null> {
  const saved = await storage.get<ActiveRunSave | null>(STORAGE_KEYS.activeRun);
  // Automatically discard incompatible v1/v2 saves when schema bumps to v3 (schemaVersion: 2)
  if (!saved || saved.schemaVersion !== R_WIZARD_SCHEMA_VERSION) {
    return null;
  }
  return {
    ...saved,
    overloadCharge: typeof saved.overloadCharge === 'number' ? saved.overloadCharge : 0,
    overloadThreshold:
      typeof saved.overloadThreshold === 'number' ? saved.overloadThreshold : 100,
    overloadCount: typeof saved.overloadCount === 'number' ? saved.overloadCount : 0,
    bonusSpinPending: Boolean(saved.bonusSpinPending),
    canArrangeGrid: Boolean(saved.canArrangeGrid),
    triggeredRelicIds: Array.isArray(saved.triggeredRelicIds) ? saved.triggeredRelicIds : [],
  };
}

export async function saveActiveRun(
  storage: ScopedAppStorage,
  run: ActiveRunSave,
): Promise<void> {
  await storage.set<ActiveRunSave>(STORAGE_KEYS.activeRun, {
    ...run,
    savedAt: new Date().toISOString(),
  });
}

export async function clearActiveRun(storage: ScopedAppStorage): Promise<void> {
  await storage.remove(STORAGE_KEYS.activeRun);
}

export async function loadRecords(
  storage: ScopedAppStorage,
): Promise<RWizardRecords> {
  const saved = await storage.get<RWizardRecords>(STORAGE_KEYS.records);
  return saved ? { ...DEFAULT_RECORDS, ...saved } : { ...DEFAULT_RECORDS };
}

export async function saveRecords(
  storage: ScopedAppStorage,
  records: RWizardRecords,
): Promise<void> {
  await storage.set<RWizardRecords>(STORAGE_KEYS.records, records);
}

export async function loadCompendium(
  storage: ScopedAppStorage,
): Promise<RWizardCompendium> {
  const saved = await storage.get<RWizardCompendium>(STORAGE_KEYS.compendium);
  if (!saved) {
    return {
      discoveredItemIds: [],
      discoveredSpellIds: [],
      defeatedEnemyIds: [],
    };
  }
  return {
    discoveredItemIds: Array.isArray(saved.discoveredItemIds)
      ? [...saved.discoveredItemIds]
      : [...DEFAULT_COMPENDIUM.discoveredItemIds],
    discoveredSpellIds: Array.isArray(saved.discoveredSpellIds)
      ? [...saved.discoveredSpellIds]
      : [...DEFAULT_COMPENDIUM.discoveredSpellIds],
    defeatedEnemyIds: Array.isArray(saved.defeatedEnemyIds)
      ? [...saved.defeatedEnemyIds]
      : [...DEFAULT_COMPENDIUM.defeatedEnemyIds],
  };
}

export async function saveCompendium(
  storage: ScopedAppStorage,
  compendium: RWizardCompendium,
): Promise<void> {
  await storage.set<RWizardCompendium>(STORAGE_KEYS.compendium, compendium);
}

export async function loadPreferences(
  storage: ScopedAppStorage,
): Promise<RWizardPreferences> {
  const saved = await storage.get<RWizardPreferences>(STORAGE_KEYS.preferences);
  return saved ? { ...DEFAULT_PREFERENCES, ...saved } : { ...DEFAULT_PREFERENCES };
}

export async function savePreferences(
  storage: ScopedAppStorage,
  preferences: RWizardPreferences,
): Promise<void> {
  await storage.set<RWizardPreferences>(STORAGE_KEYS.preferences, preferences);
}

export function mergeCompendiumEntries(
  base: RWizardCompendium,
  additions: {
    itemIds?: readonly string[];
    spellIds?: readonly string[];
    enemyIds?: readonly string[];
  },
): RWizardCompendium {
  const items = new Set(base.discoveredItemIds);
  const spells = new Set(base.discoveredSpellIds);
  const enemies = new Set(base.defeatedEnemyIds);
  for (const id of additions.itemIds ?? []) items.add(id);
  for (const id of additions.spellIds ?? []) spells.add(id);
  for (const id of additions.enemyIds ?? []) enemies.add(id);
  return {
    discoveredItemIds: [...items],
    discoveredSpellIds: [...spells],
    defeatedEnemyIds: [...enemies],
  };
}
