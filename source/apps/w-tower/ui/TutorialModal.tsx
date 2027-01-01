import { useState } from 'react';
import { ChevronRight, X } from 'lucide-react';
import { StoneSprite } from './StoneSprite';

interface TutorialModalProps {
  open: boolean;
  onClose: () => void;
}

const SLIDE_COUNT = 3;

export function TutorialModal({ open, onClose }: TutorialModalProps) {
  const [step, setStep] = useState(0);
  if (!open) return null;

  const isLast = step >= SLIDE_COUNT - 1;

  const handleFinish = () => {
    setStep(0);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-label="How to Play Tutorial"
      className="absolute inset-0 z-50 flex max-h-full items-center overflow-y-auto overscroll-contain bg-slate-950/90 p-3 backdrop-blur-sm"
    >
      <div className="mx-auto my-auto w-full max-w-xs rounded-2xl border-2 border-amber-400/60 bg-slate-900 p-4 text-center shadow-2xl">
        <div className="flex items-center justify-between">
          <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 font-mono text-[10px] font-black text-amber-300">
            {step + 1} / {SLIDE_COUNT}
          </span>
          <button
            type="button"
            onClick={handleFinish}
            className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-[10px] font-bold text-slate-300 hover:text-white active:scale-95"
          >
            Skip <X className="h-3 w-3" />
          </button>
        </div>

        {step === 0 && (
          <div className="mt-4 space-y-3">
            <h2 className="text-base font-black tracking-wide text-sky-300 uppercase">
              1.5s Auto-Absorb!
            </h2>
            <div className="flex items-center justify-center gap-2 rounded-xl border border-sky-400/40 bg-slate-950/80 px-3 py-5">
              <div className="flex flex-col items-center gap-1">
                <StoneSprite type="fire" tier={1} size={30} />
                <span className="font-mono text-[9px] font-bold text-emerald-300">Kept!</span>
              </div>
              <span className="animate-pulse text-lg font-black text-sky-300">⚡➜</span>
              <div className="flex h-12 w-12 flex-col items-center justify-center rounded-full border-2 border-sky-400 bg-slate-900 shadow-lg shadow-sky-500/30">
                <span className="font-mono text-[10px] font-black text-sky-300">1.5s</span>
              </div>
              <span className="text-lg font-black text-amber-300">➜</span>
              <div className="flex flex-col items-center gap-1">
                <span className="text-xl">🔥</span>
                <span className="font-mono text-[9px] font-bold text-amber-200">Next Hit</span>
              </div>
            </div>
            <div className="flex justify-center gap-1.5 text-[10px] font-bold text-slate-200">
              <span className="rounded-lg bg-slate-800 px-2 py-1">Elemental = Permanent</span>
              <span className="rounded-lg bg-slate-800 px-2 py-1">★ General = 1-Time</span>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="mt-4 space-y-3">
            <h2 className="text-base font-black tracking-wide text-emerald-300 uppercase">
              2× Tap Merge & Lock 🔒
            </h2>
            <div className="space-y-2.5 rounded-xl border border-emerald-400/35 bg-slate-950/80 p-3.5 text-[10px] font-bold">
              <div className="flex items-center justify-between rounded-lg bg-slate-900 px-2.5 py-2">
                <span className="flex items-center gap-1 text-emerald-200">
                  <StoneSprite type="fire" tier={1} size={18} />
                  +
                  <StoneSprite type="fire" tier={1} size={18} />
                </span>
                <span className="text-white">2× Tap Center = Merge!</span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-900 px-2.5 py-2">
                <span className="text-amber-300">🔒 2× Tap Stone</span>
                <span className="text-slate-200">Keep out of Books</span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-900 px-2.5 py-2">
                <span className="text-rose-300">⇄ Drag & Swap</span>
                <span className="text-slate-200">1.5–4.5s Stack Stun</span>
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="mt-4 space-y-3">
            <h2 className="text-base font-black tracking-wide text-amber-300 uppercase">
              3 Magic Books (Lv1–5)
            </h2>
            <div className="space-y-2 rounded-xl border border-amber-400/35 bg-slate-950/80 p-3 text-left text-[10px] font-bold">
              <div className="flex items-center justify-between rounded-lg bg-slate-900 px-2.5 py-2">
                <span className="text-emerald-300">+GET (Consumes Ring)</span>
                <span className="font-mono text-slate-200">Stores 0/3</span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-900 px-2.5 py-2">
                <span className="text-amber-300">CAST Ultra Spell</span>
                <span className="font-mono text-slate-200">3× → ▲Upgrade!</span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-900 px-2.5 py-2">
                <span className="text-rose-300">▲ UP Lv2..Lv5</span>
                <span className="font-mono text-slate-200">0s Burst · Needs T_Lv+</span>
              </div>
            </div>
          </div>
        )}

        <div className="mt-4 flex items-center justify-center gap-1.5">
          {Array.from({ length: SLIDE_COUNT }, (_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setStep(i)}
              aria-label={`Go to tutorial step ${i + 1}`}
              className={`h-2 rounded-full transition-all ${
                i === step ? 'w-6 bg-amber-400' : 'w-2 bg-slate-700 hover:bg-slate-600'
              }`}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={() => (isLast ? handleFinish() : setStep((s) => s + 1))}
          className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-b from-amber-300 to-amber-500 py-2.5 text-sm font-black text-slate-950 shadow-lg shadow-amber-500/25 transition hover:brightness-110 active:scale-95"
        >
          {isLast ? 'Got It — Play!' : 'Next'}
          {!isLast && <ChevronRight className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
}
