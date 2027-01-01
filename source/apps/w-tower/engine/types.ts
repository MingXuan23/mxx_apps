export type StoneType =
  | 'general'
  | 'fire'
  | 'ice'
  | 'void'
  | 'time'
  | 'earth'
  | 'electric'
  | 'soul';

export type ElementalStoneType = Exclude<StoneType, 'general'>;

export type StoneBranch = 'A' | 'B';

export type TowerSide = 'left' | 'center' | 'right';

export type EnemyFamily = 'slime' | 'skeleton' | 'goblin' | 'dragon';

export type BossId =
  | 'king-gelatin'
  | 'acid-matriarch'
  | 'bone-general'
  | 'lich-overseer'
  | 'goblin-alchemist'
  | 'scrap-bombardier'
  | 'elder-drake'
  | 'storm-wyrm';

export type ChallengeTier = 'campaign' | 'easy' | 'medium' | 'hard';

export type RelicId =
  | 'ember-crown'
  | 'frost-prism'
  | 'chrono-gear'
  | 'soul-lantern'
  | 'twin-core'
  | 'alchemy-magnet'
  | 'thorn-bastion'
  | 'execution-sigil';

export type GamePhase =
  | 'title'
  | 'wave-briefing'
  | 'playing'
  | 'challenge-reward'
  | 'reward'
  | 'tower-pick'
  | 'victory'
  | 'gameover'
  | 'paused';

export type WaveStage =
  | 'phase1-standard'
  | 'phase1-clear-gate'
  | 'elite-prep'
  | 'phase2-elite'
  | 'boss-prep'
  | 'boss-active';

export interface StoneInstance {
  id: string;
  type: StoneType;
  tier: number; // 1..7
  /** Double-tapped outer hex lock so Magic Books will never consume this stone. */
  locked?: boolean;
}

export interface HexAbsorbAnim {
  id: string;
  fromSlot: number;
  stone: StoneInstance;
  progress: number; // 0..1
  color: string;
}

export interface EquippedMagicBook {
  bookId: string;
  level: number; // 1..5
  storedCharges: number; // 0..3
  castsAtCurrentLevel: number; // 0..3 (3 unlocks Upgrade)
  totalCasts: number;
  cooldown: number;
  maxCooldown: number;
  autoCollect: boolean; // Endless toggle (defaults false)
  burstRemaining: number; // Auto-release count on Upgrade
  burstTimer: number;
}

export interface HexArrayState {
  /** 6 outer ring slots; index 0 is 12 o'clock, index 5 is 10 o'clock (anchor / first fill). */
  slots: (StoneInstance | null)[];
  /** Current primary active pointer slot (0..5), steps clockwise every 1.5s. */
  activeSlot: number;
  /** Per-tower simultaneous active pointers: 1, 2 (180°), or 3 (120°). */
  pointerCount: 1 | 2 | 3;
  /** Seconds remaining until next 1.5s absorption tick (pauses while tower is stunned). */
  rotationTimer: number;
  rotationInterval: number;
  /** Last absorbed stone echoed inside Center Hex. */
  lastAbsorbed: { stone: StoneInstance; pulse: number } | null;
  /** Active outer-slot -> Center Hex energy absorption beams. */
  absorbAnims: HexAbsorbAnim[];
  mergeCooldown: number;
  maxMergeCooldown: number;
  /** Visual merge burst pulse (0..1 decaying). */
  mergePulse: number;
  /** Slot landing glow pop pulse (0..1 decaying). */
  lastLandedSlot: { slot: number; pulse: number } | null;
  /** Outer slot indices highlighted as merge-ready pairs. */
  mergeableSlots: number[];
}

export type GeneralAttackEffect = 'split-shot' | 'pierce-lance' | 'nova-burst';

export interface TowerBuffState {
  tier: number;
  stacks: number; // 1..3
  attackEffect: GeneralAttackEffect;
  fireRateMult: number;
  damageMult: number;
  rangeMult: number;
  critChance: number;
  remaining: number;
  duration: number;
}

export interface TowerCapstoneWindow {
  type: ElementalStoneType;
  remaining: number;
  sourceTower: TowerSide;
}

export interface QueuedSpellAttack {
  id: string;
  stoneType: StoneType;
  effectiveTier: number;
  branch: StoneBranch | null;
  powerScale: number;
  isSecondaryEcho: boolean;
}

export interface WizardTowerUpgrades {
  level: number;
  bonusPower: number;
  fireRateBonus: number;
  critBonus: number;
  spellPowerMult: number;
}

export interface TowerState {
  side: TowerSide;
  unlocked: boolean;
  hp: number;
  maxHp: number;
  shield: number;
  shieldRemaining: number;
  /** Independent per-wizard upgrades (Wall is shared across towers). */
  upgrades: WizardTowerUpgrades;
  /** Basic-attack stun remaining (seconds). 1.5s/space or 9.0s cross-tower. */
  stunRemaining: number;
  /** Time Stone stun buffer (max 6s). Incoming stun drains this first. */
  stunBuffer: number;
  /** Total stun ring revolution is 1.5s. */
  attackTimer: number;
  /** Cast anticipation visual timer (0.15s). */
  castAnim: number;
  /** Active Time Stone rotation speed boost remaining (seconds). */
  rotationHasteRemaining: number;
  /** Legacy compatibility timer (kept 0 in v2.0). */
  freeActionRemaining: number;
  /** Next N attacks accelerated by Time Stone (2.2x speed). */
  hastedAttacksRemaining: number;
  /** Pending spell attacks converting this wizard's next attacks (max 5; 6th releases 1st directly). */
  queuedSpellAttacks: QueuedSpellAttack[];
  /** Temporary General stone buff. */
  tempBuff: TowerBuffState | null;
  /** Active T7 Capstone window for cross-tower synergy & basic-attack override. */
  capstoneWindow: TowerCapstoneWindow | null;
  /** Recent damage taken ledger for Time Rewind. */
  recentDamage: { time: number; amount: number }[];
  /** Visual damage flash (seconds). */
  hitFlash: number;
  hex: HexArrayState;
}

export interface OverflowStone {
  stone: StoneInstance;
  remaining: number;
  duration: number;
}

export interface PendingAutoStone {
  stone: StoneInstance;
  remaining: number; // 9.0s max
  duration: number;
}

export interface AutoStoneGeneratorState {
  /** Permanent interval (seconds) unlocked by high-tier Magic Books, null if none. */
  permanentInterval: number | null;
  /** Temporary auto-stone gen buff remaining (seconds). */
  tempRemaining: number;
  /** Temporary interval (seconds). */
  tempInterval: number;
  /** Countdown timer to next spawn; pauses while pendingOrb exists. */
  timer: number;
  /** Max 1 collectible orb waiting for player tap (9s decay). */
  pendingOrb: PendingAutoStone | null;
}

export interface StoneQueueState {
  /** Safe 6-slot queue when 2+ towers unlocked (never decays inside). */
  slots: StoneInstance[];
  maxSlots: number;
  /** Smart auto-feed destination ('auto' fills lowest-filled tower, or pins L/MID/R). */
  autoFeedTarget: 'auto' | TowerSide;
  /** Overflow stones exceeding capacity (3s decay). */
  overflow: OverflowStone[];
  /** Collectible auto-generated stone system (only active with buffs/books). */
  autoGen: AutoStoneGeneratorState;
}

export interface StoneUnlockState {
  unlocked: boolean;
  unlockedTier: number; // 1..7 (General starts at 1, upgrades/drops apply directly)
  branch: StoneBranch | null; // Irreversible once chosen at T4
}

export interface PermanentBuffs {
  bonusPower: number;
  firePower: number;
  soulPower: number;
  bossDamage: number;
  armorShred: number;
  fireRateBonus: number; // e.g. 0.04 = +4%
  slowBonus: number;
  maxWallHpBonus: number;
  summonCapBonus: number;
  mergeCooldownReduction: number; // e.g. 0.08 = -8%
}

export type EnemyArchetype =
  | 'slime-blob'
  | 'slime-mini'
  | 'slime-acid'
  | 'slime-elite'
  | 'skel-rusher'
  | 'skel-shield'
  | 'skel-elite'
  | 'gob-raider'
  | 'gob-sapper'
  | 'gob-elite'
  | 'drag-drake'
  | 'drag-whelp'
  | 'drag-elite';

export interface EnemyEntity {
  id: string;
  family: EnemyFamily;
  archetype: EnemyArchetype;
  isElite: boolean;
  isBoss: false;
  /** Special Stone-Carrier enemy drops this exact elemental stone on death. */
  carriedStone: ElementalStoneType | null;
  x: number;
  y: number;
  vx: number;
  speed: number;
  hp: number;
  maxHp: number;
  shield: number;
  damage: number;
  attackCooldown: number;
  radius: number;
  animTime: number;
  hitFlash: number;
  critFlash: number;
  slowRemaining: number;
  slowFactor: number;
  freezeRemaining: number;
  stunRemaining: number;
  hasteRemaining: number;
  burnRemaining: number;
  burnDps: number;
  riftRemaining: number; // +dmg taken
  riftBonus: number;
  armor: number;
  phaseOffset: number;
  /** Elements that have damaged this enemy (so 'kill with Fire' counts even if not last hit). */
  damagedByElements: StoneType[];
  /** Soul Mark duration (allies prioritize & deal +60% damage). */
  soulMarkRemaining: number;
  /** Conditional Elite ability state (triggers once at ≤10% HP or reaching Wall). */
  eliteSkillUsed?: boolean;
  eliteSkillFlash?: number;
}

export interface BossHexState {
  stones: (ElementalStoneType | null)[]; // 6 outer hex sockets orbiting the Boss
  activeSlot: number; // 0..5
  rotationTimer: number;
  rotationInterval: number;
  ultraCharges: number; // 0..3 -> triggers Boss Ultra at 3!
  absorbAnim: { fromSlot: number; stone: ElementalStoneType; color: string; progress: number } | null;
}

export interface BossEntity {
  id: string;
  bossId: BossId;
  name: string;
  family: EnemyFamily;
  isBoss: true;
  bossHex: BossHexState;
  x: number;
  y: number;
  targetY: number;
  hp: number;
  maxHp: number;
  shield: number;
  armor: number;
  animTime: number;
  hitFlash: number;
  critFlash: number;
  entranceRemaining: number; // 1.5s entrance
  abilityTimer: number;
  abilityCooldown: number;
  telegraphRemaining: number; // 1.5s warning before casting
  telegraphLabel: string;
  freezeRemaining: number;
  slowRemaining: number;
  slowFactor: number;
  burnRemaining: number;
  burnDps: number;
  riftRemaining: number;
  riftBonus: number;
  weaknessLabel: string;
  isWaveBoss: boolean;
  damagedByElements: StoneType[];
  soulMarkRemaining: number;
}

export type CombatTarget = EnemyEntity | BossEntity;

export interface SummonEntity {
  id: string;
  kind: 'skeleton' | 'knight' | 'wraith';
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  damage: number;
  speed: number;
  explodeOnDeath: boolean;
  lightningAura: boolean;
  burnAura: boolean;
  attackTimer: number;
  animTime: number;
}

export interface ProjectileEntity {
  id: string;
  fromTower: TowerSide;
  kind: 'bolt' | 'fireball' | 'frost' | 'void' | 'boulder' | 'lightning' | 'soul' | 'mortar' | 'acid';
  x: number;
  y: number;
  targetId?: string;
  targetX: number;
  targetY: number;
  speed: number;
  damage: number;
  aoeRadius: number;
  color: string;
  isEnemyProjectile?: boolean;
  damageSource?: StoneType | 'basic' | 'single-target';
  isCrit?: boolean;
  piercing?: boolean;
  hitIds?: string[];
  stoneTier?: number;
  branch?: StoneBranch | null;
}

export interface FloorScar {
  id: string;
  kind: 'scorch' | 'frost' | 'crack' | 'corrosive' | 'void' | 'molten';
  x: number;
  y: number;
  radius: number;
  remaining: number;
  duration: number;
  dps?: number; // for molten (player) or corrosive (enemy)
  isEnemy?: boolean;
}

export interface ParticleEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
  additive?: boolean;
}

export interface LightningArc {
  points: { x: number; y: number }[];
  color: string;
  life: number;
  maxLife: number;
  width: number;
}

export interface FloatingText {
  id: string;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
}

export type ChallengeKind =
  | 'kill-element'
  | 'kill-elites'
  | 'merge-stones'
  | 'trigger-books'
  | 'cast-stones'
  | 'deal-boss-dmg'
  | 'collect-stones';

export interface ChallengeState {
  id: string;
  tier: ChallengeTier;
  kind: ChallengeKind;
  element?: StoneType;
  label: string;
  progress: number;
  target: number;
  completed: boolean;
  claimed: boolean;
}

export interface GroundStoneDrop {
  id: string;
  stone: StoneInstance;
  x: number;
  y: number;
  vx: number;
  vy: number;
  groundY: number;
  age: number;
  maxAutoCollectAge: number;
}

export interface FlyingStoneAnim {
  id: string;
  stone: StoneInstance;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  ctrlX: number;
  ctrlY: number;
  progress: number; // 0..1
  duration: number;
  destKind: 'tower' | 'queue';
  destTower?: TowerSide;
  destSlot?: number;
}

export interface ToastNotification {
  id: string;
  message: string;
  remaining: number;
  duration: number;
  tone: 'warning' | 'info' | 'success' | 'danger';
}

export interface RewardOption {
  id: string;
  kind:
    | 'unlock-stone'
    | 'upgrade-tier'
    | 'upgrade-branch'
    | 'unlock-book'
    | 'unlock-relic'
    | 'upgrade-pointers'
    | 'bonus-stones'
    | 'bonus-wall'
    | 'bonus-power'
    | 'bonus-autogen'
    | 'bonus-firerate';
  title: string;
  subtitle: string;
  accentColor: string;
  badgeText?: string;
  stoneType?: ElementalStoneType;
  nextTier?: number;
  branch?: StoneBranch;
  bookId?: string;
  relicId?: RelicId;
  recipeStones?: StoneType[];
  targetTower?: TowerSide;
  /** True when unlocking/upgrading a Stone or Magic Book requires spending 1 initial stone. */
  requiresStoneCost?: boolean;
}

export interface WallState {
  hp: number;
  maxHp: number;
  shield: number;
  shieldRemaining: number;
  reflectRatio: number; // from Earth Fortress / Aegis
  defenseBonus: number; // from Ice Permafrost
  knockbackCharges: number; // from Earth queued attack (triggers when enemy enters Wall area)
  knockbackPower: number; // strongest Earth tier/branch power for shockwave
  knockbackCooldown: number; // 3.0s cooldown after knockback fires (still stackable while cooling down)
  hitFlash: number;
  recentDamage: { time: number; amount: number }[];
}

export interface SimulationEvents {
  sfx: string[];
  bossEntered: BossId | null;
  bookTriggered: { bookId: string; tower: TowerSide } | null;
  stoneMerged: { tower: TowerSide; tier: number } | null;
  branchLocked: { stone: ElementalStoneType; branch: StoneBranch } | null;
  bossDefeated: BossId | null;
  waveCleared: number | null;
  gameOver: boolean;
}

export interface GameState {
  phase: GamePhase;
  previousPhase: GamePhase;
  wave: number;
  isEndless: boolean;
  time: number;
  score: number;
  seed: number;
  nextId: number;

  /** Wave progression & family rotation. */
  family: EnemyFamily;
  familyHistory: EnemyFamily[];
  waveStage: WaveStage;
  waveHalfDuration: number; // 30s Campaign; 30, 45, 60, 75, 90 Endless
  waveStageElapsed: number;
  waveProgress: number; // 0..1
  waveSpawnedCount: number;
  waveTargetCount: number;
  spawnTimer: number;
  subWaveIndex: number;
  prepCountdown: number | null; // 15s countdown for Endless Elite prep & Boss prep
  waveBossSpawned: boolean;
  waveBossDefeated: boolean;
  /** Pre-rolled Boss ID for the current wave so players can inspect Boss Info anytime. */
  upcomingBossId: BossId | null;
  /** Endless 60s boss overlap timer; null when not active. */
  endlessBossTimer: number | null;
  eliteThreshold: number; // 0.5 Campaign; 0.30 -> 0.15 -> 0.05 Endless

  /** Wave 1 selectable starter stones & newly unlocked stone announcement. */
  starterChoices: ElementalStoneType[];
  selectedStarterStone: ElementalStoneType | null;
  newlyUnlockedStone: ElementalStoneType | null;

  /** Shared Stone Wall & 3 Wizard Towers. */
  wall: WallState;
  towers: Record<TowerSide, TowerState>;

  /** Stone Queue & Collectible Auto-Gen Orb. */
  queue: StoneQueueState;

  /** Stone unlocks, tier caps, branches, 3 Equipped Magic Books & Roguelike Relics. */
  stoneUnlocks: Record<StoneType, StoneUnlockState>;
  unlockedBooks: string[];
  equippedBooks: (EquippedMagicBook | null)[];
  pendingBookReplaceId: string | null;
  relics: RelicId[];
  rotateCount: number;
  gameSpeed: 1 | 2;
  permBuffs: PermanentBuffs;

  /** Active battlefield entities. */
  enemies: EnemyEntity[];
  bosses: BossEntity[];
  summons: SummonEntity[];
  projectiles: ProjectileEntity[];
  scars: FloorScar[];
  particles: ParticleEntity[];
  arcs: LightningArc[];
  floatingTexts: FloatingText[];
  groundDrops: GroundStoneDrop[];
  flyingStones: FlyingStoneAnim[];

  /** Challenges & Reward Modal queue. */
  challenges: ChallengeState[];
  /** Completed challenge IDs waiting to immediately show the Challenge Complete Modal! */
  pendingChallengeIds: string[];
  rewardQueueCount: number;
  rewardOptions: RewardOption[];
  pendingTowerChoice: boolean;
  /** Tracked pending wave transition after reward closes. */
  pendingNextWave: boolean;
  pendingEnterEndless: boolean;

  /** Juice & UI feedback. */
  hitstop: number;
  shakeTime: number;
  shakeMag: number;
  shakeAxis: 'both' | 'y';
  toasts: ToastNotification[];

  /** Run stats for result & codex. */
  stats: {
    kills: number;
    elitesKilled: number;
    bossesDefeated: number;
    merges: number;
    booksCast: number;
    stonesCast: number;
    maxTierMerged: number;
  };

  /** Ephemeral per-step events drained by WTowerApp. */
  events: SimulationEvents;

  /** Global enemy time stop (Temporal Paradox). */
  enemyTimeStopRemaining: number;
  /** Global soul kill-conversion aura remaining. */
  soulConversionAuraRemaining: number;
  /** Global boss damage shield/buff tracker. */
  crossTowerCapstonesTriggered: number;
}

export interface ActiveRunSnapshot {
  version: number;
  wave: number;
  isEndless: boolean;
  score: number;
  familyHistory: EnemyFamily[];
  wall: WallState;
  towers: Record<TowerSide, TowerState>;
  queue: StoneQueueState;
  stoneUnlocks: Record<StoneType, StoneUnlockState>;
  unlockedBooks: string[];
  equippedBooks?: (EquippedMagicBook | null)[];
  relics?: RelicId[];
  permBuffs: PermanentBuffs;
  stats: GameState['stats'];
}

export interface WTowerProfile {
  bestEndlessWave: number;
  highestScore: number;
  campaignClears: number;
  totalRuns: number;
  totalBossesDefeated: number;
  totalMerges: number;
  totalBooksCast: number;
}

export interface WTowerCodex {
  stones: StoneType[];
  branches: Partial<Record<ElementalStoneType, StoneBranch[]>>;
  books: string[];
  bosses: BossId[];
}

export interface WTowerSettings {
  sfxEnabled: boolean;
  bgmEnabled: boolean;
  screenShake: boolean;
  longPressPausesWave: boolean;
  tutorialSeen: boolean;
}
