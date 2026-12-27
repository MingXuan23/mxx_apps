/**
 * Deterministic seeded PRNG (mulberry32) for R Wizard.
 * Zero external dependencies — pure functional state transitions so every roll
 * advances `rngState` and can be persisted verbatim in IndexedDB.
 */

export interface RngResult<T> {
  value: T;
  nextState: number;
}

/**
 * Generates a float in [0, 1) using mulberry32 and returns the next 32-bit state.
 */
export function nextRandom(state: number): RngResult<number> {
  const s = (state | 0) + 0x6d2b79f5;
  let t = s | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextState: s | 0 };
}

/**
 * Generates an inclusive integer in [min, max].
 */
export function randomInt(state: number, min: number, max: number): RngResult<number> {
  const lo = Math.ceil(Math.min(min, max));
  const hi = Math.floor(Math.max(min, max));
  const { value, nextState } = nextRandom(state);
  const result = lo + Math.floor(value * (hi - lo + 1));
  return { value: Math.min(hi, result), nextState };
}

export interface WeightedEntry<T> {
  item: T;
  weight: number;
}

/**
 * Picks an entry proportionally to its positive weight.
 * Throws if there are no entries with positive weight.
 */
export function pickWeighted<T>(
  state: number,
  entries: readonly WeightedEntry<T>[],
): RngResult<T> {
  const positive = entries.filter((e) => Number.isFinite(e.weight) && e.weight > 0);
  if (positive.length === 0) {
    throw new Error('pickWeighted requires at least one entry with positive weight');
  }
  const totalWeight = positive.reduce((sum, e) => sum + e.weight, 0);
  const { value, nextState } = nextRandom(state);
  let cursor = value * totalWeight;
  for (const entry of positive) {
    cursor -= entry.weight;
    if (cursor < 0) {
      return { value: entry.item, nextState };
    }
  }
  return { value: positive[positive.length - 1]!.item, nextState };
}

/**
 * Returns a deterministically shuffled copy of `items` using Fisher-Yates.
 */
export function shuffleSeeded<T>(state: number, items: readonly T[]): RngResult<T[]> {
  const copy = [...items];
  let rngState = state;
  for (let i = copy.length - 1; i > 0; i--) {
    const r = randomInt(rngState, 0, i);
    rngState = r.nextState;
    const j = r.value;
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return { value: copy, nextState: rngState };
}

/**
 * Convenience helper to pick a uniformly random element from a non-empty array.
 */
export function pickOne<T>(state: number, items: readonly T[]): RngResult<T> {
  if (items.length === 0) {
    throw new Error('pickOne requires a non-empty array');
  }
  const { value, nextState } = randomInt(state, 0, items.length - 1);
  return { value: items[value]!, nextState };
}
