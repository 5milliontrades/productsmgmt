import { describe, expect, it } from 'vitest';
import {
  computeNepalLandedCost,
  computeNepalVatTotals,
  formatCompactNPR,
  formatLakhCrore,
  getNepaliFiscalYears,
  normalizeNepaliPhone,
} from '../src/shared/nepalUtils.ts';
import { buildMergedAliasMap, scoreProductMatch } from '../src/shared/hinglishSearch.ts';
import type { Product } from '../src/shared/types.ts';

describe('Nepali market formatting & tax math', () => {
  it('formats Lakh and Crore grouping accurately', () => {
    expect(formatLakhCrore(950)).toBe('950');
    expect(formatLakhCrore(1245000)).toBe('12,45,000');
    expect(formatLakhCrore(31245000)).toBe('3,12,45,000');
    expect(formatCompactNPR(250000)).toBe('Rs. 2.50 L');
    expect(formatCompactNPR(14500000)).toBe('Rs. 1.45 Cr');
  });

  it('calculates Nepal 13% VAT totals cleanly', () => {
    const res = computeNepalVatTotals(100000, 10000, 10000, 13);
    expect(res.taxableAmountNpr).toBe(100000);
    expect(res.vatAmountNpr).toBe(13000);
    expect(res.grandTotalNpr).toBe(113000);
  });

  it('calculates Nepal customs HS duty + cumulative 13% import VAT', () => {
    const res = computeNepalLandedCost({
      cifValueNpr: 1000000,
      hsCode: '2515.12.20', // 20% slabs
      freightNpr: 100000,
      insuranceNpr: 0,
      clearingChargesNpr: 20000,
      totalSqft: 1000,
    });
    // Duty = 200,000; VAT base = 1,200,000; VAT = 156,000; Total = 1,476,000
    expect(res.dutyPercent).toBe(20);
    expect(res.customsDutyNpr).toBe(200000);
    expect(res.importVatNpr).toBe(156000);
    expect(res.totalLandedNpr).toBe(1476000);
    expect(res.costPerSqftNpr).toBe(1476);
  });

  it('maps Gregorian dates to Shrawan–Ashadh fiscal years', () => {
    const beforeShrawan = getNepaliFiscalYears(new Date('2026-06-10T00:00:00Z'));
    expect(beforeShrawan[0].key).toBe('FY-2025-2026');
    const afterShrawan = getNepaliFiscalYears(new Date('2026-08-01T00:00:00Z'));
    expect(afterShrawan[0].key).toBe('FY-2026-2027');
  });

  it('normalizes Nepali mobile numbers for WhatsApp', () => {
    expect(normalizeNepaliPhone('9841234567')).toBe('9779841234567');
    expect(normalizeNepaliPhone('+977 980-1112233')).toBe('9779801112233');
  });
});

describe('Hinglish & Nepali smart stone search', () => {
  const sampleWhite: Product = {
    id: 'p1',
    productCode: 'PA-CAL-001',
    productName: 'Calacatta Gold',
    slug: 'calacatta-gold',
    categoryId: 'cat-1',
    categoryName: 'Italian Marble',
    materialType: 'Marble',
    colour: 'White',
    surfaceFinish: 'Polished',
    usage: 'Mandir, Flooring, Lobby',
    originType: 'IMPORTED',
    status: 'PUBLISHED',
    isPublic: true,
    isFeatured: true,
    images: [],
    mainImageUrl: '',
    createdBy: 'test',
  };

  it('matches Hinglish synonyms such as safed and mandir', () => {
    const map = buildMergedAliasMap([]);
    expect(scoreProductMatch(sampleWhite, 'safed', map).matched).toBe(true);
    expect(scoreProductMatch(sampleWhite, 'safed', map).score).toBeGreaterThan(0);
    expect(scoreProductMatch(sampleWhite, 'mandir', map).matched).toBe(true);
    expect(scoreProductMatch(sampleWhite, 'kala', map).matched).toBe(false);
    expect(scoreProductMatch(sampleWhite, 'kala', map).score).toBe(0);
  });
});
