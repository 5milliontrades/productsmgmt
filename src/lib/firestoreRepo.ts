import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import {
  DEFAULT_COMPANY_PUBLIC,
  STARTER_BRANDS,
  STARTER_CATEGORIES,
  STARTER_COUNTRIES,
  STARTER_PRODUCTS,
} from './seedData.ts';
import {
  getSyncQueue,
  removeSyncQueueItem,
  updateSyncQueueItem,
} from './offlineDb.ts';
import type {
  AuditLog,
  Brand,
  Category,
  CompanyPublicSettings,
  CompanySecuritySettings,
  Country,
  Presentation,
  Product,
  ProductCommercial,
  UserProfile,
} from '../shared/types.ts';

function normalizeTimestamp(val: unknown): string {
  if (typeof val === 'string') return val;
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

export async function fetchProducts(isStaffUser: boolean): Promise<{ products: Product[]; isStarterFallback: boolean }> {
  try {
    const colRef = collection(db, 'products');
    const q = isStaffUser
      ? query(colRef, limit(200))
      : query(colRef, where('status', '==', 'PUBLISHED'), where('isPublic', '==', true), limit(200));

    const snap = await getDocs(q);
    if (snap.empty) {
      return {
        products: STARTER_PRODUCTS.map((p) => ({
          ...p,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        })),
        isStarterFallback: true,
      };
    }

    const items = snap.docs.map((d) => {
      const data = d.data() as Product;
      return {
        ...data,
        id: d.id,
        createdAt: normalizeTimestamp(data.createdAt),
        updatedAt: normalizeTimestamp(data.updatedAt),
      };
    });
    return { products: items, isStarterFallback: false };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'products');
  }
}

export async function fetchProductBySlug(slug: string, isStaffUser: boolean): Promise<Product | null> {
  try {
    const colRef = collection(db, 'products');
    const q = isStaffUser
      ? query(colRef, where('slug', '==', slug), limit(1))
      : query(
          colRef,
          where('slug', '==', slug),
          where('status', '==', 'PUBLISHED'),
          where('isPublic', '==', true),
          limit(1),
        );
    const snap = await getDocs(q);
    if (!snap.empty) {
      const d = snap.docs[0];
      const data = d.data() as Product;
      return {
        ...data,
        id: d.id,
        createdAt: normalizeTimestamp(data.createdAt),
        updatedAt: normalizeTimestamp(data.updatedAt),
      };
    }
    const fallback = STARTER_PRODUCTS.find((p) => p.slug === slug);
    return fallback ? { ...fallback, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() } : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `products/${slug}`);
  }
}

export async function saveProduct(
  product: Omit<Product, 'createdAt' | 'updatedAt'>,
  isNew: boolean,
): Promise<void> {
  const path = `products/${product.id}`;
  try {
    const ref = doc(db, 'products', product.id);
    if (isNew) {
      await setDoc(ref, {
        ...product,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = await getDoc(ref);
      const createdAt = existing.exists() ? existing.data().createdAt : serverTimestamp();
      await setDoc(ref, {
        ...product,
        createdAt,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteProductDoc(productId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'products', productId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `products/${productId}`);
  }
}

export async function fetchCommercialVault(productId: string): Promise<ProductCommercial | null> {
  try {
    const snap = await getDoc(doc(db, 'product_commercial', productId));
    if (!snap.exists()) return null;
    const data = snap.data() as ProductCommercial;
    return { ...data, updatedAt: normalizeTimestamp(data.updatedAt) };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `product_commercial/${productId}`);
  }
}

export async function saveCommercialVault(
  productId: string,
  data: Omit<ProductCommercial, 'productId' | 'updatedAt'>,
): Promise<void> {
  try {
    await setDoc(doc(db, 'product_commercial', productId), {
      ...data,
      productId,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `product_commercial/${productId}`);
  }
}

export async function fetchCategories(isStaffUser: boolean): Promise<Category[]> {
  try {
    const colRef = collection(db, 'categories');
    const q = isStaffUser
      ? query(colRef, limit(100))
      : query(colRef, where('isActive', '==', true), limit(100));
    const snap = await getDocs(q);
    if (snap.empty) {
      return STARTER_CATEGORIES.map((c) => ({ ...c }));
    }
    return snap.docs
      .map((d) => ({ ...(d.data() as Category), id: d.id }))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'categories');
  }
}

export async function saveCategory(cat: Omit<Category, 'createdAt' | 'updatedAt'>, isNew: boolean): Promise<void> {
  try {
    const ref = doc(db, 'categories', cat.id);
    const existing = isNew ? null : await getDoc(ref);
    await setDoc(ref, {
      ...cat,
      createdAt: existing?.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `categories/${cat.id}`);
  }
}

export async function fetchBrands(isStaffUser: boolean): Promise<Brand[]> {
  try {
    const colRef = collection(db, 'brands');
    const q = isStaffUser
      ? query(colRef, limit(100))
      : query(colRef, where('isActive', '==', true), limit(100));
    const snap = await getDocs(q);
    if (snap.empty) {
      return STARTER_BRANDS.map((b) => ({ ...b }));
    }
    return snap.docs.map((d) => ({ ...(d.data() as Brand), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'brands');
  }
}

export async function saveBrand(brand: Omit<Brand, 'createdAt' | 'updatedAt'>, isNew: boolean): Promise<void> {
  try {
    const ref = doc(db, 'brands', brand.id);
    const existing = isNew ? null : await getDoc(ref);
    await setDoc(ref, {
      ...brand,
      createdAt: existing?.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `brands/${brand.id}`);
  }
}

export async function fetchCountries(): Promise<Country[]> {
  try {
    const snap = await getDocs(query(collection(db, 'countries'), limit(200)));
    if (snap.empty) return STARTER_COUNTRIES.map((c) => ({ ...c }));
    return snap.docs.map((d) => ({ ...(d.data() as Country), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'countries');
  }
}

export async function saveCountry(country: Omit<Country, 'createdAt'>): Promise<void> {
  try {
    await setDoc(doc(db, 'countries', country.id), {
      ...country,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `countries/${country.id}`);
  }
}

export async function fetchPresentations(uid: string, isManagerOrAdmin: boolean): Promise<Presentation[]> {
  try {
    const colRef = collection(db, 'presentations');
    const q = isManagerOrAdmin
      ? query(colRef, limit(100))
      : query(colRef, where('ownerId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Presentation;
      return {
        ...data,
        id: d.id,
        createdAt: normalizeTimestamp(data.createdAt),
        updatedAt: normalizeTimestamp(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'presentations');
  }
}

export async function savePresentation(
  presentation: Omit<Presentation, 'createdAt' | 'updatedAt'>,
  isNew: boolean,
): Promise<void> {
  try {
    const ref = doc(db, 'presentations', presentation.id);
    const existing = isNew ? null : await getDoc(ref);
    await setDoc(ref, {
      ...presentation,
      createdAt: existing?.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `presentations/${presentation.id}`);
  }
}

export async function deletePresentationDoc(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'presentations', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `presentations/${id}`);
  }
}

export async function fetchUsersList(): Promise<UserProfile[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(200)));
    return snap.docs.map((d) => ({ ...(d.data() as UserProfile), uid: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function updateUserAccess(
  targetUser: UserProfile,
): Promise<void> {
  try {
    const ref = doc(db, 'users', targetUser.uid);
    const snap = await getDoc(ref);
    await setDoc(ref, {
      ...targetUser,
      createdAt: snap.exists() ? snap.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUser.uid}`);
  }
}

export async function fetchCompanyPublicSettings(): Promise<CompanyPublicSettings> {
  try {
    const snap = await getDoc(doc(db, 'company_settings', 'public'));
    if (!snap.exists()) return DEFAULT_COMPANY_PUBLIC;
    return { ...DEFAULT_COMPANY_PUBLIC, ...(snap.data() as CompanyPublicSettings) };
  } catch {
    return DEFAULT_COMPANY_PUBLIC;
  }
}

export async function saveCompanyPublicSettings(
  settings: Omit<CompanyPublicSettings, 'updatedAt'>,
): Promise<void> {
  try {
    await setDoc(doc(db, 'company_settings', 'public'), {
      ...settings,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'company_settings/public');
  }
}

export async function fetchCompanySecuritySettings(): Promise<CompanySecuritySettings> {
  try {
    const snap = await getDoc(doc(db, 'company_settings', 'security'));
    if (!snap.exists()) {
      return { lockoutAttempts: 5, scheduledBackupFrequency: 'WEEKLY', updatedBy: 'system' };
    }
    return snap.data() as CompanySecuritySettings;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'company_settings/security');
  }
}

export async function saveCompanySecuritySettings(
  settings: Omit<CompanySecuritySettings, 'updatedAt'>,
): Promise<void> {
  try {
    await setDoc(doc(db, 'company_settings', 'security'), {
      ...settings,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'company_settings/security');
  }
}

export async function logAuditEvent(
  collectionName: 'activity_logs' | 'export_logs' | 'backup_logs' | 'sync_logs',
  actorUid: string,
  actorEmail: string,
  action: string,
  entityType: string,
  entityId: string,
  summary: string,
): Promise<void> {
  const id = `${action.toLowerCase()}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  try {
    await setDoc(doc(db, collectionName, id), {
      id,
      actorUid,
      actorEmail,
      action,
      entityType,
      entityId,
      summary: summary.slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking audit logging
  }
}

export async function fetchAuditLogs(
  collectionName: 'activity_logs' | 'export_logs' | 'backup_logs' | 'sync_logs',
): Promise<AuditLog[]> {
  try {
    const snap = await getDocs(
      query(collection(db, collectionName), orderBy('createdAt', 'desc'), limit(50)),
    );
    return snap.docs.map((d) => {
      const data = d.data() as AuditLog;
      return { ...data, id: d.id, createdAt: normalizeTimestamp(data.createdAt) };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, collectionName);
  }
}

/**
 * Seeds starter stone categories, brands, countries, company profile, and 5 marble products
 * into Firestore when explicitly triggered by an Admin (bounded <= 10 products per batch).
 */
export async function seedStarterCatalogue(actorUid: string, actorEmail: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    for (const cat of STARTER_CATEGORIES) {
      batch.set(doc(db, 'categories', cat.id), {
        ...cat,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const brand of STARTER_BRANDS) {
      batch.set(doc(db, 'brands', brand.id), {
        ...brand,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const country of STARTER_COUNTRIES) {
      batch.set(doc(db, 'countries', country.id), {
        ...country,
        createdAt: serverTimestamp(),
      });
    }
    for (const product of STARTER_PRODUCTS) {
      batch.set(doc(db, 'products', product.id), {
        ...product,
        createdBy: actorUid,
        approvedBy: actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'company_settings', 'public'), {
      ...DEFAULT_COMPANY_PUBLIC,
      updatedBy: actorUid,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'company_settings', 'security'), {
      lockoutAttempts: 5,
      scheduledBackupFrequency: 'WEEKLY',
      updatedBy: actorUid,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    await logAuditEvent(
      'activity_logs',
      actorUid,
      actorEmail,
      'CATALOGUE_INITIALIZED',
      'SYSTEM',
      'starter',
      'Initialized starter marble catalogue, categories, brands, and company profile',
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'products/starter');
  }
}

/**
 * Idempotently seeds starter data once on first Super Admin sign-in if both
 * `products` and `company_settings/public` are absent in Firestore.
 */
export async function ensureStarterCatalogueSeeded(
  actorUid: string,
  actorEmail: string,
): Promise<boolean> {
  try {
    const [settingsSnap, productsSnap] = await Promise.all([
      getDoc(doc(db, 'company_settings', 'public')),
      getDocs(query(collection(db, 'products'), limit(1))),
    ]);

    if (settingsSnap.exists() || !productsSnap.empty) {
      return false;
    }

    await seedStarterCatalogue(actorUid, actorEmail);
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'company_settings/public');
  }
}

/**
 * Processes offline IndexedDB sync queue with server-authoritative conflict detection.
 */
export async function flushOfflineSyncQueue(
  actorUid: string,
  actorEmail: string,
): Promise<{ synced: number; conflicts: number; failed: number }> {
  const queue = await getSyncQueue();
  let synced = 0;
  let conflicts = 0;
  let failed = 0;

  for (const item of queue) {
    if (item.status === 'CONFLICT') {
      conflicts++;
      continue;
    }

    try {
      if (item.entityType === 'PRESENTATION' && item.action === 'UPSERT') {
        const ref = doc(db, 'presentations', item.entityId);
        const remote = await getDoc(ref);
        if (remote.exists()) {
          const remoteUpdated = normalizeTimestamp(remote.data().updatedAt);
          if (remoteUpdated > item.clientUpdatedAt) {
            await updateSyncQueueItem({
              ...item,
              status: 'CONFLICT',
              lastError: `Server version (${remoteUpdated}) is newer than offline edit (${item.clientUpdatedAt}).`,
            });
            conflicts++;
            continue;
          }
        }
        await savePresentation(item.payload as Omit<Presentation, 'createdAt' | 'updatedAt'>, !remote.exists());
        await removeSyncQueueItem(item.id);
        synced++;
      } else if (item.entityType === 'PRODUCT' && item.action === 'UPSERT') {
        const ref = doc(db, 'products', item.entityId);
        const remote = await getDoc(ref);
        if (remote.exists()) {
          const remoteUpdated = normalizeTimestamp(remote.data().updatedAt);
          if (remoteUpdated > item.clientUpdatedAt) {
            await updateSyncQueueItem({
              ...item,
              status: 'CONFLICT',
              lastError: `Server product record (${remoteUpdated}) is newer than offline draft.`,
            });
            conflicts++;
            continue;
          }
        }
        await saveProduct(item.payload as Omit<Product, 'createdAt' | 'updatedAt'>, !remote.exists());
        await removeSyncQueueItem(item.id);
        synced++;
      } else {
        await removeSyncQueueItem(item.id);
        synced++;
      }
    } catch (err) {
      failed++;
      await updateSyncQueueItem({
        ...item,
        attempts: item.attempts + 1,
        status: 'FAILED',
        lastError: err instanceof Error ? err.message : 'Sync failed',
      });
    }
  }

  if (synced > 0 || conflicts > 0) {
    await logAuditEvent(
      'sync_logs',
      actorUid,
      actorEmail,
      'OFFLINE_SYNC',
      'SYNC_QUEUE',
      'device',
      `Synced ${synced} offline items (${conflicts} conflicts, ${failed} retries)`,
    );
  }

  return { synced, conflicts, failed };
}
