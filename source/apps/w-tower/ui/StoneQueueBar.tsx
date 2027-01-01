import { useRef, useState } from 'react';
import { LONG_PRESS_MS, QUEUE_SWAP_STUN_SEC, RELIC_DEFS } from '../engine/constants';
import { getUnlockedTowerCount } from '../engine/hexArray';
import { getActiveAutoGenInterval } from '../engine/stoneQueue';
import { getEffectiveStoneTier } from '../engine/stones';
import type { GameState, StoneInstance, TowerSide } from '../engine/types';
import { StoneSprite } from './StoneSprite';

interface StoneQueueBarProps {
  state: GameState;
  onCollectAutoOrb: () => void;
  onCycleAutoFeed: () => void;
  onSmeltOverflow: () => void;
  onSwapQueueToTower: (queueIndex: number, side: TowerSide, slotIdx: number) => void;
  onInspectStone: (stone: StoneInstance) => void;
}

interface QueueDragState {
  queueIndex: number;
  stone: StoneInstance;
  hoverTower: TowerSide | null;
  hoverSlot: number | null;
  px: number;
  py: number;
}

function findHexTargetAt(x: number, y: number): { tower: TowerSide; slot: number } | null {
  if (typeof document === 'undefined' || !document.elementsFromPoint) return null;
  for (const el of document.elementsFromPoint(x, y)) {
    const attr = (el as HTMLElement).dataset?.hexSlot;
    if (attr) {
      const [tower, slotStr] = attr.split(':');
      return { tower: tower as TowerSide, slot: Number(slotStr) };
    }
  }
  return null;
}

export function StoneQueueBar({
  state,
  onCollectAutoOrb,
  onCycleAutoFeed,
  onSmeltOverflow,
  onSwapQueueToTower,
  onInspectStone,
}: StoneQueueBarProps) {
  const towerCount = getUnlockedTowerCount(state);
  const autoInterval = getActiveAutoGenInterval(state);
  const { pendingOrb, timer } = state.queue.autoGen;
  const firstOverflow = state.queue.overflow[0];
  const lpTimer = useRef<number | null>(null);
  const [qDrag, setQDrag] = useState<QueueDragState | null>(null);

  const clearLP = () => {
    if (lpTimer.current) {
      window.clearTimeout(lpTimer.current);
      lpTimer.current = null;
    }
  };

  const handleQueueDown = (queueIndex: number, stone: StoneInstance, e: React.PointerEvent) => {
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    let dragging = false;
    let lpFired = false;
    clearLP();

    lpTimer.current = window.setTimeout(() => {
      if (!dragging) {
        lpFired = true;
        onInspectStone(stone);
      }
    }, LONG_PRESS_MS);

    const onMove = (me: PointerEvent) => {
      if (lpFired) return;
      if (!dragging && Math.hypot(me.clientX - startX, me.clientY - startY) > 7) {
        dragging = true;
        clearLP();
      }
      if (dragging) {
        const hit = findHexTargetAt(me.clientX, me.clientY);
        setQDrag({
          queueIndex,
          stone,
          hoverTower: hit?.tower ?? null,
          hoverSlot: hit?.slot ?? null,
          px: me.clientX,
          py: me.clientY,
        });
      }
    };

    const onUp = (ue: PointerEvent) => {
      clearLP();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (lpFired) return;
      if (dragging) {
        const hit = findHexTargetAt(ue.clientX, ue.clientY);
        setQDrag(null);
        if (hit) {
          onSwapQueueToTower(queueIndex, hit.tower, hit.slot);
        }
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div className="flex h-8 w-full shrink-0 items-center justify-between gap-1 border-y border-amber-500/20 bg-slate-950/95 px-2 select-none">
      {/* Shared 6-Slot Draggable Stone Queue (drag ↔ any tower hex slot for +4.5s stun!) */}
      <div className="flex min-w-0 flex-1 items-center gap-1">
        <span className="shrink-0 font-mono text-[8px] font-bold tracking-wider text-amber-300/80 uppercase">
          Q
        </span>
        <div className="flex items-center gap-1">
          {Array.from({ length: 6 }, (_, i) => {
            const stone = state.queue.slots[i] ?? null;
            const eff = stone ? getEffectiveStoneTier(state, stone) : null;
            const isBeingDragged = qDrag?.queueIndex === i;
            return (
              <div
                key={i}
                data-queue-slot={i}
                onPointerDown={stone ? (e) => handleQueueDown(i, stone, e) : undefined}
                title={stone ? 'Drag to swap with any tower hex (+4.5s stun) · Hold for info' : 'Shared queue slot'}
                className={`relative flex h-6 w-6 touch-none items-center justify-center rounded border ${
                  stone
                    ? 'cursor-grab border-amber-400/50 bg-slate-800/90 active:cursor-grabbing'
                    : 'border-slate-800 bg-slate-900/60'
                }`}
                style={{ opacity: isBeingDragged ? 0.3 : 1 }}
              >
                {stone && (
                  <StoneSprite
                    type={stone.type}
                    tier={stone.tier}
                    isOverTier={eff?.isOverTier}
                    size={19}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Overflow 3s Decay Tray — 1-Tap Smelts into Instant Shared Wall Shield! */}
      {firstOverflow && (
        <button
          type="button"
          onClick={onSmeltOverflow}
          className="relative flex h-6 shrink-0 items-center gap-0.5 rounded border border-red-400 bg-red-950/90 px-1 transition active:scale-95"
          title="Tap to smelt overflow into Wall Shield!"
        >
          <StoneSprite type={firstOverflow.stone.type} size={14} />
          <span className="font-mono text-[8px] font-black text-amber-200">
            →🛡{firstOverflow.remaining.toFixed(0)}s
          </span>
        </button>
      )}

      {/* Active Roguelike Relic Badges */}
      {state.relics.length > 0 && (
        <div className="flex shrink-0 items-center gap-0.5" title="Active Relics">
          {state.relics.slice(0, 3).map((rId) => {
            const def = RELIC_DEFS[rId];
            return (
              <span
                key={rId}
                title={`${def.name}: ${def.shortDesc}`}
                style={{ borderColor: def.color }}
                className="flex h-5 w-5 items-center justify-center rounded border bg-slate-900 text-[10px]"
              >
                {def.icon}
              </span>
            );
          })}
          {state.relics.length > 3 && (
            <span className="font-mono text-[7px] font-black text-amber-300">
              +{state.relics.length - 3}
            </span>
          )}
        </div>
      )}

      {/* Collectible Auto-Generated Stone Orb / Auto-Feed Pill */}
      {pendingOrb ? (
        <button
          type="button"
          onClick={onCollectAutoOrb}
          aria-label="Collect auto-generated stone"
          className="flex h-6 shrink-0 animate-bounce items-center gap-1 rounded-full border border-teal-300 bg-teal-900/90 px-1.5 shadow shadow-teal-400/40 transition active:scale-95"
        >
          <StoneSprite type={pendingOrb.stone.type} tier={pendingOrb.stone.tier} size={15} />
          <span className="font-mono text-[8px] font-black text-teal-100">
            {Math.ceil(pendingOrb.remaining)}s
          </span>
        </button>
      ) : autoInterval !== null ? (
        <div
          className="flex shrink-0 flex-col items-end gap-0.5"
          title="Auto-stone generation buff active"
        >
          <span className="font-mono text-[6px] font-bold text-teal-300 uppercase">GEN</span>
          <div className="h-1 w-8 overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-teal-400 transition-all duration-100"
              style={{
                width: `${Math.max(0, Math.min(100, (1 - timer / autoInterval) * 100))}%`,
              }}
            />
          </div>
        </div>
      ) : towerCount >= 2 ? (
        <button
          type="button"
          onClick={onCycleAutoFeed}
          aria-label="Toggle auto-feed target tower"
          title="Auto-loads stones into open towers (tap to pin L/MID/R)"
          className="shrink-0 rounded-full border border-emerald-400/50 bg-emerald-950/60 px-1.5 py-0.5 font-mono text-[7px] font-black text-emerald-200 transition active:scale-95"
        >
          {state.queue.autoFeedTarget === 'auto'
            ? 'AUTO'
            : `→${state.queue.autoFeedTarget === 'center' ? 'MID' : state.queue.autoFeedTarget === 'left' ? 'L' : 'R'}`}
        </button>
      ) : (
        <span className="shrink-0 font-mono text-[7px] font-bold text-emerald-400/75">
          AUTO
        </span>
      )}

      {/* Floating Queue Drag Ghost + +4.5s Stun Preview */}
      {qDrag && (
        <div
          className="pointer-events-none fixed z-50 flex flex-col items-center"
          style={{ left: qDrag.px - 16, top: qDrag.py - 28 }}
        >
          {qDrag.hoverTower && (
            <span className="mb-1 rounded-full bg-amber-500 px-1.5 py-0.5 font-mono text-[9px] font-black text-slate-950 shadow">
              +{QUEUE_SWAP_STUN_SEC.toFixed(1)}s STUN
            </span>
          )}
          <StoneSprite type={qDrag.stone.type} tier={qDrag.stone.tier} size={28} />
        </div>
      )}
    </div>
  );
}
