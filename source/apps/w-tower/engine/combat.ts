import {
  BAND_BATTLE_START,
  BAND_WALL_Y,
  BASE_TOWER_ATTACK_INTERVAL,
  BASE_TOWER_DAMAGE,
  ELITE_ELEMENTAL_DROP_CHANCE,
  LOGICAL_WIDTH,
  NORMAL_GENERAL_DROP_CHANCE,
  SOUL_MARK_ALLY_BONUS,
  STONE_META,
  TOWER_POSITIONS,
  TOWER_SIDES,
  WEAKNESS_MULTIPLIER,
} from './constants';
import { markChallengeProgress } from './challenges';
import { triggerEliteConditionalSkill } from './enemies';
import { makeStone, getUnlockedTowers } from './hexArray';
import { enqueueStone, spawnGroundStoneDrop } from './stoneQueue';
import { releaseQueuedSpellAttack } from './stones';
import { spawnFloatingText, spawnParticles, triggerHitstop, triggerShake } from '../render/vfxRenderer';
import type {
  BossEntity,
  CombatTarget,
  ElementalStoneType,
  EnemyEntity,
  EnemyFamily,
  GameState,
  StoneType,
  TowerState,
} from './types';

export function getAllTargets(state: GameState): CombatTarget[] {
  return [...state.enemies, ...state.bosses];
}

/**
 * Computes family weakness multiplier (+35% bonus damage):
 * - Slime: Electric / Fire
 * - Skeleton: Soul / Earth
 * - Goblin: Time / Earth
 * - Dragon: Void / High Single-Target Damage
 */
export function getWeaknessMultiplier(
  family: EnemyFamily,
  source?: StoneType | 'basic' | 'single-target',
): number {
  if (!source || source === 'basic' || source === 'general') return 1;
  switch (family) {
    case 'slime':
      return source === 'electric' || source === 'fire' ? WEAKNESS_MULTIPLIER : 1;
    case 'skeleton':
      return source === 'soul' || source === 'earth' ? WEAKNESS_MULTIPLIER : 1;
    case 'goblin':
      return source === 'time' || source === 'earth' ? WEAKNESS_MULTIPLIER : 1;
    case 'dragon':
      return source === 'void' || source === 'single-target' ? WEAKNESS_MULTIPLIER : 1;
  }
}

export function getDamageColor(source?: StoneType | 'basic' | 'single-target', isCrit = false): string {
  if (isCrit) return '#facc15';
  if (!source || source === 'basic' || source === 'single-target') return '#f8fafc';
  return STONE_META[source]?.light ?? '#f8fafc';
}

export function recordWallDamage(state: GameState, amount: number): void {
  state.wall.recentDamage.push({ time: state.time, amount });
  if (state.wall.recentDamage.length > 25) state.wall.recentDamage.shift();
}

export function applyDamageToWall(state: GameState, rawDamage: number, attacker?: EnemyEntity): void {
  const reduced = Math.max(1, rawDamage * (1 - Math.min(0.6, state.wall.defenseBonus)));
  let dmg = reduced;

  if (state.wall.shield > 0) {
    const absorbed = Math.min(state.wall.shield, dmg);
    state.wall.shield -= absorbed;
    dmg -= absorbed;
    if (attacker && state.wall.reflectRatio > 0) {
      applyDamageToTarget(state, attacker, absorbed * state.wall.reflectRatio, 'earth', false);
    }
  }

  if (dmg > 0) {
    state.wall.hp = Math.max(0, state.wall.hp - dmg);
    state.wall.hitFlash = 0.08;
    recordWallDamage(state, dmg);
    spawnFloatingText(state, LOGICAL_WIDTH / 2, BAND_WALL_Y - 2, `-${Math.round(dmg)}`, '#f87171', 0.9);
    spawnParticles(state, LOGICAL_WIDTH / 2, BAND_WALL_Y + 6, '#94a3b8', 4, 30);
  }
}

export function applyDamageToTower(state: GameState, tower: TowerState, rawDamage: number): void {
  if (tower.hp <= 0) return;
  let dmg = rawDamage;
  if (tower.shield > 0) {
    const absorbed = Math.min(tower.shield, dmg);
    tower.shield -= absorbed;
    dmg -= absorbed;
  }
  if (dmg > 0) {
    tower.hp = Math.max(0, tower.hp - dmg);
    tower.hitFlash = 0.1;
    tower.recentDamage.push({ time: state.time, amount: dmg });
    if (tower.recentDamage.length > 20) tower.recentDamage.shift();
    const pos = TOWER_POSITIONS[tower.side];
    spawnFloatingText(state, pos.x, pos.y - 18, `-${Math.round(dmg)}`, '#ef4444', 1);
    spawnParticles(state, pos.x, pos.y - 6, '#ef4444', 6, 36);
  }

  // Check defeat condition: all unlocked towers destroyed
  const alive = getUnlockedTowers(state);
  if (alive.length === 0 && state.phase === 'playing') {
    state.phase = 'gameover';
    state.events.gameOver = true;
    state.events.sfx.push('boss-roar');
  }
}

export function applyDamageToTarget(
  state: GameState,
  target: CombatTarget,
  rawDamage: number,
  source: StoneType | 'basic' | 'single-target' = 'basic',
  isCrit = false,
): number {
  if (target.hp <= 0) return 0;

  let dmg = rawDamage + state.permBuffs.bonusPower;
  if (source === 'fire') dmg += state.permBuffs.firePower;
  if (source === 'soul') dmg += state.permBuffs.soulPower;
  if (target.isBoss) dmg += state.permBuffs.bossDamage;

  // Apply Rift vulnerability bonus
  if (target.riftRemaining > 0) {
    dmg *= 1 + target.riftBonus;
  }

  // Armor mitigation reduced by perm armor shred
  const effArmor = Math.max(0, target.armor - state.permBuffs.armorShred);
  dmg *= 100 / (100 + effArmor);

  // Family weakness multiplier (+35%)
  const weakMult = getWeaknessMultiplier(target.family, source);
  const hitWeak = weakMult > 1;
  dmg *= weakMult;

  // Relic synergy multipliers
  if (source === 'fire' && state.relics.includes('ember-crown')) {
    dmg *= 1.25;
  }
  if (
    state.relics.includes('frost-prism') &&
    (target.slowRemaining > 0 || target.freezeRemaining > 0)
  ) {
    dmg *= 1.3;
  }

  if (isCrit) dmg *= 1.5;

  // Boss shield
  if (target.shield > 0) {
    const abs = Math.min(target.shield, dmg);
    target.shield -= abs;
    dmg -= abs;
  }

  const dealt = Math.max(1, Math.round(dmg));
  target.hp -= dealt;

  // Conditional Low-HP Elite ability (≤10% HP clamp once for Slime / Skeleton / Dragon Elites)
  if (
    !target.isBoss &&
    target.isElite &&
    !target.eliteSkillUsed &&
    (target.family === 'slime' || target.family === 'skeleton' || target.family === 'dragon') &&
    target.hp <= target.maxHp * 0.1
  ) {
    target.hp = Math.max(1, Math.ceil(target.maxHp * 0.1));
    triggerEliteConditionalSkill(state, target, 'low-hp');
  }

  // Execution Sigil relic: instant finish on low-HP enemies (≤12%) or bosses (≤8%)
  if (
    target.hp > 0 &&
    state.relics.includes('execution-sigil') &&
    ((!target.isBoss && (!target.isElite || target.eliteSkillUsed) && target.hp / Math.max(1, target.maxHp) <= 0.12) ||
      (target.isBoss && target.hp / Math.max(1, target.maxHp) <= 0.08))
  ) {
    target.hp = 0;
    spawnFloatingText(state, target.x, target.y - 20, '◉ EXEC!', '#f87171', 1.15);
  }

  // Record every element that damaged this enemy so 'Defeat with X' counts even if not last hit!
  if (source !== 'basic' && source !== 'single-target') {
    if (!target.damagedByElements.includes(source)) {
      target.damagedByElements.push(source);
    }
  }

  if (isCrit || hitWeak) {
    target.critFlash = 0.05;
  } else {
    target.hitFlash = 0.04;
  }

  // Track boss damage challenges
  if (target.isBoss) {
    markChallengeProgress(state, 'deal-boss-dmg', dealt);
  }

  const scale = isCrit ? 1.25 : hitWeak ? 1.15 : dealt >= 120 ? 1.2 : 0.95;
  spawnFloatingText(
    state,
    target.x,
    target.y - (target.isBoss ? 22 : 10),
    `${dealt}${hitWeak ? '!' : ''}`,
    getDamageColor(source, isCrit),
    scale,
  );

  if (target.hp <= 0) {
    handleTargetDefeated(state, target, source);
  }
  return dealt;
}

export function spawnSummon(
  state: GameState,
  x: number,
  y: number,
  kind: 'skeleton' | 'knight' | 'wraith',
  explodeOnDeath = false,
  lightningAura = false,
  burnAura = false,
): void {
  const cap = 6 + state.permBuffs.summonCapBonus;
  if (state.summons.length >= cap) return;
  state.nextId += 1;
  const maxHp = kind === 'knight' ? 140 : kind === 'wraith' ? 65 : 80;
  const dmg = kind === 'knight' ? 32 : kind === 'wraith' ? 28 : 18;
  state.summons.push({
    id: `sum-${state.nextId}`,
    kind,
    x,
    y: Math.min(BAND_WALL_Y - 12, Math.max(BAND_BATTLE_START + 12, y)),
    hp: maxHp,
    maxHp,
    damage: dmg,
    speed: kind === 'wraith' ? 42 : 30,
    explodeOnDeath,
    lightningAura,
    burnAura,
    attackTimer: 0.4,
    animTime: 0,
  });
}

function handleTargetDefeated(
  state: GameState,
  target: CombatTarget,
  source: StoneType | 'basic' | 'single-target',
): void {
  state.stats.kills += 1;

  // Progress kill-element challenges (credits ANY element that damaged this enemy, not only last hit!)
  const hitElements = new Set<StoneType>(target.damagedByElements);
  if (source !== 'basic' && source !== 'single-target') hitElements.add(source);
  if (hitElements.size === 0) {
    markChallengeProgress(state, 'kill-element', 1, undefined);
  } else {
    for (const el of hitElements) {
      markChallengeProgress(state, 'kill-element', 1, el);
    }
  }

  // Frozen shatter AoE if Ice Glacier/Absolute Zero was active
  if (target.freezeRemaining > 0 && state.stoneUnlocks.ice.branch === 'A') {
    spawnParticles(state, target.x, target.y, '#38bdf8', 8, 52, true);
    for (const other of state.enemies) {
      if (other.id !== target.id && other.hp > 0) {
        const d = Math.hypot(other.x - target.x, other.y - target.y);
        if (d <= 36) applyDamageToTarget(state, other, 28, 'ice', false);
      }
    }
  }

  // Soul kill-conversion aura
  if (state.soulConversionAuraRemaining > 0 && !target.isBoss) {
    const kind = state.stoneUnlocks.soul.branch === 'B' ? 'wraith' : 'skeleton';
    spawnSummon(state, target.x, target.y, kind, kind === 'wraith', false, false);
  }

  // Ember Crown relic: burning enemies spread burn on death
  if (state.relics.includes('ember-crown') && target.burnRemaining > 0) {
    for (const other of state.enemies) {
      if (other.id !== target.id && other.hp > 0 && Math.hypot(other.x - target.x, other.y - target.y) <= 34) {
        other.burnRemaining = Math.max(other.burnRemaining, 3.0);
        other.burnDps = Math.max(other.burnDps, 22);
      }
    }
  }

  // Soul Lantern relic: every 5 kills spawns an exploding Wraith ally!
  if (state.relics.includes('soul-lantern') && state.stats.kills % 5 === 0) {
    spawnSummon(state, target.x, target.y, 'wraith', true, false, false);
  }

  if (target.isBoss) {
    handleBossDefeated(state, target);
    return;
  }

  const enemy = target;
  state.score += enemy.isElite ? 120 : 25;
  spawnParticles(
    state,
    enemy.x,
    enemy.y,
    enemy.family === 'slime' ? '#4ade80' : enemy.family === 'skeleton' ? '#e2e8f0' : enemy.family === 'goblin' ? '#84cc16' : '#f97316',
    enemy.isElite ? 12 : 6,
    46,
  );

  // Slime splitter: Green Blob splits into 2 Mini-Slimes
  if (enemy.archetype === 'slime-blob') {
    for (const ox of [-10, 10]) {
      state.nextId += 1;
      state.enemies.push({
        ...enemy,
        id: `en-${state.nextId}`,
        archetype: 'slime-mini',
        isElite: false,
        carriedStone: null,
        x: Math.max(16, Math.min(LOGICAL_WIDTH - 16, enemy.x + ox)),
        y: enemy.y,
        hp: Math.max(14, enemy.maxHp * 0.42),
        maxHp: Math.max(14, enemy.maxHp * 0.42),
        speed: enemy.speed * 1.15,
        damage: enemy.damage * 0.5,
        hitFlash: 0,
        critFlash: 0,
      });
    }
  }

  // ── Stone Drops (PvZ Sunlight-Style Ground Pickups) ───────────────────────
  // 1. Special Stone-Carrier ALWAYS drops its exact carried colored elemental stone!
  const magnetBonus = () =>
    state.relics.includes('alchemy-magnet') && Math.random() < 0.3 ? 1 : 0;

  if (enemy.carriedStone) {
    const baseTier = state.isEndless && Math.random() < Math.min(0.45, 0.1 + state.wave * 0.04) ? 2 : 1;
    const tier = Math.min(7, baseTier + magnetBonus());
    spawnGroundStoneDrop(state, makeStone(state, enemy.carriedStone, tier), enemy.x, enemy.y);
    spawnFloatingText(state, enemy.x, enemy.y - 16, `+${STONE_META[enemy.carriedStone].name}`, STONE_META[enemy.carriedStone].color, 1);
    return;
  }

  // 2. Elite enemies: soft-capped Permanent Power growth + reduced ~38% elemental stone drop!
  if (enemy.isElite) {
    state.stats.elitesKilled += 1;
    const pwrGain = state.permBuffs.bonusPower < 80 ? 2 : 1;
    state.permBuffs.bonusPower += pwrGain;
    spawnFloatingText(state, enemy.x, enemy.y - 24, `+${pwrGain} PWR!`, '#facc15', 1.1);
    markChallengeProgress(state, 'kill-elites', 1);

    if (Math.random() < ELITE_ELEMENTAL_DROP_CHANCE) {
      const unlockedEl = (
        ['fire', 'ice', 'void', 'time', 'earth', 'electric', 'soul'] as ElementalStoneType[]
      ).filter((t) => state.stoneUnlocks[t].unlocked);
      const dropType: StoneType =
        unlockedEl.length > 0
          ? unlockedEl[Math.floor(Math.random() * unlockedEl.length)]
          : 'general';
      let tier = 1;
      if (state.isEndless && dropType !== 'general') {
        const r = Math.random();
        const endlessDepth = Math.max(0, state.wave - 3);
        if (r < Math.min(0.22, 0.05 + endlessDepth * 0.02)) tier = 3;
        else if (r < Math.min(0.55, 0.18 + endlessDepth * 0.04)) tier = 2;
      }
      tier = Math.min(7, tier + magnetBonus());
      spawnGroundStoneDrop(state, makeStone(state, dropType, tier), enemy.x, enemy.y);
      spawnFloatingText(state, enemy.x, enemy.y - 16, `+${STONE_META[dropType].name} T${tier}`, STONE_META[dropType].light, 1.05);
    }
    return;
  }

  // 3. Normal enemies: ~24% chance to drop a General stone (higher tier drops as wave scales!)
  if (Math.random() < NORMAL_GENERAL_DROP_CHANCE) {
    let gTier = 1;
    if (state.wave >= 3) {
      const bonus = Math.min(6, Math.floor((state.wave - 1) / 2));
      if (Math.random() < 0.35) gTier = Math.min(7, 1 + Math.ceil(Math.random() * bonus));
    }
    gTier = Math.min(7, gTier + magnetBonus());
    spawnGroundStoneDrop(state, makeStone(state, 'general', gTier), enemy.x, enemy.y);
    spawnFloatingText(state, enemy.x, enemy.y - 12, gTier > 1 ? `+GEN T${gTier}` : '+GEN', '#e5e7eb', 0.8);
  }
}

function handleBossDefeated(state: GameState, boss: BossEntity): void {
  state.score += 650 + state.wave * 150;
  state.stats.bossesDefeated += 1;
  state.events.bossDefeated = boss.bossId;
  state.events.sfx.push('capstone');
  triggerHitstop(state, 4);
  triggerShake(state, 6, 0.38, 'both');
  spawnParticles(state, boss.x, boss.y, '#facc15', 28, 78, true);
  spawnParticles(state, boss.x, boss.y, '#ef4444', 18, 62, true);

  // Boss GUARANTEES dropping an Elemental Magic Stone from its own Hex Array!
  const bossStones = boss.bossHex.stones.filter((s): s is ElementalStoneType => s !== null);
  const unlockedBossStones = bossStones.filter((s) => state.stoneUnlocks[s].unlocked);
  const pool =
    unlockedBossStones.length > 0
      ? unlockedBossStones
      : (['fire', 'ice', 'void', 'time', 'earth', 'electric', 'soul'] as ElementalStoneType[]).filter(
          (s) => state.stoneUnlocks[s].unlocked,
        );
  const dropEl: StoneType =
    pool.length > 0
      ? pool[Math.floor(Math.random() * pool.length)]
      : bossStones[0] ?? 'general';
  const dropTier = state.isEndless && state.wave >= 6 ? 2 : 1;
  enqueueStone(state, makeStone(state, dropEl, dropTier));
  spawnFloatingText(
    state,
    boss.x,
    boss.y - 24,
    `+${STONE_META[dropEl].name.toUpperCase()} T${dropTier}!`,
    STONE_META[dropEl].light,
    1.2,
  );
  if (state.isEndless && pool.length > 0) {
    const bonusEl = pool[Math.floor(Math.random() * pool.length)];
    spawnGroundStoneDrop(state, makeStone(state, bonusEl, 1), boss.x, boss.y);
  }

  if (boss.isWaveBoss) {
    state.waveBossDefeated = true;
  }
}

/** Finds best target across the entire battlefield. */
export function pickTarget(
  state: GameState,
  mode: 'closest' | 'highest-hp' | 'fastest' = 'closest',
): CombatTarget | null {
  const targets = getAllTargets(state).filter((t) => t.hp > 0);
  if (targets.length === 0) return null;

  if (mode === 'highest-hp') {
    return targets.sort((a, b) => {
      if (a.isBoss !== b.isBoss) return a.isBoss ? -1 : 1;
      return b.hp - a.hp;
    })[0];
  }
  if (mode === 'fastest') {
    const enemies = state.enemies.filter((e) => e.hp > 0);
    if (enemies.length > 0) return enemies.sort((a, b) => b.speed - a.speed)[0];
    return targets[0];
  }
  return targets.sort((a, b) => b.y - a.y)[0];
}

export function stepTowerBasicAttacks(state: GameState, dt: number): void {
  for (const side of TOWER_SIDES) {
    const tower = state.towers[side];
    if (!tower.unlocked || tower.hp <= 0) continue;

    if (tower.castAnim > 0) tower.castAnim = Math.max(0, tower.castAnim - dt);
    if (tower.hitFlash > 0) tower.hitFlash = Math.max(0, tower.hitFlash - dt);

    if (tower.shieldRemaining > 0) {
      tower.shieldRemaining -= dt;
      if (tower.shieldRemaining <= 0) tower.shield = 0;
    }

    if (tower.tempBuff) {
      tower.tempBuff.remaining -= dt;
      if (tower.tempBuff.remaining <= 0) tower.tempBuff = null;
    }

    if (tower.freeActionRemaining > 0) {
      tower.freeActionRemaining = Math.max(0, tower.freeActionRemaining - dt);
    }

    if (tower.capstoneWindow) {
      tower.capstoneWindow.remaining -= dt;
      if (tower.capstoneWindow.remaining <= 0) tower.capstoneWindow = null;
    }

    // Stun pauses basic attacks
    if (tower.stunRemaining > 0) {
      tower.stunRemaining = Math.max(0, tower.stunRemaining - dt);
      continue;
    }

    const rateMult =
      (1 +
        state.permBuffs.fireRateBonus +
        tower.upgrades.fireRateBonus +
        (tower.tempBuff ? tower.tempBuff.fireRateMult - 1 : 0) +
        (tower.rotationHasteRemaining > 0 ? 0.25 : 0)) *
      (tower.hastedAttacksRemaining > 0 ? 2.2 : 1);

    tower.attackTimer -= dt * rateMult;
    if (tower.attackTimer <= 0) {
      // 1. Convert NEXT attack into a queued spell attack (never wasted on empty field!)
      if (tower.queuedSpellAttacks.length > 0) {
        const nextSpell = tower.queuedSpellAttacks[0];
        if (releaseQueuedSpellAttack(state, tower, nextSpell, false)) {
          tower.queuedSpellAttacks.shift();
          tower.attackTimer = BASE_TOWER_ATTACK_INTERVAL;
          tower.castAnim = 0.15;
          if (tower.hastedAttacksRemaining > 0) tower.hastedAttacksRemaining -= 1;
          continue;
        }
      }

      const target = pickTarget(
        state,
        tower.capstoneWindow?.type === 'void' ? 'highest-hp' : 'closest',
      );
      if (!target) {
        tower.attackTimer = 0.2;
        continue;
      }

      tower.attackTimer = BASE_TOWER_ATTACK_INTERVAL;
      tower.castAnim = 0.14;
      if (tower.hastedAttacksRemaining > 0) tower.hastedAttacksRemaining -= 1;
      const pos = TOWER_POSITIONS[side];
      const dmg = (BASE_TOWER_DAMAGE + tower.upgrades.bonusPower) * (tower.tempBuff?.damageMult ?? 1);
      const isCrit = Math.random() < (tower.tempBuff?.critChance ?? 0) + tower.upgrades.critBonus;
      const capType = tower.capstoneWindow?.type;

      state.nextId += 1;
      if (capType === 'fire') {
        state.projectiles.push({
          id: `pr-${state.nextId}`,
          fromTower: side,
          kind: 'fireball',
          x: pos.x,
          y: pos.y - 14,
          targetId: target.id,
          targetX: target.x,
          targetY: target.y,
          speed: 190,
          damage: dmg * 1.9,
          aoeRadius: 34,
          color: '#f97316',
          damageSource: 'fire',
        });
      } else if (capType === 'ice') {
        state.projectiles.push({
          id: `pr-${state.nextId}`,
          fromTower: side,
          kind: 'frost',
          x: pos.x,
          y: pos.y - 14,
          targetId: target.id,
          targetX: target.x,
          targetY: target.y,
          speed: 220,
          damage: dmg * 1.6,
          aoeRadius: 22,
          color: '#38bdf8',
          damageSource: 'ice',
          piercing: true,
        });
      } else if (capType === 'void') {
        applyDamageToTarget(state, target, dmg * 2.3, 'void', false);
        state.arcs.push({
          points: [
            { x: pos.x, y: pos.y - 14 },
            { x: target.x, y: target.y },
          ],
          color: '#ef4444',
          life: 0.14,
          maxLife: 0.14,
          width: 3,
        });
      } else if (capType === 'electric') {
        applyDamageToTarget(state, target, dmg * 1.7, 'electric', false);
        const bounce = state.enemies.find((e) => e.id !== target.id && e.hp > 0);
        const pts = [
          { x: pos.x, y: pos.y - 14 },
          { x: target.x, y: target.y },
        ];
        if (bounce) {
          applyDamageToTarget(state, bounce, dmg * 1.1, 'electric', false);
          pts.push({ x: bounce.x, y: bounce.y });
        }
        state.arcs.push({ points: pts, color: '#facc15', life: 0.16, maxLife: 0.16, width: 2.5 });
      } else if (capType === 'earth') {
        state.projectiles.push({
          id: `pr-${state.nextId}`,
          fromTower: side,
          kind: 'boulder',
          x: pos.x,
          y: pos.y - 14,
          targetId: target.id,
          targetX: target.x,
          targetY: target.y,
          speed: 170,
          damage: dmg * 1.85,
          aoeRadius: 30,
          color: '#84cc16',
          damageSource: 'earth',
        });
      } else if (tower.tempBuff?.attackEffect === 'split-shot') {
        const count = 1 + tower.tempBuff.stacks;
        const targets = getAllTargets(state).filter((t) => t.hp > 0);
        for (let k = 0; k < count; k += 1) {
          const t = targets[k % targets.length] ?? target;
          state.nextId += 1;
          state.projectiles.push({
            id: `pr-${state.nextId}`,
            fromTower: side,
            kind: 'bolt',
            x: pos.x + (k - (count - 1) / 2) * 5,
            y: pos.y - 14,
            targetId: t.id,
            targetX: t.x,
            targetY: t.y,
            speed: 255,
            damage: dmg * 0.78,
            aoeRadius: 0,
            color: '#fde047',
            damageSource: 'basic',
            isCrit,
          });
        }
      } else if (tower.tempBuff?.attackEffect === 'pierce-lance') {
        state.projectiles.push({
          id: `pr-${state.nextId}`,
          fromTower: side,
          kind: 'void',
          x: pos.x,
          y: pos.y - 14,
          targetId: target.id,
          targetX: target.x,
          targetY: target.y,
          speed: 310,
          damage: dmg * 1.15,
          aoeRadius: 16,
          color: '#38bdf8',
          damageSource: 'basic',
          isCrit,
          piercing: true,
        });
      } else if (tower.tempBuff?.attackEffect === 'nova-burst') {
        state.projectiles.push({
          id: `pr-${state.nextId}`,
          fromTower: side,
          kind: 'fireball',
          x: pos.x,
          y: pos.y - 14,
          targetId: target.id,
          targetX: target.x,
          targetY: target.y,
          speed: 225,
          damage: dmg * 1.05,
          aoeRadius: 24 + tower.tempBuff.stacks * 6,
          color: '#fbbf24',
          damageSource: 'basic',
          isCrit,
        });
      } else {
        state.projectiles.push({
          id: `pr-${state.nextId}`,
          fromTower: side,
          kind: 'bolt',
          x: pos.x,
          y: pos.y - 14,
          targetId: target.id,
          targetX: target.x,
          targetY: target.y,
          speed: 255,
          damage: dmg,
          aoeRadius: 0,
          color: isCrit ? '#fde047' : '#a5b4fc',
          damageSource: 'basic',
          isCrit,
        });
      }
    }
  }
}

export function stepProjectilesAndScars(state: GameState, dt: number): void {
  // Update projectiles
  for (let i = state.projectiles.length - 1; i >= 0; i -= 1) {
    const p = state.projectiles[i];
    if (!p.isEnemyProjectile && p.targetId) {
      const target = getAllTargets(state).find((t) => t.id === p.targetId && t.hp > 0);
      if (target) {
        p.targetX = target.x;
        p.targetY = target.y;
      }
    }

    const dx = p.targetX - p.x;
    const dy = p.targetY - p.y;
    const dist = Math.hypot(dx, dy);
    const step = p.speed * dt;

    if (dist <= step + 4) {
      if (p.isEnemyProjectile) {
        if (p.kind === 'acid') {
          state.scars.push({
            id: `sc-${state.nextId++}`,
            kind: 'corrosive',
            x: p.targetX,
            y: BAND_WALL_Y,
            radius: 18,
            remaining: 4.0,
            duration: 4.0,
            dps: p.damage,
            isEnemy: true,
          });
        } else {
          applyDamageToWall(state, p.damage);
        }
        state.projectiles.splice(i, 1);
        continue;
      }

      if (p.aoeRadius > 0) {
        spawnParticles(state, p.targetX, p.targetY, p.color, 10, 48, true);
        if (p.kind === 'fireball') {
          state.scars.push({
            id: `sc-${state.nextId++}`,
            kind: 'scorch',
            x: p.targetX,
            y: p.targetY,
            radius: p.aoeRadius * 0.65,
            remaining: 3.5,
            duration: 3.5,
          });
        }
        for (const t of getAllTargets(state)) {
          if (t.hp <= 0) continue;
          if (Math.hypot(t.x - p.targetX, t.y - p.targetY) <= p.aoeRadius + (t.isBoss ? 18 : 6)) {
            applyDamageToTarget(state, t, p.damage, p.damageSource ?? 'basic', p.isCrit);
          }
        }
      } else {
        const hitTarget =
          (p.targetId ? getAllTargets(state).find((t) => t.id === p.targetId && t.hp > 0) : undefined) ??
          getAllTargets(state).find((t) => Math.hypot(t.x - p.targetX, t.y - p.targetY) <= 18);
        if (hitTarget) {
          applyDamageToTarget(state, hitTarget, p.damage, p.damageSource ?? 'basic', p.isCrit);
        }
      }
      state.projectiles.splice(i, 1);
    } else {
      p.x += (dx / dist) * step;
      p.y += (dy / dist) * step;
    }
  }

  // Update persistent floor scars (molten player DoT & corrosive enemy DoT)
  for (let i = state.scars.length - 1; i >= 0; i -= 1) {
    const s = state.scars[i];
    s.remaining -= dt;
    if (s.remaining <= 0) {
      state.scars.splice(i, 1);
      continue;
    }
    if (s.dps && s.dps > 0) {
      if (s.isEnemy) {
        if (Math.random() < dt * 2) applyDamageToWall(state, s.dps * 0.5);
      } else if (Math.random() < dt * 3) {
        for (const e of state.enemies) {
          if (e.hp > 0 && Math.hypot(e.x - s.x, e.y - s.y) <= s.radius) {
            applyDamageToTarget(state, e, s.dps * 0.35, 'fire', false);
          }
        }
      }
    }
  }

  // Update allied summons marching upward
  for (let i = state.summons.length - 1; i >= 0; i -= 1) {
    const sum = state.summons[i];
    sum.animTime += dt;
    sum.attackTimer -= dt;
    // Allied summons prioritize any Soul-Marked Highest-HP/Boss target & deal +60% higher damage!
    const allLive = getAllTargets(state).filter((t) => t.hp > 0);
    const markedTarget = allLive.find((t) => t.soulMarkRemaining > 0);
    const target =
      markedTarget ??
      allLive.sort((a, b) => Math.hypot(a.x - sum.x, a.y - sum.y) - Math.hypot(b.x - sum.x, b.y - sum.y))[0];

    if (!target) {
      sum.y = Math.max(BAND_BATTLE_START + 22, sum.y - sum.speed * 0.35 * dt);
      continue;
    }

    const dx = target.x - sum.x;
    const dy = target.y - sum.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 16) {
      sum.x += (dx / dist) * sum.speed * dt;
      sum.y += (dy / dist) * sum.speed * dt;
    } else if (sum.attackTimer <= 0) {
      sum.attackTimer = 0.7;
      const soulBonus = target.soulMarkRemaining > 0 ? SOUL_MARK_ALLY_BONUS : 1;
      applyDamageToTarget(state, target, sum.damage * soulBonus, 'soul', target.soulMarkRemaining > 0);
      if (sum.lightningAura) {
        applyDamageToTarget(state, target, 10, 'electric', false);
      }
      sum.hp -= target.isBoss ? 18 : 10;
      if (sum.hp <= 0) {
        if (sum.explodeOnDeath) {
          spawnParticles(state, sum.x, sum.y, '#a855f7', 12, 54, true);
          for (const t of getAllTargets(state)) {
            if (Math.hypot(t.x - sum.x, t.y - sum.y) <= 36) {
              applyDamageToTarget(state, t, 46, 'soul', true);
            }
          }
        }
        state.summons.splice(i, 1);
      }
    }
  }
}
