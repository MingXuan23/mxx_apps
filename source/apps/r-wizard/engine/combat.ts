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
  const defCheck = getEnemyDef(enemy.enemyId);

  // Assassin family dodge with smoke puff!
  if (defCheck?.traits.includes('assassin') && defCheck.dodgePct && damageType !== 'chaos') {
    const r = randomInt(ctx.state.rngState, 1, 100);
    ctx.state = { ...ctx.state, rngState: r.nextState };
    if (r.value <= defCheck.dodgePct) {
      ctx.events.push({ type: 'banner', text: 'SMOKE DODGE!', tone: 'info' });
      return { finalDmg: 0, hpLost: 0, defeated: false };
    }
  }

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

/** Destroys the first matching item on the active grid (for Phoenix revive & T1-T2 consumables). */
function destroyFirstActiveItem(
  state: ActiveRunSave,
  itemId: string,
  events: BattleAnimationEvent[],
): { state: ActiveRunSave; destroyed: boolean } {
  const nextGrid = state.activeGrid.map((row) => [...row]);
  for (let r = 0; r < nextGrid.length; r++) {
    for (let c = 0; c < nextGrid[r]!.length; c++) {
      const it = nextGrid[r]![c];
      if (it && it.itemId === itemId) {
        const def = getItemDef(itemId);
        nextGrid[r]![c] = null;
        events.push({
          type: 'item_event',
          action: 'destroy',
          itemId,
          uid: it.uid,
          dustElement: def?.category ?? 'general',
        });
        return { state: { ...state, activeGrid: nextGrid }, destroyed: true };
      }
    }
  }
  return { state, destroyed: false };
}

/** Applies flat Defence reduction per enemy hit BEFORE Wizard Shield (clamped min 1). */
function rollWizardDodge(
  state: ActiveRunSave,
  dodgeChancePct: number,
): { state: ActiveRunSave; evaded: boolean } {
  if (dodgeChancePct <= 0) return { state, evaded: false };
  const r = randomInt(state.rngState, 1, 100);
  return {
    state: { ...state, rngState: r.nextState },
    evaded: r.value <= Math.min(55, dodgeChancePct),
  };
}

export function applyDamageToWizard(
  state: ActiveRunSave,
  rawDamage: number,
  defence: number,
  events: BattleAnimationEvent[],
  isReflectOrThorns = false,
): { state: ActiveRunSave; blockedByDefence: number; shieldAbsorbed: number; hpLost: number } {
  let cur = state;

  // T3 Mirage Cloak: 100% dodge next attack within 3 rounds!
  if (!isReflectOrThorns && (cur.tempBuffs?.dodge100Turns ?? 0) > 0) {
    events.push({ type: 'banner', text: 'MIRAGE DODGE!', tone: 'info' });
    return {
      state: {
        ...cur,
        tempBuffs: { ...cur.tempBuffs, dodge100Turns: 0 },
      },
      blockedByDefence: Math.round(rawDamage),
      shieldAbsorbed: 0,
      hpLost: 0,
    };
  }

  let effectiveRaw = rawDamage;
  if (!isReflectOrThorns) {
    if (cur.chaosOrb?.phase === 'charging') effectiveRaw *= 0.6;
    if ((cur.tempBuffs?.dmgReduceTurns ?? 0) > 0 && (cur.tempBuffs?.dmgReducePct ?? 0) > 0) {
      effectiveRaw *= 1 - (cur.tempBuffs!.dmgReducePct! / 100);
    }
  }

  const mitigated = isReflectOrThorns
    ? Math.max(1, Math.round(effectiveRaw))
    : Math.max(1, Math.round(effectiveRaw - Math.max(0, defence)));
  const blockedByDefence = isReflectOrThorns ? 0 : Math.max(0, Math.round(rawDamage) - mitigated);

  let remaining = mitigated;
  let shield = cur.wizard.shield;
  const shieldAbsorbed = Math.min(shield, remaining);
  shield -= shieldAbsorbed;
  remaining -= shieldAbsorbed;

  const newHp = Math.max(0, cur.wizard.hp - remaining);
  const hpLost = cur.wizard.hp - newHp;

  events.push({
    type: 'damage',
    target: 'wizard',
    amount: mitigated,
    shieldAbsorbed,
    hpLost,
    isReflect: isReflectOrThorns,
  });

  cur = { ...cur, wizard: { ...cur.wizard, shield, hp: newHp } };

  // Earth Wall broken -> immediately switch to releasing (500% shield snapshot)!
  if (cur.chaosOrb?.phase === 'charging' && cur.chaosOrb.orbElement === 'earth' && shield <= 0 && shieldAbsorbed > 0) {
    cur = {
      ...cur,
      chaosOrb: {
        ...cur.chaosOrb,
        phase: 'releasing',
        roundsLeft: cur.chaosOrb.chargeRoundsTotal,
      },
    };
    events.push({ type: 'banner', text: 'EARTH WALL SHATTERED!', tone: 'combo' });
  }

  // Ice Storm charging + Wizard HP dropped (NOT shield) -> immediately release & freeze!
  if (cur.chaosOrb?.phase === 'charging' && cur.chaosOrb.orbElement === 'ice' && hpLost > 0) {
    const freezeTurns = cur.chaosOrb.chargeRoundsTotal;
    cur = {
      ...cur,
      chaosOrb: {
        ...cur.chaosOrb,
        phase: 'releasing',
        roundsLeft: freezeTurns,
      },
      enemies: cur.enemies.map((e) =>
        e.hp > 0 && (e.freezeImmuneTurns ?? 0) <= 0
          ? { ...e, frozenTurns: Math.max(e.frozenTurns, freezeTurns) }
          : e,
      ),
    };
    events.push({ type: 'banner', text: `ICE STORM! FREEZE ${freezeTurns}r`, tone: 'ultra' });
  }

  // Phoenix Aegis (T4 -> 50% HP) & Eternal Phoenix (T5 -> 80% HP, only after T4 used) once-per-run revive!
  if (cur.wizard.hp <= 0) {
    if (!cur.usedReviveT4) {
      const rev = destroyFirstActiveItem(cur, 'item_phoenix_aegis_t4', events);
      if (rev.destroyed) {
        const revHp = Math.max(1, Math.round(cur.wizard.maxHp * 0.5));
        cur = {
          ...rev.state,
          usedReviveT4: true,
          wizard: { ...rev.state.wizard, hp: revHp },
        };
        events.push({ type: 'heal', target: 'wizard', amount: revHp });
        events.push({ type: 'banner', text: 'PHOENIX REVIVE 50%!', tone: 'ultra', isUltraShowstopper: true });
      }
    }
    if (cur.wizard.hp <= 0 && cur.usedReviveT4 && !cur.usedReviveT5) {
      const rev = destroyFirstActiveItem(cur, 'item_eternal_phoenix_t5', events);
      if (rev.destroyed) {
        const revHp = Math.max(1, Math.round(cur.wizard.maxHp * 0.8));
        cur = {
          ...rev.state,
          usedReviveT5: true,
          wizard: { ...rev.state.wizard, hp: revHp },
        };
        events.push({ type: 'heal', target: 'wizard', amount: revHp });
        events.push({ type: 'banner', text: 'ETERNAL REVIVE 80%!', tone: 'ultra', isUltraShowstopper: true });
      }
    }
  }

  // T1-T2 Crisis HP-below consumables (destroy on trigger!)
  if (cur.wizard.hp > 0) {
    const hpPct = (cur.wizard.hp / Math.max(1, cur.wizard.maxHp)) * 100;
    const flatItems = cur.activeGrid.flat().filter((x): x is NonNullable<typeof x> => x !== null);
    for (const inst of flatItems) {
      const def = getItemDef(inst.itemId);
      if (def?.special?.kind !== 'on_hp_below') continue;
      if (hpPct < def.special.thresholdPct) {
        const des = destroyFirstActiveItem(cur, def.id, events);
        if (!des.destroyed) continue;
        cur = des.state;
        const w = { ...cur.wizard };
        if (def.special.permPower) w.basePower += def.special.permPower;
        if (def.special.permDefence) w.defence += def.special.permDefence;
        if (def.special.permMaxHp) {
          w.maxHp += def.special.permMaxHp;
          w.hp = Math.min(w.maxHp, w.hp + def.special.permMaxHp);
        }
        if (def.special.shieldMaxHpPct) {
          const shd = Math.round(w.maxHp * (def.special.shieldMaxHpPct / 100));
          w.shield += shd;
          events.push({ type: 'shield', target: 'wizard', amount: shd });
        }
        cur = { ...cur, wizard: w };
        if (def.special.enemyMaxHpDmgPct) {
          const pct = def.special.enemyMaxHpDmgPct / 100;
          cur = {
            ...cur,
            enemies: cur.enemies.map((e) => {
              if (e.hp <= 0) return e;
              const dmg = Math.max(1, Math.round(e.maxHp * pct));
              events.push({
                type: 'damage',
                target: e.uid,
                amount: dmg,
                shieldAbsorbed: 0,
                hpLost: Math.min(e.hp, dmg),
                element: 'electric',
                damageType: 'electric',
              });
              return { ...e, hp: Math.max(0, e.hp - dmg) };
            }),
          };
        }
        events.push({ type: 'banner', text: `${def.name.toUpperCase()}!`, tone: 'combo' });
      }
    }
  }

  return {
    state: cur,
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
  const target = ctx.state.enemies.find((e) => e.uid === enemyUid);
  if (!target || (target.freezeImmuneTurns ?? 0) > 0) return;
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
      let bonusDmg = 0;
      if (spell.element === 'fire' && ctx.derived.fireMaxHpDmgPct > 0) {
        bonusDmg += Math.round(enemy.maxHp * (ctx.derived.fireMaxHpDmgPct / 100));
      }
      if (spell.element === 'electric' && ctx.derived.electricCurrentHpDmgPct > 0) {
        bonusDmg += Math.round(enemy.hp * (ctx.derived.electricCurrentHpDmgPct / 100));
      }
      if (spell.element === 'earth' && ctx.derived.earthShieldDmgPct > 0 && ctx.state.wizard.shield > 0) {
        bonusDmg += Math.round(ctx.state.wizard.shield * (ctx.derived.earthShieldDmgPct / 100));
      }
      dealDamageToEnemy(ctx, enemy.uid, baseDmg + bonusDmg, spell.element, {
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

  // 1.5. ELEMENTAL & CHAOS CHARGING ORBS (T3=2r, T4=3r, T5=4r)
  //      - Only ONE charging orb can be active at a time!
  //      - Highest Tier (T5 > T4 > T3) always wins priority when starting!
  const orbCandidates = derived.specials
    .filter((s) => s.special.kind === 'chaos_orb')
    .sort((a, b) => (getItemDef(b.itemId)?.tier ?? 0) - (getItemDef(a.itemId)?.tier ?? 0));

  if (ctx.state.chaosOrb?.phase === 'releasing') {
    const orb = ctx.state.chaosOrb;
    const elem = orb.orbElement ?? 'chaos';
    const living = getLivingEnemies(ctx.state.enemies);
    const charges = Math.max(1, orb.charges ?? 1);
    if (elem === 'fire') {
      const pct = (2 * charges) / 100;
      ctx.events.push({ type: 'banner', text: `FIRE BALL ${2 * charges}% HP!`, tone: 'ultra' });
      for (const e of living) {
        dealDamageToEnemy(ctx, e.uid, Math.max(1, Math.round(e.maxHp * pct)), 'fire', { isUltraShowstopper: true });
      }
    } else if (elem === 'ice') {
      const bonus = 1 + 0.5 * charges;
      ctx.events.push({ type: 'banner', text: `ICE STORM ×${bonus.toFixed(1)}!`, tone: 'ultra' });
      for (const e of living) {
        const dmg = derived.effectivePower * (e.frozenTurns > 0 ? bonus : 1);
        dealDamageToEnemy(ctx, e.uid, dmg, 'ice', { isUltraShowstopper: true });
      }
    } else if (elem === 'electric') {
      ctx.events.push({ type: 'banner', text: `ELEC FIELD +${charges * 10}%!`, tone: 'combo' });
    } else if (elem === 'earth') {
      const slamDmg = Math.max(1, Math.round((orb.wallShieldSnapshot ?? ctx.state.wizard.shield) * 5));
      ctx.events.push({ type: 'banner', text: `EARTH WALL ${slamDmg}!`, tone: 'ultra' });
      for (const e of living) {
        dealDamageToEnemy(ctx, e.uid, slamDmg, 'earth', { isUltraShowstopper: true });
      }
    } else {
      ctx.events.push({
        type: 'banner',
        text: `CHAOS BALL ${orb.accumulatedDmg}!`,
        tone: 'chaos',
        isUltraShowstopper: true,
      });
      for (const enemy of living) {
        dealDamageToEnemy(ctx, enemy.uid, orb.accumulatedDmg, 'chaos', {
          isUltraShowstopper: true,
          chaosTier: 5,
        });
      }
    }
    const nextLeft = orb.roundsLeft - 1;
    ctx.state = {
      ...ctx.state,
      chaosOrb: nextLeft <= 0 ? null : { ...orb, roundsLeft: nextLeft },
    };
  } else if (ctx.state.chaosOrb?.phase === 'charging' && activeReels.length > 0) {
    const existing = ctx.state.chaosOrb;
    const elem = existing.orbElement ?? 'chaos';
    if (elem === 'chaos') {
      const roundDmg = Math.max(
        1,
        Math.round(
          activeReels.reduce(
            (sum, r) => sum + computeSpellBaseDamage(derived.effectivePower, r.spellId, r.rolledNumber),
            0,
          ),
        ),
      );
      const nextAcc = existing.accumulatedDmg * 2 + roundDmg;
      const nextLeft = existing.roundsLeft - 1;
      healMaxHpPct(ctx, 10);
      ctx.state = {
        ...ctx.state,
        chaosOrb:
          nextLeft <= 0
            ? { ...existing, phase: 'releasing', roundsLeft: existing.chargeRoundsTotal, accumulatedDmg: nextAcc }
            : { ...existing, roundsLeft: nextLeft, accumulatedDmg: nextAcc },
      };
      ctx.events.push({
        type: 'banner',
        text: nextLeft <= 0 ? `ORB READY: ${nextAcc}!` : `CHARGING ORB: ${nextAcc} (${nextLeft}r)`,
        tone: 'chaos',
      });
      const scaledGain = Math.round((ctx.overloadGainTotal + 15) * derived.overloadGainMult);
      const nextOverload = ctx.state.overloadCharge + scaledGain;
      ctx.state = { ...ctx.state, overloadCharge: nextOverload };
      return {
        state: ctx.state,
        events: tagBeatAndLanes(ctx.events, 'wizard_cast'),
        highestHit: ctx.highestHit,
        castSpellIds: ctx.castSpellIds,
        defeatedEnemyIds: ctx.defeatedEnemyIds,
        triggeredRelicIds: [existing.sourceItemId],
        overloadTriggered: nextOverload >= ctx.state.overloadThreshold,
      };
    } else {
      // Non-chaos elemental charging: attacks proceed as usual!
      const matchingCount = activeReels.filter((r) => r.element === elem).length;
      const nextCharges = (existing.charges ?? 1) + Math.max(0, matchingCount);
      const nextLeft = existing.roundsLeft - 1;
      if (elem === 'earth' && matchingCount > 0) {
        grantShieldPct(ctx, 10 * matchingCount);
      }
      ctx.state = {
        ...ctx.state,
        chaosOrb:
          nextLeft <= 0
            ? {
                ...existing,
                phase: 'releasing',
                roundsLeft: existing.chargeRoundsTotal,
                charges: nextCharges,
                wallShieldSnapshot: elem === 'earth' ? ctx.state.wizard.shield : undefined,
              }
            : { ...existing, roundsLeft: nextLeft, charges: nextCharges },
      };
    }
  } else if (!ctx.state.chaosOrb && orbCandidates.length > 0 && activeReels.length > 0) {
    // Pick highest-tier matching orb whose trigger criteria fired this round!
    const matched = orbCandidates.find((s) => {
      if (s.special.kind !== 'chaos_orb') return false;
      const elem = s.special.orbElement ?? 'chaos';
      if (elem === 'chaos') return slot.chaosTier >= 3;
      return activeReels.some((r) => r.element === elem);
    });
    if (matched && matched.special.kind === 'chaos_orb') {
      const elem = matched.special.orbElement ?? 'chaos';
      const tier = getItemDef(matched.itemId)?.tier ?? 3;
      const total = matched.special.chargeRounds;
      if (elem === 'chaos') {
        const roundDmg = Math.max(
          1,
          Math.round(
            activeReels.reduce(
              (sum, r) => sum + computeSpellBaseDamage(derived.effectivePower, r.spellId, r.rolledNumber),
              0,
            ),
          ),
        );
        healMaxHpPct(ctx, 10);
        ctx.state = {
          ...ctx.state,
          chaosOrb: {
            phase: 'charging',
            orbElement: 'chaos',
            tier,
            chargeRoundsTotal: total,
            roundsLeft: Math.max(1, total - 1),
            accumulatedDmg: roundDmg,
            sourceItemId: matched.itemId,
          },
        };
        ctx.events.push({ type: 'banner', text: `CHARGING ORB: ${roundDmg} (${total - 1}r)`, tone: 'chaos' });
        const scaledGain = Math.round((ctx.overloadGainTotal + 15) * derived.overloadGainMult);
        const nextOverload = ctx.state.overloadCharge + scaledGain;
        ctx.state = { ...ctx.state, overloadCharge: nextOverload };
        return {
          state: ctx.state,
          events: tagBeatAndLanes(ctx.events, 'wizard_cast'),
          highestHit: ctx.highestHit,
          castSpellIds: ctx.castSpellIds,
          defeatedEnemyIds: ctx.defeatedEnemyIds,
          triggeredRelicIds: [matched.itemId],
          overloadTriggered: nextOverload >= ctx.state.overloadThreshold,
        };
      } else {
        const matchingCount = activeReels.filter((r) => r.element === elem).length;
        if (elem === 'earth') grantShieldPct(ctx, 50);
        ctx.state = {
          ...ctx.state,
          chaosOrb: {
            phase: 'charging',
            orbElement: elem,
            tier,
            chargeRoundsTotal: total,
            roundsLeft: total,
            accumulatedDmg: 0,
            charges: matchingCount,
            sourceItemId: matched.itemId,
          },
        };
        ctx.events.push({ type: 'banner', text: `${elem.toUpperCase()} CHARGE (${total}r)!`, tone: 'combo' });
      }
    }
  }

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
        } else if (
          sp.special.kind === 'on_element_buff_3r' &&
          sp.special.element === reel.element
        ) {
          ctx.triggeredRelicIds.add(sp.itemId);
          const tb = { ...(ctx.state.tempBuffs ?? {}) };
          if (sp.special.dodge100Next) tb.dodge100Turns = 3;
          if (sp.special.damageReducePct) {
            tb.dmgReducePct = sp.special.damageReducePct;
            tb.dmgReduceTurns = 3;
          }
          if (sp.special.elementDmgBoostPct) {
            tb.elementDmgBoostElement = sp.special.element;
            tb.elementDmgBoostPct = sp.special.elementDmgBoostPct;
            tb.elementDmgBoostTurns = 3;
          }
          if (sp.special.reflectPct) {
            tb.reflectPct = sp.special.reflectPct;
            tb.reflectTurns = 3;
          }
          ctx.state = { ...ctx.state, tempBuffs: tb };
        } else if (
          sp.special.kind === 'on_spell_destroy' &&
          (sp.special.element === 'any' || sp.special.element === reel.element) &&
          (!sp.special.requireUltra || reel.rolledNumber >= 8) &&
          (!sp.special.requireRareOrUltra || reel.rolledNumber >= 5)
        ) {
          const des = destroyFirstActiveItem(ctx.state, sp.itemId, ctx.events);
          if (des.destroyed) {
            ctx.state = des.state;
            ctx.triggeredRelicIds.add(sp.itemId);
            const w = { ...ctx.state.wizard };
            if (sp.special.permPower) w.basePower += sp.special.permPower;
            if (sp.special.permDefence) w.defence += sp.special.permDefence;
            if (sp.special.permManaLimit) w.manaLimit += sp.special.permManaLimit;
            ctx.state = { ...ctx.state, wizard: w };
            if (sp.special.healMaxHpPct) healMaxHpPct(ctx, sp.special.healMaxHpPct);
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

    // 3. Frozen skips turn (countdown paused); grants 2 rounds freeze immunity when thawing!
    if (enemy.frozenTurns > 0) {
      const nextFrozen = enemy.frozenTurns - 1;
      enemy = {
        ...enemy,
        frozenTurns: nextFrozen,
        freezeImmuneTurns: nextFrozen === 0 ? 2 : enemy.freezeImmuneTurns,
      };
      curState = {
        ...curState,
        enemies: curState.enemies.map((e) => (e.uid === enemy!.uid ? enemy! : e)),
      };
      continue;
    }

    // Decrement freeze immunity once thawed
    if ((enemy.freezeImmuneTurns ?? 0) > 0) {
      enemy = { ...enemy, freezeImmuneTurns: Math.max(0, (enemy.freezeImmuneTurns ?? 0) - 1) };
    }

    const dmgBuffMult =
      enemy.allyDmgBuffTurns && enemy.allyDmgBuffTurns > 0
        ? 1 + (enemy.allyDmgBuffPct ?? 0) / 100
        : 1;
    const enrageMult = enemy.enraged ? 1.25 : 1;
    const attackDmg = Math.round(enemy.dmg * enrageMult * dmgBuffMult);
    const ultraDmg = Math.round(enemy.ultraDmg * enrageMult);

    // 4a. BOOMER FAMILY: does NOT normal attack! Freeze delays countdown!
    if (def.traits.includes('boomer')) {
      const curCd = enemy.boomCountdown ?? def.boomCountdown ?? 3;
      // Boomer Boss: when HP drops below 50%, start lethal countdown dealing 100% Wizard Max HP!
      if (def.rank === 'boss' && !enemy.boomPhase2Started && enemy.hp < enemy.maxHp * 0.5) {
        enemy = { ...enemy, boomPhase2Started: true, boomCountdown: 2 };
        events.push({ type: 'banner', text: 'FINAL FUSE: 2 TURNS!', tone: 'warning' });
      } else if (curCd <= 1) {
        // KABOOM!
        if (def.rank === 'boss') {
          const lethalDmg = enemy.boomPhase2Started ? curState.wizard.maxHp : Math.round(ultraDmg * 1.4);
          const hit = applyDamageToWizard(curState, lethalDmg, enemy.boomPhase2Started ? 0 : derived.defence, events);
          curState = hit.state;
          events.push({ type: 'enemy_action', enemyUid: enemy.uid, intent: 'ultra_execute', spellName: 'DOOMSDAY BLAST!' });
          if (!enemy.boomPhase2Started && curState.enemies.filter((e) => e.hp > 0).length + newSummons.length < 3) {
            const b = createActiveEnemy('enemy_boomer_normal', `bm_${curState.turn}_${newSummons.length}`, curState.stage, 0.55, 0.8, true);
            b.boomCountdown = 1;
            newSummons.push(b);
          }
          enemy = { ...enemy, boomCountdown: def.boomCountdown ?? 3 };
        } else if (def.rank === 'elite') {
          const hit = applyDamageToWizard(curState, Math.round(attackDmg * 2.8), derived.defence, events);
          curState = hit.state;
          events.push({ type: 'enemy_action', enemyUid: enemy.uid, intent: 'ultra_execute', spellName: 'CLUSTER BOOM!' });
          if (curState.enemies.filter((e) => e.hp > 0).length + newSummons.length < 3) {
            newSummons.push(createActiveEnemy('enemy_boomer_normal', `bme_${curState.turn}_1`, curState.stage, 0.55, 0.75, true));
          }
          enemy = { ...enemy, boomCountdown: def.boomCountdown ?? 4 };
        } else {
          // Normal boomer explodes and dies!
          const hit = applyDamageToWizard(curState, Math.round(attackDmg * 3.0), derived.defence, events);
          curState = hit.state;
          events.push({ type: 'enemy_action', enemyUid: enemy.uid, intent: 'ultra_execute', spellName: 'KABOOM!' });
          enemy = { ...enemy, hp: 0, boomCountdown: 0 };
          events.push({ type: 'enemy_defeated', enemyUid: enemy.uid, enemyId: enemy.enemyId, rank: def.rank, isSummon: enemy.isSummon });
        }
      } else {
        enemy = { ...enemy, boomCountdown: curCd - 1 };
        if (def.rank === 'boss' && curCd === 2 && !newSummons.some((s) => s.enemyId === 'enemy_boomer_normal')) {
          const activeNorm = curState.enemies.filter((e) => e.hp > 0 && e.enemyId === 'enemy_boomer_normal').length;
          if (activeNorm < 1) {
            const b = createActiveEnemy('enemy_boomer_normal', `bmb_${curState.turn}`, curState.stage, 0.45, 0.75, true);
            b.boomCountdown = 1;
            newSummons.push(b);
          }
        }
        events.push({ type: 'enemy_action', enemyUid: enemy.uid, intent: 'buff', spellName: `FUSE: ${curCd - 1}` });
      }
      curState = {
        ...curState,
        enemies: curState.enemies.map((e) => (e.uid === enemy!.uid ? enemy! : e)),
      };
      if (curState.wizard.hp <= 0) break;
      continue;
    }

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
      // Enemy STILL performs a normal attack every round while charging!
      const dodged = rollWizardDodge(curState, derived.dodgeChancePct);
      curState = dodged.state;
      if (!dodged.evaded) {
        const hit = applyDamageToWizard(curState, attackDmg, derived.defence, events);
        curState = hit.state;
      } else {
        events.push({ type: 'banner', text: 'DODGE!', tone: 'info' });
      }
      enemy = {
        ...enemy,
        chargeRemaining: rem,
        intent: rem <= 0 ? 'ultra_execute' : 'charging_ultra',
      };
      events.push({
        type: 'enemy_action',
        enemyUid: enemy.uid,
        intent: 'attack',
        spellName: rem <= 0 ? def.ultraName : undefined,
      });
    } else if (enemy.intent === 'ultra_execute') {
      // Elite & Boss Ultra: 5x normal attack damage + fixed % of Wizard Max HP (15% elite, 25% boss)!
      const fixedHpPct = def.rank === 'boss' ? 0.25 : 0.15;
      const empoweredUltraDmg =
        Math.round(attackDmg * 5) + Math.round(curState.wizard.maxHp * fixedHpPct);
      const dodged = rollWizardDodge(curState, derived.dodgeChancePct);
      curState = dodged.state;
      if (!dodged.evaded) {
        const hit = applyDamageToWizard(curState, empoweredUltraDmg, derived.defence, events);
        curState = hit.state;
        events.push({
          type: 'enemy_action',
          enemyUid: enemy.uid,
          intent: 'ultra_execute',
          spellName: def.ultraName ?? 'Special Blast',
          blockedByDefence: hit.blockedByDefence,
        });
      } else {
        events.push({
          type: 'enemy_action',
          enemyUid: enemy.uid,
          intent: 'ultra_execute',
          spellName: def.ultraName ?? 'Special Blast',
        });
        events.push({ type: 'banner', text: 'DODGED ULTRA!', tone: 'info' });
      }
      enemy = {
        ...enemy,
        intent: 'attack',
        chargeRemaining: 0,
        chillDelayApplied: 0,
      };
    } else if (enemy.intent === 'small_spell') {
      // Elite & Boss Spell: 3x normal attack damage + special effect (gains +15% Max HP Shield)
      const spellDmg = Math.round(attackDmg * 3);
      const dodged = rollWizardDodge(curState, derived.dodgeChancePct);
      curState = dodged.state;
      if (!dodged.evaded) {
        const hit = applyDamageToWizard(curState, spellDmg, derived.defence, events);
        curState = hit.state;
      } else {
        events.push({ type: 'banner', text: 'DODGE!', tone: 'info' });
      }
      const spellShield = Math.max(4, Math.round(enemy.maxHp * 0.15));
      enemy = {
        ...enemy,
        shield: enemy.shield + spellShield,
        intent: 'attack',
      };
      events.push({ type: 'shield', target: enemy.uid, amount: spellShield });
      events.push({
        type: 'enemy_action',
        enemyUid: enemy.uid,
        intent: 'small_spell',
        spellName: def.ultraName ? `${def.ultraName} (Spell)` : 'Arcane Spell',
      });
    } else if (
      def.traits.includes('summoner') &&
      !enemy.summonUsed &&
      curState.enemies.filter((e) => e.hp > 0).length + newSummons.length < 3 &&
      (enemy.turnCounter ?? 0) >= 1
    ) {
      // Spawn a smaller minion (defeating it fills +25 Overload!) AND still do a normal attack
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
      const hit = applyDamageToWizard(curState, attackDmg, derived.defence, events);
      curState = hit.state;
      enemy = { ...enemy, summonUsed: true, intent: 'attack' };
      events.push({
        type: 'enemy_action',
        enemyUid: enemy.uid,
        intent: 'summon',
        summonedEnemyUid: minion.uid,
        blockedByDefence: hit.blockedByDefence,
      });
    } else {
      const dodged = rollWizardDodge(curState, derived.dodgeChancePct);
      curState = dodged.state;
      if (dodged.evaded) {
        events.push({ type: 'banner', text: 'DODGE!', tone: 'info' });
        events.push({
          type: 'enemy_action',
          enemyUid: enemy.uid,
          intent: 'attack',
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

  // Decrement 3-round tactical Wizard buffs
  if (curState.tempBuffs) {
    const tb = curState.tempBuffs;
    curState = {
      ...curState,
      tempBuffs: {
        dodge100Turns: Math.max(0, (tb.dodge100Turns ?? 0) - 1),
        dmgReducePct: tb.dmgReducePct,
        dmgReduceTurns: Math.max(0, (tb.dmgReduceTurns ?? 0) - 1),
        elementDmgBoostElement: tb.elementDmgBoostElement,
        elementDmgBoostPct: tb.elementDmgBoostPct,
        elementDmgBoostTurns: Math.max(0, (tb.elementDmgBoostTurns ?? 0) - 1),
        reflectPct: tb.reflectPct,
        reflectTurns: Math.max(0, (tb.reflectTurns ?? 0) - 1),
      },
    };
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
