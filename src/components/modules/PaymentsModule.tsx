import React, { useMemo, useState } from 'react';
import { Plus, Printer, Download } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { Payment } from '../../types/erp';
import { formatCurrency, todayISO } from '../../lib/defaults';
import { recordPaymentAtomic } from '../../lib/erpService';
import { exportToExcel } from '../../lib/export';
import {
  MetricTile,
  SectionCard,
  Modal,
  Field,
  inputCls,
  btnPrimaryCls,
  btnSecondaryCls,
  EmptyState,
} from '../ui';
import { PrintModal } from '../PrintModal';

export const PaymentsModule: React.FC = () => {
  const { payments, customers, vendors, invoices, purchases, jobOrders, settings, perms, notify } = useERP();
  const [tab, setTab] = useState<'all' | 'in' | 'out' | 'outstanding'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [printPay, setPrintPay] = useState<Payment | null>(null);

  const [direction, setDirection] = useState<'in' | 'out'>('in');
  const [partyId, setPartyId] = useState('');
  const [refType, setRefType] = useState<Payment['refType']>('invoice');
  const [refId, setRefId] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayISO());
  const [amount, setAmount] = useState(0);
  const [mode, setMode] = useState(settings.paymentModes[0] || 'UPI');
  const [txReference, setTxReference] = useState('');
  const [remarks, setRemarks] = useState('');
  const [saving, setSaving] = useState(false);

  const totals = useMemo(() => {
    const received = payments.filter((p) => p.direction === 'in').reduce((s, p) => s + Number(p.amount || 0), 0);
    const paid = payments.filter((p) => p.direction === 'out').reduce((s, p) => s + Number(p.amount || 0), 0);
    const custOut =
      customers.reduce((s, c) => s + Number(c.openingBalance || 0), 0) +
      invoices.filter((i) => i.status === 'Active').reduce((s, i) => s + Number(i.balanceAmount || 0), 0);
    const vendOut =
      vendors.reduce((s, v) => s + Number(v.openingBalance || 0), 0) +
      purchases.filter((p) => p.status !== 'Cancelled' && p.status !== 'Returned').reduce((s, p) => s + Number(p.balanceAmount || 0), 0);
    return { received, paid, custOut, vendOut };
  }, [payments, customers, vendors, invoices, purchases]);

  const filtered = useMemo(() => {
    if (tab === 'in') return payments.filter((p) => p.direction === 'in');
    if (tab === 'out') return payments.filter((p) => p.direction === 'out');
    return payments;
  }, [payments, tab]);

  const customerPendingInvoices = useMemo(
    () => invoices.filter((i) => i.status === 'Active' && i.customerId === partyId && Number(i.balanceAmount || 0) > 0),
    [invoices, partyId]
  );

  const customerPendingOrders = useMemo(
    () => jobOrders.filter((o) => o.status !== 'Cancelled' && o.customerId === partyId && Number(o.balanceAmount || 0) > 0),
    [jobOrders, partyId]
  );

  const vendorPendingPurchases = useMemo(
    () => purchases.filter((p) => p.status !== 'Cancelled' && p.vendorId === partyId && Number(p.balanceAmount || 0) > 0),
    [purchases, partyId]
  );

  const openModal = (dir: 'in' | 'out') => {
    setDirection(dir);
    setPartyId(dir === 'in' ? customers[0]?.id || '' : vendors[0]?.id || '');
    setRefType(dir === 'in' ? 'invoice' : 'purchase');
    setRefId('');
    setPaymentDate(todayISO());
    setAmount(0);
    setMode(settings.paymentModes[0] || 'UPI');
    setTxReference('');
    setRemarks('');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partyId || amount <= 0) {
      notify('Select a party and enter a valid amount.', 'error');
      return;
    }
    const partyName =
      direction === 'in'
        ? customers.find((c) => c.id === partyId)?.name || 'Customer'
        : vendors.find((v) => v.id === partyId)?.name || 'Vendor';

    let refNumber = '';
    if (refType === 'invoice') refNumber = invoices.find((i) => i.id === refId)?.invoiceNumber || '';
    if (refType === 'order') refNumber = jobOrders.find((o) => o.id === refId)?.jobNumber || '';
    if (refType === 'purchase') refNumber = purchases.find((p) => p.id === refId)?.purchaseNumber || '';

    setSaving(true);
    try {
      const receipt = await recordPaymentAtomic({
        prefix: settings.paymentPrefix,
        direction,
        paymentDate,
        partyType: direction === 'in' ? 'customer' : 'vendor',
        partyId,
        partyName,
        refType,
        refId: refId || '',
        refNumber,
        amount: Number(amount),
        mode,
        txReference: txReference.trim(),
        remarks: remarks.trim(),
      });
      notify(`Payment ${receipt} recorded and balances updated.`);
      setModalOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to record payment.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <MetricTile label="Customer Receipts" value={formatCurrency(totals.received)} tone="positive" />
        <MetricTile label="Vendor Payouts" value={formatCurrency(totals.paid)} />
        <MetricTile label="Customer Outstanding" value={formatCurrency(totals.custOut)} tone={totals.custOut > 0 ? 'warning' : 'default'} onClick={() => setTab('outstanding')} />
        <MetricTile label="Vendor Outstanding" value={formatCurrency(totals.vendOut)} tone={totals.vendOut > 0 ? 'warning' : 'default'} onClick={() => setTab('outstanding')} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {[
            { id: 'all', label: 'All Transactions' },
            { id: 'in', label: 'Customer Receipts' },
            { id: 'out', label: 'Vendor Payments' },
            { id: 'outstanding', label: 'Outstanding Balances' },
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

        <div className="flex items-center gap-2">
          <button
            onClick={() =>
              exportToExcel(
                filtered.map((p) => ({
                  ReceiptNo: p.receiptNumber,
                  Date: p.paymentDate,
                  Direction: p.direction === 'in' ? 'Received' : 'Paid',
                  Party: p.partyName,
                  Ref: p.refNumber || '',
                  Amount: p.amount,
                  Mode: p.mode,
                  TxRef: p.txReference || '',
                })),
                'payments-ledger',
                'Payments'
              )
            }
            className={btnSecondaryCls}
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
          {perms.canManageAccounts && (
            <>
              <button onClick={() => openModal('out')} className={btnSecondaryCls} disabled={vendors.length === 0}>
                Pay Vendor
              </button>
              <button onClick={() => openModal('in')} className={btnPrimaryCls} disabled={customers.length === 0}>
                <Plus className="w-3.5 h-3.5" />
                Receive Payment
              </button>
            </>
          )}
        </div>
      </div>

      {tab === 'outstanding' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <SectionCard title="Customer Outstanding">
            <div className="divide-y divide-slate-100 text-xs">
              {customers
                .map((c) => ({
                  c,
                  bal:
                    Number(c.openingBalance || 0) +
                    invoices.filter((i) => i.status === 'Active' && i.customerId === c.id).reduce((s, i) => s + Number(i.balanceAmount || 0), 0),
                }))
                .filter((x) => x.bal > 0)
                .map(({ c, bal }) => (
                  <div key={c.id} className="py-2.5 flex justify-between items-center">
                    <div>
                      <p className="font-medium text-slate-900">{c.name}</p>
                      <p className="font-mono text-slate-400">{c.mobile}</p>
                    </div>
                    <span className="font-mono tabular-nums font-semibold text-amber-700">{formatCurrency(bal)}</span>
                  </div>
                ))}
              {totals.custOut <= 0 && <p className="py-6 text-center text-slate-400">No pending customer receivables.</p>}
            </div>
          </SectionCard>
          <SectionCard title="Vendor Outstanding">
            <div className="divide-y divide-slate-100 text-xs">
              {vendors
                .map((v) => ({
                  v,
                  bal:
                    Number(v.openingBalance || 0) +
                    purchases.filter((p) => p.status !== 'Cancelled' && p.vendorId === v.id).reduce((s, p) => s + Number(p.balanceAmount || 0), 0),
                }))
                .filter((x) => x.bal > 0)
                .map(({ v, bal }) => (
                  <div key={v.id} className="py-2.5 flex justify-between items-center">
                    <div>
                      <p className="font-medium text-slate-900">{v.name}</p>
                      <p className="font-mono text-slate-400">{v.mobile}</p>
                    </div>
                    <span className="font-mono tabular-nums font-semibold text-red-700">{formatCurrency(bal)}</span>
                  </div>
                ))}
              {totals.vendOut <= 0 && <p className="py-6 text-center text-slate-400">No pending vendor payables.</p>}
            </div>
          </SectionCard>
        </div>
      ) : (
        <SectionCard>
          {filtered.length === 0 ? (
            <EmptyState title="No payments recorded yet" description="Record advance, partial, or full payments from customers or payouts to vendors to keep balances synced." />
          ) : (
            <div className="overflow-x-auto -mx-5 px-5">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500 text-left">
                    <th className="py-2.5 pr-4">Receipt #</th>
                    <th className="py-2.5 pr-4">Date</th>
                    <th className="py-2.5 pr-4">Party</th>
                    <th className="py-2.5 pr-4">Ref / Mode</th>
                    <th className="py-2.5 pr-4 text-right">Amount</th>
                    <th className="py-2.5 text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-4 font-mono text-xs font-semibold text-blue-700">{p.receiptNumber}</td>
                      <td className="py-2.5 pr-4 font-mono text-xs text-slate-600">{p.paymentDate}</td>
                      <td className="py-2.5 pr-4">
                        <p className="text-xs font-medium text-slate-900">{p.partyName}</p>
                        <p className="text-[11px] text-slate-400">{p.direction === 'in' ? 'Customer Receipt' : 'Vendor Payment'}</p>
                      </td>
                      <td className="py-2.5 pr-4 text-xs text-slate-600">
                        {p.mode} {p.refNumber ? `· ${p.refNumber}` : ''} {p.txReference ? `· ${p.txReference}` : ''}
                      </td>
                      <td className={`py-2.5 pr-4 text-right font-mono tabular-nums text-xs font-semibold ${p.direction === 'in' ? 'text-emerald-700' : 'text-red-700'}`}>
                        {p.direction === 'in' ? '+' : '-'}{formatCurrency(p.amount)}
                      </td>
                      <td className="py-2.5 text-right">
                        <button onClick={() => setPrintPay(p)} className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-md" title="Print Payment Receipt">
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={direction === 'in' ? 'Receive Customer Payment' : 'Record Vendor Payment'} subtitle="Automatically updates linked invoice, order, or purchase balances." size="md">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label={direction === 'in' ? 'Customer' : 'Vendor'} required>
              <select value={partyId} onChange={(e) => { setPartyId(e.target.value); setRefId(''); }} className={inputCls} required>
                {(direction === 'in' ? customers : vendors).map((x) => (
                  <option key={x.id} value={x.id}>{x.name}{x.companyName ? ` · ${x.companyName}` : ''}</option>
                ))}
              </select>
            </Field>
            <Field label="Payment Date" required>
              <input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} className={inputCls} required />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Payment Against">
              <select value={refType} onChange={(e) => { setRefType(e.target.value as Payment['refType']); setRefId(''); }} className={inputCls}>
                {direction === 'in' ? (
                  <>
                    <option value="invoice">Invoice</option>
                    <option value="order">Job Order Advance</option>
                    <option value="advance">On Account / Advance</option>
                  </>
                ) : (
                  <>
                    <option value="purchase">Purchase Bill</option>
                    <option value="advance">On Account / Advance</option>
                  </>
                )}
              </select>
            </Field>
            {refType === 'invoice' && (
              <Field label="Select Invoice">
                <select
                  value={refId}
                  onChange={(e) => {
                    setRefId(e.target.value);
                    const found = customerPendingInvoices.find((i) => i.id === e.target.value);
                    if (found) setAmount(Number(found.balanceAmount || 0));
                  }}
                  className={inputCls}
                >
                  <option value="">None / General</option>
                  {customerPendingInvoices.map((i) => (
                    <option key={i.id} value={i.id}>{i.invoiceNumber} (Due: {formatCurrency(i.balanceAmount)})</option>
                  ))}
                </select>
              </Field>
            )}
            {refType === 'order' && (
              <Field label="Select Job Order">
                <select
                  value={refId}
                  onChange={(e) => {
                    setRefId(e.target.value);
                    const found = customerPendingOrders.find((o) => o.id === e.target.value);
                    if (found) setAmount(Number(found.balanceAmount || 0));
                  }}
                  className={inputCls}
                >
                  <option value="">None</option>
                  {customerPendingOrders.map((o) => (
                    <option key={o.id} value={o.id}>{o.jobNumber} (Due: {formatCurrency(o.balanceAmount)})</option>
                  ))}
                </select>
              </Field>
            )}
            {refType === 'purchase' && (
              <Field label="Select Purchase Bill">
                <select
                  value={refId}
                  onChange={(e) => {
                    setRefId(e.target.value);
                    const found = vendorPendingPurchases.find((p) => p.id === e.target.value);
                    if (found) setAmount(Number(found.balanceAmount || 0));
                  }}
                  className={inputCls}
                >
                  <option value="">None</option>
                  {vendorPendingPurchases.map((p) => (
                    <option key={p.id} value={p.id}>{p.purchaseNumber} (Due: {formatCurrency(p.balanceAmount)})</option>
                  ))}
                </select>
              </Field>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Amount (₹)" required>
              <input type="number" step="0.01" min="1" value={amount} onChange={(e) => setAmount(Number(e.target.value))} className={`${inputCls} font-mono`} required />
            </Field>
            <Field label="Payment Mode" required>
              <select value={mode} onChange={(e) => setMode(e.target.value)} className={inputCls}>
                {settings.paymentModes.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Transaction Reference (UTR / Cheque #)">
            <input value={txReference} onChange={(e) => setTxReference(e.target.value)} className={`${inputCls} font-mono`} />
          </Field>
          <Field label="Remarks">
            <textarea rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} className={inputCls} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>{saving ? 'Recording...' : 'Save Payment'}</button>
          </div>
        </form>
      </Modal>

      <PrintModal
        open={!!printPay}
        onClose={() => setPrintPay(null)}
        title={printPay ? `PAYMENT RECEIPT · ${printPay.receiptNumber}` : 'Receipt'}
        settings={settings}
        whatsappMessage={
          printPay
            ? `Payment Receipt ${printPay.receiptNumber}: ${formatCurrency(printPay.amount)} ${printPay.direction === 'in' ? 'received from' : 'paid to'} ${printPay.partyName} via ${printPay.mode} on ${printPay.paymentDate}.`
            : ''
        }
      >
        {printPay && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-4 bg-slate-50 border border-slate-200 p-4 rounded">
              <div>
                <p className="text-xs text-slate-500">{printPay.direction === 'in' ? 'Received From' : 'Paid To'}</p>
                <p className="font-semibold text-slate-900 mt-0.5">{printPay.partyName}</p>
              </div>
              <div className="text-right font-mono text-xs">
                <p>Date: {printPay.paymentDate}</p>
                <p>Mode: {printPay.mode}</p>
                {printPay.refNumber && <p>Ref: {printPay.refNumber}</p>}
              </div>
            </div>
            <div className="flex justify-between items-center py-4 border-y border-slate-300">
              <span className="font-medium">Amount {printPay.direction === 'in' ? 'Received' : 'Paid'}</span>
              <span className="text-2xl font-bold font-mono">{formatCurrency(printPay.amount)}</span>
            </div>
            {printPay.txReference && <p className="text-xs font-mono text-slate-600">Transaction Ref: {printPay.txReference}</p>}
            {printPay.remarks && <p className="text-xs text-slate-600">Remarks: {printPay.remarks}</p>}
          </div>
        )}
      </PrintModal>
    </div>
  );
};
