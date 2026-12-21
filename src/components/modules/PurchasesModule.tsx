import React, { useMemo, useState } from 'react';
import { Plus, Search, Download, PackageCheck, Trash2 } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { LineItem, Purchase } from '../../types/erp';
import { formatCurrency, todayISO } from '../../lib/defaults';
import { generateSequenceNumber, receivePurchaseAndUpdateStock, safeSaveDoc, logAudit } from '../../lib/erpService';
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

const emptyLine = (): LineItem => ({
  productId: '',
  productName: '',
  gsm: '',
  size: '',
  quantity: 500,
  rate: 0,
  amount: 0,
});

export const PurchasesModule: React.FC = () => {
  const { purchases, vendors, products, settings, perms, notify } = useERP();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  const [vendorId, setVendorId] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(todayISO());
  const [billNumber, setBillNumber] = useState('');
  const [items, setItems] = useState<LineItem[]>([emptyLine()]);
  const [discount, setDiscount] = useState(0);
  const [gstRate, setGstRate] = useState(settings.defaultGstRate || 18);
  const [transportCharges, setTransportCharges] = useState(0);
  const [amountPaid, setAmountPaid] = useState(0);
  const [billNote, setBillNote] = useState('');
  const [saving, setSaving] = useState(false);

  const subtotal = items.reduce((s, it) => s + Number(it.amount || 0), 0);
  const taxable = Math.max(0, subtotal - Number(discount || 0));
  const gstAmount = (taxable * Number(gstRate || 0)) / 100;
  const totalAmount = taxable + gstAmount + Number(transportCharges || 0);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return purchases.filter(
      (p) =>
        !q ||
        p.purchaseNumber.toLowerCase().includes(q) ||
        p.vendorName.toLowerCase().includes(q) ||
        (p.billNumber || '').toLowerCase().includes(q)
    );
  }, [purchases, search]);

  const metrics = useMemo(() => {
    const valid = purchases.filter((p) => p.status !== 'Cancelled' && p.status !== 'Returned');
    return {
      total: valid.reduce((s, p) => s + Number(p.totalAmount || 0), 0),
      paid: valid.reduce((s, p) => s + Number(p.amountPaid || 0), 0),
      pending: valid.reduce((s, p) => s + Number(p.balanceAmount || 0), 0),
      awaitingStock: valid.filter((p) => !p.stockUpdated).length,
    };
  }, [purchases]);

  const updateItem = (idx: number, patch: Partial<LineItem>) => {
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== idx) return it;
        const next = { ...it, ...patch };
        next.amount = Number(next.quantity || 0) * Number(next.rate || 0);
        return next;
      })
    );
  };

  const handleSelectProduct = (idx: number, pid: string) => {
    const p = products.find((x) => x.id === pid);
    if (!p) return updateItem(idx, { productId: '', productName: '' });
    updateItem(idx, {
      productId: p.id,
      productName: p.name,
      category: p.category,
      gsm: p.gsm || '',
      size: p.size || '',
      rate: p.purchasePrice,
    });
  };

  const openNew = () => {
    setVendorId(vendors[0]?.id || '');
    setPurchaseDate(todayISO());
    setBillNumber('');
    setItems([emptyLine()]);
    setDiscount(0);
    setGstRate(settings.defaultGstRate || 18);
    setTransportCharges(0);
    setAmountPaid(0);
    setBillNote('');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const vendor = vendors.find((v) => v.id === vendorId);
    if (!vendor) {
      notify('Select a vendor.', 'error');
      return;
    }
    const validItems = items.filter((it) => it.productName.trim() && it.quantity > 0);
    if (validItems.length === 0) {
      notify('Add at least one purchase item.', 'error');
      return;
    }
    setSaving(true);
    try {
      const purchaseNumber = await generateSequenceNumber('purchase', settings.purchasePrefix);
      const paid = Math.min(totalAmount, Number(amountPaid || 0));
      const bal = Math.max(0, totalAmount - paid);
      const id = await safeSaveDoc('purchases', null, {
        purchaseNumber,
        purchaseDate,
        vendorId: vendor.id,
        vendorName: vendor.companyName ? `${vendor.name} (${vendor.companyName})` : vendor.name,
        items: validItems,
        subtotal,
        discount: Number(discount || 0),
        gstRate: Number(gstRate || 0),
        gstAmount,
        transportCharges: Number(transportCharges || 0),
        totalAmount,
        amountPaid: paid,
        balanceAmount: bal,
        paymentStatus: bal <= 0.01 ? 'Paid' : paid > 0 ? 'Partially Paid' : 'Unpaid',
        status: 'Ordered',
        stockUpdated: false,
        billNumber: billNumber.trim(),
        billNote: billNote.trim(),
      });
      await logAudit('Create Purchase', 'Purchases', `${purchaseNumber} from ${vendor.name} (${formatCurrency(totalAmount)})`, id);
      notify(`Purchase ${purchaseNumber} saved. Click "Receive Stock" once goods arrive.`);
      setModalOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save purchase.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleReceive = async (po: Purchase) => {
    try {
      await receivePurchaseAndUpdateStock(po);
      notify(`Stock updated for ${po.purchaseNumber}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to receive stock.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <MetricTile label="Total Purchases" value={formatCurrency(metrics.total)} />
        <MetricTile label="Paid to Vendors" value={formatCurrency(metrics.paid)} tone="positive" />
        <MetricTile label="Vendor Pending" value={formatCurrency(metrics.pending)} tone={metrics.pending > 0 ? 'warning' : 'default'} />
        <MetricTile label="Awaiting Stock Receipt" value={String(metrics.awaitingStock)} tone={metrics.awaitingStock > 0 ? 'accent' : 'default'} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search PO #, vendor, bill #..." className={`${inputCls} pl-8 w-64`} />
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() =>
              exportToExcel(
                filtered.map((p) => ({
                  PurchaseNo: p.purchaseNumber,
                  Date: p.purchaseDate,
                  Vendor: p.vendorName,
                  BillNo: p.billNumber || '',
                  Total: p.totalAmount,
                  Paid: p.amountPaid || 0,
                  Balance: p.balanceAmount || 0,
                  Status: p.status,
                  StockUpdated: p.stockUpdated ? 'Yes' : 'No',
                })),
                'purchases-report',
                'Purchases'
              )
            }
            className={btnSecondaryCls}
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
          {perms.canManageAccounts && (
            <button onClick={openNew} className={btnPrimaryCls} disabled={vendors.length === 0}>
              <Plus className="w-3.5 h-3.5" />
              New Purchase
            </button>
          )}
        </div>
      </div>

      <SectionCard>
        {filtered.length === 0 ? (
          <EmptyState title="No purchases recorded" description="Record paper and consumable purchases from vendors, then mark received to automatically update inventory." />
        ) : (
          <div className="overflow-x-auto -mx-5 px-5">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500 text-left">
                  <th className="py-2.5 pr-4">PO #</th>
                  <th className="py-2.5 pr-4">Date / Bill #</th>
                  <th className="py-2.5 pr-4">Vendor</th>
                  <th className="py-2.5 pr-4 text-right">Total</th>
                  <th className="py-2.5 pr-4 text-right">Balance</th>
                  <th className="py-2.5 pr-4">Payment</th>
                  <th className="py-2.5 pr-4">Stock Status</th>
                  <th className="py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pr-4 font-mono text-xs font-semibold text-blue-700">{p.purchaseNumber}</td>
                    <td className="py-2.5 pr-4 text-xs">
                      <p className="font-mono">{p.purchaseDate}</p>
                      {p.billNumber && <p className="font-mono text-[10px] text-slate-400">Bill: {p.billNumber}</p>}
                    </td>
                    <td className="py-2.5 pr-4 text-xs font-medium text-slate-900">{p.vendorName}</td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-xs font-semibold">{formatCurrency(p.totalAmount)}</td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-xs text-amber-700">{formatCurrency(p.balanceAmount)}</td>
                    <td className="py-2.5 pr-4"><StatusLabel status={p.paymentStatus} /></td>
                    <td className="py-2.5 pr-4"><StatusLabel status={p.stockUpdated ? 'Received' : p.status} /></td>
                    <td className="py-2.5 text-right">
                      {perms.canManageAccounts && !p.stockUpdated && p.status !== 'Cancelled' ? (
                        <button onClick={() => handleReceive(p)} className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline whitespace-nowrap">
                          <PackageCheck className="w-3.5 h-3.5" />
                          Receive Stock
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">{p.stockUpdated ? 'Inward Done' : '-'}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Purchase Entry" subtitle="Link items to inventory products so clicking Receive Stock auto-updates quantities." size="xl">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Field label="Vendor" required>
              <select value={vendorId} onChange={(e) => setVendorId(e.target.value)} className={inputCls} required>
                <option value="">Select vendor...</option>
                {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}{v.companyName ? ` · ${v.companyName}` : ''}</option>)}
              </select>
            </Field>
            <Field label="Purchase Date" required>
              <input type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} className={inputCls} required />
            </Field>
            <Field label="Vendor Bill Number">
              <input value={billNumber} onChange={(e) => setBillNumber(e.target.value)} className={`${inputCls} font-mono`} placeholder="e.g. BP-2026-441" />
            </Field>
          </div>

          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="bg-slate-50 px-3 py-2 flex justify-between items-center border-b border-slate-200">
              <span className="text-xs font-semibold text-slate-700">Purchased Materials</span>
              <button type="button" onClick={() => setItems([...items, emptyLine()])} className="text-xs font-medium text-blue-700 hover:underline">+ Add Row</button>
            </div>
            <div className="divide-y divide-slate-100">
              {items.map((it, idx) => (
                <div key={idx} className="p-3 grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                  <div className="md:col-span-5">
                    <select value={it.productId || ''} onChange={(e) => handleSelectProduct(idx, e.target.value)} className={`${inputCls} text-xs`}>
                      <option value="">Select inventory product...</option>
                      {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.unit})</option>)}
                    </select>
                    <input value={it.productName} onChange={(e) => updateItem(idx, { productName: e.target.value })} placeholder="Item name" className={`${inputCls} text-xs mt-1`} />
                  </div>
                  <div className="md:col-span-2">
                    <input type="number" min="1" value={it.quantity} onChange={(e) => updateItem(idx, { quantity: Number(e.target.value) })} className={`${inputCls} text-xs font-mono`} />
                    <span className="text-[10px] text-slate-400">Qty</span>
                  </div>
                  <div className="md:col-span-2">
                    <input type="number" step="0.01" min="0" value={it.rate} onChange={(e) => updateItem(idx, { rate: Number(e.target.value) })} className={`${inputCls} text-xs font-mono`} />
                    <span className="text-[10px] text-slate-400">Cost Rate</span>
                  </div>
                  <div className="md:col-span-2 text-right font-mono text-xs font-semibold">{formatCurrency(it.amount)}</div>
                  <div className="md:col-span-1 text-right">
                    {items.length > 1 && (
                      <button type="button" onClick={() => setItems(items.filter((_, i) => i !== idx))} className="text-slate-400 hover:text-red-600">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="Bill / Delivery Notes">
              <textarea rows={3} value={billNote} onChange={(e) => setBillNote(e.target.value)} className={inputCls} placeholder="Transporter name, LR number, or vendor invoice notes..." />
            </Field>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2 text-xs">
              <div className="flex justify-between"><span>Subtotal</span><span className="font-mono">{formatCurrency(subtotal)}</span></div>
              <div className="flex justify-between items-center">
                <span>Discount (₹)</span>
                <input type="number" min="0" value={discount} onChange={(e) => setDiscount(Number(e.target.value))} className="w-24 px-2 py-1 border border-slate-300 rounded font-mono text-right bg-white" />
              </div>
              <div className="flex justify-between items-center">
                <span>GST (%)</span>
                <input type="number" min="0" max="28" value={gstRate} onChange={(e) => setGstRate(Number(e.target.value))} className="w-24 px-2 py-1 border border-slate-300 rounded font-mono text-right bg-white" />
              </div>
              <div className="flex justify-between items-center">
                <span>Transport Charges (₹)</span>
                <input type="number" min="0" value={transportCharges} onChange={(e) => setTransportCharges(Number(e.target.value))} className="w-24 px-2 py-1 border border-slate-300 rounded font-mono text-right bg-white" />
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-bold text-slate-900">
                <span>Total Purchase</span><span className="font-mono">{formatCurrency(totalAmount)}</span>
              </div>
              <div className="flex justify-between items-center pt-1">
                <span>Amount Paid Now (₹)</span>
                <input type="number" min="0" value={amountPaid} onChange={(e) => setAmountPaid(Number(e.target.value))} className="w-24 px-2 py-1 border border-slate-300 rounded font-mono text-right bg-white" />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>{saving ? 'Saving...' : 'Save Purchase'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
