import atlasJson from '../assets/atlas.json';
import bossesUrl from '../assets/bosses.png';
import enemiesUrl from '../assets/enemies.png';
import stonesUrl from '../assets/stones.png';
import tilesUrl from '../assets/tiles-vfx.png';
import towersUrl from '../assets/towers-wall.png';
import libraryFrameUrl from '../assets/arcane-library-frame.png';

export interface SpriteRect {
  sheet: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WTowerAssets {
  loaded: boolean;
  images: Record<string, HTMLImageElement>;
  sprites: Record<string, SpriteRect>;
  stoneUrls: Record<string, string>;
  libraryFrameUrl: string;
}

const SHEET_URLS: Record<string, string> = {
  stones: stonesUrl,
  enemies: enemiesUrl,
  bosses: bossesUrl,
  towers: towersUrl,
  tiles: tilesUrl,
};

let cachedAssets: WTowerAssets | null = null;
let loadPromise: Promise<WTowerAssets> | null = null;

export function getWTowerAssetUrls() {
  return {
    stonesUrl,
    libraryFrameUrl,
    sprites: atlasJson.sprites as Record<string, SpriteRect>,
  };
}

export function loadWTowerAssets(): Promise<WTowerAssets> {
  if (cachedAssets) return Promise.resolve(cachedAssets);
  if (loadPromise) return loadPromise;

  if (typeof Image === 'undefined') {
    cachedAssets = {
      loaded: false,
      images: {},
      sprites: atlasJson.sprites as Record<string, SpriteRect>,
      stoneUrls: { sheet: stonesUrl },
      libraryFrameUrl,
    };
    return Promise.resolve(cachedAssets);
  }

  loadPromise = new Promise<WTowerAssets>((resolve) => {
    const images: Record<string, HTMLImageElement> = {};
    const keys = Object.keys(SHEET_URLS);
    let done = 0;

    const finish = () => {
      done += 1;
      if (done >= keys.length) {
        cachedAssets = {
          loaded: true,
          images,
          sprites: atlasJson.sprites as Record<string, SpriteRect>,
          stoneUrls: { sheet: stonesUrl },
          libraryFrameUrl,
        };
        resolve(cachedAssets);
      }
    };

    for (const key of keys) {
      const img = new Image();
      img.decoding = 'async';
      img.onload = finish;
      img.onerror = finish;
      img.src = SHEET_URLS[key];
      images[key] = img;
    }
  });

  return loadPromise;
}

export function drawSprite(
  ctx: CanvasRenderingContext2D,
  assets: WTowerAssets | null,
  name: string,
  dx: number,
  dy: number,
  dw?: number,
  dh?: number,
): boolean {
  if (!assets?.loaded) return false;
  const rect = assets.sprites[name];
  if (!rect) return false;
  const img = assets.images[rect.sheet];
  if (!img || !img.complete || img.naturalWidth === 0) return false;
  const snap = (v: number) => Math.round(v * 2) / 2;
  ctx.drawImage(
    img,
    rect.x,
    rect.y,
    rect.w,
    rect.h,
    snap(dx),
    snap(dy),
    snap(dw ?? rect.w),
    snap(dh ?? rect.h),
  );
  return true;
}
