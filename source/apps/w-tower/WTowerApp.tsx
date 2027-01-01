import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MiniAppProps } from '@main/core/registry/types';
import { soundEngine } from './audio/soundEngine';
import libraryFrameUrl from './assets/arcane-library-frame.png';
import {
  BAND_DEFENSE_END,
  BAND_WALL_Y,
  CANVAS_SCALE,
  LOGICAL_WIDTH,
  TOWER_POSITIONS,
  TOWER_SIDES,
} from './engine/constants';
import {
  applyChallengeModalReward,
  claimChallengeReward,
  type ChallengeChoiceKind,
} from './engine/challenges';
import {
  compactAndMergeTower,
  swapHexSlots,
  syncAllMergeHighlights,
  toggleStoneLock,
} from './engine/hexArray';
import {
  castEquippedMagicBook,
  collectMagicBookStones,
  toggleMagicBookAutoCollect,
  upgradeEquippedMagicBook,
} from './engine/magicBooks';
import {
  createInitialGameState,
  drainEvents,
  restoreActiveRun,
  serializeActiveRun,
  startNewRun,
  stepSimulation,
} from './engine/simulation';
import {
  collectPendingAutoStone,
  cycleAutoFeedTarget,
  refillTowerFromQueue,
  smeltOverflowStones,
  swapQueueWithTowerSlot,
  tapBattlefieldAt,
} from './engine/stoneQueue';
import { executeMagicBookUltraSpell } from './engine/stones';
import type {
  ActiveRunSnapshot,
  BossId,
  ElementalStoneType,
  GameState,
  StoneInstance,
  TowerSide,
  WTowerCodex,
  WTowerProfile,
  WTowerSettings,
} from './engine/types';
import {
  applyRewardOption,
  cancelReplaceEquippedBook,
  chooseTower2Side,
  confirmReplaceEquippedBook,
  confirmStartWave,
  enterEndlessMode,
  openRewardModal,
  skipPrepCountdown,
} from './engine/waveManager';
import { loadWTowerAssets, type WTowerAssets } from './render/assetLoader';
import { renderBattlefield } from './render/battlefieldRenderer';
import { createLibraryRunes } from './render/libraryBackdrop';
import {
  clearActiveRun,
  DEFAULT_CODEX,
  DEFAULT_PROFILE,
  DEFAULT_SETTINGS,
  loadActiveRun,
  loadCodex,
  loadProfile,
  loadSettings,
  saveActiveRun,
  saveCodex,
  saveProfile,
  saveSettings,
} from './storage';
import { BossInfoModal } from './ui/BossInfoModal';
import { ChallengeCompleteModal } from './ui/ChallengeCompleteModal';
import { CodexDrawer } from './ui/CodexDrawer';
import { HexArrayDock } from './ui/HexArrayDock';
import { InlineChallengeTracker } from './ui/InlineChallengeTracker';
import { MagicBookBar } from './ui/MagicBookBar';
import { ResultOverlay } from './ui/ResultOverlay';
import { RewardModal } from './ui/RewardModal';
import { RotateGuard } from './ui/RotateGuard';
import { StatsModal } from './ui/StatsModal';
import { StoneInspectorModal } from './ui/StoneInspectorModal';
import { StoneQueueBar } from './ui/StoneQueueBar';
import { TopHud } from './ui/TopHud';
import { TitleOverlay } from './ui/TitleOverlay';
import { TutorialModal } from './ui/TutorialModal';
import { WaveBriefingModal } from './ui/WaveBriefingModal';

export default function WTowerApp({ storage }: MiniAppProps) {
  const stateRef = useRef<GameState>(createInitialGameState());
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const assetsRef = useRef<WTowerAssets | null>(null);
  const [, setTick] = useState(0);

  const [profile, setProfile] = useState<WTowerProfile>(DEFAULT_PROFILE);
  const [codex, setCodex] = useState<WTowerCodex>(DEFAULT_CODEX);
  const [settings, setSettings] = useState<WTowerSettings>(DEFAULT_SETTINGS);
  const [savedRun, setSavedRun] = useState<ActiveRunSnapshot | null>(null);

  const [codexOpen, setCodexOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const pendingStartAfterTutorial = useRef(false);
  const [inspectedStone, setInspectedStone] = useState<StoneInstance | null>(null);
  const [inspectedBossId, setInspectedBossId] = useState<BossId | null>(null);
  const [isShortLandscape, setIsShortLandscape] = useState(false);

  const libraryRunes = useMemo(() => createLibraryRunes(), []);

  useEffect(() => {
    void loadWTowerAssets().then((a) => {
      assetsRef.current = a;
    });
    void Promise.all([
      loadProfile(storage),
      loadCodex(storage),
      loadSettings(storage),
      loadActiveRun(storage),
    ]).then(([p, c, s, run]) => {
      setProfile(p);
      setCodex(c);
      setSettings(s);
      setSavedRun(run);
      soundEngine.setConfig(s.sfxEnabled, s.bgmEnabled);
    });
  }, [storage]);

  useEffect(() => {
    const check = () => {
      setIsShortLandscape(window.innerWidth > window.innerHeight && window.innerHeight < 640);
    };
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  const persistAfterWave = useCallback(
    (s: GameState) => {
      const snap = serializeActiveRun(s);
      setSavedRun(snap);
      void saveActiveRun(storage, snap);
    },
    [storage],
  );

  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let uiAccum = 0;

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      const s = stateRef.current;
      const pauseForInspect =
        (inspectedStone !== null || statsOpen || inspectedBossId !== null) &&
        settings.longPressPausesWave;
      if (!isShortLandscape && !codexOpen && !tutorialOpen && !pauseForInspect) {
        const simDt = s.phase === 'playing' ? dt * s.gameSpeed : dt;
        stepSimulation(s, simDt);
      }

      const ev = drainEvents(s);
      for (const sfx of ev.sfx) soundEngine.play(sfx);
      if (ev.bossEntered) {
        soundEngine.setBgmMode('boss');
      }
      if (ev.bossDefeated) {
        soundEngine.setBgmMode('normal');
        setCodex((prev) => {
          if (prev.bosses.includes(ev.bossDefeated!)) return prev;
          const next = { ...prev, bosses: [...prev.bosses, ev.bossDefeated!] };
          void saveCodex(storage, next);
          return next;
        });
      }
      if (ev.branchLocked) {
        setCodex((prev) => {
          const existing = prev.branches[ev.branchLocked!.stone] ?? [];
          if (existing.includes(ev.branchLocked!.branch)) return prev;
          const next = {
            ...prev,
            branches: {
              ...prev.branches,
              [ev.branchLocked!.stone]: [...existing, ev.branchLocked!.branch],
            },
          };
          void saveCodex(storage, next);
          return next;
        });
      }
      if (ev.waveCleared !== null) {
        persistAfterWave(s);
        setProfile((prev) => {
          const next: WTowerProfile = {
            ...prev,
            bestEndlessWave: Math.max(prev.bestEndlessWave, s.wave),
            highestScore: Math.max(prev.highestScore, s.score),
            campaignClears: prev.campaignClears + (!s.isEndless && s.wave === 3 ? 1 : 0),
            totalBossesDefeated: prev.totalBossesDefeated + 1,
            totalMerges: prev.totalMerges + s.stats.merges,
            totalBooksCast: prev.totalBooksCast + s.stats.booksCast,
          };
          void saveProfile(storage, next);
          return next;
        });
      }
      if (ev.gameOver) {
        soundEngine.setBgmMode('normal');
        setSavedRun(null);
        void clearActiveRun(storage);
        setProfile((prev) => {
          const next: WTowerProfile = {
            ...prev,
            bestEndlessWave: Math.max(prev.bestEndlessWave, s.wave),
            highestScore: Math.max(prev.highestScore, s.score),
          };
          void saveProfile(storage, next);
          return next;
        });
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          renderBattlefield(ctx, s, assetsRef.current, settings.screenShake);
        }
      }

      uiAccum += dt;
      if (uiAccum >= 0.065) {
        uiAccum = 0;
        setTick((t) => (t + 1) % 100000);
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [
    codexOpen,
    inspectedBossId,
    inspectedStone,
    isShortLandscape,
    persistAfterWave,
    settings.longPressPausesWave,
    settings.screenShake,
    statsOpen,
    storage,
    tutorialOpen,
  ]);

  const forceRefresh = () => setTick((t) => (t + 1) % 100000);

  const beginNewRun = useCallback(() => {
    soundEngine.unlock();
    soundEngine.setBgmMode('normal');
    startNewRun(stateRef.current);
    setSavedRun(null);
    void clearActiveRun(storage);
    setProfile((prev) => {
      const next = { ...prev, totalRuns: prev.totalRuns + 1 };
      void saveProfile(storage, next);
      return next;
    });
    forceRefresh();
  }, [storage]);

  const handleStart = () => {
    if (!settings.tutorialSeen) {
      pendingStartAfterTutorial.current = true;
      setTutorialOpen(true);
      return;
    }
    beginNewRun();
  };

  const handleCloseTutorial = () => {
    setTutorialOpen(false);
    if (!settings.tutorialSeen) {
      const next: WTowerSettings = { ...settings, tutorialSeen: true };
      setSettings(next);
      void saveSettings(storage, next);
    }
    if (pendingStartAfterTutorial.current) {
      pendingStartAfterTutorial.current = false;
      beginNewRun();
    }
  };

  const handleResume = () => {
    if (!savedRun) return;
    soundEngine.unlock();
    soundEngine.setBgmMode('normal');
    restoreActiveRun(stateRef.current, savedRun);
    forceRefresh();
  };

  const handleCycleAutoFeed = () => {
    cycleAutoFeedTarget(stateRef.current);
    syncAllMergeHighlights(stateRef.current);
    forceRefresh();
  };

  const handleToggleSpeed = () => {
    stateRef.current.gameSpeed = stateRef.current.gameSpeed === 1 ? 2 : 1;
    forceRefresh();
  };

  const handleMerge = useCallback((side: TowerSide) => {
    soundEngine.unlock();
    compactAndMergeTower(stateRef.current, side);
    syncAllMergeHighlights(stateRef.current);
    forceRefresh();
  }, []);

  const handleToggleLockStone = useCallback((side: TowerSide, slotIdx: number) => {
    soundEngine.unlock();
    toggleStoneLock(stateRef.current, side, slotIdx);
    forceRefresh();
  }, []);

  const handleRefill = useCallback((side: TowerSide) => {
    soundEngine.unlock();
    refillTowerFromQueue(stateRef.current, side, false);
    syncAllMergeHighlights(stateRef.current);
    forceRefresh();
  }, []);

  const handleSwap = useCallback(
    (fromTower: TowerSide, fromSlot: number, toTower: TowerSide, toSlot: number) => {
      soundEngine.unlock();
      swapHexSlots(stateRef.current, fromTower, fromSlot, toTower, toSlot);
      forceRefresh();
    },
    [],
  );

  const handleSwapQueueWithTower = useCallback(
    (queueIndex: number, side: TowerSide, slotIdx: number) => {
      soundEngine.unlock();
      swapQueueWithTowerSlot(stateRef.current, queueIndex, side, slotIdx);
      forceRefresh();
    },
    [],
  );

  const handleCollectBook = (slotIdx: number) => {
    soundEngine.unlock();
    collectMagicBookStones(stateRef.current, slotIdx);
    forceRefresh();
  };

  const handleCastBook = (slotIdx: number) => {
    soundEngine.unlock();
    castEquippedMagicBook(stateRef.current, slotIdx, executeMagicBookUltraSpell);
    forceRefresh();
  };

  const handleUpgradeBook = (slotIdx: number) => {
    soundEngine.unlock();
    upgradeEquippedMagicBook(stateRef.current, slotIdx, executeMagicBookUltraSpell);
    forceRefresh();
  };

  const handleToggleBookAuto = (slotIdx: number) => {
    toggleMagicBookAutoCollect(stateRef.current, slotIdx);
    forceRefresh();
  };

  const handleCollectAutoOrb = () => {
    soundEngine.unlock();
    collectPendingAutoStone(stateRef.current);
    syncAllMergeHighlights(stateRef.current);
    forceRefresh();
  };

  const handleSmeltOverflow = () => {
    soundEngine.unlock();
    smeltOverflowStones(stateRef.current);
    forceRefresh();
  };

  const handleChooseChallengeUpgrade = (
    choice: ChallengeChoiceKind,
    targetTower: TowerSide,
    spentStoneIds: string[],
  ) => {
    soundEngine.unlock();
    applyChallengeModalReward(stateRef.current, choice, targetTower, spentStoneIds);
    syncAllMergeHighlights(stateRef.current);
    forceRefresh();
  };

  const syncCodexFromState = (s: GameState) => {
    setCodex((prev) => {
      const stones = Array.from(
        new Set([
          ...prev.stones,
          ...(Object.keys(s.stoneUnlocks) as (keyof typeof s.stoneUnlocks)[]).filter(
            (k) => s.stoneUnlocks[k].unlocked,
          ),
        ]),
      );
      const books = Array.from(new Set([...prev.books, ...s.unlockedBooks]));
      const next = { ...prev, stones, books };
      void saveCodex(storage, next);
      return next;
    });
  };

  const handleSelectReward = (
    optionId: string,
    spendStoneId?: string,
    wizSide?: TowerSide,
  ) => {
    applyRewardOption(stateRef.current, optionId, spendStoneId, wizSide);
    syncAllMergeHighlights(stateRef.current);
    persistAfterWave(stateRef.current);
    syncCodexFromState(stateRef.current);
    forceRefresh();
  };

  const handleConfirmReplaceBook = (replaceSlotIndex: number) => {
    confirmReplaceEquippedBook(stateRef.current, replaceSlotIndex);
    syncAllMergeHighlights(stateRef.current);
    persistAfterWave(stateRef.current);
    syncCodexFromState(stateRef.current);
    forceRefresh();
  };

  const handleCancelReplaceBook = () => {
    cancelReplaceEquippedBook(stateRef.current);
    persistAfterWave(stateRef.current);
    forceRefresh();
  };

  const handlePickTower2Side = (side: 'left' | 'right') => {
    chooseTower2Side(stateRef.current, side);
    syncAllMergeHighlights(stateRef.current);
    persistAfterWave(stateRef.current);
    forceRefresh();
  };

  const handleEnterEndless = () => {
    enterEndlessMode(stateRef.current);
    forceRefresh();
  };

  const handleClaimChallenge = (id: string) => {
    claimChallengeReward(stateRef.current, id, openRewardModal);
    syncAllMergeHighlights(stateRef.current);
    forceRefresh();
  };

  const handleToggleMute = () => {
    const next: WTowerSettings = {
      ...settings,
      sfxEnabled: !settings.sfxEnabled,
      bgmEnabled: !settings.sfxEnabled,
    };
    setSettings(next);
    soundEngine.setConfig(next.sfxEnabled, next.bgmEnabled);
    void saveSettings(storage, next);
  };

  const handleToggleLongPressPause = () => {
    const next: WTowerSettings = {
      ...settings,
      longPressPausesWave: !settings.longPressPausesWave,
    };
    setSettings(next);
    void saveSettings(storage, next);
  };

  const handleConfirmWave = (chosenStarter?: ElementalStoneType) => {
    soundEngine.unlock();
    confirmStartWave(stateRef.current, chosenStarter);
    syncAllMergeHighlights(stateRef.current);
    forceRefresh();
  };

  const handleSkipPrep = () => {
    soundEngine.unlock();
    skipPrepCountdown(stateRef.current);
    forceRefresh();
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const lx = ((e.clientX - rect.left) / rect.width) * LOGICAL_WIDTH;
    const ly = ((e.clientY - rect.top) / rect.height) * BAND_DEFENSE_END;
    if (tapBattlefieldAt(stateRef.current, lx, ly)) {
      soundEngine.unlock();
      forceRefresh();
      return;
    }
    for (const b of stateRef.current.bosses) {
      if (Math.hypot(b.x - lx, b.y - ly) <= 30) {
        setInspectedBossId(b.bossId);
        return;
      }
    }
    const s = stateRef.current;
    if (
      s.phase === 'playing' &&
      (s.waveStage === 'boss-prep' || s.waveStage === 'elite-prep') &&
      ly < BAND_WALL_Y - 8
    ) {
      handleSkipPrep();
      return;
    }
    for (const side of TOWER_SIDES) {
      const t = stateRef.current.towers[side];
      if (!t.unlocked) continue;
      const pos = TOWER_POSITIONS[side];
      if (Math.hypot(pos.x - lx, pos.y - ly) <= 26) {
        setStatsOpen(true);
        return;
      }
    }
    if (ly >= BAND_WALL_Y - 6 && ly <= BAND_WALL_Y + 20) {
      setStatsOpen(true);
    }
  };

  const handleTogglePause = () => {
    const s = stateRef.current;
    if (s.phase === 'playing') s.phase = 'paused';
    else if (s.phase === 'paused') s.phase = 'playing';
    forceRefresh();
  };

  // Desktop hotkeys: Q/W/E merge tower, 1/2/3 cast equipped Magic Book 1/2/3, A/S/D refill
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (stateRef.current.phase !== 'playing') return;
      const k = e.key.toLowerCase();
      if (k === '1') handleCastBook(0);
      else if (k === '2') handleCastBook(1);
      else if (k === '3') handleCastBook(2);
      else if (k === 'q') handleMerge('left');
      else if (k === 'w') handleMerge('center');
      else if (k === 'e') handleMerge('right');
      else if (k === 'a') handleRefill('left');
      else if (k === 's') handleRefill('center');
      else if (k === 'd') handleRefill('right');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleMerge, handleRefill]);

  const s = stateRef.current;

  return (
    <div className="relative flex h-dvh w-screen items-center justify-center overflow-hidden bg-[#120d1f] text-slate-100">
      {/* Desktop Animated Wizard Study / Arcane Library Backdrop */}
      <div
        className="pointer-events-none absolute inset-0 hidden bg-cover bg-center lg:block"
        style={{ backgroundImage: `url(${libraryFrameUrl})` }}
        aria-hidden="true"
      >
        <div className="absolute inset-0 bg-gradient-to-r from-black/25 via-transparent to-black/25" />
        {libraryRunes.map((m) => (
          <span
            key={m.id}
            style={{
              top: `${m.yPct}%`,
              [m.side]: `${m.xPct}%`,
              animationDuration: `${m.speed}s`,
              animationDelay: `${m.delay}s`,
            }}
            className="absolute animate-pulse font-serif text-xl text-amber-300/45 drop-shadow-[0_0_8px_rgba(251,191,36,0.65)]"
          >
            {m.glyph}
          </span>
        ))}
      </div>

      {/* Centered Portrait-Only Game Cabinet (9:16 max width on desktop) */}
      <main
        className="relative z-10 flex h-dvh w-full max-w-[calc(100dvh*9/16)] flex-col overflow-hidden bg-slate-950 shadow-[0_0_50px_rgba(0,0,0,0.9)] lg:border-x-4 lg:border-amber-700/70"
        style={{ maxHeight: '100dvh' }}
      >
        <TopHud
          state={s}
          sfxEnabled={settings.sfxEnabled}
          onToggleMute={handleToggleMute}
          onTogglePause={handleTogglePause}
          onToggleSpeed={handleToggleSpeed}
          onOpenCodex={() => setCodexOpen(true)}
          onOpenStats={() => setStatsOpen(true)}
          onOpenTutorial={() => setTutorialOpen(true)}
        />

        {/* 2× HD Pixel Canvas (540×632 physical pixels over 270×316 logical battlefield) */}
        <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-[#171229]">
          <canvas
            ref={canvasRef}
            width={LOGICAL_WIDTH * CANVAS_SCALE}
            height={BAND_DEFENSE_END * CANVAS_SCALE}
            onPointerDown={handleCanvasPointerDown}
            className="h-full w-full cursor-pointer object-contain"
            style={{ imageRendering: 'pixelated' }}
            aria-label="W Tower battlefield canvas"
          />

          {/* Center-Screen Tap-to-Skip Prep Countdown */}
          {s.phase === 'playing' &&
            (s.waveStage === 'boss-prep' || s.waveStage === 'elite-prep') &&
            s.prepCountdown !== null && (
              <div
                onClick={handleSkipPrep}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') handleSkipPrep();
                }}
                aria-label="Tap to skip countdown"
                className="absolute top-1/2 left-1/2 z-20 flex -translate-x-1/2 -translate-y-1/2 cursor-pointer flex-col items-center gap-1.5 rounded-2xl border-2 border-amber-400/80 bg-slate-950/88 px-5 py-3 text-center shadow-2xl shadow-amber-500/20 backdrop-blur-sm transition hover:border-amber-300 hover:bg-slate-900/92 active:scale-95"
              >
                <span className="font-mono text-sm font-black tracking-wide text-amber-300">
                  {s.waveStage === 'boss-prep' ? 'BOSS IN' : 'ELITES IN'}{' '}
                  {Math.max(0, Math.ceil(s.prepCountdown))}s
                </span>
                <span className="rounded-full bg-amber-400 px-3 py-0.5 text-[10px] font-black text-slate-950">
                  Tap to Skip ▶
                </span>
                {s.waveStage === 'boss-prep' && s.upcomingBossId && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setInspectedBossId(s.upcomingBossId);
                    }}
                    className="mt-0.5 rounded-full border border-rose-400/60 bg-rose-500/25 px-2.5 py-0.5 text-[9px] font-black text-rose-100 active:scale-95"
                  >
                    Boss Info
                  </button>
                )}
              </div>
            )}

          {s.phase === 'playing' && s.waveStage === 'phase1-clear-gate' && (
            <div className="pointer-events-none absolute top-1.5 left-1.5 z-20 rounded-full border border-sky-400/70 bg-sky-950/90 px-2.5 py-1 text-[9px] font-black text-sky-100 shadow-lg">
              Clear {s.enemies.length} foe{s.enemies.length === 1 ? '' : 's'}!
            </div>
          )}

          <InlineChallengeTracker
            state={s}
            onClaim={handleClaimChallenge}
            onInspectBoss={setInspectedBossId}
          />

          {s.toasts.length > 0 && (
            <div
              role="status"
              aria-live="polite"
              className={`pointer-events-none absolute left-1/2 z-30 flex w-[88%] -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1.5 ${
                s.phase === 'playing' &&
                (s.waveStage === 'boss-prep' || s.waveStage === 'elite-prep') &&
                s.prepCountdown !== null
                  ? 'top-[24%]'
                  : 'top-1/2'
              }`}
            >
              {s.toasts.map((t) => {
                const fadeOpacity =
                  t.remaining < 0.85 ? Math.max(0, t.remaining / 0.85) : 1;
                return (
                  <div
                    key={t.id}
                    style={{
                      opacity: fadeOpacity,
                      transition: 'opacity 180ms linear, transform 220ms ease-out',
                    }}
                    className={`rounded-xl border px-3 py-1.5 text-center text-xs font-black shadow-2xl backdrop-blur-md ${
                      t.tone === 'danger'
                        ? 'border-red-400 bg-red-950/90 text-red-100'
                        : t.tone === 'success'
                          ? 'border-emerald-400 bg-emerald-950/90 text-emerald-100'
                          : t.tone === 'info'
                            ? 'border-sky-400 bg-sky-950/90 text-sky-100'
                            : 'border-amber-400 bg-amber-950/92 text-amber-100'
                    }`}
                  >
                    {t.message}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Slim Draggable Shared 6-Slot Stone Queue Bar */}
        <StoneQueueBar
          state={s}
          onCollectAutoOrb={handleCollectAutoOrb}
          onCycleAutoFeed={handleCycleAutoFeed}
          onSmeltOverflow={handleSmeltOverflow}
          onSwapQueueToTower={handleSwapQueueWithTower}
          onInspectStone={setInspectedStone}
        />

        {/* 3-Slot Upgradeable Magic Book Ultra-Spell Dock */}
        <MagicBookBar
          state={s}
          onCollectBook={handleCollectBook}
          onCastBook={handleCastBook}
          onUpgradeBook={handleUpgradeBook}
          onToggleBookAuto={handleToggleBookAuto}
        />

        {/* 1–3 Aligned 7-Hex Magic Arrays (1.5s Auto-Rotation, 2×Tap Center Merge, 2×Tap Stone Lock) */}
        <HexArrayDock
          state={s}
          onMergeTower={handleMerge}
          onToggleLockStone={handleToggleLockStone}
          onSwapSlots={handleSwap}
          onSwapHexWithQueue={handleSwapQueueWithTower}
          onInspectStone={setInspectedStone}
          onOpenStats={() => setStatsOpen(true)}
        />

        {s.phase === 'title' && (
          <TitleOverlay
            profile={profile}
            hasResumeRun={savedRun !== null}
            onStart={handleStart}
            onResume={handleResume}
            onOpenTutorial={() => {
              pendingStartAfterTutorial.current = false;
              setTutorialOpen(true);
            }}
          />
        )}

        {s.phase === 'paused' && (
          <div
            role="dialog"
            aria-label="Game paused"
            className="absolute inset-0 z-40 flex max-h-full items-center overflow-y-auto overscroll-contain bg-slate-950/80 p-4 backdrop-blur-sm"
          >
            <div className="mx-auto my-auto w-full max-w-xs rounded-2xl border border-amber-400/40 bg-slate-900 p-5 text-center shadow-2xl">
              <h2 className="text-lg font-black text-amber-300">Paused</h2>
              <div className="mt-4 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={handleTogglePause}
                  className="rounded-xl bg-amber-400 py-2.5 text-sm font-black text-slate-950 active:scale-95"
                >
                  Resume
                </button>
                <div className="flex items-center justify-between rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-[11px]">
                  <span className="font-bold text-slate-200">Pause wave on Info / Stats</span>
                  <button
                    type="button"
                    onClick={handleToggleLongPressPause}
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-black transition ${
                      settings.longPressPausesWave
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-700 text-slate-300'
                    }`}
                  >
                    {settings.longPressPausesWave ? 'ON' : 'OFF'}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    pendingStartAfterTutorial.current = false;
                    setTutorialOpen(true);
                  }}
                  className="rounded-xl border border-amber-400/40 bg-slate-800 py-2 text-xs font-black text-amber-200 active:scale-95"
                >
                  ? How to Play
                </button>
                <button
                  type="button"
                  onClick={beginNewRun}
                  className="rounded-xl border border-slate-700 bg-slate-800 py-2.5 text-xs font-black text-slate-200 active:scale-95"
                >
                  Restart Run
                </button>
              </div>
            </div>
          </div>
        )}

        <WaveBriefingModal
          state={s}
          onStartWave={handleConfirmWave}
          onInspectBoss={setInspectedBossId}
          onOpenTutorial={() => {
            pendingStartAfterTutorial.current = false;
            setTutorialOpen(true);
          }}
        />

        <BossInfoModal
          bossId={inspectedBossId}
          state={s}
          longPressPausesWave={settings.longPressPausesWave}
          onTogglePauseSetting={handleToggleLongPressPause}
          onClose={() => setInspectedBossId(null)}
        />

        <StoneInspectorModal
          stone={inspectedStone}
          state={s}
          longPressPausesWave={settings.longPressPausesWave}
          onTogglePauseSetting={handleToggleLongPressPause}
          onClose={() => setInspectedStone(null)}
        />

        <StatsModal
          open={statsOpen}
          state={s}
          longPressPausesWave={settings.longPressPausesWave}
          onTogglePauseSetting={handleToggleLongPressPause}
          onClose={() => setStatsOpen(false)}
        />

        <ChallengeCompleteModal
          state={s}
          onChoose={handleChooseChallengeUpgrade}
        />

        <RewardModal
          state={s}
          onSelectReward={handleSelectReward}
          onConfirmReplaceBook={handleConfirmReplaceBook}
          onCancelReplaceBook={handleCancelReplaceBook}
          onPickTower2Side={handlePickTower2Side}
        />

        <TutorialModal open={tutorialOpen} onClose={handleCloseTutorial} />

        <CodexDrawer
          open={codexOpen}
          state={s}
          codex={codex}
          onClose={() => setCodexOpen(false)}
        />

        <ResultOverlay
          state={s}
          onEnterEndless={handleEnterEndless}
          onRestart={handleStart}
        />
      </main>

      {isShortLandscape && <RotateGuard />}
    </div>
  );
}
