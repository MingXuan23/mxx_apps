/**
 * Shared TypeScript contracts for R Wizard (`r-wizard`) v3.0.
 * Simplified permanent items with 0–4 colored directional edges,
 * Element + Number (0–9) slot machine, Same-Element & Chaos priority (6 damage types),
 * Overload Bar + Paid Extra Draft Picks, Stage Shop, Special Rooms & Prep-only Grid.
 */

export type GridCoord1 = readonly [row: 1 | 2 | 3 | 4 | 5, col: 1 | 2 | 3 | 4 | 5];
export type GridCoord0 = readonly [row: 0 | 1 | 2 | 3 | 4, col: 0 | 1 | 2 | 3 | 4];

export type GridSlotRef =
  | { zone: 'active'; row: number; col: number }
  | { zone: 'standby'; index: number };

export type ItemCategory = 'fire' | 'ice' | 'electric' | 'earth' | 'general';
export type SpellElement = 'general' | 'fire' | 'ice' | 'electric' | 'earth';
/** 6 distinct damage types. Chaos always bypasses enemy shield and hits HP directly. */
export type DamageType = SpellElement | 'chaos';
export type ItemRarity = 1 | 2 | 3 | 4 | 5;
export type SpellTier = 'normal' | 'rare' | 'ultra';

export type EdgeDirection = 'top' | 'right' | 'bottom' | 'left';
export type EdgeRequirement =
  | 'fire'
  | 'ice'
  | 'electric'
  | 'earth'
  | 'general'
  | 'any'
  | 'different';

export type ItemEdgeEffect =
  | { kind: 'power_flat'; value: number }
  | { kind: 'defence_flat'; value: number }
  | { kind: 'max_hp_flat'; value: number }
  | { kind: 'mana_flat'; value: number }
  | { kind: 'element_dmg_pct'; element: SpellElement | 'all'; value: number }
  | { kind: 'overload_gain_pct'; value: number }
  | { kind: 'shield_on_cast_pct'; value: number }
  | { kind: 'heal_on_cast_pct'; value: number }
  | { kind: 'min_roll_bonus'; element: SpellElement; value: number };

export interface ItemEdgeSlot {
  dir: EdgeDirection;
  requires: EdgeRequirement;
  bonusSummary: string;
  effect: ItemEdgeEffect;
}

export interface ItemPassive {
  power?: number;
  /** T3–T5 percentage power bonus (applied on top of flat power). */
  powerPct?: number;
  defence?: number;
  /** T3–T5 percentage defence bonus (applied on top of flat defence). */
  defencePct?: number;
  maxHp?: number;
  /** T3–T5 percentage Max HP bonus (applied on top of flat Max HP). */
  maxHpPct?: number;
  critChance?: number;
  /** ONLY General items unlock extra slot reels (max 5). */
  extraReels?: number;
  /** ONLY General T3–T5 items activate Chaos (3/4/5 different categories). */
  enablesChaos?: boolean;
  /** Extra choices shown in Item Selection (3 default, max 5). */
  extraDraftChoices?: number;
  /** Makes the 2nd pick in Item Selection free as well. */
  freeSecondDraftPick?: boolean;
  /** Makes the 1st item in every Stage Shop free. */
  freeFirstShopItem?: boolean;
  /** Min–max roll bounds for a specific element (highest min & highest max win). */
  rollRange?: { element: SpellElement; min: number; max: number };
  /** T3+ Fire: bonus % of enemy Max HP dealt on Fire spell. */
  bonusEnemyMaxHpDmgPct?: number;
  /** T3+ Electric: bonus % of enemy Remaining HP dealt on Electric spell. */
  bonusEnemyCurrentHpDmgPct?: number;
  /** T3+ Earth: bonus % of Wizard's current Shield dealt as Earth DMG. */
  shieldDmgPct?: number;
  /** T3+ Ice: % chance to dodge incoming enemy damage (capped 55%). */
  dodgeChancePct?: number;
  /** General T4/T5 Phoenix: flat additive mana limit bonus. */
  manaLimitBonus?: number;
  /** General T4/T5 Phoenix: once per run, destroy this item & revive with this % Max HP. */
  reviveOnDeathPct?: number;
}

export type SameElementOverrideKey =
  | 'fire_2_burn_splash'
  | 'ice_3_freeze_shield'
  | 'electric_2_chain_all_mark'
  | 'earth_2_shield_slam';

export type SacrificeUltraKey =
  | 'fire_super_burn'
  | 'ice_absolute_zero'
  | 'electric_overload_storm'
  | 'earth_cataclysm'
  | 'chaos_crown_burst';

export type ExactNumberAction =
  | 'double_cast'
  | 'chill_all_and_shield'
  | 'auto_crit_and_chain'
  | 'double_shield';

export type ItemSpecial =
  | {
      kind: 'on_same_element_cast';
      element: SpellElement;
      healMaxHpPct?: number;
      shieldMaxHpPct?: number;
      bonusStones?: number;
      summary: string;
    }
  | {
      kind: 'on_diff_element_cast';
      excludeElement: SpellElement;
      shieldMaxHpPct?: number;
      healMaxHpPct?: number;
      applyBurnAll?: number;
      applyMarkPrimary?: boolean;
      summary: string;
    }
  | {
      kind: 'on_zero_roll';
      shieldMaxHpPct?: number;
      bonusStones?: number;
      chaosDmgPct?: number;
      overloadGain?: number;
      summary: string;
    }
  | {
      kind: 'on_exact_number';
      element: SpellElement;
      targetNumber: number;
      action: ExactNumberAction;
      summary: string;
    }
  | {
      kind: 'same_element_override';
      element: SpellElement;
      matchCount: 2 | 3 | 4 | 5;
      overrideKey: SameElementOverrideKey;
      summary: string;
    }
  | {
      kind: 'sacrifice_ultra';
      triggerElement: SpellElement | 'chaos';
      maxSacrificeTier: 3;
      ultraKey: SacrificeUltraKey;
      summary: string;
    }
  | {
      kind: 'on_hp_below';
      thresholdPct: 10 | 20 | 30;
      permPower?: number;
      permMaxHp?: number;
      permDefence?: number;
      shieldMaxHpPct?: number;
      enemyMaxHpDmgPct?: number;
      summary: string;
    }
  | {
      kind: 'on_spell_destroy';
      element: SpellElement | 'any';
      requireRareOrUltra?: boolean;
      requireUltra?: boolean;
      permPower?: number;
      permDefence?: number;
      permManaLimit?: number;
      healMaxHpPct?: number;
      summary: string;
    }
  | {
      kind: 'on_element_buff_3r';
      element: SpellElement;
      dodge100Next?: boolean;
      damageReducePct?: number;
      elementDmgBoostPct?: number;
      reflectPct?: number;
      summary: string;
    }
  | {
      kind: 'chaos_orb';
      chargeRounds: 2 | 3 | 4;
      orbElement?: DamageType;
      summary: string;
    };

export interface ItemSideEffect {
  /** Negative % dmg penalty to an element (e.g. -30 = -30% Ice DMG). */
  reduceElementDmgPct?: { element: SpellElement; pct: number };
  /** Forces Crit Chance to 0% while equipped (high-power tradeoff items). */
  lockCritToZero?: boolean;
  /** Human-readable debuff summary shown in selection / details UI. */
  summary: string;
}

export interface ItemDefinition {
  id: string;
  name: string;
  shortTag: string;
  category: ItemCategory;
  tier: ItemRarity;
  salvageValue: number;
  /** If true, item only appears in loot/shop/forge after Phoenix Aegis (T4) was used. */
  requiresUsedReviveT4?: boolean;
  reforgeCost: number;
  shopCost: number;
  maxStacks?: number;
  stackBonus?: string;
  passive: ItemPassive;
  special?: ItemSpecial;
  /** Only T3–T5 powerful items carry side effects / debuffs. */
  sideEffect?: ItemSideEffect;
  /** 0–4 fixed colored directional edges (top/right/bottom/left). */
  edges?: readonly ItemEdgeSlot[];
  effectSummary: string;
  reforgeBonus: string;
}

export interface GridItemInstance {
  uid: string;
  itemId: string;
  stacks: number;
  reforged: boolean;
}

export type SpellTarget = 'single' | 'two' | 'three' | 'all' | 'self';
export type SpellStatusType = 'burn' | 'chill' | 'freeze' | 'marked' | 'shield' | 'heal';
export type ReactionType =
  | 'thermal_shock'
  | 'overload'
  | 'superconduct'
  | 'magma_quake'
  | 'permafrost_wall'
  | 'magnet_pulse';

export interface SpellDefinition {
  id: string;
  name: string;
  shortTag: string;
  element: SpellElement;
  tier: SpellTier;
  target: SpellTarget;
  /** Base % of effective Wizard Power (before rolled number). */
  basePowerPct: number;
  /** Add-on % of effective Wizard Power per rolled number (1–9). */
  perNumberPowerPct: number;
  /** Secondary effect scaling (shield % Max HP, heal % Max HP, burn stacks, stones). */
  baseShieldPct?: number;
  perNumberShieldPct?: number;
  baseHealPct?: number;
  perNumberHealPct?: number;
  baseBurnStacks?: number;
  baseStones?: number;
  perNumberStones?: number;
  baseOverload?: number;
  statuses?: SpellStatusType[];
  effectSummary: string;
  vfxCue: string;
}

export interface ReactionDefinition {
  id: ReactionType;
  name: string;
  elements: readonly [Exclude<SpellElement, 'general'>, Exclude<SpellElement, 'general'>];
  shortTag: string;
  damageType: DamageType;
  bonusPowerPct: number;
  summary: string;
}

export interface ChaosTierDefinition {
  tier: 3 | 4 | 5;
  name: string;
  multiplier: number;
  bypassesShield: boolean;
  keepsStrongestEffect: boolean;
  stripsWizardDebuffsForDouble: boolean;
  summary: string;
}

export type EnemyRank = 'normal' | 'elite' | 'boss';
export type BiomeId = 'courtyard' | 'frostspire' | 'astral_sanctum';
export type IntentType =
  | 'attack'
  | 'small_spell'
  | 'charging_ultra'
  | 'ultra_execute'
  | 'buff'
  | 'summon';

export type EnemyTraitId =
  | 'bulwark'
  | 'cinder_coat'
  | 'arcane_conductance'
  | 'enrage'
  | 'summoner'
  | 'thorns'
  | 'quick_charge'
  | 'cleanse_pulse'
  | 'siphon'
  | 'boss_unstoppable'
  | 'boomer'
  | 'assassin'
  | 'attack_charge';

export interface EnemyDefinition {
  id: string;
  name: string;
  biome: BiomeId;
  stage: 1 | 2 | 3;
  rank: EnemyRank;
  hpMod: number;
  dmgMod: number;
  ultraDmgMod?: number;
  chargeTurns?: 1 | 2 | 3 | 4;
  /** Boomer family starting countdown turns (explode at 0; freeze delays!). */
  boomCountdown?: number;
  /** Assassin family dodge % (shows smoke puff animation!). */
  dodgePct?: number;
  traits: EnemyTraitId[];
  intentPattern: string;
  visualCue: string;
  ultraName?: string;
}

export interface ActiveEnemyState {
  uid: string;
  enemyId: string;
  hp: number;
  maxHp: number;
  shield: number;
  dmg: number;
  ultraDmg: number;
  intent: IntentType;
  chargeRemaining: number;
  cycleIndex: number;
  burnStacks: number;
  burnTurns: number;
  /** T5 Inferno Greatsword Ultra: 2-round ×3 Fire damage DOT. */
  superBurnTurns?: number;
  superBurnDamage?: number;
  chillDelayApplied: number;
  frozenTurns: number;
  /** Grants 2 rounds of freeze immunity after exiting freeze. */
  freezeImmuneTurns?: number;
  markedTurns: number;
  enraged: boolean;
  isSummon?: boolean;
  summonUsed?: boolean;
  conductanceTurns?: number;
  allyDmgBuffTurns?: number;
  allyDmgBuffPct?: number;
  quickChargeActive?: boolean;
  turnCounter?: number;
  /** Balanced magic items equipped by Elites & Bosses. */
  equippedItemIds?: string[];
  /** Boomer family countdown (0 -> BOOM!). */
  boomCountdown?: number;
  /** Boomer boss 50% HP triggered enraged countdown. */
  boomPhase2Started?: boolean;
  /** Remaining summons count for bosses that can summon repeatedly. */
  summonsCount?: number;
}

export interface ChaosOrbState {
  phase: 'charging' | 'releasing';
  /** Defaults to 'chaos' for backwards compatibility. */
  orbElement?: DamageType;
  tier?: ItemRarity;
  chargeRoundsTotal: 2 | 3 | 4;
  roundsLeft: number;
  accumulatedDmg: number;
  /** Number of elemental charges / stacks collected (Fire/Ice/Electric/Earth). */
  charges?: number;
  /** Earth Wall shield snapshot locked in on release or shield break. */
  wallShieldSnapshot?: number;
  sourceItemId: string;
}

export interface WizardTempBuffs {
  dodge100Turns?: number;
  dmgReducePct?: number;
  dmgReduceTurns?: number;
  elementDmgBoostElement?: SpellElement;
  elementDmgBoostPct?: number;
  elementDmgBoostTurns?: number;
  reflectPct?: number;
  reflectTurns?: number;
}

export type PushEncounterType = 'normal' | 'elite' | 'boss';
export type WaveFormationType =
  | 'solo'
  | 'duo_normals'
  | 'trio_normals'
  | 'elite_escort'
  | 'boss_summons';

export interface FormationMultipliers {
  primaryHpMod: number;
  primaryDmgMod: number;
  secondaryHpMod: number;
  secondaryDmgMod: number;
  dropRolls: number;
}

export interface WavePushTemplate {
  stage: 1 | 2 | 3;
  push: 1 | 2 | 3 | 4 | 5;
  biome: BiomeId;
  encounterType: PushEncounterType;
  formation: WaveFormationType;
  enemySlots: (string | string[])[];
  gridReward: number;
  healsWizardPct?: number;
  label: string;
}

export type RunPhase =
  | 'draft'
  | 'battle'
  | 'await_cast'
  | 'await_release'
  | 'item_select'
  | 'prep'
  | 'shop'
  | 'special_room'
  | 'victory_endless'
  | 'game_over';

export type PostPrepTarget =
  | 'battle'
  | 'next_wave'
  | 'shop'
  | 'special_room'
  | 'victory_endless';

export interface StatRoomUpgrades {
  power: number;
  maxHp: number;
  defence: number;
  critChance: number;
  luck: number;
  manaLimit: number;
}

export interface WizardState {
  hp: number;
  maxHp: number;
  basePower: number;
  defence: number;
  luck: number;
  /** Additive base mana capacity (T1=1, T2=2, T3=4, T4=8, T5=16). */
  manaLimit: number;
  shield: number;
  critChanceBonusTurn: number;
  critDmgBonusTurn: number;
  reflectPctTurn: number;
  statRoomUpgrades: StatRoomUpgrades;
}

export interface SlotReel {
  index: number;
  element: SpellElement;
  spellId: string;
  rolledNumber: number; // 0..9
  isFizzle: boolean;
  exactTriggerItemIds: string[];
  sacrificeUltraItemId?: string;
}

export type ResolutionKind =
  | 'normal'
  | 'same_element'
  | 'reaction'
  | 'chaos_3'
  | 'chaos_4'
  | 'chaos_5'
  | 'sacrifice_ultra';

export interface SameElementGroup {
  count: number;
  multiplier: number;
  overrideItemId?: string;
}

export interface SlotSpinState {
  reels: SlotReel[];
  resolutionKind: ResolutionKind;
  sameElementGroups: Partial<Record<SpellElement, SameElementGroup>>;
  reactions: ReactionType[];
  chaosTier: 0 | 3 | 4 | 5;
  /** True for High Combos, Reactions, Chaos, Rare/Ultra spells, Exact triggers, or Sacrifice Ultras. */
  requiresManualRelease: boolean;
  releaseTitle?: string;
  releaseTone?: DamageType;
  estimatedPreviewText: string;
}

export interface SelectionOption {
  uid: string;
  itemId: string;
  costStones: number;
  picked: boolean;
}

export interface PendingItemSelectionState {
  source: 'starter' | 'overload' | 'wave_clear';
  options: SelectionOption[];
  freePicksRemaining: number;
  maxPicks: number;
  picksTaken: number;
  gridTilesUnlocked?: number;
  unlockedCoords?: GridCoord1[];
  healedHp?: number;
  stonesAwarded?: number;
}

export interface ShopItemOffer {
  uid: string;
  itemId: string;
  costStones: number;
  bought: boolean;
}

export interface PendingShopState {
  items: ShopItemOffer[];
  statOptions: SpecialRoomStatOption[];
  rerollCost: number;
  rerollCount: number;
  freeFirstItemAvailable: boolean;
}

export type SpecialRoomTypeId =
  | 'stat_shrine'
  | 'relic_forge'
  | 'stat_trade'
  | 'debuff_altar';

export interface SpecialRoomStatOption {
  stat: keyof StatRoomUpgrades;
  label: string;
  amountLabel: string;
  costStones: number;
  used: number;
  max: number;
}

export interface TradeOffer {
  id: string;
  title: string;
  costLabel: string;
  rewardLabel: string;
  detailLine: string;
  kind: 'stat_trade' | 'debuff_altar';
  used: boolean;
  rewardItemId?: string;
}

export interface PendingSpecialRoomState {
  availableRooms: SpecialRoomTypeId[];
  /** Selected by the spinning wheel (null until user taps diagram to enter or skip). */
  activeRoom: SpecialRoomTypeId | null;
  /** Landed room awaiting user confirmation tap to Enter or Skip. */
  wheelLandedRoomId?: SpecialRoomTypeId | null;
  wheelSpinning: boolean;
  wheelResultIndex: number | null;
  statOptions: SpecialRoomStatOption[];
  forgeCostStones: number;
  forgeUsed: boolean;
  forgeChoices?: { uid: string; itemId: string }[];
  replacingSlot?: GridSlotRef | null;
  tradeOffers: TradeOffer[];
}

export interface OverloadChoiceOption {
  id: string;
  kind: 'mana' | 'max_hp' | 'power' | 'defence_luck' | 'full_heal' | 'shield_50' | 'special_room';
  title: string;
  subtitle: string;
  icon: string;
  value?: number;
  value2?: number;
  specialRoomId?: SpecialRoomTypeId;
}

export interface ActiveRunSave {
  schemaVersion: 2;
  runId: string;
  rngState: number;
  stage: number;
  push: 1 | 2 | 3 | 4 | 5;
  turn: number;
  phase: RunPhase;
  unlockedTileCount: number;
  stones: number;
  overloadCharge: number;
  overloadThreshold: number;
  overloadCount: number;
  bonusSpinPending: boolean;
  canArrangeGrid: boolean;
  triggeredRelicIds: string[];
  lastSpinSummary?: string;
  wizard: WizardState;
  activeGrid: (GridItemInstance | null)[][];
  standbyGrid: (GridItemInstance | null)[];
  enemies: ActiveEnemyState[];
  slotState: SlotSpinState | null;
  pendingSelection: PendingItemSelectionState | null;
  pendingShop: PendingShopState | null;
  pendingSpecialRoom: PendingSpecialRoomState | null;
  pendingOverloadChoices?: OverloadChoiceOption[] | null;
  pendingPostPrepTarget: PostPrepTarget;
  /** Tracks once-per-run Phoenix Aegis (T4) and Eternal Phoenix (T5) usage. */
  usedReviveT4?: boolean;
  usedReviveT5?: boolean;
  /** Floating Chaos Magic Ball accumulated above the Wizard (persists across enemies/stages!). */
  chaosOrb?: ChaosOrbState | null;
  /** Temporary 3-round tactical buffs from T3 elemental items. */
  tempBuffs?: WizardTempBuffs | null;
  selectedTargetUid?: string | null;
  highestSingleHitRun?: number;
  totalTurnsRun?: number;
  lastTurnSummary?: string;
  savedAt: string;
}

export interface RWizardRecords {
  totalRuns: number;
  totalWins: number;
  bestStage: number;
  bestPush: number;
  bestTurnsToWin: number | null;
  highestSingleHit: number;
  mostStonesHeld: number;
}

export interface RWizardCompendium {
  discoveredItemIds: string[];
  discoveredSpellIds: string[];
  defeatedEnemyIds: string[];
}

export interface RWizardPreferences {
  speedMultiplier: 1 | 2;
  muted: boolean;
  showProbabilities: boolean;
  autoSpin: boolean;
  /** 0 = OFF, 1 = AUTO (pause on special tap), 2 = AUTO 2 (auto-release specials too!). */
  autoMode?: 0 | 1 | 2;
}

export type BattleAnimationBeat = 'slot_slam' | 'wizard_cast' | 'enemy_counter';
export type ComboBannerTone = 'surge' | 'pair' | 'jackpot' | 'fever' | 'reaction' | 'chaos';

export interface ComboBannerData {
  text: string;
  tone: ComboBannerTone;
}

export interface BattleAnimationEventMeta {
  beat?: BattleAnimationBeat;
  laneIndex?: number;
  relicPulseId?: string;
  comboBanner?: ComboBannerData;
  isUltraShowstopper?: boolean;
  isRareAddon?: boolean;
  chaosTier?: 3 | 4 | 5;
  overloadGain?: number;
  overloadTriggered?: boolean;
}

export type BattleAnimationEvent = BattleAnimationEventMeta &
  (
    | {
        type: 'spell_cast';
        spellId: string;
        element: DamageType;
        tier: SpellTier;
        targetUids: string[];
        vfxCue: string;
        rolledNumber?: number;
        isMulticast?: boolean;
      }
    | {
        type: 'damage';
        target: string;
        amount: number;
        shieldAbsorbed: number;
        hpLost: number;
        element?: DamageType;
        damageType?: DamageType;
        bypassedShield?: boolean;
        isCrit?: boolean;
        isDot?: boolean;
        isReflect?: boolean;
      }
    | {
        type: 'heal';
        target: string;
        amount: number;
      }
    | {
        type: 'shield';
        target: string;
        amount: number;
      }
    | {
        type: 'status';
        target: string;
        status: 'burn' | 'super_burn' | 'chill' | 'freeze' | 'marked' | 'enrage' | 'cleanse' | 'debuff';
        stacks?: number;
        turns?: number;
      }
    | {
        type: 'reaction';
        reaction: ReactionType;
        targetUid: string;
        bonusDamage?: number;
      }
    | {
        type: 'enemy_action';
        enemyUid: string;
        intent: IntentType;
        spellName?: string;
        blockedByDefence?: number;
        stoleStones?: number;
        summonedEnemyUid?: string;
        triggeredItemId?: string;
      }
    | {
        type: 'enemy_defeated';
        enemyUid: string;
        enemyId: string;
        rank: EnemyRank;
        isSummon?: boolean;
      }
    | {
        type: 'stone_gain';
        amount: number;
        reason: string;
      }
    | {
        type: 'overload_gain';
        amount: number;
        triggered: boolean;
      }
    | {
        type: 'item_event';
        action:
          | 'gain'
          | 'destroy'
          | 'sacrifice'
          | 'replace'
          | 'reforge'
          | 'stack'
          | 'salvage'
          | 'auto_arrange';
        itemId: string;
        uid?: string;
        /** Optional weapon/item that absorbed the destroyed item. */
        absorbedByItemId?: string;
        /** Element category for colored dust particles. */
        dustElement?: SpellElement;
      }
    | {
        type: 'grid_unlock';
        coords: GridCoord1[];
        totalUnlocked: number;
      }
    | {
        type: 'hit_stop';
        durationMs: 60 | 90 | 110;
      }
    | {
        type: 'camera_shake';
        intensity: number;
      }
    | {
        type: 'banner';
        text: string;
        tone: 'info' | 'combo' | 'ultra' | 'warning' | 'victory' | 'chaos';
      }
  );

export interface CategoryWeightBreakdown {
  weights: Record<SpellElement, number>;
  totalWeight: number;
  probabilities: Record<SpellElement, number>;
  elementCounts: Record<SpellElement, number>;
}
