import { LineupRole, MatchEventType, MatchPeriod } from '@prisma/client';

export const MATCH_HALF_MINUTES = 25;
export const MATCH_TOTAL_MINUTES = MATCH_HALF_MINUTES * 2;

type LineupEntry = {
  playerId: string;
  role: LineupRole;
};

type MatchEventEntry = {
  type: MatchEventType;
  playerId: string | null;
  relatedPlayerId: string | null;
  period: MatchPeriod;
  minute: number;
  addedTime: number | null;
  createdAt?: Date;
};

export function toMatchMinute(period: MatchPeriod, minute: number, addedTime = 0): number {
  const periodOffset = period === MatchPeriod.SECOND_HALF ? MATCH_HALF_MINUTES : 0;
  return periodOffset + minute + addedTime;
}

export function calculateAutomaticMinutes(
  lineups: LineupEntry[],
  events: MatchEventEntry[],
  finalMinute = MATCH_TOTAL_MINUTES
): Map<string, number> {
  const minutesByPlayer = new Map(lineups.map((lineup) => [lineup.playerId, 0]));
  const lineupPlayerIds = new Set(lineups.map((lineup) => lineup.playerId));
  const activePlayerIds = new Set(
    lineups.filter((lineup) => lineup.role === LineupRole.STARTER).map((lineup) => lineup.playerId)
  );
  const startedAt = new Map(
    lineups
      .filter((lineup) => lineup.role === LineupRole.STARTER)
      .map((lineup) => [lineup.playerId, 0])
  );

  events
    .filter((event) => (
      (event.type === MatchEventType.SUBSTITUTION && event.playerId && event.relatedPlayerId) ||
      (event.type === MatchEventType.RED_CARD && event.playerId)
    ))
    .map((event, index) => ({ event, index, matchMinute: toMatchMinute(event.period, event.minute, event.addedTime ?? 0) }))
    .sort((left, right) => {
      const minuteDifference = left.matchMinute - right.matchMinute;
      if (minuteDifference !== 0) return minuteDifference;
      const leftCreatedAt = left.event.createdAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const rightCreatedAt = right.event.createdAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
      if (leftCreatedAt !== rightCreatedAt) return leftCreatedAt - rightCreatedAt;
      return left.index - right.index;
    })
    .forEach(({ event, matchMinute }) => {
      if (event.type === MatchEventType.RED_CARD) {
        const dismissedPlayerId = event.playerId as string;
        if (!activePlayerIds.has(dismissedPlayerId)) return;
        const playerStart = startedAt.get(dismissedPlayerId);
        if (playerStart !== undefined) {
          minutesByPlayer.set(dismissedPlayerId, Math.max(0, matchMinute - playerStart));
        }
        activePlayerIds.delete(dismissedPlayerId);
        return;
      }
      const incomingPlayerId = event.playerId as string;
      const outgoingPlayerId = event.relatedPlayerId as string;
      if (!lineupPlayerIds.has(incomingPlayerId) || !lineupPlayerIds.has(outgoingPlayerId)) return;
      if (!activePlayerIds.has(outgoingPlayerId) || activePlayerIds.has(incomingPlayerId)) return;

      const outgoingStart = startedAt.get(outgoingPlayerId);
      if (outgoingStart !== undefined) {
        minutesByPlayer.set(outgoingPlayerId, Math.max(0, matchMinute - outgoingStart));
      }
      activePlayerIds.delete(outgoingPlayerId);
      activePlayerIds.add(incomingPlayerId);
      startedAt.set(incomingPlayerId, matchMinute);
    });

  const matchEndMinute = Math.max(0, finalMinute);
  activePlayerIds.forEach((playerId) => {
    const playerStart = startedAt.get(playerId);
    if (playerStart !== undefined) {
      minutesByPlayer.set(playerId, Math.max(0, matchEndMinute - playerStart));
    }
  });

  return minutesByPlayer;
}
