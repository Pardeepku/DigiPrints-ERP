import React, { ReactNode } from 'react';
import { X, AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { ToastMessage } from '../context/ERPContext';

export const SectionCard: React.FC<{
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}> = ({ title, subtitle, action, children, className = '' }) => (
  <div className={`bg-white border border-slate-200 rounded-xl ${className}`}>
    {(title || action) && (
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
        <div>
          {title && <h3 className="text-sm font-semibold text-slate-900">{title}</h3>}
          {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
        {action && <div className="flex items-center gap-2 shrink-0">{action}</div>}
      </div>
    )}
    <div className="p-5">{children}</div>
  </div>
);

export const MetricTile: React.FC<{
  label: string;
  value: string;
  hint?: string;
  tone?: 'default' | 'positive' | 'warning' | 'danger' | 'accent';
  onClick?: () => void;
}> = ({ label, value, hint, tone = 'default', onClick }) => {
  const toneClass = {
    default: 'text-slate-900',
    positive: 'text-emerald-700',
    warning: 'text-amber-700',
    danger: 'text-red-700',
    accent: 'text-blue-700',
  }[tone];

  return (
    <div
      onClick={onClick}
      className={`bg-white border border-slate-200 rounded-xl px-4 py-3.5 transition-colors ${
        onClick ? 'hover:border-slate-300 cursor-pointer' : ''
      }`}
    >
      <p className="text-xs font-medium text-slate-500 truncate">{label}</p>
      <p className={`text-xl font-bold font-mono tabular-nums mt-1 ${toneClass}`}>{value}</p>
      {hint && <p className="text-xs text-slate-400 mt-1 truncate">{hint}</p>}
    </div>
  );
};

export const StatusLabel: React.FC<{ status: string }> = ({ status }) => {
  let color = 'text-slate-700';
  if (
    ['Paid', 'Delivered', 'Completed', 'Accepted', 'Received', 'Active', 'Ready for Delivery'].includes(status)
  ) {
    color = 'text-emerald-700';
  } else if (
    ['Partially Paid', 'In Progress', 'In Production', 'Finishing', 'Quality Check', 'Design Pending', 'Ordered', 'Sent', 'Maintenance', 'Ready for Printing', 'Low Stock'].includes(status)
  ) {
    color = 'text-amber-700';
  } else if (['Unpaid', 'Cancelled', 'Rejected', 'Returned', 'Inactive', 'Out of Stock'].includes(status)) {
    color = 'text-red-700';
  } else if (['New Job', 'New Order', 'Design Approved', 'Converted'].includes(status)) {
    color = 'text-blue-700';
  }
  return <span className={`text-xs font-medium whitespace-nowrap ${color}`}>{status}</span>;
};

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  children: ReactNode;
}> = ({ open, onClose, title, subtitle, size = 'lg', children }) => {
  if (!open) return null;
  const maxW = {
    sm: 'max-w-md',
    md: 'max-w-xl',
    lg: 'max-w-3xl',
    xl: 'max-w-5xl',
  }[size];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 no-print">
      <div
        className={`w-full ${maxW} max-h-[92vh] flex flex-col bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden`}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 bg-slate-50/70">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{title}</h2>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-6">{children}</div>
      </div>
    </div>
  );
};

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ open, title, message, confirmLabel = 'Confirm', danger = false, onConfirm, onCancel }) => (
  <Modal open={open} onClose={onCancel} title={title} size="sm">
    <p className="text-sm text-slate-600 mb-6">{message}</p>
    <div className="flex items-center justify-end gap-2">
      <button
        type="button"
        onClick={onCancel}
        className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
      >
        Cancel
      </button>
      <button
        type="button"
        onClick={onConfirm}
        className={`px-4 py-2 text-sm font-medium text-white rounded-lg ${
          danger ? 'bg-red-700 hover:bg-red-800' : 'bg-blue-700 hover:bg-blue-800'
        }`}
      >
        {confirmLabel}
      </button>
    </div>
  </Modal>
);

export const Field: React.FC<{
  label: string;
  required?: boolean;
  hint?: string;
  children: ReactNode;
  className?: string;
}> = ({ label, required, hint, children, className = '' }) => (
  <div className={className}>
    <label className="block text-xs font-medium text-slate-700 mb-1">
      {label}
      {required && <span className="text-red-600 ml-0.5">*</span>}
    </label>
    {children}
    {hint && <p className="text-[11px] text-slate-400 mt-1">{hint}</p>}
  </div>
);

export const inputCls =
  'w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-colors';

export const btnPrimaryCls =
  'inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50';

export const btnSecondaryCls =
  'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50';

export const EmptyState: React.FC<{
  title: string;
  description: string;
  action?: ReactNode;
}> = ({ title, description, action }) => (
  <div className="py-12 px-6 text-center">
    <p className="text-sm font-semibold text-slate-800">{title}</p>
    <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">{description}</p>
    {action && <div className="mt-4 flex justify-center">{action}</div>}
  </div>
);

export const ToastContainer: React.FC<{
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm w-full no-print">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`flex items-start gap-2.5 px-4 py-3 rounded-lg border shadow-md bg-white text-sm ${
            t.type === 'error'
              ? 'border-red-200 text-red-900'
              : t.type === 'info'
              ? 'border-blue-200 text-slate-900'
              : 'border-emerald-200 text-slate-900'
          }`}
        >
          {t.type === 'error' ? (
            <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
          ) : t.type === 'info' ? (
            <Info className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
          )}
          <span className="flex-1 text-xs leading-relaxed">{t.message}</span>
          <button
            onClick={() => onDismiss(t.id)}
            className="text-slate-400 hover:text-slate-700"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};
