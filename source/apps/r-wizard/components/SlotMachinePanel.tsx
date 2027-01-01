import { useEffect, useRef, useState } from 'react';
import { Backpack, Flame, Pause, Play, Sparkles, Zap } from 'lucide-react';
import { getItemDef, getSpellDef } from '../registries';
import type { RoundPreviewBreakdown } from '../engine/combat';
import type { GridItemInstance, RunPhase, SlotSpinState, SpellTier } from '../types';
import { CATEGORY_LIGHT_META } from './ActiveGridPanel';

const SPELL_TIER_STYLE: Record<
  SpellTier,
  { border: string; bg: string; glow: string; label: string; labelBg: string }
> = {
  normal: {
    border: 'border-[#3b2f2f]/70',
    bg: 'bg-[#fdf6e3]',
    glow: '',
    label: 'N',
    labelBg: 'bg-[#e2e8f0] text-[#334155]',
  },
  rare: {
    border: 'border-[#0284c7]',
    bg: 'bg-[#e0f2fe]',
    glow: 'shadow-[inset_0_0_12px_rgba(2,132,199,0.18)]',
    label: 'RARE',
    labelBg: 'bg-[#0284c7] text-white',
  },
  ultra: {
    border: 'border-[#b45309]',
    bg: 'bg-[#fef3c7]',
    glow: 'shadow-[0_0_12px_rgba(245,158,11,0.45)]',
    label: 'ULTRA',
    labelBg: 'bg-[#f59e0b] text-[#3b2f2f]',
  },
};

const ROLL_ICONS = ['🔥', '❄️', '⚡', '🪨', '✦'] as const;

export interface SlotMachinePanelProps {
  phase: RunPhase;
  slotState: SlotSpinState | null;
  previewBreakdown: RoundPreviewBreakdown | null;
  activeRelics: GridItemInstance[];
  triggeredRelicIds: string[];
  pulsingRelicId: string | null;
  overloadCharge: number;
  overloadThreshold: number;
  overloadCount: number;
  bonusSpinPending: boolean;
  reelCount: number;
  chaosEnabled: boolean;
  autoSpin: boolean;
  autoMode?: 0 | 1 | 2;
  speedMultiplier: 1 | 2;
  spinSequence: number;
  canInteract: boolean;
  onSpin: () => void;
  onCast: () => void;
  onReleaseSpecial: () => void;
  onToggleAuto: () => void;
  onOpenBag: () => void;
  onDrumTick?: () => void;
  onDrumSlam?: () => void;
  onCalcStepTick?: () => void;
  onCalcComplete?: () => void;
  onSpinAnimationDone?: () => void;
}

/**
 * R Wizard v3.0 Slot Machine Cabinet with Tower of Saviors (神魔之塔) style
 * sequential calculation animation:
 * 1. Drums slam stop left-to-right showing Element + Number (0–9)
 * 2. Sequential highlight steps through each rolled drum & multiplier/reaction
 *    while ticking up the running damage total & lighting up activated items
 * 3. Tapping either the Battle Screen OR the Slot Machine triggers Specials
 */
export function SlotMachinePanel({
  phase,
  slotState,
  previewBreakdown,
  activeRelics,
  triggeredRelicIds,
  pulsingRelicId,
  overloadCharge,
  overloadThreshold,
  overloadCount,
  bonusSpinPending,
  reelCount,
  chaosEnabled,
  autoSpin,
  autoMode,
  speedMultiplier,
  spinSequence,
  canInteract,
  onSpin,
  onCast,
  onReleaseSpecial,
  onToggleAuto,
  onOpenBag,
  onDrumTick,
  onDrumSlam,
  onCalcStepTick,
  onCalcComplete,
  onSpinAnimationDone,
}: SlotMachinePanelProps) {
  const displayCount = slotState ? slotState.reels.length : reelCount;
  const [stoppedCount, setStoppedCount] = useState<number>(displayCount);
  const [rollFrame, setRollFrame] = useState<number>(0);
  // Sequential calculation step index (-1 = idle, 0..N-1 = active step, N = complete)
  const [calcStep, setCalcStep] = useState<number>(-1);
  const [runningTotal, setRunningTotal] = useState<number>(0);

  const timersRef = useRef<number[]>([]);
  const tickIntervalRef = useRef<number | null>(null);
  const lastSeqRef = useRef<number>(spinSequence);
  const lastCalcSeqRef = useRef<number>(0);

  const clearTimers = () => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
    if (tickIntervalRef.current !== null) {
      window.clearInterval(tickIntervalRef.current);
      tickIntervalRef.current = null;
    }
  };

  useEffect(() => () => clearTimers(), []);

  // Trigger drum spin animation
  useEffect(() => {
    if (spinSequence === 0 || spinSequence === lastSeqRef.current) return;
    lastSeqRef.current = spinSequence;
    if (!slotState) return;

    clearTimers();
    const scale = speedMultiplier === 2 ? 0.5 : 1;
    const total = slotState.reels.length;
    setStoppedCount(0);
    setCalcStep(-1);
    setRunningTotal(0);

    tickIntervalRef.current = window.setInterval(() => {
      setRollFrame((f) => f + 1);
      onDrumTick?.();
    }, Math.round(65 * scale));

    const baseStops = [180, 360, 560, 740, 920];
    slotState.reels.forEach((_r, idx) => {
      const delay = (baseStops[idx] ?? 180 + idx * 180) * scale;
      timersRef.current.push(
        window.setTimeout(() => {
          setStoppedCount(idx + 1);
          onDrumSlam?.();
          if (idx === total - 1) {
            if (tickIntervalRef.current !== null) {
              window.clearInterval(tickIntervalRef.current);
              tickIntervalRef.current = null;
            }
            onSpinAnimationDone?.();
          }
        }, Math.round(delay)),
      );
    });
  }, [spinSequence, slotState, speedMultiplier, onDrumTick, onDrumSlam, onSpinAnimationDone]);

  // Run Tower-of-Saviors style sequential calculation once all drums land
  useEffect(() => {
    const isRollingNow = stoppedCount < displayCount;
    if (isRollingNow || !slotState || !previewBreakdown) return;
    if (phase !== 'await_cast' && phase !== 'await_release') return;
    if (spinSequence === 0 || lastCalcSeqRef.current === spinSequence) return;
    lastCalcSeqRef.current = spinSequence;

    const scale = speedMultiplier === 2 ? 0.5 : 1;
    const lines = previewBreakdown.lines;
    const stepMs = Math.round(280 * scale);
    let partial = 0;

    lines.forEach((line, idx) => {
      timersRef.current.push(
        window.setTimeout(() => {
          setCalcStep(idx);
          onCalcStepTick?.();
          if (line.tone === 'chaos') {
            partial = previewBreakdown.estimatedTotalDmg;
          } else {
            const parsed = Number(String(line.value).replace(/[^\d]/g, ''));
            if (!Number.isNaN(parsed) && parsed > 0) {
              partial += parsed;
            }
          }
          setRunningTotal(Math.min(previewBreakdown.estimatedTotalDmg, partial));
        }, idx * stepMs),
      );
    });

    // Final lock-in step showing full total DMG
    timersRef.current.push(
      window.setTimeout(() => {
        setCalcStep(lines.length);
        setRunningTotal(previewBreakdown.estimatedTotalDmg);
        onCalcComplete?.();
      }, lines.length * stepMs + Math.round(180 * scale)),
    );
  }, [
    stoppedCount,
    displayCount,
    slotState,
    previewBreakdown,
    phase,
    spinSequence,
    speedMultiplier,
    onCalcStepTick,
    onCalcComplete,
  ]);

  const isRolling = stoppedCount < displayCount;
  const overloadPct = Math.max(
    0,
    Math.min(100, (overloadCharge / Math.max(1, overloadThreshold)) * 100),
  );

  const isAwaitCast = phase === 'await_cast' && !isRolling && slotState !== null;
  const isAwaitRelease = phase === 'await_release' && !isRolling && slotState !== null;
  const showBreakdown = (isAwaitCast || isAwaitRelease) && previewBreakdown !== null;
  const totalSteps = previewBreakdown?.lines.length ?? 0;
  const calcFinished = calcStep >= totalSteps;

  // Map active calc step back to the corresponding reel index (non-fizzle)
  const activeDrumIndex = (() => {
    if (!showBreakdown || !slotState || calcStep < 0 || calcStep >= totalSteps) return -1;
    const activeLine = previewBreakdown?.lines[calcStep];
    if (!activeLine || activeLine.tone === 'fizzle' || activeLine.tone === 'chaos' || activeLine.tone === 'reaction') {
      return -1;
    }
    const spellLines = previewBreakdown!.lines
      .slice(0, calcStep + 1)
      .filter((l) => l.tone === 'spell' || l.tone === 'combo');
    const nonFizzleReels = slotState.reels.filter((r) => !r.isFizzle && r.rolledNumber >= 1);
    return nonFizzleReels[spellLines.length - 1]?.index ?? -1;
  })();

  const activatedItemSet = new Set(
    showBreakdown && previewBreakdown
      ? previewBreakdown.activatedItems.map((i) => i.itemId)
      : triggeredRelicIds,
  );

  const gridColsClass =
    displayCount <= 2
      ? 'grid-cols-2'
      : displayCount === 3
        ? 'grid-cols-3'
        : displayCount === 4
          ? 'grid-cols-4'
          : 'grid-cols-5';

  return (
    <div
      aria-label="Spell slot machine"
      className="flex h-full min-h-0 flex-col justify-between gap-1 bg-[#f5e6c8] px-2.5 py-1.5 text-[#3b2f2f]"
    >
      {/* Live Relic Strip */}
      <div className="flex shrink-0 items-center gap-1.5">
        <div
          aria-label="Equipped relics"
          className="flex min-h-[36px] min-w-0 flex-1 items-center gap-1.5 overflow-x-auto px-1.5 py-1.5 [scrollbar-width:none]"
        >
          {activeRelics.length === 0 ? (
            <span className="text-[9px] font-bold text-[#6b5344]">No active items</span>
          ) : (
            activeRelics.slice(0, 12).map((inst) => {
              const def = getItemDef(inst.itemId);
              if (!def) return null;
              const cat = CATEGORY_LIGHT_META[def.category];
              const isPulsing = pulsingRelicId === inst.itemId || activatedItemSet.has(inst.itemId);
              return (
                <div
                  key={inst.uid}
                  title={`${def.name}: ${def.shortTag}`}
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border-2 text-xs font-black transition duration-150 ${
                    isPulsing
                      ? 'scale-105 border-[#3b2f2f] bg-[#fde047] shadow-sm ring-2 ring-[#f59e0b] ' + cat.text
                      : cat.badge
                  }`}
                >
                  {cat.icon}
                </div>
              );
            })
          )}
        </div>

        {chaosEnabled && (
          <span className="shrink-0 rounded-full border-2 border-[#be185d] bg-[#fdf2f8] px-1.5 py-0.5 text-[8px] font-black text-[#9d174d] uppercase">
            🌀Chaos
          </span>
        )}

        <button
          type="button"
          onClick={onOpenBag}
          aria-label="View relic bag"
          className="flex h-6 shrink-0 items-center gap-1 rounded-lg border-2 border-[#3b2f2f] border-b-[3px] bg-[#fdf6e3] px-2 text-[9px] font-black text-[#3b2f2f] transition active:translate-y-0.5"
        >
          <Backpack className="h-3 w-3" />
          Bag
        </button>
      </div>

      {/* Overload Bar */}
      <div
        aria-label={`Overload meter ${overloadCharge} of ${overloadThreshold}`}
        className="relative flex h-4 shrink-0 items-center overflow-hidden rounded-full border-2 border-[#3b2f2f] bg-[#3b2f2f]/85"
      >
        <div
          className="h-full bg-amber-400 transition-[width] duration-300"
          style={{ width: `${overloadPct}%` }}
        />
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center gap-1.5 text-[8px] font-black tracking-widest text-white uppercase drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
          <Zap className="h-2.5 w-2.5 text-amber-200" />
          <span>
            OVERLOAD {overloadCharge}/{overloadThreshold} · LV.{overloadCount}
          </span>
          {bonusSpinPending && <span className="text-amber-200">(BONUS!)</span>}
        </span>
      </div>

      {/* Tower of Saviors (神魔之塔) Sequential Calculation Banner */}
      {showBreakdown && previewBreakdown && (
        <div
          aria-label="Round damage calculation"
          className={`shrink-0 rounded-xl border-2 px-2 py-1 text-[9px] transition ${
            isAwaitRelease
              ? 'border-[#b45309] bg-[#fef3c7] shadow-sm'
              : 'border-[#3b2f2f] bg-[#fdf6e3]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1">
              {previewBreakdown.lines.map((line, i) => {
                const isLit = calcStep >= i;
                const isCurrent = calcStep === i;
                return (
                  <span
                    key={i}
                    className={`rounded border px-1 py-px font-bold transition-all duration-150 ${
                      isCurrent
                        ? 'scale-105 border-[#3b2f2f] bg-[#fde047] text-[#3b2f2f] shadow-sm'
                        : isLit
                          ? line.tone === 'chaos'
                            ? 'border-[#be185d]/50 bg-[#fce7f3] text-[#9d174d]'
                            : line.tone === 'reaction'
                              ? 'border-[#b45309]/50 bg-[#fef3c7] text-[#92400e]'
                              : line.tone === 'combo'
                                ? 'border-[#6d28d9]/50 bg-[#ede9fe] text-[#5b21b6]'
                                : line.tone === 'fizzle'
                                  ? 'border-[#be123c]/40 bg-[#ffe4e6] text-[#9f1239]'
                                  : 'border-[#3b2f2f]/25 bg-[#f5e6c8] text-[#3b2f2f]'
                          : 'border-transparent bg-[#eedbb8]/60 text-[#8a7254]'
                    }`}
                  >
                    {line.label} {line.value}
                  </span>
                );
              })}
            </div>

            <span
              className={`shrink-0 font-mono font-black transition-transform duration-150 ${
                calcFinished
                  ? 'scale-110 text-[12px] text-[#b45309]'
                  : 'text-[10px] text-[#3b2f2f]'
              }`}
            >
              {calcStep >= 0 ? runningTotal : 0}
              <span className="ml-0.5 text-[8px] font-bold">
                DMG{previewBreakdown.bypassesShield ? ' (HP!)' : ''}
              </span>
            </span>
          </div>

          {previewBreakdown.activatedItems.length > 0 && (
            <div className="mt-1 flex flex-wrap items-center gap-1 border-t border-[#3b2f2f]/20 pt-0.5">
              <span className="text-[8px] font-black text-[#92400e] uppercase">Items:</span>
              {previewBreakdown.activatedItems.map((it) => (
                <span
                  key={it.itemId}
                  className="rounded-full border border-[#b45309]/40 bg-[#fef3c7] px-1.5 py-px text-[8px] font-bold text-[#92400e]"
                >
                  {it.name}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 3–5 Element + Number (0–9) Drums (sequentially highlight & bounce during calc!) */}
      <div
        aria-label="Slot drums"
        onClick={() => {
          if (isAwaitRelease) onReleaseSpecial();
        }}
        role={isAwaitRelease ? 'button' : undefined}
        className={`grid min-h-0 flex-1 gap-1.5 rounded-2xl border-2 bg-[#fdf6e3] p-1.5 shadow-inner transition ${
          isAwaitRelease
            ? 'cursor-pointer border-amber-500 ring-2 ring-amber-400'
            : 'border-[#3b2f2f]'
        } ${gridColsClass}`}
      >
        {Array.from({ length: displayCount }, (_, idx) => {
          const reel = slotState?.reels[idx] ?? null;
          const isLanded = !isRolling || idx < stoppedCount;
          const spell = reel ? getSpellDef(reel.spellId) : null;
          const meta = reel ? CATEGORY_LIGHT_META[reel.element] : CATEGORY_LIGHT_META.general;
          const tierStyle = spell ? SPELL_TIER_STYLE[spell.tier] : SPELL_TIER_STYLE.normal;
          const isFizzle = Boolean(isLanded && reel?.isFizzle);
          const hasExact = Boolean(isLanded && reel && reel.exactTriggerItemIds.length > 0);
          const hasSac = Boolean(isLanded && reel?.sacrificeUltraItemId);
          const isCalcHighlighted = activeDrumIndex === idx;

          const fakeIcon = ROLL_ICONS[(rollFrame + idx * 2) % ROLL_ICONS.length];
          const fakeNum = (rollFrame * 3 + idx * 7) % 10;

          return (
            <div
              key={idx}
              data-reel-index={idx}
              data-element={reel?.element ?? ''}
              data-number={reel?.rolledNumber ?? ''}
              className={`relative flex min-h-0 flex-col items-center justify-between overflow-hidden rounded-xl border-2 p-1 text-center transition-transform duration-150 ${
                isCalcHighlighted
                  ? 'z-20 scale-[1.09] border-[#3b2f2f] ring-2 ring-[#f59e0b] shadow-lg'
                  : isFizzle
                    ? 'border-[#b09a7a] bg-[#e8d6b3] opacity-75'
                    : hasSac
                      ? 'border-[#be123c] ring-2 ring-[#fbbf24] shadow-md'
                      : hasExact
                        ? 'border-[#b45309] ring-2 ring-[#facc15]'
                        : tierStyle.border
              } ${isLanded && !isFizzle && slotState ? meta.card : tierStyle.bg} ${tierStyle.glow}`}
            >
              {/* Top row: Rarity & Big Number (0–9) */}
              <div className="flex w-full items-center justify-between gap-0.5">
                {isLanded && reel && !isFizzle && spell ? (
                  <span
                    className={`rounded px-1 py-0.5 text-[7px] font-black uppercase ${tierStyle.labelBg}`}
                  >
                    {tierStyle.label}
                  </span>
                ) : (
                  <span className="h-3" />
                )}

                <span
                  className={`flex h-5 min-w-5 items-center justify-center rounded-md border border-[#3b2f2f]/40 px-1 font-mono text-[12px] font-black leading-none transition-transform ${
                    isCalcHighlighted
                      ? 'scale-125 bg-[#fde047] text-[#3b2f2f] shadow'
                      : !isLanded
                        ? 'bg-[#e8d6b3] text-[#6b5344]'
                        : isFizzle
                          ? 'bg-[#ffe4e6] text-[#9f1239]'
                          : reel && reel.rolledNumber >= 8
                            ? 'bg-[#facc15] text-[#3b2f2f] shadow'
                            : hasExact
                              ? 'bg-[#fde047] text-[#3b2f2f]'
                              : 'bg-white text-[#3b2f2f]'
                  }`}
                >
                  {!isLanded ? fakeNum : reel ? reel.rolledNumber : '—'}
                </span>
              </div>

              {/* Center icon & spell name */}
              {!isLanded ? (
                <div className="flex min-h-0 flex-1 flex-col items-center justify-center">
                  <span className="select-none text-2xl leading-none blur-[1px]">{fakeIcon}</span>
                </div>
              ) : reel && isFizzle ? (
                <div className="flex min-h-0 flex-1 flex-col items-center justify-center">
                  <span className="text-lg opacity-50">{meta.icon}</span>
                  <span className="mt-0.5 text-[8px] font-black tracking-wide text-[#9f1239] uppercase">
                    FIZZLE
                  </span>
                </div>
              ) : reel && spell ? (
                <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-0.5">
                  <span
                    className={`leading-none transition-transform ${
                      isCalcHighlighted ? 'scale-125' : ''
                    } ${displayCount >= 5 ? 'text-xl' : 'text-2xl'}`}
                  >
                    {meta.icon}
                  </span>
                  <p
                    className={`mt-0.5 line-clamp-1 font-black leading-tight text-[#3b2f2f] ${
                      displayCount >= 5 ? 'text-[8px]' : 'text-[10px]'
                    }`}
                  >
                    {spell.name}
                  </p>
                  <span className={`text-[7px] font-black uppercase ${meta.text}`}>
                    {meta.label}
                  </span>
                </div>
              ) : (
                <div className="flex min-h-0 flex-1 flex-col items-center justify-center text-[#8a7254]">
                  <Sparkles className="h-6 w-6 opacity-60" />
                  <span className="mt-1 text-[8px] font-black uppercase">Ready</span>
                </div>
              )}

              {/* Bottom badge */}
              <div className="w-full">
                {isLanded && hasSac ? (
                  <span className="block rounded bg-[#e11d48] py-0.5 text-[7px] font-black text-white uppercase">
                    ULTRA SAC!
                  </span>
                ) : isLanded && hasExact ? (
                  <span className="block rounded bg-[#facc15] py-0.5 text-[7px] font-black text-[#3b2f2f] uppercase">
                    EXACT #{reel?.rolledNumber}!
                  </span>
                ) : (
                  <span className="block h-2" />
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom Action Row — Solid flat/beveled tactile game buttons (Tower of Saviors style) */}
      <div className="flex shrink-0 items-center gap-2">
        {isAwaitRelease ? (
          <button
            type="button"
            onClick={onReleaseSpecial}
            aria-label="Release special spell"
            className="flex h-11 flex-1 animate-pulse items-center justify-center gap-2 rounded-xl border-2 border-amber-900 border-b-4 bg-amber-400 text-sm font-black tracking-widest text-slate-950 uppercase transition active:translate-y-0.5"
          >
            <Flame className="h-5 w-5" />
            TAP TO RELEASE!
          </button>
        ) : isAwaitCast && slotState ? (
          <button
            type="button"
            disabled={!canInteract}
            onClick={onCast}
            aria-label="Cast spells"
            className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border-2 border-emerald-950 border-b-4 bg-emerald-400 text-sm font-black tracking-widest text-slate-950 uppercase transition active:translate-y-0.5 disabled:opacity-45"
          >
            <Flame className="h-5 w-5" />
            CAST!
          </button>
        ) : (
          <button
            type="button"
            disabled={!canInteract || isRolling}
            onClick={onSpin}
            aria-label={bonusSpinPending ? 'Bonus Re-Spin!' : 'SPIN!'}
            className={`flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border-2 border-b-4 text-base font-black tracking-widest text-slate-950 uppercase transition active:translate-y-0.5 disabled:opacity-45 ${
              bonusSpinPending
                ? 'border-amber-900 bg-amber-400'
                : 'border-amber-900 bg-yellow-400'
            }`}
          >
            <Sparkles className="h-5 w-5" />
            {isRolling ? 'SPINNING…' : bonusSpinPending ? 'BONUS SPIN!' : 'SPIN!'}
          </button>
        )}

        {(() => {
          const mode: 0 | 1 | 2 = autoMode ?? (autoSpin ? 1 : 0);
          return (
            <button
              type="button"
              onClick={onToggleAuto}
              aria-label={
                mode === 2
                  ? 'Auto mode 2 active (click to turn off)'
                  : mode === 1
                    ? 'Auto mode 1 active (click for auto mode 2)'
                    : 'Enable auto mode 1'
              }
              aria-pressed={mode > 0}
              className={`flex h-11 w-20 shrink-0 flex-col items-center justify-center rounded-xl border-2 border-[#3b2f2f] border-b-4 text-[10px] font-black tracking-wider uppercase transition active:translate-y-0.5 ${
                mode === 2
                  ? 'bg-[#facc15] text-[#3b2f2f]'
                  : mode === 1
                    ? 'bg-[#4ade80] text-[#14532d]'
                    : 'bg-[#fdf6e3] text-[#3b2f2f]'
              }`}
            >
              {mode > 0 ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              <span className="mt-0.5 leading-none">
                {mode === 2 ? 'AUTO 2' : mode === 1 ? 'AUTO 1' : 'AUTO'}
              </span>
            </button>
          );
        })()}
      </div>
    </div>
  );
}
