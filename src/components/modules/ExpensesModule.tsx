import React, { useMemo, useState } from 'react';
import { Plus, Search, Download, Edit2, Trash2 } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { Expense } from '../../types/erp';
import { formatCurrency, todayISO } from '../../lib/defaults';
import { safeSaveDoc, safeDeleteDoc, logAudit } from '../../lib/erpService';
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
  EmptyState,
} from '../ui';

const emptyExp = (cat = 'Electricity Bill', mode = 'Cash'): Partial<Expense> => ({
  expenseDate: todayISO(),
  category: cat,
  description: '',
  amount: 0,
  paymentMode: mode,
  paidTo: '',
  receiptNote: '',
  remarks: '',
});

export const ExpensesModule: React.FC = () => {
  const { expenses, settings, perms, notify } = useERP();
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);
  const [form, setForm] = useState<Partial<Expense>>(emptyExp());
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses.filter((e) => {
      if (catFilter !== 'All' && e.category !== catFilter) return false;
      if (!q) return true;
      return (
        e.description.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        (e.paidTo || '').toLowerCase().includes(q)
      );
    });
  }, [expenses, search, catFilter]);

  const monthKey = todayISO().slice(0, 7);
  const summary = useMemo(() => {
    const total = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
    const thisMonth = expenses
      .filter((e) => (e.expenseDate || '').startsWith(monthKey))
      .reduce((s, e) => s + Number(e.amount || 0), 0);
    const todayTotal = expenses
      .filter((e) => e.expenseDate === todayISO())
      .reduce((s, e) => s + Number(e.amount || 0), 0);
    return { total, thisMonth, todayTotal };
  }, [expenses, monthKey]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyExp(settings.expenseCategories[0], settings.paymentModes[0]));
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.description?.trim() || Number(form.amount || 0) <= 0) {
      notify('Enter description and an amount greater than 0.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        expenseDate: form.expenseDate || todayISO(),
        category: form.category || 'Miscellaneous',
        description: form.description.trim(),
        amount: Number(form.amount),
        paymentMode: form.paymentMode || 'Cash',
        paidTo: form.paidTo?.trim() || '',
        receiptNote: form.receiptNote?.trim() || '',
        remarks: form.remarks?.trim() || '',
      };
      const id = await safeSaveDoc('expenses', editing?.id || null, payload);
      await logAudit(editing ? 'Update Expense' : 'Add Expense', 'Expenses', `${payload.category}: ${formatCurrency(payload.amount)}`, id);
      notify(editing ? 'Expense updated.' : 'Expense recorded.');
      setModalOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save expense.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <MetricTile label="Expenses Today" value={formatCurrency(summary.todayTotal)} />
        <MetricTile label="Expenses This Month" value={formatCurrency(summary.thisMonth)} tone="warning" />
        <MetricTile label="All-Time Expenses" value={formatCurrency(summary.total)} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search description, paid to..." className={`${inputCls} pl-8 w-64`} />
          </div>
          <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className={`${inputCls} w-52`}>
            <option value="All">All Categories</option>
            {settings.expenseCategories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() =>
              exportToExcel(
                filtered.map((e) => ({
                  Date: e.expenseDate,
                  Category: e.category,
                  Description: e.description,
                  PaidTo: e.paidTo || '',
                  Mode: e.paymentMode,
                  Amount: e.amount,
                  ReceiptRef: e.receiptNote || '',
                })),
                'expenses-report',
                'Expenses'
              )
            }
            className={btnSecondaryCls}
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
          {perms.canManageAccounts && (
            <button onClick={openCreate} className={btnPrimaryCls}>
              <Plus className="w-3.5 h-3.5" />
              Add Expense
            </button>
          )}
        </div>
      </div>

      <SectionCard>
        {filtered.length === 0 ? (
          <EmptyState title="No expenses recorded" description="Track rent, electricity, salaries, machine maintenance, consumables, and delivery costs." />
        ) : (
          <div className="overflow-x-auto -mx-5 px-5">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500 text-left">
                  <th className="py-2.5 pr-4">Date</th>
                  <th className="py-2.5 pr-4">Category</th>
                  <th className="py-2.5 pr-4">Description</th>
                  <th className="py-2.5 pr-4">Paid To / Mode</th>
                  <th className="py-2.5 pr-4 text-right">Amount</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pr-4 font-mono text-xs text-slate-600 whitespace-nowrap">{e.expenseDate}</td>
                    <td className="py-2.5 pr-4 text-xs font-medium text-slate-800">{e.category}</td>
                    <td className="py-2.5 pr-4 text-xs text-slate-700">{e.description}</td>
                    <td className="py-2.5 pr-4 text-xs text-slate-500">{e.paidTo || '-'} · {e.paymentMode}</td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-xs font-semibold text-red-700">{formatCurrency(e.amount)}</td>
                    <td className="py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        {perms.canManageAccounts && (
                          <button onClick={() => { setEditing(e); setForm({ ...e }); setModalOpen(true); }} className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md">
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {perms.canDelete && (
                          <button onClick={() => setDeleteTarget(e)} className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md">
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Expense' : 'Record Expense'} size="md">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Expense Date" required>
              <input type="date" value={form.expenseDate || todayISO()} onChange={(e) => setForm({ ...form, expenseDate: e.target.value })} className={inputCls} required />
            </Field>
            <Field label="Category" required>
              <select value={form.category || ''} onChange={(e) => setForm({ ...form, category: e.target.value })} className={inputCls}>
                {settings.expenseCategories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Amount (₹)" required>
              <input type="number" step="0.01" min="1" value={form.amount ?? 0} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} className={`${inputCls} font-mono`} required />
            </Field>
            <Field label="Payment Mode" required>
              <select value={form.paymentMode || ''} onChange={(e) => setForm({ ...form, paymentMode: e.target.value })} className={inputCls}>
                {settings.paymentModes.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Description" required>
            <input value={form.description || ''} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputCls} placeholder="e.g. Monthly shop electricity bill" required />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Paid To">
              <input value={form.paidTo || ''} onChange={(e) => setForm({ ...form, paidTo: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Receipt Ref / Bill #">
              <input value={form.receiptNote || ''} onChange={(e) => setForm({ ...form, receiptNote: e.target.value })} className={inputCls} />
            </Field>
          </div>
          <Field label="Remarks">
            <textarea rows={2} value={form.remarks || ''} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className={inputCls} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>{saving ? 'Saving...' : 'Save Expense'}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Expense"
        message={`Delete expense "${deleteTarget?.description}" (${formatCurrency(deleteTarget?.amount)})?`}
        confirmLabel="Delete"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await safeDeleteDoc('expenses', deleteTarget.id);
            notify('Expense deleted.');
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
