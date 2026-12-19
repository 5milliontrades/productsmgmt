# Security Specification & Payload-First TDD (`security_spec.md`)

## 1. Data Invariants
1. **Commercial & Supplier Vault Isolation**: Public visitors and unauthorized staff roles must NEVER read `product_commercial/{productId}` (purchasePrice, sellingPrice, supplierName, supplierContact, supplierReference, internalRemarks).
2. **Public Catalogue Visibility Gate**: Unauthenticated visitors may ONLY read `/products/{productId}` where `status == 'PUBLISHED' && isPublic == true`. Draft, pending, inactive, archived, and private products must return `PERMISSION_DENIED`.
3. **Self-Assigned Role Prevention**: Users creating their own `/users/{userId}` document cannot assign themselves `ADMIN`, `SUPER_ADMIN`, `PRODUCT_MANAGER`, `SALES_MANAGER`, or `SALES_REP` (unless verified bootstrap admin email).
4. **Email Verification Enforcement**: Every rule referencing `request.auth.token.email` strictly verifies `request.auth.token.email_verified == true`.
5. **Approval Workflow Integrity**: Product Managers may create/edit `DRAFT` or `PENDING_APPROVAL` products, but ONLY Admins/Super Admins may transition a product to `PUBLISHED` or `ARCHIVED`.
6. **Temporal & Relational Integrity**: `createdAt` and `updatedAt` are bound to `request.time`; `createdAt`, `createdBy`, `ownerId`, and `id` are immutable after creation.
7. **Immutable Audit Trail**: `activity_logs`, `export_logs`, `backup_logs`, and `sync_logs` reject all `update` and `delete` operations.
8. **Path Variable Hardening**: Every single-document operation validates `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Privilege Escalation**: User creates `/users/{uid}` with `{ role: "SUPER_ADMIN", permissions: ["*"] }` when email is not bootstrap admin -> **REJECTED**.
2. **Unverified Admin Spoof**: Token has `email: "nsarraf69@gmail.com"` with `email_verified: false` -> **REJECTED**.
3. **PII Blanket Read**: Signed-in `SALES_REP` calls `get` or `list` on `/users` -> **REJECTED**.
4. **Unpublished Product Leak**: Anonymous user queries `/products` without `status == 'PUBLISHED' && isPublic == true` -> **REJECTED**.
5. **Commercial Price Leak**: Anonymous user or `VIEWER` / `SALES_REP` without `products:commercial` reads `/product_commercial/{productId}` -> **REJECTED**.
6. **Shadow Ghost Field Injection**: Product Manager updates `/products/{id}` injecting `{ isVerified: true, secretOverride: 1 }` -> **REJECTED** by `affectedKeys().hasOnly(...)` & `keys().hasOnly(...)`.
7. **Approval Bypass**: Product Manager sets `status: "PUBLISHED"` during create or update -> **REJECTED**.
8. **Orphan Commercial Vault**: Admin writes `/product_commercial/nonexistent_id` where `/products/nonexistent_id` does not exist -> **REJECTED** by `exists(...)`.
9. **Client Timestamp Forgery**: Client submits `createdAt: new Date('2020-01-01')` instead of `serverTimestamp()` -> **REJECTED** by `== request.time`.
10. **Presentation Ownership Hijack**: Sales Rep updates another rep's `/presentations/{id}` or mutates `ownerId` -> **REJECTED**.
11. **Audit Log Tampering**: Even Super Admin attempts `update` or `delete` on `/activity_logs/{id}` or `/backup_logs/{id}` -> **REJECTED**.
12. **Resource Poisoning / ID Injection**: Client attempts to create `/products/../../etc/passwd` or 2KB document ID or 50-item image array -> **REJECTED** by `isValidId()` and `images.size() <= 10`.
