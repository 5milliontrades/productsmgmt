import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  LayoutDashboard,
  Layers,
  Tag,
  Users,
  HardDriveDownload,
  Settings,
  FileText,
  Plus,
  CheckCircle2,
  Archive,
  Edit3,
  Download,
  FileSpreadsheet,
  Database,
  LogOut,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
  Boxes,
  Upload,
  Search,
  Copy,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { authFetch, db } from '../lib/firebase.ts';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  fetchAuditLogs,
  fetchBrands,
  fetchCategories,
  fetchCompanyPublicSettings,
  fetchCompanySecuritySettings,
  fetchCountries,
  fetchProducts,
  fetchUsersList,
  logAuditEvent,
  saveBrand,
  saveCategory,
  saveCompanyPublicSettings,
  saveCompanySecuritySettings,
  saveCountry,
  saveProduct,
  seedStarterCatalogue,
  updateUserAccess,
} from '../lib/firestoreRepo.ts';
import {
  ALL_PERMISSIONS,
  DEFAULT_PUBLIC_FIELDS,
  PUBLIC_CONFIGURABLE_FIELDS,
  ROLE_DEFAULT_PERMISSIONS,
  type AuditLog,
  type Brand,
  type Category,
  type CompanyPublicSettings,
  type CompanySecuritySettings,
  type Country,
  type PermissionKey,
  type Product,
  type UserProfile,
  type UserRole,
} from '../shared/types.ts';
import { ProductEditorModal } from '../components/ProductEditorModal.tsx';
import { StoneImage } from '../components/StoneImage.tsx';
import { PWAInstallButton } from '../components/PWAInstallButton.tsx';
import { InventoryLotsPanel } from '../components/InventoryLotsPanel.tsx';
import { BulkImportWizard } from '../components/BulkImportWizard.tsx';
import { SearchAliasesPanel } from '../components/SearchAliasesPanel.tsx';

type AdminSection =
  | 'overview'
  | 'products'
  | 'inventory'
  | 'imports'
  | 'aliases'
  | 'taxonomy'
  | 'users'
  | 'backups'
  | 'settings'
  | 'logs';

interface BackupEntry {
  filename: string;
  sizeBytes: number;
  createdAt: string;
  checksum?: string;
}

const CHART_COLORS = ['#18181B', '#B08D57', '#6F6C66', '#A19D94', '#3F3F46'];

export const AdminDashboardPage: React.FC = () => {
  const {
    user,
    profile,
    authReady,
    seedingInProgress,
    autoSeedMessage,
    clearAutoSeedMessage,
    isAdmin,
    isSuperAdmin,
    isStaff,
    hasPermission,
    logOut,
  } = useAuth();

  const [section, setSection] = useState<AdminSection>('overview');
  const [products, setProducts] = useState<Product[]>([]);
  const [isStarterFallback, setIsStarterFallback] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [countries, setCountries] = useState<Country[]>([]);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [publicSettings, setPublicSettings] = useState<CompanyPublicSettings | null>(null);
  const [securitySettings, setSecuritySettings] = useState<CompanySecuritySettings | null>(null);
  const [activityLogs, setActivityLogs] = useState<AuditLog[]>([]);
  const [backups, setBackups] = useState<BackupEntry[]>([]);

  const [loading, setLoading] = useState(true);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [editingProduct, setEditingProduct] = useState<Product | null | undefined>(undefined);

  // Products filter & selection state
  const [searchText, setSearchText] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // PDF Export options
  const [pdfOrientation, setPdfOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [pdfLayout, setPdfLayout] = useState<'one-per-page' | 'multi-per-page'>('one-per-page');
  const [exporting, setExporting] = useState(false);

  // Taxonomy inputs
  const [newCatName, setNewCatName] = useState('');
  const [newCatSubs, setNewCatSubs] = useState('');
  const [newBrandName, setNewBrandName] = useState('');
  const [newBrandCountry, setNewBrandCountry] = useState('');
  const [newCountryName, setNewCountryName] = useState('');
  const [newCountryCode, setNewCountryCode] = useState('');
  const [newCountryRegion, setNewCountryRegion] = useState('');

  // Backup validation & restore confirmation
  const [validatedBackup, setValidatedBackup] = useState<{
    filename: string;
    manifest: { sha256: string; counts: Record<string, number> };
  } | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);

  const loadAllData = async () => {
    if (!user || !isStaff) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [prodRes, catList, brandList, countryList, pubSet] = await Promise.all([
        fetchProducts(true),
        fetchCategories(true),
        fetchBrands(true),
        fetchCountries(),
        fetchCompanyPublicSettings(),
      ]);
      setProducts(prodRes.products);
      setIsStarterFallback(prodRes.isStarterFallback);
      setCategories(catList);
      setBrands(brandList);
      setCountries(countryList);
      setPublicSettings(pubSet);

      if (hasPermission('reports:view') || isAdmin) {
        fetchAuditLogs('activity_logs')
          .then(setActivityLogs)
          .catch(() => undefined);
      }

      if (isAdmin) {
        fetchUsersList()
          .then(setUsersList)
          .catch(() => undefined);
        fetchCompanySecuritySettings()
          .then(setSecuritySettings)
          .catch(() => undefined);
        authFetch('/api/v1/backups')
          .then((r) => r.json())
          .then((j) => setBackups(j.backups || []))
          .catch(() => undefined);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (authReady && !seedingInProgress) {
      loadAllData();
    }
  }, [authReady, seedingInProgress, user?.uid, profile?.role]);

  // Real database statistics
  const stats = useMemo(() => {
    const total = products.length;
    const published = products.filter((p) => p.status === 'PUBLISHED').length;
    const pending = products.filter((p) => p.status === 'PENDING_APPROVAL').length;
    const inactive = products.filter(
      (p) => p.status === 'INACTIVE' || p.status === 'ARCHIVED',
    ).length;
    const imported = products.filter((p) => p.originType === 'IMPORTED').length;
    const own = products.filter((p) => p.originType === 'OWN_MANUFACTURED').length;
    return { total, published, pending, inactive, imported, own, categories: categories.length };
  }, [products, categories]);

  const categoryChartData = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of products) {
      counts[p.categoryName] = (counts[p.categoryName] || 0) + 1;
    }
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [products]);

  const originChartData = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of products) {
      const label = p.originType.replace('_', ' ');
      counts[label] = (counts[label] || 0) + 1;
    }
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [products]);

  const materialChartData = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of products) {
      counts[p.materialType] = (counts[p.materialType] || 0) + 1;
    }
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [products]);

  const countryChartData = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of products) {
      const c = p.originDetails?.countryOfOrigin || 'Domestic';
      counts[c] = (counts[c] || 0) + 1;
    }
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return products.filter((p) => {
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (q) {
        const hay = `${p.productCode} ${p.productName} ${p.colour} ${p.categoryName} ${p.materialType}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [products, searchText, statusFilter]);

  const handleSeedStarter = async () => {
    if (!user) return;
    await seedStarterCatalogue(user.uid, user.email || '');
    setBannerMsg('Starter stone catalogue, categories, brands, and company profile saved to Firestore.');
    await loadAllData();
  };

  const handleApproveProduct = async (p: Product) => {
    if (!user || !hasPermission('products:approve')) return;
    await saveProduct(
      {
        ...p,
        status: 'PUBLISHED',
        approvedBy: user.uid,
      },
      false,
    );
    await logAuditEvent(
      'activity_logs',
      user.uid,
      user.email || '',
      'PRODUCT_APPROVED',
      'PRODUCT',
      p.id,
      `Approved and published ${p.productCode} — ${p.productName}`,
    );
    setBannerMsg(`Published ${p.productCode} — ${p.productName}`);
    await loadAllData();
  };

  const handleArchiveProduct = async (p: Product) => {
    if (!user || !hasPermission('products:archive')) return;
    await saveProduct(
      {
        ...p,
        status: 'ARCHIVED',
        isPublic: false,
      },
      false,
    );
    await logAuditEvent(
      'activity_logs',
      user.uid,
      user.email || '',
      'PRODUCT_ARCHIVED',
      'PRODUCT',
      p.id,
      `Archived ${p.productCode} — ${p.productName}`,
    );
    setBannerMsg(`Archived ${p.productCode}`);
    await loadAllData();
  };

  const handleExport = async (format: 'pdf' | 'excel' | 'csv') => {
    const targetProducts =
      selectedIds.length > 0
        ? filteredProducts.filter((p) => selectedIds.includes(p.id))
        : filteredProducts;
    if (targetProducts.length === 0) return;

    setExporting(true);
    try {
      const endpoint =
        format === 'pdf'
          ? '/api/v1/exports/pdf'
          : format === 'excel'
            ? '/api/v1/exports/excel'
            : '/api/v1/exports/csv';

      const resp = await authFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          title: 'Pietra Atelier — Catalogue Export',
          orientation: pdfOrientation,
          layout: pdfLayout,
          products: targetProducts,
          company: publicSettings,
          includeCommercial: hasPermission('products:commercial'),
        }),
      });
      if (!resp.ok) {
        const err = await resp.json();
        throw new Error(err.error || 'Export failed');
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pietra-catalogue.${format === 'excel' ? 'xlsx' : format}`;
      a.click();
      URL.revokeObjectURL(url);

      if (user) {
        await logAuditEvent(
          'export_logs',
          user.uid,
          user.email || '',
          `EXPORT_${format.toUpperCase()}`,
          'CATALOGUE',
          'batch',
          `Exported ${targetProducts.length} products to ${format.toUpperCase()}`,
        );
      }
    } catch (err) {
      setBannerMsg(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  const handleCreateBackup = async () => {
    if (!user) return;
    setBackupBusy(true);
    try {
      const resp = await authFetch('/api/v1/backups/create', { method: 'POST' });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Backup creation failed');
      await logAuditEvent(
        'backup_logs',
        user.uid,
        user.email || '',
        'BACKUP_CREATED',
        'BACKUP',
        json.backup.filename,
        `Created backup archive ${json.backup.filename} (${json.backup.manifest.counts.products} products)`,
      );
      setBannerMsg(`Backup created: ${json.backup.filename}`);
      await loadAllData();
    } catch (err) {
      setBannerMsg(err instanceof Error ? err.message : 'Backup failed');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleValidateBackup = async (filename: string) => {
    setBackupBusy(true);
    try {
      const resp = await authFetch('/api/v1/backups/validate', {
        method: 'POST',
        body: JSON.stringify({ filename }),
      });
      const json = await resp.json();
      if (!resp.ok || !json.valid) throw new Error(json.error || 'Validation failed');
      setValidatedBackup({ filename, manifest: json.manifest });
    } catch (err) {
      setBannerMsg(err instanceof Error ? err.message : 'Backup validation failed');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleExecuteRestore = async () => {
    if (!validatedBackup || !user) return;
    setBackupBusy(true);
    try {
      const resp = await authFetch('/api/v1/backups/restore', {
        method: 'POST',
        body: JSON.stringify({ filename: validatedBackup.filename, confirmRestore: true }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Restore failed');

      // Restore Firestore collections from validated snapshot
      const cols = json.snapshot?.collections || {};
      for (const p of cols.products || []) {
        await setDoc(doc(db, 'products', p.id), {
          ...p,
          updatedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
        });
      }
      for (const c of cols.categories || []) {
        await setDoc(doc(db, 'categories', c.id), {
          ...c,
          updatedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
        });
      }

      await logAuditEvent(
        'backup_logs',
        user.uid,
        user.email || '',
        'BACKUP_RESTORED',
        'BACKUP',
        validatedBackup.filename,
        `Restored backup ${validatedBackup.filename} (${json.restoredMediaCount} media files)`,
      );
      setValidatedBackup(null);
      setBannerMsg(`Restore completed from ${validatedBackup.filename}`);
      await loadAllData();
    } catch (err) {
      setBannerMsg(err instanceof Error ? err.message : 'Restore failed');
    } finally {
      setBackupBusy(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8F7F4] flex items-center justify-center text-sm text-[#6F6C66]">
        Verifying workspace session...
      </div>
    );
  }

  if (!user || !isStaff) {
    return (
      <div className="min-h-screen bg-[#F8F7F4] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E5E2DC] rounded-lg p-8 text-center">
          <ShieldAlert className="w-8 h-8 text-[#B08D57] mx-auto mb-3" />
          <h1 className="font-display text-2xl font-semibold text-[#18181B]">
            Staff Sign-In Required
          </h1>
          <p className="mt-2 text-sm text-[#52525B]">
            Please sign in with an authorized staff Google account to manage the stone catalogue.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link
              to="/catalogue"
              className="px-4 py-2 border border-[#D6D2C9] text-xs font-medium rounded-md"
            >
              Public Catalogue
            </Link>
            <Link
              to="/login"
              className="px-5 py-2 bg-[#18181B] text-white text-xs font-medium rounded-md"
            >
              Sign In
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const navItems: { id: AdminSection; label: string; icon: React.ReactNode; show: boolean }[] = [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4" />, show: true },
    { id: 'products', label: 'Products', icon: <Layers className="w-4 h-4" />, show: true },
    {
      id: 'inventory',
      label: 'Inventory & Lots',
      icon: <Boxes className="w-4 h-4" />,
      show: true,
    },
    {
      id: 'imports',
      label: 'Bulk Import',
      icon: <Upload className="w-4 h-4" />,
      show: hasPermission('products:write'),
    },
    {
      id: 'aliases',
      label: 'Search Aliases',
      icon: <Search className="w-4 h-4" />,
      show: hasPermission('categories:manage') || isAdmin,
    },
    {
      id: 'taxonomy',
      label: 'Categories & Brands',
      icon: <Tag className="w-4 h-4" />,
      show: hasPermission('categories:manage'),
    },
    {
      id: 'users',
      label: 'Users & Roles',
      icon: <Users className="w-4 h-4" />,
      show: isAdmin,
    },
    {
      id: 'backups',
      label: 'Backup & Restore',
      icon: <HardDriveDownload className="w-4 h-4" />,
      show: isAdmin,
    },
    {
      id: 'settings',
      label: 'Company Settings',
      icon: <Settings className="w-4 h-4" />,
      show: isSuperAdmin,
    },
    {
      id: 'logs',
      label: 'Audit Logs',
      icon: <FileText className="w-4 h-4" />,
      show: hasPermission('reports:view') || isAdmin,
    },
  ];

  return (
    <div className="min-h-screen bg-[#F8F7F4] flex flex-col lg:flex-row">
      {/* Sidebar Navigation */}
      <aside className="w-full lg:w-64 bg-white border-b lg:border-b-0 lg:border-r border-[#E5E2DC] flex flex-col justify-between shrink-0">
        <div>
          <div className="h-16 px-6 flex items-center justify-between border-b border-[#E5E2DC]">
            <Link to="/catalogue" className="font-display text-2xl font-semibold text-[#18181B]">
              Pietra Atelier
            </Link>
          </div>

          <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto">
            {navItems
              .filter((n) => n.show)
              .map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                    section === item.id
                      ? 'bg-[#18181B] text-white'
                      : 'text-[#52525B] hover:bg-[#F2F0EB] hover:text-[#18181B]'
                  }`}
                >
                  {item.icon}
                  {item.label}
                </button>
              ))}
          </nav>
        </div>

        <div className="hidden lg:block p-4 border-t border-[#E5E2DC] space-y-3">
          <div>
            <p className="text-xs font-semibold text-[#18181B] truncate">{profile?.displayName}</p>
            <p className="text-[11px] font-mono text-[#B08D57]">{profile?.role}</p>
          </div>
          <div className="flex flex-col gap-1.5 text-xs">
            <Link
              to="/catalogue"
              className="inline-flex items-center gap-1.5 text-[#52525B] hover:text-[#18181B]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Public Catalogue
            </Link>
            <Link
              to="/seller"
              className="inline-flex items-center gap-1.5 text-[#52525B] hover:text-[#18181B]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Seller Showroom
            </Link>
            <Link
              to="/studio"
              className="inline-flex items-center gap-1.5 text-[#52525B] hover:text-[#18181B]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Studio & Calculators
            </Link>
            <Link
              to="/crm"
              className="inline-flex items-center gap-1.5 text-[#52525B] hover:text-[#18181B]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              CRM & VAT Quotes
            </Link>
            <Link
              to="/reports"
              className="inline-flex items-center gap-1.5 text-[#52525B] hover:text-[#18181B]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              BI Reports Hub
            </Link>
            <a
              href="/api/docs"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-[#52525B] hover:text-[#18181B]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Swagger API Docs
            </a>
            <button
              type="button"
              onClick={logOut}
              className="inline-flex items-center gap-1.5 text-red-700 hover:underline pt-1"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-[#E5E2DC] px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="text-xs text-[#6F6C66] truncate">
            Workspace / <span className="text-[#18181B] font-medium capitalize">{section}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            {hasPermission('products:write') && (
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#18181B] text-white text-xs font-medium rounded-md hover:bg-zinc-800 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Product
              </button>
            )}
          </div>
        </header>

        <main className="p-4 sm:p-8 space-y-6 max-w-6xl w-full">
          {(bannerMsg || autoSeedMessage) && (
            <div className="p-3.5 bg-white border border-[#B08D57]/50 rounded-md text-xs text-[#18181B] flex items-center justify-between gap-4">
              <span>{bannerMsg || autoSeedMessage}</span>
              <button
                type="button"
                onClick={() => {
                  setBannerMsg(null);
                  clearAutoSeedMessage();
                }}
                className="text-[#6F6C66] whitespace-nowrap shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {isStarterFallback && isAdmin && (
            <div className="p-5 bg-white border border-[#B08D57] rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-[#18181B]">
                  Initialize Cloud Database with Starter Stone Catalogue
                </p>
                <p className="text-xs text-[#52525B] mt-1">
                  Your Firestore products collection is currently empty. Seed the 5 curated marble & travertine slabs, categories, and company profile into Firestore so edits sync across all devices.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSeedStarter}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#18181B] text-white text-xs font-medium rounded-md hover:bg-zinc-800 whitespace-nowrap shrink-0"
              >
                <Database className="w-3.5 h-3.5" />
                Initialize Firestore Data
              </button>
            </div>
          )}

          {/* SECTION 1: OVERVIEW & ANALYTICS */}
          {section === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {[
                  { label: 'Total Products', val: stats.total },
                  { label: 'Published Slabs', val: stats.published },
                  { label: 'Pending Approval', val: stats.pending },
                  { label: 'Inactive / Archived', val: stats.inactive },
                  { label: 'Imported Stones', val: stats.imported },
                  { label: 'Own Manufactured', val: stats.own },
                  { label: 'Active Categories', val: stats.categories },
                  { label: 'Recently Added', val: Math.min(5, stats.total) },
                ].map((kpi) => (
                  <div key={kpi.label} className="bg-white border border-[#E5E2DC] rounded-lg p-4">
                    <p className="text-xs text-[#6F6C66]">{kpi.label}</p>
                    <p className="mt-1.5 font-display text-3xl font-semibold text-[#18181B] tabular-nums">
                      {kpi.val}
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white border border-[#E5E2DC] rounded-lg p-5">
                  <h2 className="text-xs font-semibold text-[#18181B] mb-4">Products by Category</h2>
                  <div className="h-60">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={categoryChartData}>
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="value" fill="#18181B" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="bg-white border border-[#E5E2DC] rounded-lg p-5">
                  <h2 className="text-xs font-semibold text-[#18181B] mb-4">
                    Origin Type Distribution
                  </h2>
                  <div className="h-60">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={originChartData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          outerRadius={80}
                          label
                        >
                          {originChartData.map((entry, idx) => (
                            <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="bg-white border border-[#E5E2DC] rounded-lg p-5">
                  <h2 className="text-xs font-semibold text-[#18181B] mb-4">Products by Country</h2>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={countryChartData}>
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="value" fill="#B08D57" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="bg-white border border-[#E5E2DC] rounded-lg p-5">
                  <h2 className="text-xs font-semibold text-[#18181B] mb-4">Products by Material</h2>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={materialChartData}>
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="value" fill="#6F6C66" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 2: PRODUCTS & EXPORTS */}
          {section === 'products' && (
            <div className="space-y-4">
              <div className="bg-white border border-[#E5E2DC] rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2.5 flex-1">
                  <input
                    type="search"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    placeholder="Filter products by code, name, or colour..."
                    className="px-3 py-2 text-xs bg-[#F8F7F4] border border-[#E5E2DC] rounded-md w-full sm:w-64"
                  />
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="px-3 py-2 text-xs bg-[#F8F7F4] border border-[#E5E2DC] rounded-md"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="PUBLISHED">Published</option>
                    <option value="PENDING_APPROVAL">Pending Approval</option>
                    <option value="DRAFT">Draft</option>
                    <option value="INACTIVE">Inactive</option>
                    <option value="ARCHIVED">Archived</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="PDF orientation"
                    value={pdfOrientation}
                    onChange={(e) => setPdfOrientation(e.target.value as 'portrait' | 'landscape')}
                    className="px-2.5 py-2 text-xs border border-[#E5E2DC] rounded-md"
                  >
                    <option value="portrait">A4 Portrait</option>
                    <option value="landscape">A4 Landscape</option>
                  </select>
                  <select
                    aria-label="PDF page density"
                    value={pdfLayout}
                    onChange={(e) =>
                      setPdfLayout(e.target.value as 'one-per-page' | 'multi-per-page')
                    }
                    className="px-2.5 py-2 text-xs border border-[#E5E2DC] rounded-md"
                  >
                    <option value="one-per-page">1 Product / Page</option>
                    <option value="multi-per-page">Multi / Page</option>
                  </select>

                  {hasPermission('exports:pdf') && (
                    <button
                      type="button"
                      disabled={exporting}
                      onClick={() => handleExport('pdf')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#18181B] text-white text-xs font-medium rounded-md hover:bg-zinc-800"
                    >
                      <Download className="w-3.5 h-3.5" />
                      PDF {selectedIds.length > 0 ? `(${selectedIds.length})` : ''}
                    </button>
                  )}

                  {hasPermission('exports:excel') && (
                    <>
                      <button
                        type="button"
                        disabled={exporting}
                        onClick={() => handleExport('excel')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#D6D2C9] bg-white text-xs font-medium rounded-md hover:bg-[#F2F0EB]"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-[#B08D57]" />
                        Excel
                      </button>
                      <button
                        type="button"
                        disabled={exporting}
                        onClick={() => handleExport('csv')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#D6D2C9] bg-white text-xs font-medium rounded-md hover:bg-[#F2F0EB]"
                      >
                        CSV
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="bg-white border border-[#E5E2DC] rounded-lg overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E5E2DC] bg-[#F8F7F4] text-[#6F6C66]">
                      <th className="p-3 w-10">
                        <input
                          type="checkbox"
                          checked={
                            filteredProducts.length > 0 &&
                            selectedIds.length === filteredProducts.length
                          }
                          onChange={(e) =>
                            setSelectedIds(
                              e.target.checked ? filteredProducts.map((p) => p.id) : [],
                            )
                          }
                        />
                      </th>
                      <th className="p-3 font-medium">Sample</th>
                      <th className="p-3 font-medium">Code</th>
                      <th className="p-3 font-medium">Product Name</th>
                      <th className="p-3 font-medium">Origin</th>
                      <th className="p-3 font-medium">Status</th>
                      <th className="p-3 font-medium">Visibility</th>
                      <th className="p-3 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F2F0EB]">
                    {loading ? (
                      <tr>
                        <td colSpan={8} className="p-8 text-center text-[#6F6C66]">
                          Loading stone catalogue...
                        </td>
                      </tr>
                    ) : (
                      filteredProducts.map((p) => (
                        <tr key={p.id} className="hover:bg-[#F8F7F4]/70">
                          <td className="p-3">
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(p.id)}
                              onChange={(e) =>
                                setSelectedIds((prev) =>
                                  e.target.checked
                                    ? [...prev, p.id]
                                    : prev.filter((id) => id !== p.id),
                                )
                              }
                            />
                          </td>
                          <td className="p-3">
                            <div className="w-12 h-9 rounded overflow-hidden border border-[#E5E2DC]">
                              <StoneImage
                                src={p.images?.[0]?.thumbnailUrl || p.mainImageUrl}
                                alt={p.productName}
                                className="w-full h-full object-cover"
                              />
                            </div>
                          </td>
                          <td className="p-3 font-mono text-[#B08D57]">{p.productCode}</td>
                          <td className="p-3">
                            <Link
                              to={`/product/${p.slug}`}
                              className="font-semibold text-[#18181B] hover:underline"
                            >
                              {p.productName}
                            </Link>
                            <p className="text-[11px] text-[#6F6C66]">
                              {p.categoryName} · {p.materialType}
                            </p>
                          </td>
                          <td className="p-3 text-[#52525B]">{p.originType.replace('_', ' ')}</td>
                          <td className="p-3 font-medium">{p.status.replace('_', ' ')}</td>
                          <td className="p-3 text-[#6F6C66]">{p.isPublic ? 'Public' : 'Private'}</td>
                          <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                            {hasPermission('products:write') && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setEditingProduct(p)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#E5E2DC] rounded hover:bg-[#F2F0EB]"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const suffix = Date.now().toString(36).slice(-4).toUpperCase();
                                    const { createdAt: _c, updatedAt: _u, ...rest } = p;
                                    const cloned = {
                                      ...rest,
                                      id: `prod-clone-${Date.now().toString(36)}`,
                                      productCode: `${p.productCode}-${suffix}`,
                                      productName: `${p.productName} (Copy)`,
                                      slug: `${p.slug}-${suffix.toLowerCase()}`,
                                      status: 'DRAFT' as const,
                                      isPublic: false,
                                      createdBy: user.uid,
                                    };
                                    await saveProduct(cloned, true);
                                    setBannerMsg(`Cloned "${p.productName}" as draft ${cloned.productCode}.`);
                                    await loadAllData();
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1.5 border border-[#E5E2DC] rounded hover:bg-[#F2F0EB]"
                                  title="Duplicate as draft"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                              </>
                            )}
                            {hasPermission('products:approve') && p.status !== 'PUBLISHED' && (
                              <button
                                type="button"
                                onClick={() => handleApproveProduct(p)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-700 text-white rounded hover:bg-emerald-800"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                Approve
                              </button>
                            )}
                            {hasPermission('products:archive') && p.status !== 'ARCHIVED' && (
                              <button
                                type="button"
                                onClick={() => handleArchiveProduct(p)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#E5E2DC] text-[#6F6C66] rounded hover:text-red-700"
                              >
                                <Archive className="w-3 h-3" />
                                Archive
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SECTION 3: TAXONOMY (CATEGORIES, BRANDS, COUNTRIES) */}
          {section === 'taxonomy' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="bg-white border border-[#E5E2DC] rounded-lg p-5 space-y-4">
                <h2 className="font-display text-xl font-semibold text-[#18181B]">Categories</h2>
                <div className="space-y-2">
                  <input
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder="Category name"
                    className="w-full px-3 py-2 text-xs border border-[#D6D2C9] rounded"
                  />
                  <input
                    value={newCatSubs}
                    onChange={(e) => setNewCatSubs(e.target.value)}
                    placeholder="Subcategories (comma-separated)"
                    className="w-full px-3 py-2 text-xs border border-[#D6D2C9] rounded"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!newCatName.trim()) return;
                      const slug = newCatName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
                      await saveCategory(
                        {
                          id: `cat-${slug}`,
                          name: newCatName.trim(),
                          slug,
                          subcategories: newCatSubs
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                          sortOrder: categories.length + 1,
                          isActive: true,
                        },
                        true,
                      );
                      setNewCatName('');
                      setNewCatSubs('');
                      await loadAllData();
                    }}
                    className="w-full py-2 bg-[#18181B] text-white text-xs font-medium rounded"
                  >
                    Add Category
                  </button>
                </div>
                <ul className="divide-y divide-[#F2F0EB] text-xs">
                  {categories.map((c) => (
                    <li key={c.id} className="py-2">
                      <p className="font-medium text-[#18181B]">{c.name}</p>
                      <p className="text-[#6F6C66]">{c.subcategories.join(' · ')}</p>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="bg-white border border-[#E5E2DC] rounded-lg p-5 space-y-4">
                <h2 className="font-display text-xl font-semibold text-[#18181B]">
                  Brands & Quarries
                </h2>
                <div className="space-y-2">
                  <input
                    value={newBrandName}
                    onChange={(e) => setNewBrandName(e.target.value)}
                    placeholder="Brand name"
                    className="w-full px-3 py-2 text-xs border border-[#D6D2C9] rounded"
                  />
                  <input
                    value={newBrandCountry}
                    onChange={(e) => setNewBrandCountry(e.target.value)}
                    placeholder="Country"
                    className="w-full px-3 py-2 text-xs border border-[#D6D2C9] rounded"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!newBrandName.trim()) return;
                      const id = `brand-${Date.now()}`;
                      await saveBrand(
                        {
                          id,
                          name: newBrandName.trim(),
                          country: newBrandCountry.trim() || 'Global',
                          isActive: true,
                        },
                        true,
                      );
                      setNewBrandName('');
                      setNewBrandCountry('');
                      await loadAllData();
                    }}
                    className="w-full py-2 bg-[#18181B] text-white text-xs font-medium rounded"
                  >
                    Add Brand
                  </button>
                </div>
                <ul className="divide-y divide-[#F2F0EB] text-xs">
                  {brands.map((b) => (
                    <li key={b.id} className="py-2 flex justify-between">
                      <span className="font-medium">{b.name}</span>
                      <span className="text-[#6F6C66]">{b.country}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="bg-white border border-[#E5E2DC] rounded-lg p-5 space-y-4">
                <h2 className="font-display text-xl font-semibold text-[#18181B]">Countries</h2>
                <div className="space-y-2">
                  <input
                    value={newCountryName}
                    onChange={(e) => setNewCountryName(e.target.value)}
                    placeholder="Country name"
                    className="w-full px-3 py-2 text-xs border border-[#D6D2C9] rounded"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={newCountryCode}
                      onChange={(e) => setNewCountryCode(e.target.value.toUpperCase())}
                      placeholder="Code (IT)"
                      maxLength={3}
                      className="px-3 py-2 text-xs border border-[#D6D2C9] rounded"
                    />
                    <input
                      value={newCountryRegion}
                      onChange={(e) => setNewCountryRegion(e.target.value)}
                      placeholder="Region"
                      className="px-3 py-2 text-xs border border-[#D6D2C9] rounded"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!newCountryName.trim() || !newCountryCode.trim()) return;
                      await saveCountry({
                        id: `country-${newCountryCode.toLowerCase()}`,
                        name: newCountryName.trim(),
                        code: newCountryCode.trim(),
                        region: newCountryRegion.trim() || 'Global',
                      });
                      setNewCountryName('');
                      setNewCountryCode('');
                      setNewCountryRegion('');
                      await loadAllData();
                    }}
                    className="w-full py-2 bg-[#18181B] text-white text-xs font-medium rounded"
                  >
                    Add Country
                  </button>
                </div>
                <ul className="divide-y divide-[#F2F0EB] text-xs">
                  {countries.map((c) => (
                    <li key={c.id} className="py-2 flex justify-between">
                      <span className="font-medium">
                        {c.name} ({c.code})
                      </span>
                      <span className="text-[#6F6C66]">{c.region}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* SECTION 4: USERS & GRANULAR PERMISSIONS */}
          {section === 'users' && isAdmin && (
            <div className="space-y-4">
              <div className="bg-white border border-[#E5E2DC] rounded-lg p-5">
                <h2 className="font-display text-2xl font-semibold text-[#18181B]">
                  Users, Roles & Granular Permissions
                </h2>
                <p className="text-xs text-[#6F6C66] mt-1">
                  Assign roles or customize individual permissions. Deactivated users lose immediate access across web, mobile, and API endpoints.
                </p>
              </div>

              <div className="space-y-4">
                {usersList.map((u) => (
                  <div
                    key={u.uid}
                    className="bg-white border border-[#E5E2DC] rounded-lg p-5 space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-[#18181B]">{u.displayName}</p>
                        <p className="text-xs text-[#6F6C66]">{u.email}</p>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <select
                          aria-label={`Role for ${u.email}`}
                          value={u.role}
                          onChange={async (e) => {
                            const role = e.target.value as UserRole;
                            await updateUserAccess({
                              ...u,
                              role,
                              permissions: ROLE_DEFAULT_PERMISSIONS[role],
                            });
                            await loadAllData();
                          }}
                          className="px-3 py-1.5 text-xs border border-[#D6D2C9] rounded-md"
                        >
                          {Object.keys(ROLE_DEFAULT_PERMISSIONS).map((r) => (
                            <option key={r} value={r}>
                              {r.replace('_', ' ')}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          onClick={async () => {
                            await updateUserAccess({ ...u, isActive: !u.isActive });
                            await loadAllData();
                          }}
                          className={`px-3 py-1.5 text-xs font-medium rounded border ${
                            u.isActive
                              ? 'border-emerald-300 text-emerald-800 bg-emerald-50'
                              : 'border-red-300 text-red-800 bg-red-50'
                          }`}
                        >
                          {u.isActive ? 'Active' : 'Deactivated'}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 pt-3 border-t border-[#F2F0EB]">
                      {ALL_PERMISSIONS.map((perm) => {
                        const checked = u.permissions.includes(perm.key);
                        return (
                          <label
                            key={perm.key}
                            className="flex items-center gap-2 text-[11px] text-[#52525B]"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={async (e) => {
                                const nextPerms: PermissionKey[] = e.target.checked
                                  ? [...u.permissions, perm.key]
                                  : u.permissions.filter((p) => p !== perm.key);
                                await updateUserAccess({ ...u, permissions: nextPerms });
                                await loadAllData();
                              }}
                            />
                            {perm.label}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* SECTION 5: BACKUP & RESTORE */}
          {section === 'backups' && isAdmin && (
            <div className="space-y-6">
              <div className="bg-white border border-[#E5E2DC] rounded-lg p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-semibold text-[#18181B]">
                    System Backup & Verified Restore
                  </h2>
                  <p className="text-xs text-[#6F6C66] mt-1">
                    Archives include Firestore collections, commercial vault, product images, and company settings outside public directories.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={backupBusy}
                  onClick={handleCreateBackup}
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#18181B] text-white text-xs font-medium rounded-md hover:bg-zinc-800 disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {backupBusy ? 'Creating Archive...' : 'Create Backup Now'}
                </button>
              </div>

              {validatedBackup && (
                <div className="bg-amber-50 border border-amber-300 rounded-lg p-5 space-y-3">
                  <p className="text-sm font-semibold text-amber-950">
                    Backup Verified ({validatedBackup.filename})
                  </p>
                  <p className="text-xs font-mono text-amber-900">
                    SHA-256: {validatedBackup.manifest.sha256}
                  </p>
                  <p className="text-xs text-amber-900">
                    Products: {validatedBackup.manifest.counts.products} · Categories:{' '}
                    {validatedBackup.manifest.counts.categories}
                  </p>
                  <div className="flex gap-3 pt-2">
                    <button
                      type="button"
                      disabled={backupBusy}
                      onClick={handleExecuteRestore}
                      className="px-4 py-2 bg-[#18181B] text-white text-xs font-medium rounded-md"
                    >
                      Confirm & Restore Archive
                    </button>
                    <button
                      type="button"
                      onClick={() => setValidatedBackup(null)}
                      className="px-4 py-2 border border-amber-400 text-xs rounded-md"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              <div className="bg-white border border-[#E5E2DC] rounded-lg overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E5E2DC] bg-[#F8F7F4] text-[#6F6C66]">
                      <th className="p-3.5 font-medium">Archive Filename</th>
                      <th className="p-3.5 font-medium">Created</th>
                      <th className="p-3.5 font-medium">Size</th>
                      <th className="p-3.5 font-medium">SHA-256</th>
                      <th className="p-3.5 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F2F0EB]">
                    {backups.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-8 text-center text-[#6F6C66]">
                          No backups created yet. Click "Create Backup Now" to generate a verified archive.
                        </td>
                      </tr>
                    ) : (
                      backups.map((b) => (
                        <tr key={b.filename}>
                          <td className="p-3.5 font-mono text-[#18181B]">{b.filename}</td>
                          <td className="p-3.5 tabular-nums text-[#6F6C66]">
                            {new Date(b.createdAt).toLocaleString()}
                          </td>
                          <td className="p-3.5 font-mono tabular-nums">
                            {(b.sizeBytes / 1024).toFixed(1)} KB
                          </td>
                          <td className="p-3.5 font-mono text-[11px] text-[#6F6C66]">
                            {b.checksum ? `${b.checksum.slice(0, 12)}...` : '—'}
                          </td>
                          <td className="p-3.5 text-right space-x-2">
                            <button
                              type="button"
                              onClick={async () => {
                                const resp = await authFetch(
                                  `/api/v1/backups/${encodeURIComponent(b.filename)}/download`,
                                );
                                const blob = await resp.blob();
                                const url = URL.createObjectURL(blob);
                                const a = document.createElement('a');
                                a.href = url;
                                a.download = b.filename;
                                a.click();
                                URL.revokeObjectURL(url);
                              }}
                              className="px-3 py-1.5 border border-[#E5E2DC] rounded hover:bg-[#F2F0EB]"
                            >
                              Download
                            </button>
                            <button
                              type="button"
                              onClick={() => handleValidateBackup(b.filename)}
                              className="px-3 py-1.5 bg-[#18181B] text-white rounded hover:bg-zinc-800"
                            >
                              Validate & Restore
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SECTION 6: COMPANY & PUBLIC SETTINGS */}
          {section === 'settings' && isSuperAdmin && publicSettings && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!user) return;
                await saveCompanyPublicSettings({ ...publicSettings, updatedBy: user.uid });
                if (securitySettings) {
                  await saveCompanySecuritySettings({ ...securitySettings, updatedBy: user.uid });
                }
                setBannerMsg('Company and public catalogue visibility settings saved.');
              }}
              className="bg-white border border-[#E5E2DC] rounded-lg p-6 space-y-5 text-sm"
            >
              <h2 className="font-display text-2xl font-semibold text-[#18181B]">
                Company Profile & Public Visibility Controls
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#52525B] mb-1">Company Name</label>
                  <input
                    value={publicSettings.companyName}
                    onChange={(e) =>
                      setPublicSettings({ ...publicSettings, companyName: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-[#D6D2C9] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#52525B] mb-1">Email</label>
                  <input
                    value={publicSettings.email}
                    onChange={(e) =>
                      setPublicSettings({ ...publicSettings, email: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-[#D6D2C9] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#52525B] mb-1">Phone</label>
                  <input
                    value={publicSettings.phone}
                    onChange={(e) =>
                      setPublicSettings({ ...publicSettings, phone: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-[#D6D2C9] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#52525B] mb-1">Address</label>
                  <input
                    value={publicSettings.address}
                    onChange={(e) =>
                      setPublicSettings({ ...publicSettings, address: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-[#D6D2C9] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#52525B] mb-1">
                    Max Photographs Per Product
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={publicSettings.maxImagesPerProduct}
                    onChange={(e) =>
                      setPublicSettings({
                        ...publicSettings,
                        maxImagesPerProduct: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 font-mono border border-[#D6D2C9] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#52525B] mb-1">
                    Scheduled Backup Frequency
                  </label>
                  <select
                    value={securitySettings?.scheduledBackupFrequency || 'WEEKLY'}
                    onChange={(e) =>
                      setSecuritySettings({
                        lockoutAttempts: securitySettings?.lockoutAttempts || 5,
                        scheduledBackupFrequency: e.target.value as 'MANUAL' | 'DAILY' | 'WEEKLY',
                        updatedBy: user.uid,
                      })
                    }
                    className="w-full px-3 py-2 border border-[#D6D2C9] rounded-md"
                  >
                    <option value="MANUAL">Manual Only</option>
                    <option value="DAILY">Daily Automated</option>
                    <option value="WEEKLY">Weekly Automated</option>
                  </select>
                </div>
              </div>

              <div className="pt-4 border-t border-[#E5E2DC]">
                <p className="text-xs font-semibold text-[#18181B] mb-2">
                  Default Public Catalogue Fields
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {PUBLIC_CONFIGURABLE_FIELDS.map((field) => {
                    const list = publicSettings.publicDefaultFields || DEFAULT_PUBLIC_FIELDS;
                    const checked = list.includes(field.key);
                    return (
                      <label key={field.key} className="flex items-center gap-2 text-xs text-[#52525B]">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...list, field.key]
                              : list.filter((k) => k !== field.key);
                            setPublicSettings({ ...publicSettings, publicDefaultFields: next });
                          }}
                        />
                        {field.label}
                      </label>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                className="px-5 py-2.5 bg-[#18181B] text-white text-xs font-medium rounded-md hover:bg-zinc-800"
              >
                Save Company Settings
              </button>
            </form>
          )}

          {/* SECTION 7: AUDIT & ACTIVITY LOGS */}
          {section === 'logs' && (
            <div className="bg-white border border-[#E5E2DC] rounded-lg overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E5E2DC] bg-[#F8F7F4] text-[#6F6C66]">
                    <th className="p-3.5 font-medium">Timestamp</th>
                    <th className="p-3.5 font-medium">Action</th>
                    <th className="p-3.5 font-medium">Actor</th>
                    <th className="p-3.5 font-medium">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F0EB]">
                  {activityLogs.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-8 text-center text-[#6F6C66]">
                        No activity events recorded yet.
                      </td>
                    </tr>
                  ) : (
                    activityLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="p-3.5 font-mono tabular-nums text-[#6F6C66]">
                          {typeof log.createdAt === 'string'
                            ? new Date(log.createdAt).toLocaleString()
                            : '—'}
                        </td>
                        <td className="p-3.5 font-mono text-[#B08D57]">{log.action}</td>
                        <td className="p-3.5 text-[#18181B]">{log.actorEmail || log.actorUid}</td>
                        <td className="p-3.5 text-[#52525B]">{log.summary}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
          {section === 'inventory' && (
            <InventoryLotsPanel
              products={products}
              actorUid={user.uid}
              actorEmail={user.email || ''}
            />
          )}

          {section === 'imports' && (
            <BulkImportWizard
              products={products}
              actorUid={user.uid}
              onChanged={loadAllData}
            />
          )}

          {section === 'aliases' && (
            <SearchAliasesPanel actorUid={user.uid} />
          )}
        </main>
      </div>

      {editingProduct !== undefined && (
        <ProductEditorModal
          product={editingProduct}
          existingProducts={products}
          categories={categories}
          brands={brands}
          countries={countries}
          maxImages={publicSettings?.maxImagesPerProduct || 10}
          onClose={() => setEditingProduct(undefined)}
          onSaved={loadAllData}
        />
      )}
    </div>
  );
};
