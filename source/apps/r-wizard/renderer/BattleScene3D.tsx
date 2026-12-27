import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { soundEngine } from '../audio/soundEngine';
import { formatCompactNumber } from '../engine/format';
import { getEnemyDef } from '../registries/enemies';
import { getItemDef } from '../registries/items';
import type {
  ActiveEnemyState,
  BattleAnimationEvent,
  BiomeId,
  ComboBannerTone,
  DamageType,
  RunPhase,
} from '../types';
import {
  BIOME_PALETTES,
  ELEMENT_COLORS,
  WIZARD_WORLD_POS,
  buildBiomeArena,
  buildEnemyRig,
  buildWizardRig,
  createParticlePool,
  disposeObject3D,
  getEnemyPositions,
  type ArenaBuild,
  type EnemyRig,
  type ParticlePool,
  type WizardRig,
} from './meshes';

export interface EnemyScreenAnchor {
  uid: string;
  enemyId: string;
  xPct: number;
  yPct: number;
  feetYPct: number;
}

export interface BattleScene3DProps {
  biome: BiomeId;
  stage: number;
  phase: RunPhase;
  wizardShield: number;
  wizardHp: number;
  wizardMaxHp: number;
  enemies: ActiveEnemyState[];
  selectedTargetUid: string | null;
  onSelectTarget: (uid: string) => void;
  animationEvents: BattleAnimationEvent[];
  onAnimationComplete?: () => void;
  /** Optional callback fired during relicPulseId animation events. */
  onRelicPulse?: (relicId: string) => void;
  speedMultiplier: 1 | 2;
  onAnchorsChange?: (anchors: EnemyScreenAnchor[]) => void;
  children?: React.ReactNode;
}

interface ActiveProjectile {
  group: THREE.Group;
  from: THREE.Vector3;
  to: THREE.Vector3;
  progress: number;
  duration: number;
  arcHeight: number;
  element: DamageType | 'enemy';
  isEnemyShot: boolean;
}

interface LightningBeam {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface FloatingTextItem {
  id: number;
  target: string;
  lane: number;
  xPct: number;
  yPct: number;
  text: string;
  tone: 'dmg' | 'crit' | 'chaos' | 'heal' | 'shield' | 'blocked' | 'status' | 'reaction' | 'stones';
  createdAt: number;
}

interface BannerState {
  text: string;
  tone: 'info' | 'combo' | 'ultra' | 'warning' | 'victory' | 'chaos' | ComboBannerTone;
  expiresAt: number;
}

const CAM_BASE_POS = new THREE.Vector3(10, 11, 10);
const CAM_TARGET = new THREE.Vector3(0, 1.2, 0);
const FRUSTUM_HALF_HEIGHT = 5.55;
const IDLE_FRAME_MS = 66; // ~15 fps idle battery-safe throttle
const LANE_SPACING_PX = 26;

/** Computes deterministic fallback anchors matching the orthographic isometric camera. */
function computeDeterministicAnchors(
  enemies: ActiveEnemyState[],
  aspect: number,
): EnemyScreenAnchor[] {
  const living = enemies.filter((e) => e.hp > 0);
  if (living.length === 0) return [];
  const positions = getEnemyPositions(living.length);
  const safeAspect = Math.max(0.45, Math.min(2.2, aspect || 0.8));
  const halfW = FRUSTUM_HALF_HEIGHT * safeAspect;
  const halfH = FRUSTUM_HALF_HEIGHT;

  const cam = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.1, 100);
  cam.position.copy(CAM_BASE_POS);
  cam.lookAt(CAM_TARGET);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();

  const temp = new THREE.Vector3();
  return living.map((enemy, idx) => {
    const def = getEnemyDef(enemy.enemyId);
    const scale = def?.rank === 'boss' ? 1.24 : def?.rank === 'elite' ? 1.08 : 0.96;
    const badgeH = (def?.rank === 'boss' ? 3.25 : def?.rank === 'elite' ? 2.6 : 1.95) * scale;
    const pos = positions[idx] ?? positions[0];

    temp.set(pos.x, badgeH, pos.z).project(cam);
    const xPct = (temp.x * 0.5 + 0.5) * 100;
    const yPct = (-temp.y * 0.5 + 0.5) * 100;

    temp.set(pos.x, 0, pos.z).project(cam);
    const feetYPct = (-temp.y * 0.5 + 0.5) * 100;

    return {
      uid: enemy.uid,
      enemyId: enemy.enemyId,
      xPct,
      yPct,
      feetYPct,
    };
  });
}

function getWizardAnchorPct(aspect: number): { xPct: number; yPct: number } {
  const safeAspect = Math.max(0.45, Math.min(2.2, aspect || 0.8));
  const halfW = FRUSTUM_HALF_HEIGHT * safeAspect;
  const halfH = FRUSTUM_HALF_HEIGHT;
  const cam = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.1, 100);
  cam.position.copy(CAM_BASE_POS);
  cam.lookAt(CAM_TARGET);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  const temp = new THREE.Vector3(WIZARD_WORLD_POS.x, 1.5, WIZARD_WORLD_POS.z).project(cam);
  return {
    xPct: (temp.x * 0.5 + 0.5) * 100,
    yPct: (-temp.y * 0.5 + 0.5) * 100,
  };
}

function createProjectileGroup(element: DamageType | 'enemy'): THREE.Group {
  const grp = new THREE.Group();
  const color = element === 'enemy' ? 0xf43f5e : ELEMENT_COLORS[element] ?? 0xa855f7;
  const coreColor =
    element === 'electric'
      ? 0xfef08a
      : element === 'ice'
        ? 0xe0f2fe
        : element === 'fire'
          ? 0xfef08a
          : element === 'enemy'
            ? 0xfecdd3
            : 0xffffff;

  let coreGeo: THREE.BufferGeometry;
  if (element === 'earth') {
    coreGeo = new THREE.DodecahedronGeometry(0.32, 0);
  } else if (element === 'ice') {
    coreGeo = new THREE.OctahedronGeometry(0.26, 0);
  } else if (element === 'electric') {
    coreGeo = new THREE.ConeGeometry(0.18, 0.62, 5);
  } else {
    coreGeo = new THREE.IcosahedronGeometry(element === 'enemy' ? 0.25 : 0.26, 1);
  }

  const core = new THREE.Mesh(
    coreGeo,
    new THREE.MeshBasicMaterial({ color: coreColor }),
  );
  if (element === 'electric') {
    core.rotation.z = Math.PI / 2;
  }
  grp.add(core);

  const aura = new THREE.Mesh(
    new THREE.SphereGeometry(element === 'earth' ? 0.42 : 0.36, 12, 10),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    }),
  );
  grp.add(aura);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.42, 0.04, 6, 18),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
    }),
  );
  ring.rotation.x = Math.PI / 3;
  grp.add(ring);

  return grp;
}

function disposeProjectileGroup(grp: THREE.Group): void {
  disposeObject3D(grp);
}

/**
 * Demand-throttled Three.js Orthographic Isometric 2.5D battle canvas
 * featuring v2.0 3-beat choreography (slot_slam -> wizard_cast -> enemy_counter),
 * emissive hit-flashes, knockback/lunge motion, non-overlapping lane floating texts,
 * pooled 120 instanced particles, and graceful WebGL context-loss SVG fallback.
 */
export function BattleScene3D({
  biome,
  stage,
  phase,
  wizardShield,
  enemies,
  selectedTargetUid,
  onSelectTarget,
  animationEvents,
  onAnimationComplete,
  onRelicPulse,
  speedMultiplier,
  onAnchorsChange,
  children,
}: BattleScene3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [webglFallback, setWebglFallback] = useState(false);
  const [floatingTexts, setFloatingTexts] = useState<FloatingTextItem[]>([]);
  const [banner, setBanner] = useState<BannerState | null>(null);
  const [containerAspect, setContainerAspect] = useState(0.8);
  const [fallbackFlash, setFallbackFlash] = useState<string | null>(null);
  const [fallbackWizardState, setFallbackWizardState] = useState<'idle' | 'cast' | 'shield' | 'hurt'>('idle');
  const [fallbackEnemyState, setFallbackEnemyState] = useState<Record<string, 'hit' | 'lunge'>>({});

  // Refs synced cleanly for animation loop without re-initializing Three.js
  const enemiesRef = useRef<ActiveEnemyState[]>(enemies);
  const selectedUidRef = useRef<string | null>(selectedTargetUid);
  const wizardShieldRef = useRef<number>(wizardShield);
  const phaseRef = useRef<RunPhase>(phase);
  const speedRef = useRef<1 | 2>(speedMultiplier);
  const onSelectRef = useRef(onSelectTarget);
  const onCompleteRef = useRef(onAnimationComplete);
  const onRelicPulseRef = useRef(onRelicPulse);
  const onAnchorsRef = useRef(onAnchorsChange);

  enemiesRef.current = enemies;
  selectedUidRef.current = selectedTargetUid;
  wizardShieldRef.current = wizardShield;
  phaseRef.current = phase;
  speedRef.current = speedMultiplier;
  onSelectRef.current = onSelectTarget;
  onCompleteRef.current = onAnimationComplete;
  onRelicPulseRef.current = onRelicPulse;
  onAnchorsRef.current = onAnchorsChange;

  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.OrthographicCamera | null>(null);
  const arenaRef = useRef<ArenaBuild | null>(null);
  const crystalBaseYRef = useRef<number[]>([]);
  const wizardRigRef = useRef<WizardRig | null>(null);
  const enemyRigsRef = useRef<Map<string, EnemyRig>>(new Map());
  const enemyPosRef = useRef<Map<string, THREE.Vector3>>(new Map());
  const enemyRecoilRef = useRef<Map<string, number>>(new Map());
  const enemyLungeRef = useRef<Map<string, number>>(new Map());
  const enemyFlashRef = useRef<Map<string, number>>(new Map());
  const particlesRef = useRef<ParticlePool | null>(null);
  const burstLightARef = useRef<THREE.PointLight | null>(null);
  const burstLightBRef = useRef<THREE.PointLight | null>(null);
  const projectilesRef = useRef<ActiveProjectile[]>([]);
  const beamsRef = useRef<LightningBeam[]>([]);
  const hitStopRef = useRef(0);
  const shakeRef = useRef(0);
  const wizardLungeRef = useRef(0);
  const wizardOrbColorRef = useRef<number>(0xa855f7);
  const wizardOrbBoostRef = useRef(0);
  const wizardShieldFlashRef = useRef(0);
  const wizardHurtFlashRef = useRef(0);
  const activeBurstTimerRef = useRef(0);
  const lastAnchorsKeyRef = useRef('');
  const lastProcessedEventsRef = useRef<BattleAnimationEvent[] | null>(null);
  const floatIdRef = useRef(1);
  const activeFloatingRef = useRef<FloatingTextItem[]>([]);
  const timersRef = useRef<number[]>([]);

  const pushFloatingText = useCallback(
    (
      target: string,
      text: string,
      tone: FloatingTextItem['tone'],
      explicitLane?: number,
      aspectFallback = containerAspect,
    ) => {
      let xPct = 50;
      let yPct = 42;
      if (target === 'wizard') {
        const w = getWizardAnchorPct(aspectFallback);
        xPct = w.xPct + 4;
        yPct = Math.max(24, w.yPct - 10);
      } else {
        const pos = enemyPosRef.current.get(target);
        const rig = enemyRigsRef.current.get(target);
        const cam = cameraRef.current;
        if (pos && cam && rig) {
          const v = new THREE.Vector3(pos.x, rig.badgeHeight * 0.65, pos.z).project(cam);
          xPct = (v.x * 0.5 + 0.5) * 100;
          yPct = (-v.y * 0.5 + 0.5) * 100;
        } else {
          const anchors = computeDeterministicAnchors(enemiesRef.current, aspectFallback);
          const found = anchors.find((a) => a.uid === target);
          if (found) {
            xPct = found.xPct;
            yPct = found.yPct + 12;
          }
        }
      }

      // Deterministic non-overlapping vertical lane assignment per target
      const usedLanes = new Set(
        activeFloatingRef.current
          .filter((f) => f.target === target)
          .map((f) => f.lane),
      );
      let lane: number;
      if (typeof explicitLane === 'number' && !usedLanes.has(explicitLane % 6)) {
        lane = explicitLane % 6;
      } else {
        lane = 0;
        while (usedLanes.has(lane) && lane < 6) {
          lane += 1;
        }
      }

      const id = floatIdRef.current++;
      const item: FloatingTextItem = {
        id,
        target,
        lane,
        xPct: Math.max(15, Math.min(85, xPct)),
        yPct: Math.max(24, Math.min(78, yPct)),
        text,
        tone,
        createdAt: Date.now(),
      };
      activeFloatingRef.current = [...activeFloatingRef.current.slice(-14), item];
      setFloatingTexts(activeFloatingRef.current);

      const ttl = 1050 / speedRef.current;
      const t = window.setTimeout(() => {
        activeFloatingRef.current = activeFloatingRef.current.filter((f) => f.id !== id);
        setFloatingTexts(activeFloatingRef.current);
      }, ttl);
      timersRef.current.push(t);
    },
    [containerAspect],
  );

  const showBanner = useCallback(
    (text: string, tone: BannerState['tone'], durationMs = 1350) => {
      const scaled = durationMs / speedRef.current;
      const expiresAt = Date.now() + scaled;
      setBanner({ text, tone, expiresAt });
      const bt = window.setTimeout(() => {
        setBanner((curr) => (curr && curr.expiresAt <= Date.now() ? null : curr));
      }, scaled + 60);
      timersRef.current.push(bt);
    },
    [],
  );

  // Sync enemy 3D meshes whenever enemy roster changes
  const syncEnemiesToScene = useCallback(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const living = enemiesRef.current.filter((e) => e.hp > 0);
    const livingUids = new Set(living.map((e) => e.uid));
    const rigs = enemyRigsRef.current;
    const posMap = enemyPosRef.current;

    for (const [uid, rig] of rigs.entries()) {
      if (!livingUids.has(uid)) {
        scene.remove(rig.group);
        disposeObject3D(rig.group);
        rigs.delete(uid);
        posMap.delete(uid);
        enemyRecoilRef.current.delete(uid);
        enemyLungeRef.current.delete(uid);
        enemyFlashRef.current.delete(uid);
      }
    }

    const targets = getEnemyPositions(living.length);
    living.forEach((enemy, idx) => {
      let rig = rigs.get(enemy.uid);
      if (!rig) {
        const def = getEnemyDef(enemy.enemyId);
        if (!def) return;
        rig = buildEnemyRig(def, enemy.uid);
        const targetPos = targets[idx] ?? targets[0];
        rig.group.position.copy(targetPos);
        scene.add(rig.group);
        rigs.set(enemy.uid, rig);
        posMap.set(enemy.uid, targetPos.clone());
      } else {
        const targetPos = targets[idx] ?? targets[0];
        posMap.set(enemy.uid, targetPos.clone());
      }

      rig.shieldShell.visible = enemy.shield > 0;
      rig.freezeBlock.visible = enemy.frozenTurns > 0;
      rig.enrageRing.visible = enemy.enraged;
      rig.markedReticle.visible = enemy.markedTurns > 0;
      rig.burnHalo.visible = enemy.burnTurns > 0;
      rig.targetRing.visible = enemy.uid === selectedUidRef.current;
    });
  }, []);

  const emitAnchors = useCallback(() => {
    const cb = onAnchorsRef.current;
    if (!cb) return;
    const living = enemiesRef.current.filter((e) => e.hp > 0);
    const cam = cameraRef.current;
    let anchors: EnemyScreenAnchor[];

    if (!webglFallback && cam && enemyRigsRef.current.size > 0) {
      const temp = new THREE.Vector3();
      anchors = living
        .map((enemy) => {
          const rig = enemyRigsRef.current.get(enemy.uid);
          if (!rig) return null;
          const p = rig.group.position;
          temp.set(p.x, rig.badgeHeight, p.z).project(cam);
          const xPct = (temp.x * 0.5 + 0.5) * 100;
          const yPct = (-temp.y * 0.5 + 0.5) * 100;
          temp.set(p.x, 0, p.z).project(cam);
          const feetYPct = (-temp.y * 0.5 + 0.5) * 100;
          return {
            uid: enemy.uid,
            enemyId: enemy.enemyId,
            xPct: Math.round(xPct * 10) / 10,
            yPct: Math.round(yPct * 10) / 10,
            feetYPct: Math.round(feetYPct * 10) / 10,
          };
        })
        .filter((a): a is EnemyScreenAnchor => a !== null);
    } else {
      anchors = computeDeterministicAnchors(living, containerAspect);
    }

    const key = anchors.map((a) => `${a.uid}:${Math.round(a.xPct)}:${Math.round(a.yPct)}`).join('|');
    if (key !== lastAnchorsKeyRef.current) {
      lastAnchorsKeyRef.current = key;
      cb(anchors);
    }
  }, [containerAspect, webglFallback]);

  const spawnProjectile = useCallback(
    (
      from: THREE.Vector3,
      to: THREE.Vector3,
      element: DamageType | 'enemy',
      isEnemyShot = false,
    ) => {
      const scene = sceneRef.current;
      if (!scene) return;
      const group = createProjectileGroup(element);
      group.position.copy(from);
      scene.add(group);
      projectilesRef.current.push({
        group,
        from: from.clone(),
        to: to.clone(),
        progress: 0,
        duration: element === 'electric' ? 0.19 : element === 'earth' ? 0.28 : 0.24,
        arcHeight:
          element === 'earth'
            ? 2.5
            : element === 'fire'
              ? 1.5
              : element === 'electric'
                ? 0.25
                : isEnemyShot
                  ? 0.9
                  : 0.95,
        element,
        isEnemyShot,
      });
      activeBurstTimerRef.current = Math.max(activeBurstTimerRef.current, 0.85);
    },
    [],
  );

  const spawnLightningBeam = useCallback((at: THREE.Vector3) => {
    const scene = sceneRef.current;
    if (!scene) return;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.22, 6.8, 6),
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.92,
      }),
    );
    beam.position.set(at.x, 3.4, at.z);
    scene.add(beam);
    beamsRef.current.push({ mesh: beam, life: 0.22, maxLife: 0.22 });
  }, []);

  // Process incoming v2.0 3-beat BattleAnimationEvent[] batches once per reference
  useEffect(() => {
    if (animationEvents.length === 0) {
      lastProcessedEventsRef.current = null;
      return;
    }
    if (lastProcessedEventsRef.current === animationEvents) return;
    lastProcessedEventsRef.current = animationEvents;

    const scale = speedRef.current;
    let offsetMs = 0;
    let prevBeat: BattleAnimationEvent['beat'] | undefined;

    for (const ev of animationEvents) {
      // Clear visual separation between 3-beat phases
      if (ev.beat === 'enemy_counter' && prevBeat !== 'enemy_counter') {
        offsetMs += Math.round(320 / scale);
      } else if (ev.beat === 'wizard_cast' && prevBeat === 'slot_slam') {
        offsetMs += Math.round(240 / scale);
      }
      if (ev.beat) prevBeat = ev.beat;

      const delay = offsetMs;
      const t = window.setTimeout(() => {
        const particles = particlesRef.current;
        const burstA = burstLightARef.current;
        const burstB = burstLightBRef.current;

        // Fire relic pulse callback for live Relic Strip highlight
        if (ev.relicPulseId) {
          onRelicPulseRef.current?.(ev.relicPulseId);
        }

        // Render combo banner if attached to any event
        if (ev.comboBanner) {
          showBanner(ev.comboBanner.text, ev.comboBanner.tone, 1450);
        }

        switch (ev.type) {
          // ── Beat 2: Wizard Spell Cast ────────────────────────────────
          case 'spell_cast': {
            wizardLungeRef.current = 1;
            wizardOrbColorRef.current = ELEMENT_COLORS[ev.element] ?? 0xa855f7;
            wizardOrbBoostRef.current = 1;
            activeBurstTimerRef.current = Math.max(
              activeBurstTimerRef.current,
              ev.isUltraShowstopper ? 1.35 : 0.95,
            );
            soundEngine.playEffect(ev.element);

            if (webglFallback) {
              setFallbackFlash(ev.element);
              setFallbackWizardState('cast');
              const ft = window.setTimeout(() => {
                setFallbackFlash(null);
                setFallbackWizardState('idle');
              }, (ev.isUltraShowstopper ? 420 : 240) / scale);
              timersRef.current.push(ft);
            }

            const start = new THREE.Vector3(
              WIZARD_WORLD_POS.x + 0.52,
              1.95,
              WIZARD_WORLD_POS.z - 0.3,
            );
            for (const uid of ev.targetUids) {
              const p = enemyPosRef.current.get(uid);
              if (p) {
                spawnProjectile(start, new THREE.Vector3(p.x, 1.15, p.z), ev.element, false);
                if (ev.element === 'electric' || ev.element === 'chaos' || ev.isUltraShowstopper) {
                  spawnLightningBeam(p);
                }
                if (ev.isUltraShowstopper && particles) {
                  particles.spawnBurst(
                    new THREE.Vector3(p.x, 1.35, p.z),
                    ev.element,
                    34,
                    6.2,
                  );
                } else if (ev.isRareAddon && particles) {
                  particles.spawnBurst(
                    new THREE.Vector3(p.x, 1.25, p.z),
                    ev.element,
                    18,
                    4.5,
                  );
                }
              }
            }
            if (burstA) {
              burstA.color.setHex(ELEMENT_COLORS[ev.element]);
              burstA.position.copy(start);
              burstA.intensity = ev.isUltraShowstopper ? 9.5 : ev.isRareAddon ? 5.6 : 4.2;
            }
            break;
          }

          // ── Damage (Player or Enemy) ─────────────────────────────────
          case 'damage': {
            const isCrit = Boolean(ev.isCrit);
            const isChaos = ev.damageType === 'chaos' || ev.element === 'chaos';
            if (ev.target !== 'wizard') {
              soundEngine.playEffect(isChaos ? 'chaos' : isCrit ? 'crit' : 'hit');
              const fmtDmg = formatCompactNumber(ev.amount);
              const dmgLabel = isChaos
                ? `CHAOS -${fmtDmg}`
                : isCrit
                  ? `CRIT -${fmtDmg}!`
                  : `-${fmtDmg}`;
              pushFloatingText(
                ev.target,
                dmgLabel,
                isChaos ? 'chaos' : isCrit ? 'crit' : 'dmg',
                ev.laneIndex,
              );
              if (ev.bypassedShield) {
                pushFloatingText(ev.target, 'DIRECT HP!', 'chaos', (ev.laneIndex ?? 0) + 1);
              }
              enemyRecoilRef.current.set(ev.target, 1);
              enemyFlashRef.current.set(ev.target, 1);
              if (webglFallback) {
                setFallbackEnemyState((prev) => ({ ...prev, [ev.target]: 'hit' }));
                const ft = window.setTimeout(() => {
                  setFallbackEnemyState((prev) => {
                    const next = { ...prev };
                    delete next[ev.target];
                    return next;
                  });
                }, 200 / scale);
                timersRef.current.push(ft);
              }
              const p = enemyPosRef.current.get(ev.target);
              if (p && particles) {
                particles.spawnBurst(
                  new THREE.Vector3(p.x, 1.15, p.z),
                  isChaos ? 'chaos' : isCrit ? 'crit' : ev.element ?? 'general',
                  ev.isUltraShowstopper ? 36 : isCrit ? 26 : 16,
                  ev.isUltraShowstopper ? 6.4 : isCrit ? 5.6 : 4.0,
                );
              }
              if (p && burstB) {
                burstB.color.setHex(ELEMENT_COLORS[ev.element ?? 'general'] ?? 0xffffff);
                burstB.position.set(p.x, 1.65, p.z);
                burstB.intensity = ev.isUltraShowstopper ? 8.5 : isCrit ? 6.5 : 3.8;
              }
            } else {
              const blockedAll = ev.shieldAbsorbed > 0 && ev.hpLost === 0;
              if (blockedAll) {
                soundEngine.playEffect('shield');
                wizardShieldFlashRef.current = 1;
                pushFloatingText('wizard', '🛡 BLOCKED!', 'blocked', ev.laneIndex);
                if (webglFallback) {
                  setFallbackWizardState('shield');
                  const ft = window.setTimeout(() => setFallbackWizardState('idle'), 280 / scale);
                  timersRef.current.push(ft);
                }
                if (particles) {
                  particles.spawnBurst(
                    new THREE.Vector3(WIZARD_WORLD_POS.x, 1.1, WIZARD_WORLD_POS.z),
                    'shield',
                    16,
                    3.8,
                  );
                }
              } else {
                soundEngine.playEffect('hit');
                wizardHurtFlashRef.current = 1;
                shakeRef.current = Math.max(shakeRef.current, 0.19);
                pushFloatingText(
                  'wizard',
                  `-${formatCompactNumber(ev.hpLost > 0 ? ev.hpLost : ev.amount)}`,
                  'dmg',
                  ev.laneIndex,
                );
                if (webglFallback) {
                  setFallbackWizardState('hurt');
                  const ft = window.setTimeout(() => setFallbackWizardState('idle'), 260 / scale);
                  timersRef.current.push(ft);
                }
                if (particles) {
                  particles.spawnBurst(
                    new THREE.Vector3(WIZARD_WORLD_POS.x, 1.1, WIZARD_WORLD_POS.z),
                    'fire',
                    14,
                    3.6,
                  );
                }
              }
            }
            activeBurstTimerRef.current = Math.max(activeBurstTimerRef.current, 0.8);
            break;
          }

          case 'heal': {
            pushFloatingText(ev.target, `+${ev.amount} HP`, 'heal', ev.laneIndex);
            if (particles && ev.target === 'wizard') {
              particles.spawnBurst(
                new THREE.Vector3(WIZARD_WORLD_POS.x, 1.05, WIZARD_WORLD_POS.z),
                'heal',
                16,
                3.2,
              );
            }
            activeBurstTimerRef.current = Math.max(activeBurstTimerRef.current, 0.55);
            break;
          }

          case 'shield': {
            soundEngine.playEffect('shield');
            if (ev.target === 'wizard') wizardShieldFlashRef.current = 0.85;
            pushFloatingText(ev.target, `+${ev.amount} SHD`, 'shield', ev.laneIndex);
            const targetPos =
              ev.target === 'wizard' ? WIZARD_WORLD_POS : enemyPosRef.current.get(ev.target);
            if (particles && targetPos) {
              particles.spawnBurst(
                new THREE.Vector3(targetPos.x, 1.1, targetPos.z),
                'shield',
                14,
                3.1,
              );
            }
            activeBurstTimerRef.current = Math.max(activeBurstTimerRef.current, 0.55);
            break;
          }

          case 'status': {
            const labelMap: Record<typeof ev.status, string> = {
              burn: `🔥 BURN${ev.stacks ? ` ×${ev.stacks}` : ''}`,
              super_burn: `🔥 SUPER BURN ×3!`,
              chill: '❄️ CHILL +1',
              freeze: '🧊 FROZEN',
              marked: '🎯 MARKED',
              enrage: '💢 ENRAGED!',
              cleanse: '✨ CLEANSE ×2!',
              debuff: 'WEAK',
            };
            pushFloatingText(ev.target, labelMap[ev.status], 'status', ev.laneIndex);
            break;
          }

          case 'reaction': {
            const rMap: Record<typeof ev.reaction, string> = {
              thermal_shock: '🌊 THERMAL SHOCK!',
              overload: '⚡ OVERLOAD BLAST!',
              superconduct: '🧊 SUPERCONDUCT!',
              magma_quake: '🌋 MAGMA QUAKE!',
              permafrost_wall: '🛡️ PERMAFROST WALL!',
              magnet_pulse: '🧲 MAGNET PULSE!',
            };
            const txt = rMap[ev.reaction];
            pushFloatingText(ev.targetUid, txt, 'reaction', ev.laneIndex);
            showBanner(txt, 'reaction', 1300);
            shakeRef.current = Math.max(shakeRef.current, 0.22);
            const p = enemyPosRef.current.get(ev.targetUid);
            if (p && particles) {
              particles.spawnBurst(new THREE.Vector3(p.x, 1.25, p.z), 'crit', 28, 5.8);
            }
            activeBurstTimerRef.current = Math.max(activeBurstTimerRef.current, 0.85);
            break;
          }

          case 'overload_gain': {
            if (ev.amount > 0) {
              pushFloatingText(
                'wizard',
                ev.triggered ? '⚡ OVERLOAD FULL!' : `+${ev.amount}⚡`,
                ev.triggered ? 'crit' : 'stones',
                ev.laneIndex,
              );
              if (ev.triggered) soundEngine.playEffect('overloadFull');
            }
            break;
          }

          case 'stone_gain': {
            if (ev.amount > 0) {
              pushFloatingText('wizard', `+${ev.amount}💎`, 'stones', ev.laneIndex);
            }
            break;
          }

          // ── Beat 3: Enemy Counter Lunge & Projectile ─────────────────
          case 'enemy_action': {
            const isUltra = ev.intent === 'charging_ultra' || ev.intent === 'ultra_execute';
            if (isUltra) {
              soundEngine.playEffect('bossCharge');
            } else if (ev.intent === 'attack' || ev.intent === 'small_spell') {
              soundEngine.playEffect('enemyLunge');
              enemyLungeRef.current.set(ev.enemyUid, 1);
              if (webglFallback) {
                setFallbackEnemyState((prev) => ({ ...prev, [ev.enemyUid]: 'lunge' }));
                const ft = window.setTimeout(() => {
                  setFallbackEnemyState((prev) => {
                    const next = { ...prev };
                    delete next[ev.enemyUid];
                    return next;
                  });
                }, 260 / scale);
                timersRef.current.push(ft);
              }
              const fromPos = enemyPosRef.current.get(ev.enemyUid);
              if (fromPos) {
                spawnProjectile(
                  new THREE.Vector3(fromPos.x - 0.3, 1.25, fromPos.z + 0.25),
                  new THREE.Vector3(WIZARD_WORLD_POS.x, 1.2, WIZARD_WORLD_POS.z),
                  'enemy',
                  true,
                );
              }
            }
            if (ev.blockedByDefence && ev.blockedByDefence > 0) {
              pushFloatingText('wizard', `-${ev.blockedByDefence} DEF`, 'blocked', ev.laneIndex);
            }
            if (ev.stoleStones && ev.stoleStones > 0) {
              pushFloatingText('wizard', `-${ev.stoleStones}💎`, 'status', ev.laneIndex);
            }
            activeBurstTimerRef.current = Math.max(activeBurstTimerRef.current, 0.75);
            break;
          }

          case 'enemy_defeated': {
            const p = enemyPosRef.current.get(ev.enemyUid);
            if (p && particles) {
              particles.spawnBurst(
                new THREE.Vector3(p.x, 1.1, p.z),
                ev.rank === 'boss' ? 'crit' : 'general',
                ev.rank === 'boss' ? 40 : 22,
                5.6,
              );
            }
            if (ev.rank === 'boss') {
              shakeRef.current = Math.max(shakeRef.current, 0.28);
              soundEngine.playEffect('victory');
            }
            activeBurstTimerRef.current = Math.max(activeBurstTimerRef.current, 0.9);
            break;
          }

          case 'hit_stop': {
            hitStopRef.current = Math.max(hitStopRef.current, ev.durationMs / 1000 / scale);
            break;
          }

          case 'camera_shake': {
            shakeRef.current = Math.max(shakeRef.current, Math.min(0.28, ev.intensity));
            activeBurstTimerRef.current = Math.max(activeBurstTimerRef.current, 0.55);
            break;
          }

          case 'item_event': {
            if (ev.action === 'sacrifice' || ev.action === 'destroy') {
              const victim = getItemDef(ev.itemId);
              const absorber = ev.absorbedByItemId ? getItemDef(ev.absorbedByItemId) : null;
              const dustEl = ev.dustElement ?? victim?.category ?? 'fire';
              const msg = absorber
                ? `✦ ${victim?.name ?? 'Item'} → DUST → ${absorber.name}!`
                : `✦ ${victim?.name ?? 'Item'} DESTROYED!`;
              showBanner(msg, 'ultra', 1550);
              pushFloatingText('wizard', `${victim?.name ?? 'Item'} → DUST`, 'reaction', ev.laneIndex);
              if (particles) {
                particles.spawnBurst(
                  new THREE.Vector3(WIZARD_WORLD_POS.x, 1.4, WIZARD_WORLD_POS.z),
                  dustEl,
                  32,
                  5.2,
                );
              }
              if (burstA) {
                burstA.color.setHex(ELEMENT_COLORS[dustEl] ?? 0xf97316);
                burstA.position.set(WIZARD_WORLD_POS.x, 1.6, WIZARD_WORLD_POS.z);
                burstA.intensity = 7.2;
              }
              activeBurstTimerRef.current = Math.max(activeBurstTimerRef.current, 1.0);
            }
            break;
          }

          case 'banner': {
            showBanner(ev.text, ev.tone, 1350);
            break;
          }

          default:
            break;
        }
      }, delay);

      timersRef.current.push(t);

      // Rhythmic staggered beat timing (scaled cleanly by speedMultiplier)
      if (ev.type === 'spell_cast') {
        offsetMs += Math.round(220 / scale);
      } else if (ev.type === 'enemy_action') {
        offsetMs += Math.round(240 / scale);
      } else if (ev.type === 'damage') {
        offsetMs += Math.round(90 / scale);
      } else if (ev.type === 'reaction' || ev.type === 'enemy_defeated') {
        offsetMs += Math.round(130 / scale);
      }
    }

    const doneTimer = window.setTimeout(() => {
      onCompleteRef.current?.();
    }, Math.max(260 / scale, offsetMs + 280 / scale));
    timersRef.current.push(doneTimer);
  }, [
    animationEvents,
    pushFloatingText,
    showBanner,
    spawnProjectile,
    spawnLightningBeam,
    webglFallback,
  ]);

  // Clear pending timers on unmount
  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const id of timers) window.clearTimeout(id);
      timers.length = 0;
    };
  }, []);

  // Main Three.js lifecycle & demand-throttled animation loop
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas || webglFallback) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        powerPreference: 'default',
      });
    } catch {
      setWebglFallback(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;

    const scene = new THREE.Scene();
    const palette = BIOME_PALETTES[biome];
    scene.background = new THREE.Color(palette.bg);
    scene.fog = new THREE.Fog(palette.fog, 22, 42);
    sceneRef.current = scene;

    const rect = container.getBoundingClientRect();
    const width = Math.max(1, rect.width || 400);
    const height = Math.max(1, rect.height || 460);
    const aspect = width / height;
    setContainerAspect(aspect);

    const camera = new THREE.OrthographicCamera(
      -FRUSTUM_HALF_HEIGHT * aspect,
      FRUSTUM_HALF_HEIGHT * aspect,
      FRUSTUM_HALF_HEIGHT,
      -FRUSTUM_HALF_HEIGHT,
      0.1,
      100,
    );
    camera.position.copy(CAM_BASE_POS);
    camera.lookAt(CAM_TARGET);
    cameraRef.current = camera;
    renderer.setSize(width, height, false);

    // Lighting
    const hemi = new THREE.HemisphereLight(palette.hemiSky, palette.hemiGround, 1.18);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(palette.keyLight, palette.keyIntensity);
    keyLight.position.set(8, 16, 10);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(palette.accentLight, palette.accentIntensity * 0.58);
    rimLight.position.set(-8, 6, -10);
    scene.add(rimLight);

    const burstA = new THREE.PointLight(0xa855f7, 0, 12);
    const burstB = new THREE.PointLight(0xfbbf24, 0, 12);
    scene.add(burstA, burstB);
    burstLightARef.current = burstA;
    burstLightBRef.current = burstB;

    // Arena, Wizard, and pooled 120-particle system
    const arena = buildBiomeArena(biome);
    scene.add(arena.group);
    arenaRef.current = arena;
    crystalBaseYRef.current = arena.crystals.map((c) => c.position.y);

    const wizard = buildWizardRig();
    wizard.group.position.copy(WIZARD_WORLD_POS);
    scene.add(wizard.group);
    wizardRigRef.current = wizard;

    const particles = createParticlePool(scene);
    particlesRef.current = particles;

    syncEnemiesToScene();
    emitAnchors();

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFallback(true);
    };
    canvas.addEventListener('webglcontextlost', onContextLost, false);

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const onPointerDown = (e: PointerEvent) => {
      soundEngine.unlock();
      const bounds = canvas.getBoundingClientRect();
      if (bounds.width <= 0 || bounds.height <= 0) return;
      pointer.x = ((e.clientX - bounds.left) / bounds.width) * 2 - 1;
      pointer.y = -((e.clientY - bounds.top) / bounds.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hitboxes = Array.from(enemyRigsRef.current.values()).map((r) => r.hitbox);
      const hits = raycaster.intersectObjects(hitboxes, false);
      if (hits.length > 0) {
        const uid = hits[0].object.userData?.enemyUid as string | undefined;
        if (uid) onSelectRef.current(uid);
      }
    };
    canvas.addEventListener('pointerdown', onPointerDown);

    const resizeObserver = new ResizeObserver(() => {
      const r = container.getBoundingClientRect();
      const w = Math.max(1, r.width);
      const h = Math.max(1, r.height);
      const a = w / h;
      camera.left = -FRUSTUM_HALF_HEIGHT * a;
      camera.right = FRUSTUM_HALF_HEIGHT * a;
      camera.top = FRUSTUM_HALF_HEIGHT;
      camera.bottom = -FRUSTUM_HALF_HEIGHT;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      setContainerAspect(a);
      emitAnchors();
    });
    resizeObserver.observe(container);

    let rafId: number | null = null;
    let lastTimestamp = performance.now();
    let elapsed = 0;
    let disposed = false;

    const tick = (now: number) => {
      if (disposed) return;
      if (document.hidden) {
        rafId = null;
        return;
      }

      const rawDt = Math.min(0.1, Math.max(0.001, (now - lastTimestamp) / 1000));
      const isBurst =
        phaseRef.current === 'await_release' ||
        activeBurstTimerRef.current > 0 ||
        projectilesRef.current.length > 0 ||
        beamsRef.current.length > 0 ||
        shakeRef.current > 0.005 ||
        wizardShieldFlashRef.current > 0.01 ||
        wizardHurtFlashRef.current > 0.01 ||
        enemyFlashRef.current.size > 0;

      if (!isBurst && now - lastTimestamp < IDLE_FRAME_MS) {
        rafId = window.requestAnimationFrame(tick);
        return;
      }
      lastTimestamp = now;

      const timeScale = speedRef.current;
      let animDt = rawDt * timeScale;

      if (hitStopRef.current > 0) {
        hitStopRef.current -= rawDt;
        animDt = 0;
      }
      if (activeBurstTimerRef.current > 0) {
        activeBurstTimerRef.current = Math.max(0, activeBurstTimerRef.current - rawDt);
      }

      elapsed += animDt;

      // Wizard idle breathing, hat sway, special-charge float, staff raise lunge & shield flare
      const isChargingSpecial = phaseRef.current === 'await_release';
      const breathe = Math.sin(elapsed * 2.4);
      wizard.body.position.y =
        (isChargingSpecial ? 0.22 + Math.sin(elapsed * 6.5) * 0.08 : breathe * 0.055);
      wizard.body.scale.set(
        1 - breathe * 0.025,
        1 + breathe * 0.032,
        1 - breathe * 0.025,
      );
      wizard.body.rotation.z = Math.sin(elapsed * 1.45) * 0.035;
      wizard.hatGroup.rotation.z = Math.sin(elapsed * 2.1 - 0.5) * 0.045;
      wizard.hatGroup.position.y = breathe * 0.02;

      wizard.staffHalo.rotation.z = elapsed * (isChargingSpecial ? 5.2 : 1.7);
      const haloScale = isChargingSpecial
        ? 1.25 + Math.sin(elapsed * 10) * 0.16
        : 1 + Math.sin(elapsed * 2.8) * 0.06;
      wizard.staffHalo.scale.setScalar(haloScale);
      wizard.staffOrb.rotation.y = elapsed * (isChargingSpecial ? 5.5 : 2.1);

      if (wizardOrbBoostRef.current > 0) {
        wizardOrbBoostRef.current = Math.max(0, wizardOrbBoostRef.current - animDt * 2.6);
        wizard.staffOrbMat.color.setHex(wizardOrbColorRef.current);
        wizard.staffOrbMat.emissive.setHex(wizardOrbColorRef.current);
        wizard.staffOrbMat.emissiveIntensity = 1.6 + wizardOrbBoostRef.current * 3.1;
        wizard.staffOrb.scale.setScalar(1 + wizardOrbBoostRef.current * 0.62);
      } else if (isChargingSpecial) {
        wizard.staffOrbMat.color.setHex(0xfde047);
        wizard.staffOrbMat.emissive.setHex(0xec4899);
        wizard.staffOrbMat.emissiveIntensity = 2.4 + Math.sin(elapsed * 12) * 0.8;
        wizard.staffOrb.scale.setScalar(1.22 + Math.sin(elapsed * 12) * 0.12);
      } else {
        wizard.staffOrbMat.color.setHex(0xa855f7);
        wizard.staffOrbMat.emissive.setHex(0x7c3aed);
        wizard.staffOrbMat.emissiveIntensity = 1.65;
        wizard.staffOrb.scale.setScalar(1 + Math.sin(elapsed * 3.2) * 0.05);
      }

      if (wizardLungeRef.current > 0) {
        wizardLungeRef.current = Math.max(0, wizardLungeRef.current - animDt * 4.0);
        const l = Math.sin(wizardLungeRef.current * Math.PI);
        wizard.group.position.set(
          WIZARD_WORLD_POS.x + l * 0.66,
          l * 0.18,
          WIZARD_WORLD_POS.z - l * 0.62,
        );
        wizard.body.rotation.x = l * 0.12;
        wizard.staffGroup.rotation.z = -0.18 - l * 0.72;
        wizard.staffGroup.position.y = 0.88 + l * 0.4;
      } else {
        wizard.group.position.copy(WIZARD_WORLD_POS);
        wizard.body.rotation.x = 0;
        wizard.staffGroup.rotation.z =
          -0.18 + Math.sin(elapsed * 1.9) * 0.05 + (isChargingSpecial ? -0.25 : 0);
        wizard.staffGroup.position.y =
          0.88 + Math.sin(elapsed * 2.4 + 0.8) * 0.04 + (isChargingSpecial ? 0.22 : 0);
      }

      const hasShield = wizardShieldRef.current > 0;
      wizard.shieldShell.visible = hasShield;
      wizard.shieldRing.visible = hasShield;
      if (hasShield) {
        wizard.shieldRing.rotation.z = elapsed * 1.1;
        wizard.shieldShell.rotation.y = -elapsed * 0.5;
      }

      if (wizardShieldFlashRef.current > 0) {
        wizardShieldFlashRef.current = Math.max(0, wizardShieldFlashRef.current - rawDt * 2.8);
        wizard.shieldDomeFlash.visible = true;
        const flashMat = wizard.shieldDomeFlash.material as THREE.MeshBasicMaterial;
        flashMat.opacity = wizardShieldFlashRef.current * 0.55;
        wizard.shieldDomeFlash.scale.setScalar(1 + (1 - wizardShieldFlashRef.current) * 0.22);
      } else {
        wizard.shieldDomeFlash.visible = false;
      }

      if (wizardHurtFlashRef.current > 0) {
        wizardHurtFlashRef.current = Math.max(0, wizardHurtFlashRef.current - rawDt * 4.0);
        for (const entry of wizard.bodyMats) {
          entry.mat.emissive.setHex(0xef4444);
          entry.mat.emissiveIntensity = entry.baseIntensity + wizardHurtFlashRef.current * 1.8;
        }
      } else {
        for (const entry of wizard.bodyMats) {
          entry.mat.emissive.setHex(entry.baseHex);
          entry.mat.emissiveIntensity = entry.baseIntensity;
        }
      }

      // Arena ambient animation
      arena.flames.forEach((f, i) => {
        const s = 0.88 + Math.sin(elapsed * 9 + i * 2.1) * 0.16;
        f.scale.set(1, s, 1);
      });
      arena.crystals.forEach((c, i) => {
        const baseY = crystalBaseYRef.current[i] ?? c.position.y;
        c.position.y = baseY + Math.sin(elapsed * 1.3 + i) * 0.08;
      });
      arena.clockRings.forEach((ring, i) => {
        ring.rotation.z += animDt * (i === 0 ? 0.18 : -0.28);
      });

      // Enemies: breathing, rings, white emissive hit-flash, knockback & forward lunge
      const livingEnemies = enemiesRef.current.filter((e) => e.hp > 0);
      livingEnemies.forEach((enemy, idx) => {
        const rig = enemyRigsRef.current.get(enemy.uid);
        const targetPos = enemyPosRef.current.get(enemy.uid);
        if (!rig || !targetPos) return;

        rig.group.position.lerp(targetPos, Math.min(1, animDt * 7 + 0.12));

        const frozen = enemy.frozenTurns > 0;
        const charging = enemy.intent === 'charging_ultra' || enemy.intent === 'ultra_execute';
        const eBreathe = Math.sin(elapsed * (charging ? 4.8 : 2.6) + idx * 1.7);
        rig.body.position.y = frozen ? 0 : eBreathe * (charging ? 0.095 : 0.068);
        rig.body.rotation.y = frozen ? 0 : Math.sin(elapsed * 1.3 + idx * 2.1) * 0.06;

        let scaleX = frozen ? 1 : 1 - eBreathe * 0.028;
        let scaleY = frozen ? 1 : 1 + eBreathe * 0.036;
        let tiltZ = frozen ? 0 : Math.sin(elapsed * 1.8 + idx) * 0.035;

        if (!frozen) {
          const ringSpeed = charging ? 3.2 : enemy.enraged ? 2.4 : 1.3;
          for (const cr of rig.crownOrRings) cr.rotation.z += animDt * ringSpeed;
          if (rig.coreMesh) {
            rig.coreMesh.scale.setScalar(
              (charging ? 1.05 : 0.94) + Math.sin(elapsed * (charging ? 8.5 : 4.5) + idx) * 0.14,
            );
          }
          if (rig.burnHalo.visible) {
            rig.burnHalo.rotation.z = elapsed * 2.6;
            rig.burnHalo.scale.setScalar(1 + Math.sin(elapsed * 7 + idx) * 0.08);
          }
        }
        if (rig.targetRing.visible) {
          rig.targetRing.scale.setScalar(1 + Math.sin(elapsed * 4.5) * 0.06);
          rig.targetRing.rotation.z = elapsed * 1.2;
        }
        if (rig.markedReticle.visible) {
          rig.markedReticle.rotation.z = elapsed * 2.5;
        }

        const recoil = enemyRecoilRef.current.get(enemy.uid) ?? 0;
        const lunge = enemyLungeRef.current.get(enemy.uid) ?? 0;
        let offsetX = 0;
        let offsetZ = 0;
        if (recoil > 0) {
          const next = Math.max(0, recoil - animDt * 4.6);
          enemyRecoilRef.current.set(enemy.uid, next);
          const push = Math.sin(next * Math.PI) * 0.56;
          offsetX += push;
          offsetZ -= push * 0.85;
          tiltZ -= Math.sin(next * Math.PI) * 0.22;
          scaleX += Math.sin(next * Math.PI) * 0.1;
          scaleY -= Math.sin(next * Math.PI) * 0.08;
        }
        if (lunge > 0) {
          const next = Math.max(0, lunge - animDt * 3.4);
          enemyLungeRef.current.set(enemy.uid, next);
          const fwd = Math.sin(next * Math.PI) * 1.05;
          offsetX -= fwd;
          offsetZ += fwd * 0.85;
          rig.body.position.y += Math.sin(next * Math.PI) * 0.26;
          tiltZ += Math.sin(next * Math.PI) * 0.18;
          scaleY += Math.sin(next * Math.PI) * 0.08;
        }
        rig.body.position.x = offsetX;
        rig.body.position.z = offsetZ;
        rig.body.rotation.z = tiltZ;
        rig.body.scale.set(scaleX, scaleY, scaleX);

        const flash = enemyFlashRef.current.get(enemy.uid) ?? 0;
        if (flash > 0) {
          const nextFlash = Math.max(0, flash - rawDt * 5.8);
          if (nextFlash === 0) enemyFlashRef.current.delete(enemy.uid);
          else enemyFlashRef.current.set(enemy.uid, nextFlash);
          for (const entry of rig.bodyMats) {
            entry.mat.emissive.setHex(0xffffff);
            entry.mat.emissiveIntensity = entry.baseIntensity + nextFlash * 2.2;
          }
        } else {
          for (const entry of rig.bodyMats) {
            entry.mat.emissive.setHex(entry.baseHex);
            entry.mat.emissiveIntensity = entry.baseIntensity;
          }
        }
      });

      // Active spell & counter projectiles
      const projs = projectilesRef.current;
      for (let i = projs.length - 1; i >= 0; i -= 1) {
        const pr = projs[i];
        pr.progress += animDt / pr.duration;
        if (pr.progress >= 1) {
          scene.remove(pr.group);
          disposeProjectileGroup(pr.group);
          particles.spawnBurst(
            pr.to,
            pr.isEnemyShot ? 'fire' : pr.element === 'enemy' ? 'fire' : pr.element,
            pr.isEnemyShot ? 14 : 20,
            4.8,
          );
          projs.splice(i, 1);
        } else {
          pr.group.position.lerpVectors(pr.from, pr.to, pr.progress);
          pr.group.position.y += Math.sin(pr.progress * Math.PI) * pr.arcHeight;
          pr.group.rotation.y += animDt * 10;
          pr.group.rotation.x += animDt * 5;
        }
      }

      // Electric lightning pillar beams
      const beams = beamsRef.current;
      for (let i = beams.length - 1; i >= 0; i -= 1) {
        const b = beams[i];
        b.life -= rawDt;
        if (b.life <= 0) {
          scene.remove(b.mesh);
          b.mesh.geometry.dispose();
          (b.mesh.material as THREE.Material).dispose();
          beams.splice(i, 1);
        } else {
          const frac = b.life / b.maxLife;
          (b.mesh.material as THREE.MeshBasicMaterial).opacity = frac * 0.92;
          b.mesh.scale.set(frac * 1.15, 1, frac * 1.15);
        }
      }

      if (particles.update(animDt)) {
        activeBurstTimerRef.current = Math.max(activeBurstTimerRef.current, 0.08);
      }

      if (burstA.intensity > 0.05) burstA.intensity *= Math.exp(-animDt * 6.0);
      else burstA.intensity = 0;
      if (burstB.intensity > 0.05) burstB.intensity *= Math.exp(-animDt * 6.0);
      else burstB.intensity = 0;

      if (shakeRef.current > 0.004) {
        shakeRef.current *= Math.exp(-rawDt * 8.0);
        camera.position.set(
          CAM_BASE_POS.x + (Math.random() - 0.5) * shakeRef.current * 2,
          CAM_BASE_POS.y + (Math.random() - 0.5) * shakeRef.current * 2,
          CAM_BASE_POS.z + (Math.random() - 0.5) * shakeRef.current * 2,
        );
      } else {
        shakeRef.current = 0;
        camera.position.copy(CAM_BASE_POS);
      }
      camera.lookAt(CAM_TARGET);

      renderer.render(scene, camera);
      emitAnchors();

      rafId = window.requestAnimationFrame(tick);
    };

    const onVisibility = () => {
      if (document.hidden) {
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
      } else if (rafId === null && !disposed) {
        lastTimestamp = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    rafId = window.requestAnimationFrame(tick);

    return () => {
      disposed = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('pointerdown', onPointerDown);
      resizeObserver.disconnect();

      for (const pr of projectilesRef.current) {
        scene.remove(pr.group);
        disposeProjectileGroup(pr.group);
      }
      projectilesRef.current = [];
      for (const b of beamsRef.current) {
        scene.remove(b.mesh);
        b.mesh.geometry.dispose();
        (b.mesh.material as THREE.Material).dispose();
      }
      beamsRef.current = [];
      for (const rig of enemyRigsRef.current.values()) {
        disposeObject3D(rig.group);
      }
      enemyRigsRef.current.clear();
      enemyPosRef.current.clear();
      disposeObject3D(arena.group);
      disposeObject3D(wizard.group);
      particles.dispose();
      renderer.dispose();
      sceneRef.current = null;
      cameraRef.current = null;
      arenaRef.current = null;
      wizardRigRef.current = null;
      particlesRef.current = null;
      burstLightARef.current = null;
      burstLightBRef.current = null;
    };
  }, [biome, webglFallback, syncEnemiesToScene, emitAnchors]);

  useEffect(() => {
    if (!webglFallback) {
      syncEnemiesToScene();
    }
    emitAnchors();
  }, [enemies, selectedTargetUid, webglFallback, syncEnemiesToScene, emitAnchors]);

  const fallbackAnchors = useMemo(
    () => computeDeterministicAnchors(enemies, containerAspect),
    [enemies, containerAspect],
  );
  const wizardFallbackPos = useMemo(() => getWizardAnchorPct(containerAspect), [containerAspect]);
  const palette = BIOME_PALETTES[biome];

  const bannerClasses = (tone: BannerState['tone']) => {
    switch (tone) {
      case 'fever':
        return 'bg-gradient-to-r from-amber-400 via-yellow-200 to-amber-400 text-slate-950 ring-2 ring-yellow-100 shadow-[0_0_24px_rgba(251,191,36,0.85)]';
      case 'jackpot':
        return 'bg-gradient-to-r from-amber-500 via-rose-500 to-amber-500 text-white ring-2 ring-amber-200 shadow-[0_0_28px_rgba(245,158,11,0.9)]';
      case 'pair':
        return 'bg-gradient-to-r from-orange-500 to-amber-500 text-slate-950 ring-2 ring-amber-200 shadow-[0_0_20px_rgba(249,115,22,0.75)]';
      case 'surge':
        return 'bg-gradient-to-r from-violet-600 to-sky-500 text-white ring-1 ring-sky-200 shadow-[0_0_18px_rgba(56,189,248,0.65)]';
      case 'reaction':
        return 'bg-gradient-to-r from-fuchsia-600 via-orange-500 to-amber-400 text-white ring-2 ring-amber-200 shadow-[0_0_22px_rgba(232,121,249,0.75)]';
      case 'chaos':
        return 'bg-gradient-to-r from-fuchsia-600 via-pink-500 to-violet-600 text-white ring-2 ring-pink-200 shadow-[0_0_28px_rgba(236,72,153,0.9)]';
      case 'ultra':
        return 'bg-amber-500/95 text-slate-950 ring-2 ring-amber-200 shadow-lg';
      case 'combo':
        return 'bg-violet-600/95 text-white ring-1 ring-violet-200 shadow-lg';
      case 'warning':
        return 'bg-rose-600/95 text-white ring-1 ring-rose-200 shadow-lg';
      case 'victory':
        return 'bg-emerald-500/95 text-slate-950 ring-1 ring-emerald-200 shadow-lg';
      default:
        return 'bg-slate-900/92 text-slate-100 ring-1 ring-white/25 shadow-lg';
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden"
      style={{ background: palette.cssBg }}
      data-biome={biome}
      data-stage={stage}
    >
      {webglFallback ? (
        <div
          className="relative h-full w-full overflow-hidden"
          aria-label="Isometric battle fallback view"
        >
          <svg
            viewBox="0 0 400 460"
            preserveAspectRatio="xMidYMid slice"
            className="absolute inset-0 h-full w-full"
          >
            <polygon
              points="200,145 365,245 200,345 35,245"
              fill={
                biome === 'frostspire'
                  ? '#123e5e'
                  : biome === 'astral_sanctum'
                    ? '#161130'
                    : '#334155'
              }
              stroke={
                biome === 'frostspire'
                  ? '#38bdf8'
                  : biome === 'astral_sanctum'
                    ? '#fbbf24'
                    : '#64748b'
              }
              strokeWidth="2.5"
            />
            <polygon
              points="35,245 200,345 200,378 35,278"
              fill={
                biome === 'frostspire'
                  ? '#0c2740'
                  : biome === 'astral_sanctum'
                    ? '#0c0820'
                    : '#1e293b'
              }
            />
            <polygon
              points="365,245 200,345 200,378 365,278"
              fill={
                biome === 'frostspire'
                  ? '#081d31'
                  : biome === 'astral_sanctum'
                    ? '#080616'
                    : '#0f172a'
              }
            />
            {biome === 'courtyard' && (
              <>
                <circle cx="80" cy="180" r="8" fill="#fb923c" opacity="0.8" />
                <circle cx="320" cy="160" r="8" fill="#fb923c" opacity="0.8" />
              </>
            )}
            {biome === 'frostspire' && (
              <>
                <polygon points="95,120 112,185 80,185" fill="#22d3ee" opacity="0.7" />
                <polygon points="295,105 318,175 276,175" fill="#38bdf8" opacity="0.65" />
              </>
            )}
            {biome === 'astral_sanctum' && (
              <ellipse
                cx="200"
                cy="165"
                rx="115"
                ry="42"
                fill="none"
                stroke="#fbbf24"
                strokeWidth="2"
                opacity="0.45"
                strokeDasharray="10 6"
              />
            )}
          </svg>

          {/* Stylized Fallback Wizard */}
          <div
            className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 transition-transform duration-150 ${
              fallbackWizardState === 'cast' ? 'translate-x-2 -translate-y-2 scale-105' : ''
            }`}
            style={{ left: `${wizardFallbackPos.xPct}%`, top: `${wizardFallbackPos.yPct}%` }}
          >
            <div className="relative flex flex-col items-center">
              {(wizardShield > 0 || fallbackWizardState === 'shield') && (
                <div
                  className={`absolute -inset-3 rounded-full border-2 ${
                    fallbackWizardState === 'shield'
                      ? 'scale-110 border-sky-200 bg-sky-400/40 shadow-[0_0_20px_rgba(125,211,252,0.9)]'
                      : 'border-sky-300/70 bg-sky-400/15'
                  } transition-all`}
                />
              )}
              {fallbackWizardState === 'hurt' && (
                <div className="absolute -inset-3 rounded-full bg-rose-500/45" />
              )}
              <svg width="54" height="68" viewBox="0 0 54 68">
                <polygon points="27,4 42,26 12,26" fill="#3730a3" stroke="#fbbf24" strokeWidth="1.5" />
                <ellipse cx="27" cy="27" rx="18" ry="4" fill="#312e81" />
                <circle cx="27" cy="34" r="7" fill="#1e1b4b" />
                <polygon points="27,36 42,64 12,64" fill="#4338ca" stroke="#312e81" strokeWidth="1.5" />
                <line x1="41" y1="22" x2="44" y2="62" stroke="#92400e" strokeWidth="2.5" />
                <circle cx="41" cy="20" r="5" fill="#a855f7" />
              </svg>
            </div>
          </div>

          {/* Clickable Fallback Enemies */}
          {enemies
            .filter((e) => e.hp > 0)
            .map((enemy) => {
              const anchor = fallbackAnchors.find((a) => a.uid === enemy.uid);
              if (!anchor) return null;
              const def = getEnemyDef(enemy.enemyId);
              const size = def?.rank === 'boss' ? 76 : def?.rank === 'elite' ? 60 : 48;
              const fill =
                def?.biome === 'frostspire'
                  ? '#38bdf8'
                  : def?.biome === 'astral_sanctum'
                    ? '#a78bfa'
                    : '#f97316';
              const isSelected = enemy.uid === selectedTargetUid;
              const animState = fallbackEnemyState[enemy.uid];
              return (
                <button
                  key={enemy.uid}
                  type="button"
                  onClick={() => onSelectTarget(enemy.uid)}
                  aria-label={`Select enemy ${def?.name ?? enemy.enemyId}`}
                  className={`absolute -translate-x-1/2 -translate-y-full rounded-full transition-transform duration-150 ${
                    animState === 'hit'
                      ? 'translate-x-2 brightness-200'
                      : animState === 'lunge'
                        ? '-translate-x-4 translate-y-2 scale-110'
                        : isSelected
                          ? 'scale-105'
                          : ''
                  }`}
                  style={{ left: `${anchor.xPct}%`, top: `${anchor.feetYPct}%` }}
                >
                  <svg width={size} height={size} viewBox="0 0 64 64">
                    {isSelected && (
                      <ellipse
                        cx="32"
                        cy="56"
                        rx="27"
                        ry="9.5"
                        fill="none"
                        stroke="#fde047"
                        strokeWidth="2.5"
                      />
                    )}
                    <ellipse cx="32" cy="56" rx="22" ry="7" fill="rgba(2,6,23,0.5)" />
                    <polygon
                      points="32,10 52,28 46,52 18,52 12,28"
                      fill={animState === 'hit' ? '#ffffff' : '#1e293b'}
                      stroke={enemy.frozenTurns > 0 ? '#7dd3fc' : fill}
                      strokeWidth="3"
                    />
                    <circle cx="32" cy="30" r="7" fill={fill} />
                  </svg>
                </button>
              );
            })}

          {fallbackFlash && (
            <div
              className="pointer-events-none absolute inset-0 opacity-25 transition-opacity"
              style={{
                background:
                  fallbackFlash === 'fire'
                    ? '#f97316'
                    : fallbackFlash === 'ice'
                      ? '#38bdf8'
                      : fallbackFlash === 'electric'
                        ? '#facc15'
                        : fallbackFlash === 'earth'
                          ? '#a16207'
                          : '#a855f7',
              }}
            />
          )}
        </div>
      ) : (
        <canvas
          ref={canvasRef}
          className="block h-full w-full touch-none"
          aria-label="3D isometric battle arena"
        />
      )}

      {/* Subtle top-bottom vignette */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-slate-950/70 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-slate-950/85 to-transparent" />

      {/* Non-overlapping Lane-Staggered Floating Damage / Status / Blocked Popups */}
      <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
        {floatingTexts.map((item) => {
          const toneClass =
            item.tone === 'chaos'
              ? 'text-lg font-black text-pink-300'
              : item.tone === 'crit'
                ? 'text-lg font-black text-amber-300'
              : item.tone === 'dmg'
                ? 'text-base font-black text-rose-100'
                : item.tone === 'blocked'
                  ? 'text-xs font-black tracking-wide text-sky-200'
                  : item.tone === 'heal'
                    ? 'text-sm font-black text-emerald-300'
                    : item.tone === 'shield'
                      ? 'text-xs font-black text-sky-300'
                      : item.tone === 'stones'
                        ? 'text-xs font-black text-amber-200'
                        : item.tone === 'reaction'
                          ? 'text-xs font-black tracking-wide text-amber-200'
                          : 'text-[11px] font-extrabold text-violet-200';
          return (
            <div
              key={item.id}
              className={`absolute whitespace-nowrap transition-transform duration-300 ${toneClass}`}
              style={{
                left: `${item.xPct}%`,
                top: `${item.yPct}%`,
                transform: `translate(-50%, calc(-50% - ${item.lane * LANE_SPACING_PX}px))`,
                textShadow:
                  '0 2px 0 rgba(2,6,23,0.98), 0 -1px 0 rgba(2,6,23,0.92), 1.5px 0 0 rgba(2,6,23,0.95), -1.5px 0 0 rgba(2,6,23,0.95), 0 4px 10px rgba(0,0,0,0.85)',
              }}
            >
              {item.text}
            </div>
          );
        })}
      </div>

      {/* Beat 1 Center-Stage Combo / Fever / Reaction Banner */}
      {banner && (
        <div
          className="pointer-events-none absolute inset-x-0 top-14 z-30 flex justify-center px-3"
          role="status"
          aria-live="polite"
        >
          <div
            className={`animate-bounce rounded-full px-4 py-1.5 text-sm font-black tracking-wider uppercase ${bannerClasses(banner.tone)}`}
          >
            {banner.text}
          </div>
        </div>
      )}

      {children}
    </div>
  );
}
