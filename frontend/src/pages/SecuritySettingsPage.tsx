import React, { useEffect, useState } from 'react';
import { KeyRound, LogOut, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { useSettings } from '../hooks/useSettings';
import { useI18n } from '../i18n/useI18n';
import { formatDate } from '../utils/format';

export const SecuritySettingsPage: React.FC = () => {
  const { admin, refresh, logout } = useAuth();
  const { settings } = useSettings();
  const { t, lang } = useI18n();
  const [sessions, setSessions] = useState<any[]>([]);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [totpSetup, setTotpSetup] = useState<{ secret: string; provisioning_uri: string } | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [disablePw, setDisablePw] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const loadSessions = () => apiRequest<any[]>('/auth/sessions').then(setSessions).catch(() => {});
  useEffect(() => { loadSessions(); }, []);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null); setMsg(null);
    try {
      const res = await apiRequest<any>('/auth/change-password', { method: 'POST', body: { current_password: currentPassword, new_password: newPassword } });
      setCurrentPassword(''); setNewPassword('');
      setMsg(res.message);
      loadSessions();
    } catch (e: any) { setErr(e.message); }
  };

  const handleStartTotp = async () => {
    setErr(null);
    const res = await apiRequest<any>('/auth/totp/setup', { method: 'POST' });
    setTotpSetup(res);
  };

  const handleEnableTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      const res = await apiRequest<{ recovery_codes: string[] }>('/auth/totp/enable', { method: 'POST', body: { code: totpCode } });
      setRecoveryCodes(res.recovery_codes);
      setTotpSetup(null); setTotpCode('');
      setMsg(t('sec.totpEnabledMsg'));
      refresh();
    } catch (e: any) { setErr(e.message); }
  };

  const handleDisableTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      await apiRequest('/auth/totp/disable', { method: 'POST', body: { password: disablePw, code: disableCode } });
      setDisablePw(''); setDisableCode('');
      setMsg(t('sec.totpDisabledMsg'));
      refresh();
    } catch (e: any) { setErr(e.message); }
  };

  const handleLogoutAll = async () => {
    await apiRequest('/auth/logout-all', { method: 'POST' });
    await logout();
  };

  const p = lang === 'fa' && settings.use_persian_digits;
  const j = lang === 'fa' && settings.use_jalali_dates;

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-white">{t('sec.title')}</h1>
        <p className="text-xs text-slate-400 mt-1">{t('sec.subtitle')}</p>
      </div>

      {msg && <div className="card p-3.5 border-emerald-500/40 text-xs text-emerald-300">{msg}</div>}
      {err && <div className="card p-3.5 border-rose-500/40 text-xs text-rose-300">{err}</div>}

      <form onSubmit={handleChangePassword} className="card p-6 space-y-4">
        <h2 className="text-sm font-semibold text-white flex items-center gap-2"><KeyRound className="w-4 h-4 text-blue-400" />{t('sec.changePwTitle')}</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <input type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} placeholder={t('sec.currentPw')} className="input-field ltr-tech" />
          <input type="password" required minLength={12} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder={t('sec.newPw')} className="input-field ltr-tech" />
        </div>
        <button type="submit" className="btn-primary text-xs">{t('sec.changePwBtn')}</button>
      </form>

      <div className="card p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-emerald-400" />{t('sec.totpTitle')}</h2>
          <span className={`px-2.5 py-0.5 rounded-full text-xs ${admin?.totp_enabled ? 'bg-emerald-500/15 text-emerald-400' : 'bg-slate-600/20 text-slate-400'}`}>
            {admin?.totp_enabled ? t('common.enabled') : t('common.disabled')}
          </span>
        </div>

        {!admin?.totp_enabled && !totpSetup && (
          <button onClick={handleStartTotp} className="btn-primary text-xs">{t('sec.setupTotpBtn')}</button>
        )}

        {totpSetup && (
          <form onSubmit={handleEnableTotp} className="p-4 rounded-xl bg-navy-950 border border-slate-800 space-y-3 text-xs">
            <div>{t('sec.totpSecretLabel')}</div>
            <div className="p-2.5 rounded-lg bg-navy-900 ltr-tech text-blue-300 font-bold select-all">{totpSetup.secret}</div>
            <div className="text-[11px] text-slate-400 ltr-tech break-all">{totpSetup.provisioning_uri}</div>
            <div className="flex gap-2 pt-2">
              <input required value={totpCode} onChange={(e) => setTotpCode(e.target.value)} placeholder={t('sec.totpCodePlaceholder')} className="input-field ltr-tech w-40" />
              <button type="submit" className="btn-primary text-xs">{t('sec.enableTotpBtn')}</button>
            </div>
          </form>
        )}

        {recoveryCodes && (
          <div className="p-4 rounded-xl bg-amber-950/20 border border-amber-500/40 space-y-2">
            <div className="text-xs font-bold text-amber-300">{t('sec.recoveryCodesTitle')}</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 ltr-tech text-xs text-white">
              {recoveryCodes.map((c) => <div key={c} className="p-2 rounded bg-navy-950 text-center">{c}</div>)}
            </div>
          </div>
        )}

        {admin?.totp_enabled && (
          <form onSubmit={handleDisableTotp} className="flex flex-wrap gap-3 pt-2">
            <input type="password" required value={disablePw} onChange={(e) => setDisablePw(e.target.value)} placeholder={t('login.password')} className="input-field ltr-tech w-48" />
            <input required value={disableCode} onChange={(e) => setDisableCode(e.target.value)} placeholder={t('sec.totpCodePlaceholder')} className="input-field ltr-tech w-40" />
            <button type="submit" className="btn-danger text-xs">{t('sec.disableTotpBtn')}</button>
          </form>
        )}
      </div>

      <div className="card p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">{t('sec.sessionsTitle')}</h2>
          <button onClick={handleLogoutAll} className="btn-danger text-xs"><LogOut className="w-4 h-4" />{t('sec.logoutAllBtn')}</button>
        </div>
        <div className="space-y-2 text-xs">
          {sessions.map((s) => (
            <div key={s.id} className="p-3 rounded-xl bg-navy-950/80 border border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="ltr-tech text-white font-semibold">{s.ip_address}</span>
                {s.is_current && <span className="ms-2 px-2 py-0.5 rounded bg-blue-500/20 text-blue-300 text-[10px]">{t('sec.currentSession')}</span>}
                <div className="text-[11px] text-slate-500 ltr-tech truncate max-w-md">{s.user_agent}</div>
              </div>
              <div className="text-slate-400">{t('sec.lastActive')} {formatDate(s.last_active_at, j, p, lang)}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
