import Dexie, { type Table } from 'dexie';

/** Cached mirror of the backend Product row (camelCase, as returned by /api/state). */
export interface CachedProduct {
  id: number;
  name: string;
  sku: string;
  category: string;
  size: string;
  color: string;
  costPrice: number;
  sellingPrice: number;
  stockQuantity: number;
  lowStockThreshold: number;
  imageUrl: string;
  daysSinceLastSale: number;
  createdAt?: string;
  /** true while the row only exists locally and has not been synced yet */
  pendingSync?: boolean;
}

export type SyncActionType = 'CREATE_SALE' | 'ADJUST_STOCK' | 'CREATE_PRODUCT' | 'UPDATE_PRODUCT';

export type SyncStatus = 'pending' | 'failed';

export interface SyncQueueItem {
  id?: number;
  idempotencyKey: string;
  actionType: SyncActionType;
  payload: any;
  timestamp: number;
  status: SyncStatus;
  error?: string;
}

interface CachedMeta {
  key: string;
  value: any;
}

class OfflineDatabase extends Dexie {
  products!: Table<CachedProduct, number>;
  syncQueue!: Table<SyncQueueItem, number>;
  meta!: Table<CachedMeta, string>;

  constructor(boutiqueSlug: string) {
    // Scope the DB name per boutique so switching accounts on the same device
    // never leaks one boutique's cached data to another.
    super(`ubwiza-offline-${boutiqueSlug || 'default'}`);
    this.version(1).stores({
      products: 'id, sku, category, pendingSync',
      syncQueue: '++id, idempotencyKey, status, timestamp, actionType',
      meta: 'key',
    });
  }
}

// Lazy singleton — created once per slug, recreated if the slug changes
// (e.g. user logs out and a different boutique logs in on the same tab).
let _db: OfflineDatabase | null = null;
let _dbSlug = '';

export function getOfflineDb(slug = ''): OfflineDatabase {
  if (!_db || _dbSlug !== slug) {
    _db = new OfflineDatabase(slug);
    _dbSlug = slug;
  }
  return _db;
}

/** Call after login/logout so the next getOfflineDb() call rebuilds with the new slug. */
export function resetOfflineDb() { _db = null; _dbSlug = ''; }

/** Convenience: set the active slug globally so the proxy object below stays in sync. */
export function setActiveSlug(slug: string) {
  if (slug !== _dbSlug) { _db = null; _dbSlug = slug; }
}

// Convenience export used throughout offlineApi.ts before a slug is known.
// Once login resolves, offlineApi.ts calls setOfflineSlug().
export const offlineDb = {
  get products() { return getOfflineDb(_dbSlug).products; },
  get syncQueue() { return getOfflineDb(_dbSlug).syncQueue; },
  get meta()     { return getOfflineDb(_dbSlug).meta; },
  transaction(...args: Parameters<Dexie['transaction']>) {
    return (getOfflineDb(_dbSlug) as any).transaction(...args);
  },
};
