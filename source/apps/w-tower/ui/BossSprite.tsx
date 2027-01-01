import bossesUrl from '../assets/bosses.png';
import type { BossId } from '../engine/types';

const BOSS_ROW: Record<BossId, number> = {
  'king-gelatin': 0,
  'acid-matriarch': 1,
  'bone-general': 2,
  'lich-overseer': 3,
  'goblin-alchemist': 4,
  'scrap-bombardier': 5,
  'elder-drake': 6,
  'storm-wyrm': 7,
};

interface BossSpriteProps {
  bossId: BossId;
  size?: number;
  className?: string;
}

/** Renders a crisp 64×64 frame of a boss from bosses.png. */
export function BossSprite({ bossId, size = 48, className = '' }: BossSpriteProps) {
  const row = BOSS_ROW[bossId] ?? 0;
  return (
    <span
      className={`inline-block shrink-0 ${className}`}
      style={{
        width: size,
        height: size,
        backgroundImage: `url(${bossesUrl})`,
        backgroundSize: `${size * 2}px ${size * 8}px`,
        backgroundPosition: `0px ${-row * size}px`,
        imageRendering: 'pixelated',
      }}
      aria-hidden="true"
    />
  );
}
