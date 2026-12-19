import { Router, type Request, type Response } from 'express';
import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import QRCode from 'qrcode';
import multer from 'multer';
import {
  requireAuth,
  requirePermission,
  type AuthenticatedRequest,
} from './authMiddleware.ts';
import { formatLakhCrore } from '../src/shared/nepalUtils.ts';
import type { Quote } from '../src/shared/types.ts';

export const erpRouter = Router();

const importUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

/**
 * Generates a branded A4 Proforma Nepal 13% VAT Quotation PDF with
 * NPR Lakh/Crore formatting, PAN/VAT details, charges, deposits, and QR verification link.
 */
erpRouter.post('/exports/quote-pdf', async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const quote: Partial<Quote> = body.quote || {};
    const company = body.company || {
      companyName: 'Pietra Atelier Stone House Pvt. Ltd.',
      address: 'Lazimpat, Kathmandu, Nepal',
      phone: '+977 1 4400123',
      email: 'sales@pietra-atelier.com.np',
      panVat: 'PAN/VAT: 604829134',
    };

    if (!quote.quoteNumber || !Array.isArray(quote.lineItems) || quote.lineItems.length === 0) {
      res.status(400).json({ error: 'Quote number and at least one line item are required.' });
      return;
    }

    const appBase = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
    const qrBuffer = await QRCode.toBuffer(`${appBase}/crm?quote=${encodeURIComponent(quote.quoteNumber)}`, {
      type: 'png',
      width: 140,
      margin: 1,
      color: { dark: '#18181B', light: '#FFFFFF' },
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${quote.quoteNumber}-v${quote.version || 1}.pdf"`,
    );

    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    doc.pipe(res);

    // Header bar
    doc.rect(0, 0, doc.page.width, 86).fill('#18181B');
    doc.fillColor('#FFFFFF').fontSize(20).font('Helvetica-Bold').text(company.companyName || 'Pietra Atelier', 40, 24);
    doc.fillColor('#D6D2C9').fontSize(9).font('Helvetica').text(
      `${company.address || 'Kathmandu, Nepal'}  |  ${company.phone || ''}  |  ${company.panVat || 'PAN/VAT: N/A'}`,
      40,
      50,
    );
    doc.fillColor('#B08D57').fontSize(11).font('Helvetica-Bold').text('PROFORMA VAT QUOTATION', 370, 28, {
      align: 'right',
      width: 185,
    });
    doc.fillColor('#FFFFFF').fontSize(9).font('Helvetica').text(
      `${quote.quoteNumber} (Rev v${quote.version || 1})`,
      370,
      46,
      { align: 'right', width: 185 },
    );

    // Customer & quote meta
    doc.fillColor('#18181B').fontSize(9).font('Helvetica-Bold').text('BILLED TO:', 40, 108);
    doc.font('Helvetica').fontSize(10).text(quote.customerName || 'Valued Client', 40, 122);
    if (quote.customerCompany) doc.fontSize(9).fillColor('#52525B').text(quote.customerCompany, 40, 136);
    doc.fontSize(9).fillColor('#52525B').text(
      `Phone: ${quote.customerPhone || '—'}   |   City: ${quote.customerCity || 'Kathmandu'}   |   PAN/VAT: ${quote.customerPanVat || '—'}`,
      40,
      150,
    );

    doc.fillColor('#18181B').fontSize(9).text(`Valid Until: ${String(quote.validUntil || '').slice(0, 10)}`, 390, 108, { align: 'right', width: 165 });
    doc.text(`Status: ${quote.status || 'DRAFT'}`, 390, 122, { align: 'right', width: 165 });
    doc.image(qrBuffer, 495, 136, { width: 58, height: 58 });

    // Table header
    let y = 206;
    doc.rect(40, y, 515, 22).fill('#F2F0EB');
    doc.fillColor('#18181B').fontSize(8.5).font('Helvetica-Bold');
    doc.text('STONE / SKU', 48, y + 7, { width: 190 });
    doc.text('LOT', 240, y + 7, { width: 65 });
    doc.text('QTY (sq.ft)', 308, y + 7, { width: 60, align: 'right' });
    doc.text('RATE (NPR)', 374, y + 7, { width: 75, align: 'right' });
    doc.text('AMOUNT (NPR)', 455, y + 7, { width: 92, align: 'right' });
    y += 26;

    doc.font('Helvetica').fontSize(8.5);
    for (const item of quote.lineItems) {
      if (y > 680) {
        doc.addPage();
        y = 50;
      }
      doc.fillColor('#18181B').text(`${item.productName} (${item.productCode})`, 48, y, { width: 190 });
      doc.fillColor('#52525B').text(item.lotCode || 'Standard', 240, y, { width: 65 });
      doc.text(Number(item.quantitySqft || 0).toFixed(1), 308, y, { width: 60, align: 'right' });
      doc.text(formatLakhCrore(item.unitPriceNpr || 0, 0), 374, y, { width: 75, align: 'right' });
      doc.fillColor('#18181B').text(formatLakhCrore(item.lineTotalNpr || 0, 0), 455, y, { width: 92, align: 'right' });
      y += 20;
      doc.moveTo(40, y - 4).lineTo(555, y - 4).strokeColor('#E5E2DC').lineWidth(0.5).stroke();
    }

    // Service charges
    if (Array.isArray(quote.serviceCharges) && quote.serviceCharges.length > 0) {
      y += 6;
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#52525B').text('SERVICE & LOGISTICS CHARGES', 48, y);
      y += 14;
      doc.font('Helvetica');
      for (const ch of quote.serviceCharges) {
        doc.fillColor('#18181B').text(ch.label, 48, y, { width: 380 });
        doc.text(formatLakhCrore(ch.amountNpr || 0, 0), 455, y, { width: 92, align: 'right' });
        y += 16;
      }
    }

    // Totals box
    y += 14;
    const totalX = 330;
    const writeTotalRow = (label: string, val: string, bold = false) => {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 10 : 8.8).fillColor('#18181B');
      doc.text(label, totalX, y, { width: 120 });
      doc.text(val, 455, y, { width: 92, align: 'right' });
      y += bold ? 18 : 15;
    };

    writeTotalRow('Subtotal', `Rs. ${formatLakhCrore(quote.subtotalNpr || 0, 0)}`);
    if ((quote.discountNpr || 0) > 0) {
      writeTotalRow('Discount', `- Rs. ${formatLakhCrore(quote.discountNpr || 0, 0)}`);
    }
    writeTotalRow('Taxable Amount', `Rs. ${formatLakhCrore(quote.taxableAmountNpr || 0, 0)}`);
    writeTotalRow(`Nepal VAT (${quote.vatRatePercent ?? 13}%)`, `Rs. ${formatLakhCrore(quote.vatAmountNpr || 0, 0)}`);
    doc.rect(totalX - 8, y - 2, 233, 22).fill('#18181B');
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(10);
    doc.text('GRAND TOTAL', totalX, y + 4, { width: 120 });
    doc.text(`Rs. ${formatLakhCrore(quote.grandTotalNpr || 0, 0)}`, 455, y + 4, { width: 92, align: 'right' });
    y += 28;

    if ((quote.advancePaidNpr || 0) > 0) {
      writeTotalRow('Advance Paid', `Rs. ${formatLakhCrore(quote.advancePaidNpr || 0, 0)}`);
      writeTotalRow('Balance Due', `Rs. ${formatLakhCrore(quote.balanceDueNpr || 0, 0)}`, true);
    }

    // Terms & footer
    y = Math.max(y + 18, 690);
    doc.fontSize(8).fillColor('#6F6C66').font('Helvetica-Bold').text('TERMS & CONDITIONS', 40, y);
    doc.font('Helvetica').text(
      quote.terms ||
        '1. Natural stone displays unique vein & tone variation; approve physical lot before dispatch. 2. Prices quoted in NPR; 13% VAT applied as per Nepal IRD rules. 3. Goods once cut or dispatched are non-returnable. 4. 50% advance required to reserve bookmatched bundles.',
      40,
      y + 12,
      { width: 515 },
    );

    doc.end();
  } catch (err) {
    console.error('Quote PDF generation failed:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to generate VAT quotation PDF.' });
    }
  }
});

/**
 * Generates printable A4 QR Sticker / Label Grid PDF for slab bundles, warehouse racks,
 * and showroom spec placards.
 */
erpRouter.post('/exports/qr-sheet-pdf', async (req: Request, res: Response) => {
  try {
    const items: { code: string; name: string; subtitle?: string; slug?: string }[] = Array.isArray(req.body?.items)
      ? req.body.items.slice(0, 60)
      : [];
    if (items.length === 0) {
      res.status(400).json({ error: 'Provide at least one item to generate QR labels.' });
      return;
    }

    const appBase = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="pietra-qr-labels-${Date.now()}.pdf"`);

    const doc = new PDFDocument({ size: 'A4', margin: 32 });
    doc.pipe(res);

    const cols = 3;
    const cellW = 172;
    const cellH = 112;
    const gap = 8;

    for (let i = 0; i < items.length; i++) {
      const idxOnPage = i % 18;
      if (i > 0 && idxOnPage === 0) doc.addPage();
      const row = Math.floor(idxOnPage / cols);
      const col = idxOnPage % cols;
      const x = 32 + col * (cellW + gap);
      const y = 36 + row * (cellH + gap);

      const it = items[i];
      const slug = (it.slug || it.code).replace(/[^a-zA-Z0-9\-_]/g, '');
      const qrBuf = await QRCode.toBuffer(`${appBase}/product/${slug}`, {
        type: 'png',
        width: 150,
        margin: 1,
        color: { dark: '#18181B', light: '#FFFFFF' },
      });

      doc.rect(x, y, cellW, cellH).strokeColor('#D6D2C9').lineWidth(0.75).stroke();
      doc.image(qrBuf, x + 8, y + 14, { width: 72, height: 72 });
      doc.fillColor('#B08D57').fontSize(7).font('Helvetica-Bold').text('PIETRA ATELIER', x + 86, y + 18, { width: 78 });
      doc.fillColor('#18181B').fontSize(9).font('Helvetica-Bold').text(it.code, x + 86, y + 30, { width: 78 });
      doc.fillColor('#3F3F46').fontSize(7.5).font('Helvetica').text(it.name, x + 86, y + 46, { width: 78, height: 32 });
      if (it.subtitle) {
        doc.fillColor('#6F6C66').fontSize(6.5).text(it.subtitle, x + 86, y + 80, { width: 78 });
      }
      doc.fillColor('#A19D94').fontSize(6).text('Scan for live stone photos & specs', x + 8, y + 96, { width: cellW - 16 });
    }

    doc.end();
  } catch (err) {
    console.error('QR sheet PDF failed:', err);
    if (!res.headersSent) res.status(500).json({ error: 'Failed to generate QR label sheet.' });
  }
});

/**
 * Generates an Executive Board Pack PDF bundling KPIs, Inventory Valuation,
 * Aging Buckets, Seller Leaderboard, and Margin Snapshot.
 */
erpRouter.post(
  '/exports/board-pack-pdf',
  requireAuth,
  requirePermission(['SUPER_ADMIN', 'ADMIN', 'SALES_MANAGER'], 'reports:view'),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { fiscalYearLabel, kpis, agingRows, leaderboardRows, valuationRows } = req.body || {};
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="pietra-board-pack-${Date.now()}.pdf"`);

      const doc = new PDFDocument({ size: 'A4', margin: 40 });
      doc.pipe(res);

      // Cover band
      doc.rect(0, 0, doc.page.width, 110).fill('#18181B');
      doc.fillColor('#B08D57').fontSize(10).font('Helvetica-Bold').text('EXECUTIVE BOARD PACK', 40, 28);
      doc.fillColor('#FFFFFF').fontSize(24).text('Pietra Atelier — BI & Margin Report', 40, 44);
      doc.fillColor('#D6D2C9').fontSize(10).font('Helvetica').text(
        `Period: ${fiscalYearLabel || 'Shrawan–Ashadh'}  |  Generated: ${new Date().toISOString().slice(0, 10)}`,
        40,
        78,
      );

      let y = 136;
      doc.fillColor('#18181B').fontSize(12).font('Helvetica-Bold').text('1. Executive KPI Summary (NPR)', 40, y);
      y += 20;
      const kpiList: { label: string; value: string }[] = Array.isArray(kpis) ? kpis : [];
      doc.font('Helvetica').fontSize(9.5);
      for (const k of kpiList.slice(0, 10)) {
        doc.fillColor('#52525B').text(k.label, 48, y, { width: 260 });
        doc.fillColor('#18181B').font('Helvetica-Bold').text(String(k.value), 320, y, { width: 220, align: 'right' });
        doc.font('Helvetica');
        y += 18;
      }

      y += 16;
      doc.fillColor('#18181B').fontSize(12).font('Helvetica-Bold').text('2. Inventory Valuation by Category', 40, y);
      y += 18;
      doc.fontSize(8.5).font('Helvetica-Bold').fillColor('#52525B');
      doc.text('CATEGORY', 48, y, { width: 190 });
      doc.text('STOCK (sq.ft)', 250, y, { width: 85, align: 'right' });
      doc.text('COST (NPR)', 345, y, { width: 95, align: 'right' });
      doc.text('RETAIL (NPR)', 450, y, { width: 95, align: 'right' });
      y += 15;
      doc.font('Helvetica');
      for (const r of (Array.isArray(valuationRows) ? valuationRows : []).slice(0, 12)) {
        doc.fillColor('#18181B').text(String(r.name || ''), 48, y, { width: 190 });
        doc.text(Number(r.sqft || 0).toFixed(0), 250, y, { width: 85, align: 'right' });
        doc.text(formatLakhCrore(Number(r.cost || 0), 0), 345, y, { width: 95, align: 'right' });
        doc.text(formatLakhCrore(Number(r.retail || 0), 0), 450, y, { width: 95, align: 'right' });
        y += 15;
      }

      y += 16;
      doc.fillColor('#18181B').fontSize(12).font('Helvetica-Bold').text('3. Stock Aging Buckets', 40, y);
      y += 18;
      doc.fontSize(8.5).font('Helvetica');
      for (const a of (Array.isArray(agingRows) ? agingRows : []).slice(0, 8)) {
        doc.fillColor('#52525B').text(String(a.bucket || ''), 48, y, { width: 140 });
        doc.fillColor('#18181B').text(`${Number(a.lots || 0)} lots  ·  ${Number(a.sqft || 0).toFixed(0)} sq.ft`, 200, y, { width: 180 });
        doc.text(`Rs. ${formatLakhCrore(Number(a.value || 0), 0)}`, 400, y, { width: 145, align: 'right' });
        y += 15;
      }

      y += 16;
      doc.fillColor('#18181B').fontSize(12).font('Helvetica-Bold').text('4. Sales Team Leaderboard', 40, y);
      y += 18;
      doc.fontSize(8.5).font('Helvetica');
      for (const s of (Array.isArray(leaderboardRows) ? leaderboardRows : []).slice(0, 10)) {
        doc.fillColor('#18181B').text(String(s.rep || ''), 48, y, { width: 210 });
        doc.fillColor('#52525B').text(`${Number(s.quotes || 0)} quotes  ·  ${Number(s.won || 0)} won`, 265, y, { width: 130 });
        doc.fillColor('#18181B').text(`Rs. ${formatLakhCrore(Number(s.value || 0), 0)}`, 400, y, { width: 145, align: 'right' });
        y += 15;
      }

      doc.end();
    } catch (err) {
      console.error('Board pack PDF error:', err);
      if (!res.headersSent) res.status(500).json({ error: 'Failed to generate board pack PDF.' });
    }
  },
);

/**
 * Generates styled multi-sheet ExcelJS BI Report Workbook.
 */
erpRouter.post(
  '/exports/report-excel',
  requireAuth,
  requirePermission(['SUPER_ADMIN', 'ADMIN', 'SALES_MANAGER'], 'exports:excel'),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const sheets: { name: string; columns: string[]; rows: (string | number)[][] }[] = Array.isArray(
        req.body?.sheets,
      )
        ? req.body.sheets.slice(0, 12)
        : [];
      if (sheets.length === 0) {
        res.status(400).json({ error: 'At least one sheet is required.' });
        return;
      }

      const wb = new ExcelJS.Workbook();
      wb.creator = 'Pietra Atelier BI';
      wb.created = new Date();

      for (const sh of sheets) {
        const ws = wb.addWorksheet(String(sh.name || 'Report').slice(0, 31));
        ws.addRow(sh.columns || []);
        ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
        ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF18181B' } };
        ws.views = [{ state: 'frozen', ySplit: 1 }];
        for (const r of (sh.rows || []).slice(0, 5000)) {
          ws.addRow(r);
        }
        ws.columns.forEach((col) => {
          col.width = 20;
        });
        ws.autoFilter = {
          from: { row: 1, column: 1 },
          to: { row: 1, column: Math.max(1, (sh.columns || []).length) },
        };
      }

      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="pietra-bi-report-${Date.now()}.xlsx"`,
      );
      await wb.xlsx.write(res);
      res.end();
    } catch (err) {
      console.error('Excel BI report failed:', err);
      if (!res.headersSent) res.status(500).json({ error: 'Failed to export Excel report.' });
    }
  },
);

/**
 * Downloadable styled Excel Import Templates for bulk onboarding.
 */
erpRouter.get('/imports/template/:type', async (req: Request, res: Response) => {
  const type = String(req.params.type || 'products');
  const templates: Record<string, { cols: string[]; sample: (string | number)[] }> = {
    products: {
      cols: [
        'productCode',
        'productName',
        'categoryName',
        'materialType',
        'colour',
        'surfaceFinish',
        'originType',
        'countryOfOrigin',
        'lengthMm',
        'widthMm',
        'thicknessMm',
        'usage',
      ],
      sample: [
        'PA-MAK-099',
        'Makrana Pure White',
        'Italian & European Marble',
        'Marble',
        'Pure White',
        'Polished',
        'IMPORTED',
        'India',
        2900,
        1750,
        18,
        'Flooring, Mandir, Wall Cladding',
      ],
    },
    lots: {
      cols: [
        'lotCode',
        'productCode',
        'productName',
        'warehouse',
        'binLocation',
        'slabCount',
        'lengthMm',
        'widthMm',
        'thicknessMm',
        'hsCode',
        'cifValueNpr',
        'customsPort',
      ],
      sample: [
        'LOT-2083-101',
        'PA-CAL-001',
        'Calacatta Gold Reserve',
        'Kathmandu Main Showroom',
        'Rack A-05',
        14,
        3100,
        1850,
        20,
        '2515.12.20',
        1250000,
        'Birgunj ICD / Dry Port',
      ],
    },
    customers: {
      cols: ['name', 'companyName', 'customerType', 'phone', 'city', 'panVatNumber', 'creditLimitNpr'],
      sample: [
        'Ramesh Shrestha',
        'Everest Design Studio',
        'ARCHITECT',
        '9841000001',
        'Kathmandu',
        '601234567',
        500000,
      ],
    },
  };

  const tpl = templates[type] || templates.products;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(`${type}_template`);
  ws.addRow(tpl.cols);
  ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF18181B' } };
  ws.addRow(tpl.sample);
  ws.columns.forEach((c) => {
    c.width = 22;
  });

  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="pietra-${type}-template.xlsx"`,
  );
  await wb.xlsx.write(res);
  res.end();
});

/**
 * Validates uploaded Excel (.xlsx) or CSV files safely in memory with row-level checks.
 */
erpRouter.post(
  '/imports/validate',
  requireAuth,
  requirePermission(['SUPER_ADMIN', 'ADMIN', 'PRODUCT_MANAGER'], 'products:write'),
  importUpload.single('file'),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Upload an .xlsx or .csv file to validate.' });
        return;
      }

      const mode = String(req.body?.mode || 'products');
      const headers: string[] = [];
      const rows: Record<string, string>[] = [];

      if (file.originalname.toLowerCase().endsWith('.csv')) {
        const text = file.buffer.toString('utf8').replace(/^\uFEFF/, '');
        const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
        if (lines.length === 0) {
          res.status(400).json({ error: 'CSV file is empty.' });
          return;
        }
        const splitCsv = (line: string) =>
          line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((s) => s.replace(/^"|"$/g, '').replace(/""/g, '"').trim());
        headers.push(...splitCsv(lines[0]));
        for (let i = 1; i < Math.min(lines.length, 501); i++) {
          const vals = splitCsv(lines[i]);
          const obj: Record<string, string> = {};
          headers.forEach((h, idx) => {
            obj[h] = vals[idx] || '';
          });
          rows.push(obj);
        }
      } else {
        const wb = new ExcelJS.Workbook();
        // @ts-expect-error ExcelJS accepts Node Buffer directly
        await wb.xlsx.load(file.buffer);
        const ws = wb.worksheets[0];
        if (!ws) {
          res.status(400).json({ error: 'Workbook has no worksheets.' });
          return;
        }
        const headerRow = ws.getRow(1);
        headerRow.eachCell((cell, colNumber) => {
          headers[colNumber - 1] = String(cell.value ?? '').trim();
        });
        for (let r = 2; r <= Math.min(ws.rowCount, 501); r++) {
          const row = ws.getRow(r);
          const obj: Record<string, string> = {};
          let hasAny = false;
          headers.forEach((h, idx) => {
            const val = row.getCell(idx + 1).value;
            const s = val == null ? '' : String(val).trim();
            if (s) hasAny = true;
            obj[h] = s;
          });
          if (hasAny) rows.push(obj);
        }
      }

      const validRows: Record<string, string>[] = [];
      const errors: { row: number; message: string; raw: Record<string, string> }[] = [];
      const seenCodes = new Set<string>();

      rows.forEach((r, idx) => {
        const rowNum = idx + 2;
        if (mode === 'products') {
          const code = (r.productCode || '').toUpperCase().replace(/[^A-Z0-9\-_]/g, '');
          if (!code || code.length < 2) {
            errors.push({ row: rowNum, message: 'Missing or invalid productCode', raw: r });
            return;
          }
          if (seenCodes.has(code)) {
            errors.push({ row: rowNum, message: `Duplicate productCode "${code}" in upload`, raw: r });
            return;
          }
          if (!r.productName || r.productName.length < 2) {
            errors.push({ row: rowNum, message: 'productName is required', raw: r });
            return;
          }
          seenCodes.add(code);
          validRows.push({ ...r, productCode: code });
        } else {
          validRows.push(r);
        }
      });

      res.json({
        headers,
        totalRows: rows.length,
        validCount: validRows.length,
        errorCount: errors.length,
        validRows,
        errors,
      });
    } catch (err) {
      console.error('Import validation failed:', err);
      res.status(400).json({ error: 'Unable to parse spreadsheet. Ensure it is a valid .xlsx or .csv file.' });
    }
  },
);
