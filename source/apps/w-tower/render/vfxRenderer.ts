import type { GameState } from '../engine/types';

export function spawnParticles(
  state: GameState,
  x: number,
  y: number,
  color: string,
  count: number,
  speed = 42,
  additive = false,
): void {
  for (let i = 0; i < count; i += 1) {
    if (state.particles.length > 180) break;
    const angle = (Math.PI * 2 * i) / count + ((state.nextId + i * 17) % 10) * 0.08;
    const mag = speed * (0.45 + (((state.nextId * 7 + i * 31) % 100) / 100) * 0.75);
    const maxLife = 0.25 + (((i * 13) % 10) / 10) * 0.35;
    state.particles.push({
      x,
      y,
      vx: Math.cos(angle) * mag,
      vy: Math.sin(angle) * mag - 18,
      size: i % 3 === 0 ? 3 : 2,
      color,
      life: maxLife,
      maxLife,
      gravity: 95,
      additive,
    });
  }
}

export function spawnFloatingText(
  state: GameState,
  x: number,
  y: number,
  text: string,
  color: string,
  scale = 1,
): void {
  state.nextId += 1;
  if (state.floatingTexts.length > 48) {
    state.floatingTexts.shift();
  }
  state.floatingTexts.push({
    id: `ft-${state.nextId}`,
    x: x + ((state.nextId % 5) - 2) * 3,
    y,
    vy: -24,
    text,
    color,
    scale,
    life: 0.75,
    maxLife: 0.75,
  });
}

export function triggerShake(
  state: GameState,
  mag: number,
  duration = 0.16,
  axis: 'both' | 'y' = 'both',
): void {
  if (mag >= state.shakeMag || state.shakeTime <= 0) {
    state.shakeMag = mag;
    state.shakeTime = duration;
    state.shakeAxis = axis;
  }
}

export function triggerHitstop(state: GameState, frames = 2): void {
  state.hitstop = Math.max(state.hitstop, frames / 60);
}

export function stepVfx(state: GameState, dt: number): void {
  if (state.shakeTime > 0) {
    state.shakeTime = Math.max(0, state.shakeTime - dt);
  }
  for (let i = state.particles.length - 1; i >= 0; i -= 1) {
    const p = state.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      state.particles.splice(i, 1);
      continue;
    }
    p.vy += p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    // Soft floor bounce inside courtyard
    if (p.y > 264 && p.vy > 0) {
      p.y = 264;
      p.vy *= -0.35;
      p.vx *= 0.7;
    }
  }
  for (let i = state.arcs.length - 1; i >= 0; i -= 1) {
    state.arcs[i].life -= dt;
    if (state.arcs[i].life <= 0) state.arcs.splice(i, 1);
  }
  for (let i = state.floatingTexts.length - 1; i >= 0; i -= 1) {
    const ft = state.floatingTexts[i];
    ft.life -= dt;
    if (ft.life <= 0) {
      state.floatingTexts.splice(i, 1);
      continue;
    }
    ft.y += ft.vy * dt;
    ft.vy *= 0.92;
  }
}

export function renderFloorScars(ctx: CanvasRenderingContext2D, state: GameState): void {
  for (const scar of state.scars) {
    const alpha = Math.min(1, scar.remaining / Math.min(1, scar.duration));
    ctx.save();
    ctx.globalAlpha = 0.45 * alpha;
    if (scar.kind === 'scorch') {
      ctx.fillStyle = '#1c1008';
      ctx.beginPath();
      ctx.ellipse(scar.x, scar.y, scar.radius, scar.radius * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (scar.kind === 'molten') {
      ctx.fillStyle = '#ea580c';
      ctx.beginPath();
      ctx.ellipse(scar.x, scar.y, scar.radius, scar.radius * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.globalAlpha = 0.32 * alpha;
      ctx.beginPath();
      ctx.ellipse(scar.x, scar.y, scar.radius * 0.55, scar.radius * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (scar.kind === 'frost') {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.ellipse(scar.x, scar.y, scar.radius, scar.radius * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (scar.kind === 'corrosive') {
      ctx.fillStyle = '#84cc16';
      ctx.beginPath();
      ctx.ellipse(scar.x, scar.y, scar.radius, scar.radius * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (scar.kind === 'void') {
      ctx.fillStyle = '#7f1d1d';
      ctx.beginPath();
      ctx.ellipse(scar.x, scar.y, scar.radius, scar.radius * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // crack
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(scar.x - scar.radius * 0.7, scar.y - 2);
      ctx.lineTo(scar.x, scar.y + 3);
      ctx.lineTo(scar.x + scar.radius * 0.8, scar.y - 3);
      ctx.stroke();
    }
    ctx.restore();
  }
}

export function renderVfxOverlays(ctx: CanvasRenderingContext2D, state: GameState): void {
  // Lightning arcs (additive)
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const arc of state.arcs) {
    const a = Math.max(0, arc.life / arc.maxLife);
    ctx.strokeStyle = arc.color;
    ctx.globalAlpha = a;
    ctx.lineWidth = arc.width;
    ctx.beginPath();
    arc.points.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.stroke();
    // Bright white core
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1, arc.width * 0.45);
    ctx.stroke();
  }
  ctx.restore();

  // Debris & Spell Particles
  for (const p of state.particles) {
    const a = Math.max(0, p.life / p.maxLife);
    ctx.save();
    ctx.globalAlpha = a;
    if (p.additive) ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = p.color;
    ctx.fillRect(Math.round(p.x - p.size * 0.5), Math.round(p.y - p.size * 0.5), p.size, p.size);
    ctx.restore();
  }

  // Arcing pixel damage numbers
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const ft of state.floatingTexts) {
    const a = Math.max(0, ft.life / ft.maxLife);
    const size = Math.round(7 * ft.scale);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `bold ${size}px monospace`;
    ctx.fillStyle = '#09090b';
    ctx.fillText(ft.text, Math.round(ft.x) + 1, Math.round(ft.y) + 1);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, Math.round(ft.x), Math.round(ft.y));
    ctx.restore();
  }
}
