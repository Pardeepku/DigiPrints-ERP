import React, { useState } from 'react';
import { Printer, ShieldCheck, Layers, Receipt, Eye, EyeOff, Lock, User } from 'lucide-react';
import { useERP } from '../context/ERPContext';
import { inputCls } from './ui';

export const LoginView: React.FC = () => {
  const { signInWithUserId } = useERP();
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const cleanId = userId.trim();
    if (!cleanId) {
      setErrorMsg('Please enter your User ID.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }
    setSubmitting(true);
    try {
      await signInWithUserId(cleanId, password);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid User ID or password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 grid grid-cols-1 lg:grid-cols-2 items-stretch">
      <div className="flex flex-col justify-between p-8 sm:p-12 lg:p-16 bg-white border-b lg:border-b-0 lg:border-r border-slate-200">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-700 text-white flex items-center justify-center">
            <Printer className="w-4 h-4" />
          </div>
          <span className="text-base font-bold text-slate-900 tracking-tight">Digi Prints ERP</span>
        </div>

        <div className="max-w-md my-10 w-full">
          <p className="text-xs font-medium text-blue-700 mb-2">Digi Prints · Digital & Commercial Printing</p>
          <h1 className="text-3xl font-bold text-slate-900 tracking-tight leading-tight">
            Sign in to Digi Prints ERP
          </h1>
          <p className="text-sm text-slate-600 mt-2">
            Enter your User ID and password to access orders, paper inventory, production, and billing.
          </p>

          <form onSubmit={handleSubmit} className="mt-7 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">User ID</label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userId}
                  onChange={(e) => setUserId(e.target.value)}
                  placeholder="admin"
                  autoComplete="username"
                  className={`${inputCls} pl-9`}
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type={showPwd ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  autoComplete="current-password"
                  className={`${inputCls} pl-9 pr-10`}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                  aria-label={showPwd ? 'Hide password' : 'Show password'}
                >
                  {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800 leading-relaxed">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors disabled:opacity-60"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <p className="text-xs text-slate-500 mt-4">
            Staff accounts are created directly by the Super Admin under <span className="font-medium text-slate-700">Employees</span>.
          </p>

          <div className="mt-8 pt-6 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <Layers className="w-4 h-4 text-slate-700 mb-1.5" />
              <p className="font-semibold text-slate-900">Paper & Stock Sync</p>
              <p className="text-slate-500 mt-0.5">Auto-deduct GSM sheets & wastage.</p>
            </div>
            <div>
              <Receipt className="w-4 h-4 text-slate-700 mb-1.5" />
              <p className="font-semibold text-slate-900">GST & Ledgers</p>
              <p className="text-slate-500 mt-0.5">Invoices, payments & P&L reports.</p>
            </div>
            <div>
              <ShieldCheck className="w-4 h-4 text-slate-700 mb-1.5" />
              <p className="font-semibold text-slate-900">Role-Based Access</p>
              <p className="text-slate-500 mt-0.5">Admin, Sales, Press & Accounts.</p>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-400">
          Digi Prints · Digi Prints ERP · Persistent cloud database across desktop, tablet, and mobile.
        </p>
      </div>

      <div className="relative hidden lg:block bg-slate-900 overflow-hidden">
        <img
          src="/src/assets/images/print_studio_hero_1797857950843.jpg"
          alt="Digi Prints commercial digital printing press studio with neat paper stacks"
          className="w-full h-full object-cover opacity-90"
          referrerPolicy="no-referrer"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-900/20 to-transparent" />
        <div className="absolute bottom-10 left-10 right-10 text-white">
          <p className="text-xs font-mono text-blue-300">Digi Prints ERP</p>
          <p className="text-xl font-semibold mt-1 leading-snug max-w-md">
            Quotation → Job Order → Press Production → Finishing → Delivery → GST Billing
          </p>
        </div>
      </div>
    </div>
  );
};
