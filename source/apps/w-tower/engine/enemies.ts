import {
  BAND_BATTLE_START,
  BAND_RIFT_START,
  BAND_WALL_Y,
  BOSS_ENTRANCE_SEC,
  BOSS_HEX_ROTATE_INTERVAL_SEC,
  BOSS_HEX_ULTRA_CHARGES,
  BOSS_TELEGRAPH_SEC,
  ELEMENTAL_STONES,
  FAMILY_WEAKNESS_LABEL,
  LOGICAL_WIDTH,
  STONE_CARRIER_SPAWN_CHANCE,
  STONE_META,
  TOWER_POSITIONS,
  TOWER_SIDES,
  WALL_KNOCKBACK_COOLDOWN_SEC,
  WALL_KNOCKBACK_ZONE_Y,
} from './constants';
import { applyDamageToTarget, applyDamageToTower, applyDamageToWall } from './combat';
import { spawnFloatingText, spawnParticles, triggerShake } from '../render/vfxRenderer';
import type {
  BossEntity,
  BossId,
  ElementalStoneType,
  EnemyArchetype,
  EnemyEntity,
  EnemyFamily,
  GameState,
} from './types';

export interface BossDef {
  id: BossId;
  name: string;
  family: EnemyFamily;
  abilityLabel: string;
  description: string;
  cooldown: number;
  baseHp: number;
  armor: number;
  hexStones: [
    ElementalStoneType | null,
    ElementalStoneType | null,
    ElementalStoneType | null,
    ElementalStoneType | null,
    ElementalStoneType | null,
    ElementalStoneType | null,
  ];
}

export const BOSS_DEFS: Record<BossId, BossDef> = {
  'king-gelatin': {
    id: 'king-gelatin',
    name: 'King Gelatin',
    family: 'slime',
    abilityLabel: 'ULTRA SLIMES!',
    description: 'Rotates Earth/Ice/Soul Hex stones; 3 charges unleash Slime Swarm Ultra.',
    cooldown: 8.0,
    baseHp: 850,
    armor: 10,
    hexStones: ['earth', null, 'ice', null, 'soul', null],
  },
  'acid-matriarch': {
    id: 'acid-matriarch',
    name: 'Acid Matriarch',
    family: 'slime',
    abilityLabel: 'ACID ULTRA!',
    description: 'Rotates Void/Fire/Earth Hex stones; 3 charges unleash Corrosive Deluge.',
    cooldown: 7.5,
    baseHp: 900,
    armor: 14,
    hexStones: ['void', null, 'fire', null, 'earth', null],
  },
  'bone-general': {
    id: 'bone-general',
    name: 'Bone General',
    family: 'skeleton',
    abilityLabel: 'AEGIS ULTRA!',
    description: 'Rotates Earth/Ice/Void Hex stones; 3 charges shield all advancing legions.',
    cooldown: 8.5,
    baseHp: 940,
    armor: 22,
    hexStones: ['earth', null, 'ice', null, 'void', null],
  },
  'lich-overseer': {
    id: 'lich-overseer',
    name: 'Lich Overseer',
    family: 'skeleton',
    abilityLabel: 'ARISE ULTRA!',
    description: 'Rotates Soul/Void/Ice Hex stones; 3 charges resurrect fallen legions.',
    cooldown: 9.0,
    baseHp: 880,
    armor: 16,
    hexStones: ['soul', null, 'void', null, 'ice', null],
  },
  'goblin-alchemist': {
    id: 'goblin-alchemist',
    name: 'Goblin Alchemist',
    family: 'goblin',
    abilityLabel: 'FRENZY ULTRA!',
    description: 'Rotates Time/Fire/Electric Hex stones; 3 charges hurl Haste Elixirs.',
    cooldown: 7.5,
    baseHp: 860,
    armor: 12,
    hexStones: ['time', null, 'fire', null, 'electric', null],
  },
  'scrap-bombardier': {
    id: 'scrap-bombardier',
    name: 'Scrap Bombardier',
    family: 'goblin',
    abilityLabel: 'SIEGE ULTRA!',
    description: 'Rotates Fire/Earth/Electric Hex stones; 3 charges fire Heavy Siege Mortar.',
    cooldown: 6.5,
    baseHp: 920,
    armor: 18,
    hexStones: ['fire', null, 'earth', null, 'electric', null],
  },
  'elder-drake': {
    id: 'elder-drake',
    name: 'Elder Drake',
    family: 'dragon',
    abilityLabel: 'INFERNO ULTRA!',
    description: 'Rotates Fire/Void/Fire Hex stones; 3 charges breathe sweeping Inferno Wave.',
    cooldown: 8.0,
    baseHp: 1120,
    armor: 34,
    hexStones: ['fire', null, 'void', null, 'fire', null],
  },
  'storm-wyrm': {
    id: 'storm-wyrm',
    name: 'Storm Wyrm',
    family: 'dragon',
    abilityLabel: 'TEMPEST ULTRA!',
    description: 'Rotates Electric/Time/Ice Hex stones; 3 charges strike a Wizard Tower.',
    cooldown: 8.5,
    baseHp: 1080,
    armor: 30,
    hexStones: ['electric', null, 'time', null, 'ice', null],
  },
};

export const FAMILY_BOSSES: Record<EnemyFamily, BossId[]> = {
  slime: ['king-gelatin', 'acid-matriarch'],
  skeleton: ['bone-general', 'lich-overseer'],
  goblin: ['goblin-alchemist', 'scrap-bombardier'],
  dragon: ['elder-drake', 'storm-wyrm'],
};

const FAMILY_ARCHETYPES: Record<EnemyFamily, { std: EnemyArchetype[]; elite: EnemyArchetype }> = {
  slime: { std: ['slime-blob', 'slime-acid'], elite: 'slime-elite' },
  skeleton: { std: ['skel-rusher', 'skel-shield'], elite: 'skel-elite' },
  goblin: { std: ['gob-raider', 'gob-sapper'], elite: 'gob-elite' },
  dragon: { std: ['drag-drake', 'drag-whelp'], elite: 'drag-elite' },
};

export function getWaveScale(wave: number, isEndless: boolean): number {
  if (!isEndless) {
    return 1 + (wave - 1) * 0.42;
  }
  return 3.0 * Math.pow(1.38, Math.max(0, wave - 3));
}

/**
 * v2.0 Enemy Speed Curve:
 * - Noticeably slower in early Campaign waves (W1=0.68x, W2=0.80x, W3=0.94x)
 *   so players comfortably learn the 1.5s pointer rhythm and swaps.
 * - Accelerates sharply in later Endless waves (W4=1.08x -> up to 1.95x!) for thrilling intensity.
 */
export function getWaveSpeedMultiplier(wave: number, isEndless: boolean): number {
  if (!isEndless) {
    if (wave <= 1) return 0.68;
    if (wave === 2) return 0.8;
    return 0.94;
  }
  return Math.min(1.95, 1.08 + Math.max(0, wave - 4) * 0.09);
}

/**
 * Computes effective knockback distance multiplier after wave & Elite resistance:
 * - Campaign: 0% resist at W1, 10% at W2, 20% at W3 (capped at 25%).
 * - Endless (W4+): 25% + (wave - 3) * 5%, capped at 80% resistance.
 * - Elites add +15% knockback resistance (total capped at 85%, min multiplier 0.15).
 */
export function getWaveKnockbackMultiplier(
  wave: number,
  isEndless: boolean,
  isElite = false,
): number {
  const waveResist = isEndless
    ? Math.min(0.8, 0.25 + Math.max(0, wave - 3) * 0.05)
    : Math.min(0.25, Math.max(0, (wave - 1) * 0.1));
  const totalResist = Math.min(0.85, waveResist + (isElite ? 0.15 : 0));
  return Math.max(0.15, 1 - totalResist);
}

export function spawnEnemy(
  state: GameState,
  family: EnemyFamily,
  isElite: boolean,
  forceCarrierStone?: ElementalStoneType,
): EnemyEntity {
  state.nextId += 1;
  const set = FAMILY_ARCHETYPES[family];
  const archetype = isElite
    ? set.elite
    : set.std[Math.floor(Math.random() * set.std.length)];
  const scale = getWaveScale(state.wave, state.isEndless);

  let baseHp = 48;
  let baseSpeed = 20;
  let baseDmg = 10;
  let armor = 0;

  if (family === 'slime') {
    baseHp = 44;
    baseSpeed = 16;
    baseDmg = 9;
  } else if (family === 'skeleton') {
    baseHp = 42;
    baseSpeed = 26;
    baseDmg = 12;
    armor = 8;
  } else if (family === 'goblin') {
    baseHp = 38;
    baseSpeed = 28;
    baseDmg = 11;
  } else {
    baseHp = 78;
    baseSpeed = 18;
    baseDmg = 16;
    armor = 24;
  }

  if (isElite) {
    baseHp *= 2.6;
    baseDmg *= 1.6;
    armor += 10;
  }

  const endlessDepth = state.isEndless ? Math.max(0, state.wave - 3) : 0;
  if (state.isEndless) {
    baseDmg *= 1.25;
    armor += 8 + endlessDepth * 4;
  }

  const speedMult = getWaveSpeedMultiplier(state.wave, state.isEndless);

  // Special Stone-Carrier enemy carrying a glowing colored elemental stone!
  let carriedStone: ElementalStoneType | null = forceCarrierStone ?? null;
  if (!carriedStone && !isElite && Math.random() < STONE_CARRIER_SPAWN_CHANCE) {
    const unlockedEl = ELEMENTAL_STONES.filter((s) => state.stoneUnlocks[s].unlocked);
    const pool = unlockedEl.length > 0 ? unlockedEl : ELEMENTAL_STONES;
    carriedStone = pool[Math.floor(Math.random() * pool.length)];
  }

  const enemy: EnemyEntity = {
    id: `en-${state.nextId}`,
    family,
    archetype,
    isElite,
    isBoss: false,
    carriedStone,
    x: 24 + Math.random() * (LOGICAL_WIDTH - 48),
    y: BAND_RIFT_START + 26,
    vx: 0,
    speed: baseSpeed * speedMult,
    hp: Math.round(baseHp * scale),
    maxHp: Math.round(baseHp * scale),
    shield: archetype === 'skel-shield' ? Math.round(28 * scale) : 0,
    damage: Math.round(baseDmg * (1 + (scale - 1) * 0.36)),
    attackCooldown: 0.7,
    radius: isElite ? 11 : 9,
    animTime: Math.random() * 2,
    hitFlash: 0,
    critFlash: 0,
    slowRemaining: 0,
    slowFactor: 0,
    freezeRemaining: 0,
    stunRemaining: 0,
    hasteRemaining: 0,
    burnRemaining: 0,
    burnDps: 0,
    riftRemaining: 0,
    riftBonus: 0,
    armor,
    phaseOffset: Math.random() * Math.PI * 2,
    damagedByElements: [],
    soulMarkRemaining: 0,
    eliteSkillUsed: false,
    eliteSkillFlash: 0,
  };
  state.enemies.push(enemy);
  return enemy;
}

export function pickWaveBossId(family: EnemyFamily, wave: number): BossId {
  const pool = FAMILY_BOSSES[family];
  return pool[(wave + Math.floor(Math.random() * pool.length)) % pool.length];
}

/** Boss Hex Array stone cast: activates whenever the Boss's rotating pointer hits one of its elemental stones! */
function executeBossHexStoneSpell(
  state: GameState,
  boss: BossEntity,
  stone: ElementalStoneType,
): void {
  const scale = getWaveScale(state.wave, state.isEndless);
  switch (stone) {
    case 'fire':
      state.nextId += 1;
      state.projectiles.push({
        id: `bhex-${state.nextId}`,
        fromTower: 'center',
        kind: 'mortar',
        x: boss.x,
        y: boss.y + 14,
        targetX: 40 + Math.random() * (LOGICAL_WIDTH - 80),
        targetY: BAND_WALL_Y,
        speed: 125,
        damage: 14 * (1 + (scale - 1) * 0.35),
        aoeRadius: 18,
        color: '#f97316',
        isEnemyProjectile: true,
      });
      break;
    case 'ice': {
      const unlocked = TOWER_SIDES.map((s) => state.towers[s]).filter((t) => t.unlocked && t.hp > 0);
      if (unlocked.length > 0) {
        const victim = unlocked[Math.floor(Math.random() * unlocked.length)];
        victim.attackTimer = Math.max(victim.attackTimer, 1.15);
        spawnParticles(state, TOWER_POSITIONS[victim.side].x, TOWER_POSITIONS[victim.side].y - 8, '#38bdf8', 6, 26, true);
      }
      break;
    }
    case 'electric':
      applyDamageToWall(state, 12 * (1 + (scale - 1) * 0.32));
      state.arcs.push({
        points: [
          { x: boss.x, y: boss.y + 12 },
          { x: boss.x + (Math.random() - 0.5) * 34, y: (boss.y + BAND_WALL_Y) * 0.5 },
          { x: LOGICAL_WIDTH / 2 + (Math.random() - 0.5) * 70, y: BAND_WALL_Y },
        ],
        color: '#facc15',
        life: 0.22,
        maxLife: 0.22,
        width: 2.2,
      });
      break;
    case 'earth':
      boss.shield = Math.min(boss.maxHp * 0.35, boss.shield + Math.round(32 * scale));
      spawnParticles(state, boss.x, boss.y, '#84cc16', 8, 30, true);
      break;
    case 'time':
      for (const e of state.enemies) {
        if (e.hp > 0) e.hasteRemaining = Math.max(e.hasteRemaining, 2.2);
      }
      break;
    case 'soul': {
      const m = spawnEnemy(state, boss.family, false);
      m.x = Math.max(24, Math.min(LOGICAL_WIDTH - 24, boss.x + (Math.random() - 0.5) * 40));
      m.y = boss.y + 18;
      m.hp = Math.max(18, Math.round(m.hp * 0.6));
      m.maxHp = m.hp;
      break;
    }
    case 'void':
      state.nextId += 1;
      state.projectiles.push({
        id: `bhex-${state.nextId}`,
        fromTower: 'center',
        kind: 'acid',
        x: boss.x,
        y: boss.y + 14,
        targetX: 50 + Math.random() * (LOGICAL_WIDTH - 100),
        targetY: BAND_WALL_Y,
        speed: 135,
        damage: 9 * (1 + (scale - 1) * 0.3),
        aoeRadius: 16,
        color: '#ef4444',
        isEnemyProjectile: true,
      });
      break;
  }
}

export function spawnWaveBoss(
  state: GameState,
  family: EnemyFamily,
  forcedBossId?: BossId | null,
): BossEntity {
  state.nextId += 1;
  const bossId = forcedBossId ?? state.upcomingBossId ?? pickWaveBossId(family, state.wave);
  const def = BOSS_DEFS[bossId];
  const scale = getWaveScale(state.wave, state.isEndless);

  const boss: BossEntity = {
    id: `boss-${state.nextId}`,
    bossId,
    name: def.name,
    family: def.family,
    isBoss: true,
    bossHex: {
      stones: [...def.hexStones],
      activeSlot: 0,
      rotationTimer: BOSS_HEX_ROTATE_INTERVAL_SEC * (state.isEndless ? 0.85 : 1),
      rotationInterval: BOSS_HEX_ROTATE_INTERVAL_SEC * (state.isEndless ? 0.85 : 1),
      ultraCharges: 0,
      absorbAnim: null,
    },
    x: LOGICAL_WIDTH / 2 + (state.bosses.length > 0 ? ((state.bosses.length % 2 === 0 ? -1 : 1) * 48) : 0),
    y: BAND_RIFT_START + 8,
    targetY: BAND_BATTLE_START + 30,
    hp: Math.round(def.baseHp * scale),
    maxHp: Math.round(def.baseHp * scale),
    shield: 0,
    armor: def.armor + (state.isEndless ? 10 : 0),
    animTime: 0,
    hitFlash: 0,
    critFlash: 0,
    entranceRemaining: BOSS_ENTRANCE_SEC,
    abilityTimer: def.cooldown * (state.isEndless ? 0.62 : 0.75),
    abilityCooldown: def.cooldown * (state.isEndless ? 0.82 : 1),
    telegraphRemaining: 0,
    telegraphLabel: def.abilityLabel,
    freezeRemaining: 0,
    slowRemaining: 0,
    slowFactor: 0,
    burnRemaining: 0,
    burnDps: 0,
    riftRemaining: 0,
    riftBonus: 0,
    weaknessLabel: FAMILY_WEAKNESS_LABEL[def.family],
    isWaveBoss: true,
    damagedByElements: [],
    soulMarkRemaining: 0,
  };

  state.bosses.push(boss);
  state.events.bossEntered = bossId;
  state.events.sfx.push('boss-roar');
  triggerShake(state, 7, 0.55, 'both');
  spawnFloatingText(state, LOGICAL_WIDTH / 2, BAND_BATTLE_START + 18, `BOSS: ${def.name.toUpperCase()}`, '#facc15', 1.3);
  return boss;
}

function executeBossAbility(state: GameState, boss: BossEntity): void {
  const scale = getWaveScale(state.wave, state.isEndless);
  switch (boss.bossId) {
    case 'king-gelatin':
      for (let i = 0; i < 3; i += 1) {
        const mini = spawnEnemy(state, 'slime', false);
        mini.archetype = 'slime-mini';
        mini.x = Math.max(20, Math.min(LOGICAL_WIDTH - 20, boss.x + (i - 1) * 24));
        mini.y = boss.y + 20;
        mini.hp = Math.round(mini.hp * 0.65);
        mini.maxHp = mini.hp;
      }
      break;
    case 'acid-matriarch':
      state.nextId += 1;
      state.projectiles.push({
        id: `bpr-${state.nextId}`,
        fromTower: 'center',
        kind: 'acid',
        x: boss.x,
        y: boss.y + 18,
        targetX: 45 + Math.random() * (LOGICAL_WIDTH - 90),
        targetY: BAND_WALL_Y,
        speed: 120,
        damage: 14 * scale,
        aoeRadius: 20,
        color: '#84cc16',
        isEnemyProjectile: true,
      });
      break;
    case 'bone-general':
      for (const e of state.enemies) {
        if (e.hp > 0) e.shield = Math.max(e.shield, 35 * scale);
      }
      spawnParticles(state, boss.x, boss.y + 12, '#38bdf8', 14, 52, true);
      break;
    case 'lich-overseer':
      for (let i = 0; i < 2; i += 1) {
        const rev = spawnEnemy(state, 'skeleton', false);
        rev.hp = Math.round(rev.maxHp * 0.5);
        rev.y = BAND_BATTLE_START + 52 + i * 16;
      }
      break;
    case 'goblin-alchemist':
      for (const e of state.enemies) {
        if (e.hp > 0) e.hasteRemaining = Math.max(e.hasteRemaining, 4.5);
      }
      spawnFloatingText(state, boss.x, boss.y + 24, 'HASTE!', '#38bdf8', 1.1);
      break;
    case 'scrap-bombardier':
      state.nextId += 1;
      state.projectiles.push({
        id: `bpr-${state.nextId}`,
        fromTower: 'center',
        kind: 'mortar',
        x: boss.x,
        y: boss.y + 16,
        targetX: LOGICAL_WIDTH / 2 + (Math.random() - 0.5) * 90,
        targetY: BAND_WALL_Y,
        speed: 115,
        damage: 34 * (1 + (scale - 1) * 0.5),
        aoeRadius: 24,
        color: '#f59e0b',
        isEnemyProjectile: true,
      });
      break;
    case 'elder-drake':
      applyDamageToWall(state, 36 * (1 + (scale - 1) * 0.45));
      spawnParticles(state, LOGICAL_WIDTH / 2, BAND_WALL_Y - 6, '#f97316', 18, 60, true);
      triggerShake(state, 4, 0.25, 'y');
      break;
    case 'storm-wyrm': {
      const unlocked = TOWER_SIDES.map((s) => state.towers[s]).filter((t) => t.unlocked && t.hp > 0);
      if (unlocked.length > 0) {
        const victim = unlocked[Math.floor(Math.random() * unlocked.length)];
        if (victim.freeActionRemaining <= 0) {
          // Time Stone stun buffer absorbs boss stun first
          const extra = Math.max(0, 3.0 - victim.stunRemaining);
          const absorbed = Math.min(victim.stunBuffer ?? 0, extra);
          victim.stunBuffer = Math.max(0, (victim.stunBuffer ?? 0) - absorbed);
          victim.stunRemaining += extra - absorbed;
        }
        applyDamageToTower(state, victim, 18);
        const tp = TOWER_POSITIONS[victim.side];
        state.arcs.push({
          points: [
            { x: boss.x, y: boss.y + 10 },
            { x: tp.x, y: tp.y - 10 },
          ],
          color: '#fde047',
          life: 0.35,
          maxLife: 0.35,
          width: 3.5,
        });
      }
      break;
    }
  }
}

/**
 * Conditional Elite special abilities triggered once per Elite:
 * - Slime Elite (≤10% HP): Volatile Acid Split + 2 hasted mini-slimes
 * - Skeleton Elite (≤10% HP): Undying Bone Aegis + 3.5s berserk haste
 * - Goblin Elite (reaches Wall): Explosive Sapper Charge + smoke-blink back up-lane
 * - Dragon Elite (≤10% HP or reaches Wall): Inferno Scales (fire wave + armor/shield)
 */
export function triggerEliteConditionalSkill(
  state: GameState,
  e: EnemyEntity,
  trigger: 'low-hp' | 'wall',
): boolean {
  if (!e.isElite || e.eliteSkillUsed) return false;

  if (e.family === 'slime' && trigger === 'low-hp') {
    e.eliteSkillUsed = true;
    e.eliteSkillFlash = 0.85;
    e.shield += Math.round(e.maxHp * 0.18);
    state.scars.push({
      id: `sc-${state.nextId++}`,
      kind: 'corrosive',
      x: e.x,
      y: Math.min(BAND_WALL_Y, e.y + 10),
      radius: 18,
      remaining: 3.5,
      duration: 3.5,
      dps: Math.max(4, e.damage * 0.35),
      isEnemy: true,
    });
    for (const ox of [-14, 14]) {
      const mini = spawnEnemy(state, 'slime', false);
      mini.archetype = 'slime-mini';
      mini.x = Math.max(16, Math.min(LOGICAL_WIDTH - 16, e.x + ox));
      mini.y = e.y;
      mini.hp = Math.max(16, Math.round(e.maxHp * 0.25));
      mini.maxHp = mini.hp;
      mini.hasteRemaining = 3.0;
    }
    spawnParticles(state, e.x, e.y, '#84cc16', 14, 52, true);
    spawnFloatingText(state, e.x, e.y - 18, '☣ SPLIT!', '#bef264', 1.15);
    triggerShake(state, 3, 0.18, 'both');
    return true;
  }

  if (e.family === 'skeleton' && trigger === 'low-hp') {
    e.eliteSkillUsed = true;
    e.eliteSkillFlash = 0.85;
    e.shield += Math.round(e.maxHp * 0.45);
    e.hasteRemaining = Math.max(e.hasteRemaining, 3.5);
    spawnParticles(state, e.x, e.y, '#e2e8f0', 14, 48, true);
    spawnFloatingText(state, e.x, e.y - 18, '💀 BERSERK!', '#fde047', 1.15);
    return true;
  }

  if (e.family === 'goblin' && trigger === 'wall') {
    e.eliteSkillUsed = true;
    e.eliteSkillFlash = 0.85;
    applyDamageToWall(state, e.damage * 2.2, e);
    spawnParticles(state, e.x, BAND_WALL_Y - 4, '#f59e0b', 18, 62, true);
    triggerShake(state, 5, 0.22, 'both');
    e.y = Math.max(BAND_BATTLE_START + 22, e.y - 42);
    e.hasteRemaining = Math.max(e.hasteRemaining, 2.5);
    spawnFloatingText(state, e.x, e.y - 16, '💣 SAPPER!', '#fbbf24', 1.2);
    return true;
  }

  if (e.family === 'dragon' && (trigger === 'low-hp' || trigger === 'wall')) {
    e.eliteSkillUsed = true;
    e.eliteSkillFlash = 0.85;
    applyDamageToWall(state, e.damage * 1.6, e);
    e.armor += 25;
    e.shield += Math.round(e.maxHp * 0.25);
    spawnParticles(state, e.x, e.y, '#f97316', 18, 60, true);
    triggerShake(state, 4, 0.2, 'y');
    spawnFloatingText(state, e.x, e.y - 18, '🔥 RAGE!', '#fdba74', 1.2);
    return true;
  }

  return false;
}

export function stepEnemiesAndBosses(state: GameState, dt: number): void {
  const timeStopped = state.enemyTimeStopRemaining > 0;
  if (timeStopped) {
    state.enemyTimeStopRemaining = Math.max(0, state.enemyTimeStopRemaining - dt);
  }
  if (state.soulConversionAuraRemaining > 0) {
    state.soulConversionAuraRemaining = Math.max(0, state.soulConversionAuraRemaining - dt);
  }
  if (state.wall.hitFlash > 0) state.wall.hitFlash = Math.max(0, state.wall.hitFlash - dt);
  if (state.wall.knockbackCooldown > 0) {
    state.wall.knockbackCooldown = Math.max(0, state.wall.knockbackCooldown - dt);
  }
  if (state.relics.includes('thorn-bastion') && state.wall.hp > 0 && state.wall.hp < state.wall.maxHp) {
    state.wall.hp = Math.min(state.wall.maxHp, state.wall.hp + 6 * dt);
  }
  if (state.wall.shieldRemaining > 0) {
    state.wall.shieldRemaining -= dt;
    if (state.wall.shieldRemaining <= 0) {
      state.wall.shield = 0;
      state.wall.reflectRatio = 0;
    }
  }

  // Step Enemies
  for (let i = state.enemies.length - 1; i >= 0; i -= 1) {
    const e = state.enemies[i];
    if (e.hp <= 0) {
      state.enemies.splice(i, 1);
      continue;
    }
    e.animTime += dt;
    if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
    if (e.critFlash > 0) e.critFlash = Math.max(0, e.critFlash - dt);
    if (e.eliteSkillFlash && e.eliteSkillFlash > 0) {
      e.eliteSkillFlash = Math.max(0, e.eliteSkillFlash - dt);
    }
    if (e.slowRemaining > 0) e.slowRemaining = Math.max(0, e.slowRemaining - dt);
    if (e.freezeRemaining > 0) e.freezeRemaining = Math.max(0, e.freezeRemaining - dt);
    if (e.stunRemaining > 0) e.stunRemaining = Math.max(0, e.stunRemaining - dt);
    if (e.hasteRemaining > 0) e.hasteRemaining = Math.max(0, e.hasteRemaining - dt);
    if (e.riftRemaining > 0) e.riftRemaining = Math.max(0, e.riftRemaining - dt);
    if (e.soulMarkRemaining > 0) e.soulMarkRemaining = Math.max(0, e.soulMarkRemaining - dt);

    if (e.burnRemaining > 0) {
      e.burnRemaining -= dt;
      if (Math.random() < dt * 2.5) {
        applyDamageToTarget(state, e, e.burnDps * 0.4, 'fire', false);
        if (e.hp <= 0) {
          state.enemies.splice(i, 1);
          continue;
        }
      }
    }

    if (timeStopped || e.freezeRemaining > 0 || e.stunRemaining > 0) continue;

    let moveSpeed = e.speed;
    if (e.slowRemaining > 0) moveSpeed *= 1 - Math.min(0.75, e.slowFactor);
    if (e.hasteRemaining > 0) moveSpeed *= 1.8;

    // Earth Wall Knockback Ward: ONE blast consumes ALL stacks + starts 3s cooldown (still stackable!)
    if (
      state.wall.knockbackCharges > 0 &&
      state.wall.knockbackCooldown <= 0 &&
      e.y >= WALL_KNOCKBACK_ZONE_Y
    ) {
      const stacks = state.wall.knockbackCharges;
      const pwr = Math.max(1, state.wall.knockbackPower);
      state.wall.knockbackCharges = 0;
      state.wall.knockbackPower = 1;
      state.wall.knockbackCooldown = WALL_KNOCKBACK_COOLDOWN_SEC;
      const rawPush = 36 + pwr * 6 + Math.min(10, stacks - 1) * 10;
      for (const other of state.enemies) {
        if (other.hp > 0 && other.y >= BAND_BATTLE_START + 20) {
          const kbMult = getWaveKnockbackMultiplier(state.wave, state.isEndless, other.isElite);
          other.y = Math.max(BAND_BATTLE_START + 8, other.y - rawPush * kbMult);
          applyDamageToTarget(state, other, 30 + pwr * 18, 'earth', false);
        }
      }
      state.scars.push({
        id: `sc-${state.nextId++}`,
        kind: 'crack',
        x: LOGICAL_WIDTH / 2,
        y: BAND_WALL_Y - 14,
        radius: 76,
        remaining: 3.5,
        duration: 3.5,
      });
      triggerShake(state, Math.min(7, 4 + stacks * 0.35), 0.24, 'y');
      spawnFloatingText(
        state,
        LOGICAL_WIDTH / 2,
        BAND_WALL_Y - 22,
        stacks > 1 ? `KNOCKBACK ×${stacks}!` : 'KNOCKBACK!',
        '#d9f99d',
        1.25,
      );
      state.events.sfx.push('earth');
      continue;
    }

    const wallTargetY = state.wall.hp > 0 ? BAND_WALL_Y - 8 : TOWER_POSITIONS.center.y - 12;
    if (e.y < wallTargetY) {
      e.y += moveSpeed * dt;
      // Goblin zig-zag movement
      if (e.family === 'goblin') {
        e.x += Math.sin(e.animTime * 4.5 + e.phaseOffset) * 20 * dt;
        e.x = Math.max(16, Math.min(LOGICAL_WIDTH - 16, e.x));
      }
    } else {
      // Conditional Wall-Trigger Elite ability (Goblin Sapper / Dragon Inferno Scales)
      if (e.isElite && !e.eliteSkillUsed && (e.family === 'goblin' || e.family === 'dragon')) {
        triggerEliteConditionalSkill(state, e, 'wall');
        if (e.y < wallTargetY) continue;
      }
      // Attack shared Wall or nearest alive Tower!
      e.attackCooldown -= dt;
      if (e.attackCooldown <= 0) {
        e.attackCooldown = 1.1;
        if (state.wall.hp > 0) {
          applyDamageToWall(state, e.damage, e);
          if (state.relics.includes('thorn-bastion')) {
            applyDamageToTarget(state, e, e.damage * 1.2, 'earth', false);
          }
        } else {
          const alive = TOWER_SIDES.map((s) => state.towers[s])
            .filter((t) => t.unlocked && t.hp > 0)
            .sort(
              (a, b) =>
                Math.abs(TOWER_POSITIONS[a.side].x - e.x) -
                Math.abs(TOWER_POSITIONS[b.side].x - e.x),
            );
          if (alive[0]) applyDamageToTower(state, alive[0], e.damage);
        }
      }
    }
  }

  // Step Bosses
  for (let i = state.bosses.length - 1; i >= 0; i -= 1) {
    const b = state.bosses[i];
    if (b.hp <= 0) {
      state.bosses.splice(i, 1);
      continue;
    }
    b.animTime += dt;
    if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt);
    if (b.critFlash > 0) b.critFlash = Math.max(0, b.critFlash - dt);
    if (b.slowRemaining > 0) b.slowRemaining = Math.max(0, b.slowRemaining - dt);
    if (b.freezeRemaining > 0) b.freezeRemaining = Math.max(0, b.freezeRemaining - dt);
    if (b.riftRemaining > 0) b.riftRemaining = Math.max(0, b.riftRemaining - dt);
    if (b.soulMarkRemaining > 0) b.soulMarkRemaining = Math.max(0, b.soulMarkRemaining - dt);

    if (b.burnRemaining > 0) {
      b.burnRemaining -= dt;
      if (Math.random() < dt * 2.5) {
        applyDamageToTarget(state, b, b.burnDps * 0.4, 'fire', false);
        if (b.hp <= 0) {
          state.bosses.splice(i, 1);
          continue;
        }
      }
    }

    if (b.entranceRemaining > 0) {
      b.entranceRemaining = Math.max(0, b.entranceRemaining - dt);
      b.y += (b.targetY - b.y) * Math.min(1, dt * 3);
      continue;
    }

    if (timeStopped || b.freezeRemaining > 0) continue;

    // Gentle backline hover
    b.x += Math.sin(b.animTime * 0.7) * 6 * dt;
    b.x = Math.max(46, Math.min(LOGICAL_WIDTH - 46, b.x));

    if (b.bossHex.absorbAnim) {
      b.bossHex.absorbAnim.progress += dt / 0.42;
      if (b.bossHex.absorbAnim.progress >= 1) b.bossHex.absorbAnim = null;
    }

    if (b.telegraphRemaining > 0) {
      b.telegraphRemaining -= dt;
      if (b.telegraphRemaining <= 0) {
        executeBossAbility(state, b);
        b.abilityTimer = b.abilityCooldown;
      }
    } else {
      // Rotate the Boss's own 6-Hex Magic Array! 3 stone activations charge Boss Ultra!
      const speedFactor = b.slowRemaining > 0 ? 0.6 : 1;
      b.bossHex.rotationTimer -= dt * speedFactor;
      if (b.bossHex.rotationTimer <= 0) {
        b.bossHex.rotationTimer = b.bossHex.rotationInterval;
        const slotIdx = b.bossHex.activeSlot;
        const stone = b.bossHex.stones[slotIdx];
        b.bossHex.activeSlot = (b.bossHex.activeSlot + 1) % 6;

        if (stone) {
          b.bossHex.absorbAnim = {
            fromSlot: slotIdx,
            stone,
            color: STONE_META[stone].color,
            progress: 0,
          };
          executeBossHexStoneSpell(state, b, stone);
          b.bossHex.ultraCharges += 1;
          if (b.bossHex.ultraCharges >= BOSS_HEX_ULTRA_CHARGES) {
            b.bossHex.ultraCharges = 0;
            b.telegraphRemaining = BOSS_TELEGRAPH_SEC;
          }
        }
      }
    }
  }
}
