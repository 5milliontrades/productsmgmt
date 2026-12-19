import { z } from 'zod';

export const productImageSchema = z.object({
  id: z.string().min(1).max(128),
  url: z.string().min(1).max(500),
  mediumUrl: z.string().min(1).max(500),
  thumbnailUrl: z.string().min(1).max(500),
  viewType: z.enum([
    'FRONT_VIEW',
    'CLOSE_UP',
    'TEXTURE',
    'SIDE_EDGE',
    'INSTALLED_APPLICATION',
  ]),
  caption: z.string().max(180).optional(),
  sortOrder: z.number().int().min(0).max(50),
  isMain: z.boolean(),
});

export const technicalSpecsSchema = z.object({
  waterAbsorption: z.string().max(80).optional(),
  compressiveStrength: z.string().max(80).optional(),
  flexuralStrength: z.string().max(80).optional(),
  density: z.string().max(80).optional(),
  mohsHardness: z.string().max(80).optional(),
  porosity: z.string().max(80).optional(),
  slipResistance: z.string().max(80).optional(),
});

export const productFormSchema = z
  .object({
    productCode: z
      .string()
      .min(2, 'Product code is required')
      .max(40)
      .regex(/^[A-Z0-9\-_]+$/, 'Use uppercase letters, numbers, hyphens, or underscores'),
    productName: z.string().min(2, 'Product name is required').max(140),
    alternativeName: z.string().max(140).optional(),
    slug: z
      .string()
      .min(2)
      .max(160)
      .regex(/^[a-z0-9\-]+$/, 'Slug must be lowercase letters, numbers, and hyphens'),
    categoryId: z.string().min(1, 'Category is required').max(128),
    categoryName: z.string().min(1).max(80),
    subcategory: z.string().max(80).optional(),
    brandId: z.string().max(128).optional(),
    brandName: z.string().max(100).optional(),
    manufacturer: z.string().max(120).optional(),
    materialType: z.enum([
      'Marble',
      'Granite',
      'Travertine',
      'Onyx',
      'Quartzite',
      'Limestone',
      'Dolomite',
    ]),
    description: z.string().max(3000).optional(),
    colour: z.string().min(1, 'Colour is required').max(80),
    design: z.string().max(100).optional(),
    pattern: z.string().max(100).optional(),
    surfaceFinish: z.string().min(1, 'Surface finish is required').max(80),
    texture: z.string().max(80).optional(),
    thicknessMm: z.number().min(0).max(5000).optional(),
    lengthMm: z.number().min(0).max(20000).optional(),
    widthMm: z.number().min(0).max(20000).optional(),
    weightKg: z.number().min(0).max(50000).optional(),
    measurementUnit: z.string().max(20).optional(),
    grade: z.string().max(40).optional(),
    usage: z.string().max(300).optional(),
    technicalSpecs: technicalSpecsSchema.optional(),
    originType: z.enum(['OWN_MANUFACTURED', 'IMPORTED', 'THIRD_PARTY']),
    originDetails: z
      .object({
        countryOfOrigin: z.string().max(80).optional(),
        manufacturer: z.string().max(120).optional(),
        importer: z.string().max(120).optional(),
        importReference: z.string().max(100).optional(),
        importDate: z.string().max(40).optional(),
        manufacturingCompany: z.string().max(120).optional(),
        manufacturingLocation: z.string().max(120).optional(),
        internalProductionCode: z.string().max(80).optional(),
        manufacturingDate: z.string().max(40).optional(),
        supplierNamePublic: z.string().max(120).optional(),
        supplierRefPublic: z.string().max(80).optional(),
      })
      .optional(),
    status: z.enum([
      'DRAFT',
      'PENDING_APPROVAL',
      'PUBLISHED',
      'INACTIVE',
      'ARCHIVED',
    ]),
    isPublic: z.boolean(),
    isFeatured: z.boolean(),
    publicVisibleFields: z.array(z.string().max(60)).max(30).optional(),
    images: z.array(productImageSchema).min(1, 'At least one photograph is required').max(10),
  })
  .superRefine((val, ctx) => {
    if (val.originType === 'IMPORTED' && !val.originDetails?.countryOfOrigin?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Country of origin is required for imported products',
        path: ['originDetails', 'countryOfOrigin'],
      });
    }
    if (
      val.originType === 'OWN_MANUFACTURED' &&
      !val.originDetails?.manufacturingCompany?.trim()
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Manufacturing company is required for own-manufactured products',
        path: ['originDetails', 'manufacturingCompany'],
      });
    }
  });

export const commercialFormSchema = z.object({
  purchasePrice: z.number().min(0),
  sellingPrice: z.number().min(0),
  currency: z.string().min(1).max(8),
  priceUnit: z.string().min(1).max(24),
  minOrderQuantity: z.number().min(0).optional(),
  stockQuantity: z.number().min(0).optional(),
  supplierName: z.string().max(140).optional(),
  supplierContact: z.string().max(200).optional(),
  supplierReference: z.string().max(120).optional(),
  internalRemarks: z.string().max(2000).optional(),
});

export const presentationFormSchema = z.object({
  title: z.string().min(1, 'Presentation title is required').max(140),
  customerName: z.string().max(120).optional(),
  customerCompany: z.string().max(140).optional(),
  notes: z.string().max(2000).optional(),
  productIds: z.array(z.string().max(128)).max(50),
  isShared: z.boolean(),
});
