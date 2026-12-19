import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Search,
  LayoutGrid,
  List as ListIcon,
  SlidersHorizontal,
  ArrowUpRight,
  GitCompare,
  Download,
  RefreshCw,
  Sparkles,
  Share2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { fetchCategories, fetchCompanyPublicSettings, fetchProducts } from '../lib/firestoreRepo.ts';
import { fetchSearchAliases, logSearchQuery } from '../lib/erpRepo.ts';
import { cacheCatalogueProducts, getCachedCatalogue, getLastSyncedAt } from '../lib/offlineDb.ts';
import { HERO_SHOWROOM_IMAGE, STARTER_CATEGORIES, STARTER_PRODUCTS } from '../lib/seedData.ts';
import { filterPublicProduct } from '../shared/publicFieldFilter.ts';
import { buildMergedAliasMap, scoreProductMatch } from '../shared/hinglishSearch.ts';
import {
  buildProductWhatsAppMessage,
  buildWhatsAppUrl,
  convertArea,
  slabAreaSqft,
} from '../shared/nepalUtils.ts';
import type { AreaUnit, Category, CompanyPublicSettings, OriginType, Product } from '../shared/types.ts';
import { PublicHeader } from '../components/PublicHeader.tsx';
import { StoneImage } from '../components/StoneImage.tsx';
import { OfflineIndicator, PWAInstallButton } from '../components/PWAInstallButton.tsx';
import { useOnlineStatus } from '../lib/usePWAInstall.ts';

export const PublicCataloguePage: React.FC = () => {
  const { isStaff } = useAuth();
  const isOnline = useOnlineStatus();
  const navigate = useNavigate();

  const [searchParams] = useSearchParams();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>(STARTER_CATEGORIES);
  const [company, setCompany] = useState<CompanyPublicSettings | null>(null);
  const [aliasMap, setAliasMap] = useState<Record<string, string[]>>(() => buildMergedAliasMap([]));
  const [loading, setLoading] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  // Filters & view state
  const [searchQuery, setSearchQuery] = useState(searchParams.get('q') || '');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [selectedMaterial, setSelectedMaterial] = useState('ALL');
  const [selectedOrigin, setSelectedOrigin] = useState<'ALL' | OriginType>('ALL');
  const [selectedCountry, setSelectedCountry] = useState('ALL');
  const [sortBy, setSortBy] = useState<'featured' | 'name' | 'code'>('featured');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [areaUnit, setAreaUnit] = useState<AreaUnit>('sqft');
  const [page, setPage] = useState(1);
  const pageSize = 9;

  // Comparison tray state (persisted in sessionStorage for cross-page comparison)
  const [compareIds, setCompareIds] = useState<string[]>(() => {
    try {
      const raw = sessionStorage.getItem('pietra_compare_ids');
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const loadCatalogue = async () => {
    setLoading(true);
    try {
      if (!isOnline) {
        const cached = await getCachedCatalogue();
        setProducts(cached.length > 0 ? cached : (STARTER_PRODUCTS as Product[]));
        setLastSyncedAt(await getLastSyncedAt());
        return;
      }

      const [prodResult, catList, compSettings, customAliases] = await Promise.all([
        fetchProducts(false),
        fetchCategories(false),
        fetchCompanyPublicSettings(),
        fetchSearchAliases().catch(() => []),
      ]);

      const publicOnly = prodResult.products
        .filter((p) => p.status === 'PUBLISHED' && p.isPublic)
        .map((p) => filterPublicProduct(p, compSettings.publicDefaultFields) as Product);

      setProducts(publicOnly);
      setCategories(catList);
      setCompany(compSettings);
      setAliasMap(buildMergedAliasMap(customAliases));

      const syncTime = await cacheCatalogueProducts(publicOnly);
      setLastSyncedAt(syncTime);
    } catch {
      const cached = await getCachedCatalogue();
      setProducts(cached.length > 0 ? cached : (STARTER_PRODUCTS as Product[]));
      setLastSyncedAt(await getLastSyncedAt());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCatalogue();
  }, [isOnline]);

  const materials = useMemo(
    () => Array.from(new Set(products.map((p) => p.materialType))).sort(),
    [products],
  );
  const countries = useMemo(
    () =>
      Array.from(
        new Set(products.map((p) => p.originDetails?.countryOfOrigin).filter(Boolean) as string[]),
      ).sort(),
    [products],
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim();
    const scored = products
      .filter((p) => {
        if (selectedCategory !== 'ALL' && p.categoryId !== selectedCategory) return false;
        if (selectedMaterial !== 'ALL' && p.materialType !== selectedMaterial) return false;
        if (selectedOrigin !== 'ALL' && p.originType !== selectedOrigin) return false;
        if (selectedCountry !== 'ALL' && p.originDetails?.countryOfOrigin !== selectedCountry)
          return false;
        return true;
      })
      .map((p) => ({
        p,
        match: q ? scoreProductMatch(p, q, aliasMap) : { matched: true, score: 1, expandedTerms: [] },
      }))
      .filter((x) => x.match.matched);

    if (q) {
      return scored.sort((a, b) => b.match.score - a.match.score).map((x) => x.p);
    }

    const list = scored.map((x) => x.p);
    if (sortBy === 'name') {
      return [...list].sort((a, b) => a.productName.localeCompare(b.productName));
    }
    if (sortBy === 'code') {
      return [...list].sort((a, b) => a.productCode.localeCompare(b.productCode));
    }
    return [...list].sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured));
  }, [products, searchQuery, aliasMap, selectedCategory, selectedMaterial, selectedOrigin, selectedCountry, sortBy]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (!isOnline || q.length < 2) return;
    const t = setTimeout(() => {
      logSearchQuery(q, filtered.length).catch(() => undefined);
    }, 900);
    return () => clearTimeout(t);
  }, [searchQuery, filtered.length, isOnline]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pagedItems = filtered.slice((page - 1) * pageSize, page * pageSize);

  const toggleCompare = (id: string) => {
    setCompareIds((prev) => {
      let next: string[];
      if (prev.includes(id)) {
        next = prev.filter((item) => item !== id);
      } else if (prev.length >= 4) {
        next = [...prev.slice(1), id];
      } else {
        next = [...prev, id];
      }
      sessionStorage.setItem('pietra_compare_ids', JSON.stringify(next));
      return next;
    });
  };

  const handleDownloadPublicCataloguePdf = async () => {
    if (filtered.length === 0) return;
    setDownloadingPdf(true);
    try {
      const resp = await fetch('/api/v1/exports/pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Public Stone & Marble Catalogue',
          orientation: 'portrait',
          layout: 'multi-per-page',
          products: filtered,
          company,
        }),
      });
      if (!resp.ok) throw new Error('Export failed');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pietra-public-catalogue.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F7F4] flex flex-col">
      <PublicHeader />

      {/* Architectural Storefront Hero (2-column stretched split) */}
      <section className="bg-white border-b border-[#E5E2DC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-5 flex flex-col justify-between">
              <div>
                <p className="text-xs tracking-wide text-[#6F6C66]">
                  {company?.companyName || 'Pietra Atelier Stone House'} · Carrara & Global Archive
                </p>
                <h1 className="mt-3 font-display text-4xl sm:text-5xl font-semibold text-[#18181B] leading-[1.08] [text-wrap:balance]">
                  Curated Architectural Marble & Stone Slabs
                </h1>
                <p className="mt-4 text-sm sm:text-base text-[#52525B] leading-relaxed max-w-lg">
                  Explore high-resolution sample slabs, origin provenance, and technical test data across our imported quarries and domestic slab works.
                </p>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <a
                  href="#catalogue-grid"
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#18181B] text-white text-sm font-medium rounded-md hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
                >
                  Browse Collection
                  <ArrowUpRight className="w-4 h-4" />
                </a>
                <button
                  type="button"
                  disabled={downloadingPdf || filtered.length === 0}
                  onClick={handleDownloadPublicCataloguePdf}
                  className="inline-flex items-center gap-2 px-4 py-2.5 border border-[#D6D2C9] bg-white text-[#18181B] text-sm font-medium rounded-md hover:bg-[#F2F0EB] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4 text-[#B08D57]" />
                  {downloadingPdf ? 'Generating PDF...' : 'Download PDF'}
                </button>
                <PWAInstallButton />
              </div>
            </div>

            <div className="lg:col-span-7 min-h-[260px] lg:min-h-[380px] rounded-lg overflow-hidden border border-[#E5E2DC]">
              <StoneImage
                src={HERO_SHOWROOM_IMAGE}
                alt="Pietra Atelier architectural marble gallery showroom"
                className="w-full h-full object-cover"
                lazy={false}
              />
            </div>
          </div>

          {/* 4-column summary strip below hero */}
          <div className="mt-10 pt-8 border-t border-[#E5E2DC] grid grid-cols-2 md:grid-cols-4 gap-6">
            <div>
              <p className="text-xs text-[#6F6C66]">Published Slabs</p>
              <p className="mt-1 font-display text-2xl font-semibold text-[#18181B] tabular-nums">
                {products.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#6F6C66]">Stone Categories</p>
              <p className="mt-1 font-display text-2xl font-semibold text-[#18181B] tabular-nums">
                {categories.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#6F6C66]">Origin Classifications</p>
              <p className="mt-1 font-display text-2xl font-semibold text-[#18181B]">
                Imported & Domestic
              </p>
            </div>
            <div>
              <p className="text-xs text-[#6F6C66]">Offline Archive Sync</p>
              <p className="mt-1 text-sm font-medium text-[#18181B] tabular-nums">
                {lastSyncedAt ? new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Ready'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Search & Filter Toolbar */}
      <section id="catalogue-grid" className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 flex-1">
        <div className="bg-white border border-[#E5E2DC] rounded-lg p-4 sm:p-5 space-y-4">
          <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#6F6C66] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search English or Hinglish (e.g. safed, kala, mandir, rasoi, farsh, PA-CAL-001)..."
                className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#F8F7F4] border border-[#E5E2DC] rounded-md focus:outline-none focus:border-[#18181B]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter by stone material"
                value={selectedMaterial}
                onChange={(e) => {
                  setSelectedMaterial(e.target.value);
                  setPage(1);
                }}
                className="px-3 py-2.5 text-xs font-medium bg-[#F8F7F4] border border-[#E5E2DC] rounded-md text-[#18181B]"
              >
                <option value="ALL">All Materials</option>
                {materials.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by origin type"
                value={selectedOrigin}
                onChange={(e) => {
                  setSelectedOrigin(e.target.value as 'ALL' | OriginType);
                  setPage(1);
                }}
                className="px-3 py-2.5 text-xs font-medium bg-[#F8F7F4] border border-[#E5E2DC] rounded-md text-[#18181B]"
              >
                <option value="ALL">All Origins</option>
                <option value="IMPORTED">Imported</option>
                <option value="OWN_MANUFACTURED">Own Manufactured</option>
                <option value="THIRD_PARTY">Third-Party</option>
              </select>

              <select
                aria-label="Filter by country"
                value={selectedCountry}
                onChange={(e) => {
                  setSelectedCountry(e.target.value);
                  setPage(1);
                }}
                className="px-3 py-2.5 text-xs font-medium bg-[#F8F7F4] border border-[#E5E2DC] rounded-md text-[#18181B]"
              >
                <option value="ALL">All Countries</option>
                {countries.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                aria-label="Sort products"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'featured' | 'name' | 'code')}
                className="px-3 py-2.5 text-xs font-medium bg-[#F8F7F4] border border-[#E5E2DC] rounded-md text-[#18181B]"
              >
                <option value="featured">Featured First</option>
                <option value="name">Name (A–Z)</option>
                <option value="code">Code (A–Z)</option>
              </select>

              <div className="flex items-center p-1 bg-[#F2F0EB] rounded-md">
                <button
                  type="button"
                  aria-label="Grid view"
                  onClick={() => setViewMode('grid')}
                  className={`p-1.5 rounded transition-colors ${
                    viewMode === 'grid' ? 'bg-white text-[#18181B] shadow-sm' : 'text-[#6F6C66]'
                  }`}
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="List view"
                  onClick={() => setViewMode('list')}
                  className={`p-1.5 rounded transition-colors ${
                    viewMode === 'list' ? 'bg-white text-[#18181B] shadow-sm' : 'text-[#6F6C66]'
                  }`}
                >
                  <ListIcon className="w-4 h-4" />
                </button>
              </div>
              <div className="flex items-center border border-[#E5E2DC] rounded-md overflow-hidden bg-[#F8F7F4]">
                {(['sqft', 'sqm'] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => setAreaUnit(u)}
                    className={`px-2.5 py-2 text-[11px] font-medium ${
                      areaUnit === u ? 'bg-[#18181B] text-white' : 'text-[#52525B]'
                    }`}
                  >
                    {u === 'sqft' ? 'sq.ft' : 'sq.m'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#6F6C66]">
            <span>Quick Hinglish search:</span>
            {['safed', 'kala', 'hara', 'mandir', 'rasoi', 'farsh', 'seedi'].map((alias) => (
              <button
                key={alias}
                type="button"
                onClick={() => {
                  setSearchQuery(alias);
                  setPage(1);
                }}
                className="px-2 py-0.5 border border-[#E5E2DC] rounded bg-[#FAF9F6] hover:border-[#18181B] text-[#52525B]"
              >
                {alias}
              </button>
            ))}
          </div>

          {/* Interactive Category Filter Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#F2F0EB]">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('ALL');
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  selectedCategory === 'ALL'
                    ? 'bg-[#18181B] text-white'
                    : 'bg-[#F8F7F4] text-[#52525B] hover:text-[#18181B]'
                }`}
              >
                All Collections
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(cat.id);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    selectedCategory === cat.id
                      ? 'bg-[#18181B] text-white'
                      : 'bg-[#F8F7F4] text-[#52525B] hover:text-[#18181B]'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3 text-xs text-[#6F6C66] tabular-nums">
              <span>{filtered.length} samples</span>
              {compareIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => navigate('/compare')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#B08D57] text-white rounded-md font-medium hover:bg-[#9c7b48] transition-colors"
                >
                  <GitCompare className="w-3.5 h-3.5" />
                  Compare ({compareIds.length})
                </button>
              )}
              <button
                type="button"
                onClick={loadCatalogue}
                aria-label="Refresh catalogue"
                className="p-1.5 text-[#6F6C66] hover:text-[#18181B] transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Catalogue Results */}
        {loading ? (
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className="bg-white border border-[#E5E2DC] rounded-lg overflow-hidden animate-pulse"
              >
                <div className="aspect-[4/3] bg-[#E5E2DC]/60" />
                <div className="p-5 space-y-2.5">
                  <div className="h-3 w-28 bg-[#E5E2DC]" />
                  <div className="h-5 w-48 bg-[#E5E2DC]" />
                  <div className="h-3 w-36 bg-[#E5E2DC]" />
                </div>
              </div>
            ))}
          </div>
        ) : pagedItems.length === 0 ? (
          <div className="mt-10 bg-white border border-[#E5E2DC] rounded-lg p-12 text-center">
            <SlidersHorizontal className="w-8 h-8 text-[#B08D57] mx-auto mb-3" />
            <h2 className="font-display text-2xl font-semibold text-[#18181B]">
              No matching stone slabs found
            </h2>
            <p className="mt-2 text-sm text-[#52525B]">
              Try clearing active material, colour, or origin filters to view all published products.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('ALL');
                setSelectedMaterial('ALL');
                setSelectedOrigin('ALL');
                setSelectedCountry('ALL');
              }}
              className="mt-5 px-5 py-2.5 bg-[#18181B] text-white text-xs font-medium rounded-md hover:bg-zinc-800 transition-colors"
            >
              Reset All Filters
            </button>
          </div>
        ) : viewMode === 'grid' ? (
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
            {pagedItems.map((product) => {
              const isCompared = compareIds.includes(product.id);
              const thumb = product.images?.[0]?.thumbnailUrl || product.mainImageUrl;
              return (
                <article
                  key={product.id}
                  className="group bg-white border border-[#E5E2DC] rounded-lg overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5"
                >
                  <Link to={`/product/${product.slug}`} className="block aspect-[4/3] overflow-hidden bg-[#F2F0EB]">
                    <StoneImage
                      src={thumb}
                      code={product.productCode}
                      alt={product.productName}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </Link>

                  <div className="p-5 flex-1 flex flex-col justify-between">
                    <div>
                      <p className="text-xs text-[#6F6C66] flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono text-[#B08D57]">{product.productCode}</span>
                        <span aria-hidden="true">·</span>
                        <span>{product.categoryName}</span>
                      </p>
                      <Link
                        to={`/product/${product.slug}`}
                        className="mt-1.5 block font-display text-2xl font-semibold text-[#18181B] hover:text-[#B08D57] transition-colors"
                      >
                        {product.productName}
                      </Link>
                      <p className="mt-1.5 text-xs text-[#52525B]">
                        {product.colour} · {product.surfaceFinish}
                      </p>
                      <p className="mt-1 text-xs text-[#6F6C66] tabular-nums">
                        {product.originType.replace('_', ' ')}
                        {product.originDetails?.countryOfOrigin
                          ? ` · ${product.originDetails.countryOfOrigin}`
                          : ''}
                        {' · '}
                        {(() => {
                          const c = convertArea(slabAreaSqft(product.lengthMm, product.widthMm), areaUnit, product.lengthMm, product.widthMm);
                          return `~${c.value} ${c.label}/slab`;
                        })()}
                      </p>
                    </div>

                    <div className="mt-5 pt-4 border-t border-[#F2F0EB] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <Link
                          to={`/product/${product.slug}`}
                          className="text-xs font-semibold text-[#18181B] hover:text-[#B08D57] inline-flex items-center gap-1 transition-colors"
                        >
                          Details
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </Link>
                        <Link
                          to={`/studio?product=${encodeURIComponent(product.id)}`}
                          className="text-xs text-[#52525B] hover:text-[#18181B] inline-flex items-center gap-1"
                        >
                          <Sparkles className="w-3 h-3 text-[#B08D57]" />
                          Preview
                        </Link>
                        <a
                          href={buildWhatsAppUrl(
                            undefined,
                            buildProductWhatsAppMessage(
                              product,
                              `${window.location.origin}/product/${product.slug}`,
                            ),
                          )}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Share ${product.productName} on WhatsApp`}
                          className="text-[#52525B] hover:text-[#18181B]"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                        </a>
                      </div>

                      <button
                        type="button"
                        onClick={() => toggleCompare(product.id)}
                        className={`text-xs font-medium px-2.5 py-1.5 rounded border transition-colors ${
                          isCompared
                            ? 'bg-[#18181B] text-white border-[#18181B]'
                            : 'bg-white text-[#52525B] border-[#E5E2DC] hover:border-[#18181B]'
                        }`}
                      >
                        {isCompared ? 'Selected' : 'Compare'}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="mt-6 bg-white border border-[#E5E2DC] rounded-lg divide-y divide-[#E5E2DC]">
            {pagedItems.map((product) => {
              const isCompared = compareIds.includes(product.id);
              const thumb = product.images?.[0]?.thumbnailUrl || product.mainImageUrl;
              return (
                <div
                  key={product.id}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center gap-5"
                >
                  <Link
                    to={`/product/${product.slug}`}
                    className="w-full sm:w-44 aspect-[4/3] rounded-md overflow-hidden shrink-0 bg-[#F2F0EB]"
                  >
                    <StoneImage
                      src={thumb}
                      code={product.productCode}
                      alt={product.productName}
                      className="w-full h-full object-cover"
                    />
                  </Link>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-[#6F6C66]">
                      <span className="font-mono text-[#B08D57]">{product.productCode}</span> ·{' '}
                      {product.categoryName} · {product.originType.replace('_', ' ')}
                    </p>
                    <Link
                      to={`/product/${product.slug}`}
                      className="mt-1 block font-display text-2xl font-semibold text-[#18181B] hover:text-[#B08D57]"
                    >
                      {product.productName}
                    </Link>
                    <p className="mt-1 text-xs text-[#52525B]">
                      {product.materialType} · {product.colour} · {product.surfaceFinish}
                      {product.originDetails?.countryOfOrigin
                        ? ` · ${product.originDetails.countryOfOrigin}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleCompare(product.id)}
                      className={`px-3 py-2 text-xs font-medium rounded border transition-colors ${
                        isCompared
                          ? 'bg-[#18181B] text-white border-[#18181B]'
                          : 'border-[#E5E2DC] text-[#52525B] hover:border-[#18181B]'
                      }`}
                    >
                      {isCompared ? 'Compared' : 'Compare'}
                    </button>
                    <Link
                      to={`/product/${product.slug}`}
                      className="px-4 py-2 bg-[#18181B] text-white text-xs font-medium rounded hover:bg-zinc-800 transition-colors"
                    >
                      View Details
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="mt-8 flex items-center justify-between border-t border-[#E5E2DC] pt-5">
            <p className="text-xs text-[#6F6C66] tabular-nums">
              Page {page} of {totalPages}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="px-3.5 py-2 text-xs font-medium border border-[#E5E2DC] bg-white rounded-md disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3.5 py-2 text-xs font-medium border border-[#E5E2DC] bg-white rounded-md disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>

      <footer className="bg-white border-t border-[#E5E2DC] py-8 mt-12 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#6F6C66]">
          <div>
            <p className="font-medium text-[#18181B]">
              {company?.companyName || 'Pietra Atelier Stone House'}
            </p>
            <p className="mt-0.5">{company?.address || 'Carrara Architectural Stone Archive'}</p>
          </div>
          <div className="flex items-center gap-6">
            <Link to="/compare" className="hover:text-[#18181B]">
              Compare Slabs
            </Link>
            <Link to="/seller" className="hover:text-[#18181B]">
              Seller Showroom
            </Link>
            {isStaff ? (
              <Link to="/admin" className="hover:text-[#18181B]">
                Admin Console
              </Link>
            ) : (
              <Link to="/login" className="hover:text-[#18181B]">
                Staff Sign In
              </Link>
            )}
            <a href="/api/docs" target="_blank" rel="noreferrer" className="hover:text-[#18181B]">
              API Docs
            </a>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('pietra:check-update'))}
              className="hover:text-[#18181B]"
            >
              Check Updates
            </button>
          </div>
        </div>
      </footer>

      <OfflineIndicator lastSyncedAt={lastSyncedAt} />
    </div>
  );
};
