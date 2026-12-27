import React, { createContext, useContext, useEffect, useState, useCallback, ReactNode } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
  signOut,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  setDoc,
  onSnapshot,
  query,
  limit,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  userIdToEmail,
  emailToUserId,
  SUPER_ADMIN_EMAIL,
  SUPER_ADMIN_GOOGLE_EMAIL,
  testConnection,
} from '../lib/firebase';
import { trackPageView, trackEvent, setAnalyticsUser } from '../lib/analytics';
import {
  ERPUser,
  Customer,
  Vendor,
  Product,
  StockTransaction,
  Quotation,
  JobOrder,
  Invoice,
  Purchase,
  Payment,
  Expense,
  Employee,
  Machine,
  CostEstimate,
  ERPNotification,
  AuditLog,
  BusinessSettings,
  UserRole,
  ModuleKey,
} from '../types/erp';
import { DEFAULT_SETTINGS, ROLE_PERMISSIONS } from '../lib/defaults';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface ERPContextValue {
  firebaseUser: FirebaseUser | null;
  profile: ERPUser | null;
  authReady: boolean;
  dataLoading: boolean;
  signInWithUserId: (userId: string, password: string) => Promise<void>;
  registerWithUserId: (userId: string, password: string, displayName: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  canAccessModule: (module: ModuleKey) => boolean;
  perms: (typeof ROLE_PERMISSIONS)[UserRole];
  settings: BusinessSettings;
  customers: Customer[];
  vendors: Vendor[];
  products: Product[];
  stockTransactions: StockTransaction[];
  quotations: Quotation[];
  jobOrders: JobOrder[];
  invoices: Invoice[];
  purchases: Purchase[];
  payments: Payment[];
  expenses: Expense[];
  employees: Employee[];
  machines: Machine[];
  costEstimates: CostEstimate[];
  notifications: ERPNotification[];
  auditLogs: AuditLog[];
  users: ERPUser[];
  toasts: ToastMessage[];
  notify: (message: string, type?: ToastMessage['type']) => void;
  dismissToast: (id: string) => void;
  activeModule: ModuleKey;
  setActiveModule: (module: ModuleKey) => void;
}

const ERPContext = createContext<ERPContextValue | null>(null);

export const useERP = (): ERPContextValue => {
  const ctx = useContext(ERPContext);
  if (!ctx) throw new Error('useERP must be used inside ERPProvider');
  return ctx;
};

export const ERPProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<ERPUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [dataLoading, setDataLoading] = useState(false);
  const [activeModule, setActiveModule] = useState<ModuleKey>('dashboard');

  const [settings, setSettings] = useState<BusinessSettings>(DEFAULT_SETTINGS);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [stockTransactions, setStockTransactions] = useState<StockTransaction[]>([]);
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [jobOrders, setJobOrders] = useState<JobOrder[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [machines, setMachines] = useState<Machine[]>([]);
  const [costEstimates, setCostEstimates] = useState<CostEstimate[]>([]);
  const [notifications, setNotifications] = useState<ERPNotification[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [users, setUsers] = useState<ERPUser[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((message: string, type: ToastMessage['type'] = 'success') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    testConnection();
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setFirebaseUser(u);
      if (!u) {
        setProfile(null);
        setAuthReady(true);
        return;
      }

      try {
        const userRef = doc(db, 'users', u.uid);
        const snap = await getDoc(userRef);
        const lowerEmail = u.email?.toLowerCase() || '';
        const isSuper =
          lowerEmail === SUPER_ADMIN_EMAIL ||
          (u.emailVerified && lowerEmail === SUPER_ADMIN_GOOGLE_EMAIL);
        const now = new Date().toISOString();

        if (snap.exists()) {
          const data = snap.data() as Omit<ERPUser, 'id'>;
          if (isSuper && (data.role !== 'Super Admin' || !data.active)) {
            await setDoc(userRef, { ...data, role: 'Super Admin', active: true, updatedAt: now });
            setProfile({ id: u.uid, ...data, role: 'Super Admin', active: true, updatedAt: now });
          } else {
            setProfile({ id: u.uid, ...data });
          }
        } else {
          const fallbackName = emailToUserId(u.email) || 'Team Member';
          const newProfile: Omit<ERPUser, 'id'> = {
            uid: u.uid,
            displayName: (u.displayName || fallbackName).slice(0, 120),
            email: u.email || '',
            role: isSuper ? 'Super Admin' : 'Viewer',
            active: isSuper ? true : false,
            photoURL: u.photoURL || '',
            createdAt: now,
            updatedAt: now,
          };
          await setDoc(userRef, newProfile);
          setProfile({ id: u.uid, ...newProfile });
        }
      } catch (err) {
        console.error('Profile sync error:', err);
        notify('Unable to load user profile. Please refresh.', 'error');
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, [notify]);

  const role: UserRole = profile?.role || 'Viewer';
  const uid = firebaseUser?.uid;
  const active = profile?.active;

  useEffect(() => {
    if (!authReady) return;
    if (!uid || !profile) {
      setAnalyticsUser(null);
      trackPageView('login', 'Digi Prints ERP - Sign In');
      return;
    }
    setAnalyticsUser(uid, role);
    if (!active) {
      trackPageView('pending_approval', 'Digi Prints ERP - Pending Approval');
      return;
    }
    const label = activeModule.replace(/_/g, ' ');
    trackPageView(activeModule, `Digi Prints ERP - ${label.replace(/\b\w/g, (c) => c.toUpperCase())}`);
  }, [authReady, uid, profile, active, role, activeModule]);

  useEffect(() => {
    if (!authReady || !uid || !profile || !active) {
      setCustomers([]);
      setVendors([]);
      setProducts([]);
      setStockTransactions([]);
      setQuotations([]);
      setJobOrders([]);
      setInvoices([]);
      setPurchases([]);
      setPayments([]);
      setExpenses([]);
      setEmployees([]);
      setMachines([]);
      setCostEstimates([]);
      setNotifications([]);
      setAuditLogs([]);
      setUsers([]);
      return;
    }

    setDataLoading(true);
    const unsubs: (() => void)[] = [];

    const bind = <T extends { id: string; createdAt?: string }>(
      colName: string,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      maxRows = 250
    ) => {
      const q = query(collection(db, colName), limit(maxRows));
      const u = onSnapshot(
        q,
        (snap) => {
          const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as T));
          list.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
          setter(list);
        },
        (err) => {
          console.warn(`Listener error on ${colName}:`, err.message);
        }
      );
      unsubs.push(u);
    };

    // Settings
    unsubs.push(
      onSnapshot(
        doc(db, 'business_settings', 'main'),
        (snap) => {
          if (snap.exists()) {
            setSettings({ ...DEFAULT_SETTINGS, ...(snap.data() as Partial<BusinessSettings>) });
          }
          setDataLoading(false);
        },
        () => setDataLoading(false)
      )
    );

    bind<Customer>('customers', setCustomers);
    bind<Vendor>('vendors', setVendors);
    bind<Product>('products', setProducts);
    bind<StockTransaction>('stock_transactions', setStockTransactions, 300);
    bind<Quotation>('quotations', setQuotations);
    bind<JobOrder>('job_orders', setJobOrders, 300);
    bind<Invoice>('invoices', setInvoices, 300);
    bind<Purchase>('purchases', setPurchases);
    bind<Payment>('payments', setPayments, 300);
    bind<Expense>('expenses', setExpenses, 300);
    bind<Employee>('employees', setEmployees);
    bind<Machine>('machines', setMachines);
    bind<CostEstimate>('cost_estimates', setCostEstimates, 100);
    bind<ERPNotification>('notifications', setNotifications, 50);

    if (role === 'Super Admin' || role === 'Manager' || role === 'Accountant') {
      bind<AuditLog>('audit_logs', setAuditLogs, 150);
    }
    if (role === 'Super Admin' || role === 'Manager') {
      bind<ERPUser>('users', setUsers, 100);
    }

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, uid, active, role, profile?.id]);

  const formatAuthError = (error: unknown): string => {
    const code = (error as { code?: string })?.code || '';
    if (code === 'auth/operation-not-allowed') {
      return 'Email/Password sign-in is not yet enabled in Firebase Console. Open Authentication → Sign-in method → enable Email/Password.';
    }
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
      return 'Invalid User ID or password.';
    }
    if (code === 'auth/email-already-in-use') {
      return 'That User ID already exists. Switch to Sign In instead.';
    }
    if (code === 'auth/weak-password') {
      return 'Password must be at least 6 characters.';
    }
    if (code === 'auth/invalid-email') {
      return 'Use only letters, numbers, dots, underscores, or hyphens in User ID.';
    }
    if (code === 'auth/too-many-requests') {
      return 'Too many failed attempts. Please wait a moment and try again.';
    }
    if (code === 'auth/popup-closed-by-user') {
      return 'Google sign-in popup was closed before completing sign-in.';
    }
    if (code === 'auth/popup-blocked') {
      return 'Popup was blocked by the browser. Please allow popups for this site and try again.';
    }
    if (code === 'auth/unauthorized-domain') {
      return 'This domain is not authorized for Google Sign-In. Add it in Firebase Console → Authentication → Settings → Authorized domains.';
    }
    return error instanceof Error ? error.message : 'Authentication failed.';
  };

  const signInWithGoogle = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      trackEvent('login', { method: 'google' });
    } catch (error) {
      const code = (error as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        throw new Error(
          'Google sign-in is not yet enabled in Firebase Console. Open Authentication → Sign-in method → enable Google.'
        );
      }
      throw new Error(formatAuthError(error));
    }
  };

  const signInWithUserId = async (rawId: string, password: string) => {
    const mappedEmail = userIdToEmail(rawId);
    if (!mappedEmail) throw new Error('Please enter a valid User ID.');
    try {
      await signInWithEmailAndPassword(auth, mappedEmail, password);
      trackEvent('login', { method: 'user_id' });
    } catch (error) {
      throw new Error(formatAuthError(error));
    }
  };

  const registerWithUserId = async (rawId: string, password: string, displayName: string) => {
    const mappedEmail = userIdToEmail(rawId);
    if (!mappedEmail) throw new Error('Please enter a valid User ID.');
    try {
      const cred = await createUserWithEmailAndPassword(auth, mappedEmail, password);
      if (displayName.trim()) {
        await updateProfile(cred.user, { displayName: displayName.trim().slice(0, 120) });
      }
      const isSuper = mappedEmail.toLowerCase() === SUPER_ADMIN_EMAIL;
      const now = new Date().toISOString();
      await setDoc(doc(db, 'users', cred.user.uid), {
        uid: cred.user.uid,
        displayName: (displayName.trim() || rawId.trim()).slice(0, 120),
        email: mappedEmail,
        role: isSuper ? 'Super Admin' : 'Viewer',
        active: isSuper ? true : false,
        createdAt: now,
        updatedAt: now,
      });
      trackEvent('sign_up', { method: 'user_id' });
    } catch (error) {
      throw new Error(formatAuthError(error));
    }
  };

  const logout = async () => {
    trackEvent('logout');
    setAnalyticsUser(null);
    await signOut(auth);
    setActiveModule('dashboard');
  };

  const perms = ROLE_PERMISSIONS[role] || ROLE_PERMISSIONS.Viewer;

  const canAccessModule = useCallback(
    (mod: ModuleKey) => {
      if (perms.modules.includes('*')) return true;
      return perms.modules.includes(mod);
    },
    [perms]
  );

  return (
    <ERPContext.Provider
      value={{
        firebaseUser,
        profile,
        authReady,
        dataLoading,
        signInWithUserId,
        registerWithUserId,
        signInWithGoogle,
        logout,
        canAccessModule,
        perms,
        settings,
        customers,
        vendors,
        products,
        stockTransactions,
        quotations,
        jobOrders,
        invoices,
        purchases,
        payments,
        expenses,
        employees,
        machines,
        costEstimates,
        notifications,
        auditLogs,
        users,
        toasts,
        notify,
        dismissToast,
        activeModule,
        setActiveModule,
      }}
    >
      {children}
    </ERPContext.Provider>
  );
};
