import { useEffect, useState } from 'react';
import { soundEngine } from '../audio/soundEngine';
import { ALL_POWER_UP_IDS, POWER_UP_BY_ID } from '../registries';
import type { PowerUpType } from '../types';

export interface ReelOutcome {
  type: PowerUpType;
  accepted: boolean;
  rejectedReason?: 'slots-full' | 'stack-maxed';
}

interface SlotMachineOverlayProps {
  kind: 'single' | 'triple';
  outcomes: ReelOutcome[];
  onFinish: () => void;
}

/**
 * Premium arcade slot-machine overlay shown when hitting (?) (1 reel) or (???) (3 reels).
 * NEVER auto-closes — stays paused until the user explicitly taps to collect & continue!
 */
export function SlotMachineOverlay({ kind, outcomes, onFinish }: SlotMachineOverlayProps) {
  const [phase, setPhase] = useState<'spinning' | 'revealed'>('spinning');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (phase !== 'spinning') return;
    const interval = window.setInterval(() => {
      setTick((t) => t + 1);
      soundEngine.playEffect('slot-tick');
    }, 65);
    const timer = window.setTimeout(() => {
      setPhase('revealed');
      soundEngine.playEffect('slot-reveal');
    }, kind === 'triple' ? 880 : 680);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(timer);
    };
  }, [kind, phase]);

  // Allow Space / Enter on desktop while keeping explicit user confirmation mandatory
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (phase === 'spinning') {
          setPhase('revealed');
          soundEngine.playEffect('slot-reveal');
        } else {
          soundEngine.playEffect('slot-collect');
          onFinish();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, onFinish]);

  const handleTap = () => {
    if (phase === 'spinning') {
      setPhase('revealed');
      soundEngine.playEffect('slot-reveal');
    } else {
      soundEngine.playEffect('slot-collect');
      onFinish();
    }
  };

  const isTriple = kind === 'triple';
  const primaryMeta =
    outcomes.length === 1 && phase === 'revealed' ? POWER_UP_BY_ID[outcomes[0].type] : null;

  return (
    <div
      role="dialog"
      aria-label={isTriple ? 'Triple jackpot slot machine' : 'Mystery power-up slot machine'}
      onClick={handleTap}
      className="absolute inset-0 z-40 flex flex-col items-center justify-center overflow-hidden bg-slate-950/78 px-4 py-3 backdrop-blur-md select-none"
    >
      {/* Ambient radial spotlight */}
      <div
        className={`pointer-events-none absolute h-72 w-72 rounded-full blur-3xl opacity-45 ${
          isTriple ? 'bg-fuchsia-500' : 'bg-amber-400'
        }`}
      />

      {/* Brushed titanium & neon arcade cabinet */}
      <div
        className={`relative max-h-full w-full max-w-[330px] overflow-y-auto overscroll-contain rounded-[28px] border-2 p-5 text-center shadow-[0_24px_64px_rgba(0,0,0,0.65)] ${
          isTriple
            ? 'border-fuchsia-400/90 bg-gradient-to-b from-fuchsia-950 via-slate-900 to-slate-950'
            : 'border-amber-300/90 bg-gradient-to-b from-slate-800 via-slate-900 to-slate-950'
        }`}
      >
        {/* Top LED marquee strip */}
        <div className="mb-3 flex items-center justify-between px-2">
          {Array.from({ length: 9 }).map((_, i) => (
            <span
              key={i}
              className={`h-2 w-2 rounded-full ${
                (tick + i) % 2 === 0
                  ? isTriple
                    ? 'bg-fuchsia-300 shadow-[0_0_8px_#f0abfc]'
                    : 'bg-amber-300 shadow-[0_0_8px_#fcd34d]'
                  : 'bg-white/20'
              }`}
            />
          ))}
        </div>

        <p
          className={`text-xs font-black tracking-[0.24em] uppercase drop-shadow ${
            isTriple ? 'text-fuchsia-200' : 'text-amber-300'
          }`}
        >
          {isTriple ? '★ (???) JACKPOT SPIN ★' : '(?) MYSTERY DROP'}
        </p>

        {/* Metallic reel bay */}
        <div className="mt-4 flex items-center justify-center gap-2.5 rounded-2xl border border-white/15 bg-black/50 p-3 shadow-inner">
          {outcomes.map((outcome, idx) => {
            const shownType =
              phase === 'spinning'
                ? ALL_POWER_UP_IDS[(tick + idx * 2) % ALL_POWER_UP_IDS.length]
                : outcome.type;
            const meta = POWER_UP_BY_ID[shownType];

            return (
              <div
                key={idx}
                className={`relative flex flex-col items-center rounded-2xl border-2 px-2 py-3 shadow-lg transition-all duration-200 sm:px-2.5 ${
                  isTriple ? 'min-w-0 max-w-[88px] flex-1' : 'w-36 max-w-full'
                } ${
                  phase === 'revealed'
                    ? outcome.accepted
                      ? `${meta.bgClass} ${meta.borderClass} scale-105 shadow-[0_0_20px_rgba(255,255,255,0.2)]`
                      : 'border-rose-400 bg-rose-950/90 ring-2 ring-rose-400/60'
                    : 'border-white/25 bg-gradient-to-b from-slate-700 via-slate-800 to-slate-900'
                }`}
              >
                <span
                  className={`leading-none drop-shadow-md ${isTriple ? 'text-4xl' : 'text-5xl'} ${
                    phase === 'spinning' ? 'animate-pulse blur-[0.5px]' : ''
                  }`}
                >
                  {meta.icon}
                </span>
                <span className="mt-1.5 text-[11px] font-black tracking-wide text-white">
                  {phase === 'spinning' ? '•••' : meta.shortName}
                </span>
                {phase === 'revealed' && (
                  <span
                    className={`mt-1 rounded-full px-2 py-0.5 text-[9px] font-black uppercase ${
                      outcome.accepted
                        ? 'bg-emerald-400/30 text-emerald-100 ring-1 ring-emerald-300/50'
                        : 'bg-rose-500/45 text-rose-100 ring-1 ring-rose-300/50'
                    }`}
                  >
                    {outcome.accepted
                      ? '+1 Stored'
                      : outcome.rejectedReason === 'stack-maxed'
                        ? 'MAX 5/5'
                        : 'SLOT FULL!'}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Reward detail line for single spins */}
        {primaryMeta && (
          <p className="mt-3 text-[11px] font-medium text-slate-200/95">
            {primaryMeta.description}
          </p>
        )}

        {/* Mandatory Tap CTA Button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleTap();
          }}
          className={`mt-4 w-full rounded-2xl py-3 text-xs font-black tracking-wider uppercase shadow-xl transition active:scale-95 ${
            phase === 'revealed'
              ? isTriple
                ? 'animate-pulse bg-gradient-to-r from-fuchsia-400 via-pink-400 to-amber-300 text-slate-950'
                : 'animate-pulse bg-gradient-to-r from-amber-300 via-yellow-300 to-emerald-300 text-slate-950'
              : 'border border-white/25 bg-white/10 text-white hover:bg-white/20'
          }`}
        >
          {phase === 'spinning' ? 'Tap to Stop Reels' : 'Tap to Collect & Continue'}
        </button>

        {/* Bottom LED marquee strip */}
        <div className="mt-3 flex items-center justify-between px-2">
          {Array.from({ length: 9 }).map((_, i) => (
            <span
              key={i}
              className={`h-1.5 w-1.5 rounded-full ${
                (tick + i + 1) % 2 === 0
                  ? isTriple
                    ? 'bg-cyan-300 shadow-[0_0_6px_#67e8f9]'
                    : 'bg-emerald-300 shadow-[0_0_6px_#6ee7b7]'
                  : 'bg-white/15'
              }`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
