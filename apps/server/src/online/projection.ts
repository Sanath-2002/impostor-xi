import type { PrivateSnapshot, PublicSnapshot } from '@impostor/shared';
import type { Member, Room } from './model.ts';

export function publicSnapshot(room: Room, now: number): PublicSnapshot {
  const { game, code, version, hostId } = room;
  const { round, phase } = game;

  const snapshot: PublicSnapshot = {
    code, hostId, phase, version, settings: { ...game.settings },
    players: Array.from(room.members.values(), (member) => ({
      id: member.id, name: member.name, connected: member.socketId !== null, score: game.scores.get(member.id) ?? 0,
    })),
    roundId: round?.id ?? null,
    roundPlayerIds: round ? [...round.orderedPlayerIds].sort() : [],
    deadlineAt: round?.deadlineAt ?? null,
    serverNow: now,
    turnPlayerId: phase === 'CLUES' ? round.orderedPlayerIds[round.turnIndex]! : null,
    clues: round?.clues.map(({ playerId, text }) => ({ playerId, text })) ?? [],
    readyCount: round?.readyIds.size ?? 0,
    voteCount: round?.votes.size ?? 0,
    abortReason: game.abortReason,
  };

  if (game.phase === 'RESULTS') {
    const { impostorId, footballer, votes, outcome, orderedPlayerIds } = game.round;
    snapshot.result = {
      answer: footballer.name, impostorId, winner: outcome.winner, reason: outcome.reason,
      roster: orderedPlayerIds.map((id) => ({ id, name: room.roster.get(id)! })),
      votes: orderedPlayerIds.map((playerId) => ({
        playerId, submitted: votes.has(playerId), targetId: votes.get(playerId) ?? null,
      })),
      points: orderedPlayerIds.map((playerId) => {
        const points = outcome.points.get(playerId);
        return { playerId, points: points === 1 || points === 2 ? points : 0 };
      }),
    };
  }

  return snapshot;
}

export function privateSnapshot(room: Room, member: Member, publicView: PublicSnapshot): PrivateSnapshot {
  const { round } = room.game;
  const selfId = member.id;
  const role = round?.orderedPlayerIds.includes(selfId)
    ? (round.impostorId === selfId ? 'impostor' : 'innocent')
    : null;
  return {
    ...publicView, selfId, role,
    ...(role === 'innocent' && round && room.game.phase !== 'RESULTS' ? { footballer: round.footballer.name } : {}),
    ready: round?.readyIds.has(selfId) ?? false,
    vote: { submitted: round?.votes.has(selfId) ?? false, targetId: round?.votes.get(selfId) ?? null },
  };
}
