import { v4 as uuidv4 } from 'uuid';
import { offlineDb, type CachedProduct, type SyncActionType, type SyncQueueItem } from '../db/offlineDb';
import { apiBaseUrl } from './config';

export { apiBaseUrl };
export const STATE_CACHE_KEY = 'state';
export const SYNC_COMPLETE_EVENT = 'ubwiza:sync-complete';

/** Call after login so the offline DB switches to the right boutique scope. */
export function setActiveBoutiqueSlug(slug: string) {
  import('../db/offlineDb').then(({ setActiveSlug }) => setActiveSlug(slug));
}

export function currentUser(): any {
  try {
    return JSON.parse(sessionStorage.getItem('user') || 'null');
  } catch {
    return null;
  }
}

/** fetch() failures surface as TypeError; treat those (and similar messages) as "no network". */
export function isNetworkOfflineError(error: any): boolean {
  return error instanceof TypeError ||
    (typeof error?.message === 'string' && /fetch|network|offline|failed to/i.test(error.message));
}

async function requestJson(path: string, body: any, method: string, onUnauthorized: () => void) {
  const user = currentUser();
  const response = await fetch(apiBaseUrl + '/api' + path, {
    method: body && method === 'GET' ? 'POST' : method,
    headers: {
      'Content-Type': 'application/json',
      ...(user?.token ? { Authorization: `Bearer ${user.token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && user) onUnauthorized();
  if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Server error');
  return data;
}

export async function cacheServerState(state: any): Promise<void> {
  if (!state || typeof state !== 'object') return;
  const products: CachedProduct[] = Array.isArray(state.products)
    ? state.products.filter((p: any) => typeof p?.id === 'number')
    : [];
  await offlineDb.transaction('rw', offlineDb.meta, offlineDb.products, async () => {
    await offlineDb.meta.put({ key: STATE_CACHE_KEY, value: state });
    await offlineDb.products.clear();
    await offlineDb.products.bulkPut(products);
  });
}

/** Rebuild an /api/state-shaped payload from IndexedDB, including pending offline edits. */
export async function readCachedState(): Promise<any | null> {
  const cached = await offlineDb.meta.get(STATE_CACHE_KEY);
  const rows = await offlineDb.products.toArray();
  if (!cached && !rows.length) return null;
  const state = { ...(cached?.value || {}) };
  state.products = rows.slice().sort((a: any, b: any) =>
    (Number(b.pendingSync || 0) - Number(a.pendingSync || 0)) || (b.id - a.id));
  return state;
}

async function replaceProducts(rows: CachedProduct[]): Promise<void> {
  await offlineDb.transaction('rw', offlineDb.meta, offlineDb.products, async () => {
    await offlineDb.products.clear();
    await offlineDb.products.bulkPut(rows);
    const cached = await offlineDb.meta.get(STATE_CACHE_KEY);
    if (cached) {
      await offlineDb.meta.put({ key: STATE_CACHE_KEY, value: { ...(cached.value || {}), products: rows } });
    }
  });
}

async function mutateProducts(mutate: (rows: CachedProduct[]) => CachedProduct[]): Promise<void> {
  const rows = await offlineDb.products.toArray();
  await replaceProducts(mutate(rows));
}

async function appendPendingTransaction(transaction: any): Promise<void> {
  const cached = await offlineDb.meta.get(STATE_CACHE_KEY);
  if (!cached) return;
  const state = cached.value || {};
  const transactions = Array.isArray(state.transactions) ? state.transactions : [];
  await offlineDb.meta.put({
    key: STATE_CACHE_KEY,
    value: { ...state, transactions: [transaction, ...transactions] },
  });
}

const numberOr = (value: any, fallback = 0) => (Number.isFinite(Number(value)) ? Number(value) : fallback);

async function applyOfflineSale(payload: any, idempotencyKey: string) {
  const items: any[] = Array.isArray(payload?.items) ? payload.items : [];
  const rows = await offlineDb.products.toArray();
  const productById = new Map(rows.map((p: any) => [Number(p.id), p]));
  const subtotal = items.reduce((sum: number, c: any) => {
    const fallbackPrice = numberOr(productById.get(Number(c.productId))?.sellingPrice);
    return sum + numberOr(c.qty, 1) * numberOr(c.unitPrice ?? fallbackPrice);
  }, 0);
  const discount = Math.min(numberOr(payload.discount), subtotal);
  await mutateProducts((rs) => rs.map((p: any) => {
    const match = items.find((c: any) => Number(c.productId) === Number(p.id));
    return match ? { ...p, stockQuantity: numberOr(p.stockQuantity) - numberOr(match.qty, 1) } : p;
  }));
  const code = `OFFLINE-${idempotencyKey.slice(0, 8).toUpperCase()}`;
  await appendPendingTransaction({
    id: code,
    date: new Date().toISOString(),
    items: items.map((c: any) => {
      const p: any = productById.get(Number(c.productId)) || {};
      return {
        productId: c.productId,
        name: p.name || 'Pending item',
        imageUrl: p.imageUrl || '',
        qty: numberOr(c.qty, 1),
        price: numberOr(c.unitPrice ?? p.sellingPrice),
        originalPrice: numberOr(p.sellingPrice),
      };
    }),
    subtotal,
    discount,
    total: subtotal - discount,
    paymentMethod: payload.paymentMethod || 'Cash',
    pendingSync: true,
  });
  return { code, total: subtotal - discount, offline: true };
}

async function applyOfflineStockAdjust(payload: any) {
  const qty = numberOr(payload.qty, 1);
  const delta = payload.type === 'DAMAGE' ? -qty : qty;
  const targetId = Number(payload.id ?? payload.productId);
  await mutateProducts((rows) => rows.map((p: any) =>
    Number(p.id) === targetId ? { ...p, stockQuantity: numberOr(p.stockQuantity) + delta } : p));
  return { offline: true };
}

async function applyOfflineCreateProduct(payload: any) {
  const tempId = -Date.now();
  payload.clientId = tempId; // resolved to a real id server-side within the same sync batch
  const row: CachedProduct = {
    id: tempId,
    pendingSync: true,
    name: payload.name || '',
    sku: payload.sku || '',
    category: payload.category || '',
    size: payload.size || '',
    color: payload.color || '',
    costPrice: numberOr(payload.costPrice),
    sellingPrice: numberOr(payload.sellingPrice),
    stockQuantity: numberOr(payload.stockQuantity),
    lowStockThreshold: numberOr(payload.lowStockThreshold, 2),
    imageUrl: payload.imageUrl || '',
    daysSinceLastSale: 0,
    createdAt: new Date().toISOString(),
  };
  await mutateProducts((rows) => [row, ...rows]);
  return { offline: true };
}

async function applyOfflineUpdateProduct(payload: any) {
  const targetId = Number(payload.id ?? payload.productId);
  await mutateProducts((rows) => rows.map((p: any) => {
    if (Number(p.id) !== targetId) return p;
    const next: any = { ...p };
    for (const field of ['name', 'sku', 'category', 'size', 'color']) {
      if (payload[field]) next[field] = payload[field];
    }
    for (const field of ['costPrice', 'sellingPrice', 'lowStockThreshold']) {
      if (payload[field] !== undefined && payload[field] !== '') next[field] = numberOr(payload[field]);
    }
    if (payload.imageUrl) next.imageUrl = payload.imageUrl;
    return next;
  }));
  return { offline: true };
}

export async function enqueueSyncOperation(actionType: SyncActionType, payload: any): Promise<SyncQueueItem> {
  const item: SyncQueueItem = {
    idempotencyKey: uuidv4(),
    actionType,
    payload,
    timestamp: Date.now(),
    status: 'pending',
  };
  item.id = await offlineDb.syncQueue.add(item);
  return item;
}

interface OfflineOperation { actionType: SyncActionType; payload: any; }

function classifyOfflineOperation(path: string, body: any, method: string): OfflineOperation | null {
  if (!body) return null;
  if (path === '/sales' && method === 'POST') return { actionType: 'CREATE_SALE', payload: body };
  if (path === '/products' && method === 'POST') return { actionType: 'CREATE_PRODUCT', payload: body };
  let match = /^\/products\/(-?\d+)$/.exec(path);
  if (match && method === 'PUT') {
    return { actionType: 'UPDATE_PRODUCT', payload: { ...body, id: Number(match[1]) } };
  }
  match = /^\/products\/(-?\d+)\/stock$/.exec(path);
  if (match && method === 'POST') {
    return { actionType: 'ADJUST_STOCK', payload: { ...body, id: Number(match[1]) } };
  }
  return null;
}

async function applyOfflineOperation(operation: OfflineOperation) {
  const queued = await enqueueSyncOperation(operation.actionType, operation.payload);
  switch (operation.actionType) {
    case 'CREATE_SALE':
      return applyOfflineSale(operation.payload, queued.idempotencyKey);
    case 'ADJUST_STOCK':
      return applyOfflineStockAdjust(operation.payload);
    case 'CREATE_PRODUCT':
      return applyOfflineCreateProduct(operation.payload);
    case 'UPDATE_PRODUCT':
      return applyOfflineUpdateProduct(operation.payload);
    default:
      throw new Error('Unsupported offline operation');
  }
}

/** Re-fetches /api/state in the background so the IndexedDB cache stays warm. */
export async function refreshServerStateCache(onUnauthorized: () => void): Promise<void> {
  try {
    const state = await requestJson('/state', undefined, 'GET', onUnauthorized);
    await cacheServerState(state);
  } catch {
    /* keep the existing cache */
  }
}

export type ApiClient = (path: string, body?: any, method?: string) => Promise<any>;

/**
 * Drop-in replacement for the previous inline `api` helper: same signature,
 * but reads fall back to IndexedDB offline and supported writes queue
 * themselves with optimistic local stock updates.
 */
export function createOfflineApi(onUnauthorized: () => void): ApiClient {
  return async (path: string, body?: any, method = 'GET') => {
    const operation = classifyOfflineOperation(path, body, method);
    if (operation) {
      if (!navigator.onLine) return applyOfflineOperation(operation);
      try {
        const result = await requestJson(path, body, method, onUnauthorized);
        void refreshServerStateCache(onUnauthorized);
        return result;
      } catch (error: any) {
        if (isNetworkOfflineError(error)) return applyOfflineOperation(operation);
        throw error;
      }
    }
    if (path === '/state' && method === 'GET') {
      try {
        const state = await requestJson(path, body, method, onUnauthorized);
        await cacheServerState(state);
        return state;
      } catch (error: any) {
        if (isNetworkOfflineError(error)) {
          const cached = await readCachedState();
          if (cached) return cached;
          throw new Error('You are offline and no saved shop data is available yet.');
        }
        throw error;
      }
    }
    try {
      return await requestJson(path, body, method, onUnauthorized);
    } catch (error: any) {
      if (isNetworkOfflineError(error)) {
        throw new Error('You are offline — this action needs an internet connection.');
      }
      throw error;
    }
  };
}
