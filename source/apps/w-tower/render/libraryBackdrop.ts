/**
 * Animated ambient particles & candle flicker specs for the desktop Arcane Library frame.
 * Rendered lightly on CSS/DOM or a tiny overlay canvas flanking the centered 9:16 portrait cabinet.
 */
export interface LibraryRuneMote {
  id: number;
  side: 'left' | 'right';
  xPct: number;
  yPct: number;
  glyph: string;
  speed: number;
  delay: number;
}

const RUNES = ['ᛟ', 'ᚨ', 'ᚱ', 'ᚦ', '✦', '✧', '◈', '⟁'];

export function createLibraryRunes(): LibraryRuneMote[] {
  return Array.from({ length: 14 }, (_, i) => ({
    id: i,
    side: i % 2 === 0 ? 'left' : 'right',
    xPct: 6 + ((i * 13) % 20),
    yPct: 12 + ((i * 19) % 72),
    glyph: RUNES[i % RUNES.length],
    speed: 6 + (i % 4) * 2.2,
    delay: (i * 0.7) % 5,
  }));
}
