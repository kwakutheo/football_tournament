import { createIdempotencyKey, enqueueLiveEvent } from './offline-event-queue';

const configuredApiBaseUrl = process.env.NEXT_PUBLIC_API_URL;

export interface StoredAuthUser {
  sub: string;
  username: string;
  fullName: string;
  roles: string[];
}

export interface TournamentOption {
  id: string;
  name: string;
  seasonLabel?: string | null;
  status?: string;
}

const selectedTournamentStorageKey = 'otwetiri_tournament_id';

export function getApiBaseUrl(): string {
  if (configuredApiBaseUrl) return configuredApiBaseUrl;
  if (typeof window !== 'undefined') {
    return `${window.location.protocol}//${window.location.hostname}:4002/api/v1`;
  }
  return 'http://localhost:4002/api/v1';
}

export function getStoredAuthToken(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }
  return window.localStorage.getItem('otwetiri_access_token');
}

function clearStoredAuth(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem('otwetiri_access_token');
  window.localStorage.removeItem('otwetiri_auth_user');
  window.localStorage.removeItem(selectedTournamentStorageKey);
}

function handleUnauthorizedResponse(): void {
  if (typeof window === 'undefined') return;
  clearStoredAuth();
  if (!window.location.pathname.startsWith('/login')) window.location.assign('/login');
}

export function getStoredAuthUser(): StoredAuthUser | null {
  if (typeof window === 'undefined') return null;
  const stored = window.localStorage.getItem('otwetiri_auth_user');
  if (!stored) return null;
  try {
    return JSON.parse(stored) as StoredAuthUser;
  } catch {
    return null;
  }
}

export function getPreferredTournamentId(tournaments: Array<{ id: string; status?: string }>): string | null {
  if (tournaments.length === 0) return null;
  if (typeof window !== 'undefined') {
    const storedId = window.localStorage.getItem(selectedTournamentStorageKey);
    if (storedId && tournaments.some((tournament) => tournament.id === storedId)) return storedId;
  }
  const activeTournament = tournaments.find((tournament) => tournament.status === 'ACTIVE');
  const preferredId = activeTournament?.id ?? tournaments[0]?.id ?? null;
  if (preferredId && typeof window !== 'undefined') window.localStorage.setItem(selectedTournamentStorageKey, preferredId);
  return preferredId;
}

export function setSelectedTournamentId(tournamentId: string): void {
  if (typeof window !== 'undefined') window.localStorage.setItem(selectedTournamentStorageKey, tournamentId);
}

export function getPublicTournamentId(tournaments: Array<{ id: string; status?: string }>): string | null {
  return tournaments.find((tournament) => tournament.status === 'ACTIVE')?.id ?? tournaments[0]?.id ?? null;
}

export class OfflineQueuedError extends Error {
  readonly queued = true;

  constructor() {
    super('Event saved on this device. It will sync automatically when the connection returns.');
    this.name = 'OfflineQueuedError';
  }
}

export class OfflineQueueUnavailableError extends Error {
  constructor() {
    super('The event could not be sent and could not be saved for offline sync. Please try again.');
    this.name = 'OfflineQueueUnavailableError';
  }
}

function isQueueableLiveEvent(path: string, init?: RequestInit): boolean {
  return (init?.method ?? 'GET').toUpperCase() === 'POST' && /\/fixtures\/[^/]+\/events$/.test(path);
}

function isBrowserNetworkFailure(error: unknown): boolean {
  return error instanceof TypeError || (error instanceof Error && error.name === 'NetworkError');
}

function isRetryableServerUnavailable(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

async function queueLiveEventOrThrow(headers: Headers, path: string, init?: RequestInit): Promise<never> {
  try {
    const queueHeaders = Object.fromEntries(headers.entries());
    delete queueHeaders.authorization;
    await enqueueLiveEvent({
      id: headers.get('Idempotency-Key')!,
      url: `${getApiBaseUrl()}${path}`,
      method: 'POST',
      headers: queueHeaders,
      authUserId: getStoredAuthUser()?.sub,
      body: typeof init?.body === 'string' ? init.body : ''
    });
  } catch {
    throw new OfflineQueueUnavailableError();
  }
  throw new OfflineQueuedError();
}

export async function apiRequest<T>(path: string, init?: RequestInit, token?: string | null): Promise<T> {
  const authToken = token ?? getStoredAuthToken();
  const queueable = typeof window !== 'undefined' && isQueueableLiveEvent(path, init);
  const headers = new Headers(init?.headers);
  headers.set('Content-Type', 'application/json');
  if (authToken) headers.set('Authorization', `Bearer ${authToken}`);
  if (queueable && !headers.has('Idempotency-Key')) headers.set('Idempotency-Key', createIdempotencyKey());
  const request = { ...init, headers };

  let response: Response;
  try {
    response = await fetch(`${getApiBaseUrl()}${path}`, request);
  } catch (error) {
    if (queueable && isBrowserNetworkFailure(error)) {
      return queueLiveEventOrThrow(headers, path, init);
    }
    throw error;
  }

  if (queueable && isRetryableServerUnavailable(response.status)) {
    return queueLiveEventOrThrow(headers, path, init);
  }

  if (!response.ok) {
    if (response.status === 401) handleUnauthorizedResponse();
    const payload = await response.json().catch(() => null) as { message?: string | string[] } | null;
    const message = Array.isArray(payload?.message) ? payload.message.join(', ') : payload?.message;
    throw new Error(message || `API request failed with status ${response.status}`);
  }

  return response.json() as Promise<T>;
}

export async function downloadApiFile(path: string, filename: string, token?: string | null): Promise<void> {
  const authToken = token ?? getStoredAuthToken();
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    headers: authToken ? { Authorization: `Bearer ${authToken}` } : {}
  });
  if (!response.ok) {
    throw new Error(`API download failed with status ${response.status}`);
  }
  const blob = await response.blob();
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}
