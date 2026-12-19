# Pietra Atelier — Marble & Stone Digital Product Catalogue

Centralized, installable Progressive Web Application (PWA) for marble & stone product management, multi-angle sample photography, public catalogue browsing, mobile seller showroom presentations, PDF/Excel/CSV exports, QR labeling, offline IndexedDB synchronization, and verified system backups.

## Architecture
- **Frontend**: React 19, TypeScript, Tailwind CSS v4, React Router, TanStack Query, Zod, Recharts, `vite-plugin-pwa`, IndexedDB (`idb`)
- **Backend**: Node.js, Express, TypeScript (`tsx`), Multer + Sharp (WebP optimization & thumbnailing), PDFKit, ExcelJS, QRCode, Archiver / AdmZip, OpenAPI 3.0 Swagger UI (`/api/docs`)
- **Database & Auth**: Cloud Firestore + Firebase Authentication (Google Sign-In) with hardened Eight-Pillar `firestore.rules`

## Windows & Local Development Setup
1. Install **Node.js 22 LTS** (from `nodejs.org`).
2. Copy `.env.example` to `.env` and adjust `APP_URL`, `STORAGE_DIR`, and `INITIAL_ADMIN_EMAIL`.
3. Install dependencies:
   ```powershell
   npm install
   ```
4. Start the unified full-stack server (port `3000`):
   ```powershell
   npm run dev
   ```
5. Open `http://localhost:3000/catalogue` in your browser, or `http://localhost:3000/api/docs` for Swagger API documentation.

## Production Deployment (Docker Compose with HTTPS Reverse Proxy)
1. Build and start the application and Caddy HTTPS proxy:
   ```powershell
   docker compose up -d --build
   ```
2. Persistent product photographs and backup archives are stored in the `pietra_storage` Docker volume (`/app/storage/uploads/products` and `/app/storage/backups`), outside the public web root.

## Testing & Verification
- Type check: `npm run lint`
- Automated tests: `npm test`
- Firestore security rules lint: `npx eslint firestore.rules`
- Production build: `npm run build`

## Backup & Restore
- Sign in as `SUPER_ADMIN` or `ADMIN` and open **Admin Console → Backup & Restore**.
- Click **Create Backup Now** to export all collections, company settings, and uploaded product photographs into a SHA-256 verified `.zip` archive.
- Use **Validate & Restore** to verify checksum integrity before restoring any archive.
