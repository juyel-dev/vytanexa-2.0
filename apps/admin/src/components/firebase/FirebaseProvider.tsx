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
import { auth, initOptionalAppCheck, testFirestoreConnection } from '@vytanexa/firebase';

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
    console.error('Admin Firebase ErrorBoundary caught error:', error.message, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="mx-auto my-8 max-w-md rounded-2xl border border-red-200 bg-red-50 p-5 text-center text-sm text-red-900">
          <p className="font-semibold">কিছু একটা সমস্যা হয়েছে</p>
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
  const lastToken = useRef<string | null>(null);

  useEffect(() => {
    initOptionalAppCheck();
    void testFirestoreConnection().then(setConnected);
    const unsubscribe = onIdTokenChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      // Keep the admin session cookie refreshed while already inside the dashboard.
      if (typeof window !== 'undefined' && window.location.pathname.startsWith('/login')) {
        return;
      }

      try {
        if (nextUser) {
          const idToken = await nextUser.getIdToken();
          if (idToken && idToken !== lastToken.current) {
            lastToken.current = idToken;
            await fetch('/api/admin/login', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ idToken }),
            });
          }
        } else if (lastToken.current !== null) {
          lastToken.current = null;
          await fetch('/api/admin/sign-out', { method: 'POST' });
        }
      } catch {
        /* ignore background refresh failures */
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
