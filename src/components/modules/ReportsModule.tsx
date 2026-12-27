import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { formatCurrency, formatNumber, normalizeJobStatus, todayISO } from '../../lib/defaults';
import { exportToExcel } from '../../lib/export';
import { MetricTile, SectionCard, btnSecondaryCls, inputCls } from '../ui';

export const ReportsModule: React.FC = () => {
  const { invoices, purchases, expenses, payments, products, jobOrders, stockTransactions, auditLogs, openJobOrder } = useERP();
  const [tab, setTab] = useState<'pnl' | 'sales' | 'inventory' | 'production' | 'audit'>('pnl');
  const [fromDate, setFromDate] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 1);
    return d.toISOString().split('T')[0];
  });
  const [toDate, setToDate] = useState(todayISO());

  const inRange = (d?: string) => {
    if (!d) return true;
    return (!fromDate || d >= fromDate) && (!toDate || d <= toDate);
  };

  const pnl = useMemo(() => {
    const rangeInvoices = invoices.filter((i) => i.status === 'Active' && inRange(i.invoiceDate));
    const rangePurchases = purchases.filter((p) => p.status !== 'Cancelled' && p.status !== 'Returned' && inRange(p.purchaseDate));
    const rangeExpenses = expenses.filter((e) => inRange(e.expenseDate));
    const rangePaymentsIn = payments.filter((p) => p.direction === 'in' && inRange(p.paymentDate));
    const rangePaymentsOut = payments.filter((p) => p.direction === 'out' && inRange(p.paymentDate));

    const revenue = rangeInvoices.reduce((s, i) => s + Number(i.grandTotal || 0), 0);
    const gstCollected = rangeInvoices.reduce((s, i) => s + Number(i.cgst || 0) + Number(i.sgst || 0) + Number(i.igst || 0), 0);
    const totalPurchase = rangePurchases.reduce((s, p) => s + Number(p.totalAmount || 0), 0);
    const totalExpense = rangeExpenses.reduce((s, e) => s + Number(e.amount || 0), 0);
    const grossProfit = revenue - totalPurchase;
    const netProfit = grossProfit - totalExpense;
    const cashIn = rangePaymentsIn.reduce((s, p) => s + Number(p.amount || 0), 0);
    const cashOut = rangePaymentsOut.reduce((s, p) => s + Number(p.amount || 0), 0) + totalExpense;

    return {
      revenue,
      gstCollected,
      totalPurchase,
      totalExpense,
      grossProfit,
      netProfit,
      cashIn,
      cashOut,
      netCashFlow: cashIn - cashOut,
      rangeInvoices,
      rangeExpenses,
    };
  }, [invoices, purchases, expenses, payments, fromDate, toDate]);

  const salesByCustomer = useMemo(() => {
    const map: Record<string, { orders: number; total: number; pending: number }> = {};
    for (const i of pnl.rangeInvoices) {
      if (!map[i.customerName]) map[i.customerName] = { orders: 0, total: 0, pending: 0 };
      map[i.customerName].orders += 1;
      map[i.customerName].total += Number(i.grandTotal || 0);
      map[i.customerName].pending += Number(i.balanceAmount || 0);
    }
    return Object.entries(map)
      .map(([customer, v]) => ({ customer, ...v }))
      .sort((a, b) => b.total - a.total);
  }, [pnl.rangeInvoices]);

  const prodStats = useMemo(() => {
    const rangeOrders = jobOrders.filter((o) => inRange(o.orderDate));
    return {
      total: rangeOrders.length,
      completed: rangeOrders.filter((o) => normalizeJobStatus(o.status) === 'Completed').length,
      pending: rangeOrders.filter((o) => !['Completed', 'Cancelled'].includes(normalizeJobStatus(o.status))).length,
      consumed: rangeOrders.reduce((s, o) => s + Number(o.paperConsumed || 0), 0),
      wastage: rangeOrders.reduce((s, o) => s + Number(o.wastageQty || 0), 0),
      rows: rangeOrders,
    };
  }, [jobOrders, fromDate, toDate]);

  const expByCat = useMemo(() => {
    const map: Record<string, number> = {};
    for (const e of pnl.rangeExpenses) {
      map[e.category] = (map[e.category] || 0) + Number(e.amount || 0);
    }
    return Object.entries(map).map(([category, amount]) => ({ category, amount }));
  }, [pnl.rangeExpenses]);

  const handleExportCurrent = () => {
    if (tab === 'pnl') {
      exportToExcel(
        [
          { Metric: 'Total Revenue', Amount: pnl.revenue },
          { Metric: 'Total Purchase', Amount: pnl.totalPurchase },
          { Metric: 'Gross Profit', Amount: pnl.grossProfit },
          { Metric: 'Total Expenses', Amount: pnl.totalExpense },
          { Metric: 'Net Profit', Amount: pnl.netProfit },
          { Metric: 'GST Collected', Amount: pnl.gstCollected },
          { Metric: 'Cash Inflow', Amount: pnl.cashIn },
          { Metric: 'Cash Outflow', Amount: pnl.cashOut },
          { Metric: 'Net Cash Flow', Amount: pnl.netCashFlow },
        ],
        `profit-loss-${fromDate}-to-${toDate}`,
        'ProfitLoss'
      );
    } else if (tab === 'sales') {
      exportToExcel(salesByCustomer, `sales-by-customer-${fromDate}-to-${toDate}`, 'Sales');
    } else if (tab === 'inventory') {
      exportToExcel(
        products.map((p) => ({
          SKU: p.sku,
          Product: p.name,
          Stock: p.currentStock,
          MinStock: p.minStock,
          Valuation: p.currentStock * p.purchasePrice,
        })),
        'inventory-summary',
        'Inventory'
      );
    } else if (tab === 'production') {
      exportToExcel(
        prodStats.rows.map((o) => ({
          JobNo: o.jobNumber,
          Date: o.orderDate,
          Customer: o.customerName,
          Status: o.status,
          PaperConsumed: o.paperConsumed || 0,
          Wastage: o.wastageQty || 0,
        })),
        `production-report-${fromDate}-to-${toDate}`,
        'Production'
      );
    } else {
      exportToExcel(
        auditLogs.map((l) => ({
          Timestamp: l.createdAt,
          Module: l.module,
          Action: l.action,
          Summary: l.summary,
          User: l.userName,
        })),
        'audit-logs',
        'AuditLogs'
      );
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {[
            { id: 'pnl', label: 'Profit & Loss' },
            { id: 'sales', label: 'Sales Report' },
            { id: 'inventory', label: 'Inventory & Wastage' },
            { id: 'production', label: 'Production Report' },
            { id: 'audit', label: 'Audit Logs' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                tab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className={`${inputCls} w-36 py-1.5 text-xs`} />
          <span className="text-xs text-slate-400">to</span>
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className={`${inputCls} w-36 py-1.5 text-xs`} />
          <button onClick={handleExportCurrent} className={btnSecondaryCls}>
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
        </div>
      </div>

      {tab === 'pnl' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <MetricTile label="Total Revenue" value={formatCurrency(pnl.revenue)} tone="accent" />
            <MetricTile label="Total Purchases" value={formatCurrency(pnl.totalPurchase)} />
            <MetricTile label="Total Expenses" value={formatCurrency(pnl.totalExpense)} tone="warning" />
            <MetricTile label="Net Profit" value={formatCurrency(pnl.netProfit)} tone={pnl.netProfit >= 0 ? 'positive' : 'danger'} />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SectionCard title="Profit & Loss Statement">
              <div className="space-y-2.5 text-xs">
                <div className="flex justify-between"><span>Sales Revenue (Active Invoices)</span><span className="font-mono font-medium">{formatCurrency(pnl.revenue)}</span></div>
                <div className="flex justify-between"><span>Less: Material Purchases</span><span className="font-mono">-{formatCurrency(pnl.totalPurchase)}</span></div>
                <div className="flex justify-between pt-2 border-t border-slate-200 font-semibold"><span>Gross Profit</span><span className="font-mono">{formatCurrency(pnl.grossProfit)}</span></div>
                <div className="flex justify-between"><span>Less: Operating Expenses</span><span className="font-mono">-{formatCurrency(pnl.totalExpense)}</span></div>
                <div className={`flex justify-between pt-2 border-t border-slate-200 text-sm font-bold ${pnl.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                  <span>Net Profit</span><span className="font-mono">{formatCurrency(pnl.netProfit)}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-100 text-slate-500"><span>GST Output Collected</span><span className="font-mono">{formatCurrency(pnl.gstCollected)}</span></div>
              </div>
            </SectionCard>
            <SectionCard title="Cash Flow & Expenses Breakdown">
              <div className="space-y-2.5 text-xs mb-4 pb-4 border-b border-slate-100">
                <div className="flex justify-between"><span>Customer Cash Inflow</span><span className="font-mono text-emerald-700">+{formatCurrency(pnl.cashIn)}</span></div>
                <div className="flex justify-between"><span>Vendor Payouts + Expenses</span><span className="font-mono text-red-700">-{formatCurrency(pnl.cashOut)}</span></div>
                <div className="flex justify-between font-semibold"><span>Net Cash Flow</span><span className="font-mono">{formatCurrency(pnl.netCashFlow)}</span></div>
              </div>
              <div className="space-y-1.5 text-xs">
                {expByCat.length === 0 ? (
                  <p className="text-slate-400">No expenses in selected date range.</p>
                ) : (
                  expByCat.map((e) => (
                    <div key={e.category} className="flex justify-between">
                      <span className="text-slate-600">{e.category}</span>
                      <span className="font-mono tabular-nums">{formatCurrency(e.amount)}</span>
                    </div>
                  ))
                )}
              </div>
            </SectionCard>
          </div>
        </div>
      )}

      {tab === 'sales' && (
        <SectionCard title="Customer-wise Sales Report">
          <div className="overflow-x-auto -mx-5 px-5">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500 text-left">
                  <th className="py-2.5 pr-4">Customer</th>
                  <th className="py-2.5 pr-4 text-right">Invoices</th>
                  <th className="py-2.5 pr-4 text-right">Sales Amount</th>
                  <th className="py-2.5 text-right">Pending Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {salesByCustomer.length === 0 ? (
                  <tr><td colSpan={4} className="py-6 text-center text-xs text-slate-400">No sales in selected date range.</td></tr>
                ) : (
                  salesByCustomer.map((r) => (
                    <tr key={r.customer}>
                      <td className="py-2.5 pr-4 font-medium text-slate-900">{r.customer}</td>
                      <td className="py-2.5 pr-4 text-right font-mono text-xs">{r.orders}</td>
                      <td className="py-2.5 pr-4 text-right font-mono text-xs font-semibold">{formatCurrency(r.total)}</td>
                      <td className="py-2.5 text-right font-mono text-xs text-amber-700">{formatCurrency(r.pending)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {tab === 'inventory' && (
        <SectionCard title="Inventory Valuation & Wastage Summary">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3.5 mb-5">
            <MetricTile label="Total Stock Value" value={formatCurrency(products.reduce((s, p) => s + p.currentStock * p.purchasePrice, 0))} />
            <MetricTile label="Total Consumed (Ledger)" value={formatNumber(stockTransactions.reduce((s, t) => s + t.stockOut, 0))} />
            <MetricTile label="Total Wastage (Ledger)" value={formatNumber(stockTransactions.reduce((s, t) => s + t.wastage, 0))} tone="danger" />
          </div>
          <div className="overflow-x-auto -mx-5 px-5">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-left">
                  <th className="py-2 pr-3">Product</th>
                  <th className="py-2 pr-3">GSM / Size</th>
                  <th className="py-2 pr-3 text-right">Stock</th>
                  <th className="py-2 text-right">Valuation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2 pr-3 font-medium text-slate-900">{p.name}</td>
                    <td className="py-2 pr-3 text-slate-600">{p.gsm || '-'} · {p.size || '-'}</td>
                    <td className="py-2 pr-3 text-right font-mono">{formatNumber(p.currentStock)} {p.unit}</td>
                    <td className="py-2 text-right font-mono">{formatCurrency(p.currentStock * p.purchasePrice)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {tab === 'production' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
            <MetricTile label="Jobs Received" value={String(prodStats.total)} />
            <MetricTile label="Completed" value={String(prodStats.completed)} tone="positive" />
            <MetricTile label="Pending" value={String(prodStats.pending)} tone="warning" />
            <MetricTile label="Paper Consumed" value={formatNumber(prodStats.consumed)} />
            <MetricTile label="Wastage" value={formatNumber(prodStats.wastage)} tone="danger" />
          </div>
          <SectionCard title="Production Summary">
            <div className="overflow-x-auto -mx-5 px-5">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 text-left">
                    <th className="py-2 pr-3">Job #</th>
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 pr-3">Customer</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3 text-right">Consumed</th>
                    <th className="py-2 text-right">Wastage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {prodStats.rows.map((o) => (
                    <tr key={o.id}>
                      <td className="py-2 pr-3">
                        <button
                          type="button"
                          onClick={() => openJobOrder(o.id)}
                          className="font-mono text-blue-700 font-semibold hover:underline cursor-pointer"
                        >
                          {o.jobNumber}
                        </button>
                      </td>
                      <td className="py-2 pr-3 font-mono">{o.orderDate}</td>
                      <td className="py-2 pr-3">{o.customerName}</td>
                      <td className="py-2 pr-3">{o.status}</td>
                      <td className="py-2 pr-3 text-right font-mono">{formatNumber(o.paperConsumed || 0)}</td>
                      <td className="py-2 text-right font-mono text-red-700">{formatNumber(o.wastageQty || 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>
        </div>
      )}

      {tab === 'audit' && (
        <SectionCard title="Business Activity Audit Trail" subtitle="Append-only log of transactions and updates">
          <div className="overflow-x-auto -mx-5 px-5">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-left">
                  <th className="py-2 pr-3">Timestamp</th>
                  <th className="py-2 pr-3">Module</th>
                  <th className="py-2 pr-3">Action</th>
                  <th className="py-2 pr-3">Summary</th>
                  <th className="py-2">User</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.length === 0 ? (
                  <tr><td colSpan={5} className="py-6 text-center text-slate-400">No audit logs available for your role yet.</td></tr>
                ) : (
                  auditLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2 pr-3 font-mono text-slate-500 whitespace-nowrap">{l.createdAt.replace('T', ' ').slice(0, 19)}</td>
                      <td className="py-2 pr-3 font-medium">{l.module}</td>
                      <td className="py-2 pr-3 text-blue-700">{l.action}</td>
                      <td className="py-2 pr-3 text-slate-700">{l.summary}</td>
                      <td className="py-2 text-slate-500">{l.userName}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}
    </div>
  );
};
