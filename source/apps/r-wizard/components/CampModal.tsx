import { useRef, useState } from 'react';
import { ArrowRight, Droplets, Sparkles, Trash2, Undo2, Wand2, X } from 'lucide-react';
import { GRID_SIZE, STANDBY_SIZE, getItemDef } from '../registries';
import { cloneActiveGrid, evaluateItemEdges, listActiveEdgeConnections } from '../engine/grid';
import type {
  CategoryWeightBreakdown,
  GridCoord1,
  GridItemInstance,
  GridSlotRef,
  PostPrepTarget,
  SpellElement,
} from '../types';
import { ActiveGridPanel, CATEGORY_LIGHT_META, ItemTileFace } from './ActiveGridPanel';
import { StandbyDock } from './StandbyDock';

const ELEMENT_BAR_ORDER: readonly SpellElement[] = ['fire', 'ice', 'electric', 'earth', 'general'];

export interface CampModalProps {
  mode: 'prep' | 'peek';
  canArrange: boolean;
  postPrepTarget?: PostPrepTarget;
  activeGrid: (GridItemInstance | null)[][];
  standbyGrid: (GridItemInstance | null)[];
  unlockedTileCount: number;
  selectedSlot: GridSlotRef | null;
  manaUsed: number;
  manaLimit: number;
  categoryWeights: CategoryWeightBreakdown | null;
  recentlyUnlockedCoords?: GridCoord1[];
  onActiveTileClick: (row: number, col: number) => void;
  onStandbySlotClick: (index: number) => void;
  onDropMove: (from: GridSlotRef, to: GridSlotRef) => void;
  onSellSlot: (slot: GridSlotRef) => void;
  onBatchSellOverflow?: (uids: string[]) => void;
  onInspectSlot: (slot: GridSlotRef) => void;
  onAutoArrange: () => GridItemInstance[] | void;
  canUndoAuto?: boolean;
  onUndoAuto?: () => void;
  onInspectSelected?: () => void;
  onFinishPrep: () => void;
  onClosePeek: () => void;
}

interface DragState {
  from: GridSlotRef;
  item: GridItemInstance;
  startX: number;
  startY: number;
  x: number;
  y: number;
  active: boolean;
}

/** Computes how many directional edges the dragged item would satisfy if dropped at (r, c). */
function previewEdgeCountAt(
  activeGrid: (GridItemInstance | null)[][],
  from: GridSlotRef,
  toRow: number,
  toCol: number,
  item: GridItemInstance,
): number {
  const sim = cloneActiveGrid(activeGrid);
  if (from.zone === 'active') {
    const existing = sim[toRow]?.[toCol] ?? null;
    sim[from.row]![from.col] = existing;
  }
  sim[toRow]![toCol] = item;
  return evaluateItemEdges(sim, toRow, toCol).filter((e) => e.matched).length;
}

export function CampModal({
  mode,
  canArrange,
  postPrepTarget = 'next_wave',
  activeGrid,
  standbyGrid,
  unlockedTileCount,
  selectedSlot,
  manaUsed,
  manaLimit,
  categoryWeights,
  recentlyUnlockedCoords,
  onActiveTileClick,
  onStandbySlotClick,
  onDropMove,
  onSellSlot,
  onInspectSlot,
  onAutoArrange,
  canUndoAuto = false,
  onUndoAuto,
  onFinishPrep,
  onClosePeek,
}: CampModalProps) {
  const [drag, setDrag] = useState<DragState | null>(null);
  const [hoverSlot, setHoverSlot] = useState<GridSlotRef | null>(null);
  const [hoverSell, setHoverSell] = useState(false);
  const dragRef = useRef<DragState | null>(null);
  const longPressRef = useRef<number | null>(null);
  const suppressClickRef = useRef(false);

  const clearLongPress = () => {
    if (longPressRef.current !== null) {
      window.clearTimeout(longPressRef.current);
      longPressRef.current = null;
    }
  };

  const activeEdgeCount = listActiveEdgeConnections(activeGrid).length;

  const findDropTarget = (clientX: number, clientY: number): { slot: GridSlotRef | null; sell: boolean } => {
    const els = document.elementsFromPoint(clientX, clientY);
    for (const el of els) {
      const btn = (el as HTMLElement).closest?.('[data-drop-zone]') as HTMLElement | null;
      if (!btn) continue;
      const zone = btn.dataset.dropZone;
      if (zone === 'sell') return { slot: null, sell: true };
      if (zone === 'active') {
        const row = Number(btn.dataset.dropRow);
        const col = Number(btn.dataset.dropCol);
        if (!Number.isNaN(row) && !Number.isNaN(col)) {
          return { slot: { zone: 'active', row, col }, sell: false };
        }
      } else if (zone === 'standby') {
        const index = Number(btn.dataset.dropIndex);
        if (!Number.isNaN(index)) {
          return { slot: { zone: 'standby', index }, sell: false };
        }
      }
    }
    return { slot: null, sell: false };
  };

  const handleSlotPointerDown = (from: GridSlotRef, e: React.PointerEvent) => {
    const item =
      from.zone === 'active'
        ? activeGrid[from.row]?.[from.col] ?? null
        : standbyGrid[from.index] ?? null;
    if (!item) return;

    // Long-press (400ms) opens item details cleanly in Prep
    clearLongPress();
    longPressRef.current = window.setTimeout(() => {
      longPressRef.current = null;
      suppressClickRef.current = true;
      dragRef.current = null;
      setDrag(null);
      setHoverSlot(null);
      setHoverSell(false);
      onInspectSlot(from);
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 120);
    }, 400);

    if (!canArrange) return;

    const next: DragState = {
      from,
      item,
      startX: e.clientX,
      startY: e.clientY,
      x: e.clientX,
      y: e.clientY,
      active: false,
    };
    dragRef.current = next;
    setDrag(next);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const cur = dragRef.current;
    if (!cur) return;
    const dx = e.clientX - cur.startX;
    const dy = e.clientY - cur.startY;
    const movedEnough = cur.active || Math.hypot(dx, dy) >= 6;
    if (movedEnough) clearLongPress();
    const updated: DragState = { ...cur, x: e.clientX, y: e.clientY, active: movedEnough };
    dragRef.current = updated;
    setDrag(updated);
    if (movedEnough) {
      const target = findDropTarget(e.clientX, e.clientY);
      setHoverSlot(target.slot);
      setHoverSell(target.sell);
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    clearLongPress();
    const cur = dragRef.current;
    if (!cur) return;
    dragRef.current = null;
    if (cur.active) {
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 60);
      const target = findDropTarget(e.clientX, e.clientY);
      if (target.sell) {
        onSellSlot(cur.from);
      } else if (target.slot) {
        const isSame =
          target.slot.zone === cur.from.zone &&
          (target.slot.zone === 'active' && cur.from.zone === 'active'
            ? target.slot.row === cur.from.row && target.slot.col === cur.from.col
            : target.slot.zone === 'standby' && cur.from.zone === 'standby'
              ? target.slot.index === cur.from.index
              : false);
        if (!isSame) {
          onDropMove(cur.from, target.slot);
        }
      }
    }
    setDrag(null);
    setHoverSlot(null);
    setHoverSell(false);
  };

  const hoverPreviewLinks =
    drag?.active && hoverSlot?.zone === 'active'
      ? previewEdgeCountAt(activeGrid, drag.from, hoverSlot.row, hoverSlot.col, drag.item)
      : undefined;

  // Validate item count badge
  let totalOwned = 0;
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) if (activeGrid[r]?.[c]) totalOwned++;
  }
  for (let i = 0; i < STANDBY_SIZE; i++) if (standbyGrid[i]) totalOwned++;

  const ctaLabel =
    postPrepTarget === 'battle'
      ? 'RETURN TO BATTLE'
      : postPrepTarget === 'special_room'
        ? 'ENTER SPECIAL ROOM'
        : postPrepTarget === 'shop'
          ? 'ENTER SHOP'
          : postPrepTarget === 'victory_endless'
            ? 'CLAIM VICTORY'
            : 'NEXT WAVE';

  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center overflow-hidden bg-[#3b2f2f]/60 p-2.5 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'prep' ? 'Arrange items prep' : 'Relic bag'}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      <div className="flex max-h-full w-full flex-col overflow-hidden rounded-3xl border-[3px] border-[#3b2f2f] border-b-[6px] bg-[#f5e6c8] text-[#3b2f2f] shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b-[3px] border-[#3b2f2f] bg-[#fdf6e3] px-3.5 py-2.5 text-[#3b2f2f]">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl border-2 border-[#3b2f2f] bg-[#f5e6c8] text-sm shadow-sm">
              {canArrange ? '🧩' : '🎒'}
            </span>
            <div>
              <h2 className="text-sm font-black text-[#3b2f2f]">
                {canArrange ? 'Prep & Arrange Grid' : 'Relic Bag (View Only)'}
              </h2>
              <p className="text-[9px] font-bold text-[#6b5344]">
                {canArrange
                  ? `Tap/Hold for details · ${activeEdgeCount} links · ${totalOwned} items`
                  : 'Rearranging unlocks when gaining new items'}
              </p>
            </div>
          </div>

          <div
            className={`inline-flex shrink-0 items-center gap-1 rounded-full border-2 border-[#3b2f2f] px-2.5 py-0.5 text-[10px] font-black ${
              manaUsed > manaLimit
                ? 'bg-[#ffe4e6] text-[#9f1239]'
                : 'bg-[#e0f2fe] text-[#0369a1]'
            }`}
            title="Active Mana Used / Mana Limit (T1=1, T2=2, T3=4, T4=8, T5=16)"
          >
            <Droplets className="h-3 w-3" />
            {manaUsed}/{manaLimit}
          </div>

          {!canArrange && (
            <button
              type="button"
              onClick={onClosePeek}
              aria-label="Close relic bag"
              className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#3b2f2f] bg-[#f5e6c8] text-[#3b2f2f] active:translate-y-0.5"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain p-2.5">
          {categoryWeights && (
            <div className="grid shrink-0 grid-cols-5 gap-1 rounded-xl border-2 border-[#3b2f2f] bg-[#fdf6e3] p-1.5">
              {ELEMENT_BAR_ORDER.map((el) => {
                const meta = CATEGORY_LIGHT_META[el];
                const pct = Math.round(categoryWeights.probabilities[el] ?? 0);
                return (
                  <div
                    key={el}
                    className={`flex flex-col items-center rounded-lg border py-0.5 text-center ${
                      pct > 0 ? meta.badge : 'border-[#c7b192] bg-[#f5e6c8] text-[#8a7254]'
                    }`}
                  >
                    <span className="text-[10px] leading-none">{meta.icon}</span>
                    <span className="mt-0.5 font-mono text-[8px] font-black tabular-nums">
                      {pct}%
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* 5×5 Colored-Edge Grid */}
          <div className="flex h-[265px] min-h-[220px] shrink-0 flex-col rounded-2xl border-2 border-[#3b2f2f] bg-[#fdf6e3] py-1.5 shadow-inner">
            <ActiveGridPanel
              activeGrid={activeGrid}
              unlockedTileCount={unlockedTileCount}
              selectedSlot={selectedSlot}
              draggingSlot={drag?.active ? drag.from : null}
              hoverSlot={drag?.active ? hoverSlot : null}
              hoverPreviewLinks={hoverPreviewLinks}
              recentlyUnlockedCoords={recentlyUnlockedCoords}
              hideSideRails
              readOnly={!canArrange}
              onTileClick={(r, c) => {
                if (suppressClickRef.current) return;
                onActiveTileClick(r, c);
              }}
              onSlotPointerDown={handleSlotPointerDown}
            />
          </div>

          {/* 10-Slot Standby */}
          <div className="shrink-0 overflow-hidden rounded-2xl border-2 border-[#3b2f2f] bg-[#fdf6e3]">
            <StandbyDock
              standbyGrid={standbyGrid}
              selectedSlot={selectedSlot}
              draggingSlot={drag?.active ? drag.from : null}
              hoverSlot={drag?.active ? hoverSlot : null}
              readOnly={!canArrange}
              onSlotClick={(idx) => {
                if (suppressClickRef.current) return;
                onStandbySlotClick(idx);
              }}
              onSlotPointerDown={handleSlotPointerDown}
            />
          </div>

          {/* Drag-to-Sell / Discard Drop Zone */}
          {canArrange && (
            <div
              data-drop-zone="sell"
              className={`flex shrink-0 items-center justify-center gap-2 rounded-xl border-2 border-dashed py-2 text-[10px] font-black uppercase transition ${
                hoverSell
                  ? 'scale-[1.02] border-[#be123c] bg-[#fecdd3] text-[#881337] shadow-md'
                  : drag?.active
                    ? 'border-[#e11d48] bg-[#ffe4e6] text-[#9f1239] animate-pulse'
                    : 'border-[#b09a7a] bg-[#fdf6e3]/80 text-[#6b5344]'
              }`}
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>
                {drag?.active
                  ? `Drop here to sell (+${(getItemDef(drag.item.itemId)?.salvageValue ?? 0) * drag.item.stacks}💎)`
                  : 'Drag item here to sell / discard'}
              </span>
            </div>
          )}

          {canArrange && (
            <div className="flex items-center justify-center gap-1 text-[9px] font-bold text-[#6b5344]">
              <Sparkles className="h-3 w-3 text-[#b45309]" />
              <span>Match colored tile edges · Hold or tap for details</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center gap-2 border-t-[3px] border-[#3b2f2f] bg-[#fdf6e3] p-2.5">
          {/* Bottom Footer CTA — solid tactile beveled game buttons (no gradients!) */}
          {mode === 'prep' ? (
            <>
              {canArrange && (
                <button
                  type="button"
                  disabled={!canUndoAuto}
                  onClick={onUndoAuto}
                  aria-label="Undo auto-arrange"
                  className="flex h-11 shrink-0 items-center justify-center gap-1 rounded-xl border-2 border-[#3b2f2f] border-b-4 bg-[#f5e6c8] px-3 text-xs font-black text-[#3b2f2f] transition active:translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Undo2 className="h-4 w-4" />
                  Undo
                </button>
              )}
              {canArrange && (
                <button
                  type="button"
                  onClick={onAutoArrange}
                  aria-label="Auto-arrange best grid"
                  className="flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border-2 border-[#3b2f2f] border-b-4 bg-[#a78bfa] px-3.5 text-xs font-black text-[#1e1b4b] transition active:translate-y-0.5"
                >
                  <Wand2 className="h-4 w-4" />
                  Auto
                </button>
              )}
              <button
                type="button"
                disabled={manaUsed > manaLimit}
                onClick={onFinishPrep}
                className={`flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border-2 border-[#3b2f2f] border-b-4 text-xs font-black tracking-wide uppercase transition active:translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-55 ${
                  manaUsed > manaLimit
                    ? 'bg-[#fb7185] text-white'
                    : 'bg-[#facc15] text-[#3b2f2f]'
                }`}
              >
                {manaUsed > manaLimit ? `MANA EXCEEDED (${manaUsed}/${manaLimit})` : ctaLabel}
                {manaUsed <= manaLimit && <ArrowRight className="h-4 w-4" />}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onClosePeek}
              className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border-2 border-[#3b2f2f] border-b-4 bg-[#facc15] text-xs font-black text-[#3b2f2f] uppercase transition active:translate-y-0.5"
            >
              BACK TO BATTLE
            </button>
          )}
        </div>
      </div>

      {/* Floating Ghost Tile following pointer while dragging */}
      {drag?.active && getItemDef(drag.item.itemId) && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-50 h-14 w-14 -translate-x-1/2 -translate-y-1/2"
          style={{ left: drag.x, top: drag.y }}
        >
          <ItemTileFace instance={drag.item} isGhost compact />
        </div>
      )}
    </div>
  );
}
