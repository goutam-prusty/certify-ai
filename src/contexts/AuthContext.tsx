import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  fetchCertifications,
  fetchUserEnrollments,
  getOrCreateUserProfile,
  seedCatalogToFirestore,
  updateUserProfile,
} from '../services/firestoreService';
import type {
  Certification,
  Enrollment,
  UserProfile,
} from '../types/models';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  loading: boolean;
  isAdmin: boolean;
  isEmailVerified: boolean;
  certifications: Certification[];
  enrollments: Enrollment[];
  activeCertification: Certification | null;
  activeEnrollment: Enrollment | null;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  logout: () => Promise<void>;
  refreshUserData: () => Promise<void>;
  refreshCatalog: () => Promise<void>;
  switchActiveCertification: (certificationId: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [certifications, setCertifications] = useState<Certification[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);

  const refreshCatalog = useCallback(async () => {
    const certs = await fetchCertifications(false);
    setCertifications(certs);
  }, []);

  const loadAuthenticatedState = useCallback(async (u: User) => {
    try {
      const prof = await getOrCreateUserProfile({
        uid: u.uid,
        name: u.displayName || u.email?.split('@')[0] || 'Learner',
        email: u.email || '',
        photoURL: u.photoURL || '',
        emailVerified: u.emailVerified,
      });
      setProfile(prof);

      // Auto-seed public catalog into Firestore on first bootstrapped admin login if empty
      if (u.emailVerified && u.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL) {
        const existingCerts = await fetchCertifications(true);
        if (existingCerts.length === 0) {
          await seedCatalogToFirestore().catch(() => {});
        }
      }

      const [enrs, certs] = await Promise.all([
        u.emailVerified ? fetchUserEnrollments(u.uid).catch(() => []) : Promise.resolve([]),
        fetchCertifications(false),
      ]);
      setEnrollments(enrs);
      setCertifications(certs);
    } catch (err) {
      console.error('Error hydrating authenticated state:', err);
    }
  }, []);

  useEffect(() => {
    void refreshCatalog();
    const unsub = onAuthStateChanged(auth, async (u) => {
      setFirebaseUser(u);
      if (u) {
        await loadAuthenticatedState(u);
      } else {
        setProfile(null);
        setEnrollments([]);
      }
      setLoading(false);
    });
    return () => unsub();
  }, [loadAuthenticatedState, refreshCatalog]);

  const refreshUserData = useCallback(async () => {
    if (firebaseUser) {
      await firebaseUser.reload();
      await loadAuthenticatedState(firebaseUser);
    }
  }, [firebaseUser, loadAuthenticatedState]);

  const signInWithGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email, password);
  }, []);

  const registerWithEmail = useCallback(async (name: string, email: string, password: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    await updateProfile(cred.user, { displayName: name });
    await sendEmailVerification(cred.user).catch(() => {});
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email);
  }, []);

  const resendVerification = useCallback(async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
  }, []);

  const switchActiveCertification = useCallback(
    async (certificationId: string) => {
      if (!firebaseUser) return;
      await updateUserProfile(firebaseUser.uid, { activeCertificationId: certificationId });
      setProfile((prev) => (prev ? { ...prev, activeCertificationId: certificationId } : prev));
    },
    [firebaseUser],
  );

  const isEmailVerified = Boolean(firebaseUser?.emailVerified);
  const isAdmin = Boolean(
    isEmailVerified &&
      (profile?.role === 'admin' ||
        firebaseUser?.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL),
  );

  const activeCertification = useMemo(() => {
    if (certifications.length === 0) return null;
    const targetId =
      profile?.activeCertificationId || enrollments[0]?.certificationId || certifications[0].certificationId;
    return certifications.find((c) => c.certificationId === targetId) || certifications[0];
  }, [certifications, enrollments, profile?.activeCertificationId]);

  const activeEnrollment = useMemo(() => {
    if (!activeCertification) return null;
    return (
      enrollments.find((e) => e.certificationId === activeCertification.certificationId) || null
    );
  }, [activeCertification, enrollments]);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        loading,
        isAdmin,
        isEmailVerified,
        certifications,
        enrollments,
        activeCertification,
        activeEnrollment,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        resetPassword,
        resendVerification,
        logout,
        refreshUserData,
        refreshCatalog,
        switchActiveCertification,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
