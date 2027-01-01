export type OfflineEventStatus = 'PENDING' | 'FAILED';

export interface QueuedLiveEvent {
  id: string;
  url: string;
  method: 'POST';
  headers: Record<string, string>;
  authUserId?: string;
  body: string;
  createdAt: string;
  attempts: number;
  status: OfflineEventStatus;
  lastError?: string;
}

export interface OfflineQueueSummary {
  pending: number;
  failed: number;
  total: number;
  lastError?: string;
}

export interface OfflineFlushResult extends OfflineQueueSummary {
  synced: number;
}

const databaseName = 'otwetiri-offline-events';
const databaseVersion = 1;
const storeName = 'live-events';
const queueUpdatedEvent = 'otwetiri-offline-queue-updated';
const eventsSyncedEvent = 'otwetiri-offline-events-synced';

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof indexedDB !== 'undefined';
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, databaseVersion);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(storeName)) {
        request.result.createObjectStore(storeName, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Offline queue database could not be opened'));
  });
}

async function getAllRecords(): Promise<QueuedLiveEvent[]> {
  if (!isBrowser()) return [];
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, 'readonly');
    const request = transaction.objectStore(storeName).getAll();
    request.onsuccess = () => resolve(request.result as QueuedLiveEvent[]);
    request.onerror = () => reject(request.error ?? new Error('Offline queue could not be read'));
    transaction.oncomplete = () => database.close();
    transaction.onerror = () => database.close();
  });
}

async function putRecord(record: QueuedLiveEvent): Promise<void> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, 'readwrite');
    transaction.objectStore(storeName).put(record);
    transaction.oncomplete = () => { database.close(); resolve(); };
    transaction.onerror = () => { database.close(); reject(transaction.error ?? new Error('Offline queue could not be updated')); };
  });
}

async function deleteRecord(id: string): Promise<void> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, 'readwrite');
    transaction.objectStore(storeName).delete(id);
    transaction.oncomplete = () => { database.close(); resolve(); };
    transaction.onerror = () => { database.close(); reject(transaction.error ?? new Error('Offline queue item could not be removed')); };
  });
}

function notifyQueueUpdated(): void {
  if (isBrowser()) window.dispatchEvent(new Event(queueUpdatedEvent));
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export async function enqueueLiveEvent(record: Omit<QueuedLiveEvent, 'createdAt' | 'attempts' | 'status'>): Promise<void> {
  if (!isBrowser()) throw new Error('Offline event queue is only available in a browser');
  await putRecord({ ...record, createdAt: new Date().toISOString(), attempts: 0, status: 'PENDING' });
  notifyQueueUpdated();
}

export async function getOfflineQueueSummary(): Promise<OfflineQueueSummary> {
  const records = await getAllRecords();
  const pending = records.filter((record) => record.status === 'PENDING').length;
  const failedRecords = records.filter((record) => record.status === 'FAILED');
  const recordsWithErrors = records.filter((record) => record.lastError);
  return { pending, failed: failedRecords.length, total: records.length, lastError: recordsWithErrors[recordsWithErrors.length - 1]?.lastError };
}

export async function getQueuedLiveEvents(): Promise<QueuedLiveEvent[]> {
  const records = await getAllRecords();
  return [...records].sort((left, right) => left.createdAt.localeCompare(right.createdAt));
}

export async function removeQueuedLiveEvent(id: string): Promise<void> {
  if (!isBrowser()) return;
  await deleteRecord(id);
  notifyQueueUpdated();
}

export async function clearFailedOfflineEvents(): Promise<void> {
  if (!isBrowser()) return;
  const records = await getAllRecords();
  await Promise.all(records.filter((record) => record.status === 'FAILED').map((record) => deleteRecord(record.id)));
  notifyQueueUpdated();
}

export async function flushOfflineEventQueue(authToken?: string | null, authUserId?: string | null): Promise<OfflineFlushResult> {
  if (!isBrowser() || !navigator.onLine) return { ...(await getOfflineQueueSummary()), synced: 0 };
  if (!authToken) return { ...(await getOfflineQueueSummary()), synced: 0 };
  const records = (await getAllRecords()).filter((record) => record.status === 'PENDING');
  let synced = 0;

  for (const record of records) {
    if (record.authUserId && record.authUserId !== authUserId) {
      await putRecord({ ...record, attempts: record.attempts + 1, status: 'FAILED', lastError: 'Sign in as the original reporter to sync this event' });
      continue;
    }
    const requestHeaders = { ...record.headers };
    delete requestHeaders.Authorization;
    delete requestHeaders.authorization;
    requestHeaders.Authorization = `Bearer ${authToken}`;
    try {
      const response = await fetch(record.url, { method: record.method, headers: requestHeaders, body: record.body });
      if (response.ok) {
        await deleteRecord(record.id);
        synced += 1;
        continue;
      }

      const responseText = await response.text().catch(() => '');
      let serverMessage = responseText.slice(0, 240) || `Server returned ${response.status}`;
      try {
        const payload = JSON.parse(responseText) as { message?: string | string[] };
        const message = Array.isArray(payload.message) ? payload.message.join(', ') : payload.message;
        if (message) serverMessage = message.slice(0, 240);
      } catch { }
      const retryable = response.status === 408 || response.status === 429 || response.status === 502 || response.status === 503 || response.status === 504;
      await putRecord({
        ...record,
        attempts: record.attempts + 1,
        status: retryable ? 'PENDING' : 'FAILED',
        lastError: serverMessage
      });
    } catch (error) {
      await putRecord({
        ...record,
        attempts: record.attempts + 1,
        status: 'PENDING',
        lastError: error instanceof Error ? error.message : 'Network unavailable'
      });
      break;
    }
  }

  const summary = await getOfflineQueueSummary();
  notifyQueueUpdated();
  if (synced > 0 && isBrowser()) window.dispatchEvent(new Event(eventsSyncedEvent));
  return { ...summary, synced };
}

export async function retryFailedOfflineEvents(authToken?: string | null, authUserId?: string | null): Promise<OfflineFlushResult> {
  const records = await getAllRecords();
  await Promise.all(records.filter((record) => record.status === 'FAILED').map((record) => putRecord({ ...record, status: 'PENDING', lastError: undefined })));
  notifyQueueUpdated();
  return flushOfflineEventQueue(authToken, authUserId);
}

export function offlineQueueUpdatedEventName(): string {
  return queueUpdatedEvent;
}

export function offlineEventsSyncedEventName(): string {
  return eventsSyncedEvent;
}
