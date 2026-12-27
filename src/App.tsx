/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ERPProvider, useERP } from './context/ERPContext';
import { LoginView } from './components/LoginView';
import { ERPShell } from './components/ERPShell';

const AppContent: React.FC = () => {
  const { authReady, firebaseUser, profile, logout } = useERP();

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="w-7 h-7 border-2 border-blue-700 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs text-slate-500 mt-3">Loading Digi Prints ERP...</p>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    return <LoginView />;
  }

  if (!profile.active) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8 text-center">
          <h2 className="text-lg font-semibold text-slate-900">Account Pending Approval</h2>
          <p className="text-sm text-slate-600 mt-2">
            Your account (<span className="font-mono font-medium">{profile.email}</span>) has been created for Digi Prints ERP, but it has not been activated yet.
          </p>
          <p className="text-xs text-slate-500 mt-3 leading-relaxed">
            If you are the shop owner, click <span className="font-semibold text-slate-700">Sign Out</span> and create/sign in with User ID <span className="font-mono font-semibold text-slate-700">admin</span> (the Super Admin account), then go to <span className="font-semibold text-slate-700">Employees → User Roles &amp; Access</span> to approve and assign a role to this account.
          </p>
          <button
            onClick={logout}
            className="mt-6 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return <ERPShell />;
};

export default function App() {
  return (
    <ErrorBoundary>
      <ERPProvider>
        <AppContent />
      </ERPProvider>
    </ErrorBoundary>
  );
}
