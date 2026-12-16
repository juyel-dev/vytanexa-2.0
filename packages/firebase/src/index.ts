import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import { firebaseConfig, isFirebaseConfigured } from './config';
import { trackFirestoreReads } from './read-counter';

export { firebaseConfig, isFirebaseConfigured } from './config';
export { OperationType, handleFirestoreError, type FirestoreErrorInfo } from './errors';
export {
  trackFirestoreReads,
  getDevReadBudget,
  resetDevReadBudget,
} from './read-counter';
export {
  isFcmConfigured,
  isFcmSupported,
  getFcmToken,
  deleteFcmToken,
  subscribeForegroundFcmMessages,
} from './messaging';
export { initOptionalAppCheck } from './app-check';

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;
let connectionChecked = false;

export function getFirebaseApp(): FirebaseApp {
  if (cachedApp) return cachedApp;
  cachedApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  return cachedApp;
}

export function getFirebaseAuth(): Auth {
  if (cachedAuth) return cachedAuth;
  cachedAuth = getAuth(getFirebaseApp());
  return cachedAuth;
}

export function getFirestoreDb(): Firestore {
  if (cachedDb) return cachedDb;
  const app = getFirebaseApp();
  const databaseId = firebaseConfig.firestoreDatabaseId;

  if (typeof window !== 'undefined') {
    try {
      cachedDb = initializeFirestore(
        app,
        {
          localCache: persistentLocalCache({
            tabManager: persistentMultipleTabManager(),
          }),
        },
        databaseId
      );
      return cachedDb;
    } catch {
      // Already initialized (e.g. HMR or secondary import) — reuse existing instance.
      cachedDb = getFirestore(app, databaseId);
      return cachedDb;
    }
  }

  cachedDb = getFirestore(app, databaseId);
  return cachedDb;
}

export const app = getFirebaseApp();
export const auth = getFirebaseAuth();
export const db = getFirestoreDb();

/**
 * Startup connectivity check against the configured Firestore database.
 * Runs at most once per client boot so it consumes at most 1 read unit.
 */
export async function testFirestoreConnection(): Promise<boolean> {
  if (connectionChecked || !isFirebaseConfigured()) return true;
  connectionChecked = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    trackFirestoreReads(1, 'test/connection');
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}
