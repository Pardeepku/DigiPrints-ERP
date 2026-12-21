import React, { useState } from 'react';
import { Save, Trash2, Calculator } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { formatCurrency } from '../../lib/defaults';
import { safeSaveDoc, safeDeleteDoc } from '../../lib/erpService';
import {
  MetricTile,
  SectionCard,
  Field,
  inputCls,
  btnPrimaryCls,
  EmptyState,
} from '../ui';

export const CalculatorModule: React.FC = () => {
  const { products, costEstimates, settings, notify, perms } = useERP();

  const [title, setTitle] = useState('500 Sheets Brochure Job');
  const [productId, setProductId] = useState('');
  const [sheets, setSheets] = useState(500);
  const [paperCost, setPaperCost] = useState(1000);
  const [printingCost, setPrintingCost] = useState(500);
  const [inkCost, setInkCost] = useState(0);
  const [designingCost, setDesigningCost] = useState(200);
  const [laminationCost, setLaminationCost] = useState(150);
  const [cuttingCost, setCuttingCost] = useState(0);
  const [labourCost, setLabourCost] = useState(0);
  const [wastageCost, setWastageCost] = useState(0);
  const [otherCost, setOtherCost] = useState(100);
  const [sellingPrice, setSellingPrice] = useState(3000);
  const [saving, setSaving] = useState(false);

  const totalCost =
    Number(paperCost || 0) +
    Number(printingCost || 0) +
    Number(inkCost || 0) +
    Number(designingCost || 0) +
    Number(laminationCost || 0) +
    Number(cuttingCost || 0) +
    Number(labourCost || 0) +
    Number(wastageCost || 0) +
    Number(otherCost || 0);

  const grossProfit = Number(sellingPrice || 0) - totalCost;
  const marginPct = sellingPrice > 0 ? (grossProfit / sellingPrice) * 100 : 0;
  const costPerSheet = sheets > 0 ? totalCost / sheets : 0;

  const selectedProduct = products.find((p) => p.id === productId);

  const handleProductPick = (pid: string) => {
    setProductId(pid);
    const p = products.find((x) => x.id === pid);
    if (!p) return;
    const basePaper = p.purchasePrice * sheets;
    const autoWastage = Math.round((basePaper * (settings.defaultWastagePct || 3)) / 100);
    setPaperCost(Math.round(basePaper));
    setWastageCost(autoWastage);
    setPrintingCost(Math.round(sheets * (settings.singleSidePrintRate || 1)));
    setTitle(`${sheets} Sheets · ${p.name}`);
  };

  const handleSheetsChange = (val: number) => {
    setSheets(val);
    if (selectedProduct) {
      const basePaper = selectedProduct.purchasePrice * val;
      setPaperCost(Math.round(basePaper));
      setWastageCost(Math.round((basePaper * (settings.defaultWastagePct || 3)) / 100));
    }
  };

  const handleSaveEstimate = async () => {
    if (!title.trim() || sheets <= 0) {
      notify('Enter an estimate title and valid sheet count.', 'error');
      return;
    }
    setSaving(true);
    try {
      await safeSaveDoc('cost_estimates', null, {
        title: title.trim(),
        productId: productId || '',
        productName: selectedProduct?.name || '',
        gsm: selectedProduct?.gsm || '',
        size: selectedProduct?.size || '',
        sheets: Number(sheets),
        paperCost: Number(paperCost || 0),
        printingCost: Number(printingCost || 0),
        inkCost: Number(inkCost || 0),
        designingCost: Number(designingCost || 0),
        laminationCost: Number(laminationCost || 0),
        cuttingCost: Number(cuttingCost || 0),
        labourCost: Number(labourCost || 0),
        wastageCost: Number(wastageCost || 0),
        otherCost: Number(otherCost || 0),
        totalCost,
        sellingPrice: Number(sellingPrice || 0),
        grossProfit,
        marginPct: Number(marginPct.toFixed(2)),
      });
      notify('Cost estimate saved.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save estimate.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <MetricTile label="Total Job Cost" value={formatCurrency(totalCost)} hint={`${formatCurrency(costPerSheet)} / sheet`} />
        <MetricTile label="Selling Price" value={formatCurrency(sellingPrice)} tone="accent" />
        <MetricTile label="Gross Profit" value={formatCurrency(grossProfit)} tone={grossProfit >= 0 ? 'positive' : 'danger'} />
        <MetricTile label="Profit Margin" value={`${marginPct.toFixed(1)}%`} tone={marginPct >= 25 ? 'positive' : marginPct >= 0 ? 'warning' : 'danger'} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        <SectionCard title="Cost Breakdown Inputs" subtitle="Configure actual job expenses to find true profit margin." className="lg:col-span-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Job Title" className="sm:col-span-2">
              <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} />
            </Field>
            <Field label="Auto-Fill From Inventory Paper">
              <select value={productId} onChange={(e) => handleProductPick(e.target.value)} className={inputCls}>
                <option value="">Manual cost entry...</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} (Cost: {formatCurrency(p.purchasePrice)}/{p.unit})</option>
                ))}
              </select>
            </Field>
            <Field label="Number of Sheets">
              <input type="number" min="1" value={sheets} onChange={(e) => handleSheetsChange(Number(e.target.value))} className={`${inputCls} font-mono`} />
            </Field>
            <Field label="Paper Cost (₹)">
              <input type="number" min="0" value={paperCost} onChange={(e) => setPaperCost(Number(e.target.value))} className={`${inputCls} font-mono`} />
            </Field>
            <Field label="Printing Cost (₹)">
              <input type="number" min="0" value={printingCost} onChange={(e) => setPrintingCost(Number(e.target.value))} className={`${inputCls} font-mono`} />
            </Field>
            <Field label="Ink / Toner Cost (₹)">
              <input type="number" min="0" value={inkCost} onChange={(e) => setInkCost(Number(e.target.value))} className={`${inputCls} font-mono`} />
            </Field>
            <Field label="Designing Cost (₹)">
              <input type="number" min="0" value={designingCost} onChange={(e) => setDesigningCost(Number(e.target.value))} className={`${inputCls} font-mono`} />
            </Field>
            <Field label="Lamination Cost (₹)">
              <input type="number" min="0" value={laminationCost} onChange={(e) => setLaminationCost(Number(e.target.value))} className={`${inputCls} font-mono`} />
            </Field>
            <Field label="Cutting Cost (₹)">
              <input type="number" min="0" value={cuttingCost} onChange={(e) => setCuttingCost(Number(e.target.value))} className={`${inputCls} font-mono`} />
            </Field>
            <Field label="Labour Cost (₹)">
              <input type="number" min="0" value={labourCost} onChange={(e) => setLabourCost(Number(e.target.value))} className={`${inputCls} font-mono`} />
            </Field>
            <Field label="Wastage Cost (₹)">
              <input type="number" min="0" value={wastageCost} onChange={(e) => setWastageCost(Number(e.target.value))} className={`${inputCls} font-mono`} />
            </Field>
            <Field label="Other Expenses (₹)">
              <input type="number" min="0" value={otherCost} onChange={(e) => setOtherCost(Number(e.target.value))} className={`${inputCls} font-mono`} />
            </Field>
            <Field label="Quoted Selling Price (₹)" required>
              <input type="number" min="0" value={sellingPrice} onChange={(e) => setSellingPrice(Number(e.target.value))} className={`${inputCls} font-mono font-semibold border-blue-400`} />
            </Field>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 flex justify-end">
            <button onClick={handleSaveEstimate} disabled={saving} className={btnPrimaryCls}>
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Calculation'}
            </button>
          </div>
        </SectionCard>

        <SectionCard title="Summary Statement" subtitle="Gross Profit = Selling Price - Total Job Cost">
          <div className="space-y-2.5 text-xs">
            {[
              ['Paper Cost', paperCost],
              ['Printing Cost', printingCost],
              ['Ink / Toner Cost', inkCost],
              ['Designing Cost', designingCost],
              ['Lamination Cost', laminationCost],
              ['Cutting Cost', cuttingCost],
              ['Labour Cost', labourCost],
              ['Wastage Cost', wastageCost],
              ['Other Expenses', otherCost],
            ]
              .filter(([, v]) => Number(v) > 0)
              .map(([label, v]) => (
                <div key={String(label)} className="flex justify-between">
                  <span className="text-slate-600">{label}</span>
                  <span className="font-mono tabular-nums">{formatCurrency(Number(v))}</span>
                </div>
              ))}
            <div className="flex justify-between pt-2.5 border-t border-slate-200 font-semibold text-slate-900">
              <span>Total Job Cost</span>
              <span className="font-mono tabular-nums">{formatCurrency(totalCost)}</span>
            </div>
            <div className="flex justify-between font-medium text-blue-700">
              <span>Selling Price</span>
              <span className="font-mono tabular-nums">{formatCurrency(sellingPrice)}</span>
            </div>
            <div className={`flex justify-between pt-2.5 border-t border-slate-200 text-sm font-bold ${grossProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
              <span>Gross Profit</span>
              <span className="font-mono tabular-nums">{formatCurrency(grossProfit)}</span>
            </div>
            <div className="flex justify-between text-slate-500">
              <span>Margin %</span>
              <span className="font-mono tabular-nums">{marginPct.toFixed(2)}%</span>
            </div>
          </div>
        </SectionCard>
      </div>

      <SectionCard title="Saved Cost Estimates" subtitle="Reference past job profitability calculations">
        {costEstimates.length === 0 ? (
          <EmptyState title="No saved estimates" description="Save any cost calculation above to compare job margins later." />
        ) : (
          <div className="overflow-x-auto -mx-5 px-5">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-left">
                  <th className="py-2 pr-3">Job Title</th>
                  <th className="py-2 pr-3 text-right">Sheets</th>
                  <th className="py-2 pr-3 text-right">Total Cost</th>
                  <th className="py-2 pr-3 text-right">Selling Price</th>
                  <th className="py-2 pr-3 text-right">Profit</th>
                  <th className="py-2 pr-3 text-right">Margin</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {costEstimates.map((e) => (
                  <tr key={e.id}>
                    <td className="py-2 pr-3 font-medium text-slate-900 inline-flex items-center gap-1.5">
                      <Calculator className="w-3.5 h-3.5 text-slate-400" />
                      {e.title}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums">{e.sheets}</td>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums">{formatCurrency(e.totalCost)}</td>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums">{formatCurrency(e.sellingPrice)}</td>
                    <td className={`py-2 pr-3 text-right font-mono tabular-nums font-semibold ${e.grossProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>{formatCurrency(e.grossProfit)}</td>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums">{e.marginPct.toFixed(1)}%</td>
                    <td className="py-2 text-right">
                      {perms.canDelete && (
                        <button
                          onClick={async () => {
                            await safeDeleteDoc('cost_estimates', e.id);
                            notify('Estimate removed.');
                          }}
                          className="text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
};
