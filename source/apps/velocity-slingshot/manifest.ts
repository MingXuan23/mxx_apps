import type { MiniAppManifest } from '@main/core/registry/types';

export const velocitySlingshotManifest: MiniAppManifest = {
  id: 'velocity-slingshot',
  name: 'Velocity Slingshot',
  description:
    'One-handed 3D downhill slingshot racer with slope friction, tornado spins, slot-machine power-ups & slow-mo stunt tokens.',
  category: 'game',
  icon: '🛷',
  version: '1.2.0',
  accentColor: 'bg-cyan-500/15 text-cyan-600 dark:bg-cyan-500/20 dark:text-cyan-300',
  capabilities: {
    offline: true,
    localStorage: true,
  },
  loader: () => import('./VelocitySlingshotApp'),
};
