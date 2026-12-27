import { Sparkles, Zap } from 'lucide-react';
import type { OverloadChoiceOption } from '../types';

export interface OverloadChoiceModalProps {
  overloadCount: number;
  choices: OverloadChoiceOption[];
  onPick: (choiceId: string) => void;
}

const CHOICE_CARD_STYLE: Record<OverloadChoiceOption['kind'], string> = {
  mana: 'bg-[#e0f2fe] border-[#0369a1]',
  max_hp: 'bg-[#dcfce7] border-[#15803d]',
  power: 'bg-[#ffedd5] border-[#c2410c]',
  defence_luck: 'bg-[#fef9c3] border-[#a16207]',
  full_heal: 'bg-[#ffe4e6] border-[#be123c]',
  shield_50: 'bg-[#cffafe] border-[#0e7490]',
  special_room: 'bg-[#ede9fe] border-[#6d28d9]',
};

export function OverloadChoiceModal({
  overloadCount,
  choices,
  onPick,
}: OverloadChoiceModalProps) {
  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center overflow-hidden bg-[#3b2f2f]/60 p-3 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Choose Overload Reward"
    >
      <div className="flex max-h-full w-full flex-col overflow-hidden rounded-3xl border-[3px] border-[#3b2f2f] border-b-[6px] bg-[#f5e6c8] text-[#3b2f2f] shadow-2xl">
        <div className="shrink-0 border-b-[3px] border-[#3b2f2f] bg-[#fdf6e3] px-4 py-3 text-center">
          <div className="mx-auto inline-flex items-center gap-1 rounded-full border-2 border-[#3b2f2f] bg-[#fde047] px-2.5 py-0.5 text-[10px] font-black tracking-wider text-[#3b2f2f] uppercase">
            <Zap className="h-3 w-3" />
            Overload Lv.{overloadCount}!
          </div>
          <h2 className="mt-1.5 text-base font-black text-[#3b2f2f]">
            Choose 1 of 3 Rewards
          </h2>
          <p className="mt-0.5 text-[10px] font-bold text-[#6b5344]">
            {overloadCount <= 10
              ? 'Early Overload (gentle ×1.2 scaling) — unlocks stronger upgrades at Lv.11+'
              : 'High Overload — boosted upgrade scaling!'}
          </p>
        </div>

        <div className="space-y-2.5 p-3">
          {choices.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onPick(c.id)}
              className={`flex w-full items-center gap-3 rounded-2xl border-2 border-b-4 p-3 text-left transition active:translate-y-0.5 hover:brightness-[0.98] ${CHOICE_CARD_STYLE[c.kind]}`}
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border-2 border-[#3b2f2f] bg-[#fdf6e3] text-2xl shadow-sm">
                {c.icon}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-black text-[#3b2f2f]">{c.title}</div>
                <p className="mt-0.5 text-[11px] font-bold text-[#4a3930]">{c.subtitle}</p>
              </div>
              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-xl border-2 border-[#3b2f2f] border-b-[3px] bg-[#facc15] px-2.5 py-1.5 text-[10px] font-black text-[#3b2f2f] uppercase">
                <Sparkles className="h-3 w-3" />
                Pick
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
