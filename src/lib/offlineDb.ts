import { openDB, type IDBPDatabase } from 'idb';
import type { Product } from '../shared/types.ts';

const DB_NAME = 'pietra-atelier-offline';
const DB_VERSION = 1;

export interface SyncQueueItem {
  id: string;
  entityType: 'PRODUCT' | 'PRESENTATION' | 'FAVORITE';
  entityId: string;
  action: 'UPSERT' | 'DELETE';
  payload: Record<string, unknown>;
  clientUpdatedAt: string;
  attempts: number;
  lastError?: string;
  status: 'PENDING' | 'CONFLICT' | 'FAILED';
}

interface OfflineSchema {
  catalogue: {
    key: string;
    value: Product;
  };
  favorites: {
    key: string;
    value: { productId: string; addedAt: string };
  };
  recently_viewed: {
    key: string;
    value: { productId: string; viewedAt: string };
  };
  sync_queue: {
    key: string;
    value: SyncQueueItem;
  };
  meta: {
    key: string;
    value: { key: string; value: string };
  };
}

let dbPromise: Promise<IDBPDatabase<OfflineSchema>> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<OfflineSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('catalogue')) {
          db.createObjectStore('catalogue', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('favorites')) {
          db.createObjectStore('favorites', { keyPath: 'productId' });
        }
        if (!db.objectStoreNames.contains('recently_viewed')) {
          db.createObjectStore('recently_viewed', { keyPath: 'productId' });
        }
        if (!db.objectStoreNames.contains('sync_queue')) {
          db.createObjectStore('sync_queue', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

/**
 * Caches authorized/public product records locally in IndexedDB.
 * Commercial pricing, supplier details, and auth tokens are NEVER stored here.
 */
export async function cacheCatalogueProducts(products: Product[]): Promise<string> {
  const db = await getDb();
  const tx = db.transaction(['catalogue', 'meta'], 'readwrite');
  const store = tx.objectStore('catalogue');
  await store.clear();
  for (const p of products) {
    // Strip any non-serializable Firestore Timestamp objects cleanly
    const clean: Product = {
      ...p,
      createdAt: typeof p.createdAt === 'string' ? p.createdAt : new Date().toISOString(),
      updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : new Date().toISOString(),
    };
    await store.put(clean);
  }
  const now = new Date().toISOString();
  await tx.objectStore('meta').put({ key: 'lastSyncedAt', value: now });
  await tx.done;
  return now;
}

export async function getCachedCatalogue(): Promise<Product[]> {
  const db = await getDb();
  return db.getAll('catalogue');
}

export async function getLastSyncedAt(): Promise<string | null> {
  const db = await getDb();
  const row = await db.get('meta', 'lastSyncedAt');
  return row?.value || null;
}

export async function toggleOfflineFavorite(productId: string): Promise<boolean> {
  const db = await getDb();
  const existing = await db.get('favorites', productId);
  if (existing) {
    await db.delete('favorites', productId);
    return false;
  }
  await db.put('favorites', { productId, addedAt: new Date().toISOString() });
  return true;
}

export async function getOfflineFavorites(): Promise<string[]> {
  const db = await getDb();
  const rows = await db.getAll('favorites');
  return rows.map((r) => r.productId);
}

export async function recordOfflineRecentlyViewed(productId: string): Promise<void> {
  const db = await getDb();
  await db.put('recently_viewed', { productId, viewedAt: new Date().toISOString() });
}

export async function getOfflineRecentlyViewed(): Promise<string[]> {
  const db = await getDb();
  const rows = await db.getAll('recently_viewed');
  rows.sort((a, b) => b.viewedAt.localeCompare(a.viewedAt));
  return rows.slice(0, 20).map((r) => r.productId);
}

export async function enqueueSyncMutation(item: Omit<SyncQueueItem, 'attempts' | 'status'>): Promise<void> {
  const db = await getDb();
  await db.put('sync_queue', {
    ...item,
    attempts: 0,
    status: 'PENDING',
  });
}

export async function getSyncQueue(): Promise<SyncQueueItem[]> {
  const db = await getDb();
  return db.getAll('sync_queue');
}

export async function updateSyncQueueItem(item: SyncQueueItem): Promise<void> {
  const db = await getDb();
  await db.put('sync_queue', item);
}

export async function removeSyncQueueItem(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('sync_queue', id);
}
