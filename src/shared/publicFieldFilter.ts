import { DEFAULT_PUBLIC_FIELDS, type Product } from './types.ts';

/**
 * Strips confidential fields and enforces Admin-configured field-level visibility
 * for public visitors and seller presentation exports.
 */
export function filterPublicProduct(
  product: Product,
  globalPublicFields: string[] = DEFAULT_PUBLIC_FIELDS,
): Partial<Product> {
  const allowed = new Set(
    product.publicVisibleFields && product.publicVisibleFields.length > 0
      ? product.publicVisibleFields
      : globalPublicFields,
  );

  const sanitized: Partial<Product> = {
    id: product.id,
    productCode: product.productCode,
    productName: product.productName,
    slug: product.slug,
    categoryId: product.categoryId,
    categoryName: product.categoryName,
    subcategory: product.subcategory,
    materialType: product.materialType,
    colour: product.colour,
    surfaceFinish: product.surfaceFinish,
    originType: product.originType,
    status: product.status,
    isPublic: product.isPublic,
    isFeatured: product.isFeatured,
    images: product.images,
    mainImageUrl: product.mainImageUrl,
  };

  if (allowed.has('alternativeName') && product.alternativeName) {
    sanitized.alternativeName = product.alternativeName;
  }
  if (allowed.has('brandName') && product.brandName) {
    sanitized.brandName = product.brandName;
  }
  if (allowed.has('description') && product.description) {
    sanitized.description = product.description;
  }
  if (allowed.has('design') && product.design) {
    sanitized.design = product.design;
  }
  if (allowed.has('pattern') && product.pattern) {
    sanitized.pattern = product.pattern;
  }
  if (allowed.has('texture') && product.texture) {
    sanitized.texture = product.texture;
  }
  if (allowed.has('dimensions')) {
    sanitized.thicknessMm = product.thicknessMm;
    sanitized.lengthMm = product.lengthMm;
    sanitized.widthMm = product.widthMm;
    sanitized.weightKg = product.weightKg;
    sanitized.measurementUnit = product.measurementUnit;
  }
  if (allowed.has('grade') && product.grade) {
    sanitized.grade = product.grade;
  }
  if (allowed.has('usage') && product.usage) {
    sanitized.usage = product.usage;
  }
  if (allowed.has('technicalSpecs') && product.technicalSpecs) {
    sanitized.technicalSpecs = product.technicalSpecs;
  }
  if (allowed.has('originDetails') && product.originDetails) {
    sanitized.originDetails = {
      countryOfOrigin: product.originDetails.countryOfOrigin,
      manufacturer: product.originDetails.manufacturer,
      manufacturingCompany: product.originDetails.manufacturingCompany,
      manufacturingLocation: product.originDetails.manufacturingLocation,
      // Never leak internalProductionCode or importReference publicly
    };
  }

  return sanitized;
}
