import type { Request, Response, NextFunction } from 'express';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };
import type { PermissionKey, UserProfile, UserRole } from '../src/shared/types.ts';

const adminApp = getApps().length
  ? getApp()
  : initializeApp({
      projectId: firebaseConfig.projectId,
    });

export const adminAuth = getAuth(adminApp);

export interface AuthenticatedRequest extends Request {
  user?: DecodedIdToken;
  idToken?: string;
  userProfile?: UserProfile | null;
}

const BOOTSTRAP_ADMIN_EMAIL = (process.env.INITIAL_ADMIN_EMAIL || 'nsarraf69@gmail.com').toLowerCase();

/**
 * Unwraps a Firestore REST API document value into a plain JS object.
 */
export function decodeFirestoreValue(val: Record<string, unknown>): unknown {
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    const arr = (val.arrayValue as { values?: Record<string, unknown>[] }).values || [];
    return arr.map(decodeFirestoreValue);
  }
  if ('mapValue' in val) {
    const fields = (val.mapValue as { fields?: Record<string, Record<string, unknown>> }).fields || {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

export function decodeFirestoreDoc<T = Record<string, unknown>>(doc: {
  name?: string;
  fields?: Record<string, Record<string, unknown>>;
}): T | null {
  if (!doc || !doc.fields) return null;
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(doc.fields)) {
    result[key] = decodeFirestoreValue(value);
  }
  if (doc.name && !result.id) {
    const parts = doc.name.split('/');
    result.id = parts[parts.length - 1];
  }
  return result as T;
}

/**
 * Reads a Firestore document via REST API using the caller's own Bearer ID token
 * so Firestore Security Rules remain the single source of truth on Starter Tier.
 */
export async function fetchFirestoreDoc<T = Record<string, unknown>>(
  docPath: string,
  idToken?: string,
): Promise<T | null> {
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/${docPath}`;
  const headers: Record<string, string> = {};
  if (idToken) {
    headers['Authorization'] = `Bearer ${idToken}`;
  }
  const resp = await fetch(baseUrl, { headers });
  if (resp.status === 404 || resp.status === 403) return null;
  if (!resp.ok) {
    throw new Error(`Firestore REST error (${resp.status}) on ${docPath}`);
  }
  const json = (await resp.json()) as { name?: string; fields?: Record<string, Record<string, unknown>> };
  return decodeFirestoreDoc<T>(json);
}

export async function fetchFirestoreCollection<T = Record<string, unknown>>(
  collectionPath: string,
  idToken?: string,
  pageSize = 200,
): Promise<T[]> {
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/${collectionPath}?pageSize=${pageSize}`;
  const headers: Record<string, string> = {};
  if (idToken) {
    headers['Authorization'] = `Bearer ${idToken}`;
  }
  const resp = await fetch(baseUrl, { headers });
  if (resp.status === 403 || resp.status === 404) return [];
  if (!resp.ok) {
    throw new Error(`Firestore REST list error (${resp.status}) on ${collectionPath}`);
  }
  const json = (await resp.json()) as {
    documents?: { name?: string; fields?: Record<string, Record<string, unknown>> }[];
  };
  return (json.documents || [])
    .map((d) => decodeFirestoreDoc<T>(d))
    .filter((d): d is T => d !== null);
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing Bearer token' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    req.idToken = token;

    // Fetch user RBAC profile from Firestore using caller's token
    const profile = await fetchFirestoreDoc<UserProfile>(`users/${decoded.uid}`, token);
    if (profile && !profile.isActive) {
      res.status(403).json({ error: 'Forbidden: User account is deactivated' });
      return;
    }
    if (!profile && decoded.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL && decoded.email_verified) {
      req.userProfile = {
        uid: decoded.uid,
        email: decoded.email,
        displayName: decoded.name || 'Super Admin',
        role: 'SUPER_ADMIN',
        permissions: [],
        isActive: true,
      };
    } else {
      req.userProfile = profile;
    }
    next();
  } catch (err) {
    console.error('Token verification failed:', err);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired token' });
  }
}

export function hasRoleOrPermission(
  req: AuthenticatedRequest,
  allowedRoles: UserRole[],
  requiredPermission?: PermissionKey,
): boolean {
  const email = req.user?.email?.toLowerCase();
  if (email === BOOTSTRAP_ADMIN_EMAIL && req.user?.email_verified) {
    return true;
  }
  const profile = req.userProfile;
  if (!profile || !profile.isActive) return false;
  if (profile.role === 'SUPER_ADMIN' || profile.role === 'ADMIN') return true;
  if (allowedRoles.includes(profile.role)) return true;
  if (requiredPermission && profile.permissions.includes(requiredPermission)) return true;
  return false;
}

export function requirePermission(allowedRoles: UserRole[], permission?: PermissionKey) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!hasRoleOrPermission(req, allowedRoles, permission)) {
      res.status(403).json({ error: 'Forbidden: Insufficient permissions for this operation' });
      return;
    }
    next();
  };
}
