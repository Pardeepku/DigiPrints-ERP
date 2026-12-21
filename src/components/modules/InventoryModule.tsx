import React, { useMemo, useState } from 'react';
import { ArrowUpDown, Download, Search } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { StockTransaction } from '../../types/erp';
import { formatCurrency, formatNumber, todayISO } from '../../lib/defaults';
import { adjustInventoryAtomic } from '../../lib/erpService';
import { exportToExcel } from '../../lib/export';
import {
  MetricTile,
  SectionCard,
  Modal,
  Field,
  inputCls,
  btnPrimaryCls,
  btnSecondaryCls,
  StatusLabel,
  EmptyState,
} from '../ui';

const TX_TYPES: StockTransaction['type'][] = [
  'Stock Inward',
  'Stock Outward',
  'Stock Adjustment',
  'Stock Transfer',
  'Damaged Stock',
  'Wastage',
];

export const InventoryModule: React.FC = () => {
  const { products, stockTransactions, perms, notify } = useERP();
  const [tab, setTab] = useState<'stock' | 'low' | 'history'>('stock');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [productId, setProductId] = useState('');
  const [txType, setTxType] = useState<StockTransaction['type']>('Stock Inward');
  const [qty, setQty] = useState(0);
  const [adjustDir, setAdjustDir] = useState<'in' | 'out'>('in');
  const [refNumber, setRefNumber] = useState('');
  const [remarks, setRemarks] = useState('');
  const [txDate, setTxDate] = useState(todayISO());
  const [saving, setSaving] = useState(false);

  const metrics = useMemo(() => {
    const totalSheets = products.reduce((s, p) => s + Number(p.currentStock || 0), 0);
    const stockValuation = products.reduce(
      (s, p) => s + Number(p.currentStock || 0) * Number(p.purchasePrice || 0),
      0
    );
    const lowStockCount = products.filter((p) => Number(p.currentStock || 0) <= Number(p.minStock || 0)).length;
    const totalWastage = stockTransactions.reduce((s, t) => s + Number(t.wastage || 0), 0);
    return { totalSheets, stockValuation, lowStockCount, totalWastage };
  }, [products, stockTransactions]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (tab === 'low' && Number(p.currentStock || 0) > Number(p.minStock || 0)) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.gsm || '').toLowerCase().includes(q) ||
        (p.size || '').toLowerCase().includes(q)
      );
    });
  }, [products, search, tab]);

  const filteredTx = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stockTransactions.filter((t) => {
      if (!q) return true;
      return (
        t.productName.toLowerCase().includes(q) ||
        t.type.toLowerCase().includes(q) ||
        (t.refNumber || '').toLowerCase().includes(q) ||
        (t.remarks || '').toLowerCase().includes(q)
      );
    });
  }, [stockTransactions, search]);

  const openAdjust = (presetProductId?: string, presetType?: StockTransaction['type']) => {
    setProductId(presetProductId || products[0]?.id || '');
    setTxType(presetType || 'Stock Inward');
    setQty(0);
    setAdjustDir('in');
    setRefNumber('');
    setRemarks('');
    setTxDate(todayISO());
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productId || qty <= 0) {
      notify('Select a product and enter a quantity greater than 0.', 'error');
      return;
    }
    setSaving(true);
    try {
      let stockIn = 0;
      let stockOut = 0;
      let wastage = 0;
      if (txType === 'Stock Inward') stockIn = qty;
      else if (txType === 'Stock Outward' || txType === 'Stock Transfer') stockOut = qty;
      else if (txType === 'Damaged Stock' || txType === 'Wastage') wastage = qty;
      else if (txType === 'Stock Adjustment') {
        if (adjustDir === 'in') stockIn = qty;
        else stockOut = qty;
      }

      const closing = await adjustInventoryAtomic({
        productId,
        type: txType,
        stockIn,
        stockOut,
        wastage,
        refNumber: refNumber.trim(),
        remarks: remarks.trim(),
        transactionDate: txDate,
      });
      notify(`Inventory updated. Closing stock: ${formatNumber(closing)}`);
      setModalOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Stock update failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <MetricTile label="Total Units in Stock" value={formatNumber(metrics.totalSheets)} hint={`${products.length} active SKUs`} />
        <MetricTile label="Stock Valuation (Cost)" value={formatCurrency(metrics.stockValuation)} tone="accent" />
        <MetricTile
          label="Low Stock Alerts"
          value={formatNumber(metrics.lowStockCount)}
          tone={metrics.lowStockCount > 0 ? 'danger' : 'positive'}
          onClick={() => setTab('low')}
        />
        <MetricTile label="Total Wastage Recorded" value={formatNumber(metrics.totalWastage)} tone={metrics.totalWastage > 0 ? 'warning' : 'default'} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {[
              { id: 'stock', label: 'Current Stock' },
              { id: 'low', label: `Low Stock (${metrics.lowStockCount})` },
              { id: 'history', label: 'Transaction History' },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id as typeof tab)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  tab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter stock or remarks..."
              className={`${inputCls} pl-8 w-56`}
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() =>
              tab === 'history'
                ? exportToExcel(
                    filteredTx.map((t) => ({
                      Date: t.transactionDate,
                      Product: t.productName,
                      Type: t.type,
                      Opening: t.openingStock,
                      StockIn: t.stockIn,
                      StockOut: t.stockOut,
                      Wastage: t.wastage,
                      Closing: t.closingStock,
                      Reference: t.refNumber || '',
                      Remarks: t.remarks || '',
                    })),
                    'inventory-history',
                    'StockHistory'
                  )
                : exportToExcel(
                    filteredProducts.map((p) => ({
                      SKU: p.sku,
                      Product: p.name,
                      Category: p.category,
                      GSM: p.gsm || '',
                      Size: p.size || '',
                      Stock: p.currentStock,
                      MinStock: p.minStock,
                      UnitCost: p.purchasePrice,
                      StockValue: p.currentStock * p.purchasePrice,
                    })),
                    'inventory-valuation',
                    'Inventory'
                  )
            }
            className={btnSecondaryCls}
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
          {(perms.canManageInventory || perms.canManageProduction || perms.canManageAccounts) && (
            <button onClick={() => openAdjust()} className={btnPrimaryCls} disabled={products.length === 0}>
              <ArrowUpDown className="w-3.5 h-3.5" />
              Adjust / Move Stock
            </button>
          )}
        </div>
      </div>

      <SectionCard
        title={tab === 'history' ? 'Stock Movement Ledger' : tab === 'low' ? 'Low Stock Products' : 'Current Stock & Valuation'}
        subtitle="Closing Stock = Opening Stock + Stock In - Stock Out - Wastage"
      >
        {tab === 'history' ? (
          filteredTx.length === 0 ? (
            <EmptyState title="No stock transactions recorded" description="Opening stock, purchases, manual adjustments, and production consumption appear here automatically." />
          ) : (
            <div className="overflow-x-auto -mx-5 px-5">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 text-left">
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 pr-3">Product</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3 text-right">Opening</th>
                    <th className="py-2 pr-3 text-right">In</th>
                    <th className="py-2 pr-3 text-right">Out</th>
                    <th className="py-2 pr-3 text-right">Wastage</th>
                    <th className="py-2 pr-3 text-right">Closing</th>
                    <th className="py-2 pr-3">Ref</th>
                    <th className="py-2">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTx.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="py-2 pr-3 font-mono whitespace-nowrap">{t.transactionDate}</td>
                      <td className="py-2 pr-3 font-medium text-slate-900">{t.productName}</td>
                      <td className="py-2 pr-3 text-slate-600 whitespace-nowrap">{t.type}</td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums">{formatNumber(t.openingStock)}</td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums text-emerald-700">{t.stockIn > 0 ? `+${formatNumber(t.stockIn)}` : '-'}</td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums text-slate-700">{t.stockOut > 0 ? `-${formatNumber(t.stockOut)}` : '-'}</td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums text-red-700">{t.wastage > 0 ? `-${formatNumber(t.wastage)}` : '-'}</td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums font-semibold text-slate-900">{formatNumber(t.closingStock)}</td>
                      <td className="py-2 pr-3 font-mono text-blue-700 whitespace-nowrap">{t.refNumber || '-'}</td>
                      <td className="py-2 text-slate-500 max-w-xs truncate">{t.remarks || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : filteredProducts.length === 0 ? (
          <EmptyState
            title={tab === 'low' ? 'All products are above minimum stock' : 'No products in inventory'}
            description={tab === 'low' ? 'No restocking alerts at the moment.' : 'Add products in the Products & Paper module first.'}
          />
        ) : (
          <div className="overflow-x-auto -mx-5 px-5">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500 text-left">
                  <th className="py-2.5 pr-4">Product</th>
                  <th className="py-2.5 pr-4">Specs</th>
                  <th className="py-2.5 pr-4 text-right">Available</th>
                  <th className="py-2.5 pr-4 text-right">Min Alert</th>
                  <th className="py-2.5 pr-4 text-right">Valuation (Cost)</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 text-right">Quick Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.map((p) => {
                  const isOut = Number(p.currentStock || 0) <= 0;
                  const isLow = Number(p.currentStock || 0) <= Number(p.minStock || 0);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-4">
                        <p className="font-medium text-slate-900">{p.name}</p>
                        <p className="font-mono text-[11px] text-slate-400">{p.sku}</p>
                      </td>
                      <td className="py-2.5 pr-4 text-xs text-slate-600">
                        {p.category} · {p.gsm || 'Std'} · {p.size || 'Custom'}
                      </td>
                      <td className={`py-2.5 pr-4 text-right font-mono tabular-nums text-xs font-semibold ${isLow ? 'text-red-700' : 'text-slate-900'}`}>
                        {formatNumber(p.currentStock)} <span className="font-normal text-slate-400">{p.unit}</span>
                      </td>
                      <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-xs text-slate-500">{formatNumber(p.minStock)}</td>
                      <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-xs">{formatCurrency(p.currentStock * p.purchasePrice)}</td>
                      <td className="py-2.5 pr-4">
                        <StatusLabel status={isOut ? 'Out of Stock' : isLow ? 'Low Stock' : 'Active'} />
                      </td>
                      <td className="py-2.5 text-right">
                        {(perms.canManageInventory || perms.canManageProduction || perms.canManageAccounts) && (
                          <button
                            onClick={() => openAdjust(p.id, 'Stock Inward')}
                            className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                          >
                            Update Stock
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Record Stock Movement" subtitle="Atomically updates current stock and records ledger history." size="md">
        <form onSubmit={handleSubmit} className="space-y-4">
          <Field label="Product / Paper" required>
            <select value={productId} onChange={(e) => setProductId(e.target.value)} className={inputCls} required>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (Available: {p.currentStock} {p.unit})
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Transaction Type" required>
              <select value={txType} onChange={(e) => setTxType(e.target.value as StockTransaction['type'])} className={inputCls}>
                {TX_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="Date" required>
              <input type="date" value={txDate} onChange={(e) => setTxDate(e.target.value)} className={inputCls} required />
            </Field>
          </div>
          {txType === 'Stock Adjustment' && (
            <Field label="Adjustment Direction">
              <div className="flex gap-2">
                <button type="button" onClick={() => setAdjustDir('in')} className={`flex-1 py-2 text-xs font-medium rounded-lg border ${adjustDir === 'in' ? 'bg-blue-50 border-blue-600 text-blue-800' : 'bg-white border-slate-300 text-slate-600'}`}>
                  Add Stock (+)
                </button>
                <button type="button" onClick={() => setAdjustDir('out')} className={`flex-1 py-2 text-xs font-medium rounded-lg border ${adjustDir === 'out' ? 'bg-red-50 border-red-600 text-red-800' : 'bg-white border-slate-300 text-slate-600'}`}>
                  Deduct Stock (-)
                </button>
              </div>
            </Field>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Quantity" required>
              <input type="number" min="1" value={qty} onChange={(e) => setQty(Number(e.target.value))} className={`${inputCls} font-mono`} required />
            </Field>
            <Field label="Reference Number">
              <input value={refNumber} onChange={(e) => setRefNumber(e.target.value)} className={`${inputCls} font-mono`} placeholder="e.g. CH-204, ADJ-09" />
            </Field>
          </div>
          <Field label="Remarks / Reason" required>
            <textarea rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} className={inputCls} placeholder="Reason for inward, transfer, adjustment, or wastage..." required />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>{saving ? 'Updating...' : 'Save Transaction'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
