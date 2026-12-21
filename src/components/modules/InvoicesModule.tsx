import React, { useMemo, useState } from 'react';
import { Plus, Search, Printer, Download, Ban, RotateCcw, Trash2 } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { Invoice, InvoiceType, LineItem } from '../../types/erp';
import { formatCurrency, todayISO } from '../../lib/defaults';
import { generateSequenceNumber, safeSaveDoc, logAudit, createNotification } from '../../lib/erpService';
import { exportToExcel } from '../../lib/export';
import {
  MetricTile,
  SectionCard,
  Modal,
  ConfirmDialog,
  Field,
  inputCls,
  btnPrimaryCls,
  btnSecondaryCls,
  StatusLabel,
  EmptyState,
} from '../ui';
import { PrintModal } from '../PrintModal';

const emptyLine = (): LineItem => ({
  productId: '',
  productName: '',
  hsnCode: '4911',
  gsm: '',
  size: '',
  quantity: 100,
  rate: 0,
  amount: 0,
});

export const InvoicesModule: React.FC = () => {
  const { invoices, customers, products, settings, perms, notify } = useERP();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [printInv, setPrintInv] = useState<Invoice | null>(null);
  const [actionTarget, setActionTarget] = useState<{ inv: Invoice; action: 'cancel' | 'return' } | null>(null);

  const [customerId, setCustomerId] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(todayISO());
  const [invoiceType, setInvoiceType] = useState<InvoiceType>('GST Retail');
  const [items, setItems] = useState<LineItem[]>([emptyLine()]);
  const [discount, setDiscount] = useState(0);
  const [gstRate, setGstRate] = useState(settings.defaultGstRate || 18);
  const [isInterState, setIsInterState] = useState(false);
  const [amountReceived, setAmountReceived] = useState(0);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const isGstType = invoiceType.startsWith('GST');
  const effectiveGstRate = isGstType ? Number(gstRate || 0) : 0;

  const subtotal = items.reduce((s, it) => s + Number(it.amount || 0), 0);
  const taxableAmount = Math.max(0, subtotal - Number(discount || 0));
  const totalTax = (taxableAmount * effectiveGstRate) / 100;
  const cgst = isInterState ? 0 : totalTax / 2;
  const sgst = isInterState ? 0 : totalTax / 2;
  const igst = isInterState ? totalTax : 0;
  const grandTotal = taxableAmount + totalTax;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (statusFilter !== 'All' && inv.paymentStatus !== statusFilter && inv.status !== statusFilter) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        (inv.jobNumber || '').toLowerCase().includes(q)
      );
    });
  }, [invoices, search, statusFilter]);

  const metrics = useMemo(() => {
    const active = invoices.filter((i) => i.status === 'Active');
    return {
      totalBilled: active.reduce((s, i) => s + Number(i.grandTotal || 0), 0),
      collected: active.reduce((s, i) => s + Number(i.amountReceived || 0), 0),
      pending: active.reduce((s, i) => s + Number(i.balanceAmount || 0), 0),
      count: active.length,
    };
  }, [invoices]);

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
      rate: p.sellingPrice,
    });
  };

  const openNew = () => {
    setCustomerId(customers[0]?.id || '');
    setInvoiceDate(todayISO());
    setInvoiceType('GST Retail');
    setItems([emptyLine()]);
    setDiscount(0);
    setGstRate(settings.defaultGstRate || 18);
    setIsInterState(false);
    setAmountReceived(0);
    setNotes('Thank you for your business.');
    setModalOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cust = customers.find((c) => c.id === customerId);
    if (!cust) {
      notify('Select a customer.', 'error');
      return;
    }
    const validItems = items.filter((it) => it.productName.trim() && it.quantity > 0);
    if (validItems.length === 0) {
      notify('Add at least one invoice line item.', 'error');
      return;
    }
    setSaving(true);
    try {
      const invoiceNumber = await generateSequenceNumber('invoice', settings.invoicePrefix);
      const rec = Math.min(grandTotal, Number(amountReceived || 0));
      const bal = Math.max(0, grandTotal - rec);
      const paymentStatus = bal <= 0.01 ? 'Paid' : rec > 0 ? 'Partially Paid' : 'Unpaid';

      const id = await safeSaveDoc('invoices', null, {
        invoiceNumber,
        invoiceDate,
        invoiceType,
        customerId: cust.id,
        customerName: cust.companyName ? `${cust.name} (${cust.companyName})` : cust.name,
        customerMobile: cust.whatsapp || cust.mobile,
        customerGst: cust.gstNumber || '',
        customerAddress: cust.billingAddress || '',
        items: validItems,
        subtotal,
        discount: Number(discount || 0),
        taxableAmount,
        gstRate: effectiveGstRate,
        isInterState,
        cgst,
        sgst,
        igst,
        grandTotal,
        amountReceived: rec,
        balanceAmount: bal,
        creditNoteAmount: 0,
        paymentStatus,
        status: 'Active',
        notes: notes.trim(),
      });
      await createNotification('Invoice Generated', `${invoiceNumber} for ${cust.name}: ${formatCurrency(grandTotal)}.`, 'order', 'invoices', id);
      await logAudit('Create Invoice', 'Invoices', `${invoiceNumber} · ${cust.name} · ${formatCurrency(grandTotal)}`, id);
      notify(`Invoice ${invoiceNumber} created.`);
      setModalOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to create invoice.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!actionTarget) return;
    const { inv, action } = actionTarget;
    try {
      const nextStatus = action === 'cancel' ? 'Cancelled' : 'Returned';
      await safeSaveDoc('invoices', inv.id, {
        status: nextStatus,
        balanceAmount: 0,
        creditNoteAmount: action === 'return' ? inv.grandTotal : 0,
      });
      await logAudit(
        action === 'cancel' ? 'Cancel Invoice' : 'Sales Return / Credit Note',
        'Invoices',
        `${inv.invoiceNumber} marked ${nextStatus}`,
        inv.id
      );
      notify(`Invoice ${inv.invoiceNumber} marked ${nextStatus}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Action failed.', 'error');
    } finally {
      setActionTarget(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <MetricTile label="Active Invoices" value={String(metrics.count)} />
        <MetricTile label="Total Billed" value={formatCurrency(metrics.totalBilled)} tone="accent" />
        <MetricTile label="Amount Collected" value={formatCurrency(metrics.collected)} tone="positive" />
        <MetricTile label="Balance Receivable" value={formatCurrency(metrics.pending)} tone={metrics.pending > 0 ? 'warning' : 'default'} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search invoice #, customer, job #..." className={`${inputCls} pl-8 w-64`} />
          </div>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={`${inputCls} w-44`}>
            <option value="All">All Statuses</option>
            <option value="Paid">Paid</option>
            <option value="Partially Paid">Partially Paid</option>
            <option value="Unpaid">Unpaid</option>
            <option value="Cancelled">Cancelled</option>
            <option value="Returned">Returned</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() =>
              exportToExcel(
                filtered.map((i) => ({
                  InvoiceNo: i.invoiceNumber,
                  Date: i.invoiceDate,
                  Type: i.invoiceType || '',
                  Customer: i.customerName,
                  CustomerGST: i.customerGst || '',
                  Taxable: i.taxableAmount || 0,
                  CGST: i.cgst || 0,
                  SGST: i.sgst || 0,
                  IGST: i.igst || 0,
                  GrandTotal: i.grandTotal,
                  Received: i.amountReceived || 0,
                  Balance: i.balanceAmount || 0,
                  PaymentStatus: i.paymentStatus,
                  Status: i.status,
                })),
                'gst-sales-invoices',
                'Invoices'
              )
            }
            className={btnSecondaryCls}
          >
            <Download className="w-3.5 h-3.5" />
            Export GST Excel
          </button>
          {(perms.canManageAccounts || perms.canManageSales) && (
            <button onClick={openNew} className={btnPrimaryCls} disabled={customers.length === 0}>
              <Plus className="w-3.5 h-3.5" />
              Create Invoice
            </button>
          )}
        </div>
      </div>

      <SectionCard>
        {filtered.length === 0 ? (
          <EmptyState title="No invoices yet" description="Generate GST or Non-GST invoices directly or from Job Orders and Quotations. Financial records are retained permanently." />
        ) : (
          <div className="overflow-x-auto -mx-5 px-5">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500 text-left">
                  <th className="py-2.5 pr-4">Invoice #</th>
                  <th className="py-2.5 pr-4">Date / Type</th>
                  <th className="py-2.5 pr-4">Customer</th>
                  <th className="py-2.5 pr-4 text-right">Grand Total</th>
                  <th className="py-2.5 pr-4 text-right">Received</th>
                  <th className="py-2.5 pr-4 text-right">Balance</th>
                  <th className="py-2.5 pr-4">Payment</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((inv) => (
                  <tr key={inv.id} className={`hover:bg-slate-50/70 ${inv.status !== 'Active' ? 'opacity-60' : ''}`}>
                    <td className="py-2.5 pr-4">
                      <p className="font-mono text-xs font-semibold text-blue-700">{inv.invoiceNumber}</p>
                      {inv.jobNumber && <p className="font-mono text-[10px] text-slate-400">Job: {inv.jobNumber}</p>}
                    </td>
                    <td className="py-2.5 pr-4 text-xs">
                      <p className="font-mono text-slate-700">{inv.invoiceDate}</p>
                      <p className="text-[11px] text-slate-400">{inv.invoiceType || 'Standard'}</p>
                    </td>
                    <td className="py-2.5 pr-4">
                      <p className="font-medium text-slate-900 text-xs">{inv.customerName}</p>
                      {inv.customerGst && <p className="font-mono text-[10px] text-slate-400">{inv.customerGst}</p>}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-xs font-semibold">{formatCurrency(inv.grandTotal)}</td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-xs text-emerald-700">{formatCurrency(inv.amountReceived)}</td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-xs text-amber-700">{formatCurrency(inv.balanceAmount)}</td>
                    <td className="py-2.5 pr-4">
                      <StatusLabel status={inv.status !== 'Active' ? inv.status : inv.paymentStatus} />
                    </td>
                    <td className="py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button onClick={() => setPrintInv(inv)} className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-md" title="Print / PDF / WhatsApp">
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        {perms.canManageAccounts && inv.status === 'Active' && (
                          <>
                            <button onClick={() => setActionTarget({ inv, action: 'return' })} className="p-1.5 text-slate-400 hover:text-amber-700 hover:bg-amber-50 rounded-md" title="Sales Return / Credit Note">
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                            <button onClick={() => setActionTarget({ inv, action: 'cancel' })} className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md" title="Cancel Invoice">
                              <Ban className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Sales Invoice" subtitle="Historical item rates are permanently locked on saved invoices." size="xl">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Field label="Customer" required>
              <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} className={inputCls} required>
                <option value="">Select customer...</option>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.companyName ? ` · ${c.companyName}` : ''}</option>)}
              </select>
            </Field>
            <Field label="Invoice Date" required>
              <input type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} className={inputCls} required />
            </Field>
            <Field label="Invoice Type">
              <select value={invoiceType} onChange={(e) => setInvoiceType(e.target.value as InvoiceType)} className={inputCls}>
                <option value="GST Retail">GST Retail</option>
                <option value="GST Wholesale">GST Wholesale</option>
                <option value="Non-GST Retail">Non-GST Retail</option>
                <option value="Non-GST Wholesale">Non-GST Wholesale</option>
              </select>
            </Field>
          </div>

          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="bg-slate-50 px-3 py-2 flex justify-between items-center border-b border-slate-200">
              <span className="text-xs font-semibold text-slate-700">Invoice Line Items</span>
              <button type="button" onClick={() => setItems([...items, emptyLine()])} className="text-xs font-medium text-blue-700 hover:underline">+ Add Item</button>
            </div>
            <div className="divide-y divide-slate-100">
              {items.map((it, idx) => (
                <div key={idx} className="p-3 grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                  <div className="md:col-span-4">
                    <select value={it.productId || ''} onChange={(e) => handleSelectProduct(idx, e.target.value)} className={`${inputCls} text-xs`}>
                      <option value="">Select product...</option>
                      {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                    <input value={it.productName} onChange={(e) => updateItem(idx, { productName: e.target.value })} placeholder="Description" className={`${inputCls} text-xs mt-1`} />
                  </div>
                  <div className="md:col-span-2">
                    <input value={it.hsnCode || ''} onChange={(e) => updateItem(idx, { hsnCode: e.target.value })} placeholder="HSN/SAC" className={`${inputCls} text-xs font-mono`} />
                  </div>
                  <div className="md:col-span-2">
                    <input type="number" min="1" value={it.quantity} onChange={(e) => updateItem(idx, { quantity: Number(e.target.value) })} className={`${inputCls} text-xs font-mono`} />
                  </div>
                  <div className="md:col-span-2">
                    <input type="number" step="0.01" min="0" value={it.rate} onChange={(e) => updateItem(idx, { rate: Number(e.target.value) })} className={`${inputCls} text-xs font-mono`} />
                  </div>
                  <div className="md:col-span-1 text-right font-mono text-xs font-semibold">{formatCurrency(it.amount)}</div>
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
            <div className="space-y-3">
              {isGstType && (
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input type="checkbox" checked={isInterState} onChange={(e) => setIsInterState(e.target.checked)} className="rounded border-slate-300" />
                  Inter-state supply (Apply IGST instead of CGST + SGST)
                </label>
              )}
              <Field label="Invoice Notes">
                <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputCls} />
              </Field>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2 text-xs">
              <div className="flex justify-between"><span>Subtotal</span><span className="font-mono">{formatCurrency(subtotal)}</span></div>
              <div className="flex justify-between items-center">
                <span>Discount (₹)</span>
                <input type="number" min="0" value={discount} onChange={(e) => setDiscount(Number(e.target.value))} className="w-24 px-2 py-1 border border-slate-300 rounded font-mono text-right bg-white" />
              </div>
              <div className="flex justify-between"><span>Taxable Amount</span><span className="font-mono">{formatCurrency(taxableAmount)}</span></div>
              {isGstType && (
                <>
                  <div className="flex justify-between items-center">
                    <span>GST Rate (%)</span>
                    <input type="number" min="0" max="28" value={gstRate} onChange={(e) => setGstRate(Number(e.target.value))} className="w-24 px-2 py-1 border border-slate-300 rounded font-mono text-right bg-white" />
                  </div>
                  {isInterState ? (
                    <div className="flex justify-between"><span>IGST ({effectiveGstRate}%)</span><span className="font-mono">{formatCurrency(igst)}</span></div>
                  ) : (
                    <>
                      <div className="flex justify-between"><span>CGST ({effectiveGstRate / 2}%)</span><span className="font-mono">{formatCurrency(cgst)}</span></div>
                      <div className="flex justify-between"><span>SGST ({effectiveGstRate / 2}%)</span><span className="font-mono">{formatCurrency(sgst)}</span></div>
                    </>
                  )}
                </>
              )}
              <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-bold text-slate-900">
                <span>Grand Total</span><span className="font-mono">{formatCurrency(grandTotal)}</span>
              </div>
              <div className="flex justify-between items-center pt-1">
                <span>Amount Received (₹)</span>
                <input type="number" min="0" value={amountReceived} onChange={(e) => setAmountReceived(Number(e.target.value))} className="w-24 px-2 py-1 border border-slate-300 rounded font-mono text-right bg-white" />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>{saving ? 'Saving...' : 'Save Invoice'}</button>
          </div>
        </form>
      </Modal>

      <PrintModal
        open={!!printInv}
        onClose={() => setPrintInv(null)}
        title={printInv ? `${(printInv.invoiceType || 'TAX').toUpperCase()} INVOICE · ${printInv.invoiceNumber}` : 'Invoice'}
        settings={settings}
        whatsappPhone={printInv?.customerMobile}
        whatsappMessage={
          printInv
            ? `Invoice ${printInv.invoiceNumber} from ${settings.businessName} · Total: ${formatCurrency(printInv.grandTotal)} · Received: ${formatCurrency(printInv.amountReceived)} · Balance Due: ${formatCurrency(printInv.balanceAmount)}.`
            : ''
        }
      >
        {printInv && (
          <div className="space-y-4 text-xs">
            <div className="flex justify-between">
              <div>
                <p className="text-slate-500">Bill To</p>
                <p className="text-sm font-semibold">{printInv.customerName}</p>
                {printInv.customerAddress && <p className="text-slate-600 max-w-xs">{printInv.customerAddress}</p>}
                {printInv.customerGst && <p className="font-mono mt-0.5">GSTIN: {printInv.customerGst}</p>}
              </div>
              <div className="text-right font-mono">
                <p>Date: {printInv.invoiceDate}</p>
                {printInv.jobNumber && <p>Job Ref: {printInv.jobNumber}</p>}
                <p>Status: {printInv.paymentStatus}</p>
              </div>
            </div>
            <table className="w-full border border-slate-300 border-collapse">
              <thead className="bg-slate-100">
                <tr>
                  <th className="border border-slate-300 p-2 text-left">Description</th>
                  <th className="border border-slate-300 p-2 text-left">HSN/SAC</th>
                  <th className="border border-slate-300 p-2 text-right">Qty</th>
                  <th className="border border-slate-300 p-2 text-right">Rate</th>
                  <th className="border border-slate-300 p-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {(printInv.items || []).map((it, i) => (
                  <tr key={i}>
                    <td className="border border-slate-300 p-2">{it.productName}</td>
                    <td className="border border-slate-300 p-2 font-mono">{it.hsnCode || '4911'}</td>
                    <td className="border border-slate-300 p-2 text-right font-mono">{it.quantity}</td>
                    <td className="border border-slate-300 p-2 text-right font-mono">{formatCurrency(it.rate)}</td>
                    <td className="border border-slate-300 p-2 text-right font-mono">{formatCurrency(it.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex justify-end">
              <div className="w-64 space-y-1">
                <div className="flex justify-between"><span>Taxable Amount</span><span className="font-mono">{formatCurrency(printInv.taxableAmount)}</span></div>
                {(printInv.cgst || 0) > 0 && <div className="flex justify-between"><span>CGST</span><span className="font-mono">{formatCurrency(printInv.cgst)}</span></div>}
                {(printInv.sgst || 0) > 0 && <div className="flex justify-between"><span>SGST</span><span className="font-mono">{formatCurrency(printInv.sgst)}</span></div>}
                {(printInv.igst || 0) > 0 && <div className="flex justify-between"><span>IGST</span><span className="font-mono">{formatCurrency(printInv.igst)}</span></div>}
                <div className="flex justify-between font-bold text-sm border-t border-slate-300 pt-1"><span>Grand Total</span><span className="font-mono">{formatCurrency(printInv.grandTotal)}</span></div>
                <div className="flex justify-between text-emerald-700"><span>Received</span><span className="font-mono">{formatCurrency(printInv.amountReceived)}</span></div>
                <div className="flex justify-between font-semibold text-amber-700"><span>Balance</span><span className="font-mono">{formatCurrency(printInv.balanceAmount)}</span></div>
              </div>
            </div>
            {printInv.notes && <p className="text-slate-600 pt-2 border-t border-slate-200">{printInv.notes}</p>}
          </div>
        )}
      </PrintModal>

      <ConfirmDialog
        open={!!actionTarget}
        title={actionTarget?.action === 'cancel' ? 'Cancel Invoice' : 'Sales Return / Credit Note'}
        message={
          actionTarget?.action === 'cancel'
            ? `Cancel ${actionTarget.inv.invoiceNumber}? The record will stay in your audit history with status Cancelled.`
            : `Mark ${actionTarget?.inv.invoiceNumber} as Returned and issue a full credit note of ${formatCurrency(actionTarget?.inv.grandTotal)}?`
        }
        confirmLabel={actionTarget?.action === 'cancel' ? 'Cancel Invoice' : 'Issue Credit Note'}
        danger
        onCancel={() => setActionTarget(null)}
        onConfirm={handleConfirmAction}
      />
    </div>
  );
};
