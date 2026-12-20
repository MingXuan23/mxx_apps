import { describe, expect, it } from 'vitest';
import { createInitialGameState, makeMove } from './gameLogic';

describe('Tic-Tac-Toe gameLogic', () => {
  it('switches turns and places marks on valid moves', () => {
    let state = createInitialGameState('X');
    state = makeMove(state, 0);
    expect(state.board[0]).toBe('X');
    expect(state.currentTurn).toBe('O');

    state = makeMove(state, 4);
    expect(state.board[4]).toBe('O');
    expect(state.currentTurn).toBe('X');
  });

  it('ignores moves on occupied cells or out-of-range indices', () => {
    const first = makeMove(createInitialGameState('X'), 0);
    expect(makeMove(first, 0)).toBe(first);
    expect(makeMove(first, -1)).toBe(first);
    expect(makeMove(first, 9)).toBe(first);
  });

  it('detects a winning row and stops further moves', () => {
    let state = createInitialGameState('X');
    state = makeMove(state, 0); // X
    state = makeMove(state, 3); // O
    state = makeMove(state, 1); // X
    state = makeMove(state, 4); // O
    state = makeMove(state, 2); // X wins top row

    expect(state.winResult).toEqual({ winner: 'X', line: [0, 1, 2] });
    expect(state.isDraw).toBe(false);

    // Further moves after win are ignored
    expect(makeMove(state, 8)).toBe(state);
  });

  it('detects a diagonal win', () => {
    let state = createInitialGameState('O');
    state = makeMove(state, 0); // O
    state = makeMove(state, 1); // X
    state = makeMove(state, 4); // O
    state = makeMove(state, 2); // X
    state = makeMove(state, 8); // O wins diagonal

    expect(state.winResult).toEqual({ winner: 'O', line: [0, 4, 8] });
  });

  it('detects a draw when board is full with no winner', () => {
    let state = createInitialGameState('X');
    const moves = [0, 1, 2, 4, 3, 5, 7, 6, 8];
    for (const m of moves) {
      state = makeMove(state, m);
    }

    expect(state.winResult).toBeNull();
    expect(state.isDraw).toBe(true);
  });
});
