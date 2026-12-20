import * as THREE from 'three';
import type { SceneDefinition } from '../types';

export interface EnvironmentRig {
  root: THREE.Group;
  skyMesh: THREE.Mesh;
  skyGeo: THREE.SphereGeometry;
  sunDisc: THREE.Mesh;
  sunHalo: THREE.Mesh;
  mountainRing: THREE.Mesh;
  mountainGeo: THREE.CylinderGeometry;
  cloudsGroup: THREE.Group;
  updateTheme: (sceneDef: SceneDefinition, dtSec?: number) => void;
  updatePosition: (nowMs: number, riderX: number, speed: number) => void;
  dispose: () => void;
}

/**
 * Generates a high-craft procedural repeating grain/tread texture for the winding off-road trail.
 * Combined with scrolling UVs, it delivers crisp surface tactility and a vivid sensation of speed.
 */
export function createTrailGrainTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Neutral bright gray base so vertexColors multiply cleanly without darkening
    ctx.fillStyle = '#e5e5e5';
    ctx.fillRect(0, 0, size, size);

    // Subtle lengthwise tire-rut striations
    for (let x = 0; x < size; x += 6) {
      const shade = 212 + ((x * 13) % 32);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(x, 0, 3, size);
    }

    // Horizontal gravel ripples & subtle plank cross-grain hints
    for (let y = 0; y < size; y += 16) {
      ctx.fillStyle = 'rgba(0,0,0,0.06)';
      ctx.fillRect(0, y, size, 2);
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.fillRect(0, y + 2, size, 1);
    }

    // Scattered organic pebbles & surface grit (deterministic pattern)
    let seed = 4219;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 650; i += 1) {
      const px = rand() * size;
      const py = rand() * size;
      const r = 1 + rand() * 3.2;
      const dark = rand() < 0.55;
      ctx.fillStyle = dark
        ? `rgba(0,0,0,${0.08 + rand() * 0.14})`
        : `rgba(255,255,255,${0.09 + rand() * 0.14})`;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 1);
  tex.needsUpdate = true;
  return tex;
}

function paintSkyDome(
  geo: THREE.SphereGeometry,
  topCol: THREE.Color,
  botCol: THREE.Color,
  midCol: THREE.Color,
  tmp: THREE.Color,
): void {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  let colAttr = geo.attributes.color as THREE.BufferAttribute | undefined;
  if (!colAttr) {
    colAttr = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
    geo.setAttribute('color', colAttr);
  }
  midCol.copy(topCol).lerp(botCol, 0.52);

  for (let i = 0; i < pos.count; i += 1) {
    const ny = Math.max(0, Math.min(1, (pos.getY(i) + 20) / 220));
    if (ny < 0.45) {
      tmp.copy(botCol).lerp(midCol, ny / 0.45);
    } else {
      tmp.copy(midCol).lerp(topCol, (ny - 0.45) / 0.55);
    }
    colAttr.setXYZ(i, tmp.r, tmp.g, tmp.b);
  }
  colAttr.needsUpdate = true;
}

function paintMountains(
  geo: THREE.CylinderGeometry,
  terrainCol: THREE.Color,
  skyTopCol: THREE.Color,
  skyBottomCol: THREE.Color,
  baseCol: THREE.Color,
  midCol: THREE.Color,
  peakCol: THREE.Color,
  tmp: THREE.Color,
): void {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  let colAttr = geo.attributes.color as THREE.BufferAttribute | undefined;
  if (!colAttr) {
    colAttr = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
    geo.setAttribute('color', colAttr);
  }
  baseCol.copy(terrainCol).lerp(skyTopCol, 0.35).offsetHSL(0, -0.08, -0.18);
  midCol.copy(terrainCol).lerp(SLATE_REF, 0.45);
  peakCol.copy(skyBottomCol).lerp(WHITE_REF, 0.55);

  for (let i = 0; i < pos.count; i += 1) {
    const h = pos.getY(i);
    const t = Math.max(0, Math.min(1, (h + 18) / 48));
    if (t < 0.62) {
      tmp.copy(baseCol).lerp(midCol, t / 0.62);
    } else {
      tmp.copy(midCol).lerp(peakCol, (t - 0.62) / 0.38);
    }
    colAttr.setXYZ(i, tmp.r, tmp.g, tmp.b);
  }
  colAttr.needsUpdate = true;
}

const SLATE_REF = new THREE.Color('#334155');
const WHITE_REF = new THREE.Color('#ffffff');

function sceneSunColorHex(sceneId: SceneDefinition['id']): string {
  return sceneId === 'neon-highway' ? '#f0abfc' : sceneId === 'magma-core' ? '#fb923c' : '#fef9c3';
}

function sceneHaloColorHex(sceneId: SceneDefinition['id']): string {
  return sceneId === 'neon-highway' ? '#c026d3' : sceneId === 'magma-core' ? '#ef4444' : '#fde68a';
}

function sceneCloudColorHex(sceneId: SceneDefinition['id']): string {
  return sceneId === 'neon-highway' || sceneId === 'magma-core' ? '#312e81' : '#ffffff';
}

function sceneCloudOpacity(sceneId: SceneDefinition['id']): number {
  return sceneId === 'neon-highway' || sceneId === 'magma-core' ? 0.52 : 0.9;
}

/**
 * Builds the rich panoramic backdrop: 3-stop gradient sky dome, glowing sun & halo,
 * jagged 3D horizon mountain range ring, and bright sunlit sculpted cloud clusters.
 */
export function buildEnvironmentRig(initialScene: SceneDefinition): EnvironmentRig {
  const root = new THREE.Group();

  // Pre-allocated color buffers for zero-allocation 1.8s smooth biome cross-fade (IMP-1)
  const curSkyTop = new THREE.Color(initialScene.skyTop);
  const curSkyBot = new THREE.Color(initialScene.skyBottom);
  const curTerrain = new THREE.Color(initialScene.terrainColor);
  const curSun = new THREE.Color(sceneSunColorHex(initialScene.id));
  const curHalo = new THREE.Color(sceneHaloColorHex(initialScene.id));
  const curCloud = new THREE.Color(sceneCloudColorHex(initialScene.id));
  let curCloudOpacity = sceneCloudOpacity(initialScene.id);

  const fromSkyTop = curSkyTop.clone();
  const fromSkyBot = curSkyBot.clone();
  const fromTerrain = curTerrain.clone();
  const fromSun = curSun.clone();
  const fromHalo = curHalo.clone();
  const fromCloud = curCloud.clone();
  let fromCloudOpacity = curCloudOpacity;

  const toSkyTop = curSkyTop.clone();
  const toSkyBot = curSkyBot.clone();
  const toTerrain = curTerrain.clone();
  const toSun = curSun.clone();
  const toHalo = curHalo.clone();
  const toCloud = curCloud.clone();
  let toCloudOpacity = curCloudOpacity;

  const tmpMid = new THREE.Color();
  const tmpWork = new THREE.Color();
  const tmpMBase = new THREE.Color();
  const tmpMMid = new THREE.Color();
  const tmpMPeak = new THREE.Color();

  // 1. Gradient Sky Dome (slightly deeper zenith for rich sunlit contrast)
  const skyGeo = new THREE.SphereGeometry(235, 24, 16);
  paintSkyDome(skyGeo, curSkyTop, curSkyBot, tmpMid, tmpWork);
  const skyMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  root.add(skyMesh);

  // 2. Glowing Celestial Sun / Synth-Sun + Soft Halo (positioned higher so mountains never cut it)
  const sunDisc = new THREE.Mesh(
    new THREE.CircleGeometry(15, 28),
    new THREE.MeshBasicMaterial({ color: '#fef9c3', fog: false, depthWrite: false }),
  );
  sunDisc.position.set(24, 72, -185);
  root.add(sunDisc);

  const sunHalo = new THREE.Mesh(
    new THREE.CircleGeometry(29, 28),
    new THREE.MeshBasicMaterial({
      color: '#fde68a',
      transparent: true,
      opacity: 0.24,
      fog: false,
      depthWrite: false,
    }),
  );
  sunHalo.position.set(24, 72, -187);
  root.add(sunHalo);

  // 3. Panoramic Jagged 3D Mountain / Canyon / Caldera Horizon Ring (crisp low-mid skyline)
  const mountainGeo = new THREE.CylinderGeometry(182, 195, 36, 64, 2, true);
  const mPos = mountainGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < mPos.count; i += 1) {
    const x = mPos.getX(i);
    const y = mPos.getY(i);
    const z = mPos.getZ(i);
    const angle = Math.atan2(z, x);
    if (y > 0) {
      const ridge =
        Math.sin(angle * 8 + 0.5) * 7.5 +
        Math.cos(angle * 15 + 1.4) * 5.5 +
        Math.abs(Math.sin(angle * 23)) * 6.5;
      mPos.setY(i, Math.max(4, y + ridge - 6));
    } else {
      mPos.setY(i, -24);
    }
  }
  mountainGeo.computeVertexNormals();
  paintMountains(
    mountainGeo,
    curTerrain,
    curSkyTop,
    curSkyBot,
    tmpMBase,
    tmpMMid,
    tmpMPeak,
    tmpWork,
  );

  const mountainMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
    fog: false,
  });
  const mountainRing = new THREE.Mesh(mountainGeo, mountainMat);
  mountainRing.position.y = -4;
  root.add(mountainRing);

  // 4. Bright Sunlit Multi-Puff 3D Drifting Cloud Clusters (no dark gray undersides!)
  const cloudsGroup = new THREE.Group();
  const cloudMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.94,
    fog: false,
  });
  for (let i = 0; i < 10; i += 1) {
    const cluster = new THREE.Group();
    const puffs = 3 + (i % 2);
    for (let p = 0; p < puffs; p += 1) {
      const radius = 3.5 + (p === 1 ? 2.2 : 0.6) + (i % 3) * 0.4;
      const puff = new THREE.Mesh(new THREE.SphereGeometry(radius, 10, 8), cloudMat);
      puff.scale.set(1.35, 0.72, 0.95);
      puff.position.set((p - 1) * 4.4, p === 1 ? 1.1 : 0, (p % 2) * 1.4);
      cluster.add(puff);
    }
    const angle = (i / 10) * Math.PI * 2;
    cluster.position.set(
      Math.cos(angle) * (88 + (i % 3) * 18),
      38 + (i % 4) * 8,
      -95 - (i % 5) * 16 + Math.sin(angle) * 28,
    );
    cluster.userData.baseX = cluster.position.x;
    cluster.userData.speed = 0.6 + (i % 3) * 0.35;
    cloudsGroup.add(cluster);
  }
  root.add(cloudsGroup);

  let targetSceneId = initialScene.id;
  let transitionProgress = 1;
  const TRANSITION_DURATION_SEC = 1.8;

  return {
    root,
    skyMesh,
    skyGeo,
    sunDisc,
    sunHalo,
    mountainRing,
    mountainGeo,
    cloudsGroup,
    updateTheme(sceneDef: SceneDefinition, dtSec = 0.016) {
      if (sceneDef.id !== targetSceneId) {
        targetSceneId = sceneDef.id;
        transitionProgress = 0;
        fromSkyTop.copy(curSkyTop);
        fromSkyBot.copy(curSkyBot);
        fromTerrain.copy(curTerrain);
        fromSun.copy(curSun);
        fromHalo.copy(curHalo);
        fromCloud.copy(curCloud);
        fromCloudOpacity = curCloudOpacity;

        toSkyTop.set(sceneDef.skyTop);
        toSkyBot.set(sceneDef.skyBottom);
        toTerrain.set(sceneDef.terrainColor);
        toSun.set(sceneSunColorHex(sceneDef.id));
        toHalo.set(sceneHaloColorHex(sceneDef.id));
        toCloud.set(sceneCloudColorHex(sceneDef.id));
        toCloudOpacity = sceneCloudOpacity(sceneDef.id);
      }

      if (transitionProgress >= 1) return;
      transitionProgress = Math.min(1, transitionProgress + Math.max(0.001, dtSec) / TRANSITION_DURATION_SEC);
      const ease = transitionProgress * transitionProgress * (3 - 2 * transitionProgress);

      curSkyTop.copy(fromSkyTop).lerp(toSkyTop, ease);
      curSkyBot.copy(fromSkyBot).lerp(toSkyBot, ease);
      curTerrain.copy(fromTerrain).lerp(toTerrain, ease);
      curSun.copy(fromSun).lerp(toSun, ease);
      curHalo.copy(fromHalo).lerp(toHalo, ease);
      curCloud.copy(fromCloud).lerp(toCloud, ease);
      curCloudOpacity = fromCloudOpacity + (toCloudOpacity - fromCloudOpacity) * ease;

      paintSkyDome(skyGeo, curSkyTop, curSkyBot, tmpMid, tmpWork);
      paintMountains(
        mountainGeo,
        curTerrain,
        curSkyTop,
        curSkyBot,
        tmpMBase,
        tmpMMid,
        tmpMPeak,
        tmpWork,
      );
      (sunDisc.material as THREE.MeshBasicMaterial).color.copy(curSun);
      (sunHalo.material as THREE.MeshBasicMaterial).color.copy(curHalo);
      cloudMat.color.copy(curCloud);
      cloudMat.opacity = curCloudOpacity;
    },
    updatePosition(nowMs: number, riderX: number, speed: number) {
      // Gently sway distant skyline on curves & drift clouds across sky
      mountainRing.position.x = -riderX * 0.2;
      const t = nowMs * 0.001;
      for (const child of cloudsGroup.children) {
        const baseX = (child.userData.baseX as number) ?? 0;
        const cSpeed = (child.userData.speed as number) ?? 1;
        child.position.x = ((baseX + t * cSpeed + 140) % 280) - 140;
      }
      sunHalo.scale.setScalar(1 + Math.sin(t * 1.4) * 0.04 + Math.min(0.08, speed * 0.002));
    },
    dispose() {
      skyGeo.dispose();
      mountainGeo.dispose();
      skyMat.dispose();
      mountainMat.dispose();
      cloudMat.dispose();
    },
  };
}
