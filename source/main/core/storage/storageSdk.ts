import { getMxxDb, type AppDataRecord } from './db';

export interface ScopedAppStorage {
  readonly appId: string;
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
  listKeys(): Promise<string[]>;
  clear(): Promise<void>;
}

export function createScopedStorage(appId: string): ScopedAppStorage {
  return {
    appId,

    async get<T>(key: string): Promise<T | undefined> {
      const db = await getMxxDb();
      const record = await db.get('app_data', [appId, key]);
      return record ? (record.value as T) : undefined;
    },

    async set<T>(key: string, value: T): Promise<void> {
      const db = await getMxxDb();
      const record: AppDataRecord = {
        appId,
        key,
        value,
        updatedAt: new Date().toISOString(),
      };
      await db.put('app_data', record);
    },

    async remove(key: string): Promise<void> {
      const db = await getMxxDb();
      await db.delete('app_data', [appId, key]);
    },

    async listKeys(): Promise<string[]> {
      const db = await getMxxDb();
      const records = await db.getAllFromIndex('app_data', 'by-app', appId);
      return records.map((r) => r.key);
    },

    async clear(): Promise<void> {
      const db = await getMxxDb();
      const tx = db.transaction('app_data', 'readwrite');
      const index = tx.store.index('by-app');
      let cursor = await index.openKeyCursor(IDBKeyRange.only(appId));
      while (cursor) {
        await tx.store.delete(cursor.primaryKey);
        cursor = await cursor.continue();
      }
      await tx.done;
    },
  };
}

export async function getStorageStats(): Promise<Record<string, number>> {
  const db = await getMxxDb();
  const allRecords = await db.getAll('app_data');
  const counts: Record<string, number> = {};
  for (const record of allRecords) {
    counts[record.appId] = (counts[record.appId] ?? 0) + 1;
  }
  return counts;
}

export async function clearAllAppData(): Promise<void> {
  const db = await getMxxDb();
  await db.clear('app_data');
}
