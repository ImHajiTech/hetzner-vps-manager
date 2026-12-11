import React, { useEffect, useState } from 'react';
import { Plus, Shield, Trash2 } from 'lucide-react';
import { apiRequest } from '../services/api';
import { HetznerAccount } from '../types';
import { useSettings } from '../hooks/useSettings';

export const FirewallsPage: React.FC = () => {
  const { settings } = useSettings();
  const [accounts, setAccounts] = useState<HetznerAccount[]>([]);
  const [firewalls, setFirewalls] = useState<any[]>([]);
  const [accountId, setAccountId] = useState<number | ''>('');
  const [name, setName] = useState('');
  const [sshCidr, setSshCidr] = useState('');
  const [allowHttp, setAllowHttp] = useState(true);
  const [allowHttps, setAllowHttps] = useState(true);
  const [assignServerId, setAssignServerId] = useState<Record<number, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = async () => {
    const [accs, fws] = await Promise.all([apiRequest<HetznerAccount[]>('/accounts'), apiRequest<any>('/firewalls')]);
    const enabled = accs.filter((a) => a.is_enabled);
    setAccounts(enabled);
    if (enabled.length && !accountId) setAccountId(enabled[0].id);
    setFirewalls(fws.items || []);
  };

  useEffect(() => {
    setSshCidr(settings.default_ssh_allowed_cidr || '');
    load().catch((e) => setErr(e.message));
  }, [settings.default_ssh_allowed_cidr]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null); setMsg(null);
    if (!sshCidr.trim()) {
      setErr('برای امنیت بیشتر، رنج IP مجاز برای SSH (مثلاً 1.2.3.4/32) را مشخص کنید.');
      return;
    }
    const rules: any[] = [
      { direction: 'in', protocol: 'tcp', port: '22', source_ips: sshCidr.split(',').map((x) => x.trim()).filter(Boolean), description: 'Admin SSH' },
    ];
    if (allowHttp) rules.push({ direction: 'in', protocol: 'tcp', port: '80', source_ips: ['0.0.0.0/0', '::/0'], description: 'HTTP' });
    if (allowHttps) rules.push({ direction: 'in', protocol: 'tcp', port: '443', source_ips: ['0.0.0.0/0', '::/0'], description: 'HTTPS' });

    try {
      await apiRequest('/firewalls', { method: 'POST', body: { account_id: Number(accountId), name, rules } });
      setName('');
      setMsg('فایروال با سیاست امن پیش‌فرض ایجاد شد.');
      load();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleAssign = async (accId: number, fwId: number) => {
    const sid = Number(assignServerId[fwId]);
    if (!sid) return;
    setErr(null); setMsg(null);
    try {
      await apiRequest(`/firewalls/${accId}/${fwId}/apply`, { method: 'POST', body: { server_ids: [sid] } });
      setMsg(`فایروال به سرور #${sid} متصل شد.`);
      load();
    } catch (e: any) { setErr(e.message); }
  };

  const handleRemoveServer = async (accId: number, fwId: number, sid: number) => {
    await apiRequest(`/firewalls/${accId}/${fwId}/remove`, { method: 'POST', body: { server_ids: [sid] } });
    load();
  };

  const handleDelete = async (accId: number, fwId: number) => {
    if (!confirm('فایروال حذف شود؟')) return;
    try {
      await apiRequest(`/firewalls/${accId}/${fwId}`, { method: 'DELETE' });
      load();
    } catch (e: any) { setErr(e.message); }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold text-white">مدیریت فایروال‌های Hetzner Cloud</h1>
        <p className="text-xs text-slate-400 mt-1">سیاست امنیتی پیش‌فرض: محدودسازی SSH به IP مدیر، مسدودسازی ترافیک ورودی غیرضروری و محافظت در برابر قفل شدن دسترسی.</p>
      </div>

      {msg && <div className="card p-3.5 border-emerald-500/40 text-xs text-emerald-300">{msg}</div>}
      {err && <div className="card p-3.5 border-rose-500/40 text-xs text-rose-300">{err}</div>}

      <form onSubmit={handleCreate} className="card p-6 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-slate-300 mb-1.5">حساب هتزنر</label>
            <select value={accountId} onChange={(e) => setAccountId(Number(e.target.value))} className="input-field">
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1.5">نام فایروال</label>
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="fw-web-strict" className="input-field ltr-tech" />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1.5">رنج IP مجاز برای SSH (CIDR)</label>
            <input required value={sshCidr} onChange={(e) => setSshCidr(e.target.value)} placeholder="203.0.113.5/32" className="input-field ltr-tech" />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex gap-5 text-xs text-slate-300">
            <label className="flex items-center gap-2"><input type="checkbox" checked={allowHttp} onChange={(e) => setAllowHttp(e.target.checked)} />اجازه HTTP (پورت 80)</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={allowHttps} onChange={(e) => setAllowHttps(e.target.checked)} />اجازه HTTPS (پورت 443)</label>
          </div>
          <button type="submit" className="btn-primary text-xs"><Plus className="w-4 h-4" />ایجاد فایروال</button>
        </div>
      </form>

      <div className="space-y-4">
        {firewalls.map((fw) => (
          <div key={`${fw.account_id}-${fw.id}`} className="card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Shield className="w-5 h-5 text-blue-400" />
                <span className="font-bold text-white ltr-tech">{fw.name}</span>
                <span className="text-xs text-slate-400">({fw.account_name})</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  placeholder="Server ID"
                  value={assignServerId[fw.id] || ''}
                  onChange={(e) => setAssignServerId((prev) => ({ ...prev, [fw.id]: e.target.value }))}
                  className="input-field ltr-tech w-32 py-1.5 text-xs"
                />
                <button onClick={() => handleAssign(fw.account_id, fw.id)} className="btn-secondary py-1.5 px-3 text-xs">اتصال به سرور</button>
                <button onClick={() => handleDelete(fw.account_id, fw.id)} className="btn-danger py-1.5 px-2.5 text-xs"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 text-[11px]">
              {(fw.rules || []).map((r: any, idx: number) => (
                <span key={idx} className="px-2.5 py-1 rounded-lg bg-navy-950 border border-slate-800 ltr-tech text-slate-300">
                  {r.direction.toUpperCase()} {r.protocol.toUpperCase()}/{r.port || '*'} ← {(r.source_ips || r.destination_ips || []).join(', ')}
                </span>
              ))}
            </div>

            {(fw.applied_to || []).length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span>متصل به سرورها:</span>
                {fw.applied_to.map((app: any, i: number) => app.server && (
                  <span key={i} className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-blue-500/15 text-blue-300 ltr-tech">
                    #{app.server.id}
                    <button onClick={() => handleRemoveServer(fw.account_id, fw.id, app.server.id)} className="text-rose-400 hover:text-rose-300">×</button>
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
