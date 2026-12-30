const SHELL_CACHE = 'otwetiri-shell-v2';
const QUEUE_DB = 'otwetiri-offline-events';
const QUEUE_DB_VERSION = 1;
const QUEUE_STORE = 'live-events';

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await cache.addAll(['/admin/live', '/manifest.webmanifest']).catch(() => undefined);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames.filter((name) => name.startsWith('otwetiri-shell-') && name !== SHELL_CACHE).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

async function networkFirst(request) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
  } catch {
    return (await cache.match(request, { ignoreSearch: true })) || (await cache.match('/admin/live')) || Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname === '/admin/live' || url.pathname.startsWith('/_next/static/')) {
    event.respondWith(networkFirst(request));
  }
});

function openQueueDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(QUEUE_DB, QUEUE_DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(QUEUE_STORE)) request.result.createObjectStore(QUEUE_STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function getQueuedEvents() {
  const database = await openQueueDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(QUEUE_STORE, 'readonly');
    const request = transaction.objectStore(QUEUE_STORE).getAll();
    request.onsuccess = () => resolve(request.result.filter((item) => item.status === 'PENDING'));
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => database.close();
  });
}

async function updateQueuedEvent(event) {
  const database = await openQueueDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(QUEUE_STORE, 'readwrite');
    transaction.objectStore(QUEUE_STORE).put(event);
    transaction.oncomplete = () => { database.close(); resolve(); };
    transaction.onerror = () => { database.close(); reject(transaction.error); };
  });
}

async function removeQueuedEvent(id) {
  const database = await openQueueDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(QUEUE_STORE, 'readwrite');
    transaction.objectStore(QUEUE_STORE).delete(id);
    transaction.oncomplete = () => { database.close(); resolve(); };
    transaction.onerror = () => { database.close(); reject(transaction.error); };
  });
}

async function notifyClients() {
  const clients = await self.clients.matchAll({ type: 'window' });
  clients.forEach((client) => client.postMessage({ type: 'OTWETIRI_OFFLINE_QUEUE_UPDATED' }));
}

async function flushQueuedEvents() {
  const events = await getQueuedEvents();
  let synced = 0;
  let shouldRetry = false;
  for (const event of events) {
    try {
      const response = await fetch(event.url, { method: event.method, headers: event.headers, body: event.body });
      if (response.ok) {
        await removeQueuedEvent(event.id);
        synced += 1;
      } else {
        const retryable = response.status === 408 || response.status === 429 || response.status >= 500;
        await updateQueuedEvent({ ...event, attempts: event.attempts + 1, status: retryable ? 'PENDING' : 'FAILED', lastError: `Server returned ${response.status}` });
        if (retryable) {
          shouldRetry = true;
          break;
        }
      }
    } catch {
      await updateQueuedEvent({ ...event, attempts: event.attempts + 1, status: 'PENDING', lastError: 'Network unavailable' });
      shouldRetry = true;
      break;
    }
  }
  await notifyClients();
  if (synced > 0) {
    const clients = await self.clients.matchAll({ type: 'window' });
    clients.forEach((client) => client.postMessage({ type: 'OTWETIRI_OFFLINE_EVENTS_SYNCED', count: synced }));
  }
  if (shouldRetry) throw new Error('Offline events remain pending and will be retried');
}

self.addEventListener('sync', (event) => {
  if (event.tag === 'otwetiri-live-event-sync') event.waitUntil(flushQueuedEvents());
});
