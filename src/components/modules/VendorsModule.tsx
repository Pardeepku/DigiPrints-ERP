import React, { useMemo, useState } from 'react';
import { Plus, Search, Download, Eye, Edit2, Trash2 } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { Vendor } from '../../types/erp';
import { formatCurrency } from '../../lib/defaults';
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
} from '../ui';

const emptyForm = (): Partial<Vendor> => ({
  name: '',
  companyName: '',
  mobile: '',
  email: '',
  gstNumber: '',
  address: '',
  openingBalance: 0,
  creditPeriod: 30,
  notes: '',
});

export const VendorsModule: React.FC = () => {
  const { vendors, purchases, payments, perms, notify } = useERP();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Vendor | null>(null);
  const [ledgerVendor, setLedgerVendor] = useState<Vendor | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Vendor | null>(null);
  const [form, setForm] = useState<Partial<Vendor>>(emptyForm());
  const [saving, setSaving] = useState(false);

  const enriched = useMemo(() => {
    return vendors.map((v) => {
      const vPurchases = purchases.filter((p) => p.vendorId === v.id && p.status !== 'Cancelled' && p.status !== 'Returned');
      const vPayments = payments.filter((p) => p.partyType === 'vendor' && p.partyId === v.id && p.direction === 'out');
      const totalPurchase = vPurchases.reduce((s, p) => s + Number(p.totalAmount || 0), 0);
      const totalPaid = vPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
      const pending =
        Number(v.openingBalance || 0) +
        vPurchases.reduce((s, p) => s + Number(p.balanceAmount || 0), 0);
      return { vendor: v, totalPurchase, totalPaid, pending, count: vPurchases.length };
    });
  }, [vendors, purchases, payments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched.filter(({ vendor: v }) => {
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        (v.companyName || '').toLowerCase().includes(q) ||
        v.mobile.toLowerCase().includes(q) ||
        (v.gstNumber || '').toLowerCase().includes(q)
      );
    });
  }, [enriched, search]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm());
    setModalOpen(true);
  };

  const openEdit = (v: Vendor) => {
    setEditing(v);
    setForm({ ...v });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name?.trim() || !form.mobile?.trim()) {
      notify('Vendor name and mobile are required.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        companyName: form.companyName?.trim() || '',
        mobile: form.mobile.trim(),
        email: form.email?.trim() || '',
        gstNumber: form.gstNumber?.trim().toUpperCase() || '',
        address: form.address?.trim() || '',
        openingBalance: Number(form.openingBalance || 0),
        creditPeriod: Number(form.creditPeriod || 0),
        notes: form.notes?.trim() || '',
      };
      const id = await safeSaveDoc('vendors', editing?.id || null, payload);
      await logAudit(editing ? 'Update Vendor' : 'Add Vendor', 'Vendors', payload.name, id);
      notify(editing ? 'Vendor updated.' : 'Vendor added.');
      setModalOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save vendor.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const ledgerRows = useMemo(() => {
    if (!ledgerVendor) return [];
    const rows: { date: string; ref: string; particulars: string; bill: number; paid: number }[] = [];
    if (Number(ledgerVendor.openingBalance || 0) !== 0) {
      rows.push({
        date: ledgerVendor.createdAt.split('T')[0],
        ref: 'OPEN',
        particulars: 'Opening Balance',
        bill: Number(ledgerVendor.openingBalance || 0),
        paid: 0,
      });
    }
    purchases
      .filter((p) => p.vendorId === ledgerVendor.id && p.status !== 'Cancelled')
      .forEach((p) => {
        rows.push({
          date: p.purchaseDate,
          ref: p.purchaseNumber,
          particulars: `Purchase (${p.status})`,
          bill: Number(p.totalAmount || 0),
          paid: 0,
        });
      });
    payments
      .filter((p) => p.partyType === 'vendor' && p.partyId === ledgerVendor.id && p.direction === 'out')
      .forEach((p) => {
        rows.push({
          date: p.paymentDate,
          ref: p.receiptNumber,
          particulars: `Payment Made (${p.mode})`,
          bill: 0,
          paid: Number(p.amount || 0),
        });
      });
    rows.sort((a, b) => a.date.localeCompare(b.date));
    return rows;
  }, [ledgerVendor, purchases, payments]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search vendor, company, mobile, GST..."
            className={`${inputCls} pl-8 w-72`}
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() =>
              exportToExcel(
                filtered.map(({ vendor: v, totalPurchase, totalPaid, pending }) => ({
                  Name: v.name,
                  Company: v.companyName || '',
                  Mobile: v.mobile,
                  GST: v.gstNumber || '',
                  CreditDays: v.creditPeriod || 0,
                  TotalPurchase: totalPurchase,
                  TotalPaid: totalPaid,
                  PendingPayable: pending,
                })),
                'vendors-report',
                'Vendors'
              )
            }
            className={btnSecondaryCls}
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
          {(perms.canManageInventory || perms.canManageAccounts) && (
            <button onClick={openCreate} className={btnPrimaryCls}>
              <Plus className="w-3.5 h-3.5" />
              Add Vendor
            </button>
          )}
        </div>
      </div>

      <SectionCard>
        {filtered.length === 0 ? (
          <EmptyState
            title="No vendors found"
            description="Add paper mills, vinyl distributors, and consumable suppliers to track purchases and payables."
            action={
              (perms.canManageInventory || perms.canManageAccounts) && (
                <button onClick={openCreate} className={btnPrimaryCls}>
                  <Plus className="w-3.5 h-3.5" />
                  Add First Vendor
                </button>
              )
            }
          />
        ) : (
          <div className="overflow-x-auto -mx-5 px-5">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500 font-medium text-left">
                  <th className="py-2.5 pr-4">Vendor / Company</th>
                  <th className="py-2.5 pr-4">Mobile / GST</th>
                  <th className="py-2.5 pr-4 text-right">Credit Days</th>
                  <th className="py-2.5 pr-4 text-right">Total Purchase</th>
                  <th className="py-2.5 pr-4 text-right">Paid</th>
                  <th className="py-2.5 pr-4 text-right">Pending</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map(({ vendor: v, totalPurchase, totalPaid, pending }) => (
                  <tr key={v.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pr-4">
                      <p className="font-medium text-slate-900">{v.name}</p>
                      {v.companyName && <p className="text-xs text-slate-500">{v.companyName}</p>}
                    </td>
                    <td className="py-2.5 pr-4">
                      <p className="font-mono text-xs">{v.mobile}</p>
                      {v.gstNumber && <p className="font-mono text-[11px] text-slate-400">{v.gstNumber}</p>}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-xs text-slate-600">{v.creditPeriod || 0}d</td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-xs">{formatCurrency(totalPurchase)}</td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-xs text-emerald-700">{formatCurrency(totalPaid)}</td>
                    <td className={`py-2.5 pr-4 text-right font-mono tabular-nums text-xs font-medium ${pending > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                      {formatCurrency(pending)}
                    </td>
                    <td className="py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button onClick={() => setLedgerVendor(v)} className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-md" title="Vendor Ledger">
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {(perms.canManageInventory || perms.canManageAccounts) && (
                          <button onClick={() => openEdit(v)} className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md" title="Edit">
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {perms.canDelete && (
                          <button onClick={() => setDeleteTarget(v)} className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md" title="Delete">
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Vendor' : 'Add Vendor'}>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="Vendor Contact Name" required>
              <input value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} required />
            </Field>
            <Field label="Company Name">
              <input value={form.companyName || ''} onChange={(e) => setForm({ ...form, companyName: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Mobile Number" required>
              <input value={form.mobile || ''} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className={inputCls} required />
            </Field>
            <Field label="Email">
              <input type="email" value={form.email || ''} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} />
            </Field>
            <Field label="GST Number">
              <input value={form.gstNumber || ''} onChange={(e) => setForm({ ...form, gstNumber: e.target.value })} className={`${inputCls} font-mono uppercase`} />
            </Field>
            <Field label="Credit Period (Days)">
              <input type="number" value={form.creditPeriod ?? 0} onChange={(e) => setForm({ ...form, creditPeriod: Number(e.target.value) })} className={`${inputCls} font-mono`} />
            </Field>
            <Field label="Opening Balance (₹)">
              <input type="number" value={form.openingBalance ?? 0} onChange={(e) => setForm({ ...form, openingBalance: Number(e.target.value) })} className={`${inputCls} font-mono`} />
            </Field>
          </div>
          <Field label="Address">
            <textarea rows={2} value={form.address || ''} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Notes">
            <textarea rows={2} value={form.notes || ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputCls} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>{saving ? 'Saving...' : 'Save Vendor'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={!!ledgerVendor} onClose={() => setLedgerVendor(null)} title={ledgerVendor ? `Vendor Ledger · ${ledgerVendor.name}` : 'Vendor Ledger'} size="xl">
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 text-left">
                <th className="py-2 pr-3">Date</th>
                <th className="py-2 pr-3">Ref</th>
                <th className="py-2 pr-3">Particulars</th>
                <th className="py-2 pr-3 text-right">Bill (₹)</th>
                <th className="py-2 pr-3 text-right">Paid (₹)</th>
                <th className="py-2 text-right">Balance (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ledgerRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-400">No vendor ledger transactions yet</td>
                </tr>
              ) : (
                ledgerRows.reduce<{ running: number; rows: React.ReactNode[] }>(
                  (acc, r, i) => {
                    const running = acc.running + r.bill - r.paid;
                    acc.rows.push(
                      <tr key={i}>
                        <td className="py-2 pr-3 font-mono">{r.date}</td>
                        <td className="py-2 pr-3 font-mono text-blue-700">{r.ref}</td>
                        <td className="py-2 pr-3">{r.particulars}</td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums">{r.bill ? formatCurrency(r.bill) : '-'}</td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums text-emerald-700">{r.paid ? formatCurrency(r.paid) : '-'}</td>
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
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Vendor"
        message={`Delete ${deleteTarget?.name}?`}
        confirmLabel="Delete"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await safeDeleteDoc('vendors', deleteTarget.id);
            notify('Vendor deleted.');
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
