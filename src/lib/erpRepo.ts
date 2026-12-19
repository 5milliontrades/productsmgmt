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
import type {
  Customer,
  FollowUp,
  InventoryLot,
  Lead,
  Product,
  Quote,
  ReportSchedule,
  SampleDispatch,
  SearchAlias,
  SearchLog,
  StockMovement,
} from '../shared/types.ts';
import {
  NEPAL_CUSTOMS_PORTS,
  NEPAL_WAREHOUSES,
  computeNepalLandedCost,
  estimateDefaultPriceNprPerSqft,
  slabAreaSqft,
} from '../shared/nepalUtils.ts';
import { STARTER_PRODUCTS } from './seedData.ts';

function normTs(val: unknown): string {
  if (typeof val === 'string') return val;
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

// ============================================================================
// Customers
// ============================================================================
export async function fetchCustomers(uid: string, isManagerOrAdmin: boolean): Promise<Customer[]> {
  try {
    const col = collection(db, 'customers');
    const q = isManagerOrAdmin ? query(col, limit(200)) : query(col, where('ownerId', '==', uid), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as Customer), id: d.id, createdAt: normTs(d.data().createdAt), updatedAt: normTs(d.data().updatedAt) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'customers');
  }
}

export async function saveCustomer(customer: Omit<Customer, 'createdAt' | 'updatedAt'>, isNew: boolean): Promise<void> {
  try {
    const ref = doc(db, 'customers', customer.id);
    const existing = isNew ? null : await getDoc(ref);
    await setDoc(ref, {
      ...customer,
      createdAt: existing?.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `customers/${customer.id}`);
  }
}

// ============================================================================
// Leads & Public Website Inquiry
// ============================================================================
export async function fetchLeads(uid: string, isManagerOrAdmin: boolean): Promise<Lead[]> {
  try {
    const col = collection(db, 'leads');
    const q = isManagerOrAdmin ? query(col, limit(200)) : query(col, where('ownerId', '==', uid), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as Lead), id: d.id, createdAt: normTs(d.data().createdAt), updatedAt: normTs(d.data().updatedAt) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'leads');
  }
}

export async function saveLead(lead: Omit<Lead, 'createdAt' | 'updatedAt'>, isNew: boolean): Promise<void> {
  try {
    const ref = doc(db, 'leads', lead.id);
    const existing = isNew ? null : await getDoc(ref);
    await setDoc(ref, {
      ...lead,
      createdAt: existing?.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `leads/${lead.id}`);
  }
}

export async function submitPublicInquiry(input: {
  customerName: string;
  phone: string;
  city?: string;
  notes?: string;
  productId: string;
  productName: string;
  estimatedAreaSqft?: number;
}): Promise<string> {
  const id = makeId('inq');
  try {
    await setDoc(doc(db, 'leads', id), {
      id,
      customerName: input.customerName.slice(0, 120),
      phone: input.phone.slice(0, 40),
      city: (input.city || 'Kathmandu').slice(0, 80),
      stage: 'NEW',
      source: 'WEBSITE',
      interestedProductIds: [input.productId],
      interestedProductNames: [input.productName],
      estimatedAreaSqft: input.estimatedAreaSqft || 0,
      notes: (input.notes || '').slice(0, 1500),
      ownerId: 'public_inquiry',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `leads/${id}`);
  }
}

// ============================================================================
// Quotes (Versioned NPR + 13% VAT)
// ============================================================================
export async function fetchQuotes(uid: string, isManagerOrAdmin: boolean): Promise<Quote[]> {
  try {
    const col = collection(db, 'quotes');
    const q = isManagerOrAdmin ? query(col, limit(200)) : query(col, where('ownerId', '==', uid), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as Quote), id: d.id, createdAt: normTs(d.data().createdAt), updatedAt: normTs(d.data().updatedAt) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'quotes');
  }
}

export async function saveQuote(quote: Omit<Quote, 'createdAt' | 'updatedAt'>, isNew: boolean): Promise<void> {
  try {
    const ref = doc(db, 'quotes', quote.id);
    const existing = isNew ? null : await getDoc(ref);
    await setDoc(ref, {
      ...quote,
      createdAt: existing?.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `quotes/${quote.id}`);
  }
}

export async function deleteQuoteDoc(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'quotes', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `quotes/${id}`);
  }
}

// ============================================================================
// Follow-Ups
// ============================================================================
export async function fetchFollowUps(uid: string, isManagerOrAdmin: boolean): Promise<FollowUp[]> {
  try {
    const col = collection(db, 'follow_ups');
    const q = isManagerOrAdmin ? query(col, limit(200)) : query(col, where('ownerId', '==', uid), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as FollowUp), id: d.id, createdAt: normTs(d.data().createdAt), updatedAt: normTs(d.data().updatedAt) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'follow_ups');
  }
}

export async function saveFollowUp(item: Omit<FollowUp, 'createdAt' | 'updatedAt'>, isNew: boolean): Promise<void> {
  try {
    const ref = doc(db, 'follow_ups', item.id);
    const existing = isNew ? null : await getDoc(ref);
    await setDoc(ref, {
      ...item,
      createdAt: existing?.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `follow_ups/${item.id}`);
  }
}

// ============================================================================
// Inventory Lots & Stock Movements
// ============================================================================
export async function fetchInventoryLots(): Promise<InventoryLot[]> {
  try {
    const snap = await getDocs(query(collection(db, 'inventory_lots'), limit(300)));
    return snap.docs.map((d) => ({ ...(d.data() as InventoryLot), id: d.id, createdAt: normTs(d.data().createdAt), updatedAt: normTs(d.data().updatedAt) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'inventory_lots');
  }
}

export async function saveInventoryLot(lot: Omit<InventoryLot, 'createdAt' | 'updatedAt'>, isNew: boolean): Promise<void> {
  try {
    const ref = doc(db, 'inventory_lots', lot.id);
    const existing = isNew ? null : await getDoc(ref);
    await setDoc(ref, {
      ...lot,
      createdAt: existing?.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `inventory_lots/${lot.id}`);
  }
}

export async function recordStockMovement(movement: Omit<StockMovement, 'createdAt'>): Promise<void> {
  try {
    await setDoc(doc(db, 'stock_movements', movement.id), {
      ...movement,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `stock_movements/${movement.id}`);
  }
}

export async function fetchStockMovements(): Promise<StockMovement[]> {
  try {
    const snap = await getDocs(query(collection(db, 'stock_movements'), orderBy('createdAt', 'desc'), limit(150)));
    return snap.docs.map((d) => ({ ...(d.data() as StockMovement), id: d.id, createdAt: normTs(d.data().createdAt) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'stock_movements');
  }
}

// ============================================================================
// Physical Sample Dispatches
// ============================================================================
export async function fetchSampleDispatches(): Promise<SampleDispatch[]> {
  try {
    const snap = await getDocs(query(collection(db, 'sample_dispatches'), limit(200)));
    return snap.docs.map((d) => ({ ...(d.data() as SampleDispatch), id: d.id, createdAt: normTs(d.data().createdAt), updatedAt: normTs(d.data().updatedAt) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'sample_dispatches');
  }
}

export async function saveSampleDispatch(item: Omit<SampleDispatch, 'createdAt' | 'updatedAt'>, isNew: boolean): Promise<void> {
  try {
    const ref = doc(db, 'sample_dispatches', item.id);
    const existing = isNew ? null : await getDoc(ref);
    await setDoc(ref, {
      ...item,
      createdAt: existing?.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `sample_dispatches/${item.id}`);
  }
}

// ============================================================================
// Scheduled Report Definitions
// ============================================================================
export async function fetchReportSchedules(): Promise<ReportSchedule[]> {
  try {
    const snap = await getDocs(query(collection(db, 'report_schedules'), limit(100)));
    return snap.docs.map((d) => ({ ...(d.data() as ReportSchedule), id: d.id, createdAt: normTs(d.data().createdAt), updatedAt: normTs(d.data().updatedAt) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'report_schedules');
  }
}

export async function saveReportSchedule(item: Omit<ReportSchedule, 'createdAt' | 'updatedAt'>, isNew: boolean): Promise<void> {
  try {
    const ref = doc(db, 'report_schedules', item.id);
    const existing = isNew ? null : await getDoc(ref);
    await setDoc(ref, {
      ...item,
      createdAt: existing?.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `report_schedules/${item.id}`);
  }
}

export async function deleteReportSchedule(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'report_schedules', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `report_schedules/${id}`);
  }
}

// ============================================================================
// Hinglish Search Aliases & Demand Analytics Logs
// ============================================================================
export async function fetchSearchAliases(): Promise<SearchAlias[]> {
  try {
    const snap = await getDocs(query(collection(db, 'search_aliases'), limit(200)));
    return snap.docs.map((d) => ({ ...(d.data() as SearchAlias), id: d.id, updatedAt: normTs(d.data().updatedAt) }));
  } catch {
    return [];
  }
}

export async function saveSearchAlias(alias: Omit<SearchAlias, 'updatedAt'>): Promise<void> {
  try {
    await setDoc(doc(db, 'search_aliases', alias.id), {
      ...alias,
      term: alias.term.trim().toLowerCase(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `search_aliases/${alias.id}`);
  }
}

export async function deleteSearchAlias(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'search_aliases', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `search_aliases/${id}`);
  }
}

export async function logSearchQuery(qText: string, resultCount: number): Promise<void> {
  const clean = qText.trim().slice(0, 100);
  if (clean.length < 2) return;
  try {
    const id = makeId('sq');
    await setDoc(doc(db, 'search_logs', id), {
      id,
      query: clean.toLowerCase(),
      resultCount,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking search analytics
  }
}

export async function fetchSearchLogs(): Promise<SearchLog[]> {
  try {
    const snap = await getDocs(query(collection(db, 'search_logs'), orderBy('createdAt', 'desc'), limit(200)));
    return snap.docs.map((d) => ({ ...(d.data() as SearchLog), id: d.id, createdAt: normTs(d.data().createdAt) }));
  } catch {
    return [];
  }
}

// ============================================================================
// One-click Idempotent Starter Operational Records (for Nepal ERP Demo & Onboarding)
// ============================================================================
export async function seedStarterInventoryLotsIfEmpty(
  products: Product[],
  actorUid: string,
): Promise<boolean> {
  const existing = await getDocs(query(collection(db, 'inventory_lots'), limit(1)));
  if (!existing.empty) return false;

  const sourceProducts = products.length > 0 ? products : (STARTER_PRODUCTS as Product[]);
  const batch = writeBatch(db);
  const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();

  sourceProducts.slice(0, 5).forEach((p, idx) => {
    const area = slabAreaSqft(p.lengthMm, p.widthMm);
    const slabs = [18, 12, 24, 9, 15][idx] ?? 12;
    const totalSqft = Number((area * slabs).toFixed(1));
    const cif = Math.round(totalSqft * estimateDefaultPriceNprPerSqft(p) * 0.48);
    const landed = computeNepalLandedCost({
      cifValueNpr: cif,
      hsCode: p.originType === 'IMPORTED' ? '2515.12.20' : '2515.12.10',
      freightNpr: 68000,
      insuranceNpr: 8500,
      clearingChargesNpr: 22000,
      totalSqft,
    });
    const lotId = `lot-starter-0${idx + 1}`;
    batch.set(doc(db, 'inventory_lots', lotId), {
      id: lotId,
      lotCode: `LOT-2083-0${idx + 1}4`,
      productId: p.id,
      productCode: p.productCode,
      productName: p.productName,
      warehouse: NEPAL_WAREHOUSES[idx % NEPAL_WAREHOUSES.length],
      binLocation: `Rack ${String.fromCharCode(65 + idx)}-0${idx + 1}`,
      slabCount: slabs,
      availableSlabs: Math.max(0, slabs - (idx === 1 ? 3 : 1)),
      reservedSlabs: idx === 1 ? 3 : 1,
      totalSqft,
      availableSqft: Number((area * Math.max(0, slabs - (idx === 1 ? 3 : 1))).toFixed(1)),
      lengthMm: p.lengthMm || 3000,
      widthMm: p.widthMm || 1800,
      thicknessMm: p.thicknessMm || 20,
      shadeGroup: `SHADE-${String.fromCharCode(65 + idx)}1`,
      grade: p.grade || 'First Selection (A)',
      status: idx === 3 ? 'ON_HOLD' : 'AVAILABLE',
      hsCode: p.originType === 'IMPORTED' ? '2515.12.20' : '2515.12.10',
      customsPort: p.originType === 'IMPORTED' ? NEPAL_CUSTOMS_PORTS[idx % 2] : 'Domestic Mill',
      cifValueNpr: cif,
      customsDutyNpr: landed.customsDutyNpr,
      freightClearingNpr: 98500,
      landedCostPerSqftNpr: landed.costPerSqftNpr,
      reorderThresholdSqft: 350,
      receivedDate: daysAgo([18, 46, 74, 132, 205][idx] ?? 25),
      supplierName: p.originDetails?.manufacturer || p.brandName || 'Regional Quarry',
      updatedBy: actorUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  await batch.commit();
  return true;
}

export async function bulkUpsertProducts(items: Omit<Product, 'createdAt' | 'updatedAt'>[]): Promise<number> {
  const chunkSize = 400;
  let written = 0;
  for (let i = 0; i < items.length; i += chunkSize) {
    const batch = writeBatch(db);
    for (const p of items.slice(i, i + chunkSize)) {
      batch.set(
        doc(db, 'products', p.id),
        {
          ...p,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
      written++;
    }
    await batch.commit();
  }
  return written;
}
