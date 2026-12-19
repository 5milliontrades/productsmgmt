import type { AreaUnit, DisplayCurrency, Product } from './types.ts';

// 1 sq.m = 10.7639 sq.ft
export const SQM_TO_SQFT = 10.7639;
export const NEPAL_VAT_RATE = 13;

// Reference exchange rates (editable via settings or UI override)
export const DEFAULT_FX_RATES: Record<DisplayCurrency, number> = {
  NPR: 1,
  USD: 1 / 135,
  EUR: 1 / 146,
};

export const NEPAL_HS_CODES = [
  { code: '2515.12.10', label: 'Raw Marble / Travertine Blocks', dutyPercent: 10 },
  { code: '2515.12.20', label: 'Marble Slabs (Merely Cut)', dutyPercent: 20 },
  { code: '6802.91.00', label: 'Worked / Polished Marble & Tiles', dutyPercent: 30 },
  { code: '6802.93.00', label: 'Worked / Polished Granite', dutyPercent: 30 },
] as const;

export const NEPAL_CUSTOMS_PORTS = [
  'Birgunj ICD / Dry Port',
  'Bhairahawa (Belhiya)',
  'Tatopani Border',
  'Rasuwagadhi Border',
  'Biratnagar (Jogbani)',
  'Kakarbhitta Border',
  'Kolkata Transit Port',
] as const;

export const NEPAL_WAREHOUSES = [
  'Kathmandu Main Showroom',
  'Lalitpur Godown A',
  'Bhaktapur Slab Yard B',
  'Pokhara Regional Depot',
  'Biratnagar Transit Yard',
] as const;

export const NEPAL_DISTRICTS = [
  'Kathmandu',
  'Lalitpur',
  'Bhaktapur',
  'Pokhara (Kaski)',
  'Biratnagar (Morang)',
  'Birgunj (Parsa)',
  'Bharatpur (Chitwan)',
  'Butwal (Rupandehi)',
  'Dharan (Sunsari)',
  'Itahari',
  'Hetauda',
  'Nepalgunj',
] as const;

/**
 * Formats numbers using Nepali / South Asian Lakh–Crore grouping (e.g., Rs. 12,45,000).
 */
export function formatLakhCrore(amount: number, decimals = 0): string {
  const num = Number.isFinite(amount) ? amount : 0;
  const fixed = Math.abs(num).toFixed(decimals);
  const [intPart, decPart] = fixed.split('.');
  let formattedInt = intPart;
  if (intPart.length > 3) {
    const lastThree = intPart.slice(-3);
    const rest = intPart.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    formattedInt = `${rest},${lastThree}`;
  }
  const sign = num < 0 ? '-' : '';
  return decPart !== undefined ? `${sign}${formattedInt}.${decPart}` : `${sign}${formattedInt}`;
}

export function formatCurrency(
  amountNpr: number,
  currency: DisplayCurrency = 'NPR',
  decimals = 0,
  fxRates: Record<DisplayCurrency, number> = DEFAULT_FX_RATES,
): string {
  if (currency === 'NPR') {
    return `Rs. ${formatLakhCrore(amountNpr, decimals)}`;
  }
  const converted = amountNpr * (fxRates[currency] || 1);
  const symbol = currency === 'USD' ? '$' : '€';
  return `${symbol}${converted.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatCompactNPR(amountNpr: number): string {
  const abs = Math.abs(amountNpr);
  const sign = amountNpr < 0 ? '-' : '';
  if (abs >= 1_00_00_000) return `${sign}Rs. ${(abs / 1_00_00_000).toFixed(2)} Cr`;
  if (abs >= 1_00_000) return `${sign}Rs. ${(abs / 1_00_000).toFixed(2)} L`;
  return `Rs. ${formatLakhCrore(amountNpr, 0)}`;
}

export function slabAreaSqft(lengthMm = 3000, widthMm = 1800): number {
  const sqm = (lengthMm / 1000) * (widthMm / 1000);
  return Math.max(1, Number((sqm * SQM_TO_SQFT).toFixed(2)));
}

export function convertArea(
  valueSqft: number,
  targetUnit: AreaUnit,
  lengthMm = 3000,
  widthMm = 1800,
): { value: number; label: string } {
  if (targetUnit === 'sqm') {
    return { value: Number((valueSqft / SQM_TO_SQFT).toFixed(2)), label: 'sq.m' };
  }
  if (targetUnit === 'slab') {
    const perSlab = slabAreaSqft(lengthMm, widthMm);
    return { value: Number((valueSqft / perSlab).toFixed(2)), label: 'slabs' };
  }
  return { value: Number(valueSqft.toFixed(2)), label: 'sq.ft' };
}

/**
 * Calculates Nepal 13% VAT stack on a quote (subtotal - discount = taxable base; VAT 13%).
 */
export function computeNepalVatTotals(
  subtotalNpr: number,
  serviceChargesNpr: number,
  discountNpr: number,
  vatRatePercent = NEPAL_VAT_RATE,
) {
  const gross = Math.max(0, subtotalNpr) + Math.max(0, serviceChargesNpr);
  const clampedDiscount = Math.min(gross, Math.max(0, discountNpr));
  const taxableAmountNpr = Math.max(0, gross - clampedDiscount);
  const vatAmountNpr = Number(((taxableAmountNpr * vatRatePercent) / 100).toFixed(2));
  const grandTotalNpr = Number((taxableAmountNpr + vatAmountNpr).toFixed(2));
  return {
    subtotalNpr: Number(subtotalNpr.toFixed(2)),
    discountNpr: Number(clampedDiscount.toFixed(2)),
    taxableAmountNpr: Number(taxableAmountNpr.toFixed(2)),
    vatRatePercent,
    vatAmountNpr,
    grandTotalNpr,
  };
}

/**
 * Nepal Department of Customs Import Landed Cost Stack:
 * Customs Value (CIF) + Customs Duty (10%/20%/30%) + Freight/Clearing + Cumulative 13% Import VAT
 */
export function computeNepalLandedCost(params: {
  cifValueNpr: number;
  hsCode: string;
  freightNpr: number;
  insuranceNpr: number;
  clearingChargesNpr: number;
  totalSqft: number;
}) {
  const preset = NEPAL_HS_CODES.find((h) => h.code === params.hsCode) || NEPAL_HS_CODES[1];
  const customsBase = Math.max(0, params.cifValueNpr) + Math.max(0, params.insuranceNpr);
  const customsDutyNpr = (customsBase * preset.dutyPercent) / 100;
  const vatBase = customsBase + customsDutyNpr;
  const importVatNpr = (vatBase * NEPAL_VAT_RATE) / 100;
  const totalLandedNpr =
    vatBase +
    importVatNpr +
    Math.max(0, params.freightNpr) +
    Math.max(0, params.clearingChargesNpr);
  const costPerSqftNpr = params.totalSqft > 0 ? totalLandedNpr / params.totalSqft : 0;
  const costPerSqmNpr = costPerSqftNpr * SQM_TO_SQFT;

  return {
    dutyPercent: preset.dutyPercent,
    hsLabel: preset.label,
    customsDutyNpr: Math.round(customsDutyNpr),
    importVatNpr: Math.round(importVatNpr),
    totalLandedNpr: Math.round(totalLandedNpr),
    costPerSqftNpr: Math.round(costPerSqftNpr),
    costPerSqmNpr: Math.round(costPerSqmNpr),
  };
}

/**
 * Maps a Gregorian date to its Nepali Shrawan–Ashadh fiscal year (mid-July boundary).
 */
export interface FiscalYearRange {
  key: string;
  bsLabel: string;
  startIso: string;
  endIso: string;
}

export function getNepaliFiscalYears(now = new Date()): FiscalYearRange[] {
  const month = now.getUTCMonth(); // 0=Jan ... 6=July
  const year = now.getUTCFullYear();
  // Shrawan starts around July 16 (approx)
  const startGregorianYear = month > 6 || (month === 6 && now.getUTCDate() >= 16) ? year : year - 1;

  return [0, -1, -2].map((offset) => {
    const startY = startGregorianYear + offset;
    const bsStart = startY + 57;
    const bsEnd = (bsStart + 1) % 100;
    return {
      key: `FY-${startY}-${startY + 1}`,
      bsLabel: `FY ${bsStart}/${String(bsEnd).padStart(2, '0')} (Shrawan–Ashadh)`,
      startIso: `${startY}-07-16T00:00:00.000Z`,
      endIso: `${startY + 1}-07-15T23:59:59.999Z`,
    };
  });
}

export function normalizeNepaliPhone(phone: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  if (digits.startsWith('977')) return digits;
  if (digits.length === 10 && digits.startsWith('9')) return `977${digits}`;
  return digits;
}

export function buildWhatsAppUrl(phone: string | undefined, message: string): string {
  const cleanPhone = phone ? normalizeNepaliPhone(phone) : '';
  const encoded = encodeURIComponent(message);
  return cleanPhone ? `https://wa.me/${cleanPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildProductWhatsAppMessage(product: Product, url: string): string {
  const area = slabAreaSqft(product.lengthMm, product.widthMm);
  return [
    `*${product.productName}* (${product.productCode})`,
    `Material: ${product.materialType} · Finish: ${product.surfaceFinish}`,
    `Colour: ${product.colour}`,
    `Approx Slab: ${area} sq.ft (${product.thicknessMm || 20}mm)`,
    `View live photos & specs: ${url}`,
  ].join('\n');
}

export function daysSince(isoDate: string | undefined): number {
  if (!isoDate) return 0;
  const ts = Date.parse(isoDate);
  if (Number.isNaN(ts)) return 0;
  return Math.max(0, Math.floor((Date.now() - ts) / 86_400_000));
}

export function agingBucket(days: number): '0–30d' | '31–60d' | '61–90d' | '91–180d' | '180+d' {
  if (days <= 30) return '0–30d';
  if (days <= 60) return '31–60d';
  if (days <= 90) return '61–90d';
  if (days <= 180) return '91–180d';
  return '180+d';
}

export function estimateDefaultPriceNprPerSqft(product: Product): number {
  const name = product.productName.toLowerCase();
  if (name.includes('calacatta') || name.includes('statuario')) return 1450;
  if (name.includes('verde') || name.includes('emerald')) return 1180;
  if (name.includes('nero') || name.includes('marquina')) return 980;
  if (name.includes('travertine')) return 820;
  if (product.originType === 'IMPORTED') return 1050;
  if (product.originType === 'OWN_MANUFACTURED') return 680;
  return 750;
}
