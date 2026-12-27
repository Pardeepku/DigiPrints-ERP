import { initializeApp, deleteApp } from 'firebase/app';
import {
  getAuth,
  createUserWithEmailAndPassword,
  signOut as fbSignOut,
  GoogleAuthProvider,
} from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const resolvedFirebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || firebaseConfig.apiKey,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || firebaseConfig.authDomain,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || firebaseConfig.projectId,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || firebaseConfig.storageBucket,
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || firebaseConfig.messagingSenderId,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || firebaseConfig.appId,
  firestoreDatabaseId:
    import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID || firebaseConfig.firestoreDatabaseId,
  ...(import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || firebaseConfig.measurementId
    ? { measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || firebaseConfig.measurementId }
    : {}),
};

export const app = initializeApp(resolvedFirebaseConfig);

export const db = getFirestore(app, resolvedFirebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const LOCAL_AUTH_DOMAIN = 'digiprints.local';
export const SUPER_ADMIN_USER_ID = 'admin';
export const SUPER_ADMIN_EMAIL = `${SUPER_ADMIN_USER_ID}@${LOCAL_AUTH_DOMAIN}`;
export const SUPER_ADMIN_GOOGLE_EMAIL = 'saini.pardeep45@gmail.com';

export function normalizeUserId(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9._@-]/g, '');
}

export function userIdToEmail(rawUserId: string): string {
  const clean = normalizeUserId(rawUserId);
  if (!clean) return '';
  if (clean.includes('@')) return clean;
  return `${clean}@${LOCAL_AUTH_DOMAIN}`;
}

export function emailToUserId(email?: string | null): string {
  if (!email) return '';
  if (email.toLowerCase().endsWith(`@${LOCAL_AUTH_DOMAIN}`)) {
    return email.slice(0, -(LOCAL_AUTH_DOMAIN.length + 1));
  }
  return email;
}

/** Creates a Firebase Auth user on a temporary secondary app so the active Admin stays signed in. */
export async function createStaffAuthAccount(userId: string, password: string): Promise<{ uid: string; email: string }> {
  const email = userIdToEmail(userId);
  const secondaryName = `staff-provision-${Date.now()}`;
  const secondaryApp = initializeApp(resolvedFirebaseConfig, secondaryName);
  const secondaryAuth = getAuth(secondaryApp);
  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, email, password);
    const uid = cred.user.uid;
    await fbSignOut(secondaryAuth);
    return { uid, email };
  } finally {
    await deleteApp(secondaryApp).catch(() => {});
  }
}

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

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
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
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    // Permission denied on test/connection when signed out simply confirms connectivity
    return true;
  }
}
