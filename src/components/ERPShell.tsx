import React, { useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  Truck,
  Layers,
  Warehouse,
  FileText,
  ClipboardList,
  Printer,
  Receipt,
  ShoppingCart,
  CreditCard,
  Wallet,
  Calculator,
  UserCog,
  BarChart3,
  Settings,
  Menu,
  X,
  Bell,
  LogOut,
  CheckCheck,
} from 'lucide-react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useERP } from '../context/ERPContext';
import { ModuleKey } from '../types/erp';
import { DashboardModule } from './modules/DashboardModule';
import { CustomersModule } from './modules/CustomersModule';
import { VendorsModule } from './modules/VendorsModule';
import { ProductsModule } from './modules/ProductsModule';
import { InventoryModule } from './modules/InventoryModule';
import { QuotationsModule } from './modules/QuotationsModule';
import { JobOrdersModule } from './modules/JobOrdersModule';
import { ProductionModule } from './modules/ProductionModule';
import { InvoicesModule } from './modules/InvoicesModule';
import { PurchasesModule } from './modules/PurchasesModule';
import { PaymentsModule } from './modules/PaymentsModule';
import { ExpensesModule } from './modules/ExpensesModule';
import { CalculatorModule } from './modules/CalculatorModule';
import { EmployeesModule } from './modules/EmployeesModule';
import { ReportsModule } from './modules/ReportsModule';
import { SettingsModule } from './modules/SettingsModule';
import { ToastContainer } from './ui';

const NAV_ITEMS: { key: ModuleKey; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'customers', label: 'Customers', icon: Users },
  { key: 'vendors', label: 'Vendors', icon: Truck },
  { key: 'products', label: 'Products & Paper', icon: Layers },
  { key: 'inventory', label: 'Inventory', icon: Warehouse },
  { key: 'quotations', label: 'Quotations', icon: FileText },
  { key: 'job_orders', label: 'Job Orders', icon: ClipboardList },
  { key: 'production', label: 'Production', icon: Printer },
  { key: 'invoices', label: 'Sales & Invoices', icon: Receipt },
  { key: 'purchases', label: 'Purchases', icon: ShoppingCart },
  { key: 'payments', label: 'Payments', icon: CreditCard },
  { key: 'expenses', label: 'Expenses', icon: Wallet },
  { key: 'calculator', label: 'Cost Calculator', icon: Calculator },
  { key: 'employees', label: 'Employees', icon: UserCog },
  { key: 'reports', label: 'Reports', icon: BarChart3 },
  { key: 'settings', label: 'Settings', icon: Settings },
];

export const ERPShell: React.FC = () => {
  const {
    profile,
    settings,
    activeModule,
    setActiveModule,
    canAccessModule,
    logout,
    notifications,
    toasts,
    dismissToast,
  } = useERP();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const allowedNav = useMemo(
    () => NAV_ITEMS.filter((item) => canAccessModule(item.key)),
    [canAccessModule]
  );

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const currentMeta = NAV_ITEMS.find((n) => n.key === activeModule) || NAV_ITEMS[0];

  const markRead = async (id: string) => {
    try {
      await updateDoc(doc(db, 'notifications', id), { read: true });
    } catch {
      // Viewer role cannot mark read
    }
  };

  const markAllRead = async () => {
    const unread = notifications.filter((n) => !n.read).slice(0, 20);
    await Promise.all(unread.map((n) => markRead(n.id)));
  };

  const renderModule = () => {
    switch (activeModule) {
      case 'dashboard':
        return <DashboardModule />;
      case 'customers':
        return <CustomersModule />;
      case 'vendors':
        return <VendorsModule />;
      case 'products':
        return <ProductsModule />;
      case 'inventory':
        return <InventoryModule />;
      case 'quotations':
        return <QuotationsModule />;
      case 'job_orders':
        return <JobOrdersModule />;
      case 'production':
        return <ProductionModule />;
      case 'invoices':
        return <InvoicesModule />;
      case 'purchases':
        return <PurchasesModule />;
      case 'payments':
        return <PaymentsModule />;
      case 'expenses':
        return <ExpensesModule />;
      case 'calculator':
        return <CalculatorModule />;
      case 'employees':
        return <EmployeesModule />;
      case 'reports':
        return <ReportsModule />;
      case 'settings':
        return <SettingsModule />;
      default:
        return <DashboardModule />;
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-slate-900 text-slate-200 select-none">
      <div className="h-14 px-4 flex items-center justify-between border-b border-slate-800 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-md bg-blue-600 text-white flex items-center justify-center shrink-0">
            <Printer className="w-4 h-4" />
          </div>
          <span className="text-sm font-bold text-white truncate">Digi Prints ERP</span>
        </div>
        <button
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1 text-slate-400 hover:text-white"
          aria-label="Close sidebar"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-0.5">
        {allowedNav.map((item) => {
          const Icon = item.icon;
          const active = activeModule === item.key;
          return (
            <button
              key={item.key}
              onClick={() => {
                setActiveModule(item.key);
                setSidebarOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                active
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0 opacity-90" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-800 shrink-0">
        <div className="px-2 py-1.5">
          <p className="text-xs font-semibold text-white truncate">{profile?.displayName}</p>
          <p className="text-[11px] text-slate-400 truncate">{profile?.role}</p>
        </div>
        <button
          onClick={logout}
          className="mt-1 w-full flex items-center gap-2 px-2.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white rounded-lg transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen no-print">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="w-64 max-w-[82vw] h-full shadow-xl">{sidebarContent}</div>
          <div className="flex-1 bg-slate-900/50" onClick={() => setSidebarOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 -ml-1.5 text-slate-600 hover:bg-slate-100 rounded-lg"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base font-semibold text-slate-900 truncate">{currentMeta.label}</h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="relative">
              <button
                onClick={() => setNotifOpen((v) => !v)}
                className="relative p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setNotifOpen(false)} />
                  <div className="absolute right-0 mt-2 w-80 max-w-[90vw] bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden">
                    <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-900">Notifications</span>
                      {unreadCount > 0 && (
                        <button
                          onClick={markAllRead}
                          className="inline-flex items-center gap-1 text-[11px] text-blue-700 hover:underline"
                        >
                          <CheckCheck className="w-3 h-3" />
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                      {notifications.length === 0 ? (
                        <p className="py-8 text-center text-xs text-slate-400">No alerts yet.</p>
                      ) : (
                        notifications.slice(0, 15).map((n) => (
                          <button
                            key={n.id}
                            onClick={() => {
                              markRead(n.id);
                              if (n.refModule) setActiveModule(n.refModule as ModuleKey);
                              setNotifOpen(false);
                            }}
                            className={`w-full text-left px-4 py-2.5 hover:bg-slate-50 transition-colors ${
                              n.read ? 'opacity-65' : 'bg-blue-50/30'
                            }`}
                          >
                            <p className="text-xs font-semibold text-slate-900">{n.title}</p>
                            <p className="text-[11px] text-slate-600 mt-0.5 line-clamp-2">{n.message}</p>
                            <p className="text-[10px] font-mono text-slate-400 mt-1">
                              {n.createdAt.replace('T', ' ').slice(0, 16)}
                            </p>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            <span className="hidden sm:inline text-xs text-slate-500 whitespace-nowrap">
              {profile?.displayName} · {profile?.role}
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {renderModule()}
        </main>
      </div>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
};
