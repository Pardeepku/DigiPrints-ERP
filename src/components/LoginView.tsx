import React, { useState } from 'react';
import { Printer, ShieldCheck, Layers, Receipt, Eye, EyeOff, Lock, User } from 'lucide-react';
import { useERP } from '../context/ERPContext';
import { inputCls } from './ui';

export const LoginView: React.FC = () => {
  const { signInWithUserId, registerWithUserId, signInWithGoogle } = useERP();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setGoogleSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setGoogleSubmitting(false);
    }
  };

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
      if (mode === 'login') {
        await signInWithUserId(cleanId, password);
      } else {
        await registerWithUserId(cleanId, password, fullName.trim() || cleanId);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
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
            {mode === 'login' ? 'Sign in to Digi Prints ERP' : 'Create ERP Account'}
          </h1>
          <p className="text-sm text-slate-600 mt-2">
            {mode === 'login'
              ? 'Enter your User ID and password to access orders, paper inventory, production, and billing.'
              : 'Use User ID "admin" to claim the initial Super Admin account, or create a staff account for Admin approval.'}
          </p>

          <div className="mt-6 flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg('');
              }}
              className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors ${
                mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErrorMsg('');
              }}
              className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors ${
                mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Pardeep Saini"
                  className={inputCls}
                  required
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">User ID</label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userId}
                  onChange={(e) => setUserId(e.target.value)}
                  placeholder={mode === 'register' ? 'admin' : 'Enter User ID (e.g. admin)'}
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
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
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
              disabled={submitting || googleSubmitting}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors disabled:opacity-60"
            >
              {submitting
                ? mode === 'login'
                  ? 'Signing in...'
                  : 'Creating account...'
                : mode === 'login'
                ? 'Sign In'
                : 'Create Account'}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3">
            <div className="flex-1 h-px bg-slate-200" />
            <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">or</span>
            <div className="flex-1 h-px bg-slate-200" />
          </div>

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={submitting || googleSubmitting}
            className="w-full py-2.5 px-4 text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors flex items-center justify-center gap-2.5 disabled:opacity-60"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
              />
            </svg>
            {googleSubmitting ? 'Connecting to Google...' : 'Continue with Google'}
          </button>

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
