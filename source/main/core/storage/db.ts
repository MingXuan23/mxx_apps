import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

export const DB_NAME = 'mxx-apps-db';
export const DB_VERSION = 1;

export interface AppDataRecord {
  appId: string;
  key: string;
  value: unknown;
  updatedAt: string;
}

interface MxxDbSchema extends DBSchema {
  app_data: {
    key: [string, string];
    value: AppDataRecord;
    indexes: {
      'by-app': string;
    };
  };
}

let dbPromise: Promise<IDBPDatabase<MxxDbSchema>> | null = null;

export function getMxxDb(): Promise<IDBPDatabase<MxxDbSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<MxxDbSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('app_data')) {
          const store = db.createObjectStore('app_data', {
            keyPath: ['appId', 'key'],
          });
          store.createIndex('by-app', 'appId');
        }
      },
    });
  }
  return dbPromise;
}

export async function closeMxxDb(): Promise<void> {
  if (dbPromise) {
    const db = await dbPromise;
    db.close();
    dbPromise = null;
  }
}
