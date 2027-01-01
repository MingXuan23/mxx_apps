import { useRef, useState } from 'react';
import { Info } from 'lucide-react';
import {
  DOUBLE_TAP_WINDOW_MS,
  LONG_PRESS_MS,
  QUEUE_SWAP_STUN_SEC,
  STONE_META,
  TOWER_SIDES,
} from '../engine/constants';
import {
  computeSwapPenalty,
  getActivePointerSlots,
  hasValidMergeOnTower,
} from '../engine/hexArray';
import { getEffectiveStoneTier } from '../engine/stones';
import type { GameState, StoneInstance, TowerSide } from '../engine/types';
import { StoneSprite } from './StoneSprite';

interface HexArrayDockProps {
  state: GameState;
  onMergeTower: (side: TowerSide) => void;
  onToggleLockStone: (side: TowerSide, slotIdx: number) => void;
  onSwapSlots: (
    fromTower: TowerSide,
    fromSlot: number,
    toTower: TowerSide,
    toSlot: number,
  ) => void;
  onSwapHexWithQueue: (queueIndex: number, side: TowerSide, slotIdx: number) => void;
  onInspectStone: (stone: StoneInstance) => void;
  onOpenStats: () => void;
}

type DropTarget =
  | { kind: 'hex'; tower: TowerSide; slot: number }
  | { kind: 'queue'; queueIndex: number };

interface DragState {
  fromTower: TowerSide;
  fromSlot: number;
  stone: StoneInstance;
  hoverTarget: DropTarget | null;
  px: number;
  py: number;
}

/** Coordinates on a unit circle for slots 0..5 (0 = 12 o'clock, 5 = 10 o'clock, clockwise). */
function getSlotOffset(index: number, radius: number): { x: number; y: number } {
  const angle = -Math.PI / 2 + (index * Math.PI * 2) / 6;
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
}

function findDropTargetAt(x: number, y: number): DropTarget | null {
  if (typeof document === 'undefined' || !document.elementsFromPoint) return null;
  for (const el of document.elementsFromPoint(x, y)) {
    const hexAttr = (el as HTMLElement).dataset?.hexSlot;
    if (hexAttr) {
      const [tower, slotStr] = hexAttr.split(':');
      return { kind: 'hex', tower: tower as TowerSide, slot: Number(slotStr) };
    }
    const qAttr = (el as HTMLElement).dataset?.queueSlot;
    if (qAttr !== undefined) {
      return { kind: 'queue', queueIndex: Number(qAttr) };
    }
  }
  return null;
}

export function HexArrayDock({
  state,
  onMergeTower,
  onToggleLockStone,
  onSwapSlots,
  onSwapHexWithQueue,
  onInspectStone,
  onOpenStats,
}: HexArrayDockProps) {
  const unlockedSides = TOWER_SIDES.filter((s) => state.towers[s].unlocked);

  const lastCenterTapRef = useRef<Partial<Record<TowerSide, number>>>({});
  const lastOuterTapRef = useRef<Record<string, number>>({});
  const longPressTimer = useRef<number | null>(null);
  const longPressTriggered = useRef(false);

  const [drag, setDrag] = useState<DragState | null>(null);

  const clearLP = () => {
    if (longPressTimer.current) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const handleCenterPointerDown = (_side: TowerSide, stone: StoneInstance | null) => {
    longPressTriggered.current = false;
    clearLP();
    if (!stone) return;
    longPressTimer.current = window.setTimeout(() => {
      longPressTriggered.current = true;
      onInspectStone(stone);
    }, LONG_PRESS_MS);
  };

  // Double-Tap Center Hex -> Auto-Merge all adjacent/mergeable stones!
  const handleCenterPointerUp = (side: TowerSide) => {
    clearLP();
    if (longPressTriggered.current) {
      longPressTriggered.current = false;
      return;
    }
    const now = performance.now();
    const prev = lastCenterTapRef.current[side] ?? 0;
    if (now - prev <= DOUBLE_TAP_WINDOW_MS) {
      lastCenterTapRef.current[side] = 0;
      onMergeTower(side);
    } else {
      lastCenterTapRef.current[side] = now;
    }
  };

  // Double-Tap Outer Hex Stone -> Lock / Unlock (🔒) so Magic Books never consume it!
  const handleOuterStoneTap = (side: TowerSide, slotIdx: number, stone: StoneInstance | null) => {
    if (!stone) return;
    const key = `${side}:${slotIdx}`;
    const now = performance.now();
    const prev = lastOuterTapRef.current[key] ?? 0;
    if (now - prev <= DOUBLE_TAP_WINDOW_MS) {
      lastOuterTapRef.current[key] = 0;
      onToggleLockStone(side, slotIdx);
    } else {
      lastOuterTapRef.current[key] = now;
    }
  };

  const handleSlotPointerDown = (
    side: TowerSide,
    slotIdx: number,
    stone: StoneInstance | null,
    e: React.PointerEvent,
  ) => {
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    let dragging = false;
    longPressTriggered.current = false;
    clearLP();

    if (stone) {
      longPressTimer.current = window.setTimeout(() => {
        if (!dragging) {
          longPressTriggered.current = true;
          onInspectStone(stone);
        }
      }, LONG_PRESS_MS);
    }

    const onMove = (me: PointerEvent) => {
      if (!stone || longPressTriggered.current) return;
      if (!dragging && Math.hypot(me.clientX - startX, me.clientY - startY) > 7) {
        dragging = true;
        clearLP();
      }
      if (dragging) {
        const hit = findDropTargetAt(me.clientX, me.clientY);
        setDrag({
          fromTower: side,
          fromSlot: slotIdx,
          stone,
          hoverTarget: hit,
          px: me.clientX,
          py: me.clientY,
        });
      }
    };

    const onUp = (ue: PointerEvent) => {
      clearLP();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);

      if (longPressTriggered.current) {
        longPressTriggered.current = false;
        return;
      }

      if (dragging && stone) {
        const hit = findDropTargetAt(ue.clientX, ue.clientY);
        setDrag(null);
        if (hit?.kind === 'hex') {
          onSwapSlots(side, slotIdx, hit.tower, hit.slot);
        } else if (hit?.kind === 'queue') {
          onSwapHexWithQueue(hit.queueIndex, side, slotIdx);
        }
      } else {
        handleOuterStoneTap(side, slotIdx, stone);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  let dragLabel: { text: string; cross?: boolean } | null = null;
  if (drag?.hoverTarget) {
    if (drag.hoverTarget.kind === 'queue') {
      dragLabel = { text: `+${QUEUE_SWAP_STUN_SEC.toFixed(1)}s STUN` };
    } else {
      const p = computeSwapPenalty(
        state,
        drag.fromTower,
        drag.fromSlot,
        drag.hoverTarget.tower,
        drag.hoverTarget.slot,
      );
      if (p.penaltySec > 0) {
        dragLabel = {
          text: p.crossTower ? `+${p.penaltySec.toFixed(1)}s BOTH` : `+${p.penaltySec.toFixed(1)}s`,
          cross: p.crossTower,
        };
      }
    }
  }

  const ringRadius = unlockedSides.length === 1 ? 41 : unlockedSides.length === 2 ? 36 : 32;
  const dockSize = unlockedSides.length === 1 ? 118 : unlockedSides.length === 2 ? 106 : 96;
  const slotSize = unlockedSides.length === 1 ? 31 : unlockedSides.length === 2 ? 27 : 24;
  const centerSize = unlockedSides.length === 1 ? 38 : unlockedSides.length === 2 ? 33 : 29;
  const gridColsClass =
    unlockedSides.length === 1
      ? 'grid-cols-1'
      : unlockedSides.length === 2
        ? 'grid-cols-2'
        : 'grid-cols-3';
  const dockHeight = unlockedSides.length === 1 ? 160 : 142;

  return (
    <section
      className={`relative grid w-full shrink-0 ${gridColsClass} items-start bg-gradient-to-b from-slate-950 via-[#161229] to-slate-950 px-1 py-1.5 select-none`}
      style={{ height: dockHeight }}
      aria-label="Hex Magic Array Control Dock"
    >
      {unlockedSides.map((side) => {
        const tower = state.towers[side];
        const { hex } = tower;
        const dead = tower.hp <= 0;
        const stunned = tower.stunRemaining > 0;
        const hasted = tower.rotationHasteRemaining > 0;
        const canMerge = hasValidMergeOnTower(state, side);
        const activePointerSlots = getActivePointerSlots(hex.activeSlot, hex.pointerCount);
        const mergeableSet = new Set<number>(hex.mergeableSlots);

        const rotProgress =
          hex.rotationInterval > 0
            ? Math.max(0, Math.min(1, 1 - hex.rotationTimer / hex.rotationInterval))
            : 0;

        // Keyed stone entries for smooth CSS glide on compaction/swap
        const stoneItems = hex.slots
          .map((stone, slotIdx) => (stone ? { stone, slotIdx } : null))
          .filter((x): x is { stone: StoneInstance; slotIdx: number } => x !== null);

        // Fixed-height status chips (never shifts Hex Array position!)
        const statusChips: { key: string; label: string; className: string }[] = [];
        if (stunned) {
          statusChips.push({
            key: 'stun',
            label: `STUN ${tower.stunRemaining.toFixed(1)}s`,
            className: 'bg-rose-500/30 text-rose-200 ring-rose-400/60',
          });
        }
        if ((tower.stunBuffer ?? 0) > 0.05) {
          statusChips.push({
            key: 'stun-buffer',
            label: `⏳🛡 ${tower.stunBuffer.toFixed(1)}s`,
            className: 'bg-teal-500/25 text-teal-200 ring-teal-400/60',
          });
        }
        if (tower.tempBuff) {
          statusChips.push({
            key: 'buff',
            label: `★×${tower.tempBuff.stacks} ${Math.ceil(tower.tempBuff.remaining)}s`,
            className:
              tower.tempBuff.remaining <= 3.0
                ? 'animate-pulse bg-red-500/35 text-red-100 ring-red-400'
                : 'bg-amber-400/25 text-amber-200 ring-amber-400/60',
          });
        }
        if (hasted) {
          statusChips.push({
            key: 'haste',
            label: `⌛ ${tower.rotationHasteRemaining.toFixed(1)}s`,
            className: 'bg-teal-500/25 text-teal-200 ring-teal-400/50',
          });
        }
        if (tower.capstoneWindow) {
          statusChips.push({
            key: 't7',
            label: `T7 ${Math.ceil(tower.capstoneWindow.remaining)}s`,
            className: 'bg-orange-500/25 text-orange-200 ring-orange-400/50',
          });
        }
        const visibleChips = statusChips.slice(0, 2);

        return (
          <div
            key={side}
            className={`relative flex w-full min-w-0 flex-col items-center ${dead ? 'opacity-40 grayscale' : ''}`}
          >
            <div className="relative" style={{ width: dockSize, height: dockSize }}>
              {/* SVG Ring, Merge-Ready Dashed Links, Active Pointer Spokes & Absorption Beams */}
              <svg
                className="pointer-events-none absolute inset-0"
                viewBox={`${-dockSize / 2} ${-dockSize / 2} ${dockSize} ${dockSize}`}
              >
                <polygon
                  points={Array.from({ length: 6 }, (_, i) => {
                    const p = getSlotOffset(i, ringRadius);
                    return `${p.x},${p.y}`;
                  }).join(' ')}
                  fill="rgba(30,27,75,0.28)"
                  stroke={stunned ? 'rgba(244,63,94,0.45)' : hasted ? '#2dd4bf' : 'rgba(251,191,36,0.28)'}
                  strokeWidth={hasted ? 2 : 1.2}
                />

                {/* Active Pointer Spokes from Center to Active Slot(s) */}
                {activePointerSlots.map((pSlot) => {
                  const p = getSlotOffset(pSlot, ringRadius);
                  return (
                    <line
                      key={`ptr-${pSlot}`}
                      x1={0}
                      y1={0}
                      x2={p.x}
                      y2={p.y}
                      stroke={stunned ? '#fb7185' : '#38bdf8'}
                      strokeWidth={1.8}
                      strokeDasharray={stunned ? '2 2' : undefined}
                      opacity={0.75}
                    />
                  );
                })}

                {/* Adjacent Mergeable Pair Link Highlights */}
                {Array.from({ length: 6 }, (_, i) => {
                  const next = (i + 1) % 6;
                  const a = hex.slots[i];
                  const b = hex.slots[next];
                  if (!a || !b || a.type !== b.type || !mergeableSet.has(i) || !mergeableSet.has(next)) {
                    return null;
                  }
                  const pa = getSlotOffset(i, ringRadius);
                  const pb = getSlotOffset(next, ringRadius);
                  return (
                    <line
                      key={`mrg-${i}`}
                      x1={pa.x}
                      y1={pa.y}
                      x2={pb.x}
                      y2={pb.y}
                      stroke="#34d399"
                      strokeWidth={2.5}
                      strokeDasharray="3 2"
                    />
                  );
                })}

                {/* Energy Absorption Beam (Outer Stone -> Center Hex!) */}
                {hex.absorbAnims.map((anim) => {
                  const from = getSlotOffset(anim.fromSlot, ringRadius);
                  const p = Math.min(1, anim.progress);
                  const orbX = from.x * (1 - p);
                  const orbY = from.y * (1 - p);
                  return (
                    <g key={anim.id}>
                      <line
                        x1={from.x}
                        y1={from.y}
                        x2={0}
                        y2={0}
                        stroke={anim.color}
                        strokeWidth={3.5 * (1 - p * 0.5)}
                        opacity={0.85}
                      />
                      <circle cx={orbX} cy={orbY} r={4.5} fill="#ffffff" />
                      <circle cx={orbX} cy={orbY} r={7} fill={anim.color} opacity={0.55} />
                    </g>
                  );
                })}

                {/* 1.5s Auto-Rotation Progress Ring around Center Hex */}
                <circle
                  cx={0}
                  cy={0}
                  r={centerSize / 2 + 2.5}
                  fill="none"
                  stroke={stunned ? '#f43f5e' : canMerge ? '#34d399' : '#38bdf8'}
                  strokeWidth={2.2}
                  strokeDasharray={`${Math.PI * (centerSize + 5)}`}
                  strokeDashoffset={`${Math.PI * (centerSize + 5) * (1 - rotProgress)}`}
                  transform="rotate(-90)"
                />
              </svg>

              {/* 6 Static Outer Ring Sockets */}
              {Array.from({ length: 6 }, (_, slotIdx) => {
                const off = getSlotOffset(slotIdx, ringRadius);
                const isPointerActive = activePointerSlots.includes(slotIdx);
                const isMergeReady = mergeableSet.has(slotIdx);
                const isHover =
                  drag?.hoverTarget?.kind === 'hex' &&
                  drag.hoverTarget.tower === side &&
                  drag.hoverTarget.slot === slotIdx;
                const landed = hex.lastLandedSlot?.slot === slotIdx && hex.lastLandedSlot.pulse > 0;
                const stone = hex.slots[slotIdx];

                return (
                  <div
                    key={slotIdx}
                    data-hex-slot={`${side}:${slotIdx}`}
                    data-testid={`hex-${side}-slot-${slotIdx}`}
                    onPointerDown={(e) => handleSlotPointerDown(side, slotIdx, stone, e)}
                    style={{
                      width: slotSize,
                      height: slotSize,
                      left: dockSize / 2 + off.x - slotSize / 2,
                      top: dockSize / 2 + off.y - slotSize / 2,
                      borderColor: isHover
                        ? '#facc15'
                        : isPointerActive
                          ? stunned
                            ? '#fb7185'
                            : '#38bdf8'
                          : isMergeReady
                            ? '#34d399'
                            : 'rgba(148,163,184,0.3)',
                      boxShadow: landed
                        ? '0 0 14px #fef08a'
                        : isPointerActive
                          ? stunned
                            ? '0 0 9px rgba(251,113,133,0.7)'
                            : '0 0 10px rgba(56,189,248,0.85)'
                          : isMergeReady
                            ? '0 0 8px rgba(52,211,153,0.75)'
                            : undefined,
                    }}
                    className={`absolute flex touch-none items-center justify-center rounded-full border-2 bg-slate-900/90 transition-shadow ${
                      stone ? 'cursor-grab active:cursor-grabbing' : ''
                    }`}
                  >
                    {isPointerActive && (
                      <span
                        className={`pointer-events-none absolute -top-1.5 h-1.5 w-1.5 rounded-full ${
                          stunned ? 'bg-rose-400' : 'bg-sky-300 shadow-[0_0_6px_#38bdf8]'
                        }`}
                      />
                    )}
                  </div>
                );
              })}

              {/* Animated Stones Layer + Lock (🔒) Badge */}
              <div className="pointer-events-none absolute inset-0">
                {stoneItems.map(({ stone, slotIdx }) => {
                  const off = getSlotOffset(slotIdx, ringRadius);
                  const eff = getEffectiveStoneTier(state, stone);
                  const tx = dockSize / 2 + off.x - (slotSize - 8) / 2;
                  const ty = dockSize / 2 + off.y - (slotSize - 8) / 2;
                  const isBeingDragged = drag?.stone.id === stone.id;

                  return (
                    <div
                      key={stone.id}
                      style={{
                        transform: `translate3d(${tx}px, ${ty}px, 0) scale(${
                          hex.mergePulse > 0.2 ? 1.18 : 1
                        })`,
                        transition:
                          'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 150ms ease',
                        opacity: isBeingDragged ? 0.3 : 1,
                      }}
                      className="absolute top-0 left-0"
                    >
                      <StoneSprite
                        type={stone.type}
                        tier={stone.tier}
                        isOverTier={eff.isOverTier}
                        size={slotSize - 8}
                      />
                      {stone.locked && (
                        <span
                          title="Locked from Magic Books"
                          className="absolute -top-1 -left-1 flex h-3 w-3 items-center justify-center rounded-full bg-slate-950 text-[7px] ring-1 ring-amber-400"
                        >
                          🔒
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Center Hex: Auto-Absorbs Active Stones Every 1.5s · Double-Tap to Merge! */}
              <button
                type="button"
                onPointerDown={() => handleCenterPointerDown(side, hex.lastAbsorbed?.stone ?? null)}
                onPointerUp={() => handleCenterPointerUp(side)}
                onPointerCancel={clearLP}
                disabled={dead}
                aria-label={`${side} tower center hex: double-tap to merge stones`}
                data-testid={`hex-${side}-center`}
                style={{
                  width: centerSize,
                  height: centerSize,
                  left: dockSize / 2 - centerSize / 2,
                  top: dockSize / 2 - centerSize / 2,
                  borderColor: stunned
                    ? '#f43f5e'
                    : canMerge
                      ? '#34d399'
                      : hex.lastAbsorbed
                        ? STONE_META[hex.lastAbsorbed.stone.type].color
                        : '#38bdf8',
                  boxShadow: canMerge
                    ? '0 0 12px rgba(52,211,153,0.65)'
                    : hex.lastAbsorbed
                      ? `0 0 14px ${STONE_META[hex.lastAbsorbed.stone.type].color}88`
                      : undefined,
                }}
                className="absolute flex touch-none flex-col items-center justify-center rounded-full border-2 bg-slate-950 shadow-inner transition active:scale-90"
              >
                {stunned ? (
                  <span className="font-mono text-[8px] font-black text-rose-300">
                    ⏳{Math.ceil(tower.stunRemaining)}
                  </span>
                ) : hex.lastAbsorbed ? (
                  <div style={{ opacity: 0.45 + hex.lastAbsorbed.pulse * 0.55 }}>
                    <StoneSprite
                      type={hex.lastAbsorbed.stone.type}
                      tier={hex.lastAbsorbed.stone.tier}
                      size={centerSize - 12}
                    />
                  </div>
                ) : (
                  <span
                    className={`font-mono text-[7px] leading-none font-black ${
                      canMerge ? 'animate-pulse text-emerald-300' : 'text-sky-300/80'
                    }`}
                  >
                    {canMerge ? '2×MRG' : '1.5s'}
                  </span>
                )}
              </button>
            </div>

            {/* Compact Fixed-Height Info Row (Independent Wizard Level + Pointer Count) */}
            <div className="mt-0.5 flex h-4 w-full shrink-0 items-center justify-center gap-1 text-[8px] font-bold whitespace-nowrap uppercase">
              <button
                type="button"
                onClick={onOpenStats}
                aria-label={`${side} tower info`}
                className="inline-flex items-center gap-0.5 rounded-full border border-amber-400/45 bg-slate-900/90 px-1.5 py-0.5 text-amber-200 hover:border-amber-300 active:scale-95"
              >
                <span>{side === 'center' ? 'MID' : side === 'left' ? 'L' : 'R'}</span>
                <span className="text-indigo-300">L{tower.upgrades.level}</span>
                {hex.pointerCount > 1 && (
                  <span className="text-sky-300">◎{hex.pointerCount}</span>
                )}
                <Info className="h-2.5 w-2.5" />
              </button>
              {visibleChips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={onOpenStats}
                  className={`truncate rounded px-1 py-0.5 font-mono text-[7px] leading-none font-bold ring-1 ${chip.className}`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>
        );
      })}

      {/* Floating Drag Ghost + Stackable Stun Penalty Preview */}
      {drag && (
        <div
          className="pointer-events-none fixed z-50 flex flex-col items-center"
          style={{ left: drag.px - 16, top: drag.py - 28 }}
        >
          {dragLabel && (
            <span
              className={`mb-1 rounded-full px-1.5 py-0.5 font-mono text-[9px] font-black shadow ${
                dragLabel.cross ? 'bg-red-600 text-white' : 'bg-amber-500 text-slate-950'
              }`}
            >
              {dragLabel.text}
            </span>
          )}
          <StoneSprite type={drag.stone.type} tier={drag.stone.tier} size={28} />
        </div>
      )}
    </section>
  );
}
