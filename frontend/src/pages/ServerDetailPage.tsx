import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowUpCircle, Edit3, Power, RefreshCw, RotateCcw, Trash2, AlertTriangle, HardDrive,
} from 'lucide-react';
import { apiRequest } from '../services/api';
import { useSettings } from '../hooks/useSettings';
import { useI18n } from '../i18n/useI18n';
import { formatDate, formatEur } from '../utils/format';
import { StatusBadge } from '../components/StatusBadge';
import { ConfirmModal } from '../components/ConfirmModal';

export const ServerDetailPage: React.FC = () => {
  const { accountId, serverId } = useParams();
  const navigate = useNavigate();
  const { settings } = useSettings();
  const { t, lang } = useI18n();
  const [detail, setDetail] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [renameOpen, setRenameOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [rebuildOpen, setRebuildOpen] = useState(false);
  const [rebuildImage, setRebuildImage] = useState('ubuntu-24.04');
  const [rebuildConfirm, setRebuildConfirm] = useState('');
  const [images, setImages] = useState<any[]>([]);

  const [confirmModal, setConfirmModal] = useState<{
    open: boolean; title: string; desc: string; danger?: boolean; requireExact?: string; action: () => Promise<void>;
  } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiRequest(`/servers/${accountId}/${serverId}`);
      setDetail(res);
      setNewName(res.summary.name);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [accountId, serverId]);

  const runAction = async (actionName: string, confirmDestructive = false) => {
    setActionLoading(true);
    setError(null);
    setMessage(null);
    try {
      await apiRequest(`/servers/${accountId}/${serverId}/actions/${actionName}`, {
        method: 'POST',
        body: { confirm_destructive: confirmDestructive },
      });
      setMessage(t('detail.actionOk', { action: actionName }));
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setActionLoading(false);
      setConfirmModal(null);
    }
  };

  const handleRename = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionLoading(true);
    try {
      await apiRequest(`/servers/${accountId}/${serverId}/name`, { method: 'PUT', body: { name: newName.trim() } });
      setRenameOpen(false);
      setMessage(t('detail.renamedOk'));
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const openRebuild = async () => {
    setRebuildOpen(true);
    try {
      const cat = await apiRequest(`/servers/catalog/${accountId}`);
      const arch = detail?.summary?.architecture || 'x86';
      const filtered = (cat.images || []).filter((i: any) => i.architecture === arch);
      setImages(filtered);
      if (filtered.length) setRebuildImage(filtered[0].name || String(filtered[0].id));
    } catch {}
  };

  const handleRebuild = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionLoading(true);
    try {
      await apiRequest(`/servers/${accountId}/${serverId}/rebuild`, {
        method: 'POST',
        body: { image: rebuildImage, confirm_server_name: rebuildConfirm.trim() },
      });
      setRebuildOpen(false);
      setRebuildConfirm('');
      setMessage(t('detail.rebuiltOk'));
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setActionLoading(false);
    }
  };

  if (loading && !detail) return <div className="text-sm text-slate-400 py-12 text-center">{t('detail.loading')}</div>;
  if (!detail) return <div className="card p-6 text-rose-300 text-sm">{error || t('detail.notFound')}</div>;

  const s = detail.summary;
  const p = lang === 'fa' && settings.use_persian_digits;
  const j = lang === 'fa' && settings.use_jalali_dates;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-white ltr-tech">{s.name}</h1>
            <StatusBadge status={s.status} />
          </div>
          <p className="text-xs text-slate-400 mt-1">{t('detail.meta', { account: s.account_name, id: s.id, dc: s.datacenter })}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={load} className="btn-secondary text-xs"><RefreshCw className="w-4 h-4" />{t('common.refresh')}</button>
          <Link to={`/servers/${accountId}/${serverId}/upgrade`} className="btn-primary text-xs">
            <ArrowUpCircle className="w-4 h-4" />{t('detail.upgradeBtn')}
          </Link>
        </div>
      </div>

      {message && <div className="card p-3.5 border-emerald-500/40 bg-emerald-950/20 text-xs text-emerald-300">{message}</div>}
      {error && <div className="card p-3.5 border-rose-500/40 bg-rose-950/20 text-xs text-rose-300">{error}</div>}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="card p-5 space-y-2 text-xs">
          <div className="text-slate-400 font-semibold mb-2">{t('detail.hardware')}</div>
          <div className="flex justify-between"><span className="text-slate-400">{t('detail.plan')}</span><span className="ltr-tech text-white font-bold uppercase">{s.server_type}</span></div>
          <div className="flex justify-between"><span className="text-slate-400">{t('detail.cpuArch')}</span><span className="ltr-tech text-slate-200">{s.cores} vCPU ({s.architecture})</span></div>
          <div className="flex justify-between"><span className="text-slate-400">{t('detail.ram')}</span><span className="ltr-tech text-slate-200">{s.memory_gb} GB</span></div>
          <div className="flex justify-between"><span className="text-slate-400">{t('detail.disk')}</span><span className="ltr-tech text-slate-200">{s.disk_gb} GB</span></div>
          <div className="flex justify-between"><span className="text-slate-400">{t('detail.os')}</span><span className="ltr-tech text-slate-200">{s.image_description || s.image_name || '—'}</span></div>
        </div>

        <div className="card p-5 space-y-2 text-xs">
          <div className="text-slate-400 font-semibold mb-2">{t('detail.networkIps')}</div>
          <div className="flex justify-between"><span className="text-slate-400">{t('create.publicIpv4')}:</span><span className="ltr-tech text-blue-300 font-semibold">{s.ipv4 || t('common.disabled')}</span></div>
          <div className="flex justify-between"><span className="text-slate-400">{t('create.ipv6')}:</span><span className="ltr-tech text-slate-200">{s.ipv6 || t('common.disabled')}</span></div>
          <div className="flex justify-between"><span className="text-slate-400">{t('detail.backups')}</span><span>{s.backup_window ? `${t('common.enabled')} (${s.backup_window})` : t('common.disabled')}</span></div>
          <div className="flex justify-between"><span className="text-slate-400">{t('detail.createdAt')}</span><span>{formatDate(s.created, j, p, lang)}</span></div>
        </div>

        <div className="card p-5 space-y-2 text-xs">
          <div className="text-slate-400 font-semibold mb-2">{t('detail.pricingTitle')}</div>
          <div className="flex justify-between"><span className="text-slate-400">{t('detail.hourly')}</span><span className="ltr-tech text-slate-200">{formatEur(s.hourly_price_net, p, 4)} / {formatEur(s.hourly_price_gross, p, 4)}</span></div>
          <div className="flex justify-between"><span className="text-slate-400">{t('detail.monthlyNet')}</span><span className="ltr-tech text-emerald-400 font-bold">{formatEur(s.monthly_price_net, p)}</span></div>
          <div className="flex justify-between"><span className="text-slate-400">{t('detail.monthlyGross')}</span><span className="ltr-tech text-slate-200">{formatEur(s.monthly_price_gross, p)}</span></div>
          <p className="text-[11px] text-slate-500 pt-2">{t('detail.priceDisclaimer')}</p>
        </div>
      </div>

      <div className="card p-5 space-y-4">
        <h2 className="text-sm font-semibold text-white">{t('detail.controlsTitle')}</h2>
        <div className="flex flex-wrap gap-2.5">
          <button disabled={actionLoading || s.status === 'running'} onClick={() => runAction('poweron')} className="btn-secondary text-xs text-emerald-400">
            <Power className="w-4 h-4" />{t('detail.powerOn')}
          </button>
          <button disabled={actionLoading || s.status === 'off'} onClick={() => runAction('shutdown')} className="btn-secondary text-xs">
            {t('detail.shutdown')}
          </button>
          <button
            disabled={actionLoading || s.status === 'off'}
            onClick={() => setConfirmModal({ open: true, title: t('detail.powerOffTitle'), desc: t('detail.powerOffDesc'), danger: true, action: () => runAction('poweroff', true) })}
            className="btn-secondary text-xs text-amber-400"
          >
            {t('detail.powerOff')}
          </button>
          <button disabled={actionLoading} onClick={() => runAction('reboot')} className="btn-secondary text-xs">
            <RotateCcw className="w-4 h-4" />{t('detail.reboot')}
          </button>
          <button
            disabled={actionLoading}
            onClick={() => setConfirmModal({ open: true, title: t('detail.resetTitle'), desc: t('detail.resetDesc'), danger: true, action: () => runAction('reset', true) })}
            className="btn-secondary text-xs text-rose-400 border-rose-500/30"
          >
            <AlertTriangle className="w-4 h-4" />{t('detail.reset')}
          </button>
          <button disabled={actionLoading} onClick={() => setRenameOpen(true)} className="btn-secondary text-xs">
            <Edit3 className="w-4 h-4" />{t('detail.rename')}
          </button>
          <button
            disabled={actionLoading}
            onClick={() => s.backup_window
              ? setConfirmModal({ open: true, title: t('detail.disableBackupTitle'), desc: t('detail.disableBackupDesc'), danger: true, action: () => runAction('disable_backup', true) })
              : runAction('enable_backup')}
            className="btn-secondary text-xs"
          >
            <HardDrive className="w-4 h-4" />{s.backup_window ? t('detail.disableBackup') : t('detail.enableBackup')}
          </button>
          <button disabled={actionLoading} onClick={openRebuild} className="btn-secondary text-xs text-amber-300">
            {t('detail.rebuild')}
          </button>
          <button
            disabled={actionLoading}
            onClick={() => setConfirmModal({
              open: true,
              title: t('detail.deleteTitle'),
              desc: t('detail.deleteDesc'),
              danger: true,
              requireExact: s.name,
              action: async () => {
                setActionLoading(true);
                try {
                  await apiRequest(`/servers/${accountId}/${serverId}`, { method: 'DELETE', body: { confirm_server_name: s.name } });
                  navigate('/servers', { replace: true });
                } catch (e: any) {
                  setError(e.message);
                } finally {
                  setActionLoading(false);
                  setConfirmModal(null);
                }
              },
            })}
            className="btn-danger text-xs"
          >
            <Trash2 className="w-4 h-4" />{t('detail.delete')}
          </button>
        </div>
      </div>

      <div className="card p-5">
        <h2 className="text-sm font-semibold text-white mb-4">{t('detail.actionsHistory')}</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-slate-400 border-b border-slate-800">
                <th className="text-start pb-2">{t('detail.colId')}</th>
                <th className="text-start pb-2">{t('detail.colCommand')}</th>
                <th className="text-start pb-2">{t('servers.colStatus')}</th>
                <th className="text-start pb-2">{t('detail.colProgress')}</th>
                <th className="text-start pb-2">{t('detail.colStarted')}</th>
                <th className="text-start pb-2">{t('detail.colFinished')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {(detail.actions || []).map((a: any) => (
                <tr key={a.id}>
                  <td className="py-2.5 ltr-tech text-slate-400">#{a.id}</td>
                  <td className="py-2.5 ltr-tech text-blue-300">{a.command}</td>
                  <td className="py-2.5"><StatusBadge status={a.status} /></td>
                  <td className="py-2.5 ltr-tech">{a.progress}%</td>
                  <td className="py-2.5 text-slate-400">{formatDate(a.started, j, p, lang)}</td>
                  <td className="py-2.5 text-slate-400">{formatDate(a.finished, j, p, lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {confirmModal && (
        <ConfirmModal
          open={confirmModal.open}
          title={confirmModal.title}
          description={confirmModal.desc}
          danger={confirmModal.danger}
          requireExactText={confirmModal.requireExact}
          loading={actionLoading}
          onConfirm={confirmModal.action}
          onCancel={() => setConfirmModal(null)}
        />
      )}

      {renameOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form onSubmit={handleRename} className="card w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-semibold text-white">{t('detail.renameTitle')}</h3>
            <input value={newName} onChange={(e) => setNewName(e.target.value)} className="input-field ltr-tech" required />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRenameOpen(false)} className="btn-secondary">{t('common.cancel')}</button>
              <button type="submit" disabled={actionLoading} className="btn-primary">{t('detail.saveNewName')}</button>
            </div>
          </form>
        </div>
      )}

      {rebuildOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form onSubmit={handleRebuild} className="card w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-semibold text-amber-300">{t('detail.rebuildTitle')}</h3>
            <p className="text-xs text-slate-300">{t('detail.rebuildDesc')}</p>
            <select value={rebuildImage} onChange={(e) => setRebuildImage(e.target.value)} className="input-field ltr-tech">
              {images.map((img: any) => <option key={img.id} value={img.name || String(img.id)}>{img.description}</option>)}
            </select>
            <div>
              <label className="block text-xs text-slate-400 mb-1">{t('detail.rebuildTypeName', { name: s.name })}</label>
              <input value={rebuildConfirm} onChange={(e) => setRebuildConfirm(e.target.value)} className="input-field ltr-tech" required />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRebuildOpen(false)} className="btn-secondary">{t('common.cancel')}</button>
              <button type="submit" disabled={actionLoading || rebuildConfirm.trim() !== s.name} className="btn-danger">{t('detail.runRebuild')}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
