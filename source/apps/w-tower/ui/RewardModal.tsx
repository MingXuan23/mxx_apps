import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Sparkles } from 'lucide-react';
import { RELIC_DEFS, STONE_META, TOWER_SIDES } from '../engine/constants';
import { listSpendableStones } from '../engine/challenges';
import { MAGIC_BOOK_MAP } from '../engine/magicBooks';
import type { GameState, TowerSide } from '../engine/types';
import { StoneSprite } from './StoneSprite';

interface RewardModalProps {
  state: GameState;
  onSelectReward: (optionId: string, spendStoneId?: string, wizSide?: TowerSide) => void;
  onConfirmReplaceBook: (replaceSlotIndex: number) => void;
  onCancelReplaceBook: () => void;
  onPickTower2Side: (side: 'left' | 'right') => void;
}

export function RewardModal({
  state,
  onSelectReward,
  onConfirmReplaceBook,
  onCancelReplaceBook,
  onPickTower2Side,
}: RewardModalProps) {
  const [confirmSlot, setConfirmSlot] = useState<number | null>(null);
  const unlockedSides = TOWER_SIDES.filter((s) => state.towers[s].unlocked);
  const [wizSide, setWizSide] = useState<TowerSide>('center');

  const spendable = useMemo(
    () => (state.phase === 'reward' ? listSpendableStones(state) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.phase, state.wave, state.rewardOptions.length],
  );
  const [costStoneId, setCostStoneId] = useState<string | undefined>(undefined);

  useEffect(() => {
    setConfirmSlot(null);
    if (state.phase === 'reward') {
      setCostStoneId(spendable[0]?.stone.id);
      if (!state.towers[wizSide]?.unlocked) {
        setWizSide(unlockedSides[0] ?? 'center');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.pendingBookReplaceId, state.phase, spendable.length]);

  if (state.phase === 'tower-pick') {
    return (
      <div
        role="dialog"
        aria-label="Choose Tower 2 placement"
        className="absolute inset-0 z-40 flex max-h-full items-center overflow-y-auto overscroll-contain bg-slate-950/85 p-4 backdrop-blur-sm"
      >
        <div className="mx-auto my-auto w-full max-w-xs rounded-2xl border border-amber-400/50 bg-slate-900 p-4 text-center shadow-2xl">
          <h2 className="text-base font-black text-amber-300">Tower 2!</h2>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onPickTower2Side('left')}
              className="rounded-xl border border-indigo-400/60 bg-indigo-500/20 px-3 py-4 text-sm font-black text-indigo-100 transition hover:bg-indigo-500/35 active:scale-95"
            >
              ⬅ Left
            </button>
            <button
              type="button"
              onClick={() => onPickTower2Side('right')}
              className="rounded-xl border border-indigo-400/60 bg-indigo-500/20 px-3 py-4 text-sm font-black text-indigo-100 transition hover:bg-indigo-500/35 active:scale-95"
            >
              Right ➡
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (state.phase !== 'reward') return null;

  // 2-Step Magic Book Replacement Flow
  if (state.pendingBookReplaceId) {
    const incoming = MAGIC_BOOK_MAP[state.pendingBookReplaceId];
    const targetEq = confirmSlot !== null ? state.equippedBooks[confirmSlot] : null;
    const targetDef = targetEq ? MAGIC_BOOK_MAP[targetEq.bookId] : null;

    return (
      <div
        role="dialog"
        aria-label="Replace Magic Book"
        className="absolute inset-0 z-40 flex max-h-full items-center overflow-y-auto overscroll-contain bg-slate-950/90 p-3 backdrop-blur-sm"
      >
        <div className="mx-auto my-auto w-full max-w-xs rounded-2xl border border-rose-400/60 bg-slate-900 p-4 shadow-2xl">
          {confirmSlot !== null && targetEq && targetDef ? (
            <div className="text-center">
              <AlertTriangle className="mx-auto h-8 w-8 text-rose-400" />
              <h2 className="mt-1.5 text-sm font-black text-rose-300 uppercase">
                Replace {targetDef.name} Lv{targetEq.level}?
              </h2>
              <p className="mt-1.5 rounded-lg border border-rose-500/40 bg-rose-950/50 p-2 text-[10px] font-bold text-rose-200">
                Lv{targetEq.level} · {targetEq.castsAtCurrentLevel}/3 · {targetEq.storedCharges}/3 charges will be lost!
              </p>
              <div className="mt-3.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmSlot(null)}
                  className="rounded-xl border border-slate-700 bg-slate-800 py-2 text-xs font-black text-slate-200 active:scale-95"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => onConfirmReplaceBook(confirmSlot)}
                  className="rounded-xl bg-rose-500 py-2 text-xs font-black text-white shadow active:scale-95"
                >
                  Confirm
                </button>
              </div>
            </div>
          ) : (
            <div>
              <h2 className="text-center text-sm font-black text-amber-300 uppercase">
                3/3 Full — Replace Book
              </h2>
              {incoming && (
                <div className="mt-2 rounded-xl border border-amber-400/40 bg-slate-950/70 p-2 text-center text-[10px] font-black text-white">
                  + {incoming.name}
                </div>
              )}
              <div className="mt-2.5 flex flex-col gap-2">
                {state.equippedBooks.map((eq, idx) => {
                  if (!eq) return null;
                  const def = MAGIC_BOOK_MAP[eq.bookId];
                  if (!def) return null;
                  return (
                    <button
                      key={`${eq.bookId}-${idx}`}
                      type="button"
                      onClick={() => setConfirmSlot(idx)}
                      style={{ borderColor: `${def.color}88` }}
                      className="flex items-center justify-between rounded-xl border-2 bg-slate-800/85 p-2.5 text-left transition hover:bg-slate-800 active:scale-[0.98]"
                    >
                      <div>
                        <div className="text-xs font-black text-white">
                          {def.name} <span className="text-amber-300">Lv{eq.level}</span>
                        </div>
                        <div className="font-mono text-[9px] text-slate-300">
                          {eq.storedCharges}/3 · {eq.castsAtCurrentLevel}/3
                        </div>
                      </div>
                      <span className="rounded bg-rose-500/25 px-2 py-0.5 text-[9px] font-black text-rose-200">
                        Swap
                      </span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={onCancelReplaceBook}
                className="mt-3 w-full rounded-xl border border-slate-700 bg-slate-800 py-2 text-xs font-black text-slate-300 active:scale-95"
              >
                Skip
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  const hasCostOption = state.rewardOptions.some((o) => o.requiresStoneCost);
  const activeCostStone =
    spendable.find((s) => s.stone.id === costStoneId)?.stone ?? spendable[0]?.stone ?? null;

  return (
    <div
      role="dialog"
      aria-label="Choose an upgrade reward"
      className="absolute inset-0 z-40 flex max-h-full items-center overflow-y-auto overscroll-contain bg-slate-950/88 p-3 backdrop-blur-sm"
    >
      <div className="mx-auto my-auto w-full max-w-xs rounded-2xl border border-amber-400/50 bg-slate-900 p-3.5 shadow-2xl">
        <div className="flex items-center justify-center gap-1.5 text-amber-300">
          <Sparkles className="h-4 w-4" />
          <h2 className="text-sm font-black tracking-wide uppercase">Upgrade</h2>
        </div>

        {state.newlyUnlockedStone && (
          <div className="mt-2 flex items-center gap-2 rounded-xl border border-emerald-400/60 bg-emerald-950/55 px-2.5 py-1.5">
            <StoneSprite type={state.newlyUnlockedStone} tier={1} size={24} />
            <div className="min-w-0 flex-1 text-left">
              <span className="rounded bg-emerald-400/25 px-1 py-0.5 text-[8px] font-black text-emerald-300 uppercase">
                +NEW T1
              </span>{' '}
              <span className="text-xs font-black text-white">
                {STONE_META[state.newlyUnlockedStone].name}
              </span>
            </div>
          </div>
        )}

        {/* Initial Stone Cost Selector (required for Stone / Magic Book unlock & upgrade!) */}
        {hasCostOption && (
          <div className="mt-2.5 rounded-xl border border-slate-800 bg-slate-950/75 p-2">
            <div className="text-[8px] font-black tracking-wider text-amber-200 uppercase">
              Stone/Book Cost (Pick 1 Stone to Spend)
            </div>
            {spendable.length === 0 ? (
              <div className="mt-1 text-[9px] font-bold text-rose-300">
                0 unlocked stones (Unlock 🔒 or pick FREE stat)
              </div>
            ) : (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {spendable.slice(0, 8).map((ref) => {
                  const active = (costStoneId ?? spendable[0]?.stone.id) === ref.stone.id;
                  return (
                    <button
                      key={ref.refId}
                      type="button"
                      onClick={() => setCostStoneId(ref.stone.id)}
                      className={`flex h-8 w-8 items-center justify-center rounded-lg border-2 transition ${
                        active
                          ? 'border-amber-400 bg-amber-500/25'
                          : 'border-slate-800 bg-slate-900 opacity-70 hover:opacity-100'
                      }`}
                    >
                      <StoneSprite type={ref.stone.type} tier={ref.stone.tier} size={20} />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Independent Wizard Target Selector when 2+ Wizards unlocked */}
        {unlockedSides.length >= 2 && (
          <div className="mt-2 flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-950/60 p-1">
            {unlockedSides.map((side) => {
              const label = side === 'center' ? 'MID' : side === 'left' ? 'L' : 'R';
              return (
                <button
                  key={side}
                  type="button"
                  onClick={() => setWizSide(side)}
                  className={`flex-1 rounded-lg py-0.5 font-mono text-[9px] font-black transition ${
                    wizSide === side ? 'bg-indigo-500 text-white' : 'text-slate-400'
                  }`}
                >
                  {label} L{state.towers[side].upgrades.level}
                </button>
              );
            })}
          </div>
        )}

        <div className="mt-2.5 flex flex-col gap-2">
          {state.rewardOptions.map((opt) => {
            const relic = opt.relicId ? RELIC_DEFS[opt.relicId] : null;
            const cantAfford = Boolean(opt.requiresStoneCost && !activeCostStone);
            return (
              <button
                key={opt.id}
                type="button"
                disabled={cantAfford}
                onClick={() =>
                  onSelectReward(
                    opt.id,
                    opt.requiresStoneCost ? activeCostStone?.id : undefined,
                    wizSide,
                  )
                }
                style={{ borderColor: cantAfford ? '#334155' : `${opt.accentColor}99` }}
                className={`flex items-center gap-2.5 rounded-xl border-2 bg-slate-800/85 p-2.5 text-left transition ${
                  cantAfford ? 'opacity-45 grayscale' : 'hover:bg-slate-800 active:scale-[0.98]'
                }`}
              >
                {opt.stoneType ? (
                  <StoneSprite type={opt.stoneType} tier={opt.nextTier ?? 1} size={28} />
                ) : relic ? (
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/25 text-lg shadow"
                    style={{ backgroundColor: `${relic.color}33` }}
                  >
                    {relic.icon}
                  </span>
                ) : (
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-sm font-black text-slate-950"
                    style={{ backgroundColor: opt.accentColor }}
                  >
                    {opt.kind === 'upgrade-pointers' ? '◎' : opt.kind === 'bonus-wall' ? '🛡' : '⚔'}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="truncate text-xs font-black text-white">{opt.title}</span>
                    {opt.requiresStoneCost ? (
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-rose-950/90 px-1.5 py-0.5 font-mono text-[8px] font-black text-rose-200 ring-1 ring-rose-400/50">
                        -1
                        {activeCostStone && (
                          <StoneSprite type={activeCostStone.type} size={11} />
                        )}
                      </span>
                    ) : (
                      <span
                        className="shrink-0 rounded px-1.5 py-0.5 text-[8px] font-black text-slate-950 uppercase"
                        style={{ backgroundColor: opt.accentColor }}
                      >
                        {opt.badgeText ?? 'FREE'}
                      </span>
                    )}
                  </div>
                  {opt.recipeStones && opt.recipeStones.length > 0 && (
                    <div className="mt-1 flex items-center gap-0.5">
                      {opt.recipeStones.map((rs, idx) => (
                        <StoneSprite key={`${opt.id}-${rs}-${idx}`} type={rs} size={13} />
                      ))}
                    </div>
                  )}
                  <div className="mt-0.5 text-[10px] leading-snug text-slate-300">
                    {opt.subtitle}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
