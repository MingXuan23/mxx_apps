import type {
  DifficultyDefinition,
  DifficultyId,
  GameMode,
  PowerUpDefinition,
  PowerUpType,
  SceneDefinition,
  SceneId,
  SpeedRingTier,
  StickmanColorDefinition,
  StickmanColorId,
  StuntMoveType,
  VehicleDefinition,
} from './types';

export const LEVEL_DISTANCE_M = 5000;
export const ENDLESS_CHUNK_M = 1500;
export const ROAD_HALF_WIDTH = 5.4;
export const MAX_POWERUP_SLOTS = 3;
export const MAX_POWERUP_STACK = 5;
export const STALL_GRACE_SEC = 2.5;
export const SUPER_WINDOW_SEC = 1.0;
export const SUPER_TRIGGER_COUNT = 3;
export const TORNADO_DURATION_SEC = 3.5;
export const SUPER_TORNADO_DURATION_SEC = 5.0;
export const TORNADO_MIN_EXIT_SPEED_MS = 15.5; // ~55.8 km/h guaranteed exit speed
export const SUPER_TORNADO_MIN_EXIT_SPEED_MS = 23.6; // ~85 km/h Super Tornado exit speed
export const ROCKET_DURATION_SEC = 3.0;
export const SUPER_ROCKET_DURATION_SEC = 5.0;
export const SHIELD_DURATION_SEC = 12.0;
export const SUPER_SHIELD_DURATION_SEC = 18.0;
export const SUPER_SHIELD_HITS = 3;
export const CRYO_DURATION_SEC = 4.5;
export const SUPER_CRYO_DURATION_SEC = 7.0;
export const GLIDER_DURATION_SEC = 4.0;
export const SUPER_GLIDER_DURATION_SEC = 6.5;
export const TITAN_DURATION_SEC = 4.5;
export const SUPER_TITAN_DURATION_SEC = 6.5;
export const TITAN_SCALE = 2.2;
export const SUPER_TITAN_SCALE = 2.75;
export const TITAN_SPEED_MULT = 0.8;
export const TITAN_SPEED_FLOOR_KMH = 50;
export const TITAN_SPEED_FLOOR_MS = TITAN_SPEED_FLOOR_KMH / 3.6;
export const TITAN_MAX_SPEED_KMH = 80;
export const TITAN_MAX_SPEED_MS = TITAN_MAX_SPEED_KMH / 3.6;
export const SPEED_RING_DURATION_SEC = 30;
export const SPEED_RING_COOLDOWN_SEC = 15;
export const SPEED_RING_THRESHOLDS_KMH: Record<SpeedRingTier, number> = {
  1: 100,
  2: 200,
  3: 300,
};
export const SPEED_RING_FLOOR_MS: Record<SpeedRingTier, number> = {
  1: 100 / 3.6,
  2: 200 / 3.6,
  3: 300 / 3.6,
};
export const SPEED_RING_CAP_MS: Record<SpeedRingTier, number> = {
  1: 240 / 3.6,
  2: 340 / 3.6,
  3: 380 / 3.6,
};
export const SPECIAL_TOKEN_MIN_ELAPSED_SEC = 20;
export const SPECIAL_TOKEN_MAX_ELAPSED_SEC = 30;
export const LEVEL_SPEED_RING_MIN_PROGRESS = 0.4;
export const GOLDEN_ACTION_RING_DELAY_SEC = 25;
export const SPECIAL_ACTION_SLOWMO_REAL_SEC = 1.55;
export const SPECIAL_ACTION_TIER_CALLOUTS: Record<SpeedRingTier, string> = {
  1: 'NICE!',
  2: 'AWESOME!',
  3: 'LEGENDARY!',
};
export const STUNT_SLOWMO_REAL_SEC = 1.25;
export const STUNT_TIMESCALE = 0.28;
export const PRELAUNCH_TARGET_Z = 24;
export const MAX_SPEED_MS = 46; // ~165.6 km/h hard cap for extreme drops + rocket
export const SLINGSHOT_MIN_LAUNCH_KMH = 42;
export const SLINGSHOT_MAX_LAUNCH_MIN_KMH = 120;
export const SLINGSHOT_MAX_LAUNCH_MAX_KMH = 130;
export const GRAVITY_MS2 = 9.81;

/**
 * Extensible scene registry. To add Scene 6+, append an entry with a unique id and order.
 * Slope limits become progressively steeper on later maps (safely clamped inside [-42°, +25°]).
 */
export const SCENES: SceneDefinition[] = [
  {
    id: 'pine-valley',
    order: 0,
    name: 'Sunny Pine Trail',
    icon: '🌲',
    tagline: 'Winding dirt ruts, gravel bends & timber crossings',
    cardGradient: 'from-sky-500/80 via-emerald-600/85 to-amber-900/90',
    skyTop: '#38bdf8',
    skyBottom: '#e0f2fe',
    fogColor: '#bae6fd',
    roadColor: '#6b4423',
    roadStripeColor: '#a8a29e',
    edgeColor: '#3f6212',
    terrainColor: '#22c55e',
    propColor: '#15803d',
    trailPrimaryColor: '#6b4423',
    trailSecondaryColor: '#8c7a6b',
    rutColor: '#4a2e16',
    bermColor: '#3f6212',
    plankColor: '#92400e',
    curveIntensity: 1.0,
    baseFriction: 0.055,
    minSlopeDeg: -16,
    maxSlopeDeg: 9,
    endlessWeight: 32,
  },
  {
    id: 'frostbite-peak',
    order: 1,
    name: 'Frostbite Glacier',
    icon: '🏔️',
    tagline: 'Packed snow switchbacks & slick blue-ice chutes',
    cardGradient: 'from-sky-400/80 via-cyan-600/80 to-slate-800/90',
    skyTop: '#0ea5e9',
    skyBottom: '#f0f9ff',
    fogColor: '#dbeafe',
    roadColor: '#cbd5e1',
    roadStripeColor: '#7dd3fc',
    edgeColor: '#e2e8f0',
    terrainColor: '#e2e8f0',
    propColor: '#64748b',
    trailPrimaryColor: '#cbd5e1',
    trailSecondaryColor: '#94a3b8',
    rutColor: '#7dd3fc',
    bermColor: '#f8fafc',
    plankColor: '#64748b',
    curveIntensity: 1.15,
    baseFriction: 0.04,
    minSlopeDeg: -24,
    maxSlopeDeg: 12,
    endlessWeight: 24,
  },
  {
    id: 'scorched-canyon',
    order: 2,
    name: 'Scorched Red Canyon',
    icon: '🏜️',
    tagline: 'Carving sandstone ledges & gritty desert washes',
    cardGradient: 'from-orange-500/85 via-amber-700/85 to-stone-900/90',
    skyTop: '#ea580c',
    skyBottom: '#fef3c7',
    fogColor: '#fed7aa',
    roadColor: '#9a3412',
    roadStripeColor: '#d97706',
    edgeColor: '#7c2d12',
    terrainColor: '#c2410c',
    propColor: '#9a3412',
    trailPrimaryColor: '#9a3412',
    trailSecondaryColor: '#b45309',
    rutColor: '#6c2710',
    bermColor: '#7c2d12',
    plankColor: '#92400e',
    curveIntensity: 1.25,
    baseFriction: 0.068,
    minSlopeDeg: -28,
    maxSlopeDeg: 16,
    endlessWeight: 20,
  },
  {
    id: 'neon-highway',
    order: 3,
    name: 'Neon Ridge Outrun',
    icon: '🌃',
    tagline: 'Sweeping carbon canyon ridges & glowing berms',
    cardGradient: 'from-indigo-600/85 via-fuchsia-700/85 to-slate-950/95',
    skyTop: '#1e1b4b',
    skyBottom: '#7e22ce',
    fogColor: '#312e81',
    roadColor: '#1e1b4b',
    roadStripeColor: '#22d3ee',
    edgeColor: '#e879f9',
    terrainColor: '#1e1b4b',
    propColor: '#06b6d4',
    trailPrimaryColor: '#1e1b4b',
    trailSecondaryColor: '#312e81',
    rutColor: '#0f172a',
    bermColor: '#c026d3',
    plankColor: '#0284c7',
    curveIntensity: 1.35,
    baseFriction: 0.048,
    minSlopeDeg: -34,
    maxSlopeDeg: 19,
    endlessWeight: 14,
  },
  {
    id: 'magma-core',
    order: 4,
    name: 'Magma Caldera Trail',
    icon: '🌋',
    tagline: 'Volcanic ash hairpins, basalt ledges & lava berms',
    cardGradient: 'from-red-600/85 via-orange-800/85 to-stone-950/95',
    skyTop: '#450a0a',
    skyBottom: '#dc2626',
    fogColor: '#7f1d1d',
    roadColor: '#292524',
    roadStripeColor: '#fb923c',
    edgeColor: '#ea580c',
    terrainColor: '#292524',
    propColor: '#ef4444',
    trailPrimaryColor: '#292524',
    trailSecondaryColor: '#44403c',
    rutColor: '#1c1917',
    bermColor: '#ea580c',
    plankColor: '#7c2d12',
    curveIntensity: 1.45,
    baseFriction: 0.062,
    minSlopeDeg: -40,
    maxSlopeDeg: 23,
    endlessWeight: 10,
  },
];

export const SCENE_BY_ID: Record<SceneId, SceneDefinition> = SCENES.reduce(
  (acc, scene) => {
    acc[scene.id] = scene;
    return acc;
  },
  {} as Record<SceneId, SceneDefinition>,
);

/**
 * Extensible difficulty registry. Add future tiers (e.g. 'extreme') here.
 */
export const DIFFICULTIES: DifficultyDefinition[] = [
  {
    id: 'easy',
    order: 0,
    label: 'Easy',
    description: 'Wide guarded roads, gentle dips & sparse hazards.',
    obstacleDensity: 0.65,
    enemyFrequency: 0.25,
    steepnessScale: 0.85,
    narrowBridgeChance: 0.35,
    badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40',
  },
  {
    id: 'medium',
    order: 1,
    label: 'Medium',
    description: 'Split cliff bridges, weaving rivals & tougher hills.',
    obstacleDensity: 1.0,
    enemyFrequency: 0.55,
    steepnessScale: 1.0,
    narrowBridgeChance: 0.65,
    badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-400/40',
  },
  {
    id: 'difficult',
    order: 2,
    label: 'Difficult',
    description: 'Extreme drops, narrow chicanes & aggressive drones.',
    obstacleDensity: 1.35,
    enemyFrequency: 0.85,
    steepnessScale: 1.12,
    narrowBridgeChance: 0.85,
    badgeColor: 'bg-rose-500/20 text-rose-300 border-rose-400/40',
  },
];

export const DIFFICULTY_BY_ID: Record<DifficultyId, DifficultyDefinition> = DIFFICULTIES.reduce(
  (acc, diff) => {
    acc[diff.id] = diff;
    return acc;
  },
  {} as Record<DifficultyId, DifficultyDefinition>,
);

export const STICKMAN_COLORS: StickmanColorDefinition[] = [
  { id: 'red', label: 'Crimson', hex: '#ef4444', accentHex: '#fca5a5' },
  { id: 'blue', label: 'Electric', hex: '#3b82f6', accentHex: '#93c5fd' },
  { id: 'green', label: 'Emerald', hex: '#10b981', accentHex: '#6ee7b7' },
  { id: 'yellow', label: 'Solar', hex: '#facc15', accentHex: '#fef08a' },
  { id: 'violet', label: 'Neon', hex: '#a855f7', accentHex: '#d8b4fe' },
];

export const STICKMAN_COLOR_BY_ID: Record<StickmanColorId, StickmanColorDefinition> =
  STICKMAN_COLORS.reduce(
    (acc, color) => {
      acc[color.id] = color;
      return acc;
    },
    {} as Record<StickmanColorId, StickmanColorDefinition>,
  );

export const VEHICLES: VehicleDefinition[] = [
  {
    id: 'sled',
    name: 'Wooden Sled',
    icon: '🛷',
    description: 'Classic curved alpine runners.',
  },
  {
    id: 'kart',
    name: 'Soapbox Kart',
    icon: '🏎️',
    description: 'Chunky 4-wheel downhill toy racer.',
  },
  {
    id: 'tube',
    name: 'Splash Tube',
    icon: '🛟',
    description: 'Bouncy bright inflatable ring.',
  },
  {
    id: 'luge',
    name: 'Street Luge',
    icon: '🛹',
    description: 'Low-slung aerodynamic speed board.',
  },
  {
    id: 'cart',
    name: 'Shop Cart',
    icon: '🛒',
    description: 'Rattling chrome aisle cruiser.',
  },
  {
    id: 'hover',
    name: 'Hover Deck',
    icon: '🛸',
    description: 'Sleek glowing sci-fi skimmer.',
  },
];

export const POWER_UPS: PowerUpDefinition[] = [
  {
    id: 'rocket',
    name: 'Rocket Thruster',
    shortName: 'Rocket',
    icon: '🚀',
    description: 'Twin-flame blast climbs hills, smashes hazards & saves stalls.',
    color: '#f97316',
    bgClass: 'bg-orange-500/20',
    borderClass: 'border-orange-400/70',
    durationSec: ROCKET_DURATION_SEC,
  },
  {
    id: 'shield',
    name: 'Bubble Shield',
    shortName: 'Shield',
    icon: '🛡️',
    description: 'Absorbs the next heavy obstacle or enemy crash.',
    color: '#22d3ee',
    bgClass: 'bg-cyan-500/20',
    borderClass: 'border-cyan-400/70',
    durationSec: SHIELD_DURATION_SEC,
  },
  {
    id: 'shockwave',
    name: 'Spring Shockwave',
    shortName: 'Shock',
    icon: '⚡',
    description: 'High jump + golden pulse knocking rivals aside & saves stalls.',
    color: '#eab308',
    bgClass: 'bg-yellow-500/20',
    borderClass: 'border-yellow-400/70',
    durationSec: 1.0,
  },
  {
    id: 'tornado',
    name: 'Spin Tornado',
    shortName: 'Tornado',
    icon: '🌪️',
    description: 'Wild spinning immunity vortex! Hard to steer, exits at ~56 km/h.',
    color: '#a855f7',
    bgClass: 'bg-purple-500/20',
    borderClass: 'border-purple-400/70',
    durationSec: TORNADO_DURATION_SEC,
  },
  {
    id: 'cryo',
    name: 'Cryo Glide',
    shortName: 'Cryo',
    icon: '❄️',
    description: 'Zero friction ice trail & slows moving enemies to 35%.',
    color: '#38bdf8',
    bgClass: 'bg-sky-500/20',
    borderClass: 'border-sky-400/70',
    durationSec: CRYO_DURATION_SEC,
  },
  {
    id: 'glider',
    name: 'Hang-Glider Wings',
    shortName: 'Glider',
    icon: '🪂',
    description: 'Low-gravity glide over hazards & bogs with wide air-steering.',
    color: '#34d399',
    bgClass: 'bg-emerald-500/20',
    borderClass: 'border-emerald-400/70',
    durationSec: GLIDER_DURATION_SEC,
  },
  {
    id: 'titan',
    name: 'Giant Titan Mode',
    shortName: 'Titan',
    icon: '⚙️',
    description: 'Scale up 2.2× to crush walls & exit speed lock! 20% slower above 50 km/h, max 80 km/h.',
    color: '#f43f5e',
    bgClass: 'bg-rose-500/20',
    borderClass: 'border-rose-400/70',
    durationSec: TITAN_DURATION_SEC,
  },
];

export const POWER_UP_BY_ID: Record<PowerUpType, PowerUpDefinition> = POWER_UPS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<PowerUpType, PowerUpDefinition>,
);

export const ALL_POWER_UP_IDS: PowerUpType[] = POWER_UPS.map((p) => p.id);

export const STUNT_MOVES: StuntMoveType[] = [
  'backflip',
  'corkscrew',
  'handstand',
  'superman',
  'tail-whip',
  'frontflip-tuck',
  'rodeo-spin',
  'no-hand-surf',
  'sky-orbit',
  'meteor-dive',
];

export const STUNT_MOVE_LABELS: Record<StuntMoveType, string> = {
  backflip: '360° BACKFLIP!',
  corkscrew: 'CORKSCREW ROLL!',
  handstand: 'HANDSTAND GRAB!',
  superman: 'SUPERMAN GLIDE!',
  'tail-whip': 'TAIL-WHIP KICK!',
  'frontflip-tuck': 'FRONTFLIP TUCK!',
  'rodeo-spin': 'RODEO SPIN!',
  'no-hand-surf': 'NO-HAND SURF!',
  'sky-orbit': 'SKY ORBIT 360°!',
  'meteor-dive': 'METEOR DIVE!',
};

export interface SpecialActionDefinition {
  label: string;
  stuntMove: StuntMoveType;
}

export const SPECIAL_ACTIONS_BY_SCENE: Record<
  SceneId,
  Record<SpeedRingTier, SpecialActionDefinition>
> = {
  'pine-valley': {
    1: { label: 'PINE CANOPY VAULT', stuntMove: 'corkscrew' },
    2: { label: 'TIMBER SONIC WHIP', stuntMove: 'rodeo-spin' },
    3: { label: 'EMERALD METEOR OVERDRIVE', stuntMove: 'meteor-dive' },
  },
  'frostbite-peak': {
    1: { label: 'GLACIER CRYSTAL FLIP', stuntMove: 'backflip' },
    2: { label: 'BLIZZARD VORTEX SPIN', stuntMove: 'sky-orbit' },
    3: { label: 'ABSOLUTE ZERO OVERDRIVE', stuntMove: 'meteor-dive' },
  },
  'scorched-canyon': {
    1: { label: 'CANYON RIDGE SURF', stuntMove: 'no-hand-surf' },
    2: { label: 'SANDSTORM BARREL ROLL', stuntMove: 'rodeo-spin' },
    3: { label: 'SOLAR FLARE DIVE', stuntMove: 'meteor-dive' },
  },
  'neon-highway': {
    1: { label: 'CYBER DRIFT FLIP', stuntMove: 'frontflip-tuck' },
    2: { label: 'HYPERLINK SKY ORBIT', stuntMove: 'sky-orbit' },
    3: { label: 'WARP SPEED SINGULARITY', stuntMove: 'meteor-dive' },
  },
  'magma-core': {
    1: { label: 'OBSIDIAN IGNITION', stuntMove: 'tail-whip' },
    2: { label: 'MAGMA ERUPTION SPIN', stuntMove: 'sky-orbit' },
    3: { label: 'SUPERNOVA METEOR', stuntMove: 'meteor-dive' },
  },
};

export function getSpecialActionDefinition(
  sceneId: SceneId,
  tier: SpeedRingTier,
): SpecialActionDefinition {
  return SPECIAL_ACTIONS_BY_SCENE[sceneId]?.[tier] ?? SPECIAL_ACTIONS_BY_SCENE['pine-valley'][tier];
}

export function getMaxSpecialTokenTier(difficultyId: DifficultyId): SpeedRingTier {
  if (difficultyId === 'easy') return 1;
  if (difficultyId === 'medium') return 2;
  return 3;
}

export function getMaxGoldenRingTier(mode: GameMode, difficultyId: DifficultyId): SpeedRingTier {
  if (mode === 'endless') return 3;
  return getMaxSpecialTokenTier(difficultyId);
}

/**
 * Returns the unlocked stunt move pool for a mode/scene so newer tricks appear
 * progressively from World 2 onward and all 10 tricks rotate in Endless Mode.
 */
export function getStuntMovePool(mode: GameMode, sceneId: SceneId): StuntMoveType[] {
  if (mode === 'endless') {
    return STUNT_MOVES;
  }
  switch (sceneId) {
    case 'pine-valley':
      return ['backflip', 'corkscrew', 'handstand', 'superman'];
    case 'frostbite-peak':
      return ['tail-whip', 'frontflip-tuck', 'backflip', 'corkscrew', 'handstand', 'superman'];
    case 'scorched-canyon':
      return [
        'rodeo-spin',
        'no-hand-surf',
        'tail-whip',
        'frontflip-tuck',
        'backflip',
        'corkscrew',
        'handstand',
        'superman',
      ];
    case 'neon-highway':
      return [
        'sky-orbit',
        'rodeo-spin',
        'no-hand-surf',
        'tail-whip',
        'frontflip-tuck',
        'backflip',
        'corkscrew',
        'handstand',
        'superman',
      ];
    case 'magma-core':
      return [
        'meteor-dive',
        'sky-orbit',
        'rodeo-spin',
        'no-hand-surf',
        'tail-whip',
        'frontflip-tuck',
        'backflip',
        'corkscrew',
        'handstand',
        'superman',
      ];
  }
}
