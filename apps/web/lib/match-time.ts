export const MATCH_HALF_MINUTES = 25;

export type MatchPeriod = 'FIRST_HALF' | 'SECOND_HALF';

export interface ParsedMatchTime {
  minute: number;
  addedTime?: number;
}

export function parseMatchTimeInput(value: string, separateAddedTime = ''): ParsedMatchTime | null {
  const match = value.trim().replace(/\s+/g, '').match(/^(\d{1,2})(?:\+(\d{1,2}))?$/);
  if (!match) return null;

  const minute = Number(match[1]);
  const inlineAddedTime = match[2] === undefined ? undefined : Number(match[2]);
  const separateAddedTimeValue = separateAddedTime.trim() === '' ? undefined : Number(separateAddedTime);
  if (separateAddedTime.trim() !== '' && !Number.isInteger(separateAddedTimeValue)) return null;
  if (inlineAddedTime !== undefined && separateAddedTimeValue !== undefined && inlineAddedTime !== separateAddedTimeValue) return null;
  if (!Number.isInteger(minute) || minute < 1 || minute > MATCH_HALF_MINUTES) return null;

  const addedTime = inlineAddedTime ?? separateAddedTimeValue;
  if (addedTime !== undefined && (!Number.isInteger(addedTime) || addedTime < 1 || addedTime > 30)) return null;
  return { minute, ...(addedTime === undefined ? {} : { addedTime }) };
}

export function toDisplayedMatchMinute(period: MatchPeriod, minute: number): number {
  return period === 'SECOND_HALF' ? MATCH_HALF_MINUTES + minute : minute;
}

export function formatMatchEventTime(period: MatchPeriod, minute: number, addedTime: number | null): string {
  const displayedMinute = toDisplayedMatchMinute(period, minute);
  return `${displayedMinute}${addedTime ? `+${addedTime}` : ''}' (${period === 'FIRST_HALF' ? '1H' : '2H'})`;
}
