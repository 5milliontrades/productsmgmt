import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { requireAuth, requirePermission, type AuthenticatedRequest } from './authMiddleware.ts';

export const STORAGE_BASE = path.resolve(process.cwd(), process.env.STORAGE_DIR || 'storage');
export const UPLOADS_DIR = path.resolve(STORAGE_BASE, 'uploads', 'products');

const ALLOWED_FORMATS = new Set(['jpeg', 'jpg', 'png', 'webp']);
const SAFE_ID_REGEX = /^[a-zA-Z0-9_\-]{1,128}$/;
const SAFE_FILE_REGEX = /^[a-zA-Z0-9_\-.]{1,180}$/;

function getMaxUploadBytes(): number {
  const mb = Number(process.env.MAX_IMAGE_UPLOAD_MB || 10);
  return (Number.isFinite(mb) && mb > 0 ? mb : 10) * 1024 * 1024;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: getMaxUploadBytes(),
    files: Number(process.env.MAX_IMAGES_PER_PRODUCT || 10),
  },
});

async function ensureDir(dirPath: string): Promise<void> {
  await fs.mkdir(dirPath, { recursive: true });
}

function confinePath(baseDir: string, ...segments: string[]): string | null {
  const target = path.resolve(baseDir, ...segments);
  if (!target.startsWith(baseDir + path.sep)) {
    return null;
  }
  return target;
}

export const mediaRouter = Router();

/**
 * Upload 1-10 product sample photographs with Sharp validation & optimization.
 */
mediaRouter.post(
  '/products/:productId/images',
  requireAuth,
  requirePermission(['SUPER_ADMIN', 'ADMIN', 'PRODUCT_MANAGER'], 'images:upload'),
  upload.array('images', 10),
  async (req: AuthenticatedRequest, res: Response) => {
    const productId = String(req.params.productId || '');
    if (!SAFE_ID_REGEX.test(productId)) {
      res.status(400).json({ error: 'Invalid product ID format' });
      return;
    }

    const files = (req.files as Express.Multer.File[]) || [];
    if (files.length === 0) {
      res.status(400).json({ error: 'No image files provided' });
      return;
    }

    const productDir = confinePath(UPLOADS_DIR, productId);
    if (!productDir) {
      res.status(400).json({ error: 'Invalid storage path' });
      return;
    }
    await ensureDir(productDir);

    const viewType = String(req.body?.viewType || 'FRONT_VIEW');
    const caption = typeof req.body?.caption === 'string' ? req.body.caption.slice(0, 180) : '';
    const uploaded: {
      id: string;
      url: string;
      mediumUrl: string;
      thumbnailUrl: string;
      viewType: string;
      caption: string;
      width: number;
      height: number;
    }[] = [];

    try {
      for (const file of files) {
        // Never trust filename or MIME header alone — inspect actual binary image header via Sharp
        let metadata: Awaited<ReturnType<ReturnType<typeof sharp>['metadata']>>;
        try {
          metadata = await sharp(file.buffer, { failOn: 'error' }).metadata();
        } catch {
          res.status(400).json({ error: `Invalid or corrupted image file: ${file.originalname}` });
          return;
        }

        if (!metadata.format || !ALLOWED_FORMATS.has(metadata.format.toLowerCase())) {
          res.status(400).json({
            error: `Unsupported image format (${metadata.format || 'unknown'}). Allowed: JPG, JPEG, PNG, WEBP.`,
          });
          return;
        }

        const imageId = crypto.randomBytes(8).toString('hex');
        const originalName = `original_${imageId}.webp`;
        const mediumName = `medium_${imageId}.webp`;
        const thumbName = `thumb_${imageId}.webp`;

        const originalPath = confinePath(productDir, originalName);
        const mediumPath = confinePath(productDir, mediumName);
        const thumbPath = confinePath(productDir, thumbName);

        if (!originalPath || !mediumPath || !thumbPath) {
          res.status(400).json({ error: 'Path confinement check failed' });
          return;
        }

        // Preserve high-res compressed original (stripped of EXIF metadata for privacy/security)
        await sharp(file.buffer)
          .rotate()
          .webp({ quality: 92 })
          .toFile(originalPath);

        // Optimized showroom medium image (1280px max edge)
        await sharp(file.buffer)
          .rotate()
          .resize(1280, 960, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 84 })
          .toFile(mediumPath);

        // Fast grid & offline IndexedDB thumbnail (420px)
        await sharp(file.buffer)
          .rotate()
          .resize(420, 315, { fit: 'cover' })
          .webp({ quality: 78 })
          .toFile(thumbPath);

        uploaded.push({
          id: imageId,
          url: `/api/v1/media/${productId}/${originalName}`,
          mediumUrl: `/api/v1/media/${productId}/${mediumName}`,
          thumbnailUrl: `/api/v1/media/${productId}/${thumbName}`,
          viewType,
          caption,
          width: metadata.width || 1200,
          height: metadata.height || 900,
        });
      }

      res.status(201).json({ images: uploaded });
    } catch (error) {
      console.error('Image upload processing error:', error);
      res.status(500).json({ error: 'Failed to process uploaded product images' });
    }
  },
);

/**
 * Serve stored product media with path traversal confinement and cache headers.
 */
mediaRouter.get('/media/:productId/:filename', async (req: Request, res: Response) => {
  const productId = String(req.params.productId || '');
  const filename = String(req.params.filename || '');

  if (!SAFE_ID_REGEX.test(productId) || !SAFE_FILE_REGEX.test(filename)) {
    res.status(400).json({ error: 'Invalid media identifier' });
    return;
  }

  const filePath = confinePath(UPLOADS_DIR, productId, filename);
  if (!filePath) {
    res.status(403).json({ error: 'Forbidden path' });
    return;
  }

  try {
    await fs.access(filePath);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(filePath);
  } catch {
    res.status(404).json({ error: 'Product image not found' });
  }
});

/**
 * Delete stored image variants for a product.
 */
mediaRouter.delete(
  '/products/:productId/images/:imageId',
  requireAuth,
  requirePermission(['SUPER_ADMIN', 'ADMIN', 'PRODUCT_MANAGER'], 'images:upload'),
  async (req: AuthenticatedRequest, res: Response) => {
    const productId = String(req.params.productId || '');
    const imageId = String(req.params.imageId || '');

    if (!SAFE_ID_REGEX.test(productId) || !SAFE_ID_REGEX.test(imageId)) {
      res.status(400).json({ error: 'Invalid identifier' });
      return;
    }

    const prefixes = [`original_${imageId}.webp`, `medium_${imageId}.webp`, `thumb_${imageId}.webp`];
    for (const fname of prefixes) {
      const target = confinePath(UPLOADS_DIR, productId, fname);
      if (target) {
        await fs.unlink(target).catch(() => undefined);
      }
    }

    res.json({ deleted: true, imageId });
  },
);
