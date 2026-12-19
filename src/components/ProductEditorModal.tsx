import React, { useEffect, useState } from 'react';
import {
  X,
  Upload,
  Camera,
  ArrowUp,
  ArrowDown,
  Trash2,
  Star,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { authFetch } from '../lib/firebase.ts';
import {
  fetchCommercialVault,
  logAuditEvent,
  saveCommercialVault,
  saveProduct,
} from '../lib/firestoreRepo.ts';
import { commercialFormSchema, productFormSchema } from '../shared/schemas.ts';
import {
  DEFAULT_PUBLIC_FIELDS,
  PUBLIC_CONFIGURABLE_FIELDS,
  type Brand,
  type Category,
  type Country,
  type ImageViewType,
  type MaterialType,
  type OriginType,
  type Product,
  type ProductCommercial,
  type ProductImage,
  type ProductStatus,
} from '../shared/types.ts';

interface Props {
  product: Product | null;
  existingProducts: Product[];
  categories: Category[];
  brands: Brand[];
  countries: Country[];
  maxImages: number;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

const VIEW_TYPES: { value: ImageViewType; label: string }[] = [
  { value: 'FRONT_VIEW', label: 'Front View' },
  { value: 'CLOSE_UP', label: 'Close-up' },
  { value: 'TEXTURE', label: 'Texture' },
  { value: 'SIDE_EDGE', label: 'Side / Edge' },
  { value: 'INSTALLED_APPLICATION', label: 'Installed Application' },
];

export const ProductEditorModal: React.FC<Props> = ({
  product,
  existingProducts,
  categories,
  brands,
  countries,
  maxImages,
  onClose,
  onSaved,
}) => {
  const { user, hasPermission } = useAuth();
  const isNew = !product;
  const canApprove = hasPermission('products:approve');
  const canCommercial = hasPermission('products:commercial');

  const [productId] = useState(() => product?.id || `prod_${Date.now()}`);
  const [tab, setTab] = useState<'general' | 'origin' | 'images' | 'commercial' | 'visibility'>('general');

  // General & Specs state
  const [productCode, setProductCode] = useState(product?.productCode || '');
  const [productName, setProductName] = useState(product?.productName || '');
  const [alternativeName, setAlternativeName] = useState(product?.alternativeName || '');
  const [slug, setSlug] = useState(product?.slug || '');
  const [categoryId, setCategoryId] = useState(product?.categoryId || categories[0]?.id || '');
  const [subcategory, setSubcategory] = useState(product?.subcategory || '');
  const [brandId, setBrandId] = useState(product?.brandId || '');
  const [manufacturer, setManufacturer] = useState(product?.manufacturer || '');
  const [materialType, setMaterialType] = useState<MaterialType>(product?.materialType || 'Marble');
  const [description, setDescription] = useState(product?.description || '');
  const [colour, setColour] = useState(product?.colour || '');
  const [design, setDesign] = useState(product?.design || '');
  const [pattern, setPattern] = useState(product?.pattern || '');
  const [surfaceFinish, setSurfaceFinish] = useState(product?.surfaceFinish || 'Polished');
  const [texture, setTexture] = useState(product?.texture || '');
  const [thicknessMm, setThicknessMm] = useState<string>(product?.thicknessMm?.toString() || '20');
  const [lengthMm, setLengthMm] = useState<string>(product?.lengthMm?.toString() || '');
  const [widthMm, setWidthMm] = useState<string>(product?.widthMm?.toString() || '');
  const [weightKg, setWeightKg] = useState<string>(product?.weightKg?.toString() || '');
  const [measurementUnit, setMeasurementUnit] = useState(product?.measurementUnit || 'sq.m');
  const [grade, setGrade] = useState(product?.grade || '');
  const [usage, setUsage] = useState(product?.usage || '');
  const [waterAbsorption, setWaterAbsorption] = useState(product?.technicalSpecs?.waterAbsorption || '');
  const [compressiveStrength, setCompressiveStrength] = useState(product?.technicalSpecs?.compressiveStrength || '');
  const [density, setDensity] = useState(product?.technicalSpecs?.density || '');
  const [mohsHardness, setMohsHardness] = useState(product?.technicalSpecs?.mohsHardness || '');

  // Origin classification
  const [originType, setOriginType] = useState<OriginType>(product?.originType || 'IMPORTED');
  const [countryOfOrigin, setCountryOfOrigin] = useState(product?.originDetails?.countryOfOrigin || '');
  const [originManufacturer, setOriginManufacturer] = useState(product?.originDetails?.manufacturer || '');
  const [importer, setImporter] = useState(product?.originDetails?.importer || '');
  const [importReference, setImportReference] = useState(product?.originDetails?.importReference || '');
  const [importDate, setImportDate] = useState(product?.originDetails?.importDate || '');
  const [manufacturingCompany, setManufacturingCompany] = useState(product?.originDetails?.manufacturingCompany || '');
  const [manufacturingLocation, setManufacturingLocation] = useState(product?.originDetails?.manufacturingLocation || '');
  const [internalProductionCode, setInternalProductionCode] = useState(product?.originDetails?.internalProductionCode || '');
  const [manufacturingDate, setManufacturingDate] = useState(product?.originDetails?.manufacturingDate || '');
  const [supplierNamePublic, setSupplierNamePublic] = useState(product?.originDetails?.supplierNamePublic || '');
  const [supplierRefPublic, setSupplierRefPublic] = useState(product?.originDetails?.supplierRefPublic || '');

  // Status & public visibility
  const [status, setStatus] = useState<ProductStatus>(product?.status || 'DRAFT');
  const [isPublic, setIsPublic] = useState<boolean>(product?.isPublic ?? true);
  const [isFeatured, setIsFeatured] = useState<boolean>(product?.isFeatured ?? false);
  const [publicVisibleFields, setPublicVisibleFields] = useState<string[]>(
    product?.publicVisibleFields && product.publicVisibleFields.length > 0
      ? product.publicVisibleFields
      : DEFAULT_PUBLIC_FIELDS,
  );

  // Images
  const [images, setImages] = useState<ProductImage[]>(product?.images || []);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  // Commercial Vault
  const [purchasePrice, setPurchasePrice] = useState('0');
  const [sellingPrice, setSellingPrice] = useState('0');
  const [currency, setCurrency] = useState('USD');
  const [priceUnit, setPriceUnit] = useState('sq.m');
  const [minOrderQuantity, setMinOrderQuantity] = useState('10');
  const [stockQuantity, setStockQuantity] = useState('0');
  const [supplierName, setSupplierName] = useState('');
  const [supplierContact, setSupplierContact] = useState('');
  const [supplierReference, setSupplierReference] = useState('');
  const [internalRemarks, setInternalRemarks] = useState('');

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!product && productName && !slug) {
      setSlug(
        productName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, ''),
      );
    }
  }, [productName]);

  useEffect(() => {
    if (product && canCommercial) {
      fetchCommercialVault(product.id)
        .then((c: ProductCommercial | null) => {
          if (!c) return;
          setPurchasePrice(String(c.purchasePrice));
          setSellingPrice(String(c.sellingPrice));
          setCurrency(c.currency);
          setPriceUnit(c.priceUnit);
          setMinOrderQuantity(String(c.minOrderQuantity ?? 0));
          setStockQuantity(String(c.stockQuantity ?? 0));
          setSupplierName(c.supplierName || '');
          setSupplierContact(c.supplierContact || '');
          setSupplierReference(c.supplierReference || '');
          setInternalRemarks(c.internalRemarks || '');
        })
        .catch(() => undefined);
    }
  }, [product?.id, canCommercial]);

  const handleFilesUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    if (images.length + fileList.length > maxImages) {
      setErrorMsg(`Maximum ${maxImages} photographs allowed per product.`);
      return;
    }

    setUploading(true);
    setErrorMsg(null);
    try {
      const formData = new FormData();
      Array.from(fileList).forEach((file) => formData.append('images', file));
      formData.append('viewType', 'FRONT_VIEW');

      const resp = await authFetch(`/api/v1/products/${productId}/images`, {
        method: 'POST',
        body: formData,
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json.error || 'Image upload failed');
      }

      const newlyUploaded: ProductImage[] = json.images.map(
        (img: { id: string; url: string; mediumUrl: string; thumbnailUrl: string }, i: number) => ({
          id: img.id,
          url: img.url,
          mediumUrl: img.mediumUrl,
          thumbnailUrl: img.thumbnailUrl,
          viewType: 'FRONT_VIEW',
          caption: '',
          sortOrder: images.length + i,
          isMain: images.length === 0 && i === 0,
        }),
      );
      setImages((prev) => [...prev, ...newlyUploaded]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to upload image');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteImage = async (imgId: string) => {
    setImages((prev) => {
      const remaining = prev.filter((img) => img.id !== imgId);
      if (remaining.length > 0 && !remaining.some((r) => r.isMain)) {
        remaining[0].isMain = true;
      }
      return remaining.map((r, idx) => ({ ...r, sortOrder: idx }));
    });
    if (!imgId.startsWith('cal-') && !imgId.startsWith('ner-')) {
      await authFetch(`/api/v1/products/${productId}/images/${imgId}`, {
        method: 'DELETE',
      }).catch(() => undefined);
    }
  };

  const moveImage = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= images.length) return;
    setImages((prev) => {
      const copy = [...prev];
      const temp = copy[idx];
      copy[idx] = copy[nextIdx];
      copy[nextIdx] = temp;
      return copy.map((img, i) => ({ ...img, sortOrder: i }));
    });
  };

  const setMainImage = (idx: number) => {
    setImages((prev) => prev.map((img, i) => ({ ...img, isMain: i === idx })));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setErrorMsg(null);

    const normalizedCode = productCode.trim().toUpperCase();
    const duplicate = existingProducts.find(
      (p) => p.productCode.toUpperCase() === normalizedCode && p.id !== productId,
    );
    if (duplicate) {
      setErrorMsg(`Product code "${normalizedCode}" already exists on "${duplicate.productName}".`);
      return;
    }

    const selectedCat = categories.find((c) => c.id === categoryId);
    const selectedBrand = brands.find((b) => b.id === brandId);
    const mainImg = images.find((i) => i.isMain) || images[0];

    const finalSlug =
      (slug || productName)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || `stone-${Date.now()}`;

    const candidate = {
      productCode: normalizedCode,
      productName: productName.trim(),
      alternativeName: alternativeName.trim() || undefined,
      slug: finalSlug,
      categoryId,
      categoryName: selectedCat?.name || 'Marble',
      subcategory: subcategory.trim() || undefined,
      brandId: brandId || undefined,
      brandName: selectedBrand?.name || undefined,
      manufacturer: manufacturer.trim() || undefined,
      materialType,
      description: description.trim() || undefined,
      colour: colour.trim(),
      design: design.trim() || undefined,
      pattern: pattern.trim() || undefined,
      surfaceFinish: surfaceFinish.trim(),
      texture: texture.trim() || undefined,
      thicknessMm: thicknessMm ? Number(thicknessMm) : undefined,
      lengthMm: lengthMm ? Number(lengthMm) : undefined,
      widthMm: widthMm ? Number(widthMm) : undefined,
      weightKg: weightKg ? Number(weightKg) : undefined,
      measurementUnit: measurementUnit.trim() || 'sq.m',
      grade: grade.trim() || undefined,
      usage: usage.trim() || undefined,
      technicalSpecs: {
        waterAbsorption: waterAbsorption.trim() || undefined,
        compressiveStrength: compressiveStrength.trim() || undefined,
        density: density.trim() || undefined,
        mohsHardness: mohsHardness.trim() || undefined,
      },
      originType,
      originDetails:
        originType === 'IMPORTED'
          ? {
              countryOfOrigin: countryOfOrigin.trim(),
              manufacturer: originManufacturer.trim() || undefined,
              importer: importer.trim() || undefined,
              importReference: importReference.trim() || undefined,
              importDate: importDate.trim() || undefined,
            }
          : originType === 'OWN_MANUFACTURED'
            ? {
                countryOfOrigin: 'Domestic',
                manufacturingCompany: manufacturingCompany.trim(),
                manufacturingLocation: manufacturingLocation.trim() || undefined,
                internalProductionCode: internalProductionCode.trim() || undefined,
                manufacturingDate: manufacturingDate.trim() || undefined,
              }
            : {
                countryOfOrigin: countryOfOrigin.trim() || undefined,
                supplierNamePublic: supplierNamePublic.trim() || undefined,
                supplierRefPublic: supplierRefPublic.trim() || undefined,
              },
      status: canApprove ? status : status === 'PUBLISHED' ? 'PENDING_APPROVAL' : status,
      isPublic,
      isFeatured,
      publicVisibleFields,
      images,
    };

    const parsed = productFormSchema.safeParse(candidate);
    if (!parsed.success) {
      const firstErr = parsed.error.issues[0];
      setErrorMsg(`${firstErr.path.join('.')}: ${firstErr.message}`);
      return;
    }

    // Remove undefined nested properties before writing to Firestore
    const cleanPayload = JSON.parse(JSON.stringify(parsed.data));

    setSaving(true);
    try {
      await saveProduct(
        {
          ...cleanPayload,
          id: productId,
          mainImageUrl: mainImg.mediumUrl || mainImg.url,
          createdBy: product?.createdBy || user.uid,
          approvedBy:
            cleanPayload.status === 'PUBLISHED'
              ? product?.approvedBy || user.uid
              : product?.approvedBy || null,
        },
        isNew,
      );

      if (canCommercial) {
        const commParsed = commercialFormSchema.safeParse({
          purchasePrice: Number(purchasePrice || 0),
          sellingPrice: Number(sellingPrice || 0),
          currency: currency || 'USD',
          priceUnit: priceUnit || 'sq.m',
          minOrderQuantity: Number(minOrderQuantity || 0),
          stockQuantity: Number(stockQuantity || 0),
          supplierName: supplierName.trim() || undefined,
          supplierContact: supplierContact.trim() || undefined,
          supplierReference: supplierReference.trim() || undefined,
          internalRemarks: internalRemarks.trim() || undefined,
        });
        if (commParsed.success) {
          await saveCommercialVault(productId, {
            ...JSON.parse(JSON.stringify(commParsed.data)),
            updatedBy: user.uid,
          });
        }
      }

      await logAuditEvent(
        'activity_logs',
        user.uid,
        user.email || '',
        isNew ? 'PRODUCT_CREATED' : 'PRODUCT_UPDATED',
        'PRODUCT',
        productId,
        `${isNew ? 'Created' : 'Updated'} ${cleanPayload.productCode} — ${cleanPayload.productName}`,
      );

      await onSaved();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save product');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-2 sm:p-6">
      <div className="bg-white border border-[#E5E2DC] rounded-lg w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E5E2DC] flex items-center justify-between">
          <div>
            <p className="text-xs text-[#6F6C66]">
              {isNew ? 'New Stone Master Record' : `Editing ${product.productCode}`}
            </p>
            <h2 className="font-display text-2xl font-semibold text-[#18181B]">
              {isNew ? 'Add Marble / Stone Sample' : product.productName}
            </h2>
          </div>
          <button type="button" onClick={onClose} className="p-2 text-[#6F6C66] hover:text-[#18181B]">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-6 py-2.5 bg-[#F8F7F4] border-b border-[#E5E2DC] flex items-center gap-2 overflow-x-auto">
          {[
            { id: 'general', label: '1. Specifications' },
            { id: 'origin', label: '2. Origin Classification' },
            { id: 'images', label: `3. Photographs (${images.length}/${maxImages})` },
            { id: 'visibility', label: '4. Status & Public Fields' },
            ...(canCommercial ? [{ id: 'commercial', label: '5. Commercial Vault' }] : []),
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                tab === t.id
                  ? 'bg-[#18181B] text-white'
                  : 'text-[#52525B] hover:text-[#18181B] bg-white border border-[#E5E2DC]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
          {errorMsg && (
            <div className="p-3.5 rounded-md bg-red-50 border border-red-200 text-xs text-red-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {tab === 'general' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <label className="block text-xs font-medium text-[#52525B] mb-1">
                  Unique Product Code *
                </label>
                <input
                  required
                  value={productCode}
                  onChange={(e) => setProductCode(e.target.value.toUpperCase())}
                  placeholder="PA-CAL-008"
                  className="w-full px-3 py-2 font-mono text-xs border border-[#D6D2C9] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] mb-1">
                  Product Name *
                </label>
                <input
                  required
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  placeholder="Calacatta Viola Extra"
                  className="w-full px-3 py-2 text-sm border border-[#D6D2C9] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] mb-1">
                  Alternative Name
                </label>
                <input
                  value={alternativeName}
                  onChange={(e) => setAlternativeName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#D6D2C9] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] mb-1">
                  URL Slug *
                </label>
                <input
                  required
                  value={slug}
                  onChange={(e) => setSlug(e.target.value.toLowerCase())}
                  className="w-full px-3 py-2 font-mono text-xs border border-[#D6D2C9] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] mb-1">Category *</label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#D6D2C9] rounded-md"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] mb-1">Subcategory</label>
                <input
                  value={subcategory}
                  onChange={(e) => setSubcategory(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#D6D2C9] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] mb-1">Brand / Quarry</label>
                <select
                  value={brandId}
                  onChange={(e) => setBrandId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#D6D2C9] rounded-md"
                >
                  <option value="">Select Brand</option>
                  {brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.country})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] mb-1">Material Type *</label>
                <select
                  value={materialType}
                  onChange={(e) => setMaterialType(e.target.value as MaterialType)}
                  className="w-full px-3 py-2 text-sm border border-[#D6D2C9] rounded-md"
                >
                  {['Marble', 'Granite', 'Travertine', 'Onyx', 'Quartzite', 'Limestone', 'Dolomite'].map(
                    (m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ),
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] mb-1">Colour *</label>
                <input
                  required
                  value={colour}
                  onChange={(e) => setColour(e.target.value)}
                  placeholder="Warm White & Gold"
                  className="w-full px-3 py-2 text-sm border border-[#D6D2C9] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] mb-1">Surface Finish *</label>
                <input
                  required
                  value={surfaceFinish}
                  onChange={(e) => setSurfaceFinish(e.target.value)}
                  placeholder="Polished / Honed / Brushed"
                  className="w-full px-3 py-2 text-sm border border-[#D6D2C9] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] mb-1">Design / Pattern</label>
                <input
                  value={pattern}
                  onChange={(e) => setPattern(e.target.value)}
                  placeholder="Bookmatch Veined"
                  className="w-full px-3 py-2 text-sm border border-[#D6D2C9] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] mb-1">Texture / Grade</label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={texture}
                    onChange={(e) => setTexture(e.target.value)}
                    placeholder="Texture"
                    className="w-full px-3 py-2 text-sm border border-[#D6D2C9] rounded-md"
                  />
                  <input
                    value={grade}
                    onChange={(e) => setGrade(e.target.value)}
                    placeholder="Grade (A+)"
                    className="w-full px-3 py-2 text-sm border border-[#D6D2C9] rounded-md"
                  />
                </div>
              </div>
              <div className="sm:col-span-2 grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div>
                  <label className="block text-xs text-[#52525B] mb-1">Thickness (mm)</label>
                  <input
                    type="number"
                    value={thicknessMm}
                    onChange={(e) => setThicknessMm(e.target.value)}
                    className="w-full px-3 py-2 font-mono text-xs border border-[#D6D2C9] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#52525B] mb-1">Length (mm)</label>
                  <input
                    type="number"
                    value={lengthMm}
                    onChange={(e) => setLengthMm(e.target.value)}
                    className="w-full px-3 py-2 font-mono text-xs border border-[#D6D2C9] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#52525B] mb-1">Width (mm)</label>
                  <input
                    type="number"
                    value={widthMm}
                    onChange={(e) => setWidthMm(e.target.value)}
                    className="w-full px-3 py-2 font-mono text-xs border border-[#D6D2C9] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#52525B] mb-1">Weight (kg)</label>
                  <input
                    type="number"
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    className="w-full px-3 py-2 font-mono text-xs border border-[#D6D2C9] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#52525B] mb-1">Unit</label>
                  <input
                    value={measurementUnit}
                    onChange={(e) => setMeasurementUnit(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#D6D2C9] rounded-md"
                  />
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#52525B] mb-1">
                  Recommended Applications
                </label>
                <input
                  value={usage}
                  onChange={(e) => setUsage(e.target.value)}
                  placeholder="Flooring, Feature Walls, Kitchen Islands, Bath Suites"
                  className="w-full px-3 py-2 text-sm border border-[#D6D2C9] rounded-md"
                />
              </div>
              <div className="sm:col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-3">
                <input
                  value={waterAbsorption}
                  onChange={(e) => setWaterAbsorption(e.target.value)}
                  placeholder="Water Abs. (0.18%)"
                  className="px-3 py-2 font-mono text-xs border border-[#D6D2C9] rounded-md"
                />
                <input
                  value={compressiveStrength}
                  onChange={(e) => setCompressiveStrength(e.target.value)}
                  placeholder="Compressive (132 MPa)"
                  className="px-3 py-2 font-mono text-xs border border-[#D6D2C9] rounded-md"
                />
                <input
                  value={density}
                  onChange={(e) => setDensity(e.target.value)}
                  placeholder="Density (2,710 kg/m³)"
                  className="px-3 py-2 font-mono text-xs border border-[#D6D2C9] rounded-md"
                />
                <input
                  value={mohsHardness}
                  onChange={(e) => setMohsHardness(e.target.value)}
                  placeholder="Mohs (3.5)"
                  className="px-3 py-2 font-mono text-xs border border-[#D6D2C9] rounded-md"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#52525B] mb-1">
                  Product Description
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#D6D2C9] rounded-md"
                />
              </div>
            </div>
          )}

          {tab === 'origin' && (
            <div className="space-y-5">
              <div>
                <label className="block text-xs font-medium text-[#52525B] mb-2">
                  Origin Classification *
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    { value: 'IMPORTED', label: 'Imported Stone' },
                    { value: 'OWN_MANUFACTURED', label: 'Own Manufactured' },
                    { value: 'THIRD_PARTY', label: 'Locally Purchased / 3rd-Party' },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setOriginType(opt.value as OriginType)}
                      className={`p-3 text-xs font-medium rounded-md border text-left transition-colors ${
                        originType === opt.value
                          ? 'bg-[#18181B] text-white border-[#18181B]'
                          : 'bg-white text-[#18181B] border-[#D6D2C9]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {originType === 'IMPORTED' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div>
                    <label className="block text-xs text-[#52525B] mb-1">Country of Origin *</label>
                    <input
                      list="countries-datalist"
                      value={countryOfOrigin}
                      onChange={(e) => setCountryOfOrigin(e.target.value)}
                      placeholder="Italy"
                      className="w-full px-3 py-2 border border-[#D6D2C9] rounded-md"
                    />
                    <datalist id="countries-datalist">
                      {countries.map((c) => (
                        <option key={c.id} value={c.name} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="block text-xs text-[#52525B] mb-1">Quarry / Manufacturer</label>
                    <input
                      value={originManufacturer}
                      onChange={(e) => setOriginManufacturer(e.target.value)}
                      className="w-full px-3 py-2 border border-[#D6D2C9] rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#52525B] mb-1">Importer</label>
                    <input
                      value={importer}
                      onChange={(e) => setImporter(e.target.value)}
                      className="w-full px-3 py-2 border border-[#D6D2C9] rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#52525B] mb-1">Import Reference</label>
                    <input
                      value={importReference}
                      onChange={(e) => setImportReference(e.target.value)}
                      className="w-full px-3 py-2 font-mono text-xs border border-[#D6D2C9] rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#52525B] mb-1">Import Date</label>
                    <input
                      type="date"
                      value={importDate}
                      onChange={(e) => setImportDate(e.target.value)}
                      className="w-full px-3 py-2 border border-[#D6D2C9] rounded-md"
                    />
                  </div>
                </div>
              )}

              {originType === 'OWN_MANUFACTURED' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div>
                    <label className="block text-xs text-[#52525B] mb-1">
                      Manufacturing Company *
                    </label>
                    <input
                      value={manufacturingCompany}
                      onChange={(e) => setManufacturingCompany(e.target.value)}
                      placeholder="Pietra Atelier Slab Works"
                      className="w-full px-3 py-2 border border-[#D6D2C9] rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#52525B] mb-1">
                      Manufacturing Location
                    </label>
                    <input
                      value={manufacturingLocation}
                      onChange={(e) => setManufacturingLocation(e.target.value)}
                      className="w-full px-3 py-2 border border-[#D6D2C9] rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#52525B] mb-1">
                      Internal Production Code
                    </label>
                    <input
                      value={internalProductionCode}
                      onChange={(e) => setInternalProductionCode(e.target.value)}
                      className="w-full px-3 py-2 font-mono text-xs border border-[#D6D2C9] rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#52525B] mb-1">Manufacturing Date</label>
                    <input
                      type="date"
                      value={manufacturingDate}
                      onChange={(e) => setManufacturingDate(e.target.value)}
                      className="w-full px-3 py-2 border border-[#D6D2C9] rounded-md"
                    />
                  </div>
                </div>
              )}

              {originType === 'THIRD_PARTY' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div>
                    <label className="block text-xs text-[#52525B] mb-1">Supplier</label>
                    <input
                      value={supplierNamePublic}
                      onChange={(e) => setSupplierNamePublic(e.target.value)}
                      className="w-full px-3 py-2 border border-[#D6D2C9] rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#52525B] mb-1">Supplier Reference</label>
                    <input
                      value={supplierRefPublic}
                      onChange={(e) => setSupplierRefPublic(e.target.value)}
                      className="w-full px-3 py-2 font-mono text-xs border border-[#D6D2C9] rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#52525B] mb-1">
                      Country of Origin (if known)
                    </label>
                    <input
                      value={countryOfOrigin}
                      onChange={(e) => setCountryOfOrigin(e.target.value)}
                      className="w-full px-3 py-2 border border-[#D6D2C9] rounded-md"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'images' && (
            <div className="space-y-5">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  handleFilesUpload(e.dataTransfer.files);
                }}
                className={`border-2 border-dashed rounded-lg p-6 text-center transition-colors ${
                  dragOver ? 'border-[#B08D57] bg-[#B08D57]/5' : 'border-[#D6D2C9] bg-[#F8F7F4]'
                }`}
              >
                <p className="text-sm font-medium text-[#18181B]">
                  Upload 4–5 recommended sample photographs (Max {maxImages})
                </p>
                <p className="mt-1 text-xs text-[#6F6C66]">
                  Drag & drop JPG, PNG, or WEBP files here, browse gallery, or capture directly with mobile camera.
                </p>

                <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                  <label className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#18181B] text-white text-xs font-medium rounded-md cursor-pointer hover:bg-zinc-800">
                    <Upload className="w-3.5 h-3.5" />
                    {uploading ? 'Optimizing via Sharp...' : 'Choose Files / Gallery'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      disabled={uploading}
                      onChange={(e) => handleFilesUpload(e.target.files)}
                      className="hidden"
                    />
                  </label>

                  <label className="inline-flex items-center gap-2 px-4 py-2.5 border border-[#D6D2C9] bg-white text-[#18181B] text-xs font-medium rounded-md cursor-pointer hover:bg-[#F2F0EB]">
                    <Camera className="w-3.5 h-3.5 text-[#B08D57]" />
                    Take Photo (Mobile Camera)
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      disabled={uploading}
                      onChange={(e) => handleFilesUpload(e.target.files)}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {images.length > 0 && (
                <div className="space-y-3">
                  {images.map((img, idx) => (
                    <div
                      key={img.id}
                      className="p-3 bg-white border border-[#E5E2DC] rounded-md flex flex-col sm:flex-row items-start sm:items-center gap-4"
                    >
                      <img
                        src={img.thumbnailUrl || img.url}
                        alt={img.caption || `Sample ${idx + 1}`}
                        className="w-28 aspect-[4/3] object-cover rounded border border-[#E5E2DC] shrink-0"
                      />

                      <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2 w-full">
                        <select
                          value={img.viewType}
                          onChange={(e) => {
                            const val = e.target.value as ImageViewType;
                            setImages((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, viewType: val } : item)),
                            );
                          }}
                          className="px-2.5 py-2 text-xs border border-[#D6D2C9] rounded"
                        >
                          {VIEW_TYPES.map((vt) => (
                            <option key={vt.value} value={vt.value}>
                              {vt.label}
                            </option>
                          ))}
                        </select>
                        <input
                          value={img.caption || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setImages((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, caption: val } : item)),
                            );
                          }}
                          placeholder="Image caption..."
                          className="px-2.5 py-2 text-xs border border-[#D6D2C9] rounded"
                        />
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setMainImage(idx)}
                          title="Set as main image"
                          className={`p-2 rounded border text-xs ${
                            img.isMain
                              ? 'bg-[#B08D57] text-white border-[#B08D57]'
                              : 'border-[#E5E2DC] text-[#6F6C66]'
                          }`}
                        >
                          <Star className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveImage(idx, -1)}
                          className="p-2 rounded border border-[#E5E2DC] disabled:opacity-30"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === images.length - 1}
                          onClick={() => moveImage(idx, 1)}
                          className="p-2 rounded border border-[#E5E2DC] disabled:opacity-30"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteImage(img.id)}
                          className="p-2 rounded border border-[#E5E2DC] text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'visibility' && (
            <div className="space-y-5 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">
                    Product Workflow Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ProductStatus)}
                    className="w-full px-3 py-2 border border-[#D6D2C9] rounded-md"
                  >
                    <option value="DRAFT">Draft</option>
                    <option value="PENDING_APPROVAL">Pending Approval</option>
                    {canApprove && <option value="PUBLISHED">Published</option>}
                    {canApprove && <option value="INACTIVE">Inactive</option>}
                    {canApprove && <option value="ARCHIVED">Archived</option>}
                  </select>
                </div>

                <div className="flex flex-col justify-end gap-2">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-[#18181B]">
                    <input
                      type="checkbox"
                      checked={isPublic}
                      onChange={(e) => setIsPublic(e.target.checked)}
                    />
                    Visible in Public Customer Catalogue (/catalogue)
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-[#18181B]">
                    <input
                      type="checkbox"
                      checked={isFeatured}
                      onChange={(e) => setIsFeatured(e.target.checked)}
                    />
                    Feature on Public Catalogue Hero Grid
                  </label>
                </div>
              </div>

              <div className="pt-4 border-t border-[#E5E2DC]">
                <p className="text-xs font-semibold text-[#18181B] mb-2">
                  Publicly Visible Specification Fields
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {PUBLIC_CONFIGURABLE_FIELDS.map((field) => {
                    const checked = publicVisibleFields.includes(field.key);
                    return (
                      <label
                        key={field.key}
                        className="flex items-center gap-2 text-xs text-[#52525B] p-2 rounded border border-[#E5E2DC] bg-[#F8F7F4]"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            setPublicVisibleFields((prev) =>
                              e.target.checked
                                ? [...prev, field.key]
                                : prev.filter((k) => k !== field.key),
                            );
                          }}
                        />
                        {field.label}
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === 'commercial' && canCommercial && (
            <div className="space-y-4 text-sm">
              <p className="text-xs text-[#6F6C66]">
                Protected Commercial Vault — strictly isolated from public catalogue and unpermitted roles.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs text-[#52525B] mb-1">Purchase Price</label>
                  <input
                    type="number"
                    step="0.01"
                    value={purchasePrice}
                    onChange={(e) => setPurchasePrice(e.target.value)}
                    className="w-full px-3 py-2 font-mono text-xs border border-[#D6D2C9] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#52525B] mb-1">Selling Price</label>
                  <input
                    type="number"
                    step="0.01"
                    value={sellingPrice}
                    onChange={(e) => setSellingPrice(e.target.value)}
                    className="w-full px-3 py-2 font-mono text-xs border border-[#D6D2C9] rounded-md"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs text-[#52525B] mb-1">Currency</label>
                    <input
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                      className="w-full px-3 py-2 font-mono text-xs border border-[#D6D2C9] rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#52525B] mb-1">Unit</label>
                    <input
                      value={priceUnit}
                      onChange={(e) => setPriceUnit(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-[#D6D2C9] rounded-md"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-[#52525B] mb-1">Min Order Qty</label>
                  <input
                    type="number"
                    value={minOrderQuantity}
                    onChange={(e) => setMinOrderQuantity(e.target.value)}
                    className="w-full px-3 py-2 font-mono text-xs border border-[#D6D2C9] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#52525B] mb-1">Stock Quantity</label>
                  <input
                    type="number"
                    value={stockQuantity}
                    onChange={(e) => setStockQuantity(e.target.value)}
                    className="w-full px-3 py-2 font-mono text-xs border border-[#D6D2C9] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#52525B] mb-1">Supplier Name</label>
                  <input
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#D6D2C9] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#52525B] mb-1">Supplier Contact</label>
                  <input
                    value={supplierContact}
                    onChange={(e) => setSupplierContact(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#D6D2C9] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#52525B] mb-1">Supplier Ref</label>
                  <input
                    value={supplierReference}
                    onChange={(e) => setSupplierReference(e.target.value)}
                    className="w-full px-3 py-2 font-mono text-xs border border-[#D6D2C9] rounded-md"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-[#52525B] mb-1">Internal Confidential Remarks</label>
                <textarea
                  rows={2}
                  value={internalRemarks}
                  onChange={(e) => setInternalRemarks(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#D6D2C9] rounded-md"
                />
              </div>
            </div>
          )}

          <div className="pt-4 border-t border-[#E5E2DC] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 border border-[#D6D2C9] text-xs font-medium rounded-md hover:bg-[#F2F0EB]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploading}
              className="px-5 py-2.5 bg-[#18181B] text-white text-xs font-medium rounded-md hover:bg-zinc-800 disabled:opacity-50"
            >
              {saving ? 'Saving Record...' : isNew ? 'Create Product' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
