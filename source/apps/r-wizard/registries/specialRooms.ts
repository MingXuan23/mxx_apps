import type { SpecialRoomTypeId, StatRoomUpgrades } from '../types';
import {
  MAX_SPECIAL_ROOM_STAT_UPGRADES,
  SPECIAL_ROOM_FORGE_COST,
  SPECIAL_ROOM_STAT_COST,
} from './constants';

export interface SpecialRoomDefinition {
  id: SpecialRoomTypeId;
  name: string;
  icon: string;
  color: string;
  subtitle: string;
  costStones: number;
}

export interface StatUpgradeSpec {
  stat: keyof StatRoomUpgrades;
  label: string;
  amount: number;
  amountLabel: string;
  costStones: number;
  maxUpgrades: number;
}

/**
 * Extensible registry of Special Rooms (picked by the Spinning Wheel — 1 room per visit).
 */
export const SPECIAL_ROOMS: readonly SpecialRoomDefinition[] = [
  {
    id: 'stat_shrine',
    name: 'Arcane Shrine',
    icon: '⛩️',
    color: '#a855f7',
    subtitle: 'Spend escalating Stones to upgrade base Wizard stats (incl. Mana Limit).',
    costStones: SPECIAL_ROOM_STAT_COST,
  },
  {
    id: 'relic_forge',
    name: 'Relic Forge',
    icon: '⚒️',
    color: '#f59e0b',
    subtitle: 'Replace any owned item with a fresh pick from 5 choices.',
    costStones: SPECIAL_ROOM_FORGE_COST,
  },
  {
    id: 'stat_trade',
    name: 'Balance Scales',
    icon: '⚖️',
    color: '#22d3ee',
    subtitle: 'Trade down one Wizard stat to permanently boost another.',
    costStones: 0,
  },
  {
    id: 'debuff_altar',
    name: 'Blood Pact',
    icon: '🩸',
    color: '#f43f5e',
    subtitle: 'Accept a harsh debuff to claim a rare item or extra Mana.',
    costStones: 0,
  },
];

export const STAT_UPGRADE_SPECS: readonly StatUpgradeSpec[] = [
  {
    stat: 'power',
    label: 'Power',
    amount: 15,
    amountLabel: '+15% Base Power',
    costStones: SPECIAL_ROOM_STAT_COST,
    maxUpgrades: MAX_SPECIAL_ROOM_STAT_UPGRADES,
  },
  {
    stat: 'maxHp',
    label: 'Max HP',
    amount: 18,
    amountLabel: '+18% Max HP',
    costStones: SPECIAL_ROOM_STAT_COST,
    maxUpgrades: MAX_SPECIAL_ROOM_STAT_UPGRADES,
  },
  {
    stat: 'defence',
    label: 'Defence',
    amount: 20,
    amountLabel: '+20% Defence',
    costStones: SPECIAL_ROOM_STAT_COST,
    maxUpgrades: MAX_SPECIAL_ROOM_STAT_UPGRADES,
  },
  {
    stat: 'critChance',
    label: 'Crit Chance',
    amount: 8,
    amountLabel: '+8% Crit Chance',
    costStones: SPECIAL_ROOM_STAT_COST,
    maxUpgrades: MAX_SPECIAL_ROOM_STAT_UPGRADES,
  },
  {
    stat: 'luck',
    label: 'Luck',
    amount: 12,
    amountLabel: '+12 Luck',
    costStones: SPECIAL_ROOM_STAT_COST,
    maxUpgrades: MAX_SPECIAL_ROOM_STAT_UPGRADES,
  },
  {
    stat: 'manaLimit',
    label: 'Mana Limit',
    amount: 4,
    amountLabel: '+4 Mana Limit',
    costStones: SPECIAL_ROOM_STAT_COST,
    maxUpgrades: MAX_SPECIAL_ROOM_STAT_UPGRADES,
  },
];
