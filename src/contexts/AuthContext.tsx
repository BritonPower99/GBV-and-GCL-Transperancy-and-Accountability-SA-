import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import type { UserProfile } from '../types/civic';

const LOCAL_PROFILE_KEY = 'gbv_gcl_local_profile_v1';

const DEFAULT_PROFILE: UserProfile = {
  uid: 'guest-observer',
  displayName: 'Citizen Observer',
  civicRole: 'Citizen Observer',
  province: 'Gauteng',
  bio: 'Committed to public transparency, survivor safety, and civic accountability.',
  anonymousByDefault: true,
  avatarUrl: '/src/assets/images/avatar_advocate_1797196934338.jpg',
  notifyOnUpdate: true,
  isAuthenticated: false,
};

function loadLocalProfile(): UserProfile {
  try {
    const raw = localStorage.getItem(LOCAL_PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UserProfile>;
      return { ...DEFAULT_PROFILE, ...parsed, isAuthenticated: false };
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_PROFILE;
}

interface AuthContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  profile: UserProfile;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  saveProfile: (updates: Partial<UserProfile>) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile>(() => loadLocalProfile());
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        const publicPath = `users/${user.uid}/public/profile`;
        try {
          const snap = await getDoc(doc(db, 'users', user.uid, 'public', 'profile'));
          if (snap.exists()) {
            const data = snap.data();
            setProfile({
              uid: user.uid,
              displayName: String(data.displayName || user.displayName || 'Citizen Observer'),
              civicRole: data.civicRole || 'Citizen Observer',
              province: data.province || 'Gauteng',
              bio: String(data.bio || ''),
              anonymousByDefault: Boolean(data.anonymousByDefault ?? true),
              avatarUrl: String(data.avatarUrl || user.photoURL || DEFAULT_PROFILE.avatarUrl),
              email: user.email || undefined,
              notifyOnUpdate: true,
              isAuthenticated: true,
            });
          } else {
            const initial: UserProfile = {
              ...DEFAULT_PROFILE,
              uid: user.uid,
              displayName: (user.displayName || 'Citizen Observer').slice(0, 80),
              avatarUrl: user.photoURL || DEFAULT_PROFILE.avatarUrl,
              email: user.email || undefined,
              isAuthenticated: true,
            };
            setProfile(initial);
          }
        } catch (err) {
          console.warn('Profile read notice:', err instanceof Error ? err.message : String(err));
          setProfile((prev) => ({
            ...prev,
            uid: user.uid,
            displayName: user.displayName || prev.displayName,
            email: user.email || undefined,
            isAuthenticated: true,
          }));
          void publicPath;
        }
      } else {
        setProfile(loadLocalProfile());
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to complete Google sign-in.');
    }
  };

  const signOutUser = async () => {
    setAuthError(null);
    try {
      await signOut(auth);
      setProfile(loadLocalProfile());
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sign out.');
    }
  };

  const saveProfile = async (updates: Partial<UserProfile>) => {
    const merged: UserProfile = {
      ...profile,
      ...updates,
      displayName: (updates.displayName ?? profile.displayName).trim().slice(0, 80) || 'Citizen Observer',
      bio: (updates.bio ?? profile.bio).trim().slice(0, 280),
    };
    setProfile(merged);

    try {
      localStorage.setItem(LOCAL_PROFILE_KEY, JSON.stringify(merged));
    } catch {
      // ignore localStorage failures
    }

    if (firebaseUser) {
      const publicRef = doc(db, 'users', firebaseUser.uid, 'public', 'profile');
      const privateRef = doc(db, 'users', firebaseUser.uid, 'private', 'info');
      const publicPath = `users/${firebaseUser.uid}/public/profile`;
      const privatePath = `users/${firebaseUser.uid}/private/info`;

      try {
        const existingPub = await getDoc(publicRef);
        await setDoc(
          publicRef,
          {
            uid: firebaseUser.uid,
            displayName: merged.displayName,
            civicRole: merged.civicRole,
            province: merged.province,
            bio: merged.bio,
            anonymousByDefault: merged.anonymousByDefault,
            avatarUrl: merged.avatarUrl,
            createdAt: existingPub.exists() ? existingPub.data().createdAt : serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, publicPath);
      }

      if (firebaseUser.email) {
        try {
          const existingPriv = await getDoc(privateRef);
          await setDoc(
            privateRef,
            {
              uid: firebaseUser.uid,
              email: firebaseUser.email,
              notifyOnUpdate: merged.notifyOnUpdate,
              createdAt: existingPriv.exists() ? existingPriv.data().createdAt : serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, privatePath);
        }
      }
    }
  };

  return (
    <AuthContext.Provider
      value={{
        authReady,
        firebaseUser,
        profile,
        authError,
        signInWithGoogle,
        signOutUser,
        saveProfile,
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
