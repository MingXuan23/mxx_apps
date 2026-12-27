import {
  AlertTriangle,
  ArrowRight,
  Check,
  Droplets,
  Gem,
  Grid2x2Plus,
  Heart,
  Sparkles,
} from 'lucide-react';
import {
  ITEM_MANA_COST_BY_TIER,
  OVERLOAD_MANA_LIMIT_GAIN,
  RARITY_LABELS,
  getItemDef,
  getLuckTierOdds,
} from '../registries';
import type { EdgeRequirement, PendingItemSelectionState } from '../types';
import { CATEGORY_LIGHT_META, TIER_INK_TEXT } from './ActiveGridPanel';

export const EDGE_COLORS: Record<EdgeRequirement, string> = {
  fire: '#f97316',
  ice: '#06b6d4',
  electric: '#eab308',
  earth: '#10b981',
  general: '#8b5cf6',
  any: '#475569',
  different: '#ec4899',
};

const NEW_ITEM_FRAME_STYLE: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: 'border-[3px] border-b-[5px] border-[#111827]',
  2: 'border-[3px] border-b-[5px] border-[#111827]',
  3: 'border-[3px] border-b-[5px] border-[#0284c7] ring-2 ring-[#38bdf8]/45',
  4: 'border-[3px] border-b-[5px] border-[#7c3aed] ring-2 ring-[#a78bfa]/50',
  5: 'border-[3px] border-b-[5px] border-[#d97706] ring-2 ring-[#fbbf24]/60',
};

export interface ItemSelectionModalProps {
  selection: PendingItemSelectionState;
  stones: number;
  luck: number;
  overloadCount: number;
  totalOwnedItems: number;
  maxTotalSlots: number;
  ownedItemCounts: ReadonlyMap<string, number>;
  onPickOption: (optionUid: string) => void;
  onFinish: () => void;
  onPickStarter?: (itemId: string) => void;
}

export function ItemSelectionModal({
  selection,
  stones,
  luck,
  overloadCount,
  totalOwnedItems,
  maxTotalSlots,
  ownedItemCounts,
  onPickOption,
  onFinish,
  onPickStarter,
}: ItemSelectionModalProps) {
  const isStarter = selection.source === 'starter';
  const odds = getLuckTierOdds(luck);

  return (
    <div
      className={`absolute inset-0 z-40 flex justify-center overflow-hidden p-2.5 backdrop-blur-[2px] ${
        isStarter ? 'items-end bg-[#3b2f2f]/45' : 'items-center bg-[#3b2f2f]/60'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={isStarter ? 'Choose Your Magic' : 'Tap Any Card to Select'}
    >
      <div className="flex max-h-full w-full flex-col overflow-hidden rounded-3xl border-[3px] border-[#3b2f2f] border-b-[6px] bg-[#f5e6c8] text-[#3b2f2f] shadow-2xl">
        {/* Header */}
        <div className="shrink-0 border-b-[3px] border-[#3b2f2f] bg-[#fdf6e3] px-3.5 py-2.5 text-center text-[#3b2f2f]">
          <div className="mx-auto inline-flex items-center gap-1 rounded-full border-2 border-[#3b2f2f] bg-[#fde047] px-2.5 py-0.5 text-[10px] font-black tracking-wider text-[#3b2f2f] uppercase">
            <Sparkles className="h-3 w-3" />
            {isStarter
              ? 'Starter Relic'
              : selection.source === 'overload'
                ? `Overload Lv.${overloadCount} · +${OVERLOAD_MANA_LIMIT_GAIN} Mana · +20% HP!`
                : 'Wave Cleared!'}
          </div>
          <h2 className="mt-1 text-base font-black text-[#3b2f2f]">
            {isStarter ? 'Choose Your Magic' : 'Tap Any Card to Select'}
          </h2>
          {!isStarter && (
            <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1.5 text-[9px] font-black">
              <span className="inline-flex items-center gap-0.5 rounded-full border-2 border-[#3b2f2f] bg-[#cffafe] px-2 py-0.5 text-[#0e7490]">
                <Gem className="h-2.5 w-2.5" />
                {stones}
              </span>
              <span className="inline-flex items-center gap-0.5 rounded-full border-2 border-[#3b2f2f] bg-[#ede9fe] px-2 py-0.5 text-[#5b21b6]">
                🎒 {totalOwnedItems}/{maxTotalSlots}
              </span>
              {selection.stonesAwarded && selection.stonesAwarded > 0 ? (
                <span className="rounded-full border-2 border-[#3b2f2f] bg-[#fef08a] px-2 py-0.5 text-[#854d0e]">
                  +{selection.stonesAwarded}💎
                </span>
              ) : null}
              {selection.gridTilesUnlocked && selection.gridTilesUnlocked > 0 ? (
                <span className="inline-flex items-center gap-0.5 rounded-full border-2 border-[#3b2f2f] bg-[#bbf7d0] px-2 py-0.5 text-[#166534]">
                  <Grid2x2Plus className="h-2.5 w-2.5" />+{selection.gridTilesUnlocked} Tiles
                </span>
              ) : null}
              {selection.healedHp && selection.healedHp > 0 ? (
                <span className="inline-flex items-center gap-0.5 rounded-full border-2 border-[#3b2f2f] bg-[#fecdd3] px-2 py-0.5 text-[#9f1239]">
                  <Heart className="h-2.5 w-2.5" />+{selection.healedHp} HP
                </span>
              ) : null}
              <span className="w-full text-[8px] font-bold text-[#6b5344]">
                Luck {luck}: T1 {odds[1]}% · T2 {odds[2]}% · T3 {odds[3]}% · T4 {odds[4]}% · T5 {odds[5]}%
              </span>
            </div>
          )}
        </div>

        {/* Entire Card Is Clickable */}
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-2.5">
          {[...selection.options]
            .sort((a, b) => {
              const defA = getItemDef(a.itemId);
              const defB = getItemDef(b.itemId);
              const diff = (defB?.tier ?? 0) - (defA?.tier ?? 0);
              if (diff !== 0) return diff;
              return (defA?.name ?? '').localeCompare(defB?.name ?? '');
            })
            .map((opt, idx) => {
            const def = getItemDef(opt.itemId);
            if (!def) return null;
            const cat = CATEGORY_LIGHT_META[def.category];
            const tierInk = TIER_INK_TEXT[def.tier];
            const manaCost = ITEM_MANA_COST_BY_TIER[def.tier];
            const isFree = isStarter || selection.freePicksRemaining > 0;
            const price = isFree ? 0 : opt.costStones;
            const canSelect = !opt.picked && (isFree || stones >= price);
            const ownedCount = ownedItemCounts.get(def.id) ?? 0;
            const isNew = ownedCount === 0;
            const frameCls = isNew ? NEW_ITEM_FRAME_STYLE[def.tier] : `border-2 border-b-4 ${cat.card.split(' ')[1] ?? 'border-[#3b2f2f]'}`;
            const bgCls = cat.card.split(' ')[0] ?? 'bg-[#fdf6e3]';

            return (
              <button
                key={opt.uid}
                type="button"
                data-draft-index={idx}
                disabled={!canSelect}
                onClick={() =>
                  isStarter && onPickStarter ? onPickStarter(def.id) : onPickOption(opt.uid)
                }
                className={`w-full rounded-2xl p-2.5 text-left transition active:translate-y-0.5 disabled:cursor-not-allowed ${bgCls} ${frameCls} ${
                  opt.picked ? 'opacity-75' : canSelect ? 'hover:brightness-[0.98]' : 'opacity-65'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {/* Cute icon tile with colored directional edge bars */}
                  <div className={`relative flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border-2 border-[#3b2f2f] bg-[#fdf6e3] text-2xl font-black shadow-sm ${cat.text}`}>
                    {cat.icon}
                    {def.edges?.map((edge) => (
                      <span
                        key={edge.dir}
                        style={{ backgroundColor: EDGE_COLORS[edge.requires] }}
                        className={`absolute rounded-full ${
                          edge.dir === 'top'
                            ? 'top-0 right-1.5 left-1.5 h-1'
                            : edge.dir === 'bottom'
                              ? 'right-1.5 bottom-0 left-1.5 h-1'
                              : edge.dir === 'left'
                                ? 'top-1.5 bottom-1.5 left-0 w-1'
                                : 'top-1.5 right-0 bottom-1.5 w-1'
                        }`}
                      />
                    ))}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className={`text-xs font-black ${tierInk}`}>{def.name}</span>
                      <span
                        className={`rounded-md border border-[#3b2f2f]/30 bg-white/80 px-1 py-0.5 text-[8px] font-black ${tierInk}`}
                      >
                        T{def.tier} {RARITY_LABELS[def.tier]}
                      </span>
                      {isNew ? (
                        <span
                          className={`rounded-md border px-1 py-0.5 text-[8px] font-black uppercase ${
                            def.tier === 5
                              ? 'border-[#b45309] bg-[#fef08a] text-[#92400e]'
                              : def.tier === 4
                                ? 'border-[#6d28d9] bg-[#ede9fe] text-[#5b21b6]'
                                : def.tier === 3
                                  ? 'border-[#0284c7] bg-[#e0f2fe] text-[#0369a1]'
                                  : 'border-[#111827] bg-[#111827] text-white'
                          }`}
                        >
                          NEW
                        </span>
                      ) : (
                        <span className="rounded-md border border-[#3b2f2f]/30 bg-[#f5e6c8] px-1 py-0.5 text-[8px] font-black text-[#6b5344]">
                          ×{ownedCount}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-0.5 rounded-md border border-[#0369a1]/40 bg-[#e0f2fe] px-1 py-0.5 text-[8px] font-black text-[#0369a1]">
                        <Droplets className="h-2 w-2" />
                        {manaCost}
                      </span>
                      {def.passive.rollRange && (
                        <span className="rounded-md border border-[#b45309]/40 bg-[#fef3c7] px-1 py-0.5 text-[8px] font-black text-[#92400e]">
                          {def.passive.rollRange.element.toUpperCase()} {def.passive.rollRange.min}–{def.passive.rollRange.max}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[10px] font-bold text-[#3b2f2f]">
                      {def.effectSummary}
                    </p>
                    {def.sideEffect && (
                      <p className="mt-0.5 inline-flex items-center gap-1 rounded-md border border-[#be123c]/40 bg-[#ffe4e6] px-1.5 py-0.5 text-[8px] font-black text-[#9f1239]">
                        <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                        {def.sideEffect.summary}
                      </p>
                    )}
                    {def.edges && def.edges.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {def.edges.map((e) => (
                          <span
                            key={e.dir}
                            className="inline-flex items-center gap-1 rounded-md border border-[#3b2f2f]/25 bg-white/80 px-1.5 py-0.5 text-[8px] font-bold text-[#3b2f2f]"
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: EDGE_COLORS[e.requires] }}
                            />
                            {e.dir.toUpperCase()}: {e.bonusSummary}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <span
                    className={`shrink-0 rounded-xl border-2 border-[#3b2f2f] border-b-[3px] px-2.5 py-1.5 text-[10px] font-black uppercase ${
                      opt.picked
                        ? 'bg-[#bbf7d0] text-[#166534]'
                        : isFree
                          ? 'bg-[#4ade80] text-[#14532d]'
                          : 'bg-[#fde047] text-[#3b2f2f]'
                    }`}
                  >
                    {opt.picked ? (
                      <span className="inline-flex items-center gap-0.5">
                        <Check className="h-3 w-3" /> Taken
                      </span>
                    ) : isFree ? (
                      'FREE'
                    ) : (
                      `${price}💎`
                    )}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Footer — solid beveled cartoon button */}
        {!isStarter && (() => {
          const isBagFull = totalOwnedItems >= maxTotalSlots;
          const mustPick = selection.picksTaken < 1 && selection.freePicksRemaining > 0 && !isBagFull;
          return (
            <div className="shrink-0 border-t-[3px] border-[#3b2f2f] bg-[#fdf6e3] p-2.5">
              <button
                type="button"
                disabled={mustPick}
                onClick={onFinish}
                className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border-2 border-[#3b2f2f] border-b-4 bg-[#facc15] text-xs font-black tracking-wider text-[#3b2f2f] uppercase transition active:translate-y-0.5 disabled:opacity-45"
              >
                {isBagFull && selection.picksTaken < 1
                  ? 'Bag Full — Skip to Prep'
                  : 'Arrange Items (Prep)'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          );
        })()}
      </div>
    </div>
  );
}
