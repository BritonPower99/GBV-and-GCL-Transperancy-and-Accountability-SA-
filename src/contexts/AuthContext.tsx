import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import type { UserProfile } from '../types/civic';

const LOCAL_PROFILE_KEY = 'gbv_gcl_local_profile_v2';

const DEFAULT_PROFILE: UserProfile = {
  uid: 'guest-observer',
  displayName: 'Citizen Observer',
  civicRole: 'Citizen Observer',
  province: 'Gauteng',
  bio: 'Committed to public transparency, survivor safety, and civic accountability.',
  anonymousByDefault: true,
  avatarUrl: '/src/assets/images/avatar_advocate_1797196934338.jpg',
  interests: ['GBV Support', 'Anti-Corruption', 'Rights & Justice'],
  savedPostIds: [],
  notifyOnUpdate: true,
  isAuthenticated: false,
};

function loadLocalProfile(): UserProfile {
  try {
    const raw = localStorage.getItem(LOCAL_PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UserProfile>;
      return {
        ...DEFAULT_PROFILE,
        ...parsed,
        interests: Array.isArray(parsed.interests) ? parsed.interests : DEFAULT_PROFILE.interests,
        savedPostIds: Array.isArray(parsed.savedPostIds) ? parsed.savedPostIds : [],
        isAuthenticated: false,
      };
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_PROFILE;
}

interface AuthContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  idToken: string | null;
  isOrgAdmin: boolean;
  orgRoleName: string | null;
  profile: UserProfile;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  saveProfile: (updates: Partial<UserProfile>) => Promise<void>;
  toggleSavedPost: (postId: string) => void;
  setInterests: (interests: string[]) => Promise<void>;
  refreshIdToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [isOrgAdmin, setIsOrgAdmin] = useState(false);
  const [orgRoleName, setOrgRoleName] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile>(() => loadLocalProfile());
  const [authError, setAuthError] = useState<string | null>(null);

  const syncServerAuthSession = useCallback(async (user: User, displayName: string) => {
    try {
      const token = await user.getIdToken();
      setIdToken(token);
      const res = await fetch('/api/auth/signin-log', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ displayName }),
      });
      if (res.ok) {
        const data = (await res.json()) as { isOrgAdmin?: boolean; orgRole?: string | null };
        setIsOrgAdmin(Boolean(data.isOrgAdmin));
        setOrgRoleName(data.orgRole || null);
      } else {
        setIsOrgAdmin(false);
        setOrgRoleName(null);
      }
    } catch {
      setIsOrgAdmin(false);
      setOrgRoleName(null);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        const publicPath = `users/${user.uid}/public/profile`;
        let resolvedName = user.displayName || 'Citizen Observer';
        try {
          const snap = await getDoc(doc(db, 'users', user.uid, 'public', 'profile'));
          if (snap.exists()) {
            const data = snap.data();
            resolvedName = String(data.displayName || user.displayName || 'Citizen Observer');
            setProfile((prev) => ({
              uid: user.uid,
              displayName: resolvedName,
              civicRole: data.civicRole || 'Citizen Observer',
              province: data.province || 'Gauteng',
              bio: String(data.bio || ''),
              anonymousByDefault: Boolean(data.anonymousByDefault ?? true),
              avatarUrl: String(data.avatarUrl || user.photoURL || DEFAULT_PROFILE.avatarUrl),
              interests: Array.isArray(data.interests) ? data.interests : prev.interests,
              savedPostIds: prev.savedPostIds,
              email: user.email || undefined,
              notifyOnUpdate: true,
              isAuthenticated: true,
            }));
          } else {
            const local = loadLocalProfile();
            setProfile({
              ...local,
              uid: user.uid,
              displayName: resolvedName.slice(0, 80),
              avatarUrl: user.photoURL || DEFAULT_PROFILE.avatarUrl,
              email: user.email || undefined,
              isAuthenticated: true,
            });
          }
        } catch (err) {
          console.warn('Profile read notice:', err instanceof Error ? err.message : String(err));
          setProfile((prev) => ({
            ...prev,
            uid: user.uid,
            displayName: resolvedName,
            email: user.email || undefined,
            isAuthenticated: true,
          }));
          void publicPath;
        }
        await syncServerAuthSession(user, resolvedName);
      } else {
        setIdToken(null);
        setIsOrgAdmin(false);
        setOrgRoleName(null);
        setProfile(loadLocalProfile());
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, [syncServerAuthSession]);

  const refreshIdToken = useCallback(async (): Promise<string | null> => {
    if (!auth.currentUser) return null;
    try {
      const fresh = await auth.currentUser.getIdToken(true);
      setIdToken(fresh);
      return fresh;
    } catch {
      return idToken;
    }
  }, [idToken]);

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
      setIdToken(null);
      setIsOrgAdmin(false);
      setOrgRoleName(null);
      setProfile(loadLocalProfile());
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sign out.');
    }
  };

  const saveProfile = async (updates: Partial<UserProfile>) => {
    const merged: UserProfile = {
      ...profile,
      ...updates,
      displayName:
        (updates.displayName ?? profile.displayName).trim().slice(0, 80) || 'Citizen Observer',
      bio: (updates.bio ?? profile.bio).trim().slice(0, 280),
      interests: (updates.interests ?? profile.interests).slice(0, 10),
      savedPostIds: updates.savedPostIds ?? profile.savedPostIds,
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
            interests: merged.interests,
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

  const toggleSavedPost = (postId: string) => {
    const exists = profile.savedPostIds.includes(postId);
    const nextSaved = exists
      ? profile.savedPostIds.filter((id) => id !== postId)
      : [postId, ...profile.savedPostIds];
    const nextProfile = { ...profile, savedPostIds: nextSaved };
    setProfile(nextProfile);
    try {
      localStorage.setItem(LOCAL_PROFILE_KEY, JSON.stringify(nextProfile));
    } catch {
      // ignore
    }
  };

  const setInterests = async (interests: string[]) => {
    await saveProfile({ interests });
  };

  return (
    <AuthContext.Provider
      value={{
        authReady,
        firebaseUser,
        idToken,
        isOrgAdmin,
        orgRoleName,
        profile,
        authError,
        signInWithGoogle,
        signOutUser,
        saveProfile,
        toggleSavedPost,
        setInterests,
        refreshIdToken,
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
