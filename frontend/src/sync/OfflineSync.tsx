import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { offlineDb } from '../db/offlineDb';
import { SYNC_COMPLETE_EVENT, apiBaseUrl, currentUser } from '../api/offlineApi';

export interface OfflineSyncState {
  online: boolean;
  syncing: boolean;
  pendingCount: number;
  lastSyncAt: number | null;
  flush: () => Promise<void>;
}

const OfflineSyncContext = createContext<OfflineSyncState | null>(null);

export function OfflineSyncProvider({ children }: { children: React.ReactNode }) {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [syncing, setSyncing] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const runningRef = useRef(false);

  const refreshPendingCount = useCallback(async () => {
    try {
      setPendingCount(await offlineDb.syncQueue.count());
    } catch {
      setPendingCount(0);
    }
  }, []);

  const flush = useCallback(async () => {
    if (runningRef.current || !navigator.onLine) return;
    const queued = await offlineDb.syncQueue.toArray();
    if (!queued.length) {
      setPendingCount(0);
      return;
    }
    runningRef.current = true;
    setSyncing(true);
    try {
      const operations = queued
        .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0))
        .map((item) => ({
          idempotencyKey: item.idempotencyKey,
          actionType: item.actionType,
          payload: item.payload,
          timestamp: item.timestamp,
          status: 'pending',
        }));
      const user = currentUser();
      const response = await fetch(apiBaseUrl + '/api/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(user?.token ? { Authorization: `Bearer ${user.token}` } : {}),
        },
        body: JSON.stringify({ operations }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Sync failed');
      const syncedKeys: string[] = (Array.isArray(data.synced) ? data.synced : [])
        .map((entry: any) => (typeof entry === 'string' ? entry : entry?.idempotencyKey))
        .filter(Boolean);
      const failedKeys = new Set(
        (Array.isArray(data.failed) ? data.failed : [])
          .map((entry: any) => entry?.idempotencyKey)
          .filter(Boolean),
      );
      if (syncedKeys.length) {
        await offlineDb.syncQueue.where('idempotencyKey').anyOf(syncedKeys).delete();
      }
      if (failedKeys.size) {
        // Keep failures queued (marked) so they retry on the next trigger.
        await offlineDb.syncQueue.where('idempotencyKey').anyOf([...failedKeys]).modify({ status: 'failed' });
      }
      setLastSyncAt(Date.now());
      if (syncedKeys.length && typeof window !== 'undefined') {
        window.dispatchEvent(new Event(SYNC_COMPLETE_EVENT));
      }
    } catch {
      /* stay queued; retried on the next online event or interval tick */
    } finally {
      runningRef.current = false;
      setSyncing(false);
      await refreshPendingCount();
    }
  }, [refreshPendingCount]);

  useEffect(() => {
    void refreshPendingCount();
    const goOnline = () => {
      setOnline(true);
      void flush();
    };
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    if (navigator.onLine) void flush(); // startup sync when already online
    const timer = window.setInterval(() => {
      if (navigator.onLine) void flush();
    }, 60000);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
      window.clearInterval(timer);
    };
  }, [flush, refreshPendingCount]);

  return (
    <OfflineSyncContext.Provider value={{ online, syncing, pendingCount, lastSyncAt, flush }}>
      {children}
    </OfflineSyncContext.Provider>
  );
}

export function useOfflineSync(): OfflineSyncState {
  const context = useContext(OfflineSyncContext);
  if (!context) throw new Error('useOfflineSync must be used inside <OfflineSyncProvider>');
  return context;
}

export function SyncStatusIndicator({ compact = false }: { compact?: boolean }) {
  const { online, syncing, pendingCount } = useOfflineSync();
  const label = !online
    ? 'Offline · Saving Locally'
    : syncing
      ? (pendingCount > 0 ? `Syncing (${pendingCount} pending)` : 'Syncing…')
      : pendingCount > 0
        ? `${pendingCount} pending sync`
        : 'Online';
  const tone = !online || pendingCount > 0
    ? 'bg-amber-50 text-amber-700 border-amber-200'
    : 'bg-emerald-50 text-emerald-700 border-emerald-200';
  return (
    <div
      className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${tone}`}
      role="status"
      title={`Connection status: ${label}`}
    >
      {syncing ? <RefreshCw size={13} className="animate-spin" /> : online ? <Wifi size={13} /> : <WifiOff size={13} />}
      {!compact && <span>{label}</span>}
    </div>
  );
}
