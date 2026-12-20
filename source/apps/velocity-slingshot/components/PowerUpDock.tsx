import { MAX_POWERUP_SLOTS, MAX_POWERUP_STACK, POWER_UP_BY_ID } from '../registries';
import type { HudLayoutMode, PowerUpSlot } from '../types';

interface PowerUpDockProps {
  slots: PowerUpSlot[];
  layout: HudLayoutMode;
  stalling: boolean;
  onActivateSlot: (slotIndex: number) => void;
  slotFullFlash?: boolean;
}

const STALL_RESCUE_TYPES = new Set(['rocket', 'shockwave', 'tornado', 'glider', 'titan']);

/**
 * Renders the 3 power-up slots (max ×5 stack each).
 * Supports both commuter one-handed layouts selectable from in-game settings:
 * - 'bottom-bar': Clean 3-card dock strictly below the floating joystick zone.
 * - 'arc-right' / 'arc-left': Ergonomic thumb-arc corner cluster.
 */
export function PowerUpDock({
  slots,
  layout,
  stalling,
  onActivateSlot,
  slotFullFlash = false,
}: PowerUpDockProps) {
  const indices = Array.from({ length: MAX_POWERUP_SLOTS }, (_, i) => i);

  if (layout === 'arc-right' || layout === 'arc-left') {
    const isRight = layout === 'arc-right';
    const arcOffsets = [
      isRight ? 'translate(-96px, 0px)' : 'translate(96px, 0px)',
      isRight ? 'translate(-66px, -62px)' : 'translate(66px, -62px)',
      isRight ? 'translate(0px, -96px)' : 'translate(0px, -96px)',
    ];

    return (
      <div
        className={`pointer-events-none absolute bottom-5 z-20 h-36 w-36 ${
          isRight ? 'right-4' : 'left-4'
        }`}
      >
        {indices.map((slotIdx) => {
          const slot = slots[slotIdx];
          const meta = slot ? POWER_UP_BY_ID[slot.type] : null;
          const canSaveStall = Boolean(stalling && slot && STALL_RESCUE_TYPES.has(slot.type));

          return (
            <button
              key={slotIdx}
              type="button"
              disabled={!slot}
              onClick={() => onActivateSlot(slotIdx)}
              aria-label={
                slot && meta
                  ? `Use ${meta.name} (${slot.count} left)`
                  : `Empty power-up slot ${slotIdx + 1}`
              }
              style={{ transform: arcOffsets[slotIdx] }}
              className={`pointer-events-auto absolute bottom-0 flex h-[62px] w-[62px] flex-col items-center justify-center rounded-full border-2 shadow-xl backdrop-blur-md transition active:scale-90 ${
                isRight ? 'right-0' : 'left-0'
              } ${
                slot && meta
                  ? `${meta.bgClass} ${meta.borderClass} text-white ${
                      canSaveStall ? 'animate-bounce ring-4 ring-rose-400' : ''
                    }`
                  : slotFullFlash
                    ? 'animate-pulse border-rose-400 bg-rose-950/60 text-rose-200'
                    : 'border-white/20 bg-slate-950/55 text-white/30'
              }`}
            >
              {slot && meta ? (
                <>
                  <span className="text-2xl leading-none">{meta.icon}</span>
                  <span className="mt-0.5 rounded-full bg-slate-950/80 px-1.5 text-[10px] font-black leading-tight text-white">
                    ×{slot.count}
                  </span>
                </>
              ) : (
                <span className="text-[10px] font-bold">{slotIdx + 1}</span>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  // Default: Bottom 3-Card Bar (zero conflict with floating 360° joystick above it)
  return (
    <div
      className={`relative z-20 flex items-center gap-2 border-t px-3 py-2.5 backdrop-blur-md transition ${
        slotFullFlash
          ? 'border-rose-400/70 bg-rose-950/80'
          : 'border-white/10 bg-slate-950/85'
      }`}
    >
      {indices.map((slotIdx) => {
        const slot = slots[slotIdx];
        const meta = slot ? POWER_UP_BY_ID[slot.type] : null;
        const canSaveStall = Boolean(stalling && slot && STALL_RESCUE_TYPES.has(slot.type));

        return (
          <button
            key={slotIdx}
            type="button"
            disabled={!slot}
            onClick={() => onActivateSlot(slotIdx)}
            aria-label={
              slot && meta
                ? `Use ${meta.name} (${slot.count} left)`
                : `Empty power-up slot ${slotIdx + 1}`
            }
            className={`relative flex h-16 flex-1 flex-col items-center justify-center overflow-hidden rounded-2xl border-2 transition active:scale-95 ${
              slot && meta
                ? `${meta.bgClass} ${meta.borderClass} bg-gradient-to-b from-white/10 to-black/35 text-white shadow-[0_8px_22px_rgba(0,0,0,0.45)] ${
                    canSaveStall ? 'animate-pulse ring-2 ring-rose-400' : ''
                  }`
                : 'border-dashed border-white/20 bg-white/5 text-white/30'
            }`}
          >
            {slot && meta ? (
              <>
                <div className="flex items-center gap-1.5">
                  <span className="text-2xl leading-none drop-shadow">{meta.icon}</span>
                  <span className="rounded-lg bg-slate-950/80 px-1.5 py-0.5 text-xs font-black text-white ring-1 ring-white/15">
                    ×{slot.count}
                  </span>
                </div>
                <span className="mt-0.5 text-[10px] font-extrabold tracking-wide text-white/95">
                  {canSaveStall ? 'TAP TO SAVE!' : meta.shortName}
                </span>
                {/* 5 segmented LED charge pips (max 5 stack) */}
                <div className="mt-1 flex w-4/5 items-center gap-0.5">
                  {Array.from({ length: MAX_POWERUP_STACK }, (_, pip) => (
                    <span
                      key={pip}
                      className="h-1 flex-1 rounded-full transition-all"
                      style={{
                        backgroundColor: pip < slot.count ? meta.color : 'rgba(255,255,255,0.16)',
                      }}
                    />
                  ))}
                </div>
              </>
            ) : (
              <span className="text-[11px] font-semibold">Slot {slotIdx + 1}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
