import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowUpCircle, Edit3, Power, RefreshCw, RotateCcw, Shield, Trash2, AlertTriangle, HardDrive,
} from 'lucide-react';
import { apiRequest } from '../services/api';
import { useSettings } from '../hooks/useSettings';
import { formatDate, formatEur } from '../utils/format';
import { StatusBadge } from '../components/StatusBadge';
import { ConfirmModal } from '../components/ConfirmModal';

export const ServerDetailPage: React.FC = () => {
  const { accountId, serverId } = useParams();
  const navigate = useNavigate();
  const { settings } = useSettings();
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
      setMessage(`عملیات ${actionName} با موفقیت تکمیل شد.`);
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
      setMessage('نام سرور با موفقیت تغییر کرد.');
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
      setMessage('سیستم‌عامل سرور با موفقیت مجدداً نصب شد.');
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setActionLoading(false);
    }
  };

  if (loading && !detail) return <div className="text-sm text-slate-400 py-12 text-center">در حال دریافت اطلاعات سرور...</div>;
  if (!detail) return <div className="card p-6 text-rose-300 text-sm">{error || 'سرور یافت نشد.'}</div>;

  const s = detail.summary;
  const p = settings.use_persian_digits;
  const j = settings.use_jalali_dates;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-white ltr-tech">{s.name}</h1>
            <StatusBadge status={s.status} />
          </div>
          <p className="text-xs text-slate-400 mt-1">حساب: {s.account_name} · شناسه: <span className="ltr-tech">#{s.id}</span> · دیتاسنتر: <span className="ltr-tech">{s.datacenter}</span></p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={load} className="btn-secondary text-xs"><RefreshCw className="w-4 h-4" />بروزرسانی</button>
          <Link to={`/servers/${accountId}/${serverId}/upgrade`} className="btn-primary text-xs">
            <ArrowUpCircle className="w-4 h-4" />ارتقای پلن سرور
          </Link>
        </div>
      </div>

      {message && <div className="card p-3.5 border-emerald-500/40 bg-emerald-950/20 text-xs text-emerald-300">{message}</div>}
      {error && <div className="card p-3.5 border-rose-500/40 bg-rose-950/20 text-xs text-rose-300">{error}</div>}

      {/* Specs & Pricing */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="card p-5 space-y-2 text-xs">
          <div className="text-slate-400 font-semibold mb-2">مشخصات سخت‌افزاری</div>
          <div className="flex justify-between"><span className="text-slate-400">پلن:</span><span className="ltr-tech text-white font-bold uppercase">{s.server_type}</span></div>
          <div className="flex justify-between"><span className="text-slate-400">پردازنده / معماری:</span><span className="ltr-tech text-slate-200">{s.cores} vCPU ({s.architecture})</span></div>
          <div className="flex justify-between"><span className="text-slate-400">حافظه RAM:</span><span className="ltr-tech text-slate-200">{s.memory_gb} GB</span></div>
          <div className="flex justify-between"><span className="text-slate-400">دیسک اصلی:</span><span className="ltr-tech text-slate-200">{s.disk_gb} GB</span></div>
          <div className="flex justify-between"><span className="text-slate-400">سیستم‌عامل:</span><span className="ltr-tech text-slate-200">{s.image_description || s.image_name || '—'}</span></div>
        </div>

        <div className="card p-5 space-y-2 text-xs">
          <div className="text-slate-400 font-semibold mb-2">شبکه و آدرس‌های IP</div>
          <div className="flex justify-between"><span className="text-slate-400">IPv4 عمومی:</span><span className="ltr-tech text-blue-300 font-semibold">{s.ipv4 || 'غیرفعال'}</span></div>
          <div className="flex justify-between"><span className="text-slate-400">IPv6:</span><span className="ltr-tech text-slate-200">{s.ipv6 || 'غیرفعال'}</span></div>
          <div className="flex justify-between"><span className="text-slate-400">بکاپ خودکار:</span><span>{s.backup_window ? `فعال (${s.backup_window})` : 'غیرفعال'}</span></div>
          <div className="flex justify-between"><span className="text-slate-400">تاریخ ایجاد:</span><span>{formatDate(s.created, j, p)}</span></div>
        </div>

        <div className="card p-5 space-y-2 text-xs">
          <div className="text-slate-400 font-semibold mb-2">هزینه برآوردی (API هتزنر)</div>
          <div className="flex justify-between"><span className="text-slate-400">ساعتی (خالص / کل):</span><span className="ltr-tech text-slate-200">{formatEur(s.hourly_price_net, p, 4)} / {formatEur(s.hourly_price_gross, p, 4)}</span></div>
          <div className="flex justify-between"><span className="text-slate-400">ماهانه (خالص):</span><span className="ltr-tech text-emerald-400 font-bold">{formatEur(s.monthly_price_net, p)}</span></div>
          <div className="flex justify-between"><span className="text-slate-400">ماهانه (با مالیات):</span><span className="ltr-tech text-slate-200">{formatEur(s.monthly_price_gross, p)}</span></div>
          <p className="text-[11px] text-slate-500 pt-2">قیمت‌ها برآورد لحظه‌ای API هستند و ممکن است با فاکتور نهایی تفاوت داشته باشند.</p>
        </div>
      </div>

      {/* Power & Management Controls */}
      <div className="card p-5 space-y-4">
        <h2 className="text-sm font-semibold text-white">کنترل و مدیریت سرور</h2>
        <div className="flex flex-wrap gap-2.5">
          <button disabled={actionLoading || s.status === 'running'} onClick={() => runAction('poweron')} className="btn-secondary text-xs text-emerald-400">
            <Power className="w-4 h-4" />روشن کردن (Power On)
          </button>
          <button disabled={actionLoading || s.status === 'off'} onClick={() => runAction('shutdown')} className="btn-secondary text-xs">
            خاموش کردن نرم (Shutdown)
          </button>
          <button
            disabled={actionLoading || s.status === 'off'}
            onClick={() => setConfirmModal({ open: true, title: 'خاموش کردن اجباری (Power Off)', desc: 'قطع فوری برق سرور ممکن است باعث از دست رفتن داده‌های ذخیره نشده در حافظه شود.', danger: true, action: () => runAction('poweroff', true) })}
            className="btn-secondary text-xs text-amber-400"
          >
            قطع برق (Power Off)
          </button>
          <button disabled={actionLoading} onClick={() => runAction('reboot')} className="btn-secondary text-xs">
            <RotateCcw className="w-4 h-4" />ریبوت نرم (Reboot)
          </button>
          <button
            disabled={actionLoading}
            onClick={() => setConfirmModal({ open: true, title: 'هشدار جدی: ریست سخت‌افزاری (Hard Reset)', desc: 'ریست سخت‌افزاری مانند کشیدن کابل برق سرور است و می‌تواند به فایل‌سیستم آسیب بزند. آیا مطمئن هستید؟', danger: true, action: () => runAction('reset', true) })}
            className="btn-secondary text-xs text-rose-400 border-rose-500/30"
          >
            <AlertTriangle className="w-4 h-4" />ریست سخت (Reset)
          </button>
          <button disabled={actionLoading} onClick={() => setRenameOpen(true)} className="btn-secondary text-xs">
            <Edit3 className="w-4 h-4" />تغییر نام
          </button>
          <button
            disabled={actionLoading}
            onClick={() => s.backup_window
              ? setConfirmModal({ open: true, title: 'غیرفعال کردن بکاپ', desc: 'غیرفعال کردن بکاپ ممکن است نسخه‌های پشتیبان قبلی را حذف کند.', danger: true, action: () => runAction('disable_backup', true) })
              : runAction('enable_backup')}
            className="btn-secondary text-xs"
          >
            <HardDrive className="w-4 h-4" />{s.backup_window ? 'غیرفعال‌سازی بکاپ' : 'فعال‌سازی بکاپ'}
          </button>
          <button disabled={actionLoading} onClick={openRebuild} className="btn-secondary text-xs text-amber-300">
            نصب مجدد OS (Rebuild)
          </button>
          <button
            disabled={actionLoading}
            onClick={() => setConfirmModal({
              open: true,
              title: 'حذف دائمی سرور از هتزنر',
              desc: 'این عملیات غیرقابل بازگشت است و تمامی داده‌های سرور و دیسک اصلی برای همیشه حذف خواهند شد.',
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
            <Trash2 className="w-4 h-4" />حذف سرور
          </button>
        </div>
      </div>

      {/* Actions History */}
      <div className="card p-5">
        <h2 className="text-sm font-semibold text-white mb-4">تاریخچه عملیات‌های Hetzner Action</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-slate-400 border-b border-slate-800">
                <th className="text-right pb-2">شناسه</th>
                <th className="text-right pb-2">دستور</th>
                <th className="text-right pb-2">وضعیت</th>
                <th className="text-right pb-2">پیشرفت</th>
                <th className="text-right pb-2">شروع</th>
                <th className="text-right pb-2">پایان</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {(detail.actions || []).map((a: any) => (
                <tr key={a.id}>
                  <td className="py-2.5 ltr-tech text-slate-400">#{a.id}</td>
                  <td className="py-2.5 ltr-tech text-blue-300">{a.command}</td>
                  <td className="py-2.5"><StatusBadge status={a.status} /></td>
                  <td className="py-2.5 ltr-tech">{a.progress}%</td>
                  <td className="py-2.5 text-slate-400">{formatDate(a.started, j, p)}</td>
                  <td className="py-2.5 text-slate-400">{formatDate(a.finished, j, p)}</td>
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
            <h3 className="text-base font-semibold text-white">تغییر نام سرور</h3>
            <input value={newName} onChange={(e) => setNewName(e.target.value)} className="input-field ltr-tech" required />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRenameOpen(false)} className="btn-secondary">انصراف</button>
              <button type="submit" disabled={actionLoading} className="btn-primary">ذخیره نام جدید</button>
            </div>
          </form>
        </div>
      )}

      {rebuildOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form onSubmit={handleRebuild} className="card w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-semibold text-amber-300">نصب مجدد سیستم‌عامل (Rebuild)</h3>
            <p className="text-xs text-slate-300">تمام اطلاعات دیسک اصلی پاک شده و سیستم‌عامل انتخاب‌شده مجدداً نصب خواهد شد.</p>
            <select value={rebuildImage} onChange={(e) => setRebuildImage(e.target.value)} className="input-field ltr-tech">
              {images.map((img: any) => <option key={img.id} value={img.name || String(img.id)}>{img.description}</option>)}
            </select>
            <div>
              <label className="block text-xs text-slate-400 mb-1">برای تایید نام سرور (<span className="ltr-tech text-rose-300">{s.name}</span>) را بنویسید:</label>
              <input value={rebuildConfirm} onChange={(e) => setRebuildConfirm(e.target.value)} className="input-field ltr-tech" required />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRebuildOpen(false)} className="btn-secondary">انصراف</button>
              <button type="submit" disabled={actionLoading || rebuildConfirm.trim() !== s.name} className="btn-danger">اجرای Rebuild</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
