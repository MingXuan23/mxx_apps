import type { MiniAppManifest } from '@main/core/registry/types';

export const wTowerManifest: MiniAppManifest = {
  id: 'w-tower',
  name: 'W Tower',
  description:
    'Portrait 2D pixel Wizard Tower Defense with 7-Hex Magic Arrays, additive stone merging, 18 Magic Books, 8 bosses, and Endless Mode.',
  category: 'game',
  icon: '🧙',
  version: '1.0.0',
  accentColor: 'bg-amber-500/15 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300',
  capabilities: {
    offline: true,
    localStorage: true,
  },
  loader: () => import('./WTowerApp'),
};
