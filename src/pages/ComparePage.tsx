import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Plus, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { fetchCompanyPublicSettings, fetchProducts } from '../lib/firestoreRepo.ts';
import { getCachedCatalogue } from '../lib/offlineDb.ts';
import { STARTER_PRODUCTS } from '../lib/seedData.ts';
import type { CompanyPublicSettings, Product } from '../shared/types.ts';
import { PublicHeader } from '../components/PublicHeader.tsx';
import { StoneImage } from '../components/StoneImage.tsx';

export const ComparePage: React.FC = () => {
  const { isStaff } = useAuth();
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [company, setCompany] = useState<CompanyPublicSettings | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    try {
      const raw = sessionStorage.getItem('pietra_compare_ids');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const [{ products }, comp] = await Promise.all([
          fetchProducts(isStaff),
          fetchCompanyPublicSettings(),
        ]);
        setAllProducts(products);
        setCompany(comp);
        if (selectedIds.length === 0 && products.length >= 2) {
          const defaults = products.slice(0, 2).map((p) => p.id);
          setSelectedIds(defaults);
          sessionStorage.setItem('pietra_compare_ids', JSON.stringify(defaults));
        }
      } catch {
        const cached = await getCachedCatalogue();
        const fallback = cached.length > 0 ? cached : (STARTER_PRODUCTS as Product[]);
        setAllProducts(fallback);
      }
    };
    load();
  }, [isStaff]);

  const compared = selectedIds
    .map((id) => allProducts.find((p) => p.id === id))
    .filter((p): p is Product => Boolean(p));

  const addProduct = (id: string) => {
    if (!id || selectedIds.includes(id) || selectedIds.length >= 4) return;
    const next = [...selectedIds, id];
    setSelectedIds(next);
    sessionStorage.setItem('pietra_compare_ids', JSON.stringify(next));
  };

  const removeProduct = (id: string) => {
    const next = selectedIds.filter((x) => x !== id);
    setSelectedIds(next);
    sessionStorage.setItem('pietra_compare_ids', JSON.stringify(next));
  };

  const handleExportPdf = async () => {
    if (compared.length < 2) return;
    setDownloading(true);
    try {
      const resp = await fetch('/api/v1/exports/pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Stone Comparison Matrix',
          orientation: 'landscape',
          layout: 'multi-per-page',
          products: compared,
          company,
        }),
      });
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pietra-comparison-${Date.now()}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setDownloading(false);
    }
  };

  const availableToAdd = allProducts.filter((p) => !selectedIds.includes(p.id));

  return (
    <div className="min-h-screen bg-[#F8F7F4]">
      <PublicHeader />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs text-[#6F6C66]">Side-by-Side Technical Comparison</p>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#18181B]">
              Compare Stone Samples ({compared.length}/4)
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {selectedIds.length < 4 && availableToAdd.length > 0 && (
              <div className="flex items-center gap-2">
                <Plus className="w-4 h-4 text-[#6F6C66]" />
                <select
                  aria-label="Add product to comparison"
                  value=""
                  onChange={(e) => addProduct(e.target.value)}
                  className="px-3 py-2 text-xs font-medium bg-white border border-[#D6D2C9] rounded-md"
                >
                  <option value="">Add sample to compare...</option>
                  {availableToAdd.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.productCode} — {p.productName}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              disabled={compared.length < 2 || downloading}
              onClick={handleExportPdf}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#18181B] text-white text-xs font-medium rounded-md hover:bg-zinc-800 disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              {downloading ? 'Exporting...' : 'Export Comparison PDF'}
            </button>
          </div>
        </div>

        {compared.length === 0 ? (
          <div className="bg-white border border-[#E5E2DC] rounded-lg p-12 text-center">
            <p className="text-sm text-[#52525B]">Select 2 to 4 stones to compare specifications.</p>
            <Link
              to="/catalogue"
              className="mt-4 inline-block px-5 py-2.5 bg-[#18181B] text-white text-xs font-medium rounded-md"
            >
              Browse Catalogue
            </Link>
          </div>
        ) : (
          <>
            {/* Desktop Comparison Matrix */}
            <div className="hidden md:block bg-white border border-[#E5E2DC] rounded-lg overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E2DC]">
                    <th className="w-48 p-4 text-xs font-semibold text-[#6F6C66] align-top">
                      Sample Slab
                    </th>
                    {compared.map((p) => (
                      <th key={p.id} className="p-4 align-top min-w-[220px]">
                        <div className="relative aspect-[4/3] rounded overflow-hidden border border-[#E5E2DC] mb-3">
                          <StoneImage
                            src={p.images?.[0]?.thumbnailUrl || p.mainImageUrl}
                            alt={p.productName}
                            className="w-full h-full object-cover"
                          />
                          <button
                            type="button"
                            aria-label={`Remove ${p.productName}`}
                            onClick={() => removeProduct(p.id)}
                            className="absolute top-2 right-2 p-1.5 bg-white/90 text-[#18181B] rounded-full hover:bg-white shadow-sm"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <p className="font-mono text-[11px] text-[#B08D57]">{p.productCode}</p>
                        <Link
                          to={`/product/${p.slug}`}
                          className="font-display text-xl font-semibold text-[#18181B] hover:text-[#B08D57]"
                        >
                          {p.productName}
                        </Link>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F0EB] text-sm">
                  <tr>
                    <td className="p-4 text-xs font-medium text-[#6F6C66]">Material</td>
                    {compared.map((p) => (
                      <td key={p.id} className="p-4 font-medium">{p.materialType}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="p-4 text-xs font-medium text-[#6F6C66]">Colour & Vein</td>
                    {compared.map((p) => (
                      <td key={p.id} className="p-4">{p.colour}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="p-4 text-xs font-medium text-[#6F6C66]">Surface Finish</td>
                    {compared.map((p) => (
                      <td key={p.id} className="p-4">{p.surfaceFinish}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="p-4 text-xs font-medium text-[#6F6C66]">Thickness</td>
                    {compared.map((p) => (
                      <td key={p.id} className="p-4 font-mono text-xs tabular-nums">
                        {p.thicknessMm ? `${p.thicknessMm} mm` : '—'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="p-4 text-xs font-medium text-[#6F6C66]">Origin & Country</td>
                    {compared.map((p) => (
                      <td key={p.id} className="p-4">
                        {p.originType.replace('_', ' ')}
                        {p.originDetails?.countryOfOrigin
                          ? ` · ${p.originDetails.countryOfOrigin}`
                          : ''}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="p-4 text-xs font-medium text-[#6F6C66]">Water Absorption</td>
                    {compared.map((p) => (
                      <td key={p.id} className="p-4 font-mono text-xs tabular-nums">
                        {p.technicalSpecs?.waterAbsorption || '—'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="p-4 text-xs font-medium text-[#6F6C66]">Compressive Strength</td>
                    {compared.map((p) => (
                      <td key={p.id} className="p-4 font-mono text-xs tabular-nums">
                        {p.technicalSpecs?.compressiveStrength || '—'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="p-4 text-xs font-medium text-[#6F6C66]">Density</td>
                    {compared.map((p) => (
                      <td key={p.id} className="p-4 font-mono text-xs tabular-nums">
                        {p.technicalSpecs?.density || '—'}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Mobile-Friendly Horizontal Swipe / Stack Cards */}
            <div className="md:hidden grid grid-cols-1 gap-4">
              {compared.map((p) => (
                <div key={p.id} className="bg-white border border-[#E5E2DC] rounded-lg p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-xs text-[#B08D57]">{p.productCode}</p>
                      <h2 className="font-display text-2xl font-semibold text-[#18181B]">
                        {p.productName}
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeProduct(p.id)}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#6F6C66]"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                  <div className="aspect-[4/3] rounded overflow-hidden">
                    <StoneImage
                      src={p.images?.[0]?.thumbnailUrl || p.mainImageUrl}
                      alt={p.productName}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <dl className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-[#F2F0EB]">
                    <div>
                      <dt className="text-[#6F6C66]">Material</dt>
                      <dd className="font-medium text-[#18181B]">{p.materialType}</dd>
                    </div>
                    <div>
                      <dt className="text-[#6F6C66]">Finish</dt>
                      <dd className="font-medium text-[#18181B]">{p.surfaceFinish}</dd>
                    </div>
                    <div>
                      <dt className="text-[#6F6C66]">Colour</dt>
                      <dd className="font-medium text-[#18181B]">{p.colour}</dd>
                    </div>
                    <div>
                      <dt className="text-[#6F6C66]">Thickness</dt>
                      <dd className="font-mono font-medium tabular-nums">
                        {p.thicknessMm ? `${p.thicknessMm} mm` : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#6F6C66]">Country</dt>
                      <dd className="font-medium">{p.originDetails?.countryOfOrigin || 'Domestic'}</dd>
                    </div>
                    <div>
                      <dt className="text-[#6F6C66]">Absorption</dt>
                      <dd className="font-mono tabular-nums">
                        {p.technicalSpecs?.waterAbsorption || '—'}
                      </dd>
                    </div>
                  </dl>
                </div>
              ))}
            </div>
          </>
        )}
      </main>
    </div>
  );
};
