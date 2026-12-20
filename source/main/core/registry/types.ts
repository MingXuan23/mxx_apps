import type { ComponentType } from 'react';
import type { ScopedAppStorage } from '@main/core/storage/storageSdk';

export type MiniAppCategory = 'game' | 'service' | 'utility';

export interface MiniAppCapabilities {
  offline: boolean;
  localStorage: boolean;
  multiplayer?: {
    minPlayers: number;
    maxPlayers: number;
    mode: 'local' | 'p2p' | 'both';
  };
}

export interface MiniAppProps {
  appId: string;
  storage: ScopedAppStorage;
}

export interface MiniAppManifest {
  id: string;
  name: string;
  description: string;
  category: MiniAppCategory;
  icon: string;
  version: string;
  accentColor: string;
  capabilities: MiniAppCapabilities;
  loader: () => Promise<{ default: ComponentType<MiniAppProps> }>;
}
