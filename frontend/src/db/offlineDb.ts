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

  constructor() {
    super('ubwiza-offline');
    this.version(1).stores({
      products: 'id, sku, category, pendingSync',
      syncQueue: '++id, idempotencyKey, status, timestamp, actionType',
      meta: 'key',
    });
  }
}

export const offlineDb = new OfflineDatabase();
