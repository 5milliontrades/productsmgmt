import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart,
  Bar,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import {
  Calendar,
  Download,
  FileSpreadsheet,
  FileText,
  Lock,
  Play,
  Plus,
  Search,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { PublicHeader } from '../components/PublicHeader.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { auth } from '../lib/firebase.ts';
import { fetchProducts } from '../lib/firestoreRepo.ts';
import {
  deleteReportSchedule,
  fetchCustomers,
  fetchInventoryLots,
  fetchLeads,
  fetchQuotes,
  fetchReportSchedules,
  fetchSampleDispatches,
  fetchSearchLogs,
  fetchStockMovements,
  saveReportSchedule,
} from '../lib/erpRepo.ts';
import {
  NEPAL_HS_CODES,
  agingBucket,
  daysSince,
  estimateDefaultPriceNprPerSqft,
  formatCompactNPR,
  formatCurrency,
  getNepaliFiscalYears,
} from '../shared/nepalUtils.ts';
import type {
  Customer,
  DisplayCurrency,
  InventoryLot,
  Lead,
  Product,
  Quote,
  ReportSchedule,
  SampleDispatch,
  SearchLog,
  StockMovement,
} from '../shared/types.ts';

type ReportTab = 'executive' | 'inventory' | 'sales' | 'sourcing' | 'builder';

const CUSTOM_COLUMNS = [
  { key: 'productCode', label: 'SKU Code' },
  { key: 'productName', label: 'Stone Name' },
  { key: 'categoryName', label: 'Category' },
  { key: 'materialType', label: 'Material' },
  { key: 'colour', label: 'Colour' },
  { key: 'surfaceFinish', label: 'Finish' },
  { key: 'originType', label: 'Origin' },
  { key: 'country', label: 'Country' },
  { key: 'brandName', label: 'Brand / Quarry' },
  { key: 'retailRateNpr', label: 'Retail Rate (NPR/sq.ft)' },
  { key: 'costRateNpr', label: 'Landed Cost (NPR/sq.ft)' },
  { key: 'marginPct', label: 'Margin %' },
  { key: 'stockSqft', label: 'Stock (sq.ft)' },
];

const CHART_COLORS = ['#18181B', '#B08D57', '#52525B', '#8C6D3F', '#A19D94'];

function downloadCsvFile(filename: string, headers: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => {
    const s = String(v ?? '');
    return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const ReportsHubPage: React.FC = () => {
  const { user, profile, authReady, isStaff, isAdmin, hasPermission } = useAuth();
  const canViewReports = isStaff && (isAdmin || hasPermission('reports:view'));
  const canExportExcel = isStaff && (isAdmin || hasPermission('exports:excel'));

  const fiscalYears = useMemo(() => getNepaliFiscalYears(), []);
  const [selectedFyKey, setSelectedFyKey] = useState(fiscalYears[0].key);
  const [currency, setCurrency] = useState<DisplayCurrency>('NPR');
  const [activeTab, setActiveTab] = useState<ReportTab>('executive');
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const [products, setProducts] = useState<Product[]>([]);
  const [lots, setLots] = useState<InventoryLot[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [samples, setSamples] = useState<SampleDispatch[]>([]);
  const [searchLogs, setSearchLogs] = useState<SearchLog[]>([]);
  const [schedules, setSchedules] = useState<ReportSchedule[]>([]);

  // Custom report builder & schedule form
  const [selectedCols, setSelectedCols] = useState<string[]>([
    'productCode',
    'productName',
    'categoryName',
    'originType',
    'retailRateNpr',
    'costRateNpr',
    'marginPct',
    'stockSqft',
  ]);
  const [builderFilterCategory, setBuilderFilterCategory] = useState('ALL');
  const [builderFilterOrigin, setBuilderFilterOrigin] = useState('ALL');
  const [deadStockDays, setDeadStockDays] = useState<60 | 90 | 180>(90);

  const [schedName, setSchedName] = useState('');
  const [schedType, setSchedType] = useState<ReportSchedule['reportType']>('EXECUTIVE_SUMMARY');
  const [schedFreq, setSchedFreq] = useState<ReportSchedule['frequency']>('WEEKLY');
  const [schedFormat, setSchedFormat] = useState<ReportSchedule['format']>('EXCEL');
  const [schedEmails, setSchedEmails] = useState('');

  const selectedFy = fiscalYears.find((f) => f.key === selectedFyKey) || fiscalYears[0];

  useEffect(() => {
    if (!authReady) return;
    if (!user || !canViewReports) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const isMgr = isAdmin || profile?.role === 'SALES_MANAGER';
        const [prodRes, lotRows, movRows, quoteRows, leadRows, custRows, sampRows, sLogs, schedRows] =
          await Promise.all([
            fetchProducts(true),
            fetchInventoryLots().catch(() => []),
            fetchStockMovements().catch(() => []),
            fetchQuotes(user.uid, isMgr).catch(() => []),
            fetchLeads(user.uid, isMgr).catch(() => []),
            fetchCustomers(user.uid, isMgr).catch(() => []),
            fetchSampleDispatches().catch(() => []),
            fetchSearchLogs().catch(() => []),
            fetchReportSchedules().catch(() => []),
          ]);
        if (cancelled) return;
        setProducts(prodRes.products);
        setLots(lotRows);
        setMovements(movRows);
        setQuotes(quoteRows);
        setLeads(leadRows);
        setCustomers(custRows);
        setSamples(sampRows);
        setSearchLogs(sLogs);
        setSchedules(schedRows);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authReady, user, profile?.role, isAdmin, canViewReports]);

  // Filter time-scoped records to selected Shrawan–Ashadh fiscal year
  const inFy = (val: unknown) => {
    if (typeof val !== 'string') return true;
    return val >= selectedFy.startIso && val <= selectedFy.endIso;
  };

  const fyQuotes = useMemo(() => quotes.filter((q) => inFy(q.createdAt)), [quotes, selectedFy]);
  const fyLeads = useMemo(() => leads.filter((l) => inFy(l.createdAt)), [leads, selectedFy]);
  const fyMovements = useMemo(() => movements.filter((m) => inFy(m.createdAt)), [movements, selectedFy]);

  // Derived per-product valuation & margin rows
  const productMetrics = useMemo(() => {
    const lotByProduct = new Map<string, InventoryLot[]>();
    for (const l of lots) {
      const arr = lotByProduct.get(l.productId) || [];
      arr.push(l);
      lotByProduct.set(l.productId, arr);
    }

    return products.map((p) => {
      const pLots = lotByProduct.get(p.id) || [];
      const stockSqft = pLots.reduce((acc, l) => acc + (l.availableSqft || 0), 0);
      const retailRateNpr = estimateDefaultPriceNprPerSqft(p);
      const avgLandedCost =
        pLots.length > 0
          ? pLots.reduce((acc, l) => acc + (l.landedCostPerSqftNpr || retailRateNpr * 0.62), 0) / pLots.length
          : Math.round(retailRateNpr * (p.originType === 'IMPORTED' ? 0.64 : 0.56));
      const costRateNpr = Math.round(avgLandedCost);
      const marginNpr = retailRateNpr - costRateNpr;
      const marginPct = retailRateNpr > 0 ? Number(((marginNpr / retailRateNpr) * 100).toFixed(1)) : 0;
      const markupPct = costRateNpr > 0 ? Number(((marginNpr / costRateNpr) * 100).toFixed(1)) : 0;
      const costValue = Math.round(stockSqft * costRateNpr);
      const retailValue = Math.round(stockSqft * retailRateNpr);
      const architectRateNpr = Math.round(retailRateNpr * 0.92);
      const projectRateNpr = Math.round(retailRateNpr * 0.85);
      const country = p.originDetails?.countryOfOrigin || (p.originType === 'OWN_MANUFACTURED' ? 'Nepal' : 'Regional');

      return {
        id: p.id,
        productCode: p.productCode,
        productName: p.productName,
        categoryName: p.categoryName || 'Uncategorized',
        materialType: p.materialType,
        colour: p.colour,
        surfaceFinish: p.surfaceFinish,
        originType: p.originType,
        country,
        brandName: p.brandName || 'House Collection',
        stockSqft: Math.round(stockSqft),
        retailRateNpr,
        architectRateNpr,
        projectRateNpr,
        costRateNpr,
        marginNpr,
        marginPct,
        markupPct,
        costValue,
        retailValue,
      };
    });
  }, [products, lots]);

  // Executive KPIs
  const kpis = useMemo(() => {
    const totalCostValue = productMetrics.reduce((s, r) => s + r.costValue, 0);
    const totalRetailValue = productMetrics.reduce((s, r) => s + r.retailValue, 0);
    const potentialProfit = totalRetailValue - totalCostValue;
    const avgMarginPct =
      productMetrics.length > 0
        ? productMetrics.reduce((s, r) => s + r.marginPct, 0) / productMetrics.length
        : 0;
    const wonQuotes = fyQuotes.filter((q) => q.status === 'APPROVED' || q.status === 'CONVERTED');
    const closedCount = wonQuotes.length + fyQuotes.filter((q) => q.status === 'EXPIRED' || q.status === 'CANCELLED').length;
    const winRate = closedCount > 0 ? (wonQuotes.length / closedCount) * 100 : fyQuotes.length > 0 ? (wonQuotes.length / fyQuotes.length) * 100 : 0;
    const openPipeline = fyQuotes
      .filter((q) => q.status === 'DRAFT' || q.status === 'SENT')
      .reduce((s, q) => s + (q.grandTotalNpr || 0), 0);
    const reservedSlabs = lots.reduce((s, l) => s + (l.reservedSlabs || 0), 0);
    const totalDiscount = fyQuotes.reduce((s, q) => s + (q.discountNpr || 0), 0);
    const totalGross = fyQuotes.reduce((s, q) => s + (q.subtotalNpr || 0), 0);
    const discountLeakagePct = totalGross > 0 ? (totalDiscount / totalGross) * 100 : 0;
    return {
      totalCostValue,
      totalRetailValue,
      potentialProfit,
      avgMarginPct,
      winRate,
      openPipeline,
      reservedSlabs,
      totalDiscount,
      discountLeakagePct,
    };
  }, [productMetrics, fyQuotes, lots]);

  // Valuation by category
  const valuationByCategory = useMemo(() => {
    const map = new Map<string, { name: string; sqft: number; cost: number; retail: number }>();
    for (const r of productMetrics) {
      const cur = map.get(r.categoryName) || { name: r.categoryName, sqft: 0, cost: 0, retail: 0 };
      cur.sqft += r.stockSqft;
      cur.cost += r.costValue;
      cur.retail += r.retailValue;
      map.set(r.categoryName, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.retail - a.retail);
  }, [productMetrics]);

  // HS Code Customs Duty Breakdown
  const customsBreakdown = useMemo(() => {
    return NEPAL_HS_CODES.map((hs) => {
      const matching = lots.filter((l) => (l.hsCode || '2515.12.20') === hs.code);
      const cif = matching.reduce((s, l) => s + (l.cifValueNpr || 0), 0);
      const duty = matching.reduce((s, l) => s + (l.customsDutyNpr || 0), 0);
      const freight = matching.reduce((s, l) => s + (l.freightClearingNpr || 0), 0);
      return { code: hs.code, label: hs.label, dutyPercent: hs.dutyPercent, lots: matching.length, cif, duty, freight };
    });
  }, [lots]);

  // Stock aging buckets & dead stock
  const agingSummary = useMemo(() => {
    const buckets: Record<string, { bucket: string; lots: number; sqft: number; value: number }> = {
      '0–30d': { bucket: '0–30d', lots: 0, sqft: 0, value: 0 },
      '31–60d': { bucket: '31–60d', lots: 0, sqft: 0, value: 0 },
      '61–90d': { bucket: '61–90d', lots: 0, sqft: 0, value: 0 },
      '91–180d': { bucket: '91–180d', lots: 0, sqft: 0, value: 0 },
      '180+d': { bucket: '180+d', lots: 0, sqft: 0, value: 0 },
    };
    for (const l of lots) {
      const b = agingBucket(daysSince(l.receivedDate));
      buckets[b].lots += 1;
      buckets[b].sqft += l.availableSqft || 0;
      buckets[b].value += Math.round((l.availableSqft || 0) * (l.landedCostPerSqftNpr || 600));
    }
    return Object.values(buckets);
  }, [lots]);

  const deadStockLots = useMemo(
    () =>
      lots
        .filter((l) => l.availableSqft > 0 && daysSince(l.receivedDate) >= deadStockDays)
        .sort((a, b) => daysSince(b.receivedDate) - daysSince(a.receivedDate)),
    [lots, deadStockDays],
  );

  const reorderAlerts = useMemo(
    () => lots.filter((l) => l.availableSqft <= (l.reorderThresholdSqft || 350)),
    [lots],
  );

  const damageLedger = useMemo(
    () => fyMovements.filter((m) => m.movementType === 'DAMAGE' || m.movementType === 'ADJUSTMENT'),
    [fyMovements],
  );

  const sampleConversion = useMemo(() => {
    const total = samples.length;
    const converted = samples.filter((s) => Boolean(s.convertedToQuoteId)).length;
    const overdue = samples.filter(
      (s) => s.status === 'OUT' && s.expectedReturnDate < new Date().toISOString().slice(0, 10),
    ).length;
    return {
      total,
      converted,
      overdue,
      rate: total > 0 ? ((converted / total) * 100).toFixed(1) : '0.0',
    };
  }, [samples]);

  // Sales funnel & leaderboard
  const funnelRows = useMemo(() => {
    const stages = ['NEW', 'CONTACTED', 'SHOWROOM_VISIT', 'QUOTE_SENT', 'NEGOTIATION', 'WON', 'LOST'] as const;
    return stages.map((st) => ({
      stage: st.replace(/_/g, ' '),
      count: fyLeads.filter((l) => l.stage === st).length,
      value: fyLeads.filter((l) => l.stage === st).reduce((s, l) => s + (l.estimatedValueNpr || 0), 0),
    }));
  }, [fyLeads]);

  const sellerLeaderboard = useMemo(() => {
    const map = new Map<string, { rep: string; quotes: number; won: number; value: number; leads: number }>();
    for (const q of fyQuotes) {
      const key = q.ownerEmail || q.ownerId || 'Sales Team';
      const cur = map.get(key) || { rep: key, quotes: 0, won: 0, value: 0, leads: 0 };
      cur.quotes += 1;
      if (q.status === 'APPROVED' || q.status === 'CONVERTED') {
        cur.won += 1;
        cur.value += q.grandTotalNpr || 0;
      }
      map.set(key, cur);
    }
    for (const l of fyLeads) {
      const key = l.ownerEmail || l.ownerId || 'Sales Team';
      const cur = map.get(key) || { rep: key, quotes: 0, won: 0, value: 0, leads: 0 };
      cur.leads += 1;
      map.set(key, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.value - a.value);
  }, [fyQuotes, fyLeads]);

  const lostReasons = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of fyLeads.filter((x) => x.stage === 'LOST')) {
      const reason = l.lostReason?.trim() || 'Unspecified';
      map.set(reason, (map.get(reason) || 0) + 1);
    }
    return Array.from(map.entries()).map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count);
  }, [fyLeads]);

  const customerLtv = useMemo(() => {
    const map = new Map<string, { name: string; city: string; quotes: number; value: number }>();
    for (const q of quotes) {
      const key = q.customerPhone || q.customerName;
      const cur = map.get(key) || { name: q.customerName, city: q.customerCity || 'Kathmandu', quotes: 0, value: 0 };
      cur.quotes += 1;
      cur.value += q.grandTotalNpr || 0;
      map.set(key, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.value - a.value).slice(0, 12);
  }, [quotes]);

  // Sourcing & demand analytics
  const byCountry = useMemo(() => {
    const map = new Map<string, { name: string; skus: number; sqft: number; retailValue: number }>();
    for (const r of productMetrics) {
      const cur = map.get(r.country) || { name: r.country, skus: 0, sqft: 0, retailValue: 0 };
      cur.skus += 1;
      cur.sqft += r.stockSqft;
      cur.retailValue += r.retailValue;
      map.set(r.country, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.skus - a.skus);
  }, [productMetrics]);

  const byBrand = useMemo(() => {
    const map = new Map<string, { name: string; skus: number; avgMargin: number; totalMargin: number }>();
    for (const r of productMetrics) {
      const cur = map.get(r.brandName) || { name: r.brandName, skus: 0, avgMargin: 0, totalMargin: 0 };
      cur.skus += 1;
      cur.totalMargin += r.marginPct;
      cur.avgMargin = Number((cur.totalMargin / cur.skus).toFixed(1));
      map.set(r.brandName, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.skus - a.skus);
  }, [productMetrics]);

  const searchAnalytics = useMemo(() => {
    const pop = new Map<string, { query: string; hits: number; zeroCount: number }>();
    for (const s of searchLogs) {
      const key = s.query.trim().toLowerCase();
      if (!key) continue;
      const cur = pop.get(key) || { query: key, hits: 0, zeroCount: 0 };
      cur.hits += 1;
      if (s.resultCount === 0) cur.zeroCount += 1;
      pop.set(key, cur);
    }
    const all = Array.from(pop.values()).sort((a, b) => b.hits - a.hits);
    return {
      popular: all.slice(0, 10),
      zeroResult: all.filter((x) => x.zeroCount > 0).sort((a, b) => b.zeroCount - a.zeroCount).slice(0, 10),
    };
  }, [searchLogs]);

  // Custom report builder rows
  const builderRows = useMemo(() => {
    return productMetrics.filter((r) => {
      if (builderFilterCategory !== 'ALL' && r.categoryName !== builderFilterCategory) return false;
      if (builderFilterOrigin !== 'ALL' && r.originType !== builderFilterOrigin) return false;
      return true;
    });
  }, [productMetrics, builderFilterCategory, builderFilterOrigin]);

  const categoryOptions = useMemo(
    () => Array.from(new Set(productMetrics.map((r) => r.categoryName))),
    [productMetrics],
  );

  // Exports
  const getAuthToken = async () => (auth.currentUser ? auth.currentUser.getIdToken() : '');

  const exportBoardPackPdf = async () => {
    setExporting('board');
    setStatusNote(null);
    try {
      const token = await getAuthToken();
      const resp = await fetch('/api/v1/exports/board-pack-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          fiscalYearLabel: selectedFy.bsLabel,
          kpis: [
            { label: 'Inventory Value (Cost)', value: formatCurrency(kpis.totalCostValue, currency) },
            { label: 'Inventory Value (Retail)', value: formatCurrency(kpis.totalRetailValue, currency) },
            { label: 'Potential Gross Profit', value: formatCurrency(kpis.potentialProfit, currency) },
            { label: 'Average Gross Margin', value: `${kpis.avgMarginPct.toFixed(1)}%` },
            { label: 'Quote Win Rate', value: `${kpis.winRate.toFixed(1)}%` },
            { label: 'Open Quote Pipeline', value: formatCurrency(kpis.openPipeline, currency) },
            { label: 'Reserved Slabs', value: String(kpis.reservedSlabs) },
          ],
          valuationRows: valuationByCategory,
          agingRows: agingSummary,
          leaderboardRows: sellerLeaderboard,
        }),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.error || 'Board Pack export failed.');
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pietra-board-pack-${selectedFy.key}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusNote('Executive Board Pack PDF downloaded.');
    } catch (err) {
      setStatusNote(err instanceof Error ? err.message : 'Unable to export PDF.');
    } finally {
      setExporting(null);
    }
  };

  const exportExcelWorkbook = async (overrideType?: ReportSchedule['reportType']) => {
    setExporting('excel');
    setStatusNote(null);
    try {
      const token = await getAuthToken();
      const sheets = [
        {
          name: 'Valuation_Margin',
          columns: [
            'SKU',
            'Stone',
            'Category',
            'Origin',
            'Stock sq.ft',
            'Landed Cost (NPR)',
            'Retail Rate (NPR)',
            'Architect Rate (NPR)',
            'Project Rate (NPR)',
            'Margin %',
            'Markup %',
          ],
          rows: productMetrics.map((r) => [
            r.productCode,
            r.productName,
            r.categoryName,
            r.originType,
            r.stockSqft,
            r.costRateNpr,
            r.retailRateNpr,
            r.architectRateNpr,
            r.projectRateNpr,
            r.marginPct,
            r.markupPct,
          ]),
        },
        {
          name: 'Stock_Aging',
          columns: ['Bucket', 'Lots', 'Available sq.ft', 'Cost Value (NPR)'],
          rows: agingSummary.map((a) => [a.bucket, a.lots, Math.round(a.sqft), a.value]),
        },
        {
          name: 'Seller_Leaderboard',
          columns: ['Sales Rep', 'Leads', 'Quotes', 'Won', 'Booked Value (NPR)'],
          rows: sellerLeaderboard.map((s) => [s.rep, s.leads, s.quotes, s.won, s.value]),
        },
      ];
      const filteredSheets =
        overrideType === 'INVENTORY_VALUATION'
          ? [sheets[0]]
          : overrideType === 'STOCK_AGING'
            ? [sheets[1]]
            : overrideType === 'SELLER_LEADERBOARD'
              ? [sheets[2]]
              : sheets;

      const resp = await fetch('/api/v1/exports/report-excel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ sheets: filteredSheets }),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.error || 'Excel export failed.');
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pietra-bi-${overrideType || 'full'}-${selectedFy.key}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusNote('Styled Excel BI workbook downloaded.');
    } catch (err) {
      setStatusNote(err instanceof Error ? err.message : 'Unable to export Excel workbook.');
    } finally {
      setExporting(null);
    }
  };

  const exportCustomCsv = () => {
    const activeCols = CUSTOM_COLUMNS.filter((c) => selectedCols.includes(c.key));
    const headers = activeCols.map((c) => c.label);
    const rows = builderRows.map((r) =>
      activeCols.map((c) => (r as unknown as Record<string, string | number>)[c.key] ?? ''),
    );
    downloadCsvFile(`pietra-custom-report-${selectedFy.key}.csv`, headers, rows);
    setStatusNote(`Exported ${rows.length} rows to CSV.`);
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !schedName.trim()) return;
    const id = `sched-${Date.now().toString(36)}`;
    const nextDays = schedFreq === 'DAILY' ? 1 : schedFreq === 'WEEKLY' ? 7 : 30;
    const nextItem: Omit<ReportSchedule, 'createdAt' | 'updatedAt'> = {
      id,
      name: schedName.trim(),
      reportType: schedType,
      frequency: schedFreq,
      format: schedFormat,
      recipientEmails: schedEmails.trim(),
      filters: { category: builderFilterCategory, origin: builderFilterOrigin, fy: selectedFy.key },
      selectedColumns: selectedCols,
      isActive: true,
      nextDueAt: new Date(Date.now() + nextDays * 86_400_000).toISOString().slice(0, 10),
      ownerId: user.uid,
    };
    await saveReportSchedule(nextItem, true);
    setSchedules((prev) => [{ ...nextItem, createdAt: new Date().toISOString() }, ...prev]);
    setSchedName('');
    setSchedEmails('');
    setStatusNote(`Saved schedule "${nextItem.name}".`);
  };

  const handleRunScheduleNow = async (s: ReportSchedule) => {
    if (s.format === 'PDF') {
      await exportBoardPackPdf();
    } else if (s.format === 'EXCEL' && canExportExcel) {
      await exportExcelWorkbook(s.reportType);
    } else {
      exportCustomCsv();
    }
    const updated: Omit<ReportSchedule, 'createdAt' | 'updatedAt'> = {
      id: s.id,
      name: s.name,
      reportType: s.reportType,
      frequency: s.frequency,
      format: s.format,
      recipientEmails: s.recipientEmails,
      filters: s.filters,
      selectedColumns: s.selectedColumns,
      isActive: s.isActive,
      lastRunAt: new Date().toISOString(),
      nextDueAt: s.nextDueAt,
      ownerId: s.ownerId,
    };
    await saveReportSchedule(updated, false).catch(() => undefined);
    setSchedules((prev) => prev.map((x) => (x.id === s.id ? { ...x, lastRunAt: updated.lastRunAt } : x)));
  };

  const handleDeleteSchedule = async (id: string) => {
    await deleteReportSchedule(id);
    setSchedules((prev) => prev.filter((s) => s.id !== id));
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8F7F4]">
        <PublicHeader />
        <div className="max-w-7xl mx-auto px-6 py-20 text-sm text-[#6F6C66]">Loading workspace...</div>
      </div>
    );
  }

  if (!user || !canViewReports) {
    return (
      <div className="min-h-screen bg-[#F8F7F4]">
        <PublicHeader />
        <main className="max-w-xl mx-auto px-6 py-24 text-center">
          <Lock className="w-8 h-8 mx-auto text-[#B08D57] mb-4" />
          <h1 className="font-display text-3xl font-semibold text-[#18181B]">Manager BI Access Required</h1>
          <p className="mt-3 text-sm text-[#52525B]">
            Executive valuation, profit margin, stock aging, and seller performance reports are restricted to Sales Managers and Admins.
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <Link to="/login" className="px-5 py-2.5 bg-[#18181B] text-white text-xs font-medium rounded-md">
              Sign In as Staff
            </Link>
            <Link to="/catalogue" className="px-5 py-2.5 border border-[#D6D2C9] text-[#18181B] text-xs font-medium rounded-md">
              Back to Catalogue
            </Link>
          </div>
        </main>
      </div>
    );
  }

  const tabs: { id: ReportTab; label: string }[] = [
    { id: 'executive', label: 'Executive & Margin' },
    { id: 'inventory', label: 'Inventory Health' },
    { id: 'sales', label: 'Sales & CRM' },
    { id: 'sourcing', label: 'Sourcing & Demand' },
    { id: 'builder', label: 'Builder & Schedules' },
  ];

  return (
    <div className="min-h-screen bg-[#F8F7F4] text-[#18181B]">
      <PublicHeader />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Header Row */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#E5E2DC] pb-5">
          <div>
            <p className="text-[11px] uppercase tracking-[0.18em] text-[#B08D57] font-medium">
              Business Intelligence · Nepal Market
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight mt-1">
              Executive Reports Hub
            </h1>
            <p className="text-sm text-[#52525B] mt-1">
              {selectedFy.bsLabel} · Live Firestore analytics across {products.length} stones, {lots.length} lots, and {fyQuotes.length} quotes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={selectedFyKey}
              onChange={(e) => setSelectedFyKey(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-[#D6D2C9] rounded-md text-[#18181B]"
            >
              {fiscalYears.map((fy) => (
                <option key={fy.key} value={fy.key}>
                  {fy.bsLabel}
                </option>
              ))}
            </select>

            <div className="inline-flex border border-[#D6D2C9] rounded-md bg-white overflow-hidden">
              {(['NPR', 'USD', 'EUR'] as DisplayCurrency[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCurrency(c)}
                  className={`px-3 py-2 text-xs font-medium ${
                    currency === c ? 'bg-[#18181B] text-white' : 'text-[#52525B] hover:bg-[#F2F0EB]'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={exportBoardPackPdf}
              disabled={exporting !== null}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#18181B] text-white rounded-md hover:bg-zinc-800 disabled:opacity-60"
            >
              <FileText className="w-3.5 h-3.5" />
              {exporting === 'board' ? 'Exporting...' : 'Board Pack PDF'}
            </button>

            {canExportExcel && (
              <button
                type="button"
                onClick={() => exportExcelWorkbook()}
                disabled={exporting !== null}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#18181B] text-[#18181B] rounded-md hover:bg-[#F2F0EB] disabled:opacity-60"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                {exporting === 'excel' ? 'Building...' : 'Excel Workbook'}
              </button>
            )}
          </div>
        </div>

        {statusNote && (
          <div className="px-4 py-2.5 bg-white border border-[#E5E2DC] rounded-md text-xs text-[#18181B] flex items-center justify-between">
            <span>{statusNote}</span>
            <button type="button" onClick={() => setStatusNote(null)} className="text-[#6F6C66] hover:text-[#18181B]">
              Dismiss
            </button>
          </div>
        )}

        {/* Executive KPI Cockpit */}
        <section className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
          {[
            {
              label: 'Stock Value (Cost)',
              value: currency === 'NPR' ? formatCompactNPR(kpis.totalCostValue) : formatCurrency(kpis.totalCostValue, currency),
            },
            {
              label: 'Stock Value (Retail)',
              value: currency === 'NPR' ? formatCompactNPR(kpis.totalRetailValue) : formatCurrency(kpis.totalRetailValue, currency),
            },
            {
              label: 'Potential Profit',
              value: currency === 'NPR' ? formatCompactNPR(kpis.potentialProfit) : formatCurrency(kpis.potentialProfit, currency),
            },
            { label: 'Avg Margin', value: `${kpis.avgMarginPct.toFixed(1)}%` },
            { label: 'Quote Win Rate', value: `${kpis.winRate.toFixed(1)}%` },
            {
              label: 'Open Pipeline',
              value: currency === 'NPR' ? formatCompactNPR(kpis.openPipeline) : formatCurrency(kpis.openPipeline, currency),
            },
            { label: 'Reserved Slabs', value: String(kpis.reservedSlabs) },
          ].map((kpi) => (
            <div key={kpi.label} className="bg-white border border-[#E5E2DC] rounded-md p-3.5">
              <p className="text-[11px] uppercase tracking-wider text-[#6F6C66] truncate">{kpi.label}</p>
              <p className="mt-1.5 text-lg font-semibold text-[#18181B] tabular-nums">{kpi.value}</p>
            </div>
          ))}
        </section>

        {/* Report Section Tabs */}
        <div className="flex overflow-x-auto gap-1 border-b border-[#E5E2DC]">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-4 py-2.5 text-xs font-medium whitespace-nowrap border-b-2 transition-colors ${
                activeTab === t.id
                  ? 'border-[#B08D57] text-[#18181B]'
                  : 'border-transparent text-[#6F6C66] hover:text-[#18181B]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="bg-white border border-[#E5E2DC] rounded-md p-12 text-center text-sm text-[#6F6C66]">
            Aggregating Firestore ERP & inventory datasets...
          </div>
        ) : (
          <>
            {/* TAB 1: EXECUTIVE & MARGIN */}
            {activeTab === 'executive' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="bg-white border border-[#E5E2DC] rounded-md p-5">
                    <h2 className="font-display text-xl font-semibold">Valuation by Category (Cost vs Retail)</h2>
                    <p className="text-xs text-[#6F6C66] mb-4">Stock worth across warehouse lots in {currency}.</p>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={valuationByCategory}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E5E2DC" />
                          <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${Math.round(v / 100000)}L`} />
                          <Tooltip formatter={(val: unknown) => formatCurrency(Number(val), currency)} />
                          <Legend wrapperStyle={{ fontSize: 11 }} />
                          <Bar dataKey="cost" name="Landed Cost" fill="#52525B" radius={[2, 2, 0, 0]} />
                          <Bar dataKey="retail" name="Retail Value" fill="#B08D57" radius={[2, 2, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="bg-white border border-[#E5E2DC] rounded-md p-5">
                    <h2 className="font-display text-xl font-semibold flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-[#B08D57]" /> Profitability Matrix
                    </h2>
                    <p className="text-xs text-[#6F6C66] mb-4">Retail rate (X) vs Gross Margin % (Y); bubble size = stock sq.ft.</p>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <ScatterChart>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E5E2DC" />
                          <XAxis type="number" dataKey="retailRateNpr" name="Rate" unit=" Rs" tick={{ fontSize: 11 }} />
                          <YAxis type="number" dataKey="marginPct" name="Margin" unit="%" tick={{ fontSize: 11 }} />
                          <ZAxis type="number" dataKey="stockSqft" range={[60, 420]} name="Stock sq.ft" />
                          <Tooltip cursor={{ strokeDasharray: '3 3' }} />
                          <Scatter name="Stones" data={productMetrics} fill="#18181B" />
                        </ScatterChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>

                {/* Tiered Price List & Margin Ledger */}
                <div className="bg-white border border-[#E5E2DC] rounded-md overflow-hidden">
                  <div className="px-5 py-4 border-b border-[#E5E2DC] flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-xl font-semibold">Tiered Price List & Margin Ledger</h2>
                      <p className="text-xs text-[#6F6C66]">
                        Retail, Architect (-8%), and Project (-15%) tiers vs Landed Cost. Discount leakage: {kpis.discountLeakagePct.toFixed(1)}% ({formatCurrency(kpis.totalDiscount, currency)}).
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        downloadCsvFile(
                          `pietra-tiered-prices-${selectedFy.key}.csv`,
                          ['SKU', 'Name', 'Cost NPR', 'Retail NPR', 'Architect NPR', 'Project NPR', 'Margin %', 'Markup %', 'Stock sq.ft'],
                          productMetrics.map((r) => [
                            r.productCode,
                            r.productName,
                            r.costRateNpr,
                            r.retailRateNpr,
                            r.architectRateNpr,
                            r.projectRateNpr,
                            r.marginPct,
                            r.markupPct,
                            r.stockSqft,
                          ]),
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#D6D2C9] rounded-md hover:bg-[#F2F0EB]"
                    >
                      <Download className="w-3.5 h-3.5" /> CSV
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-[#F2F0EB] text-[#52525B] uppercase text-[10px] tracking-wider">
                        <tr>
                          <th className="text-left px-4 py-2.5">SKU / Stone</th>
                          <th className="text-left px-4 py-2.5">Category</th>
                          <th className="text-right px-4 py-2.5">Cost/sq.ft</th>
                          <th className="text-right px-4 py-2.5">Retail</th>
                          <th className="text-right px-4 py-2.5">Architect</th>
                          <th className="text-right px-4 py-2.5">Project</th>
                          <th className="text-right px-4 py-2.5">Margin</th>
                          <th className="text-right px-4 py-2.5">Markup</th>
                          <th className="text-right px-4 py-2.5">Stock sq.ft</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFECE6]">
                        {productMetrics.map((r) => (
                          <tr key={r.id} className="hover:bg-[#FAF9F6]">
                            <td className="px-4 py-2.5 font-medium">
                              <div>{r.productName}</div>
                              <div className="text-[10px] text-[#6F6C66] font-mono">{r.productCode}</div>
                            </td>
                            <td className="px-4 py-2.5 text-[#52525B]">{r.categoryName}</td>
                            <td className="px-4 py-2.5 text-right tabular-nums">{formatCurrency(r.costRateNpr, currency)}</td>
                            <td className="px-4 py-2.5 text-right tabular-nums font-medium">{formatCurrency(r.retailRateNpr, currency)}</td>
                            <td className="px-4 py-2.5 text-right tabular-nums text-[#52525B]">{formatCurrency(r.architectRateNpr, currency)}</td>
                            <td className="px-4 py-2.5 text-right tabular-nums text-[#52525B]">{formatCurrency(r.projectRateNpr, currency)}</td>
                            <td className="px-4 py-2.5 text-right tabular-nums font-medium text-[#18181B]">{r.marginPct}%</td>
                            <td className="px-4 py-2.5 text-right tabular-nums text-[#52525B]">{r.markupPct}%</td>
                            <td className="px-4 py-2.5 text-right tabular-nums">{r.stockSqft.toLocaleString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Nepal Customs Duty Breakdown */}
                <div className="bg-white border border-[#E5E2DC] rounded-md p-5">
                  <h2 className="font-display text-xl font-semibold">Nepal HS Customs Duty Summary</h2>
                  <p className="text-xs text-[#6F6C66] mb-3">Tracked import duty and freight/clearing stack across active lots.</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {customsBreakdown.map((h) => (
                      <div key={h.code} className="border border-[#E5E2DC] rounded-md p-3.5 bg-[#FAF9F6]">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-mono font-medium text-[#18181B]">HS {h.code}</span>
                          <span className="text-[#B08D57] font-semibold">{h.dutyPercent}% duty</span>
                        </div>
                        <p className="text-xs text-[#52525B] mt-1">{h.label}</p>
                        <div className="mt-3 pt-2 border-t border-[#E5E2DC] space-y-1 text-[11px] tabular-nums">
                          <div className="flex justify-between"><span className="text-[#6F6C66]">Lots:</span><span>{h.lots}</span></div>
                          <div className="flex justify-between"><span className="text-[#6F6C66]">CIF:</span><span>{formatCurrency(h.cif, currency)}</span></div>
                          <div className="flex justify-between"><span className="text-[#6F6C66]">Duty:</span><span>{formatCurrency(h.duty, currency)}</span></div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: INVENTORY HEALTH */}
            {activeTab === 'inventory' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="bg-white border border-[#E5E2DC] rounded-md p-5">
                    <h2 className="font-display text-xl font-semibold">Stock Aging Buckets</h2>
                    <p className="text-xs text-[#6F6C66] mb-4">Days since lot intake vs capital tied up at landed cost.</p>
                    <div className="h-60">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={agingSummary}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E5E2DC" />
                          <XAxis dataKey="bucket" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${Math.round(v / 100000)}L`} />
                          <Tooltip formatter={(val: unknown) => formatCurrency(Number(val), currency)} />
                          <Bar dataKey="value" name="Capital Tied Up">
                            {agingSummary.map((entry, idx) => (
                              <Cell key={entry.bucket} fill={idx >= 3 ? '#991B1B' : idx === 2 ? '#B08D57' : '#18181B'} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="bg-white border border-[#E5E2DC] rounded-md p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="font-display text-xl font-semibold">Reorder & Sample Conversion</h2>
                        <p className="text-xs text-[#6F6C66]">Lots below threshold & sample kit ROI.</p>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-3 text-center">
                      <div className="p-3 bg-[#FAF9F6] border border-[#E5E2DC] rounded-md">
                        <p className="text-[10px] uppercase text-[#6F6C66]">Reorder Alerts</p>
                        <p className="text-2xl font-semibold tabular-nums mt-1">{reorderAlerts.length}</p>
                      </div>
                      <div className="p-3 bg-[#FAF9F6] border border-[#E5E2DC] rounded-md">
                        <p className="text-[10px] uppercase text-[#6F6C66]">Sample Conv.</p>
                        <p className="text-2xl font-semibold tabular-nums mt-1">{sampleConversion.rate}%</p>
                      </div>
                      <div className="p-3 bg-[#FAF9F6] border border-[#E5E2DC] rounded-md">
                        <p className="text-[10px] uppercase text-[#6F6C66]">Overdue Kits</p>
                        <p className="text-2xl font-semibold tabular-nums mt-1 text-red-700">{sampleConversion.overdue}</p>
                      </div>
                    </div>
                    <div className="border-t border-[#E5E2DC] pt-3">
                      <p className="text-xs font-medium mb-2">Low-Stock Lots (&le; Reorder Threshold)</p>
                      {reorderAlerts.length === 0 ? (
                        <p className="text-xs text-[#6F6C66]">All tracked lots are above reorder thresholds.</p>
                      ) : (
                        <div className="space-y-1.5 max-h-36 overflow-y-auto">
                          {reorderAlerts.map((l) => (
                            <div key={l.id} className="flex justify-between text-xs border-b border-[#F2F0EB] pb-1">
                              <span>
                                <span className="font-mono">{l.lotCode}</span> · {l.productName}
                              </span>
                              <span className="tabular-nums text-red-700 font-medium">{l.availableSqft} sq.ft left</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Dead Stock Alert Table */}
                <div className="bg-white border border-[#E5E2DC] rounded-md overflow-hidden">
                  <div className="px-5 py-4 border-b border-[#E5E2DC] flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-xl font-semibold">Dead Stock / Slow-Moving Lots</h2>
                      <p className="text-xs text-[#6F6C66]">Lots sitting longer than {deadStockDays} days without full liquidation.</p>
                    </div>
                    <div className="inline-flex border border-[#D6D2C9] rounded-md overflow-hidden">
                      {([60, 90, 180] as const).map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setDeadStockDays(d)}
                          className={`px-3 py-1.5 text-xs ${
                            deadStockDays === d ? 'bg-[#18181B] text-white' : 'bg-white text-[#52525B]'
                          }`}
                        >
                          {d}+ days
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-[#F2F0EB] text-[#52525B] uppercase text-[10px]">
                        <tr>
                          <th className="text-left px-4 py-2.5">Lot</th>
                          <th className="text-left px-4 py-2.5">Stone</th>
                          <th className="text-left px-4 py-2.5">Warehouse</th>
                          <th className="text-right px-4 py-2.5">Age (Days)</th>
                          <th className="text-right px-4 py-2.5">Available sq.ft</th>
                          <th className="text-right px-4 py-2.5">Tied Capital</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFECE6]">
                        {deadStockLots.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="px-4 py-8 text-center text-[#6F6C66]">
                              No lots exceed {deadStockDays} days in stock.
                            </td>
                          </tr>
                        ) : (
                          deadStockLots.map((l) => (
                            <tr key={l.id}>
                              <td className="px-4 py-2.5 font-mono">{l.lotCode}</td>
                              <td className="px-4 py-2.5 font-medium">{l.productName}</td>
                              <td className="px-4 py-2.5 text-[#52525B]">{l.warehouse}</td>
                              <td className="px-4 py-2.5 text-right tabular-nums text-red-700 font-medium">{daysSince(l.receivedDate)}d</td>
                              <td className="px-4 py-2.5 text-right tabular-nums">{l.availableSqft}</td>
                              <td className="px-4 py-2.5 text-right tabular-nums">
                                {formatCurrency(Math.round(l.availableSqft * (l.landedCostPerSqftNpr || 600)), currency)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Wastage & Damage Ledger */}
                <div className="bg-white border border-[#E5E2DC] rounded-md p-5">
                  <h2 className="font-display text-xl font-semibold mb-2">Breakage, Wastage & Adjustment Ledger</h2>
                  {damageLedger.length === 0 ? (
                    <p className="text-xs text-[#6F6C66]">No breakage or manual stock adjustments recorded in this fiscal year.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-[#F2F0EB] text-[#52525B] uppercase text-[10px]">
                          <tr>
                            <th className="text-left px-3 py-2">Lot</th>
                            <th className="text-left px-3 py-2">Stone</th>
                            <th className="text-left px-3 py-2">Type</th>
                            <th className="text-right px-3 py-2">sq.ft Δ</th>
                            <th className="text-right px-3 py-2">Impact</th>
                            <th className="text-left px-3 py-2">Reason</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EFECE6]">
                          {damageLedger.map((m) => (
                            <tr key={m.id}>
                              <td className="px-3 py-2 font-mono">{m.lotCode}</td>
                              <td className="px-3 py-2">{m.productName}</td>
                              <td className="px-3 py-2">{m.movementType}</td>
                              <td className="px-3 py-2 text-right tabular-nums">{m.sqftDelta}</td>
                              <td className="px-3 py-2 text-right tabular-nums">{formatCurrency(m.financialImpactNpr || 0, currency)}</td>
                              <td className="px-3 py-2 text-[#52525B]">{m.reason}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: SALES & CRM */}
            {activeTab === 'sales' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="bg-white border border-[#E5E2DC] rounded-md p-5">
                    <h2 className="font-display text-xl font-semibold">Lead-to-Quote Conversion Funnel</h2>
                    <p className="text-xs text-[#6F6C66] mb-4">{fyLeads.length} leads recorded in {selectedFy.key}.</p>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={funnelRows} layout="vertical">
                          <CartesianGrid strokeDasharray="3 3" stroke="#E5E2DC" />
                          <XAxis type="number" tick={{ fontSize: 11 }} />
                          <YAxis type="category" dataKey="stage" width={110} tick={{ fontSize: 10 }} />
                          <Tooltip />
                          <Bar dataKey="count" name="Leads" fill="#18181B" radius={[0, 2, 2, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="bg-white border border-[#E5E2DC] rounded-md p-5">
                    <h2 className="font-display text-xl font-semibold">Sales Team Leaderboard</h2>
                    <p className="text-xs text-[#6F6C66] mb-3">Ranked by approved/converted VAT quotation value.</p>
                    {sellerLeaderboard.length === 0 ? (
                      <p className="text-xs text-[#6F6C66] py-8 text-center">No quotes yet in this fiscal year. Create quotes in CRM.</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead className="bg-[#F2F0EB] text-[#52525B] uppercase text-[10px]">
                            <tr>
                              <th className="text-left px-3 py-2">Sales Rep</th>
                              <th className="text-right px-3 py-2">Leads</th>
                              <th className="text-right px-3 py-2">Quotes</th>
                              <th className="text-right px-3 py-2">Won</th>
                              <th className="text-right px-3 py-2">Booked Value</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#EFECE6]">
                            {sellerLeaderboard.map((s) => (
                              <tr key={s.rep}>
                                <td className="px-3 py-2 font-medium">{s.rep}</td>
                                <td className="px-3 py-2 text-right tabular-nums">{s.leads}</td>
                                <td className="px-3 py-2 text-right tabular-nums">{s.quotes}</td>
                                <td className="px-3 py-2 text-right tabular-nums">{s.won}</td>
                                <td className="px-3 py-2 text-right tabular-nums font-medium">{formatCurrency(s.value, currency)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="bg-white border border-[#E5E2DC] rounded-md p-5">
                    <h2 className="font-display text-xl font-semibold mb-3">Top Customers & LTV ({customers.length} in directory)</h2>
                    {customerLtv.length === 0 ? (
                      <p className="text-xs text-[#6F6C66]">Customer lifetime revenue populates automatically as quotes are saved.</p>
                    ) : (
                      <div className="space-y-2">
                        {customerLtv.map((c) => (
                          <div key={c.name} className="flex justify-between items-center text-xs border-b border-[#F2F0EB] pb-2">
                            <div>
                              <p className="font-medium">{c.name}</p>
                              <p className="text-[11px] text-[#6F6C66]">{c.city} · {c.quotes} quotes</p>
                            </div>
                            <span className="tabular-nums font-semibold">{formatCurrency(c.value, currency)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="bg-white border border-[#E5E2DC] rounded-md p-5">
                    <h2 className="font-display text-xl font-semibold mb-3">Lost Deal Reasons</h2>
                    {lostReasons.length === 0 ? (
                      <p className="text-xs text-[#6F6C66]">No lost leads logged in {selectedFy.key}.</p>
                    ) : (
                      <div className="space-y-2">
                        {lostReasons.map((lr) => (
                          <div key={lr.reason} className="flex justify-between text-xs border-b border-[#F2F0EB] pb-2">
                            <span>{lr.reason}</span>
                            <span className="tabular-nums font-medium">{lr.count}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: SOURCING & DEMAND */}
            {activeTab === 'sourcing' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="bg-white border border-[#E5E2DC] rounded-md p-5">
                    <h2 className="font-display text-xl font-semibold">Country & Quarry Mix</h2>
                    <div className="h-60 mt-3">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={byCountry}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E5E2DC" />
                          <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 11 }} />
                          <Tooltip />
                          <Bar dataKey="skus" name="Active SKUs">
                            {byCountry.map((entry, idx) => (
                              <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="bg-white border border-[#E5E2DC] rounded-md p-5">
                    <h2 className="font-display text-xl font-semibold mb-3">Brand & Supplier Margin Performance</h2>
                    <div className="space-y-2">
                      {byBrand.map((b) => (
                        <div key={b.name} className="flex items-center justify-between text-xs border-b border-[#F2F0EB] pb-2">
                          <div>
                            <p className="font-medium">{b.name}</p>
                            <p className="text-[11px] text-[#6F6C66]">{b.skus} stones</p>
                          </div>
                          <span className="tabular-nums font-semibold">{b.avgMargin}% avg margin</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Hinglish & Customer Search Demand Analytics */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="bg-white border border-[#E5E2DC] rounded-md p-5">
                    <h2 className="font-display text-xl font-semibold flex items-center gap-2">
                      <Search className="w-4 h-4 text-[#B08D57]" /> Popular Hinglish & English Searches
                    </h2>
                    <p className="text-xs text-[#6F6C66] mb-3">Top queries logged from the public showroom catalogue.</p>
                    {searchAnalytics.popular.length === 0 ? (
                      <p className="text-xs text-[#6F6C66]">Searches will appear here once customers browse the catalogue.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {searchAnalytics.popular.map((q) => (
                          <div key={q.query} className="flex justify-between text-xs border-b border-[#F2F0EB] pb-1.5">
                            <span className="font-medium">{q.query}</span>
                            <span className="tabular-nums text-[#52525B]">{q.hits} searches</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="bg-white border border-[#E5E2DC] rounded-md p-5">
                    <h2 className="font-display text-xl font-semibold">Zero-Result Gaps (Stocking Opportunities)</h2>
                    <p className="text-xs text-[#6F6C66] mb-3">Terms customers searched for that matched zero stones — add aliases or stock.</p>
                    {searchAnalytics.zeroResult.length === 0 ? (
                      <p className="text-xs text-[#6F6C66]">Zero unmet search queries logged so far.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {searchAnalytics.zeroResult.map((q) => (
                          <div key={q.query} className="flex justify-between text-xs border-b border-[#F2F0EB] pb-1.5">
                            <span className="font-medium text-red-800">{q.query}</span>
                            <span className="tabular-nums text-red-700">{q.zeroCount} misses</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: CUSTOM REPORT BUILDER & SAVED SCHEDULES */}
            {activeTab === 'builder' && (
              <div className="space-y-6">
                <div className="bg-white border border-[#E5E2DC] rounded-md p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-xl font-semibold">Ad-Hoc Report Builder</h2>
                      <p className="text-xs text-[#6F6C66]">Pick columns and filters to preview and export CSV/Excel instantly.</p>
                    </div>
                    <div className="flex gap-2">
                      <select
                        value={builderFilterCategory}
                        onChange={(e) => setBuilderFilterCategory(e.target.value)}
                        className="px-2.5 py-1.5 text-xs border border-[#D6D2C9] rounded-md bg-white"
                      >
                        <option value="ALL">All Categories</option>
                        {categoryOptions.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                      <select
                        value={builderFilterOrigin}
                        onChange={(e) => setBuilderFilterOrigin(e.target.value)}
                        className="px-2.5 py-1.5 text-xs border border-[#D6D2C9] rounded-md bg-white"
                      >
                        <option value="ALL">All Origins</option>
                        <option value="IMPORTED">Imported</option>
                        <option value="OWN_MANUFACTURED">Own Manufactured</option>
                        <option value="THIRD_PARTY">Third Party</option>
                      </select>
                      <button
                        type="button"
                        onClick={exportCustomCsv}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-[#18181B] text-white rounded-md"
                      >
                        <Download className="w-3.5 h-3.5" /> Export CSV ({builderRows.length})
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-2 border-t border-[#E5E2DC]">
                    {CUSTOM_COLUMNS.map((col) => {
                      const active = selectedCols.includes(col.key);
                      return (
                        <button
                          key={col.key}
                          type="button"
                          onClick={() =>
                            setSelectedCols((prev) =>
                              active ? prev.filter((k) => k !== col.key) : [...prev, col.key],
                            )
                          }
                          className={`px-2.5 py-1 text-xs rounded border ${
                            active
                              ? 'bg-[#18181B] text-white border-[#18181B]'
                              : 'bg-[#FAF9F6] text-[#52525B] border-[#D6D2C9]'
                          }`}
                        >
                          {col.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="overflow-x-auto border border-[#E5E2DC] rounded-md">
                    <table className="w-full text-xs">
                      <thead className="bg-[#F2F0EB] text-[#52525B] uppercase text-[10px]">
                        <tr>
                          {CUSTOM_COLUMNS.filter((c) => selectedCols.includes(c.key)).map((c) => (
                            <th key={c.key} className="text-left px-3 py-2 whitespace-nowrap">{c.label}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFECE6]">
                        {builderRows.slice(0, 15).map((r) => (
                          <tr key={r.id}>
                            {CUSTOM_COLUMNS.filter((c) => selectedCols.includes(c.key)).map((c) => (
                              <td key={c.key} className="px-3 py-2 whitespace-nowrap tabular-nums">
                                {String((r as unknown as Record<string, unknown>)[c.key] ?? '—')}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Scheduled Reports */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  <form onSubmit={handleSaveSchedule} className="bg-white border border-[#E5E2DC] rounded-md p-5 space-y-3">
                    <h2 className="font-display text-xl font-semibold flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-[#B08D57]" /> New Report Schedule
                    </h2>
                    <input
                      required
                      value={schedName}
                      onChange={(e) => setSchedName(e.target.value)}
                      placeholder="e.g. Monday Valuation Pack"
                      className="w-full px-3 py-2 text-xs border border-[#D6D2C9] rounded-md"
                    />
                    <select
                      value={schedType}
                      onChange={(e) => setSchedType(e.target.value as ReportSchedule['reportType'])}
                      className="w-full px-3 py-2 text-xs border border-[#D6D2C9] rounded-md bg-white"
                    >
                      <option value="EXECUTIVE_SUMMARY">Executive Summary</option>
                      <option value="INVENTORY_VALUATION">Inventory Valuation & Margin</option>
                      <option value="STOCK_AGING">Stock Aging & Dead Stock</option>
                      <option value="SELLER_LEADERBOARD">Seller Leaderboard</option>
                      <option value="CUSTOM">Custom Builder View</option>
                    </select>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={schedFreq}
                        onChange={(e) => setSchedFreq(e.target.value as ReportSchedule['frequency'])}
                        className="px-3 py-2 text-xs border border-[#D6D2C9] rounded-md bg-white"
                      >
                        <option value="DAILY">Daily</option>
                        <option value="WEEKLY">Weekly</option>
                        <option value="MONTHLY">Monthly</option>
                      </select>
                      <select
                        value={schedFormat}
                        onChange={(e) => setSchedFormat(e.target.value as ReportSchedule['format'])}
                        className="px-3 py-2 text-xs border border-[#D6D2C9] rounded-md bg-white"
                      >
                        <option value="EXCEL">Excel (.xlsx)</option>
                        <option value="PDF">Board Pack PDF</option>
                        <option value="CSV">CSV</option>
                      </select>
                    </div>
                    <input
                      value={schedEmails}
                      onChange={(e) => setSchedEmails(e.target.value)}
                      placeholder="Recipient notes / emails (optional)"
                      className="w-full px-3 py-2 text-xs border border-[#D6D2C9] rounded-md"
                    />
                    <button
                      type="submit"
                      className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#18181B] text-white rounded-md"
                    >
                      <Plus className="w-3.5 h-3.5" /> Save Schedule
                    </button>
                  </form>

                  <div className="lg:col-span-2 bg-white border border-[#E5E2DC] rounded-md p-5">
                    <h2 className="font-display text-xl font-semibold mb-3">Saved Report Schedules</h2>
                    {schedules.length === 0 ? (
                      <p className="text-xs text-[#6F6C66] py-8 text-center">
                        No report schedules yet. Create one to track recurring management packs and run them in one click.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#EFECE6]">
                        {schedules.map((s) => (
                          <div key={s.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <p className="text-sm font-medium">{s.name}</p>
                              <p className="text-[11px] text-[#6F6C66]">
                                {s.reportType.replace(/_/g, ' ')} · {s.frequency} · {s.format} · Next due: {s.nextDueAt}
                                {s.lastRunAt ? ` · Last run: ${s.lastRunAt.slice(0, 10)}` : ''}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleRunScheduleNow(s)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs bg-[#18181B] text-white rounded-md"
                              >
                                <Play className="w-3 h-3" /> Run Now
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteSchedule(s.id)}
                                className="p-1.5 text-[#6F6C66] hover:text-red-700"
                                aria-label="Delete schedule"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
};
