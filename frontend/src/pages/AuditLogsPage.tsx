import React, { useEffect, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import { apiRequest } from '../services/api';
import { useSettings } from '../hooks/useSettings';
import { useI18n } from '../i18n/useI18n';
import { formatDate, formatNumber } from '../utils/format';
import { StatusBadge } from '../components/StatusBadge';

export const AuditLogsPage: React.FC = () => {
  const { settings } = useSettings();
  const { t, lang, isRtl } = useI18n();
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

  const p = lang === 'fa' && settings.use_persian_digits;
  const j = lang === 'fa' && settings.use_jalali_dates;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">{t('audit.title')}</h1>
          <p className="text-xs text-slate-400 mt-1">{t('audit.subtitle')}</p>
        </div>
        <button onClick={load} className="btn-secondary text-xs"><RefreshCw className="w-4 h-4" />{t('common.refresh')}</button>
      </div>

      <div className="card p-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className={`w-4 h-4 text-slate-500 absolute top-3 ${isRtl ? 'right-3' : 'left-3'}`} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (setPage(1), load())}
            placeholder={t('audit.searchPlaceholder')}
            className={`input-field ${isRtl ? 'pr-9' : 'pl-9'}`}
          />
        </div>
        <select value={resultFilter} onChange={(e) => { setResultFilter(e.target.value); setPage(1); }} className="input-field w-44">
          <option value="">{t('audit.allResults')}</option>
          <option value="success">{t('status.success')}</option>
          <option value="failure">{t('status.failure')}</option>
        </select>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-navy-800/70 text-slate-400">
              <tr>
                <th className="text-start p-3.5">{t('audit.colTime')}</th>
                <th className="text-start p-3.5">{t('audit.colAdminIp')}</th>
                <th className="text-start p-3.5">{t('audit.colOp')}</th>
                <th className="text-start p-3.5">{t('audit.colTarget')}</th>
                <th className="text-start p-3.5">{t('audit.colChanges')}</th>
                <th className="text-start p-3.5">{t('audit.colResult')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {items.map((l) => (
                <tr key={l.id}>
                  <td className="p-3.5 text-slate-400 whitespace-nowrap">{formatDate(l.timestamp, j, p, lang)}</td>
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
            <span>{t('common.pageOf', { page: formatNumber(page, p), total: formatNumber(totalPages, p) })}</span>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => setPage((x) => x - 1)} className="btn-secondary py-1 px-3 text-xs">{t('common.prev')}</button>
              <button disabled={page >= totalPages} onClick={() => setPage((x) => x + 1)} className="btn-secondary py-1 px-3 text-xs">{t('common.next')}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
