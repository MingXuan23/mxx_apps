import { useEffect, useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import type { MiniAppProps } from '@main/core/registry/types';
import {
  createInitialGameState,
  INITIAL_SCOREBOARD,
  makeMove,
  type GameState,
  type Player,
  type Scoreboard,
} from './gameLogic';

const SCOREBOARD_KEY = 'scoreboard';

export default function TicTacToeApp({ storage }: MiniAppProps) {
  const [startingPlayer, setStartingPlayer] = useState<Player>('X');
  const [game, setGame] = useState<GameState>(() => createInitialGameState('X'));
  const [scores, setScores] = useState<Scoreboard>(INITIAL_SCOREBOARD);

  useEffect(() => {
    let active = true;
    void storage.get<Scoreboard>(SCOREBOARD_KEY).then((saved) => {
      if (active && saved) {
        setScores(saved);
      }
    });
    return () => {
      active = false;
    };
  }, [storage]);

  const persistScores = (next: Scoreboard) => {
    setScores(next);
    void storage.set(SCOREBOARD_KEY, next);
  };

  const handleCellClick = (index: number) => {
    const next = makeMove(game, index);
    if (next === game) return;
    setGame(next);

    if (next.winResult) {
      persistScores({
        ...scores,
        xWins: scores.xWins + (next.winResult.winner === 'X' ? 1 : 0),
        oWins: scores.oWins + (next.winResult.winner === 'O' ? 1 : 0),
      });
    } else if (next.isDraw) {
      persistScores({
        ...scores,
        draws: scores.draws + 1,
      });
    }
  };

  const handleNewRound = () => {
    const nextStarter: Player = startingPlayer === 'X' ? 'O' : 'X';
    setStartingPlayer(nextStarter);
    setGame(createInitialGameState(nextStarter));
  };

  const handleResetScores = () => {
    persistScores(INITIAL_SCOREBOARD);
    setStartingPlayer('X');
    setGame(createInitialGameState('X'));
  };

  const winningSet = new Set(game.winResult?.line ?? []);

  const statusText = game.winResult
    ? `Player ${game.winResult.winner} wins!`
    : game.isDraw
      ? "It's a draw!"
      : `Player ${game.currentTurn}'s turn`;

  return (
    <div className="flex h-dvh w-full flex-col items-center overflow-y-auto overscroll-contain px-4 pt-14 pb-6">
      <div className="my-auto w-full max-w-md space-y-6">
      {/* Scoreboard */}
      <div className="grid grid-cols-3 gap-3 text-center">
        <div className="rounded-2xl border border-indigo-500/20 bg-indigo-50/70 p-3 dark:bg-indigo-950/30">
          <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
            Player X
          </p>
          <p className="mt-1 text-2xl font-bold">{scores.xWins}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Draws
          </p>
          <p className="mt-1 text-2xl font-bold">{scores.draws}</p>
        </div>
        <div className="rounded-2xl border border-cyan-500/20 bg-cyan-50/70 p-3 dark:bg-cyan-950/30">
          <p className="text-xs font-semibold uppercase tracking-wide text-cyan-600 dark:text-cyan-400">
            Player O
          </p>
          <p className="mt-1 text-2xl font-bold">{scores.oWins}</p>
        </div>
      </div>

      {/* Turn / Outcome Banner */}
      <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <span className="text-sm font-semibold">{statusText}</span>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          Local 2P
        </span>
      </div>

      {/* 3x3 Board */}
      <div
        role="grid"
        aria-label="Tic-Tac-Toe board"
        className="grid grid-cols-3 gap-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        {game.board.map((cell, idx) => {
          const isWinningCell = winningSet.has(idx);
          const isFinished = Boolean(game.winResult || game.isDraw);

          return (
            <button
              key={idx}
              type="button"
              disabled={cell !== null || isFinished}
              onClick={() => handleCellClick(idx)}
              aria-label={`Cell ${idx + 1}${cell ? `, ${cell}` : ', empty'}`}
              className={`flex aspect-square items-center justify-center rounded-2xl text-4xl font-extrabold transition active:scale-95 ${
                isWinningCell
                  ? 'bg-emerald-500 text-white shadow-md shadow-emerald-500/30'
                  : cell === 'X'
                    ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-400'
                    : cell === 'O'
                      ? 'bg-cyan-50 text-cyan-600 dark:bg-cyan-950/50 dark:text-cyan-400'
                      : 'bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700/80'
              }`}
            >
              {cell}
            </button>
          );
        })}
      </div>

      {/* Controls */}
      <div className="flex gap-3">
        <button
          type="button"
          onClick={handleNewRound}
          className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500"
        >
          <RotateCcw className="h-4 w-4" />
          New Round
        </button>
        <button
          type="button"
          onClick={handleResetScores}
          className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <Trash2 className="h-4 w-4" />
          Reset Score
        </button>
      </div>
      </div>
    </div>
  );
}
