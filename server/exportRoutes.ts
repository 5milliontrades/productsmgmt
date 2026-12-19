import { Router, type Request, type Response } from 'express';
import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import QRCode from 'qrcode';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {
  adminAuth,
  fetchFirestoreDoc,
  hasRoleOrPermission,
  requireAuth,
  requirePermission,
  type AuthenticatedRequest,
} from './authMiddleware.ts';
import { UPLOADS_DIR } from './mediaRoutes.ts';
import { filterPublicProduct } from '../src/shared/publicFieldFilter.ts';
import type { CompanyPublicSettings, Product, ProductCommercial, UserProfile } from '../src/shared/types.ts';

export const exportRouter = Router();

const SRC_IMAGES_DIR = path.resolve(process.cwd(), 'src', 'assets', 'images');

async function resolveSafeImageBuffer(imageUrl: string): Promise<Buffer | null> {
  try {
    if (!imageUrl) return null;

    let diskPath: string | null = null;
    if (imageUrl.startsWith('/src/assets/images/')) {
      const fname = path.basename(imageUrl);
      const candidate = path.resolve(SRC_IMAGES_DIR, fname);
      if (candidate.startsWith(SRC_IMAGES_DIR + path.sep)) {
        diskPath = candidate;
      }
    } else if (imageUrl.startsWith('/api/v1/media/')) {
      const parts = imageUrl.replace('/api/v1/media/', '').split('/');
      if (parts.length === 2) {
        const candidate = path.resolve(UPLOADS_DIR, parts[0], parts[1]);
        if (candidate.startsWith(UPLOADS_DIR + path.sep)) {
          diskPath = candidate;
        }
      }
    }

    if (!diskPath) return null;
    const raw = await fs.readFile(diskPath);
    // PDFKit embeds PNG and JPEG natively; normalize via Sharp to JPEG buffer
    return await sharp(raw)
      .resize(900, 675, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 86 })
      .toBuffer();
  } catch {
    return null;
  }
}

async function attachOptionalUser(req: AuthenticatedRequest): Promise<boolean> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return false;
  try {
    const token = header.slice('Bearer '.length).trim();
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    req.idToken = token;
    req.userProfile = await fetchFirestoreDoc<UserProfile>(`users/${decoded.uid}`, token);
    return true;
  } catch {
    return false;
  }
}

/**
 * Generates real A4 PDF catalogues (Complete, Category, Imported, Own Manufactured,
 * Selected, Single Product Sheet, or Comparison) with real database records & photos.
 */
exportRouter.post('/exports/pdf', async (req: AuthenticatedRequest, res: Response) => {
  const isAuthed = await attachOptionalUser(req);
  const body = req.body || {};

  const productsInput: Product[] = Array.isArray(body.products) ? body.products.slice(0, 100) : [];
  if (productsInput.length === 0) {
    res.status(400).json({ error: 'At least one product must be provided for PDF export' });
    return;
  }

  const orientation: 'portrait' | 'landscape' =
    body.orientation === 'landscape' ? 'landscape' : 'portrait';
  const layout: 'one-per-page' | 'multi-per-page' =
    body.layout === 'multi-per-page' ? 'multi-per-page' : 'one-per-page';
  const catalogueTitle = String(body.title || 'Stone & Marble Sample Catalogue').slice(0, 120);
  const includeCommercial = Boolean(body.includeCommercial);
  const commercialMap: Record<string, ProductCommercial> =
    body.commercialMap && typeof body.commercialMap === 'object' ? body.commercialMap : {};

  // Enforce permission check for commercial pricing and non-public products
  const canSeeCommercial =
    isAuthed &&
    includeCommercial &&
    hasRoleOrPermission(req, ['SUPER_ADMIN', 'ADMIN'], 'products:commercial');

  const canSeePrivate = isAuthed && req.userProfile?.isActive !== false;

  const company: Partial<CompanyPublicSettings> = body.company || {
    companyName: 'Pietra Atelier Stone House',
    address: 'Via Marmi 42, Carrara / Global Distribution',
    phone: '+39 0585 000 412',
    email: 'atelier@pietra-stone.com',
    website: 'pietra-atelier.com',
  };

  const permittedProducts = productsInput
    .filter((p) => canSeePrivate || (p.status === 'PUBLISHED' && p.isPublic))
    .map((p) =>
      canSeePrivate
        ? p
        : (filterPublicProduct(p, company.publicDefaultFields) as Product),
    );

  if (permittedProducts.length === 0) {
    res.status(403).json({ error: 'No permitted products available for PDF export' });
    return;
  }

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="pietra-catalogue-${Date.now()}.pdf"`,
  );

  const doc = new PDFDocument({
    size: 'A4',
    layout: orientation,
    margin: 42,
    info: {
      Title: catalogueTitle,
      Author: company.companyName || 'Pietra Atelier',
    },
  });

  doc.pipe(res);

  const pageWidth = doc.page.width;
  const pageHeight = doc.page.height;
  const contentWidth = pageWidth - 84;

  const drawHeader = (subtitle: string) => {
    // Architectural stone emblem
    doc.save();
    doc.rect(42, 34, 28, 28).lineWidth(1.5).stroke('#B08D57');
    doc.moveTo(56, 34).lineTo(56, 62).lineWidth(0.8).stroke('#B08D57');
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#18181B').text('PA', 47, 43);
    doc.restore();

    doc
      .font('Helvetica-Bold')
      .fontSize(14)
      .fillColor('#18181B')
      .text(company.companyName || 'Pietra Atelier', 80, 34);
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor('#6F6C66')
      .text(
        `${company.address || ''}  |  ${company.phone || ''}  |  ${company.email || ''}`,
        80,
        51,
      );

    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor('#6F6C66')
      .text(`Generated ${new Date().toISOString().slice(0, 10)}`, pageWidth - 170, 36, {
        width: 128,
        align: 'right',
      });
    doc
      .font('Helvetica-Bold')
      .fontSize(9)
      .fillColor('#B08D57')
      .text(subtitle, pageWidth - 220, 49, { width: 178, align: 'right' });

    doc
      .moveTo(42, 72)
      .lineTo(pageWidth - 42, 72)
      .lineWidth(0.75)
      .strokeColor('#E5E2DC')
      .stroke();
  };

  // Cover banner on Page 1
  drawHeader(catalogueTitle);

  doc.y = 92;

  if (layout === 'one-per-page') {
    for (let i = 0; i < permittedProducts.length; i++) {
      if (i > 0) {
        doc.addPage();
        drawHeader(catalogueTitle);
        doc.y = 92;
      }

      const p = permittedProducts[i];
      const topY = 90;

      // Title & Code
      doc
        .font('Helvetica')
        .fontSize(9)
        .fillColor('#B08D57')
        .text(`${p.productCode}  ·  ${p.categoryName}  ·  ${p.originType.replace('_', ' ')}`, 42, topY);

      doc
        .font('Helvetica-Bold')
        .fontSize(22)
        .fillColor('#18181B')
        .text(p.productName, 42, topY + 15, { width: contentWidth });

      if (p.alternativeName) {
        doc
          .font('Helvetica-Oblique')
          .fontSize(10.5)
          .fillColor('#6F6C66')
          .text(`Also known as: ${p.alternativeName}`, 42, doc.y + 2);
      }

      const mediaY = doc.y + 14;
      const mainImgBuf = await resolveSafeImageBuffer(p.mainImageUrl);
      const imgWidth = orientation === 'landscape' ? 320 : contentWidth;
      const imgHeight = orientation === 'landscape' ? 230 : 240;

      if (mainImgBuf) {
        doc.image(mainImgBuf, 42, mediaY, {
          fit: [imgWidth, imgHeight],
        });
      } else {
        doc.rect(42, mediaY, imgWidth, imgHeight).fillAndStroke('#F2F0EB', '#E5E2DC');
        doc
          .font('Helvetica')
          .fontSize(11)
          .fillColor('#6F6C66')
          .text(`${p.productName} (${p.productCode})`, 60, mediaY + imgHeight / 2 - 6);
      }

      // Secondary sample thumbnails strip
      const extraImages = (p.images || []).filter((img) => !img.isMain).slice(0, 4);
      let cursorY = mediaY + imgHeight + 12;
      if (extraImages.length > 0 && orientation === 'portrait') {
        const thumbW = (contentWidth - 24) / 4;
        for (let t = 0; t < extraImages.length; t++) {
          const thumbBuf = await resolveSafeImageBuffer(extraImages[t].mediumUrl || extraImages[t].url);
          if (thumbBuf) {
            doc.image(thumbBuf, 42 + t * (thumbW + 8), cursorY, {
              fit: [thumbW, 68],
            });
          }
        }
        cursorY += 80;
      }

      const specX = orientation === 'landscape' ? 42 + imgWidth + 24 : 42;
      const specY = orientation === 'landscape' ? mediaY : cursorY;
      const specW = orientation === 'landscape' ? contentWidth - imgWidth - 24 : contentWidth;

      doc
        .font('Helvetica-Bold')
        .fontSize(11)
        .fillColor('#18181B')
        .text('Specifications & Origin', specX, specY);

      const specs: [string, string][] = [
        ['Material', p.materialType || '—'],
        ['Colour / Vein', `${p.colour || '—'}${p.pattern ? ` (${p.pattern})` : ''}`],
        ['Surface Finish', p.surfaceFinish || '—'],
        [
          'Dimensions',
          p.thicknessMm
            ? `${p.lengthMm || '—'} × ${p.widthMm || '—'} × ${p.thicknessMm} mm`
            : 'Custom Slab',
        ],
        ['Origin', p.originDetails?.countryOfOrigin || p.originDetails?.manufacturingLocation || p.originType.replace('_', ' ')],
        ['Recommended Use', p.usage || 'Architectural Flooring & Cladding'],
      ];

      if (p.technicalSpecs?.waterAbsorption) {
        specs.push(['Water Absorption', p.technicalSpecs.waterAbsorption]);
      }
      if (p.technicalSpecs?.compressiveStrength) {
        specs.push(['Compressive Strength', p.technicalSpecs.compressiveStrength]);
      }

      if (canSeeCommercial && commercialMap[p.id]) {
        const c = commercialMap[p.id];
        specs.push([
          'Commercial Rate',
          `${c.currency} ${c.sellingPrice.toFixed(2)} / ${c.priceUnit} (MOQ: ${c.minOrderQuantity || 1})`,
        ]);
      }

      let rowY = specY + 18;
      for (const [label, value] of specs) {
        if (rowY > pageHeight - 95) break;
        doc.font('Helvetica-Bold').fontSize(9).fillColor('#6F6C66').text(label, specX, rowY, {
          width: 120,
        });
        doc.font('Helvetica').fontSize(9.5).fillColor('#18181B').text(value, specX + 125, rowY, {
          width: specW - 125,
        });
        rowY += 16;
      }

      if (p.description && rowY < pageHeight - 75) {
        doc
          .font('Helvetica')
          .fontSize(9)
          .fillColor('#3F3F46')
          .text(p.description.slice(0, 420), specX, rowY + 8, {
            width: specW,
            lineGap: 2,
          });
      }
    }
  } else {
    // Multi-per-page (3 concise architectural rows per page)
    let y = 92;
    for (let i = 0; i < permittedProducts.length; i++) {
      if (y > pageHeight - 175) {
        doc.addPage();
        drawHeader(catalogueTitle);
        y = 92;
      }

      const p = permittedProducts[i];
      doc.rect(42, y, contentWidth, 148).lineWidth(0.6).strokeColor('#E5E2DC').stroke();

      const imgBuf = await resolveSafeImageBuffer(p.mainImageUrl);
      if (imgBuf) {
        doc.image(imgBuf, 52, y + 12, { fit: [155, 124] });
      }

      const textX = 222;
      const textW = contentWidth - 190;
      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor('#B08D57')
        .text(`${p.productCode}  ·  ${p.categoryName}`, textX, y + 14);
      doc
        .font('Helvetica-Bold')
        .fontSize(14)
        .fillColor('#18181B')
        .text(p.productName, textX, y + 27, { width: textW });
      doc
        .font('Helvetica')
        .fontSize(9)
        .fillColor('#52525B')
        .text(
          `${p.materialType} · ${p.colour} · ${p.surfaceFinish} · ${p.originDetails?.countryOfOrigin || p.originType.replace('_', ' ')}`,
          textX,
          y + 47,
          { width: textW },
        );
      if (p.description) {
        doc
          .font('Helvetica')
          .fontSize(8.5)
          .fillColor('#6F6C66')
          .text(p.description.slice(0, 180), textX, y + 66, { width: textW });
      }
      if (canSeeCommercial && commercialMap[p.id]) {
        const c = commercialMap[p.id];
        doc
          .font('Helvetica-Bold')
          .fontSize(9.5)
          .fillColor('#18181B')
          .text(`Rate: ${c.currency} ${c.sellingPrice.toFixed(2)} / ${c.priceUnit}`, textX, y + 118);
      }

      y += 164;
    }
  }

  doc.end();
});

/**
 * Generates properly formatted XLSX Excel workbooks with frozen header, filters, and restricted commercial columns.
 */
exportRouter.post(
  '/exports/excel',
  requireAuth,
  requirePermission(['SUPER_ADMIN', 'ADMIN', 'SALES_MANAGER'], 'exports:excel'),
  async (req: AuthenticatedRequest, res: Response) => {
    const productsInput: Product[] = Array.isArray(req.body?.products) ? req.body.products : [];
    const includeCommercial = Boolean(req.body?.includeCommercial);
    const commercialMap: Record<string, ProductCommercial> =
      req.body?.commercialMap && typeof req.body.commercialMap === 'object'
        ? req.body.commercialMap
        : {};

    const canSeeCommercial =
      includeCommercial &&
      hasRoleOrPermission(req, ['SUPER_ADMIN', 'ADMIN'], 'products:commercial');

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Pietra Atelier';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet('Marble Catalogue', {
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    const columns: Partial<ExcelJS.Column>[] = [
      { header: 'Product ID', key: 'id', width: 18 },
      { header: 'Product Code', key: 'productCode', width: 16 },
      { header: 'Product Name', key: 'productName', width: 28 },
      { header: 'Category', key: 'categoryName', width: 18 },
      { header: 'Brand', key: 'brandName', width: 18 },
      { header: 'Origin Type', key: 'originType', width: 18 },
      { header: 'Country', key: 'country', width: 16 },
      { header: 'Manufacturer', key: 'manufacturer', width: 22 },
      { header: 'Material', key: 'materialType', width: 14 },
      { header: 'Colour', key: 'colour', width: 18 },
      { header: 'Design', key: 'design', width: 16 },
      { header: 'Finish', key: 'surfaceFinish', width: 16 },
      { header: 'Thickness (mm)', key: 'thicknessMm', width: 15 },
      { header: 'Length (mm)', key: 'lengthMm', width: 14 },
      { header: 'Width (mm)', key: 'widthMm', width: 14 },
      { header: 'Weight (kg)', key: 'weightKg', width: 13 },
      { header: 'Unit', key: 'measurementUnit', width: 12 },
      { header: 'Description', key: 'description', width: 42 },
      { header: 'Status', key: 'status', width: 16 },
      { header: 'Created Date', key: 'createdAt', width: 18 },
    ];

    if (canSeeCommercial) {
      columns.push(
        { header: 'Purchase Price', key: 'purchasePrice', width: 16 },
        { header: 'Selling Price', key: 'sellingPrice', width: 16 },
        { header: 'Currency', key: 'currency', width: 10 },
        { header: 'Supplier Name', key: 'supplierName', width: 22 },
      );
    }

    sheet.columns = columns;

    // Style header row
    const headerRow = sheet.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF18181B' },
    };
    headerRow.height = 24;

    for (const p of productsInput) {
      const c = commercialMap[p.id];
      const rowData: Record<string, unknown> = {
        id: p.id,
        productCode: p.productCode,
        productName: p.productName,
        categoryName: p.categoryName,
        brandName: p.brandName || '',
        originType: p.originType,
        country: p.originDetails?.countryOfOrigin || '',
        manufacturer:
          p.manufacturer ||
          p.originDetails?.manufacturer ||
          p.originDetails?.manufacturingCompany ||
          '',
        materialType: p.materialType,
        colour: p.colour,
        design: p.design || '',
        surfaceFinish: p.surfaceFinish,
        thicknessMm: p.thicknessMm ?? '',
        lengthMm: p.lengthMm ?? '',
        widthMm: p.widthMm ?? '',
        weightKg: p.weightKg ?? '',
        measurementUnit: p.measurementUnit || 'sq.m',
        description: p.description || '',
        status: p.status,
        createdAt: typeof p.createdAt === 'string' ? p.createdAt.slice(0, 10) : '',
      };

      if (canSeeCommercial && c) {
        rowData.purchasePrice = c.purchasePrice;
        rowData.sellingPrice = c.sellingPrice;
        rowData.currency = c.currency;
        rowData.supplierName = c.supplierName || '';
      }

      sheet.addRow(rowData);
    }

    sheet.autoFilter = {
      from: 'A1',
      to: { row: 1, column: columns.length },
    };

    // Origin Summary worksheet
    const originSheet = workbook.addWorksheet('Origin Breakdown');
    originSheet.columns = [
      { header: 'Origin Classification', key: 'origin', width: 28 },
      { header: 'Product Count', key: 'count', width: 18 },
    ];
    originSheet.getRow(1).font = { bold: true };
    const counts = productsInput.reduce<Record<string, number>>((acc, p) => {
      acc[p.originType] = (acc[p.originType] || 0) + 1;
      return acc;
    }, {});
    for (const [origin, count] of Object.entries(counts)) {
      originSheet.addRow({ origin, count });
    }

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="pietra-catalogue-${Date.now()}.xlsx"`,
    );

    await workbook.xlsx.write(res);
    res.end();
  },
);

/**
 * Generates UTF-8 CSV export with BOM for Excel compatibility.
 */
exportRouter.post(
  '/exports/csv',
  requireAuth,
  requirePermission(['SUPER_ADMIN', 'ADMIN', 'SALES_MANAGER'], 'exports:excel'),
  async (req: AuthenticatedRequest, res: Response) => {
    const productsInput: Product[] = Array.isArray(req.body?.products) ? req.body.products : [];
    const headers = [
      'Product ID',
      'Product Code',
      'Product Name',
      'Category',
      'Brand',
      'Origin Type',
      'Country',
      'Manufacturer',
      'Material',
      'Colour',
      'Finish',
      'Thickness (mm)',
      'Status',
    ];

    const escapeCsv = (val: unknown): string => {
      const str = String(val ?? '');
      if (/[",\n\r]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const lines = [headers.join(',')];
    for (const p of productsInput) {
      lines.push(
        [
          p.id,
          p.productCode,
          p.productName,
          p.categoryName,
          p.brandName || '',
          p.originType,
          p.originDetails?.countryOfOrigin || '',
          p.manufacturer || p.originDetails?.manufacturingCompany || '',
          p.materialType,
          p.colour,
          p.surfaceFinish,
          p.thicknessMm ?? '',
          p.status,
        ]
          .map(escapeCsv)
          .join(','),
      );
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="pietra-catalogue-${Date.now()}.csv"`,
    );
    res.send('\uFEFF' + lines.join('\r\n'));
  },
);

/**
 * Generates PNG or SVG QR code pointing strictly to the public/app product slug URL.
 * Never embeds confidential product details inside the QR payload.
 */
exportRouter.get('/products/:id/qr', async (req: Request, res: Response) => {
  const slug = String(req.query.slug || req.params.id || '').replace(/[^a-zA-Z0-9\-_]/g, '');
  const format = req.query.format === 'svg' ? 'svg' : 'png';
  const appBase = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
  const targetUrl = `${appBase}/product/${slug}`;

  try {
    if (format === 'svg') {
      const svg = await QRCode.toString(targetUrl, {
        type: 'svg',
        margin: 2,
        color: { dark: '#18181B', light: '#FFFFFF' },
      });
      res.setHeader('Content-Type', 'image/svg+xml');
      res.send(svg);
      return;
    }

    const buffer = await QRCode.toBuffer(targetUrl, {
      type: 'png',
      width: 480,
      margin: 2,
      color: { dark: '#18181B', light: '#FFFFFF' },
    });
    res.setHeader('Content-Type', 'image/png');
    res.send(buffer);
  } catch (err) {
    console.error('QR generation failed:', err);
    res.status(500).json({ error: 'Failed to generate QR code' });
  }
});
