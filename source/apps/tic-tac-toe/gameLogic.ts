export type Player = 'X' | 'O';
export type CellValue = Player | null;
export type Board = [
  CellValue,
  CellValue,
  CellValue,
  CellValue,
  CellValue,
  CellValue,
  CellValue,
  CellValue,
  CellValue,
];

export interface Scoreboard {
  xWins: number;
  oWins: number;
  draws: number;
}

export interface WinResult {
  winner: Player;
  line: [number, number, number];
}

export interface GameState {
  board: Board;
  currentTurn: Player;
  winResult: WinResult | null;
  isDraw: boolean;
}

export const WINNING_LINES: ReadonlyArray<[number, number, number]> = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export const INITIAL_SCOREBOARD: Scoreboard = {
  xWins: 0,
  oWins: 0,
  draws: 0,
};

export function createInitialGameState(startingPlayer: Player = 'X'): GameState {
  return {
    board: [null, null, null, null, null, null, null, null, null],
    currentTurn: startingPlayer,
    winResult: null,
    isDraw: false,
  };
}

export function detectWinner(board: Board): WinResult | null {
  for (const line of WINNING_LINES) {
    const [a, b, c] = line;
    const cell = board[a];
    if (cell && cell === board[b] && cell === board[c]) {
      return { winner: cell, line };
    }
  }
  return null;
}

export function isBoardFull(board: Board): boolean {
  return board.every((cell) => cell !== null);
}

export function makeMove(state: GameState, index: number): GameState {
  if (index < 0 || index > 8) return state;
  if (state.winResult || state.isDraw) return state;
  if (state.board[index] !== null) return state;

  const nextBoard = [...state.board] as Board;
  nextBoard[index] = state.currentTurn;

  const winResult = detectWinner(nextBoard);
  const isDraw = !winResult && isBoardFull(nextBoard);

  return {
    board: nextBoard,
    currentTurn: state.currentTurn === 'X' ? 'O' : 'X',
    winResult,
    isDraw,
  };
}
