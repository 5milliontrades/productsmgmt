import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  AlertTriangle,
  Boxes,
  Plus,
  QrCode,
  Sparkles,
  X,
} from 'lucide-react';
import {
  fetchInventoryLots,
  fetchStockMovements,
  recordStockMovement,
  saveInventoryLot,
  seedStarterInventoryLotsIfEmpty,
} from '../lib/erpRepo.ts';
import {
  NEPAL_CUSTOMS_PORTS,
  NEPAL_HS_CODES,
  NEPAL_WAREHOUSES,
  agingBucket,
  computeNepalLandedCost,
  daysSince,
  formatCurrency,
  slabAreaSqft,
} from '../shared/nepalUtils.ts';
import type { InventoryLot, LotStatus, Product, StockMovement } from '../shared/types.ts';

interface Props {
  products: Product[];
  actorUid: string;
  actorEmail: string;
}

const LOT_STATUSES: LotStatus[] = [
  'AVAILABLE',
  'RESERVED',
  'DISPATCHED',
  'SAMPLE_CUT',
  'DAMAGED',
  'ON_HOLD',
];

export const InventoryLotsPanel: React.FC<Props> = ({ products, actorUid, actorEmail }) => {
  const [lots, setLots] = useState<InventoryLot[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [warehouseFilter, setWarehouseFilter] = useState('ALL');
  const [message, setMessage] = useState<string | null>(null);
  const [exportingQr, setExportingQr] = useState(false);

  // Add lot modal
  const [showAdd, setShowAdd] = useState(false);
  const [formProductId, setFormProductId] = useState(products[0]?.id || '');
  const [formLotCode, setFormLotCode] = useState('');
  const [formWarehouse, setFormWarehouse] = useState<string>(NEPAL_WAREHOUSES[0]);
  const [formBin, setFormBin] = useState('Rack A-01');
  const [formSlabs, setFormSlabs] = useState(12);
  const [formLengthMm, setFormLengthMm] = useState(3000);
  const [formWidthMm, setFormWidthMm] = useState(1800);
  const [formThicknessMm, setFormThicknessMm] = useState(20);
  const [formHsCode, setFormHsCode] = useState('2515.12.20');
  const [formPort, setFormPort] = useState<string>(NEPAL_CUSTOMS_PORTS[0]);
  const [formCifNpr, setFormCifNpr] = useState(850000);
  const [formFreightNpr, setFormFreightNpr] = useState(95000);
  const [formShade, setFormShade] = useState('SHADE-A1');

  // Stock action modal (Adjust / Damage / Transfer)
  const [actionLot, setActionLot] = useState<InventoryLot | null>(null);
  const [actionType, setActionType] = useState<'ADJUSTMENT' | 'DAMAGE' | 'TRANSFER' | 'RESERVE'>('ADJUSTMENT');
  const [actionSlabs, setActionSlabs] = useState(1);
  const [actionTargetWarehouse, setActionTargetWarehouse] = useState<string>(NEPAL_WAREHOUSES[1]);
  const [actionReason, setActionReason] = useState('');

  const reload = async () => {
    setLoading(true);
    try {
      const [lotRows, movRows] = await Promise.all([
        fetchInventoryLots(),
        fetchStockMovements().catch(() => []),
      ]);
      setLots(lotRows);
      setMovements(movRows);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reload();
  }, []);

  const filteredLots = useMemo(
    () => (warehouseFilter === 'ALL' ? lots : lots.filter((l) => l.warehouse === warehouseFilter)),
    [lots, warehouseFilter],
  );

  const totals = useMemo(() => {
    const totalSqft = filteredLots.reduce((s, l) => s + (l.availableSqft || 0), 0);
    const totalSlabs = filteredLots.reduce((s, l) => s + (l.availableSlabs || 0), 0);
    const lowStock = filteredLots.filter((l) => l.availableSqft <= (l.reorderThresholdSqft || 350)).length;
    return { totalSqft: Math.round(totalSqft), totalSlabs, lowStock };
  }, [filteredLots]);

  const handleSeedLots = async () => {
    const ok = await seedStarterInventoryLotsIfEmpty(products, actorUid);
    setMessage(ok ? 'Seeded 5 starter Nepal warehouse lots.' : 'Inventory lots already exist.');
    await reload();
  };

  const handleCreateLot = async (e: React.FormEvent) => {
    e.preventDefault();
    const product = products.find((p) => p.id === formProductId) || products[0];
    if (!product) return;

    const perSlab = slabAreaSqft(formLengthMm, formWidthMm);
    const totalSqft = Number((perSlab * formSlabs).toFixed(1));
    const landed = computeNepalLandedCost({
      cifValueNpr: formCifNpr,
      hsCode: formHsCode,
      freightNpr: formFreightNpr,
      insuranceNpr: Math.round(formCifNpr * 0.01),
      clearingChargesNpr: 22000,
      totalSqft,
    });
    const id = `lot-${Date.now().toString(36)}`;
    const code = formLotCode.trim() || `LOT-2083-${Math.floor(100 + Math.random() * 900)}`;
    const newLot: Omit<InventoryLot, 'createdAt' | 'updatedAt'> = {
      id,
      lotCode: code,
      productId: product.id,
      productCode: product.productCode,
      productName: product.productName,
      warehouse: formWarehouse,
      binLocation: formBin,
      slabCount: formSlabs,
      availableSlabs: formSlabs,
      reservedSlabs: 0,
      totalSqft,
      availableSqft: totalSqft,
      lengthMm: formLengthMm,
      widthMm: formWidthMm,
      thicknessMm: formThicknessMm,
      shadeGroup: formShade,
      grade: product.grade || 'First Selection (A)',
      status: 'AVAILABLE',
      hsCode: formHsCode,
      customsPort: formPort,
      cifValueNpr: formCifNpr,
      customsDutyNpr: landed.customsDutyNpr,
      freightClearingNpr: formFreightNpr + 22000,
      landedCostPerSqftNpr: landed.costPerSqftNpr,
      reorderThresholdSqft: 350,
      receivedDate: new Date().toISOString(),
      supplierName: product.originDetails?.manufacturer || product.brandName || 'Regional Quarry',
      updatedBy: actorUid,
    };

    await saveInventoryLot(newLot, true);
    await recordStockMovement({
      id: `mov-${Date.now().toString(36)}`,
      lotId: id,
      lotCode: code,
      productId: product.id,
      productName: product.productName,
      movementType: 'INTAKE',
      sqftDelta: totalSqft,
      slabDelta: formSlabs,
      warehouseTo: formWarehouse,
      reason: `Lot intake via ${formPort}`,
      financialImpactNpr: landed.totalLandedNpr,
      actorUid,
      actorEmail,
    });
    setShowAdd(false);
    setFormLotCode('');
    setMessage(`Added lot ${code} (${totalSqft} sq.ft).`);
    await reload();
  };

  const handleLotAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionLot) return;
    const perSlab = slabAreaSqft(actionLot.lengthMm, actionLot.widthMm);
    const sqftChange = Number((perSlab * actionSlabs).toFixed(1));

    let nextAvailSlabs = actionLot.availableSlabs;
    let nextReservedSlabs = actionLot.reservedSlabs;
    let nextWarehouse = actionLot.warehouse;
    let nextStatus: LotStatus = actionLot.status;

    if (actionType === 'DAMAGE') {
      nextAvailSlabs = Math.max(0, nextAvailSlabs - actionSlabs);
      if (nextAvailSlabs === 0) nextStatus = 'DAMAGED';
    } else if (actionType === 'RESERVE') {
      const move = Math.min(nextAvailSlabs, actionSlabs);
      nextAvailSlabs -= move;
      nextReservedSlabs += move;
      if (nextAvailSlabs === 0) nextStatus = 'RESERVED';
    } else if (actionType === 'TRANSFER') {
      nextWarehouse = actionTargetWarehouse;
    } else {
      nextAvailSlabs = Math.max(0, nextAvailSlabs + actionSlabs);
    }

    const updatedLot: Omit<InventoryLot, 'createdAt' | 'updatedAt'> = {
      ...actionLot,
      availableSlabs: nextAvailSlabs,
      reservedSlabs: nextReservedSlabs,
      availableSqft: Number((nextAvailSlabs * perSlab).toFixed(1)),
      warehouse: nextWarehouse,
      status: nextStatus,
      updatedBy: actorUid,
    };

    await saveInventoryLot(updatedLot, false);
    await recordStockMovement({
      id: `mov-${Date.now().toString(36)}`,
      lotId: actionLot.id,
      lotCode: actionLot.lotCode,
      productId: actionLot.productId,
      productName: actionLot.productName,
      movementType: actionType,
      sqftDelta: actionType === 'DAMAGE' ? -sqftChange : actionType === 'ADJUSTMENT' ? sqftChange : 0,
      slabDelta: actionType === 'DAMAGE' ? -actionSlabs : actionType === 'ADJUSTMENT' ? actionSlabs : 0,
      warehouseFrom: actionLot.warehouse,
      warehouseTo: actionType === 'TRANSFER' ? actionTargetWarehouse : actionLot.warehouse,
      reason: actionReason || `${actionType} logged from admin console`,
      financialImpactNpr:
        actionType === 'DAMAGE'
          ? Math.round(sqftChange * (actionLot.landedCostPerSqftNpr || 600))
          : 0,
      actorUid,
      actorEmail,
    });

    setActionLot(null);
    setActionReason('');
    setMessage(`Logged ${actionType} on ${actionLot.lotCode}.`);
    await reload();
  };

  const handleStatusChange = async (lot: InventoryLot, nextStatus: LotStatus) => {
    const { createdAt: _c, updatedAt: _u, ...rest } = lot;
    await saveInventoryLot({ ...rest, status: nextStatus, updatedBy: actorUid }, false);
    setLots((prev) => prev.map((l) => (l.id === lot.id ? { ...l, status: nextStatus } : l)));
  };

  const handleExportQrSheet = async () => {
    if (filteredLots.length === 0) return;
    setExportingQr(true);
    try {
      const resp = await fetch('/api/v1/exports/qr-sheet-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: filteredLots.map((l) => ({
            code: l.lotCode,
            name: l.productName,
            subtitle: `${l.warehouse} · ${l.binLocation} · ${l.availableSlabs} slabs`,
            slug: products.find((p) => p.id === l.productId)?.slug || l.productCode,
          })),
        }),
      });
      if (!resp.ok) throw new Error('Failed to build QR label sheet.');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pietra-rack-qr-labels.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      setMessage('A4 3×6 rack QR label sheet downloaded.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'QR sheet failed.');
    } finally {
      setExportingQr(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold">Inventory Lots & Slab Bundles</h2>
          <p className="text-xs text-[#6F6C66]">
            Multi-warehouse rack tracking, Nepal HS landed cost, shade groups, and movement audit trail.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={warehouseFilter}
            onChange={(e) => setWarehouseFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-white border border-[#D6D2C9] rounded-md"
          >
            <option value="ALL">All Warehouses ({lots.length})</option>
            {NEPAL_WAREHOUSES.map((w) => (
              <option key={w} value={w}>{w}</option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleExportQrSheet}
            disabled={exportingQr || filteredLots.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs bg-white border border-[#D6D2C9] rounded-md hover:bg-[#F2F0EB] disabled:opacity-50"
          >
            <QrCode className="w-3.5 h-3.5" />
            {exportingQr ? 'Building...' : 'Print QR Labels'}
          </button>

          {lots.length === 0 && (
            <button
              type="button"
              onClick={handleSeedLots}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs bg-white border border-[#B08D57] text-[#18181B] rounded-md"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#B08D57]" /> Seed Starter Lots
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#18181B] text-white rounded-md"
          >
            <Plus className="w-3.5 h-3.5" /> Add Lot
          </button>
        </div>
      </div>

      {message && (
        <div className="px-4 py-2.5 bg-white border border-[#E5E2DC] rounded-md text-xs flex justify-between items-center">
          <span>{message}</span>
          <button type="button" onClick={() => setMessage(null)} className="text-[#6F6C66]">Dismiss</button>
        </div>
      )}

      <div className="grid grid-cols-3 gap-3">
        <div className="bg-white border border-[#E5E2DC] rounded-md p-4">
          <p className="text-[11px] uppercase tracking-wider text-[#6F6C66]">Available Slabs</p>
          <p className="text-2xl font-semibold tabular-nums mt-1">{totals.totalSlabs}</p>
        </div>
        <div className="bg-white border border-[#E5E2DC] rounded-md p-4">
          <p className="text-[11px] uppercase tracking-wider text-[#6F6C66]">Available Area</p>
          <p className="text-2xl font-semibold tabular-nums mt-1">{totals.totalSqft.toLocaleString()} sq.ft</p>
        </div>
        <div className="bg-white border border-[#E5E2DC] rounded-md p-4">
          <p className="text-[11px] uppercase tracking-wider text-[#6F6C66]">Low-Stock Alerts</p>
          <p className={`text-2xl font-semibold tabular-nums mt-1 ${totals.lowStock > 0 ? 'text-red-700' : ''}`}>
            {totals.lowStock}
          </p>
        </div>
      </div>

      <div className="bg-white border border-[#E5E2DC] rounded-md overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-xs text-[#6F6C66]">Loading warehouse lots...</div>
        ) : filteredLots.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Boxes className="w-7 h-7 mx-auto text-[#A19D94]" />
            <p className="text-sm font-medium">No lots recorded yet</p>
            <p className="text-xs text-[#6F6C66]">Add a slab lot or seed 5 starter Nepal warehouse lots to begin tracking.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F2F0EB] text-[#52525B] uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="text-left px-4 py-2.5">Lot / Shade</th>
                  <th className="text-left px-4 py-2.5">Stone</th>
                  <th className="text-left px-4 py-2.5">Warehouse / Bin</th>
                  <th className="text-right px-4 py-2.5">Slabs</th>
                  <th className="text-right px-4 py-2.5">Avail sq.ft</th>
                  <th className="text-right px-4 py-2.5">Landed/sq.ft</th>
                  <th className="text-left px-4 py-2.5">Age</th>
                  <th className="text-left px-4 py-2.5">Status</th>
                  <th className="text-right px-4 py-2.5">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6]">
                {filteredLots.map((lot) => {
                  const isLow = lot.availableSqft <= (lot.reorderThresholdSqft || 350);
                  const age = daysSince(lot.receivedDate);
                  return (
                    <tr key={lot.id} className="hover:bg-[#FAF9F6]">
                      <td className="px-4 py-2.5">
                        <div className="font-mono font-medium">{lot.lotCode}</div>
                        <div className="text-[10px] text-[#6F6C66]">{lot.shadeGroup || 'Standard'} · HS {lot.hsCode || '—'}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium">{lot.productName}</div>
                        <div className="text-[10px] text-[#6F6C66]">{lot.lengthMm}×{lot.widthMm}×{lot.thicknessMm}mm</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div>{lot.warehouse}</div>
                        <div className="text-[10px] text-[#6F6C66]">{lot.binLocation}</div>
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">
                        {lot.availableSlabs} / {lot.slabCount}
                        {lot.reservedSlabs > 0 && <div className="text-[10px] text-[#B08D57]">{lot.reservedSlabs} res.</div>}
                      </td>
                      <td className={`px-4 py-2.5 text-right tabular-nums font-medium ${isLow ? 'text-red-700' : ''}`}>
                        {lot.availableSqft}
                        {isLow && <AlertTriangle className="w-3 h-3 inline ml-1" />}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">
                        {formatCurrency(lot.landedCostPerSqftNpr || 0, 'NPR')}
                      </td>
                      <td className="px-4 py-2.5 tabular-nums text-[#52525B]">
                        {age}d <span className="text-[10px]">({agingBucket(age)})</span>
                      </td>
                      <td className="px-4 py-2.5">
                        <select
                          value={lot.status}
                          onChange={(e) => handleStatusChange(lot, e.target.value as LotStatus)}
                          className="text-[11px] border border-[#D6D2C9] rounded px-1.5 py-1 bg-white"
                        >
                          {LOT_STATUSES.map((st) => (
                            <option key={st} value={st}>{st}</option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setActionLot(lot);
                            setActionType('ADJUSTMENT');
                            setActionSlabs(1);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] border border-[#D6D2C9] rounded hover:bg-[#F2F0EB]"
                        >
                          <ArrowLeftRight className="w-3 h-3" /> Move / Adjust
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Recent Stock Movements */}
      {movements.length > 0 && (
        <div className="bg-white border border-[#E5E2DC] rounded-md p-5">
          <h3 className="font-display text-lg font-semibold mb-2">Recent Stock Movements</h3>
          <div className="divide-y divide-[#EFECE6] max-h-56 overflow-y-auto text-xs">
            {movements.slice(0, 15).map((m) => (
              <div key={m.id} className="py-2 flex flex-wrap justify-between gap-2">
                <div>
                  <span className="font-mono font-medium mr-2">{m.lotCode}</span>
                  <span className="text-[#B08D57] font-medium mr-2">{m.movementType}</span>
                  <span className="text-[#52525B]">{m.reason}</span>
                </div>
                <span className="tabular-nums text-[#52525B]">
                  {m.slabDelta !== 0 ? `${m.slabDelta > 0 ? '+' : ''}${m.slabDelta} slabs (${m.sqftDelta} sq.ft)` : `${m.warehouseFrom} → ${m.warehouseTo}`}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add Lot Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form onSubmit={handleCreateLot} className="bg-white border border-[#E5E2DC] rounded-md max-w-lg w-full p-6 space-y-3 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E5E2DC] pb-3">
              <h3 className="font-display text-xl font-semibold">Receive New Slab Lot</h3>
              <button type="button" onClick={() => setShowAdd(false)}><X className="w-4 h-4" /></button>
            </div>
            <label className="block text-xs">
              <span className="text-[#52525B]">Stone Product</span>
              <select
                value={formProductId}
                onChange={(e) => setFormProductId(e.target.value)}
                className="w-full mt-1 px-3 py-2 border border-[#D6D2C9] rounded-md bg-white"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>{p.productCode} — {p.productName}</option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label>
                <span className="text-[#52525B]">Lot Code</span>
                <input value={formLotCode} onChange={(e) => setFormLotCode(e.target.value)} placeholder="Auto if empty" className="w-full mt-1 px-3 py-2 border border-[#D6D2C9] rounded-md" />
              </label>
              <label>
                <span className="text-[#52525B]">Shade Group</span>
                <input value={formShade} onChange={(e) => setFormShade(e.target.value)} className="w-full mt-1 px-3 py-2 border border-[#D6D2C9] rounded-md" />
              </label>
              <label>
                <span className="text-[#52525B]">Warehouse</span>
                <select value={formWarehouse} onChange={(e) => setFormWarehouse(e.target.value)} className="w-full mt-1 px-3 py-2 border border-[#D6D2C9] rounded-md bg-white">
                  {NEPAL_WAREHOUSES.map((w) => <option key={w} value={w}>{w}</option>)}
                </select>
              </label>
              <label>
                <span className="text-[#52525B]">Rack / Bin</span>
                <input value={formBin} onChange={(e) => setFormBin(e.target.value)} className="w-full mt-1 px-3 py-2 border border-[#D6D2C9] rounded-md" />
              </label>
              <label>
                <span className="text-[#52525B]">Slab Count</span>
                <input type="number" min={1} value={formSlabs} onChange={(e) => setFormSlabs(Number(e.target.value))} className="w-full mt-1 px-3 py-2 border border-[#D6D2C9] rounded-md" />
              </label>
              <label>
                <span className="text-[#52525B]">Thickness (mm)</span>
                <input type="number" min={10} value={formThicknessMm} onChange={(e) => setFormThicknessMm(Number(e.target.value))} className="w-full mt-1 px-3 py-2 border border-[#D6D2C9] rounded-md" />
              </label>
              <label>
                <span className="text-[#52525B]">Length (mm)</span>
                <input type="number" min={300} value={formLengthMm} onChange={(e) => setFormLengthMm(Number(e.target.value))} className="w-full mt-1 px-3 py-2 border border-[#D6D2C9] rounded-md" />
              </label>
              <label>
                <span className="text-[#52525B]">Width (mm)</span>
                <input type="number" min={300} value={formWidthMm} onChange={(e) => setFormWidthMm(Number(e.target.value))} className="w-full mt-1 px-3 py-2 border border-[#D6D2C9] rounded-md" />
              </label>
              <label>
                <span className="text-[#52525B]">HS Code</span>
                <select value={formHsCode} onChange={(e) => setFormHsCode(e.target.value)} className="w-full mt-1 px-3 py-2 border border-[#D6D2C9] rounded-md bg-white">
                  {NEPAL_HS_CODES.map((h) => <option key={h.code} value={h.code}>{h.code} ({h.dutyPercent}%)</option>)}
                </select>
              </label>
              <label>
                <span className="text-[#52525B]">Customs Port</span>
                <select value={formPort} onChange={(e) => setFormPort(e.target.value)} className="w-full mt-1 px-3 py-2 border border-[#D6D2C9] rounded-md bg-white">
                  {NEPAL_CUSTOMS_PORTS.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              </label>
              <label>
                <span className="text-[#52525B]">CIF Value (NPR)</span>
                <input type="number" min={0} value={formCifNpr} onChange={(e) => setFormCifNpr(Number(e.target.value))} className="w-full mt-1 px-3 py-2 border border-[#D6D2C9] rounded-md" />
              </label>
              <label>
                <span className="text-[#52525B]">Freight (NPR)</span>
                <input type="number" min={0} value={formFreightNpr} onChange={(e) => setFormFreightNpr(Number(e.target.value))} className="w-full mt-1 px-3 py-2 border border-[#D6D2C9] rounded-md" />
              </label>
            </div>
            <div className="pt-2 flex justify-end gap-2">
              <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 text-xs border border-[#D6D2C9] rounded-md">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs bg-[#18181B] text-white rounded-md">Save Lot</button>
            </div>
          </form>
        </div>
      )}

      {/* Adjust / Transfer / Damage Modal */}
      {actionLot && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form onSubmit={handleLotAction} className="bg-white border border-[#E5E2DC] rounded-md max-w-md w-full p-6 space-y-3">
            <div className="flex items-center justify-between border-b border-[#E5E2DC] pb-3">
              <h3 className="font-display text-xl font-semibold">{actionLot.lotCode}</h3>
              <button type="button" onClick={() => setActionLot(null)}><X className="w-4 h-4" /></button>
            </div>
            <label className="block text-xs">
              <span className="text-[#52525B]">Movement Type</span>
              <select
                value={actionType}
                onChange={(e) => setActionType(e.target.value as typeof actionType)}
                className="w-full mt-1 px-3 py-2 border border-[#D6D2C9] rounded-md bg-white"
              >
                <option value="ADJUSTMENT">Add / Restock Slabs</option>
                <option value="RESERVE">Reserve Slabs for Client</option>
                <option value="TRANSFER">Inter-Warehouse Transfer</option>
                <option value="DAMAGE">Damage / Breakage Write-Off</option>
              </select>
            </label>
            {actionType === 'TRANSFER' ? (
              <label className="block text-xs">
                <span className="text-[#52525B]">Destination Warehouse</span>
                <select
                  value={actionTargetWarehouse}
                  onChange={(e) => setActionTargetWarehouse(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-[#D6D2C9] rounded-md bg-white"
                >
                  {NEPAL_WAREHOUSES.map((w) => <option key={w} value={w}>{w}</option>)}
                </select>
              </label>
            ) : (
              <label className="block text-xs">
                <span className="text-[#52525B]">Slab Count</span>
                <input
                  type="number"
                  min={1}
                  value={actionSlabs}
                  onChange={(e) => setActionSlabs(Number(e.target.value))}
                  className="w-full mt-1 px-3 py-2 border border-[#D6D2C9] rounded-md"
                />
              </label>
            )}
            <label className="block text-xs">
              <span className="text-[#52525B]">Reason / Note</span>
              <input
                required
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                placeholder="e.g. Corner crack during unloading / Client booking"
                className="w-full mt-1 px-3 py-2 border border-[#D6D2C9] rounded-md"
              />
            </label>
            <div className="pt-2 flex justify-end gap-2">
              <button type="button" onClick={() => setActionLot(null)} className="px-4 py-2 text-xs border border-[#D6D2C9] rounded-md">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs bg-[#18181B] text-white rounded-md">Confirm Movement</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
