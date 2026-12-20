import type { MiniAppManifest } from '@main/core/registry/types';

export const ticTacToeManifest: MiniAppManifest = {
  id: 'tic-tac-toe',
  name: 'Tic-Tac-Toe',
  description: 'Classic 3×3 local pass-and-play game with persistent device scoreboard.',
  category: 'game',
  icon: '⭕',
  version: '1.0.0',
  accentColor: 'bg-indigo-500/15 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300',
  capabilities: {
    offline: true,
    localStorage: true,
    multiplayer: {
      minPlayers: 2,
      maxPlayers: 2,
      mode: 'local',
    },
  },
  loader: () => import('./TicTacToeApp'),
};
