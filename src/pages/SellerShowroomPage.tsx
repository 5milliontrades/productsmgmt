import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Search,
  Heart,
  Clock,
  Presentation as PresentationIcon,
  Download,
  Share2,
  Maximize2,
  X,
  RefreshCw,
  Plus,
  Check,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  deletePresentationDoc,
  fetchCompanyPublicSettings,
  fetchPresentations,
  fetchProducts,
  flushOfflineSyncQueue,
  logAuditEvent,
  savePresentation,
} from '../lib/firestoreRepo.ts';
import {
  cacheCatalogueProducts,
  enqueueSyncMutation,
  getCachedCatalogue,
  getLastSyncedAt,
  getOfflineFavorites,
  getOfflineRecentlyViewed,
  getSyncQueue,
  toggleOfflineFavorite,
} from '../lib/offlineDb.ts';
import { useOnlineStatus } from '../lib/usePWAInstall.ts';
import { filterPublicProduct } from '../shared/publicFieldFilter.ts';
import type { CompanyPublicSettings, Presentation, Product } from '../shared/types.ts';
import { PublicHeader } from '../components/PublicHeader.tsx';
import { StoneImage } from '../components/StoneImage.tsx';
import { OfflineIndicator } from '../components/PWAInstallButton.tsx';

export const SellerShowroomPage: React.FC = () => {
  const { user, profile, authReady, seedingInProgress, isStaff, isAdmin } = useAuth();
  const isOnline = useOnlineStatus();

  const [products, setProducts] = useState<Product[]>([]);
  const [company, setCompany] = useState<CompanyPublicSettings | null>(null);
  const [presentations, setPresentations] = useState<Presentation[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<'browse' | 'favorites' | 'recent' | 'presentations'>('browse');
  const [queryText, setQueryText] = useState('');
  const [fullscreenProduct, setFullscreenProduct] = useState<Product | null>(null);
  const [fullscreenImgIdx, setFullscreenImgIdx] = useState(0);

  // Active customer presentation builder
  const [selectedForDeck, setSelectedForDeck] = useState<string[]>([]);
  const [deckTitle, setDeckTitle] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerCompany, setCustomerCompany] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savingDeck, setSavingDeck] = useState(false);

  const loadShowroom = async () => {
    const [favs, recents, queue, syncAt] = await Promise.all([
      getOfflineFavorites(),
      getOfflineRecentlyViewed(),
      getSyncQueue(),
      getLastSyncedAt(),
    ]);
    setFavorites(favs);
    setRecentIds(recents);
    setPendingSyncCount(queue.length);
    setLastSyncedAt(syncAt);

    if (!isOnline) {
      const cached = await getCachedCatalogue();
      setProducts(cached);
      return;
    }

    try {
      const [{ products: rawProducts }, comp] = await Promise.all([
        fetchProducts(isStaff),
        fetchCompanyPublicSettings(),
      ]);

      // Seller Presentation View strictly strips internal commercial/purchase prices & supplier secrets
      const safeForShowroom = rawProducts
        .filter((p) => p.status === 'PUBLISHED')
        .map((p) => filterPublicProduct(p, comp.publicDefaultFields) as Product);

      setProducts(safeForShowroom);
      setCompany(comp);
      const syncedTime = await cacheCatalogueProducts(safeForShowroom);
      setLastSyncedAt(syncedTime);

      if (user && isStaff && (profile?.role === 'SALES_REP' || profile?.role === 'SALES_MANAGER' || isAdmin)) {
        const list = await fetchPresentations(
          user.uid,
          profile?.role === 'SALES_MANAGER' || isAdmin,
        );
        setPresentations(list);
      }
    } catch {
      const cached = await getCachedCatalogue();
      setProducts(cached);
    }
  };

  useEffect(() => {
    if (authReady && !seedingInProgress) {
      loadShowroom();
    }
  }, [authReady, seedingInProgress, isOnline, isStaff, user?.uid]);

  const handleManualSync = async () => {
    if (!isOnline) {
      setSyncMessage('Cannot sync while offline. Changes remain safely queued.');
      return;
    }
    if (user) {
      const res = await flushOfflineSyncQueue(user.uid, user.email || '');
      setSyncMessage(
        `Sync complete: ${res.synced} pushed, ${res.conflicts} conflicts, ${res.failed} failed.`,
      );
    }
    await loadShowroom();
  };

  const filteredProducts = useMemo(() => {
    const base =
      activeTab === 'favorites'
        ? products.filter((p) => favorites.includes(p.id))
        : activeTab === 'recent'
          ? recentIds
              .map((id) => products.find((p) => p.id === id))
              .filter((p): p is Product => Boolean(p))
          : products;

    const q = queryText.trim().toLowerCase();
    if (!q) return base;
    return base.filter((p) =>
      [p.productCode, p.productName, p.colour, p.materialType, p.surfaceFinish, p.originDetails?.countryOfOrigin]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q)),
    );
  }, [products, activeTab, favorites, recentIds, queryText]);

  const toggleDeckSelection = (id: string) => {
    setSelectedForDeck((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleToggleFav = async (id: string) => {
    await toggleOfflineFavorite(id);
    setFavorites(await getOfflineFavorites());
  };

  const handleSavePresentation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deckTitle.trim() || selectedForDeck.length === 0) return;
    setSavingDeck(true);

    const id = `pres_${Date.now()}`;
    const payload: Omit<Presentation, 'createdAt' | 'updatedAt'> = {
      id,
      title: deckTitle.trim(),
      customerName: customerName.trim(),
      customerCompany: customerCompany.trim(),
      ownerId: user?.uid || 'local-seller',
      productIds: selectedForDeck,
      isShared: true,
      shareToken: Math.random().toString(36).slice(2, 12),
    };

    try {
      if (!isOnline || !user || !isStaff) {
        await enqueueSyncMutation({
          id: `sync_${id}`,
          entityType: 'PRESENTATION',
          entityId: id,
          action: 'UPSERT',
          payload,
          clientUpdatedAt: new Date().toISOString(),
        });
        setPresentations((prev) => [
          { ...payload, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
          ...prev,
        ]);
        setPendingSyncCount((c) => c + 1);
        setSyncMessage('Presentation saved offline and queued for synchronization.');
      } else {
        await savePresentation(payload, true);
        await logAuditEvent(
          'activity_logs',
          user.uid,
          user.email || '',
          'PRESENTATION_CREATED',
          'PRESENTATION',
          id,
          `Created presentation "${payload.title}" (${selectedForDeck.length} stones)`,
        );
        await loadShowroom();
      }
      setDeckTitle('');
      setCustomerName('');
      setCustomerCompany('');
      setSelectedForDeck([]);
      setActiveTab('presentations');
    } finally {
      setSavingDeck(false);
    }
  };

  const handleExportPresentationPdf = async (pres: Presentation) => {
    const items = pres.productIds
      .map((id) => products.find((p) => p.id === id))
      .filter((p): p is Product => Boolean(p));
    if (items.length === 0) return;

    const resp = await fetch('/api/v1/exports/pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: `${pres.title}${pres.customerCompany ? ` — ${pres.customerCompany}` : ''}`,
        orientation: 'portrait',
        layout: 'one-per-page',
        products: items,
        company,
      }),
    });
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${pres.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyProductLink = async (product: Product) => {
    const link = `${window.location.origin}/product/${product.slug}`;
    await navigator.clipboard.writeText(link);
    setCopiedId(product.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <div className="min-h-screen bg-[#F8F7F4] pb-20 md:pb-10">
      <PublicHeader />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Showroom Toolbar */}
        <div className="bg-white border border-[#E5E2DC] rounded-lg p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <p className="text-xs text-[#6F6C66]">
              Customer Presentation Mode · Confidential pricing hidden
            </p>
            <h1 className="font-display text-3xl font-semibold text-[#18181B]">
              Seller Showroom
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-[#6F6C66] tabular-nums">
              {lastSyncedAt
                ? `Last synced ${new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                : 'Not synced'}
              {pendingSyncCount > 0 ? ` · ${pendingSyncCount} queued` : ''}
            </span>
            <button
              type="button"
              onClick={handleManualSync}
              className="inline-flex items-center gap-2 px-3.5 py-2 border border-[#D6D2C9] bg-white text-xs font-medium rounded-md hover:bg-[#F2F0EB]"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#B08D57]" />
              Sync Catalogue
            </button>
          </div>
        </div>

        {syncMessage && (
          <div className="p-3.5 bg-white border border-[#B08D57]/40 rounded-md text-xs text-[#18181B] flex items-center justify-between">
            <span>{syncMessage}</span>
            <button type="button" onClick={() => setSyncMessage(null)} className="text-[#6F6C66]">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Fast Search & Mode Tabs */}
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#6F6C66] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Quick search by product code, marble name, colour, or finish..."
              className="w-full pl-10 pr-4 py-3 text-sm bg-white border border-[#E5E2DC] rounded-md focus:outline-none focus:border-[#18181B]"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#E5E2DC]/60 rounded-md overflow-x-auto">
            {[
              { id: 'browse', label: 'All Slabs' },
              { id: 'favorites', label: `Saved (${favorites.length})` },
              { id: 'recent', label: `Recent (${recentIds.length})` },
              { id: 'presentations', label: `Presentations (${presentations.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as typeof activeTab)}
                className={`px-3.5 py-2 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                  activeTab === tab.id
                    ? 'bg-white text-[#18181B] shadow-sm'
                    : 'text-[#52525B] hover:text-[#18181B]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Selected Presentation Builder Strip */}
        {selectedForDeck.length > 0 && activeTab !== 'presentations' && (
          <form
            onSubmit={handleSavePresentation}
            className="bg-[#18181B] text-white rounded-lg p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">
                New Customer Presentation ({selectedForDeck.length} samples selected)
              </p>
              <button
                type="button"
                onClick={() => setSelectedForDeck([])}
                className="text-xs text-zinc-400 hover:text-white"
              >
                Clear
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={deckTitle}
                onChange={(e) => setDeckTitle(e.target.value)}
                placeholder="Presentation Title (e.g. Villa Lobby Package)"
                className="px-3.5 py-2.5 text-xs bg-zinc-900 border border-zinc-700 rounded-md text-white placeholder:text-zinc-400"
              />
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Client Name (optional)"
                className="px-3.5 py-2.5 text-xs bg-zinc-900 border border-zinc-700 rounded-md text-white placeholder:text-zinc-400"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={customerCompany}
                  onChange={(e) => setCustomerCompany(e.target.value)}
                  placeholder="Firm / Studio"
                  className="flex-1 px-3.5 py-2.5 text-xs bg-zinc-900 border border-zinc-700 rounded-md text-white placeholder:text-zinc-400"
                />
                <button
                  type="submit"
                  disabled={savingDeck}
                  className="px-4 py-2.5 bg-[#B08D57] text-white text-xs font-medium rounded-md hover:bg-[#9c7b48] whitespace-nowrap"
                >
                  {savingDeck ? 'Saving...' : 'Save Deck'}
                </button>
              </div>
            </div>
          </form>
        )}

        {activeTab === 'presentations' ? (
          <div className="space-y-4">
            {presentations.length === 0 ? (
              <div className="bg-white border border-[#E5E2DC] rounded-lg p-12 text-center">
                <PresentationIcon className="w-8 h-8 text-[#B08D57] mx-auto mb-3" />
                <h2 className="font-display text-2xl font-semibold text-[#18181B]">
                  No customer presentations yet
                </h2>
                <p className="mt-2 text-sm text-[#52525B]">
                  Select stones in the showroom to build a curated customer presentation PDF.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {presentations.map((pres) => (
                  <div
                    key={pres.id}
                    className="bg-white border border-[#E5E2DC] rounded-lg p-5 flex flex-col justify-between gap-4"
                  >
                    <div>
                      <p className="text-xs text-[#6F6C66] tabular-nums">
                        {pres.productIds.length} samples ·{' '}
                        {pres.customerCompany || pres.customerName || 'Showroom Presentation'}
                      </p>
                      <h2 className="mt-1 font-display text-2xl font-semibold text-[#18181B]">
                        {pres.title}
                      </h2>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#F2F0EB]">
                      <button
                        type="button"
                        onClick={() => handleExportPresentationPdf(pres)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#18181B] text-white text-xs font-medium rounded-md hover:bg-zinc-800"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download PDF Deck
                      </button>
                      {user && isStaff && (
                        <button
                          type="button"
                          onClick={async () => {
                            await deletePresentationDoc(pres.id);
                            loadShowroom();
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#E5E2DC] text-xs text-red-700 rounded-md hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredProducts.map((product) => {
              const isFav = favorites.includes(product.id);
              const inDeck = selectedForDeck.includes(product.id);
              const waUrl = `https://wa.me/?text=${encodeURIComponent(
                `${product.productName} (${product.productCode}) — ${window.location.origin}/product/${product.slug}`,
              )}`;

              return (
                <article
                  key={product.id}
                  className="bg-white border border-[#E5E2DC] rounded-lg overflow-hidden flex flex-col"
                >
                  <div className="relative aspect-[4/3] bg-[#F2F0EB]">
                    <StoneImage
                      src={product.images?.[0]?.mediumUrl || product.mainImageUrl}
                      code={product.productCode}
                      alt={product.productName}
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      aria-label={`Full-screen preview of ${product.productName}`}
                      onClick={() => {
                        setFullscreenProduct(product);
                        setFullscreenImgIdx(0);
                      }}
                      className="absolute bottom-3 right-3 min-h-[44px] min-w-[44px] flex items-center justify-center bg-[#18181B]/80 text-white rounded-md hover:bg-[#18181B]"
                    >
                      <Maximize2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between">
                    <div>
                      <p className="text-xs text-[#6F6C66]">
                        <span className="font-mono text-[#B08D57]">{product.productCode}</span> ·{' '}
                        {product.materialType}
                      </p>
                      <Link
                        to={`/product/${product.slug}`}
                        className="mt-1 block font-display text-2xl font-semibold text-[#18181B] hover:text-[#B08D57]"
                      >
                        {product.productName}
                      </Link>
                      <p className="mt-1 text-xs text-[#52525B]">
                        {product.colour} · {product.surfaceFinish}
                      </p>
                    </div>

                    <div className="mt-5 pt-4 border-t border-[#F2F0EB] grid grid-cols-4 gap-2">
                      <button
                        type="button"
                        onClick={() => toggleDeckSelection(product.id)}
                        className={`col-span-2 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 text-xs font-medium rounded-md border transition-colors ${
                          inDeck
                            ? 'bg-[#18181B] text-white border-[#18181B]'
                            : 'bg-white text-[#18181B] border-[#D6D2C9] hover:bg-[#F2F0EB]'
                        }`}
                      >
                        {inDeck ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                        {inDeck ? 'In Deck' : 'Present'}
                      </button>

                      <button
                        type="button"
                        aria-label="Favorite stone"
                        onClick={() => handleToggleFav(product.id)}
                        className={`min-h-[44px] flex items-center justify-center rounded-md border ${
                          isFav
                            ? 'bg-[#B08D57] text-white border-[#B08D57]'
                            : 'border-[#E5E2DC] text-[#52525B]'
                        }`}
                      >
                        <Heart className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        aria-label="Copy share link"
                        onClick={() => handleCopyProductLink(product)}
                        className="min-h-[44px] flex items-center justify-center rounded-md border border-[#E5E2DC] text-[#52525B] hover:text-[#18181B]"
                      >
                        {copiedId === product.id ? (
                          <Check className="w-4 h-4 text-emerald-700" />
                        ) : (
                          <Share2 className="w-4 h-4" />
                        )}
                      </button>
                    </div>

                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 text-center py-2 text-xs font-medium text-[#6F6C66] hover:text-[#18181B] border border-[#F2F0EB] rounded"
                    >
                      Send via WhatsApp
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Mobile Bottom Thumb Navigation Bar (<= 15% viewport height) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#E5E2DC] grid grid-cols-4 h-16">
        <button
          type="button"
          onClick={() => setActiveTab('browse')}
          className={`flex flex-col items-center justify-center text-[11px] font-medium ${
            activeTab === 'browse' ? 'text-[#18181B]' : 'text-[#6F6C66]'
          }`}
        >
          <Search className="w-5 h-5 mb-0.5" />
          Browse
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('favorites')}
          className={`flex flex-col items-center justify-center text-[11px] font-medium ${
            activeTab === 'favorites' ? 'text-[#18181B]' : 'text-[#6F6C66]'
          }`}
        >
          <Heart className="w-5 h-5 mb-0.5" />
          Saved
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('recent')}
          className={`flex flex-col items-center justify-center text-[11px] font-medium ${
            activeTab === 'recent' ? 'text-[#18181B]' : 'text-[#6F6C66]'
          }`}
        >
          <Clock className="w-5 h-5 mb-0.5" />
          Recent
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('presentations')}
          className={`flex flex-col items-center justify-center text-[11px] font-medium ${
            activeTab === 'presentations' ? 'text-[#18181B]' : 'text-[#6F6C66]'
          }`}
        >
          <PresentationIcon className="w-5 h-5 mb-0.5" />
          Decks
        </button>
      </nav>

      {/* Fullscreen Showroom Sample Viewer */}
      {fullscreenProduct && (
        <div className="fixed inset-0 z-50 bg-black flex flex-col justify-between p-4 sm:p-8">
          <div className="flex items-center justify-between text-white">
            <div>
              <p className="font-mono text-xs text-[#B08D57]">{fullscreenProduct.productCode}</p>
              <h2 className="font-display text-2xl font-semibold">
                {fullscreenProduct.productName}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setFullscreenProduct(null)}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center bg-white/10 rounded-full text-white"
            >
              <X className="w-6 h-6" />
            </button>
          </div>

          <div className="flex-1 flex items-center justify-center my-4 overflow-hidden">
            <img
              src={
                fullscreenProduct.images?.[fullscreenImgIdx]?.url || fullscreenProduct.mainImageUrl
              }
              alt={fullscreenProduct.productName}
              referrerPolicy="no-referrer"
              className="max-h-full max-w-full object-contain rounded"
            />
          </div>

          <div className="flex items-center justify-between gap-4 text-xs text-zinc-300">
            <span>
              {fullscreenProduct.materialType} · {fullscreenProduct.colour} ·{' '}
              {fullscreenProduct.surfaceFinish}
            </span>
            {fullscreenProduct.images && fullscreenProduct.images.length > 1 && (
              <div className="flex gap-2">
                {fullscreenProduct.images.map((img, i) => (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => setFullscreenImgIdx(i)}
                    className={`px-3 py-1.5 rounded border ${
                      i === fullscreenImgIdx
                        ? 'border-[#B08D57] bg-[#B08D57] text-white'
                        : 'border-zinc-700 text-zinc-300'
                    }`}
                  >
                    View {i + 1}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <OfflineIndicator lastSyncedAt={lastSyncedAt} />
    </div>
  );
};
