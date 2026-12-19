import {
  criticalMoments,
  timeUse,
  moveTimes,
  type CriticalMoment,
  type EngineLine,
  type Side,
  type TimeUse,
} from '@blindspot/chess-domain';
import type { DB } from '@blindspot/db';

export interface GameCoachData {
  gameId: string;
  pgn: string;
  /** The player's stored notes by ply (null: use the PGN's comments). */
  notes: Record<string, string> | null;
  player: Side | null;
  analysed: boolean;
  critical: CriticalMoment[];
  moveTimes: { ply: number; ms: number }[];
  timeUse: TimeUse | null;
  /** Plies of the player's mistakes and blunders. */
  mistakes: number[];
}

/** Critical moments and clock use for one game (from the latest finished analysis). */
export async function gameCoachData(
  db: DB,
  userId: string,
  gameId: string,
): Promise<GameCoachData | null> {
  const game = await db
    .selectFrom('games')
    .select(['id', 'pgn', 'notes', 'playerColor', 'timeControl', 'startFen', 'plies'])
    .where('id', '=', gameId)
    .where('userId', '=', userId)
    .executeTakeFirst();
  if (!game) return null;
  const [positions, analysis] = await Promise.all([
    db
      .selectFrom('positions')
      .select(['ply', 'fen', 'moveUci', 'clockMs'])
      .where('gameId', '=', gameId)
      .orderBy('ply')
      .execute(),
    db
      .selectFrom('analyses')
      .select('id')
      .where('gameId', '=', gameId)
      .where('status', '=', 'done')
      .orderBy('finishedAt', 'desc')
      .limit(1)
      .executeTakeFirst(),
  ]);
  const player = game.playerColor;
  const times = moveTimes(positions, game.timeControl);
  const mine = (ply: number) => {
    const before = positions[ply - 1];
    return !!before && (before.fen.split(' ')[1] === 'w') === (player === 'white');
  };
  const moveTimesOut = player
    ? [...times.entries()].filter(([ply]) => mine(ply)).map(([ply, ms]) => ({ ply, ms }))
    : [];

  if (!analysis || !player) {
    return {
      gameId,
      pgn: game.pgn,
      notes: game.notes,
      player,
      analysed: !!analysis,
      critical: [],
      moveTimes: moveTimesOut,
      timeUse: null,
      mistakes: [],
    };
  }
  const [evalRows, mistakeRows] = await Promise.all([
    db
      .selectFrom('positionEvals')
      .select(['ply', 'lines'])
      .where('analysisId', '=', analysis.id)
      .execute(),
    db
      .selectFrom('mistakes')
      .select('ply')
      .where('analysisId', '=', analysis.id)
      .where('severity', '!=', 'inaccuracy')
      .execute(),
  ]);
  const evals = new Map<number, EngineLine[]>(evalRows.map((e) => [e.ply, e.lines]));
  const mistakes = mistakeRows.map((m) => m.ply);
  const critical = criticalMoments({
    evals,
    player,
    plies: game.plies,
    firstMover: game.startFen.split(' ')[1] === 'b' ? 'black' : 'white',
    mistakes,
  });
  return {
    gameId,
    pgn: game.pgn,
    notes: game.notes,
    player,
    analysed: true,
    critical,
    moveTimes: moveTimesOut,
    timeUse: moveTimesOut.length
      ? timeUse(
          positions,
          game.timeControl,
          player,
          critical.map((c) => c.ply),
          mistakes,
        )
      : null,
    mistakes,
  };
}
