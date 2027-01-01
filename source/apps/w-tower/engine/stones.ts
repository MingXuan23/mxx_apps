import { markChallengeProgress } from './challenges';
import {
  BAND_BATTLE_START,
  BAND_WALL_Y,
  CAPSTONE_WINDOW_SEC,
  CAST_ANTICIPATION_SEC,
  HEX_ABSORB_ANIM_SEC,
  LOGICAL_WIDTH,
  MAX_QUEUED_SPELL_ATTACKS,
  SOUL_MARK_DURATION_SEC,
  STONE_META,
  TIER_POWER_MULT,
  TIME_ROTATION_HASTE_DURATION,
  TIME_MERGE_SWAP_CHANCE,
  TIME_STUN_BUFFER_SEC,
  TIME_STUN_SHAVE_SEC,
  MAX_STUN_BUFFER_SEC,
  TOWER_POSITIONS,
  TOWER_SIDES,
} from './constants';
import {
  applyDamageToTarget,
  getAllTargets,
  pickTarget,
  spawnSummon,
} from './combat';
import { getWaveKnockbackMultiplier, getWaveScale } from './enemies';
import {
  findMergeEnablingSwap,
  getActivePointerSlots,
  getMergeTierCap,
  syncTowerMergeHighlights,
} from './hexArray';
import { getBookLevelMultiplier, MAGIC_BOOK_MAP } from './magicBooks';
import {
  grantPermanentAutoStoneGen,
  grantTempAutoStoneGen,
  promoteQueueToTowers,
} from './stoneQueue';
import { spawnFloatingText, spawnParticles, triggerHitstop, triggerShake } from '../render/vfxRenderer';
import type {
  GameState,
  GeneralAttackEffect,
  QueuedSpellAttack,
  StoneInstance,
  TowerState,
} from './types';

const GENERAL_EFFECTS: GeneralAttackEffect[] = ['split-shot', 'pierce-lance', 'nova-burst'];

/** Computes the effective cast tier and whether the stone exceeds the unlocked upgrade cap (shows RED numeral). */
export function getEffectiveStoneTier(
  state: GameState,
  stone: StoneInstance,
): { effectiveTier: number; isOverTier: boolean } {
  if (stone.type === 'general') {
    return { effectiveTier: stone.tier, isOverTier: false };
  }
  const unlockedTier = getMergeTierCap(state, stone.type);
  return {
    effectiveTier: Math.min(stone.tier, unlockedTier),
    isOverTier: stone.tier > unlockedTier,
  };
}

/**
 * Executes a high-impact Magic Book Ultra Spell (scaled by Book Level 1..5 -> 100%..280%
 * AND wave scale so Ultra Spells clear clusters & turn boss fights strategically!).
 */
export function executeMagicBookUltraSpell(
  state: GameState,
  bookId: string,
  level: number,
): void {
  const book = MAGIC_BOOK_MAP[bookId];
  if (!book) return;

  const lvMult = getBookLevelMultiplier(level);
  const waveBoost = 1 + Math.max(0, getWaveScale(state.wave, state.isEndless) - 1) * 0.38;
  const ultraDmg = (base: number) => Math.round(base * lvMult * waveBoost);
  const targets = getAllTargets(state).filter((t) => t.hp > 0);

  triggerHitstop(state, 3);
  triggerShake(state, 4.5 + level * 0.6, 0.28, 'both');
  spawnFloatingText(
    state,
    LOGICAL_WIDTH / 2,
    BAND_BATTLE_START + 26,
    `${book.name.toUpperCase()} Lv${level}!`,
    book.color,
    1.25,
  );
  spawnParticles(state, LOGICAL_WIDTH / 2, 165, book.color, 24, 78, true);

  switch (bookId) {
    case 'ember-echo':
      state.permBuffs.firePower += Math.round(2 * lvMult);
      for (const t of targets) {
        applyDamageToTarget(state, t, ultraDmg(125), 'fire', true);
        t.burnRemaining = Math.max(t.burnRemaining, 4.5 * lvMult);
        t.burnDps = Math.max(t.burnDps, ultraDmg(24));
      }
      break;

    case 'thermal-shock':
      state.permBuffs.bonusPower += Math.round(2 * lvMult);
      state.wall.shield = Math.min(state.wall.maxHp * 1.4, state.wall.shield + Math.round(110 * lvMult));
      state.wall.shieldRemaining = Math.max(state.wall.shieldRemaining, 25 + level * 5);
      for (const t of targets) {
        applyDamageToTarget(state, t, ultraDmg(115), 'fire', false);
        t.freezeRemaining = Math.max(t.freezeRemaining, (t.isBoss ? 1.4 : 2.6) * (0.85 + level * 0.15));
      }
      break;

    case 'plasma-surge':
      state.permBuffs.fireRateBonus = Math.min(1.5, state.permBuffs.fireRateBonus + 0.02 * lvMult);
      for (const side of TOWER_SIDES) {
        const tw = state.towers[side];
        if (tw.unlocked && tw.hp > 0) tw.hastedAttacksRemaining += 3 + level;
      }
      for (const t of targets.slice(0, 10)) {
        applyDamageToTarget(state, t, ultraDmg(110), 'electric', true);
        state.arcs.push({
          points: [
            { x: t.x, y: BAND_BATTLE_START },
            { x: t.x, y: t.y },
          ],
          color: '#ffd166',
          life: 0.25,
          maxLife: 0.25,
          width: 3,
        });
      }
      break;

    case 'rift-frost':
      state.permBuffs.bossDamage += Math.round(4 * lvMult);
      for (const t of targets) {
        t.freezeRemaining = Math.max(t.freezeRemaining, t.isBoss ? 1.6 : 3.0);
        t.riftRemaining = Math.max(t.riftRemaining, 6.0 + level);
        t.riftBonus = Math.max(t.riftBonus, 0.28 * lvMult);
        applyDamageToTarget(state, t, ultraDmg(t.isBoss ? 210 : 105), 'void', true);
      }
      break;

    case 'chrono-bastion':
      state.wall.hp = Math.min(state.wall.maxHp, state.wall.hp + state.wall.maxHp * Math.min(0.85, 0.28 * lvMult));
      state.wall.shield = Math.min(state.wall.maxHp * 1.4, state.wall.shield + Math.round(120 * lvMult));
      state.wall.shieldRemaining = Math.max(state.wall.shieldRemaining, 25);
      for (const side of TOWER_SIDES) {
        const tw = state.towers[side];
        if (tw.unlocked && tw.hp > 0) {
          tw.stunRemaining = 0;
          tw.rotationHasteRemaining = Math.max(tw.rotationHasteRemaining, 3.0 * lvMult);
        }
      }
      grantTempAutoStoneGen(state, 18 * lvMult, 10);
      break;

    case 'phantom-voltage': {
      const count = Math.min(5, 2 + Math.floor(level / 2));
      for (let i = 0; i < count; i += 1) {
        spawnSummon(state, 65 + i * 38, BAND_WALL_Y - 18, 'wraith', true, true, false);
      }
      for (const t of targets) {
        applyDamageToTarget(state, t, ultraDmg(85), 'electric', false);
        if (!t.isBoss) t.stunRemaining = Math.max(t.stunRemaining, 1.0 + level * 0.2);
      }
      break;
    }

    case 'abyssal-erosion':
      state.permBuffs.armorShred += Math.round(3 * lvMult);
      for (const e of state.enemies) {
        if (e.hp <= 0) continue;
        const kb = getWaveKnockbackMultiplier(state.wave, state.isEndless, e.isElite);
        e.y = Math.max(BAND_BATTLE_START + 10, e.y - 52 * lvMult * kb);
        e.riftRemaining = Math.max(e.riftRemaining, 6.0);
        e.riftBonus = Math.max(e.riftBonus, 0.3 * lvMult);
        applyDamageToTarget(state, e, ultraDmg(105), 'earth', false);
      }
      for (const b of state.bosses) {
        b.riftRemaining = Math.max(b.riftRemaining, 7.0);
        b.riftBonus = Math.max(b.riftBonus, 0.32 * lvMult);
        applyDamageToTarget(state, b, ultraDmg(190), 'void', true);
      }
      break;

    case 'cinder-frostbite':
      state.permBuffs.firePower += Math.round(4 * lvMult);
      for (const t of targets) {
        applyDamageToTarget(state, t, ultraDmg(175), 'fire', true);
        t.slowRemaining = Math.max(t.slowRemaining, 5.0);
        t.slowFactor = Math.max(t.slowFactor, 0.55);
      }
      break;

    case 'static-glacier':
      for (const t of targets) {
        t.freezeRemaining = Math.max(t.freezeRemaining, t.isBoss ? 2.0 : 3.5);
        applyDamageToTarget(state, t, ultraDmg(165), 'ice', true);
      }
      break;

    case 'temporal-bulwark':
      state.wall.maxHp += Math.round(25 * lvMult);
      state.wall.hp = Math.min(state.wall.maxHp, state.wall.hp + Math.round(180 * lvMult));
      state.wall.reflectRatio = Math.max(state.wall.reflectRatio, 0.45);
      state.wall.shield = Math.min(state.wall.maxHp * 1.5, state.wall.shield + Math.round(160 * lvMult));
      state.wall.shieldRemaining = Math.max(state.wall.shieldRemaining, 30);
      grantPermanentAutoStoneGen(state, Math.max(7, 13 - level));
      break;

    case 'soul-reaping':
      state.permBuffs.soulPower += Math.round(4 * lvMult);
      for (let i = 0; i < Math.min(4, 2 + Math.floor(level / 2)); i += 1) {
        spawnSummon(state, 70 + i * 42, BAND_WALL_Y - 18, 'knight', true, false, false);
      }
      for (const t of targets) {
        t.soulMarkRemaining = Math.max(t.soulMarkRemaining, 10);
        applyDamageToTarget(state, t, ultraDmg(t.isBoss ? 250 : 145), 'soul', true);
      }
      break;

    case 'pyroclasm-tome':
      state.permBuffs.firePower += Math.round(6 * lvMult);
      state.scars.push({
        id: `sc-${state.nextId++}`,
        kind: 'molten',
        x: LOGICAL_WIDTH / 2,
        y: 165,
        radius: 82,
        remaining: 5.5,
        duration: 5.5,
        dps: ultraDmg(34),
      });
      for (const t of targets) {
        applyDamageToTarget(state, t, ultraDmg(240), 'fire', true);
        t.freezeRemaining = Math.max(t.freezeRemaining, t.isBoss ? 1.8 : 3.2);
      }
      break;

    case 'clockwork-storm':
      state.enemyTimeStopRemaining = Math.max(state.enemyTimeStopRemaining, 1.8 + level * 0.45);
      for (const side of TOWER_SIDES) {
        const tw = state.towers[side];
        if (tw.unlocked && tw.hp > 0) {
          tw.stunRemaining = 0;
          tw.rotationHasteRemaining = Math.max(tw.rotationHasteRemaining, 4.0 * lvMult);
        }
      }
      for (const t of targets) {
        applyDamageToTarget(state, t, ultraDmg(210), 'electric', true);
      }
      break;

    case 'grim-harvest':
      for (let i = 0; i < 4; i += 1) {
        spawnSummon(state, 55 + i * 50, BAND_WALL_Y - 18, 'knight', true, true, false);
      }
      for (const t of targets) {
        applyDamageToTarget(state, t, ultraDmg(225), 'void', true);
      }
      break;

    case 'elemental-crucible':
      state.permBuffs.bonusPower += Math.round(4 * lvMult);
      for (const t of targets) {
        applyDamageToTarget(state, t, ultraDmg(120), 'fire', true);
        applyDamageToTarget(state, t, ultraDmg(90), 'ice', false);
        applyDamageToTarget(state, t, ultraDmg(90), 'electric', false);
      }
      break;

    case 'tri-force-anchor':
      state.permBuffs.bonusPower += Math.round(6 * lvMult);
      grantPermanentAutoStoneGen(state, Math.max(6, 11 - level));
      for (const t of targets) {
        applyDamageToTarget(state, t, ultraDmg(340), 'void', true);
        if (!t.isBoss) t.stunRemaining = Math.max(t.stunRemaining, 2.0);
      }
      break;

    case 'citadel-grimoire':
      state.wall.hp = state.wall.maxHp;
      state.wall.shield = Math.round(state.wall.maxHp * Math.min(1.8, 0.7 * lvMult));
      state.wall.shieldRemaining = 45;
      state.enemyTimeStopRemaining = Math.max(state.enemyTimeStopRemaining, 2.5 + level * 0.4);
      for (const side of TOWER_SIDES) {
        const tw = state.towers[side];
        if (tw.unlocked) {
          tw.hp = tw.maxHp;
          tw.stunRemaining = 0;
          tw.shield = Math.round(tw.maxHp * 0.8);
          tw.shieldRemaining = 45;
          tw.rotationHasteRemaining = Math.max(tw.rotationHasteRemaining, 5.0 * lvMult);
        }
      }
      break;

    case 'eclipse-sovereign':
      state.permBuffs.bossDamage += Math.round(8 * lvMult);
      state.soulConversionAuraRemaining = Math.max(state.soulConversionAuraRemaining, 8.0 * lvMult);
      for (let i = 0; i < 4; i += 1) {
        spawnSummon(state, 55 + i * 50, BAND_WALL_Y - 18, 'wraith', true, true, true);
      }
      for (const t of targets) {
        t.riftRemaining = Math.max(t.riftRemaining, 8.0);
        t.riftBonus = Math.max(t.riftBonus, 0.4 * lvMult);
        applyDamageToTarget(state, t, ultraDmg(t.isBoss ? 440 : 290), 'void', true);
      }
      break;

    default:
      break;
  }
}

/**
 * Releases a queued spell attack on the wizard's next attack (or immediately on queue overflow > 5).
 * Rebalanced for v2.0 persistent stones using sub-linear TIER_POWER_MULT[effectiveTier]!
 */
export function releaseQueuedSpellAttack(
  state: GameState,
  tower: TowerState,
  attack: QueuedSpellAttack,
  allowEmptyField = false,
): boolean {
  const { stoneType, effectiveTier, branch, isSecondaryEcho } = attack;
  const powerScale =
    attack.powerScale *
    (tower.upgrades?.spellPowerMult ?? 1) *
    (1 + (tower.upgrades?.bonusPower ?? 0) * 0.012);
  const pos = TOWER_POSITIONS[tower.side];
  const tierMult = TIER_POWER_MULT[effectiveTier] ?? 1;

  if (!isSecondaryEcho && state.relics.includes('twin-core') && Math.random() < 0.25) {
    spawnFloatingText(state, pos.x, pos.y - 32, '✦×2!', '#facc15', 1.0);
    releaseQueuedSpellAttack(
      state,
      tower,
      { ...attack, powerScale: powerScale * 0.5, isSecondaryEcho: true },
      allowEmptyField,
    );
  }

  // Earth charges the Stone Wall knockback ward immediately
  if (stoneType === 'earth') {
    state.wall.knockbackCharges += 1;
    const pwr = Math.round((1 + effectiveTier * 0.55) + (branch === 'B' ? 1.5 : 0));
    state.wall.knockbackPower = Math.max(state.wall.knockbackPower, pwr);
    spawnFloatingText(state, LOGICAL_WIDTH / 2, BAND_WALL_Y - 14, '+WALL WARD!', '#d9f99d', 0.95);
    spawnParticles(state, LOGICAL_WIDTH / 2, BAND_WALL_Y, '#84cc16', 8, 38, true);
    state.events.sfx.push('earth');
    if (allowEmptyField && state.enemies.length > 0) {
      const rawPush = 28 + pwr * 5;
      for (const e of state.enemies) {
        const kbMult = getWaveKnockbackMultiplier(state.wave, state.isEndless, e.isElite);
        e.y = Math.max(BAND_BATTLE_START + 8, e.y - rawPush * kbMult);
        applyDamageToTarget(state, e, 24 * tierMult * powerScale, 'earth', false);
      }
    }
    return true;
  }

  const allTargets = getAllTargets(state).filter((t) => t.hp > 0);
  if (!allowEmptyField && allTargets.length === 0) {
    return false;
  }

  // ── GENERAL VOLLEY (1-time stone payoff) ──────────────────────────────────
  if (stoneType === 'general') {
    const buff = tower.tempBuff;
    const stacks = buff?.stacks ?? 1;
    const effect = buff?.attackEffect ?? 'split-shot';
    const volleyCount = Math.min(6, 2 + stacks + Math.floor(effectiveTier / 2));
    if (allTargets.length > 0) {
      for (let i = 0; i < volleyCount; i += 1) {
        const tgt = allTargets[i % allTargets.length];
        state.nextId += 1;
        state.projectiles.push({
          id: `pr-${state.nextId}`,
          fromTower: tower.side,
          kind: 'bolt',
          x: pos.x + (i - volleyCount / 2) * 4,
          y: pos.y - 14,
          targetId: tgt.id,
          targetX: tgt.x,
          targetY: tgt.y,
          speed: 265,
          damage: (24 + effectiveTier * 10) * powerScale,
          aoeRadius: effect === 'nova-burst' ? 24 : 0,
          color: '#fde047',
          damageSource: 'basic',
          isCrit: i % 2 === 0,
          piercing: effect === 'pierce-lance',
        });
      }
    }
    return true;
  }

  // ── FIRE (Sub-linear persistent balance) ──────────────────────────────────
  if (stoneType === 'fire') {
    state.events.sfx.push(effectiveTier >= 7 ? 'capstone' : 'fire');
    if (effectiveTier >= 7) {
      triggerShake(state, 4, 0.24, 'both');
      spawnParticles(state, LOGICAL_WIDTH / 2, 165, '#f97316', 22, 74, true);
      for (const t of allTargets) {
        applyDamageToTarget(state, t, 54 * tierMult * powerScale, 'fire', true);
        t.burnRemaining = Math.max(t.burnRemaining, 4.0);
        t.burnDps = Math.max(t.burnDps, 26);
      }
      if (!isSecondaryEcho) {
        spawnFloatingText(state, LOGICAL_WIDTH / 2, 120, 'FIRE STORM!', '#fed7aa', 1.25);
      }
      return true;
    }

    const target = pickTarget(state, 'closest');
    const tx = target?.x ?? LOGICAL_WIDTH / 2;
    const ty = target?.y ?? 155;
    const dmg = 44 * tierMult * powerScale;
    const radius = branch === 'A' ? 48 : 36;
    spawnParticles(state, tx, ty, '#f97316', 12, 46, true);

    state.scars.push({
      id: `sc-${state.nextId++}`,
      kind: branch === 'B' ? 'molten' : 'scorch',
      x: tx,
      y: ty,
      radius: radius * 0.65,
      remaining: branch === 'B' ? 4.0 : 2.8,
      duration: branch === 'B' ? 4.0 : 2.8,
      dps: branch === 'B' ? 12 * tierMult : undefined,
    });

    for (const t of allTargets) {
      if (Math.hypot(t.x - tx, t.y - ty) <= radius + (t.isBoss ? 20 : 6)) {
        applyDamageToTarget(state, t, dmg, 'fire', false);
        if (branch === 'A') {
          t.burnRemaining = Math.max(t.burnRemaining, 3.5);
          t.burnDps = Math.max(t.burnDps, 14 * tierMult);
        }
        if (branch === 'B' && !t.isBoss) {
          t.stunRemaining = Math.max(t.stunRemaining, 0.85);
        }
      }
    }
    return true;
  }

  // ── ICE ───────────────────────────────────────────────────────────────────
  if (stoneType === 'ice') {
    state.events.sfx.push(effectiveTier >= 7 ? 'capstone' : 'ice');
    if (effectiveTier >= 7) {
      spawnParticles(state, LOGICAL_WIDTH / 2, 165, '#38bdf8', 22, 70, true);
      for (const t of allTargets) {
        const bonus = t.freezeRemaining > 0 && isSecondaryEcho ? 1.35 : 1;
        applyDamageToTarget(state, t, 38 * tierMult * bonus * powerScale, 'ice', true);
        t.freezeRemaining = Math.max(t.freezeRemaining, t.isBoss ? 1.2 : 2.2);
      }
      if (!isSecondaryEcho) {
        spawnFloatingText(state, LOGICAL_WIDTH / 2, 120, 'ABSOLUTE ZERO!', '#e0f2fe', 1.25);
      }
      return true;
    }

    const dmg = 30 * tierMult * powerScale;
    const slowFactor = Math.min(0.68, 0.28 + effectiveTier * 0.04 + state.permBuffs.slowBonus);
    for (const t of allTargets.slice(0, 7)) {
      applyDamageToTarget(state, t, dmg, 'ice', false);
      t.slowRemaining = Math.max(t.slowRemaining, branch === 'B' ? 4.5 : 2.8);
      t.slowFactor = Math.max(t.slowFactor, slowFactor);
      if (branch === 'A' && !t.isBoss) {
        t.freezeRemaining = Math.max(t.freezeRemaining, 0.9 + effectiveTier * 0.14);
      }
    }
    state.scars.push({
      id: `sc-${state.nextId++}`,
      kind: 'frost',
      x: LOGICAL_WIDTH / 2,
      y: 170,
      radius: branch === 'B' ? 58 : 34,
      remaining: 3.2,
      duration: 3.2,
    });
    return true;
  }

  // ── VOID ──────────────────────────────────────────────────────────────────
  if (stoneType === 'void') {
    state.events.sfx.push(effectiveTier >= 7 ? 'capstone' : 'void');
    if (effectiveTier >= 7) {
      const cx = LOGICAL_WIDTH / 2;
      const cy = 148;
      for (const e of state.enemies) {
        e.x = e.x + (cx - e.x) * 0.35;
      }
      for (const t of allTargets) {
        applyDamageToTarget(state, t, (t.isBoss ? 78 : 48) * tierMult * powerScale, 'void', true);
        t.riftRemaining = Math.max(t.riftRemaining, 5.0);
        t.riftBonus = Math.max(t.riftBonus, 0.28);
      }
      spawnParticles(state, cx, cy, '#ef4444', 18, 60, true);
      if (!isSecondaryEcho) {
        spawnFloatingText(state, cx, 118, 'SINGULARITY!', '#fca5a5', 1.25);
      }
      return true;
    }

    const target = pickTarget(state, 'highest-hp');
    if (!target) return true;
    let dmg = 64 * tierMult * powerScale;
    if (branch === 'A' && target.hp / Math.max(1, target.maxHp) < 0.35) {
      dmg *= 1.55;
    }
    if (branch === 'B') {
      target.riftRemaining = Math.max(target.riftRemaining, 4.5);
      target.riftBonus = Math.max(target.riftBonus, 0.25);
    }
    applyDamageToTarget(state, target, dmg, 'void', branch === 'A');
    state.arcs.push({
      points: [
        { x: pos.x, y: pos.y - 16 },
        { x: target.x, y: target.y },
      ],
      color: '#dc2626',
      life: 0.2,
      maxLife: 0.2,
      width: 3.5,
    });
    spawnParticles(state, target.x, target.y, '#ef4444', 10, 42, true);
    return true;
  }

  // ── ELECTRIC ──────────────────────────────────────────────────────────────
  if (stoneType === 'electric') {
    state.events.sfx.push(effectiveTier >= 7 ? 'capstone' : 'electric');
    const jumps = effectiveTier >= 7 ? 8 : branch === 'A' ? 5 + Math.floor(effectiveTier / 2) : 3 + Math.floor(effectiveTier / 3);
    const dmg = 34 * tierMult * powerScale;

    if (branch === 'B' && effectiveTier < 7) {
      const fastest = pickTarget(state, 'fastest');
      if (fastest) {
        applyDamageToTarget(state, fastest, dmg * 1.75, 'single-target', true);
        applyDamageToTarget(state, fastest, dmg * 0.35, 'electric', false);
        state.arcs.push({
          points: [
            { x: fastest.x, y: BAND_BATTLE_START - 20 },
            { x: fastest.x + 5, y: fastest.y - 40 },
            { x: fastest.x, y: fastest.y },
          ],
          color: '#facc15',
          life: 0.22,
          maxLife: 0.22,
          width: 3.5,
        });
      }
      return true;
    }

    const pts: { x: number; y: number }[] = [{ x: pos.x, y: pos.y - 16 }];
    for (const t of allTargets.slice(0, jumps)) {
      applyDamageToTarget(state, t, dmg, 'electric', effectiveTier >= 7);
      if ((branch === 'A' || effectiveTier >= 7) && !t.isBoss) {
        t.stunRemaining = Math.max(t.stunRemaining, 0.32);
      }
      pts.push({ x: t.x, y: t.y });
    }
    if (pts.length > 1) {
      state.arcs.push({ points: pts, color: '#facc15', life: 0.22, maxLife: 0.22, width: 2.8 });
    }
    return true;
  }

  // ── SOUL MARK ─────────────────────────────────────────────────────────────
  if (stoneType === 'soul') {
    state.events.sfx.push('soul');
    const target = pickTarget(state, 'highest-hp');
    if (target) {
      target.soulMarkRemaining = Math.max(target.soulMarkRemaining, SOUL_MARK_DURATION_SEC);
      applyDamageToTarget(state, target, 34 * tierMult * powerScale, 'soul', true);
      spawnFloatingText(state, target.x, target.y - 22, 'MARKED!', '#e9d5ff', 1.05);
      spawnParticles(state, target.x, target.y, '#a855f7', 10, 40, true);
    }
    return true;
  }

  // ── TIME SLOW PULSE ───────────────────────────────────────────────────────
  if (stoneType === 'time') {
    for (const t of allTargets) {
      t.slowRemaining = Math.max(t.slowRemaining, 2.2 + effectiveTier * 0.25);
      t.slowFactor = Math.max(t.slowFactor, 0.36);
      if (t.family === 'goblin') {
        applyDamageToTarget(state, t, 28 * tierMult * powerScale, 'time', false);
      }
    }
    return true;
  }

  return true;
}

export function queueTowerSpellAttack(
  state: GameState,
  tower: TowerState,
  attack: Omit<QueuedSpellAttack, 'id'>,
): void {
  if (tower.queuedSpellAttacks.length >= MAX_QUEUED_SPELL_ATTACKS) {
    const oldest = tower.queuedSpellAttacks.shift()!;
    releaseQueuedSpellAttack(state, tower, oldest, true);
  }
  state.nextId += 1;
  tower.queuedSpellAttacks.push({ ...attack, id: `qa-${state.nextId}` });
}

/**
 * Absorbs power from a stone on the outer ring into Center Hex to enhance the wizard's next attack!
 * - Elemental stones remain on the ring (rebalanced sub-linear tier scaling).
 * - General stone applies its temporary buff (up to 3 stacks) and is consumed by the caller.
 */
export function executeStoneSpell(
  state: GameState,
  tower: TowerState,
  stone: StoneInstance,
  isSecondaryEcho = false,
  bookBonusMult = 1,
): void {
  const { effectiveTier } = getEffectiveStoneTier(state, stone);
  const tierMult = TIER_POWER_MULT[effectiveTier] ?? 1;
  const pos = TOWER_POSITIONS[tower.side];
  const powerScale = (isSecondaryEcho ? 0.35 : 1) * bookBonusMult;
  const branch = stone.type === 'general' ? null : state.stoneUnlocks[stone.type].branch;
  tower.castAnim = CAST_ANTICIPATION_SEC;

  if (!isSecondaryEcho) {
    state.stats.stonesCast += 1;
    markChallengeProgress(state, 'cast-stones', 1);

    // Chrono Gear relic: every 4th absorption grants +1 hasted attack & shaves 0.8s stun!
    state.rotateCount += 1;
    if (state.relics.includes('chrono-gear') && state.rotateCount % 4 === 0) {
      tower.hastedAttacksRemaining += 1;
      for (const s of TOWER_SIDES) {
        const tw = state.towers[s];
        if (tw.unlocked) tw.stunRemaining = Math.max(0, tw.stunRemaining - 0.8);
      }
    }
  }

  // T7 Cross-tower 35% echo synergy
  if (!isSecondaryEcho && stone.type !== 'general') {
    const matchingWindowTower = TOWER_SIDES.map((s) => state.towers[s]).find(
      (other) =>
        other.side !== tower.side &&
        other.unlocked &&
        other.capstoneWindow?.type === stone.type &&
        other.capstoneWindow.remaining > 0,
    );
    if (matchingWindowTower) {
      state.crossTowerCapstonesTriggered += 1;
      spawnFloatingText(state, pos.x, pos.y - 34, 'ECHO!', STONE_META[stone.type].light, 1.15);
      executeStoneSpell(state, tower, { ...stone, tier: 7 }, true, 1);
    }
  }

  // ── GENERAL (1-time consumable tower buff) ────────────────────────────────
  if (stone.type === 'general') {
    const prev = tower.tempBuff;
    const stacks = prev ? Math.min(3, prev.stacks + 1) : 1;
    const highestTier = prev ? Math.max(prev.tier, effectiveTier) : effectiveTier;
    const dur = Math.min(15, 9 + (highestTier - 1) * 1.0);
    const nextEffect: GeneralAttackEffect = prev
      ? GENERAL_EFFECTS[(GENERAL_EFFECTS.indexOf(prev.attackEffect) + 1) % GENERAL_EFFECTS.length]
      : GENERAL_EFFECTS[state.stats.stonesCast % GENERAL_EFFECTS.length];

    tower.tempBuff = {
      tier: highestTier,
      stacks,
      attackEffect: nextEffect,
      fireRateMult: (1.35 + (highestTier - 1) * 0.1) * (1 + (stacks - 1) * 0.12),
      damageMult: (1.4 + (highestTier - 1) * 0.15) * (1 + (stacks - 1) * 0.18),
      rangeMult: 1.1 + highestTier * 0.04,
      critChance: Math.min(0.75, 0.2 + (highestTier - 1) * 0.05 + (stacks - 1) * 0.08),
      remaining: dur,
      duration: dur,
    };
    if (highestTier >= 5) grantTempAutoStoneGen(state, 16, 10);
    spawnFloatingText(state, pos.x, pos.y - 24, `BUFF ×${stacks} ${dur}s`, '#fde047', 1.0);
    spawnParticles(state, pos.x, pos.y - 12, '#fde047', 8, 38, true);
    state.events.sfx.push('hex-compact');
    queueTowerSpellAttack(state, tower, {
      stoneType: 'general',
      effectiveTier: highestTier,
      branch: null,
      powerScale,
      isSecondaryEcho,
    });
    return;
  }

  // ── EARTH: Heals Wall proportionally + queues Wall knockback ward ─────────
  if (stone.type === 'earth') {
    state.events.sfx.push(effectiveTier >= 7 ? 'capstone' : 'earth');
    const repair = (22 * tierMult + state.wall.maxHp * 0.03) * powerScale;
    const shieldGain = (branch === 'A' ? 38 * tierMult : 22 * tierMult) * powerScale;
    state.wall.hp = Math.min(state.wall.maxHp, state.wall.hp + repair);
    state.wall.shield = Math.min(state.wall.maxHp * 1.2, state.wall.shield + shieldGain);
    state.wall.shieldRemaining = Math.max(state.wall.shieldRemaining, 12);
    if (branch === 'A' || effectiveTier >= 7) {
      state.wall.reflectRatio = Math.max(state.wall.reflectRatio, 0.3);
    }
    if (effectiveTier >= 7 && !isSecondaryEcho) {
      tower.capstoneWindow = { type: 'earth', remaining: 5.0, sourceTower: tower.side };
    }
    queueTowerSpellAttack(state, tower, {
      stoneType: 'earth',
      effectiveTier,
      branch,
      powerScale,
      isSecondaryEcho,
    });
    return;
  }

  // ── TIME: Balanced for persistent 9s loop (rotation/attack haste + stun shave) ─
  if (stone.type === 'time') {
    state.events.sfx.push(effectiveTier >= 7 ? 'capstone' : 'time');
    const hasteDur = (TIME_ROTATION_HASTE_DURATION[effectiveTier] ?? 2.0) * (branch === 'B' ? 1.25 : 1);
    const shave = TIME_STUN_SHAVE_SEC[effectiveTier] ?? 1.0;
    const bufferGain = TIME_STUN_BUFFER_SEC[effectiveTier] ?? 1.5;

    for (const side of TOWER_SIDES) {
      const t = state.towers[side];
      if (!t.unlocked || t.hp <= 0) continue;
      t.stunRemaining = Math.max(0, t.stunRemaining - shave);
      t.rotationHasteRemaining = Math.max(t.rotationHasteRemaining, hasteDur);
      t.hastedAttacksRemaining = Math.min(8, t.hastedAttacksRemaining + 3);

      // Random: free merge-enabling swap (if one exists) OR stun buffer (max 6s per tower)
      const tPos = TOWER_POSITIONS[side];
      const swap = Math.random() < TIME_MERGE_SWAP_CHANCE ? findMergeEnablingSwap(state, t) : null;
      if (swap) {
        const [a, b] = swap;
        const tmp = t.hex.slots[a];
        t.hex.slots[a] = t.hex.slots[b];
        t.hex.slots[b] = tmp;
        t.hex.lastLandedSlot = { slot: b, pulse: 1 };
        syncTowerMergeHighlights(state, t);
        state.events.sfx.push('swap');
        spawnFloatingText(state, tPos.x, tPos.y - 40, '⇄ MERGE', '#5eead4', 1.0);
      } else {
        t.stunBuffer = Math.min(MAX_STUN_BUFFER_SEC, (t.stunBuffer ?? 0) + bufferGain);
        spawnFloatingText(state, tPos.x, tPos.y - 40, `⏳🛡 ${t.stunBuffer.toFixed(1)}s`, '#5eead4', 1.0);
      }
    }
    spawnFloatingText(state, pos.x, pos.y - 28, `HASTE ${hasteDur.toFixed(1)}s`, '#fef08a', 1.0);
    spawnParticles(state, pos.x, pos.y - 10, '#2dd4bf', 10, 40, true);

    if (branch === 'A' || effectiveTier >= 7) {
      const recentWall = state.wall.recentDamage
        .filter((r) => state.time - r.time <= 5.0)
        .reduce((sum, r) => sum + r.amount, 0);
      const heal = recentWall * (effectiveTier >= 7 ? 0.35 : 0.22) * powerScale;
      if (heal > 0) state.wall.hp = Math.min(state.wall.maxHp, state.wall.hp + heal);
      state.wall.recentDamage = [];
    }
    if (effectiveTier >= 7 && !isSecondaryEcho) {
      state.enemyTimeStopRemaining = Math.max(state.enemyTimeStopRemaining, 1.5);
      tower.capstoneWindow = { type: 'time', remaining: 5.0, sourceTower: tower.side };
    }
    queueTowerSpellAttack(state, tower, {
      stoneType: 'time',
      effectiveTier,
      branch,
      powerScale,
      isSecondaryEcho,
    });
    return;
  }

  // ── SOUL: Spawns allies (respecting army cap) + queues Boss/Highest-HP mark ─
  if (stone.type === 'soul') {
    state.events.sfx.push(effectiveTier >= 7 ? 'capstone' : 'soul');
    const count = effectiveTier >= 7 ? 3 : branch === 'A' ? 2 : 1;
    const kind = effectiveTier >= 7 ? 'knight' : branch === 'B' ? 'wraith' : 'skeleton';
    for (let i = 0; i < count; i += 1) {
      spawnSummon(
        state,
        pos.x + (i - count / 2) * 14,
        BAND_WALL_Y - 18,
        kind,
        branch === 'B' || effectiveTier >= 7,
        false,
        false,
      );
    }
    if (effectiveTier >= 7 && !isSecondaryEcho) {
      state.soulConversionAuraRemaining = Math.max(state.soulConversionAuraRemaining, 5.0);
      tower.capstoneWindow = { type: 'soul', remaining: 5.0, sourceTower: tower.side };
    }
    queueTowerSpellAttack(state, tower, {
      stoneType: 'soul',
      effectiveTier,
      branch,
      powerScale,
      isSecondaryEcho,
    });
    return;
  }

  // ── FIRE / ICE / VOID / ELECTRIC ──────────────────────────────────────────
  if (stone.type === 'ice' && branch === 'B') {
    state.wall.defenseBonus = Math.min(0.45, state.wall.defenseBonus + 0.08);
  }
  if (effectiveTier >= 7 && !isSecondaryEcho) {
    tower.capstoneWindow = {
      type: stone.type,
      remaining: Math.min(6.0, CAPSTONE_WINDOW_SEC * 0.5),
      sourceTower: tower.side,
    };
  }
  queueTowerSpellAttack(state, tower, {
    stoneType: stone.type,
    effectiveTier,
    branch,
    powerScale,
    isSecondaryEcho,
  });
}

/**
 * Absorbs the active pointer slot(s) of a single tower and advances its activeSlot clockwise by 1!
 * - Elemental stones are NOT consumed (power is absorbed into Center Hex -> enhances next attack).
 * - General stones ARE still 1-time stones (consumed after applying tower buff).
 */
export function absorbActiveHexSlotsAndAdvance(state: GameState, tower: TowerState): number {
  const { hex } = tower;
  const activeIndices = getActivePointerSlots(hex.activeSlot, hex.pointerCount);
  let absorbedCount = 0;

  for (const slotIdx of activeIndices) {
    const stone = hex.slots[slotIdx];
    if (!stone) continue;

    absorbedCount += 1;
    state.nextId += 1;
    hex.absorbAnims.push({
      id: `ab-${state.nextId}`,
      fromSlot: slotIdx,
      stone,
      progress: 0,
      color: STONE_META[stone.type].color,
    });
    hex.lastAbsorbed = { stone, pulse: 1 };
    state.events.sfx.push('stone-fuse');

    executeStoneSpell(state, tower, stone, false, 1);

    // General stone remains a ONE-TIME stone (consumed on absorption!)
    if (stone.type === 'general') {
      hex.slots[slotIdx] = null;
    }
  }

  // Advance pointer clockwise by 1 slot (outer ring stones stay in place!)
  hex.activeSlot = (hex.activeSlot + 1) % 6;

  if (absorbedCount > 0) {
    promoteQueueToTowers(state);
    syncTowerMergeHighlights(state, tower);
  } else {
    state.events.sfx.push('hex-rotate');
  }
  return absorbedCount;
}

/**
 * Steps 1.5s automatic pointer rotation & absorption animations for all unlocked towers.
 * Rotation PAUSES completely while `tower.stunRemaining > 0`!
 */
export function stepTowerHexArrays(state: GameState, dt: number): void {
  for (const side of TOWER_SIDES) {
    const tower = state.towers[side];
    if (!tower.unlocked) continue;
    const { hex } = tower;

    if (tower.rotationHasteRemaining > 0) {
      tower.rotationHasteRemaining = Math.max(0, tower.rotationHasteRemaining - dt);
    }
    if (hex.mergePulse > 0) hex.mergePulse = Math.max(0, hex.mergePulse - dt * 3);
    if (hex.lastAbsorbed) {
      hex.lastAbsorbed.pulse -= dt * 1.8;
      if (hex.lastAbsorbed.pulse <= 0) hex.lastAbsorbed = null;
    }
    for (let i = hex.absorbAnims.length - 1; i >= 0; i -= 1) {
      hex.absorbAnims[i].progress += dt / HEX_ABSORB_ANIM_SEC;
      if (hex.absorbAnims[i].progress >= 1) {
        hex.absorbAnims.splice(i, 1);
      }
    }
    if (hex.lastLandedSlot) {
      hex.lastLandedSlot.pulse -= dt * 3;
      if (hex.lastLandedSlot.pulse <= 0) hex.lastLandedSlot = null;
    }
    if (hex.mergeCooldown > 0) {
      hex.mergeCooldown = Math.max(0, hex.mergeCooldown - dt);
    }

    if (tower.hp <= 0) continue;

    // Stun pauses both basic attacks AND the 1.5s active pointer rotation!
    if (tower.stunRemaining > 0) {
      continue;
    }

    const rotMult = tower.rotationHasteRemaining > 0 ? 1.45 : 1;
    hex.rotationTimer -= dt * rotMult;
    while (hex.rotationTimer <= 0) {
      hex.rotationTimer += hex.rotationInterval;
      absorbActiveHexSlotsAndAdvance(state, tower);
    }
  }
}
