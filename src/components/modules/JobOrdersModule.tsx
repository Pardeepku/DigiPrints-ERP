import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Search, Printer, Receipt, Trash2, Download } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { JobOrder, LineItem, OrderStatus } from '../../types/erp';
import {
  ORDER_STATUS_LIST,
  PRINTING_TYPES,
  formatCurrency,
  normalizeJobStatus,
  todayISO,
} from '../../lib/defaults';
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
  category: '',
  gsm: '',
  size: '',
  copies: 500,
  quantity: 500,
  rate: 0,
  amount: 0,
});

export const JobOrdersModule: React.FC = () => {
  const {
    jobOrders,
    customers,
    products,
    settings,
    perms,
    notify,
    setActiveModule,
    openJobId,
    clearOpenJob,
  } = useERP();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<JobOrder | null>(null);
  const [printOrder, setPrintOrder] = useState<JobOrder | null>(null);

  // Form state
  const [customerId, setCustomerId] = useState('');
  const [orderDate, setOrderDate] = useState(todayISO());
  const [deliveryDate, setDeliveryDate] = useState(todayISO());
  const [jobStatus, setJobStatus] = useState<OrderStatus>('New Job');
  const [printingType, setPrintingType] = useState(PRINTING_TYPES[0]);
  const [finishingOptions, setFinishingOptions] = useState<string[]>([]);
  const [items, setItems] = useState<LineItem[]>([emptyLine()]);
  const [designingCharges, setDesigningCharges] = useState(0);
  const [finishingCharges, setFinishingCharges] = useState(0);
  const [additionalCharges, setAdditionalCharges] = useState(0);
  const [discount, setDiscount] = useState(0);
  const [gstRate, setGstRate] = useState(settings.defaultGstRate || 18);
  const [advancePayment, setAdvancePayment] = useState(0);
  const [artworkName, setArtworkName] = useState('');
  const [artworkUrl, setArtworkUrl] = useState('');
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [saving, setSaving] = useState(false);

  const canEditJob = perms.canManageSales || perms.canManageProduction;

  const openEdit = (order: JobOrder) => {
    setEditingOrder(order);
    setCustomerId(order.customerId || '');
    setOrderDate(order.orderDate || todayISO());
    setDeliveryDate(order.deliveryDate || '');
    const normalized = normalizeJobStatus(order.status);
    setJobStatus(normalized === 'Cancelled' ? 'New Job' : (normalized as OrderStatus));
    setPrintingType(order.printingType || PRINTING_TYPES[0]);
    setFinishingOptions(order.finishingOptions ? [...order.finishingOptions] : []);
    setItems(
      order.items && order.items.length > 0
        ? order.items.map((it) => ({ ...it }))
        : [emptyLine()]
    );
    setDesigningCharges(Number(order.designingCharges || 0));
    setFinishingCharges(Number(order.finishingCharges || 0));
    setAdditionalCharges(Number(order.additionalCharges || 0));
    setDiscount(Number(order.discount || 0));
    setGstRate(Number(order.gstRate ?? settings.defaultGstRate ?? 18));
    setAdvancePayment(Number(order.advancePayment || 0));
    setArtworkName(order.artworkName || '');
    setArtworkUrl(order.artworkUrl || '');
    setSpecialInstructions(order.specialInstructions || '');
    setModalOpen(true);
  };

  useEffect(() => {
    if (!openJobId) return;
    const found = jobOrders.find((o) => o.id === openJobId);
    if (found) {
      openEdit(found);
      clearOpenJob();
    }
  }, [openJobId, jobOrders, clearOpenJob]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobOrders.filter((o) => {
      if (statusFilter !== 'All' && normalizeJobStatus(o.status) !== statusFilter) return false;
      if (!q) return true;
      return (
        o.jobNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        (o.items || []).some((it) => it.productName.toLowerCase().includes(q))
      );
    });
  }, [jobOrders, search, statusFilter]);

  const subtotal = items.reduce((s, it) => s + Number(it.amount || 0), 0);
  const preTax = Math.max(
    0,
    subtotal +
      Number(designingCharges || 0) +
      Number(finishingCharges || 0) +
      Number(additionalCharges || 0) -
      Number(discount || 0)
  );
  const gstAmount = (preTax * Number(gstRate || 0)) / 100;
  const totalAmount = preTax + gstAmount;
  const balanceAmount = Math.max(0, totalAmount - Number(advancePayment || 0));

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

  const toggleFinish = (fin: string) => {
    setFinishingOptions((prev) => (prev.includes(fin) ? prev.filter((x) => x !== fin) : [...prev, fin]));
  };

  const openNew = () => {
    setEditingOrder(null);
    setCustomerId(customers[0]?.id || '');
    setOrderDate(todayISO());
    setDeliveryDate(todayISO());
    setJobStatus('New Job');
    setPrintingType(PRINTING_TYPES[0]);
    setFinishingOptions([]);
    setItems([emptyLine()]);
    setDesigningCharges(0);
    setFinishingCharges(0);
    setAdditionalCharges(0);
    setDiscount(0);
    setGstRate(settings.defaultGstRate || 18);
    setAdvancePayment(0);
    setArtworkName('');
    setArtworkUrl('');
    setSpecialInstructions('');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditJob) {
      setModalOpen(false);
      return;
    }
    const cust = customers.find((c) => c.id === customerId);
    if (!cust) {
      notify('Please select a customer.', 'error');
      return;
    }
    const validItems = items.filter((it) => it.productName.trim() && it.quantity > 0);
    if (validItems.length === 0) {
      notify('Add at least one printing item/material.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        orderDate,
        deliveryDate,
        customerId: cust.id,
        customerName: cust.companyName ? `${cust.name} (${cust.companyName})` : cust.name,
        customerMobile: cust.whatsapp || cust.mobile,
        items: validItems,
        printingType,
        finishingOptions,
        artworkName: artworkName.trim(),
        artworkUrl: artworkUrl.trim(),
        subtotal,
        designingCharges: Number(designingCharges || 0),
        finishingCharges: Number(finishingCharges || 0),
        additionalCharges: Number(additionalCharges || 0),
        discount: Number(discount || 0),
        gstRate: Number(gstRate || 0),
        gstAmount,
        totalAmount,
        advancePayment: Number(advancePayment || 0),
        balanceAmount,
        status: jobStatus,
        specialInstructions: specialInstructions.trim(),
      };

      if (editingOrder) {
        await safeSaveDoc('job_orders', editingOrder.id, payload);
        await logAudit(
          'Update Job Order',
          'Job Orders',
          `${editingOrder.jobNumber} · ${cust.name} (${jobStatus})`,
          editingOrder.id
        );
        notify(`Job Order ${editingOrder.jobNumber} updated.`);
      } else {
        const jobNumber = await generateSequenceNumber('jobOrder', settings.jobOrderPrefix);
        const id = await safeSaveDoc('job_orders', null, {
          jobNumber,
          ...payload,
          stockDeducted: false,
        });
        await createNotification(
          'New Job Order',
          `${jobNumber} received from ${cust.name} (${formatCurrency(totalAmount)}).`,
          'order',
          'job_orders',
          id
        );
        await logAudit('Create Job Order', 'Job Orders', `${jobNumber} · ${cust.name} (${jobStatus})`, id);
        notify(`Job Order ${jobNumber} created.`);
      }
      setModalOpen(false);
      setEditingOrder(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save job order.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (order: JobOrder, status: OrderStatus) => {
    try {
      await safeSaveDoc('job_orders', order.id, { status });
      await logAudit('Order Status', 'Job Orders', `${order.jobNumber} -> ${status}`, order.id);
      notify(`${order.jobNumber} moved to ${status}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Status update failed.', 'error');
    }
  };

  const handleGenerateInvoice = async (order: JobOrder) => {
    if (order.invoiceId) {
      notify('Invoice already exists for this job order.', 'info');
      setActiveModule('invoices');
      return;
    }
    try {
      const cust = customers.find((c) => c.id === order.customerId);
      const invoiceNumber = await generateSequenceNumber('invoice', settings.invoicePrefix);
      const extraLines: LineItem[] = [...(order.items || [])];
      if ((order.designingCharges || 0) > 0) {
        extraLines.push({
          productName: 'Designing Charges',
          quantity: 1,
          rate: order.designingCharges || 0,
          amount: order.designingCharges || 0,
        });
      }
      if ((order.finishingCharges || 0) > 0) {
        extraLines.push({
          productName: `Finishing (${(order.finishingOptions || []).join(', ') || 'Standard'})`,
          quantity: 1,
          rate: order.finishingCharges || 0,
          amount: order.finishingCharges || 0,
        });
      }
      if ((order.additionalCharges || 0) > 0) {
        extraLines.push({
          productName: 'Additional Charges',
          quantity: 1,
          rate: order.additionalCharges || 0,
          amount: order.additionalCharges || 0,
        });
      }

      const rawSub = extraLines.reduce((s, l) => s + Number(l.amount || 0), 0);
      const taxable = Math.max(0, rawSub - Number(order.discount || 0));
      const gstAmt = (taxable * Number(order.gstRate || 0)) / 100;
      const grandTotal = taxable + gstAmt;
      const rec = Number(order.advancePayment || 0);
      const bal = Math.max(0, grandTotal - rec);

      const invId = await safeSaveDoc('invoices', null, {
        invoiceNumber,
        invoiceDate: todayISO(),
        invoiceType:
          (order.gstRate || 0) > 0
            ? cust?.customerType === 'Wholesale'
              ? 'GST Wholesale'
              : 'GST Retail'
            : 'Non-GST Retail',
        orderId: order.id,
        jobNumber: order.jobNumber,
        customerId: order.customerId,
        customerName: order.customerName,
        customerMobile: order.customerMobile || cust?.mobile || '',
        customerGst: cust?.gstNumber || '',
        customerAddress: cust?.billingAddress || '',
        items: extraLines,
        subtotal: rawSub,
        discount: order.discount || 0,
        taxableAmount: taxable,
        gstRate: order.gstRate || 0,
        isInterState: false,
        cgst: gstAmt / 2,
        sgst: gstAmt / 2,
        igst: 0,
        grandTotal,
        amountReceived: rec,
        balanceAmount: bal,
        creditNoteAmount: 0,
        paymentStatus: bal <= 0.01 ? 'Paid' : rec > 0 ? 'Partially Paid' : 'Unpaid',
        status: 'Active',
        notes: `Generated from Job Order ${order.jobNumber}`,
      });
      await safeSaveDoc('job_orders', order.id, { invoiceId: invId });
      await logAudit('Generate Invoice', 'Invoices', `${invoiceNumber} from ${order.jobNumber}`, invId);
      notify(`Invoice ${invoiceNumber} generated.`);
      setModalOpen(false);
      setActiveModule('invoices');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to generate invoice.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search job #, customer, paper..."
              className={`${inputCls} pl-8 w-64`}
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className={`${inputCls} w-44`}
          >
            <option value="All">All Statuses</option>
            {ORDER_STATUS_LIST.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() =>
              exportToExcel(
                filtered.map((o) => ({
                  JobNo: o.jobNumber,
                  OrderDate: o.orderDate,
                  DeliveryDate: o.deliveryDate || '',
                  Customer: o.customerName,
                  PrintingType: o.printingType || '',
                  Total: o.totalAmount,
                  Advance: o.advancePayment || 0,
                  Balance: o.balanceAmount || 0,
                  Status: normalizeJobStatus(o.status),
                  StockDeducted: o.stockDeducted ? 'Yes' : 'No',
                })),
                'job-orders-report',
                'JobOrders'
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
              New Job Order
            </button>
          )}
        </div>
      </div>

      <SectionCard>
        {filtered.length === 0 ? (
          <EmptyState
            title="No job orders found"
            description="Create printing job orders with paper GSM/size, printing side, finishing services, status, advance payment, and artwork instructions."
            action={
              perms.canManageSales &&
              customers.length > 0 && (
                <button onClick={openNew} className={btnPrimaryCls}>
                  <Plus className="w-3.5 h-3.5" />
                  Create First Job Order
                </button>
              )
            }
          />
        ) : (
          <div className="overflow-x-auto -mx-5 px-5">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500 text-left">
                  <th className="py-2.5 pr-4">Job #</th>
                  <th className="py-2.5 pr-4">Dates</th>
                  <th className="py-2.5 pr-4">Customer / Item</th>
                  <th className="py-2.5 pr-4 text-right">Total</th>
                  <th className="py-2.5 pr-4 text-right">Balance</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((o) => {
                  const displayStatus = normalizeJobStatus(o.status);
                  return (
                    <tr key={o.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-4">
                        <button
                          type="button"
                          onClick={() => openEdit(o)}
                          className="font-mono text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                        >
                          {o.jobNumber}
                        </button>
                        <p className="text-[11px] text-slate-400">
                          {o.stockDeducted ? 'Stock deducted' : 'Stock pending'}
                        </p>
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-xs text-slate-600">
                        <p>{o.orderDate}</p>
                        <p className="text-[11px] text-slate-400">Due: {o.deliveryDate || '-'}</p>
                      </td>
                      <td className="py-2.5 pr-4">
                        <p className="font-medium text-slate-900">{o.customerName}</p>
                        <p className="text-xs text-slate-500 truncate max-w-xs">
                          {o.items?.[0]?.productName || 'Custom Job'}
                          {(o.items?.length || 0) > 1 ? ` +${(o.items?.length || 0) - 1} more` : ''}
                        </p>
                      </td>
                      <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-xs font-medium">
                        {formatCurrency(o.totalAmount)}
                      </td>
                      <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-xs text-amber-700">
                        {formatCurrency(o.balanceAmount)}
                      </td>
                      <td className="py-2.5 pr-4">
                        {canEditJob ? (
                          <select
                            value={displayStatus === 'Cancelled' ? 'New Job' : displayStatus}
                            onChange={(e) => handleStatusChange(o, e.target.value as OrderStatus)}
                            className="text-xs border border-slate-200 rounded px-2 py-1 bg-white"
                          >
                            {ORDER_STATUS_LIST.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <StatusLabel status={displayStatus} />
                        )}
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => setPrintOrder(o)}
                            className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-md"
                            title="Print Job Slip"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          {(perms.canManageAccounts || perms.canManageSales) &&
                            !o.invoiceId &&
                            o.status !== 'Cancelled' && (
                              <button
                                onClick={() => handleGenerateInvoice(o)}
                                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline px-1"
                                title="Generate GST Invoice"
                              >
                                <Receipt className="w-3.5 h-3.5" />
                                Invoice
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingOrder(null);
        }}
        title={editingOrder ? `Job Order · ${editingOrder.jobNumber}` : 'Create New Job Order'}
        subtitle={
          editingOrder
            ? 'View or update job status, paper items, charges, artwork notes, and advance tracking.'
            : 'Multiple products, status, finishing services, artwork notes, and advance tracking.'
        }
        size="xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
            <Field label="Customer" required className="md:col-span-2">
              <select
                disabled={!canEditJob}
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className={inputCls}
                required
              >
                <option value="">Select customer...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.companyName ? ` · ${c.companyName}` : ''}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Order Date" required>
              <input
                disabled={!canEditJob}
                type="date"
                value={orderDate}
                onChange={(e) => setOrderDate(e.target.value)}
                className={inputCls}
                required
              />
            </Field>
            <Field label="Delivery Date">
              <input
                disabled={!canEditJob}
                type="date"
                value={deliveryDate}
                onChange={(e) => setDeliveryDate(e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="Job Status" required>
              <select
                disabled={!canEditJob}
                value={jobStatus}
                onChange={(e) => setJobStatus(e.target.value as OrderStatus)}
                className={inputCls}
                required
              >
                {ORDER_STATUS_LIST.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="Printing Type">
              <select
                disabled={!canEditJob}
                value={printingType}
                onChange={(e) => setPrintingType(e.target.value)}
                className={inputCls}
              >
                {PRINTING_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Artwork File Name / Reference Link">
              <div className="grid grid-cols-2 gap-2">
                <input
                  disabled={!canEditJob}
                  value={artworkName}
                  onChange={(e) => setArtworkName(e.target.value)}
                  placeholder="brochure_v2.pdf"
                  className={inputCls}
                />
                <input
                  disabled={!canEditJob}
                  value={artworkUrl}
                  onChange={(e) => setArtworkUrl(e.target.value)}
                  placeholder="https://drive.google.com/..."
                  className={inputCls}
                />
              </div>
            </Field>
          </div>

          <Field label="Finishing Options">
            <div className="flex flex-wrap gap-2">
              {settings.finishingServices.map((fin) => {
                const active = finishingOptions.includes(fin);
                return (
                  <button
                    key={fin}
                    type="button"
                    disabled={!canEditJob}
                    onClick={() => toggleFinish(fin)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                      active
                        ? 'bg-blue-50 border-blue-600 text-blue-800'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    {fin}
                  </button>
                );
              })}
            </div>
          </Field>

          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="bg-slate-50 px-3 py-2 flex justify-between items-center border-b border-slate-200">
              <span className="text-xs font-semibold text-slate-700">Paper & Job Items</span>
              {canEditJob && (
                <button
                  type="button"
                  onClick={() => setItems([...items, emptyLine()])}
                  className="text-xs font-medium text-blue-700 hover:underline"
                >
                  + Add Material
                </button>
              )}
            </div>
            <div className="divide-y divide-slate-100">
              {items.map((it, idx) => (
                <div key={idx} className="p-3 grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                  <div className="md:col-span-4">
                    <select
                      disabled={!canEditJob}
                      value={it.productId || ''}
                      onChange={(e) => handleSelectProduct(idx, e.target.value)}
                      className={`${inputCls} text-xs`}
                    >
                      <option value="">Link inventory paper...</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} (Stock: {p.currentStock})
                        </option>
                      ))}
                    </select>
                    <input
                      disabled={!canEditJob}
                      value={it.productName}
                      onChange={(e) => updateItem(idx, { productName: e.target.value })}
                      placeholder="Item description"
                      className={`${inputCls} text-xs mt-1`}
                    />
                  </div>
                  <div className="md:col-span-2">
                    <input
                      disabled={!canEditJob}
                      value={it.gsm || ''}
                      onChange={(e) => updateItem(idx, { gsm: e.target.value })}
                      placeholder="GSM"
                      className={`${inputCls} text-xs`}
                    />
                    <input
                      disabled={!canEditJob}
                      value={it.size || ''}
                      onChange={(e) => updateItem(idx, { size: e.target.value })}
                      placeholder="Size"
                      className={`${inputCls} text-xs mt-1`}
                    />
                  </div>
                  <div className="md:col-span-2">
                    <input
                      disabled={!canEditJob}
                      type="number"
                      min="1"
                      value={it.quantity}
                      onChange={(e) =>
                        updateItem(idx, {
                          quantity: Number(e.target.value),
                          copies: Number(e.target.value),
                        })
                      }
                      placeholder="Sheets"
                      className={`${inputCls} text-xs font-mono`}
                    />
                    <span className="text-[10px] text-slate-400">Sheets / Qty</span>
                  </div>
                  <div className="md:col-span-2">
                    <input
                      disabled={!canEditJob}
                      type="number"
                      step="0.01"
                      min="0"
                      value={it.rate}
                      onChange={(e) => updateItem(idx, { rate: Number(e.target.value) })}
                      placeholder="Rate"
                      className={`${inputCls} text-xs font-mono`}
                    />
                    <span className="text-[10px] text-slate-400">Rate / Unit</span>
                  </div>
                  <div className="md:col-span-1 text-right font-mono text-xs font-semibold">
                    {formatCurrency(it.amount)}
                  </div>
                  <div className="md:col-span-1 text-right">
                    {canEditJob && items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setItems(items.filter((_, i) => i !== idx))}
                        className="text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="Special Instructions">
              <textarea
                disabled={!canEditJob}
                rows={4}
                value={specialInstructions}
                onChange={(e) => setSpecialInstructions(e.target.value)}
                className={inputCls}
                placeholder="Colour matching notes, lamination side, packaging instructions..."
              />
            </Field>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span>Items Subtotal</span>
                <span className="font-mono">{formatCurrency(subtotal)}</span>
              </div>
              <div className="flex justify-between items-center">
                <span>Designing Charges (₹)</span>
                <input
                  disabled={!canEditJob}
                  type="number"
                  min="0"
                  value={designingCharges}
                  onChange={(e) => setDesigningCharges(Number(e.target.value))}
                  className="w-24 px-2 py-1 border border-slate-300 rounded font-mono text-right bg-white"
                />
              </div>
              <div className="flex justify-between items-center">
                <span>Finishing Charges (₹)</span>
                <input
                  disabled={!canEditJob}
                  type="number"
                  min="0"
                  value={finishingCharges}
                  onChange={(e) => setFinishingCharges(Number(e.target.value))}
                  className="w-24 px-2 py-1 border border-slate-300 rounded font-mono text-right bg-white"
                />
              </div>
              <div className="flex justify-between items-center">
                <span>Additional Charges (₹)</span>
                <input
                  disabled={!canEditJob}
                  type="number"
                  min="0"
                  value={additionalCharges}
                  onChange={(e) => setAdditionalCharges(Number(e.target.value))}
                  className="w-24 px-2 py-1 border border-slate-300 rounded font-mono text-right bg-white"
                />
              </div>
              <div className="flex justify-between items-center">
                <span>Discount (₹)</span>
                <input
                  disabled={!canEditJob}
                  type="number"
                  min="0"
                  value={discount}
                  onChange={(e) => setDiscount(Number(e.target.value))}
                  className="w-24 px-2 py-1 border border-slate-300 rounded font-mono text-right bg-white"
                />
              </div>
              <div className="flex justify-between items-center">
                <span>GST (%)</span>
                <input
                  disabled={!canEditJob}
                  type="number"
                  min="0"
                  max="28"
                  value={gstRate}
                  onChange={(e) => setGstRate(Number(e.target.value))}
                  className="w-24 px-2 py-1 border border-slate-300 rounded font-mono text-right bg-white"
                />
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-bold text-slate-900">
                <span>Total Amount</span>
                <span className="font-mono">{formatCurrency(totalAmount)}</span>
              </div>
              <div className="flex justify-between items-center pt-1">
                <span>Advance Paid (₹)</span>
                <input
                  disabled={!canEditJob}
                  type="number"
                  min="0"
                  value={advancePayment}
                  onChange={(e) => setAdvancePayment(Number(e.target.value))}
                  className="w-24 px-2 py-1 border border-slate-300 rounded font-mono text-right bg-white"
                />
              </div>
              <div className="flex justify-between font-semibold text-amber-700">
                <span>Balance Due</span>
                <span className="font-mono">{formatCurrency(balanceAmount)}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <div className="flex items-center gap-2">
              {editingOrder && (
                <button
                  type="button"
                  onClick={() => setPrintOrder(editingOrder)}
                  className={btnSecondaryCls}
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Slip
                </button>
              )}
              {editingOrder &&
                (perms.canManageAccounts || perms.canManageSales) &&
                !editingOrder.invoiceId &&
                editingOrder.status !== 'Cancelled' && (
                  <button
                    type="button"
                    onClick={() => handleGenerateInvoice(editingOrder)}
                    className={btnSecondaryCls}
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    Generate Invoice
                  </button>
                )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setModalOpen(false);
                  setEditingOrder(null);
                }}
                className={btnSecondaryCls}
              >
                {canEditJob ? 'Cancel' : 'Close'}
              </button>
              {canEditJob && (
                <button type="submit" disabled={saving} className={btnPrimaryCls}>
                  {saving
                    ? 'Saving...'
                    : editingOrder
                    ? 'Save Changes'
                    : 'Create Job Order'}
                </button>
              )}
            </div>
          </div>
        </form>
      </Modal>

      <PrintModal
        open={!!printOrder}
        onClose={() => setPrintOrder(null)}
        title={printOrder ? `JOB ORDER SLIP · ${printOrder.jobNumber}` : 'Job Order'}
        settings={settings}
        whatsappPhone={printOrder?.customerMobile}
        whatsappMessage={
          printOrder
            ? `Order Confirmed! Job ${printOrder.jobNumber} (${normalizeJobStatus(printOrder.status)}) · Total: ${formatCurrency(printOrder.totalAmount)} · Balance: ${formatCurrency(printOrder.balanceAmount)} · Delivery: ${printOrder.deliveryDate || '-'}.`
            : ''
        }
      >
        {printOrder && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-slate-500">Customer</p>
                <p className="text-sm font-semibold">{printOrder.customerName}</p>
                <p>{printOrder.customerMobile}</p>
              </div>
              <div className="text-right font-mono">
                <p>Order Date: {printOrder.orderDate}</p>
                <p>Delivery Date: {printOrder.deliveryDate || '-'}</p>
                <p>Status: {normalizeJobStatus(printOrder.status)}</p>
              </div>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded">
              <p>
                <strong>Printing Type:</strong> {printOrder.printingType || '-'}
              </p>
              <p className="mt-1">
                <strong>Finishing:</strong>{' '}
                {(printOrder.finishingOptions || []).join(', ') || 'None'}
              </p>
              {printOrder.artworkName && (
                <p className="mt-1">
                  <strong>Artwork:</strong> {printOrder.artworkName}
                </p>
              )}
            </div>
            <table className="w-full border border-slate-300 border-collapse">
              <thead className="bg-slate-100">
                <tr>
                  <th className="border border-slate-300 p-2 text-left">Material / Description</th>
                  <th className="border border-slate-300 p-2 text-left">GSM / Size</th>
                  <th className="border border-slate-300 p-2 text-right">Sheets</th>
                  <th className="border border-slate-300 p-2 text-right">Rate</th>
                  <th className="border border-slate-300 p-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {(printOrder.items || []).map((it, i) => (
                  <tr key={i}>
                    <td className="border border-slate-300 p-2">{it.productName}</td>
                    <td className="border border-slate-300 p-2">
                      {it.gsm || '-'} / {it.size || '-'}
                    </td>
                    <td className="border border-slate-300 p-2 text-right font-mono">
                      {it.quantity}
                    </td>
                    <td className="border border-slate-300 p-2 text-right font-mono">
                      {formatCurrency(it.rate)}
                    </td>
                    <td className="border border-slate-300 p-2 text-right font-mono">
                      {formatCurrency(it.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex justify-between items-start gap-4">
              <div className="max-w-sm">
                <p className="font-semibold">Special Instructions</p>
                <p className="text-slate-600 mt-1">{printOrder.specialInstructions || 'None'}</p>
              </div>
              <div className="w-60 space-y-1">
                <div className="flex justify-between">
                  <span>Total Amount</span>
                  <span className="font-mono font-bold">
                    {formatCurrency(printOrder.totalAmount)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Advance Paid</span>
                  <span className="font-mono">{formatCurrency(printOrder.advancePayment)}</span>
                </div>
                <div className="flex justify-between font-bold border-t border-slate-300 pt-1">
                  <span>Balance Due</span>
                  <span className="font-mono">{formatCurrency(printOrder.balanceAmount)}</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </PrintModal>
    </div>
  );
};
