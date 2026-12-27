import type { MiniAppManifest } from '@main/core/registry/types';
import { rWizardManifest } from './r-wizard/manifest';
import { ticTacToeManifest } from './tic-tac-toe/manifest';
import { velocitySlingshotManifest } from './velocity-slingshot/manifest';

/**
 * Central list of all registered Mxx Apps mini-apps.
 * Add new apps here after creating them under `source/apps/<app-id>/`.
 */
export const MINI_APPS: MiniAppManifest[] = [
  ticTacToeManifest,
  velocitySlingshotManifest,
  rWizardManifest,
];
