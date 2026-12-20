export type SceneId =
  | 'pine-valley'
  | 'frostbite-peak'
  | 'scorched-canyon'
  | 'neon-highway'
  | 'magma-core';

export type DifficultyId = 'easy' | 'medium' | 'difficult';

export type VehicleId = 'sled' | 'kart' | 'tube' | 'luge' | 'cart' | 'hover';

export type StickmanColorId = 'red' | 'blue' | 'green' | 'yellow' | 'violet';

export type PowerUpType =
  | 'rocket'
  | 'shield'
  | 'shockwave'
  | 'tornado'
  | 'cryo'
  | 'glider'
  | 'titan';

export type HudLayoutMode = 'bottom-bar' | 'arc-right' | 'arc-left';

export type GameMode = 'level' | 'endless';

export type StuntMoveType =
  | 'backflip'
  | 'corkscrew'
  | 'handstand'
  | 'superman'
  | 'tail-whip'
  | 'frontflip-tuck'
  | 'rodeo-spin'
  | 'no-hand-surf'
  | 'sky-orbit'
  | 'meteor-dive';

export type SurfacePatchKind = 'ice' | 'mud' | 'sand' | 'loose-gravel' | 'oil-slick';

export type ControlState = 'normal' | 'low-friction' | 'slip-slight' | 'slip-serious';

export type OffRoadSurfaceStyle =
  | 'dirt'
  | 'gravel'
  | 'wood-plank'
  | 'rock-ledge'
  | 'snow-pack'
  | 'sand-dune'
  | 'cyber-grid'
  | 'basalt-lava'
  | 'ice-glaze'
  | 'washboard-slip'
  | 'black-ice';

export type RunPhase =
  | 'prelaunch'
  | 'launching'
  | 'running'
  | 'stalling'
  | 'stunt-slowmo'
  | 'ski-jump'
  | 'finished'
  | 'crashed'
  | 'stalled';

export interface SceneDefinition {
  id: SceneId;
  order: number;
  name: string;
  icon: string;
  tagline: string;
  cardGradient: string;
  skyTop: string;
  skyBottom: string;
  fogColor: string;
  roadColor: string;
  roadStripeColor: string;
  edgeColor: string;
  terrainColor: string;
  propColor: string;
  trailPrimaryColor: string;
  trailSecondaryColor: string;
  rutColor: string;
  bermColor: string;
  plankColor: string;
  curveIntensity: number;
  baseFriction: number;
  /** Steepest downhill gradient in degrees (negative value). */
  minSlopeDeg: number;
  /** Steepest uphill gradient in degrees (positive value). */
  maxSlopeDeg: number;
  /** Probability weight when selecting next biome in Endless Mode. */
  endlessWeight: number;
}

export interface DifficultyDefinition {
  id: DifficultyId;
  order: number;
  label: string;
  description: string;
  obstacleDensity: number;
  enemyFrequency: number;
  steepnessScale: number;
  narrowBridgeChance: number;
  badgeColor: string;
}

export interface StickmanColorDefinition {
  id: StickmanColorId;
  label: string;
  hex: string;
  accentHex: string;
}

export interface VehicleDefinition {
  id: VehicleId;
  name: string;
  icon: string;
  description: string;
}

export interface PowerUpDefinition {
  id: PowerUpType;
  name: string;
  shortName: string;
  icon: string;
  description: string;
  color: string;
  bgClass: string;
  borderClass: string;
  durationSec: number;
}

export interface PowerUpSlot {
  type: PowerUpType;
  count: number;
}

export interface SlotAddResult {
  slots: PowerUpSlot[];
  accepted: boolean;
  rejectedReason?: 'slots-full' | 'stack-maxed';
}

export interface SlotConsumeResult {
  slots: PowerUpSlot[];
  usedType: PowerUpType | null;
}

export interface JoystickVector {
  active: boolean;
  steerX: number;
  pitchY: number;
  angleRad: number;
  magnitude: number;
}

export interface PlayerInputState {
  steerX: number;
  pitchY: number;
}

export type TrackEntityKind =
  | 'mystery-single'
  | 'mystery-triple'
  | 'checkpoint'
  | 'biome-portal'
  | 'stunt-token'
  | 'speed-ring'
  | 'special-action-token'
  | 'light-obstacle'
  | 'heavy-obstacle'
  | 'wall-hazard'
  | 'rolling-stone'
  | 'enemy'
  | 'dash-pad'
  | 'jump-ramp'
  | 'friction-patch';

export type SpeedRingTier = 1 | 2 | 3;

export interface TrackEntity {
  id: string;
  kind: TrackEntityKind;
  z: number;
  x: number;
  /** Optional lateral oscillation range for moving boxes & enemies. */
  moveAmp?: number;
  moveSpeed?: number;
  movePhase?: number;
  /** Length along z for pads, ramps, friction patches, and bridges. */
  length?: number;
  /** Width across x. */
  width?: number;
  /** Elevation offset above base road (e.g. high split bridge tokens). */
  yOffset?: number;
  /** Surface type when kind === 'friction-patch'. */
  surface?: SurfacePatchKind;
  /** Stunt move played when collecting kind === 'stunt-token'. */
  stuntMove?: StuntMoveType;
  /** Enemy push offset applied by shockwave/tornado. */
  pushedOffsetX?: number;
  /** Whether this entity has been hit/collected/smashed. */
  consumed?: boolean;
  /** Whether a near-miss bonus has already been awarded for this hazard. */
  nearMissed?: boolean;
  /** Enemy movement scale (e.g. 0.35 during cryo). */
  flung?: boolean;
  flungVx?: number;
  flungVy?: number;
  /** Guaranteed mystery reward kind when kind === 'checkpoint'. */
  checkpointGuaranteedKind?: 'single' | 'triple';
  /** Kilometer milestone label when kind === 'checkpoint'. */
  checkpointKm?: number;
  /** Target scene id when kind === 'biome-portal'. */
  portalSceneId?: SceneId;
  /** Extra upward kick for jump ramps leading onto high sky-decks (+3.6m). */
  highKick?: boolean;
  /** Height in meters for kind === 'wall-hazard' (default 2.2m). */
  wallHeight?: number;
  /** Oncoming roll speed along -z in m/s for kind === 'rolling-stone'. */
  rollSpeed?: number;
  /** Activated once rider approaches within horizon for kind === 'rolling-stone'. */
  rollActive?: boolean;
  /** Accumulated roll angle in radians for 3D rolling rotation. */
  rollAngle?: number;
  /** Speed challenge ring tier (1 = 100+, 2 = 200+, 3 = 300+ km/h). */
  ringTier?: SpeedRingTier;
  /** Special action token tier (1 / 2 / 3) matching ring stage. */
  specialTier?: SpeedRingTier;
  /** Shared theme special token id (special:<sceneId>:tier-<tier>). */
  specialTokenId?: string;
  /** Theme scene id for a special action token. */
  specialSceneId?: SceneId;
  /** True when this speed-ring is a 25s Golden Action Ring carrying a golden action token inside. */
  isActionRing?: boolean;
}

export interface BridgeSection {
  id: string;
  startZ: number;
  endZ: number;
  /** Lane side holding the narrow risk/reward upper bridge. */
  side: -1 | 1;
  centerX: number;
  halfWidth: number;
  elevation: number;
  /** Platform height tier: 1 = mid ledge (+1.8m), 2 = high sky-deck (+3.6m). */
  tier?: 1 | 2;
  /** Optional custom deck color for visual tier contrast. */
  deckColor?: string;
  /** Whether the lower road lacks guardrails on the cliff edge. */
  unguardedSide?: -1 | 1;
}

export interface SurfaceZone {
  startZ: number;
  endZ: number;
  style: OffRoadSurfaceStyle;
}

export interface WidthZone {
  startZ: number;
  endZ: number;
  targetHalfWidth: number;
}

export interface RoadPathSample {
  centerX: number;
  dxDz: number;
  curvature: number;
  halfWidth: number;
  surfaceStyle: OffRoadSurfaceStyle;
}

export interface SlopeWave {
  startZ: number;
  endZ: number;
  sceneId: SceneId;
  /** Sinusoidal harmonic amplitudes for smooth natural terrain elevation. */
  amp1: number;
  freq1: number;
  phase1: number;
  amp2: number;
  freq2: number;
  phase2: number;
  minSlopeDeg: number;
  maxSlopeDeg: number;
  /** Horizontal off-road curve harmonics (0 keeps track straight for tests). */
  curveAmp1?: number;
  curveFreq1?: number;
  curvePhase1?: number;
  curveAmp2?: number;
  curveFreq2?: number;
  curvePhase2?: number;
  /** Organic trail width variation. */
  widthAmp?: number;
  widthFreq?: number;
  widthPhase?: number;
  /** Dramatic wide clearing / narrow bottleneck zones along the chunk. */
  widthZones?: WidthZone[];
  /** Alternating off-road terrain surface zones along the chunk. */
  surfaceZones?: SurfaceZone[];
}

export interface TrackChunk {
  index: number;
  sceneId: SceneId;
  startZ: number;
  endZ: number;
  wave: SlopeWave;
  entities: TrackEntity[];
  bridges: BridgeSection[];
}

export interface CourseTrack {
  mode: GameMode;
  difficultyId: DifficultyId;
  totalDistanceM: number | null;
  seed: number;
  chunks: TrackChunk[];
  entities: TrackEntity[];
  bridges: BridgeSection[];
  stuntTokens: Array<{ id: string; z: number }>;
  unlockedEndlessScenes: SceneId[];
}

export type EffectEventType =
  | 'powerup-rocket'
  | 'powerup-shield'
  | 'shield-break'
  | 'powerup-shockwave'
  | 'powerup-tornado'
  | 'tornado-end'
  | 'powerup-cryo'
  | 'powerup-glider'
  | 'powerup-titan'
  | 'titan-smash'
  | 'super-powerup'
  | 'biome-portal'
  | 'dash-pad'
  | 'jump-ramp'
  | 'land'
  | 'light-smash'
  | 'heavy-smash'
  | 'near-miss'
  | 'stunt-start'
  | 'slot-full'
  | 'stall-rescue'
  | 'ice-slide'
  | 'mud-drag'
  | 'ski-jump-launch'
  | 'checkpoint'
  | 'skid-slight'
  | 'skid-serious'
  | 'speed-ring-enter'
  | 'speed-ring-exit'
  | 'speed-ring-end'
  | 'special-token';

export interface EffectEvent {
  id: number;
  type: EffectEventType;
  time: number;
  x: number;
  y: number;
  z: number;
  label?: string;
}

export interface PendingMysteryBox {
  entityId: string;
  kind: 'single' | 'triple';
}

export interface ActiveRunState {
  phase: RunPhase;
  mode: GameMode;
  sceneId: SceneId;
  difficultyId: DifficultyId;
  elapsedTime: number;
  simTime: number;
  /** Forward distance in meters. */
  z: number;
  /** Lateral offset from road center in meters. */
  x: number;
  /** Height offset above base road elevation in meters. */
  y: number;
  /** Longitudinal speed in m/s (1 m/s = 3.6 km/h). */
  speed: number;
  vx: number;
  vy: number;
  airborne: boolean;
  slopeDeg: number;
  currentSurface: SurfacePatchKind | 'road';
  onHighBridge: boolean;
  steerVisual: number;
  pitchVisual: number;
  spinAngle: number;
  /** Active power-up timers in seconds. */
  rocketTimer: number;
  shieldTimer: number;
  hasShield: boolean;
  shieldHits: number;
  tornadoTimer: number;
  cryoTimer: number;
  gliderTimer: number;
  titanTimer: number;
  shockwavePulseTimer: number;
  invulnTimer: number;
  /** Super Power-Up active flags (triggered by 3× same power-up within 1.0s). */
  superRocket: boolean;
  superShield: boolean;
  superShockwave: boolean;
  superTornado: boolean;
  superCryo: boolean;
  superGlider: boolean;
  superTitan: boolean;
  superFlashTimer: number;
  lastActiveSuperType: PowerUpType | null;
  powerUpTapHistory: Partial<Record<PowerUpType, number[]>>;
  /** Stall recovery timer (2.5s window at 0 km/h). */
  stallTimer: number;
  /** Slow-motion stunt cutaway state. */
  stuntTimer: number;
  stuntDuration: number;
  activeStuntMove: StuntMoveType | null;
  completedStuntIds: string[];
  runCollectedStuntIds: string[];
  /** Yellow Magic Speed Challenge Ring state (100 / 200 / 300+ km/h). */
  speedRingTier: 0 | SpeedRingTier;
  speedRingTimer: number;
  speedRingElapsed: number;
  speedRingTokenSpawned: boolean;
  speedRingTokenSpawnAt: number;
  speedRingSpawnCheckTimer: number;
  speedRingSpawnMisses: number;
  /** Special Action Token / Star tracking. */
  runSpecialStars: number;
  runSpecialTierCounts: Record<SpeedRingTier, number>;
  runCollectedSpecialTiers: SpeedRingTier[];
  runCollectedSpecialTokenIds: string[];
  completedSpecialTokenIds: string[];
  activeSpecialActionLabel: string | null;
  activeSpecialActionTier: 0 | SpeedRingTier;
  goldenChallengeCompleted: boolean;
  runHighestSpeedRingTier: 0 | SpeedRingTier;
  /** Power-up tray (max 3 slots, max 5 each). */
  slots: PowerUpSlot[];
  pendingMysteryBox: PendingMysteryBox | null;
  /** Pre-launch oscillating (?) target X coordinate. */
  prelaunchTargetX: number;
  /** Realistic slingshot spring launch & recoil state. */
  slingshotPullRatio: number;
  slingshotAimX: number;
  slingshotLaunchTargetSpeed: number;
  slingshotLaunchTargetVx: number;
  slingshotLaunchDistance: number;
  launchReleaseTime: number;
  /** Live horizontal trail curvature at current z. */
  roadCurvature: number;
  /** Active off-road trail surface style under rider. */
  roadSurfaceStyle: OffRoadSurfaceStyle;
  /** Grip / control loss feedback state driven by road & patch surfaces. */
  controlState: ControlState;
  /** Visual fishtail yaw angle induced by slight/serious loss of control. */
  skidYawOffset: number;
  /** Extra fun metrics & scoring. */
  score: number;
  nearMissCombo: number;
  nearMissDecayTimer: number;
  airTimeAccum: number;
  /** Finish-line ski-jump result (Level Mode). */
  skiJumpStartZ: number;
  skiJumpDistanceM: number;
  skiJumpMultiplier: number;
  /** Queued effect events emitted during simulation. */
  nextEventId: number;
  pendingEffects: EffectEvent[];
  lastToast: { text: string; tone: 'gold' | 'cyan' | 'rose' | 'emerald'; until: number } | null;
  crashReason: 'heavy-obstacle' | 'enemy' | 'cliff' | 'stall' | 'wall' | 'rolling-stone' | null;
}

export interface SlingshotProgressData {
  unlockedCourses: Record<string, boolean>;
  completedCourses: Record<string, boolean>;
  courseBestScores: Record<string, number>;
  collectedStuntIds: string[];
  collectedSpecialTokenIds?: string[];
  endlessBestDistance: Record<string, number>;
}

export interface SlingshotPreferencesData {
  stickmanColor: StickmanColorId;
  vehicleId: VehicleId;
  hudLayout: HudLayoutMode;
  soundEnabled?: boolean;
}

export function makeCourseKey(sceneId: SceneId, difficultyId: DifficultyId): string {
  return `${sceneId}:${difficultyId}`;
}

export function makeSpecialTokenId(sceneId: SceneId, tier: SpeedRingTier): string {
  return `special:${sceneId}:tier-${tier}`;
}
