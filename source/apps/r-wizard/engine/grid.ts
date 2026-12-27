/**
 * R Wizard v3.0 Grid Engine:
 * - Clockwise 5×5 active grid + 1×5 standby dock
 * - Permanent equipment (no durability/recharge)
 * - 0–4 fixed colored directional edges per item (`top/right/bottom/left`)
 * - Highest-min / highest-max roll range merging per element (default 0–3, cap 9)
 * - Optimal Auto-Arrange solver (maximizes item score + satisfied colored edges)
 * - Lowest-tier T1–T3 sacrifice helper for T4–T5 Ultra triggers
 * Pure TypeScript — zero React or Three.js imports.
 */

import {
  ABSOLUTE_MAX_ROLL,
  ALL_SPELL_ELEMENTS,
  DEFAULT_DRAFT_CHOICES,
  DEFAULT_ROLL_MAX,
  DEFAULT_ROLL_MIN,
  EDGE_DIRECTION_OFFSETS,
  GRID_SIZE,
  GRID_UNLOCK_SEQUENCE_0,
  GRID_UNLOCK_SEQUENCE_1,
  INITIAL_ACTIVE_COORDS_0,
  INITIAL_ACTIVE_COORDS_1,
  INITIAL_UNLOCKED_TILES,
  ITEM_MANA_COST_BY_TIER,
  MAX_CRIT_CHANCE,
  MAX_DRAFT_CHOICES,
  MAX_UNLOCKED_TILES,
  STANDBY_SIZE,
  WIZARD_BASE_CRIT_CHANCE,
  WIZARD_BASE_CRIT_DMG,
  WIZARD_BASE_DEFENCE,
  WIZARD_BASE_HP,
  WIZARD_BASE_MANA_LIMIT,
  WIZARD_BASE_REELS,
  WIZARD_MAX_REELS,
  getItemDef,
} from '../registries';
import type {
  ActiveRunSave,
  BattleAnimationEvent,
  EdgeDirection,
  EdgeRequirement,
  GridCoord0,
  GridCoord1,
  GridItemInstance,
  GridSlotRef,
  ItemEdgeSlot,
  ItemSpecial,
  SpellElement,
  WizardState,
} from '../types';

export interface RollRange {
  min: number;
  max: number;
}

export interface EvaluatedEdgeLink {
  dir: EdgeDirection;
  requires: EdgeRequirement;
  matched: boolean;
  neighborRow: number;
  neighborCol: number;
  bonusSummary: string;
  effect: ItemEdgeSlot['effect'];
}

export interface ActiveEdgeConnection {
  fromRow: number;
  fromCol: number;
  toRow: number;
  toCol: number;
  dir: EdgeDirection;
  requires: EdgeRequirement;
}

export interface DerivedWizardStats {
  basePower: number;
  flatPower: number;
  effectivePower: number;
  defence: number;
  effectiveMaxHp: number;
  manaUsed: number;
  manaLimit: number;
  critChance: number;
  critLockedZero: boolean;
  critDmgPct: number;
  reelCount: number;
  chaosEnabled: boolean;
  draftChoiceCount: number;
  freeSecondDraftPick: boolean;
  freeFirstShopItem: boolean;
  overloadGainMult: number;
  fireMaxHpDmgPct: number;
  electricCurrentHpDmgPct: number;
  earthShieldDmgPct: number;
  dodgeChancePct: number;
  elementDmgPct: Record<SpellElement | 'all', number>;
  edgeShieldOnCastPct: number;
  edgeHealOnCastPct: number;
  activeEdgeCount: number;
  rollRanges: Record<SpellElement, RollRange>;
  specials: { itemId: string; reforged: boolean; special: ItemSpecial }[];
}

/** Calculates additive Mana cost of all items on the Active Grid (T1=1, T2=2, T3=4, T4=8, T5=16). */
export function getGridManaUsage(
  activeGrid: readonly (readonly (GridItemInstance | null)[])[],
): number {
  let total = 0;
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const inst = activeGrid[r]?.[c] ?? null;
      if (!inst) continue;
      const def = getItemDef(inst.itemId);
      if (!def) continue;
      total += ITEM_MANA_COST_BY_TIER[def.tier];
    }
  }
  return total;
}

export interface GridMutationResult {
  state: ActiveRunSave;
  events: BattleAnimationEvent[];
  ok: boolean;
  error?: string;
}

/** Creates an empty 5×5 active grid matrix. */
export function createEmptyActiveGrid(): (GridItemInstance | null)[][] {
  return Array.from({ length: GRID_SIZE }, () =>
    Array.from({ length: GRID_SIZE }, () => null),
  );
}

/** Creates an empty 1×5 standby dock array. */
export function createEmptyStandbyGrid(): (GridItemInstance | null)[] {
  return Array.from({ length: STANDBY_SIZE }, () => null);
}

/** Returns a deep-cloned copy of the 5×5 active grid. */
export function cloneActiveGrid(
  grid: readonly (readonly (GridItemInstance | null)[])[],
): (GridItemInstance | null)[][] {
  return grid.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

/** Returns a deep-cloned copy of the 1×5 standby dock. */
export function cloneStandbyGrid(
  standby: readonly (GridItemInstance | null)[],
): (GridItemInstance | null)[] {
  return standby.map((cell) => (cell ? { ...cell } : null));
}

/** Instantiates a fresh permanent GridItemInstance from an item catalog ID. */
export function createItemInstance(itemId: string, uid: string): GridItemInstance {
  const def = getItemDef(itemId);
  if (!def) {
    throw new Error(`Unknown item ID: ${itemId}`);
  }
  return {
    uid,
    itemId,
    stacks: 1,
    reforged: false,
  };
}

/** Generates a deterministic unique ID using run state. */
export function makeUid(prefix: string, rngState: number, turn: number): string {
  const hex = (rngState >>> 0).toString(16).padStart(8, '0');
  return `${prefix}_${turn}_${hex}`;
}

/** Reforge (+1) scales passive stats & edge values by +25% (minimum +1 for integers). */
export function scaleByReforge(value: number, reforged: boolean): number {
  if (!reforged) return value;
  if (value === 0) return 0;
  return value + Math.max(1, Math.round(value * 0.25));
}

/** Returns unlocked 1-indexed coordinates for the given unlockedTileCount (9..25). */
export function getUnlockedCoords1(unlockedTileCount: number): GridCoord1[] {
  const clamped = Math.max(INITIAL_UNLOCKED_TILES, Math.min(MAX_UNLOCKED_TILES, unlockedTileCount));
  const extra = clamped - INITIAL_UNLOCKED_TILES;
  return [...INITIAL_ACTIVE_COORDS_1, ...GRID_UNLOCK_SEQUENCE_1.slice(0, extra)];
}

/** Returns unlocked 0-indexed coordinates for the given unlockedTileCount (9..25). */
export function getUnlockedCoords0(unlockedTileCount: number): GridCoord0[] {
  const clamped = Math.max(INITIAL_UNLOCKED_TILES, Math.min(MAX_UNLOCKED_TILES, unlockedTileCount));
  const extra = clamped - INITIAL_UNLOCKED_TILES;
  return [...INITIAL_ACTIVE_COORDS_0, ...GRID_UNLOCK_SEQUENCE_0.slice(0, extra)];
}

/** Returns true if 0-indexed [row, col] is unlocked given unlockedTileCount. */
export function isTileUnlocked(row: number, col: number, unlockedTileCount: number): boolean {
  if (row < 0 || row >= GRID_SIZE || col < 0 || col >= GRID_SIZE) return false;
  if (row >= 1 && row <= 3 && col >= 1 && col <= 3) return true;
  const extra = Math.max(
    0,
    Math.min(MAX_UNLOCKED_TILES, unlockedTileCount) - INITIAL_UNLOCKED_TILES,
  );
  for (let i = 0; i < extra; i++) {
    const coord = GRID_UNLOCK_SEQUENCE_0[i];
    if (coord && coord[0] === row && coord[1] === col) return true;
  }
  return false;
}

/** Returns the 1-based unlock sequence number for a 0-indexed tile (1..25, or -1). */
export function getUnlockOrderNumber(row: number, col: number): number {
  if (row < 0 || row >= GRID_SIZE || col < 0 || col >= GRID_SIZE) return -1;
  for (let i = 0; i < INITIAL_ACTIVE_COORDS_0.length; i++) {
    const c = INITIAL_ACTIVE_COORDS_0[i]!;
    if (c[0] === row && c[1] === col) return i + 1;
  }
  for (let i = 0; i < GRID_UNLOCK_SEQUENCE_0.length; i++) {
    const c = GRID_UNLOCK_SEQUENCE_0[i]!;
    if (c[0] === row && c[1] === col) return INITIAL_UNLOCKED_TILES + i + 1;
  }
  return -1;
}

/** Unlocks `count` additional clockwise tiles and returns newly unlocked 1-indexed coords. */
export function unlockNextTiles(
  unlockedTileCount: number,
  count: number,
): { newCount: number; unlockedCoords: GridCoord1[] } {
  const prev = Math.max(INITIAL_UNLOCKED_TILES, Math.min(MAX_UNLOCKED_TILES, unlockedTileCount));
  const next = Math.min(MAX_UNLOCKED_TILES, prev + Math.max(0, count));
  const startIdx = prev - INITIAL_UNLOCKED_TILES;
  const endIdx = next - INITIAL_UNLOCKED_TILES;
  return {
    newCount: next,
    unlockedCoords: GRID_UNLOCK_SEQUENCE_1.slice(startIdx, endIdx),
  };
}

/** Evaluates whether a neighbor item satisfies a directional edge requirement. */
export function doesNeighborMatchEdge(
  selfCategory: SpellElement,
  neighborCategory: SpellElement,
  requires: EdgeRequirement,
): boolean {
  if (requires === 'any') return true;
  if (requires === 'different') return neighborCategory !== selfCategory;
  return neighborCategory === requires;
}

/** Evaluates all 0–4 colored directional edges of an item at [row, col]. */
export function evaluateItemEdges(
  activeGrid: readonly (readonly (GridItemInstance | null)[])[],
  row: number,
  col: number,
): EvaluatedEdgeLink[] {
  const inst = activeGrid[row]?.[col] ?? null;
  if (!inst) return [];
  const def = getItemDef(inst.itemId);
  if (!def?.edges || def.edges.length === 0) return [];

  const out: EvaluatedEdgeLink[] = [];
  for (const edge of def.edges) {
    const [dr, dc] = EDGE_DIRECTION_OFFSETS[edge.dir];
    const nr = row + dr;
    const nc = col + dc;
    const neighbor =
      nr >= 0 && nr < GRID_SIZE && nc >= 0 && nc < GRID_SIZE
        ? activeGrid[nr]?.[nc] ?? null
        : null;
    const nDef = neighbor ? getItemDef(neighbor.itemId) : null;
    const matched = nDef
      ? doesNeighborMatchEdge(def.category, nDef.category, edge.requires)
      : false;
    out.push({
      dir: edge.dir,
      requires: edge.requires,
      matched,
      neighborRow: nr,
      neighborCol: nc,
      bonusSummary: edge.bonusSummary,
      effect: edge.effect,
    });
  }
  return out;
}

/** Lists all currently satisfied directional edge links across the active 5×5 grid. */
export function listActiveEdgeConnections(
  activeGrid: readonly (readonly (GridItemInstance | null)[])[],
): ActiveEdgeConnection[] {
  const links: ActiveEdgeConnection[] = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const evaluated = evaluateItemEdges(activeGrid, r, c);
      for (const e of evaluated) {
        if (!e.matched) continue;
        links.push({
          fromRow: r,
          fromCol: c,
          toRow: e.neighborRow,
          toCol: e.neighborCol,
          dir: e.dir,
          requires: e.requires,
        });
      }
    }
  }
  return links;
}

/** Checks if `source` can be merged/stacked onto `target`. */
export function canStackItems(target: GridItemInstance, source: GridItemInstance): boolean {
  if (target.uid === source.uid) return false;
  if (target.itemId !== source.itemId) return false;
  const def = getItemDef(target.itemId);
  if (!def || typeof def.maxStacks !== 'number') return false;
  return target.stacks + source.stacks <= def.maxStacks;
}

/** Irreversibly merges `source` into `target`, preserving `reforged`. */
export function mergeStackedItems(
  target: GridItemInstance,
  source: GridItemInstance,
): GridItemInstance {
  const def = getItemDef(target.itemId);
  const maxStacks = def?.maxStacks ?? 1;
  return {
    ...target,
    stacks: Math.min(maxStacks, target.stacks + source.stacks),
    reforged: target.reforged || source.reforged,
  };
}

/** Lists active grid slots with non-null items. */
export function listActiveSlots(
  activeGrid: readonly (readonly (GridItemInstance | null)[])[],
  predicate?: (item: GridItemInstance) => boolean,
): { ref: GridSlotRef; item: GridItemInstance }[] {
  const out: { ref: GridSlotRef; item: GridItemInstance }[] = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const item = activeGrid[r]?.[c] ?? null;
      if (!item) continue;
      if (predicate && !predicate(item)) continue;
      out.push({ ref: { zone: 'active', row: r, col: c }, item });
    }
  }
  return out;
}

/** Gets an item from a GridSlotRef. */
export function getItemAt(state: ActiveRunSave, ref: GridSlotRef): GridItemInstance | null {
  if (ref.zone === 'standby') {
    return state.standbyGrid[ref.index] ?? null;
  }
  return state.activeGrid[ref.row]?.[ref.col] ?? null;
}

/** Returns whether two slot refs point to the same cell. */
export function isSameSlot(a: GridSlotRef, b: GridSlotRef): boolean {
  if (a.zone !== b.zone) return false;
  if (a.zone === 'standby' && b.zone === 'standby') return a.index === b.index;
  if (a.zone === 'active' && b.zone === 'active') return a.row === b.row && a.col === b.col;
  return false;
}

function setItemAt(
  activeGrid: (GridItemInstance | null)[][],
  standbyGrid: (GridItemInstance | null)[],
  ref: GridSlotRef,
  item: GridItemInstance | null,
): void {
  if (ref.zone === 'standby') {
    standbyGrid[ref.index] = item;
  } else {
    activeGrid[ref.row]![ref.col] = item;
  }
}

function isValidSlotRef(ref: GridSlotRef, unlockedTileCount: number): boolean {
  if (ref.zone === 'standby') {
    return ref.index >= 0 && ref.index < STANDBY_SIZE;
  }
  return isTileUnlocked(ref.row, ref.col, unlockedTileCount);
}

/** Finds first empty unlocked active tile (0-indexed). */
export function findOpenActiveSlot(
  activeGrid: readonly (readonly (GridItemInstance | null)[])[],
  unlockedTileCount: number,
): GridCoord0 | null {
  for (const [r, c] of getUnlockedCoords0(unlockedTileCount)) {
    if (!activeGrid[r]?.[c]) return [r, c];
  }
  return null;
}

/** Finds first empty standby slot index. */
export function findOpenStandbySlot(standbyGrid: readonly (GridItemInstance | null)[]): number | null {
  for (let i = 0; i < STANDBY_SIZE; i++) {
    if (!standbyGrid[i]) return i;
  }
  return null;
}

/** Calculates salvage value for an item instance (stacked sum). */
export function calculateSalvageValue(item: GridItemInstance): number {
  const def = getItemDef(item.itemId);
  if (!def) return 0;
  return def.salvageValue * item.stacks;
}

/**
 * Recomputes all derived Wizard stats from Active Grid + directional edges + WizardState.
 * Roll range rule: for each element, starts at default [0, 3]; every equipped item with a
 * rollRange for that element takes `min = Math.max(curMin, item.min)` and `max = Math.max(curMax, item.max)`.
 * Edge `min_roll_bonus` raises min further (clamped to <= max <= 9).
 */
export function computeWizardDerivedStats(
  activeGrid: readonly (readonly (GridItemInstance | null)[])[],
  wizard: WizardState,
): DerivedWizardStats {
  let flatPower = 0;
  let flatDefence = 0;
  let flatMaxHp = 0;
  let flatManaLimit = 0;
  let pctPower = 0;
  let pctDefence = 0;
  let pctMaxHp = 0;
  let critLockedZero = false;
  let critChance =
    WIZARD_BASE_CRIT_CHANCE + wizard.critChanceBonusTurn + wizard.statRoomUpgrades.critChance * 8;
  let critDmgPct = WIZARD_BASE_CRIT_DMG + wizard.critDmgBonusTurn;
  let extraReels = 0;
  let chaosEnabled = false;
  let extraDraftChoices = 0;
  let freeSecondDraftPick = false;
  let freeFirstShopItem = false;
  let overloadGainBonusPct = 0;
  let edgeShieldOnCastPct = 0;
  let edgeHealOnCastPct = 0;
  let activeEdgeCount = 0;
  let fireMaxHpDmgPct = 0;
  let electricCurrentHpDmgPct = 0;
  let earthShieldDmgPct = 0;
  let dodgeChancePct = 0;

  const elementDmgPct: Record<SpellElement | 'all', number> = {
    general: 0,
    fire: 0,
    ice: 0,
    electric: 0,
    earth: 0,
    all: 0,
  };

  const rollRanges: Record<SpellElement, RollRange> = {
    general: { min: DEFAULT_ROLL_MIN, max: DEFAULT_ROLL_MAX },
    fire: { min: DEFAULT_ROLL_MIN, max: DEFAULT_ROLL_MAX },
    ice: { min: DEFAULT_ROLL_MIN, max: DEFAULT_ROLL_MAX },
    electric: { min: DEFAULT_ROLL_MIN, max: DEFAULT_ROLL_MAX },
    earth: { min: DEFAULT_ROLL_MIN, max: DEFAULT_ROLL_MAX },
  };

  const edgeMinBonuses: Record<SpellElement, number> = {
    general: 0,
    fire: 0,
    ice: 0,
    electric: 0,
    earth: 0,
  };

  const specials: { itemId: string; reforged: boolean; special: ItemSpecial }[] = [];

  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const inst = activeGrid[r]?.[c] ?? null;
      if (!inst) continue;
      const def = getItemDef(inst.itemId);
      if (!def) continue;

      const p = def.passive;
      const extraStacks = Math.max(0, inst.stacks - 1);

      if (p.power) flatPower += scaleByReforge(p.power, inst.reforged);
      if (p.powerPct) pctPower += scaleByReforge(p.powerPct, inst.reforged);
      if (p.defence) {
        const stackDef = def.id === 'item_fire_glove' || def.id === 'item_stone_bracer' ? extraStacks : 0;
        flatDefence += scaleByReforge(p.defence, inst.reforged) + stackDef;
      }
      if (p.defencePct) pctDefence += scaleByReforge(p.defencePct, inst.reforged);
      if (p.maxHp) {
        const stackHp = def.id === 'item_frost_charm' ? extraStacks * 10 : 0;
        flatMaxHp += scaleByReforge(p.maxHp, inst.reforged) + stackHp;
      }
      if (p.maxHpPct) pctMaxHp += scaleByReforge(p.maxHpPct, inst.reforged);
      if (p.critChance) {
        const stackCrit = def.id === 'item_spark_band' ? extraStacks * 5 : 0;
        critChance += scaleByReforge(p.critChance, inst.reforged) + stackCrit;
      }
      if (p.bonusEnemyMaxHpDmgPct) fireMaxHpDmgPct += p.bonusEnemyMaxHpDmgPct;
      if (p.bonusEnemyCurrentHpDmgPct) electricCurrentHpDmgPct += p.bonusEnemyCurrentHpDmgPct;
      if (p.shieldDmgPct) earthShieldDmgPct += p.shieldDmgPct;
      if (p.dodgeChancePct) dodgeChancePct += p.dodgeChancePct;
      if (p.manaLimitBonus) flatManaLimit += p.manaLimitBonus;

      // ONLY General items can unlock extra reels or activate Chaos
      if (def.category === 'general') {
        if (p.extraReels) extraReels += p.extraReels;
        if (p.enablesChaos && def.tier >= 3) chaosEnabled = true;
        if (p.extraDraftChoices) extraDraftChoices += p.extraDraftChoices;
        if (p.freeSecondDraftPick) freeSecondDraftPick = true;
        if (p.freeFirstShopItem) freeFirstShopItem = true;
      }

      // Merge per-element roll range: always pick highest min and highest max!
      if (p.rollRange) {
        const rr = rollRanges[p.rollRange.element];
        rr.min = Math.max(rr.min, p.rollRange.min);
        rr.max = Math.max(rr.max, p.rollRange.max);
      }

      if (def.special) {
        specials.push({ itemId: def.id, reforged: inst.reforged, special: def.special });
      }

      // T3–T5 side effects / debuffs
      if (def.sideEffect) {
        if (def.sideEffect.reduceElementDmgPct) {
          elementDmgPct[def.sideEffect.reduceElementDmgPct.element] -=
            def.sideEffect.reduceElementDmgPct.pct;
        }
        if (def.sideEffect.lockCritToZero) {
          critLockedZero = true;
        }
      }

      // Evaluate 0–4 colored directional edges
      const edges = evaluateItemEdges(activeGrid, r, c);
      for (const e of edges) {
        if (!e.matched) continue;
        activeEdgeCount += 1;
        const val =
          e.effect.kind === 'min_roll_bonus'
            ? e.effect.value
            : scaleByReforge(e.effect.value, inst.reforged);
        switch (e.effect.kind) {
          case 'power_flat':
            flatPower += val;
            break;
          case 'defence_flat':
            flatDefence += val;
            break;
          case 'max_hp_flat':
            flatMaxHp += val;
            break;
          case 'mana_flat':
            flatManaLimit += val;
            break;
          case 'element_dmg_pct':
            elementDmgPct[e.effect.element] += val;
            break;
          case 'overload_gain_pct':
            overloadGainBonusPct += val;
            break;
          case 'shield_on_cast_pct':
            edgeShieldOnCastPct += val;
            break;
          case 'heal_on_cast_pct':
            edgeHealOnCastPct += val;
            break;
          case 'min_roll_bonus':
            edgeMinBonuses[e.effect.element] += val;
            break;
        }
      }
    }
  }

  // Finalize roll ranges (apply edge min bonuses, clamp 0 <= min <= max <= 9)
  for (const elem of ALL_SPELL_ELEMENTS) {
    const rr = rollRanges[elem];
    rr.max = Math.max(DEFAULT_ROLL_MIN, Math.min(ABSOLUTE_MAX_ROLL, rr.max));
    rr.min = Math.max(0, Math.min(rr.max, rr.min + edgeMinBonuses[elem]));
  }

  const effectivePower = Math.max(
    1,
    Math.round((wizard.basePower + flatPower) * (1 + pctPower / 100)),
  );
  const defence = Math.max(
    0,
    Math.round((WIZARD_BASE_DEFENCE + wizard.defence + flatDefence) * (1 + pctDefence / 100)),
  );
  const upgradedBaseHp = Math.round(WIZARD_BASE_HP * Math.pow(1.18, wizard.statRoomUpgrades.maxHp));
  const effectiveMaxHp = Math.max(
    1,
    Math.round((upgradedBaseHp + flatMaxHp) * (1 + pctMaxHp / 100)),
  );
  const reelCount = Math.max(
    WIZARD_BASE_REELS,
    Math.min(WIZARD_MAX_REELS, WIZARD_BASE_REELS + extraReels),
  );
  const draftChoiceCount = Math.max(
    DEFAULT_DRAFT_CHOICES,
    Math.min(MAX_DRAFT_CHOICES, DEFAULT_DRAFT_CHOICES + extraDraftChoices),
  );

  const manaUsed = getGridManaUsage(activeGrid);
  const manaLimit = Math.max(
    1,
    (wizard.manaLimit ?? WIZARD_BASE_MANA_LIMIT) + flatManaLimit,
  );

  return {
    basePower: wizard.basePower,
    flatPower,
    effectivePower,
    defence,
    effectiveMaxHp,
    manaUsed,
    manaLimit,
    critChance: critLockedZero ? 0 : Math.max(0, Math.min(MAX_CRIT_CHANCE, critChance)),
    critLockedZero,
    critDmgPct: Math.max(100, critDmgPct),
    reelCount,
    chaosEnabled,
    draftChoiceCount,
    freeSecondDraftPick,
    freeFirstShopItem,
    overloadGainMult: 1 + overloadGainBonusPct / 100,
    fireMaxHpDmgPct,
    electricCurrentHpDmgPct,
    earthShieldDmgPct,
    dodgeChancePct: Math.min(55, dodgeChancePct),
    elementDmgPct,
    edgeShieldOnCastPct,
    edgeHealOnCastPct,
    activeEdgeCount,
    rollRanges,
    specials,
  };
}

/** Syncs wizard.maxHp / wizard.hp after grid changes. */
export function syncWizardMaxHp(state: ActiveRunSave, healIncrease = true): ActiveRunSave {
  const stats = computeWizardDerivedStats(state.activeGrid, state.wizard);
  const prevMax = state.wizard.maxHp;
  const newMax = stats.effectiveMaxHp;
  let newHp = state.wizard.hp;
  if (healIncrease && newMax > prevMax) {
    newHp += newMax - prevMax;
  }
  newHp = Math.max(1, Math.min(newMax, newHp));
  return {
    ...state,
    wizard: {
      ...state.wizard,
      maxHp: newMax,
      hp: newHp,
    },
  };
}

/** Moves, swaps, or merges items between Active and Standby slots. */
export function moveOrStackItem(
  state: ActiveRunSave,
  from: GridSlotRef,
  to: GridSlotRef,
): GridMutationResult {
  if (isSameSlot(from, to)) {
    return { state, events: [], ok: true };
  }
  if (!isValidSlotRef(from, state.unlockedTileCount)) {
    return { state, events: [], ok: false, error: 'Source slot is locked or invalid' };
  }
  if (!isValidSlotRef(to, state.unlockedTileCount)) {
    return { state, events: [], ok: false, error: 'Target slot is locked or invalid' };
  }

  const srcItem = getItemAt(state, from);
  if (!srcItem) {
    return { state, events: [], ok: false, error: 'No item in source slot' };
  }
  const dstItem = getItemAt(state, to);

  const activeGrid = cloneActiveGrid(state.activeGrid);
  const standbyGrid = cloneStandbyGrid(state.standbyGrid);
  const events: BattleAnimationEvent[] = [];

  if (!dstItem) {
    setItemAt(activeGrid, standbyGrid, to, { ...srcItem });
    setItemAt(activeGrid, standbyGrid, from, null);
  } else if (canStackItems(dstItem, srcItem)) {
    const merged = mergeStackedItems(dstItem, srcItem);
    setItemAt(activeGrid, standbyGrid, to, merged);
    setItemAt(activeGrid, standbyGrid, from, null);
    events.push({ type: 'item_event', action: 'stack', itemId: merged.itemId, uid: merged.uid });
  } else {
    setItemAt(activeGrid, standbyGrid, to, { ...srcItem });
    setItemAt(activeGrid, standbyGrid, from, { ...dstItem });
  }

  // Enforce additive Mana Limit when moving/swapping onto Active Grid
  const beforeStats = computeWizardDerivedStats(state.activeGrid, state.wizard);
  const afterStats = computeWizardDerivedStats(activeGrid, state.wizard);
  if (
    afterStats.manaUsed > afterStats.manaLimit &&
    afterStats.manaUsed > beforeStats.manaUsed
  ) {
    return {
      state,
      events: [],
      ok: false,
      error: `Not enough Mana (${afterStats.manaUsed}/${afterStats.manaLimit})`,
    };
  }

  const nextState = syncWizardMaxHp({ ...state, activeGrid, standbyGrid }, true);
  return { state: nextState, events, ok: true };
}

/** Salvages an item from Active or Standby for Magic Stones. */
export function salvageItem(state: ActiveRunSave, ref: GridSlotRef): GridMutationResult {
  const item = getItemAt(state, ref);
  if (!item) {
    return { state, events: [], ok: false, error: 'No item to salvage' };
  }
  const refund = calculateSalvageValue(item);
  const activeGrid = cloneActiveGrid(state.activeGrid);
  const standbyGrid = cloneStandbyGrid(state.standbyGrid);
  setItemAt(activeGrid, standbyGrid, ref, null);

  const nextState = syncWizardMaxHp(
    { ...state, activeGrid, standbyGrid, stones: state.stones + refund },
    false,
  );
  return {
    state: nextState,
    events: [
      { type: 'item_event', action: 'salvage', itemId: item.itemId, uid: item.uid },
      { type: 'stone_gain', amount: refund, reason: 'salvage' },
    ],
    ok: true,
  };
}

/** Reforges (+1) an item in place using Magic Stones (max once per instance). */
export function reforgeItem(state: ActiveRunSave, ref: GridSlotRef): GridMutationResult {
  const item = getItemAt(state, ref);
  if (!item) return { state, events: [], ok: false, error: 'No item to reforge' };
  if (item.reforged) return { state, events: [], ok: false, error: 'Already reforged (+1)' };
  const def = getItemDef(item.itemId);
  if (!def) return { state, events: [], ok: false, error: 'Unknown item' };
  if (state.stones < def.reforgeCost) {
    return { state, events: [], ok: false, error: `Need ${def.reforgeCost} Stones` };
  }

  const activeGrid = cloneActiveGrid(state.activeGrid);
  const standbyGrid = cloneStandbyGrid(state.standbyGrid);
  const updated: GridItemInstance = { ...item, reforged: true };
  setItemAt(activeGrid, standbyGrid, ref, updated);

  const nextState = syncWizardMaxHp(
    { ...state, activeGrid, standbyGrid, stones: state.stones - def.reforgeCost },
    true,
  );
  return {
    state: nextState,
    events: [{ type: 'item_event', action: 'reforge', itemId: updated.itemId, uid: updated.uid }],
    ok: true,
  };
}

/** Scores a single item for Auto-Arrange prioritization. */
function scoreItemBase(item: GridItemInstance): number {
  const def = getItemDef(item.itemId);
  if (!def) return 0;
  let score = def.tier * 25 + (item.reforged ? 12 : 0) + (item.stacks - 1) * 10;
  if (def.passive.enablesChaos) score += 45;
  if (def.passive.extraReels) score += 50 * def.passive.extraReels;
  if (def.passive.freeSecondDraftPick) score += 20;
  if (def.passive.freeFirstShopItem) score += 15;
  if (def.edges) score += def.edges.length * 4;
  return score;
}

/** Scores an entire Active Grid configuration: sum(item base scores) + matched colored edges. */
export function scoreActiveGridLayout(
  activeGrid: readonly (readonly (GridItemInstance | null)[])[],
): { total: number; activeEdges: number } {
  let total = 0;
  let activeEdges = 0;
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const inst = activeGrid[r]?.[c] ?? null;
      if (!inst) continue;
      total += scoreItemBase(inst);
      const edges = evaluateItemEdges(activeGrid, r, c);
      for (const e of edges) {
        if (!e.matched) continue;
        activeEdges += 1;
        total += 32;
        if (e.effect.kind === 'min_roll_bonus') total += 25;
        else if (e.effect.kind === 'element_dmg_pct') total += e.effect.value;
      }
    }
  }
  return { total, activeEdges };
}

/**
 * Deterministic optimal Auto-Arrange solver:
 * 1. Collects all items from Active + Standby
 * 2. Places highest-scoring items into center-most unlocked tiles (maximizing neighbor count)
 * 3. Runs pairwise swap hill-climbing across unlocked Active + Standby slots until local optimum
 */
export function autoArrangeGrid(state: ActiveRunSave): {
  state: ActiveRunSave;
  events: BattleAnimationEvent[];
  ok: boolean;
  activeEdgeLinks: number;
  overflowItems: GridItemInstance[];
} {
  const unlockedCoords = getUnlockedCoords0(state.unlockedTileCount);
  const items: GridItemInstance[] = [];

  for (const [r, c] of unlockedCoords) {
    const it = state.activeGrid[r]?.[c] ?? null;
    if (it) items.push({ ...it });
  }
  for (const it of state.standbyGrid) {
    if (it) items.push({ ...it });
  }

  if (items.length === 0) {
    return { state, events: [], ok: true, activeEdgeLinks: 0, overflowItems: [] };
  }

  // Auto-merge duplicate stackable items before arranging!
  const mergedItems: GridItemInstance[] = [];
  for (const inst of items) {
    const def = getItemDef(inst.itemId);
    const maxStacks = def?.maxStacks ?? 1;
    if (maxStacks > 1) {
      let rem = inst.stacks;
      for (const existing of mergedItems) {
        if (existing.itemId === inst.itemId && existing.stacks < maxStacks) {
          const room = maxStacks - existing.stacks;
          const add = Math.min(room, rem);
          existing.stacks += add;
          rem -= add;
          if (rem <= 0) break;
        }
      }
      if (rem > 0) mergedItems.push({ ...inst, stacks: rem });
    } else {
      mergedItems.push(inst);
    }
  }
  items.length = 0;
  items.push(...mergedItems);

  // Sort items highest priority first: max Tier (T5 -> T1), then base edge/stat score
  items.sort((a, b) => {
    const tierDiff = (getItemDef(b.itemId)?.tier ?? 0) - (getItemDef(a.itemId)?.tier ?? 0);
    if (tierDiff !== 0) return tierDiff;
    const diff = scoreItemBase(b) - scoreItemBase(a);
    if (diff !== 0) return diff;
    return a.uid.localeCompare(b.uid);
  });

  // Sort unlocked tiles by number of unlocked orthogonal neighbors (center-most first)
  const unlockedSet = new Set(unlockedCoords.map(([r, c]) => `${r},${c}`));
  const sortedCoords = [...unlockedCoords].sort((a, b) => {
    const degA = Object.values(EDGE_DIRECTION_OFFSETS).filter(([dr, dc]) =>
      unlockedSet.has(`${a[0] + dr},${a[1] + dc}`),
    ).length;
    const degB = Object.values(EDGE_DIRECTION_OFFSETS).filter(([dr, dc]) =>
      unlockedSet.has(`${b[0] + dr},${b[1] + dc}`),
    ).length;
    if (degB !== degA) return degB - degA;
    // Tie-break closer to center (2,2)
    const distA = Math.abs(a[0] - 2) + Math.abs(a[1] - 2);
    const distB = Math.abs(b[0] - 2) + Math.abs(b[1] - 2);
    return distA - distB;
  });

  const activeGrid = createEmptyActiveGrid();
  const standbyGrid = createEmptyStandbyGrid();

  // Fill active grid only while honoring additive Mana Limit!
  const tempStats = computeWizardDerivedStats(activeGrid, state.wizard);
  let remainingMana = tempStats.manaLimit;
  let itemIdx = 0;
  const leftover: GridItemInstance[] = [];
  for (const [r, c] of sortedCoords) {
    while (itemIdx < items.length) {
      const candidate = items[itemIdx++]!;
      const def = getItemDef(candidate.itemId);
      const cost = def ? ITEM_MANA_COST_BY_TIER[def.tier] : 1;
      if (cost <= remainingMana) {
        activeGrid[r]![c] = candidate;
        remainingMana -= cost;
        break;
      } else {
        leftover.push(candidate);
      }
    }
    if (itemIdx >= items.length) break;
  }
  const standbyPool = [...leftover, ...items.slice(itemIdx)];
  for (let s = 0; s < STANDBY_SIZE && s < standbyPool.length; s++) {
    standbyGrid[s] = standbyPool[s]!;
  }
  const overflowItems = standbyPool.slice(STANDBY_SIZE);

  // Build list of all participating slots for pairwise swap optimization
  const slots: GridSlotRef[] = [
    ...sortedCoords.map(([row, col]): GridSlotRef => ({ zone: 'active', row, col })),
    ...Array.from({ length: STANDBY_SIZE }, (_, index): GridSlotRef => ({ zone: 'standby', index })),
  ];

  const getSlot = (ref: GridSlotRef) =>
    ref.zone === 'standby' ? standbyGrid[ref.index]! : activeGrid[ref.row]![ref.col]!;
  const setSlot = (ref: GridSlotRef, val: GridItemInstance | null) => {
    if (ref.zone === 'standby') standbyGrid[ref.index] = val;
    else activeGrid[ref.row]![ref.col] = val;
  };

  const getGridTierSum = (grid: (GridItemInstance | null)[][]): number => {
    let sum = 0;
    for (let r = 0; r < grid.length; r++) {
      for (let c = 0; c < grid[r]!.length; c++) {
        const it = grid[r]![c];
        if (it) sum += getItemDef(it.itemId)?.tier ?? 0;
      }
    }
    return sum;
  };

  let best = scoreActiveGridLayout(activeGrid);
  let bestMana = getGridManaUsage(activeGrid);
  let bestTierSum = getGridTierSum(activeGrid);

  // Up to 6 full passes of greedy swap hill-climbing:
  // Priority: (1) max mana used <= manaLimit, (2) max total Tier (T5->T1), (3) max edge combination score
  for (let pass = 0; pass < 6; pass++) {
    let improved = false;
    for (let i = 0; i < slots.length; i++) {
      for (let j = i + 1; j < slots.length; j++) {
        const a = slots[i]!;
        const b = slots[j]!;
        const itemA = getSlot(a);
        const itemB = getSlot(b);
        if (!itemA && !itemB) continue;
        // Skip standby-to-standby swaps (no score change)
        if (a.zone === 'standby' && b.zone === 'standby') continue;

        setSlot(a, itemB);
        setSlot(b, itemA);
        // Never allow Auto-Arrange to exceed the Wizard's additive Mana Limit
        const nextManaUsed = getGridManaUsage(activeGrid);
        const nextManaLimit = computeWizardDerivedStats(activeGrid, state.wizard).manaLimit;
        if (nextManaUsed > nextManaLimit) {
          setSlot(a, itemA);
          setSlot(b, itemB);
          continue;
        }
        const nextTierSum = getGridTierSum(activeGrid);
        const candidate = scoreActiveGridLayout(activeGrid);
        const isBetter =
          nextManaUsed > bestMana ||
          (nextManaUsed === bestMana && nextTierSum > bestTierSum) ||
          (nextManaUsed === bestMana &&
            nextTierSum === bestTierSum &&
            (candidate.total > best.total ||
              (candidate.total === best.total && candidate.activeEdges > best.activeEdges)));
        if (isBetter) {
          best = candidate;
          bestMana = nextManaUsed;
          bestTierSum = nextTierSum;
          improved = true;
        } else {
          // Revert swap
          setSlot(a, itemA);
          setSlot(b, itemB);
        }
      }
    }
    if (!improved) break;
  }

  const nextState = syncWizardMaxHp({ ...state, activeGrid, standbyGrid }, true);
  return {
    state: nextState,
    events: [{ type: 'item_event', action: 'auto_arrange', itemId: 'auto_arrange' }],
    ok: true,
    activeEdgeLinks: best.activeEdges,
    overflowItems,
  };
}

/**
 * Checks whether an eligible sacrifice fodder item exists (tier <= maxTier).
 */
export function findLowestEligibleSacrificeSlot(
  state: ActiveRunSave,
  maxTier = 3,
): { ref: GridSlotRef; item: GridItemInstance } | null {
  let best: { ref: GridSlotRef; item: GridItemInstance; tier: number; isStandby: boolean } | null =
    null;

  // Prefer Standby fodder over Active equipment of the same tier
  for (let i = 0; i < STANDBY_SIZE; i++) {
    const it = state.standbyGrid[i];
    if (!it) continue;
    const def = getItemDef(it.itemId);
    if (!def || def.tier > maxTier) continue;
    if (!best || def.tier < best.tier) {
      best = { ref: { zone: 'standby', index: i }, item: it, tier: def.tier, isStandby: true };
    }
  }

  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const it = state.activeGrid[r]?.[c];
      if (!it) continue;
      const def = getItemDef(it.itemId);
      if (!def || def.tier > maxTier) continue;
      if (!best || def.tier < best.tier) {
        best = {
          ref: { zone: 'active', row: r, col: c },
          item: it,
          tier: def.tier,
          isStandby: false,
        };
      }
    }
  }

  return best ? { ref: best.ref, item: best.item } : null;
}

/** Destroys the lowest-tier (T1 before T2 before T3) eligible item to fuel a T4–T5 Sacrifice Ultra. */
export function sacrificeLowestEligibleItem(
  state: ActiveRunSave,
  maxTier = 3,
  absorbedByItemId?: string,
): { state: ActiveRunSave; sacrificedItemId: string | null; events: BattleAnimationEvent[] } {
  const target = findLowestEligibleSacrificeSlot(state, maxTier);
  if (!target) {
    return { state, sacrificedItemId: null, events: [] };
  }

  const activeGrid = cloneActiveGrid(state.activeGrid);
  const standbyGrid = cloneStandbyGrid(state.standbyGrid);
  setItemAt(activeGrid, standbyGrid, target.ref, null);

  const def = getItemDef(target.item.itemId);
  const nextState = syncWizardMaxHp({ ...state, activeGrid, standbyGrid }, false);
  return {
    state: nextState,
    sacrificedItemId: target.item.itemId,
    events: [
      {
        type: 'item_event',
        action: 'sacrifice',
        itemId: target.item.itemId,
        uid: target.item.uid,
        absorbedByItemId,
        dustElement: def?.category ?? 'general',
      },
    ],
  };
}
