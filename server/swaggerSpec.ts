import { Router, type Request, type Response } from 'express';

export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Pietra Atelier — Marble & Stone Catalogue API',
    version: '1.0.0',
    description:
      'REST API for product media processing (Sharp), PDF/Excel/CSV catalogue exports, QR code generation, Admin backup/restore archives, and public catalogue endpoints.',
  },
  servers: [{ url: '/api/v1', description: 'Version 1 API' }],
  components: {
    securitySchemes: {
      BearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'Firebase ID Token (JWT)',
      },
    },
  },
  paths: {
    '/health': {
      get: {
        tags: ['System'],
        summary: 'API health check',
        responses: { '200': { description: 'Service operational' } },
      },
    },
    '/public/catalogue': {
      get: {
        tags: ['Public Catalogue'],
        summary: 'Search, filter, sort, and paginate published public products (field-filtered)',
        parameters: [
          { name: 'q', in: 'query', schema: { type: 'string' } },
          { name: 'category', in: 'query', schema: { type: 'string' } },
          { name: 'material', in: 'query', schema: { type: 'string' } },
          { name: 'originType', in: 'query', schema: { type: 'string' } },
          { name: 'colour', in: 'query', schema: { type: 'string' } },
          { name: 'sort', in: 'query', schema: { type: 'string' } },
          { name: 'page', in: 'query', schema: { type: 'integer' } },
          { name: 'limit', in: 'query', schema: { type: 'integer' } },
        ],
        responses: { '200': { description: 'Paginated public products' } },
      },
    },
    '/public/products/{slug}': {
      get: {
        tags: ['Public Catalogue'],
        summary: 'Get single published public product by slug (commercial fields stripped)',
        parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Public product record' }, '404': { description: 'Not found' } },
      },
    },
    '/public/categories': {
      get: {
        tags: ['Public Catalogue'],
        summary: 'List active stone categories',
        responses: { '200': { description: 'Category list' } },
      },
    },
    '/products/{productId}/images': {
      post: {
        tags: ['Media'],
        summary: 'Upload & Sharp-optimize 1-10 product sample photographs (JPG/PNG/WEBP)',
        security: [{ BearerAuth: [] }],
        parameters: [{ name: 'productId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '201': { description: 'Processed image variants created' }, '400': { description: 'Invalid image' }, '401': { description: 'Unauthorized' } },
      },
    },
    '/media/{productId}/{filename}': {
      get: {
        tags: ['Media'],
        summary: 'Serve optimized product photograph outside public src directory',
        parameters: [
          { name: 'productId', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'filename', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'WebP image stream' }, '404': { description: 'Not found' } },
      },
    },
    '/products/{productId}/images/{imageId}': {
      delete: {
        tags: ['Media'],
        summary: 'Delete stored product image variants',
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: 'productId', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'imageId', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Deleted' } },
      },
    },
    '/products/{id}/qr': {
      get: {
        tags: ['QR Codes'],
        summary: 'Generate PNG or SVG QR code pointing to /product/:slug',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'slug', in: 'query', schema: { type: 'string' } },
          { name: 'format', in: 'query', schema: { type: 'string', enum: ['png', 'svg'] } },
        ],
        responses: { '200': { description: 'QR image' } },
      },
    },
    '/exports/pdf': {
      post: {
        tags: ['Exports'],
        summary: 'Generate A4 PDF catalogue or spec sheet with embedded photographs',
        responses: { '200': { description: 'PDF binary stream' } },
      },
    },
    '/exports/excel': {
      post: {
        tags: ['Exports'],
        summary: 'Generate styled XLSX Excel workbook (commercial columns restricted by role)',
        security: [{ BearerAuth: [] }],
        responses: { '200': { description: 'XLSX binary stream' } },
      },
    },
    '/exports/csv': {
      post: {
        tags: ['Exports'],
        summary: 'Generate UTF-8 CSV export',
        security: [{ BearerAuth: [] }],
        responses: { '200': { description: 'CSV text stream' } },
      },
    },
    '/backups': {
      get: {
        tags: ['Backups'],
        summary: 'List server-side backup archives (Admin only)',
        security: [{ BearerAuth: [] }],
        responses: { '200': { description: 'Backup list' } },
      },
    },
    '/backups/create': {
      post: {
        tags: ['Backups'],
        summary: 'Create verified ZIP backup of Firestore collections, settings & uploaded media',
        security: [{ BearerAuth: [] }],
        responses: { '201': { description: 'Backup created' } },
      },
    },
    '/backups/{filename}/download': {
      get: {
        tags: ['Backups'],
        summary: 'Download a backup ZIP archive (Admin only)',
        security: [{ BearerAuth: [] }],
        parameters: [{ name: 'filename', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'ZIP file download' } },
      },
    },
    '/backups/validate': {
      post: {
        tags: ['Backups'],
        summary: 'Validate backup archive manifest & SHA-256 checksum prior to restore',
        security: [{ BearerAuth: [] }],
        responses: { '200': { description: 'Validation result' } },
      },
    },
    '/backups/restore': {
      post: {
        tags: ['Backups'],
        summary: 'Restore validated media & snapshot data after confirmation',
        security: [{ BearerAuth: [] }],
        responses: { '200': { description: 'Restore summary' } },
      },
    },
  },
};

export const swaggerRouter = Router();

swaggerRouter.get('/v1/openapi.json', (_req: Request, res: Response) => {
  res.json(openApiSpec);
});

swaggerRouter.get('/docs', (_req: Request, res: Response) => {
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Pietra Atelier — API Documentation</title>
    <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5.17.14/swagger-ui.css" />
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="https://unpkg.com/swagger-ui-dist@5.17.14/swagger-ui-bundle.js"></script>
    <script>
      window.ui = SwaggerUIBundle({
        url: '/api/v1/openapi.json',
        dom_id: '#swagger-ui',
        presets: [SwaggerUIBundle.presets.apis, SwaggerUIBundle.SwaggerUIStandalonePreset],
      });
    </script>
  </body>
</html>`;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(html);
});
