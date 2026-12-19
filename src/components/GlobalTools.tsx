import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  Camera,
  Keyboard,
  QrCode,
  Search,
  X,
  ArrowRight,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { fetchProducts } from '../lib/firestoreRepo.ts';
import {
  fetchFollowUps,
  fetchInventoryLots,
  fetchQuotes,
  fetchReportSchedules,
  fetchSampleDispatches,
  fetchSearchAliases,
} from '../lib/erpRepo.ts';
import { buildMergedAliasMap, scoreProductMatch } from '../shared/hinglishSearch.ts';
import type { NotificationItem, Product } from '../shared/types.ts';

declare global {
  interface Window {
    BarcodeDetector?: new (opts?: { formats?: string[] }) => {
      detect: (source: HTMLVideoElement) => Promise<{ rawValue?: string }[]>;
    };
  }
}

export const GlobalTools: React.FC = () => {
  const navigate = useNavigate();
  const { user, profile, isStaff, isAdmin } = useAuth();

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const [queryText, setQueryText] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [aliasMap, setAliasMap] = useState<Record<string, string[]>>(() => buildMergedAliasMap([]));
  const [manualSku, setManualSku] = useState('');
  const [scanError, setScanError] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Listen to keyboard shortcuts & header trigger events
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if (e.key === 'Escape') {
        setPaletteOpen(false);
        setShortcutsOpen(false);
        setScannerOpen(false);
        setNotifOpen(false);
        return;
      }
      if (!inInput && e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
      }
    };

    const onOpenPalette = () => setPaletteOpen(true);
    const onOpenScanner = () => setScannerOpen(true);
    const onOpenNotif = () => setNotifOpen(true);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pietra:open-palette', onOpenPalette);
    window.addEventListener('pietra:open-scanner', onOpenScanner);
    window.addEventListener('pietra:open-notifications', onOpenNotif);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pietra:open-palette', onOpenPalette);
      window.removeEventListener('pietra:open-scanner', onOpenScanner);
      window.removeEventListener('pietra:open-notifications', onOpenNotif);
    };
  }, []);

  // Load products & aliases lazily when palette opens
  useEffect(() => {
    if (!paletteOpen || products.length > 0) return;
    Promise.all([fetchProducts(isStaff), fetchSearchAliases().catch(() => [])])
      .then(([res, aliases]) => {
        setProducts(res.products);
        setAliasMap(buildMergedAliasMap(aliases));
      })
      .catch(() => undefined);
  }, [paletteOpen, isStaff, products.length]);

  // Load actionable staff notifications when drawer opens
  useEffect(() => {
    if (!notifOpen || !user || !isStaff) return;
    const isMgr = isAdmin || profile?.role === 'SALES_MANAGER';
    const today = new Date().toISOString().slice(0, 10);

    Promise.all([
      fetchProducts(true).then((r) => r.products).catch(() => []),
      fetchInventoryLots().catch(() => []),
      fetchFollowUps(user.uid, isMgr).catch(() => []),
      fetchQuotes(user.uid, isMgr).catch(() => []),
      fetchSampleDispatches().catch(() => []),
      fetchReportSchedules().catch(() => []),
    ]).then(([prods, lots, followUps, quotes, samples, scheds]) => {
      const items: NotificationItem[] = [];

      const pending = prods.filter((p) => p.status === 'PENDING_APPROVAL');
      if (pending.length > 0) {
        items.push({
          id: 'pending-approvals',
          severity: 'MEDIUM',
          category: 'APPROVAL',
          title: `${pending.length} stone(s) pending approval`,
          detail: 'Review and publish drafts inside Admin Console.',
          href: '/admin',
        });
      }

      const lowLots = lots.filter((l) => l.availableSqft <= (l.reorderThresholdSqft || 350));
      lowLots.slice(0, 3).forEach((l) => {
        items.push({
          id: `low-${l.id}`,
          severity: 'HIGH',
          category: 'STOCK',
          title: `Low stock: ${l.lotCode}`,
          detail: `${l.productName} has ${l.availableSqft} sq.ft remaining at ${l.warehouse}.`,
          href: '/admin',
        });
      });

      followUps
        .filter((f) => f.status === 'PENDING' && f.dueDate <= today)
        .slice(0, 4)
        .forEach((f) => {
          items.push({
            id: `fu-${f.id}`,
            severity: f.dueDate < today ? 'HIGH' : 'MEDIUM',
            category: 'FOLLOW_UP',
            title: f.title,
            detail: `Due ${f.dueDate} (${f.entityType})`,
            href: '/crm',
          });
        });

      quotes
        .filter((q) => (q.status === 'DRAFT' || q.status === 'SENT') && q.validUntil && q.validUntil <= today)
        .slice(0, 3)
        .forEach((q) => {
          items.push({
            id: `qexp-${q.id}`,
            severity: 'MEDIUM',
            category: 'QUOTE',
            title: `Expiring quote ${q.quoteNumber}`,
            detail: `${q.customerName} · valid until ${q.validUntil}`,
            href: '/crm',
          });
        });

      samples
        .filter((s) => s.status === 'OUT' && s.expectedReturnDate < today)
        .slice(0, 3)
        .forEach((s) => {
          items.push({
            id: `samp-${s.id}`,
            severity: 'HIGH',
            category: 'SAMPLE',
            title: `Overdue sample: ${s.sampleCode}`,
            detail: `${s.recipientName} — expected ${s.expectedReturnDate}`,
            href: '/crm',
          });
        });

      scheds
        .filter((s) => s.isActive && s.nextDueAt <= today)
        .slice(0, 2)
        .forEach((s) => {
          items.push({
            id: `sched-${s.id}`,
            severity: 'INFO',
            category: 'REPORT',
            title: `Scheduled report due: ${s.name}`,
            detail: `Open Reports Hub to run (${s.format}).`,
            href: '/reports',
          });
        });

      setNotifications(items);
    });
  }, [notifOpen, user, isStaff, isAdmin, profile?.role]);

  // Camera QR Scanner lifecycle
  useEffect(() => {
    if (!scannerOpen) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      return;
    }

    let cancelled = false;
    let rafId = 0;

    (async () => {
      setScanError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setScanError('Camera access unavailable on this device. Enter the stone code below.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        if (window.BarcodeDetector) {
          const detector = new window.BarcodeDetector({ formats: ['qr_code', 'code_128', 'ean_13'] });
          const scanLoop = async () => {
            if (cancelled || !videoRef.current) return;
            try {
              const found = await detector.detect(videoRef.current);
              if (found.length > 0 && found[0].rawValue) {
                handleDecodedValue(found[0].rawValue);
                return;
              }
            } catch {
              // ignore transient frame errors
            }
            rafId = requestAnimationFrame(scanLoop);
          };
          rafId = requestAnimationFrame(scanLoop);
        } else {
          setScanError('Auto-scan is unsupported in this browser. Enter the SKU/lot code below.');
        }
      } catch {
        setScanError('Camera permission denied. Enter the SKU/lot code below.');
      }
    })();

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [scannerOpen]);

  const handleDecodedValue = (raw: string) => {
    setScannerOpen(false);
    const trimmed = raw.trim();
    if (!trimmed) return;
    if (trimmed.includes('/product/')) {
      const slug = trimmed.split('/product/')[1].split(/[?#]/)[0];
      navigate(`/product/${slug}`);
      return;
    }
    if (trimmed.includes('/crm?quote=')) {
      navigate('/crm');
      return;
    }
    navigate(`/catalogue?q=${encodeURIComponent(trimmed)}`);
  };

  const quickRoutes = [
    { label: 'Public Stone Catalogue', path: '/catalogue', hint: 'Browse & Hinglish search' },
    { label: 'Studio: Room Mockup & Slab Calculator', path: '/studio', hint: 'Bookmatch, Floor, Stairs, Customs' },
    { label: 'CRM Pipeline & Nepal 13% VAT Quotes', path: '/crm', hint: 'Leads, Customers, Samples' },
    { label: 'BI Reports Hub & Schedules', path: '/reports', hint: 'Margins, Aging, Board Pack PDF' },
    { label: 'Seller Showroom', path: '/seller', hint: 'Presentations & favorites' },
    { label: 'Compare Slabs Side-by-Side', path: '/compare', hint: 'Up to 4 slabs' },
    { label: 'Admin Console (Lots & Bulk Import)', path: '/admin', hint: 'Inventory, Aliases, Settings' },
  ];

  const matchedProducts = useMemo(() => {
    const q = queryText.trim();
    if (!q) return products.slice(0, 5);
    return products
      .map((p) => ({ p, match: scoreProductMatch(p, q, aliasMap) }))
      .filter((x) => x.match.matched)
      .sort((a, b) => b.match.score - a.match.score)
      .slice(0, 6)
      .map((x) => x.p);
  }, [products, queryText, aliasMap]);

  const matchedRoutes = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) return quickRoutes;
    return quickRoutes.filter((r) => `${r.label} ${r.hint}`.toLowerCase().includes(q));
  }, [queryText]);

  return (
    <>
      {/* Command Palette (Ctrl+K / Cmd+K) */}
      {paletteOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-start justify-center pt-20 p-4"
          onClick={() => setPaletteOpen(false)}
        >
          <div
            className="w-full max-w-xl bg-white border border-[#E5E2DC] rounded-lg overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 px-4 py-3 border-b border-[#E5E2DC]">
              <Search className="w-4 h-4 text-[#B08D57]" />
              <input
                autoFocus
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder="Search stones (English or Hinglish like safed, kala, mandir) or jump to page..."
                className="flex-1 text-sm focus:outline-none"
              />
              <button type="button" onClick={() => setPaletteOpen(false)} className="text-[#6F6C66]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-96 overflow-y-auto p-2 space-y-3">
              {matchedRoutes.length > 0 && (
                <div>
                  <p className="px-3 py-1 text-[10px] uppercase tracking-wider text-[#6F6C66]">Navigation</p>
                  {matchedRoutes.map((r) => (
                    <button
                      key={r.path}
                      type="button"
                      onClick={() => {
                        setPaletteOpen(false);
                        setQueryText('');
                        navigate(r.path);
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 text-left text-xs rounded hover:bg-[#F2F0EB]"
                    >
                      <div>
                        <p className="font-medium text-[#18181B]">{r.label}</p>
                        <p className="text-[11px] text-[#6F6C66]">{r.hint}</p>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-[#A19D94]" />
                    </button>
                  ))}
                </div>
              )}

              {matchedProducts.length > 0 && (
                <div className="border-t border-[#EFECE6] pt-2">
                  <p className="px-3 py-1 text-[10px] uppercase tracking-wider text-[#6F6C66]">Stones</p>
                  {matchedProducts.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setPaletteOpen(false);
                        setQueryText('');
                        navigate(`/product/${p.slug}`);
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 text-left text-xs rounded hover:bg-[#F2F0EB]"
                    >
                      <div>
                        <p className="font-medium text-[#18181B]">
                          {p.productName} <span className="font-mono text-[#B08D57] ml-1">{p.productCode}</span>
                        </p>
                        <p className="text-[11px] text-[#6F6C66]">
                          {p.materialType} · {p.colour} · {p.surfaceFinish}
                        </p>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-[#A19D94]" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="px-4 py-2 border-t border-[#E5E2DC] bg-[#FAF9F6] flex justify-between text-[10px] text-[#6F6C66]">
              <span>Press Esc to close · ? for shortcuts</span>
              <span>Ctrl/Cmd + K</span>
            </div>
          </div>
        </div>
      )}

      {/* Keyboard Shortcuts Cheat Sheet */}
      {shortcutsOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setShortcutsOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white border border-[#E5E2DC] rounded-lg p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E5E2DC] pb-3">
              <h2 className="font-display text-2xl font-semibold flex items-center gap-2">
                <Keyboard className="w-5 h-5 text-[#B08D57]" /> Keyboard Shortcuts
              </h2>
              <button type="button" onClick={() => setShortcutsOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2.5 text-xs">
              {[
                { key: 'Ctrl / Cmd + K', desc: 'Open Quick Search & Command Palette' },
                { key: '?', desc: 'Toggle Keyboard Shortcuts Guide' },
                { key: 'Esc', desc: 'Close active modal or drawer' },
              ].map((s) => (
                <div key={s.key} className="flex items-center justify-between border-b border-[#F2F0EB] pb-2">
                  <span className="text-[#52525B]">{s.desc}</span>
                  <kbd className="px-2 py-0.5 font-mono text-[11px] bg-[#F2F0EB] border border-[#D6D2C9] rounded">
                    {s.key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Camera QR / Barcode Scanner Modal */}
      {scannerOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-[#E5E2DC] rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E5E2DC] pb-3">
              <h2 className="font-display text-xl font-semibold flex items-center gap-2">
                <QrCode className="w-5 h-5 text-[#B08D57]" /> Scan Slab QR / Barcode
              </h2>
              <button type="button" onClick={() => setScannerOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="aspect-[4/3] bg-[#18181B] rounded-md overflow-hidden relative flex items-center justify-center">
              <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
              {scanError && (
                <div className="absolute inset-0 bg-[#18181B]/90 flex flex-col items-center justify-center text-center p-4 text-white text-xs gap-2">
                  <Camera className="w-6 h-6 text-[#B08D57]" />
                  <p>{scanError}</p>
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleDecodedValue(manualSku);
                setManualSku('');
              }}
              className="flex gap-2"
            >
              <input
                value={manualSku}
                onChange={(e) => setManualSku(e.target.value)}
                placeholder="Or enter SKU / Lot (e.g. PA-CAL-001)"
                className="flex-1 px-3 py-2 text-xs border border-[#D6D2C9] rounded-md"
              />
              <button type="submit" className="px-4 py-2 text-xs bg-[#18181B] text-white rounded-md">
                Open
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Actionable Notification Drawer */}
      {notifOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/35 flex justify-end"
          onClick={() => setNotifOpen(false)}
        >
          <aside
            className="w-full max-w-sm bg-white h-full border-l border-[#E5E2DC] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#E5E2DC] flex items-center justify-between">
              <h2 className="font-display text-xl font-semibold flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#B08D57]" /> Action Alerts
              </h2>
              <button type="button" onClick={() => setNotifOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {!user || !isStaff ? (
                <p className="text-xs text-[#6F6C66] py-8 text-center">
                  Sign in as staff to view pending approvals, overdue follow-ups, low-stock alerts, and due report schedules.
                </p>
              ) : notifications.length === 0 ? (
                <p className="text-xs text-[#6F6C66] py-8 text-center">
                  All clear — no overdue follow-ups, low-stock lots, or pending approvals right now.
                </p>
              ) : (
                notifications.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      setNotifOpen(false);
                      navigate(n.href);
                    }}
                    className="w-full text-left p-3 border border-[#E5E2DC] rounded-md hover:bg-[#FAF9F6] space-y-1"
                  >
                    <div className="flex items-center justify-between text-xs font-medium">
                      <span className="flex items-center gap-1.5">
                        {n.severity === 'HIGH' && <AlertTriangle className="w-3.5 h-3.5 text-red-700" />}
                        {n.title}
                      </span>
                      <span className="text-[10px] text-[#B08D57]">{n.category}</span>
                    </div>
                    <p className="text-[11px] text-[#6F6C66]">{n.detail}</p>
                  </button>
                ))
              )}
            </div>
          </aside>
        </div>
      )}
    </>
  );
};
