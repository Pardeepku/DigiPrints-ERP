export type UserRole =
  | 'Super Admin'
  | 'Manager'
  | 'Sales Executive'
  | 'Production Operator'
  | 'Accountant'
  | 'Viewer';

export type SimpleJobStatus = 'New Job' | 'In Progress' | 'Completed';

export type OrderStatus =
  | SimpleJobStatus
  | 'New Order'
  | 'Design Pending'
  | 'Design Approved'
  | 'Ready for Printing'
  | 'In Production'
  | 'Finishing'
  | 'Quality Check'
  | 'Ready for Delivery'
  | 'Delivered'
  | 'Cancelled';

export type QuotationStatus = 'Draft' | 'Sent' | 'Accepted' | 'Rejected' | 'Converted';
export type PaymentStatus = 'Paid' | 'Partially Paid' | 'Unpaid';
export type InvoiceType =
  | 'GST Retail'
  | 'GST Wholesale'
  | 'Non-GST Retail'
  | 'Non-GST Wholesale';
export type ProductUnit = 'Sheet' | 'Roll' | 'Kg' | 'Packet' | 'Piece';

export interface ERPUser {
  id: string;
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
  active: boolean;
  photoURL?: string;
  phone?: string;
  permissions?: Record<string, string[]>;
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  name: string;
  companyName?: string;
  mobile: string;
  whatsapp?: string;
  email?: string;
  gstNumber?: string;
  billingAddress?: string;
  shippingAddress?: string;
  customerType: 'Retail' | 'Wholesale';
  openingBalance: number;
  creditLimit?: number;
  notes?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface Vendor {
  id: string;
  name: string;
  companyName?: string;
  mobile: string;
  email?: string;
  gstNumber?: string;
  address?: string;
  openingBalance: number;
  creditPeriod?: number;
  notes?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  category: string;
  gsm?: string;
  size?: string;
  brand?: string;
  finish?: string;
  unit: ProductUnit;
  purchasePrice: number;
  sellingPrice: number;
  currentStock: number;
  minStock: number;
  status: 'Active' | 'Inactive';
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface StockTransaction {
  id: string;
  transactionDate: string;
  productId: string;
  productName: string;
  openingStock: number;
  stockIn: number;
  stockOut: number;
  wastage: number;
  closingStock: number;
  type:
    | 'Opening Stock'
    | 'Stock Inward'
    | 'Stock Outward'
    | 'Purchase Receipt'
    | 'Production Consumption'
    | 'Wastage'
    | 'Damaged Stock'
    | 'Stock Adjustment'
    | 'Stock Transfer';
  refNumber?: string;
  remarks?: string;
  createdBy: string;
  createdAt: string;
}

export interface LineItem {
  productId?: string;
  productName: string;
  category?: string;
  gsm?: string;
  size?: string;
  hsnCode?: string;
  description?: string;
  copies?: number;
  quantity: number;
  rate: number;
  amount: number;
}

export interface Quotation {
  id: string;
  quotationNumber: string;
  customerId: string;
  customerName: string;
  customerMobile?: string;
  quotationDate: string;
  validityDate?: string;
  items?: LineItem[];
  subtotal?: number;
  discount?: number;
  gstRate?: number;
  gstAmount?: number;
  totalAmount: number;
  terms?: string;
  status: QuotationStatus;
  convertedOrderId?: string;
  convertedInvoiceId?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface JobOrder {
  id: string;
  jobNumber: string;
  orderDate: string;
  deliveryDate?: string;
  customerId: string;
  customerName: string;
  customerMobile?: string;
  items?: LineItem[];
  printingType?: string;
  finishingOptions?: string[];
  artworkName?: string;
  artworkUrl?: string;
  subtotal?: number;
  designingCharges?: number;
  finishingCharges?: number;
  additionalCharges?: number;
  discount?: number;
  gstRate?: number;
  gstAmount?: number;
  totalAmount: number;
  advancePayment?: number;
  balanceAmount?: number;
  status: OrderStatus;
  specialInstructions?: string;
  machineUsed?: string;
  operatorId?: string;
  operatorName?: string;
  productionStart?: string;
  productionEnd?: string;
  actualPrintedQty?: number;
  paperConsumed?: number;
  wastageQty?: number;
  stockDeducted: boolean;
  productionNotes?: string;
  invoiceId?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  invoiceType?: InvoiceType;
  orderId?: string;
  jobNumber?: string;
  customerId: string;
  customerName: string;
  customerMobile?: string;
  customerGst?: string;
  customerAddress?: string;
  items?: LineItem[];
  subtotal?: number;
  discount?: number;
  taxableAmount?: number;
  gstRate?: number;
  isInterState?: boolean;
  cgst?: number;
  sgst?: number;
  igst?: number;
  grandTotal: number;
  amountReceived?: number;
  balanceAmount?: number;
  creditNoteAmount?: number;
  paymentStatus: PaymentStatus;
  status: 'Active' | 'Cancelled' | 'Returned';
  notes?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface Purchase {
  id: string;
  purchaseNumber: string;
  purchaseDate: string;
  vendorId: string;
  vendorName: string;
  items?: LineItem[];
  subtotal?: number;
  discount?: number;
  gstRate?: number;
  gstAmount?: number;
  transportCharges?: number;
  totalAmount: number;
  amountPaid?: number;
  balanceAmount?: number;
  paymentStatus: PaymentStatus;
  status: 'Ordered' | 'Received' | 'Returned' | 'Cancelled';
  stockUpdated: boolean;
  billNumber?: string;
  billNote?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface Payment {
  id: string;
  receiptNumber: string;
  direction: 'in' | 'out';
  paymentDate: string;
  partyType: 'customer' | 'vendor';
  partyId: string;
  partyName: string;
  refType?: 'invoice' | 'order' | 'purchase' | 'advance' | 'account';
  refId?: string;
  refNumber?: string;
  amount: number;
  mode: string;
  txReference?: string;
  remarks?: string;
  createdBy: string;
  createdAt: string;
}

export interface Expense {
  id: string;
  expenseDate: string;
  category: string;
  description: string;
  amount: number;
  paymentMode: string;
  paidTo?: string;
  receiptNote?: string;
  remarks?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface Employee {
  id: string;
  name: string;
  role: string;
  phone?: string;
  email?: string;
  salary?: number;
  machineAssigned?: string;
  joinDate?: string;
  status: 'Active' | 'Inactive';
  linkedUid?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface Machine {
  id: string;
  name: string;
  type: string;
  maxSize?: string;
  hourlyRate?: number;
  status: 'Active' | 'Maintenance' | 'Inactive';
  notes?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface CostEstimate {
  id: string;
  title: string;
  productId?: string;
  productName?: string;
  gsm?: string;
  size?: string;
  sheets: number;
  paperCost?: number;
  printingCost?: number;
  inkCost?: number;
  designingCost?: number;
  laminationCost?: number;
  cuttingCost?: number;
  labourCost?: number;
  wastageCost?: number;
  otherCost?: number;
  totalCost: number;
  sellingPrice: number;
  grossProfit: number;
  marginPct: number;
  createdBy: string;
  createdAt: string;
}

export interface ERPNotification {
  id: string;
  title: string;
  message: string;
  type: 'order' | 'payment' | 'stock' | 'purchase' | 'quotation' | 'system';
  refModule?: string;
  refId?: string;
  read: boolean;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  action: string;
  module: string;
  refId?: string;
  summary: string;
  userId: string;
  userName: string;
  createdAt: string;
}

export interface BusinessSettings {
  businessName: string;
  address: string;
  mobile: string;
  email: string;
  gstNumber: string;
  bankDetails: string;
  invoicePrefix: string;
  quotationPrefix: string;
  jobOrderPrefix: string;
  purchasePrefix: string;
  paymentPrefix: string;
  defaultGstRate: number;
  defaultWastagePct: number;
  singleSidePrintRate: number;
  doubleSidePrintRate: number;
  paperCategories: string[];
  gsmOptions: string[];
  paperSizes: string[];
  finishingServices: string[];
  expenseCategories: string[];
  paymentModes: string[];
  updatedAt: string;
}

export type ModuleKey =
  | 'dashboard'
  | 'customers'
  | 'vendors'
  | 'products'
  | 'inventory'
  | 'quotations'
  | 'job_orders'
  | 'production'
  | 'invoices'
  | 'purchases'
  | 'payments'
  | 'expenses'
  | 'calculator'
  | 'employees'
  | 'reports'
  | 'settings';
