'use client';

import { useEffect } from 'react';

export function PwaRegister() {
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
      const handleMessage = (event: MessageEvent<{ type?: string }>) => {
        if (event.data?.type === 'OTWETIRI_OFFLINE_QUEUE_UPDATED') window.dispatchEvent(new Event('otwetiri-offline-queue-updated'));
        if (event.data?.type === 'OTWETIRI_OFFLINE_EVENTS_SYNCED') window.dispatchEvent(new Event('otwetiri-offline-events-synced'));
      };
      navigator.serviceWorker.addEventListener('message', handleMessage);
      return () => navigator.serviceWorker.removeEventListener('message', handleMessage);
    }
  }, []);

  return null;
}
