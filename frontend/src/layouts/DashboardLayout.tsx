import React, { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  Activity, Cloud, KeyRound, LayoutDashboard, LogOut,
  Menu, PlusCircle, Server, Settings, Shield, ShieldAlert, Users, WalletCards, X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useSettings } from '../hooks/useSettings';
import { useI18n } from '../i18n/useI18n';
import { LanguageSwitcher } from '../components/LanguageSwitcher';

interface NavEntry {
  to: string;
  key: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
  perm?: string;
  superuserOnly?: boolean;
}

const NAV_ITEMS: NavEntry[] = [
  { to: '/', key: 'nav.dashboard', icon: LayoutDashboard, end: true },
  { to: '/servers', key: 'nav.servers', icon: Server, perm: 'servers.view' },
  { to: '/create-vps', key: 'nav.createVps', icon: PlusCircle, perm: 'servers.create' },
  { to: '/accounts', key: 'nav.accounts', icon: WalletCards, perm: 'accounts.manage' },
  { to: '/ssh-keys', key: 'nav.sshKeys', icon: KeyRound, perm: 'ssh_keys.manage' },
  { to: '/firewalls', key: 'nav.firewalls', icon: Shield, perm: 'firewalls.manage' },
  { to: '/audit-logs', key: 'nav.auditLogs', icon: Activity, perm: 'audit.view' },
  { to: '/admins', key: 'nav.admins', icon: Users, superuserOnly: true },
  { to: '/settings', key: 'nav.settings', icon: Settings, perm: 'settings.manage' },
  { to: '/security', key: 'nav.security', icon: ShieldAlert },
];

export const DashboardLayout: React.FC = () => {
  const { admin, isSuperuser, hasPermission, logout } = useAuth();
  const { settings } = useSettings();
  const { t, isRtl } = useI18n();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const visibleNav = NAV_ITEMS.filter((item) => {
    if (item.superuserOnly) return isSuperuser;
    if (item.perm) return hasPermission(item.perm);
    return true;
  });

  const sidePosClass = isRtl
    ? `right-0 border-l ${sidebarOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'}`
    : `left-0 border-r ${sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`;

  return (
    <div className="min-h-screen bg-navy-950 text-slate-100 flex">
      {sidebarOpen && (
        <div className="fixed inset-0 bg-black/60 z-40 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      <aside
        className={`fixed lg:static inset-y-0 z-50 w-68 bg-navy-900 border-slate-800/80 flex flex-col transition-transform duration-200 ${sidePosClass}`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800/80">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-500/20">
              <Cloud className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="text-sm font-bold text-white">{t('app.title')}</div>
              <div className="text-[11px] text-slate-400 ltr-tech">{t('app.subtitle')}</div>
            </div>
          </div>
          <button className="lg:hidden text-slate-400" onClick={() => setSidebarOpen(false)}>
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {visibleNav.map(({ to, key, icon: Icon, end }) => (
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
              <span>{t(key)}</span>
            </NavLink>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-800/80 space-y-3">
          {settings.dry_run_mode && (
            <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300">
              {t('app.dryRunBanner')}
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">{admin?.display_name}</div>
              <div className="text-[11px] text-slate-400 ltr-tech truncate">@{admin?.username}</div>
            </div>
            <button onClick={logout} title={t('nav.logout')} className="p-2 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors">
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 px-4 lg:px-8 border-b border-slate-800/80 bg-navy-900/60 backdrop-blur flex items-center justify-between gap-3 sticky top-0 z-30">
          <button className="lg:hidden p-2 rounded-xl text-slate-300 hover:bg-navy-800" onClick={() => setSidebarOpen(true)}>
            <Menu className="w-5 h-5" />
          </button>
          <div className="text-xs text-slate-400 hidden md:block truncate">
            {t('app.headerNote')}
          </div>
          <div className="flex items-center gap-2.5">
            <LanguageSwitcher compact />
            {hasPermission('servers.create') && (
              <NavLink to="/create-vps" className="btn-primary py-2 px-3.5 text-xs">
                <PlusCircle className="w-4 h-4" />
                {t('nav.newVpsBtn')}
              </NavLink>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
