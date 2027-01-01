import { useState } from 'react';
import { ArrowRight, Dices, Gem, Hammer, Scale, Skull, Sparkles } from 'lucide-react';
import { GRID_SIZE, SPECIAL_ROOMS, STANDBY_SIZE, getItemDef } from '../registries';
import type {
  GridItemInstance,
  GridSlotRef,
  PendingSpecialRoomState,
  StatRoomUpgrades,
} from '../types';
import { CATEGORY_LIGHT_META, TIER_INK_TEXT } from './ActiveGridPanel';

export interface SpecialRoomModalProps {
  room: PendingSpecialRoomState;
  stones: number;
  activeGrid: (GridItemInstance | null)[][];
  standbyGrid: (GridItemInstance | null)[];
  onSpinWheel: () => void;
  onConfirmRoom: () => void;
  onUpgradeStat: (stat: keyof StatRoomUpgrades) => void;
  onAcceptTrade: (offerId: string) => void;
  onStartForge: (slot: GridSlotRef) => void;
  onChooseReplacement: (choiceUid: string) => void;
  onLeave: () => void;
}

export function SpecialRoomModal({
  room,
  stones,
  activeGrid,
  standbyGrid,
  onSpinWheel,
  onConfirmRoom,
  onUpgradeStat,
  onAcceptTrade,
  onStartForge,
  onChooseReplacement,
  onLeave,
}: SpecialRoomModalProps) {
  const [wheelSpinAnim, setWheelSpinAnim] = useState(false);

  const ownedItems: { ref: GridSlotRef; item: GridItemInstance }[] = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const it = activeGrid[r]?.[c];
      if (it) ownedItems.push({ ref: { zone: 'active', row: r, col: c }, item: it });
    }
  }
  for (let i = 0; i < STANDBY_SIZE; i++) {
    const it = standbyGrid[i];
    if (it) ownedItems.push({ ref: { zone: 'standby', index: i }, item: it });
  }

  const activeDef = room.activeRoom
    ? SPECIAL_ROOMS.find((r) => r.id === room.activeRoom) ?? SPECIAL_ROOMS[0]!
    : null;

  const handleSpinClick = () => {
    if (wheelSpinAnim || room.activeRoom !== null) return;
    setWheelSpinAnim(true);
    window.setTimeout(() => {
      setWheelSpinAnim(false);
      onSpinWheel();
    }, 900);
  };

  const tradeOffers = room.tradeOffers.filter((o) =>
    room.activeRoom === 'debuff_altar' ? o.kind === 'debuff_altar' : o.kind === 'stat_trade',
  );

  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center overflow-hidden bg-[#3b2f2f]/60 p-2.5 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Special room"
    >
      <div className="flex max-h-full w-full flex-col overflow-hidden rounded-3xl border-[3px] border-[#3b2f2f] border-b-[6px] bg-[#f5e6c8] text-[#3b2f2f] shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b-[3px] border-[#3b2f2f] bg-[#fdf6e3] px-3.5 py-2.5 text-[#3b2f2f]">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl border-2 border-[#3b2f2f] bg-[#ddd6fe] text-lg shadow-sm">
              {activeDef ? activeDef.icon : '🎡'}
            </span>
            <div>
              <h2 className="text-sm font-black text-[#3b2f2f]">
                {activeDef ? activeDef.name : 'Special Room Wheel'}
              </h2>
              <p className="text-[9px] font-bold text-[#6b5344]">
                {activeDef
                  ? activeDef.subtitle
                  : 'Spin the wheel to decide which room you enter!'}
              </p>
            </div>
          </div>
          <div className="inline-flex items-center gap-1 rounded-full border-2 border-[#3b2f2f] bg-[#cffafe] px-2.5 py-1 text-xs font-black text-[#0e7490]">
            <Gem className="h-3.5 w-3.5" />
            {stones}
          </div>
        </div>

        {/* Spinning Wheel -> Landed Diagram Confirmation (Enter or Skip!) */}
        {!room.activeRoom && room.wheelLandedRoomId ? (
          (() => {
            const landed = SPECIAL_ROOMS.find((r) => r.id === room.wheelLandedRoomId) ?? SPECIAL_ROOMS[0]!;
            return (
              <div className="flex flex-1 flex-col items-center justify-center gap-3.5 p-5 text-center">
                <span className="rounded-full border-2 border-[#3b2f2f] bg-[#fde047] px-3 py-0.5 text-[10px] font-black tracking-wider text-[#3b2f2f] uppercase">
                  Wheel Landed!
                </span>
                <button
                  type="button"
                  onClick={onConfirmRoom}
                  className="flex w-full flex-col items-center gap-2 rounded-2xl border-[3px] border-[#3b2f2f] border-b-[6px] bg-[#ede9fe] p-5 text-[#3b2f2f] transition active:translate-y-0.5"
                >
                  <span className="text-5xl">{landed.icon}</span>
                  <span className="text-lg font-black uppercase text-[#3b2f2f]">{landed.name}</span>
                  <span className="text-xs font-bold text-[#5b21b6]">{landed.subtitle}</span>
                  <span className="mt-2 rounded-xl border-2 border-[#3b2f2f] border-b-[3px] bg-[#4ade80] px-4 py-1.5 text-xs font-black text-[#14532d] uppercase">
                    Tap to Enter Room
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onLeave}
                  className="h-10 w-full rounded-xl border-2 border-[#3b2f2f] border-b-4 bg-[#fdf6e3] text-xs font-black text-[#3b2f2f] uppercase active:translate-y-0.5"
                >
                  Skip Special Room
                </button>
              </div>
            );
          })()
        ) : !room.activeRoom ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 p-5 text-center">
            <div className="relative flex h-48 w-48 items-center justify-center">
              {/* Top pointer */}
              <div className="absolute -top-2 z-20 h-0 w-0 border-x-[10px] border-t-[16px] border-x-transparent border-t-[#3b2f2f] drop-shadow" />
              <div
                className={`relative h-44 w-44 rounded-full border-4 border-[#3b2f2f] shadow-lg transition-transform duration-900 ease-out ${
                  wheelSpinAnim ? 'animate-spin' : ''
                }`}
                style={{
                  background:
                    'conic-gradient(#a78bfa 0deg 90deg, #fbbf24 90deg 180deg, #38bdf8 180deg 270deg, #fb7185 270deg 360deg)',
                }}
              >
                {SPECIAL_ROOMS.map((r, idx) => (
                  <span
                    key={r.id}
                    className="absolute text-xl drop-shadow"
                    style={{
                      top: idx === 0 || idx === 3 ? '20%' : '62%',
                      left: idx === 0 || idx === 1 ? '62%' : '20%',
                    }}
                  >
                    {r.icon}
                  </span>
                ))}
                <div className="absolute inset-14 flex items-center justify-center rounded-full border-[3px] border-[#3b2f2f] bg-[#fdf6e3] text-2xl">
                  <Dices className="h-6 w-6 text-[#3b2f2f]" />
                </div>
              </div>
            </div>

            <div className="grid w-full grid-cols-2 gap-1.5 text-[9px]">
              {SPECIAL_ROOMS.map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl border-2 border-[#3b2f2f] bg-[#fdf6e3] px-2 py-1 text-left"
                >
                  <span className="font-black text-[#3b2f2f]">
                    {r.icon} {r.name}
                  </span>
                </div>
              ))}
            </div>

            <button
              type="button"
              disabled={wheelSpinAnim}
              onClick={handleSpinClick}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 border-[#3b2f2f] border-b-4 bg-[#facc15] text-sm font-black tracking-widest text-[#3b2f2f] uppercase transition active:translate-y-0.5 disabled:opacity-60"
            >
              <Dices className="h-5 w-5" />
              {wheelSpinAnim ? 'SPINNING…' : 'SPIN ROOM WHEEL!'}
            </button>
          </div>
        ) : (
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-3">
            {/* 1. Arcane Shrine (Escalating Costs + Mana Limit) */}
            {room.activeRoom === 'stat_shrine' && (
              <div className="grid grid-cols-2 gap-2">
                {room.statOptions.map((opt) => {
                  const maxed = opt.used >= opt.max;
                  const canAfford = !maxed && stones >= opt.costStones;
                  return (
                    <button
                      key={opt.stat}
                      type="button"
                      disabled={maxed || !canAfford}
                      onClick={() => onUpgradeStat(opt.stat)}
                      className={`flex flex-col items-center justify-between rounded-2xl border-2 border-b-4 p-2.5 text-center transition active:translate-y-0.5 disabled:opacity-50 ${
                        maxed
                          ? 'border-[#166534] bg-[#dcfce7]'
                          : 'border-[#3b2f2f] bg-[#fdf6e3] hover:bg-[#fef3c7]'
                      }`}
                    >
                      <Sparkles className="h-4 w-4 text-[#6d28d9]" />
                      <span className="mt-1 text-xs font-black text-[#3b2f2f]">{opt.label}</span>
                      <span className="text-[10px] font-bold text-[#047857]">
                        {opt.amountLabel}
                      </span>
                      <span className="mt-1 font-mono text-[9px] font-black text-[#6b5344]">
                        {opt.used}/{opt.max} {maxed ? 'MAX' : ''}
                      </span>
                      <span
                        className={`mt-1 rounded-lg border border-[#3b2f2f]/40 px-2 py-0.5 text-[10px] font-black ${
                          maxed ? 'bg-[#bbf7d0] text-[#166534]' : 'bg-[#fde047] text-[#3b2f2f]'
                        }`}
                      >
                        {maxed ? 'MAXED' : `${opt.costStones}💎`}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* 2. Relic Forge (5 replacement choices!) */}
            {room.activeRoom === 'relic_forge' && (
              <div className="space-y-2">
                {room.forgeChoices && room.replacingSlot ? (
                  <>
                    <p className="text-center text-xs font-black text-[#3b2f2f]">
                      Pick 1 of {room.forgeChoices.length} replacements:
                    </p>
                    {[...room.forgeChoices]
                      .sort((a, b) => {
                        const defA = getItemDef(a.itemId);
                        const defB = getItemDef(b.itemId);
                        const diff = (defB?.tier ?? 0) - (defA?.tier ?? 0);
                        if (diff !== 0) return diff;
                        return (defA?.name ?? '').localeCompare(defB?.name ?? '');
                      })
                      .map((c) => {
                      const def = getItemDef(c.itemId);
                      if (!def) return null;
                      const cat = CATEGORY_LIGHT_META[def.category];
                      const tierInk = TIER_INK_TEXT[def.tier];
                      return (
                        <button
                          key={c.uid}
                          type="button"
                          onClick={() => onChooseReplacement(c.uid)}
                          className={`flex w-full items-center gap-2.5 rounded-2xl border-2 border-b-4 p-2.5 text-left transition active:translate-y-0.5 ${cat.card}`}
                        >
                          <span className={`text-2xl font-black ${cat.text}`}>{cat.icon}</span>
                          <div className="min-w-0 flex-1">
                            <div className={`text-xs font-black ${tierInk}`}>
                              {def.name} <span>T{def.tier}</span>
                            </div>
                            <p className="text-[10px] font-bold text-[#3b2f2f]">{def.effectSummary}</p>
                            {def.sideEffect && (
                              <p className="text-[9px] font-bold text-[#9f1239]">
                                {def.sideEffect.summary}
                              </p>
                            )}
                          </div>
                          <span className="rounded-xl border-2 border-[#3b2f2f] border-b-[3px] bg-[#4ade80] px-2.5 py-1 text-[10px] font-black text-[#14532d]">
                            PICK
                          </span>
                        </button>
                      );
                    })}
                  </>
                ) : room.forgeUsed ? (
                  <p className="py-6 text-center text-xs font-bold text-[#6b5344]">
                    Relic Forge already used in this chamber.
                  </p>
                ) : (
                  <>
                    <p className="text-[10px] font-bold text-[#3b2f2f]">
                      Tap an owned item to replace from 5 choices ({room.forgeCostStones}💎):
                    </p>
                    <div className="space-y-1.5">
                      {[...ownedItems]
                        .sort((a, b) => {
                          const defA = getItemDef(a.item.itemId);
                          const defB = getItemDef(b.item.itemId);
                          const diff = (defB?.tier ?? 0) - (defA?.tier ?? 0);
                          if (diff !== 0) return diff;
                          return (defA?.name ?? '').localeCompare(defB?.name ?? '');
                        })
                        .map(({ ref, item }) => {
                        const def = getItemDef(item.itemId);
                        if (!def) return null;
                        const cat = CATEGORY_LIGHT_META[def.category];
                        const tierInk = TIER_INK_TEXT[def.tier];
                        return (
                          <button
                            key={item.uid}
                            type="button"
                            disabled={stones < room.forgeCostStones}
                            onClick={() => onStartForge(ref)}
                            className={`flex w-full items-center gap-2 rounded-xl border-2 border-b-[3px] p-2 text-left transition active:translate-y-0.5 disabled:opacity-45 ${cat.card}`}
                          >
                            <span className={`text-lg font-black ${cat.text}`}>{cat.icon}</span>
                            <div className="min-w-0 flex-1">
                              <span className={`text-[11px] font-black ${tierInk}`}>
                                {def.name}
                              </span>
                              <span className={`ml-1.5 text-[9px] font-bold ${tierInk}`}>
                                T{def.tier}
                              </span>
                              <p className="truncate text-[9px] font-semibold text-[#6b5344]">
                                {def.shortTag}
                              </p>
                            </div>
                            <span className="inline-flex items-center gap-0.5 rounded-lg border-2 border-[#3b2f2f] bg-[#fde047] px-2 py-1 text-[9px] font-black text-[#3b2f2f]">
                              <Hammer className="h-2.5 w-2.5" />
                              {room.forgeCostStones}💎
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* 3. Balance Scales (Stat Trade) & 4. Blood Pact (Debuff Altar) */}
            {(room.activeRoom === 'stat_trade' || room.activeRoom === 'debuff_altar') && (
              <div className="space-y-2">
                {tradeOffers.map((offer) => {
                  const rewardDef = offer.rewardItemId ? getItemDef(offer.rewardItemId) : null;
                  return (
                    <button
                      key={offer.id}
                      type="button"
                      disabled={offer.used}
                      onClick={() => onAcceptTrade(offer.id)}
                      className={`w-full rounded-2xl border-2 border-b-4 p-3 text-left transition active:translate-y-0.5 disabled:opacity-50 ${
                        offer.kind === 'debuff_altar'
                          ? 'border-[#be123c] bg-[#fff1f2]'
                          : 'border-[#0e7490] bg-[#ecfeff]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-black text-[#3b2f2f]">
                          {offer.kind === 'debuff_altar' ? (
                            <Skull className="h-4 w-4 text-[#be123c]" />
                          ) : (
                            <Scale className="h-4 w-4 text-[#0e7490]" />
                          )}
                          {offer.title}
                        </span>
                        <span
                          className={`rounded-lg border border-[#3b2f2f] px-2 py-0.5 text-[9px] font-black ${
                            offer.used
                              ? 'bg-[#e2e8f0] text-[#475569]'
                              : 'bg-[#fde047] text-[#3b2f2f]'
                          }`}
                        >
                          {offer.used ? 'TAKEN' : 'ACCEPT'}
                        </span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] font-black">
                        <span className="text-[#be123c]">{offer.costLabel}</span>
                        <span className="text-[#6b5344]">→</span>
                        <span className="text-[#047857]">
                          {rewardDef ? `${rewardDef.name} (T${rewardDef.tier})` : offer.rewardLabel}
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-[9px] font-bold text-[#6b5344]">
                        {offer.detailLine}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {room.activeRoom && (
          <div className="shrink-0 border-t-[3px] border-[#3b2f2f] bg-[#fdf6e3] p-2.5">
            <button
              type="button"
              onClick={onLeave}
              className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border-2 border-[#3b2f2f] border-b-4 bg-[#facc15] text-xs font-black tracking-wider text-[#3b2f2f] uppercase transition active:translate-y-0.5"
            >
              Continue
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
