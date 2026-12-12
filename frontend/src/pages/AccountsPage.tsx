import React, { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, Plus, RefreshCw, Trash2, XCircle } from 'lucide-react';
import { apiRequest } from '../services/api';
import { HetznerAccount } from '../types';
import { useI18n } from '../i18n/useI18n';
import { ConfirmModal } from '../components/ConfirmModal';

export const AccountsPage: React.FC = () => {
  const { t } = useI18n();
  const [accounts, setAccounts] = useState<HetznerAccount[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [apiToken, setApiToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [rotateTarget, setRotateTarget] = useState<HetznerAccount | null>(null);
  const [newToken, setNewToken] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<HetznerAccount | null>(null);

  const load = () => apiRequest<HetznerAccount[]>('/accounts').then(setAccounts).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true); setErr(null); setMsg(null);
    try {
      await apiRequest('/accounts', { method: 'POST', body: { name, description, api_token: apiToken } });
      setName(''); setDescription(''); setApiToken('');
      setMsg(t('accounts.createdMsg'));
      load();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleTest = async (id: number) => {
    setErr(null); setMsg(null);
    const res = await apiRequest<any>(`/accounts/${id}/test`, { method: 'POST' });
    if (res.ok) setMsg(`${res.message} (${res.servers_count})`);
    else setErr(res.message);
    load();
  };

  const handleToggle = async (acc: HetznerAccount) => {
    await apiRequest(`/accounts/${acc.id}`, { method: 'PATCH', body: { is_enabled: !acc.is_enabled } });
    load();
  };

  const handleRotate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rotateTarget) return;
    await apiRequest(`/accounts/${rotateTarget.id}/rotate-token`, { method: 'POST', body: { new_api_token: newToken } });
    setRotateTarget(null); setNewToken('');
    setMsg(t('accounts.rotatedMsg'));
    load();
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold text-white">{t('accounts.title')}</h1>
        <p className="text-xs text-slate-400 mt-1">{t('accounts.subtitle')}</p>
      </div>

      {msg && <div className="card p-3.5 border-emerald-500/40 bg-emerald-950/20 text-xs text-emerald-300">{msg}</div>}
      {err && <div className="card p-3.5 border-rose-500/40 bg-rose-950/20 text-xs text-rose-300">{err}</div>}

      <form onSubmit={handleCreate} className="card p-6 grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
        <div>
          <label className="block text-xs text-slate-300 mb-1.5">{t('accounts.nameLabel')}</label>
          <input value={name} onChange={(e) => setName(e.target.value)} required placeholder={t('accounts.namePlaceholder')} className="input-field" />
        </div>
        <div>
          <label className="block text-xs text-slate-300 mb-1.5">{t('accounts.descLabel')}</label>
          <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t('accounts.descPlaceholder')} className="input-field" />
        </div>
        <div>
          <label className="block text-xs text-slate-300 mb-1.5">{t('accounts.tokenLabel')}</label>
          <input type="password" value={apiToken} onChange={(e) => setApiToken(e.target.value)} required placeholder="••••••••••••••••••••" className="input-field ltr-tech" />
        </div>
        <div className="md:col-span-3 flex justify-end">
          <button type="submit" disabled={loading} className="btn-primary text-xs"><Plus className="w-4 h-4" />{t('accounts.addBtn')}</button>
        </div>
      </form>

      <div className="grid grid-cols-1 gap-4">
        {accounts.map((a) => (
          <div key={a.id} className="card p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <span className="font-bold text-white">{a.name}</span>
                <span className={`px-2 py-0.5 rounded-full text-[11px] ${a.is_enabled ? 'bg-emerald-500/15 text-emerald-400' : 'bg-slate-600/20 text-slate-400'}`}>
                  {a.is_enabled ? t('common.active') : t('common.inactive')}
                </span>
                {a.last_test_ok === true && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                {a.last_test_ok === false && <XCircle className="w-4 h-4 text-rose-400" />}
              </div>
              <div className="text-xs text-slate-400">{a.description || t('accounts.noDesc')} · {t('accounts.tokenPrefix')} <span className="ltr-tech text-slate-300">{a.token_masked}</span></div>
              {a.last_test_error && <div className="text-xs text-rose-400">{a.last_test_error}</div>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button onClick={() => handleTest(a.id)} className="btn-secondary py-1.5 px-3 text-xs"><RefreshCw className="w-3.5 h-3.5" />{t('accounts.testBtn')}</button>
              <button onClick={() => setRotateTarget(a)} className="btn-secondary py-1.5 px-3 text-xs"><KeyRound className="w-3.5 h-3.5" />{t('accounts.rotateBtn')}</button>
              <button onClick={() => handleToggle(a)} className="btn-secondary py-1.5 px-3 text-xs">{a.is_enabled ? t('accounts.disableBtn') : t('accounts.enableBtn')}</button>
              <button onClick={() => setDeleteTarget(a)} className="btn-danger py-1.5 px-3 text-xs"><Trash2 className="w-3.5 h-3.5" /></button>
            </div>
          </div>
        ))}
      </div>

      {rotateTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form onSubmit={handleRotate} className="card w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-semibold text-white">{t('accounts.rotateTitle', { name: rotateTarget.name })}</h3>
            <input type="password" required value={newToken} onChange={(e) => setNewToken(e.target.value)} placeholder={t('accounts.newTokenPlaceholder')} className="input-field ltr-tech" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRotateTarget(null)} className="btn-secondary">{t('common.cancel')}</button>
              <button type="submit" className="btn-primary">{t('accounts.saveNewToken')}</button>
            </div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <ConfirmModal
          open
          danger
          title={t('accounts.deleteTitle')}
          description={t('accounts.deleteDesc', { name: deleteTarget.name })}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={async () => {
            await apiRequest(`/accounts/${deleteTarget.id}`, { method: 'DELETE' });
            setDeleteTarget(null);
            load();
          }}
        />
      )}
    </div>
  );
};
