import { useState } from 'react';
import { BookOpen, Trophy, X } from 'lucide-react';
import {
  BIOME_NAMES,
  CHAOS_TIERS,
  ENEMIES,
  ITEMS,
  RARITY_LABELS,
  REACTIONS,
  SPELLS,
} from '../registries';
import type { RWizardCompendium, RWizardRecords } from '../types';
import { CATEGORY_LIGHT_META, TIER_INK_TEXT } from './ActiveGridPanel';

type CompendiumTab = 'items' | 'spells' | 'bestiary' | 'records';

export interface CompendiumDrawerProps {
  compendium: RWizardCompendium;
  records: RWizardRecords;
  onClose: () => void;
}

export function CompendiumDrawer({
  compendium,
  records,
  onClose,
}: CompendiumDrawerProps) {
  const [tab, setTab] = useState<CompendiumTab>('items');

  const itemSet = new Set(compendium.discoveredItemIds);
  const spellSet = new Set(compendium.discoveredSpellIds);
  const enemySet = new Set(compendium.defeatedEnemyIds);

  const tabs: { id: CompendiumTab; label: string; count?: string }[] = [
    { id: 'items', label: 'Items', count: `${itemSet.size}/${ITEMS.length}` },
    { id: 'spells', label: 'Spells', count: `${spellSet.size}/${SPELLS.length}` },
    { id: 'bestiary', label: 'Foes', count: `${enemySet.size}/${ENEMIES.length}` },
    { id: 'records', label: 'Records' },
  ];

  return (
    <div
      className="absolute inset-0 z-50 flex items-center justify-center overflow-hidden bg-[#3b2f2f]/60 p-3 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Compendium and records"
    >
      <div className="flex max-h-full w-full flex-col overflow-hidden rounded-3xl border-[3px] border-[#3b2f2f] border-b-[6px] bg-[#f5e6c8] text-[#3b2f2f] shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b-[3px] border-[#3b2f2f] bg-[#fdf6e3] px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg border-2 border-[#3b2f2f] bg-[#ddd6fe]">
              <BookOpen className="h-4 w-4 text-[#5b21b6]" />
            </span>
            <h2 className="text-sm font-black text-[#3b2f2f]">Arcane Compendium</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close compendium"
            className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#3b2f2f] bg-[#f5e6c8] text-[#3b2f2f] active:translate-y-0.5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid shrink-0 grid-cols-4 gap-1 border-b-2 border-[#3b2f2f] bg-[#eedbb8] p-1.5">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              aria-pressed={tab === t.id}
              className={`rounded-xl border-2 px-1.5 py-1.5 text-[10px] font-black transition ${
                tab === t.id
                  ? 'border-[#3b2f2f] bg-[#fde047] text-[#3b2f2f]'
                  : 'border-transparent text-[#6b5344] hover:bg-[#fdf6e3]/70'
              }`}
            >
              <div>{t.label}</div>
              {t.count && <div className="font-mono text-[8px] opacity-80">{t.count}</div>}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">
          {tab === 'items' && (
            <div className="space-y-1.5">
              {ITEMS.map((item) => {
                const discovered = itemSet.has(item.id);
                const cat = CATEGORY_LIGHT_META[item.category];
                const tierInk = TIER_INK_TEXT[item.tier];
                return (
                  <div
                    key={item.id}
                    className={`rounded-xl border-2 p-2 ${
                      discovered ? cat.card : 'border-[#c7b192] bg-[#eedbb8]/70 opacity-75'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-xs font-black ${tierInk}`}>
                        {cat.icon} {item.name}
                      </span>
                      <span className={`rounded border border-[#3b2f2f]/25 bg-white/80 px-1 text-[9px] font-black ${tierInk}`}>
                        T{item.tier} {RARITY_LABELS[item.tier]}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[10px] font-semibold text-[#3b2f2f]">
                      {item.effectSummary}
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'spells' && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                {SPELLS.map((spell) => {
                  const cat = CATEGORY_LIGHT_META[spell.element];
                  return (
                    <div key={spell.id} className={`rounded-xl border-2 p-2 ${cat.card}`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-[#3b2f2f]">
                          {cat.icon} {spell.name}
                        </span>
                        <span
                          className={`rounded border border-[#3b2f2f]/30 px-1.5 py-0.5 text-[8px] font-black uppercase ${
                            spell.tier === 'ultra'
                              ? 'bg-[#fde047] text-[#3b2f2f]'
                              : spell.tier === 'rare'
                                ? 'bg-[#bae6fd] text-[#0c4a6e]'
                                : 'bg-white text-[#475569]'
                          }`}
                        >
                          {spell.tier}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[10px] font-semibold text-[#3b2f2f]">
                        {spell.effectSummary}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-1.5">
                <p className="text-[10px] font-black tracking-wider text-[#be185d] uppercase">
                  Chaos Priority (T3–T5 General)
                </p>
                {CHAOS_TIERS.map((c) => (
                  <div key={c.tier} className="rounded-xl border-2 border-[#be185d] bg-[#fdf2f8] p-2">
                    <div className="text-xs font-black text-[#9d174d]">{c.name}</div>
                    <p className="mt-0.5 text-[10px] font-semibold text-[#3b2f2f]">{c.summary}</p>
                  </div>
                ))}
              </div>

              <div className="space-y-1.5">
                <p className="text-[10px] font-black tracking-wider text-[#b45309] uppercase">
                  2-Element Reactions
                </p>
                {REACTIONS.map((r) => (
                  <div key={r.id} className="rounded-xl border-2 border-[#b45309] bg-[#fffbeb] p-2">
                    <div className="text-xs font-black text-[#92400e]">{r.name}</div>
                    <p className="mt-0.5 text-[10px] font-semibold text-[#3b2f2f]">{r.summary}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'bestiary' && (
            <div className="space-y-1.5">
              {ENEMIES.map((enemy) => {
                const defeated = enemySet.has(enemy.id);
                return (
                  <div
                    key={enemy.id}
                    className={`rounded-xl border-2 p-2 ${
                      defeated
                        ? 'border-[#3b2f2f] bg-[#fdf6e3]'
                        : 'border-[#c7b192] bg-[#eedbb8]/70 opacity-75'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-[#3b2f2f]">{enemy.name}</span>
                      <span className="rounded border border-[#3b2f2f]/30 bg-[#f5e6c8] px-1.5 py-0.5 text-[8px] font-black text-[#3b2f2f] uppercase">
                        {enemy.rank}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[10px] font-semibold text-[#6b5344]">
                      {BIOME_NAMES[enemy.biome]}
                      {enemy.traits.length > 0 ? ` · ${enemy.traits.join(', ')}` : ''}
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'records' && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 rounded-2xl border-2 border-[#3b2f2f] bg-[#fef3c7] p-3">
                <Trophy className="h-5 w-5 text-[#b45309]" />
                <div>
                  <p className="text-[10px] font-black text-[#92400e] uppercase">Best Run</p>
                  <p className="font-mono text-sm font-black text-[#3b2f2f]">
                    {records.bestStage > 0
                      ? records.bestStage >= 4
                        ? `Endless E${records.bestStage - 3} · P${records.bestPush}`
                        : `Stage ${records.bestStage} · Push ${records.bestPush}`
                      : 'No runs yet'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl border-2 border-[#3b2f2f] bg-[#fdf6e3] p-2.5">
                  <p className="text-[10px] font-bold text-[#6b5344]">Total Runs</p>
                  <p className="font-mono text-base font-black text-[#3b2f2f]">{records.totalRuns}</p>
                </div>
                <div className="rounded-xl border-2 border-[#3b2f2f] bg-[#fdf6e3] p-2.5">
                  <p className="text-[10px] font-bold text-[#6b5344]">Stage 3 Wins</p>
                  <p className="font-mono text-base font-black text-[#047857]">
                    {records.totalWins}
                  </p>
                </div>
                <div className="rounded-xl border-2 border-[#3b2f2f] bg-[#fdf6e3] p-2.5">
                  <p className="text-[10px] font-bold text-[#6b5344]">Highest Hit</p>
                  <p className="font-mono text-base font-black text-[#c2410c]">
                    {records.highestSingleHit}
                  </p>
                </div>
                <div className="rounded-xl border-2 border-[#3b2f2f] bg-[#fdf6e3] p-2.5">
                  <p className="text-[10px] font-bold text-[#6b5344]">Most Stones</p>
                  <p className="font-mono text-base font-black text-[#0e7490]">
                    {records.mostStonesHeld}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
