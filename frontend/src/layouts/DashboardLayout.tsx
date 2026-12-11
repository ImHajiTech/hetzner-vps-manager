import React, { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  Activity, ArrowUpCircle, Cloud, KeyRound, LayoutDashboard, LogOut,
  Menu, PlusCircle, Server, Settings, Shield, ShieldAlert, WalletCards, X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useSettings } from '../hooks/useSettings';

const NAV_ITEMS = [
  { to: '/', label: 'داشبورد', icon: LayoutDashboard, end: true },
  { to: '/servers', label: 'سرورها (VPS)', icon: Server },
  { to: '/create-vps', label: 'ایجاد سرور جدید', icon: PlusCircle },
  { to: '/accounts', label: 'حساب‌های هتزنر', icon: WalletCards },
  { to: '/ssh-keys', label: 'کلیدهای SSH', icon: KeyRound },
  { to: '/firewalls', label: 'فایروال‌ها', icon: Shield },
  { to: '/audit-logs', label: 'لاگ فعالیت‌ها', icon: Activity },
  { to: '/settings', label: 'تنظیمات', icon: Settings },
  { to: '/security', label: 'امنیت و 2FA', icon: ShieldAlert },
];

export const DashboardLayout: React.FC = () => {
  const { admin, logout } = useAuth();
  const { settings } = useSettings();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="min-h-screen bg-navy-950 text-slate-100 flex">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 bg-black/60 z-40 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 right-0 z-50 w-68 bg-navy-900 border-l border-slate-800/80 flex flex-col transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800/80">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-500/20">
              <Cloud className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="text-sm font-bold text-white">مدیریت ابری هتزنر</div>
              <div className="text-[11px] text-slate-400 ltr-tech">Hetzner VPS Manager</div>
            </div>
          </div>
          <button className="lg:hidden text-slate-400" onClick={() => setSidebarOpen(false)}>
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                  isActive
                    ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30'
                    : 'text-slate-300 hover:bg-navy-800 hover:text-white border border-transparent'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-800/80 space-y-3">
          {settings.dry_run_mode && (
            <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300">
              حالت آزمایشی (DRY_RUN) فعال است
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">{admin?.display_name}</div>
              <div className="text-[11px] text-slate-400 ltr-tech truncate">@{admin?.username}</div>
            </div>
            <button onClick={logout} title="خروج" className="p-2 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors">
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 px-4 lg:px-8 border-b border-slate-800/80 bg-navy-900/60 backdrop-blur flex items-center justify-between sticky top-0 z-30">
          <button className="lg:hidden p-2 rounded-xl text-slate-300 hover:bg-navy-800" onClick={() => setSidebarOpen(true)}>
            <Menu className="w-5 h-5" />
          </button>
          <div className="text-xs text-slate-400 hidden sm:block">
            اتصال مستقیم به API رسمی Hetzner Cloud v1 — تمامی عملیات با ثبت لاگ امنیتی
          </div>
          <div className="flex items-center gap-3">
            <NavLink to="/create-vps" className="btn-primary py-2 px-3.5 text-xs">
              <PlusCircle className="w-4 h-4" />
              ساخت VPS جدید
            </NavLink>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
