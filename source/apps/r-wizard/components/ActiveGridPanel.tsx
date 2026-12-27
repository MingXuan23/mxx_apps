import { Lock } from 'lucide-react';
import {
  GRID_SIZE,
  GRID_UNLOCK_SEQUENCE_0,
  INITIAL_ACTIVE_COORDS_0,
  getItemDef,
} from '../registries';
import { evaluateItemEdges, listActiveEdgeConnections } from '../engine/grid';
import type {
  CategoryWeightBreakdown,
  EdgeDirection,
  EdgeRequirement,
  GridCoord1,
  GridItemInstance,
  GridSlotRef,
  ItemCategory,
  ItemRarity,
  SpellElement,
} from '../types';

export const CATEGORY_META: Record<
  ItemCategory,
  {
    icon: string;
    label: string;
    short: string;
    badge: string;
    border: string;
    bg: string;
    text: string;
    ring: string;
  }
> = {
  fire: {
    icon: '🔥',
    label: 'Fire',
    short: 'FIR',
    badge: 'bg-orange-500/20 border-orange-400/60 text-orange-200',
    border: 'border-orange-500/75',
    bg: 'bg-orange-950/65',
    text: 'text-orange-300',
    ring: 'ring-orange-400/70',
  },
  ice: {
    icon: '❄️',
    label: 'Ice',
    short: 'ICE',
    badge: 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200',
    border: 'border-cyan-400/75',
    bg: 'bg-cyan-950/65',
    text: 'text-cyan-300',
    ring: 'ring-cyan-400/70',
  },
  electric: {
    icon: '⚡',
    label: 'Electric',
    short: 'ELC',
    badge: 'bg-yellow-500/20 border-yellow-400/60 text-yellow-200',
    border: 'border-yellow-400/75',
    bg: 'bg-yellow-950/60',
    text: 'text-yellow-300',
    ring: 'ring-yellow-400/70',
  },
  earth: {
    icon: '🪨',
    label: 'Earth',
    short: 'ERT',
    badge: 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200',
    border: 'border-emerald-400/75',
    bg: 'bg-emerald-950/65',
    text: 'text-emerald-300',
    ring: 'ring-emerald-400/70',
  },
  general: {
    icon: '✦',
    label: 'General',
    short: 'GEN',
    badge: 'bg-violet-500/20 border-violet-400/60 text-violet-200',
    border: 'border-violet-400/75',
    bg: 'bg-violet-950/65',
    text: 'text-violet-300',
    ring: 'ring-violet-400/70',
  },
};

export const CATEGORY_LIGHT_META: Record<
  ItemCategory,
  {
    icon: string;
    label: string;
    badge: string;
    card: string;
    tile: string;
    text: string;
  }
> = {
  fire: {
    icon: '🔥',
    label: 'Fire',
    badge: 'bg-[#ffedd5] border-[#c2410c] text-[#9a3412]',
    card: 'bg-[#fff1e6] border-[#c2410c]',
    tile: 'bg-[#ffedd5] border-[#c2410c]',
    text: 'text-[#c2410c]',
  },
  ice: {
    icon: '❄️',
    label: 'Ice',
    badge: 'bg-[#cffafe] border-[#0e7490] text-[#155e75]',
    card: 'bg-[#ecfeff] border-[#0e7490]',
    tile: 'bg-[#cffafe] border-[#0e7490]',
    text: 'text-[#0e7490]',
  },
  electric: {
    icon: '⚡',
    label: 'Electric',
    badge: 'bg-[#fef9c3] border-[#a16207] text-[#854d0e]',
    card: 'bg-[#fefce8] border-[#a16207]',
    tile: 'bg-[#fef9c3] border-[#a16207]',
    text: 'text-[#a16207]',
  },
  earth: {
    icon: '🪨',
    label: 'Earth',
    badge: 'bg-[#d1fae5] border-[#047857] text-[#065f46]',
    card: 'bg-[#ecfdf5] border-[#047857]',
    tile: 'bg-[#d1fae5] border-[#047857]',
    text: 'text-[#047857]',
  },
  general: {
    icon: '✦',
    label: 'General',
    badge: 'bg-[#ede9fe] border-[#6d28d9] text-[#5b21b6]',
    card: 'bg-[#f5f3ff] border-[#6d28d9]',
    tile: 'bg-[#ede9fe] border-[#6d28d9]',
    text: 'text-[#6d28d9]',
  },
};

export const TIER_INK_TEXT: Record<ItemRarity, string> = {
  1: 'text-[#475569]',
  2: 'text-[#047857]',
  3: 'text-[#0369a1]',
  4: 'text-[#6d28d9]',
  5: 'text-[#b45309]',
};

export const EDGE_REQ_COLOR: Record<EdgeRequirement, string> = {
  fire: '#f97316',
  ice: '#06b6d4',
  electric: '#eab308',
  earth: '#10b981',
  general: '#8b5cf6',
  any: '#475569',
  different: '#ec4899',
};

export const RARITY_STYLE: Record<
  ItemRarity,
  { border: string; bg: string; text: string; dot: string }
> = {
  1: { border: 'border-slate-500/60', bg: 'bg-slate-800/80', text: 'text-slate-200', dot: 'bg-slate-300' },
  2: { border: 'border-emerald-400/65', bg: 'bg-emerald-950/65', text: 'text-emerald-300', dot: 'bg-emerald-400' },
  3: { border: 'border-sky-400/75', bg: 'bg-sky-950/70', text: 'text-sky-300', dot: 'bg-sky-400' },
  4: { border: 'border-purple-400/80', bg: 'bg-purple-950/75', text: 'text-purple-300', dot: 'bg-purple-400' },
  5: {
    border: 'border-amber-300/90 shadow-[0_0_10px_rgba(251,191,36,0.28)]',
    bg: 'bg-amber-950/75',
    text: 'text-amber-300',
    dot: 'bg-amber-300',
  },
};

function getTileUnlockInfo(row: number, col: number): { order: number; isInitial: boolean } {
  const initIdx = INITIAL_ACTIVE_COORDS_0.findIndex(([r, c]) => r === row && c === col);
  if (initIdx >= 0) return { order: initIdx + 1, isInitial: true };
  const seqIdx = GRID_UNLOCK_SEQUENCE_0.findIndex(([r, c]) => r === row && c === col);
  return { order: 10 + (seqIdx >= 0 ? seqIdx : 0), isInitial: false };
}

export interface ItemTileFaceProps {
  instance: GridItemInstance;
  matchedDirs?: ReadonlySet<EdgeDirection>;
  compact?: boolean;
  canMerge?: boolean;
  isGhost?: boolean;
}

export function ItemTileFace({
  instance,
  matchedDirs,
  compact = false,
  canMerge = false,
  isGhost = false,
}: ItemTileFaceProps) {
  const def = getItemDef(instance.itemId);
  if (!def) return null;
  const cat = CATEGORY_LIGHT_META[def.category];
  const tierInk = TIER_INK_TEXT[def.tier];

  return (
    <div
      className={`relative flex h-full w-full flex-col items-center justify-center overflow-hidden rounded-lg border-2 transition ${cat.tile} ${
        canMerge ? 'ring-2 ring-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]' : ''
      } ${isGhost ? 'scale-105 shadow-2xl ring-2 ring-[#f59e0b] opacity-95' : ''}`}
    >
      {/* 0–4 Fixed Colored Directional Edge Bars */}
      {def.edges?.map((edge) => {
        const active = matchedDirs?.has(edge.dir) ?? false;
        const color = EDGE_REQ_COLOR[edge.requires];
        const posCls =
          edge.dir === 'top'
            ? 'top-0 right-1.5 left-1.5 h-[3.5px]'
            : edge.dir === 'bottom'
              ? 'right-1.5 bottom-0 left-1.5 h-[3.5px]'
              : edge.dir === 'left'
                ? 'top-1.5 bottom-1.5 left-0 w-[3.5px]'
                : 'top-1.5 right-0 bottom-1.5 w-[3.5px]';
        return (
          <span
            key={edge.dir}
            aria-hidden="true"
            style={{
              backgroundColor: color,
              boxShadow: active ? `0 0 6px ${color}` : 'none',
              opacity: active ? 1 : 0.45,
            }}
            className={`pointer-events-none absolute z-10 rounded-full transition ${posCls}`}
          />
        );
      })}

      {/* Top-left Tier */}
      <span
        className={`absolute top-1 left-1 flex items-center gap-0.5 text-[7px] font-black leading-none ${tierInk}`}
      >
        T{def.tier}
        {instance.reforged && <span className="text-[#b45309]">+1</span>}
      </span>

      {/* Top-right Stack count */}
      {instance.stacks > 1 && (
        <span className="absolute top-0.5 right-0.5 rounded bg-[#3b2f2f] px-0.5 text-[7px] font-black leading-tight text-[#fef08a]">
          ×{instance.stacks}
        </span>
      )}

      {/* Center icon */}
      <span className={`${cat.text} ${compact ? 'text-[14px] leading-none font-black' : 'text-[15px] leading-none font-black'}`}>
        {cat.icon}
      </span>

      {/* Micro name colored by Tier (T1–T5) */}
      <span className={`mt-0.5 max-w-[90%] truncate text-center text-[7px] font-black leading-none ${tierInk}`}>
        {def.name.split(' ')[0]}
      </span>

      {canMerge && (
        <span className="absolute right-0 bottom-0 left-0 animate-pulse bg-[#16a34a] text-center text-[6px] font-black uppercase text-white">
          MERGE!
        </span>
      )}
    </div>
  );
}

export interface ActiveGridPanelProps {
  activeGrid: (GridItemInstance | null)[][];
  unlockedTileCount: number;
  selectedSlot: GridSlotRef | null;
  draggingSlot?: GridSlotRef | null;
  hoverSlot?: GridSlotRef | null;
  hoverPreviewLinks?: number;
  categoryWeights?: CategoryWeightBreakdown | null;
  showProbabilities?: boolean;
  recentlyUnlockedCoords?: GridCoord1[];
  mergeableItemIds?: ReadonlySet<string>;
  hideSideRails?: boolean;
  readOnly?: boolean;
  onTileClick: (row: number, col: number) => void;
  onSlotPointerDown?: (ref: GridSlotRef, e: React.PointerEvent) => void;
  onToggleProbabilities?: () => void;
}

const ELEMENT_ORDER: readonly SpellElement[] = ['fire', 'ice', 'electric', 'earth', 'general'];

export function ActiveGridPanel({
  activeGrid,
  unlockedTileCount,
  selectedSlot,
  draggingSlot,
  hoverSlot,
  hoverPreviewLinks,
  categoryWeights,
  showProbabilities = true,
  recentlyUnlockedCoords,
  mergeableItemIds,
  hideSideRails = false,
  readOnly = false,
  onTileClick,
  onSlotPointerDown,
  onToggleProbabilities,
}: ActiveGridPanelProps) {
  const recentSet = new Set((recentlyUnlockedCoords ?? []).map(([r, c]) => `${r - 1},${c - 1}`));
  const activeConnections = listActiveEdgeConnections(activeGrid);

  const itemCounts = new Map<string, number>();
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const inst = activeGrid[r]?.[c];
      if (!inst) continue;
      const def = getItemDef(inst.itemId);
      if (def?.maxStacks && inst.stacks < def.maxStacks) {
        itemCounts.set(inst.itemId, (itemCounts.get(inst.itemId) ?? 0) + 1);
      }
    }
  }

  return (
    <div className="flex min-h-0 flex-1 items-center justify-center gap-2 px-2">
      {!hideSideRails && (
        <div className="flex h-full w-14 shrink-0 flex-col justify-center gap-1 py-1">
          <div className="flex items-center justify-between px-0.5">
            <span className="text-[8px] font-black tracking-wider text-slate-400 uppercase">Odds</span>
            {onToggleProbabilities && (
              <button
                type="button"
                onClick={onToggleProbabilities}
                className="text-[8px] font-bold text-violet-300"
              >
                {showProbabilities ? 'Hide' : 'Show'}
              </button>
            )}
          </div>
          {showProbabilities &&
            categoryWeights &&
            ELEMENT_ORDER.map((el) => {
              const pct = Math.round(categoryWeights.probabilities[el] ?? 0);
              const meta = CATEGORY_META[el];
              return (
                <div
                  key={el}
                  className={`flex items-center justify-between rounded-md border px-1 py-0.5 text-[9px] font-bold ${
                    pct > 0 ? meta.badge : 'border-white/5 bg-slate-900/60 text-slate-500'
                  }`}
                >
                  <span className="leading-none">{meta.icon}</span>
                  <span className="font-mono text-[8px] tabular-nums">{pct}%</span>
                </div>
              );
            })}
        </div>
      )}

      {/* Centered 5×5 Active Grid with Colored Edge SVG Links */}
      <div className="relative aspect-square h-full max-h-full max-w-full shrink-0">
        {activeConnections.length > 0 && (
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 z-10 h-full w-full"
            aria-hidden="true"
          >
            {activeConnections.map((link, idx) => (
              <line
                key={idx}
                x1={(link.fromCol + 0.5) * 20}
                y1={(link.fromRow + 0.5) * 20}
                x2={(link.toCol + 0.5) * 20}
                y2={(link.toRow + 0.5) * 20}
                stroke={EDGE_REQ_COLOR[link.requires]}
                strokeWidth="2.6"
                strokeLinecap="round"
                opacity="0.92"
              />
            ))}
          </svg>
        )}

        <div
          role="grid"
          aria-label={`Active 5x5 item grid (${unlockedTileCount} of 25 unlocked)`}
          className="relative z-20 grid h-full w-full grid-cols-5 grid-rows-5 gap-1"
        >
          {Array.from({ length: GRID_SIZE }, (_, r) =>
            Array.from({ length: GRID_SIZE }, (_, c) => {
              const { order } = getTileUnlockInfo(r, c);
              const isUnlocked = order <= unlockedTileCount;
              const instance = activeGrid[r]?.[c] ?? null;
              const isSelected =
                selectedSlot?.zone === 'active' && selectedSlot.row === r && selectedSlot.col === c;
              const isDragging =
                draggingSlot?.zone === 'active' && draggingSlot.row === r && draggingSlot.col === c;
              const isHovered =
                hoverSlot?.zone === 'active' && hoverSlot.row === r && hoverSlot.col === c;
              const isRecentlyUnlocked = recentSet.has(`${r},${c}`);

              if (!isUnlocked) {
                return (
                  <div
                    key={`${r}-${c}`}
                    role="gridcell"
                    aria-disabled="true"
                    data-tile={`${r + 1},${c + 1}`}
                    data-unlocked="false"
                    className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#b09a7a] bg-[#e8d6b3]/70 text-[#8a7254] select-none"
                  >
                    <Lock className="h-2.5 w-2.5 opacity-70" />
                    <span className="mt-0.5 font-mono text-[7px] font-bold leading-none">
                      #{order}
                    </span>
                  </div>
                );
              }

              const matchedDirs = new Set<EdgeDirection>(
                evaluateItemEdges(activeGrid, r, c)
                  .filter((e) => e.matched)
                  .map((e) => e.dir),
              );
              const itemDef = instance ? getItemDef(instance.itemId) : null;
              const isMergeCandidate = Boolean(
                instance &&
                  itemDef?.maxStacks &&
                  instance.stacks < itemDef.maxStacks &&
                  ((mergeableItemIds?.has(instance.itemId) ?? false) ||
                    (itemCounts.get(instance.itemId) ?? 0) >= 2),
              );

              return (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  role="gridcell"
                  data-drop-zone="active"
                  data-drop-row={r}
                  data-drop-col={c}
                  data-tile={`${r + 1},${c + 1}`}
                  data-unlocked="true"
                  aria-label={
                    itemDef
                      ? `Active [${r + 1},${c + 1}]: ${itemDef.name}`
                      : `Empty active [${r + 1},${c + 1}]`
                  }
                  onPointerDown={(e) => {
                    if (!readOnly && instance && onSlotPointerDown) {
                      onSlotPointerDown({ zone: 'active', row: r, col: c }, e);
                    }
                  }}
                  onClick={() => onTileClick(r, c)}
                  className={`relative h-full w-full touch-none rounded-lg transition focus:outline-none ${
                    isDragging
                      ? 'opacity-30 scale-95'
                      : isHovered
                        ? 'z-30 ring-2 ring-[#16a34a] bg-[#dcfce7] scale-[1.04]'
                        : isSelected
                          ? 'z-10 ring-2 ring-[#f59e0b] ring-offset-1 ring-offset-[#fdf6e3]'
                          : isRecentlyUnlocked
                            ? 'ring-2 ring-[#10b981]'
                            : ''
                  } ${
                    !instance
                      ? 'border border-[#c7b192] bg-[#f7ebd4] hover:border-[#7c3aed]'
                      : ''
                  }`}
                >
                  {instance ? (
                    <ItemTileFace
                      instance={instance}
                      matchedDirs={matchedDirs}
                      canMerge={isMergeCandidate}
                      compact
                    />
                  ) : (
                    <span className="text-[10px] font-bold text-[#b09a7a]">·</span>
                  )}

                  {isHovered && typeof hoverPreviewLinks === 'number' && hoverPreviewLinks > 0 && (
                    <span className="pointer-events-none absolute -top-2 left-1/2 z-40 -translate-x-1/2 rounded-full border border-[#3b2f2f] bg-[#4ade80] px-1 text-[7px] font-black text-[#14532d] shadow">
                      +{hoverPreviewLinks}🔗
                    </span>
                  )}
                </button>
              );
            }),
          )}
        </div>
      </div>
    </div>
  );
}
