import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Plus,
  Phone,
  MessageCircle,
  Download,
  CheckCircle2,
  Clock,
  FileText,
  Users,
  Package,
  Trash2,
  Share2,
  AlertTriangle,
  ArrowRight,
  Copy,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { fetchCompanyPublicSettings, fetchProducts } from '../lib/firestoreRepo.ts';
import {
  deleteQuoteDoc,
  fetchCustomers,
  fetchFollowUps,
  fetchInventoryLots,
  fetchLeads,
  fetchQuotes,
  fetchSampleDispatches,
  saveCustomer,
  saveFollowUp,
  saveLead,
  saveQuote,
  saveSampleDispatch,
} from '../lib/erpRepo.ts';
import {
  NEPAL_DISTRICTS,
  NEPAL_VAT_RATE,
  SQM_TO_SQFT,
  buildWhatsAppUrl,
  computeNepalVatTotals,
  estimateDefaultPriceNprPerSqft,
  formatCurrency,
  slabAreaSqft,
} from '../shared/nepalUtils.ts';
import type {
  CompanyPublicSettings,
  Customer,
  FollowUp,
  InventoryLot,
  Lead,
  LeadSource,
  LeadStage,
  Product,
  Quote,
  QuoteCharge,
  QuoteLineItem,
  QuotePayment,
  SampleDispatch,
} from '../shared/types.ts';
import { PublicHeader } from '../components/PublicHeader.tsx';

type CrmTab = 'leads' | 'quotes' | 'customers' | 'followups' | 'samples';

const LEAD_STAGES: LeadStage[] = [
  'NEW',
  'CONTACTED',
  'SHOWROOM_VISIT',
  'QUOTE_SENT',
  'NEGOTIATION',
  'WON',
  'LOST',
];

const LOST_REASONS = [
  'Price too high',
  'Out of stock / lot mismatch',
  'Delivery lead time',
  'Chose competitor',
  'Project postponed',
];

export const CrmQuotesPage: React.FC = () => {
  const { user, profile, authReady, isAdmin, isStaff } = useAuth();
  const [searchParams] = useSearchParams();
  const isManagerOrAdmin = isAdmin || profile?.role === 'SALES_MANAGER';
  const canUseCrm = Boolean(user && isStaff && (isAdmin || ['SALES_MANAGER', 'SALES_REP'].includes(profile?.role || '')));

  const [tab, setTab] = useState<CrmTab>(() => {
    const t = searchParams.get('tab');
    if (t === 'quotes' || t === 'customers' || t === 'followups' || t === 'samples') return t;
    return 'leads';
  });

  const [products, setProducts] = useState<Product[]>([]);
  const [lots, setLots] = useState<InventoryLot[]>([]);
  const [company, setCompany] = useState<CompanyPublicSettings | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const [samples, setSamples] = useState<SampleDispatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  // Lead form
  const [showLeadForm, setShowLeadForm] = useState(false);
  const [leadName, setLeadName] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [leadCity, setLeadCity] = useState('Kathmandu');
  const [leadCompany, setLeadCompany] = useState('');
  const [leadSource, setLeadSource] = useState<LeadSource>('WALK_IN');
  const [leadEstSqft, setLeadEstSqft] = useState(600);
  const [leadNotes, setLeadNotes] = useState('');
  const [leadProductId, setLeadProductId] = useState('');

  // Customer form
  const [custName, setCustName] = useState('');
  const [custCompany, setCustCompany] = useState('');
  const [custType, setCustType] = useState<Customer['customerType']>('ARCHITECT');
  const [custPhone, setCustPhone] = useState('');
  const [custCity, setCustCity] = useState('Kathmandu');
  const [custPanVat, setCustPanVat] = useState('');
  const [custCredit, setCustCredit] = useState(500000);

  // Quote builder state
  const [showQuoteBuilder, setShowQuoteBuilder] = useState(searchParams.get('new') === '1');
  const [qCustomerName, setQCustomerName] = useState('');
  const [qCustomerCompany, setQCustomerCompany] = useState('');
  const [qCustomerPhone, setQCustomerPhone] = useState('');
  const [qCustomerPanVat, setQCustomerPanVat] = useState('');
  const [qCustomerCity, setQCustomerCity] = useState('Kathmandu');
  const [qLeadId, setQLeadId] = useState<string | undefined>(undefined);
  const [qUnitDisplay, setQUnitDisplay] = useState<'sqft' | 'sqm'>('sqft');
  const [qDiscountNpr, setQDiscountNpr] = useState(0);
  const [qValidDays, setQValidDays] = useState(14);
  const [qNotes, setQNotes] = useState('');
  const [qLines, setQLines] = useState<QuoteLineItem[]>([]);
  const [qCharges, setQCharges] = useState<QuoteCharge[]>([
    { label: 'Cutting & Edge Polishing', amountNpr: 12000 },
    { label: 'Transport & Unloading (Valley)', amountNpr: 8500 },
  ]);
  const [qEditId, setQEditId] = useState<string | null>(null);
  const [qVersion, setQVersion] = useState(1);

  // Follow-up form & filter
  const [fuFilter, setFuFilter] = useState<'all' | 'overdue' | 'today' | 'upcoming'>('all');
  const [fuTitle, setFuTitle] = useState('');
  const [fuDue, setFuDue] = useState(() => new Date().toISOString().slice(0, 10));
  const [fuPriority, setFuPriority] = useState<FollowUp['priority']>('HIGH');
  const [fuEntityLabel, setFuEntityLabel] = useState('');

  // Sample dispatch form
  const [smpProductId, setSmpProductId] = useState('');
  const [smpRecipient, setSmpRecipient] = useState('');
  const [smpCompany, setSmpCompany] = useState('');
  const [smpPhone, setSmpPhone] = useState('');
  const [smpSize, setSmpSize] = useState('12×12 in Cut Box');
  const [smpReturnDate, setSmpReturnDate] = useState(
    () => new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
  );

  // Payment recorder modal
  const [payModalQuote, setPayModalQuote] = useState<Quote | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState<QuotePayment['method']>('ESEWA');
  const [payRef, setPayRef] = useState('');

  const loadAll = async () => {
    if (!user || !canUseCrm) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [pRes, lotList, comp, ld, cs, qt, fu, sp] = await Promise.all([
        fetchProducts(true),
        fetchInventoryLots().catch(() => [] as InventoryLot[]),
        fetchCompanyPublicSettings(),
        fetchLeads(user.uid, isManagerOrAdmin),
        fetchCustomers(user.uid, isManagerOrAdmin),
        fetchQuotes(user.uid, isManagerOrAdmin),
        fetchFollowUps(user.uid, isManagerOrAdmin),
        fetchSampleDispatches().catch(() => [] as SampleDispatch[]),
      ]);
      setProducts(pRes.products);
      setLots(lotList);
      setCompany(comp);
      setLeads(ld);
      setCustomers(cs);
      setQuotes(qt);
      setFollowUps(fu);
      setSamples(sp);
      if (!leadProductId && pRes.products[0]) setLeadProductId(pRes.products[0].id);
      if (!smpProductId && pRes.products[0]) setSmpProductId(pRes.products[0].id);

      // Handle Studio Calculator transfer prefill
      const prefillRaw = sessionStorage.getItem('pietra_quote_prefill');
      if (prefillRaw) {
        try {
          const pre = JSON.parse(prefillRaw);
          setQLines([
            {
              productId: pre.productId,
              productCode: pre.productCode,
              productName: pre.productName,
              quantitySqft: Number(pre.quantitySqft || 100),
              slabCount: Number(pre.slabCount || 1),
              unitPriceNpr: Number(pre.unitPriceNpr || 1000),
              lineTotalNpr: Math.round(Number(pre.quantitySqft || 100) * Number(pre.unitPriceNpr || 1000)),
              notes: pre.notes,
            },
          ]);
          setShowQuoteBuilder(true);
          setTab('quotes');
        } catch {
          // ignore
        } finally {
          sessionStorage.removeItem('pietra_quote_prefill');
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (authReady) loadAll();
  }, [authReady, user?.uid, profile?.role]);

  const quoteSubtotal = useMemo(
    () => qLines.reduce((s, li) => s + li.lineTotalNpr, 0),
    [qLines],
  );
  const chargesTotal = useMemo(
    () => qCharges.reduce((s, c) => s + (Number(c.amountNpr) || 0), 0),
    [qCharges],
  );
  const vatTotals = useMemo(
    () => computeNepalVatTotals(quoteSubtotal, chargesTotal, qDiscountNpr, NEPAL_VAT_RATE),
    [quoteSubtotal, chargesTotal, qDiscountNpr],
  );
  const discountPct = quoteSubtotal + chargesTotal > 0 ? (qDiscountNpr / (quoteSubtotal + chargesTotal)) * 100 : 0;

  // Shade/Lot mismatch warning inside Quote Builder
  const shadeMismatchWarning = useMemo(() => {
    const productLotCodes: Record<string, Set<string>> = {};
    for (const li of qLines) {
      if (!li.lotCode) continue;
      if (!productLotCodes[li.productId]) productLotCodes[li.productId] = new Set();
      productLotCodes[li.productId].add(li.lotCode);
    }
    return Object.values(productLotCodes).some((set) => set.size > 1);
  }, [qLines]);

  const handleAddLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !leadName.trim() || !leadPhone.trim()) return;
    const prod = products.find((p) => p.id === leadProductId);
    const estVal = prod ? Math.round(leadEstSqft * estimateDefaultPriceNprPerSqft(prod)) : leadEstSqft * 950;
    const newLead: Omit<Lead, 'createdAt' | 'updatedAt'> = {
      id: `lead-${Date.now().toString(36)}`,
      customerName: leadName.trim(),
      customerCompany: leadCompany.trim() || undefined,
      phone: leadPhone.trim(),
      city: leadCity,
      stage: 'NEW',
      source: leadSource,
      interestedProductIds: prod ? [prod.id] : [],
      interestedProductNames: prod ? [prod.productName] : [],
      estimatedAreaSqft: leadEstSqft,
      estimatedValueNpr: estVal,
      notes: leadNotes.trim() || undefined,
      ownerId: user.uid,
      ownerEmail: user.email || '',
    };
    await saveLead(newLead, true);
    setLeadName('');
    setLeadPhone('');
    setLeadCompany('');
    setLeadNotes('');
    setShowLeadForm(false);
    setNotice(`Lead "${newLead.customerName}" added to CRM pipeline.`);
    await loadAll();
  };

  const handleLeadStage = async (lead: Lead, stage: LeadStage) => {
    let lostReason = lead.lostReason;
    if (stage === 'LOST' && !lostReason) {
      lostReason = LOST_REASONS[0];
    }
    await saveLead({ ...lead, stage, lostReason }, false);
    setNotice(`Updated ${lead.customerName} → ${stage.replace('_', ' ')}`);
    await loadAll();
  };

  const handleConvertLeadToQuote = (lead: Lead) => {
    setQCustomerName(lead.customerName);
    setQCustomerCompany(lead.customerCompany || '');
    setQCustomerPhone(lead.phone);
    setQCustomerCity(lead.city || 'Kathmandu');
    setQLeadId(lead.id);
    const p = products.find((x) => lead.interestedProductIds.includes(x.id)) || products[0];
    if (p) {
      const qty = lead.estimatedAreaSqft || 250;
      const rate = estimateDefaultPriceNprPerSqft(p);
      setQLines([
        {
          productId: p.id,
          productCode: p.productCode,
          productName: p.productName,
          quantitySqft: qty,
          slabCount: Math.max(1, Math.ceil(qty / slabAreaSqft(p.lengthMm, p.widthMm))),
          unitPriceNpr: rate,
          lineTotalNpr: Math.round(qty * rate),
        },
      ]);
    }
    setQEditId(null);
    setQVersion(1);
    setShowQuoteBuilder(true);
    setTab('quotes');
  };

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !custName.trim() || !custPhone.trim()) return;
    await saveCustomer(
      {
        id: `cust-${Date.now().toString(36)}`,
        name: custName.trim(),
        companyName: custCompany.trim() || undefined,
        customerType: custType,
        phone: custPhone.trim(),
        city: custCity,
        panVatNumber: custPanVat.trim() || undefined,
        creditLimitNpr: custCredit,
        ownerId: user.uid,
      },
      true,
    );
    setCustName('');
    setCustCompany('');
    setCustPhone('');
    setCustPanVat('');
    setNotice('Customer directory record saved.');
    await loadAll();
  };

  const handleAddQuoteLine = () => {
    const p = products[0];
    if (!p) return;
    const rate = estimateDefaultPriceNprPerSqft(p);
    setQLines((prev) => [
      ...prev,
      {
        productId: p.id,
        productCode: p.productCode,
        productName: p.productName,
        quantitySqft: 100,
        slabCount: 2,
        unitPriceNpr: rate,
        lineTotalNpr: rate * 100,
      },
    ]);
  };

  const handleSaveQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !qCustomerName.trim() || qLines.length === 0) return;

    const id = qEditId || `qt-${Date.now().toString(36)}`;
    const quoteNumber = qEditId
      ? quotes.find((q) => q.id === qEditId)?.quoteNumber || `QT-2083-${quotes.length + 1}`
      : `QT-2083-${String(quotes.length + 101).padStart(3, '0')}`;
    const existingPayments = qEditId ? quotes.find((q) => q.id === qEditId)?.payments || [] : [];
    const advancePaidNpr = existingPayments.reduce((s, p) => s + p.amountNpr, 0);

    const payload: Omit<Quote, 'createdAt' | 'updatedAt'> = {
      id,
      quoteNumber,
      version: qEditId ? qVersion + 1 : 1,
      leadId: qLeadId,
      customerName: qCustomerName.trim(),
      customerCompany: qCustomerCompany.trim() || undefined,
      customerPhone: qCustomerPhone.trim() || '—',
      customerPanVat: qCustomerPanVat.trim() || undefined,
      customerCity: qCustomerCity,
      status: 'SENT',
      lineItems: qLines,
      serviceCharges: qCharges.filter((c) => c.label.trim() && c.amountNpr > 0),
      ...vatTotals,
      payments: existingPayments,
      advancePaidNpr,
      balanceDueNpr: Math.max(0, vatTotals.grandTotalNpr - advancePaidNpr),
      validUntil: new Date(Date.now() + qValidDays * 86_400_000).toISOString(),
      notes: qNotes.trim() || undefined,
      isShared: true,
      ownerId: user.uid,
      ownerEmail: user.email || '',
    };

    await saveQuote(payload, !qEditId);
    if (qLeadId) {
      const ld = leads.find((l) => l.id === qLeadId);
      if (ld) await saveLead({ ...ld, stage: 'QUOTE_SENT', estimatedValueNpr: payload.grandTotalNpr }, false);
    }

    setShowQuoteBuilder(false);
    setQEditId(null);
    setQLeadId(undefined);
    setQDiscountNpr(0);
    setNotice(`Saved Proforma VAT Quote ${payload.quoteNumber} (v${payload.version}).`);
    await loadAll();
  };

  const handleDownloadQuotePdf = async (q: Quote) => {
    const resp = await fetch('/api/v1/exports/quote-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quote: q, company }),
    });
    if (!resp.ok) {
      setNotice('Unable to generate PDF quote.');
      return;
    }
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${q.quoteNumber}-v${q.version}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModalQuote || payAmount <= 0) return;
    const newPay: QuotePayment = {
      id: `pay-${Date.now().toString(36)}`,
      amountNpr: payAmount,
      method: payMethod,
      reference: payRef.trim() || undefined,
      paidAt: new Date().toISOString(),
    };
    const nextPayments = [...(payModalQuote.payments || []), newPay];
    const adv = nextPayments.reduce((s, p) => s + p.amountNpr, 0);
    await saveQuote(
      {
        ...payModalQuote,
        payments: nextPayments,
        advancePaidNpr: adv,
        balanceDueNpr: Math.max(0, payModalQuote.grandTotalNpr - adv),
        status: adv >= payModalQuote.grandTotalNpr ? 'CONVERTED' : 'APPROVED',
      },
      false,
    );
    setPayModalQuote(null);
    setPayAmount(0);
    setPayRef('');
    setNotice(`Recorded ${formatCurrency(newPay.amountNpr)} via ${payMethod}.`);
    await loadAll();
  };

  const handleMarkQuoteWon = async (q: Quote) => {
    await saveQuote({ ...q, status: 'CONVERTED' }, false);
    if (q.leadId) {
      const ld = leads.find((l) => l.id === q.leadId);
      if (ld) await saveLead({ ...ld, stage: 'WON' }, false);
    }
    setNotice(`Converted ${q.quoteNumber} to Won Order!`);
    await loadAll();
  };

  const handleAddFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !fuTitle.trim()) return;
    await saveFollowUp(
      {
        id: `fu-${Date.now().toString(36)}`,
        title: fuTitle.trim(),
        entityType: 'LEAD',
        entityId: 'general',
        entityLabel: fuEntityLabel.trim() || 'Showroom Task',
        dueDate: fuDue,
        priority: fuPriority,
        status: 'PENDING',
        ownerId: user.uid,
      },
      true,
    );
    setFuTitle('');
    setFuEntityLabel('');
    setNotice('Follow-up reminder scheduled.');
    await loadAll();
  };

  const handleAddSampleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !smpRecipient.trim() || !smpProductId) return;
    const prod = products.find((p) => p.id === smpProductId);
    await saveSampleDispatch(
      {
        id: `smp-${Date.now().toString(36)}`,
        sampleCode: `SMP-${Math.floor(100 + Math.random() * 900)}`,
        productId: smpProductId,
        productName: prod?.productName || 'Stone Sample',
        recipientName: smpRecipient.trim(),
        recipientCompany: smpCompany.trim() || undefined,
        recipientPhone: smpPhone.trim() || '—',
        sizeLabel: smpSize,
        dispatchDate: new Date().toISOString().slice(0, 10),
        expectedReturnDate: smpReturnDate,
        status: 'OUT',
        ownerId: user.uid,
      },
      true,
    );
    setSmpRecipient('');
    setSmpCompany('');
    setSmpPhone('');
    setNotice('Physical sample dispatch logged.');
    await loadAll();
  };

  const todayIso = new Date().toISOString().slice(0, 10);
  const filteredFollowUps = followUps.filter((f) => {
    if (fuFilter === 'all') return true;
    if (fuFilter === 'overdue') return f.status === 'PENDING' && f.dueDate < todayIso;
    if (fuFilter === 'today') return f.status === 'PENDING' && f.dueDate === todayIso;
    return f.status === 'PENDING' && f.dueDate > todayIso;
  });

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8F7F4] flex items-center justify-center text-xs text-[#6F6C66]">
        Loading CRM workspace...
      </div>
    );
  }

  if (!canUseCrm) {
    return (
      <div className="min-h-screen bg-[#F8F7F4] flex flex-col">
        <PublicHeader />
        <div className="max-w-lg mx-auto my-20 p-8 bg-white border border-[#E5E2DC] rounded-lg text-center space-y-3">
          <h1 className="font-display text-3xl font-semibold text-[#18181B]">Sales CRM & VAT Quotes</h1>
          <p className="text-sm text-[#52525B]">
            Sign in with a Sales Representative, Sales Manager, or Admin account to manage leads, follow-ups, sample dispatches, and NPR + 13% VAT proforma quotes.
          </p>
          <Link to="/login" className="inline-flex items-center px-5 py-2.5 bg-[#18181B] text-white text-xs font-medium rounded-md">
            Sign In to Workspace
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8F7F4] flex flex-col">
      <PublicHeader />
      <main className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E5E2DC] pb-5">
          <div>
            <p className="text-xs text-[#6F6C66]">Sales Pipeline · Nepal 13% VAT Billing · Sample Tracking</p>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#18181B] mt-1">
              CRM, Leads & Proforma Quotes
            </h1>
          </div>
          <div className="flex flex-wrap gap-1 p-1 bg-[#EFECE6] rounded-lg">
            {(
              [
                { id: 'leads', label: `Leads (${leads.length})`, icon: Users },
                { id: 'quotes', label: `VAT Quotes (${quotes.length})`, icon: FileText },
                { id: 'customers', label: `Customers (${customers.length})`, icon: Users },
                { id: 'followups', label: `Follow-Ups (${followUps.filter((f) => f.status === 'PENDING').length})`, icon: Clock },
                { id: 'samples', label: `Sample Kits (${samples.filter((s) => s.status === 'OUT').length})`, icon: Package },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
                    tab === item.id ? 'bg-white text-[#18181B] shadow-sm' : 'text-[#52525B]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {notice && (
          <div className="p-3 bg-white border border-[#B08D57]/60 rounded-md text-xs text-[#18181B] flex justify-between items-center">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="text-[#6F6C66]">Dismiss</button>
          </div>
        )}

        {/* TAB: LEADS PIPELINE */}
        {tab === 'leads' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-[#52525B]">
                Track walk-in, WhatsApp, architect referrals, and live public catalogue inquiries.
              </p>
              <button
                type="button"
                onClick={() => setShowLeadForm((v) => !v)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#18181B] text-white text-xs font-medium rounded-md"
              >
                <Plus className="w-3.5 h-3.5" /> New Lead
              </button>
            </div>

            {showLeadForm && (
              <form onSubmit={handleAddLead} className="bg-white border border-[#E5E2DC] rounded-lg p-5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <input required placeholder="Customer Name *" value={leadName} onChange={(e) => setLeadName(e.target.value)} className="px-3 py-2 border border-[#D6D2C9] rounded-md" />
                <input required placeholder="Phone (e.g. 9841...) *" value={leadPhone} onChange={(e) => setLeadPhone(e.target.value)} className="px-3 py-2 border border-[#D6D2C9] rounded-md" />
                <input placeholder="Firm / Project Name" value={leadCompany} onChange={(e) => setLeadCompany(e.target.value)} className="px-3 py-2 border border-[#D6D2C9] rounded-md" />
                <select value={leadCity} onChange={(e) => setLeadCity(e.target.value)} className="px-3 py-2 border border-[#D6D2C9] rounded-md bg-white">
                  {NEPAL_DISTRICTS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
                <select value={leadSource} onChange={(e) => setLeadSource(e.target.value as LeadSource)} className="px-3 py-2 border border-[#D6D2C9] rounded-md bg-white">
                  {(['WALK_IN', 'ARCHITECT_REFERRAL', 'WHATSAPP', 'SOCIAL_MEDIA', 'WEBSITE', 'EXHIBITION'] as LeadSource[]).map((s) => (
                    <option key={s} value={s}>{s.replace('_', ' ')}</option>
                  ))}
                </select>
                <select value={leadProductId} onChange={(e) => setLeadProductId(e.target.value)} className="px-3 py-2 border border-[#D6D2C9] rounded-md bg-white">
                  {products.map((p) => <option key={p.id} value={p.id}>{p.productName}</option>)}
                </select>
                <input type="number" min={0} placeholder="Est. Area (sq.ft)" value={leadEstSqft} onChange={(e) => setLeadEstSqft(Number(e.target.value))} className="px-3 py-2 font-mono border border-[#D6D2C9] rounded-md" />
                <input placeholder="Showroom notes" value={leadNotes} onChange={(e) => setLeadNotes(e.target.value)} className="px-3 py-2 border border-[#D6D2C9] rounded-md sm:col-span-2" />
                <div className="sm:col-span-3 flex justify-end gap-2">
                  <button type="button" onClick={() => setShowLeadForm(false)} className="px-4 py-2 border border-[#D6D2C9] rounded-md">Cancel</button>
                  <button type="submit" className="px-4 py-2 bg-[#18181B] text-white rounded-md">Save Lead</button>
                </div>
              </form>
            )}

            <div className="bg-white border border-[#E5E2DC] rounded-lg overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F8F7F4] border-b border-[#E5E2DC] text-[#52525B]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Customer</th>
                    <th className="py-3 px-4 font-medium">Source & City</th>
                    <th className="py-3 px-4 font-medium">Stone Interest</th>
                    <th className="py-3 px-4 font-medium text-right">Est. Value (NPR)</th>
                    <th className="py-3 px-4 font-medium">Stage</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F0EB]">
                  {loading ? (
                    <tr><td colSpan={6} className="p-8 text-center text-[#6F6C66]">Loading leads...</td></tr>
                  ) : leads.length === 0 ? (
                    <tr><td colSpan={6} className="p-8 text-center text-[#6F6C66]">No leads yet. Add a showroom walk-in or receive inquiries from any product page.</td></tr>
                  ) : (
                    leads.map((l) => (
                      <tr key={l.id} className="hover:bg-[#FAFAF8]">
                        <td className="py-3 px-4">
                          <p className="font-semibold text-[#18181B]">{l.customerName}</p>
                          <p className="text-[#6F6C66]">{l.customerCompany || l.phone}</p>
                        </td>
                        <td className="py-3 px-4 text-[#52525B]">{l.source.replace('_', ' ')} · {l.city || 'Nepal'}</td>
                        <td className="py-3 px-4 text-[#52525B]">{(l.interestedProductNames || []).join(', ') || 'General'}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">{formatCurrency(l.estimatedValueNpr || 0)}</td>
                        <td className="py-3 px-4">
                          <select
                            value={l.stage}
                            onChange={(e) => handleLeadStage(l, e.target.value as LeadStage)}
                            className="px-2 py-1 border border-[#D6D2C9] rounded bg-white text-[11px]"
                          >
                            {LEAD_STAGES.map((st) => <option key={st} value={st}>{st.replace('_', ' ')}</option>)}
                          </select>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <a href={`tel:${l.phone}`} className="p-1.5 border border-[#D6D2C9] rounded hover:bg-[#F2F0EB]" title="Call">
                              <Phone className="w-3.5 h-3.5" />
                            </a>
                            <a
                              href={buildWhatsAppUrl(l.phone, `Namaste ${l.customerName}, thank you for your inquiry at Pietra Atelier.`)}
                              target="_blank"
                              rel="noreferrer"
                              className="p-1.5 border border-[#D6D2C9] rounded hover:bg-[#F2F0EB]"
                              title="WhatsApp"
                            >
                              <MessageCircle className="w-3.5 h-3.5 text-emerald-700" />
                            </a>
                            <button
                              type="button"
                              onClick={() => handleConvertLeadToQuote(l)}
                              className="px-2.5 py-1 bg-[#18181B] text-white rounded text-[11px]"
                            >
                              Quote
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB: QUOTES & PROFORMA 13% VAT BUILDER */}
        {tab === 'quotes' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <span className="text-[#52525B]">Display Units:</span>
                <button type="button" onClick={() => setQUnitDisplay('sqft')} className={`px-2.5 py-1 rounded border ${qUnitDisplay === 'sqft' ? 'bg-[#18181B] text-white border-[#18181B]' : 'border-[#D6D2C9]'}`}>sq.ft</button>
                <button type="button" onClick={() => setQUnitDisplay('sqm')} className={`px-2.5 py-1 rounded border ${qUnitDisplay === 'sqm' ? 'bg-[#18181B] text-white border-[#18181B]' : 'border-[#D6D2C9]'}`}>sq.m</button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setQEditId(null);
                  setQVersion(1);
                  if (qLines.length === 0) handleAddQuoteLine();
                  setShowQuoteBuilder((v) => !v);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#18181B] text-white text-xs font-medium rounded-md"
              >
                <Plus className="w-3.5 h-3.5" /> New VAT Quote
              </button>
            </div>

            {showQuoteBuilder && (
              <form onSubmit={handleSaveQuote} className="bg-white border border-[#B08D57] rounded-lg p-6 space-y-5 text-xs">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[#18181B]">
                    {qEditId ? `Revise Quote (creating v${qVersion + 1})` : 'Create Nepal 13% VAT Proforma Quote'}
                  </h2>
                  <button type="button" onClick={() => setShowQuoteBuilder(false)} className="text-[#6F6C66]">Close</button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input required placeholder="Customer Name *" value={qCustomerName} onChange={(e) => setQCustomerName(e.target.value)} className="px-3 py-2 border border-[#D6D2C9] rounded-md" />
                  <input placeholder="Phone *" value={qCustomerPhone} onChange={(e) => setQCustomerPhone(e.target.value)} className="px-3 py-2 border border-[#D6D2C9] rounded-md" />
                  <input placeholder="Company / Project" value={qCustomerCompany} onChange={(e) => setQCustomerCompany(e.target.value)} className="px-3 py-2 border border-[#D6D2C9] rounded-md" />
                  <input placeholder="Customer PAN / VAT No." value={qCustomerPanVat} onChange={(e) => setQCustomerPanVat(e.target.value)} className="px-3 py-2 font-mono border border-[#D6D2C9] rounded-md" />
                  <select value={qCustomerCity} onChange={(e) => setQCustomerCity(e.target.value)} className="px-3 py-2 border border-[#D6D2C9] rounded-md bg-white">
                    {NEPAL_DISTRICTS.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                  <label className="flex items-center gap-2 px-3 py-2 border border-[#D6D2C9] rounded-md">
                    <span className="text-[#6F6C66] whitespace-nowrap">Valid Days:</span>
                    <input type="number" min={1} value={qValidDays} onChange={(e) => setQValidDays(Number(e.target.value))} className="w-full font-mono outline-none" />
                  </label>
                </div>

                {shadeMismatchWarning && (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded text-amber-900 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    Shade Advisory: Multiple quarry lots selected for the same stone. Confirm physical vein match before dispatch.
                  </div>
                )}

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#18181B]">Line Items</span>
                    <button type="button" onClick={handleAddQuoteLine} className="text-[#B08D57] font-medium">+ Add Stone Line</button>
                  </div>
                  {qLines.map((li, idx) => {
                    const matchingLots = lots.filter((lt) => lt.productId === li.productId);
                    return (
                      <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                        <select
                          value={li.productId}
                          onChange={(e) => {
                            const p = products.find((x) => x.id === e.target.value);
                            if (!p) return;
                            const rate = estimateDefaultPriceNprPerSqft(p);
                            const next = [...qLines];
                            next[idx] = {
                              ...li,
                              productId: p.id,
                              productCode: p.productCode,
                              productName: p.productName,
                              unitPriceNpr: rate,
                              lineTotalNpr: Math.round(li.quantitySqft * rate),
                            };
                            setQLines(next);
                          }}
                          className="col-span-4 px-2 py-2 border border-[#D6D2C9] rounded bg-white"
                        >
                          {products.map((p) => <option key={p.id} value={p.id}>{p.productCode} — {p.productName}</option>)}
                        </select>
                        <select
                          value={li.lotCode || ''}
                          onChange={(e) => {
                            const next = [...qLines];
                            next[idx] = { ...li, lotCode: e.target.value || undefined };
                            setQLines(next);
                          }}
                          className="col-span-2 px-2 py-2 border border-[#D6D2C9] rounded bg-white"
                        >
                          <option value="">Any Lot</option>
                          {matchingLots.map((lt) => <option key={lt.id} value={lt.lotCode}>{lt.lotCode}</option>)}
                        </select>
                        <input
                          type="number"
                          min={1}
                          step={0.5}
                          value={li.quantitySqft}
                          onChange={(e) => {
                            const qty = Number(e.target.value);
                            const next = [...qLines];
                            next[idx] = { ...li, quantitySqft: qty, lineTotalNpr: Math.round(qty * li.unitPriceNpr) };
                            setQLines(next);
                          }}
                          placeholder="sq.ft"
                          className="col-span-2 px-2 py-2 font-mono border border-[#D6D2C9] rounded"
                        />
                        <input
                          type="number"
                          min={0}
                          value={li.unitPriceNpr}
                          onChange={(e) => {
                            const rate = Number(e.target.value);
                            const next = [...qLines];
                            next[idx] = { ...li, unitPriceNpr: rate, lineTotalNpr: Math.round(li.quantitySqft * rate) };
                            setQLines(next);
                          }}
                          placeholder="NPR/sq.ft"
                          className="col-span-2 px-2 py-2 font-mono border border-[#D6D2C9] rounded"
                        />
                        <div className="col-span-1 text-right font-mono tabular-nums text-[11px]">
                          {formatCurrency(li.lineTotalNpr)}
                        </div>
                        <button type="button" onClick={() => setQLines(qLines.filter((_, i) => i !== idx))} className="col-span-1 flex justify-center text-[#6F6C66] hover:text-red-700">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* Service charges & discount */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-[#E5E2DC]">
                  <div className="space-y-2">
                    <span className="font-semibold text-[#18181B]">Cutting, Polishing & Logistics Charges</span>
                    {qCharges.map((ch, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-2">
                        <input
                          value={ch.label}
                          onChange={(e) => {
                            const next = [...qCharges];
                            next[idx] = { ...ch, label: e.target.value };
                            setQCharges(next);
                          }}
                          className="col-span-8 px-2 py-1.5 border border-[#D6D2C9] rounded"
                        />
                        <input
                          type="number"
                          min={0}
                          value={ch.amountNpr}
                          onChange={(e) => {
                            const next = [...qCharges];
                            next[idx] = { ...ch, amountNpr: Number(e.target.value) };
                            setQCharges(next);
                          }}
                          className="col-span-4 px-2 py-1.5 font-mono border border-[#D6D2C9] rounded"
                        />
                      </div>
                    ))}
                    <label className="block pt-2">
                      <span className="text-[#52525B]">Overall Discount (NPR)</span>
                      <input type="number" min={0} value={qDiscountNpr} onChange={(e) => setQDiscountNpr(Number(e.target.value))} className="mt-1 w-full px-3 py-1.5 font-mono border border-[#D6D2C9] rounded" />
                      {discountPct > 10 && (
                        <span className="text-[11px] text-amber-700 block mt-1">
                          Manager Advisory: Discount exceeds 10% threshold ({discountPct.toFixed(1)}%).
                        </span>
                      )}
                    </label>
                  </div>

                  <div className="bg-[#F8F7F4] border border-[#E5E2DC] rounded-md p-4 space-y-1.5 font-mono tabular-nums">
                    <div className="flex justify-between"><span className="font-sans text-[#52525B]">Stone Subtotal</span><span>{formatCurrency(vatTotals.subtotalNpr)}</span></div>
                    <div className="flex justify-between"><span className="font-sans text-[#52525B]">Service Charges</span><span>{formatCurrency(chargesTotal)}</span></div>
                    {vatTotals.discountNpr > 0 && (
                      <div className="flex justify-between text-amber-800"><span className="font-sans">Discount</span><span>-{formatCurrency(vatTotals.discountNpr)}</span></div>
                    )}
                    <div className="flex justify-between"><span className="font-sans text-[#52525B]">Taxable Base</span><span>{formatCurrency(vatTotals.taxableAmountNpr)}</span></div>
                    <div className="flex justify-between"><span className="font-sans text-[#52525B]">Nepal VAT (13%)</span><span>{formatCurrency(vatTotals.vatAmountNpr)}</span></div>
                    <div className="flex justify-between pt-2 border-t border-[#D6D2C9] text-sm font-semibold text-[#18181B]">
                      <span className="font-sans">Grand Total</span>
                      <span>{formatCurrency(vatTotals.grandTotalNpr)}</span>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setShowQuoteBuilder(false)} className="px-4 py-2 border border-[#D6D2C9] rounded-md">Cancel</button>
                  <button type="submit" className="px-5 py-2 bg-[#18181B] text-white rounded-md font-medium">
                    Save Proforma VAT Quote
                  </button>
                </div>
              </form>
            )}

            <div className="bg-white border border-[#E5E2DC] rounded-lg overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F8F7F4] border-b border-[#E5E2DC] text-[#52525B]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Quote #</th>
                    <th className="py-3 px-4 font-medium">Customer</th>
                    <th className="py-3 px-4 font-medium">Area</th>
                    <th className="py-3 px-4 font-medium text-right">Grand Total (VAT)</th>
                    <th className="py-3 px-4 font-medium text-right">Balance Due</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F0EB]">
                  {quotes.length === 0 ? (
                    <tr><td colSpan={7} className="p-8 text-center text-[#6F6C66]">No quotes created yet. Build a Nepal 13% VAT proforma quote above.</td></tr>
                  ) : (
                    quotes.map((q) => {
                      const totalSqft = q.lineItems.reduce((s, li) => s + li.quantitySqft, 0);
                      const areaLabel = qUnitDisplay === 'sqm' ? `${(totalSqft / SQM_TO_SQFT).toFixed(1)} sq.m` : `${totalSqft.toFixed(0)} sq.ft`;
                      return (
                        <tr key={q.id} className="hover:bg-[#FAFAF8]">
                          <td className="py-3 px-4 font-mono font-medium">{q.quoteNumber} <span className="text-[#6F6C66]">v{q.version}</span></td>
                          <td className="py-3 px-4">
                            <p className="font-medium text-[#18181B]">{q.customerName}</p>
                            <p className="text-[#6F6C66]">Valid: {String(q.validUntil).slice(0, 10)}</p>
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums">{areaLabel}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-medium">{formatCurrency(q.grandTotalNpr)}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">{formatCurrency(q.balanceDueNpr)}</td>
                          <td className="py-3 px-4">{q.status}</td>
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-end gap-1.5">
                              <button type="button" onClick={() => handleDownloadQuotePdf(q)} className="p-1.5 border border-[#D6D2C9] rounded hover:bg-[#F2F0EB]" title="Download A4 VAT PDF">
                                <Download className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setPayModalQuote(q);
                                  setPayAmount(Math.round(q.balanceDueNpr * 0.5));
                                }}
                                className="px-2 py-1 border border-[#D6D2C9] rounded text-[11px]"
                              >
                                Deposit
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setQEditId(q.id);
                                  setQVersion(q.version);
                                  setQCustomerName(q.customerName);
                                  setQCustomerCompany(q.customerCompany || '');
                                  setQCustomerPhone(q.customerPhone);
                                  setQCustomerPanVat(q.customerPanVat || '');
                                  setQCustomerCity(q.customerCity || 'Kathmandu');
                                  setQLines(q.lineItems);
                                  setQCharges(q.serviceCharges);
                                  setQDiscountNpr(q.discountNpr);
                                  setShowQuoteBuilder(true);
                                }}
                                className="p-1.5 border border-[#D6D2C9] rounded hover:bg-[#F2F0EB]"
                                title="Create Revision"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              {q.status !== 'CONVERTED' && (
                                <button type="button" onClick={() => handleMarkQuoteWon(q)} className="px-2 py-1 bg-[#18181B] text-white rounded text-[11px]">
                                  Win
                                </button>
                              )}
                              <a
                                href={buildWhatsAppUrl(
                                  q.customerPhone,
                                  `Namaste ${q.customerName}, your Pietra Atelier Proforma VAT Quote ${q.quoteNumber} (Total ${formatCurrency(q.grandTotalNpr)} incl. 13% VAT) is ready.`,
                                )}
                                target="_blank"
                                rel="noreferrer"
                                className="p-1.5 border border-[#D6D2C9] rounded"
                                title="Share via WhatsApp"
                              >
                                <Share2 className="w-3.5 h-3.5 text-emerald-700" />
                              </a>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB: CUSTOMERS DIRECTORY */}
        {tab === 'customers' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form onSubmit={handleAddCustomer} className="lg:col-span-4 bg-white border border-[#E5E2DC] rounded-lg p-5 space-y-3 text-xs">
              <h2 className="text-sm font-semibold text-[#18181B]">Add Customer / Architect</h2>
              <input required placeholder="Full Name *" value={custName} onChange={(e) => setCustName(e.target.value)} className="w-full px-3 py-2 border border-[#D6D2C9] rounded" />
              <input placeholder="Firm / Company" value={custCompany} onChange={(e) => setCustCompany(e.target.value)} className="w-full px-3 py-2 border border-[#D6D2C9] rounded" />
              <select value={custType} onChange={(e) => setCustType(e.target.value as Customer['customerType'])} className="w-full px-3 py-2 border border-[#D6D2C9] rounded bg-white">
                {(['HOMEOWNER', 'ARCHITECT', 'CONTRACTOR', 'DEALER', 'BUILDER'] as Customer['customerType'][]).map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
              <input required placeholder="Phone *" value={custPhone} onChange={(e) => setCustPhone(e.target.value)} className="w-full px-3 py-2 border border-[#D6D2C9] rounded" />
              <select value={custCity} onChange={(e) => setCustCity(e.target.value)} className="w-full px-3 py-2 border border-[#D6D2C9] rounded bg-white">
                {NEPAL_DISTRICTS.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
              <input placeholder="PAN / VAT Number" value={custPanVat} onChange={(e) => setCustPanVat(e.target.value)} className="w-full px-3 py-2 font-mono border border-[#D6D2C9] rounded" />
              <input type="number" min={0} placeholder="Credit Limit (NPR)" value={custCredit} onChange={(e) => setCustCredit(Number(e.target.value))} className="w-full px-3 py-2 font-mono border border-[#D6D2C9] rounded" />
              <button type="submit" className="w-full py-2.5 bg-[#18181B] text-white font-medium rounded-md">Save Account</button>
            </form>

            <div className="lg:col-span-8 bg-white border border-[#E5E2DC] rounded-lg overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F8F7F4] border-b border-[#E5E2DC] text-[#52525B]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Name / Firm</th>
                    <th className="py-3 px-4 font-medium">Type</th>
                    <th className="py-3 px-4 font-medium">City & Phone</th>
                    <th className="py-3 px-4 font-medium">PAN/VAT</th>
                    <th className="py-3 px-4 font-medium text-right">Credit Limit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F0EB]">
                  {customers.length === 0 ? (
                    <tr><td colSpan={5} className="p-8 text-center text-[#6F6C66]">No customers added yet.</td></tr>
                  ) : customers.map((c) => (
                    <tr key={c.id}>
                      <td className="py-3 px-4"><p className="font-medium text-[#18181B]">{c.name}</p><p className="text-[#6F6C66]">{c.companyName || '—'}</p></td>
                      <td className="py-3 px-4 text-[#52525B]">{c.customerType}</td>
                      <td className="py-3 px-4">{c.city} · {c.phone}</td>
                      <td className="py-3 px-4 font-mono">{c.panVatNumber || '—'}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{formatCurrency(c.creditLimitNpr || 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB: FOLLOW-UPS */}
        {tab === 'followups' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form onSubmit={handleAddFollowUp} className="lg:col-span-4 bg-white border border-[#E5E2DC] rounded-lg p-5 space-y-3 text-xs">
              <h2 className="text-sm font-semibold text-[#18181B]">Schedule Follow-Up Task</h2>
              <input required placeholder="Task summary (e.g. Call regarding bookmatch approval)" value={fuTitle} onChange={(e) => setFuTitle(e.target.value)} className="w-full px-3 py-2 border border-[#D6D2C9] rounded" />
              <input placeholder="Client / Lead Label" value={fuEntityLabel} onChange={(e) => setFuEntityLabel(e.target.value)} className="w-full px-3 py-2 border border-[#D6D2C9] rounded" />
              <input type="date" value={fuDue} onChange={(e) => setFuDue(e.target.value)} className="w-full px-3 py-2 font-mono border border-[#D6D2C9] rounded" />
              <select value={fuPriority} onChange={(e) => setFuPriority(e.target.value as FollowUp['priority'])} className="w-full px-3 py-2 border border-[#D6D2C9] rounded bg-white">
                <option value="HIGH">High Priority</option>
                <option value="MEDIUM">Medium Priority</option>
                <option value="LOW">Low Priority</option>
              </select>
              <button type="submit" className="w-full py-2.5 bg-[#18181B] text-white font-medium rounded-md">Add Reminder</button>
            </form>

            <div className="lg:col-span-8 space-y-3">
              <div className="flex gap-1 p-1 bg-[#EFECE6] rounded-lg w-fit text-xs">
                {(['all', 'overdue', 'today', 'upcoming'] as const).map((f) => (
                  <button key={f} type="button" onClick={() => setFuFilter(f)} className={`px-3 py-1.5 rounded capitalize ${fuFilter === f ? 'bg-white text-[#18181B] shadow-sm' : 'text-[#52525B]'}`}>
                    {f}
                  </button>
                ))}
              </div>
              <div className="bg-white border border-[#E5E2DC] rounded-lg divide-y divide-[#F2F0EB]">
                {filteredFollowUps.length === 0 ? (
                  <p className="p-8 text-center text-xs text-[#6F6C66]">No follow-ups in this view.</p>
                ) : filteredFollowUps.map((f) => (
                  <div key={f.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-medium text-[#18181B]">{f.title}</p>
                      <p className="text-[#6F6C66] mt-0.5">{f.entityLabel} · Due {f.dueDate} · {f.priority}</p>
                    </div>
                    {f.status === 'PENDING' ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await saveFollowUp({ ...f, status: 'COMPLETED', completedAt: new Date().toISOString() }, false);
                          await loadAll();
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 border border-[#D6D2C9] rounded hover:bg-[#F2F0EB]"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" /> Done
                      </button>
                    ) : (
                      <span className="text-emerald-700 font-medium">Completed</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB: SAMPLE DISPATCHES */}
        {tab === 'samples' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form onSubmit={handleAddSampleDispatch} className="lg:col-span-4 bg-white border border-[#E5E2DC] rounded-lg p-5 space-y-3 text-xs">
              <h2 className="text-sm font-semibold text-[#18181B]">Log Physical Sample Dispatch</h2>
              <select value={smpProductId} onChange={(e) => setSmpProductId(e.target.value)} className="w-full px-3 py-2 border border-[#D6D2C9] rounded bg-white">
                {products.map((p) => <option key={p.id} value={p.id}>{p.productName}</option>)}
              </select>
              <input required placeholder="Architect / Client Name *" value={smpRecipient} onChange={(e) => setSmpRecipient(e.target.value)} className="w-full px-3 py-2 border border-[#D6D2C9] rounded" />
              <input placeholder="Studio / Firm" value={smpCompany} onChange={(e) => setSmpCompany(e.target.value)} className="w-full px-3 py-2 border border-[#D6D2C9] rounded" />
              <input placeholder="Phone" value={smpPhone} onChange={(e) => setSmpPhone(e.target.value)} className="w-full px-3 py-2 border border-[#D6D2C9] rounded" />
              <input placeholder="Sample Size" value={smpSize} onChange={(e) => setSmpSize(e.target.value)} className="w-full px-3 py-2 border border-[#D6D2C9] rounded" />
              <label className="block">
                <span className="text-[#52525B]">Expected Return Date</span>
                <input type="date" value={smpReturnDate} onChange={(e) => setSmpReturnDate(e.target.value)} className="mt-1 w-full px-3 py-2 font-mono border border-[#D6D2C9] rounded" />
              </label>
              <button type="submit" className="w-full py-2.5 bg-[#18181B] text-white font-medium rounded-md">Dispatch Sample Kit</button>
            </form>

            <div className="lg:col-span-8 bg-white border border-[#E5E2DC] rounded-lg overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F8F7F4] border-b border-[#E5E2DC] text-[#52525B]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Sample #</th>
                    <th className="py-3 px-4 font-medium">Stone & Size</th>
                    <th className="py-3 px-4 font-medium">Recipient</th>
                    <th className="py-3 px-4 font-medium">Return Due</th>
                    <th className="py-3 px-4 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F0EB]">
                  {samples.length === 0 ? (
                    <tr><td colSpan={5} className="p-8 text-center text-[#6F6C66]">No sample kits dispatched yet.</td></tr>
                  ) : samples.map((s) => {
                    const isOverdue = s.status === 'OUT' && s.expectedReturnDate < todayIso;
                    return (
                      <tr key={s.id}>
                        <td className="py-3 px-4 font-mono">{s.sampleCode}</td>
                        <td className="py-3 px-4"><p className="font-medium text-[#18181B]">{s.productName}</p><p className="text-[#6F6C66]">{s.sizeLabel}</p></td>
                        <td className="py-3 px-4">{s.recipientName} <span className="text-[#6F6C66]">{s.recipientCompany ? `(${s.recipientCompany})` : ''}</span></td>
                        <td className={`py-3 px-4 font-mono ${isOverdue ? 'text-red-700 font-semibold' : ''}`}>{s.expectedReturnDate} {isOverdue ? '(Overdue)' : ''}</td>
                        <td className="py-3 px-4 text-right">
                          {s.status === 'OUT' ? (
                            <button
                              type="button"
                              onClick={async () => {
                                await saveSampleDispatch({ ...s, status: 'RETURNED', returnedDate: todayIso }, false);
                                await loadAll();
                              }}
                              className="px-2.5 py-1 border border-[#D6D2C9] rounded hover:bg-[#F2F0EB]"
                            >
                              Mark Returned
                            </button>
                          ) : (
                            <span className="text-emerald-700">{s.status}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* Deposit / Advance Payment Modal */}
      {payModalQuote && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleRecordPayment} className="bg-white border border-[#E5E2DC] rounded-lg max-w-sm w-full p-6 space-y-4 text-xs">
            <h3 className="text-sm font-semibold text-[#18181B]">Record Advance Payment ({payModalQuote.quoteNumber})</h3>
            <p className="text-[#52525B]">Balance due: <strong className="font-mono text-[#18181B]">{formatCurrency(payModalQuote.balanceDueNpr)}</strong></p>
            <input type="number" required min={1} value={payAmount} onChange={(e) => setPayAmount(Number(e.target.value))} className="w-full px-3 py-2 font-mono border border-[#D6D2C9] rounded" />
            <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as QuotePayment['method'])} className="w-full px-3 py-2 border border-[#D6D2C9] rounded bg-white">
              <option value="ESEWA">eSewa</option>
              <option value="KHALTI">Khalti</option>
              <option value="BANK_TRANSFER">Bank Transfer / ConnectIPS</option>
              <option value="CHEQUE">Cheque</option>
              <option value="CASH">Cash</option>
            </select>
            <input placeholder="Transaction / Cheque Ref" value={payRef} onChange={(e) => setPayRef(e.target.value)} className="w-full px-3 py-2 border border-[#D6D2C9] rounded" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPayModalQuote(null)} className="px-4 py-2 border border-[#D6D2C9] rounded">Cancel</button>
              <button type="submit" className="px-4 py-2 bg-[#18181B] text-white rounded">Record Payment</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
