import { describe, expect, it } from 'vitest';
import { spawnEnemy } from './enemies';
import { makeStone } from './hexArray';
import {
  canCollectMagicBook,
  canUpgradeMagicBook,
  castEquippedMagicBook,
  collectMagicBookStones,
  equipMagicBook,
  getBookCooldown,
  getBookLevelMultiplier,
  isBookUnlockable,
  MAGIC_BOOKS,
  MAGIC_BOOK_MAP,
  stepEquippedMagicBooks,
  toggleMagicBookAutoCollect,
  upgradeEquippedMagicBook,
} from './magicBooks';
import { createInitialGameState } from './simulation';
import { executeMagicBookUltraSpell } from './stones';

describe('Refactored 3-Slot Pure-Elemental Magic Books (Lv1 -> Lv5)', () => {
  it('excludes General stones from ALL 18 books and enforces 2/3-stone gate before 4/5-stone books', () => {
    expect(MAGIC_BOOKS.length).toBe(18);
    for (const book of MAGIC_BOOKS) {
      expect(book.requiredStones.some((s) => (s as string) === 'general')).toBe(false);
      if (book.pattern) {
        expect(book.pattern.some((s) => (s as string) === 'general')).toBe(false);
      }
      if (book.length < 4) expect(book.distinctTypes).toBeLessThanOrEqual(2);
      else expect(book.distinctTypes).toBeLessThanOrEqual(3);
    }

    const state = createInitialGameState();
    // Wave 1 starts with 0 equipped books!
    expect(state.equippedBooks).toEqual([null, null, null]);

    state.stoneUnlocks.fire.unlocked = true;
    state.stoneUnlocks.ice.unlocked = true;
    state.stoneUnlocks.void.unlocked = true;

    const thermal = MAGIC_BOOK_MAP['thermal-shock'];
    const pyroclasm = MAGIC_BOOK_MAP['pyroclasm-tome'];
    const triForce = MAGIC_BOOK_MAP['tri-force-anchor'];

    expect(isBookUnlockable(thermal, state)).toBe(true);
    expect(isBookUnlockable(pyroclasm, state)).toBe(false);
    expect(isBookUnlockable(triForce, state)).toBe(false);

    // Equipping a 2-stone book unlocks 4/5-stone eligibility!
    expect(equipMagicBook(state, 'thermal-shock')).toBe('equipped');
    expect(isBookUnlockable(pyroclasm, state)).toBe(true);
    expect(isBookUnlockable(triForce, state)).toBe(true);
  });

  it('caps equipped books at 3 and requires replacement (resetting old progress to Lv1)', () => {
    const state = createInitialGameState();
    expect(equipMagicBook(state, 'ember-echo')).toBe('equipped');
    expect(equipMagicBook(state, 'thermal-shock')).toBe('equipped');
    expect(equipMagicBook(state, 'plasma-surge')).toBe('equipped');

    // Level up slot 0 to verify replacement wipes its progress
    state.equippedBooks[0]!.level = 3;
    state.equippedBooks[0]!.storedCharges = 2;
    state.equippedBooks[0]!.castsAtCurrentLevel = 2;

    // 4th book triggers 'needs-replace' without overwriting yet
    expect(equipMagicBook(state, 'rift-frost')).toBe('needs-replace');
    expect(state.pendingBookReplaceId).toBe('rift-frost');
    expect(state.equippedBooks[0]?.bookId).toBe('ember-echo');

    // Confirming replacement overwrites slot 0 at fresh Lv1 with 0 charges!
    expect(equipMagicBook(state, 'rift-frost', 0)).toBe('equipped');
    expect(state.pendingBookReplaceId).toBeNull();
    expect(state.equippedBooks[0]?.bookId).toBe('rift-frost');
    expect(state.equippedBooks[0]?.level).toBe(1);
    expect(state.equippedBooks[0]?.storedCharges).toBe(0);
    expect(state.equippedBooks[0]?.castsAtCurrentLevel).toBe(0);
  });

  it('collects unlocked T_Lv+ stones across towers (skipping locked 🔒 stones & lowest tier first)', () => {
    const state = createInitialGameState();
    state.towers.left.unlocked = true;
    state.towers.left.hp = state.towers.left.maxHp;
    equipMagicBook(state, 'thermal-shock'); // Fire + Ice

    // Locked Fire T2 is strictly ignored!
    state.towers.center.hex.slots = [makeStone(state, 'fire', 2, true), null, null, null, null, null];
    state.towers.left.hex.slots = [makeStone(state, 'ice', 2), null, null, null, null, null];
    expect(canCollectMagicBook(state, 0)).toBe(false);

    // Add unlocked Fire T1 and Fire T4 -> picks lowest valid Fire T1, leaving locked Fire T2 & Fire T4 intact!
    const f1 = makeStone(state, 'fire', 1, false);
    const f4 = makeStone(state, 'fire', 4, false);
    state.towers.center.hex.slots[1] = f4;
    state.towers.center.hex.slots[2] = f1;
    expect(canCollectMagicBook(state, 0)).toBe(true);
    expect(collectMagicBookStones(state, 0)).toBe(true);

    expect(state.equippedBooks[0]?.storedCharges).toBe(1);
    expect(state.towers.center.hex.slots[2]).toBeNull(); // T1 consumed
    expect(state.towers.center.hex.slots[1]?.id).toBe(f4.id); // T4 preserved
    expect(state.towers.center.hex.slots[0]?.locked).toBe(true); // Locked T2 preserved
    expect(state.towers.left.hex.slots[0]).toBeNull(); // Ice consumed
  });

  it('casts Ultra Spells with cooldown, unlocks Upgrade after 3 casts, auto-bursts stored charges at 0s CD, and enforces T_Lv+ at Lv2..Lv5', () => {
    const state = createInitialGameState();
    spawnEnemy(state, 'slime', false);
    equipMagicBook(state, 'ember-echo'); // ['fire', 'fire']
    const def = MAGIC_BOOK_MAP['ember-echo'];

    // Cast 3 times manually
    state.equippedBooks[0]!.storedCharges = 3;
    for (let k = 0; k < 3; k += 1) {
      state.equippedBooks[0]!.cooldown = 0;
      expect(castEquippedMagicBook(state, 0, executeMagicBookUltraSpell)).toBe(true);
      expect(state.equippedBooks[0]!.cooldown).toBeGreaterThan(0);
    }
    expect(canUpgradeMagicBook(state, 0)).toBe(true);

    // Store 2 more charges, then click UPGRADE -> auto-releases BOTH charges in sequence without cooldown & upgrades to Lv2!
    state.equippedBooks[0]!.storedCharges = 2;
    const castsBefore = state.stats.booksCast;
    expect(upgradeEquippedMagicBook(state, 0, executeMagicBookUltraSpell)).toBe(true);
    expect(state.equippedBooks[0]!.level).toBe(2);
    expect(state.equippedBooks[0]!.storedCharges).toBe(0);
    expect(state.equippedBooks[0]!.cooldown).toBe(0);
    // 1st charge fired immediately, 2nd fires after 0.22s burst step!
    stepEquippedMagicBooks(state, 0.25, executeMagicBookUltraSpell);
    expect(state.stats.booksCast).toBe(castsBefore + 2);

    // At Lv2, T1 stones are REJECTED — requires ALL stones at Tier >= 2!
    state.towers.center.hex.slots = [
      makeStone(state, 'fire', 1),
      makeStone(state, 'fire', 2),
      null,
      null,
      null,
      null,
    ];
    expect(canCollectMagicBook(state, 0)).toBe(false);

    state.towers.center.hex.slots[0] = makeStone(state, 'fire', 2);
    expect(canCollectMagicBook(state, 0)).toBe(true);

    // Verify higher levels have longer cooldown & stronger % multiplier up to max Lv5
    expect(getBookCooldown(def, 5)).toBeGreaterThan(getBookCooldown(def, 1));
    expect(getBookLevelMultiplier(5)).toBeGreaterThan(getBookLevelMultiplier(1));
  });

  it('supports per-book Auto-Collect in Endless Mode while respecting locked stones and 3/3 cap', () => {
    const state = createInitialGameState();
    state.isEndless = true;
    equipMagicBook(state, 'ember-echo');
    expect(toggleMagicBookAutoCollect(state, 0)).toBe(true);

    state.towers.center.hex.slots = [
      makeStone(state, 'fire', 1),
      makeStone(state, 'fire', 1),
      makeStone(state, 'fire', 1, true), // locked!
      makeStone(state, 'fire', 1),
      null,
      null,
    ];
    stepEquippedMagicBooks(state, 0.1, executeMagicBookUltraSpell);
    // Consumed the two unlocked Fire stones for 1 charge, left the locked one untouched!
    expect(state.equippedBooks[0]!.storedCharges).toBe(1);
    expect(state.towers.center.hex.slots[2]?.locked).toBe(true);
  });
});
