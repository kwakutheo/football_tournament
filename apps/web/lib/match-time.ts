export const MATCH_HALF_MINUTES = 25;

export type MatchPeriod = 'FIRST_HALF' | 'SECOND_HALF';

export function toDisplayedMatchMinute(period: MatchPeriod, minute: number): number {
  return period === 'SECOND_HALF' ? MATCH_HALF_MINUTES + minute : minute;
}

export function formatMatchEventTime(period: MatchPeriod, minute: number, addedTime: number | null): string {
  const displayedMinute = toDisplayedMatchMinute(period, minute);
  return `${displayedMinute}${addedTime ? `+${addedTime}` : ''}' (${period === 'FIRST_HALF' ? '1H' : '2H'})`;
}
