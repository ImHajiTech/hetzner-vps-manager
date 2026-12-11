import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiRequest } from '../services/api';
import { AppSettings } from '../types';
import { useAuth } from './useAuth';

const DEFAULT_SETTINGS: AppSettings = {
  use_jalali_dates: true,
  use_persian_digits: true,
  default_ssh_allowed_cidr: '',
  auto_refresh_seconds: 30,
  show_gross_prices: false,
  dry_run_mode: false,
  app_env: 'production',
};

interface SettingsContextValue {
  settings: AppSettings;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
}

const SettingsContext = createContext<SettingsContextValue>({
  settings: DEFAULT_SETTINGS,
  updateSettings: async () => {},
});

export const SettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { admin } = useAuth();
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    if (!admin) return;
    apiRequest<AppSettings>('/settings')
      .then(setSettings)
      .catch(() => {});
  }, [admin]);

  const updateSettings = async (patch: Partial<AppSettings>) => {
    const updated = await apiRequest<AppSettings>('/settings', { method: 'PUT', body: patch });
    setSettings(updated);
  };

  return <SettingsContext.Provider value={{ settings, updateSettings }}>{children}</SettingsContext.Provider>;
};

export const useSettings = () => useContext(SettingsContext);
