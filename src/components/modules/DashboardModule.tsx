import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  Plus,
  FileText,
  Receipt,
  Users,
  ShoppingCart,
  Wallet,
  PackagePlus,
  Database,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { formatCurrency, formatNumber, todayISO } from '../../lib/defaults';
import { MetricTile, SectionCard, btnPrimaryCls, btnSecondaryCls } from '../ui';
import { loadSampleShopData } from '../../lib/erpService';

const CHART_COLORS = ['#1d4ed8', '#0f172a', '#0284c7', '#059669', '#d97706', '#64748b', '#475569'];

export const DashboardModule: React.FC = () => {
  const {
    customers,
    vendors,
    products,
    jobOrders,
    invoices,
    purchases,
    payments,
    expenses,
    settings,
    setActiveModule,
    perms,
    notify,
  } = useERP();
  const [seeding, setSeeding] = useState(false);

  const today = todayISO();
  const currentMonth = today.slice(0, 7);

  const stats = useMemo(() => {
    const activeInvoices = invoices.filter((i) => i.status === 'Active');
    const salesToday = activeInvoices
      .filter((i) => i.invoiceDate === today)
      .reduce((s, i) => s + Number(i.grandTotal || 0), 0);

    const salesMonth = activeInvoices
      .filter((i) => (i.invoiceDate || '').startsWith(currentMonth))
      .reduce((s, i) => s + Number(i.grandTotal || 0), 0);

    const totalSales = activeInvoices.reduce((s, i) => s + Number(i.grandTotal || 0), 0);

    const activePurchases = purchases.filter((p) => p.status !== 'Cancelled' && p.status !== 'Returned');
    const purchaseMonth = activePurchases
      .filter((p) => (p.purchaseDate || '').startsWith(currentMonth))
      .reduce((s, p) => s + Number(p.totalAmount || 0), 0);
    const totalPurchase = activePurchases.reduce((s, p) => s + Number(p.totalAmount || 0), 0);

    const totalExpenses = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
    const totalProfit = totalSales - totalPurchase - totalExpenses;

    const pendingCustomer =
      customers.reduce((s, c) => s + Number(c.openingBalance || 0), 0) +
      activeInvoices.reduce((s, i) => s + Number(i.balanceAmount || 0), 0);

    const pendingVendor =
      vendors.reduce((s, v) => s + Number(v.openingBalance || 0), 0) +
      activePurchases.reduce((s, p) => s + Number(p.balanceAmount || 0), 0);

    const activeOrders = jobOrders.filter((o) => !['Delivered', 'Cancelled'].includes(o.status)).length;
    const inProduction = jobOrders.filter((o) =>
      ['In Production', 'Finishing', 'Quality Check'].includes(o.status)
    ).length;
    const completedOrders = jobOrders.filter((o) => o.status === 'Delivered').length;
    const pendingOrders = jobOrders.filter((o) =>
      ['New Order', 'Design Pending', 'Design Approved', 'Ready for Printing'].includes(o.status)
    ).length;
    const lowStock = products.filter((p) => Number(p.currentStock || 0) <= Number(p.minStock || 0)).length;

    return {
      salesToday,
      salesMonth,
      purchaseMonth,
      totalExpenses,
      totalProfit,
      pendingCustomer,
      pendingVendor,
      totalCustomers: customers.length,
      activeOrders,
      inProduction,
      completedOrders,
      pendingOrders,
      lowStock,
    };
  }, [customers, vendors, products, jobOrders, invoices, purchases, expenses, today, currentMonth]);

  // Chart 1: Daily Sales (Last 7 days)
  const dailySalesData = useMemo(() => {
    const days: { date: string; label: string; sales: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = d.toISOString().split('T')[0];
      const sales = invoices
        .filter((inv) => inv.status === 'Active' && inv.invoiceDate === iso)
        .reduce((s, inv) => s + Number(inv.grandTotal || 0), 0);
      days.push({
        date: iso,
        label: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
        sales,
      });
    }
    return days;
  }, [invoices]);

  // Chart 2 & 3: Monthly Sales & Monthly Profit (Last 6 months)
  const monthlyData = useMemo(() => {
    const months: { key: string; label: string; sales: number; profit: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date();
      d.setDate(1);
      d.setMonth(d.getMonth() - i);
      const key = d.toISOString().slice(0, 7);
      const sales = invoices
        .filter((inv) => inv.status === 'Active' && (inv.invoiceDate || '').startsWith(key))
        .reduce((s, inv) => s + Number(inv.grandTotal || 0), 0);
      const pur = purchases
        .filter((p) => p.status !== 'Cancelled' && (p.purchaseDate || '').startsWith(key))
        .reduce((s, p) => s + Number(p.totalAmount || 0), 0);
      const exp = expenses
        .filter((e) => (e.expenseDate || '').startsWith(key))
        .reduce((s, e) => s + Number(e.amount || 0), 0);
      months.push({
        key,
        label: d.toLocaleDateString('en-IN', { month: 'short' }),
        sales,
        profit: sales - pur - exp,
      });
    }
    return months;
  }, [invoices, purchases, expenses]);

  // Chart 4, 5, 6: Sales by Category, GSM, Paper Size (combining invoices + job orders items)
  const breakdownData = useMemo(() => {
    const catMap: Record<string, number> = {};
    const gsmMap: Record<string, number> = {};
    const sizeMap: Record<string, number> = {};
    const prodById = new Map(products.map((p) => [p.id, p]));

    const sourceItems = [
      ...invoices.filter((i) => i.status === 'Active').flatMap((i) => i.items || []),
      ...jobOrders.filter((o) => o.status !== 'Cancelled' && !o.invoiceId).flatMap((o) => o.items || []),
    ];

    for (const item of sourceItems) {
      const p = item.productId ? prodById.get(item.productId) : undefined;
      const cat = item.category || p?.category || 'Other';
      const gsm = item.gsm || p?.gsm || 'Standard';
      const size = item.size || p?.size || 'Custom';
      const amt = Number(item.amount || 0);
      catMap[cat] = (catMap[cat] || 0) + amt;
      gsmMap[gsm] = (gsmMap[gsm] || 0) + amt;
      sizeMap[size] = (sizeMap[size] || 0) + amt;
    }

    const toArr = (m: Record<string, number>) =>
      Object.entries(m)
        .map(([name, value]) => ({ name, value }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 6);

    return {
      byCategory: toArr(catMap),
      byGsm: toArr(gsmMap),
      bySize: toArr(sizeMap),
    };
  }, [invoices, jobOrders, products]);

  // Chart 7: Payment Collection by Mode
  const paymentModeData = useMemo(() => {
    const modeMap: Record<string, number> = {};
    for (const p of payments) {
      if (p.direction === 'in') {
        modeMap[p.mode] = (modeMap[p.mode] || 0) + Number(p.amount || 0);
      }
    }
    return Object.entries(modeMap).map(([name, value]) => ({ name, value }));
  }, [payments]);

  // Chart 8: Order Status Overview
  const orderStatusData = useMemo(() => {
    const statusMap: Record<string, number> = {};
    for (const o of jobOrders) {
      statusMap[o.status] = (statusMap[o.status] || 0) + 1;
    }
    return Object.entries(statusMap).map(([name, value]) => ({ name, value }));
  }, [jobOrders]);

  const isEmpty = customers.length === 0 && products.length === 0 && jobOrders.length === 0 && invoices.length === 0;

  const handleLoadSample = async () => {
    setSeeding(true);
    try {
      await loadSampleShopData(settings);
      notify('Sample shop data loaded successfully.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load sample data.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Empty Database Quick Start */}
      {isEmpty && perms.canEditSettings && (
        <div className="bg-white border border-blue-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Your Digital Printing ERP is ready</h3>
            <p className="text-xs text-slate-600 mt-1">
              Start adding customers, paper stock, and job orders—or load a small starter dataset to explore live reports, ledgers, and workflows immediately.
            </p>
          </div>
          <button onClick={handleLoadSample} disabled={seeding} className={btnPrimaryCls}>
            <Database className="w-3.5 h-3.5" />
            {seeding ? 'Loading...' : 'Load Sample Shop Data'}
          </button>
        </div>
      )}

      {/* Quick Actions */}
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => setActiveModule('job_orders')} className={btnPrimaryCls}>
          <Plus className="w-3.5 h-3.5" />
          New Order
        </button>
        <button onClick={() => setActiveModule('quotations')} className={btnSecondaryCls}>
          <FileText className="w-3.5 h-3.5" />
          Create Quotation
        </button>
        <button onClick={() => setActiveModule('invoices')} className={btnSecondaryCls}>
          <Receipt className="w-3.5 h-3.5" />
          Create Invoice
        </button>
        <button onClick={() => setActiveModule('customers')} className={btnSecondaryCls}>
          <Users className="w-3.5 h-3.5" />
          Add Customer
        </button>
        <button onClick={() => setActiveModule('purchases')} className={btnSecondaryCls}>
          <ShoppingCart className="w-3.5 h-3.5" />
          Add Purchase
        </button>
        <button onClick={() => setActiveModule('expenses')} className={btnSecondaryCls}>
          <Wallet className="w-3.5 h-3.5" />
          Add Expense
        </button>
        <button onClick={() => setActiveModule('inventory')} className={btnSecondaryCls}>
          <PackagePlus className="w-3.5 h-3.5" />
          Add Inventory
        </button>
      </div>

      {/* Primary Financial KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-5 gap-3.5">
        <MetricTile label="Sales Today" value={formatCurrency(stats.salesToday)} tone="accent" onClick={() => setActiveModule('invoices')} />
        <MetricTile label="Sales This Month" value={formatCurrency(stats.salesMonth)} onClick={() => setActiveModule('invoices')} />
        <MetricTile label="Purchases This Month" value={formatCurrency(stats.purchaseMonth)} onClick={() => setActiveModule('purchases')} />
        <MetricTile label="Total Expenses" value={formatCurrency(stats.totalExpenses)} onClick={() => setActiveModule('expenses')} />
        <MetricTile
          label="Net Profit"
          value={formatCurrency(stats.totalProfit)}
          tone={stats.totalProfit >= 0 ? 'positive' : 'danger'}
          onClick={() => setActiveModule('reports')}
        />
        <MetricTile label="Customer Pending" value={formatCurrency(stats.pendingCustomer)} tone={stats.pendingCustomer > 0 ? 'warning' : 'default'} onClick={() => setActiveModule('payments')} />
        <MetricTile label="Vendor Pending" value={formatCurrency(stats.pendingVendor)} tone={stats.pendingVendor > 0 ? 'warning' : 'default'} onClick={() => setActiveModule('payments')} />
        <MetricTile label="Active Orders" value={formatNumber(stats.activeOrders)} hint={`${stats.inProduction} in production`} onClick={() => setActiveModule('job_orders')} />
        <MetricTile label="Completed Orders" value={formatNumber(stats.completedOrders)} hint={`${stats.pendingOrders} pending queue`} tone="positive" onClick={() => setActiveModule('production')} />
        <MetricTile
          label="Low Stock Alerts"
          value={formatNumber(stats.lowStock)}
          hint={`${stats.totalCustomers} customers`}
          tone={stats.lowStock > 0 ? 'danger' : 'default'}
          onClick={() => setActiveModule('inventory')}
        />
      </div>

      {/* Row 1 Charts: Daily Sales & Monthly Sales/Profit */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SectionCard title="Daily Sales (Last 7 Days)" subtitle="Active GST and Non-GST invoices">
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailySalesData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={56} />
                <Tooltip formatter={(val: unknown) => formatCurrency(Number(val))} />
                <Bar dataKey="sales" fill="#1d4ed8" radius={[4, 4, 0, 0]} name="Sales" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        <SectionCard title="Monthly Sales & Profit" subtitle="6-month trend (Sales minus Purchases & Expenses)">
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthlyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={56} />
                <Tooltip formatter={(val: unknown) => formatCurrency(Number(val))} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="sales" stroke="#1d4ed8" strokeWidth={2} name="Monthly Sales" dot={{ r: 3 }} />
                <Line type="monotone" dataKey="profit" stroke="#059669" strokeWidth={2} name="Monthly Profit" dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>
      </div>

      {/* Row 2 Charts: Category, GSM, Paper Size */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <SectionCard title="Sales by Paper Category">
          <div className="h-52">
            {breakdownData.byCategory.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={breakdownData.byCategory} dataKey="value" nameKey="name" innerRadius={42} outerRadius={72} paddingAngle={2}>
                    {breakdownData.byCategory.map((_, i) => (
                      <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(val: unknown) => formatCurrency(Number(val))} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">No item sales yet</div>
            )}
          </div>
        </SectionCard>

        <SectionCard title="Sales by Paper GSM">
          <div className="h-52">
            {breakdownData.byGsm.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={breakdownData.byGsm} layout="vertical" margin={{ left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 10, fill: '#64748b' }} hide />
                  <YAxis type="category" dataKey="name" tick={{ fontSize: 11, fill: '#334155' }} width={72} axisLine={false} tickLine={false} />
                  <Tooltip formatter={(val: unknown) => formatCurrency(Number(val))} />
                  <Bar dataKey="value" fill="#0f172a" radius={[0, 4, 4, 0]} name="Revenue" />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">No GSM data yet</div>
            )}
          </div>
        </SectionCard>

        <SectionCard title="Sales by Paper Size">
          <div className="h-52">
            {breakdownData.bySize.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={breakdownData.bySize}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} width={48} />
                  <Tooltip formatter={(val: unknown) => formatCurrency(Number(val))} />
                  <Bar dataKey="value" fill="#0284c7" radius={[4, 4, 0, 0]} name="Revenue" />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">No size data yet</div>
            )}
          </div>
        </SectionCard>
      </div>

      {/* Row 3 Charts: Payment Collection & Order Status */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SectionCard title="Payment Collection by Mode" subtitle="Recorded customer receipts">
          <div className="h-52">
            {paymentModeData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={paymentModeData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={56} />
                  <Tooltip formatter={(val: unknown) => formatCurrency(Number(val))} />
                  <Bar dataKey="value" fill="#059669" radius={[4, 4, 0, 0]} name="Collected" />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">Record a payment receipt to populate this report</div>
            )}
          </div>
        </SectionCard>

        <SectionCard title="Order Status Overview" subtitle="Live production queue distribution">
          <div className="h-52">
            {orderStatusData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={orderStatusData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={36} />
                  <Tooltip />
                  <Bar dataKey="value" fill="#d97706" radius={[4, 4, 0, 0]} name="Orders" />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">Create a job order to track production status</div>
            )}
          </div>
        </SectionCard>
      </div>
    </div>
  );
};
