import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Download,
  QrCode,
  Share2,
  ZoomIn,
  X,
  Printer,
  GitCompare,
  Check,
  Heart,
  Sparkles,
  Send,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  fetchCompanyPublicSettings,
  fetchProductBySlug,
} from '../lib/firestoreRepo.ts';
import { submitPublicInquiry } from '../lib/erpRepo.ts';
import {
  getCachedCatalogue,
  getOfflineFavorites,
  recordOfflineRecentlyViewed,
  toggleOfflineFavorite,
} from '../lib/offlineDb.ts';
import { filterPublicProduct } from '../shared/publicFieldFilter.ts';
import {
  SQM_TO_SQFT,
  buildProductWhatsAppMessage,
  buildWhatsAppUrl,
  slabAreaSqft,
} from '../shared/nepalUtils.ts';
import type { CompanyPublicSettings, Product } from '../shared/types.ts';
import { PublicHeader } from '../components/PublicHeader.tsx';
import { StoneImage } from '../components/StoneImage.tsx';

export const ProductDetailPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const { isStaff } = useAuth();
  const [product, setProduct] = useState<Product | null>(null);
  const [company, setCompany] = useState<CompanyPublicSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isFavorite, setIsFavorite] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  // Public inquiry capture form state
  const [inqName, setInqName] = useState('');
  const [inqPhone, setInqPhone] = useState('');
  const [inqCity, setInqCity] = useState('Kathmandu');
  const [inqArea, setInqArea] = useState('');
  const [inqNotes, setInqNotes] = useState('');
  const [inqBusy, setInqBusy] = useState(false);
  const [inqDoneId, setInqDoneId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!slug) return;
      setLoading(true);
      try {
        const [raw, comp] = await Promise.all([
          fetchProductBySlug(slug, isStaff),
          fetchCompanyPublicSettings(),
        ]);
        if (!active) return;
        setCompany(comp);
        if (raw) {
          const safe = isStaff
            ? raw
            : (filterPublicProduct(raw, comp.publicDefaultFields) as Product);
          setProduct(safe);
          await recordOfflineRecentlyViewed(safe.id);
          const favs = await getOfflineFavorites();
          setIsFavorite(favs.includes(safe.id));
        }
      } catch {
        const cached = await getCachedCatalogue();
        const found = cached.find((p) => p.slug === slug) || null;
        if (active) setProduct(found);
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [slug, isStaff]);

  const handleCopyLink = async () => {
    await navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadPdf = async () => {
    if (!product) return;
    setDownloadingPdf(true);
    try {
      const resp = await fetch('/api/v1/exports/pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: `${product.productName} Specification Sheet`,
          orientation: 'portrait',
          layout: 'one-per-page',
          products: [product],
          company,
        }),
      });
      if (!resp.ok) throw new Error('PDF generation failed');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${product.productCode}-${product.slug}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleToggleCompare = () => {
    if (!product) return;
    const raw = sessionStorage.getItem('pietra_compare_ids');
    const prev: string[] = raw ? JSON.parse(raw) : [];
    const next = prev.includes(product.id)
      ? prev
      : prev.length >= 4
        ? [...prev.slice(1), product.id]
        : [...prev, product.id];
    sessionStorage.setItem('pietra_compare_ids', JSON.stringify(next));
  };

  const handleFavorite = async () => {
    if (!product) return;
    const state = await toggleOfflineFavorite(product.id);
    setIsFavorite(state);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8F7F4]">
        <PublicHeader />
        <div className="max-w-7xl mx-auto px-4 py-12 animate-pulse grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-7 aspect-[4/3] bg-[#E5E2DC] rounded-lg" />
          <div className="lg:col-span-5 space-y-4">
            <div className="h-4 w-32 bg-[#E5E2DC]" />
            <div className="h-10 w-72 bg-[#E5E2DC]" />
            <div className="h-24 w-full bg-[#E5E2DC]" />
          </div>
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="min-h-screen bg-[#F8F7F4]">
        <PublicHeader />
        <div className="max-w-xl mx-auto px-4 py-20 text-center">
          <h1 className="font-display text-3xl font-semibold text-[#18181B]">
            Product Sample Not Found
          </h1>
          <p className="mt-2 text-sm text-[#52525B]">
            This stone record may be private, unpublished, or removed from the public catalogue.
          </p>
          <Link
            to="/catalogue"
            className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 bg-[#18181B] text-white text-xs font-medium rounded-md"
          >
            <ArrowLeft className="w-4 h-4" />
            Return to Catalogue
          </Link>
        </div>
      </div>
    );
  }

  const gallery =
    product.images && product.images.length > 0
      ? product.images
      : [
          {
            id: 'main',
            url: product.mainImageUrl,
            mediumUrl: product.mainImageUrl,
            thumbnailUrl: product.mainImageUrl,
            viewType: 'FRONT_VIEW' as const,
            caption: product.productName,
            sortOrder: 0,
            isMain: true,
          },
        ];

  const activeImg = gallery[activeImageIdx] || gallery[0];
  const areaSqft = slabAreaSqft(product.lengthMm, product.widthMm);
  const areaSqm = (areaSqft / SQM_TO_SQFT).toFixed(2);
  const whatsappUrl = buildWhatsAppUrl(
    undefined,
    buildProductWhatsAppMessage(product, window.location.href),
  );

  const handleInquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inqName.trim() || !inqPhone.trim()) return;
    setInqBusy(true);
    try {
      const id = await submitPublicInquiry({
        customerName: inqName.trim(),
        phone: inqPhone.trim(),
        city: inqCity.trim() || 'Kathmandu',
        notes: inqNotes.trim(),
        productId: product.id,
        productName: product.productName,
        estimatedAreaSqft: Number(inqArea) || 0,
      });
      setInqDoneId(id);
      setInqName('');
      setInqPhone('');
      setInqArea('');
      setInqNotes('');
    } finally {
      setInqBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F7F4]">
      <PublicHeader />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex items-center justify-between gap-4 mb-6 no-print">
          <Link
            to="/catalogue"
            className="inline-flex items-center gap-2 text-xs font-medium text-[#52525B] hover:text-[#18181B]"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Catalogue
          </Link>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleFavorite}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border rounded-md transition-colors ${
                isFavorite
                  ? 'bg-[#18181B] text-white border-[#18181B]'
                  : 'bg-white text-[#18181B] border-[#E5E2DC] hover:bg-[#F2F0EB]'
              }`}
            >
              <Heart className="w-3.5 h-3.5" />
              {isFavorite ? 'Saved' : 'Save Sample'}
            </button>
            <button
              type="button"
              onClick={handleToggleCompare}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#E5E2DC] bg-white text-[#18181B] rounded-md hover:bg-[#F2F0EB]"
            >
              <GitCompare className="w-3.5 h-3.5" />
              Add to Compare
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Left Sticky Sample Gallery */}
          <div className="lg:col-span-7 space-y-4">
            <div className="relative aspect-[4/3] bg-white border border-[#E5E2DC] rounded-lg overflow-hidden">
              <StoneImage
                src={activeImg.mediumUrl || activeImg.url}
                code={product.productCode}
                alt={activeImg.caption || product.productName}
                className="w-full h-full object-cover"
                lazy={false}
              />
              <button
                type="button"
                onClick={() => setZoomOpen(true)}
                aria-label="Open full-screen zoom viewer"
                className="no-print absolute bottom-4 right-4 inline-flex items-center gap-2 px-3.5 py-2 bg-[#18181B]/85 text-white text-xs font-medium rounded-md hover:bg-[#18181B] transition-colors"
              >
                <ZoomIn className="w-4 h-4" />
                Inspect Slab
              </button>
            </div>

            {activeImg.caption && (
              <p className="text-xs text-[#6F6C66]">
                {activeImg.viewType.replace('_', ' ')} — {activeImg.caption}
              </p>
            )}

            {/* Thumbnail Strip */}
            <div className="grid grid-cols-4 sm:grid-cols-5 gap-3 no-print">
              {gallery.map((img, idx) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setActiveImageIdx(idx)}
                  className={`aspect-[4/3] rounded-md overflow-hidden border transition-all ${
                    idx === activeImageIdx
                      ? 'border-[#18181B] ring-1 ring-[#18181B]'
                      : 'border-[#E5E2DC] opacity-75 hover:opacity-100'
                  }`}
                >
                  <StoneImage
                    src={img.thumbnailUrl || img.url}
                    alt={img.caption || `${product.productName} view ${idx + 1}`}
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          </div>

          {/* Right Contiguous Product Details Module */}
          <div className="lg:col-span-5 bg-white border border-[#E5E2DC] rounded-lg p-6 sm:p-8 space-y-6">
            <div>
              <p className="text-xs text-[#6F6C66]">
                <span className="font-mono text-[#B08D57]">{product.productCode}</span> ·{' '}
                {product.categoryName}
                {product.subcategory ? ` · ${product.subcategory}` : ''}
              </p>
              <h1 className="mt-2 font-display text-3xl sm:text-4xl font-semibold text-[#18181B]">
                {product.productName}
              </h1>
              {product.alternativeName && (
                <p className="mt-1 text-sm italic text-[#6F6C66]">{product.alternativeName}</p>
              )}
            </div>

            {product.description && (
              <p className="text-sm text-[#3F3F46] leading-relaxed">{product.description}</p>
            )}

            {/* Action Buttons */}
            <div className="grid grid-cols-2 gap-3 no-print">
              <button
                type="button"
                disabled={downloadingPdf}
                onClick={handleDownloadPdf}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#18181B] text-white text-xs font-medium rounded-md hover:bg-zinc-800 disabled:opacity-50 transition-colors"
              >
                <Download className="w-4 h-4" />
                {downloadingPdf ? 'Generating...' : 'Spec Sheet PDF'}
              </button>
              <button
                type="button"
                onClick={() => setQrOpen(true)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 border border-[#D6D2C9] bg-white text-[#18181B] text-xs font-medium rounded-md hover:bg-[#F2F0EB] transition-colors"
              >
                <QrCode className="w-4 h-4 text-[#B08D57]" />
                Sample QR Label
              </button>
              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 border border-[#E5E2DC] bg-[#F8F7F4] text-[#18181B] text-xs font-medium rounded-md hover:bg-[#F2F0EB]"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-700" /> : <Share2 className="w-4 h-4" />}
                {copied ? 'Link Copied' : 'Copy Link'}
              </button>
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 border border-[#E5E2DC] bg-[#F8F7F4] text-[#18181B] text-xs font-medium rounded-md hover:bg-[#F2F0EB]"
              >
                Share on WhatsApp
              </a>
              <Link
                to={`/studio?product=${encodeURIComponent(product.id)}`}
                className="col-span-2 inline-flex items-center justify-center gap-2 px-4 py-2.5 border border-[#B08D57] bg-[#FAF9F6] text-[#18181B] text-xs font-medium rounded-md hover:bg-[#F2F0EB]"
              >
                <Sparkles className="w-4 h-4 text-[#B08D57]" />
                Open Room Mockup, Bookmatch & Slab Calculator
              </Link>
            </div>

            {/* Specifications Table */}
            <div className="pt-4 border-t border-[#E5E2DC]">
              <h2 className="text-xs font-semibold tracking-wide text-[#6F6C66] mb-3">
                Architectural Specifications
              </h2>
              <dl className="divide-y divide-[#F2F0EB] text-sm">
                <div className="py-2.5 flex justify-between gap-4">
                  <dt className="text-[#6F6C66]">Material</dt>
                  <dd className="font-medium text-[#18181B]">{product.materialType}</dd>
                </div>
                <div className="py-2.5 flex justify-between gap-4">
                  <dt className="text-[#6F6C66]">Colour & Vein</dt>
                  <dd className="font-medium text-[#18181B] text-right">
                    {product.colour}
                    {product.pattern ? ` (${product.pattern})` : ''}
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-4">
                  <dt className="text-[#6F6C66]">Surface Finish</dt>
                  <dd className="font-medium text-[#18181B]">{product.surfaceFinish}</dd>
                </div>
                {product.thicknessMm && (
                  <div className="py-2.5 flex justify-between gap-4">
                    <dt className="text-[#6F6C66]">Slab Dimensions</dt>
                    <dd className="font-mono text-xs text-[#18181B] tabular-nums text-right">
                      {product.lengthMm || '—'} × {product.widthMm || '—'} × {product.thicknessMm} mm
                      <div className="text-[11px] text-[#6F6C66] font-sans">
                        ~{areaSqft} sq.ft ({areaSqm} sq.m) per slab
                      </div>
                    </dd>
                  </div>
                )}
                {product.grade && (
                  <div className="py-2.5 flex justify-between gap-4">
                    <dt className="text-[#6F6C66]">Selection Grade</dt>
                    <dd className="font-medium text-[#18181B]">{product.grade}</dd>
                  </div>
                )}
                <div className="py-2.5 flex justify-between gap-4">
                  <dt className="text-[#6F6C66]">Origin Classification</dt>
                  <dd className="font-medium text-[#18181B]">
                    {product.originType.replace('_', ' ')}
                    {product.originDetails?.countryOfOrigin
                      ? ` · ${product.originDetails.countryOfOrigin}`
                      : ''}
                  </dd>
                </div>
                {product.originDetails?.manufacturingCompany && (
                  <div className="py-2.5 flex justify-between gap-4">
                    <dt className="text-[#6F6C66]">Manufacturing Plant</dt>
                    <dd className="font-medium text-[#18181B] text-right">
                      {product.originDetails.manufacturingCompany}
                    </dd>
                  </div>
                )}
                {product.usage && (
                  <div className="py-2.5 flex justify-between gap-4">
                    <dt className="text-[#6F6C66]">Applications</dt>
                    <dd className="font-medium text-[#18181B] text-right max-w-[230px]">
                      {product.usage}
                    </dd>
                  </div>
                )}
              </dl>
            </div>

            {product.technicalSpecs && (
              <div className="pt-4 border-t border-[#E5E2DC]">
                <h2 className="text-xs font-semibold tracking-wide text-[#6F6C66] mb-3">
                  Laboratory Test Metrics
                </h2>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  {product.technicalSpecs.waterAbsorption && (
                    <div className="p-3 bg-[#F8F7F4] rounded border border-[#E5E2DC]">
                      <p className="text-[#6F6C66]">Water Absorption</p>
                      <p className="mt-1 font-mono font-medium text-[#18181B] tabular-nums">
                        {product.technicalSpecs.waterAbsorption}
                      </p>
                    </div>
                  )}
                  {product.technicalSpecs.compressiveStrength && (
                    <div className="p-3 bg-[#F8F7F4] rounded border border-[#E5E2DC]">
                      <p className="text-[#6F6C66]">Compressive Strength</p>
                      <p className="mt-1 font-mono font-medium text-[#18181B] tabular-nums">
                        {product.technicalSpecs.compressiveStrength}
                      </p>
                    </div>
                  )}
                  {product.technicalSpecs.density && (
                    <div className="p-3 bg-[#F8F7F4] rounded border border-[#E5E2DC]">
                      <p className="text-[#6F6C66]">Apparent Density</p>
                      <p className="mt-1 font-mono font-medium text-[#18181B] tabular-nums">
                        {product.technicalSpecs.density}
                      </p>
                    </div>
                  )}
                  {product.technicalSpecs.mohsHardness && (
                    <div className="p-3 bg-[#F8F7F4] rounded border border-[#E5E2DC]">
                      <p className="text-[#6F6C66]">Mohs Hardness</p>
                      <p className="mt-1 font-mono font-medium text-[#18181B] tabular-nums">
                        {product.technicalSpecs.mohsHardness}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Public Showroom Quote Inquiry Form -> Firestore leads */}
            <div className="pt-4 border-t border-[#E5E2DC] no-print">
              <h2 className="text-xs font-semibold tracking-wide text-[#6F6C66] mb-3">
                Request Live Quote / Sample Cut
              </h2>
              {inqDoneId ? (
                <div className="p-3.5 bg-[#FAF9F6] border border-[#B08D57]/40 rounded-md text-xs text-[#18181B]">
                  Thank you — your inquiry reference <span className="font-mono">{inqDoneId}</span> has been sent to our showroom sales desk.
                </div>
              ) : (
                <form onSubmit={handleInquirySubmit} className="space-y-2.5 text-xs">
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      required
                      value={inqName}
                      onChange={(e) => setInqName(e.target.value)}
                      placeholder="Your name *"
                      className="px-3 py-2 border border-[#D6D2C9] rounded-md bg-[#FAF9F6]"
                    />
                    <input
                      required
                      value={inqPhone}
                      onChange={(e) => setInqPhone(e.target.value)}
                      placeholder="Phone / WhatsApp *"
                      className="px-3 py-2 border border-[#D6D2C9] rounded-md bg-[#FAF9F6]"
                    />
                    <input
                      value={inqCity}
                      onChange={(e) => setInqCity(e.target.value)}
                      placeholder="City (e.g. Kathmandu)"
                      className="px-3 py-2 border border-[#D6D2C9] rounded-md bg-[#FAF9F6]"
                    />
                    <input
                      type="number"
                      min={0}
                      value={inqArea}
                      onChange={(e) => setInqArea(e.target.value)}
                      placeholder="Est. area (sq.ft)"
                      className="px-3 py-2 border border-[#D6D2C9] rounded-md bg-[#FAF9F6]"
                    />
                  </div>
                  <input
                    value={inqNotes}
                    onChange={(e) => setInqNotes(e.target.value)}
                    placeholder="Project note (flooring, mandir, staircase, timeline...)"
                    className="w-full px-3 py-2 border border-[#D6D2C9] rounded-md bg-[#FAF9F6]"
                  />
                  <button
                    type="submit"
                    disabled={inqBusy}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-[#18181B] text-white font-medium rounded-md hover:bg-zinc-800 disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {inqBusy ? 'Sending...' : 'Send Inquiry to Sales Desk'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Full-Screen High-Resolution Zoom Lightbox */}
      {zoomOpen && (
        <div className="fixed inset-0 z-50 bg-black/95 flex flex-col items-center justify-center p-4">
          <button
            type="button"
            onClick={() => setZoomOpen(false)}
            aria-label="Close zoom viewer"
            className="absolute top-4 right-4 min-h-[44px] min-w-[44px] flex items-center justify-center text-white bg-white/10 rounded-full hover:bg-white/20"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={activeImg.url}
            alt={activeImg.caption || product.productName}
            referrerPolicy="no-referrer"
            className="max-h-[85vh] max-w-[95vw] object-contain rounded"
          />
          <p className="mt-3 text-xs text-zinc-300">
            {product.productCode} — {product.productName} ({activeImg.viewType.replace('_', ' ')})
          </p>
        </div>
      )}

      {/* Printable Sample QR Code Label Modal */}
      {qrOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white border border-[#E5E2DC] rounded-lg p-6 text-center">
            <div className="flex justify-between items-center mb-4 no-print">
              <h2 className="font-display text-xl font-semibold text-[#18181B]">
                Sample Slab QR Label
              </h2>
              <button
                type="button"
                onClick={() => setQrOpen(false)}
                className="p-1 text-[#6F6C66] hover:text-[#18181B]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 border border-[#E5E2DC] rounded-md bg-white">
              <p className="font-mono text-xs text-[#B08D57]">{product.productCode}</p>
              <p className="font-display text-xl font-semibold text-[#18181B] mt-0.5">
                {product.productName}
              </p>
              <img
                src={`/api/v1/products/${product.id}/qr?slug=${encodeURIComponent(product.slug)}`}
                alt={`QR code for ${product.productName}`}
                className="w-48 h-48 mx-auto my-3"
              />
              <p className="text-[11px] text-[#6F6C66]">
                {product.materialType} · {product.surfaceFinish} · {product.colour}
              </p>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3 no-print">
              <a
                href={`/api/v1/products/${product.id}/qr?slug=${encodeURIComponent(product.slug)}`}
                download={`${product.productCode}-qr.png`}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 border border-[#D6D2C9] text-xs font-medium rounded-md hover:bg-[#F2F0EB]"
              >
                <Download className="w-3.5 h-3.5" />
                Download PNG
              </a>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 bg-[#18181B] text-white text-xs font-medium rounded-md hover:bg-zinc-800"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Label
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
