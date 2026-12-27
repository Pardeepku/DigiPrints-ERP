import React, { useMemo, useState } from 'react';
import { Settings2, Download } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { JobOrder, OrderStatus } from '../../types/erp';
import { ORDER_STATUS_LIST, formatNumber, normalizeJobStatus } from '../../lib/defaults';
import { completeProductionAtomic } from '../../lib/erpService';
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

const WORKFLOW_STEPS: OrderStatus[] = [
  'New Job',
  'In Progress',
  'Completed',
];

export const ProductionModule: React.FC = () => {
  const { jobOrders, products, machines, employees, perms, notify, openJobOrder } = useERP();
  const [view, setView] = useState<'queue' | 'machines' | 'operators'>('queue');
  const [editing, setEditing] = useState<JobOrder | null>(null);

  const [status, setStatus] = useState<OrderStatus>('In Progress');
  const [machineUsed, setMachineUsed] = useState('');
  const [operatorId, setOperatorId] = useState('');
  const [productionStart, setProductionStart] = useState('');
  const [productionEnd, setProductionEnd] = useState('');
  const [actualPrintedQty, setActualPrintedQty] = useState(0);
  const [paperConsumed, setPaperConsumed] = useState(0);
  const [wastageQty, setWastageQty] = useState(0);
  const [productionNotes, setProductionNotes] = useState('');
  const [deductStock, setDeductStock] = useState(true);
  const [deductProductId, setDeductProductId] = useState('');
  const [saving, setSaving] = useState(false);

  const activeQueue = useMemo(
    () => jobOrders.filter((o) => o.status !== 'Cancelled'),
    [jobOrders]
  );

  const summary = useMemo(() => {
    const inPress = activeQueue.filter((o) => normalizeJobStatus(o.status) === 'In Progress').length;
    const totalConsumed = activeQueue.reduce((s, o) => s + Number(o.paperConsumed || 0), 0);
    const totalWastage = activeQueue.reduce((s, o) => s + Number(o.wastageQty || 0), 0);
    const ready = activeQueue.filter((o) => normalizeJobStatus(o.status) === 'Completed').length;
    return { inPress, totalConsumed, totalWastage, ready };
  }, [activeQueue]);

  const byMachine = useMemo(() => {
    const map: Record<string, { jobs: number; sheets: number; wastage: number }> = {};
    for (const o of activeQueue) {
      const m = o.machineUsed || 'Unassigned';
      if (!map[m]) map[m] = { jobs: 0, sheets: 0, wastage: 0 };
      map[m].jobs += 1;
      map[m].sheets += Number(o.paperConsumed || o.actualPrintedQty || 0);
      map[m].wastage += Number(o.wastageQty || 0);
    }
    return Object.entries(map).map(([name, val]) => ({ name, ...val }));
  }, [activeQueue]);

  const byOperator = useMemo(() => {
    const map: Record<string, { jobs: number; sheets: number; wastage: number }> = {};
    for (const o of activeQueue) {
      const op = o.operatorName || 'Unassigned';
      if (!map[op]) map[op] = { jobs: 0, sheets: 0, wastage: 0 };
      map[op].jobs += 1;
      map[op].sheets += Number(o.paperConsumed || o.actualPrintedQty || 0);
      map[op].wastage += Number(o.wastageQty || 0);
    }
    return Object.entries(map).map(([name, val]) => ({ name, ...val }));
  }, [activeQueue]);

  const openModal = (o: JobOrder) => {
    setEditing(o);
    setStatus(normalizeJobStatus(o.status) === 'Cancelled' ? 'In Progress' : (normalizeJobStatus(o.status) as OrderStatus));
    setMachineUsed(o.machineUsed || machines[0]?.name || '');
    const matchedOp = employees.find((e) => e.name === o.operatorName || e.id === o.operatorId);
    setOperatorId(matchedOp?.id || '');
    setProductionStart(o.productionStart || new Date().toISOString().slice(0, 16));
    setProductionEnd(o.productionEnd || '');
    const reqQty = o.items?.reduce((s, it) => s + Number(it.quantity || 0), 0) || 0;
    setActualPrintedQty(o.actualPrintedQty ?? reqQty);
    setPaperConsumed(o.paperConsumed ?? reqQty);
    setWastageQty(o.wastageQty ?? 0);
    setProductionNotes(o.productionNotes || '');
    setDeductProductId(o.items?.[0]?.productId || products[0]?.id || '');
    setDeductStock(!o.stockDeducted);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      const op = employees.find((x) => x.id === operatorId);
      const shouldDeduct =
        deductStock &&
        !editing.stockDeducted &&
        ['Completed', 'Finishing', 'Quality Check', 'Ready for Delivery', 'Delivered'].includes(status);

      await completeProductionAtomic({
        order: editing,
        status,
        machineUsed,
        operatorId: op?.id || '',
        operatorName: op?.name || '',
        productionStart,
        productionEnd,
        actualPrintedQty,
        paperConsumed,
        wastageQty,
        productionNotes,
        deductStock: shouldDeduct,
        deductProductId,
      });

      notify(
        shouldDeduct
          ? `Production updated & ${paperConsumed + wastageQty} sheets deducted from inventory.`
          : 'Production record updated.'
      );
      setEditing(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Production update failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <MetricTile label="In Progress" value={formatNumber(summary.inPress)} tone="warning" />
        <MetricTile label="Completed Jobs" value={formatNumber(summary.ready)} tone="positive" />
        <MetricTile label="Total Paper Consumed" value={`${formatNumber(summary.totalConsumed)} sheets`} tone="accent" />
        <MetricTile label="Total Printing Wastage" value={`${formatNumber(summary.totalWastage)} sheets`} tone={summary.totalWastage > 0 ? 'danger' : 'default'} />
      </div>

      {/* Workflow Stage Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 overflow-x-auto">
        <div className="flex items-center justify-between min-w-[420px] gap-2">
          {WORKFLOW_STEPS.map((st, idx) => {
            const count = activeQueue.filter((o) => normalizeJobStatus(o.status) === st).length;
            return (
              <React.Fragment key={st}>
                <div className="flex-1 text-center">
                  <p className="text-[11px] font-medium text-slate-500 truncate">{st}</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">{count}</p>
                </div>
                {idx < WORKFLOW_STEPS.length - 1 && <span className="text-slate-300">→</span>}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {[
            { id: 'queue', label: 'Production Queue' },
            { id: 'machines', label: 'Machine-wise' },
            { id: 'operators', label: 'Operator-wise' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setView(t.id as typeof view)}
              className={`px-3 py-1 text-xs font-medium rounded-md ${
                view === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button
          onClick={() =>
            exportToExcel(
              activeQueue.map((o) => ({
                JobNo: o.jobNumber,
                Customer: o.customerName,
                Machine: o.machineUsed || '',
                Operator: o.operatorName || '',
                RequiredQty: o.items?.reduce((s, i) => s + i.quantity, 0) || 0,
                PrintedQty: o.actualPrintedQty || 0,
                PaperConsumed: o.paperConsumed || 0,
                Wastage: o.wastageQty || 0,
                StockDeducted: o.stockDeducted ? 'Yes' : 'No',
                Status: o.status,
              })),
              'production-report',
              'Production'
            )
          }
          className={btnSecondaryCls}
        >
          <Download className="w-3.5 h-3.5" />
          Export Excel
        </button>
      </div>

      <SectionCard>
        {view === 'queue' ? (
          activeQueue.length === 0 ? (
            <EmptyState title="Production queue is empty" description="Create job orders to assign operators, machines, and record paper consumption & wastage." />
          ) : (
            <div className="overflow-x-auto -mx-5 px-5">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500 text-left">
                    <th className="py-2.5 pr-4">Job #</th>
                    <th className="py-2.5 pr-4">Customer / Material</th>
                    <th className="py-2.5 pr-4">Machine / Operator</th>
                    <th className="py-2.5 pr-4 text-right">Consumed</th>
                    <th className="py-2.5 pr-4 text-right">Wastage</th>
                    <th className="py-2.5 pr-4">Inventory</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeQueue.map((o) => (
                    <tr key={o.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-4">
                        <button
                          type="button"
                          onClick={() => openJobOrder(o.id)}
                          className="font-mono text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                        >
                          {o.jobNumber}
                        </button>
                      </td>
                      <td className="py-2.5 pr-4">
                        <p className="font-medium text-slate-900 text-xs">{o.customerName}</p>
                        <p className="text-[11px] text-slate-500">{o.items?.[0]?.productName || '-'} · {o.items?.[0]?.gsm || ''}</p>
                      </td>
                      <td className="py-2.5 pr-4 text-xs text-slate-600">
                        <p>{o.machineUsed || 'Unassigned'}</p>
                        <p className="text-[11px] text-slate-400">{o.operatorName || 'No operator'}</p>
                      </td>
                      <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-xs">{formatNumber(o.paperConsumed || 0)}</td>
                      <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-xs text-red-700">{formatNumber(o.wastageQty || 0)}</td>
                      <td className="py-2.5 pr-4 text-xs">
                        <span className={o.stockDeducted ? 'text-emerald-700 font-medium' : 'text-slate-400'}>
                          {o.stockDeducted ? 'Deducted' : 'Pending'}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4"><StatusLabel status={o.status} /></td>
                      <td className="py-2.5 text-right">
                        {perms.canManageProduction && (
                          <button onClick={() => openModal(o)} className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline">
                            <Settings2 className="w-3.5 h-3.5" />
                            Update
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : (
          <div className="overflow-x-auto -mx-5 px-5">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500 text-left">
                  <th className="py-2.5 pr-4">{view === 'machines' ? 'Machine' : 'Operator'}</th>
                  <th className="py-2.5 pr-4 text-right">Jobs Handled</th>
                  <th className="py-2.5 pr-4 text-right">Sheets Produced / Consumed</th>
                  <th className="py-2.5 text-right">Total Wastage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(view === 'machines' ? byMachine : byOperator).map((r) => (
                  <tr key={r.name}>
                    <td className="py-2.5 pr-4 font-medium text-slate-900">{r.name}</td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-xs">{r.jobs}</td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-xs">{formatNumber(r.sheets)}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-xs text-red-700">{formatNumber(r.wastage)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing ? `Production Update · ${editing.jobNumber}` : 'Production Update'} subtitle="Auto-deducts consumed sheets + wastage from inventory once (prevents double deduction).">
        {editing && (
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Production Status" required>
                <select value={status} onChange={(e) => setStatus(e.target.value as OrderStatus)} className={inputCls}>
                  {ORDER_STATUS_LIST.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </Field>
              <Field label="Machine Used">
                <input list="machine-list" value={machineUsed} onChange={(e) => setMachineUsed(e.target.value)} className={inputCls} placeholder="Select or type press" />
                <datalist id="machine-list">
                  {machines.map((m) => <option key={m.id} value={m.name} />)}
                </datalist>
              </Field>
              <Field label="Assigned Operator">
                <select value={operatorId} onChange={(e) => setOperatorId(e.target.value)} className={inputCls}>
                  <option value="">Select operator...</option>
                  {employees.map((e) => <option key={e.id} value={e.id}>{e.name} · {e.role}</option>)}
                </select>
              </Field>
              <Field label="Actual Printed Quantity">
                <input type="number" min="0" value={actualPrintedQty} onChange={(e) => setActualPrintedQty(Number(e.target.value))} className={`${inputCls} font-mono`} />
              </Field>
              <Field label="Start Time">
                <input type="datetime-local" value={productionStart} onChange={(e) => setProductionStart(e.target.value)} className={inputCls} />
              </Field>
              <Field label="End Time">
                <input type="datetime-local" value={productionEnd} onChange={(e) => setProductionEnd(e.target.value)} className={inputCls} />
              </Field>
              <Field label="Paper Consumed (Sheets)">
                <input type="number" min="0" value={paperConsumed} onChange={(e) => setPaperConsumed(Number(e.target.value))} className={`${inputCls} font-mono`} />
              </Field>
              <Field label="Wastage Quantity (Sheets)">
                <input type="number" min="0" value={wastageQty} onChange={(e) => setWastageQty(Number(e.target.value))} className={`${inputCls} font-mono`} />
              </Field>
            </div>

            {!editing.stockDeducted ? (
              <div className="p-4 bg-blue-50/70 border border-blue-200 rounded-lg space-y-3">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-900">
                  <input type="checkbox" checked={deductStock} onChange={(e) => setDeductStock(e.target.checked)} className="rounded border-slate-300" />
                  Automatically deduct paper consumed + wastage ({paperConsumed + wastageQty} units) when status is set to Completed
                </label>
                {deductStock && (
                  <Field label="Deduct From Inventory Product">
                    <select value={deductProductId} onChange={(e) => setDeductProductId(e.target.value)} className={inputCls}>
                      <option value="">Select stock item...</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>{p.name} (Available: {p.currentStock} {p.unit})</option>
                      ))}
                    </select>
                  </Field>
                )}
              </div>
            ) : (
              <p className="text-xs text-emerald-700 font-medium bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                Inventory has already been deducted for this job order. Double deduction is locked.
              </p>
            )}

            <Field label="Production Notes">
              <textarea rows={2} value={productionNotes} onChange={(e) => setProductionNotes(e.target.value)} className={inputCls} />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditing(null)} className={btnSecondaryCls}>Cancel</button>
              <button type="submit" disabled={saving} className={btnPrimaryCls}>{saving ? 'Saving...' : 'Save Production Update'}</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
