import type { FastifyInstance } from 'fastify';
import {
  cctvTruth,
  gradeCctv,
  IllegalCctvMove,
  sanLine,
  type CctvTruth,
  gameName,
} from '@chesslab/chess-domain';
import {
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
    const truth: CctvTruth | null = last ? cctvTruth(last.prevFen, last.lastMoveUci, ex.fen) : null;
    if (!last || !truth) return { position: null };
    return {
      position: {
        exerciseId: ex.id,
        fen: ex.fen,
        prevFen: last.prevFen,
        lastMove: truth.lastMove,
        sideToMove: ex.sideToMove,
        gameName: gameName(ex.white, ex.black, ex.playedAt, ex.playerColor),
        playedAt: ex.playedAt?.toISOString() ?? null,
        gameId: ex.gameId,
        ply: ex.ply,
        attemptsBefore: Number(ex.attempts ?? 0),
      },
    };
  });

  app.post('/cctv/attempts', async (req): Promise<CctvAttemptResponse> => {
    const body = validate(CctvAttemptRequest, req.body);
    const ex = await cctvExercise(db, LOCAL_USER_ID, body.exerciseId);
    if (!ex) throw notFound('Exercise');
    const last = await lastMoveInto(db, ex.gameId, ex.ply);
    const truth = last && cctvTruth(last.prevFen, last.lastMoveUci, ex.fen);
    if (!truth) throw notFound('Exercise position');
    const lines = await engineLines(db, ex.gameId, ex.ply - 1);

    let result;
    try {
      result = gradeCctv(
        truth,
        { fen: ex.fen, bestUci: ex.bestUci, acceptableUci: ex.acceptableUci, lines },
        body,
      );
    } catch (err) {
      if (err instanceof IllegalCctvMove) throw new HttpError(400, 'ILLEGAL_MOVE', err.message);
      throw err;
    }

    await db
      .insertInto('cctvAttempts')
      .values({
        userId: LOCAL_USER_ID,
        exerciseId: ex.id,
        answer: JSON.stringify({
          observed: body.observed,
          threatened: body.threatened,
          mateThreat: body.mateThreat,
          candidates: body.candidates,
          move: body.move,
          reply: body.reply,
        }),
        observed: result.observed,
        threatIdentified: result.threatIdentified,
        hangingRecognised: result.hangingRecognised,
        candidatesRelevant: result.candidatesRelevant,
        decisionReasonable: result.decisionReasonable,
        replyAnticipated: result.replyAnticipated,
        moveUci: body.move,
        timeMs: body.timeMs,
      })
      .execute();

    const afterMove = sanLine(ex.fen, [body.move, ...(body.reply ? [body.reply] : [])], 2);
    return {
      result: {
        observed: result.observed,
        threatIdentified: result.threatIdentified,
        hangingRecognised: result.hangingRecognised,
        candidatesRelevant: result.candidatesRelevant,
        decisionReasonable: result.decisionReasonable,
        replyAnticipated: result.replyAnticipated,
        moveGrade: result.moveGrade,
      },
      truth,
      moveSan: result.moveSan,
      candidatesSan: body.candidates.map((c) => san1(ex.fen, c)),
      replySan: body.reply ? (afterMove[1] ?? body.reply) : null,
      expectedReply: result.expectedReply,
      best: { uci: ex.bestUci, san: ex.bestSan },
      acceptableSan: ex.acceptableUci.filter((u) => u !== ex.bestUci).map((u) => san1(ex.fen, u)),
      lines: lines.map((pv) => sanLine(ex.fen, pv, 8)),
      explanation: ex.explanation,
      gameMoveSan: await gameMoveSan(db, ex.gameId, ex.ply),
    };
  });
}
