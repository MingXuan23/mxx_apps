import { AlertTriangle, ArrowLeftRight, Droplets, Trash2, X } from 'lucide-react';
import { ITEM_MANA_COST_BY_TIER, RARITY_LABELS, getItemDef } from '../registries';
import { evaluateItemEdges } from '../engine/grid';
import type { GridItemInstance, GridSlotRef } from '../types';
import { CATEGORY_LIGHT_META, EDGE_REQ_COLOR, TIER_INK_TEXT } from './ActiveGridPanel';

export interface ItemActionSheetProps {
  instance: GridItemInstance;
  slot: GridSlotRef;
  activeGrid: (GridItemInstance | null)[][];
  canArrange: boolean;
  canMoveToOtherZone: boolean;
  onSalvage: () => void;
  onQuickMove: () => void;
  onClose: () => void;
}

export function ItemActionSheet({
  instance,
  slot,
  activeGrid,
  canArrange,
  canMoveToOtherZone,
  onSalvage,
  onQuickMove,
  onClose,
}: ItemActionSheetProps) {
  const def = getItemDef(instance.itemId);
  if (!def) return null;
  const cat = CATEGORY_LIGHT_META[def.category];
  const tierInk = TIER_INK_TEXT[def.tier];
  const salvageYield = def.salvageValue * instance.stacks;
  const manaCost = ITEM_MANA_COST_BY_TIER[def.tier];

  const edgeMatches =
    slot.zone === 'active'
      ? new Map(evaluateItemEdges(activeGrid, slot.row, slot.col).map((e) => [e.dir, e.matched]))
      : new Map();

  return (
    <div
      className="absolute inset-0 z-50 flex items-end justify-center overflow-hidden bg-[#3b2f2f]/55 p-2.5 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={`${def.name} details`}
    >
      <div className="max-h-full w-full overflow-y-auto overscroll-contain rounded-3xl border-[3px] border-[#3b2f2f] border-b-[6px] bg-[#fdf6e3] p-3.5 text-[#3b2f2f] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 text-xl font-black shadow-sm ${cat.tile} ${cat.text}`}
            >
              {cat.icon}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className={`truncate text-sm font-black ${tierInk}`}>{def.name}</h3>
                <span
                  className={`rounded-md border border-[#3b2f2f]/30 bg-white px-1.5 py-0.5 text-[9px] font-black ${tierInk}`}
                >
                  T{def.tier} {RARITY_LABELS[def.tier]}
                </span>
                <span className="inline-flex items-center gap-0.5 rounded-md border border-[#0369a1]/40 bg-[#e0f2fe] px-1.5 py-0.5 text-[9px] font-black text-[#0369a1]">
                  <Droplets className="h-2.5 w-2.5" />
                  {manaCost} Mana
                </span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] font-bold text-[#6b5344]">
                <span className={cat.text}>{cat.label}</span>
                <span>·</span>
                <span>{slot.zone === 'active' ? 'Active Grid' : 'Standby Bench'}</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close item sheet"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-[#3b2f2f] bg-[#f5e6c8] text-[#3b2f2f] active:translate-y-0.5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Details */}
        <div className="mt-3 space-y-1.5 rounded-2xl border-2 border-[#3b2f2f]/25 bg-[#f5e6c8] p-2.5 text-xs">
          <p className="font-bold text-[#3b2f2f]">{def.effectSummary}</p>

          {def.passive.rollRange && (
            <p className="text-[11px] font-bold text-[#92400e]">
              Roll Range:{' '}
              <span className="font-mono font-black">
                {def.passive.rollRange.element.toUpperCase()} {def.passive.rollRange.min}–{def.passive.rollRange.max}
              </span>
            </p>
          )}

          {def.special && (
            <p className="text-[11px] font-bold text-[#9d174d]">Special: {def.special.summary}</p>
          )}

          {def.sideEffect && (
            <div className="flex items-start gap-1.5 rounded-lg border border-[#be123c]/40 bg-[#ffe4e6] px-2 py-1.5 text-[10px] font-black text-[#9f1239]">
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
              <span>{def.sideEffect.summary}</span>
            </div>
          )}

          {def.maxStacks && (
            <p className="text-[11px] font-bold text-[#92400e]">
              Stacks: <span className="font-mono font-black">{instance.stacks}/{def.maxStacks}</span>
              {def.stackBonus ? ` · ${def.stackBonus}` : ''}
            </p>
          )}

          {def.edges && def.edges.length > 0 && (
            <div className="space-y-1 pt-1">
              <p className="text-[10px] font-black tracking-wider text-[#6b5344] uppercase">
                Colored Directional Edges
              </p>
              <div className="flex flex-wrap gap-1">
                {def.edges.map((e) => {
                  const matched = edgeMatches.get(e.dir) ?? false;
                  return (
                    <span
                      key={e.dir}
                      className={`inline-flex items-center gap-1 rounded-lg border px-1.5 py-0.5 text-[9px] font-bold ${
                        matched
                          ? 'border-[#166534] bg-[#dcfce7] text-[#14532d]'
                          : 'border-[#3b2f2f]/25 bg-white/80 text-[#3b2f2f]'
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: EDGE_REQ_COLOR[e.requires] }}
                      />
                      {e.dir.toUpperCase()} ({e.requires}): {e.bonusSummary}
                      {matched && ' ✓'}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Actions (Reforge removed; only Move & Sell/Discard) */}
        {canArrange ? (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!canMoveToOtherZone}
              onClick={onQuickMove}
              className="flex h-10 items-center justify-center gap-1.5 rounded-xl border-2 border-[#3b2f2f] border-b-4 bg-[#bae6fd] px-3 text-xs font-black text-[#0c4a6e] transition active:translate-y-0.5 disabled:opacity-45"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              {slot.zone === 'active' ? 'To Standby' : 'To Active'}
            </button>

            <button
              type="button"
              onClick={onSalvage}
              className="flex h-10 items-center justify-center gap-1.5 rounded-xl border-2 border-[#3b2f2f] border-b-4 bg-[#fda4af] px-3 text-xs font-black text-[#881337] transition active:translate-y-0.5"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Sell (+{salvageYield}💎)
            </button>
          </div>
        ) : (
          <p className="mt-3 text-center text-[10px] font-bold text-[#6b5344]">
            View Only during Battle — Arrange or sell when gaining new items.
          </p>
        )}
      </div>
    </div>
  );
}
