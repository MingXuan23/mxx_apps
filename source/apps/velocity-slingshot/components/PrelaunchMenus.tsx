import { Lock, Palette, Settings, Volume2, VolumeX, X } from 'lucide-react';
import { getUnlockedEndlessSceneIds, isCourseUnlocked } from '../engine/powerUpsAndProgression';
import {
  DIFFICULTIES,
  SCENES,
  SCENE_BY_ID,
  STICKMAN_COLORS,
  STICKMAN_COLOR_BY_ID,
  VEHICLES,
} from '../registries';
import {
  makeCourseKey,
  makeSpecialTokenId,
  type DifficultyId,
  type GameMode,
  type SceneId,
  type SlingshotPreferencesData,
  type SlingshotProgressData,
  type SpeedRingTier,
  type StickmanColorId,
  type VehicleId,
} from '../types';

export type PrelaunchDrawer = 'none' | 'rider' | 'world';

interface PrelaunchMenusProps {
  drawer: PrelaunchDrawer;
  onChangeDrawer: (drawer: PrelaunchDrawer) => void;
  onOpenSettings: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  mode: GameMode;
  selectedScene: SceneId;
  selectedDifficulty: DifficultyId;
  prefs: SlingshotPreferencesData;
  progress: SlingshotProgressData;
  onChangeColor: (colorId: StickmanColorId) => void;
  onChangeVehicle: (vehicleId: VehicleId) => void;
  onSelectCourse: (mode: GameMode, sceneId: SceneId, difficultyId: DifficultyId) => void;
}

/**
 * Floating visual pre-start lobby controls over the live 3D slingshot trailhead.
 * Disappears automatically the instant the player pulls back & launches.
 */
export function PrelaunchMenus({
  drawer,
  onChangeDrawer,
  onOpenSettings,
  soundEnabled,
  onToggleSound,
  mode,
  selectedScene,
  selectedDifficulty,
  prefs,
  progress,
  onChangeColor,
  onChangeVehicle,
  onSelectCourse,
}: PrelaunchMenusProps) {
  const activeScene = SCENE_BY_ID[selectedScene];
  const activeVehicle = VEHICLES.find((v) => v.id === prefs.vehicleId) ?? VEHICLES[0];
  const activeColor = STICKMAN_COLOR_BY_ID[prefs.stickmanColor];

  return (
    <>
      {/* Top Floating Biome & Mode Pill (shifted right to clear the fixed top-left Exit button) */}
      <div className="pointer-events-none absolute top-2.5 right-2.5 left-12 z-20 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onChangeDrawer(drawer === 'world' ? 'none' : 'world')}
          className="pointer-events-auto flex min-w-0 items-center gap-2 rounded-full border border-white/25 bg-slate-950/65 px-3 py-1.5 text-left text-white shadow-lg backdrop-blur-md transition hover:bg-slate-900/80 active:scale-95"
        >
          <span className="text-base leading-none">{activeScene.icon}</span>
          <div className="min-w-0 leading-tight">
            <p className="truncate text-[11px] font-black tracking-tight">{activeScene.name}</p>
            <p className="truncate text-[9px] font-semibold text-cyan-300">
              {mode === 'level'
                ? `${selectedDifficulty.toUpperCase()} • 5 KM`
                : `ENDLESS • ${selectedDifficulty.toUpperCase()}`}
            </p>
          </div>
        </button>

        <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Mute sound' : 'Unmute sound'}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-slate-950/65 text-white shadow-lg backdrop-blur-md transition hover:bg-slate-900/80 active:scale-95"
          >
            {soundEnabled ? (
              <Volume2 className="h-4 w-4 text-cyan-300" />
            ) : (
              <VolumeX className="h-4 w-4 text-slate-400" />
            )}
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open gameplay settings"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-slate-950/65 text-white shadow-lg backdrop-blur-md transition hover:bg-slate-900/80 active:scale-95"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Bottom Floating Direct-Play Prompt + Visual Menu Dock (hidden when drawer is open) */}
      {drawer === 'none' && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col items-center gap-2.5 px-3 pb-5">
          {/* Tactile direct-play drag cue */}
          <div className="animate-bounce rounded-full border border-amber-300/60 bg-slate-950/75 px-4 py-1.5 text-center shadow-lg backdrop-blur-md">
            <p className="text-[11px] font-black tracking-wider text-amber-300">
              ⬇ PULL SLINGSHOT TO LAUNCH
            </p>
          </div>

          {/* 3-button glass visual pre-start dock */}
          <div className="pointer-events-auto flex w-full items-center gap-2">
            <button
              type="button"
              onClick={() => onChangeDrawer('rider')}
              aria-label="Open rider and vehicle menu"
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl border border-white/20 bg-slate-950/75 px-3 py-2.5 text-white shadow-xl backdrop-blur-md transition hover:bg-slate-900/90 active:scale-95"
            >
              <span
                className="h-4 w-4 shrink-0 rounded-full border border-white/80 shadow-inner"
                style={{ backgroundColor: activeColor.hex }}
              />
              <span className="text-lg leading-none">{activeVehicle.icon}</span>
              <span className="text-xs font-extrabold">Rider</span>
            </button>

            <button
              type="button"
              onClick={() => onChangeDrawer('world')}
              aria-label="Open worlds and mode menu"
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl border border-cyan-400/40 bg-slate-950/75 px-3 py-2.5 text-white shadow-xl backdrop-blur-md transition hover:bg-slate-900/90 active:scale-95"
            >
              <span className="text-lg leading-none">{activeScene.icon}</span>
              <span className="text-xs font-extrabold">Worlds</span>
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Open HUD controls settings"
              className="flex h-[46px] w-[52px] shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-slate-950/75 text-white shadow-xl backdrop-blur-md transition hover:bg-slate-900/90 active:scale-95"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Visual Rider & Ride Bottom Sheet (keeps top half clear so 3D camera zooms on stickman!) */}
      {drawer === 'rider' && (
        <div
          role="dialog"
          aria-label="Rider and vehicle customization"
          className="absolute inset-x-0 bottom-0 z-30 flex max-h-[62%] flex-col rounded-t-3xl border-t border-white/20 bg-slate-950/88 p-4 text-white shadow-2xl backdrop-blur-xl sm:max-h-[52%]"
        >
          <div className="flex shrink-0 items-center justify-between">
            <div className="flex items-center gap-2">
              <Palette className="h-4 w-4 text-cyan-300" />
              <h2 className="text-sm font-black tracking-wide">Rider & Ride</h2>
            </div>
            <button
              type="button"
              onClick={() => onChangeDrawer('none')}
              aria-label="Close rider menu"
              className="rounded-xl bg-white/10 p-1.5 text-white transition hover:bg-white/20"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1">
            {/* 5 Stickman Colors */}
            <p className="text-[10px] font-bold tracking-wider text-slate-300 uppercase">
              Stickman Color — <span className="text-white">{activeColor.label}</span>
            </p>
            <div className="mt-2 flex items-center justify-between gap-2">
              {STICKMAN_COLORS.map((c) => {
                const active = prefs.stickmanColor === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    aria-label={`Color ${c.label}`}
                    onClick={() => onChangeColor(c.id)}
                    className={`h-10 w-10 rounded-full border-2 transition ${
                      active ? 'scale-110 border-white ring-2 ring-cyan-400' : 'border-white/30'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                );
              })}
            </div>

            {/* 6 Cosmetic Vehicles */}
            <p className="mt-4 text-[10px] font-bold tracking-wider text-slate-300 uppercase">
              Cosmetic Ride (Equal Physics)
            </p>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {VEHICLES.map((v) => {
                const active = prefs.vehicleId === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => onChangeVehicle(v.id)}
                    className={`flex flex-col items-center rounded-2xl border px-2 py-2.5 text-center transition ${
                      active
                        ? 'border-cyan-400 bg-cyan-500/25 text-white ring-1 ring-cyan-300/60'
                        : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    <span className="text-2xl leading-none">{v.icon}</span>
                    <span className="mt-1 text-[10px] font-bold leading-tight">{v.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Visual Biome Worlds & Mode Selector Drawer */}
      {drawer === 'world' && (
        <div
          role="dialog"
          aria-label="Worlds and mode selector"
          className="absolute inset-x-0 bottom-0 z-30 flex max-h-[78%] flex-col rounded-t-3xl border-t border-white/20 bg-slate-950/92 p-4 text-white shadow-2xl backdrop-blur-xl"
        >
          <div className="flex shrink-0 items-center justify-between">
            <div>
              <h2 className="text-sm font-black tracking-wide">Choose Trail & Mode</h2>
              <p className="text-[10px] text-cyan-300">
                Winding off-road hills • Pick a world then pull to launch!
              </p>
            </div>
            <button
              type="button"
              onClick={() => onChangeDrawer('none')}
              aria-label="Close worlds menu"
              className="rounded-xl bg-white/10 p-1.5 text-white transition hover:bg-white/20"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Level vs Endless Mode Tabs */}
          <div className="mt-3 grid shrink-0 grid-cols-2 gap-1.5 rounded-2xl bg-slate-900 p-1">
            {(['level', 'endless'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onSelectCourse(m, selectedScene, selectedDifficulty)}
                className={`rounded-xl py-2 text-[11px] font-black tracking-wide uppercase transition ${
                  mode === m
                    ? 'bg-cyan-400 text-slate-950 shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {m === 'level' ? 'Level Mode (5 km)' : 'Endless Mode (∞)'}
              </button>
            ))}
          </div>

          <div className="mt-3 min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain pr-1 pb-2">
            {mode === 'level' ? (
              SCENES.map((scene) => {
                const sceneEasyOpen = isCourseUnlocked(progress, scene.id, 'easy');
                const isCurrentScene = selectedScene === scene.id;
                const sceneStars = ([1, 2, 3] as SpeedRingTier[]).filter((tier) =>
                  (progress.collectedSpecialTokenIds ?? []).includes(
                    makeSpecialTokenId(scene.id, tier),
                  ),
                ).length;

                return (
                  <div
                    key={scene.id}
                    className={`overflow-hidden rounded-2xl border bg-gradient-to-br p-3 transition ${scene.cardGradient} ${
                      isCurrentScene
                        ? 'border-white ring-2 ring-cyan-300/70'
                        : 'border-white/15 opacity-95'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-950/45 text-2xl shadow-inner backdrop-blur-sm">
                          {scene.icon}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-black text-white drop-shadow">
                            {scene.order + 1}. {scene.name}
                          </p>
                          <p className="truncate text-[10px] font-medium text-white/85">
                            {scene.minSlopeDeg}° to +{scene.maxSlopeDeg}° • {scene.tagline}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="rounded-full bg-slate-950/55 px-2 py-0.5 text-[10px] font-black text-amber-300 ring-1 ring-amber-300/40 backdrop-blur-sm">
                          ★ {sceneStars}/3
                        </span>
                        {!sceneEasyOpen && (
                          <Lock className="h-4 w-4 shrink-0 text-white/75 drop-shadow" />
                        )}
                      </div>
                    </div>

                    <div className="mt-2.5 grid grid-cols-3 gap-1.5">
                      {DIFFICULTIES.map((diff) => {
                        const unlocked = isCourseUnlocked(progress, scene.id, diff.id);
                        const key = makeCourseKey(scene.id, diff.id);
                        const cleared = Boolean(progress.completedCourses[key]);
                        const stuntDone = progress.collectedStuntIds.filter((id) =>
                          id.startsWith(`${scene.id}:${diff.id}:stunt`),
                        ).length;
                        const active =
                          selectedScene === scene.id && selectedDifficulty === diff.id;

                        return (
                          <button
                            key={diff.id}
                            type="button"
                            disabled={!unlocked}
                            onClick={() => {
                              onSelectCourse('level', scene.id, diff.id);
                              onChangeDrawer('none');
                            }}
                            className={`flex flex-col items-center rounded-xl border py-1.5 text-[10px] font-bold backdrop-blur-sm transition ${
                              !unlocked
                                ? 'cursor-not-allowed border-white/10 bg-slate-950/55 text-white/40'
                                : active
                                  ? 'border-white bg-white text-slate-950 shadow'
                                  : 'border-white/30 bg-slate-950/55 text-white hover:bg-slate-950/75'
                            }`}
                          >
                            <span className="flex items-center gap-1">
                              {unlocked ? (cleared ? '✓' : '') : '🔒'} {diff.label}
                            </span>
                            {unlocked && (
                              <span
                                className={`mt-0.5 text-[9px] font-extrabold ${
                                  active ? 'text-amber-600' : 'text-amber-300'
                                }`}
                              >
                                ◆ {stuntDone}/4
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="space-y-3 rounded-2xl border border-white/15 bg-gradient-to-br from-sky-600/40 via-emerald-700/40 to-slate-900 p-4">
                <p className="text-xs text-white/90">
                  Always launches in <b>Sunny Pine Trail</b>, then flows through your unlocked
                  off-road biomes by weighted probability every 1.5 km.
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {DIFFICULTIES.map((diff) => {
                    const active = selectedDifficulty === diff.id;
                    const bestM = progress.endlessBestDistance[diff.id] ?? 0;
                    return (
                      <button
                        key={diff.id}
                        type="button"
                        onClick={() => {
                          onSelectCourse('endless', SCENES[0].id, diff.id);
                          onChangeDrawer('none');
                        }}
                        className={`rounded-xl border py-2.5 text-center transition ${
                          active
                            ? 'border-white bg-white text-slate-950 shadow'
                            : 'border-white/25 bg-slate-950/55 text-white hover:bg-slate-950/75'
                        }`}
                      >
                        <span className="block text-xs font-black">{diff.label}</span>
                        <span
                          className={`mt-0.5 block font-mono text-[9px] font-bold ${
                            active ? 'text-cyan-700' : 'text-cyan-300'
                          }`}
                        >
                          Best {(bestM / 1000).toFixed(2)}k
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="text-[10px] font-semibold text-cyan-200">
                  Unlocked biome pool: {getUnlockedEndlessSceneIds(progress).length} /{' '}
                  {SCENES.length} worlds
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
