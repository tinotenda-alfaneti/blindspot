import type { FastifyInstance } from 'fastify';
import {
  ENDGAME_DRILLS,
  fenOf,
  gameEnd,
  gameName,
  judgePlayout,
  lineWin,
  parseUciMove,
  positionFromFen,
  positionKey,
  replaySan,
  sanOf,
  toWhiteLine,
  type Side,
} from '@chesslab/chess-domain';
import {
  PlayoutFinishRequest,
  PlayoutMoveRequest,
  type PlayoutListResponse,
  type PlayoutMoveResponse,
} from '@chesslab/api-contracts';
import { LOCAL_USER_ID, type DB } from '@chesslab/db';
import { HttpError, validate } from '../../http.js';
import { LEVELS, type MovePlayer } from './engine.js';

const hasQueen = (fen: string, side: Side) =>
  fen.split(' ')[0]!.includes(side === 'white' ? 'Q' : 'q');
const GAME_MOVE_LIMIT = 20;

export async function playoutRoutes(
  app: FastifyInstance,
  { db, player }: { db: DB; player?: MovePlayer },
) {
  const userId = LOCAL_USER_ID;

  app.get('/playouts', async (): Promise<PlayoutListResponse> => {
    const [tally, converts, holds] = await Promise.all([
      db
        .selectFrom('playouts')
        .select([
          'ref',
          (eb) => eb.fn.countAll<string>().as('tries'),
          (eb) => eb.fn.count<string>('id').filterWhere('result', '=', 'success').as('successes'),
        ])
        .where('userId', '=', userId)
        .groupBy('ref')
        .execute(),
      // Winning positions the player went on to spoil: convert them.
      db
        .selectFrom('mistakes')
        .innerJoin('games', 'games.id', 'mistakes.gameId')
        .select([
          'mistakes.id',
          'mistakes.fenBefore',
          'mistakes.side',
          'mistakes.ply',
          'mistakes.winBefore',
          'games.id as gameId',
          'games.white',
          'games.black',
          'games.playedAt',
          'games.playerColor',
        ])
        .where('mistakes.userId', '=', userId)
        .where('mistakes.severity', '!=', 'inaccuracy')
        .where('mistakes.winBefore', '>=', 80)
        .orderBy('games.playedAt', 'desc')
        .limit(12)
        .execute(),
      // Worse, not lost, after a blunder: try to hold.
      db
        .selectFrom('mistakes')
        .innerJoin('games', 'games.id', 'mistakes.gameId')
        .innerJoin('positions', (j) =>
          j
            .onRef('positions.gameId', '=', 'mistakes.gameId')
            .onRef('positions.ply', '=', 'mistakes.ply'),
        )
        .select([
          'mistakes.id',
          'positions.fen',
          'mistakes.replyLine',
          'mistakes.side',
          'mistakes.ply',
          'mistakes.winAfter',
          'games.id as gameId',
          'games.white',
          'games.black',
          'games.playedAt',
          'games.playerColor',
        ])
        .where('mistakes.userId', '=', userId)
        .where('mistakes.severity', '!=', 'inaccuracy')
        .where('mistakes.winAfter', '>=', 12)
        .where('mistakes.winAfter', '<=', 40)
        .orderBy('games.playedAt', 'desc')
        .limit(12)
        .execute(),
    ]);
    const counts = new Map(tally.map((t) => [t.ref, t]));
    const stats = (ref: string) => ({
      tries: Number(counts.get(ref)?.tries ?? 0),
      successes: Number(counts.get(ref)?.successes ?? 0),
    });
    const name = (g: {
      white: string;
      black: string;
      playedAt: Date | null;
      playerColor: 'white' | 'black' | null;
    }) => gameName(g.white, g.black, g.playedAt, g.playerColor);

    const fromGames: PlayoutListResponse['fromGames'] = converts.map((m) => ({
      ref: m.id,
      kind: 'convert' as const,
      fen: m.fenBefore,
      side: m.side,
      goal: 'convert' as const,
      moveLimit: GAME_MOVE_LIMIT,
      gameId: m.gameId,
      gameName: name(m),
      ply: m.ply,
      playerWin: Math.round(m.winBefore),
      ...stats(m.id),
    }));
    for (const m of holds) {
      // Start after the opponent's best reply, with the player to move.
      const reply = replaySan(m.fen, m.replyLine.slice(0, 1))[0];
      if (!reply) continue;
      fromGames.push({
        ref: m.id,
        kind: 'hold',
        fen: reply.fen,
        side: m.side,
        goal: 'hold',
        moveLimit: GAME_MOVE_LIMIT,
        gameId: m.gameId,
        gameName: name(m),
        ply: m.ply + 1,
        playerWin: Math.round(m.winAfter),
        ...stats(m.id),
      });
    }
    return {
      drills: ENDGAME_DRILLS.map((d) => ({ ...d, ...stats(d.id) })),
      fromGames,
    };
  });

  app.post('/playouts/move', async (req): Promise<PlayoutMoveResponse> => {
    const body = validate(PlayoutMoveRequest, req.body);
    let pos;
    try {
      pos = positionFromFen(body.startFen);
    } catch (e) {
      throw new HttpError(400, 'VALIDATION', (e as Error).message);
    }
    const keys = [positionKey(pos)];
    for (const uci of body.moves) {
      const m = parseUciMove(pos, uci);
      if (!m) throw new HttpError(400, 'ILLEGAL_MOVE', `Illegal move ${uci}`);
      pos.play(m);
      keys.push(positionKey(pos));
    }
    const playerMoves = Math.ceil(body.moves.length / 2);
    const startedWithQueen = hasQueen(body.startFen, body.side);
    const judge = (fen: string, playerWin: number | null) =>
      judgePlayout(
        {
          goal: body.goal,
          side: body.side,
          fen,
          keys,
          playerMoves,
          moveLimit: body.moveLimit,
          playerWin,
        },
        startedWithQueen,
      );

    const afterPlayer = fenOf(pos);
    if (gameEnd(afterPlayer, keys)) {
      const v = judge(afterPlayer, null);
      return { reply: null, fen: afterPlayer, playerWin: null, verdict: toVerdict(v) };
    }
    if (!player) throw new HttpError(503, 'NO_ENGINE', 'The engine is not available.');
    let r;
    try {
      r = await player.play(afterPlayer, LEVELS[body.level]);
    } catch (e) {
      req.log.error({ err: e }, 'engine failed');
      throw new HttpError(503, 'NO_ENGINE', 'The engine could not be started.');
    }
    const engineSide: Side = body.side === 'white' ? 'black' : 'white';
    const info = r.lines[0];
    const playerWin = info ? Math.round(lineWin(toWhiteLine(info, engineSide), body.side)) : null;
    const move = r.bestmove ? parseUciMove(pos, r.bestmove) : undefined;
    if (!move) throw new HttpError(503, 'NO_ENGINE', 'The engine returned no move.');
    const san = sanOf(afterPlayer, r.bestmove!) ?? r.bestmove!;
    pos.play(move);
    keys.push(positionKey(pos));
    const fen = fenOf(pos);
    return {
      reply: { uci: r.bestmove!, san },
      fen,
      playerWin,
      verdict: toVerdict(judge(fen, playerWin)),
    };
  });

  app.post('/playouts', async (req) => {
    const body = validate(PlayoutFinishRequest, req.body);
    const row = await db
      .insertInto('playouts')
      .values({ userId, ...body })
      .returning('id')
      .executeTakeFirstOrThrow();
    return { id: row.id };
  });
}

function toVerdict(v: ReturnType<typeof judgePlayout>): PlayoutMoveResponse['verdict'] {
  return v.status === 'continue' ? { status: 'continue', reason: null } : v;
}
