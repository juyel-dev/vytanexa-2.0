'use client';

import {
  Component,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import { onIdTokenChanged, type User } from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { auth, db, initOptionalAppCheck, testFirestoreConnection } from '@vytanexa/firebase';

type FirebaseContextValue = {
  authReady: boolean;
  user: User | null;
  connected: boolean | null;
};

const FirebaseContext = createContext<FirebaseContextValue>({
  authReady: false,
  user: null,
  connected: null,
});

export function useFirebase(): FirebaseContextValue {
  return useContext(FirebaseContext);
}

class FirebaseErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Firebase ErrorBoundary caught error:', error.message, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="mx-auto my-8 max-w-md rounded-2xl border border-red-200 bg-red-50 p-5 text-center text-sm text-red-900">
          <p className="font-semibold">কিছু একটা সমস্যা হয়েছে</p>
          <p className="mt-1 text-xs text-red-700">
            দয়া করে পেজটি রিফ্রেশ করে আবার চেষ্টা করুন।
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-3 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white"
          >
            রিফ্রেশ করুন
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [connected, setConnected] = useState<boolean | null>(null);
  const lastSyncedToken = useRef<string | null>(null);
  const syncedProfileUids = useRef<Set<string>>(new Set());

  useEffect(() => {
    initOptionalAppCheck();
    void testFirestoreConnection().then(setConnected);
    const unsubscribe = onIdTokenChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      try {
        if (nextUser) {
          if (!syncedProfileUids.current.has(nextUser.uid)) {
            syncedProfileUids.current.add(nextUser.uid);
            const nowIso = new Date().toISOString();
            void setDoc(
              doc(db, 'users', nextUser.uid),
              {
                id: nextUser.uid,
                name: nextUser.displayName ?? null,
                email: nextUser.email ?? null,
                preferred_language: 'bn',
                is_guest_converted: false,
                deleted_at: null,
                updated_at: nowIso,
              },
              { merge: true }
            ).catch(() => {
              syncedProfileUids.current.delete(nextUser.uid);
            });
          }
          const idToken = await nextUser.getIdToken();
          if (idToken && idToken !== lastSyncedToken.current) {
            lastSyncedToken.current = idToken;
            await fetch('/api/auth/session', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ idToken }),
            });
          }
        } else if (lastSyncedToken.current !== null) {
          lastSyncedToken.current = null;
          await fetch('/api/auth/session', { method: 'DELETE' });
        }
      } catch {
        // Network failure during background cookie sync should never crash the UI.
      }
    });
    return unsubscribe;
  }, []);

  const value = useMemo(
    () => ({ authReady, user, connected }),
    [authReady, user, connected]
  );

  return (
    <FirebaseErrorBoundary>
      <FirebaseContext.Provider value={value}>{children}</FirebaseContext.Provider>
    </FirebaseErrorBoundary>
  );
}
