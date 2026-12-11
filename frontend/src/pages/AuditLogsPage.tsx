import React, { useEffect, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import { apiRequest } from '../services/api';
import { useSettings } from '../hooks/useSettings';
import { formatDate, formatNumber } from '../utils/format';
import { StatusBadge } from '../components/StatusBadge';

export const AuditLogsPage: React.FC = () => {
  const { settings } = useSettings();
  const [items, setItems] = useState<any[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState('');
  const [resultFilter, setResultFilter] = useState('');

  const load = async () => {
    const qs = new URLSearchParams({ page: String(page), page_size: '25' });
    if (search.trim()) qs.set('search', search.trim());
    if (resultFilter) qs.set('result', resultFilter);
    const res = await apiRequest<any>(`/audit-logs?${qs}`);
    setItems(res.items || []);
    setTotalPages(res.total_pages || 1);
  };

  useEffect(() => { load(); }, [page, resultFilter]);

  const p = settings.use_persian_digits;
  const j = settings.use_jalali_dates;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">لاگ فعالیت‌ها و ممیزی امنیتی (Audit Logs)</h1>
          <p className="text-xs text-slate-400 mt-1">ثبت کامل عملیات‌ها بدون نگهداری رمز عبور، توکن API یا کلید خصوصی.</p>
        </div>
        <button onClick={load} className="btn-secondary text-xs"><RefreshCw className="w-4 h-4" />بروزرسانی</button>
      </div>

      <div className="card p-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-500 absolute right-3 top-3" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (setPage(1), load())}
            placeholder="جستجو بر اساس عملیات، نام سرور یا مدیر..."
            className="input-field pr-9"
          />
        </div>
        <select value={resultFilter} onChange={(e) => { setResultFilter(e.target.value); setPage(1); }} className="input-field w-44">
          <option value="">همه نتایج</option>
          <option value="success">موفق</option>
          <option value="failure">ناموفق</option>
        </select>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-navy-800/70 text-slate-400">
              <tr>
                <th className="text-right p-3.5">زمان</th>
                <th className="text-right p-3.5">مدیر / IP</th>
                <th className="text-right p-3.5">عملیات</th>
                <th className="text-right p-3.5">هدف</th>
                <th className="text-right p-3.5">تغییرات / خطا</th>
                <th className="text-right p-3.5">نتیجه</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {items.map((l) => (
                <tr key={l.id}>
                  <td className="p-3.5 text-slate-400 whitespace-nowrap">{formatDate(l.timestamp, j, p)}</td>
                  <td className="p-3.5"><div className="ltr-tech text-white">{l.admin_username}</div><div className="ltr-tech text-[10px] text-slate-500">{l.ip_address}</div></td>
                  <td className="p-3.5 ltr-tech text-blue-300">{l.operation}</td>
                  <td className="p-3.5 text-slate-300">{l.target_server_name || l.account_name || '—'}</td>
                  <td className="p-3.5 text-[11px] text-slate-400 max-w-xs truncate ltr-tech">
                    {l.error_message ? <span className="text-rose-400">{l.error_message}</span> : (l.new_config ? JSON.stringify(l.new_config) : '—')}
                  </td>
                  <td className="p-3.5"><StatusBadge status={l.result} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {totalPages > 1 && (
          <div className="p-4 border-t border-slate-800 flex justify-between text-xs text-slate-400">
            <span>صفحه {formatNumber(page, p)} از {formatNumber(totalPages, p)}</span>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => setPage((x) => x - 1)} className="btn-secondary py-1 px-3 text-xs">قبلی</button>
              <button disabled={page >= totalPages} onClick={() => setPage((x) => x + 1)} className="btn-secondary py-1 px-3 text-xs">بعدی</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
