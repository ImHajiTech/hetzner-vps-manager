import React, { useEffect, useState } from 'react';
import { KeyRound, Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../services/api';
import { HetznerAccount } from '../types';
import { useI18n } from '../i18n/useI18n';

export const SshKeysPage: React.FC = () => {
  const { t } = useI18n();
  const [accounts, setAccounts] = useState<HetznerAccount[]>([]);
  const [keys, setKeys] = useState<any[]>([]);
  const [accountId, setAccountId] = useState<number | ''>('');
  const [name, setName] = useState('');
  const [publicKey, setPublicKey] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = async () => {
    const [accs, res] = await Promise.all([apiRequest<HetznerAccount[]>('/accounts'), apiRequest<any>('/ssh-keys')]);
    const enabled = accs.filter((a) => a.is_enabled);
    setAccounts(enabled);
    if (enabled.length && !accountId) setAccountId(enabled[0].id);
    setKeys(res.items || []);
  };

  useEffect(() => { load().catch((e) => setErr(e.message)); }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null); setMsg(null);
    try {
      await apiRequest('/ssh-keys', { method: 'POST', body: { account_id: Number(accountId), name, public_key: publicKey } });
      setName(''); setPublicKey('');
      setMsg(t('ssh.addedMsg'));
      load();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleDelete = async (accId: number, id: number) => {
    if (!confirm(t('ssh.deleteConfirm'))) return;
    await apiRequest(`/ssh-keys/${accId}/${id}`, { method: 'DELETE' });
    load();
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold text-white">{t('ssh.title')}</h1>
        <p className="text-xs text-slate-400 mt-1">{t('ssh.subtitle')}</p>
      </div>

      {msg && <div className="card p-3.5 border-emerald-500/40 text-xs text-emerald-300">{msg}</div>}
      {err && <div className="card p-3.5 border-rose-500/40 text-xs text-rose-300">{err}</div>}

      <form onSubmit={handleAdd} className="card p-6 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-slate-300 mb-1.5">{t('ssh.account')}</label>
            <select value={accountId} onChange={(e) => setAccountId(Number(e.target.value))} className="input-field" required>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1.5">{t('ssh.keyName')}</label>
            <input value={name} onChange={(e) => setName(e.target.value)} required placeholder="admin-ed25519" className="input-field ltr-tech" />
          </div>
        </div>
        <div>
          <label className="block text-xs text-slate-300 mb-1.5">{t('ssh.pubKeyLabel')}</label>
          <textarea rows={3} required value={publicKey} onChange={(e) => setPublicKey(e.target.value)} placeholder="ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAA..." className="input-field ltr-tech text-xs" />
        </div>
        <div className="flex justify-end">
          <button type="submit" className="btn-primary text-xs"><Plus className="w-4 h-4" />{t('ssh.addBtn')}</button>
        </div>
      </form>

      <div className="card overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-navy-800/70 text-slate-400">
            <tr>
              <th className="text-start p-4">{t('ssh.colName')}</th>
              <th className="text-start p-4">{t('ssh.colAccount')}</th>
              <th className="text-start p-4">{t('ssh.colFingerprint')}</th>
              <th className="text-end p-4">{t('servers.colActions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {keys.map((k) => (
              <tr key={`${k.account_id}-${k.id}`}>
                <td className="p-4 text-white font-semibold flex items-center gap-2"><KeyRound className="w-4 h-4 text-blue-400" />{k.name}</td>
                <td className="p-4 text-slate-300">{k.account_name}</td>
                <td className="p-4 ltr-tech text-slate-400">{k.fingerprint}</td>
                <td className="p-4 text-end">
                  <button onClick={() => handleDelete(k.account_id, k.id)} className="btn-danger py-1 px-2.5 text-xs"><Trash2 className="w-3.5 h-3.5" /></button>
                </td>
              </tr>
            ))}
            {keys.length === 0 && <tr><td colSpan={4} className="p-6 text-center text-slate-500">{t('ssh.empty')}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
};
