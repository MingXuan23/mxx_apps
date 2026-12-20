import { MINI_APPS } from '@apps/index';
import type { MiniAppCategory, MiniAppManifest } from './types';

export function getAllApps(): MiniAppManifest[] {
  return MINI_APPS;
}

export function getAppById(id: string): MiniAppManifest | undefined {
  return MINI_APPS.find((app) => app.id === id);
}

export function getAppsByCategory(category: MiniAppCategory | 'all'): MiniAppManifest[] {
  if (category === 'all') return MINI_APPS;
  return MINI_APPS.filter((app) => app.category === category);
}
