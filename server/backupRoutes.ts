import { Router, type Response } from 'express';
import * as archiverNs from 'archiver';
import AdmZip from 'adm-zip';

const createArchive = ((archiverNs as unknown as { default?: unknown }).default ??
  archiverNs) as unknown as (
  format: 'zip',
  options?: { zlib?: { level?: number } },
) => archiverNs.Archiver;
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import {
  fetchFirestoreCollection,
  fetchFirestoreDoc,
  requireAuth,
  requirePermission,
  type AuthenticatedRequest,
} from './authMiddleware.ts';
import { STORAGE_BASE, UPLOADS_DIR } from './mediaRoutes.ts';

const BACKUPS_DIR = path.resolve(STORAGE_BASE, 'backups');
const SAFE_BACKUP_FILE = /^pietra-backup-[a-zA-Z0-9_\-]+\.zip$/;

const backupUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024 },
});

function confineBackupPath(filename: string): string | null {
  if (!SAFE_BACKUP_FILE.test(filename)) return null;
  const candidate = path.resolve(BACKUPS_DIR, filename);
  if (!candidate.startsWith(BACKUPS_DIR + path.sep)) return null;
  return candidate;
}

export const backupRouter = Router();

/**
 * List available server-side backup archives (Admin only, stored outside public dirs).
 */
backupRouter.get(
  '/backups',
  requireAuth,
  requirePermission(['SUPER_ADMIN', 'ADMIN'], 'backups:manage'),
  async (_req: AuthenticatedRequest, res: Response) => {
    await fs.mkdir(BACKUPS_DIR, { recursive: true });
    const entries = await fs.readdir(BACKUPS_DIR, { withFileTypes: true });
    const files: {
      filename: string;
      sizeBytes: number;
      createdAt: string;
      checksum?: string;
    }[] = [];

    for (const entry of entries) {
      if (entry.isFile() && SAFE_BACKUP_FILE.test(entry.name)) {
        const fullPath = confineBackupPath(entry.name);
        if (!fullPath) continue;
        const stat = await fs.stat(fullPath);
        let checksum: string | undefined;
        try {
          const zip = new AdmZip(fullPath);
          const manifestEntry = zip.getEntry('manifest.json');
          if (manifestEntry) {
            const parsed = JSON.parse(manifestEntry.getData().toString('utf8'));
            checksum = parsed.sha256;
          }
        } catch {
          // ignore unreadable manifest
        }
        files.push({
          filename: entry.name,
          sizeBytes: stat.size,
          createdAt: stat.birthtime.toISOString(),
          checksum,
        });
      }
    }

    files.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ backups: files });
  },
);

/**
 * Create a full backup ZIP containing Firestore collections, uploaded product images,
 * company settings, and a SHA-256 verification manifest.
 */
backupRouter.post(
  '/backups/create',
  requireAuth,
  requirePermission(['SUPER_ADMIN', 'ADMIN'], 'backups:manage'),
  async (req: AuthenticatedRequest, res: Response) => {
    await fs.mkdir(BACKUPS_DIR, { recursive: true });
    await fs.mkdir(UPLOADS_DIR, { recursive: true });

    const token = req.idToken!;
    const [
      products,
      productCommercial,
      categories,
      brands,
      countries,
      presentations,
      users,
      publicSettings,
      securitySettings,
    ] = await Promise.all([
      fetchFirestoreCollection('products', token, 500),
      fetchFirestoreCollection('product_commercial', token, 500),
      fetchFirestoreCollection('categories', token, 200),
      fetchFirestoreCollection('brands', token, 200),
      fetchFirestoreCollection('countries', token, 300),
      fetchFirestoreCollection('presentations', token, 300),
      fetchFirestoreCollection('users', token, 300),
      fetchFirestoreDoc('company_settings/public', token),
      fetchFirestoreDoc('company_settings/security', token),
    ]);

    const snapshot = {
      exportedAt: new Date().toISOString(),
      exportedBy: req.user?.email || req.user?.uid,
      collections: {
        products,
        product_commercial: productCommercial,
        categories,
        brands,
        countries,
        presentations,
        users,
        company_settings: {
          public: publicSettings,
          security: securitySettings,
        },
      },
    };

    const snapshotJson = JSON.stringify(snapshot, null, 2);
    const sha256 = crypto.createHash('sha256').update(snapshotJson).digest('hex');

    const manifest = {
      version: '1.0.0',
      system: 'Pietra Atelier Marble Catalogue',
      createdAt: snapshot.exportedAt,
      createdBy: snapshot.exportedBy,
      sha256,
      counts: {
        products: products.length,
        commercial: productCommercial.length,
        categories: categories.length,
        brands: brands.length,
        presentations: presentations.length,
        users: users.length,
      },
    };

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `pietra-backup-${stamp}.zip`;
    const targetPath = confineBackupPath(filename);
    if (!targetPath) {
      res.status(500).json({ error: 'Failed to resolve backup archive path' });
      return;
    }

    await new Promise<void>((resolve, reject) => {
      const output = fsSync.createWriteStream(targetPath);
      const archive = createArchive('zip', { zlib: { level: 9 } });

      output.on('close', resolve);
      archive.on('error', reject);

      archive.pipe(output);
      archive.append(snapshotJson, { name: 'database-snapshot.json' });
      archive.append(JSON.stringify(manifest, null, 2), { name: 'manifest.json' });
      archive.directory(UPLOADS_DIR, 'uploads/products');
      archive.finalize();
    });

    const stat = await fs.stat(targetPath);
    res.status(201).json({
      backup: {
        filename,
        sizeBytes: stat.size,
        manifest,
      },
    });
  },
);

/**
 * Download an existing backup archive (Admin only).
 */
backupRouter.get(
  '/backups/:filename/download',
  requireAuth,
  requirePermission(['SUPER_ADMIN', 'ADMIN'], 'backups:manage'),
  async (req: AuthenticatedRequest, res: Response) => {
    const filename = String(req.params.filename || '');
    const targetPath = confineBackupPath(filename);
    if (!targetPath) {
      res.status(400).json({ error: 'Invalid backup filename' });
      return;
    }
    try {
      await fs.access(targetPath);
      res.download(targetPath, filename);
    } catch {
      res.status(404).json({ error: 'Backup archive not found' });
    }
  },
);

/**
 * Validate a backup archive checksum & integrity before permitting restore.
 */
backupRouter.post(
  '/backups/validate',
  requireAuth,
  requirePermission(['SUPER_ADMIN', 'ADMIN'], 'backups:manage'),
  backupUpload.single('backup'),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      let zip: AdmZip;
      if (req.file) {
        zip = new AdmZip(req.file.buffer);
      } else if (typeof req.body?.filename === 'string') {
        const target = confineBackupPath(req.body.filename);
        if (!target) {
          res.status(400).json({ error: 'Invalid backup filename' });
          return;
        }
        zip = new AdmZip(target);
      } else {
        res.status(400).json({ error: 'Provide a backup file or filename to validate' });
        return;
      }

      const manifestEntry = zip.getEntry('manifest.json');
      const snapshotEntry = zip.getEntry('database-snapshot.json');
      if (!manifestEntry || !snapshotEntry) {
        res.status(400).json({ valid: false, error: 'Archive missing manifest or snapshot JSON' });
        return;
      }

      const manifest = JSON.parse(manifestEntry.getData().toString('utf8'));
      const snapshotRaw = snapshotEntry.getData().toString('utf8');
      const computedHash = crypto.createHash('sha256').update(snapshotRaw).digest('hex');

      if (computedHash !== manifest.sha256) {
        res.status(400).json({
          valid: false,
          error: 'Backup checksum mismatch — archive may be corrupted or tampered with.',
        });
        return;
      }

      const snapshot = JSON.parse(snapshotRaw);
      res.json({
        valid: true,
        manifest,
        snapshot,
      });
    } catch (error) {
      console.error('Backup validation failed:', error);
      res.status(400).json({ valid: false, error: 'Invalid or unreadable backup archive' });
    }
  },
);

/**
 * Restore media files from a verified server backup archive and return verified snapshot
 * after explicit confirmation.
 */
backupRouter.post(
  '/backups/restore',
  requireAuth,
  requirePermission(['SUPER_ADMIN', 'ADMIN'], 'backups:manage'),
  async (req: AuthenticatedRequest, res: Response) => {
    if (req.body?.confirmRestore !== true) {
      res.status(400).json({ error: 'Explicit restore confirmation is required' });
      return;
    }

    const filename = String(req.body?.filename || '');
    const targetPath = confineBackupPath(filename);
    if (!targetPath) {
      res.status(400).json({ error: 'Invalid backup filename' });
      return;
    }

    try {
      const zip = new AdmZip(targetPath);
      const manifestEntry = zip.getEntry('manifest.json');
      const snapshotEntry = zip.getEntry('database-snapshot.json');

      if (!manifestEntry || !snapshotEntry) {
        res.status(400).json({ error: 'Backup archive failed integrity verification' });
        return;
      }

      const manifest = JSON.parse(manifestEntry.getData().toString('utf8'));
      const snapshotRaw = snapshotEntry.getData().toString('utf8');
      const computedHash = crypto.createHash('sha256').update(snapshotRaw).digest('hex');

      if (computedHash !== manifest.sha256) {
        res.status(400).json({ error: 'Refusing restore: SHA-256 verification failed' });
        return;
      }

      // Safely extract uploaded product media entries strictly inside UPLOADS_DIR
      let restoredMediaCount = 0;
      for (const entry of zip.getEntries()) {
        if (!entry.isDirectory && entry.entryName.startsWith('uploads/products/')) {
          const rel = entry.entryName.replace(/^uploads\/products\//, '');
          const dest = path.resolve(UPLOADS_DIR, rel);
          if (dest.startsWith(UPLOADS_DIR + path.sep)) {
            await fs.mkdir(path.dirname(dest), { recursive: true });
            await fs.writeFile(dest, entry.getData());
            restoredMediaCount++;
          }
        }
      }

      const snapshot = JSON.parse(snapshotRaw);
      res.json({
        restored: true,
        restoredMediaCount,
        manifest,
        snapshot,
      });
    } catch (error) {
      console.error('Restore failed:', error);
      res.status(500).json({ error: 'Failed to restore from backup archive' });
    }
  },
);
