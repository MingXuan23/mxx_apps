import { useEffect, useMemo, useState } from 'react';
import { Award } from 'lucide-react';
import { TOWER_SIDES } from '../engine/constants';
import {
  computeStoneOfferingQuality,
  getChallengeUpgradePreview,
  listSpendableStones,
  type ChallengeChoiceKind,
} from '../engine/challenges';
import type { GameState, TowerSide } from '../engine/types';
import { StoneSprite } from './StoneSprite';

interface ChallengeCompleteModalProps {
  state: GameState;
  onChoose: (
    choice: ChallengeChoiceKind,
    targetTower: TowerSide,
    spentStoneIds: string[],
  ) => void;
}

export function ChallengeCompleteModal({
  state,
  onChoose,
}: ChallengeCompleteModalProps) {
  const unlockedSides = TOWER_SIDES.filter((s) => state.towers[s].unlocked);
  const spendable = useMemo(
    () => (state.phase === 'challenge-reward' ? listSpendableStones(state) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.phase, state.pendingChallengeIds.length],
  );

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [targetWiz, setTargetWiz] = useState<TowerSide>('center');

  // Auto-preselect up to 1 overflow stone (if any) so overflow clears effortlessly!
  useEffect(() => {
    if (state.phase !== 'challenge-reward') return;
    const ovf = spendable.find((s) => s.source === 'overflow');
    setSelectedIds(ovf ? [ovf.stone.id] : []);
    if (!state.towers[targetWiz]?.unlocked) {
      setTargetWiz(unlockedSides[0] ?? 'center');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase, state.pendingChallengeIds[0]]);

  if (state.phase !== 'challenge-reward') return null;

  const selectedStones = spendable
    .filter((s) => selectedIds.includes(s.stone.id))
    .map((s) => s.stone);
  const quality = computeStoneOfferingQuality(selectedStones);
  const preview = getChallengeUpgradePreview(quality);

  const toggleStone = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  const wizTower = state.towers[targetWiz] ?? state.towers.center;
  const wizTag = targetWiz === 'center' ? 'MID' : targetWiz === 'left' ? 'L' : 'R';
  const specialIsPtr = quality >= 3 && wizTower.hex.pointerCount < 3;
  const specialIsRelic = quality >= 3 && !specialIsPtr;

  return (
    <div
      role="dialog"
      aria-label="Challenge Complete Upgrade"
      className="absolute inset-0 z-50 flex max-h-full items-center overflow-y-auto overscroll-contain bg-slate-950/90 p-3 backdrop-blur-sm"
    >
      <div
        style={{ borderColor: preview.tierColor }}
        className="mx-auto my-auto w-full max-w-xs rounded-2xl border-2 bg-slate-900 p-3.5 shadow-2xl"
      >
        {/* Header: Icon + Quality Tier Badge */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-amber-300">
            <Award className="h-4 w-4" />
            <h2 className="text-xs font-black tracking-wide uppercase">Quest Clear!</h2>
          </div>
          <span
            style={{ backgroundColor: preview.tierColor }}
            className="rounded-full px-2 py-0.5 font-mono text-[9px] font-black text-slate-950"
          >
            {preview.tierLabel}
          </span>
        </div>

        {/* Stone Offering Strip (0..2 stones -> higher tier stone = better upgrade!) */}
        <div className="mt-2.5 rounded-xl border border-slate-800 bg-slate-950/80 p-2">
          <div className="flex items-center justify-between text-[9px] font-black text-slate-300 uppercase">
            <span>Spend Stones (0–2) ➜ ▲ Tier</span>
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="rounded bg-slate-800 px-1.5 py-0.5 text-[8px] text-slate-300"
              >
                0 (Free)
              </button>
            )}
          </div>
          {spendable.length === 0 ? (
            <div className="mt-1.5 text-center text-[9px] text-slate-500">
              No unlocked stones — Free Basic Bonus
            </div>
          ) : (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {spendable.slice(0, 10).map((ref) => {
                const picked = selectedIds.includes(ref.stone.id);
                const srcTag =
                  ref.source === 'overflow'
                    ? 'OVF'
                    : ref.source === 'queue'
                      ? 'Q'
                      : ref.tower === 'center'
                        ? 'M'
                        : ref.tower === 'left'
                          ? 'L'
                          : 'R';
                return (
                  <button
                    key={ref.refId}
                    type="button"
                    onClick={() => toggleStone(ref.stone.id)}
                    className={`relative flex h-9 w-9 flex-col items-center justify-center rounded-lg border-2 transition active:scale-95 ${
                      picked
                        ? 'border-amber-400 bg-amber-500/25 shadow shadow-amber-400/40'
                        : ref.source === 'overflow'
                          ? 'border-rose-500/60 bg-rose-950/40'
                          : 'border-slate-800 bg-slate-900/80 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <StoneSprite type={ref.stone.type} tier={ref.stone.tier} size={22} />
                    <span className="absolute -top-1 -right-1 rounded bg-slate-950 px-0.5 font-mono text-[6px] font-black text-slate-300 ring-1 ring-slate-700">
                      {srcTag}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Independent Wizard Target Selector (when 2+ Wizards unlocked) */}
        {unlockedSides.length >= 2 && (
          <div className="mt-2.5 flex items-center justify-between gap-1 rounded-xl border border-slate-800 bg-slate-950/60 p-1">
            <span className="px-1.5 text-[9px] font-black text-slate-400 uppercase">Wizard:</span>
            <div className="flex flex-1 gap-1">
              {unlockedSides.map((side) => {
                const label = side === 'center' ? 'MID' : side === 'left' ? 'LEFT' : 'RIGHT';
                const active = targetWiz === side;
                return (
                  <button
                    key={side}
                    type="button"
                    onClick={() => setTargetWiz(side)}
                    className={`flex-1 rounded-lg py-1 font-mono text-[9px] font-black transition ${
                      active
                        ? 'bg-indigo-500 text-white shadow'
                        : 'bg-slate-900 text-slate-400 hover:text-white'
                    }`}
                  >
                    {label} L{state.towers[side].upgrades.level}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 2×2 Visual Icon Choice Grid */}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onChoose('wizard-atk', targetWiz, selectedIds)}
            className="flex flex-col items-center gap-0.5 rounded-xl border-2 border-amber-400/55 bg-slate-800/90 p-2.5 text-center transition hover:bg-slate-800 active:scale-95"
          >
            <span className="text-base">⚔️</span>
            <span className="font-mono text-xs font-black text-white">
              +{preview.powerGain} DMG
            </span>
            <span className="text-[9px] font-bold text-amber-300">{wizTag} Wizard</span>
          </button>

          <button
            type="button"
            onClick={() => onChoose('wizard-spd', targetWiz, selectedIds)}
            className="flex flex-col items-center gap-0.5 rounded-xl border-2 border-sky-400/55 bg-slate-800/90 p-2.5 text-center transition hover:bg-slate-800 active:scale-95"
          >
            <span className="text-base">⚡</span>
            <span className="font-mono text-xs font-black text-white">
              +{preview.speedGainPct}% SPD
            </span>
            <span className="text-[9px] font-bold text-sky-300">
              {wizTag} +{preview.critGainPct}%🎯
            </span>
          </button>

          <button
            type="button"
            onClick={() => onChoose('shared-wall', targetWiz, selectedIds)}
            className="flex flex-col items-center gap-0.5 rounded-xl border-2 border-emerald-400/55 bg-slate-800/90 p-2.5 text-center transition hover:bg-slate-800 active:scale-95"
          >
            <span className="text-base">🛡️</span>
            <span className="font-mono text-xs font-black text-white">
              +{preview.wallShieldGain} SHD
            </span>
            <span className="text-[9px] font-bold text-emerald-300">
              Wall +{preview.wallMaxHpGain}❤️
            </span>
          </button>

          <button
            type="button"
            onClick={() => onChoose('special', targetWiz, selectedIds)}
            style={{ borderColor: `${preview.tierColor}aa` }}
            className="flex flex-col items-center gap-0.5 rounded-xl border-2 bg-slate-800/90 p-2.5 text-center transition hover:bg-slate-800 active:scale-95"
          >
            <span className="text-base">{specialIsPtr ? '◎' : specialIsRelic ? '✦' : '🔥'}</span>
            <span className="font-mono text-xs font-black text-white">
              {specialIsPtr
                ? `${wizTag} ×${wizTower.hex.pointerCount + 1} PTR`
                : specialIsRelic
                  ? '+1 RELIC'
                  : `+${Math.round(preview.powerGain * 1.25)} DMG`}
            </span>
            <span className="text-[9px] font-bold" style={{ color: preview.tierColor }}>
              {quality >= 3 ? 'Bonus Unlock!' : 'Spend T2+ for ◎/✦'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
