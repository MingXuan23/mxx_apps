import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Crown,
  Heart,
  RotateCcw,
  ShieldCheck,
  Skull,
  Sparkles,
  Swords,
  Trophy,
  X,
} from 'lucide-react';
import type { MiniAppProps } from '@main/core/registry/types';
import { soundEngine } from './audio/soundEngine';
import { CampModal } from './components/CampModal';
import { CompendiumDrawer } from './components/CompendiumDrawer';
import { CuteBattleStage } from './components/CuteBattleStage';
import { HudBar } from './components/HudBar';
import { ItemActionSheet } from './components/ItemActionSheet';
import { ItemSelectionModal } from './components/ItemSelectionModal';
import { OverloadChoiceModal } from './components/OverloadChoiceModal';
import { ShopModal } from './components/ShopModal';
import { SlotMachinePanel } from './components/SlotMachinePanel';
import { SpecialReleaseOverlay } from './components/SpecialReleaseOverlay';
import { SpecialRoomModal } from './components/SpecialRoomModal';
import {
  autoArrangeGrid,
  clearActiveRun,
  cloneActiveGrid,
  cloneStandbyGrid,
  computeCategoryWeights,
  computeRoundPreviewBreakdown,
  computeWizardDerivedStats,
  findOpenActiveSlot,
  findOpenStandbySlot,
  formatCompactNumber,
  getItemAt,
  isSameSlot,
  loadActiveRun,
  loadCompendium,
  loadPreferences,
  loadRecords,
  reduceRunAction,
  saveActiveRun,
  saveCompendium,
  savePreferences,
  saveRecords,
  selectSmartAutoTarget,
  startNewRun,
  updateCompendiumFromRun,
  updateRecordsFromRun,
  type RunAction,
} from './engine';
import {
  DEFAULT_COMPENDIUM,
  DEFAULT_PREFERENCES,
  DEFAULT_RECORDS,
  STANDBY_SIZE,
  getBiomeForStage,
  getItemDef,
} from './registries';
import type { EnemyScreenAnchor } from './renderer/BattleScene3D';
import { IntentOverlay } from './renderer/IntentOverlay';
import type {
  ActiveRunSave,
  BattleAnimationEvent,
  GridCoord1,
  GridItemInstance,
  GridSlotRef,
  RWizardCompendium,
  RWizardPreferences,
  RWizardRecords,
} from './types';

const EMPTY_EVENTS: BattleAnimationEvent[] = [];

export default function RWizardApp({ storage }: MiniAppProps) {
  const [hydrated, setHydrated] = useState(false);
  const [run, setRun] = useState<ActiveRunSave | null>(null);
  const [records, setRecords] = useState<RWizardRecords>(DEFAULT_RECORDS);
  const [compendium, setCompendium] = useState<RWizardCompendium>(DEFAULT_COMPENDIUM);
  const [prefs, setPrefs] = useState<RWizardPreferences>(DEFAULT_PREFERENCES);

  const [selectedSlot, setSelectedSlot] = useState<GridSlotRef | null>(null);
  const [inspectingSlot, setInspectingSlot] = useState<GridSlotRef | null>(null);
  const [bagOpen, setBagOpen] = useState(false);
  const [compendiumOpen, setCompendiumOpen] = useState(false);
  const [runMenuOpen, setRunMenuOpen] = useState(false);
  const [resumedBadge, setResumedBadge] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [recentlyUnlocked, setRecentlyUnlocked] = useState<GridCoord1[]>([]);
  const [overflowItems, setOverflowItems] = useState<GridItemInstance[] | null>(null);
  const [overflowSelectedUids, setOverflowSelectedUids] = useState<Set<string>>(new Set());
  const [endlessBoostStat, setEndlessBoostStat] = useState<'power' | 'maxHp' | 'defence'>('power');
  const [preAutoSnapshot, setPreAutoSnapshot] = useState<{
    activeGrid: (GridItemInstance | null)[][];
    standbyGrid: (GridItemInstance | null)[];
  } | null>(null);

  const [spinSequence, setSpinSequence] = useState(0);
  const [isDrumRolling, setIsDrumRolling] = useState(false);
  const [isCalcAnimating, setIsCalcAnimating] = useState(false);
  const [isResolvingAnim, setIsResolvingAnim] = useState(false);
  const [pulsingRelicId, setPulsingRelicId] = useState<string | null>(null);
  const [animationEvents, setAnimationEvents] = useState<BattleAnimationEvent[]>(EMPTY_EVENTS);
  const [enemyAnchors, setEnemyAnchors] = useState<EnemyScreenAnchor[]>([]);
  // Visual HP/Shield snapshot held during combat animation so bars drop RIGHT when hits land!
  const [visualState, setVisualState] = useState<{
    wizardHp: number;
    wizardShield: number;
    enemies: ActiveRunSave['enemies'];
  } | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const resumeTimerRef = useRef<number | null>(null);
  const pulseTimerRef = useRef<number | null>(null);
  const autoTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 2000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (resumeTimerRef.current !== null) window.clearTimeout(resumeTimerRef.current);
      if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
      if (autoTimerRef.current !== null) window.clearTimeout(autoTimerRef.current);
      soundEngine.dispose();
    };
  }, []);

  useEffect(() => {
    soundEngine.setMuted(prefs.muted);
  }, [prefs.muted]);

  // Hydrate persisted IndexedDB state
  useEffect(() => {
    let active = true;
    void Promise.all([
      loadActiveRun(storage),
      loadRecords(storage),
      loadCompendium(storage),
      loadPreferences(storage),
    ]).then(([savedRun, savedRecords, savedCompendium, savedPrefs]) => {
      if (!active) return;
      setRecords(savedRecords);
      setCompendium(savedCompendium);
      setPrefs(savedPrefs);
      soundEngine.setMuted(savedPrefs.muted);

      if (savedRun && savedRun.phase !== 'game_over') {
        setRun(savedRun);
        if (savedRun.phase !== 'draft') {
          const badge = `Resumed ${savedRun.stage >= 4 ? `E${savedRun.stage - 3}` : `S${savedRun.stage}`}·P${savedRun.push}`;
          setResumedBadge(badge);
          resumeTimerRef.current = window.setTimeout(() => {
            setResumedBadge(null);
            resumeTimerRef.current = null;
          }, 3500);
        }
      } else {
        const fresh = startNewRun();
        const nextRecords = updateRecordsFromRun(savedRecords, fresh, { isNewRun: true });
        setRun(fresh);
        setRecords(nextRecords);
        void saveActiveRun(storage, fresh);
        void saveRecords(storage, nextRecords);
      }
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, [storage]);

  const updatePrefs = useCallback(
    (patch: Partial<RWizardPreferences>) => {
      setPrefs((prev) => {
        const next = { ...prev, ...patch };
        void savePreferences(storage, next);
        return next;
      });
    },
    [storage],
  );

  const dispatchAction = useCallback(
    (action: RunAction): BattleAnimationEvent[] | null => {
      if (!run) return null;
      const result = reduceRunAction(run, action);
      if (!result.ok) {
        if (result.error) showToast(result.error);
        return null;
      }

      const nextState = result.state;
      setRun(nextState);

      if (nextState.phase === 'game_over') {
        void clearActiveRun(storage);
      } else {
        void saveActiveRun(storage, nextState);
      }

      const isVictory =
        (action.type === 'finishPrep' || action.type === 'leaveShop') &&
        nextState.phase === 'victory_endless';
      const nextRecords = updateRecordsFromRun(records, nextState, { isVictory });
      setRecords(nextRecords);
      void saveRecords(storage, nextRecords);

      const nextCompendium = updateCompendiumFromRun(compendium, nextState, result.events);
      if (
        nextCompendium.discoveredItemIds.length !== compendium.discoveredItemIds.length ||
        nextCompendium.discoveredSpellIds.length !== compendium.discoveredSpellIds.length ||
        nextCompendium.defeatedEnemyIds.length !== compendium.defeatedEnemyIds.length
      ) {
        setCompendium(nextCompendium);
        void saveCompendium(storage, nextCompendium);
      }

      for (const ev of result.events) {
        if (ev.type === 'grid_unlock' && ev.coords.length > 0) {
          setRecentlyUnlocked(ev.coords);
        }
      }

      const hasCombatAnim = result.events.some(
        (ev) =>
          ev.type === 'spell_cast' ||
          ev.type === 'damage' ||
          ev.type === 'enemy_action' ||
          ev.type === 'enemy_defeated' ||
          ev.type === 'reaction' ||
          ev.type === 'banner' ||
          ev.type === 'overload_gain' ||
          ev.type === 'hit_stop' ||
          ev.type === 'camera_shake',
      );
      if (hasCombatAnim) {
        setVisualState({
          wizardHp: run.wizard.hp,
          wizardShield: run.wizard.shield,
          enemies: run.enemies.map((e) => ({ ...e })),
        });
        setAnimationEvents(result.events);
        setIsResolvingAnim(true);
      }
      return result.events;
    },
    [run, records, compendium, storage, showToast],
  );

  const handleStartFreshRun = useCallback(() => {
    soundEngine.unlock();
    const fresh = startNewRun();
    const nextRecords = updateRecordsFromRun(records, fresh, { isNewRun: true });
    setRun(fresh);
    setRecords(nextRecords);
    setSelectedSlot(null);
    setInspectingSlot(null);
    setBagOpen(false);
    setRunMenuOpen(false);
    setCompendiumOpen(false);
    setRecentlyUnlocked([]);
    setPreAutoSnapshot(null);
    setIsDrumRolling(false);
    setIsResolvingAnim(false);
    setAnimationEvents(EMPTY_EVENTS);
    setResumedBadge(null);
    void saveActiveRun(storage, fresh);
    void saveRecords(storage, nextRecords);
  }, [records, storage]);

  const derivedStats = useMemo(() => {
    if (!run) return null;
    return computeWizardDerivedStats(run.activeGrid, run.wizard);
  }, [run]);

  const categoryWeights = useMemo(() => {
    if (!run) return null;
    return computeCategoryWeights(run.activeGrid);
  }, [run]);

  const previewBreakdown = useMemo(() => {
    if (!run || !run.slotState) return null;
    return computeRoundPreviewBreakdown(run);
  }, [run]);

  const activeRelics = useMemo(() => {
    if (!run) return [] as GridItemInstance[];
    const list: GridItemInstance[] = [];
    for (const row of run.activeGrid) {
      for (const cell of row) {
        if (cell) list.push(cell);
      }
    }
    return list;
  }, [run]);

  const ownedInventory = useMemo(() => {
    const counts = new Map<string, number>();
    let total = 0;
    if (run) {
      for (const row of run.activeGrid) {
        for (const cell of row) {
          if (!cell) continue;
          total += 1;
          counts.set(cell.itemId, (counts.get(cell.itemId) ?? 0) + 1);
        }
      }
      for (const cell of run.standbyGrid) {
        if (!cell) continue;
        total += 1;
        counts.set(cell.itemId, (counts.get(cell.itemId) ?? 0) + 1);
      }
    }
    return { counts, total };
  }, [run]);

  const selectedTargetUid = useMemo(() => {
    if (!run) return null;
    const living = run.enemies.filter((e) => e.hp > 0);
    if (living.length === 0) return null;
    if (run.selectedTargetUid && living.some((e) => e.uid === run.selectedTargetUid)) {
      return run.selectedTargetUid;
    }
    return living[0]!.uid;
  }, [run]);

  // Step 1: SPIN
  const handleSpin = useCallback(() => {
    if (!run || run.phase !== 'battle' || isDrumRolling || isResolvingAnim) return;
    soundEngine.unlock();
    setSelectedSlot(null);
    setInspectingSlot(null);
    setBagOpen(false);
    setRecentlyUnlocked([]);
    const events = dispatchAction({ type: 'spinDrums' });
    if (events) {
      setIsDrumRolling(true);
      setIsCalcAnimating(true);
      setSpinSequence((seq) => seq + 1);
    }
  }, [run, isDrumRolling, isResolvingAnim, dispatchAction]);

  // Step 2: CAST (normal rolls only; specials go straight to await_release after drums stop)
  const handleCast = useCallback(
    (overrideTargetUid?: string | null) => {
      if (!run || run.phase !== 'await_cast' || isDrumRolling || isResolvingAnim) return;
      soundEngine.unlock();
      const targetUid = overrideTargetUid ?? selectedTargetUid;
      dispatchAction({ type: 'confirmCast', targetUid });
    },
    [run, isDrumRolling, isResolvingAnim, selectedTargetUid, dispatchAction],
  );

  // Step 3 (Specials only): Tap screen to release!
  const handleReleaseSpecial = useCallback(() => {
    if (!run || run.phase !== 'await_release') return;
    soundEngine.unlock();
    dispatchAction({ type: 'releaseSpecial', targetUid: selectedTargetUid });
  }, [run, selectedTargetUid, dispatchAction]);

  const handleSpinAnimationDone = useCallback(() => {
    setIsDrumRolling(false);
    if (run?.phase === 'await_release') {
      soundEngine.playEffect('specialReady');
    }
  }, [run?.phase]);

  const handleCalcStepTick = useCallback(() => {
    soundEngine.playEffect('slotTick');
  }, []);

  const handleCalcComplete = useCallback(() => {
    setIsCalcAnimating(false);
  }, []);

  const handleAnimationComplete = useCallback(() => {
    setAnimationEvents(EMPTY_EVENTS);
    setVisualState(null);
    setIsResolvingAnim(false);
  }, []);

  const handleVisualEvent = useCallback((ev: BattleAnimationEvent) => {
    if (ev.type !== 'damage' && ev.type !== 'heal' && ev.type !== 'shield') return;
    setVisualState((prev) => {
      if (!prev) return prev;
      if (ev.type === 'damage') {
        if (ev.target === 'wizard') {
          return {
            ...prev,
            wizardHp: Math.max(0, prev.wizardHp - ev.hpLost),
            wizardShield: Math.max(0, prev.wizardShield - ev.shieldAbsorbed),
          };
        }
        return {
          ...prev,
          enemies: prev.enemies.map((e) =>
            e.uid === ev.target
              ? {
                  ...e,
                  hp: Math.max(0, e.hp - ev.hpLost),
                  shield: Math.max(0, e.shield - ev.shieldAbsorbed),
                }
              : e,
          ),
        };
      }
      if (ev.type === 'heal') {
        if (ev.target === 'wizard') {
          return { ...prev, wizardHp: prev.wizardHp + ev.amount };
        }
        return {
          ...prev,
          enemies: prev.enemies.map((e) =>
            e.uid === ev.target ? { ...e, hp: Math.min(e.maxHp, e.hp + ev.amount) } : e,
          ),
        };
      }
      // shield
      if (ev.target === 'wizard') {
        return { ...prev, wizardShield: prev.wizardShield + ev.amount };
      }
      return {
        ...prev,
        enemies: prev.enemies.map((e) =>
          e.uid === ev.target ? { ...e, shield: e.shield + ev.amount } : e,
        ),
      };
    });
  }, []);

  const handleRelicPulse = useCallback((relicId: string) => {
    setPulsingRelicId(relicId);
    if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = window.setTimeout(() => {
      setPulsingRelicId(null);
      pulseTimerRef.current = null;
    }, 550);
  }, []);

  // Smart AUTO loop:
  // - Auto-spins in battle
  // - Auto-aims (highest-HP killable enemy -> else lowest-HP) and casts on normal rolls
  // - NEVER skips target choice / tap-to-release on High Combo / Special / Ultra / Chaos!
  // - NEVER skips Item Selection, Prep, Shop, or Special Rooms!
  useEffect(() => {
    if (autoTimerRef.current !== null) {
      window.clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
    if (
      !prefs.autoSpin ||
      !hydrated ||
      !run ||
      isDrumRolling ||
      isCalcAnimating ||
      isResolvingAnim ||
      bagOpen ||
      compendiumOpen ||
      runMenuOpen ||
      inspectingSlot !== null
    ) {
      return;
    }

    const delay = prefs.speedMultiplier === 2 ? 260 : 480;
    const calcHoldDelay = prefs.speedMultiplier === 2 ? 240 : 420;
    if (run.phase === 'battle') {
      autoTimerRef.current = window.setTimeout(() => {
        autoTimerRef.current = null;
        handleSpin();
      }, delay);
    } else if (run.phase === 'await_cast' && run.slotState) {
      // Wait for Tower-of-Saviors calculation animation to finish, then hold briefly before firing!
      autoTimerRef.current = window.setTimeout(() => {
        autoTimerRef.current = null;
        const smartTarget = selectSmartAutoTarget(run);
        handleCast(smartTarget);
      }, calcHoldDelay);
    } else if (run.phase === 'await_release' && run.slotState && prefs.autoMode === 2) {
      // AUTO 2: automatically confirm & release special/ultra/chaos tap!
      autoTimerRef.current = window.setTimeout(() => {
        autoTimerRef.current = null;
        handleReleaseSpecial();
      }, calcHoldDelay);
    }

    return () => {
      if (autoTimerRef.current !== null) {
        window.clearTimeout(autoTimerRef.current);
        autoTimerRef.current = null;
      }
    };
  }, [
    prefs.autoSpin,
    prefs.autoMode,
    prefs.speedMultiplier,
    hydrated,
    run,
    isDrumRolling,
    isCalcAnimating,
    isResolvingAnim,
    bagOpen,
    compendiumOpen,
    runMenuOpen,
    inspectingSlot,
    handleSpin,
    handleCast,
    handleReleaseSpecial,
    showToast,
  ]);

  const handleSlotTap = useCallback(
    (target: GridSlotRef) => {
      if (!run) return;
      soundEngine.unlock();
      const targetItem = getItemAt(run, target);

      if (!run.canArrangeGrid) {
        if (targetItem) setInspectingSlot(target);
        return;
      }

      if (!selectedSlot) {
        if (targetItem) {
          setSelectedSlot(target);
          soundEngine.playEffect('place');
        }
        return;
      }

      if (isSameSlot(selectedSlot, target)) {
        if (targetItem) setInspectingSlot(target);
        return;
      }

      const events = dispatchAction({ type: 'moveOrStackItem', from: selectedSlot, to: target });
      if (events) {
        const stacked = events.some((ev) => ev.type === 'item_event' && ev.action === 'stack');
        soundEngine.playEffect(stacked ? 'stack' : 'place');
        if (stacked) showToast('Items merged!');
        setSelectedSlot(null);
      } else if (targetItem) {
        setSelectedSlot(target);
      }
    },
    [run, selectedSlot, dispatchAction, showToast],
  );

  const handleDropMove = useCallback(
    (from: GridSlotRef, to: GridSlotRef) => {
      if (!run || !run.canArrangeGrid) return;
      soundEngine.unlock();
      const events = dispatchAction({ type: 'moveOrStackItem', from, to });
      if (events) {
        const stacked = events.some((ev) => ev.type === 'item_event' && ev.action === 'stack');
        soundEngine.playEffect(stacked ? 'stack' : 'place');
        setSelectedSlot(null);
      }
    },
    [run, dispatchAction],
  );

  const handleQuickMove = useCallback(() => {
    if (!run || !inspectingSlot || !run.canArrangeGrid) return;
    let dest: GridSlotRef | null = null;
    if (inspectingSlot.zone === 'active') {
      const idx = findOpenStandbySlot(run.standbyGrid);
      if (idx !== null) dest = { zone: 'standby', index: idx };
    } else {
      const coord = findOpenActiveSlot(run.activeGrid, run.unlockedTileCount);
      if (coord !== null) dest = { zone: 'active', row: coord[0], col: coord[1] };
    }
    if (!dest) {
      showToast('No open slot in target zone');
      return;
    }
    const events = dispatchAction({ type: 'moveOrStackItem', from: inspectingSlot, to: dest });
    if (events) {
      soundEngine.playEffect('place');
      setInspectingSlot(null);
      setSelectedSlot(null);
    }
  }, [run, inspectingSlot, dispatchAction, showToast]);

  const inspectedInstance = useMemo(() => {
    if (!run || !inspectingSlot) return null;
    return getItemAt(run, inspectingSlot);
  }, [run, inspectingSlot]);

  const canMoveInspectedToOtherZone = useMemo(() => {
    if (!run || !inspectingSlot) return false;
    return inspectingSlot.zone === 'active'
      ? findOpenStandbySlot(run.standbyGrid) !== null
      : findOpenActiveSlot(run.activeGrid, run.unlockedTileCount) !== null;
  }, [run, inspectingSlot]);

  if (!hydrated || !run || !derivedStats) {
    return (
      <div
        className="flex h-dvh w-screen items-center justify-center overflow-hidden bg-slate-950 text-slate-100"
        style={{
          backgroundImage:
            'radial-gradient(circle at 50% 50%, rgba(30,27,75,0.28) 0%, rgba(2,6,23,1) 68%)',
        }}
      >
        <div className="flex h-dvh w-full max-w-[440px] flex-col items-center justify-center gap-3 bg-slate-950 shadow-2xl ring-1 ring-white/5">
          <Sparkles className="h-8 w-8 animate-pulse text-violet-300" />
          <p className="text-xs font-bold tracking-widest text-slate-400 uppercase">
            Summoning Arcane Stage…
          </p>
        </div>
      </div>
    );
  }

  const biome = getBiomeForStage(run.stage);
  const shownWizardHp = visualState ? Math.min(run.wizard.maxHp, visualState.wizardHp) : run.wizard.hp;
  const shownWizardShield = visualState ? visualState.wizardShield : run.wizard.shield;
  const shownEnemies = visualState ? visualState.enemies : run.enemies;
  const wizardBarTotal = Math.max(1, run.wizard.maxHp, shownWizardHp + shownWizardShield);
  const hpSegPct = Math.max(0, Math.min(100, (shownWizardHp / wizardBarTotal) * 100));
  const shieldSegPct = Math.max(0, Math.min(100 - hpSegPct, (shownWizardShield / wizardBarTotal) * 100));
  const showOverloadChoice =
    Boolean(run.pendingOverloadChoices && run.pendingOverloadChoices.length > 0) &&
    !isDrumRolling &&
    !isResolvingAnim;
  const showItemSelect =
    !showOverloadChoice &&
    (run.phase === 'draft' || run.phase === 'item_select') &&
    run.pendingSelection !== null &&
    !isDrumRolling &&
    !isResolvingAnim;
  const showPrep = run.phase === 'prep' && !isDrumRolling && !isResolvingAnim;
  const showShop = run.phase === 'shop' && run.pendingShop !== null && !isResolvingAnim;
  const showSpecialRoom =
    run.phase === 'special_room' && run.pendingSpecialRoom !== null && !isResolvingAnim;
  const showSpecialRelease =
    run.phase === 'await_release' && run.slotState !== null && !isDrumRolling && !isResolvingAnim;
  const showBagPeek = bagOpen && !showPrep && !showItemSelect && !showShop && !showSpecialRoom;
  const showVictory = run.phase === 'victory_endless' && !isDrumRolling && !isResolvingAnim;
  const showGameOver = run.phase === 'game_over' && !isDrumRolling && !isResolvingAnim;

  return (
    <div
      className="flex h-dvh w-screen items-center justify-center overflow-hidden bg-slate-950 text-slate-100"
      style={{
        backgroundImage:
          'radial-gradient(circle at 50% 50%, rgba(30,27,75,0.28) 0%, rgba(2,6,23,1) 68%)',
      }}
      onPointerDown={() => soundEngine.unlock()}
    >
      {/* Centered 9:16 mobile stage */}
      <div className="relative flex h-dvh w-full max-w-[440px] flex-col overflow-hidden bg-slate-950 shadow-2xl ring-1 ring-white/5">
        {/* TOP 56%: Fresh Cute 2D Cartoon (2.5D) Battle Arena — Wizard LEFT, Enemies RIGHT */}
        <section
          aria-label="Cute 2.5D battle view"
          className="relative h-[56%] min-h-0 overflow-hidden bg-slate-950"
        >
          <CuteBattleStage
            biome={biome}
            stage={run.stage}
            phase={run.phase}
            wizardShield={shownWizardShield}
            wizardHp={run.wizard.hp}
            wizardMaxHp={run.wizard.maxHp}
            wizardItems={activeRelics}
            chaosOrb={run.chaosOrb}
            enemies={run.enemies}
            selectedTargetUid={selectedTargetUid}
            onSelectTarget={(uid) => {
              soundEngine.unlock();
              dispatchAction({ type: 'selectTarget', enemyUid: uid });
            }}
            animationEvents={animationEvents}
            onAnimationComplete={handleAnimationComplete}
            onVisualEvent={handleVisualEvent}
            onRelicPulse={handleRelicPulse}
            speedMultiplier={prefs.speedMultiplier}
            onAnchorsChange={setEnemyAnchors}
          >
            <IntentOverlay
              enemies={shownEnemies}
              anchors={enemyAnchors}
              selectedTargetUid={selectedTargetUid}
              onSelectTarget={(uid) => {
                soundEngine.unlock();
                dispatchAction({ type: 'selectTarget', enemyUid: uid });
              }}
              showEnemyNames
            />
          </CuteBattleStage>

          <HudBar
            stage={run.stage}
            push={run.push}
            turn={run.turn}
            stones={run.stones}
            speedMultiplier={prefs.speedMultiplier}
            muted={prefs.muted}
            resumedBadge={resumedBadge}
            onToggleSpeed={() =>
              updatePrefs({ speedMultiplier: prefs.speedMultiplier === 1 ? 2 : 1 })
            }
            onToggleMute={() => updatePrefs({ muted: !prefs.muted })}
            onOpenCompendium={() => setCompendiumOpen(true)}
            onOpenRunMenu={() => setRunMenuOpen(true)}
          />

          {toastMessage && (
            <div className="pointer-events-none absolute top-12 left-1/2 z-40 -translate-x-1/2 rounded-full border border-amber-300/40 bg-slate-950/90 px-3 py-1 text-[10px] font-bold text-amber-200 shadow-lg backdrop-blur-md whitespace-nowrap">
              {toastMessage}
            </div>
          )}

          {/* Special Release Glow — strictly scoped inside Battle Screen only! */}
          {showSpecialRelease && run.slotState && (
            <SpecialReleaseOverlay
              title={run.slotState.releaseTitle ?? 'SPECIAL SPELL'}
              tone={run.slotState.releaseTone ?? 'general'}
              subtitle={run.slotState.estimatedPreviewText}
              onRelease={handleReleaseSpecial}
            />
          )}

          {/* Compact Wizard Shared HP+Shield Bar / Power / Defence / Mana / Crit% strip */}
          <div
            aria-label="Wizard stats"
            className="pointer-events-none absolute right-2 bottom-2 left-2 z-20 flex items-center gap-2 rounded-xl border border-white/10 bg-slate-950/85 px-2.5 py-1.5 shadow-lg backdrop-blur-md"
          >
            <div className="min-w-0 flex-1">
              <div className="relative flex h-3.5 w-full overflow-hidden rounded-full bg-slate-800 ring-1 ring-white/15">
                <div
                  className="h-full bg-gradient-to-r from-emerald-500 to-lime-300 transition-[width] duration-200"
                  style={{ width: `${hpSegPct}%` }}
                />
                {shownWizardShield > 0 && (
                  <div
                    className="h-full bg-cyan-400/90 transition-[width] duration-200"
                    style={{ width: `${shieldSegPct}%` }}
                  />
                )}
                <span className="absolute inset-0 flex items-center justify-center gap-1 text-[9px] font-black text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                  <Heart className="h-2.5 w-2.5 text-emerald-200" />
                  <span>
                    {formatCompactNumber(shownWizardHp)}/{formatCompactNumber(run.wizard.maxHp)}
                  </span>
                  {shownWizardShield > 0 && (
                    <span className="text-cyan-200">+{formatCompactNumber(shownWizardShield)}</span>
                  )}
                </span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1 text-[9px] font-black">
              <span
                className="inline-flex items-center gap-0.5 rounded-lg border border-violet-400/30 bg-violet-500/15 px-1.5 py-0.5 text-violet-200"
                title="Effective Power"
              >
                <Swords className="h-2.5 w-2.5" />
                <span className="font-mono tabular-nums">{formatCompactNumber(derivedStats.effectivePower)}</span>
              </span>
              <span
                className="inline-flex items-center gap-0.5 rounded-lg border border-sky-400/30 bg-sky-500/15 px-1.5 py-0.5 text-sky-200"
                title="Flat Defence"
              >
                <ShieldCheck className="h-2.5 w-2.5" />
                <span className="font-mono tabular-nums">{derivedStats.defence}</span>
              </span>
              <span
                className="inline-flex items-center rounded-lg border border-amber-400/30 bg-amber-500/15 px-1.5 py-0.5 text-amber-200"
                title="Crit Chance"
              >
                <span className="font-mono tabular-nums">{derivedStats.critChance}%</span>
              </span>
            </div>
          </div>
        </section>

        {/* BOTTOM 44%: Cute Cartoon Slot Cabinet synced with Battle Stage */}
        <section
          aria-label="Slot controls"
          className="relative flex h-[44%] min-h-0 flex-col overflow-hidden border-t-[3px] border-[#3b2f2f] bg-[#f5e6c8]"
        >
          <SlotMachinePanel
            phase={run.phase}
            slotState={run.slotState}
            previewBreakdown={previewBreakdown}
            activeRelics={activeRelics}
            triggeredRelicIds={run.triggeredRelicIds}
            pulsingRelicId={pulsingRelicId}
            overloadCharge={run.overloadCharge}
            overloadThreshold={run.overloadThreshold}
            overloadCount={run.overloadCount}
            bonusSpinPending={run.bonusSpinPending}
            reelCount={derivedStats.reelCount}
            chaosEnabled={derivedStats.chaosEnabled}
            autoSpin={prefs.autoSpin}
            autoMode={prefs.autoMode ?? (prefs.autoSpin ? 1 : 0)}
            speedMultiplier={prefs.speedMultiplier}
            spinSequence={spinSequence}
            canInteract={!isDrumRolling && !isResolvingAnim}
            onSpin={handleSpin}
            onCast={() => handleCast()}
            onReleaseSpecial={handleReleaseSpecial}
            onToggleAuto={() => {
              const cur: 0 | 1 | 2 = prefs.autoMode ?? (prefs.autoSpin ? 1 : 0);
              const next: 0 | 1 | 2 = cur === 0 ? 1 : cur === 1 ? 2 : 0;
              updatePrefs({ autoMode: next, autoSpin: next > 0 });
              showToast(
                next === 2
                  ? 'AUTO 2: Auto-releasing Specials!'
                  : next === 1
                    ? 'AUTO 1: Pauses on Specials'
                    : 'AUTO OFF',
              );
            }}
            onOpenBag={() => {
              soundEngine.unlock();
              setSelectedSlot(null);
              setBagOpen(true);
            }}
            onDrumTick={() => soundEngine.playEffect('drumTick')}
            onDrumSlam={() => soundEngine.playEffect('drumSlam')}
            onCalcStepTick={handleCalcStepTick}
            onCalcComplete={handleCalcComplete}
            onSpinAnimationDone={handleSpinAnimationDone}
          />
        </section>

        {/* Overload 1-of-3 Choice Modal */}
        {showOverloadChoice && run.pendingOverloadChoices && (
          <OverloadChoiceModal
            overloadCount={run.overloadCount}
            choices={run.pendingOverloadChoices}
            onPick={(choiceId) => {
              soundEngine.unlock();
              const events = dispatchAction({ type: 'chooseOverloadReward', choiceId });
              if (events) soundEngine.playEffect('shopBuy');
            }}
          />
        )}

        {/* Starter / Overload / Wave Clear Item Selection Modal */}
        {showItemSelect && run.pendingSelection && (
          <ItemSelectionModal
            selection={run.pendingSelection}
            stones={run.stones}
            luck={run.wizard.luck}
            overloadCount={run.overloadCount}
            totalOwnedItems={ownedInventory.total}
            maxTotalSlots={run.unlockedTileCount + STANDBY_SIZE}
            ownedItemCounts={ownedInventory.counts}
            onPickStarter={(itemId) => {
              soundEngine.unlock();
              const events = dispatchAction({ type: 'pickStarterDraft', itemId });
              if (events) soundEngine.playEffect('place');
            }}
            onPickOption={(optionUid) => {
              soundEngine.unlock();
              const events = dispatchAction({ type: 'pickSelectionItem', optionUid });
              if (events) soundEngine.playEffect('shopBuy');
            }}
            onFinish={() => {
              soundEngine.unlock();
              dispatchAction({ type: 'finishItemSelection' });
            }}
          />
        )}

        {/* Stage Clear Shop Modal */}
        {showShop && run.pendingShop && (
          <ShopModal
            shop={run.pendingShop}
            stones={run.stones}
            stage={run.stage}
            onBuy={(offerUid) => {
              soundEngine.unlock();
              const events = dispatchAction({ type: 'buyShopItem', offerUid });
              if (events) soundEngine.playEffect('shopBuy');
            }}
            onBuyStat={(stat) => {
              soundEngine.unlock();
              const events = dispatchAction({ type: 'buyShopStat', stat });
              if (events) soundEngine.playEffect('shopBuy');
            }}
            onReroll={() => {
              soundEngine.unlock();
              dispatchAction({ type: 'rerollShop' });
            }}
            onLeave={() => {
              soundEngine.unlock();
              dispatchAction({ type: 'leaveShop' });
            }}
          />
        )}

        {/* Boss / Endless Special Room Modal (Spinning Wheel -> 1 Room) */}
        {showSpecialRoom && run.pendingSpecialRoom && (
          <SpecialRoomModal
            room={run.pendingSpecialRoom}
            stones={run.stones}
            activeGrid={run.activeGrid}
            standbyGrid={run.standbyGrid}
            onSpinWheel={() => {
              soundEngine.unlock();
              dispatchAction({ type: 'spinSpecialRoomWheel' });
            }}
            onConfirmRoom={() => {
              soundEngine.unlock();
              dispatchAction({ type: 'confirmSpecialRoom' });
            }}
            onUpgradeStat={(stat) => {
              soundEngine.unlock();
              dispatchAction({ type: 'useSpecialRoomStat', stat });
            }}
            onAcceptTrade={(offerId) => {
              soundEngine.unlock();
              dispatchAction({ type: 'acceptTradeOffer', offerId });
            }}
            onStartForge={(slot) => {
              soundEngine.unlock();
              dispatchAction({ type: 'startSpecialRoomForge', slot });
            }}
            onChooseReplacement={(choiceUid) => {
              soundEngine.unlock();
              dispatchAction({ type: 'chooseForgeReplacement', choiceUid });
            }}
            onLeave={() => {
              soundEngine.unlock();
              dispatchAction({ type: 'leaveSpecialRoom' });
            }}
          />
        )}

        {/* Prep-Only Arrange Grid (or View-Only Relic Bag during battle) */}
        {(showPrep || showBagPeek) && (
          <CampModal
            mode={showPrep ? 'prep' : 'peek'}
            canArrange={showPrep && run.canArrangeGrid}
            postPrepTarget={run.pendingPostPrepTarget}
            activeGrid={run.activeGrid}
            standbyGrid={run.standbyGrid}
            unlockedTileCount={run.unlockedTileCount}
            selectedSlot={selectedSlot}
            manaUsed={derivedStats.manaUsed}
            manaLimit={derivedStats.manaLimit}
            categoryWeights={categoryWeights}
            recentlyUnlockedCoords={recentlyUnlocked}
            onActiveTileClick={(row, col) => handleSlotTap({ zone: 'active', row, col })}
            onStandbySlotClick={(index) => handleSlotTap({ zone: 'standby', index })}
            onDropMove={handleDropMove}
            onSellSlot={(slot) => {
              soundEngine.unlock();
              const events = dispatchAction({ type: 'salvageItem', ref: slot });
              if (events) {
                soundEngine.playEffect('salvage');
                setSelectedSlot(null);
                showToast('Item sold!');
              }
            }}
            onInspectSlot={(slot) => {
              setSelectedSlot(slot);
              setInspectingSlot(slot);
            }}
            canUndoAuto={preAutoSnapshot !== null}
            onUndoAuto={() => {
              if (!preAutoSnapshot) return;
              soundEngine.unlock();
              const events = dispatchAction({
                type: 'restoreGrids',
                activeGrid: preAutoSnapshot.activeGrid,
                standbyGrid: preAutoSnapshot.standbyGrid,
              });
              if (events) {
                setPreAutoSnapshot(null);
                setSelectedSlot(null);
                soundEngine.playEffect('place');
                showToast('Restored previous arrangement');
              }
            }}
            onAutoArrange={() => {
              soundEngine.unlock();
              const check = autoArrangeGrid(run);
              // ONLY show overflow/auto-sell dialog when the 10 standby slots are FULL!
              if (check.overflowItems.length > STANDBY_SIZE) {
                const allOwned: GridItemInstance[] = [];
                for (const row of run.activeGrid) {
                  for (const c of row) if (c) allOwned.push(c);
                }
                for (const c of run.standbyGrid) if (c) allOwned.push(c);
                setOverflowItems(allOwned);
                setOverflowSelectedUids(new Set(check.overflowItems.map((i) => i.uid)));
                return check.overflowItems;
              }
              const snapshot = {
                activeGrid: cloneActiveGrid(run.activeGrid),
                standbyGrid: cloneStandbyGrid(run.standbyGrid),
              };
              const events = dispatchAction({ type: 'autoArrangeGrid' });
              if (events) {
                setPreAutoSnapshot(snapshot);
                soundEngine.playEffect('autoArrange');
                showToast(
                  check.overflowItems.length > 0
                    ? `Auto-Arranged! ${check.overflowItems.length} moved to Bench.`
                    : 'Auto-Arranged for best colored edges!',
                );
              }
            }}
            onInspectSelected={() => {
              if (selectedSlot) setInspectingSlot(selectedSlot);
            }}
            onFinishPrep={() => {
              soundEngine.unlock();
              setSelectedSlot(null);
              setInspectingSlot(null);
              setPreAutoSnapshot(null);
              dispatchAction({ type: 'finishPrep' });
            }}
            onClosePeek={() => {
              setSelectedSlot(null);
              setInspectingSlot(null);
              setPreAutoSnapshot(null);
              setBagOpen(false);
            }}
          />
        )}

        {/* Item Details / Sell Action Sheet (Reforge removed) */}
        {inspectedInstance && inspectingSlot && (showPrep || showBagPeek) && (
          <ItemActionSheet
            instance={inspectedInstance}
            slot={inspectingSlot}
            activeGrid={run.activeGrid}
            canArrange={showPrep && run.canArrangeGrid}
            canMoveToOtherZone={canMoveInspectedToOtherZone}
            onQuickMove={handleQuickMove}
            onSalvage={() => {
              soundEngine.unlock();
              const events = dispatchAction({ type: 'salvageItem', ref: inspectingSlot });
              if (events) {
                soundEngine.playEffect('salvage');
                setInspectingSlot(null);
                setSelectedSlot(null);
              }
            }}
            onClose={() => setInspectingSlot(null)}
          />
        )}

        {/* Victory / Endless Modal */}
        {showVictory && (
          <div
            className="absolute inset-0 z-40 flex items-center justify-center overflow-hidden bg-[#3b2f2f]/60 p-3 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            aria-label="Stage 3 victory"
          >
            <div className="max-h-full w-full overflow-y-auto rounded-3xl border-[3px] border-[#3b2f2f] border-b-[6px] bg-[#f5e6c8] p-5 text-center text-[#3b2f2f] shadow-2xl">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border-2 border-[#3b2f2f] bg-[#fde047] text-[#3b2f2f]">
                <Crown className="h-7 w-7" />
              </div>
              <h2 className="mt-2.5 text-xl font-black text-[#3b2f2f]">Sanctum Cleared!</h2>
              <p className="mt-1 text-xs font-bold text-[#6b5344]">
                Victory in {run.totalTurnsRun ?? run.turn} turns.
              </p>
              <div className="mt-3 rounded-2xl border-2 border-[#3b2f2f]/30 bg-[#fdf6e3] p-2.5 text-left">
                <p className="text-[10px] font-black text-[#5b21b6] uppercase">
                  Endless Bonus: 100% Heal · Clear Shield · +300💎 · +8 Mana
                </p>
                <p className="mt-0.5 text-[9px] font-bold text-[#6b5344]">
                  All base stats (Power/HP/Def) +20%. Pick one to boost to +50%:
                </p>
                <div className="mt-2 grid grid-cols-3 gap-1.5">
                  {([
                    { id: 'power', label: 'Power', ico: '⚔️' },
                    { id: 'maxHp', label: 'Max HP', ico: '❤️' },
                    { id: 'defence', label: 'Defence', ico: '🛡️' },
                  ] as const).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setEndlessBoostStat(opt.id)}
                      className={`rounded-xl border-2 px-2 py-1.5 text-[10px] font-black transition ${
                        endlessBoostStat === opt.id
                          ? 'border-[#3b2f2f] bg-[#fde047] text-[#3b2f2f]'
                          : 'border-[#c7b192] bg-[#f5e6c8] text-[#6b5344]'
                      }`}
                    >
                      {opt.ico} {opt.label}
                      <span className="block text-[8px]">
                        {endlessBoostStat === opt.id ? '+50%' : '+20%'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-3 space-y-2">
                <button
                  type="button"
                  onClick={() => dispatchAction({ type: 'enterEndless', boostStat: endlessBoostStat })}
                  className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border-2 border-[#3b2f2f] border-b-4 bg-[#facc15] text-xs font-black text-[#3b2f2f] uppercase active:translate-y-0.5"
                >
                  <Trophy className="h-4 w-4" />
                  Enter Endless Loop
                </button>
                <button
                  type="button"
                  onClick={handleStartFreshRun}
                  className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border-2 border-[#3b2f2f] border-b-4 bg-[#fdf6e3] text-xs font-black text-[#3b2f2f] active:translate-y-0.5"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  New Run
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Game Over Modal */}
        {showGameOver && (
          <div
            className="absolute inset-0 z-40 flex items-center justify-center overflow-hidden bg-[#3b2f2f]/65 p-3 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            aria-label="Game over"
          >
            <div className="max-h-full w-full overflow-y-auto rounded-3xl border-[3px] border-[#3b2f2f] border-b-[6px] bg-[#f5e6c8] p-5 text-center text-[#3b2f2f] shadow-2xl">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border-2 border-[#3b2f2f] bg-[#fda4af] text-[#881337]">
                <Skull className="h-7 w-7" />
              </div>
              <h2 className="mt-2.5 text-xl font-black text-[#3b2f2f]">Run Fallen</h2>
              <p className="mt-1 text-xs font-bold text-[#6b5344]">
                Reached {run.stage >= 4 ? `Endless E${run.stage - 3}` : `Stage ${run.stage}`} · Push {run.push}
              </p>
              <button
                type="button"
                onClick={handleStartFreshRun}
                className="mt-4 flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border-2 border-[#3b2f2f] border-b-4 bg-[#facc15] text-xs font-black text-[#3b2f2f] uppercase active:translate-y-0.5"
              >
                <RotateCcw className="h-4 w-4" />
                Start New Run
              </button>
            </div>
          </div>
        )}

        {/* Run Menu Modal */}
        {runMenuOpen && (
          <div
            className="absolute inset-0 z-50 flex items-center justify-center bg-[#3b2f2f]/60 p-4 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full max-w-xs rounded-3xl border-[3px] border-[#3b2f2f] border-b-[6px] bg-[#f5e6c8] p-4 text-[#3b2f2f] shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-[#3b2f2f]">Run Options</h3>
                <button
                  type="button"
                  onClick={() => setRunMenuOpen(false)}
                  aria-label="Close run options"
                  className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#3b2f2f] bg-[#fdf6e3] text-[#3b2f2f] active:translate-y-0.5"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-3 space-y-2">
                <button
                  type="button"
                  onClick={handleStartFreshRun}
                  className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border-2 border-[#3b2f2f] border-b-4 bg-[#fda4af] text-xs font-black text-[#881337] active:translate-y-0.5"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restart New Run
                </button>
                <button
                  type="button"
                  onClick={() => setRunMenuOpen(false)}
                  className="h-10 w-full rounded-xl border-2 border-[#3b2f2f] border-b-4 bg-[#fdf6e3] text-xs font-black text-[#3b2f2f] active:translate-y-0.5"
                >
                  Resume
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Auto-Arrange Overflow Discard Selection Dialog (shown ONLY when 10 standby slots are full) */}
        {overflowItems &&
          (() => {
            const remainingCount = overflowItems.length - overflowSelectedUids.size;
            const maxPossibleSlots = run.unlockedTileCount + STANDBY_SIZE;
            const canSolveInPrep = remainingCount <= maxPossibleSlots;
            const sellTotal = overflowItems
              .filter((i) => overflowSelectedUids.has(i.uid))
              .reduce((acc, i) => acc + (getItemDef(i.itemId)?.salvageValue ?? 0) * i.stacks, 0);

            return (
              <div
                className="absolute inset-0 z-50 flex items-center justify-center bg-[#3b2f2f]/65 p-3 backdrop-blur-[2px]"
                role="dialog"
                aria-modal="true"
                aria-label="Select items to discard"
              >
                <div className="flex max-h-full w-full flex-col overflow-hidden rounded-3xl border-[3px] border-[#3b2f2f] border-b-[6px] bg-[#f5e6c8] text-[#3b2f2f] shadow-2xl">
                  <div className="border-b-[3px] border-[#3b2f2f] bg-[#fdf6e3] px-4 py-3">
                    <h3 className="text-sm font-black text-[#9f1239] uppercase">
                      Bench Full ({STANDBY_SIZE}/{STANDBY_SIZE}) · Overflow
                    </h3>
                    <p className="mt-0.5 text-[10px] font-bold text-[#6b5344]">
                      Sell items below or arrange into Prep ({remainingCount}/{maxPossibleSlots} slots used).
                    </p>
                  </div>
                  <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-3">
                    {[...overflowItems]
                      .sort((a, b) => {
                        const aChecked = overflowSelectedUids.has(a.uid);
                        const bChecked = overflowSelectedUids.has(b.uid);
                        if (aChecked !== bChecked) return aChecked ? -1 : 1;
                        const defA = getItemDef(a.itemId);
                        const defB = getItemDef(b.itemId);
                        const tierDiff = (defA?.tier ?? 9) - (defB?.tier ?? 9);
                        if (tierDiff !== 0) return tierDiff;
                        return (defA?.name ?? '').localeCompare(defB?.name ?? '');
                      })
                      .map((it) => {
                        const def = getItemDef(it.itemId);
                        if (!def) return null;
                        const checked = overflowSelectedUids.has(it.uid);
                        const val = def.salvageValue * it.stacks;
                        return (
                          <div
                            key={it.uid}
                            className={`flex w-full items-center justify-between gap-2 rounded-xl border-2 border-b-[3px] px-2.5 py-1.5 text-xs font-black transition ${
                              checked
                                ? 'border-[#be123c] bg-[#ffe4e6] text-[#881337]'
                                : 'border-[#3b2f2f] bg-[#fdf6e3] text-[#3b2f2f]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setOverflowSelectedUids((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(it.uid)) next.delete(it.uid);
                                  else next.add(it.uid);
                                  return next;
                                });
                              }}
                              className="min-w-0 flex-1 truncate text-left"
                            >
                              {checked ? '☑' : '☐'} {def.name} (T{def.tier})
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                dispatchAction({ type: 'batchSalvageByUids', uids: [it.uid] });
                                soundEngine.playEffect('salvage');
                                setOverflowItems((prev) =>
                                  prev ? prev.filter((x) => x.uid !== it.uid) : null,
                                );
                                setOverflowSelectedUids((prev) => {
                                  const next = new Set(prev);
                                  next.delete(it.uid);
                                  return next;
                                });
                                showToast(`Sold ${def.name} (+${val}💎)`);
                              }}
                              className="shrink-0 rounded-lg border border-[#3b2f2f] bg-[#fda4af] px-2 py-0.5 font-mono text-[10px] font-black text-[#881337] active:translate-y-0.5"
                            >
                              Sell +{val}💎
                            </button>
                          </div>
                        );
                      })}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 border-t-[3px] border-[#3b2f2f] bg-[#fdf6e3] p-3">
                    <button
                      type="button"
                      onClick={() => {
                        setOverflowItems(null);
                        setOverflowSelectedUids(new Set());
                      }}
                      className="h-10 rounded-xl border-2 border-[#3b2f2f] border-b-4 bg-[#f5e6c8] px-3 text-xs font-black text-[#3b2f2f] active:translate-y-0.5"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={!canSolveInPrep}
                      onClick={() => {
                        const uids = [...overflowSelectedUids];
                        if (uids.length > 0) {
                          dispatchAction({ type: 'batchSalvageByUids', uids });
                          soundEngine.playEffect('salvage');
                        }
                        setOverflowItems(null);
                        setOverflowSelectedUids(new Set());
                        dispatchAction({ type: 'autoArrangeGrid' });
                      }}
                      className="h-10 flex-1 rounded-xl border-2 border-[#3b2f2f] border-b-4 bg-[#4ade80] text-xs font-black text-[#14532d] uppercase active:translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {overflowSelectedUids.size > 0
                        ? `Sell & Auto (+${sellTotal}💎)`
                        : canSolveInPrep
                          ? 'Put in Prep & Auto'
                          : 'Sell More to Fit'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}

        {/* Compendium & Records Drawer */}
        {compendiumOpen && (
          <CompendiumDrawer
            compendium={compendium}
            records={records}
            onClose={() => setCompendiumOpen(false)}
          />
        )}
      </div>
    </div>
  );
}
