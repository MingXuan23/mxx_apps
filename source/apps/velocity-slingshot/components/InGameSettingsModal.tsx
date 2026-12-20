import { Volume2, VolumeX, X } from 'lucide-react';
import type { HudLayoutMode } from '../types';

interface InGameSettingsModalProps {
  hudLayout: HudLayoutMode;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onSelectHudLayout: (layout: HudLayoutMode) => void;
  onClose: () => void;
}

const LAYOUT_OPTIONS: Array<{
  id: HudLayoutMode;
  title: string;
  desc: string;
  diagram: string;
}> = [
  {
    id: 'bottom-bar',
    title: 'Bottom 3-Card Bar',
    desc: 'Wide dock at bottom. Drag anywhere above it for the 360° joystick.',
    diagram: '[ 🚀 ] [ 🛡️ ] [ 🌪️ ]',
  },
  {
    id: 'arc-right',
    title: 'Right Thumb-Arc',
    desc: 'Curved lower-right power-up cluster for one-handed right-thumb grip.',
    diagram: '       ╭• • •╯',
  },
  {
    id: 'arc-left',
    title: 'Left Thumb-Arc',
    desc: 'Curved lower-left power-up cluster for one-handed left-thumb grip.',
    diagram: '╰• • •╮       ',
  },
];

/**
 * In-game gameplay settings (intentionally scoped inside Velocity Slingshot,
 * NOT inside Mxx Apps global Settings).
 */
export function InGameSettingsModal({
  hudLayout,
  soundEnabled,
  onToggleSound,
  onSelectHudLayout,
  onClose,
}: InGameSettingsModalProps) {
  return (
    <div
      role="dialog"
      aria-label="In-game gameplay settings"
      className="absolute inset-0 z-50 flex items-center justify-center overflow-hidden bg-slate-950/80 p-3 backdrop-blur-sm sm:p-4"
    >
      <div className="flex max-h-full w-full max-w-xs flex-col overflow-hidden rounded-3xl border border-white/15 bg-slate-900 text-white shadow-2xl">
        {/* Sticky Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-5 pt-4 pb-3">
          <div>
            <h2 className="text-base font-bold">Gameplay Settings</h2>
            <p className="text-[11px] text-slate-400">One-handed commuter controls</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-xl bg-white/10 p-1.5 text-slate-200 transition hover:bg-white/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-3.5">
          {/* Sound & BGM Toggle */}
          <button
            type="button"
            onClick={onToggleSound}
            className={`flex w-full items-center justify-between rounded-2xl border px-3.5 py-2.5 text-left transition ${
              soundEnabled
                ? 'border-cyan-400/60 bg-cyan-500/15 text-white'
                : 'border-white/10 bg-white/5 text-slate-300'
            }`}
          >
            <span className="flex items-center gap-2 text-xs font-bold">
              {soundEnabled ? (
                <Volume2 className="h-4 w-4 shrink-0 text-cyan-300" />
              ) : (
                <VolumeX className="h-4 w-4 shrink-0 text-slate-400" />
              )}
              BGM & Sound Effects
            </span>
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${
                soundEnabled ? 'bg-cyan-400 text-slate-950' : 'bg-white/10 text-slate-400'
              }`}
            >
              {soundEnabled ? 'ON' : 'OFF'}
            </span>
          </button>

          <div className="space-y-2.5">
            <p className="text-[11px] font-bold tracking-wider text-cyan-300 uppercase">
              Power-Up Slot Layout
            </p>
            {LAYOUT_OPTIONS.map((opt) => {
              const active = hudLayout === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onSelectHudLayout(opt.id)}
                  className={`w-full rounded-2xl border p-3 text-left transition ${
                    active
                      ? 'border-cyan-400 bg-cyan-500/15 ring-1 ring-cyan-400/50'
                      : 'border-white/10 bg-white/5 hover:bg-white/10'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold">{opt.title}</span>
                    {active && (
                      <span className="shrink-0 rounded-full bg-cyan-400 px-2 py-0.5 text-[10px] font-black text-slate-950">
                        ACTIVE
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-300">{opt.desc}</p>
                  <p className="mt-1.5 font-mono text-[10px] tracking-widest text-cyan-200/80">
                    {opt.diagram}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-3 text-[11px] text-slate-300">
            <p className="font-semibold text-white">360° Joystick Controls</p>
            <p className="mt-0.5">
              Drag anywhere on the road: <b>Left/Right</b> steer, <b>Up</b> aero-tuck (less drag),{' '}
              <b>Down</b> foot-brake. Desktop: <kbd className="rounded bg-white/15 px-1">WASD</kbd> /
              Arrows + <kbd className="rounded bg-white/15 px-1">1</kbd>{' '}
              <kbd className="rounded bg-white/15 px-1">2</kbd>{' '}
              <kbd className="rounded bg-white/15 px-1">3</kbd>.
            </p>
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="shrink-0 border-t border-white/10 px-5 pt-3 pb-4">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-2xl bg-cyan-500 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-cyan-400"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
