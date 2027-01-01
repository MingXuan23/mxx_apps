import { BookOpen } from 'lucide-react';
import {
  BOOK_CASTS_TO_UPGRADE,
  MAX_BOOK_CHARGES,
  MAX_BOOK_LEVEL,
} from '../engine/constants';
import {
  canCollectMagicBook,
  canUpgradeMagicBook,
  MAGIC_BOOK_MAP,
} from '../engine/magicBooks';
import type { GameState } from '../engine/types';
import { StoneSprite } from './StoneSprite';

interface MagicBookBarProps {
  state: GameState;
  onCollectBook: (slotIdx: number) => void;
  onCastBook: (slotIdx: number) => void;
  onUpgradeBook: (slotIdx: number) => void;
  onToggleBookAuto: (slotIdx: number) => void;
}

export function MagicBookBar({
  state,
  onCollectBook,
  onCastBook,
  onUpgradeBook,
  onToggleBookAuto,
}: MagicBookBarProps) {
  return (
    <section
      aria-label="Magic Books Dock"
      className="grid w-full shrink-0 grid-cols-3 gap-1 border-b border-amber-500/20 bg-[#100c1e] px-1.5 py-1 select-none"
    >
      {Array.from({ length: 3 }, (_, idx) => {
        const eq = state.equippedBooks[idx];
        if (!eq) {
          return (
            <div
              key={idx}
              className="flex h-[58px] flex-col items-center justify-center rounded-lg border border-dashed border-slate-800 bg-slate-950/60 px-1 text-center"
            >
              <BookOpen className="h-3 w-3 text-slate-600" />
              <span className="mt-0.5 font-mono text-[8px] font-bold text-slate-600 uppercase">
                Book {idx + 1}
              </span>
            </div>
          );
        }

        const def = MAGIC_BOOK_MAP[eq.bookId];
        if (!def) return null;

        const canCollect = canCollectMagicBook(state, idx);
        const canUpgrade = canUpgradeMagicBook(state, idx);
        const onCd = eq.cooldown > 0;
        const canCast = eq.storedCharges > 0 && !onCd;

        return (
          <div
            key={`${eq.bookId}-${idx}`}
            style={{ borderColor: `${def.color}88` }}
            className="flex h-[58px] min-w-0 flex-col justify-between rounded-lg border bg-slate-900/90 px-1.5 py-1 shadow-inner"
          >
            {/* Row 1: Name + Lv1..5 + Endless Auto toggle */}
            <div className="flex items-center justify-between gap-0.5">
              <span className="truncate text-[8px] leading-none font-black text-white">
                {def.name}
              </span>
              <div className="flex shrink-0 items-center gap-0.5">
                {state.isEndless && (
                  <button
                    type="button"
                    onClick={() => onToggleBookAuto(idx)}
                    title="Auto-collect unlocked T_Lv+ stones from rings"
                    className={`rounded px-1 py-0.5 font-mono text-[7px] leading-none font-black transition ${
                      eq.autoCollect
                        ? 'bg-emerald-400 text-slate-950'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    A
                  </button>
                )}
                <span
                  style={{ backgroundColor: def.color }}
                  className="rounded px-1 py-0.5 font-mono text-[7px] leading-none font-black text-slate-950"
                >
                  L{eq.level}
                </span>
              </div>
            </div>

            {/* Row 2: Required Stone Icons (Tier >= Lv) + Upgrade Progress Dots (0..3) */}
            <div className="flex items-center justify-between gap-1">
              <div className="flex min-w-0 items-center gap-0.5 overflow-hidden">
                {def.pattern ? (
                  def.pattern.map((st, sIdx) => (
                    <StoneSprite key={`${st}-${sIdx}`} type={st} size={11} />
                  ))
                ) : (
                  <span className="font-mono text-[7px] font-bold text-rose-300">AABBC</span>
                )}
                {eq.level > 1 && (
                  <span className="shrink-0 font-mono text-[7px] font-black text-amber-300">
                    T{eq.level}+
                  </span>
                )}
              </div>

              {/* 3-cast progress dots toward Upgrade */}
              {eq.level < MAX_BOOK_LEVEL && (
                <div className="flex shrink-0 items-center gap-0.5" title={`Casts: ${eq.castsAtCurrentLevel}/${BOOK_CASTS_TO_UPGRADE} to Upgrade`}>
                  {Array.from({ length: BOOK_CASTS_TO_UPGRADE }, (_, dIdx) => (
                    <span
                      key={dIdx}
                      className={`h-1.5 w-1.5 rounded-full ${
                        dIdx < eq.castsAtCurrentLevel ? 'bg-amber-400' : 'bg-slate-700'
                      }`}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Row 3: Collect ("Merge" from ring) + Cast / Upgrade Button */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={!canCollect}
                onClick={() => onCollectBook(idx)}
                data-testid={`book-${idx}-collect`}
                aria-label={`Collect stones for ${def.name}`}
                className={`rounded px-1.5 py-0.5 font-mono text-[7px] leading-none font-black transition active:scale-95 ${
                  canCollect
                    ? 'animate-pulse bg-emerald-400 text-slate-950 shadow shadow-emerald-400/40'
                    : 'bg-slate-800 text-slate-500'
                }`}
              >
                {eq.storedCharges >= MAX_BOOK_CHARGES ? 'FULL' : '+GET'}
              </button>

              {canUpgrade ? (
                <button
                  type="button"
                  onClick={() => onUpgradeBook(idx)}
                  data-testid={`book-${idx}-upgrade`}
                  aria-label={`Upgrade ${def.name} to level ${eq.level + 1}`}
                  className="flex-1 animate-pulse truncate rounded bg-amber-400 px-1 py-0.5 text-center font-mono text-[7px] leading-none font-black text-slate-950 shadow shadow-amber-400/40 active:scale-95"
                >
                  ▲LV{eq.level + 1}!
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!canCast}
                  onClick={() => onCastBook(idx)}
                  data-testid={`book-${idx}-cast`}
                  aria-label={`Cast ${def.name}`}
                  style={canCast ? { backgroundColor: def.color } : undefined}
                  className={`flex-1 truncate rounded px-1 py-0.5 text-center font-mono text-[7px] leading-none font-black transition active:scale-95 ${
                    canCast
                      ? 'text-slate-950 shadow'
                      : 'bg-slate-800/90 text-slate-400'
                  }`}
                >
                  {onCd
                    ? `${eq.cooldown.toFixed(1)}s (${eq.storedCharges})`
                    : `CAST ${eq.storedCharges}/${MAX_BOOK_CHARGES}`}
                </button>
              )}
            </div>
          </div>
        );
      })}
    </section>
  );
}
