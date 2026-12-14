import type { FastifyInstance } from 'fastify';
import {
  cctvFacts,
  gameName,
  gradeAttempt,
  gradeCctv,
  IllegalCctvMove,
  sanLine,
  type CctvListResult,
} from '@chesslab/chess-domain';
import {
  CCTV_TARGET_MS,
  CctvAttemptRequest,
  type CctvAttemptResponse,
  type CctvNextResponse,
} from '@chesslab/api-contracts';
import { LOCAL_USER_ID, type DB } from '@chesslab/db';
import { HttpError, notFound, validate } from '../../http.js';
import { gameMoveSan } from '../training/repository.js';
import { cctvExercise, engineLines, lastMoveInto, nextCctvExercise } from './repository.js';

const san1 = (fen: string, uci: string) => sanLine(fen, [uci], 1)[0] ?? uci;

export async function cctvRoutes(app: FastifyInstance, { db }: { db: DB }) {
  app.get('/cctv/next', async (): Promise<CctvNextResponse> => {
    const ex = await nextCctvExercise(db, LOCAL_USER_ID);
    if (!ex) return { position: null };
    const last = await lastMoveInto(db, ex.gameId, ex.ply);
    if (!last) return { position: null };
    return {
      position: {
        exerciseId: ex.id,
        fen: ex.fen,
        prevFen: last.prevFen,
        lastMove: { uci: last.lastMoveUci, san: san1(last.prevFen, last.lastMoveUci) },
        sideToMove: ex.sideToMove,
        gameName: gameName(ex.white, ex.black, ex.playedAt, ex.playerColor),
        playedAt: ex.playedAt?.toISOString() ?? null,
        gameId: ex.gameId,
        ply: ex.ply,
        attemptsBefore: Number(ex.attempts ?? 0),
      },
    };
  });

  // Grade a full run: Checks, Captures, Threats from the board, Vulnerabilities for the chosen
  // move, and only then the engine's view of the position.
  app.post('/cctv/attempts', async (req): Promise<CctvAttemptResponse> => {
    const body = validate(CctvAttemptRequest, req.body);
    const ex = await cctvExercise(db, LOCAL_USER_ID, body.exerciseId);
    if (!ex) throw notFound('Exercise');

    const facts = cctvFacts(ex.fen);
    let g;
    try {
      g = gradeCctv(ex.fen, facts, body);
    } catch (err) {
      if (err instanceof IllegalCctvMove) throw new HttpError(400, 'ILLEGAL_MOVE', err.message);
      throw err;
    }
    const moveGrade = gradeAttempt(ex, body.move)!.grade;
    const lines = await engineLines(db, ex.gameId, ex.ply - 1);

    await db
      .insertInto('cctvAttempts')
      .values({
        userId: LOCAL_USER_ID,
        exerciseId: ex.id,
        version: 2,
        answer: JSON.stringify({
          checks: body.checks,
          captures: body.captures,
          threats: body.threats,
          move: body.move,
          claimsSafe: body.claimsSafe,
          vulnerable: body.vulnerable,
        }),
        checksOk: g.checks.ok,
        capturesOk: g.captures.ok,
        threatsOk: g.threats.ok,
        safeMove: g.safeMove,
        vulnAware: g.vulnAware,
        decisionReasonable: moveGrade !== 'incorrect',
        moveUci: body.move,
        timeMs: body.timeMs,
      })
      .execute();

    const named = (r: CctvListResult) => {
      const s = (u: string) => ({ uci: u, san: san1(ex.fen, u) });
      return { found: r.found.map(s), missed: r.missed.map(s), wrong: r.wrong.map(s), ok: r.ok };
    };
    return {
      result: {
        checks: named(g.checks),
        captures: named(g.captures),
        threats: named(g.threats),
        safeMove: g.safeMove,
        vulnAware: g.vulnAware,
        moveGrade,
      },
      facts,
      vulnerabilities: g.vulnerabilities,
      moveSan: g.moveSan,
      best: { uci: ex.bestUci, san: ex.bestSan },
      acceptableSan: ex.acceptableUci.filter((u) => u !== ex.bestUci).map((u) => san1(ex.fen, u)),
      lines: lines.map((pv) => sanLine(ex.fen, pv, 8)),
      explanation: ex.explanation,
      gameMoveSan: await gameMoveSan(db, ex.gameId, ex.ply),
      timeMs: body.timeMs,
      targetMs: CCTV_TARGET_MS,
    };
  });
}
