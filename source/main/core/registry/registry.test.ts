import { describe, expect, it } from 'vitest';
import { getAllApps, getAppById, getAppsByCategory } from './registry';

describe('Mini-App Registry', () => {
  it('registers unique mini-app IDs', () => {
    const apps = getAllApps();
    expect(apps.length).toBeGreaterThan(0);
    const ids = new Set(apps.map((a) => a.id));
    expect(ids.size).toBe(apps.length);
  });

  it('finds the tic-tac-toe starter template by id', () => {
    const ttt = getAppById('tic-tac-toe');
    expect(ttt).toBeDefined();
    expect(ttt?.name).toBe('Tic-Tac-Toe');
    expect(ttt?.category).toBe('game');
  });

  it('filters apps by category', () => {
    const games = getAppsByCategory('game');
    expect(games.some((g) => g.id === 'tic-tac-toe')).toBe(true);
    expect(getAppsByCategory('all').length).toBe(getAllApps().length);
  });
});
