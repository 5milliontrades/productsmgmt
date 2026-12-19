import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  logOutFirebase,
  OperationType,
  signInWithGoogle,
} from '../lib/firebase.ts';
import { ensureStarterCatalogueSeeded } from '../lib/firestoreRepo.ts';
import { ROLE_DEFAULT_PERMISSIONS, type PermissionKey, type UserProfile } from '../shared/types.ts';

const BOOTSTRAP_SUPER_ADMIN_EMAIL = 'nsarraf69@gmail.com';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  authError: string | null;
  seedingInProgress: boolean;
  autoSeedMessage: string | null;
  clearAutoSeedMessage: () => void;
  signIn: () => Promise<void>;
  logOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  hasPermission: (perm: PermissionKey) => boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  isStaff: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [seedingInProgress, setSeedingInProgress] = useState(false);
  const [autoSeedMessage, setAutoSeedMessage] = useState<string | null>(null);
  const seededUidRef = useRef<string | null>(null);

  const clearAutoSeedMessage = useCallback(() => {
    setAutoSeedMessage(null);
  }, []);

  const syncUserProfile = useCallback(async (firebaseUser: User) => {
    const userPath = `users/${firebaseUser.uid}`;
    const userRef = doc(db, 'users', firebaseUser.uid);
    const isBootstrap =
      firebaseUser.email?.toLowerCase() === BOOTSTRAP_SUPER_ADMIN_EMAIL &&
      firebaseUser.emailVerified;

    let resolvedProfile: UserProfile;
    try {
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        const existing = snap.data() as UserProfile;
        // Update lastLoginAt & displayName if changed
        await updateDoc(userRef, {
          displayName: firebaseUser.displayName || existing.displayName || 'Staff Member',
          lastLoginAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        resolvedProfile = { ...existing };
        setProfile(resolvedProfile);
      } else {
        const initialRole = isBootstrap ? 'SUPER_ADMIN' : 'VIEWER';
        const initialPerms = isBootstrap
          ? ROLE_DEFAULT_PERMISSIONS.SUPER_ADMIN
          : ROLE_DEFAULT_PERMISSIONS.VIEWER;

        resolvedProfile = {
          uid: firebaseUser.uid,
          email: firebaseUser.email || '',
          displayName: firebaseUser.displayName || firebaseUser.email || 'Team Member',
          role: initialRole,
          permissions: initialPerms,
          isActive: true,
        };

        await setDoc(userRef, {
          ...resolvedProfile,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          lastLoginAt: serverTimestamp(),
        });
        setProfile(resolvedProfile);
      }

      // Log sign-in activity for staff audit trail
      const logId = `login_${firebaseUser.uid}_${Date.now()}`;
      await setDoc(doc(db, 'activity_logs', logId), {
        id: logId,
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
        action: 'USER_LOGIN',
        entityType: 'USER',
        entityId: firebaseUser.uid,
        summary: `Signed in as ${firebaseUser.email || firebaseUser.uid}`,
        createdAt: serverTimestamp(),
      }).catch(() => undefined);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, userPath);
    }

    // Idempotent auto-seed on first verified Super Admin sign-in
    const isSuperAdminAccount =
      firebaseUser.emailVerified &&
      (isBootstrap || (resolvedProfile.isActive && resolvedProfile.role === 'SUPER_ADMIN'));

    if (isSuperAdminAccount && seededUidRef.current !== firebaseUser.uid) {
      seededUidRef.current = firebaseUser.uid;
      setSeedingInProgress(true);
      try {
        const didSeed = await ensureStarterCatalogueSeeded(
          firebaseUser.uid,
          firebaseUser.email || '',
        );
        if (didSeed) {
          setAutoSeedMessage(
            'Starter stone catalogue, categories, brands, and company settings have been automatically synced to Firestore.',
          );
        }
      } finally {
        setSeedingInProgress(false);
      }
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthError(null);
      if (firebaseUser) {
        try {
          await syncUserProfile(firebaseUser);
        } catch (err) {
          setAuthError(err instanceof Error ? err.message : 'Failed to load user profile');
        }
      } else {
        setProfile(null);
        seededUidRef.current = null;
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, [syncUserProfile]);

  const signIn = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled or failed';
      setAuthError(msg);
      throw err;
    }
  }, []);

  const logOut = useCallback(async () => {
    await logOutFirebase();
    setProfile(null);
    setAutoSeedMessage(null);
    seededUidRef.current = null;
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!auth.currentUser) return;
    const snap = await getDoc(doc(db, 'users', auth.currentUser.uid));
    if (snap.exists()) {
      setProfile(snap.data() as UserProfile);
    }
  }, []);

  const isSuperAdmin = Boolean(
    profile?.isActive &&
      (profile.role === 'SUPER_ADMIN' ||
        (user?.email?.toLowerCase() === BOOTSTRAP_SUPER_ADMIN_EMAIL && user?.emailVerified)),
  );
  const isAdmin = Boolean(isSuperAdmin || (profile?.isActive && profile.role === 'ADMIN'));
  const isStaff = Boolean(profile?.isActive);

  const hasPermission = useCallback(
    (perm: PermissionKey): boolean => {
      if (!profile || !profile.isActive) return false;
      if (isAdmin) return true;
      return profile.permissions.includes(perm);
    },
    [profile, isAdmin],
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        authReady,
        authError,
        seedingInProgress,
        autoSeedMessage,
        clearAutoSeedMessage,
        signIn,
        logOut,
        refreshProfile,
        hasPermission,
        isAdmin,
        isSuperAdmin,
        isStaff,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
