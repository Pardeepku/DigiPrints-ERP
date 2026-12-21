import React, { useEffect, useRef, useState } from 'react';
import { Save, Download, Upload, Database, X, Plus } from 'lucide-react';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useERP } from '../../context/ERPContext';
import { BusinessSettings } from '../../types/erp';
import { exportFullBackup, restoreFullBackup, loadSampleShopData, logAudit } from '../../lib/erpService';
import { downloadJSON, downloadTextFile } from '../../lib/export';
import { SectionCard, Field, inputCls, btnPrimaryCls, btnSecondaryCls } from '../ui';

const ENV_FILE_TEMPLATE = [
  '# ==============================================================================',
  '# Digi Prints ERP - Environment Variables Template',
  '# ==============================================================================',
  '# Fill in the matching values from `firebase-applet-config.json` (or set them',
  '# in your Hostinger Environment Variables panel before running `npm run build`).',
  '# Do not commit your filled `.env` file or secret keys to version control.',
  '# ==============================================================================',
  '',
  '# Firebase Client Configuration (used by Vite at build time)',
  'VITE_FIREBASE_API_KEY=""               # firebase-applet-config.json -> apiKey',
  'VITE_FIREBASE_AUTH_DOMAIN=""           # firebase-applet-config.json -> authDomain',
  'VITE_FIREBASE_PROJECT_ID=""            # firebase-applet-config.json -> projectId',
  'VITE_FIREBASE_STORAGE_BUCKET=""        # firebase-applet-config.json -> storageBucket',
  'VITE_FIREBASE_MESSAGING_SENDER_ID=""   # firebase-applet-config.json -> messagingSenderId',
  'VITE_FIREBASE_APP_ID=""                # firebase-applet-config.json -> appId',
  'VITE_FIREBASE_FIRESTORE_DATABASE_ID="" # firebase-applet-config.json -> firestoreDatabaseId',
  'VITE_FIREBASE_MEASUREMENT_ID=""        # Google Analytics 4 Measurement ID (G-XXXXXXXXXX)',
  '',
  '# Optional / Currently unused by Digi Prints ERP',
  'GEMINI_API_KEY=""',
  'APP_URL=""',
  '',
  '# Optional dev server flag',
  'DISABLE_HMR="false"',
  '',
].join('\n');

const TaxonomyEditor: React.FC<{
  title: string;
  items: string[];
  disabled?: boolean;
  onChange: (next: string[]) => void;
}> = ({ title, items, disabled, onChange }) => {
  const [val, setVal] = useState('');
  const add = () => {
    const t = val.trim();
    if (!t || items.includes(t)) return;
    onChange([...items, t]);
    setVal('');
  };
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-slate-800">{title}</p>
      <div className="flex flex-wrap gap-1.5">
        {items.map((it) => (
          <span key={it} className="inline-flex items-center gap-1 text-xs text-slate-700 bg-slate-100 border border-slate-200 rounded px-2 py-0.5">
            {it}
            {!disabled && (
              <button type="button" onClick={() => onChange(items.filter((x) => x !== it))} className="text-slate-400 hover:text-red-600">
                <X className="w-3 h-3" />
              </button>
            )}
          </span>
        ))}
      </div>
      {!disabled && (
        <div className="flex gap-1.5">
          <input
            value={val}
            onChange={(e) => setVal(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())}
            placeholder={`Add ${title.toLowerCase()}...`}
            className={`${inputCls} py-1.5 text-xs`}
          />
          <button type="button" onClick={add} className={`${btnSecondaryCls} py-1.5`}>
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </div>
      )}
    </div>
  );
};

export const SettingsModule: React.FC = () => {
  const { settings, perms, notify } = useERP();
  const [form, setForm] = useState<BusinessSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [busyBackup, setBusyBackup] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!perms.canEditSettings) {
      notify('Only Super Admin can update ERP settings.', 'error');
      return;
    }
    setSaving(true);
    try {
      await setDoc(doc(db, 'business_settings', 'main'), {
        ...form,
        updatedAt: new Date().toISOString(),
      });
      await logAudit('Update Settings', 'Settings', `Updated ERP settings for ${form.businessName}`);
      notify('Business settings saved.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleBackup = async () => {
    setBusyBackup(true);
    try {
      const data = await exportFullBackup();
      downloadJSON(data, `digi-prints-erp-backup-${new Date().toISOString().split('T')[0]}`);
      notify('Full ERP backup downloaded as JSON.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Backup failed.', 'error');
    } finally {
      setBusyBackup(false);
    }
  };

  const handleRestore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusyBackup(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const count = await restoreFullBackup(parsed);
      notify(`Restored ${count} records from backup.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Invalid backup file.', 'error');
    } finally {
      setBusyBackup(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-5">
      <SectionCard
        title="Business Profile & Document Prefixes"
        subtitle="Displayed on printed GST invoices, quotations, job slips, and receipts."
        action={
          perms.canEditSettings && (
            <button type="submit" disabled={saving} className={btnPrimaryCls}>
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          )
        }
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Business Name" required>
            <input disabled={!perms.canEditSettings} value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} className={inputCls} required />
          </Field>
          <Field label="GST Number">
            <input disabled={!perms.canEditSettings} value={form.gstNumber} onChange={(e) => setForm({ ...form, gstNumber: e.target.value })} className={`${inputCls} font-mono uppercase`} />
          </Field>
          <Field label="Mobile Number">
            <input disabled={!perms.canEditSettings} value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Email Address">
            <input disabled={!perms.canEditSettings} type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Shop Address">
            <textarea disabled={!perms.canEditSettings} rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Bank Details (for Invoices)">
            <textarea disabled={!perms.canEditSettings} rows={2} value={form.bankDetails} onChange={(e) => setForm({ ...form, bankDetails: e.target.value })} className={inputCls} />
          </Field>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mt-5 pt-4 border-t border-slate-100">
          <Field label="Invoice Prefix">
            <input disabled={!perms.canEditSettings} value={form.invoicePrefix} onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value.toUpperCase() })} className={`${inputCls} font-mono`} />
          </Field>
          <Field label="Quotation Prefix">
            <input disabled={!perms.canEditSettings} value={form.quotationPrefix} onChange={(e) => setForm({ ...form, quotationPrefix: e.target.value.toUpperCase() })} className={`${inputCls} font-mono`} />
          </Field>
          <Field label="Job Order Prefix">
            <input disabled={!perms.canEditSettings} value={form.jobOrderPrefix} onChange={(e) => setForm({ ...form, jobOrderPrefix: e.target.value.toUpperCase() })} className={`${inputCls} font-mono`} />
          </Field>
          <Field label="Purchase Prefix">
            <input disabled={!perms.canEditSettings} value={form.purchasePrefix} onChange={(e) => setForm({ ...form, purchasePrefix: e.target.value.toUpperCase() })} className={`${inputCls} font-mono`} />
          </Field>
          <Field label="Payment Prefix">
            <input disabled={!perms.canEditSettings} value={form.paymentPrefix} onChange={(e) => setForm({ ...form, paymentPrefix: e.target.value.toUpperCase() })} className={`${inputCls} font-mono`} />
          </Field>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
          <Field label="Default GST (%)">
            <input disabled={!perms.canEditSettings} type="number" min="0" max="28" value={form.defaultGstRate} onChange={(e) => setForm({ ...form, defaultGstRate: Number(e.target.value) })} className={`${inputCls} font-mono`} />
          </Field>
          <Field label="Default Wastage (%)">
            <input disabled={!perms.canEditSettings} type="number" min="0" max="50" value={form.defaultWastagePct} onChange={(e) => setForm({ ...form, defaultWastagePct: Number(e.target.value) })} className={`${inputCls} font-mono`} />
          </Field>
          <Field label="Single-Side Rate (₹)">
            <input disabled={!perms.canEditSettings} type="number" min="0" value={form.singleSidePrintRate} onChange={(e) => setForm({ ...form, singleSidePrintRate: Number(e.target.value) })} className={`${inputCls} font-mono`} />
          </Field>
          <Field label="Double-Side Rate (₹)">
            <input disabled={!perms.canEditSettings} type="number" min="0" value={form.doubleSidePrintRate} onChange={(e) => setForm({ ...form, doubleSidePrintRate: Number(e.target.value) })} className={`${inputCls} font-mono`} />
          </Field>
        </div>
      </SectionCard>

      <SectionCard title="Custom Paper & Operational Options" subtitle="Add custom categories, GSM weights, paper sizes, finishing services, expense categories, and payment modes.">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <TaxonomyEditor title="Paper Categories" items={form.paperCategories} disabled={!perms.canEditSettings} onChange={(v) => setForm({ ...form, paperCategories: v })} />
          <TaxonomyEditor title="Paper GSM Options" items={form.gsmOptions} disabled={!perms.canEditSettings} onChange={(v) => setForm({ ...form, gsmOptions: v })} />
          <TaxonomyEditor title="Paper Sizes" items={form.paperSizes} disabled={!perms.canEditSettings} onChange={(v) => setForm({ ...form, paperSizes: v })} />
          <TaxonomyEditor title="Finishing Services" items={form.finishingServices} disabled={!perms.canEditSettings} onChange={(v) => setForm({ ...form, finishingServices: v })} />
          <TaxonomyEditor title="Expense Categories" items={form.expenseCategories} disabled={!perms.canEditSettings} onChange={(v) => setForm({ ...form, expenseCategories: v })} />
          <TaxonomyEditor title="Payment Modes" items={form.paymentModes} disabled={!perms.canEditSettings} onChange={(v) => setForm({ ...form, paymentModes: v })} />
        </div>
      </SectionCard>

      <SectionCard title="Database Backup, Restore & Sample Data" subtitle="Export a complete JSON snapshot of your shop ERP data or restore from a previous backup.">
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={handleBackup} disabled={busyBackup} className={btnSecondaryCls}>
            <Download className="w-3.5 h-3.5" />
            Export Full Backup (JSON)
          </button>
          {perms.canEditSettings && (
            <>
              <input ref={fileRef} type="file" accept="application/json" onChange={handleRestore} className="hidden" />
              <button type="button" onClick={() => fileRef.current?.click()} disabled={busyBackup} className={btnSecondaryCls}>
                <Upload className="w-3.5 h-3.5" />
                Restore Backup (JSON)
              </button>
              <button
                type="button"
                disabled={busyBackup}
                onClick={async () => {
                  setBusyBackup(true);
                  try {
                    await loadSampleShopData(settings);
                    notify('Sample shop dataset loaded.');
                  } catch (err) {
                    notify(err instanceof Error ? err.message : 'Sample load failed.', 'error');
                  } finally {
                    setBusyBackup(false);
                  }
                }}
                className={btnSecondaryCls}
              >
                <Database className="w-3.5 h-3.5" />
                Load Sample Shop Data
              </button>
            </>
          )}
        </div>
      </SectionCard>

      {perms.canEditSettings && (
        <SectionCard
          title="Deployment Environment Template"
          subtitle="Download a blank .env file listing all required and optional environment variable keys (without any embedded credentials). Paste your values from firebase-applet-config.json before deploying to Hostinger."
        >
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                downloadTextFile(ENV_FILE_TEMPLATE, '.env');
                notify('Blank .env template downloaded. Fill in values from firebase-applet-config.json before deploying.');
              }}
              className={btnSecondaryCls}
            >
              <Download className="w-3.5 h-3.5" />
              Download .env Template
            </button>
          </div>
        </SectionCard>
      )}
    </form>
  );
};
