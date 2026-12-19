import { Router, type Request, type Response } from 'express';
import { fetchFirestoreCollection, fetchFirestoreDoc } from './authMiddleware.ts';
import { filterPublicProduct } from '../src/shared/publicFieldFilter.ts';
import type { Category, CompanyPublicSettings, Product } from '../src/shared/types.ts';

export const publicRouter = Router();

publicRouter.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'pietra-atelier-api', timestamp: new Date().toISOString() });
});

/**
 * Public catalogue REST endpoint with server-side field-level filtering,
 * search, category/origin/material filtering, sorting, and pagination.
 */
publicRouter.get('/public/catalogue', async (req: Request, res: Response) => {
  try {
    const [allProducts, company] = await Promise.all([
      fetchFirestoreCollection<Product>('products', undefined, 300),
      fetchFirestoreDoc<CompanyPublicSettings>('company_settings/public'),
    ]);

    const search = String(req.query.q || '').trim().toLowerCase();
    const category = String(req.query.category || '').trim().toLowerCase();
    const material = String(req.query.material || '').trim().toLowerCase();
    const originType = String(req.query.originType || '').trim().toUpperCase();
    const colour = String(req.query.colour || '').trim().toLowerCase();
    const sort = String(req.query.sort || 'newest');
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(50, Math.max(1, Number(req.query.limit || 24)));

    let visible = allProducts.filter((p) => p.status === 'PUBLISHED' && p.isPublic === true);

    if (search) {
      visible = visible.filter((p) =>
        [
          p.productName,
          p.productCode,
          p.alternativeName,
          p.categoryName,
          p.colour,
          p.materialType,
          p.surfaceFinish,
          p.originDetails?.countryOfOrigin,
        ]
          .filter(Boolean)
          .some((val) => String(val).toLowerCase().includes(search)),
      );
    }
    if (category) {
      visible = visible.filter(
        (p) => p.categoryId.toLowerCase() === category || p.categoryName.toLowerCase() === category,
      );
    }
    if (material) {
      visible = visible.filter((p) => p.materialType.toLowerCase() === material);
    }
    if (originType) {
      visible = visible.filter((p) => p.originType === originType);
    }
    if (colour) {
      visible = visible.filter((p) => p.colour.toLowerCase().includes(colour));
    }

    if (sort === 'name-asc') {
      visible.sort((a, b) => a.productName.localeCompare(b.productName));
    } else if (sort === 'featured') {
      visible.sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured));
    }

    const total = visible.length;
    const start = (page - 1) * pageSize;
    const paged = visible
      .slice(start, start + pageSize)
      .map((p) => filterPublicProduct(p, company?.publicDefaultFields));

    res.json({
      items: paged,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    });
  } catch (err) {
    console.error('Public catalogue query error:', err);
    res.status(500).json({ error: 'Unable to load public catalogue' });
  }
});

publicRouter.get('/public/products/:slug', async (req: Request, res: Response) => {
  try {
    const slug = String(req.params.slug || '').toLowerCase();
    const [allProducts, company] = await Promise.all([
      fetchFirestoreCollection<Product>('products', undefined, 300),
      fetchFirestoreDoc<CompanyPublicSettings>('company_settings/public'),
    ]);

    const match = allProducts.find(
      (p) => p.status === 'PUBLISHED' && p.isPublic === true && p.slug.toLowerCase() === slug,
    );
    if (!match) {
      res.status(404).json({ error: 'Public product not found' });
      return;
    }

    res.json({
      product: filterPublicProduct(match, company?.publicDefaultFields),
    });
  } catch (err) {
    console.error('Public product detail error:', err);
    res.status(500).json({ error: 'Unable to load product details' });
  }
});

publicRouter.get('/public/categories', async (_req: Request, res: Response) => {
  try {
    const categories = await fetchFirestoreCollection<Category>('categories', undefined, 100);
    res.json({
      categories: categories.filter((c) => c.isActive).sort((a, b) => a.sortOrder - b.sortOrder),
    });
  } catch (err) {
    console.error('Public categories error:', err);
    res.status(500).json({ error: 'Unable to load categories' });
  }
});
