import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import { clearUserScopedSharedCache } from '../services/harvestSharedDbService';

export interface FirebaseAuthContextValue {
  user: User | null;
  authReady: boolean;
  isSigningIn: boolean;
  authErrorCode: string | null;
  signInWithGoogle: () => Promise<boolean>;
  reauthenticateWithGoogle: () => Promise<boolean>;
  signOutUser: () => Promise<void>;
  clearAuthError: () => void;
}

const FirebaseAuthContext = createContext<FirebaseAuthContextValue | null>(null);

function mapAuthErrorToI18nKey(error: unknown): string {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'sharedAuthErrPopupClosed';
  }
  if (code === 'auth/popup-blocked') {
    return 'sharedAuthErrPopupBlocked';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'sharedAuthErrUnauthorizedDomain';
  }
  if (code === 'auth/network-request-failed') {
    return 'sharedAuthErrNetwork';
  }
  return 'sharedAuthErrGeneric';
}

export const FirebaseAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authErrorCode, setAuthErrorCode] = useState<string | null>(null);
  const lastUidRef = useRef<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      const nextUid = nextUser?.uid ?? null;
      // Strict multi-user cache isolation: clear user-scoped cached selections
      // whenever the authenticated account signs out or changes.
      if (lastUidRef.current !== null && lastUidRef.current !== nextUid) {
        clearUserScopedSharedCache();
      }
      lastUidRef.current = nextUid;
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const runGooglePopup = useCallback(async (forceAccountSelect: boolean): Promise<boolean> => {
    setIsSigningIn(true);
    setAuthErrorCode(null);
    try {
      googleProvider.setCustomParameters({
        prompt: forceAccountSelect ? 'select_account' : 'select_account',
      });
      await signInWithPopup(auth, googleProvider);
      return true;
    } catch (error) {
      setAuthErrorCode(mapAuthErrorToI18nKey(error));
      return false;
    } finally {
      setIsSigningIn(false);
    }
  }, []);

  const signInWithGoogle = useCallback(() => runGooglePopup(false), [runGooglePopup]);

  const reauthenticateWithGoogle = useCallback(() => runGooglePopup(true), [runGooglePopup]);

  const signOutUser = useCallback(async () => {
    setAuthErrorCode(null);
    clearUserScopedSharedCache();
    await signOut(auth);
  }, []);

  const clearAuthError = useCallback(() => setAuthErrorCode(null), []);

  const value = useMemo<FirebaseAuthContextValue>(
    () => ({
      user,
      authReady,
      isSigningIn,
      authErrorCode,
      signInWithGoogle,
      reauthenticateWithGoogle,
      signOutUser,
      clearAuthError,
    }),
    [
      user,
      authReady,
      isSigningIn,
      authErrorCode,
      signInWithGoogle,
      reauthenticateWithGoogle,
      signOutUser,
      clearAuthError,
    ]
  );

  return <FirebaseAuthContext.Provider value={value}>{children}</FirebaseAuthContext.Provider>;
};

export function useFirebaseAuth(): FirebaseAuthContextValue {
  const ctx = useContext(FirebaseAuthContext);
  if (!ctx) {
    throw new Error('useFirebaseAuth must be used inside FirebaseAuthProvider');
  }
  return ctx;
}
