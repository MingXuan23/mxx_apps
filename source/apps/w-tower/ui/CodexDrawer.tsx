import { X } from 'lucide-react';
import { useState } from 'react';
import { ALL_STONES, FAMILY_WEAKNESS_LABEL, FREE_MERGE_TIER_CAP, STONE_META } from '../engine/constants';
import { BOSS_DEFS } from '../engine/enemies';
import { MAGIC_BOOKS } from '../engine/magicBooks';
import type { BossId, GameState, WTowerCodex } from '../engine/types';
import { BossSprite } from './BossSprite';
import { StoneSprite } from './StoneSprite';

interface CodexDrawerProps {
  open: boolean;
  state: GameState;
  codex: WTowerCodex;
  onClose: () => void;
}

export function CodexDrawer({ open, state, codex, onClose }: CodexDrawerProps) {
  const [tab, setTab] = useState<'stones' | 'books' | 'bosses'>('books');
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-label="Arcane Codex"
      className="absolute inset-0 z-40 flex max-h-full items-center overflow-y-auto overscroll-contain bg-slate-950/88 p-3 backdrop-blur-sm"
    >
      <div className="mx-auto my-auto flex max-h-[88dvh] w-full max-w-xs flex-col overflow-hidden rounded-2xl border border-amber-400/40 bg-slate-900 shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-3.5 py-2.5">
          <h2 className="text-sm font-black text-amber-300">Arcane Codex</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close codex"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex shrink-0 gap-1 border-b border-slate-800 bg-slate-950/50 p-1.5">
          {(['books', 'stones', 'bosses'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`flex-1 rounded-lg py-1 text-[10px] font-black uppercase transition ${
                tab === t ? 'bg-amber-400 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              {t === 'books' ? `Books (${MAGIC_BOOKS.length})` : t === 'stones' ? 'Stones (8)' : 'Bosses (8)'}
            </button>
          ))}
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto overscroll-contain p-3">
          {tab === 'books' &&
            MAGIC_BOOKS.map((book) => {
              const eq = state.equippedBooks.find((b) => b?.bookId === book.id);
              const active = Boolean(eq);
              const seen = codex.books.includes(book.id) || state.unlockedBooks.includes(book.id) || active;
              return (
                <div
                  key={book.id}
                  style={{ borderLeftColor: book.color }}
                  className={`rounded-lg border border-slate-800 border-l-4 bg-slate-800/50 p-2 ${
                    active ? '' : seen ? 'opacity-80' : 'opacity-55'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black text-white">
                      {book.name} {eq ? `(Lv${eq.level})` : ''}
                    </span>
                    <span
                      className="rounded px-1 py-0.5 text-[8px] font-black text-slate-950"
                      style={{ backgroundColor: book.color }}
                    >
                      {book.length}S · {book.baseCooldown}s CD
                    </span>
                  </div>
                  <p className="mt-0.5 text-[9px] text-amber-200/90">
                    {book.variablePattern ?? book.pattern?.map((p) => STONE_META[p].name).join(' + ')}
                  </p>
                  <p className="text-[9px] text-slate-300">{book.summary}</p>
                </div>
              );
            })}

          {tab === 'stones' &&
            ALL_STONES.map((st) => {
              const u = state.stoneUnlocks[st];
              return (
                <div
                  key={st}
                  className="flex items-center gap-2.5 rounded-lg border border-slate-800 bg-slate-800/50 p-2"
                >
                  <StoneSprite type={st} tier={u.unlockedTier} size={26} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-white">{STONE_META[st].name}</span>
                      <span className="text-[9px] font-bold text-amber-300">
                        {u.unlocked ? `Cap T${STONE_META[st].mergeable ? Math.max(FREE_MERGE_TIER_CAP, u.unlockedTier) : u.unlockedTier}${u.branch ? `·${u.branch}` : ''}` : 'Locked'}
                      </span>
                    </div>
                    <p className="text-[9px] text-slate-400">
                      {st === 'general'
                        ? '1-time buff stone (consumed on 1.5s absorb)'
                        : st === 'time'
                          ? 'Persistent · Haste + merge swap / stun shield'
                          : 'Persistent · 2×Tap Center to merge · 2×Tap stone to Lock 🔒'}
                    </p>
                  </div>
                </div>
              );
            })}

          {tab === 'bosses' &&
            (Object.keys(BOSS_DEFS) as BossId[]).map((id) => {
              const b = BOSS_DEFS[id];
              const slain = codex.bosses.includes(id);
              return (
                <div
                  key={id}
                  className="flex items-start gap-2.5 rounded-lg border border-slate-800 bg-slate-800/50 p-2"
                >
                  <div className="shrink-0 rounded-lg border border-slate-700 bg-slate-950 p-0.5">
                    <BossSprite bossId={id} size={36} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-[11px] font-black text-white">{b.name}</span>
                      <span className="shrink-0 text-[8px] font-bold text-amber-300 uppercase">
                        {b.family} {slain ? '✓' : ''}
                      </span>
                    </div>
                    <p className="text-[9px] leading-snug text-slate-300">{b.description}</p>
                    <p className="mt-0.5 text-[8px] text-slate-400">
                      CD: <strong className="text-amber-200">{b.cooldown}s</strong> · Armor:{' '}
                      <strong className="text-white">{b.armor}</strong> ·{' '}
                      <span className="text-rose-300">{FAMILY_WEAKNESS_LABEL[b.family]}</span>
                    </p>
                  </div>
                </div>
              );
            })}
        </div>
      </div>
    </div>
  );
}
