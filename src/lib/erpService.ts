import {
  collection,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  limit,
  query,
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from './firebase';
import {
  Product,
  StockTransaction,
  JobOrder,
  Purchase,
  Payment,
  Invoice,
  OrderStatus,
  BusinessSettings,
} from '../types/erp';
import { DEFAULT_SETTINGS, todayISO } from './defaults';

const nowISO = () => new Date().toISOString();
const uid = () => auth.currentUser?.uid || 'unknown';
const uname = () => auth.currentUser?.displayName || auth.currentUser?.email || 'User';

export async function generateSequenceNumber(
  counterKey: 'invoice' | 'quotation' | 'jobOrder' | 'purchase' | 'payment',
  prefix: string
): Promise<string> {
  const ref = doc(db, 'meta', 'counters');
  try {
    const nextNum = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const data = snap.exists() ? (snap.data() as Record<string, number>) : {};
      const current = Number(data[counterKey] || 1000);
      const next = current + 1;
      tx.set(ref, { ...data, [counterKey]: next }, { merge: true });
      return next;
    });
    return `${prefix}-${nextNum}`;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'meta/counters');
  }
}

export async function logAudit(
  action: string,
  module: string,
  summary: string,
  refId?: string
): Promise<void> {
  try {
    await addDoc(collection(db, 'audit_logs'), {
      action: action.slice(0, 80),
      module: module.slice(0, 60),
      refId: refId || '',
      summary: summary.slice(0, 500),
      userId: uid(),
      userName: uname().slice(0, 140),
      createdAt: nowISO(),
    });
  } catch (error) {
    console.warn('Audit log skipped:', error);
  }
}

export async function createNotification(
  title: string,
  message: string,
  type: 'order' | 'payment' | 'stock' | 'purchase' | 'quotation' | 'system',
  refModule?: string,
  refId?: string
): Promise<void> {
  try {
    await addDoc(collection(db, 'notifications'), {
      title: title.slice(0, 140),
      message: message.slice(0, 400),
      type,
      refModule: refModule || '',
      refId: refId || '',
      read: false,
      createdAt: nowISO(),
    });
  } catch (error) {
    console.warn('Notification skipped:', error);
  }
}

export async function adjustInventoryAtomic(params: {
  productId: string;
  type: StockTransaction['type'];
  stockIn?: number;
  stockOut?: number;
  wastage?: number;
  refNumber?: string;
  remarks?: string;
  transactionDate?: string;
}): Promise<number> {
  const prodRef = doc(db, 'products', params.productId);
  const txRef = doc(collection(db, 'stock_transactions'));
  const stockIn = Number(params.stockIn || 0);
  const stockOut = Number(params.stockOut || 0);
  const wastage = Number(params.wastage || 0);

  try {
    const result = await runTransaction(db, async (tx) => {
      const snap = await tx.get(prodRef);
      if (!snap.exists()) throw new Error('Product not found');
      const product = snap.data() as Product;
      const opening = Number(product.currentStock || 0);
      const closing = opening + stockIn - stockOut - wastage;
      if (closing < 0) {
        throw new Error(
          `Insufficient stock for ${product.name}. Available: ${opening}, Required deduction: ${stockOut + wastage}.`
        );
      }

      tx.update(prodRef, {
        currentStock: closing,
        updatedAt: nowISO(),
      });

      tx.set(txRef, {
        transactionDate: params.transactionDate || todayISO(),
        productId: params.productId,
        productName: product.name,
        openingStock: opening,
        stockIn,
        stockOut,
        wastage,
        closingStock: closing,
        type: params.type,
        refNumber: params.refNumber || '',
        remarks: (params.remarks || '').slice(0, 500),
        createdBy: uid(),
        createdAt: nowISO(),
      });

      return { closing, product };
    });

    if (result.closing <= result.product.minStock) {
      await createNotification(
        'Low Inventory Alert',
        `${result.product.name} stock is low (${result.closing} ${result.product.unit} left, min ${result.product.minStock}).`,
        'stock',
        'inventory',
        params.productId
      );
    }

    await logAudit(
      params.type,
      'Inventory',
      `${params.type}: ${result.product.name} (In: ${stockIn}, Out: ${stockOut}, Wastage: ${wastage}, Closing: ${result.closing})`,
      params.productId
    );

    return result.closing;
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Insufficient stock') || error.message.includes('not found'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `products/${params.productId}`);
  }
}

export async function receivePurchaseAndUpdateStock(purchase: Purchase): Promise<void> {
  if (purchase.stockUpdated) return;
  const purchaseRef = doc(db, 'purchases', purchase.id);

  try {
    await runTransaction(db, async (tx) => {
      const pSnap = await tx.get(purchaseRef);
      if (!pSnap.exists()) throw new Error('Purchase not found');
      const livePurchase = pSnap.data() as Purchase;
      if (livePurchase.stockUpdated) return;

      const items = livePurchase.items || [];
      const prodSnaps = new Map<string, Product>();

      for (const item of items) {
        if (!item.productId) continue;
        const prodRef = doc(db, 'products', item.productId);
        const snap = await tx.get(prodRef);
        if (snap.exists()) {
          prodSnaps.set(item.productId, snap.data() as Product);
        }
      }

      for (const item of items) {
        if (!item.productId || !prodSnaps.has(item.productId)) continue;
        const prod = prodSnaps.get(item.productId)!;
        const qty = Number(item.quantity || 0);
        if (qty <= 0) continue;

        const opening = Number(prod.currentStock || 0);
        const closing = opening + qty;
        prod.currentStock = closing;

        tx.update(doc(db, 'products', item.productId), {
          currentStock: closing,
          updatedAt: nowISO(),
        });

        const txRef = doc(collection(db, 'stock_transactions'));
        tx.set(txRef, {
          transactionDate: livePurchase.purchaseDate || todayISO(),
          productId: item.productId,
          productName: prod.name,
          openingStock: opening,
          stockIn: qty,
          stockOut: 0,
          wastage: 0,
          closingStock: closing,
          type: 'Purchase Receipt',
          refNumber: livePurchase.purchaseNumber,
          remarks: `Received from ${livePurchase.vendorName}`,
          createdBy: uid(),
          createdAt: nowISO(),
        });
      }

      tx.update(purchaseRef, {
        status: 'Received',
        stockUpdated: true,
        updatedAt: nowISO(),
      });
    });

    await createNotification(
      'Purchase Received',
      `Stock updated for ${purchase.purchaseNumber} from ${purchase.vendorName}.`,
      'purchase',
      'purchases',
      purchase.id
    );
    await logAudit('Receive Purchase', 'Purchases', `Stock inward for ${purchase.purchaseNumber}`, purchase.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `purchases/${purchase.id}`);
  }
}

export async function completeProductionAtomic(params: {
  order: JobOrder;
  status: OrderStatus;
  machineUsed: string;
  operatorId: string;
  operatorName: string;
  productionStart: string;
  productionEnd: string;
  actualPrintedQty: number;
  paperConsumed: number;
  wastageQty: number;
  productionNotes: string;
  deductStock: boolean;
  deductProductId?: string;
}): Promise<void> {
  const orderRef = doc(db, 'job_orders', params.order.id);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists()) throw new Error('Job order not found');
      const liveOrder = snap.data() as JobOrder;

      let stockDeductedNow = liveOrder.stockDeducted;
      const targetProdId = params.deductProductId || liveOrder.items?.[0]?.productId;

      if (params.deductStock && !liveOrder.stockDeducted && targetProdId) {
        const consumed = Number(params.paperConsumed || 0);
        const wastage = Number(params.wastageQty || 0);
        if (consumed + wastage > 0) {
          const prodRef = doc(db, 'products', targetProdId);
          const prodSnap = await tx.get(prodRef);
          if (prodSnap.exists()) {
            const prod = prodSnap.data() as Product;
            const opening = Number(prod.currentStock || 0);
            const closing = opening - consumed - wastage;
            if (closing < 0) {
              throw new Error(
                `Insufficient stock for ${prod.name}. Available: ${opening}, Required: ${consumed + wastage}.`
              );
            }
            tx.update(prodRef, {
              currentStock: closing,
              updatedAt: nowISO(),
            });
            const txRef = doc(collection(db, 'stock_transactions'));
            tx.set(txRef, {
              transactionDate: todayISO(),
              productId: targetProdId,
              productName: prod.name,
              openingStock: opening,
              stockIn: 0,
              stockOut: consumed,
              wastage,
              closingStock: closing,
              type: 'Production Consumption',
              refNumber: liveOrder.jobNumber,
              remarks: `Job order ${liveOrder.jobNumber} · ${params.machineUsed || 'Press'}`,
              createdBy: uid(),
              createdAt: nowISO(),
            });
            stockDeductedNow = true;
          }
        }
      }

      tx.update(orderRef, {
        status: params.status,
        machineUsed: params.machineUsed,
        operatorId: params.operatorId,
        operatorName: params.operatorName,
        productionStart: params.productionStart,
        productionEnd: params.productionEnd,
        actualPrintedQty: Number(params.actualPrintedQty || 0),
        paperConsumed: Number(params.paperConsumed || 0),
        wastageQty: Number(params.wastageQty || 0),
        stockDeducted: stockDeductedNow,
        productionNotes: params.productionNotes.slice(0, 1200),
        updatedAt: nowISO(),
      });
    });

    if (params.status === 'Completed' || params.status === 'Ready for Delivery' || params.status === 'Delivered') {
      await createNotification(
        `Order ${params.status}`,
        `${params.order.jobNumber} for ${params.order.customerName} is now ${params.status}.`,
        'order',
        'job_orders',
        params.order.id
      );
    }

    await logAudit(
      'Production Update',
      'Production',
      `${params.order.jobNumber} updated to ${params.status} (Consumed: ${params.paperConsumed}, Wastage: ${params.wastageQty})`,
      params.order.id
    );
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Insufficient stock') || error.message.includes('not found'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `job_orders/${params.order.id}`);
  }
}

export async function recordPaymentAtomic(params: {
  prefix: string;
  direction: 'in' | 'out';
  paymentDate: string;
  partyType: 'customer' | 'vendor';
  partyId: string;
  partyName: string;
  refType: Payment['refType'];
  refId?: string;
  refNumber?: string;
  amount: number;
  mode: string;
  txReference?: string;
  remarks?: string;
}): Promise<string> {
  const receiptNumber = await generateSequenceNumber('payment', params.prefix);
  const payRef = doc(collection(db, 'payments'));

  try {
    await runTransaction(db, async (tx) => {
      const amt = Number(params.amount);
      if (params.refType === 'invoice' && params.refId) {
        const invRef = doc(db, 'invoices', params.refId);
        const snap = await tx.get(invRef);
        if (snap.exists()) {
          const inv = snap.data() as Invoice;
          const newRec = Number(inv.amountReceived || 0) + amt;
          const balance = Math.max(0, Number(inv.grandTotal || 0) - newRec);
          const status = balance <= 0.01 ? 'Paid' : newRec > 0 ? 'Partially Paid' : 'Unpaid';
          tx.update(invRef, {
            amountReceived: newRec,
            balanceAmount: balance,
            paymentStatus: status,
            updatedAt: nowISO(),
          });
        }
      } else if (params.refType === 'purchase' && params.refId) {
        const poRef = doc(db, 'purchases', params.refId);
        const snap = await tx.get(poRef);
        if (snap.exists()) {
          const po = snap.data() as Purchase;
          const newPaid = Number(po.amountPaid || 0) + amt;
          const balance = Math.max(0, Number(po.totalAmount || 0) - newPaid);
          const status = balance <= 0.01 ? 'Paid' : newPaid > 0 ? 'Partially Paid' : 'Unpaid';
          tx.update(poRef, {
            amountPaid: newPaid,
            balanceAmount: balance,
            paymentStatus: status,
            updatedAt: nowISO(),
          });
        }
      } else if (params.refType === 'order' && params.refId) {
        const ordRef = doc(db, 'job_orders', params.refId);
        const snap = await tx.get(ordRef);
        if (snap.exists()) {
          const ord = snap.data() as JobOrder;
          const newAdv = Number(ord.advancePayment || 0) + amt;
          const balance = Math.max(0, Number(ord.totalAmount || 0) - newAdv);
          tx.update(ordRef, {
            advancePayment: newAdv,
            balanceAmount: balance,
            updatedAt: nowISO(),
          });
        }
      }

      tx.set(payRef, {
        receiptNumber,
        direction: params.direction,
        paymentDate: params.paymentDate,
        partyType: params.partyType,
        partyId: params.partyId,
        partyName: params.partyName,
        refType: params.refType || 'account',
        refId: params.refId || '',
        refNumber: params.refNumber || '',
        amount: amt,
        mode: params.mode,
        txReference: params.txReference || '',
        remarks: (params.remarks || '').slice(0, 500),
        createdBy: uid(),
        createdAt: nowISO(),
      });
    });

    await createNotification(
      params.direction === 'in' ? 'Payment Received' : 'Vendor Payment Made',
      `${receiptNumber}: ₹${params.amount} ${params.direction === 'in' ? 'from' : 'to'} ${params.partyName} via ${params.mode}.`,
      'payment',
      'payments',
      payRef.id
    );

    await logAudit(
      params.direction === 'in' ? 'Customer Payment' : 'Vendor Payment',
      'Payments',
      `${receiptNumber} ₹${params.amount} (${params.partyName})`,
      payRef.id
    );

    return receiptNumber;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'payments');
  }
}

export async function exportFullBackup(): Promise<Record<string, unknown>> {
  const collections = [
    'customers',
    'vendors',
    'products',
    'stock_transactions',
    'quotations',
    'job_orders',
    'invoices',
    'purchases',
    'payments',
    'expenses',
    'employees',
    'machines',
    'cost_estimates',
    'business_settings',
  ];
  const backup: Record<string, unknown> = {
    exportedAt: nowISO(),
    app: 'Digi Prints ERP',
    data: {} as Record<string, unknown[]>,
  };
  const dataMap: Record<string, unknown[]> = {};
  for (const col of collections) {
    try {
      const snap = await getDocs(query(collection(db, col), limit(500)));
      dataMap[col] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch (error) {
      console.warn(`Backup skipped ${col}:`, error);
    }
  }
  backup.data = dataMap;
  return backup;
}

export async function restoreFullBackup(payload: Record<string, unknown>): Promise<number> {
  const dataMap = (payload.data || {}) as Record<string, Array<{ id?: string; [k: string]: unknown }>>;
  const allowedCollections = [
    'customers',
    'vendors',
    'products',
    'quotations',
    'job_orders',
    'invoices',
    'purchases',
    'expenses',
    'employees',
    'machines',
    'cost_estimates',
    'business_settings',
  ];
  let count = 0;
  for (const col of allowedCollections) {
    const rows = dataMap[col];
    if (!Array.isArray(rows) || rows.length === 0) continue;
    const batch = writeBatch(db);
    for (const row of rows.slice(0, 100)) {
      const { id, ...fields } = row;
      const docId = id && /^[a-zA-Z0-9_\-]+$/.test(id) ? id : doc(collection(db, col)).id;
      batch.set(doc(db, col, docId), {
        ...fields,
        createdBy: (fields.createdBy as string) || uid(),
        updatedAt: nowISO(),
      }, { merge: true });
      count++;
    }
    await batch.commit();
  }
  await logAudit('Restore Backup', 'Settings', `Restored ${count} records from JSON backup.`);
  return count;
}

export async function loadSampleShopData(settings: BusinessSettings): Promise<void> {
  const now = nowISO();
  const today = todayISO();
  const owner = uid();

  const batch = writeBatch(db);

  // Settings doc
  batch.set(doc(db, 'business_settings', 'main'), {
    ...DEFAULT_SETTINGS,
    ...settings,
    updatedAt: now,
  });

  // Customers (3)
  const c1 = doc(db, 'customers', 'sample_cust_1');
  const c2 = doc(db, 'customers', 'sample_cust_2');
  const c3 = doc(db, 'customers', 'sample_cust_3');
  batch.set(c1, {
    name: 'Rajesh Sharma',
    companyName: 'Apex Realty Group',
    mobile: '9811022334',
    whatsapp: '9811022334',
    email: 'rajesh@apexrealty.in',
    gstNumber: '07AAACA1234B1Z2',
    billingAddress: 'Plot 14, Connaught Place, New Delhi',
    shippingAddress: 'Plot 14, Connaught Place, New Delhi',
    customerType: 'Wholesale',
    openingBalance: 0,
    creditLimit: 100000,
    notes: 'Regular brochure & flyer printing client',
    createdBy: owner,
    createdAt: now,
    updatedAt: now,
  });
  batch.set(c2, {
    name: 'Meera Nair',
    companyName: 'BeanCraft Roasters',
    mobile: '9822044556',
    whatsapp: '9822044556',
    email: 'meera@beancraft.co',
    gstNumber: '07BBBCB5678C1Z9',
    billingAddress: 'Shop 7, Khan Market, New Delhi',
    shippingAddress: 'Shop 7, Khan Market, New Delhi',
    customerType: 'Retail',
    openingBalance: 0,
    creditLimit: 25000,
    notes: 'Sticker labels and matte menu cards',
    createdBy: owner,
    createdAt: now,
    updatedAt: now,
  });
  batch.set(c3, {
    name: 'Vikram Patel',
    companyName: 'Nova MedTech Pvt Ltd',
    mobile: '9876511223',
    whatsapp: '9876511223',
    email: 'procurement@novamedtech.in',
    gstNumber: '07CCCDC9012D1Z4',
    billingAddress: 'Okhla Phase 3, New Delhi',
    shippingAddress: 'Okhla Phase 3, New Delhi',
    customerType: 'Wholesale',
    openingBalance: 2500,
    creditLimit: 150000,
    notes: 'Product manuals & synthetic packaging inserts',
    createdBy: owner,
    createdAt: now,
    updatedAt: now,
  });

  // Vendors (2)
  const v1 = doc(db, 'vendors', 'sample_vend_1');
  const v2 = doc(db, 'vendors', 'sample_vend_2');
  batch.set(v1, {
    name: 'Suresh Bansal',
    companyName: 'Bansal Paper Mills Dist.',
    mobile: '9810099887',
    email: 'sales@bansalpaper.in',
    gstNumber: '07DDDDE1122E1Z7',
    address: 'Chawri Bazar Paper Market, Delhi',
    openingBalance: 0,
    creditPeriod: 30,
    notes: 'Primary supplier for Art & Matte paper',
    createdBy: owner,
    createdAt: now,
    updatedAt: now,
  });
  batch.set(v2, {
    name: 'Anil Kapoor',
    companyName: 'Metro Vinyl & Consumables',
    mobile: '9811177665',
    email: 'orders@metrovinyl.in',
    gstNumber: '07EEEEF3344F1Z1',
    address: 'Naraina Industrial Area, Delhi',
    openingBalance: 0,
    creditPeriod: 15,
    notes: 'PVC sheets, vinyl rolls & gumming stock',
    createdBy: owner,
    createdAt: now,
    updatedAt: now,
  });

  // Products (5)
  const products = [
    { id: 'sample_prod_1', name: '250 GSM Art Paper 12x18', sku: 'ART-250-1218', category: 'Art Paper', gsm: '250 GSM', size: '12 x 18 Inch', brand: 'BILT', finish: 'Glossy', unit: 'Sheet', purchasePrice: 3.2, sellingPrice: 5.5, currentStock: 2400, minStock: 500 },
    { id: 'sample_prod_2', name: '300 GSM Matte Paper 13x19', sku: 'MAT-300-1319', category: 'Matte Paper', gsm: '300 GSM', size: '13 x 19 Inch', brand: 'Sappi', finish: 'Matte', unit: 'Sheet', purchasePrice: 4.5, sellingPrice: 7.5, currentStock: 1850, minStock: 400 },
    { id: 'sample_prod_3', name: '170 GSM Glossy Paper 12x18', sku: 'GLS-170-1218', category: 'Glossy Paper', gsm: '170 GSM', size: '12 x 18 Inch', brand: 'JK Paper', finish: 'Glossy', unit: 'Sheet', purchasePrice: 2.1, sellingPrice: 3.8, currentStock: 320, minStock: 500 },
    { id: 'sample_prod_4', name: 'Gumming Sticker Sheet 12x18', sku: 'GUM-130-1218', category: 'Gumming Sheets', gsm: '130 GSM', size: '12 x 18 Inch', brand: 'Avery', finish: 'Glossy', unit: 'Sheet', purchasePrice: 5.5, sellingPrice: 9.0, currentStock: 750, minStock: 250 },
    { id: 'sample_prod_5', name: 'Synthetic Non-Tearable 13x19', sku: 'SYN-250-1319', category: 'Synthetic Paper', gsm: '250 GSM', size: '13 x 19 Inch', brand: 'Cosmo', finish: 'Matte', unit: 'Sheet', purchasePrice: 12.0, sellingPrice: 19.0, currentStock: 180, minStock: 250 },
  ];
  for (const p of products) {
    batch.set(doc(db, 'products', p.id), {
      ...p,
      status: 'Active',
      createdBy: owner,
      createdAt: now,
      updatedAt: now,
    });
  }

  // Machines (2)
  batch.set(doc(db, 'machines', 'sample_mach_1'), {
    name: 'Konica Minolta AccurioPress C4080',
    type: 'Digital Colour Press',
    maxSize: '13 x 19 Inch',
    hourlyRate: 450,
    status: 'Active',
    notes: 'Primary production press for brochures & flyers',
    createdBy: owner,
    createdAt: now,
    updatedAt: now,
  });
  batch.set(doc(db, 'machines', 'sample_mach_2'), {
    name: 'Polar 78 Hydraulic Cutter',
    type: 'Finishing & Cutting',
    maxSize: '30 Inch',
    hourlyRate: 200,
    status: 'Active',
    notes: 'Precision trimming for visiting cards & flyers',
    createdBy: owner,
    createdAt: now,
    updatedAt: now,
  });

  // Employees (2)
  batch.set(doc(db, 'employees', 'sample_emp_1'), {
    name: 'Ramesh Kumar',
    role: 'Production Operator',
    phone: '9818012345',
    email: 'ramesh@digiprints.in',
    salary: 28000,
    machineAssigned: 'Konica Minolta AccurioPress C4080',
    joinDate: today,
    status: 'Active',
    createdBy: owner,
    createdAt: now,
    updatedAt: now,
  });
  batch.set(doc(db, 'employees', 'sample_emp_2'), {
    name: 'Priya Verma',
    role: 'Sales Executive',
    phone: '9818067890',
    email: 'priya@digiprints.in',
    salary: 24000,
    machineAssigned: 'Front Desk',
    joinDate: today,
    status: 'Active',
    createdBy: owner,
    createdAt: now,
    updatedAt: now,
  });

  // Sample Job Orders (2)
  batch.set(doc(db, 'job_orders', 'sample_jo_1'), {
    jobNumber: `${settings.jobOrderPrefix}-1001`,
    orderDate: today,
    deliveryDate: today,
    customerId: 'sample_cust_1',
    customerName: 'Apex Realty Group',
    customerMobile: '9811022334',
    items: [
      {
        productId: 'sample_prod_1',
        productName: '250 GSM Art Paper 12x18',
        category: 'Art Paper',
        gsm: '250 GSM',
        size: '12 x 18 Inch',
        copies: 500,
        quantity: 500,
        rate: 12,
        amount: 6000,
      },
    ],
    printingType: 'Double Side Printing',
    finishingOptions: ['Lamination', 'Creasing', 'Cutting'],
    subtotal: 6000,
    designingCharges: 500,
    finishingCharges: 750,
    additionalCharges: 0,
    discount: 250,
    gstRate: 18,
    gstAmount: 1260,
    totalAmount: 8260,
    advancePayment: 3000,
    balanceAmount: 5260,
    status: 'In Production',
    machineUsed: 'Konica Minolta AccurioPress C4080',
    operatorName: 'Ramesh Kumar',
    stockDeducted: false,
    specialInstructions: 'Matte lamination both sides, center crease for bi-fold',
    createdBy: owner,
    createdAt: now,
    updatedAt: now,
  });

  // Sample Invoice (1)
  batch.set(doc(db, 'invoices', 'sample_inv_1'), {
    invoiceNumber: `${settings.invoicePrefix}-1001`,
    invoiceDate: today,
    invoiceType: 'GST Wholesale',
    customerId: 'sample_cust_3',
    customerName: 'Nova MedTech Pvt Ltd',
    customerMobile: '9876511223',
    customerGst: '07CCCDC9012D1Z4',
    customerAddress: 'Okhla Phase 3, New Delhi',
    items: [
      {
        productId: 'sample_prod_2',
        productName: '300 GSM Matte Paper 13x19',
        gsm: '300 GSM',
        size: '13 x 19 Inch',
        hsnCode: '4911',
        quantity: 300,
        rate: 18,
        amount: 5400,
      },
    ],
    subtotal: 5400,
    discount: 0,
    taxableAmount: 5400,
    gstRate: 18,
    isInterState: false,
    cgst: 486,
    sgst: 486,
    igst: 0,
    grandTotal: 6372,
    amountReceived: 4000,
    balanceAmount: 2372,
    creditNoteAmount: 0,
    paymentStatus: 'Partially Paid',
    status: 'Active',
    notes: 'Thank you for your business.',
    createdBy: owner,
    createdAt: now,
    updatedAt: now,
  });

  // Sample Expense (1)
  batch.set(doc(db, 'expenses', 'sample_exp_1'), {
    expenseDate: today,
    category: 'Electricity Bill',
    description: 'Workshop power bill for current billing cycle',
    amount: 6800,
    paymentMode: 'UPI',
    paidTo: 'BSES Commercial',
    remarks: 'Monthly press operation',
    createdBy: owner,
    createdAt: now,
    updatedAt: now,
  });

  // Update counters so new items start above sample numbers
  batch.set(doc(db, 'meta', 'counters'), {
    jobOrder: 1001,
    invoice: 1001,
    quotation: 1000,
    purchase: 1000,
    payment: 1000,
  }, { merge: true });

  await batch.commit();
  await logAudit('Seed Sample Data', 'Settings', 'Loaded initial sample customers, vendors, paper stock, order, invoice, and expense.');
}

export async function safeDeleteDoc(col: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, col, id));
    await logAudit('Delete Record', col, `Deleted record ${id} from ${col}`, id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${col}/${id}`);
  }
}

export async function safeSaveDoc(col: string, id: string | null, data: Record<string, unknown>): Promise<string> {
  try {
    const cleanData: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data)) {
      if (v !== undefined) cleanData[k] = v;
    }
    if (id) {
      await updateDoc(doc(db, col, id), { ...cleanData, updatedAt: nowISO() });
      return id;
    } else {
      const ref = doc(collection(db, col));
      await setDoc(ref, {
        ...cleanData,
        createdBy: uid(),
        createdAt: nowISO(),
        updatedAt: nowISO(),
      });
      return ref.id;
    }
  } catch (error) {
    handleFirestoreError(error, id ? OperationType.UPDATE : OperationType.CREATE, id ? `${col}/${id}` : col);
  }
}

export async function getSettingsDoc(): Promise<BusinessSettings> {
  try {
    const snap = await getDoc(doc(db, 'business_settings', 'main'));
    if (snap.exists()) {
      return { ...DEFAULT_SETTINGS, ...(snap.data() as Partial<BusinessSettings>) };
    }
    return DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}
