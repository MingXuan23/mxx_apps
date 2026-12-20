import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { ArrowRight, Play, RotateCcw, Trophy } from 'lucide-react';
import type { MiniAppProps } from '@main/core/registry/types';
import { soundEngine } from './audio/soundEngine';
import { FloatingJoystick } from './components/FloatingJoystick';
import { InGameSettingsModal } from './components/InGameSettingsModal';
import { PowerUpDock } from './components/PowerUpDock';
import { PrelaunchMenus, type PrelaunchDrawer } from './components/PrelaunchMenus';
import { SlingshotHud } from './components/SlingshotHud';
import { SlotMachineOverlay, type ReelOutcome } from './components/SlotMachineOverlay';
import { VerticalJourneyBar } from './components/VerticalJourneyBar';
import {
  activatePowerUp,
  awardRolledPowerUp,
  beginSlingshotRelease,
  createRunState,
  msToKmh,
} from './engine/physics';
import {
  createInitialPreferences,
  createInitialProgress,
  evaluateDualUnlock,
  getLatestUncompletedCourse,
  getNextLevelCourse,
  getUnlockedEndlessSceneIds,
  spinMysteryBox,
} from './engine/powerUpsAndProgression';
import { createEndlessTrack, generateLevelTrack } from './engine/trackGenerator';
import { LEVEL_DISTANCE_M, SCENES, SCENE_BY_ID } from './registries';
import { Scene3DCanvas } from './renderer/Scene3DCanvas';
import {
  makeCourseKey,
  makeSpecialTokenId,
  type ActiveRunState,
  type CourseTrack,
  type DifficultyId,
  type GameMode,
  type HudLayoutMode,
  type JoystickVector,
  type PlayerInputState,
  type SceneId,
  type SlingshotPreferencesData,
  type SlingshotProgressData,
  type SpeedRingTier,
  type StickmanColorId,
  type VehicleId,
} from './types';

const PROGRESS_KEY = 'progress';
const PREFERENCES_KEY = 'preferences';

export default function VelocitySlingshotApp({ storage }: MiniAppProps) {
  const [mode, setMode] = useState<GameMode>('level');
  const [selectedScene, setSelectedScene] = useState<SceneId>(SCENES[0].id);
  const [selectedDifficulty, setSelectedDifficulty] = useState<DifficultyId>('easy');

  const [progress, setProgress] = useState<SlingshotProgressData>(createInitialProgress);
  const [prefs, setPrefs] = useState<SlingshotPreferencesData>(createInitialPreferences);

  const [prelaunchDrawer, setPrelaunchDrawer] = useState<PrelaunchDrawer>('none');
  const [paused, setPaused] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [slotMachine, setSlotMachine] = useState<{
    kind: 'single' | 'triple';
    outcomes: ReelOutcome[];
  } | null>(null);
  const [slotFullFlash, setSlotFullFlash] = useState(false);
  const [newlyUnlockedLabels, setNewlyUnlockedLabels] = useState<string[]>([]);

  // Mutable high-frequency refs read inside 60fps Three.js loop
  const trackRef = useRef<CourseTrack>(generateLevelTrack('pine-valley', 'easy'));
  const runStateRef = useRef<ActiveRunState>(createRunState('level', 'pine-valley', 'easy', []));
  const inputRef = useRef<PlayerInputState>({ steerX: 0, pitchY: 0 });
  const slingshotDragRef = useRef<{ active: boolean; pullRatio: number; aimX: number }>({
    active: false,
    pullRatio: 0,
    aimX: 0,
  });
  const slingshotOriginRef = useRef<{ x: number; y: number } | null>(null);
  const [hudSnapshot, setHudSnapshot] = useState<ActiveRunState>(() => ({
    ...runStateRef.current,
  }));
  const [dragVisual, setDragVisual] = useState({ active: false, pullRatio: 0, aimX: 0 });
  const runFinalizedRef = useRef(false);
  const hasAppliedInitialCourseRef = useRef(false);

  // Load persisted IndexedDB progress & preferences, defaulting to the latest uncompleted level
  useEffect(() => {
    let active = true;
    void Promise.all([
      storage.get<SlingshotProgressData>(PROGRESS_KEY),
      storage.get<SlingshotPreferencesData>(PREFERENCES_KEY),
    ]).then(([savedProgress, savedPrefs]) => {
      if (!active) return;
      if (savedProgress) {
        setProgress(savedProgress);
        if (!hasAppliedInitialCourseRef.current && runStateRef.current.phase === 'prelaunch') {
          hasAppliedInitialCourseRef.current = true;
          const latest = getLatestUncompletedCourse(savedProgress);
          trackRef.current = generateLevelTrack(latest.sceneId, latest.difficultyId);
          runStateRef.current = createRunState(
            'level',
            latest.sceneId,
            latest.difficultyId,
            savedProgress.collectedStuntIds,
            savedProgress.collectedSpecialTokenIds ?? [],
          );
          setMode('level');
          setSelectedScene(latest.sceneId);
          setSelectedDifficulty(latest.difficultyId);
          setHudSnapshot({ ...runStateRef.current });
        } else {
          runStateRef.current.completedStuntIds = [...savedProgress.collectedStuntIds];
          runStateRef.current.completedSpecialTokenIds = [
            ...(savedProgress.collectedSpecialTokenIds ?? []),
          ];
        }
      }
      if (savedPrefs) setPrefs(savedPrefs);
    });
    return () => {
      active = false;
    };
  }, [storage]);

  const updatePrefs = (patch: Partial<SlingshotPreferencesData>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      void storage.set(PREFERENCES_KEY, next);
      return next;
    });
  };

  const persistProgress = useCallback(
    (next: SlingshotProgressData) => {
      setProgress(next);
      void storage.set(PROGRESS_KEY, next);
    },
    [storage],
  );

  // Auto-pause when tab/app goes to background (ideal for public transport!)
  useEffect(() => {
    const onVisChange = () => {
      if (
        document.hidden &&
        runStateRef.current.phase !== 'prelaunch' &&
        runStateRef.current.phase !== 'finished' &&
        runStateRef.current.phase !== 'crashed' &&
        runStateRef.current.phase !== 'stalled'
      ) {
        setPaused(true);
      }
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => document.removeEventListener('visibilitychange', onVisChange);
  }, []);

  // Prepare live 3D trailhead immediately whenever user switches World/Mode or restarts
  const loadTrailhead = useCallback(
    (targetMode: GameMode, sceneId: SceneId, difficultyId: DifficultyId) => {
      hasAppliedInitialCourseRef.current = true;
      const unlockedEndless = getUnlockedEndlessSceneIds(progress);
      const nextTrack =
        targetMode === 'level'
          ? generateLevelTrack(sceneId, difficultyId)
          : createEndlessTrack(difficultyId, unlockedEndless);

      trackRef.current = nextTrack;
      const nextState = createRunState(
        targetMode,
        targetMode === 'endless' ? SCENES[0].id : sceneId,
        difficultyId,
        progress.collectedStuntIds,
        progress.collectedSpecialTokenIds ?? [],
      );
      runStateRef.current = nextState;
      inputRef.current = { steerX: 0, pitchY: 0 };
      slingshotDragRef.current = { active: false, pullRatio: 0, aimX: 0 };
      slingshotOriginRef.current = null;
      runFinalizedRef.current = false;

      setMode(targetMode);
      setSelectedScene(sceneId);
      setSelectedDifficulty(difficultyId);
      setHudSnapshot({ ...nextState });
      setDragVisual({ active: false, pullRatio: 0, aimX: 0 });
      setSlotMachine(null);
      setPaused(false);
      setSettingsOpen(false);
      setNewlyUnlockedLabels([]);
    },
    [progress],
  );

  const soundEnabled = prefs.soundEnabled ?? true;

  // Keep Web Audio engine synced with sound toggle, pause state & unmount cleanup
  useEffect(() => {
    soundEngine.setMuted(!soundEnabled);
  }, [soundEnabled]);

  useEffect(() => {
    soundEngine.setPaused(paused || settingsOpen);
  }, [paused, settingsOpen]);

  useEffect(() => {
    return () => {
      soundEngine.dispose();
    };
  }, []);

  const handleToggleSound = useCallback(() => {
    soundEngine.unlock();
    updatePrefs({ soundEnabled: !(prefs.soundEnabled ?? true) });
  }, [prefs.soundEnabled]);

  // Persist results once when a run ends (Finished / Crashed / Stalled)
  useEffect(() => {
    const phase = hudSnapshot.phase;
    if (phase !== 'finished' && phase !== 'crashed' && phase !== 'stalled') return;
    if (runFinalizedRef.current) return;
    runFinalizedRef.current = true;
    soundEngine.playEffect(phase === 'finished' ? 'finish' : 'crash');

    let next: SlingshotProgressData = {
      ...progress,
      collectedStuntIds: Array.from(
        new Set([...progress.collectedStuntIds, ...hudSnapshot.completedStuntIds]),
      ),
      collectedSpecialTokenIds: Array.from(
        new Set([
          ...(progress.collectedSpecialTokenIds ?? []),
          ...hudSnapshot.completedSpecialTokenIds,
        ]),
      ),
    };

    if (hudSnapshot.mode === 'level' && phase === 'finished') {
      const unlocked = evaluateDualUnlock(next, selectedScene, selectedDifficulty);
      next = unlocked.progress;
      const labels = unlocked.newlyUnlockedKeys.map((key) => {
        const [sId, dId] = key.split(':') as [SceneId, DifficultyId];
        return `${SCENE_BY_ID[sId]?.name ?? sId} (${dId})`;
      });
      setNewlyUnlockedLabels(labels);

      const key = makeCourseKey(selectedScene, selectedDifficulty);
      next.courseBestScores = {
        ...next.courseBestScores,
        [key]: Math.max(next.courseBestScores[key] ?? 0, hudSnapshot.score),
      };
    } else if (hudSnapshot.mode === 'endless') {
      const prevBest = next.endlessBestDistance[selectedDifficulty] ?? 0;
      next.endlessBestDistance = {
        ...next.endlessBestDistance,
        [selectedDifficulty]: Math.max(prevBest, Math.round(hudSnapshot.z)),
      };
    }

    persistProgress(next);
  }, [
    hudSnapshot.phase,
    hudSnapshot.mode,
    hudSnapshot.score,
    hudSnapshot.z,
    hudSnapshot.completedStuntIds,
    hudSnapshot.completedSpecialTokenIds,
    progress,
    selectedScene,
    selectedDifficulty,
    persistProgress,
  ]);

  // Desktop keyboard fallback (WASD / Arrow keys + 1/2/3 slots)
  useEffect(() => {
    if (hudSnapshot.phase === 'prelaunch' || paused || slotMachine) return;
    const held = new Set<string>();
    const syncKeys = () => {
      const left = held.has('ArrowLeft') || held.has('a') || held.has('A');
      const right = held.has('ArrowRight') || held.has('d') || held.has('D');
      const up = held.has('ArrowUp') || held.has('w') || held.has('W');
      const down = held.has('ArrowDown') || held.has('s') || held.has('S');
      inputRef.current = {
        steerX: (right ? 1 : 0) - (left ? 1 : 0),
        pitchY: (up ? 1 : 0) - (down ? 1 : 0),
      };
    };
    const onDown = (e: KeyboardEvent) => {
      if (
        ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'w', 'a', 's', 'd', 'W', 'A', 'S', 'D'].includes(
          e.key,
        )
      ) {
        held.add(e.key);
        syncKeys();
      } else if (e.key === '1' || e.key === '2' || e.key === '3') {
        activatePowerUp(runStateRef.current, Number(e.key) - 1, trackRef.current);
        setHudSnapshot({ ...runStateRef.current });
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (held.delete(e.key)) syncKeys();
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, [hudSnapshot.phase, paused, slotMachine]);

  const handleMysteryBoxHit = useCallback((kind: 'single' | 'triple') => {
    const rolled = spinMysteryBox(kind);
    const outcomes: ReelOutcome[] = rolled.map((powerUp) => {
      const res = awardRolledPowerUp(runStateRef.current, powerUp);
      return {
        type: powerUp,
        accepted: res.accepted,
        rejectedReason: res.rejectedReason,
      };
    });
    setHudSnapshot({ ...runStateRef.current });
    setSlotMachine({ kind, outcomes });
  }, []);

  const handleSlotMachineFinish = useCallback(() => {
    runStateRef.current.pendingMysteryBox = null;
    setSlotMachine(null);
    setHudSnapshot({ ...runStateRef.current });
  }, []);

  const handleSlotFullPulse = useCallback(() => {
    setSlotFullFlash(true);
    window.setTimeout(() => setSlotFullFlash(false), 650);
  }, []);

  const handleActivateSlot = useCallback((slotIndex: number) => {
    activatePowerUp(runStateRef.current, slotIndex, trackRef.current);
    setHudSnapshot({ ...runStateRef.current });
  }, []);

  const handleJoystickVector = useCallback((vec: JoystickVector) => {
    inputRef.current = {
      steerX: vec.steerX,
      pitchY: vec.pitchY,
    };
  }, []);

  // Direct-play slingshot pointer handlers (pull downward to charge, move left/right to aim)
  const handleSlingshotDown = (e: PointerEvent<HTMLDivElement>) => {
    if (prelaunchDrawer !== 'none') {
      setPrelaunchDrawer('none');
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    slingshotOriginRef.current = { x: e.clientX, y: e.clientY };
    slingshotDragRef.current = { active: true, pullRatio: 0.14, aimX: 0 };
    setDragVisual({ active: true, pullRatio: 0.14, aimX: 0 });
  };

  const handleSlingshotMove = (e: PointerEvent<HTMLDivElement>) => {
    const origin = slingshotOriginRef.current;
    if (!origin) return;
    const dx = e.clientX - origin.x;
    const dy = e.clientY - origin.y;
    const pullRatio = Math.max(0.08, Math.min(1, dy / 135));
    const aimX = Math.max(-1, Math.min(1, -dx / 95));
    slingshotDragRef.current = { active: true, pullRatio, aimX };
    setDragVisual({ active: true, pullRatio, aimX });
  };

  const handleSlingshotUp = (e: PointerEvent<HTMLDivElement>) => {
    const origin = slingshotOriginRef.current;
    if (!origin) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const dy = e.clientY - origin.y;
    const { pullRatio, aimX } = slingshotDragRef.current;
    slingshotOriginRef.current = null;
    slingshotDragRef.current = { active: false, pullRatio: 0, aimX: 0 };
    setDragVisual({ active: false, pullRatio: 0, aimX: 0 });

    // Require an intentional pull distance (>= 16px) so light taps never misfire
    if (dy < 16 || pullRatio < 0.18) {
      return;
    }

    setPrelaunchDrawer('none');
    soundEngine.unlock();
    soundEngine.playEffect('launch-snap');
    beginSlingshotRelease(runStateRef.current, pullRatio, aimX);
    setHudSnapshot({ ...runStateRef.current });
  };

  const isPrelaunch = hudSnapshot.phase === 'prelaunch';
  const isGameEnded =
    hudSnapshot.phase === 'finished' ||
    hudSnapshot.phase === 'crashed' ||
    hudSnapshot.phase === 'stalled';
  const nextLevelCourse =
    hudSnapshot.mode === 'level' && hudSnapshot.phase === 'finished'
      ? getNextLevelCourse(selectedScene, selectedDifficulty, progress)
      : null;
  const activeSpecialTier =
    hudSnapshot.phase === 'stunt-slowmo' ? hudSnapshot.activeSpecialActionTier : 0;

  const activeTrack = trackRef.current;
  const checkpointZs = activeTrack.entities
    .filter((e) => e.kind === 'checkpoint')
    .map((e) => e.z);
  const effectivePaused = paused || settingsOpen || Boolean(slotMachine);

  // Full-screen responsive stage (fills mobile edge-to-edge; crisp vertical frame on wide desktop)
  return (
    <div className="flex h-dvh w-screen items-center justify-center overflow-hidden bg-slate-950 text-white">
      <div className="relative flex h-dvh w-full max-w-[440px] flex-col overflow-hidden bg-slate-950 shadow-2xl">
        {/* Live Full-Screen 3D Viewport */}
        <div className="relative min-h-0 flex-1 overflow-hidden">
          <Scene3DCanvas
            runStateRef={runStateRef}
            trackRef={trackRef}
            inputRef={inputRef}
            slingshotDragRef={slingshotDragRef}
            stickmanColor={prefs.stickmanColor}
            vehicleId={prefs.vehicleId}
            paused={effectivePaused}
            cameraFocus={isPrelaunch && prelaunchDrawer === 'rider' ? 'rider' : 'trail'}
            onHudSnapshot={setHudSnapshot}
            onMysteryBoxHit={handleMysteryBoxHit}
            onSlotFullPulse={handleSlotFullPulse}
          />

          {/* Pre-Start Visual Lobby Menus — ONLY visible before launching & while not pulling */}
          {isPrelaunch && !dragVisual.active && !settingsOpen && (
            <PrelaunchMenus
              drawer={prelaunchDrawer}
              onChangeDrawer={setPrelaunchDrawer}
              onOpenSettings={() => setSettingsOpen(true)}
              soundEnabled={soundEnabled}
              onToggleSound={handleToggleSound}
              mode={mode}
              selectedScene={selectedScene}
              selectedDifficulty={selectedDifficulty}
              prefs={prefs}
              progress={progress}
              onChangeColor={(stickmanColor: StickmanColorId) => updatePrefs({ stickmanColor })}
              onChangeVehicle={(vehicleId: VehicleId) => updatePrefs({ vehicleId })}
              onSelectCourse={(m, s, d) => loadTrailhead(m, s, d)}
            />
          )}

          {/* Direct Slingshot Drag Layer (covers 3D stage during pre-launch) */}
          {isPrelaunch && !effectivePaused && (
            <div
              onPointerDown={handleSlingshotDown}
              onPointerMove={handleSlingshotMove}
              onPointerUp={handleSlingshotUp}
              onPointerCancel={handleSlingshotUp}
              className={`absolute inset-0 z-10 flex flex-col items-center justify-end touch-none select-none ${
                prelaunchDrawer === 'none' ? 'pb-28' : 'pointer-events-auto'
              }`}
              aria-label="Slingshot drag launch pad"
            >
              {dragVisual.active && (
                <div className="rounded-2xl border border-amber-300/75 bg-slate-950/75 px-4 py-2 text-center shadow-xl backdrop-blur-md">
                  <p className="text-xs font-black tracking-wider text-amber-300">
                    POWER {Math.round(dragVisual.pullRatio * 100)}% • AIM{' '}
                    {dragVisual.aimX < -0.15 ? '◀' : dragVisual.aimX > 0.15 ? '▶' : '●'}
                  </p>
                  <p className="mt-0.5 text-[10px] text-white/80">
                    {dragVisual.pullRatio > 0.78
                      ? 'MAX TENSION — RELEASE!'
                      : 'Release to fire slingshot!'}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Active Gameplay HUD (hidden during idle pre-start lobby, appears instantly on launch!) */}
          {!isPrelaunch && (
            <>
              {/* Golden Screen-Edge Glow during Special Action slow-mo cutaway */}
              {activeSpecialTier > 0 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-[25] animate-pulse ring-4 ring-inset ring-yellow-300/90"
                  style={{
                    boxShadow:
                      activeSpecialTier >= 3
                        ? 'inset 0 0 88px 26px rgba(250, 204, 21, 0.85), inset 0 0 28px 6px rgba(254, 240, 138, 0.95)'
                        : activeSpecialTier === 2
                          ? 'inset 0 0 68px 20px rgba(250, 204, 21, 0.72), inset 0 0 22px 4px rgba(254, 240, 138, 0.85)'
                          : 'inset 0 0 50px 14px rgba(250, 204, 21, 0.58), inset 0 0 16px 3px rgba(254, 240, 138, 0.75)',
                  }}
                />
              )}

              <SlingshotHud
                snapshot={hudSnapshot}
                totalDistanceM={mode === 'level' ? LEVEL_DISTANCE_M : null}
                soundEnabled={soundEnabled}
                onToggleSound={handleToggleSound}
                onOpenPause={() => setPaused(true)}
                onOpenSettings={() => setSettingsOpen(true)}
              />

              {/* Slim Left-Edge Vertical Journey Bar (Static 5km Level / Scrolling Endless) */}
              <div className="pointer-events-none absolute top-20 bottom-4 left-1.5 z-10">
                <VerticalJourneyBar
                  mode={mode}
                  currentZ={hudSnapshot.z}
                  totalDistanceM={mode === 'level' ? LEVEL_DISTANCE_M : null}
                  stuntTokens={activeTrack.stuntTokens}
                  checkpointZs={checkpointZs}
                  completedStuntIds={hudSnapshot.completedStuntIds}
                />
              </div>

              {/* Full 360° Floating Virtual Joystick Overlay */}
              {!isGameEnded && (
                <div className="absolute inset-0 z-10">
                  <FloatingJoystick
                    disabled={effectivePaused || hudSnapshot.phase === 'stunt-slowmo'}
                    onVectorChange={handleJoystickVector}
                    hintText="Drag anywhere: 360° steer • Up=Tuck • Down=Brake"
                  />
                </div>
              )}

              {/* Optional Corner Thumb-Arc Power-Up Dock */}
              {prefs.hudLayout !== 'bottom-bar' && (
                <PowerUpDock
                  slots={hudSnapshot.slots}
                  layout={prefs.hudLayout}
                  stalling={hudSnapshot.phase === 'stalling'}
                  onActivateSlot={handleActivateSlot}
                  slotFullFlash={slotFullFlash}
                />
              )}
            </>
          )}

          {/* Slot Machine Overlay on (?) / (???) Pickup */}
          {slotMachine && (
            <SlotMachineOverlay
              kind={slotMachine.kind}
              outcomes={slotMachine.outcomes}
              onFinish={handleSlotMachineFinish}
            />
          )}

          {/* Pause Modal */}
          {paused && !settingsOpen && !isGameEnded && (
            <div className="absolute inset-0 z-40 flex items-center justify-center overflow-hidden bg-slate-950/75 p-3 backdrop-blur-sm sm:p-5">
              <div className="max-h-full w-full max-w-[260px] overflow-y-auto overscroll-contain rounded-3xl border border-white/15 bg-slate-900 p-5 text-center shadow-2xl">
                <h2 className="text-lg font-black">Paused</h2>
                <p className="mt-1 text-xs text-slate-400">
                  {(hudSnapshot.z / 1000).toFixed(2)} km •{' '}
                  {Math.round(msToKmh(hudSnapshot.speed))} km/h
                </p>
                <div className="mt-4 space-y-2">
                  <button
                    type="button"
                    onClick={() => setPaused(false)}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-cyan-500 py-2.5 text-sm font-black text-slate-950"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Resume
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    className="w-full rounded-2xl border border-white/15 bg-white/5 py-2.5 text-xs font-bold text-white"
                  >
                    HUD Layout Settings
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      loadTrailhead(mode, selectedScene, selectedDifficulty);
                      setPrelaunchDrawer('none');
                    }}
                    className="w-full rounded-2xl border border-white/15 bg-white/5 py-2.5 text-xs font-bold text-white"
                  >
                    Back to Slingshot
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Run Summary Modal (Finish / Crash / Stall) */}
          {isGameEnded && (
            <div className="absolute inset-0 z-40 flex items-center justify-center overflow-hidden bg-slate-950/80 p-3 backdrop-blur-sm sm:p-5">
              <div className="max-h-full w-full max-w-[290px] overflow-y-auto overscroll-contain rounded-3xl border border-white/15 bg-slate-900 p-5 text-center shadow-2xl">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-2xl">
                  {hudSnapshot.phase === 'finished' ? (
                    <Trophy className="h-6 w-6 text-amber-300" />
                  ) : hudSnapshot.crashReason === 'stall' ? (
                    '⛽'
                  ) : (
                    '💥'
                  )}
                </div>
                <h2 className="mt-2.5 text-lg font-black">
                  {hudSnapshot.phase === 'finished'
                    ? '5 KM CLEARED!'
                    : hudSnapshot.crashReason === 'stall'
                      ? 'STALLED AT 0 KM/H'
                      : hudSnapshot.crashReason === 'wall'
                        ? 'HIT BARRIER WALL!'
                        : hudSnapshot.crashReason === 'rolling-stone'
                          ? 'CRUSHED BY BOULDER!'
                          : 'WIPEOUT!'}
                </h2>

                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-white/5 p-2">
                    <p className="text-[10px] text-slate-400">Distance</p>
                    <p className="font-mono font-black">{(hudSnapshot.z / 1000).toFixed(2)} km</p>
                  </div>
                  <div className="rounded-xl bg-white/5 p-2">
                    <p className="text-[10px] text-slate-400">Score</p>
                    <p className="font-mono font-black text-cyan-300">{hudSnapshot.score}</p>
                  </div>
                </div>

                {hudSnapshot.mode === 'level' ? (
                  <div className="mt-2 rounded-xl border border-amber-400/35 bg-amber-500/10 px-2.5 py-2 text-center">
                    <div className="flex items-center justify-center gap-2 text-lg leading-none">
                      {([1, 2, 3] as SpeedRingTier[]).map((tier) => {
                        const tokenId = makeSpecialTokenId(selectedScene, tier);
                        const unlocked =
                          (progress.collectedSpecialTokenIds ?? []).includes(tokenId) ||
                          hudSnapshot.completedSpecialTokenIds.includes(tokenId);
                        return (
                          <span
                            key={tier}
                            title={`Ring ${tier} Special Star`}
                            className={
                              unlocked
                                ? 'text-amber-300 drop-shadow-[0_0_8px_rgba(251,191,36,0.9)]'
                                : 'text-slate-600'
                            }
                          >
                            ★
                          </span>
                        );
                      })}
                    </div>
                    <p className="mt-1 text-[10px] font-bold text-amber-200">
                      {SCENE_BY_ID[selectedScene].name} Stars
                      {hudSnapshot.runSpecialStars > 0
                        ? ` • +${hudSnapshot.runSpecialStars} ★ this run`
                        : ''}
                    </p>
                  </div>
                ) : (
                  <div className="mt-2 rounded-xl border border-amber-400/35 bg-amber-500/10 px-2.5 py-2 text-[10px]">
                    <p className="font-black text-amber-300">
                      ★ {hudSnapshot.runSpecialStars} Special Stars
                    </p>
                    {hudSnapshot.runHighestSpeedRingTier > 0 && (
                      <p className="mt-0.5 font-mono font-bold text-yellow-200">
                        Best Ring: {hudSnapshot.runHighestSpeedRingTier * 100}+ KM/H
                      </p>
                    )}
                    <div className="mt-1 grid grid-cols-3 gap-1 font-mono font-bold text-amber-100">
                      <div className="rounded-lg bg-slate-950/50 py-1">
                        1st: {hudSnapshot.runSpecialTierCounts[1]}
                      </div>
                      <div className="rounded-lg bg-slate-950/50 py-1">
                        2nd: {hudSnapshot.runSpecialTierCounts[2]}
                      </div>
                      <div className="rounded-lg bg-slate-950/50 py-1">
                        3rd: {hudSnapshot.runSpecialTierCounts[3]}
                      </div>
                    </div>
                  </div>
                )}

                {hudSnapshot.phase === 'finished' && (
                  <p className="mt-2 rounded-xl bg-emerald-500/20 px-2 py-1 text-[11px] font-bold text-emerald-200">
                    Ski-Jump: {Math.round(hudSnapshot.skiJumpDistanceM)}m • ×
                    {hudSnapshot.skiJumpMultiplier.toFixed(1)} Bonus
                  </p>
                )}

                {newlyUnlockedLabels.length > 0 && (
                  <div className="mt-2 rounded-xl border border-amber-400/40 bg-amber-500/15 px-2.5 py-1.5 text-[10px] text-amber-200">
                    <p className="font-black uppercase">Unlocked!</p>
                    {newlyUnlockedLabels.map((lbl) => (
                      <p key={lbl}>{lbl}</p>
                    ))}
                  </div>
                )}

                <div className="mt-4 space-y-2">
                  {nextLevelCourse ? (
                    <button
                      type="button"
                      onClick={() => {
                        loadTrailhead(
                          'level',
                          nextLevelCourse.sceneId,
                          nextLevelCourse.difficultyId,
                        );
                        setPrelaunchDrawer('none');
                      }}
                      className="flex w-full flex-col items-center justify-center rounded-2xl bg-gradient-to-r from-amber-300 via-yellow-300 to-emerald-400 py-2.5 text-slate-950 shadow-lg transition active:scale-95"
                    >
                      <span className="flex items-center gap-1.5 text-sm font-black">
                        Next Level
                        <ArrowRight className="h-4 w-4" />
                      </span>
                      <span className="text-[10px] font-bold opacity-85">
                        {SCENE_BY_ID[nextLevelCourse.sceneId].name} •{' '}
                        {nextLevelCourse.difficultyId.toUpperCase()}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        loadTrailhead(mode, selectedScene, selectedDifficulty);
                        setPrelaunchDrawer('none');
                      }}
                      className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 to-emerald-400 py-2.5 text-sm font-black text-slate-950"
                    >
                      <RotateCcw className="h-4 w-4" />
                      Play Again
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      loadTrailhead(mode, selectedScene, selectedDifficulty);
                      setPrelaunchDrawer('world');
                    }}
                    className="w-full rounded-2xl border border-white/15 bg-white/5 py-2 text-xs font-bold text-white"
                  >
                    Choose World
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* In-Game Gameplay Settings Modal */}
          {settingsOpen && (
            <InGameSettingsModal
              hudLayout={prefs.hudLayout}
              soundEnabled={soundEnabled}
              onToggleSound={handleToggleSound}
              onSelectHudLayout={(hudLayout: HudLayoutMode) => updatePrefs({ hudLayout })}
              onClose={() => setSettingsOpen(false)}
            />
          )}
        </div>

        {/* Default Bottom 3-Card Power-Up Bar (ONLY shown during active run, never in prelaunch lobby) */}
        {!isPrelaunch && prefs.hudLayout === 'bottom-bar' && (
          <PowerUpDock
            slots={hudSnapshot.slots}
            layout="bottom-bar"
            stalling={hudSnapshot.phase === 'stalling'}
            onActivateSlot={handleActivateSlot}
            slotFullFlash={slotFullFlash}
          />
        )}
      </div>
    </div>
  );
}
