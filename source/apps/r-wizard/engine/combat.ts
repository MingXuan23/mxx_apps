/**
 * R Wizard v3.0 Combat Engine:
 * - 6 Damage Types (fire, ice, electric, earth, general, chaos)
 * - Chaos ALWAYS bypasses enemy shield (hits HP directly; enemy shield remains active!)
 * - Chaos Priority: ×2 (keeps strongest category effect) / ×3 (pure) / ×5 (pure + strips wizard debuffs for ×2!)
 * - Same-element scaling (×1.2/×1.5/×2/×3) & item overrides
 * - Exact-number triggers, 0-roll specials, T4–T5 Sacrifice Ultras (incl. 2-round ×3 Super Burn)
 * - Flat Defence damage reduction per enemy hit (clamped to min 1)
 * - Escalating Overload Bar gains (hits + minion/normal/elite/boss kills)
 * - Smart AUTO targeting (highest-HP killable enemy -> else lowest-HP enemy)
 * Pure TypeScript — zero React or Three.js imports.
 */

import {
  BIOME_MINION_ID,
  BURN_DURATION_TURNS,
  BURN_MAX_HP_PCT_PER_STACK,
  BURN_MAX_STACKS,
  CHAOS_BY_TIER,
  CHILL_MAX_DELAY_PER_CYCLE,
  MARKED_DMG_MULT,
  MARKED_DURATION_TURNS,
  OVERLOAD_GAIN_BOSS_KILL,
  OVERLOAD_GAIN_ELITE_KILL,
  OVERLOAD_GAIN_HIT,
  OVERLOAD_GAIN_MINION_KILL,
  OVERLOAD_GAIN_NORMAL_KILL,
  REACTION_BY_ID,
  REFLECT_PCT,
  getBiomeForStage,
  getEnemyDef,
  getItemDef,
  getSpellDef,
} from '../registries';
import type {
  ActiveEnemyState,
  ActiveRunSave,
  BattleAnimationBeat,
  BattleAnimationEvent,
  DamageType,
  ReactionType,
  SlotReel,
} from '../types';
import {
  computeWizardDerivedStats,
  sacrificeLowestEligibleItem,
  scaleByReforge,
  type DerivedWizardStats,
} from './grid';
import { createActiveEnemy } from './loot';
import { nextRandom, randomInt } from './rng';

export interface CombatContext {
  state: ActiveRunSave;
  events: BattleAnimationEvent[];
  derived: DerivedWizardStats;
  targetUid: string | null;
  highestHit: number;
  defeatedEnemyIds: string[];
  castSpellIds: string[];
  overloadGainTotal: number;
  hitEnemyUids: Set<string>;
  shieldMult: number;
  triggeredRelicIds: Set<string>;
}

/** Returns all living enemies. */
export function getLivingEnemies(enemies: readonly ActiveEnemyState[]): ActiveEnemyState[] {
  return enemies.filter((e) => e.hp > 0);
}

/** Resolves preferred primary living enemy target. */
export function resolvePrimaryTarget(
  enemies: readonly ActiveEnemyState[],
  preferredUid?: string | null,
): ActiveEnemyState | null {
  if (preferredUid) {
    const found = enemies.find((e) => e.uid === preferredUid && e.hp > 0);
    if (found) return found;
  }
  return enemies.find((e) => e.hp > 0) ?? null;
}

/** Picks up to `count` living targets, starting with `preferredUid`. */
function selectTargets(
  enemies: readonly ActiveEnemyState[],
  count: number,
  preferredUid?: string | null,
): ActiveEnemyState[] {
  const living = getLivingEnemies(enemies);
  if (living.length === 0) return [];
  const primary = resolvePrimaryTarget(living, preferredUid);
  if (!primary) return living.slice(0, count);
  return [primary, ...living.filter((e) => e.uid !== primary.uid)].slice(0, count);
}

/** Tags events with beat and non-overlapping per-target laneIndex. */
function tagBeatAndLanes(
  events: BattleAnimationEvent[],
  beat: BattleAnimationBeat,
): BattleAnimationEvent[] {
  const laneByTarget = new Map<string, number>();
  return events.map((ev) => {
    const tagged: BattleAnimationEvent = { ...ev, beat: ev.beat ?? beat };
    let targetKey: string | null = null;
    if (ev.type === 'damage' || ev.type === 'heal' || ev.type === 'shield' || ev.type === 'status') {
      targetKey = ev.target;
    } else if (ev.type === 'reaction') {
      targetKey = ev.targetUid;
    } else if (ev.type === 'stone_gain' || ev.type === 'overload_gain') {
      targetKey = 'wizard';
    }
    if (targetKey !== null && tagged.laneIndex === undefined) {
      const idx = laneByTarget.get(targetKey) ?? 0;
      tagged.laneIndex = idx;
      laneByTarget.set(targetKey, idx + 1);
    }
    return tagged;
  });
}

/** Computes raw base power for a rolled spell: effectivePower * (base + perNumber * N) / 100. */
export function computeSpellBaseDamage(
  effectivePower: number,
  spellId: string,
  rolledNumber: number,
): number {
  const spell = getSpellDef(spellId);
  if (!spell) return effectivePower;
  const pct = spell.basePowerPct + spell.perNumberPowerPct * Math.max(0, rolledNumber);
  return effectivePower * (pct / 100);
}

export interface RoundPreviewLine {
  label: string;
  value: string;
  tone: 'spell' | 'combo' | 'chaos' | 'reaction' | 'fizzle';
}

export interface RoundActivatedItem {
  itemId: string;
  name: string;
  effect: string;
}

export interface RoundPreviewBreakdown {
  lines: RoundPreviewLine[];
  activatedItems: RoundActivatedItem[];
  estimatedTotalDmg: number;
  bypassesShield: boolean;
}

/**
 * Computes a transparent, human-readable calculation breakdown + list of items
 * activated by the current rolled slot round (shown right after drums stop).
 */
export function computeRoundPreviewBreakdown(state: ActiveRunSave): RoundPreviewBreakdown | null {
  const slot = state.slotState;
  if (!slot) return null;

  const derived = computeWizardDerivedStats(state.activeGrid, state.wizard);
  const lines: RoundPreviewLine[] = [];
  const activatedMap = new Map<string, RoundActivatedItem>();
  const registerItem = (itemId: string, effect: string) => {
    if (activatedMap.has(itemId)) return;
    const def = getItemDef(itemId);
    if (!def) return;
    activatedMap.set(itemId, { itemId, name: def.name, effect });
  };

  let totalDmg = 0;
  const bypassesShield = slot.chaosTier >= 3;
  const activeReels = slot.reels.filter((r) => !r.isFizzle && r.rolledNumber >= 1);
  const fizzleCount = slot.reels.length - activeReels.length;

  // 0-roll fizzle triggers
  if (fizzleCount > 0) {
    lines.push({
      label: `Fizzle ×${fizzleCount}`,
      value: '#0',
      tone: 'fizzle',
    });
    for (const sp of derived.specials) {
      if (sp.special.kind === 'on_zero_roll') {
        registerItem(sp.itemId, sp.special.summary);
        if (sp.special.chaosDmgPct) {
          totalDmg += Math.round(
            derived.effectivePower * (sp.special.chaosDmgPct / 100) * fizzleCount,
          );
        }
      }
    }
  }

  // Per-reel spell base damage
  if (slot.chaosTier >= 3 && activeReels.length > 0) {
    const tierMeta = CHAOS_BY_TIER[slot.chaosTier as 3 | 4 | 5];
    let sumBase = 0;
    for (const r of activeReels) {
      const spell = getSpellDef(r.spellId);
      const base = computeSpellBaseDamage(derived.effectivePower, r.spellId, r.rolledNumber);
      sumBase += base;
      lines.push({
        label: `${spell?.name ?? r.element} #${r.rolledNumber}`,
        value: `${Math.round(base)}`,
        tone: 'spell',
      });
    }
    totalDmg += Math.round(sumBase * tierMeta.multiplier);
    lines.push({
      label: tierMeta.name,
      value: `×${tierMeta.multiplier}`,
      tone: 'chaos',
    });

    // Items that enabled Chaos or trigger on Chaos
    for (const sp of derived.specials) {
      if (sp.special.kind === 'sacrifice_ultra' && sp.special.triggerElement === 'chaos') {
        registerItem(sp.itemId, '+100% Chaos Burst');
      }
    }
    for (const row of state.activeGrid) {
      for (const cell of row) {
        if (!cell) continue;
        const def = getItemDef(cell.itemId);
        if (def?.passive.enablesChaos && def.tier >= 3) {
          registerItem(def.id, 'Chaos Active');
        }
      }
    }
  } else {
    for (const r of activeReels) {
      const spell = getSpellDef(r.spellId);
      const group = slot.sameElementGroups[r.element];
      const mult = group ? group.multiplier : 1;
      const elemBonus = derived.elementDmgPct[r.element] + derived.elementDmgPct.all;
      const raw = computeSpellBaseDamage(derived.effectivePower, r.spellId, r.rolledNumber);
      const scaled = Math.round(raw * (1 + elemBonus / 100) * mult);
      totalDmg += scaled;

      lines.push({
        label: `${spell?.name ?? r.element} #${r.rolledNumber}${mult > 1 ? ` ×${mult}` : ''}`,
        value: `${scaled}`,
        tone: mult > 1 ? 'combo' : 'spell',
      });

      if (group?.overrideItemId) {
        registerItem(group.overrideItemId, 'Combo Override');
      }
      for (const id of r.exactTriggerItemIds) {
        registerItem(id, `Exact #${r.rolledNumber}!`);
      }
      if (r.sacrificeUltraItemId) {
        registerItem(r.sacrificeUltraItemId, 'Sacrifice Ultra!');
      }

      for (const sp of derived.specials) {
        if (sp.special.kind === 'on_same_element_cast' && sp.special.element === r.element) {
          registerItem(sp.itemId, sp.special.summary);
        } else if (
          sp.special.kind === 'on_diff_element_cast' &&
          sp.special.excludeElement !== r.element
        ) {
          registerItem(sp.itemId, sp.special.summary);
        }
      }
    }

    for (const rxId of slot.reactions) {
      const rx = REACTION_BY_ID[rxId];
      const rxDmg = Math.round(derived.effectivePower * (rx.bonusPowerPct / 100));
      totalDmg += rxDmg;
      lines.push({
        label: rx.name,
        value: `+${rxDmg}`,
        tone: 'reaction',
      });
    }
  }

  return {
    lines,
    activatedItems: [...activatedMap.values()],
    estimatedTotalDmg: Math.round(totalDmg),
    bypassesShield,
  };
}

/**
 * Smart AUTO target selector:
 * - Estimates single-target damage for current spin
 * - Picks the HIGHEST-HP living enemy that WILL be defeated (avoids overkill)
 * - If no enemy can be defeated, picks the LOWEST-HP living enemy
 */
export function selectSmartAutoTarget(state: ActiveRunSave): string | null {
  const living = getLivingEnemies(state.enemies);
  if (living.length === 0) return null;
  if (living.length === 1 || !state.slotState) return living[0]!.uid;

  const derived = computeWizardDerivedStats(state.activeGrid, state.wizard);
  const slot = state.slotState;
  const activeReels = slot.reels.filter((r) => !r.isFizzle && r.rolledNumber >= 1);
  if (activeReels.length === 0) {
    return [...living].sort((a, b) => a.hp - b.hp)[0]!.uid;
  }

  const isChaos = slot.chaosTier >= 3;
  let estDmg = 0;

  if (isChaos) {
    const sumBase = activeReels.reduce(
      (acc, r) => acc + computeSpellBaseDamage(derived.effectivePower, r.spellId, r.rolledNumber),
      0,
    );
    estDmg = sumBase * CHAOS_BY_TIER[slot.chaosTier as 3 | 4 | 5].multiplier;
  } else {
    for (const r of activeReels) {
      const group = slot.sameElementGroups[r.element];
      const elemBonus = derived.elementDmgPct[r.element] + derived.elementDmgPct.all;
      const mult = group ? group.multiplier : 1;
      estDmg +=
        computeSpellBaseDamage(derived.effectivePower, r.spellId, r.rolledNumber) *
        (1 + elemBonus / 100) *
        mult;
    }
    for (const rxId of slot.reactions) {
      const rx = REACTION_BY_ID[rxId];
      estDmg += derived.effectivePower * (rx.bonusPowerPct / 100);
    }
  }

  const killable = living.filter((e) => {
    const effectiveDmg = e.markedTurns > 0 ? estDmg * MARKED_DMG_MULT : estDmg;
    const hpToBeat = isChaos ? e.hp : e.hp + e.shield;
    return effectiveDmg >= hpToBeat;
  });

  if (killable.length > 0) {
    // Highest-HP killable enemy avoids wasting overkill damage on tiny foes
    killable.sort((a, b) => b.hp - a.hp);
    return killable[0]!.uid;
  }

  // Otherwise focus down the lowest-HP enemy
  const sortedLow = [...living].sort((a, b) => a.hp - b.hp);
  return sortedLow[0]!.uid;
}

/**
 * Deals damage of one of the 6 DamageTypes (`fire | ice | electric | earth | general | chaos`).
 * CRITICAL RULE: `chaos` damage ALWAYS ignores enemy shield and strikes enemy HP directly
 * (leaving enemy shield intact/active!).
 */
function dealDamageToEnemy(
  ctx: CombatContext,
  enemyUid: string,
  baseDamage: number,
  damageType: DamageType,
  options?: {
    guaranteedCrit?: boolean;
    isSingleTarget?: boolean;
    consumeMarked?: boolean;
    isUltraShowstopper?: boolean;
    isRareAddon?: boolean;
    chaosTier?: 3 | 4 | 5;
  },
): { finalDmg: number; hpLost: number; defeated: boolean } {
  const enemy = ctx.state.enemies.find((e) => e.uid === enemyUid && e.hp > 0);
  if (!enemy) return { finalDmg: 0, hpLost: 0, defeated: false };

  const elemBonus =
    damageType === 'chaos'
      ? ctx.derived.elementDmgPct.all
      : ctx.derived.elementDmgPct[damageType] + ctx.derived.elementDmgPct.all;

  let dmg = baseDamage * (1 + elemBonus / 100);

  // Crit roll
  let wasCrit = false;
  if (options?.guaranteedCrit) {
    wasCrit = true;
  } else {
    const roll = nextRandom(ctx.state.rngState);
    ctx.state = { ...ctx.state, rngState: roll.nextState };
    wasCrit = roll.value * 100 < ctx.derived.critChance;
  }
  if (wasCrit) {
    dmg *= ctx.derived.critDmgPct / 100;
  }

  const isMarked = enemy.markedTurns > 0;
  if (isMarked) dmg *= MARKED_DMG_MULT;

  const finalDmg = Math.max(1, Math.round(dmg));
  if (finalDmg > ctx.highestHit) ctx.highestHit = finalDmg;

  // Chaos ALWAYS bypasses enemy shield (enemy shield remains active!)
  const bypassesShield = damageType === 'chaos';
  let shield = enemy.shield;
  let shieldAbsorbed = 0;
  let hpDmg = finalDmg;

  if (!bypassesShield) {
    shieldAbsorbed = Math.min(shield, hpDmg);
    shield -= shieldAbsorbed;
    hpDmg -= shieldAbsorbed;
  }

  const nextHp = Math.max(0, enemy.hp - hpDmg);
  const hpLost = enemy.hp - nextHp;
  const defeated = nextHp <= 0;

  const def = getEnemyDef(enemy.enemyId);
  let enraged = enemy.enraged;
  if (!defeated && !enraged && def?.traits.includes('enrage') && nextHp / enemy.maxHp < 0.4) {
    enraged = true;
  }

  ctx.state = {
    ...ctx.state,
    enemies: ctx.state.enemies.map((e) =>
      e.uid !== enemy.uid
        ? e
        : {
            ...e,
            hp: nextHp,
            shield,
            enraged,
            markedTurns: (options?.consumeMarked ?? true) && isMarked ? 0 : e.markedTurns,
          },
    ),
  };

  ctx.events.push({
    type: 'damage',
    target: enemy.uid,
    amount: finalDmg,
    shieldAbsorbed,
    hpLost,
    element: damageType,
    damageType,
    bypassedShield: bypassesShield,
    isCrit: wasCrit,
    isUltraShowstopper: options?.isUltraShowstopper,
    isRareAddon: options?.isRareAddon,
    chaosTier: options?.chaosTier,
  });

  // Charge Overload on hit (once per unique enemy hit per cast, capped)
  if (!ctx.hitEnemyUids.has(enemy.uid)) {
    ctx.hitEnemyUids.add(enemy.uid);
    ctx.overloadGainTotal += OVERLOAD_GAIN_HIT;
  }

  if (defeated) {
    ctx.defeatedEnemyIds.push(enemy.enemyId);
    const killGain = enemy.isSummon
      ? OVERLOAD_GAIN_MINION_KILL
      : def?.rank === 'boss'
        ? OVERLOAD_GAIN_BOSS_KILL
        : def?.rank === 'elite'
          ? OVERLOAD_GAIN_ELITE_KILL
          : OVERLOAD_GAIN_NORMAL_KILL;
    ctx.overloadGainTotal += killGain;

    ctx.events.push({
      type: 'enemy_defeated',
      enemyUid: enemy.uid,
      enemyId: enemy.enemyId,
      rank: def?.rank ?? 'normal',
      isSummon: enemy.isSummon,
    });
    ctx.events.push({
      type: 'hit_stop',
      durationMs: def?.rank === 'boss' || options?.isUltraShowstopper ? 110 : 60,
    });
  } else if (options?.isUltraShowstopper) {
    ctx.events.push({ type: 'hit_stop', durationMs: 110 });
  } else if (wasCrit || options?.isRareAddon) {
    ctx.events.push({ type: 'hit_stop', durationMs: 90 });
  }

  // Retaliation traits on single-target non-Chaos direct hits
  if (options?.isSingleTarget && !bypassesShield && !defeated && def) {
    if (def.traits.includes('cinder_coat')) {
      const ret = applyDamageToWizard(ctx.state, 2, ctx.derived.defence, ctx.events, true);
      ctx.state = ret.state;
    }
    if (def.traits.includes('thorns')) {
      const thornsDmg = Math.min(8, Math.max(1, Math.round(finalDmg * 0.15)));
      const ret = applyDamageToWizard(ctx.state, thornsDmg, ctx.derived.defence, ctx.events, true);
      ctx.state = ret.state;
    }
  }

  return { finalDmg, hpLost, defeated };
}

/** Applies flat Defence reduction per enemy hit BEFORE Wizard Shield (clamped min 1). */
export function applyDamageToWizard(
  state: ActiveRunSave,
  rawDamage: number,
  defence: number,
  events: BattleAnimationEvent[],
  isReflectOrThorns = false,
): { state: ActiveRunSave; blockedByDefence: number; shieldAbsorbed: number; hpLost: number } {
  const mitigated = isReflectOrThorns
    ? Math.max(1, Math.round(rawDamage))
    : Math.max(1, Math.round(rawDamage - Math.max(0, defence)));
  const blockedByDefence = isReflectOrThorns ? 0 : Math.max(0, Math.round(rawDamage) - mitigated);

  let remaining = mitigated;
  let shield = state.wizard.shield;
  const shieldAbsorbed = Math.min(shield, remaining);
  shield -= shieldAbsorbed;
  remaining -= shieldAbsorbed;

  const newHp = Math.max(0, state.wizard.hp - remaining);
  const hpLost = state.wizard.hp - newHp;

  events.push({
    type: 'damage',
    target: 'wizard',
    amount: mitigated,
    shieldAbsorbed,
    hpLost,
    isReflect: isReflectOrThorns,
  });

  return {
    state: { ...state, wizard: { ...state.wizard, shield, hp: newHp } },
    blockedByDefence,
    shieldAbsorbed,
    hpLost,
  };
}

function grantShieldPct(ctx: CombatContext, maxHpPct: number): void {
  const amount = Math.max(1, Math.round(ctx.state.wizard.maxHp * (maxHpPct / 100) * ctx.shieldMult));
  ctx.state = {
    ...ctx.state,
    wizard: { ...ctx.state.wizard, shield: ctx.state.wizard.shield + amount },
  };
  ctx.events.push({ type: 'shield', target: 'wizard', amount });
}

function healMaxHpPct(ctx: CombatContext, maxHpPct: number): void {
  const amount = Math.max(1, Math.round(ctx.state.wizard.maxHp * (maxHpPct / 100)));
  const nextHp = Math.min(ctx.state.wizard.maxHp, ctx.state.wizard.hp + amount);
  const actual = nextHp - ctx.state.wizard.hp;
  ctx.state = { ...ctx.state, wizard: { ...ctx.state.wizard, hp: nextHp } };
  if (actual > 0) ctx.events.push({ type: 'heal', target: 'wizard', amount: actual });
}

function grantStones(ctx: CombatContext, amount: number, reason: string): void {
  if (amount <= 0) return;
  ctx.state = { ...ctx.state, stones: ctx.state.stones + amount };
  ctx.events.push({ type: 'stone_gain', amount, reason });
}

function applyBurn(ctx: CombatContext, enemyUid: string, stacks: number): void {
  ctx.state = {
    ...ctx.state,
    enemies: ctx.state.enemies.map((e) =>
      e.uid !== enemyUid || e.hp <= 0
        ? e
        : {
            ...e,
            burnStacks: Math.min(BURN_MAX_STACKS, e.burnStacks + stacks),
            burnTurns: BURN_DURATION_TURNS,
          },
    ),
  };
  ctx.events.push({ type: 'status', target: enemyUid, status: 'burn', stacks, turns: BURN_DURATION_TURNS });
}

function applyChill(ctx: CombatContext, enemyUid: string): void {
  ctx.state = {
    ...ctx.state,
    enemies: ctx.state.enemies.map((e) => {
      if (e.uid !== enemyUid || e.hp <= 0) return e;
      if (e.chillDelayApplied >= CHILL_MAX_DELAY_PER_CYCLE) return e;
      let chargeRemaining = e.chargeRemaining;
      let intent = e.intent;
      if (intent === 'charging_ultra' || intent === 'ultra_execute') {
        chargeRemaining += 1;
        intent = 'charging_ultra';
      }
      return {
        ...e,
        chillDelayApplied: e.chillDelayApplied + 1,
        chargeRemaining,
        intent,
      };
    }),
  };
  ctx.events.push({ type: 'status', target: enemyUid, status: 'chill', turns: 1 });
}

function applyFreeze(ctx: CombatContext, enemyUid: string, allowBoss = true): void {
  ctx.state = {
    ...ctx.state,
    enemies: ctx.state.enemies.map((e) => {
      if (e.uid !== enemyUid || e.hp <= 0) return e;
      const def = getEnemyDef(e.enemyId);
      if (!allowBoss && def?.rank === 'boss') return e;
      return { ...e, frozenTurns: Math.max(e.frozenTurns, 1) };
    }),
  };
  ctx.events.push({ type: 'status', target: enemyUid, status: 'freeze', turns: 1 });
}

function applyMarked(ctx: CombatContext, enemyUid: string): void {
  ctx.state = {
    ...ctx.state,
    enemies: ctx.state.enemies.map((e) =>
      e.uid !== enemyUid || e.hp <= 0
        ? e
        : { ...e, markedTurns: Math.max(e.markedTurns, MARKED_DURATION_TURNS) },
    ),
  };
  ctx.events.push({ type: 'status', target: enemyUid, status: 'marked', turns: MARKED_DURATION_TURNS });
}

/** Applies the category utility/status effect of a single reel (used by normal cast & Chaos ×2 strongest effect). */
function applyReelUtility(ctx: CombatContext, reel: SlotReel, targetUids: readonly string[]): void {
  const spell = getSpellDef(reel.spellId);
  if (!spell) return;
  const N = reel.rolledNumber;

  if (spell.baseShieldPct || spell.perNumberShieldPct) {
    grantShieldPct(ctx, (spell.baseShieldPct ?? 0) + (spell.perNumberShieldPct ?? 0) * N);
  }
  if (spell.baseHealPct || spell.perNumberHealPct) {
    healMaxHpPct(ctx, (spell.baseHealPct ?? 0) + (spell.perNumberHealPct ?? 0) * N);
  }
  if (spell.baseStones || spell.perNumberStones) {
    grantStones(ctx, (spell.baseStones ?? 0) + (spell.perNumberStones ?? 0) * N, spell.id);
  }
  if (spell.baseOverload) {
    ctx.overloadGainTotal += spell.baseOverload;
  }

  for (const uid of targetUids) {
    if (spell.baseBurnStacks) applyBurn(ctx, uid, spell.baseBurnStacks);
    if (spell.statuses?.includes('chill')) applyChill(ctx, uid);
    if (spell.statuses?.includes('freeze')) applyFreeze(ctx, uid, true);
    if (spell.statuses?.includes('marked')) applyMarked(ctx, uid);
  }
}

/** Resolves a single reel's damage + utility + exact-number triggers. */
function executeReel(
  ctx: CombatContext,
  reel: SlotReel,
  mult: number,
  skipUtility = false,
): void {
  const spell = getSpellDef(reel.spellId);
  if (!spell) return;

  // Check exact-number triggers
  let castCount = 1;
  let forceCritAndChain = false;
  for (const id of reel.exactTriggerItemIds) {
    ctx.triggeredRelicIds.add(id);
    const sp = ctx.derived.specials.find((s) => s.itemId === id)?.special;
    if (sp?.kind !== 'on_exact_number') continue;
    if (sp.action === 'double_cast') castCount = 2;
    else if (sp.action === 'chill_all_and_shield') {
      for (const e of getLivingEnemies(ctx.state.enemies)) applyChill(ctx, e.uid);
      grantShieldPct(ctx, 10);
    } else if (sp.action === 'auto_crit_and_chain') {
      forceCritAndChain = true;
    } else if (sp.action === 'double_shield') {
      ctx.shieldMult = 2;
    }
  }

  const isUltra = reel.rolledNumber >= 8;
  const isRare = reel.rolledNumber >= 5 && reel.rolledNumber <= 7;

  for (let c = 0; c < castCount; c++) {
    const living = getLivingEnemies(ctx.state.enemies);
    if (living.length === 0) break;
    ctx.castSpellIds.push(spell.id);

    const targetList =
      forceCritAndChain || spell.target === 'all'
        ? living
        : spell.target === 'three'
          ? selectTargets(living, 3, ctx.targetUid)
          : spell.target === 'two'
            ? selectTargets(living, 2, ctx.targetUid)
            : selectTargets(living, 1, ctx.targetUid);

    ctx.events.push({
      type: 'spell_cast',
      spellId: spell.id,
      element: spell.element,
      tier: spell.tier,
      targetUids: targetList.map((e) => e.uid),
      vfxCue: spell.vfxCue,
      rolledNumber: reel.rolledNumber,
      isMulticast: c > 0,
      isUltraShowstopper: isUltra,
      isRareAddon: isRare,
    });

    if (isUltra) {
      ctx.events.push({ type: 'camera_shake', intensity: 0.25 });
    }

    const baseDmg =
      computeSpellBaseDamage(ctx.derived.effectivePower, spell.id, reel.rolledNumber) * mult;

    for (const enemy of targetList) {
      dealDamageToEnemy(ctx, enemy.uid, baseDmg, spell.element, {
        guaranteedCrit: forceCritAndChain || (spell.id === 'spell_astral_maelstrom'),
        isSingleTarget: targetList.length === 1,
        isUltraShowstopper: isUltra,
        isRareAddon: isRare,
      });
    }

    // Cataclysm Quake also slams for 100% current Shield
    if (spell.id === 'spell_cataclysm_quake' && ctx.state.wizard.shield > 0) {
      const slamDmg = ctx.state.wizard.shield;
      for (const enemy of getLivingEnemies(ctx.state.enemies)) {
        dealDamageToEnemy(ctx, enemy.uid, slamDmg, 'earth', { isUltraShowstopper: true });
      }
    }

    if (!skipUtility) {
      applyReelUtility(
        ctx,
        reel,
        targetList.map((e) => e.uid),
      );
    }
  }
}

/** Executes a T4–T5 Sacrifice Ultra (destroys lowest-tier T1–T3 item first!). */
function executeSacrificeUltra(ctx: CombatContext, itemId: string): void {
  const spEntry = ctx.derived.specials.find((s) => s.itemId === itemId);
  if (!spEntry || spEntry.special.kind !== 'sacrifice_ultra') return;

  const sac = sacrificeLowestEligibleItem(ctx.state, spEntry.special.maxSacrificeTier, itemId);
  if (!sac.sacrificedItemId) return;
  ctx.state = sac.state;
  ctx.events.push(...sac.events);
  ctx.triggeredRelicIds.add(itemId);

  const living = getLivingEnemies(ctx.state.enemies);
  if (living.length === 0) return;

  ctx.events.push({ type: 'camera_shake', intensity: 0.32 });
  ctx.events.push({ type: 'hit_stop', durationMs: 110 });

  switch (spEntry.special.ultraKey) {
    case 'fire_super_burn': {
      ctx.events.push({
        type: 'banner',
        text: 'SUPER BURN ULTRA!',
        tone: 'ultra',
        isUltraShowstopper: true,
      });
      // ×3 Fire damage over the next 2 rounds!
      const perTurnDmg = Math.max(1, Math.round(ctx.derived.effectivePower * 3));
      for (const e of living) {
        dealDamageToEnemy(ctx, e.uid, ctx.derived.effectivePower * 2.2, 'fire', {
          isUltraShowstopper: true,
        });
        ctx.state = {
          ...ctx.state,
          enemies: ctx.state.enemies.map((en) =>
            en.uid !== e.uid || en.hp <= 0
              ? en
              : { ...en, superBurnTurns: 2, superBurnDamage: perTurnDmg },
          ),
        };
        ctx.events.push({ type: 'status', target: e.uid, status: 'super_burn', turns: 2 });
      }
      break;
    }
    case 'ice_absolute_zero': {
      ctx.events.push({
        type: 'banner',
        text: 'ABSOLUTE ZERO ULTRA!',
        tone: 'ultra',
        isUltraShowstopper: true,
      });
      for (const e of living) {
        dealDamageToEnemy(ctx, e.uid, ctx.derived.effectivePower * 2.6, 'ice', {
          isUltraShowstopper: true,
        });
        applyFreeze(ctx, e.uid, true);
      }
      grantShieldPct(ctx, 25);
      break;
    }
    case 'electric_overload_storm': {
      ctx.events.push({
        type: 'banner',
        text: 'OVERLOAD STORM ULTRA!',
        tone: 'ultra',
        isUltraShowstopper: true,
      });
      for (const e of living) {
        dealDamageToEnemy(ctx, e.uid, ctx.derived.effectivePower * 2.5, 'electric', {
          guaranteedCrit: true,
          isUltraShowstopper: true,
        });
        applyMarked(ctx, e.uid);
      }
      ctx.overloadGainTotal += 35;
      break;
    }
    case 'earth_cataclysm': {
      ctx.events.push({
        type: 'banner',
        text: 'CATACLYSM ULTRA!',
        tone: 'ultra',
        isUltraShowstopper: true,
      });
      grantShieldPct(ctx, 35);
      const slamDmg = Math.max(ctx.derived.effectivePower * 2, ctx.state.wizard.shield * 2);
      for (const e of living) {
        dealDamageToEnemy(ctx, e.uid, slamDmg, 'earth', { isUltraShowstopper: true });
      }
      break;
    }
    case 'chaos_crown_burst': {
      ctx.events.push({
        type: 'banner',
        text: 'CROWN OF CHAOS +100%!',
        tone: 'chaos',
        isUltraShowstopper: true,
        chaosTier: 5,
      });
      for (const e of living) {
        dealDamageToEnemy(ctx, e.uid, ctx.derived.effectivePower * 2.2, 'chaos', {
          isUltraShowstopper: true,
        });
      }
      break;
    }
  }
}

/** Executes a Same-Element Override special (replacing default ×1.2/×1.5/...). */
function executeSameElementOverride(ctx: CombatContext, itemId: string): void {
  const sp = ctx.derived.specials.find((s) => s.itemId === itemId)?.special;
  if (!sp || sp.kind !== 'same_element_override') return;
  ctx.triggeredRelicIds.add(itemId);

  const living = getLivingEnemies(ctx.state.enemies);
  if (living.length === 0) return;

  switch (sp.overrideKey) {
    case 'fire_2_burn_splash':
      for (const e of living) {
        applyBurn(ctx, e.uid, 2);
        dealDamageToEnemy(ctx, e.uid, ctx.derived.effectivePower * 0.4, 'fire', {
          isRareAddon: true,
        });
      }
      break;
    case 'ice_3_freeze_shield':
      for (const e of living) applyFreeze(ctx, e.uid, true);
      grantShieldPct(ctx, 20);
      break;
    case 'electric_2_chain_all_mark':
      for (const e of living) {
        dealDamageToEnemy(ctx, e.uid, ctx.derived.effectivePower * 0.9, 'electric', {
          isRareAddon: true,
        });
        applyMarked(ctx, e.uid);
      }
      break;
    case 'earth_2_shield_slam': {
      const dmg = Math.max(ctx.derived.effectivePower * 0.8, ctx.state.wizard.shield);
      for (const e of living) {
        dealDamageToEnemy(ctx, e.uid, dmg, 'earth', { isRareAddon: true });
      }
      break;
    }
  }
}

/** Executes a 2-element reaction bonus blast. */
function executeReaction(ctx: CombatContext, rxId: ReactionType): void {
  const rx = REACTION_BY_ID[rxId];
  const living = getLivingEnemies(ctx.state.enemies);
  if (living.length === 0) return;

  ctx.events.push({
    type: 'reaction',
    reaction: rxId,
    targetUid: living[0]!.uid,
    bonusDamage: Math.round(ctx.derived.effectivePower * (rx.bonusPowerPct / 100)),
    comboBanner: { text: `${rx.name.toUpperCase()}!`, tone: 'reaction' },
    isRareAddon: true,
  });

  for (const e of living) {
    dealDamageToEnemy(ctx, e.uid, ctx.derived.effectivePower * (rx.bonusPowerPct / 100), rx.damageType, {
      isRareAddon: true,
    });
    if (rxId === 'magma_quake') applyBurn(ctx, e.uid, 2);
    if (rxId === 'superconduct') {
      applyMarked(ctx, e.uid);
      applyChill(ctx, e.uid);
    }
    if (rxId === 'permafrost_wall') applyChill(ctx, e.uid);
  }

  if (rxId === 'overload') ctx.overloadGainTotal += 18;
  if (rxId === 'magma_quake') grantShieldPct(ctx, 10);
  if (rxId === 'permafrost_wall') grantShieldPct(ctx, 18);
  if (rxId === 'magnet_pulse') {
    grantShieldPct(ctx, 10);
    grantStones(ctx, 12, 'magnet_pulse');
  }
}

/**
 * Resolves the rolled v3.0 spin (player cast or tap-to-release special).
 */
export function resolveV3Cast(
  state: ActiveRunSave,
  preferredTargetUid?: string | null,
): {
  state: ActiveRunSave;
  events: BattleAnimationEvent[];
  highestHit: number;
  defeatedEnemyIds: string[];
  castSpellIds: string[];
  triggeredRelicIds: string[];
  overloadTriggered: boolean;
} {
  const slot = state.slotState;
  if (!slot) {
    return {
      state,
      events: [],
      highestHit: 0,
      defeatedEnemyIds: [],
      castSpellIds: [],
      triggeredRelicIds: [],
      overloadTriggered: false,
    };
  }

  const derived = computeWizardDerivedStats(state.activeGrid, state.wizard);
  const ctx: CombatContext = {
    state,
    events: [],
    derived,
    targetUid: preferredTargetUid ?? state.selectedTargetUid ?? null,
    highestHit: 0,
    defeatedEnemyIds: [],
    castSpellIds: [],
    overloadGainTotal: 0,
    hitEnemyUids: new Set(),
    shieldMult: 1,
    triggeredRelicIds: new Set(),
  };

  // Pre-scan Earth exact-number 2 (double Shield) so it applies to the whole cast
  for (const r of slot.reels) {
    if (r.isFizzle) continue;
    for (const id of r.exactTriggerItemIds) {
      const sp = derived.specials.find((s) => s.itemId === id)?.special;
      if (sp?.kind === 'on_exact_number' && sp.action === 'double_shield') {
        ctx.shieldMult = 2;
      }
    }
  }

  // 1. Trigger 0-roll item specials for any fizzled reel
  const fizzleCount = slot.reels.filter((r) => r.isFizzle || r.rolledNumber === 0).length;
  for (let i = 0; i < fizzleCount; i++) {
    for (const sp of derived.specials) {
      if (sp.special.kind !== 'on_zero_roll') continue;
      ctx.triggeredRelicIds.add(sp.itemId);
      if (sp.special.shieldMaxHpPct) grantShieldPct(ctx, sp.special.shieldMaxHpPct);
      if (sp.special.bonusStones) grantStones(ctx, sp.special.bonusStones, sp.itemId);
      if (sp.special.overloadGain) ctx.overloadGainTotal += sp.special.overloadGain;
      if (sp.special.chaosDmgPct) {
        const primary = resolvePrimaryTarget(ctx.state.enemies, ctx.targetUid);
        if (primary) {
          dealDamageToEnemy(
            ctx,
            primary.uid,
            derived.effectivePower * (sp.special.chaosDmgPct / 100),
            'chaos',
            { isRareAddon: true },
          );
        }
      }
    }
  }

  const activeReels = slot.reels.filter((r) => !r.isFizzle && r.rolledNumber >= 1);

  // 2. CHAOS RESOLUTION (HIGHEST PRIORITY!)
  if (slot.chaosTier >= 3 && activeReels.length > 0) {
    const cTier = slot.chaosTier as 3 | 4 | 5;
    const tierMeta = CHAOS_BY_TIER[cTier];
    ctx.events.push({
      type: 'banner',
      text: `${tierMeta.name.toUpperCase()}!`,
      tone: 'chaos',
      isUltraShowstopper: true,
      chaosTier: cTier,
      comboBanner: { text: `${tierMeta.name.toUpperCase()}!`, tone: 'chaos' },
    });
    ctx.events.push({ type: 'camera_shake', intensity: 0.34 });

    const sumBase = activeReels.reduce(
      (acc, r) => acc + computeSpellBaseDamage(derived.effectivePower, r.spellId, r.rolledNumber),
      0,
    );

    // Chaos 3 (×2): keep ONLY strongest category's effect
    if (cTier === 3) {
      let strongest = activeReels[0]!;
      let bestDmg = -1;
      for (const r of activeReels) {
        const d = computeSpellBaseDamage(derived.effectivePower, r.spellId, r.rolledNumber);
        if (d > bestDmg) {
          bestDmg = d;
          strongest = r;
        }
      }
      const living = getLivingEnemies(ctx.state.enemies);
      applyReelUtility(
        ctx,
        strongest,
        living.map((e) => e.uid),
      );
    }

    const totalChaosDmg = sumBase * tierMeta.multiplier;
    for (const enemy of getLivingEnemies(ctx.state.enemies)) {
      // Chaos 5: strip ONLY wizard-applied debuffs (NEVER shield or enemy buffs!) & deal ×2!
      let finalMult = 1;
      if (cTier === 5) {
        const hasWizardDebuff =
          enemy.burnStacks > 0 ||
          (enemy.superBurnTurns ?? 0) > 0 ||
          enemy.chillDelayApplied > 0 ||
          enemy.frozenTurns > 0 ||
          enemy.markedTurns > 0;
        if (hasWizardDebuff) {
          ctx.state = {
            ...ctx.state,
            enemies: ctx.state.enemies.map((e) =>
              e.uid !== enemy.uid
                ? e
                : {
                    ...e,
                    burnStacks: 0,
                    burnTurns: 0,
                    superBurnTurns: 0,
                    superBurnDamage: 0,
                    chillDelayApplied: 0,
                    frozenTurns: 0,
                    markedTurns: 0,
                  },
            ),
          };
          ctx.events.push({ type: 'status', target: enemy.uid, status: 'cleanse' });
          finalMult = 2;
        }
      }

      // Chaos damage ALWAYS bypasses enemy shield (enemy shield stays active!)
      dealDamageToEnemy(ctx, enemy.uid, totalChaosDmg * finalMult, 'chaos', {
        isUltraShowstopper: true,
        chaosTier: cTier,
        consumeMarked: cTier === 5 ? false : true,
      });
    }

    // Optional T5 Crown of Chaos sacrifice burst
    const crownEntry = derived.specials.find(
      (s) => s.special.kind === 'sacrifice_ultra' && s.special.triggerElement === 'chaos',
    );
    if (crownEntry) {
      executeSacrificeUltra(ctx, crownEntry.itemId);
    }
  } else if (activeReels.length > 0) {
    // 3. NORMAL / SAME-ELEMENT / REACTION / SACRIFICE ULTRA
    // Always release highest priority spell first: ultra -> rare (spell) -> normal
    const tierPriority: Record<string, number> = { ultra: 3, rare: 2, normal: 1 };
    const orderedReels = [...activeReels].sort((a, b) => {
      const pa = tierPriority[getSpellDef(a.spellId)?.tier ?? 'normal'] ?? 1;
      const pb = tierPriority[getSpellDef(b.spellId)?.tier ?? 'normal'] ?? 1;
      if (pb !== pa) return pb - pa;
      return a.index - b.index;
    });

    const overriddenHandled = new Set<string>();
    const firedSacrifice = new Set<string>();

    for (const reel of orderedReels) {
      if (getLivingEnemies(ctx.state.enemies).length === 0) break;
      const group = slot.sameElementGroups[reel.element];
      const mult = group ? group.multiplier : 1;
      executeReel(ctx, reel, mult, false);

      if (group?.overrideItemId && !overriddenHandled.has(group.overrideItemId)) {
        overriddenHandled.add(group.overrideItemId);
        executeSameElementOverride(ctx, group.overrideItemId);
      }

      if (
        reel.sacrificeUltraItemId &&
        !firedSacrifice.has(reel.sacrificeUltraItemId) &&
        getLivingEnemies(ctx.state.enemies).length > 0
      ) {
        firedSacrifice.add(reel.sacrificeUltraItemId);
        executeSacrificeUltra(ctx, reel.sacrificeUltraItemId);
      }

      if (getLivingEnemies(ctx.state.enemies).length === 0) break;

      // Item specials: same-element & different-element cast triggers
      for (const sp of derived.specials) {
        if (sp.special.kind === 'on_same_element_cast' && sp.special.element === reel.element) {
          ctx.triggeredRelicIds.add(sp.itemId);
          if (sp.special.healMaxHpPct) healMaxHpPct(ctx, sp.special.healMaxHpPct);
          if (sp.special.shieldMaxHpPct) grantShieldPct(ctx, sp.special.shieldMaxHpPct);
          if (sp.special.bonusStones) grantStones(ctx, sp.special.bonusStones, sp.itemId);
        } else if (
          sp.special.kind === 'on_diff_element_cast' &&
          sp.special.excludeElement !== reel.element
        ) {
          ctx.triggeredRelicIds.add(sp.itemId);
          if (sp.special.shieldMaxHpPct) grantShieldPct(ctx, sp.special.shieldMaxHpPct);
          if (sp.special.healMaxHpPct) healMaxHpPct(ctx, sp.special.healMaxHpPct);
          if (sp.special.applyBurnAll) {
            for (const e of getLivingEnemies(ctx.state.enemies)) {
              applyBurn(ctx, e.uid, sp.special.applyBurnAll);
            }
          }
          if (sp.special.applyMarkPrimary) {
            const p = resolvePrimaryTarget(ctx.state.enemies, ctx.targetUid);
            if (p) applyMarked(ctx, p.uid);
          }
        }
      }
    }

    // Fire 2-element reactions
    for (const rxId of slot.reactions) {
      if (getLivingEnemies(ctx.state.enemies).length === 0) break;
      executeReaction(ctx, rxId);
    }

    // Colored directional edge cast bonuses
    if (derived.edgeShieldOnCastPct > 0) grantShieldPct(ctx, derived.edgeShieldOnCastPct);
    if (derived.edgeHealOnCastPct > 0) healMaxHpPct(ctx, derived.edgeHealOnCastPct);
  }

  // 4. Apply Overload Bar gain (with edge Overload % bonus)
  const scaledGain = Math.round(ctx.overloadGainTotal * derived.overloadGainMult);
  const nextOverload = ctx.state.overloadCharge + scaledGain;
  const overloadTriggered = nextOverload >= ctx.state.overloadThreshold;
  ctx.state = { ...ctx.state, overloadCharge: nextOverload };

  if (scaledGain > 0) {
    ctx.events.push({
      type: 'overload_gain',
      amount: scaledGain,
      triggered: overloadTriggered,
      overloadGain: scaledGain,
      overloadTriggered,
    });
  }

  return {
    state: ctx.state,
    events: tagBeatAndLanes(ctx.events, 'wizard_cast'),
    highestHit: ctx.highestHit,
    defeatedEnemyIds: ctx.defeatedEnemyIds,
    castSpellIds: ctx.castSpellIds,
    triggeredRelicIds: [...ctx.triggeredRelicIds],
    overloadTriggered,
  };
}

/** Calculates per-stack Burn tick capped at 100% effective Wizard Power. */
export function calculateBurnTickPerStack(enemyMaxHp: number, effectivePower: number): number {
  return Math.min(effectivePower, enemyMaxHp * (BURN_MAX_HP_PCT_PER_STACK / 100));
}

/** Resolves all living enemies' turn (Burn/Super Burn DOTs, flat Defence, minion spawning). */
export function resolveEnemyTurn(state: ActiveRunSave): {
  state: ActiveRunSave;
  events: BattleAnimationEvent[];
  defeatedEnemyIds: string[];
} {
  const derived = computeWizardDerivedStats(state.activeGrid, state.wizard);
  let curState = state;
  const events: BattleAnimationEvent[] = [];
  const defeatedEnemyIds: string[] = [];
  const newSummons: ActiveEnemyState[] = [];

  for (const snapshot of [...state.enemies]) {
    let enemy = curState.enemies.find((e) => e.uid === snapshot.uid);
    if (!enemy || enemy.hp <= 0) continue;
    const def = getEnemyDef(enemy.enemyId);
    if (!def) continue;

    // 1. Tick standard Burn
    if (enemy.burnTurns > 0 && enemy.burnStacks > 0) {
      const burnDmg = Math.max(
        1,
        Math.round(calculateBurnTickPerStack(enemy.maxHp, derived.effectivePower) * enemy.burnStacks),
      );
      const nextHp = Math.max(0, enemy.hp - burnDmg);
      enemy = {
        ...enemy,
        hp: nextHp,
        burnTurns: enemy.burnTurns - 1,
        burnStacks: enemy.burnTurns - 1 <= 0 ? 0 : enemy.burnStacks,
      };
      events.push({
        type: 'damage',
        target: enemy.uid,
        amount: burnDmg,
        shieldAbsorbed: 0,
        hpLost: burnDmg,
        element: 'fire',
        damageType: 'fire',
        isDot: true,
      });
    }

    // 2. Tick T5 Inferno Greatsword Super Burn (×3 Fire DMG for 2 rounds!)
    if (enemy.hp > 0 && (enemy.superBurnTurns ?? 0) > 0 && (enemy.superBurnDamage ?? 0) > 0) {
      const sbDmg = enemy.superBurnDamage!;
      const nextHp = Math.max(0, enemy.hp - sbDmg);
      const rem = (enemy.superBurnTurns ?? 1) - 1;
      enemy = {
        ...enemy,
        hp: nextHp,
        superBurnTurns: rem,
        superBurnDamage: rem <= 0 ? 0 : enemy.superBurnDamage,
      };
      events.push({
        type: 'damage',
        target: enemy.uid,
        amount: sbDmg,
        shieldAbsorbed: 0,
        hpLost: sbDmg,
        element: 'fire',
        damageType: 'fire',
        isDot: true,
      });
    }

    curState = {
      ...curState,
      enemies: curState.enemies.map((e) => (e.uid === enemy!.uid ? enemy! : e)),
    };

    if (enemy.hp <= 0) {
      defeatedEnemyIds.push(enemy.enemyId);
      const killGain = enemy.isSummon
        ? OVERLOAD_GAIN_MINION_KILL
        : def.rank === 'boss'
          ? OVERLOAD_GAIN_BOSS_KILL
          : def.rank === 'elite'
            ? OVERLOAD_GAIN_ELITE_KILL
            : OVERLOAD_GAIN_NORMAL_KILL;
      curState = { ...curState, overloadCharge: curState.overloadCharge + killGain };
      events.push({
        type: 'enemy_defeated',
        enemyUid: enemy.uid,
        enemyId: enemy.enemyId,
        rank: def.rank,
        isSummon: enemy.isSummon,
      });
      continue;
    }

    // 3. Frozen skips turn (countdown paused)
    if (enemy.frozenTurns > 0) {
      enemy = { ...enemy, frozenTurns: enemy.frozenTurns - 1 };
      curState = {
        ...curState,
        enemies: curState.enemies.map((e) => (e.uid === enemy!.uid ? enemy! : e)),
      };
      continue;
    }

    const dmgBuffMult =
      enemy.allyDmgBuffTurns && enemy.allyDmgBuffTurns > 0
        ? 1 + (enemy.allyDmgBuffPct ?? 0) / 100
        : 1;
    const enrageMult = enemy.enraged ? 1.25 : 1;
    const attackDmg = Math.round(enemy.dmg * enrageMult * dmgBuffMult);
    const ultraDmg = Math.round(enemy.ultraDmg * enrageMult);

    // 4. Charging / Ultra execute / Elite & Boss Equipped Item Passives
    if (enemy.equippedItemIds && enemy.equippedItemIds.length > 0 && enemy.hp > 0) {
      for (const eqId of enemy.equippedItemIds) {
        if (eqId === 'item_fire_glove') {
          const heal = Math.max(1, Math.round(enemy.maxHp * 0.02));
          enemy = { ...enemy, hp: Math.min(enemy.maxHp, enemy.hp + heal) };
          events.push({ type: 'heal', target: enemy.uid, amount: heal });
        } else if (eqId === 'item_stone_bracer' || eqId === 'item_frost_charm') {
          const shd = Math.max(2, Math.round(enemy.maxHp * 0.04));
          enemy = { ...enemy, shield: enemy.shield + shd };
          events.push({ type: 'shield', target: enemy.uid, amount: shd });
        }
      }
    }

    if (enemy.intent === 'charging_ultra' && enemy.chargeRemaining > 0) {
      const rem = enemy.chargeRemaining - 1;
      enemy = {
        ...enemy,
        chargeRemaining: rem,
        intent: rem <= 0 ? 'ultra_execute' : 'charging_ultra',
      };
      events.push({
        type: 'enemy_action',
        enemyUid: enemy.uid,
        intent: enemy.intent,
        spellName: def.ultraName,
      });
    } else if (enemy.intent === 'ultra_execute') {
      const hit = applyDamageToWizard(curState, ultraDmg, derived.defence, events);
      curState = hit.state;
      events.push({
        type: 'enemy_action',
        enemyUid: enemy.uid,
        intent: 'ultra_execute',
        spellName: def.ultraName ?? 'Special Blast',
        blockedByDefence: hit.blockedByDefence,
      });
      enemy = {
        ...enemy,
        intent: 'attack',
        chargeRemaining: 0,
        chillDelayApplied: 0,
      };
    } else if (
      def.traits.includes('summoner') &&
      !enemy.summonUsed &&
      curState.enemies.filter((e) => e.hp > 0).length + newSummons.length < 3 &&
      (enemy.turnCounter ?? 0) >= 1
    ) {
      // Spawn a smaller minion (defeating it fills +25 Overload!)
      const biome = getBiomeForStage(curState.stage);
      const minionId = BIOME_MINION_ID[biome];
      const r = randomInt(curState.rngState, 0, 0xffffff);
      curState = { ...curState, rngState: r.nextState };
      const minion = createActiveEnemy(
        minionId,
        `min_${curState.turn}_${r.value.toString(16)}`,
        curState.stage,
        0.45,
        0.55,
        true,
      );
      newSummons.push(minion);
      enemy = { ...enemy, summonUsed: true, intent: 'attack' };
      events.push({
        type: 'enemy_action',
        enemyUid: enemy.uid,
        intent: 'summon',
        summonedEnemyUid: minion.uid,
      });
    } else {
      const hit = applyDamageToWizard(curState, attackDmg, derived.defence, events);
      curState = hit.state;

      // Siphon steals 5 Stones if unshielded
      if (def.traits.includes('siphon') && hit.hpLost > 0 && curState.stones > 0) {
        const stolen = Math.min(5, curState.stones);
        curState = { ...curState, stones: curState.stones - stolen };
        events.push({
          type: 'enemy_action',
          enemyUid: enemy.uid,
          intent: 'attack',
          blockedByDefence: hit.blockedByDefence,
          stoleStones: stolen,
        });
      } else {
        events.push({
          type: 'enemy_action',
          enemyUid: enemy.uid,
          intent: 'attack',
          blockedByDefence: hit.blockedByDefence,
        });
      }

      // Queue next Ultra for Elites/Bosses
      if (def.chargeTurns && def.ultraDmgMod && (enemy.turnCounter ?? 0) % 2 === 1) {
        enemy = {
          ...enemy,
          intent: 'charging_ultra',
          chargeRemaining: def.chargeTurns,
          chillDelayApplied: 0,
        };
      }
    }

    // Decrement marked & ally buffs
    enemy = {
      ...enemy,
      turnCounter: (enemy.turnCounter ?? 0) + 1,
      markedTurns: Math.max(0, enemy.markedTurns - 1),
      allyDmgBuffTurns: Math.max(0, (enemy.allyDmgBuffTurns ?? 0) - 1),
    };

    curState = {
      ...curState,
      enemies: curState.enemies.map((e) => (e.uid === enemy!.uid ? enemy! : e)),
    };

    if (curState.wizard.hp <= 0) break;
  }

  if (newSummons.length > 0) {
    curState = { ...curState, enemies: [...curState.enemies, ...newSummons] };
  }

  // Silence unused constant warning while keeping reflect hook available
  void REFLECT_PCT;
  void scaleByReforge;

  return {
    state: curState,
    events: tagBeatAndLanes(events, 'enemy_counter'),
    defeatedEnemyIds,
  };
}
