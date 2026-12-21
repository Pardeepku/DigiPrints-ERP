import React from 'react';
import { Printer, X, Share2 } from 'lucide-react';
import { BusinessSettings } from '../types/erp';
import { safePhoneForWhatsApp } from '../lib/defaults';

interface PrintModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  settings: BusinessSettings;
  whatsappPhone?: string;
  whatsappMessage?: string;
  children: React.ReactNode;
}

export const PrintModal: React.FC<PrintModalProps> = ({
  open,
  onClose,
  title,
  settings,
  whatsappPhone,
  whatsappMessage,
  children,
}) => {
  if (!open) return null;

  const waDigits = safePhoneForWhatsApp(whatsappPhone);
  const waHref = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(whatsappMessage || '')}`
    : whatsappMessage
    ? `https://wa.me/?text=${encodeURIComponent(whatsappMessage)}`
    : '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 print:p-0 print:bg-white print:static print:block">
      <div className="w-full max-w-3xl max-h-[94vh] flex flex-col bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden print-surface print:max-h-none print:overflow-visible">
        <div className="flex items-center justify-between px-6 py-3.5 border-b border-slate-200 bg-slate-50 no-print">
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          <div className="flex items-center gap-2">
            {waHref && (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg"
              >
                <Share2 className="w-3.5 h-3.5" />
                WhatsApp
              </a>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-lg"
              aria-label="Close preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-8 print:p-4 text-slate-900 bg-white">
          <div className="flex items-start justify-between border-b border-slate-300 pb-4 mb-6">
            <div>
              <h1 className="text-xl font-bold text-slate-900">{settings.businessName}</h1>
              <p className="text-xs text-slate-600 mt-1 max-w-sm">{settings.address}</p>
              <p className="text-xs text-slate-600 mt-0.5">
                {settings.mobile} · {settings.email}
              </p>
              {settings.gstNumber && (
                <p className="text-xs font-mono text-slate-700 mt-1">GSTIN: {settings.gstNumber}</p>
              )}
            </div>
            <div className="text-right">
              <p className="text-sm font-bold text-blue-800">{title}</p>
            </div>
          </div>

          {children}

          {settings.bankDetails && (
            <div className="mt-8 pt-4 border-t border-slate-200 text-xs text-slate-600 flex flex-wrap justify-between gap-4">
              <div>
                <p className="font-semibold text-slate-800">Bank Details</p>
                <p className="mt-0.5 font-mono">{settings.bankDetails}</p>
              </div>
              <div className="text-right">
                <p className="font-semibold text-slate-800">For {settings.businessName}</p>
                <p className="mt-6 text-slate-400">Authorized Signatory</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
