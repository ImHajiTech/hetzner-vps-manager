import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { I18nProvider, useI18n } from './i18n/useI18n';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { SettingsProvider } from './hooks/useSettings';
import { DashboardLayout } from './layouts/DashboardLayout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { ServersPage } from './pages/ServersPage';
import { CreateVpsPage } from './pages/CreateVpsPage';
import { ServerDetailPage } from './pages/ServerDetailPage';
import { UpgradeServerPage } from './pages/UpgradeServerPage';
import { AccountsPage } from './pages/AccountsPage';
import { SshKeysPage } from './pages/SshKeysPage';
import { FirewallsPage } from './pages/FirewallsPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { AdminsPage } from './pages/AdminsPage';
import { SettingsPage } from './pages/SettingsPage';
import { SecuritySettingsPage } from './pages/SecuritySettingsPage';

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { admin, loading } = useAuth();
  const { t } = useI18n();
  if (loading) {
    return <div className="min-h-screen bg-navy-950 flex items-center justify-center text-sm text-slate-400">{t('app.checkingSession')}</div>;
  }
  if (!admin) return <Navigate to="/login" replace />;
  return <>{children}</>;
};

export const App: React.FC = () => {
  return (
    <I18nProvider>
      <BrowserRouter>
        <AuthProvider>
          <SettingsProvider>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route
                path="/"
                element={
                  <ProtectedRoute>
                    <DashboardLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<DashboardPage />} />
                <Route path="servers" element={<ServersPage />} />
                <Route path="create-vps" element={<CreateVpsPage />} />
                <Route path="servers/:accountId/:serverId" element={<ServerDetailPage />} />
                <Route path="servers/:accountId/:serverId/upgrade" element={<UpgradeServerPage />} />
                <Route path="accounts" element={<AccountsPage />} />
                <Route path="ssh-keys" element={<SshKeysPage />} />
                <Route path="firewalls" element={<FirewallsPage />} />
                <Route path="audit-logs" element={<AuditLogsPage />} />
                <Route path="admins" element={<AdminsPage />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="security" element={<SecuritySettingsPage />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </SettingsProvider>
        </AuthProvider>
      </BrowserRouter>
    </I18nProvider>
  );
};

export default App;
