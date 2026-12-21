import React, { useMemo, useState } from 'react';
import { Plus, Search, Download, Edit2, Trash2 } from 'lucide-react';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useERP } from '../../context/ERPContext';
import { Product, ProductUnit } from '../../types/erp';
import { PRODUCT_UNITS, formatCurrency, formatNumber, todayISO } from '../../lib/defaults';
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

const emptyProduct = (cat = 'Art Paper', gsm = '250 GSM', size = '12 x 18 Inch'): Partial<Product> => ({
  name: '',
  sku: '',
  category: cat,
  gsm,
  size,
  brand: '',
  finish: 'Glossy',
  unit: 'Sheet',
  purchasePrice: 0,
  sellingPrice: 0,
  currentStock: 0,
  minStock: 200,
  status: 'Active',
});

export const ProductsModule: React.FC = () => {
  const { products, settings, perms, notify } = useERP();
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [form, setForm] = useState<Partial<Product>>(emptyProduct());
  const [saving, setSaving] = useState(false);

  // Quick custom taxonomy inline fields
  const [customGsm, setCustomGsm] = useState('');
  const [customSize, setCustomSize] = useState('');
  const [customCat, setCustomCat] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (catFilter !== 'All' && p.category !== catFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.gsm || '').toLowerCase().includes(q) ||
        (p.size || '').toLowerCase().includes(q) ||
        (p.brand || '').toLowerCase().includes(q)
      );
    });
  }, [products, search, catFilter]);

  const addTaxonomyValue = async (
    field: 'paperCategories' | 'gsmOptions' | 'paperSizes',
    value: string,
    clearFn: (v: string) => void
  ) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    if (!perms.canEditSettings) {
      notify('Only Super Admin can permanently save global taxonomy defaults. You can still type custom values on this product.', 'info');
      return;
    }
    const existingList = settings[field] || [];
    if (existingList.includes(trimmed)) {
      clearFn('');
      return;
    }
    try {
      await setDoc(
        doc(db, 'business_settings', 'main'),
        { ...settings, [field]: [...existingList, trimmed], updatedAt: new Date().toISOString() },
        { merge: true }
      );
      if (field === 'paperCategories') setForm((f) => ({ ...f, category: trimmed }));
      if (field === 'gsmOptions') setForm((f) => ({ ...f, gsm: trimmed }));
      if (field === 'paperSizes') setForm((f) => ({ ...f, size: trimmed }));
      clearFn('');
      notify(`Added "${trimmed}" to options.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save option.', 'error');
    }
  };

  const openCreate = () => {
    setEditing(null);
    setForm(emptyProduct(settings.paperCategories[0], settings.gsmOptions[2], settings.paperSizes[0]));
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setForm({ ...p });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name?.trim() || !form.sku?.trim()) {
      notify('Product name and SKU are required.', 'error');
      return;
    }
    setSaving(true);
    try {
      const openingStock = Number(form.currentStock || 0);
      const payload = {
        name: form.name.trim(),
        sku: form.sku.trim().toUpperCase(),
        category: form.category || 'Art Paper',
        gsm: form.gsm?.trim() || '',
        size: form.size?.trim() || '',
        brand: form.brand?.trim() || '',
        finish: form.finish?.trim() || '',
        unit: (form.unit || 'Sheet') as ProductUnit,
        purchasePrice: Number(form.purchasePrice || 0),
        sellingPrice: Number(form.sellingPrice || 0),
        currentStock: openingStock,
        minStock: Number(form.minStock || 0),
        status: (form.status || 'Active') as 'Active' | 'Inactive',
      };
      const id = await safeSaveDoc('products', editing?.id || null, payload);
      if (!editing && openingStock > 0) {
        await safeSaveDoc('stock_transactions', null, {
          transactionDate: todayISO(),
          productId: id,
          productName: payload.name,
          openingStock: 0,
          stockIn: openingStock,
          stockOut: 0,
          wastage: 0,
          closingStock: openingStock,
          type: 'Opening Stock',
          refNumber: payload.sku,
          remarks: 'Initial opening stock',
        });
      }
      await logAudit(editing ? 'Update Product' : 'Add Product', 'Products', `${payload.name} (${payload.sku})`, id);
      notify(editing ? 'Product updated.' : 'Product created and added to inventory.');
      setModalOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save product.', 'error');
    } finally {
      setSaving(false);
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
              placeholder="Search paper, SKU, GSM, size, brand..."
              className={`${inputCls} pl-8 w-64`}
            />
          </div>
          <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className={`${inputCls} w-48`}>
            <option value="All">All Categories</option>
            {settings.paperCategories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() =>
              exportToExcel(
                filtered.map((p) => ({
                  SKU: p.sku,
                  Name: p.name,
                  Category: p.category,
                  GSM: p.gsm || '',
                  Size: p.size || '',
                  Brand: p.brand || '',
                  Finish: p.finish || '',
                  Unit: p.unit,
                  PurchasePrice: p.purchasePrice,
                  SellingPrice: p.sellingPrice,
                  Stock: p.currentStock,
                  MinStock: p.minStock,
                  Status: p.status,
                })),
                'products-catalog',
                'Products'
              )
            }
            className={btnSecondaryCls}
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
          {perms.canManageInventory && (
            <button onClick={openCreate} className={btnPrimaryCls}>
              <Plus className="w-3.5 h-3.5" />
              Add Product
            </button>
          )}
        </div>
      </div>

      <SectionCard>
        {filtered.length === 0 ? (
          <EmptyState
            title="No paper or materials found"
            description="Create Art Paper, Glossy, Matte, Vinyl, Sticker, or custom GSM/size items to make them available in Inventory and Job Orders."
            action={
              perms.canManageInventory && (
                <button onClick={openCreate} className={btnPrimaryCls}>
                  <Plus className="w-3.5 h-3.5" />
                  Add First Product
                </button>
              )
            }
          />
        ) : (
          <div className="overflow-x-auto -mx-5 px-5">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500 font-medium text-left">
                  <th className="py-2.5 pr-4">Product / SKU</th>
                  <th className="py-2.5 pr-4">Category · GSM · Size</th>
                  <th className="py-2.5 pr-4">Brand / Finish</th>
                  <th className="py-2.5 pr-4 text-right">Cost</th>
                  <th className="py-2.5 pr-4 text-right">Sell Rate</th>
                  <th className="py-2.5 pr-4 text-right">Stock</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => {
                  const isLow = Number(p.currentStock || 0) <= Number(p.minStock || 0);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-4">
                        <p className="font-medium text-slate-900">{p.name}</p>
                        <p className="font-mono text-[11px] text-slate-400">{p.sku}</p>
                      </td>
                      <td className="py-2.5 pr-4 text-xs text-slate-700">
                        <span>{p.category}</span>
                        {p.gsm && <span className="text-slate-400"> · {p.gsm}</span>}
                        {p.size && <span className="text-slate-400"> · {p.size}</span>}
                      </td>
                      <td className="py-2.5 pr-4 text-xs text-slate-600">
                        {p.brand || '-'} {p.finish ? `· ${p.finish}` : ''}
                      </td>
                      <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-xs text-slate-600">
                        {formatCurrency(p.purchasePrice)}
                      </td>
                      <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-xs font-medium text-slate-900">
                        {formatCurrency(p.sellingPrice)}
                      </td>
                      <td className={`py-2.5 pr-4 text-right font-mono tabular-nums text-xs font-semibold ${isLow ? 'text-red-700' : 'text-slate-900'}`}>
                        {formatNumber(p.currentStock)} <span className="font-normal text-slate-400">{p.unit}</span>
                      </td>
                      <td className="py-2.5 pr-4">
                        <StatusLabel status={isLow && p.status === 'Active' ? 'Low Stock' : p.status} />
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          {perms.canManageInventory && (
                            <button onClick={() => openEdit(p)} className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md" title="Edit">
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {perms.canDelete && (
                            <button onClick={() => setDeleteTarget(p)} className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md" title="Delete">
                              <Trash2 className="w-3.5 h-3.5" />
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
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Product' : 'Add Paper / Printing Material'}
        subtitle="Supports standard and custom GSM, paper sizes, and categories."
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="Product Name" required>
              <input value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} placeholder="e.g. 250 GSM Art Paper 12x18" required />
            </Field>
            <Field label="SKU Code" required>
              <input value={form.sku || ''} onChange={(e) => setForm({ ...form, sku: e.target.value })} className={`${inputCls} font-mono uppercase`} placeholder="e.g. ART-250-1218" required />
            </Field>
            <Field label="Category" required>
              <select value={form.category || ''} onChange={(e) => setForm({ ...form, category: e.target.value })} className={inputCls}>
                {settings.paperCategories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              {perms.canEditSettings && (
                <div className="flex gap-1.5 mt-1.5">
                  <input value={customCat} onChange={(e) => setCustomCat(e.target.value)} placeholder="New custom category" className={`${inputCls} py-1 text-xs`} />
                  <button type="button" onClick={() => addTaxonomyValue('paperCategories', customCat, setCustomCat)} className={`${btnSecondaryCls} py-1 px-2.5 text-xs`}>Add</button>
                </div>
              )}
            </Field>
            <Field label="Paper GSM">
              <input list="gsm-list" value={form.gsm || ''} onChange={(e) => setForm({ ...form, gsm: e.target.value })} className={inputCls} placeholder="Select or type custom GSM" />
              <datalist id="gsm-list">
                {settings.gsmOptions.map((g) => <option key={g} value={g} />)}
              </datalist>
              {perms.canEditSettings && (
                <div className="flex gap-1.5 mt-1.5">
                  <input value={customGsm} onChange={(e) => setCustomGsm(e.target.value)} placeholder="Save new GSM option" className={`${inputCls} py-1 text-xs`} />
                  <button type="button" onClick={() => addTaxonomyValue('gsmOptions', customGsm, setCustomGsm)} className={`${btnSecondaryCls} py-1 px-2.5 text-xs`}>Add</button>
                </div>
              )}
            </Field>
            <Field label="Paper Size">
              <input list="size-list" value={form.size || ''} onChange={(e) => setForm({ ...form, size: e.target.value })} className={inputCls} placeholder="e.g. 12 x 18 Inch" />
              <datalist id="size-list">
                {settings.paperSizes.map((s) => <option key={s} value={s} />)}
              </datalist>
              {perms.canEditSettings && (
                <div className="flex gap-1.5 mt-1.5">
                  <input value={customSize} onChange={(e) => setCustomSize(e.target.value)} placeholder="Save new size option" className={`${inputCls} py-1 text-xs`} />
                  <button type="button" onClick={() => addTaxonomyValue('paperSizes', customSize, setCustomSize)} className={`${btnSecondaryCls} py-1 px-2.5 text-xs`}>Add</button>
                </div>
              )}
            </Field>
            <Field label="Unit" required>
              <select value={form.unit || 'Sheet'} onChange={(e) => setForm({ ...form, unit: e.target.value as ProductUnit })} className={inputCls}>
                {PRODUCT_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </Field>
            <Field label="Brand / Manufacturer">
              <input value={form.brand || ''} onChange={(e) => setForm({ ...form, brand: e.target.value })} className={inputCls} placeholder="e.g. BILT, JK Paper" />
            </Field>
            <Field label="Finish">
              <input value={form.finish || ''} onChange={(e) => setForm({ ...form, finish: e.target.value })} className={inputCls} placeholder="Glossy, Matte, Uncoated..." />
            </Field>
            <Field label="Purchase Price (₹ per unit)" required>
              <input type="number" step="0.01" min="0" value={form.purchasePrice ?? 0} onChange={(e) => setForm({ ...form, purchasePrice: Number(e.target.value) })} className={`${inputCls} font-mono`} required />
            </Field>
            <Field label="Selling Price (₹ per unit)" required>
              <input type="number" step="0.01" min="0" value={form.sellingPrice ?? 0} onChange={(e) => setForm({ ...form, sellingPrice: Number(e.target.value) })} className={`${inputCls} font-mono`} required />
            </Field>
            <Field label={editing ? 'Current Stock' : 'Opening Stock'} required>
              <input type="number" min="0" value={form.currentStock ?? 0} onChange={(e) => setForm({ ...form, currentStock: Number(e.target.value) })} className={`${inputCls} font-mono`} required />
            </Field>
            <Field label="Minimum Stock Alert" required>
              <input type="number" min="0" value={form.minStock ?? 0} onChange={(e) => setForm({ ...form, minStock: Number(e.target.value) })} className={`${inputCls} font-mono`} required />
            </Field>
            <Field label="Status">
              <select value={form.status || 'Active'} onChange={(e) => setForm({ ...form, status: e.target.value as 'Active' | 'Inactive' })} className={inputCls}>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>{saving ? 'Saving...' : 'Save Product'}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Product"
        message={`Delete ${deleteTarget?.name}? Stock transaction history will remain intact.`}
        confirmLabel="Delete"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await safeDeleteDoc('products', deleteTarget.id);
            notify('Product deleted.');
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
