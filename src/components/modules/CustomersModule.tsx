import React, { useMemo, useState } from 'react';
import { Plus, Search, Download, Eye, Edit2, Trash2, MessageSquare } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { Customer } from '../../types/erp';
import { formatCurrency, safePhoneForWhatsApp } from '../../lib/defaults';
import { safeSaveDoc, safeDeleteDoc, logAudit } from '../../lib/erpService';
import { exportToExcel } from '../../lib/export';
import {
  SectionCard,
  Modal,
  ConfirmDialog,
  Field,
  inputCls,
  btnPrimaryCls,
  btnSecondaryCls,
  EmptyState,
  StatusLabel,
} from '../ui';

const emptyForm = (): Partial<Customer> => ({
  name: '',
  companyName: '',
  mobile: '',
  whatsapp: '',
  email: '',
  gstNumber: '',
  billingAddress: '',
  shippingAddress: '',
  customerType: 'Retail',
  openingBalance: 0,
  creditLimit: 0,
  notes: '',
});

export const CustomersModule: React.FC = () => {
  const { customers, invoices, payments, jobOrders, perms, notify, openJobOrder } = useERP();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'All' | 'Retail' | 'Wholesale'>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [ledgerCustomer, setLedgerCustomer] = useState<Customer | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);
  const [form, setForm] = useState<Partial<Customer>>(emptyForm());
  const [saving, setSaving] = useState(false);

  const enriched = useMemo(() => {
    return customers.map((c) => {
      const cInvoices = invoices.filter((i) => i.customerId === c.id && i.status === 'Active');
      const cPayments = payments.filter((p) => p.partyType === 'customer' && p.partyId === c.id && p.direction === 'in');
      const totalSales = cInvoices.reduce((s, i) => s + Number(i.grandTotal || 0), 0);
      const totalPaid = cPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
      const pending =
        Number(c.openingBalance || 0) +
        cInvoices.reduce((s, i) => s + Number(i.balanceAmount || 0), 0);
      const ordersCount = jobOrders.filter((o) => o.customerId === c.id).length;
      return { customer: c, totalSales, totalPaid, pending, ordersCount };
    });
  }, [customers, invoices, payments, jobOrders]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched.filter(({ customer: c }) => {
      if (typeFilter !== 'All' && c.customerType !== typeFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.companyName || '').toLowerCase().includes(q) ||
        c.mobile.toLowerCase().includes(q) ||
        (c.gstNumber || '').toLowerCase().includes(q)
      );
    });
  }, [enriched, search, typeFilter]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm());
    setModalOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setForm({ ...c });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name?.trim() || !form.mobile?.trim()) {
      notify('Customer name and mobile number are required.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        companyName: form.companyName?.trim() || '',
        mobile: form.mobile.trim(),
        whatsapp: form.whatsapp?.trim() || form.mobile.trim(),
        email: form.email?.trim() || '',
        gstNumber: form.gstNumber?.trim().toUpperCase() || '',
        billingAddress: form.billingAddress?.trim() || '',
        shippingAddress: form.shippingAddress?.trim() || '',
        customerType: form.customerType || 'Retail',
        openingBalance: Number(form.openingBalance || 0),
        creditLimit: Number(form.creditLimit || 0),
        notes: form.notes?.trim() || '',
      };
      const id = await safeSaveDoc('customers', editing?.id || null, payload);
      await logAudit(editing ? 'Update Customer' : 'Add Customer', 'Customers', `${payload.name} (${payload.customerType})`, id);
      notify(editing ? 'Customer updated.' : 'Customer added.');
      setModalOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save customer.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExport = () => {
    exportToExcel(
      filtered.map(({ customer: c, totalSales, totalPaid, pending, ordersCount }) => ({
        Name: c.name,
        Company: c.companyName || '',
        Type: c.customerType,
        Mobile: c.mobile,
        Email: c.email || '',
        GST: c.gstNumber || '',
        Orders: ordersCount,
        TotalSales: totalSales,
        TotalPaid: totalPaid,
        Outstanding: pending,
      })),
      'customers-report',
      'Customers'
    );
  };

  const ledgerData = useMemo(() => {
    if (!ledgerCustomer) return [];
    const rows: { date: string; ref: string; particulars: string; debit: number; credit: number }[] = [];
    if (Number(ledgerCustomer.openingBalance || 0) !== 0) {
      rows.push({
        date: ledgerCustomer.createdAt.split('T')[0],
        ref: 'OPEN',
        particulars: 'Opening Balance',
        debit: Number(ledgerCustomer.openingBalance || 0),
        credit: 0,
      });
    }
    invoices
      .filter((i) => i.customerId === ledgerCustomer.id && i.status === 'Active')
      .forEach((i) => {
        rows.push({
          date: i.invoiceDate,
          ref: i.invoiceNumber,
          particulars: `Sales Invoice (${i.paymentStatus})`,
          debit: Number(i.grandTotal || 0),
          credit: 0,
        });
      });
    payments
      .filter((p) => p.partyType === 'customer' && p.partyId === ledgerCustomer.id && p.direction === 'in')
      .forEach((p) => {
        rows.push({
          date: p.paymentDate,
          ref: p.receiptNumber,
          particulars: `Payment Received (${p.mode})`,
          debit: 0,
          credit: Number(p.amount || 0),
        });
      });
    rows.sort((a, b) => a.date.localeCompare(b.date));
    return rows;
  }, [ledgerCustomer, invoices, payments]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, company, mobile, GST..."
              className={`${inputCls} pl-8 w-64`}
            />
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['All', 'Retail', 'Wholesale'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTypeFilter(t)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                  typeFilter === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button onClick={handleExport} className={btnSecondaryCls}>
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
          {(perms.canManageSales || perms.canManageAccounts) && (
            <button onClick={openCreate} className={btnPrimaryCls}>
              <Plus className="w-3.5 h-3.5" />
              Add Customer
            </button>
          )}
        </div>
      </div>

      <SectionCard>
        {filtered.length === 0 ? (
          <EmptyState
            title="No customers found"
            description="Add retail or wholesale customers to track job orders, invoices, and outstanding balances."
            action={
              (perms.canManageSales || perms.canManageAccounts) && (
                <button onClick={openCreate} className={btnPrimaryCls}>
                  <Plus className="w-3.5 h-3.5" />
                  Add First Customer
                </button>
              )
            }
          />
        ) : (
          <div className="overflow-x-auto -mx-5 px-5">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500 font-medium text-left">
                  <th className="py-2.5 pr-4">Customer / Company</th>
                  <th className="py-2.5 pr-4">Type</th>
                  <th className="py-2.5 pr-4">Mobile / GST</th>
                  <th className="py-2.5 pr-4 text-right">Orders</th>
                  <th className="py-2.5 pr-4 text-right">Total Sales</th>
                  <th className="py-2.5 pr-4 text-right">Outstanding</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map(({ customer: c, totalSales, pending, ordersCount }) => (
                  <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-2.5 pr-4">
                      <p className="font-medium text-slate-900">{c.name}</p>
                      {c.companyName && <p className="text-xs text-slate-500">{c.companyName}</p>}
                    </td>
                    <td className="py-2.5 pr-4 text-xs text-slate-600">{c.customerType}</td>
                    <td className="py-2.5 pr-4">
                      <p className="font-mono text-xs text-slate-800">{c.mobile}</p>
                      {c.gstNumber && <p className="font-mono text-[11px] text-slate-400">{c.gstNumber}</p>}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-xs text-slate-700">
                      {ordersCount}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-xs text-slate-900">
                      {formatCurrency(totalSales)}
                    </td>
                    <td className={`py-2.5 pr-4 text-right font-mono tabular-nums text-xs font-medium ${pending > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                      {formatCurrency(pending)}
                    </td>
                    <td className="py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => setLedgerCustomer(c)}
                          className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-md"
                          title="View Customer Ledger"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <a
                          href={`https://wa.me/${safePhoneForWhatsApp(c.whatsapp || c.mobile)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-md"
                          title="Open WhatsApp"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </a>
                        {(perms.canManageSales || perms.canManageAccounts) && (
                          <button
                            onClick={() => openEdit(c)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                            title="Edit Customer"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {perms.canDelete && (
                          <button
                            onClick={() => setDeleteTarget(c)}
                            className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md"
                            title="Delete Customer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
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

      {/* Add / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Customer' : 'Add Customer'}
        subtitle="Maintain retail or wholesale customer details and credit terms."
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="Customer Name" required>
              <input value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} required />
            </Field>
            <Field label="Company Name">
              <input value={form.companyName || ''} onChange={(e) => setForm({ ...form, companyName: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Mobile Number" required>
              <input value={form.mobile || ''} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className={inputCls} required />
            </Field>
            <Field label="WhatsApp Number">
              <input value={form.whatsapp || ''} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} className={inputCls} placeholder="Defaults to mobile" />
            </Field>
            <Field label="Email Address">
              <input type="email" value={form.email || ''} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} />
            </Field>
            <Field label="GST Number">
              <input value={form.gstNumber || ''} onChange={(e) => setForm({ ...form, gstNumber: e.target.value })} className={`${inputCls} font-mono uppercase`} />
            </Field>
            <Field label="Customer Type" required>
              <select
                value={form.customerType || 'Retail'}
                onChange={(e) => setForm({ ...form, customerType: e.target.value as 'Retail' | 'Wholesale' })}
                className={inputCls}
              >
                <option value="Retail">Retail</option>
                <option value="Wholesale">Wholesale</option>
              </select>
            </Field>
            <Field label="Opening Balance (₹)">
              <input
                type="number"
                value={form.openingBalance ?? 0}
                onChange={(e) => setForm({ ...form, openingBalance: Number(e.target.value) })}
                className={`${inputCls} font-mono`}
              />
            </Field>
            <Field label="Credit Limit (₹)">
              <input
                type="number"
                value={form.creditLimit ?? 0}
                onChange={(e) => setForm({ ...form, creditLimit: Number(e.target.value) })}
                className={`${inputCls} font-mono`}
              />
            </Field>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="Billing Address">
              <textarea rows={2} value={form.billingAddress || ''} onChange={(e) => setForm({ ...form, billingAddress: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Shipping Address">
              <textarea rows={2} value={form.shippingAddress || ''} onChange={(e) => setForm({ ...form, shippingAddress: e.target.value })} className={inputCls} />
            </Field>
          </div>
          <Field label="Notes">
            <textarea rows={2} value={form.notes || ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputCls} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>{saving ? 'Saving...' : 'Save Customer'}</button>
          </div>
        </form>
      </Modal>

      {/* Customer Ledger Modal */}
      <Modal
        open={!!ledgerCustomer}
        onClose={() => setLedgerCustomer(null)}
        title={ledgerCustomer ? `Customer Ledger · ${ledgerCustomer.name}` : 'Customer Ledger'}
        subtitle={ledgerCustomer?.companyName || ledgerCustomer?.mobile}
        size="xl"
      >
        {ledgerCustomer && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-50 p-4 rounded-lg border border-slate-200">
              <div>
                <p className="text-slate-500">Customer Type</p>
                <p className="font-semibold text-slate-900 mt-0.5">{ledgerCustomer.customerType}</p>
              </div>
              <div>
                <p className="text-slate-500">GSTIN</p>
                <p className="font-mono font-medium text-slate-900 mt-0.5">{ledgerCustomer.gstNumber || 'N/A'}</p>
              </div>
              <div>
                <p className="text-slate-500">Credit Limit</p>
                <p className="font-mono font-medium text-slate-900 mt-0.5">{formatCurrency(ledgerCustomer.creditLimit)}</p>
              </div>
              <div>
                <p className="text-slate-500">Total Orders</p>
                <p className="font-mono font-medium text-slate-900 mt-0.5">
                  {jobOrders.filter((o) => o.customerId === ledgerCustomer.id).length}
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 text-left">
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 pr-3">Reference</th>
                    <th className="py-2 pr-3">Particulars</th>
                    <th className="py-2 pr-3 text-right">Debit (₹)</th>
                    <th className="py-2 pr-3 text-right">Credit (₹)</th>
                    <th className="py-2 text-right">Running Bal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ledgerData.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-400">No ledger transactions yet</td>
                    </tr>
                  ) : (
                    ledgerData.reduce<{ running: number; rows: React.ReactNode[] }>(
                      (acc, r, idx) => {
                        const running = acc.running + r.debit - r.credit;
                        acc.rows.push(
                          <tr key={idx}>
                            <td className="py-2 pr-3 font-mono">{r.date}</td>
                            <td className="py-2 pr-3 font-mono text-blue-700">{r.ref}</td>
                            <td className="py-2 pr-3">{r.particulars}</td>
                            <td className="py-2 pr-3 text-right font-mono tabular-nums">{r.debit ? formatCurrency(r.debit) : '-'}</td>
                            <td className="py-2 pr-3 text-right font-mono tabular-nums text-emerald-700">{r.credit ? formatCurrency(r.credit) : '-'}</td>
                            <td className="py-2 text-right font-mono tabular-nums font-semibold">{formatCurrency(running)}</td>
                          </tr>
                        );
                        return { running, rows: acc.rows };
                      },
                      { running: 0, rows: [] }
                    ).rows
                  )}
                </tbody>
              </table>
            </div>

            <div className="pt-3 border-t border-slate-200">
              <p className="text-xs font-semibold text-slate-800 mb-2">Recent Job Orders</p>
              <div className="divide-y divide-slate-100 text-xs">
                {jobOrders
                  .filter((o) => o.customerId === ledgerCustomer.id)
                  .slice(0, 5)
                  .map((o) => (
                    <div key={o.id} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <button
                          type="button"
                          onClick={() => {
                            setLedgerCustomer(null);
                            openJobOrder(o.id);
                          }}
                          className="font-mono text-blue-700 font-semibold hover:underline cursor-pointer"
                        >
                          {o.jobNumber}
                        </button>
                        <span className="mx-2 text-slate-300">·</span>
                        <span>{o.orderDate}</span>
                      </div>
                      <div className="flex items-center gap-4">
                        <StatusLabel status={o.status} />
                        <span className="font-mono tabular-nums font-medium">{formatCurrency(o.totalAmount)}</span>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Customer"
        message={`Remove ${deleteTarget?.name}? Existing invoices and payment history will remain preserved.`}
        confirmLabel="Delete"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await safeDeleteDoc('customers', deleteTarget.id);
            notify('Customer deleted.');
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Delete failed.', 'error');
          } finally {
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
};
