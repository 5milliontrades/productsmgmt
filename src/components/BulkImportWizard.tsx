import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  AlertCircle,
} from 'lucide-react';
import { auth } from '../lib/firebase.ts';
import { bulkUpsertProducts, saveCustomer, saveInventoryLot } from '../lib/erpRepo.ts';
import { NEPAL_WAREHOUSES, computeNepalLandedCost, slabAreaSqft } from '../shared/nepalUtils.ts';
import type { MaterialType, OriginType, Product, ProductStatus } from '../shared/types.ts';

interface Props {
  products: Product[];
  actorUid: string;
  onChanged: () => void;
}

interface ValidationResult {
  headers: string[];
  totalRows: number;
  validCount: number;
  errorCount: number;
  validRows: Record<string, string>[];
  errors: { row: number; message: string; raw: Record<string, string> }[];
}

export const BulkImportWizard: React.FC<Props> = ({ products, actorUid, onChanged }) => {
  const [mode, setMode] = useState<'products' | 'lots' | 'customers'>('products');
  const [file, setFile] = useState<File | null>(null);
  const [validating, setValidating] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [validation, setValidation] = useState<ValidationResult | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Bulk status / quick actions
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState<ProductStatus>('PUBLISHED');
  const [applyingBulk, setApplyingBulk] = useState(false);

  const handleValidate = async () => {
    if (!file) return;
    setValidating(true);
    setStatusMsg(null);
    setValidation(null);
    try {
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
      const fd = new FormData();
      fd.append('file', file);
      fd.append('mode', mode);

      const resp = await fetch('/api/v1/imports/validate', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Validation failed.');
      setValidation(data as ValidationResult);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to validate upload.');
    } finally {
      setValidating(false);
    }
  };

  const handleDownloadErrorsCsv = () => {
    if (!validation || validation.errors.length === 0) return;
    const csv = [
      'Row,Error,RawData',
      ...validation.errors.map(
        (e) => `${e.row},"${e.message.replace(/"/g, '""')}","${JSON.stringify(e.raw).replace(/"/g, '""')}"`,
      ),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `import-errors-${mode}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCommit = async () => {
    if (!validation || validation.validRows.length === 0) return;
    setCommitting(true);
    setStatusMsg(null);
    try {
      if (mode === 'products') {
        const upserts: Omit<Product, 'createdAt' | 'updatedAt'>[] = validation.validRows.map((r) => {
          const code = (r.productCode || '').toUpperCase();
          const name = r.productName || code;
          const slug = `${name}-${code}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
          const origin: OriginType =
            r.originType === 'OWN_MANUFACTURED' || r.originType === 'THIRD_PARTY'
              ? r.originType
              : 'IMPORTED';
          const mat = (r.materialType || 'Marble') as MaterialType;
          return {
            id: `prod-imp-${code.toLowerCase()}`,
            productCode: code,
            productName: name,
            slug,
            categoryId: 'cat-imported',
            categoryName: r.categoryName || 'Italian & European Marble',
            materialType: mat,
            colour: r.colour || 'White',
            surfaceFinish: r.surfaceFinish || 'Polished',
            lengthMm: Number(r.lengthMm) || 3000,
            widthMm: Number(r.widthMm) || 1800,
            thicknessMm: Number(r.thicknessMm) || 20,
            usage: r.usage || 'Flooring, Wall Cladding',
            originType: origin,
            originDetails: { countryOfOrigin: r.countryOfOrigin || 'India' },
            status: 'DRAFT',
            isPublic: false,
            isFeatured: false,
            images: [],
            mainImageUrl: '',
            createdBy: actorUid,
          };
        });
        const count = await bulkUpsertProducts(upserts);
        setStatusMsg(`Successfully imported ${count} draft products into Firestore.`);
      } else if (mode === 'lots') {
        let count = 0;
        for (const r of validation.validRows) {
          const slabs = Number(r.slabCount) || 10;
          const lMm = Number(r.lengthMm) || 3000;
          const wMm = Number(r.widthMm) || 1800;
          const totalSqft = Number((slabAreaSqft(lMm, wMm) * slabs).toFixed(1));
          const cif = Number(r.cifValueNpr) || 500000;
          const hs = r.hsCode || '2515.12.20';
          const landed = computeNepalLandedCost({
            cifValueNpr: cif,
            hsCode: hs,
            freightNpr: 60000,
            insuranceNpr: Math.round(cif * 0.01),
            clearingChargesNpr: 20000,
            totalSqft,
          });
          const lotCode = r.lotCode || `LOT-IMP-${Date.now().toString(36).slice(-4)}`;
          await saveInventoryLot(
            {
              id: `lot-imp-${lotCode.toLowerCase().replace(/[^a-z0-9]/g, '')}-${count}`,
              lotCode,
              productId: products.find((p) => p.productCode === r.productCode)?.id || r.productCode || 'custom',
              productCode: r.productCode || 'PA-CUSTOM',
              productName: r.productName || 'Imported Lot',
              warehouse: r.warehouse || NEPAL_WAREHOUSES[0],
              binLocation: r.binLocation || 'Rack A-01',
              slabCount: slabs,
              availableSlabs: slabs,
              reservedSlabs: 0,
              totalSqft,
              availableSqft: totalSqft,
              lengthMm: lMm,
              widthMm: wMm,
              thicknessMm: Number(r.thicknessMm) || 20,
              status: 'AVAILABLE',
              hsCode: hs,
              customsPort: r.customsPort || 'Birgunj ICD / Dry Port',
              cifValueNpr: cif,
              customsDutyNpr: landed.customsDutyNpr,
              freightClearingNpr: 80000,
              landedCostPerSqftNpr: landed.costPerSqftNpr,
              reorderThresholdSqft: 350,
              receivedDate: new Date().toISOString(),
              updatedBy: actorUid,
            },
            true,
          );
          count++;
        }
        setStatusMsg(`Imported ${count} inventory lots into Firestore.`);
      } else {
        let count = 0;
        for (const r of validation.validRows) {
          const phone = r.phone || '';
          if (!r.name && !phone) continue;
          await saveCustomer(
            {
              id: `cust-imp-${Date.now().toString(36)}-${count}`,
              name: r.name || 'Customer',
              companyName: r.companyName || '',
              customerType: (r.customerType as 'ARCHITECT') || 'HOMEOWNER',
              phone,
              city: r.city || 'Kathmandu',
              panVatNumber: r.panVatNumber || '',
              creditLimitNpr: Number(r.creditLimitNpr) || 0,
              ownerId: actorUid,
            },
            true,
          );
          count++;
        }
        setStatusMsg(`Imported ${count} customer records into Firestore.`);
      }
      setValidation(null);
      setFile(null);
      onChanged();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Commit failed.');
    } finally {
      setCommitting(false);
    }
  };

  const handleBulkStatusApply = async () => {
    if (selectedIds.length === 0) return;
    setApplyingBulk(true);
    try {
      const subset = products
        .filter((p) => selectedIds.includes(p.id))
        .map(({ createdAt: _c, updatedAt: _u, ...rest }) => ({
          ...rest,
          status: bulkStatus,
          isPublic: bulkStatus === 'PUBLISHED',
        }));
      await bulkUpsertProducts(subset);
      setStatusMsg(`Updated ${subset.length} stones to ${bulkStatus}.`);
      setSelectedIds([]);
      onChanged();
    } finally {
      setApplyingBulk(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-semibold">Bulk Excel / CSV Import & Quick Actions</h2>
        <p className="text-xs text-[#6F6C66]">
          Download Nepal-ready templates, validate rows safely on the server, inspect errors, and commit directly to Firestore.
        </p>
      </div>

      {statusMsg && (
        <div className="px-4 py-2.5 bg-white border border-[#E5E2DC] rounded-md text-xs flex justify-between items-center">
          <span>{statusMsg}</span>
          <button type="button" onClick={() => setStatusMsg(null)} className="text-[#6F6C66]">Dismiss</button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white border border-[#E5E2DC] rounded-md p-5 space-y-4">
          <h3 className="font-display text-lg font-semibold flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-[#B08D57]" /> 1. Choose Data Type & Template
          </h3>
          <div className="space-y-2">
            {([
              { id: 'products', label: 'Marble & Stone Products' },
              { id: 'lots', label: 'Warehouse Lots & HS Duties' },
              { id: 'customers', label: 'Customer & PAN/VAT Directory' },
            ] as const).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setMode(m.id);
                  setValidation(null);
                }}
                className={`w-full text-left px-3 py-2 text-xs rounded-md border ${
                  mode === m.id ? 'bg-[#18181B] text-white border-[#18181B]' : 'bg-[#FAF9F6] border-[#D6D2C9]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <a
            href={`/api/v1/imports/template/${mode}`}
            download
            className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 text-xs border border-[#18181B] text-[#18181B] rounded-md hover:bg-[#F2F0EB]"
          >
            <Download className="w-3.5 h-3.5" /> Download .xlsx Template
          </a>
        </div>

        <div className="lg:col-span-2 bg-white border border-[#E5E2DC] rounded-md p-5 space-y-4">
          <h3 className="font-display text-lg font-semibold flex items-center gap-2">
            <Upload className="w-4 h-4 text-[#B08D57]" /> 2. Upload & Validate Spreadsheet
          </h3>

          <div className="border border-dashed border-[#D6D2C9] rounded-md p-5 bg-[#FAF9F6] flex flex-col sm:flex-row items-center justify-between gap-4">
            <input
              type="file"
              accept=".xlsx,.csv"
              onChange={(e) => {
                setFile(e.target.files?.[0] || null);
                setValidation(null);
              }}
              className="text-xs text-[#52525B]"
            />
            <button
              type="button"
              onClick={handleValidate}
              disabled={!file || validating}
              className="px-4 py-2 text-xs font-medium bg-[#18181B] text-white rounded-md disabled:opacity-50"
            >
              {validating ? 'Validating...' : 'Validate File'}
            </button>
          </div>

          {validation && (
            <div className="space-y-3 border-t border-[#E5E2DC] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-4">
                  <span className="inline-flex items-center gap-1 text-emerald-800 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" /> {validation.validCount} valid rows
                  </span>
                  {validation.errorCount > 0 && (
                    <span className="inline-flex items-center gap-1 text-red-700 font-medium">
                      <AlertCircle className="w-3.5 h-3.5" /> {validation.errorCount} errors
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {validation.errorCount > 0 && (
                    <button
                      type="button"
                      onClick={handleDownloadErrorsCsv}
                      className="px-3 py-1.5 text-xs border border-red-300 text-red-700 rounded-md"
                    >
                      Download Errors CSV
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleCommit}
                    disabled={committing || validation.validCount === 0}
                    className="px-4 py-1.5 text-xs font-medium bg-[#18181B] text-white rounded-md disabled:opacity-50"
                  >
                    {committing ? 'Committing...' : `Commit ${validation.validCount} Rows`}
                  </button>
                </div>
              </div>

              {validation.errors.length > 0 && (
                <div className="bg-red-50 border border-red-200 rounded-md p-3 text-xs space-y-1 max-h-32 overflow-y-auto">
                  {validation.errors.map((e) => (
                    <div key={`${e.row}-${e.message}`} className="text-red-800">
                      Row {e.row}: {e.message}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bulk Status Action Table */}
      <div className="bg-white border border-[#E5E2DC] rounded-md p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-semibold">Bulk Status Updates</h3>
            <p className="text-xs text-[#6F6C66]">Select multiple stones to publish, draft, or archive together.</p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={bulkStatus}
              onChange={(e) => setBulkStatus(e.target.value as ProductStatus)}
              className="px-3 py-1.5 text-xs border border-[#D6D2C9] rounded-md bg-white"
            >
              <option value="PUBLISHED">PUBLISHED</option>
              <option value="DRAFT">DRAFT</option>
              <option value="PENDING_APPROVAL">PENDING_APPROVAL</option>
              <option value="INACTIVE">INACTIVE</option>
              <option value="ARCHIVED">ARCHIVED</option>
            </select>
            <button
              type="button"
              onClick={handleBulkStatusApply}
              disabled={selectedIds.length === 0 || applyingBulk}
              className="px-3.5 py-1.5 text-xs font-medium bg-[#18181B] text-white rounded-md disabled:opacity-50"
            >
              {applyingBulk ? 'Updating...' : `Apply (${selectedIds.length})`}
            </button>
          </div>
        </div>
        <div className="overflow-x-auto max-h-64 overflow-y-auto border border-[#E5E2DC] rounded-md">
          <table className="w-full text-xs">
            <thead className="bg-[#F2F0EB] sticky top-0 text-[10px] uppercase text-[#52525B]">
              <tr>
                <th className="px-3 py-2 w-10">
                  <input
                    type="checkbox"
                    checked={products.length > 0 && selectedIds.length === products.length}
                    onChange={(e) => setSelectedIds(e.target.checked ? products.map((p) => p.id) : [])}
                  />
                </th>
                <th className="text-left px-3 py-2">SKU</th>
                <th className="text-left px-3 py-2">Stone</th>
                <th className="text-left px-3 py-2">Status</th>
                <th className="text-left px-3 py-2">Public</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE6]">
              {products.map((p) => (
                <tr key={p.id}>
                  <td className="px-3 py-2 text-center">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(p.id)}
                      onChange={(e) =>
                        setSelectedIds((prev) =>
                          e.target.checked ? [...prev, p.id] : prev.filter((id) => id !== p.id),
                        )
                      }
                    />
                  </td>
                  <td className="px-3 py-2 font-mono">{p.productCode}</td>
                  <td className="px-3 py-2 font-medium">{p.productName}</td>
                  <td className="px-3 py-2">{p.status}</td>
                  <td className="px-3 py-2">{p.isPublic ? 'Yes' : 'No'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
