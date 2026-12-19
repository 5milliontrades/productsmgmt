import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Calculator,
  Sparkles,
  Sun,
  Maximize2,
  Bookmark,
  Trash2,
  Share2,
  Plus,
  ArrowRight,
  Minimize2,
  Ship,
  QrCode,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { fetchProducts } from '../lib/firestoreRepo.ts';
import { STARTER_PRODUCTS } from '../lib/seedData.ts';
import {
  NEPAL_HS_CODES,
  NEPAL_VAT_RATE,
  SQM_TO_SQFT,
  buildWhatsAppUrl,
  computeNepalLandedCost,
  computeNepalVatTotals,
  estimateDefaultPriceNprPerSqft,
  formatCurrency,
  slabAreaSqft,
} from '../shared/nepalUtils.ts';
import type { Product, SavedRoomConcept } from '../shared/types.ts';
import { PublicHeader } from '../components/PublicHeader.tsx';

type StudioTab = 'visualizer' | 'calculator' | 'customs';
type RoomScene = 'living' | 'kitchen' | 'bathroom' | 'lobby' | 'mandir';
type ViewPattern = 'slab' | 'tile' | 'bookmatch2' | 'bookmatch4';
type LightingTemp = 'daylight' | 'warm' | 'cool';
type CalcMode = 'floor' | 'stairs' | 'kitchen' | 'skirting';

const GROUT_COLORS = [
  { label: 'Ivory', value: '#EFECE6' },
  { label: 'Warm Grey', value: '#B8B3AA' },
  { label: 'Charcoal', value: '#3F3F46' },
  { label: 'Brass Gold', value: '#B08D57' },
];

const LIGHTING_FILTER: Record<LightingTemp, string> = {
  daylight: 'brightness(1) saturate(1)',
  warm: 'sepia(0.18) brightness(0.98) saturate(1.08)',
  cool: 'hue-rotate(6deg) brightness(1.02) saturate(0.92)',
};

const STORAGE_KEY_CONCEPTS = 'pietra_saved_room_concepts';

export const StudioPage: React.FC = () => {
  const { isStaff } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [products, setProducts] = useState<Product[]>(STARTER_PRODUCTS as Product[]);
  const [selectedId, setSelectedId] = useState<string>(searchParams.get('product') || 'prod-calacatta-gold-01');
  const [activeTab, setActiveTab] = useState<StudioTab>(
    searchParams.get('tab') === 'calculator' ? 'calculator' : searchParams.get('tab') === 'customs' ? 'customs' : 'visualizer',
  );

  // Visualizer state
  const [scene, setScene] = useState<RoomScene>('living');
  const [patternMode, setPatternMode] = useState<ViewPattern>('bookmatch2');
  const [lighting, setLighting] = useState<LightingTemp>('daylight');
  const [groutColor, setGroutColor] = useState<string>('#EFECE6');
  const [groutWidth, setGroutWidth] = useState<number>(3);
  const [tileSize, setTileSize] = useState<'2x2' | '2x4' | '3x3'>('2x4');
  const [loupeActive, setLoupeActive] = useState(false);
  const [loupePos, setLoupePos] = useState({ x: 50, y: 50 });
  const [kioskMode, setKioskMode] = useState(false);
  const [savedConcepts, setSavedConcepts] = useState<SavedRoomConcept[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_CONCEPTS);
      return raw ? (JSON.parse(raw) as SavedRoomConcept[]) : [];
    } catch {
      return [];
    }
  });

  // Calculator state
  const [calcMode, setCalcMode] = useState<CalcMode>('floor');
  const [calcUnit, setCalcUnit] = useState<'ft' | 'm'>('ft');
  const [segments, setSegments] = useState<{ label: string; l: number; w: number }[]>([
    { label: 'Main Hall / Area A', l: 18, w: 14 },
    { label: 'Dining / Area B', l: 12, w: 10 },
  ]);
  const [wastagePct, setWastagePct] = useState<number>(10);
  const [ratePerSqftNpr, setRatePerSqftNpr] = useState<number>(1450);

  // Staircase calculator
  const [stairSteps, setStairSteps] = useState(18);
  const [stairWidthFt, setStairWidthFt] = useState(4);
  const [treadIn, setTreadIn] = useState(11);
  const [riserIn, setRiserIn] = useState(7);

  // Kitchen calculator
  const [counterLengthFt, setCounterLengthFt] = useState(14);
  const [counterDepthFt, setCounterDepthFt] = useState(2.2);
  const [backsplashHeightFt, setBacksplashHeightFt] = useState(2);
  const [islandSqft, setIslandSqft] = useState(24);
  const [sinkCutoutSqft, setSinkCutoutSqft] = useState(4.5);

  // Skirting calculator
  const [perimeterFt, setPerimeterFt] = useState(84);
  const [skirtingHeightIn, setSkirtingHeightIn] = useState(4);

  // Nepal customs duty & landed cost calculator
  const [hsCode, setHsCode] = useState<string>('2515.12.20');
  const [cifValueNpr, setCifValueNpr] = useState(1850000);
  const [freightNpr, setFreightNpr] = useState(145000);
  const [insuranceNpr, setInsuranceNpr] = useState(18500);
  const [clearingNpr, setClearingNpr] = useState(38000);
  const [importSqft, setImportSqft] = useState(1800);

  useEffect(() => {
    fetchProducts(isStaff)
      .then((res) => {
        const list = res.products.length > 0 ? res.products : (STARTER_PRODUCTS as Product[]);
        setProducts(list);
        const qp = searchParams.get('product');
        if (qp && list.some((p) => p.id === qp || p.slug === qp)) {
          const found = list.find((p) => p.id === qp || p.slug === qp);
          if (found) setSelectedId(found.id);
        }
      })
      .catch(() => undefined);
  }, [isStaff, searchParams]);

  const activeProduct = useMemo(
    () => products.find((p) => p.id === selectedId) || products[0] || (STARTER_PRODUCTS[0] as Product),
    [products, selectedId],
  );

  useEffect(() => {
    if (activeProduct) {
      setRatePerSqftNpr(estimateDefaultPriceNprPerSqft(activeProduct));
    }
  }, [activeProduct?.id]);

  // Calculations
  const calcResults = useMemo(() => {
    const factor = calcUnit === 'm' ? SQM_TO_SQFT : 1;
    let netSqft = 0;
    let runningFeet = 0;

    if (calcMode === 'floor') {
      netSqft = segments.reduce((sum, s) => sum + Math.max(0, s.l) * Math.max(0, s.w) * factor, 0);
      runningFeet = segments.reduce((sum, s) => sum + 2 * (Math.max(0, s.l) + Math.max(0, s.w)) * (calcUnit === 'm' ? 3.2808 : 1), 0);
    } else if (calcMode === 'stairs') {
      const treadFt = treadIn / 12;
      const riserFt = riserIn / 12;
      netSqft = stairSteps * stairWidthFt * (treadFt + riserFt);
      runningFeet = stairSteps * stairWidthFt; // bullnose edge polishing running ft
    } else if (calcMode === 'kitchen') {
      netSqft = Math.max(0, counterLengthFt * counterDepthFt + counterLengthFt * backsplashHeightFt + islandSqft - sinkCutoutSqft);
      runningFeet = counterLengthFt + (islandSqft > 0 ? 16 : 0);
    } else {
      netSqft = perimeterFt * (skirtingHeightIn / 12);
      runningFeet = perimeterFt;
    }

    const wastageSqft = (netSqft * wastagePct) / 100;
    const grossSqft = netSqft + wastageSqft;
    const singleSlab = slabAreaSqft(activeProduct?.lengthMm, activeProduct?.widthMm);
    const slabsNeeded = Math.max(1, Math.ceil(grossSqft / singleSlab));
    const materialSubtotal = grossSqft * ratePerSqftNpr;
    const vatTotals = computeNepalVatTotals(materialSubtotal, 0, 0, NEPAL_VAT_RATE);

    return {
      netSqft: Number(netSqft.toFixed(1)),
      wastageSqft: Number(wastageSqft.toFixed(1)),
      grossSqft: Number(grossSqft.toFixed(1)),
      grossSqm: Number((grossSqft / SQM_TO_SQFT).toFixed(2)),
      singleSlab,
      slabsNeeded,
      runningFeet: Number(runningFeet.toFixed(1)),
      vatTotals,
    };
  }, [
    calcMode,
    calcUnit,
    segments,
    wastagePct,
    stairSteps,
    stairWidthFt,
    treadIn,
    riserIn,
    counterLengthFt,
    counterDepthFt,
    backsplashHeightFt,
    islandSqft,
    sinkCutoutSqft,
    perimeterFt,
    skirtingHeightIn,
    activeProduct,
    ratePerSqftNpr,
  ]);

  const landedResult = useMemo(
    () =>
      computeNepalLandedCost({
        cifValueNpr,
        hsCode,
        freightNpr,
        insuranceNpr,
        clearingChargesNpr: clearingNpr,
        totalSqft: importSqft,
      }),
    [cifValueNpr, hsCode, freightNpr, insuranceNpr, clearingNpr, importSqft],
  );

  const handleSaveConcept = () => {
    if (!activeProduct) return;
    const concept: SavedRoomConcept = {
      id: `rc-${Date.now()}`,
      productId: activeProduct.id,
      productName: activeProduct.productName,
      productCode: activeProduct.productCode,
      imageUrl: activeProduct.mainImageUrl,
      scene,
      lighting,
      groutColor,
      mode: patternMode,
      savedAt: new Date().toISOString(),
    };
    const next = [concept, ...savedConcepts].slice(0, 8);
    setSavedConcepts(next);
    localStorage.setItem(STORAGE_KEY_CONCEPTS, JSON.stringify(next));
  };

  const handleRemoveConcept = (id: string) => {
    const next = savedConcepts.filter((c) => c.id !== id);
    setSavedConcepts(next);
    localStorage.setItem(STORAGE_KEY_CONCEPTS, JSON.stringify(next));
  };

  const handleSendToQuote = () => {
    if (!activeProduct) return;
    const payload = {
      productId: activeProduct.id,
      productCode: activeProduct.productCode,
      productName: activeProduct.productName,
      quantitySqft: calcResults.grossSqft,
      slabCount: calcResults.slabsNeeded,
      unitPriceNpr: ratePerSqftNpr,
      notes: `${calcMode.toUpperCase()} estimate (+${wastagePct}% wastage, ${calcResults.runningFeet} r.ft edge)`,
    };
    sessionStorage.setItem('pietra_quote_prefill', JSON.stringify(payload));
    navigate('/crm?tab=quotes&new=1');
  };

  const renderStoneSurface = () => {
    const imgUrl = activeProduct?.mainImageUrl || '';
    const filterStyle = LIGHTING_FILTER[lighting];

    if (patternMode === 'bookmatch2') {
      return (
        <div className="w-full h-full grid grid-cols-2" style={{ filter: filterStyle }}>
          <img src={imgUrl} alt={activeProduct.productName} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
          <img
            src={imgUrl}
            alt={`${activeProduct.productName} mirrored`}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover -scale-x-100"
          />
        </div>
      );
    }

    if (patternMode === 'bookmatch4') {
      return (
        <div className="w-full h-full grid grid-cols-2 grid-rows-2" style={{ filter: filterStyle }}>
          <img src={imgUrl} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
          <img src={imgUrl} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover -scale-x-100" />
          <img src={imgUrl} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover -scale-y-100" />
          <img src={imgUrl} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover -scale-x-100 -scale-y-100" />
        </div>
      );
    }

    if (patternMode === 'tile') {
      const cols = tileSize === '2x2' ? 6 : tileSize === '3x3' ? 4 : 5;
      const rows = tileSize === '2x2' ? 4 : tileSize === '3x3' ? 3 : 3;
      const tiles = Array.from({ length: cols * rows });
      return (
        <div
          className="w-full h-full grid"
          style={{
            gridTemplateColumns: `repeat(${cols}, 1fr)`,
            gridTemplateRows: `repeat(${rows}, 1fr)`,
            gap: `${groutWidth}px`,
            backgroundColor: groutColor,
            padding: `${groutWidth}px`,
            filter: filterStyle,
          }}
        >
          {tiles.map((_, i) => (
            <img
              key={i}
              src={imgUrl}
              alt=""
              referrerPolicy="no-referrer"
              className={`w-full h-full object-cover ${i % 2 === 1 ? 'scale-x-[-1]' : ''}`}
            />
          ))}
        </div>
      );
    }

    return (
      <img
        src={imgUrl}
        alt={activeProduct.productName}
        referrerPolicy="no-referrer"
        className="w-full h-full object-cover"
        style={{ filter: filterStyle }}
      />
    );
  };

  return (
    <div className="min-h-screen bg-[#F8F7F4] flex flex-col">
      {!kioskMode && <PublicHeader />}

      <main className={`flex-1 ${kioskMode ? 'p-4' : 'max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8'} space-y-6`}>
        {!kioskMode && (
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E5E2DC] pb-5">
            <div>
              <p className="text-xs text-[#6F6C66]">Showroom & Engineering Studio</p>
              <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#18181B] mt-1">
                Room Visualizer, Bookmatch & Slab Calculators
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EFECE6] rounded-lg">
              {(
                [
                  { id: 'visualizer', label: 'Room & Bookmatch', icon: Sparkles },
                  { id: 'calculator', label: 'Area & Stair Calc', icon: Calculator },
                  { id: 'customs', label: 'Nepal Duty Stack', icon: Ship },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                      activeTab === tab.id ? 'bg-white text-[#18181B] shadow-sm' : 'text-[#52525B] hover:text-[#18181B]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Active stone picker strip */}
        {!kioskMode && (
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#E5E2DC] rounded-lg p-3">
            <div className="flex items-center gap-3 flex-wrap">
              <label htmlFor="studio-stone-select" className="text-xs font-medium text-[#52525B]">
                Active Stone Slab:
              </label>
              <select
                id="studio-stone-select"
                value={activeProduct?.id || ''}
                onChange={(e) => setSelectedId(e.target.value)}
                className="px-3 py-2 text-xs font-medium bg-[#F8F7F4] border border-[#D6D2C9] rounded-md text-[#18181B]"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.productCode} — {p.productName} ({p.materialType})
                  </option>
                ))}
              </select>
              <span className="text-xs font-mono text-[#6F6C66] tabular-nums">
                {slabAreaSqft(activeProduct?.lengthMm, activeProduct?.widthMm)} sq.ft/slab · {activeProduct?.thicknessMm || 20}mm
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Link
                to={`/product/${activeProduct?.slug}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#D6D2C9] rounded-md hover:bg-[#F2F0EB]"
              >
                <QrCode className="w-3.5 h-3.5" />
                Spec Sheet
              </Link>
              <button
                type="button"
                onClick={() => setKioskMode(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#18181B] text-white rounded-md hover:bg-zinc-800"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                Kiosk Mode
              </button>
            </div>
          </div>
        )}

        {/* TAB 1: ROOM VISUALIZER & BOOKMATCH */}
        {activeTab === 'visualizer' && (
          <div className={`grid grid-cols-1 ${kioskMode ? '' : 'lg:grid-cols-12'} gap-6 items-start`}>
            <div className={`${kioskMode ? 'w-full' : 'lg:col-span-8'} space-y-4`}>
              <div
                className={`relative w-full ${kioskMode ? 'h-[82vh]' : 'aspect-[16/10]'} rounded-lg overflow-hidden border border-[#E5E2DC] bg-[#18181B] select-none`}
                onMouseMove={(e) => {
                  if (!loupeActive) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  setLoupePos({
                    x: ((e.clientX - rect.left) / rect.width) * 100,
                    y: ((e.clientY - rect.top) / rect.height) * 100,
                  });
                }}
              >
                {/* Live scene composition */}
                {scene === 'living' ? (
                  <div className="relative w-full h-full flex flex-col">
                    <div className="h-[46%] bg-gradient-to-b from-[#EDEAE4] to-[#DCD7CE] relative flex items-end justify-center pb-3">
                      <div className="w-3/4 h-24 rounded-t-sm border border-[#C9C3B8] bg-white/80 flex items-center justify-center">
                        <span className="text-[11px] text-[#6F6C66] tracking-wide">Architectural Living Room Elevation</span>
                      </div>
                    </div>
                    <div className="h-[54%] relative overflow-hidden" style={{ perspective: '650px' }}>
                      <div
                        className="w-[130%] h-[145%] -ml-[15%] origin-top"
                        style={{ transform: 'rotateX(36deg)' }}
                      >
                        {renderStoneSurface()}
                      </div>
                    </div>
                  </div>
                ) : scene === 'kitchen' ? (
                  <div className="relative w-full h-full flex flex-col bg-[#27272A]">
                    <div className="h-[52%] p-4 pb-0">
                      <div className="w-full h-full rounded-t-sm overflow-hidden border border-white/10">
                        {renderStoneSurface()}
                      </div>
                    </div>
                    <div className="h-[48%] relative flex items-center justify-center bg-[#18181B] px-10">
                      <div className="w-full h-[68%] rounded-sm overflow-hidden shadow-2xl border border-[#B08D57]/40">
                        {renderStoneSurface()}
                      </div>
                      <span className="absolute bottom-3 left-4 text-[11px] text-white/70">
                        Monolithic Kitchen Island & Full-Height Backsplash
                      </span>
                    </div>
                  </div>
                ) : scene === 'bathroom' ? (
                  <div className="relative w-full h-full grid grid-cols-12 bg-[#ECEAE4]">
                    <div className="col-span-8 h-full overflow-hidden">{renderStoneSurface()}</div>
                    <div className="col-span-4 h-full flex flex-col justify-end p-5 bg-[#E2DDD4]">
                      <div className="w-full h-28 rounded-sm border border-[#B08D57]/40 overflow-hidden shadow-md">
                        {renderStoneSurface()}
                      </div>
                      <p className="mt-2 text-[11px] text-[#52525B]">Spa Vanity & Shower Wall</p>
                    </div>
                  </div>
                ) : scene === 'mandir' ? (
                  <div className="relative w-full h-full bg-[#241E19] flex items-center justify-center p-8">
                    <div className="relative w-3/5 h-full rounded-t-full overflow-hidden border-4 border-[#B08D57] shadow-2xl">
                      {renderStoneSurface()}
                    </div>
                    <span className="absolute bottom-4 left-6 text-xs text-[#E5E2DC]/80">
                      Mandir / Puja Arch Backdrop Preview
                    </span>
                  </div>
                ) : (
                  <div className="relative w-full h-full p-5 bg-[#18181B]">
                    <div className="w-full h-full overflow-hidden rounded-sm border border-white/10">
                      {renderStoneSurface()}
                    </div>
                  </div>
                )}

                {/* Zoom loupe overlay */}
                {loupeActive && (
                  <div
                    className="pointer-events-none absolute w-40 h-40 rounded-full border-2 border-[#B08D57] shadow-2xl overflow-hidden -translate-x-1/2 -translate-y-1/2"
                    style={{
                      left: `${loupePos.x}%`,
                      top: `${loupePos.y}%`,
                      backgroundImage: `url(${activeProduct?.mainImageUrl})`,
                      backgroundSize: '380%',
                      backgroundPosition: `${loupePos.x}% ${loupePos.y}%`,
                    }}
                  />
                )}

                {/* Kiosk exit & label overlay */}
                <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
                  <div className="bg-black/65 backdrop-blur-sm text-white px-3 py-1.5 rounded-md text-xs">
                    <span className="font-semibold">{activeProduct?.productName}</span>
                    <span className="mx-2 text-white/50">·</span>
                    <span className="text-white/80 capitalize">{scene} · {patternMode}</span>
                  </div>
                  {kioskMode && (
                    <button
                      type="button"
                      onClick={() => setKioskMode(false)}
                      className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1.5 bg-white text-[#18181B] text-xs font-medium rounded-md"
                    >
                      <Minimize2 className="w-3.5 h-3.5" />
                      Exit Kiosk
                    </button>
                  )}
                </div>
              </div>

              {!kioskMode && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setLoupeActive((v) => !v)}
                    className={`px-3.5 py-2 text-xs font-medium rounded-md border ${
                      loupeActive ? 'bg-[#18181B] text-white border-[#18181B]' : 'bg-white text-[#18181B] border-[#D6D2C9]'
                    }`}
                  >
                    {loupeActive ? 'Disable Vein Zoom Loupe' : 'Enable Vein Zoom Loupe'}
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSaveConcept}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#D6D2C9] rounded-md hover:bg-[#F2F0EB]"
                    >
                      <Bookmark className="w-3.5 h-3.5 text-[#B08D57]" />
                      Save Concept ({savedConcepts.length})
                    </button>
                    <a
                      href={buildWhatsAppUrl(
                        undefined,
                        `Check this ${scene} preview with ${activeProduct?.productName} (${patternMode}, ${lighting} lighting): ${window.location.origin}/product/${activeProduct?.slug}`,
                      )}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#18181B] text-white rounded-md hover:bg-zinc-800"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      Share on WhatsApp
                    </a>
                  </div>
                </div>
              )}
            </div>

            {!kioskMode && (
              <div className="lg:col-span-4 space-y-4">
                <div className="bg-white border border-[#E5E2DC] rounded-lg p-5 space-y-5">
                  <div>
                    <p className="text-xs font-semibold text-[#18181B] mb-2">Room Scene</p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { id: 'living', label: 'Living Floor' },
                          { id: 'kitchen', label: 'Kitchen Island' },
                          { id: 'bathroom', label: 'Bath Vanity' },
                          { id: 'lobby', label: 'Lobby Wall' },
                          { id: 'mandir', label: 'Mandir Arch' },
                        ] as const
                      ).map((sc) => (
                        <button
                          key={sc.id}
                          type="button"
                          onClick={() => setScene(sc.id)}
                          className={`px-3 py-2 text-xs font-medium rounded-md border text-left ${
                            scene === sc.id ? 'bg-[#18181B] text-white border-[#18181B]' : 'bg-[#F8F7F4] text-[#52525B] border-[#E5E2DC]'
                          }`}
                        >
                          {sc.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-[#18181B] mb-2">Slab Layout & Bookmatch</p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { id: 'slab', label: 'Full Single Slab' },
                          { id: 'tile', label: 'Cut Tile Grid' },
                          { id: 'bookmatch2', label: '2-Slab Bookmatch' },
                          { id: 'bookmatch4', label: '4-Slab Quad Mirror' },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setPatternMode(m.id)}
                          className={`px-3 py-2 text-xs font-medium rounded-md border text-left ${
                            patternMode === m.id ? 'bg-[#18181B] text-white border-[#18181B]' : 'bg-[#F8F7F4] text-[#52525B] border-[#E5E2DC]'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-[#18181B] mb-2 flex items-center gap-1.5">
                      <Sun className="w-3.5 h-3.5 text-[#B08D57]" /> Showroom Lighting
                    </p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'daylight', label: 'Daylight' },
                          { id: 'warm', label: 'Warm 3000K' },
                          { id: 'cool', label: 'Cool 5000K' },
                        ] as const
                      ).map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => setLighting(l.id)}
                          className={`px-2 py-2 text-xs font-medium rounded-md border ${
                            lighting === l.id ? 'bg-[#B08D57] text-white border-[#B08D57]' : 'bg-[#F8F7F4] text-[#52525B] border-[#E5E2DC]'
                          }`}
                        >
                          {l.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {patternMode === 'tile' && (
                    <div className="space-y-3 pt-3 border-t border-[#E5E2DC]">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#18181B]">Tile Format</span>
                        <div className="flex gap-1">
                          {(['2x2', '2x4', '3x3'] as const).map((sz) => (
                            <button
                              key={sz}
                              type="button"
                              onClick={() => setTileSize(sz)}
                              className={`px-2 py-1 rounded border text-[11px] font-mono ${
                                tileSize === sz ? 'bg-[#18181B] text-white border-[#18181B]' : 'border-[#D6D2C9]'
                              }`}
                            >
                              {sz} ft
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-[#18181B] mb-2">Grout Color</p>
                        <div className="flex items-center gap-2">
                          {GROUT_COLORS.map((g) => (
                            <button
                              key={g.value}
                              type="button"
                              onClick={() => setGroutColor(g.value)}
                              className={`flex items-center gap-1.5 px-2 py-1 rounded border text-[11px] ${
                                groutColor === g.value ? 'border-[#18181B] font-semibold' : 'border-[#E5E2DC]'
                              }`}
                            >
                              <span className="w-3 h-3 rounded-full border border-black/15" style={{ backgroundColor: g.value }} />
                              {g.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <label className="block text-xs">
                        <span className="text-[#52525B]">Joint Width: {groutWidth}px</span>
                        <input
                          type="range"
                          min={1}
                          max={10}
                          value={groutWidth}
                          onChange={(e) => setGroutWidth(Number(e.target.value))}
                          className="w-full mt-1"
                        />
                      </label>
                    </div>
                  )}
                </div>

                {/* Saved Concepts Shortlist */}
                <div className="bg-white border border-[#E5E2DC] rounded-lg p-5">
                  <p className="text-xs font-semibold text-[#18181B] mb-3">Saved Room Concepts ({savedConcepts.length})</p>
                  {savedConcepts.length === 0 ? (
                    <p className="text-xs text-[#6F6C66]">
                      Click Save Concept to bookmark combinations for client comparison.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-56 overflow-y-auto">
                      {savedConcepts.map((c) => (
                        <div key={c.id} className="flex items-center gap-2.5 p-2 rounded border border-[#E5E2DC] bg-[#F8F7F4]">
                          <img src={c.imageUrl} alt={c.productName} referrerPolicy="no-referrer" className="w-10 h-10 object-cover rounded" />
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-medium text-[#18181B] truncate">{c.productName}</p>
                            <p className="text-[11px] text-[#6F6C66] capitalize">{c.scene} · {c.mode}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveConcept(c.id)}
                            className="p-1 text-[#6F6C66] hover:text-red-700"
                            aria-label="Remove concept"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: FLOOR, STAIRCASE, KITCHEN & SKIRTING CALCULATOR */}
        {activeTab === 'calculator' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 bg-white border border-[#E5E2DC] rounded-lg p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-1 p-1 bg-[#EFECE6] rounded-lg">
                  {(
                    [
                      { id: 'floor', label: 'Floor / Wall' },
                      { id: 'stairs', label: 'Staircase' },
                      { id: 'kitchen', label: 'Kitchen Top' },
                      { id: 'skirting', label: 'Skirting / Border' },
                    ] as const
                  ).map((cm) => (
                    <button
                      key={cm.id}
                      type="button"
                      onClick={() => setCalcMode(cm.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                        calcMode === cm.id ? 'bg-white text-[#18181B] shadow-sm' : 'text-[#52525B]'
                      }`}
                    >
                      {cm.label}
                    </button>
                  ))}
                </div>

                {calcMode === 'floor' && (
                  <div className="flex gap-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setCalcUnit('ft')}
                      className={`px-2.5 py-1 rounded border ${calcUnit === 'ft' ? 'bg-[#18181B] text-white border-[#18181B]' : 'border-[#D6D2C9]'}`}
                    >
                      Feet
                    </button>
                    <button
                      type="button"
                      onClick={() => setCalcUnit('m')}
                      className={`px-2.5 py-1 rounded border ${calcUnit === 'm' ? 'bg-[#18181B] text-white border-[#18181B]' : 'border-[#D6D2C9]'}`}
                    >
                      Meters
                    </button>
                  </div>
                )}
              </div>

              {calcMode === 'floor' && (
                <div className="space-y-3">
                  {segments.map((seg, i) => (
                    <div key={i} className="grid grid-cols-12 gap-2 items-center">
                      <input
                        value={seg.label}
                        onChange={(e) => {
                          const next = [...segments];
                          next[i] = { ...seg, label: e.target.value };
                          setSegments(next);
                        }}
                        className="col-span-5 px-3 py-2 text-xs border border-[#D6D2C9] rounded-md"
                      />
                      <input
                        type="number"
                        min={0}
                        value={seg.l}
                        onChange={(e) => {
                          const next = [...segments];
                          next[i] = { ...seg, l: Number(e.target.value) };
                          setSegments(next);
                        }}
                        placeholder={`L (${calcUnit})`}
                        className="col-span-3 px-3 py-2 text-xs font-mono border border-[#D6D2C9] rounded-md tabular-nums"
                      />
                      <input
                        type="number"
                        min={0}
                        value={seg.w}
                        onChange={(e) => {
                          const next = [...segments];
                          next[i] = { ...seg, w: Number(e.target.value) };
                          setSegments(next);
                        }}
                        placeholder={`W (${calcUnit})`}
                        className="col-span-3 px-3 py-2 text-xs font-mono border border-[#D6D2C9] rounded-md tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() => setSegments(segments.filter((_, idx) => idx !== i))}
                        disabled={segments.length <= 1}
                        className="col-span-1 flex justify-center text-[#6F6C66] hover:text-red-700 disabled:opacity-30"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => setSegments([...segments, { label: `Room Segment ${segments.length + 1}`, l: 10, w: 10 }])}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B08D57]"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add L-Shape / Extra Room
                  </button>
                </div>
              )}

              {calcMode === 'stairs' && (
                <div className="grid grid-cols-2 gap-4 text-xs">
                  <label className="space-y-1">
                    <span className="text-[#52525B]">Total Steps</span>
                    <input type="number" min={1} value={stairSteps} onChange={(e) => setStairSteps(Number(e.target.value))} className="w-full px-3 py-2 font-mono border border-[#D6D2C9] rounded-md tabular-nums" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#52525B]">Stair Width (ft)</span>
                    <input type="number" min={1} step={0.5} value={stairWidthFt} onChange={(e) => setStairWidthFt(Number(e.target.value))} className="w-full px-3 py-2 font-mono border border-[#D6D2C9] rounded-md tabular-nums" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#52525B]">Tread Depth (inches)</span>
                    <input type="number" min={1} value={treadIn} onChange={(e) => setTreadIn(Number(e.target.value))} className="w-full px-3 py-2 font-mono border border-[#D6D2C9] rounded-md tabular-nums" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#52525B]">Riser Height (inches)</span>
                    <input type="number" min={1} value={riserIn} onChange={(e) => setRiserIn(Number(e.target.value))} className="w-full px-3 py-2 font-mono border border-[#D6D2C9] rounded-md tabular-nums" />
                  </label>
                </div>
              )}

              {calcMode === 'kitchen' && (
                <div className="grid grid-cols-2 gap-4 text-xs">
                  <label className="space-y-1">
                    <span className="text-[#52525B]">Counter Length (ft)</span>
                    <input type="number" min={1} value={counterLengthFt} onChange={(e) => setCounterLengthFt(Number(e.target.value))} className="w-full px-3 py-2 font-mono border border-[#D6D2C9] rounded-md tabular-nums" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#52525B]">Counter Depth (ft)</span>
                    <input type="number" min={1} step={0.1} value={counterDepthFt} onChange={(e) => setCounterDepthFt(Number(e.target.value))} className="w-full px-3 py-2 font-mono border border-[#D6D2C9] rounded-md tabular-nums" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#52525B]">Backsplash Height (ft)</span>
                    <input type="number" min={0} step={0.5} value={backsplashHeightFt} onChange={(e) => setBacksplashHeightFt(Number(e.target.value))} className="w-full px-3 py-2 font-mono border border-[#D6D2C9] rounded-md tabular-nums" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#52525B]">Island Area (sq.ft)</span>
                    <input type="number" min={0} value={islandSqft} onChange={(e) => setIslandSqft(Number(e.target.value))} className="w-full px-3 py-2 font-mono border border-[#D6D2C9] rounded-md tabular-nums" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#52525B]">Sink Cutout Deduction (sq.ft)</span>
                    <input type="number" min={0} step={0.5} value={sinkCutoutSqft} onChange={(e) => setSinkCutoutSqft(Number(e.target.value))} className="w-full px-3 py-2 font-mono border border-[#D6D2C9] rounded-md tabular-nums" />
                  </label>
                </div>
              )}

              {calcMode === 'skirting' && (
                <div className="grid grid-cols-2 gap-4 text-xs">
                  <label className="space-y-1">
                    <span className="text-[#52525B]">Total Room Perimeter (r.ft)</span>
                    <input type="number" min={1} value={perimeterFt} onChange={(e) => setPerimeterFt(Number(e.target.value))} className="w-full px-3 py-2 font-mono border border-[#D6D2C9] rounded-md tabular-nums" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#52525B]">Skirting Height (inches)</span>
                    <input type="number" min={1} value={skirtingHeightIn} onChange={(e) => setSkirtingHeightIn(Number(e.target.value))} className="w-full px-3 py-2 font-mono border border-[#D6D2C9] rounded-md tabular-nums" />
                  </label>
                </div>
              )}

              <div className="pt-4 border-t border-[#E5E2DC] grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <p className="text-xs font-medium text-[#52525B] mb-2">Cutting & Wastage Factor</p>
                  <div className="flex flex-wrap gap-1.5">
                    {[5, 10, 15, 20].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => setWastagePct(pct)}
                        className={`px-3 py-1.5 text-xs font-mono rounded-md border ${
                          wastagePct === pct ? 'bg-[#18181B] text-white border-[#18181B]' : 'border-[#D6D2C9]'
                        }`}
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                </div>
                <label className="space-y-1 text-xs">
                  <span className="font-medium text-[#52525B]">Reference Rate (NPR / sq.ft)</span>
                  <input
                    type="number"
                    min={0}
                    value={ratePerSqftNpr}
                    onChange={(e) => setRatePerSqftNpr(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono border border-[#D6D2C9] rounded-md tabular-nums"
                  />
                </label>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white border border-[#E5E2DC] rounded-lg p-6 space-y-5">
              <div>
                <p className="text-xs text-[#6F6C66]">Estimated Requirement ({activeProduct?.productName})</p>
                <p className="font-display text-4xl font-semibold text-[#18181B] tabular-nums mt-1">
                  {calcResults.grossSqft} <span className="text-lg font-normal text-[#6F6C66]">sq.ft</span>
                </p>
                <p className="text-xs font-mono text-[#52525B] mt-1 tabular-nums">
                  {calcResults.grossSqm} sq.m · {calcResults.slabsNeeded} slab(s) ({calcResults.singleSlab} sq.ft/slab)
                </p>
              </div>

              <div className="space-y-2 text-xs border-t border-[#E5E2DC] pt-4 font-mono tabular-nums">
                <div className="flex justify-between"><span className="font-sans text-[#52525B]">Net Area</span><span>{calcResults.netSqft} sq.ft</span></div>
                <div className="flex justify-between"><span className="font-sans text-[#52525B]">Wastage ({wastagePct}%)</span><span>+{calcResults.wastageSqft} sq.ft</span></div>
                <div className="flex justify-between"><span className="font-sans text-[#52525B]">Edge / Bullnose Polish</span><span>{calcResults.runningFeet} r.ft</span></div>
                <div className="flex justify-between pt-2 border-t border-[#F2F0EB]"><span className="font-sans text-[#52525B]">Material Subtotal</span><span>{formatCurrency(calcResults.vatTotals.subtotalNpr)}</span></div>
                <div className="flex justify-between"><span className="font-sans text-[#52525B]">Nepal VAT (13%)</span><span>{formatCurrency(calcResults.vatTotals.vatAmountNpr)}</span></div>
                <div className="flex justify-between pt-2 border-t border-[#E5E2DC] text-sm font-semibold text-[#18181B]">
                  <span className="font-sans">Est. Grand Total</span>
                  <span>{formatCurrency(calcResults.vatTotals.grandTotalNpr)}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleSendToQuote}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 bg-[#18181B] text-white text-xs font-medium rounded-md hover:bg-zinc-800"
              >
                Transfer to NPR + VAT Quote
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* TAB 3: NEPAL CUSTOMS DUTY & LANDED COST STACK */}
        {activeTab === 'customs' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 bg-white border border-[#E5E2DC] rounded-lg p-6 space-y-4 text-xs">
              <div>
                <h2 className="text-base font-semibold text-[#18181B]">Nepal Import Duty & Landed Cost Stack</h2>
                <p className="text-[#6F6C66] mt-0.5">
                  Based on Department of Customs HS codes (10% blocks, 20% slabs, 30% worked marble) + cumulative 13% VAT on (CIF + Duty).
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-medium text-[#52525B]">HS Code Tariff Category</span>
                  <select value={hsCode} onChange={(e) => setHsCode(e.target.value)} className="w-full px-3 py-2 border border-[#D6D2C9] rounded-md bg-white">
                    {NEPAL_HS_CODES.map((h) => (
                      <option key={h.code} value={h.code}>
                        HS {h.code} — {h.label} ({h.dutyPercent}% Duty)
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#52525B]">Supplier CIF Invoice Value (NPR)</span>
                  <input type="number" min={0} value={cifValueNpr} onChange={(e) => setCifValueNpr(Number(e.target.value))} className="w-full px-3 py-2 font-mono border border-[#D6D2C9] rounded-md tabular-nums" />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#52525B]">Shipment Quantity (sq.ft)</span>
                  <input type="number" min={1} value={importSqft} onChange={(e) => setImportSqft(Number(e.target.value))} className="w-full px-3 py-2 font-mono border border-[#D6D2C9] rounded-md tabular-nums" />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#52525B]">Transit Freight to Warehouse (NPR)</span>
                  <input type="number" min={0} value={freightNpr} onChange={(e) => setFreightNpr(Number(e.target.value))} className="w-full px-3 py-2 font-mono border border-[#D6D2C9] rounded-md tabular-nums" />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#52525B]">Transit Insurance (NPR)</span>
                  <input type="number" min={0} value={insuranceNpr} onChange={(e) => setInsuranceNpr(Number(e.target.value))} className="w-full px-3 py-2 font-mono border border-[#D6D2C9] rounded-md tabular-nums" />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#52525B]">Port Clearing & Handling (NPR)</span>
                  <input type="number" min={0} value={clearingNpr} onChange={(e) => setClearingNpr(Number(e.target.value))} className="w-full px-3 py-2 font-mono border border-[#D6D2C9] rounded-md tabular-nums" />
                </label>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white border border-[#E5E2DC] rounded-lg p-6 space-y-4">
              <div>
                <p className="text-xs text-[#6F6C66]">Effective Landed Cost per sq.ft</p>
                <p className="font-display text-4xl font-semibold text-[#18181B] tabular-nums mt-1">
                  {formatCurrency(landedResult.costPerSqftNpr)}
                </p>
                <p className="text-xs font-mono text-[#52525B] mt-1 tabular-nums">
                  {formatCurrency(landedResult.costPerSqmNpr)} / sq.m
                </p>
              </div>
              <div className="space-y-2 text-xs font-mono tabular-nums pt-4 border-t border-[#E5E2DC]">
                <div className="flex justify-between"><span className="font-sans text-[#52525B]">CIF + Insurance</span><span>{formatCurrency(cifValueNpr + insuranceNpr)}</span></div>
                <div className="flex justify-between"><span className="font-sans text-[#52525B]">Customs Duty ({landedResult.dutyPercent}%)</span><span>{formatCurrency(landedResult.customsDutyNpr)}</span></div>
                <div className="flex justify-between"><span className="font-sans text-[#52525B]">Import VAT (13% cumulative)</span><span>{formatCurrency(landedResult.importVatNpr)}</span></div>
                <div className="flex justify-between"><span className="font-sans text-[#52525B]">Freight & Clearing</span><span>{formatCurrency(freightNpr + clearingNpr)}</span></div>
                <div className="flex justify-between pt-2 border-t border-[#E5E2DC] text-sm font-semibold text-[#18181B]">
                  <span className="font-sans">Total Landed Value</span>
                  <span>{formatCurrency(landedResult.totalLandedNpr)}</span>
                </div>
              </div>
              <div className="p-3 bg-[#F8F7F4] border border-[#E5E2DC] rounded text-xs text-[#52525B]">
                Suggested 35% Gross Margin Retail Rate:{' '}
                <strong className="font-mono text-[#18181B]">
                  {formatCurrency(Math.round(landedResult.costPerSqftNpr / 0.65))}/sq.ft
                </strong>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
