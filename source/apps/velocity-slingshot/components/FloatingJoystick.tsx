import { useRef, useState, type PointerEvent } from 'react';
import { compute360JoystickVector } from '../engine/powerUpsAndProgression';
import type { JoystickVector } from '../types';

interface FloatingJoystickProps {
  disabled: boolean;
  onVectorChange: (vec: JoystickVector) => void;
  hintText?: string;
}

const MAX_RADIUS = 56;

/**
 * Full 360° analog floating virtual joystick.
 * Appears wherever the player presses inside the 3D viewport above/outside the power-up dock.
 * - Left / Right: Steering
 * - Up: Aero-Tuck (reduces friction & drag loss, never self-accelerates)
 * - Down: Foot-Brake (increases friction to slow deliberately)
 */
export function FloatingJoystick({ disabled, onVectorChange, hintText }: FloatingJoystickProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const originRef = useRef<{ x: number; y: number } | null>(null);

  const [visual, setVisual] = useState<{
    active: boolean;
    originX: number;
    originY: number;
    knobX: number;
    knobY: number;
    angleDeg: number;
    magnitude: number;
    pitchY: number;
  }>({
    active: false,
    originX: 0,
    originY: 0,
    knobX: 0,
    knobY: 0,
    angleDeg: 0,
    magnitude: 0,
    pitchY: 0,
  });

  const resetStick = () => {
    pointerIdRef.current = null;
    originRef.current = null;
    setVisual((prev) => ({ ...prev, active: false, knobX: 0, knobY: 0, magnitude: 0, pitchY: 0 }));
    onVectorChange({
      active: false,
      steerX: 0,
      pitchY: 0,
      angleRad: 0,
      magnitude: 0,
    });
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (disabled || pointerIdRef.current !== null) return;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    pointerIdRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);

    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    originRef.current = { x, y };

    setVisual({
      active: true,
      originX: x,
      originY: y,
      knobX: 0,
      knobY: 0,
      angleDeg: 0,
      magnitude: 0,
      pitchY: 0,
    });
    onVectorChange({
      active: true,
      steerX: 0,
      pitchY: 0,
      angleRad: 0,
      magnitude: 0,
    });
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (disabled || pointerIdRef.current !== e.pointerId || !originRef.current) return;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;

    const dx = e.clientX - rect.left - originRef.current.x;
    const dy = e.clientY - rect.top - originRef.current.y;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, MAX_RADIUS);
    const angleRad = Math.atan2(dy, dx);
    const knobX = Math.cos(angleRad) * clampedDist;
    const knobY = Math.sin(angleRad) * clampedDist;

    const vec = compute360JoystickVector(dx, dy, MAX_RADIUS);
    setVisual({
      active: true,
      originX: originRef.current.x,
      originY: originRef.current.y,
      knobX,
      knobY,
      angleDeg: (angleRad * 180) / Math.PI,
      magnitude: vec.magnitude,
      pitchY: vec.pitchY,
    });
    onVectorChange(vec);
  };

  const handlePointerUpOrCancel = (e: PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    resetStick();
  };

  const stanceLabel =
    visual.pitchY > 0.35 ? 'TUCK' : visual.pitchY < -0.35 ? 'BRAKE' : '360°';

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
      className="relative h-full w-full touch-none select-none"
      aria-label="360 degree floating virtual joystick area"
    >
      {!visual.active && hintText && !disabled && (
        <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center">
          <span className="rounded-full bg-slate-950/55 px-3 py-1 text-[11px] font-medium tracking-wide text-white/80 backdrop-blur-sm">
            {hintText}
          </span>
        </div>
      )}

      {visual.active && (
        <div
          className="pointer-events-none absolute"
          style={{
            left: visual.originX,
            top: visual.originY,
            transform: 'translate(-50%, -50%)',
          }}
        >
          {/* Outer 360° compass ring */}
          <div className="relative flex h-[120px] w-[120px] items-center justify-center rounded-full border-2 border-white/45 bg-slate-950/35 shadow-xl backdrop-blur-[2px]">
            {/* Cardinal compass ticks */}
            <span className="absolute top-1.5 text-[8px] font-bold tracking-wider text-cyan-200/90">
              ▲
            </span>
            <span className="absolute bottom-1.5 text-[8px] font-bold tracking-wider text-amber-200/90">
              ▼
            </span>
            <span className="absolute left-2 text-[9px] font-bold text-white/75">◀</span>
            <span className="absolute right-2 text-[9px] font-bold text-white/75">▶</span>

            {/* Directional 360° vector line */}
            {visual.magnitude > 0.05 && (
              <div
                className="absolute top-1/2 left-1/2 h-1 origin-left rounded-full bg-gradient-to-r from-cyan-400/30 to-cyan-300"
                style={{
                  width: `${Math.max(8, visual.magnitude * MAX_RADIUS)}px`,
                  transform: `translateY(-50%) rotate(${visual.angleDeg}deg)`,
                }}
              />
            )}

            {/* Inner deadzone ring */}
            <div className="h-9 w-9 rounded-full border border-white/25 bg-white/5" />

            {/* Floating analog thumb knob */}
            <div
              className={`absolute flex h-12 w-12 items-center justify-center rounded-full border-2 shadow-lg transition-colors ${
                visual.pitchY > 0.35
                  ? 'border-cyan-200 bg-cyan-500/80 text-white'
                  : visual.pitchY < -0.35
                    ? 'border-amber-200 bg-amber-500/85 text-slate-950'
                    : 'border-white/90 bg-white/35 text-white backdrop-blur-sm'
              }`}
              style={{
                transform: `translate(${visual.knobX}px, ${visual.knobY}px)`,
              }}
            >
              <span className="text-[9px] font-black tracking-tight">{stanceLabel}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
