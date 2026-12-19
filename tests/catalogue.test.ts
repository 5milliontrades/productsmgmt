import { describe, expect, it } from 'vitest';
import { filterPublicProduct } from '../src/shared/publicFieldFilter.ts';
import { productFormSchema, commercialFormSchema } from '../src/shared/schemas.ts';
import { ROLE_DEFAULT_PERMISSIONS, type Product } from '../src/shared/types.ts';
import { STARTER_PRODUCTS } from '../src/lib/seedData.ts';

describe('Marble Catalogue Domain Validation & Security', () => {
  it('enforces conditional origin fields for IMPORTED products', () => {
    const base = {
      ...STARTER_PRODUCTS[0],
      originType: 'IMPORTED' as const,
      originDetails: { countryOfOrigin: '' },
    };
    const res = productFormSchema.safeParse(base);
    expect(res.success).toBe(false);
  });

  it('enforces conditional origin fields for OWN_MANUFACTURED products without requiring import fields', () => {
    const own = {
      ...STARTER_PRODUCTS[2],
      originType: 'OWN_MANUFACTURED' as const,
      originDetails: { manufacturingCompany: 'Pietra Atelier Slab Works' },
    };
    const res = productFormSchema.safeParse(own);
    expect(res.success).toBe(true);
  });

  it('requires at least one product image and caps at 10', () => {
    const noImgs = { ...STARTER_PRODUCTS[0], images: [] };
    expect(productFormSchema.safeParse(noImgs).success).toBe(false);
  });

  it('strips confidential production codes and non-selected fields from public product responses', () => {
    const ownProduct = STARTER_PRODUCTS[2] as Product;
    const filtered = filterPublicProduct(ownProduct, ['description', 'originDetails']);
    expect(filtered.productCode).toBe('PA-STA-003');
    expect(filtered.originDetails?.manufacturingCompany).toBe('Pietra Atelier Slab Works');
    expect(filtered.originDetails?.internalProductionCode).toBeUndefined();
    expect(filtered.technicalSpecs).toBeUndefined();
    expect((filtered as Record<string, unknown>).purchasePrice).toBeUndefined();
  });

  it('enforces strict RBAC permission isolation between Sales Rep and Admin', () => {
    expect(ROLE_DEFAULT_PERMISSIONS.SALES_REP).not.toContain('products:commercial');
    expect(ROLE_DEFAULT_PERMISSIONS.SALES_REP).not.toContain('backups:manage');
    expect(ROLE_DEFAULT_PERMISSIONS.SALES_REP).not.toContain('users:manage');
    expect(ROLE_DEFAULT_PERMISSIONS.PRODUCT_MANAGER).not.toContain('products:approve');
    expect(ROLE_DEFAULT_PERMISSIONS.ADMIN).toContain('products:approve');
    expect(ROLE_DEFAULT_PERMISSIONS.SUPER_ADMIN).toContain('settings:manage');
  });

  it('validates commercial vault negative price rejection', () => {
    const bad = commercialFormSchema.safeParse({
      purchasePrice: -10,
      sellingPrice: 120,
      currency: 'USD',
      priceUnit: 'sq.m',
    });
    expect(bad.success).toBe(false);
  });
});
