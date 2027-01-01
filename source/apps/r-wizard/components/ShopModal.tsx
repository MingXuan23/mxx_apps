import { AlertTriangle, ArrowRight, Check, Droplets, Gem, RefreshCw, Sparkles, Store } from 'lucide-react';
import { ITEM_MANA_COST_BY_TIER, RARITY_LABELS, getItemDef } from '../registries';
import type { PendingShopState, StatRoomUpgrades } from '../types';
import { CATEGORY_LIGHT_META, TIER_INK_TEXT } from './ActiveGridPanel';
import { EDGE_COLORS } from './ItemSelectionModal';

export interface ShopModalProps {
  shop: PendingShopState;
  stones: number;
  stage: number;
  onBuy: (offerUid: string) => void;
  onBuyStat: (stat: keyof StatRoomUpgrades) => void;
  onReroll: () => void;
  onLeave: () => void;
}

export function ShopModal({
  shop,
  stones,
  stage,
  onBuy,
  onBuyStat,
  onReroll,
  onLeave,
}: ShopModalProps) {
  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center overflow-hidden bg-[#3b2f2f]/60 p-2.5 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Stage shop"
    >
      <div className="flex max-h-full w-full flex-col overflow-hidden rounded-3xl border-[3px] border-[#3b2f2f] border-b-[6px] bg-[#f5e6c8] text-[#3b2f2f] shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b-[3px] border-[#3b2f2f] bg-[#fdf6e3] px-3.5 py-2.5 text-[#3b2f2f]">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl border-2 border-[#3b2f2f] bg-[#fde047] text-[#3b2f2f] shadow-sm">
              <Store className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-black text-[#3b2f2f]">Arcane Shop · S{stage}</h2>
              <p className="text-[9px] font-bold text-[#6b5344]">
                {shop.freeFirstItemAvailable
                  ? 'Passive active: 1st item is FREE!'
                  : 'Buy items or upgrade base stats (cap grows each stage)'}
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-1 rounded-full border-2 border-[#3b2f2f] bg-[#cffafe] px-2.5 py-1 text-xs font-black text-[#0e7490]">
            <Gem className="h-3.5 w-3.5" />
            {stones}
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-2.5">
          {/* Items section */}
          {[...shop.items]
            .sort((a, b) => {
              const defA = getItemDef(a.itemId);
              const defB = getItemDef(b.itemId);
              const diff = (defB?.tier ?? 0) - (defA?.tier ?? 0);
              if (diff !== 0) return diff;
              return (defA?.name ?? '').localeCompare(defB?.name ?? '');
            })
            .map((offer) => {
            const def = getItemDef(offer.itemId);
            if (!def) return null;
            const cat = CATEGORY_LIGHT_META[def.category];
            const tierInk = TIER_INK_TEXT[def.tier];
            const isFree = shop.freeFirstItemAvailable;
            const price = isFree ? 0 : offer.costStones;
            const canAfford = !offer.bought && (isFree || stones >= price);
            const manaCost = ITEM_MANA_COST_BY_TIER[def.tier];

            return (
              <button
                key={offer.uid}
                type="button"
                disabled={offer.bought || !canAfford}
                onClick={() => onBuy(offer.uid)}
                className={`flex w-full items-start gap-2.5 rounded-2xl border-2 border-b-4 p-2.5 text-left transition active:translate-y-0.5 disabled:cursor-not-allowed ${cat.card} ${
                  offer.bought ? 'opacity-50' : canAfford ? 'hover:brightness-[0.98]' : 'opacity-65'
                }`}
              >
                <div className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-[#3b2f2f] bg-[#fdf6e3] text-2xl font-black shadow-sm ${cat.text}`}>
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
                    <span className="inline-flex items-center gap-0.5 rounded-md border border-[#0369a1]/40 bg-[#e0f2fe] px-1 py-0.5 text-[8px] font-black text-[#0369a1]">
                      <Droplets className="h-2 w-2" />
                      {manaCost}
                    </span>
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
                </div>
                <span
                  className={`shrink-0 rounded-xl border-2 border-[#3b2f2f] border-b-[3px] px-2.5 py-1.5 text-[10px] font-black uppercase ${
                    offer.bought
                      ? 'bg-[#bbf7d0] text-[#166534]'
                      : isFree
                        ? 'bg-[#4ade80] text-[#14532d]'
                        : 'bg-[#fde047] text-[#3b2f2f]'
                  }`}
                >
                  {offer.bought ? (
                    <span className="inline-flex items-center gap-0.5">
                      <Check className="h-3 w-3" /> Owned
                    </span>
                  ) : isFree ? (
                    'FREE'
                  ) : (
                    `${price}💎`
                  )}
                </span>
              </button>
            );
          })}

          {/* Base Stat Upgrades (max increases after each stage) */}
          <div className="rounded-2xl border-2 border-[#3b2f2f] bg-[#fdf6e3] p-2.5">
            <div className="mb-1.5 flex items-center justify-between px-0.5">
              <span className="inline-flex items-center gap-1 text-[9px] font-black tracking-wider text-[#6d28d9] uppercase">
                <Sparkles className="h-3 w-3" />
                Upgrade Base Stats
              </span>
              <span className="text-[8px] font-bold text-[#6b5344]">
                Stage {stage} cap: {shop.statOptions[0]?.max ?? stage * 2}/stat
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {shop.statOptions.map((opt) => {
                const maxed = opt.used >= opt.max;
                const canAfford = !maxed && stones >= opt.costStones;
                return (
                  <button
                    key={opt.stat}
                    type="button"
                    disabled={maxed || !canAfford}
                    onClick={() => onBuyStat(opt.stat)}
                    className={`flex items-center justify-between rounded-xl border-2 border-b-[3px] px-2 py-1.5 text-left transition active:translate-y-0.5 disabled:opacity-50 ${
                      maxed
                        ? 'border-[#166534] bg-[#dcfce7]'
                        : 'border-[#3b2f2f] bg-[#f5e6c8] hover:bg-[#fef3c7]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-[10px] font-black text-[#3b2f2f]">{opt.label}</div>
                      <div className="text-[8px] font-bold text-[#047857]">
                        {opt.amountLabel} · {opt.used}/{opt.max}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-lg border border-[#3b2f2f]/40 px-1.5 py-0.5 text-[9px] font-black ${
                        maxed
                          ? 'bg-[#bbf7d0] text-[#166534]'
                          : 'bg-[#fde047] text-[#3b2f2f]'
                      }`}
                    >
                      {maxed ? 'MAX' : `${opt.costStones}💎`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 border-t-[3px] border-[#3b2f2f] bg-[#fdf6e3] p-2.5">
          <button
            type="button"
            disabled={stones < shop.rerollCost}
            onClick={onReroll}
            className="flex h-11 shrink-0 items-center justify-center gap-1 rounded-xl border-2 border-[#3b2f2f] border-b-4 bg-[#c4b5fd] px-3 text-[11px] font-black text-[#1e1b4b] transition active:translate-y-0.5 disabled:opacity-45"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reroll {shop.rerollCost}💎
          </button>

          <button
            type="button"
            onClick={onLeave}
            className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border-2 border-[#3b2f2f] border-b-4 bg-[#facc15] text-xs font-black tracking-wider text-[#3b2f2f] uppercase transition active:translate-y-0.5"
          >
            PREP GRID
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
