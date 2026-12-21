import React, { useMemo, useState } from 'react';
import { Plus, Search, Printer, ArrowRight, Trash2, Download } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { LineItem, Quotation, QuotationStatus } from '../../types/erp';
import { formatCurrency, todayISO } from '../../lib/defaults';
import { generateSequenceNumber, safeSaveDoc, logAudit, createNotification } from '../../lib/erpService';
import { exportToExcel } from '../../lib/export';
import {
  SectionCard,
  Modal,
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
  gsm: '',
  size: '',
  quantity: 100,
  rate: 0,
  amount: 0,
});

export const QuotationsModule: React.FC = () => {
  const { quotations, customers, products, settings, perms, notify, setActiveModule } = useERP();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [printQt, setPrintQt] = useState<Quotation | null>(null);
  const [customerId, setCustomerId] = useState('');
  const [quotationDate, setQuotationDate] = useState(todayISO());
  const [validityDate, setValidityDate] = useState(todayISO());
  const [items, setItems] = useState<LineItem[]>([emptyLine()]);
  const [discount, setDiscount] = useState(0);
  const [gstRate, setGstRate] = useState(settings.defaultGstRate || 18);
  const [terms, setTerms] = useState('50% advance with order confirmation. Printing rates valid for 15 days.');
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return quotations.filter(
      (qt) =>
        !q ||
        qt.quotationNumber.toLowerCase().includes(q) ||
        qt.customerName.toLowerCase().includes(q) ||
        qt.status.toLowerCase().includes(q)
    );
  }, [quotations, search]);

  const subtotal = items.reduce((s, it) => s + Number(it.amount || 0), 0);
  const taxable = Math.max(0, subtotal - Number(discount || 0));
  const gstAmount = (taxable * Number(gstRate || 0)) / 100;
  const totalAmount = taxable + gstAmount;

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
    if (!p) {
      updateItem(idx, { productId: '', productName: '' });
      return;
    }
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
    setQuotationDate(todayISO());
    const v = new Date();
    v.setDate(v.getDate() + 15);
    setValidityDate(v.toISOString().split('T')[0]);
    setItems([emptyLine()]);
    setDiscount(0);
    setGstRate(settings.defaultGstRate || 18);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cust = customers.find((c) => c.id === customerId);
    if (!cust) {
      notify('Please select a customer first.', 'error');
      return;
    }
    const validItems = items.filter((it) => it.productName.trim() && it.quantity > 0);
    if (validItems.length === 0) {
      notify('Add at least one printing item.', 'error');
      return;
    }
    setSaving(true);
    try {
      const qNum = await generateSequenceNumber('quotation', settings.quotationPrefix);
      const id = await safeSaveDoc('quotations', null, {
        quotationNumber: qNum,
        customerId: cust.id,
        customerName: cust.companyName ? `${cust.name} (${cust.companyName})` : cust.name,
        customerMobile: cust.whatsapp || cust.mobile,
        quotationDate,
        validityDate,
        items: validItems,
        subtotal,
        discount: Number(discount || 0),
        gstRate: Number(gstRate || 0),
        gstAmount,
        totalAmount,
        terms,
        status: 'Sent',
      });
      await createNotification('Quotation Created', `${qNum} sent to ${cust.name} for ${formatCurrency(totalAmount)}.`, 'quotation', 'quotations', id);
      await logAudit('Create Quotation', 'Quotations', `${qNum} for ${cust.name} (${formatCurrency(totalAmount)})`, id);
      notify(`Quotation ${qNum} saved.`);
      setModalOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save quotation.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const updateStatus = async (qt: Quotation, status: QuotationStatus) => {
    try {
      await safeSaveDoc('quotations', qt.id, { status });
      notify(`${qt.quotationNumber} marked ${status}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  const convertToOrder = async (qt: Quotation) => {
    try {
      const jobNumber = await generateSequenceNumber('jobOrder', settings.jobOrderPrefix);
      const orderId = await safeSaveDoc('job_orders', null, {
        jobNumber,
        orderDate: todayISO(),
        deliveryDate: qt.validityDate || todayISO(),
        customerId: qt.customerId,
        customerName: qt.customerName,
        customerMobile: qt.customerMobile || '',
        items: qt.items || [],
        printingType: 'Full Colour Printing',
        finishingOptions: [],
        subtotal: qt.subtotal || qt.totalAmount,
        designingCharges: 0,
        finishingCharges: 0,
        additionalCharges: 0,
        discount: qt.discount || 0,
        gstRate: qt.gstRate || 0,
        gstAmount: qt.gstAmount || 0,
        totalAmount: qt.totalAmount,
        advancePayment: 0,
        balanceAmount: qt.totalAmount,
        status: 'New Order',
        stockDeducted: false,
        specialInstructions: `Converted from ${qt.quotationNumber}`,
      });
      await safeSaveDoc('quotations', qt.id, { status: 'Converted', convertedOrderId: orderId });
      await logAudit('Convert Quotation', 'Quotations', `${qt.quotationNumber} -> Job Order ${jobNumber}`, orderId);
      notify(`Converted to Job Order ${jobNumber}.`);
      setActiveModule('job_orders');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Conversion failed.', 'error');
    }
  };

  const convertToInvoice = async (qt: Quotation) => {
    try {
      const invoiceNumber = await generateSequenceNumber('invoice', settings.invoicePrefix);
      const cust = customers.find((c) => c.id === qt.customerId);
      const taxableAmt = Math.max(0, Number(qt.subtotal || qt.totalAmount) - Number(qt.discount || 0));
      const gstAmt = Number(qt.gstAmount || 0);
      const invId = await safeSaveDoc('invoices', null, {
        invoiceNumber,
        invoiceDate: todayISO(),
        invoiceType: (qt.gstRate || 0) > 0 ? 'GST Retail' : 'Non-GST Retail',
        customerId: qt.customerId,
        customerName: qt.customerName,
        customerMobile: qt.customerMobile || '',
        customerGst: cust?.gstNumber || '',
        customerAddress: cust?.billingAddress || '',
        items: qt.items || [],
        subtotal: qt.subtotal || qt.totalAmount,
        discount: qt.discount || 0,
        taxableAmount: taxableAmt,
        gstRate: qt.gstRate || 0,
        isInterState: false,
        cgst: gstAmt / 2,
        sgst: gstAmt / 2,
        igst: 0,
        grandTotal: qt.totalAmount,
        amountReceived: 0,
        balanceAmount: qt.totalAmount,
        creditNoteAmount: 0,
        paymentStatus: 'Unpaid',
        status: 'Active',
        notes: `Converted from ${qt.quotationNumber}`,
      });
      await safeSaveDoc('quotations', qt.id, { status: 'Converted', convertedInvoiceId: invId });
      await logAudit('Convert Quotation', 'Quotations', `${qt.quotationNumber} -> Invoice ${invoiceNumber}`, invId);
      notify(`Converted to Invoice ${invoiceNumber}.`);
      setActiveModule('invoices');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Conversion failed.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search quotation or customer..." className={`${inputCls} pl-8 w-64`} />
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() =>
              exportToExcel(
                filtered.map((q) => ({
                  QuotationNo: q.quotationNumber,
                  Date: q.quotationDate,
                  ValidUntil: q.validityDate || '',
                  Customer: q.customerName,
                  Total: q.totalAmount,
                  Status: q.status,
                })),
                'quotations-report',
                'Quotations'
              )
            }
            className={btnSecondaryCls}
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
          {perms.canManageSales && (
            <button onClick={openNew} className={btnPrimaryCls} disabled={customers.length === 0}>
              <Plus className="w-3.5 h-3.5" />
              Create Quotation
            </button>
          )}
        </div>
      </div>

      <SectionCard>
        {filtered.length === 0 ? (
          <EmptyState
            title="No quotations created yet"
            description="Prepare professional quotations with GSM/size details, share via WhatsApp, and convert accepted quotes into Job Orders or Invoices."
            action={
              perms.canManageSales && customers.length > 0 && (
                <button onClick={openNew} className={btnPrimaryCls}>
                  <Plus className="w-3.5 h-3.5" />
                  Create First Quotation
                </button>
              )
            }
          />
        ) : (
          <div className="overflow-x-auto -mx-5 px-5">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500 text-left">
                  <th className="py-2.5 pr-4">Quotation #</th>
                  <th className="py-2.5 pr-4">Date / Valid Till</th>
                  <th className="py-2.5 pr-4">Customer</th>
                  <th className="py-2.5 pr-4 text-right">Amount</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((q) => (
                  <tr key={q.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pr-4 font-mono text-xs font-medium text-blue-700">{q.quotationNumber}</td>
                    <td className="py-2.5 pr-4 font-mono text-xs text-slate-600">
                      {q.quotationDate} <span className="text-slate-400">→ {q.validityDate || '-'}</span>
                    </td>
                    <td className="py-2.5 pr-4 font-medium text-slate-900">{q.customerName}</td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-xs font-semibold">{formatCurrency(q.totalAmount)}</td>
                    <td className="py-2.5 pr-4">
                      {perms.canManageSales && q.status !== 'Converted' ? (
                        <select
                          value={q.status}
                          onChange={(e) => updateStatus(q, e.target.value as QuotationStatus)}
                          className="text-xs border border-slate-200 rounded px-2 py-1 bg-white"
                        >
                          {(['Draft', 'Sent', 'Accepted', 'Rejected'] as QuotationStatus[]).map((st) => (
                            <option key={st} value={st}>{st}</option>
                          ))}
                        </select>
                      ) : (
                        <StatusLabel status={q.status} />
                      )}
                    </td>
                    <td className="py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button onClick={() => setPrintQt(q)} className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-md" title="Print / PDF / WhatsApp">
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        {perms.canManageSales && q.status !== 'Converted' && (
                          <>
                            <button onClick={() => convertToOrder(q)} className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline px-1.5">
                              To Order <ArrowRight className="w-3 h-3" />
                            </button>
                            <button onClick={() => convertToInvoice(q)} className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline px-1.5">
                              To Invoice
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Quotation" size="xl">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Field label="Customer" required>
              <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} className={inputCls} required>
                <option value="">Select customer...</option>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.companyName ? ` · ${c.companyName}` : ''}</option>)}
              </select>
            </Field>
            <Field label="Quotation Date" required>
              <input type="date" value={quotationDate} onChange={(e) => setQuotationDate(e.target.value)} className={inputCls} required />
            </Field>
            <Field label="Valid Until">
              <input type="date" value={validityDate} onChange={(e) => setValidityDate(e.target.value)} className={inputCls} />
            </Field>
          </div>

          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="bg-slate-50 px-3 py-2 flex justify-between items-center border-b border-slate-200">
              <span className="text-xs font-semibold text-slate-700">Quoted Items</span>
              <button type="button" onClick={() => setItems([...items, emptyLine()])} className="text-xs font-medium text-blue-700 hover:underline">+ Add Row</button>
            </div>
            <div className="divide-y divide-slate-100">
              {items.map((it, idx) => (
                <div key={idx} className="p-3 grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                  <div className="md:col-span-4">
                    <select value={it.productId || ''} onChange={(e) => handleSelectProduct(idx, e.target.value)} className={`${inputCls} text-xs`}>
                      <option value="">Select product...</option>
                      {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                    <input
                      value={it.productName}
                      onChange={(e) => updateItem(idx, { productName: e.target.value })}
                      placeholder="Custom description"
                      className={`${inputCls} text-xs mt-1`}
                    />
                  </div>
                  <div className="md:col-span-2">
                    <input value={it.gsm || ''} onChange={(e) => updateItem(idx, { gsm: e.target.value })} placeholder="GSM" className={`${inputCls} text-xs`} />
                    <input value={it.size || ''} onChange={(e) => updateItem(idx, { size: e.target.value })} placeholder="Size" className={`${inputCls} text-xs mt-1`} />
                  </div>
                  <div className="md:col-span-2">
                    <input type="number" min="1" value={it.quantity} onChange={(e) => updateItem(idx, { quantity: Number(e.target.value) })} placeholder="Qty" className={`${inputCls} text-xs font-mono`} />
                  </div>
                  <div className="md:col-span-2">
                    <input type="number" step="0.01" min="0" value={it.rate} onChange={(e) => updateItem(idx, { rate: Number(e.target.value) })} placeholder="Rate" className={`${inputCls} text-xs font-mono`} />
                  </div>
                  <div className="md:col-span-1 text-right font-mono text-xs font-medium">{formatCurrency(it.amount)}</div>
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
            <Field label="Terms & Conditions">
              <textarea rows={3} value={terms} onChange={(e) => setTerms(e.target.value)} className={inputCls} />
            </Field>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2 text-xs">
              <div className="flex justify-between"><span>Subtotal</span><span className="font-mono">{formatCurrency(subtotal)}</span></div>
              <div className="flex justify-between items-center gap-2">
                <span>Discount (₹)</span>
                <input type="number" min="0" value={discount} onChange={(e) => setDiscount(Number(e.target.value))} className="w-24 px-2 py-1 border border-slate-300 rounded font-mono text-right bg-white" />
              </div>
              <div className="flex justify-between items-center gap-2">
                <span>GST (%)</span>
                <input type="number" min="0" max="28" value={gstRate} onChange={(e) => setGstRate(Number(e.target.value))} className="w-24 px-2 py-1 border border-slate-300 rounded font-mono text-right bg-white" />
              </div>
              <div className="flex justify-between"><span>GST Amount</span><span className="font-mono">{formatCurrency(gstAmount)}</span></div>
              <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-bold text-slate-900">
                <span>Final Amount</span><span className="font-mono">{formatCurrency(totalAmount)}</span>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>{saving ? 'Saving...' : 'Save Quotation'}</button>
          </div>
        </form>
      </Modal>

      <PrintModal
        open={!!printQt}
        onClose={() => setPrintQt(null)}
        title={printQt ? `QUOTATION ${printQt.quotationNumber}` : 'Quotation'}
        settings={settings}
        whatsappPhone={printQt?.customerMobile}
        whatsappMessage={
          printQt
            ? `Hello ${printQt.customerName}, quotation ${printQt.quotationNumber} from ${settings.businessName} for ${formatCurrency(printQt.totalAmount)} (Valid until ${printQt.validityDate || '-'}).`
            : ''
        }
      >
        {printQt && (
          <div className="space-y-4 text-xs">
            <div className="flex justify-between">
              <div>
                <p className="text-slate-500">Prepared For</p>
                <p className="text-sm font-semibold">{printQt.customerName}</p>
              </div>
              <div className="text-right font-mono">
                <p>Date: {printQt.quotationDate}</p>
                <p>Valid Until: {printQt.validityDate || '-'}</p>
              </div>
            </div>
            <table className="w-full border border-slate-300 border-collapse">
              <thead className="bg-slate-100">
                <tr>
                  <th className="border border-slate-300 p-2 text-left">Item / Material</th>
                  <th className="border border-slate-300 p-2 text-left">GSM / Size</th>
                  <th className="border border-slate-300 p-2 text-right">Qty</th>
                  <th className="border border-slate-300 p-2 text-right">Rate</th>
                  <th className="border border-slate-300 p-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {(printQt.items || []).map((it, i) => (
                  <tr key={i}>
                    <td className="border border-slate-300 p-2">{it.productName}</td>
                    <td className="border border-slate-300 p-2">{it.gsm || '-'} / {it.size || '-'}</td>
                    <td className="border border-slate-300 p-2 text-right font-mono">{it.quantity}</td>
                    <td className="border border-slate-300 p-2 text-right font-mono">{formatCurrency(it.rate)}</td>
                    <td className="border border-slate-300 p-2 text-right font-mono">{formatCurrency(it.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex justify-end">
              <div className="w-64 space-y-1">
                <div className="flex justify-between"><span>Subtotal</span><span className="font-mono">{formatCurrency(printQt.subtotal)}</span></div>
                <div className="flex justify-between"><span>Discount</span><span className="font-mono">-{formatCurrency(printQt.discount)}</span></div>
                <div className="flex justify-between"><span>GST ({printQt.gstRate || 0}%)</span><span className="font-mono">{formatCurrency(printQt.gstAmount)}</span></div>
                <div className="flex justify-between font-bold text-sm border-t border-slate-300 pt-1"><span>Grand Total</span><span className="font-mono">{formatCurrency(printQt.totalAmount)}</span></div>
              </div>
            </div>
            {printQt.terms && (
              <div className="pt-4 border-t border-slate-200">
                <p className="font-semibold">Terms & Conditions</p>
                <p className="text-slate-600 mt-1">{printQt.terms}</p>
              </div>
            )}
          </div>
        )}
      </PrintModal>
    </div>
  );
};
