import {
  BAND_BATTLE_END,
  BAND_BATTLE_START,
  BAND_DEFENSE_END,
  BAND_RIFT_START,
  BAND_WALL_HEIGHT,
  BAND_WALL_Y,
  BOSS_HEX_ULTRA_CHARGES,
  CANVAS_SCALE,
  LOGICAL_WIDTH,
  STONE_META,
  STUN_RING_REVOLUTION_SEC,
  TOWER_POSITIONS,
  TOWER_SIDES,
} from '../engine/constants';
import type { GameState } from '../engine/types';
import { drawSprite, type WTowerAssets } from './assetLoader';
import { renderFloorScars, renderVfxOverlays } from './vfxRenderer';

/**
 * Renders the top playable region (0..316 logical Y) of W Tower onto the 270×316 pixel canvas.
 * The Stone Queue (316..352) and Hex Array Control Dock (352..480) are crisp HTML/SVG layers
 * directly below inside the exact 9:16 portrait cabinet for razor-sharp touch interaction.
 */
export function renderBattlefield(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  assets: WTowerAssets | null,
  enableShake: boolean,
): void {
  const height = BAND_DEFENSE_END;
  ctx.imageSmoothingEnabled = false;
  ctx.save();
  ctx.scale(CANVAS_SCALE, CANVAS_SCALE);

  // Directional screen shake
  if (enableShake && state.shakeTime > 0) {
    const sx =
      state.shakeAxis === 'y'
        ? 0
        : Math.round((Math.random() - 0.5) * 2 * state.shakeMag);
    const sy = Math.round((Math.random() - 0.5) * 2 * state.shakeMag);
    ctx.translate(sx, sy);
  }

  // 1. Dark Forest / Dimensional Rift Sky Band (0..76)
  const skyGrad = ctx.createLinearGradient(0, 0, 0, BAND_BATTLE_START);
  skyGrad.addColorStop(0, '#0c0a1d');
  skyGrad.addColorStop(0.55, '#1e1638');
  skyGrad.addColorStop(1, '#271e3f');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, LOGICAL_WIDTH, BAND_BATTLE_START);

  // Subtle checkerboard dithering along rift horizon
  ctx.fillStyle = '#312354';
  for (let x = 0; x < LOGICAL_WIDTH; x += 4) {
    ctx.fillRect(x, BAND_BATTLE_START - 4, 2, 2);
    ctx.fillRect(x + 2, BAND_BATTLE_START - 2, 2, 2);
  }

  // Distant dark forest silhouette
  ctx.fillStyle = '#110d24';
  for (let x = -4; x < LOGICAL_WIDTH + 8; x += 14) {
    const th = 14 + ((x * 19) % 12);
    ctx.fillRect(x, BAND_BATTLE_START - th, 10, th);
    ctx.fillRect(x + 2, BAND_BATTLE_START - th - 5, 6, 5);
  }

  // Dimensional Rift portal glow at center top
  const pulse = 0.85 + Math.sin(state.time * 4) * 0.15;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = `rgba(124, 58, 237, ${0.32 * pulse})`;
  ctx.beginPath();
  ctx.ellipse(LOGICAL_WIDTH / 2, BAND_RIFT_START + 20, 46 * pulse, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  drawSprite(ctx, assets, 'rift-core', LOGICAL_WIDTH / 2 - 12, BAND_RIFT_START + 8, 24, 24);

  // 2. Courtyard Flagstone Battlefield (76..316)
  for (let y = BAND_BATTLE_START; y < height; y += 16) {
    for (let x = 0; x < LOGICAL_WIDTH; x += 16) {
      const tile = ((x / 16 + y / 16) * 7) % 5 === 0 ? 'flagstone-b' : 'flagstone-a';
      if (!drawSprite(ctx, assets, tile, x, y, 16, 16)) {
        ctx.fillStyle = (x + y) % 32 === 0 ? '#272b3d' : '#2d3247';
        ctx.fillRect(x, y, 16, 16);
      }
    }
  }

  // Subtle multi-lane targeting grid markings
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1;
  for (const lx of [90, 180]) {
    ctx.beginPath();
    ctx.moveTo(lx + 0.5, BAND_BATTLE_START);
    ctx.lineTo(lx + 0.5, BAND_WALL_Y);
    ctx.stroke();
  }
  for (let gy = BAND_BATTLE_START + 32; gy < BAND_WALL_Y; gy += 32) {
    ctx.beginPath();
    ctx.moveTo(0, gy + 0.5);
    ctx.lineTo(LOGICAL_WIDTH, gy + 0.5);
    ctx.stroke();
  }

  // Persistent battlefield floor scars (scorch, molten, frost, corrosive, void, crack)
  renderFloorScars(ctx, state);

  // 3. Global Time Stop tint
  if (state.enemyTimeStopRemaining > 0) {
    ctx.fillStyle = 'rgba(45, 212, 191, 0.14)';
    ctx.fillRect(0, BAND_RIFT_START, LOGICAL_WIDTH, BAND_WALL_Y - BAND_RIFT_START);
  }

  // 4. Allied Summons
  for (const sum of state.summons) {
    // Ground contact shadow
    ctx.fillStyle = 'rgba(9, 9, 11, 0.45)';
    ctx.beginPath();
    ctx.ellipse(sum.x, sum.y + 6, 6, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();

    const spriteName =
      sum.kind === 'knight'
        ? 'summon-knight'
        : sum.kind === 'wraith'
          ? 'summon-wraith'
          : 'summon-skeleton';
    if (!drawSprite(ctx, assets, spriteName, sum.x - 8, sum.y - 8, 16, 16)) {
      ctx.fillStyle = sum.kind === 'wraith' ? '#a855f7' : '#e2e8f0';
      ctx.fillRect(sum.x - 4, sum.y - 6, 8, 10);
    }
    if (sum.lightningAura) {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.7)';
      ctx.beginPath();
      ctx.arc(sum.x, sum.y, 7, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // 5. Enemies (sorted by Y for clean overlap)
  const sortedEnemies = [...state.enemies].sort((a, b) => a.y - b.y);
  for (const e of sortedEnemies) {
    const frame = Math.floor(e.animTime * 4) % 2;
    // Contact shadow
    ctx.fillStyle = 'rgba(9, 9, 11, 0.5)';
    ctx.beginPath();
    ctx.ellipse(e.x, e.y + 8, e.isElite ? 9 : 7, 3, 0, 0, Math.PI * 2);
    ctx.fill();

    // Elite glow ring + expanding rage shock ring on conditional skill activation
    if (e.isElite) {
      ctx.save();
      ctx.strokeStyle = e.eliteSkillUsed ? 'rgba(248, 113, 113, 0.9)' : 'rgba(250, 204, 21, 0.8)';
      ctx.lineWidth = e.eliteSkillUsed ? 2 : 1.5;
      ctx.beginPath();
      ctx.ellipse(e.x, e.y + 7, 10, 4, 0, 0, Math.PI * 2);
      ctx.stroke();
      if (e.eliteSkillFlash && e.eliteSkillFlash > 0) {
        const p = 1 - e.eliteSkillFlash / 0.85;
        ctx.strokeStyle = `rgba(251, 146, 60, ${Math.max(0, 1 - p)})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(e.x, e.y, 10 + p * 22, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    const size = e.archetype === 'slime-mini' ? 16 : 24;
    const key = e.archetype === 'slime-mini' ? `slime-blob-${frame}` : `${e.archetype}-${frame}`;

    // Hit / crit flash overlay
    if (e.hitFlash > 0 || e.critFlash > 0) {
      ctx.save();
      ctx.fillStyle = e.critFlash > 0 ? '#ef4444' : '#ffffff';
      ctx.beginPath();
      ctx.ellipse(e.x, e.y, size * 0.42, size * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (!drawSprite(ctx, assets, key, e.x - size / 2, e.y - size / 2, size, size)) {
      ctx.fillStyle = e.family === 'slime' ? '#4ade80' : e.family === 'skeleton' ? '#e2e8f0' : e.family === 'goblin' ? '#65a30d' : '#dc2626';
      ctx.fillRect(e.x - 6, e.y - 6, 12, 12);
    }

    // Status overlays
    if (e.freezeRemaining > 0) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.fillRect(e.x - 7, e.y - 7, 14, 14);
    }
    if (e.burnRemaining > 0 && Math.floor(state.time * 10) % 2 === 0) {
      ctx.fillStyle = '#f97316';
      ctx.fillRect(e.x - 2, e.y - 10, 3, 3);
    }
    if (e.riftRemaining > 0) {
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(e.x, e.y, 8, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (e.shield > 0) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(e.x, e.y, 9, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (e.soulMarkRemaining > 0) {
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(e.x, e.y, 11 + Math.sin(state.time * 10) * 1.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Special Stone-Carrier floating colored stone orb above head!
    if (e.carriedStone) {
      const meta = STONE_META[e.carriedStone];
      const oy = e.y - 14 + Math.sin(state.time * 6 + e.phaseOffset) * 2;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = meta.color;
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.arc(e.x, oy, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = meta.color;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(e.x, oy, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Tiny HP bar when damaged + crisp pixel crown on Elites
    if (e.isElite) {
      const cy = e.y - 16 + Math.sin(state.time * 5 + e.phaseOffset) * 1;
      ctx.fillStyle = e.eliteSkillUsed ? '#ef4444' : '#facc15';
      ctx.fillRect(e.x - 4, cy + 2, 8, 2);
      ctx.fillRect(e.x - 4, cy, 2, 2);
      ctx.fillRect(e.x - 1, cy - 1, 2, 3);
      ctx.fillRect(e.x + 2, cy, 2, 2);
    }
    if (e.hp < e.maxHp) {
      const bw = 16;
      ctx.fillStyle = '#09090b';
      ctx.fillRect(e.x - bw / 2, e.y - 12, bw, 2.5);
      ctx.fillStyle = e.isElite ? '#facc15' : '#ef4444';
      ctx.fillRect(e.x - bw / 2, e.y - 12, bw * Math.max(0, e.hp / e.maxHp), 2.5);
    }
  }

  // 6. Backline Bosses (64×64 sprites with 1.5s Entrance & Telegraphed Casts)
  for (const boss of state.bosses) {
    const frame = Math.floor(boss.animTime * 2.5) % 2;

    // Ground shadow / dramatic entrance shadow
    ctx.fillStyle = 'rgba(9, 9, 11, 0.58)';
    ctx.beginPath();
    ctx.ellipse(boss.x, boss.y + 24, 28, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Telegraph warning circle before boss casts
    if (boss.telegraphRemaining > 0) {
      const tPulse = 0.5 + 0.5 * Math.sin(state.time * 16);
      ctx.save();
      ctx.strokeStyle = `rgba(239, 68, 68, ${0.5 + 0.5 * tPulse})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(boss.x, boss.y + 18, 34, 14, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(239, 68, 68, 0.2)';
      ctx.fill();
      ctx.restore();
    }

    if (boss.hitFlash > 0 || boss.critFlash > 0) {
      ctx.save();
      ctx.fillStyle = boss.critFlash > 0 ? '#ef4444' : '#ffffff';
      ctx.beginPath();
      ctx.ellipse(boss.x, boss.y, 24, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (!drawSprite(ctx, assets, `boss-${boss.bossId}-${frame}`, boss.x - 32, boss.y - 32, 64, 64)) {
      ctx.fillStyle = '#9333ea';
      ctx.fillRect(boss.x - 20, boss.y - 20, 40, 40);
    }

    if (boss.freezeRemaining > 0) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.beginPath();
      ctx.ellipse(boss.x, boss.y, 26, 24, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (boss.soulMarkRemaining > 0) {
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(boss.x, boss.y, 28 + Math.sin(state.time * 10) * 2, 24, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Boss HP bar + Boss 6-Hex Magic Stone Array + 3 Ultra Charge Pips!
    const bw = 72;
    const bx = Math.max(8, Math.min(LOGICAL_WIDTH - bw - 8, boss.x - bw / 2));
    const by = boss.y - 38;
    ctx.fillStyle = 'rgba(9, 9, 11, 0.85)';
    ctx.fillRect(bx - 1, by - 1, bw + 2, 5.5);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(bx, by, bw * Math.max(0, boss.hp / boss.maxHp), 3.5);
    if (boss.shield > 0) {
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(bx, by, bw * Math.min(1, boss.shield / boss.maxHp), 1.5);
    }

    // 3 Ultra Charge Pips right under Boss HP bar
    for (let u = 0; u < BOSS_HEX_ULTRA_CHARGES; u += 1) {
      const filled = boss.telegraphRemaining > 0 || u < boss.bossHex.ultraCharges;
      ctx.fillStyle = filled ? '#facc15' : 'rgba(15, 23, 42, 0.85)';
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.arc(boss.x + (u - 1) * 7, by + 7.5, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Orbiting Boss 6-Hex Magic Ring (hovering cleanly to the right/left of Boss)
    const hexCx = boss.x + 38 <= LOGICAL_WIDTH - 22 ? boss.x + 36 : boss.x - 36;
    const hexCy = boss.y + 2;
    const hexR = 12.5;
    ctx.save();
    ctx.fillStyle = 'rgba(15, 10, 28, 0.78)';
    ctx.strokeStyle = boss.telegraphRemaining > 0 ? '#ef4444' : 'rgba(244, 63, 94, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(hexCx, hexCy, hexR + 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Boss Center Core
    ctx.fillStyle = boss.telegraphRemaining > 0 ? '#ef4444' : '#be123c';
    ctx.beginPath();
    ctx.arc(hexCx, hexCy, 3.2, 0, Math.PI * 2);
    ctx.fill();

    for (let sIdx = 0; sIdx < 6; sIdx += 1) {
      const ang = -Math.PI / 2 + (sIdx * Math.PI * 2) / 6;
      const sx = hexCx + Math.cos(ang) * hexR;
      const sy = hexCy + Math.sin(ang) * hexR;
      const bStone = boss.bossHex.stones[sIdx];
      const isPtr = boss.bossHex.activeSlot === sIdx;

      if (isPtr) {
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(sx, sy, 4.6, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (bStone) {
        if (!drawSprite(ctx, assets, `stone-${bStone}`, sx - 4, sy - 4, 8, 8)) {
          ctx.fillStyle = STONE_META[bStone].color;
          ctx.beginPath();
          ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
        ctx.beginPath();
        ctx.arc(sx, sy, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Absorption beam from Boss Hex Ring into Boss!
    if (boss.bossHex.absorbAnim) {
      const anim = boss.bossHex.absorbAnim;
      const ang = -Math.PI / 2 + (anim.fromSlot * Math.PI * 2) / 6;
      const sx = hexCx + Math.cos(ang) * hexR;
      const sy = hexCy + Math.sin(ang) * hexR;
      ctx.strokeStyle = anim.color;
      ctx.lineWidth = 2.2 * (1 - anim.progress * 0.5);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(boss.x, boss.y);
      ctx.stroke();
    }
    ctx.restore();

    if (boss.telegraphRemaining > 0) {
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 6.5px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('⚡ ULTRA', boss.x, by - 4);
    }
  }

  // 7. Shared Full-Width Stone Wall (3 damage states)
  const wallRatio = state.wall.hp / Math.max(1, state.wall.maxHp);
  const wallKey =
    wallRatio > 0.6 ? 'wall-pristine' : wallRatio > 0.25 ? 'wall-cracked' : 'wall-crumbling';

  if (state.wall.hp > 0) {
    for (let x = 0; x < LOGICAL_WIDTH; x += 32) {
      if (!drawSprite(ctx, assets, wallKey, x, BAND_WALL_Y - 8, 32, 32)) {
        ctx.fillStyle = '#64748b';
        ctx.fillRect(x, BAND_WALL_Y, 32, BAND_WALL_HEIGHT);
      }
    }
    if (state.wall.hitFlash > 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.fillRect(0, BAND_WALL_Y, LOGICAL_WIDTH, BAND_WALL_HEIGHT);
    }
    if (state.wall.shield > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.lineWidth = 2;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
      ctx.fillRect(0, BAND_WALL_Y - 2, LOGICAL_WIDTH, BAND_WALL_HEIGHT + 4);
      ctx.strokeRect(1, BAND_WALL_Y - 2, LOGICAL_WIDTH - 2, BAND_WALL_HEIGHT + 4);
      ctx.restore();
    }
  } else {
    // Rubble when wall is breached
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, BAND_WALL_Y + 6, LOGICAL_WIDTH, 10);
    ctx.fillStyle = '#475569';
    for (let x = 4; x < LOGICAL_WIDTH; x += 18) {
      ctx.fillRect(x, BAND_WALL_Y + 4, 8, 6);
    }
  }

  // Wall HP bar (tucked cleanly along the bottom edge of the Stone Wall, clear of wizard hats)
  const whw = 180;
  const whx = (LOGICAL_WIDTH - whw) / 2;
  ctx.fillStyle = 'rgba(9, 9, 11, 0.85)';
  ctx.fillRect(whx - 1, BAND_WALL_Y + 6, whw + 2, 5);
  ctx.fillStyle = wallRatio > 0.6 ? '#22c55e' : wallRatio > 0.25 ? '#eab308' : '#ef4444';
  ctx.fillRect(whx, BAND_WALL_Y + 7, whw * Math.max(0, wallRatio), 3);
  if (state.wall.shield > 0) {
    const shRatio = Math.min(1, state.wall.shield / state.wall.maxHp);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(whx, BAND_WALL_Y + 7, whw * shRatio, 1.5);
  }
  // Earth Knockback Ward crest along the Stone Wall (shows stacks + 3s cooldown countdown)
  if (state.wall.knockbackCharges > 0 || state.wall.knockbackCooldown > 0) {
    const onCd = state.wall.knockbackCooldown > 0;
    const label =
      state.wall.knockbackCharges > 0
        ? `W×${state.wall.knockbackCharges}`
        : `${state.wall.knockbackCooldown.toFixed(1)}s`;
    ctx.save();
    ctx.fillStyle = onCd ? '#334155' : '#65a30d';
    ctx.fillRect(whx + whw + 4, BAND_WALL_Y + 5, 22, 7);
    ctx.strokeStyle = onCd ? '#f59e0b' : '#d9f99d';
    ctx.lineWidth = 1;
    ctx.strokeRect(whx + whw + 4, BAND_WALL_Y + 5, 22, 7);
    ctx.fillStyle = onCd ? '#fde68a' : '#ecfccb';
    ctx.font = 'bold 5px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, whx + whw + 15, BAND_WALL_Y + 8.6);
    ctx.restore();
  }

  // 8. Wizard Towers (up to 3 behind the Wall)
  const unlockedCount = TOWER_SIDES.filter((s) => state.towers[s].unlocked).length;
  for (const side of TOWER_SIDES) {
    const t = state.towers[side];
    const pos = TOWER_POSITIONS[side];
    if (!t.unlocked) {
      // Locked socket foundation with clear unlock milestone label!
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(pos.x - 12, pos.y - 10, 24, 20);
      ctx.fillStyle = 'rgba(253, 224, 71, 0.72)';
      ctx.font = 'bold 6px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(unlockedCount <= 1 ? 'W3' : 'END', pos.x, pos.y);
      continue;
    }

    if (t.hp <= 0) {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(pos.x - 12, pos.y - 6, 24, 16);
      continue;
    }

    // Time Rotation Haste aura
    if (t.rotationHasteRemaining > 0 || t.freeActionRemaining > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#2dd4bf';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y - 4, 18 + Math.sin(state.time * 12) * 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Capstone window aura
    if (t.capstoneWindow) {
      const cMeta = STONE_META[t.capstoneWindow.type];
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = cMeta.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y - 4, 16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Center-to-Tower arcane energy absorption conduit beam!
    if (t.hex.absorbAnims.length > 0) {
      const anim = t.hex.absorbAnims[0];
      const fp = anim.progress;
      const alpha = Math.sin(fp * Math.PI);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.max(0, alpha * 0.85);
      ctx.strokeStyle = anim.color;
      ctx.lineWidth = 3.5 + alpha * 4.5;
      ctx.beginPath();
      ctx.moveTo(pos.x, BAND_DEFENSE_END);
      ctx.lineTo(pos.x, pos.y - 16);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2 + alpha * 1.8;
      ctx.stroke();
      ctx.restore();
    }

    const tState =
      t.stunRemaining > 0 ? 'tower-stun' : t.castAnim > 0 ? 'tower-cast' : 'tower-idle';
    if (!drawSprite(ctx, assets, tState, pos.x - 16, pos.y - 20, 32, 32)) {
      ctx.fillStyle = '#6366f1';
      ctx.fillRect(pos.x - 10, pos.y - 14, 20, 24);
    }

    if (t.hitFlash > 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
      ctx.fillRect(pos.x - 12, pos.y - 16, 24, 26);
    }

    // Overhead radial stun countdown ring (1.5s per full rotation!)
    if (t.stunRemaining > 0) {
      const phase = (t.stunRemaining % STUN_RING_REVOLUTION_SEC) / STUN_RING_REVOLUTION_SEC;
      ctx.save();
      ctx.translate(pos.x, pos.y - 22);
      ctx.fillStyle = 'rgba(9, 9, 11, 0.8)';
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 5.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * phase);
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 5px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(Math.ceil(t.stunRemaining).toString(), 0, 0.5);
      ctx.restore();
    }

    // Queued next-attack spell orbs hovering in an arc above the Wizard Tower (max 5)
    if (t.queuedSpellAttacks.length > 0) {
      const qCount = t.queuedSpellAttacks.length;
      for (let qi = 0; qi < qCount; qi += 1) {
        const qa = t.queuedSpellAttacks[qi];
        const meta = STONE_META[qa.stoneType];
        const ox = pos.x + (qi - (qCount - 1) / 2) * 8;
        const oy = pos.y - 25 + Math.sin(state.time * 8 + qi) * 1.4;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = meta.color;
        ctx.globalAlpha = 0.4;
        ctx.beginPath();
        ctx.arc(ox, oy, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.fillStyle = meta.color;
        ctx.strokeStyle = meta.light;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(ox, oy, 3.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Tower HP bar
    const tbw = 26;
    ctx.fillStyle = 'rgba(9, 9, 11, 0.85)';
    ctx.fillRect(pos.x - tbw / 2, pos.y + 11, tbw, 4);
    const hpRatio = Math.max(0, t.hp / t.maxHp);
    ctx.fillStyle = hpRatio > 0.5 ? '#22c55e' : '#ef4444';
    ctx.fillRect(pos.x - tbw / 2, pos.y + 11, tbw * hpRatio, 4);

    // Compact buff icons + Independent Wizard Level badge directly under each tower!
    const buffBadges: { bg: string; fg: string; label: string }[] = [];
    if (t.upgrades.level > 1) {
      buffBadges.push({ bg: '#6366f1', fg: '#ffffff', label: `L${t.upgrades.level}` });
    }
    if (t.tempBuff) {
      const expiring = t.tempBuff.remaining <= 3.0;
      const blinkRed = expiring && Math.floor(state.time * 8) % 2 === 0;
      buffBadges.push({
        bg: blinkRed ? '#ef4444' : '#f59e0b',
        fg: blinkRed ? '#ffffff' : '#09090b',
        label: `×${t.tempBuff.stacks}`,
      });
    }
    if (t.rotationHasteRemaining > 0) {
      buffBadges.push({ bg: '#2dd4bf', fg: '#042f2e', label: `H${Math.ceil(t.rotationHasteRemaining)}` });
    }
    if (t.capstoneWindow) {
      buffBadges.push({ bg: STONE_META[t.capstoneWindow.type].color, fg: '#09090b', label: '7' });
    }
    if (t.shield > 0) {
      buffBadges.push({ bg: '#38bdf8', fg: '#082f49', label: 'S' });
    }
    if (buffBadges.length > 0) {
      const chipW = 14;
      const totalW = buffBadges.length * chipW + (buffBadges.length - 1) * 1;
      let bx = Math.round(pos.x - totalW / 2);
      const by = pos.y + 16;
      ctx.font = 'bold 5px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const b of buffBadges) {
        ctx.fillStyle = b.bg;
        ctx.fillRect(bx, by, chipW, 6);
        ctx.fillStyle = b.fg;
        ctx.fillText(b.label, bx + chipW / 2, by + 3.2);
        bx += chipW + 1;
      }
    }
  }

  // 9. Projectiles
  for (const proj of state.projectiles) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = proj.color;
    const r = proj.kind === 'fireball' || proj.kind === 'boulder' || proj.kind === 'mortar' ? 4 : 2.5;
    ctx.beginPath();
    ctx.arc(proj.x, proj.y, r + 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(proj.x, proj.y, Math.max(1, r * 0.55), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 9b. PvZ Sunlight-Style Ground Stone Drops (tap to collect or auto-collect after 2.2s)
  for (const d of state.groundDrops) {
    const meta = STONE_META[d.stone.type];
    const bob = Math.sin(state.time * 7 + d.age * 3) * 1.5;
    const pulseR = 9 + Math.sin(state.time * 9) * 2;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = meta.color;
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.arc(d.x, d.y + bob, pulseR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (!drawSprite(ctx, assets, `stone-${d.stone.type}`, d.x - 8, d.y - 8 + bob, 16, 16)) {
      ctx.fillStyle = meta.color;
      ctx.beginPath();
      ctx.arc(d.x, d.y + bob, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    if (d.stone.tier > 1) {
      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 6px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`T${d.stone.tier}`, d.x + 7, d.y + 8 + bob);
    }
  }

  // 9c. Parabolic Flying Stone Collection Arcs (Bezier curve + sparkle tail)
  for (const fs of state.flyingStones) {
    const t = Math.min(1, fs.progress);
    const inv = 1 - t;
    const x = inv * inv * fs.fromX + 2 * inv * t * fs.ctrlX + t * t * fs.toX;
    const y = inv * inv * fs.fromY + 2 * inv * t * fs.ctrlY + t * t * fs.toY;
    const meta = STONE_META[fs.stone.type];

    // Trailing sparkle dots
    for (let k = 1; k <= 3; k += 1) {
      const kt = Math.max(0, t - k * 0.06);
      const ki = 1 - kt;
      const tx = ki * ki * fs.fromX + 2 * ki * kt * fs.ctrlX + kt * kt * fs.toX;
      const ty = ki * ki * fs.fromY + 2 * ki * kt * fs.ctrlY + kt * kt * fs.toY;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.55 - k * 0.14;
      ctx.fillStyle = meta.light;
      ctx.beginPath();
      ctx.arc(tx, ty, 3 - k * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const sz = Math.round(14 + Math.sin(t * Math.PI) * 5);
    if (!drawSprite(ctx, assets, `stone-${fs.stone.type}`, x - sz / 2, y - sz / 2, sz, sz)) {
      ctx.fillStyle = meta.color;
      ctx.beginPath();
      ctx.arc(x, y, sz * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 10. VFX (lightning arcs, particles, floating numbers)
  renderVfxOverlays(ctx, state);

  // Clean subtle divider line below defense line
  ctx.fillStyle = '#1e1b2e';
  ctx.fillRect(0, BAND_BATTLE_END - 1, LOGICAL_WIDTH, 1);

  ctx.restore();
}
