import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
  type Auth,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import bundledFirebaseConfig from '../firebase-applet-config.json';

function readEnv(key: string): string {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const val = env?.[key];
  return typeof val === 'string' ? val.trim() : '';
}

const rawBundledConfig = bundledFirebaseConfig as {
  projectId?: string;
  appId?: string;
  apiKey?: string;
  authDomain?: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  measurementId?: string;
};

const resolvedProjectId =
  readEnv('VITE_FIREBASE_PROJECT_ID') || rawBundledConfig.projectId || '';
const projectDefaultDatabaseId =
  resolvedProjectId === 'friendly-flag-jc43l'
    ? 'ai-studio-clearmindgtd-36c335f4-eab0-4f94-9f0e-7aec711f5067'
    : '(default)';

export const resolvedFirebaseConfig = {
  projectId: resolvedProjectId,
  appId: readEnv('VITE_FIREBASE_APP_ID') || rawBundledConfig.appId || '',
  apiKey: readEnv('VITE_FIREBASE_API_KEY') || rawBundledConfig.apiKey || '',
  authDomain:
    readEnv('VITE_FIREBASE_AUTH_DOMAIN') || rawBundledConfig.authDomain || '',
  firestoreDatabaseId:
    readEnv('VITE_FIREBASE_FIRESTORE_DATABASE_ID') ||
    rawBundledConfig.firestoreDatabaseId ||
    projectDefaultDatabaseId,
  storageBucket:
    readEnv('VITE_FIREBASE_STORAGE_BUCKET') || rawBundledConfig.storageBucket || '',
  messagingSenderId:
    readEnv('VITE_FIREBASE_MESSAGING_SENDER_ID') ||
    rawBundledConfig.messagingSenderId ||
    '',
  measurementId:
    readEnv('VITE_FIREBASE_MEASUREMENT_ID') ||
    rawBundledConfig.measurementId ||
    '',
};

export const isFirebaseConfigured = Boolean(
  resolvedFirebaseConfig.apiKey &&
    resolvedFirebaseConfig.authDomain &&
    resolvedFirebaseConfig.projectId &&
    resolvedFirebaseConfig.appId &&
    resolvedFirebaseConfig.projectId !== 'remixed-project-id' &&
    !resolvedFirebaseConfig.apiKey.startsWith('your-')
);

export function isEmailAllowed(
  email?: string | null,
  emailVerified?: boolean
): boolean {
  return Boolean(email && email.trim().length > 0 && emailVerified !== false);
}

const app = initializeApp(resolvedFirebaseConfig);
export const firebaseProjectId = resolvedFirebaseConfig.projectId;

function createFirestoreInstance(): Firestore {
  const databaseId = resolvedFirebaseConfig.firestoreDatabaseId || '(default)';
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      databaseId
    );
  } catch {
    return getFirestore(app, databaseId);
  }
}

export const db = createFirestoreInstance();

function createAuthInstance(): Auth {
  try {
    return initializeAuth(app, {
      popupRedirectResolver: browserPopupRedirectResolver,
      // Prefer synchronous localStorage so Android/PWA IndexedDB contention never triggers DB_TIMEOUT.
      persistence: [
        browserLocalPersistence,
        indexedDBLocalPersistence,
        browserSessionPersistence,
      ],
    });
  } catch {
    return getAuth(app);
  }
}

export const auth = createAuthInstance();
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  return {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
