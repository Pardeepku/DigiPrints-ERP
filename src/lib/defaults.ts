import { BusinessSettings, OrderStatus, UserRole } from '../types/erp';

export const DEFAULT_SETTINGS: BusinessSettings = {
  businessName: 'Digi Prints',
  address: 'Industrial Area Phase 2, Commercial Print Hub',
  mobile: '+91 98765 43210',
  email: 'orders@digiprints.in',
  gstNumber: '07AABCP1234F1Z5',
  bankDetails: 'HDFC Bank · A/C 50200012345678 · IFSC HDFC0001234',
  invoicePrefix: 'INV',
  quotationPrefix: 'QT',
  jobOrderPrefix: 'JO',
  purchasePrefix: 'PO',
  paymentPrefix: 'PAY',
  defaultGstRate: 18,
  defaultWastagePct: 3,
  singleSidePrintRate: 8,
  doubleSidePrintRate: 14,
  paperCategories: [
    'Art Paper',
    'Glossy Paper',
    'Matte Paper',
    'Maplitho Paper',
    'Gumming Sheets',
    'Vinyl Sheets',
    'PVC Sheets',
    'Sticker Sheets',
    'Synthetic Paper',
    'Other Printing Materials',
  ],
  gsmOptions: ['130 GSM', '170 GSM', '250 GSM', '300 GSM', '350 GSM'],
  paperSizes: ['12 x 18 Inch', '13 x 19 Inch'],
  finishingServices: [
    'Lamination',
    'Cutting',
    'Creasing',
    'Folding',
    'Binding',
    'Pasting',
    'Die Cutting',
    'Other Services',
  ],
  expenseCategories: [
    'Shop Rent',
    'Electricity Bill',
    'Employee Salary',
    'Printing Machine Maintenance',
    'Machine Consumables',
    'Transport',
    'Delivery Charges',
    'Internet',
    'Stationery',
    'Marketing',
    'Miscellaneous',
  ],
  paymentModes: [
    'Cash',
    'UPI',
    'Bank Transfer',
    'Credit Card',
    'Debit Card',
    'Cheque',
  ],
  updatedAt: new Date().toISOString(),
};

export const PRINTING_TYPES = [
  'Single Side Printing',
  'Double Side Printing',
  'Full Colour Printing',
  'Black & White Printing',
  'Custom Printing',
];

export const ORDER_STATUS_LIST: OrderStatus[] = [
  'New Job',
  'In Progress',
  'Completed',
];

export function normalizeJobStatus(status?: string): 'New Job' | 'In Progress' | 'Completed' | 'Cancelled' {
  if (status === 'Cancelled') return 'Cancelled';
  if (status === 'Completed' || status === 'Delivered') return 'Completed';
  if (
    status === 'In Progress' ||
    status === 'In Production' ||
    status === 'Finishing' ||
    status === 'Quality Check' ||
    status === 'Ready for Delivery' ||
    status === 'Design Pending' ||
    status === 'Design Approved' ||
    status === 'Ready for Printing'
  ) {
    return 'In Progress';
  }
  return 'New Job';
}

export const PRODUCT_UNITS = ['Sheet', 'Roll', 'Kg', 'Packet', 'Piece'] as const;

export const USER_ROLES: UserRole[] = [
  'Super Admin',
  'Manager',
  'Sales Executive',
  'Production Operator',
  'Accountant',
  'Viewer',
];

export const ROLE_PERMISSIONS: Record<
  UserRole,
  {
    modules: string[];
    canManageUsers: boolean;
    canEditSettings: boolean;
    canDelete: boolean;
    canManageAccounts: boolean;
    canManageSales: boolean;
    canManageProduction: boolean;
    canManageInventory: boolean;
  }
> = {
  'Super Admin': {
    modules: ['*'],
    canManageUsers: true,
    canEditSettings: true,
    canDelete: true,
    canManageAccounts: true,
    canManageSales: true,
    canManageProduction: true,
    canManageInventory: true,
  },
  Manager: {
    modules: ['*'],
    canManageUsers: false,
    canEditSettings: false,
    canDelete: false,
    canManageAccounts: true,
    canManageSales: true,
    canManageProduction: true,
    canManageInventory: true,
  },
  'Sales Executive': {
    modules: [
      'dashboard',
      'customers',
      'products',
      'quotations',
      'job_orders',
      'invoices',
      'calculator',
      'reports',
    ],
    canManageUsers: false,
    canEditSettings: false,
    canDelete: false,
    canManageAccounts: false,
    canManageSales: true,
    canManageProduction: false,
    canManageInventory: false,
  },
  'Production Operator': {
    modules: ['dashboard', 'products', 'inventory', 'job_orders', 'production', 'calculator'],
    canManageUsers: false,
    canEditSettings: false,
    canDelete: false,
    canManageAccounts: false,
    canManageSales: false,
    canManageProduction: true,
    canManageInventory: false,
  },
  Accountant: {
    modules: [
      'dashboard',
      'customers',
      'vendors',
      'invoices',
      'purchases',
      'payments',
      'expenses',
      'job_orders',
      'quotations',
      'reports',
    ],
    canManageUsers: false,
    canEditSettings: false,
    canDelete: false,
    canManageAccounts: true,
    canManageSales: false,
    canManageProduction: false,
    canManageInventory: false,
  },
  Viewer: {
    modules: ['dashboard', 'customers', 'products', 'inventory', 'job_orders', 'reports'],
    canManageUsers: false,
    canEditSettings: false,
    canDelete: false,
    canManageAccounts: false,
    canManageSales: false,
    canManageProduction: false,
    canManageInventory: false,
  },
};

export const formatCurrency = (val: number | undefined | null): string => {
  const num = Number(val || 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: num % 1 === 0 ? 0 : 2,
  }).format(num);
};

export const formatNumber = (val: number | undefined | null): string => {
  return new Intl.NumberFormat('en-IN').format(Number(val || 0));
};

export const todayISO = (): string => {
  return new Date().toISOString().split('T')[0];
};

export const safePhoneForWhatsApp = (phone?: string): string => {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits;
};
