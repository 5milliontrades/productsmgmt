export type UserRole =
  | 'SUPER_ADMIN'
  | 'ADMIN'
  | 'PRODUCT_MANAGER'
  | 'SALES_MANAGER'
  | 'SALES_REP'
  | 'VIEWER';

export type PermissionKey =
  | 'products:read'
  | 'products:write'
  | 'products:approve'
  | 'products:archive'
  | 'products:commercial'
  | 'images:upload'
  | 'categories:manage'
  | 'presentations:manage'
  | 'exports:pdf'
  | 'exports:excel'
  | 'backups:manage'
  | 'users:manage'
  | 'settings:manage'
  | 'reports:view';

export const ALL_PERMISSIONS: { key: PermissionKey; label: string; group: string }[] = [
  { key: 'products:read', label: 'View Internal Products', group: 'Catalogue' },
  { key: 'products:write', label: 'Create & Edit Products', group: 'Catalogue' },
  { key: 'products:approve', label: 'Approve & Publish Products', group: 'Catalogue' },
  { key: 'products:archive', label: 'Archive & Deactivate Products', group: 'Catalogue' },
  { key: 'products:commercial', label: 'View & Edit Commercial Pricing / Suppliers', group: 'Commercial Vault' },
  { key: 'images:upload', label: 'Upload & Reorder Sample Images', group: 'Media' },
  { key: 'categories:manage', label: 'Manage Categories, Brands & Countries', group: 'Taxonomy' },
  { key: 'presentations:manage', label: 'Create Customer Presentations', group: 'Sales' },
  { key: 'exports:pdf', label: 'Generate PDF Catalogues', group: 'Exports' },
  { key: 'exports:excel', label: 'Generate Excel & CSV Reports', group: 'Exports' },
  { key: 'reports:view', label: 'View Analytics & Activity Logs', group: 'Analytics' },
  { key: 'users:manage', label: 'Manage Users & Roles', group: 'Administration' },
  { key: 'settings:manage', label: 'Manage Company & Public Settings', group: 'Administration' },
  { key: 'backups:manage', label: 'Create & Restore System Backups', group: 'Administration' },
];

export const ROLE_DEFAULT_PERMISSIONS: Record<UserRole, PermissionKey[]> = {
  SUPER_ADMIN: ALL_PERMISSIONS.map((p) => p.key),
  ADMIN: [
    'products:read',
    'products:write',
    'products:approve',
    'products:archive',
    'products:commercial',
    'images:upload',
    'categories:manage',
    'presentations:manage',
    'exports:pdf',
    'exports:excel',
    'reports:view',
    'users:manage',
    'backups:manage',
  ],
  PRODUCT_MANAGER: [
    'products:read',
    'products:write',
    'images:upload',
    'categories:manage',
    'exports:pdf',
  ],
  SALES_MANAGER: [
    'products:read',
    'presentations:manage',
    'exports:pdf',
    'exports:excel',
    'reports:view',
  ],
  SALES_REP: [
    'products:read',
    'presentations:manage',
    'exports:pdf',
  ],
  VIEWER: ['products:read'],
};

export type OriginType = 'OWN_MANUFACTURED' | 'IMPORTED' | 'THIRD_PARTY';

export type ProductStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'PUBLISHED'
  | 'INACTIVE'
  | 'ARCHIVED';

export type MaterialType =
  | 'Marble'
  | 'Granite'
  | 'Travertine'
  | 'Onyx'
  | 'Quartzite'
  | 'Limestone'
  | 'Dolomite';

export type ImageViewType =
  | 'FRONT_VIEW'
  | 'CLOSE_UP'
  | 'TEXTURE'
  | 'SIDE_EDGE'
  | 'INSTALLED_APPLICATION';

export interface ProductImage {
  id: string;
  url: string;
  mediumUrl: string;
  thumbnailUrl: string;
  viewType: ImageViewType;
  caption?: string;
  sortOrder: number;
  isMain: boolean;
}

export interface TechnicalSpecs {
  waterAbsorption?: string;
  compressiveStrength?: string;
  flexuralStrength?: string;
  density?: string;
  mohsHardness?: string;
  porosity?: string;
  slipResistance?: string;
}

export interface OriginDetails {
  // Imported
  countryOfOrigin?: string;
  manufacturer?: string;
  importer?: string;
  importReference?: string;
  importDate?: string;
  // Own manufactured
  manufacturingCompany?: string;
  manufacturingLocation?: string;
  internalProductionCode?: string;
  manufacturingDate?: string;
  // Third party
  supplierNamePublic?: string;
  supplierRefPublic?: string;
}

export interface Product {
  id: string;
  productCode: string;
  productName: string;
  alternativeName?: string;
  slug: string;
  categoryId: string;
  categoryName: string;
  subcategory?: string;
  brandId?: string;
  brandName?: string;
  manufacturer?: string;
  materialType: MaterialType;
  description?: string;
  colour: string;
  design?: string;
  pattern?: string;
  surfaceFinish: string;
  texture?: string;
  thicknessMm?: number;
  lengthMm?: number;
  widthMm?: number;
  weightKg?: number;
  measurementUnit?: string;
  grade?: string;
  usage?: string;
  technicalSpecs?: TechnicalSpecs;
  originType: OriginType;
  originDetails?: OriginDetails;
  status: ProductStatus;
  isPublic: boolean;
  isFeatured: boolean;
  publicVisibleFields?: string[];
  images: ProductImage[];
  mainImageUrl: string;
  createdBy: string;
  approvedBy?: string | null;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProductCommercial {
  productId: string;
  purchasePrice: number;
  sellingPrice: number;
  currency: string;
  priceUnit: string;
  minOrderQuantity?: number;
  stockQuantity?: number;
  supplierName?: string;
  supplierContact?: string;
  supplierReference?: string;
  internalRemarks?: string;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
  subcategories: string[];
  sortOrder: number;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Brand {
  id: string;
  name: string;
  country: string;
  description?: string;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Country {
  id: string;
  name: string;
  code: string;
  region: string;
  createdAt?: unknown;
}

export interface Presentation {
  id: string;
  title: string;
  customerName?: string;
  customerCompany?: string;
  notes?: string;
  ownerId: string;
  productIds: string[];
  isShared: boolean;
  shareToken?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  permissions: PermissionKey[];
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
  lastLoginAt?: unknown;
}

export interface CompanyPublicSettings {
  companyName: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  maxImagesPerProduct: number;
  maxUploadSizeMb: number;
  publicDefaultFields: string[];
  updatedBy: string;
  updatedAt?: unknown;
}

export interface CompanySecuritySettings {
  lockoutAttempts: number;
  scheduledBackupFrequency: 'MANUAL' | 'DAILY' | 'WEEKLY';
  updatedBy: string;
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorEmail?: string;
  action: string;
  entityType: string;
  entityId?: string;
  summary: string;
  createdAt?: unknown;
}

export const PUBLIC_CONFIGURABLE_FIELDS: { key: string; label: string }[] = [
  { key: 'alternativeName', label: 'Alternative Name' },
  { key: 'brandName', label: 'Brand / Quarry' },
  { key: 'description', label: 'Editorial Description' },
  { key: 'design', label: 'Design Style' },
  { key: 'pattern', label: 'Vein Pattern' },
  { key: 'texture', label: 'Surface Texture' },
  { key: 'dimensions', label: 'Dimensions & Weight' },
  { key: 'grade', label: 'Stone Grade' },
  { key: 'usage', label: 'Recommended Applications' },
  { key: 'technicalSpecs', label: 'Lab Technical Specifications' },
  { key: 'originDetails', label: 'Origin & Provenance Details' },
];

export const DEFAULT_PUBLIC_FIELDS = PUBLIC_CONFIGURABLE_FIELDS.map((f) => f.key);

// ============================================================================
// Nepali Market ERP, CRM, Quotes, Inventory Lots & BI Reporting Types
// ============================================================================

export type AreaUnit = 'sqft' | 'sqm' | 'slab';
export type DisplayCurrency = 'NPR' | 'USD' | 'EUR';

export type LeadStage =
  | 'NEW'
  | 'CONTACTED'
  | 'SHOWROOM_VISIT'
  | 'QUOTE_SENT'
  | 'NEGOTIATION'
  | 'WON'
  | 'LOST';

export type LeadSource =
  | 'WALK_IN'
  | 'ARCHITECT_REFERRAL'
  | 'SOCIAL_MEDIA'
  | 'WHATSAPP'
  | 'WEBSITE'
  | 'EXHIBITION';

export interface Customer {
  id: string;
  name: string;
  companyName?: string;
  customerType: 'HOMEOWNER' | 'ARCHITECT' | 'CONTRACTOR' | 'DEALER' | 'BUILDER';
  phone: string;
  email?: string;
  city: string;
  district?: string;
  panVatNumber?: string;
  creditLimitNpr?: number;
  notes?: string;
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Lead {
  id: string;
  customerName: string;
  customerCompany?: string;
  phone: string;
  email?: string;
  city?: string;
  stage: LeadStage;
  source: LeadSource;
  interestedProductIds: string[];
  interestedProductNames?: string[];
  estimatedAreaSqft?: number;
  estimatedValueNpr?: number;
  lostReason?: string;
  notes?: string;
  ownerId: string;
  ownerEmail?: string;
  nextFollowUpDate?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type QuoteStatus =
  | 'DRAFT'
  | 'SENT'
  | 'APPROVED'
  | 'CONVERTED'
  | 'EXPIRED'
  | 'CANCELLED';

export interface QuoteLineItem {
  productId: string;
  productCode: string;
  productName: string;
  lotCode?: string;
  finish?: string;
  quantitySqft: number;
  slabCount?: number;
  unitPriceNpr: number;
  discountPercent?: number;
  lineTotalNpr: number;
  notes?: string;
}

export interface QuoteCharge {
  label: string;
  amountNpr: number;
}

export interface QuotePayment {
  id: string;
  amountNpr: number;
  method: 'CASH' | 'BANK_TRANSFER' | 'CHEQUE' | 'ESEWA' | 'KHALTI';
  reference?: string;
  paidAt: string;
}

export interface Quote {
  id: string;
  quoteNumber: string;
  version: number;
  leadId?: string;
  customerId?: string;
  customerName: string;
  customerCompany?: string;
  customerPhone: string;
  customerPanVat?: string;
  customerCity?: string;
  status: QuoteStatus;
  lineItems: QuoteLineItem[];
  serviceCharges: QuoteCharge[];
  subtotalNpr: number;
  discountNpr: number;
  taxableAmountNpr: number;
  vatRatePercent: number;
  vatAmountNpr: number;
  grandTotalNpr: number;
  payments: QuotePayment[];
  advancePaidNpr: number;
  balanceDueNpr: number;
  validUntil: string;
  terms?: string;
  notes?: string;
  isShared: boolean;
  shareToken?: string;
  ownerId: string;
  ownerEmail?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FollowUp {
  id: string;
  title: string;
  entityType: 'LEAD' | 'QUOTE' | 'SAMPLE' | 'CUSTOMER';
  entityId: string;
  entityLabel?: string;
  dueDate: string;
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
  status: 'PENDING' | 'COMPLETED' | 'CANCELLED';
  notes?: string;
  ownerId: string;
  completedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type LotStatus =
  | 'AVAILABLE'
  | 'RESERVED'
  | 'DISPATCHED'
  | 'SAMPLE_CUT'
  | 'DAMAGED'
  | 'ON_HOLD';

export interface InventoryLot {
  id: string;
  lotCode: string;
  productId: string;
  productCode: string;
  productName: string;
  warehouse: string;
  binLocation: string;
  slabCount: number;
  availableSlabs: number;
  reservedSlabs: number;
  totalSqft: number;
  availableSqft: number;
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
  shadeGroup?: string;
  grade?: string;
  status: LotStatus;
  hsCode?: string;
  customsPort?: string;
  cifValueNpr?: number;
  customsDutyNpr?: number;
  freightClearingNpr?: number;
  landedCostPerSqftNpr?: number;
  reorderThresholdSqft?: number;
  receivedDate: string;
  etaDate?: string;
  reservedForQuoteId?: string;
  reservationExpiresAt?: string;
  supplierName?: string;
  notes?: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StockMovement {
  id: string;
  lotId: string;
  lotCode: string;
  productId: string;
  productName: string;
  movementType:
    | 'INTAKE'
    | 'RESERVE'
    | 'RELEASE'
    | 'DISPATCH'
    | 'TRANSFER'
    | 'DAMAGE'
    | 'ADJUSTMENT';
  sqftDelta: number;
  slabDelta: number;
  warehouseFrom?: string;
  warehouseTo?: string;
  reason: string;
  financialImpactNpr?: number;
  actorUid: string;
  actorEmail?: string;
  createdAt?: unknown;
}

export interface SampleDispatch {
  id: string;
  sampleCode: string;
  productId: string;
  productName: string;
  recipientName: string;
  recipientCompany?: string;
  recipientPhone: string;
  sizeLabel: string;
  dispatchDate: string;
  expectedReturnDate: string;
  returnedDate?: string;
  status: 'OUT' | 'RETURNED' | 'KEPT' | 'OVERDUE';
  convertedToQuoteId?: string;
  notes?: string;
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ReportSchedule {
  id: string;
  name: string;
  reportType:
    | 'EXECUTIVE_SUMMARY'
    | 'INVENTORY_VALUATION'
    | 'STOCK_AGING'
    | 'SELLER_LEADERBOARD'
    | 'MARGIN_ANALYSIS'
    | 'CUSTOM';
  frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  format: 'PDF' | 'EXCEL' | 'CSV';
  recipientEmails?: string;
  filters?: Record<string, string>;
  selectedColumns?: string[];
  isActive: boolean;
  lastRunAt?: string;
  nextDueAt: string;
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SearchAlias {
  id: string;
  term: string;
  expandsTo: string[];
  category?: string;
  createdBy: string;
  updatedAt?: unknown;
}

export interface SearchLog {
  id: string;
  query: string;
  resultCount: number;
  createdAt?: unknown;
}

export interface SavedRoomConcept {
  id: string;
  productId: string;
  productName: string;
  productCode: string;
  imageUrl: string;
  scene: string;
  lighting: string;
  groutColor: string;
  mode: 'slab' | 'tile' | 'bookmatch2' | 'bookmatch4';
  savedAt: string;
}

export interface NotificationItem {
  id: string;
  severity: 'HIGH' | 'MEDIUM' | 'INFO';
  category: 'APPROVAL' | 'STOCK' | 'FOLLOW_UP' | 'QUOTE' | 'SAMPLE' | 'REPORT';
  title: string;
  detail: string;
  href: string;
}

