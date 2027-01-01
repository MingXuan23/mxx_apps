import type { MiniAppManifest } from '@main/core/registry/types';

export const rWizardManifest: MiniAppManifest = {
  id: 'r-wizard',
  name: 'R Wizard',
  description:
    'Vertical 9:16 2.5D roguelike slot-battler with Element+Number (0–9) drums, Chaos priority, colored-edge grid & Overload drafting.',
  category: 'game',
  icon: '🧙',
  version: '1.2.0',
  accentColor: 'bg-violet-500/15 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300',
  capabilities: {
    offline: true,
    localStorage: true,
  },
  loader: () => import('./RWizardApp'),
};
