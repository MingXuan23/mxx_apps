import { STONE_META } from '../engine/constants';
import type { StoneType } from '../engine/types';
import stonesUrl from '../assets/stones.png';

const STONE_INDEX: Record<StoneType, number> = {
  general: 0,
  fire: 1,
  ice: 2,
  void: 3,
  time: 4,
  earth: 5,
  electric: 6,
  soul: 7,
};

interface StoneSpriteProps {
  type: StoneType;
  tier?: number;
  isOverTier?: boolean;
  size?: number;
  className?: string;
}

/**
 * Renders a crisp 32×32 HD pixel-art stone gem from stones.png.
 * UX Fix:
 * - Tier 1 normal stones show NO badge so 100% of the stone art & rune symbol stays unobstructed!
 * - Tier 2+ (or over-tier) renders a tiny centered rim pill tucked at the very bottom edge
 *   so adjacent mergeable stones and inner symbols are always effortless to read.
 */
export function StoneSprite({
  type,
  tier,
  isOverTier = false,
  size = 28,
  className = '',
}: StoneSpriteProps) {
  const idx = STONE_INDEX[type] ?? 0;
  const meta = STONE_META[type];
  const showBadge = tier !== undefined && (tier >= 2 || isOverTier);

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center select-none ${className}`}
      style={{ width: size, height: size }}
      aria-label={`${meta.name}${tier ? ` tier ${tier}` : ''}`}
    >
      <span
        style={{
          width: size,
          height: size,
          backgroundImage: `url(${stonesUrl})`,
          backgroundSize: `${size * 8}px ${size}px`,
          backgroundPosition: `${-idx * size}px 0px`,
          imageRendering: 'pixelated',
        }}
        className="block"
      />
      {showBadge && (
        <span
          className={`pointer-events-none absolute -bottom-1.5 left-1/2 flex h-3 min-w-3 -translate-x-1/2 items-center justify-center rounded-full px-1 font-mono text-[8px] leading-none font-black shadow ${
            isOverTier
              ? 'bg-red-950 text-[#ff4d4d] ring-1 ring-red-500'
              : 'bg-slate-950/95 text-amber-200 ring-1 ring-amber-400/70'
          }`}
        >
          {tier}
        </span>
      )}
    </span>
  );
}
