import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpCircle, Eye, PlusCircle, RefreshCw, Search } from 'lucide-react';
import { apiRequest } from '../services/api';
import { HetznerAccount, ServerSummary } from '../types';
import { useAuth } from '../hooks/useAuth';
import { useSettings } from '../hooks/useSettings';
import { useI18n } from '../i18n/useI18n';
import { formatBytes, formatDate, formatEur, formatNumber } from '../utils/format';
import { StatusBadge } from '../components/StatusBadge';

export const ServersPage: React.FC = () => {
  const { hasPermission } = useAuth();
  const { settings } = useSettings();
  const { t, lang, isRtl } = useI18n();
  const [servers, setServers] = useState<ServerSummary[]>([]);
  const [accounts, setAccounts] = useState<HetznerAccount[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState<any[]>([]);

  const [search, setSearch] = useState('');
  const [accountId, setAccountId] = useState('');
  const [location, setLocation] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState('created');
  const [sortDir, setSortDir] = useState('desc');
  const [page, setPage] = useState(1);

  useEffect(() => {
    apiRequest<HetznerAccount[]>('/accounts').then(setAccounts).catch(() => {});
  }, []);

  const loadServers = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        page_size: '20',
        sort_by: sortBy,
        sort_dir: sortDir,
      });
      if (search.trim()) qs.set('search', search.trim());
      if (accountId) qs.set('account_id', accountId);
      if (location.trim()) qs.set('location', location.trim());
      if (statusFilter) qs.set('status', statusFilter);

      const res = await apiRequest<{ items: ServerSummary[]; total: number; total_pages: number; errors: any[] }>(`/servers?${qs}`);
      setServers(res.items);
      setTotal(res.total);
      setTotalPages(res.total_pages);
      setErrors(res.errors || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadServers();
  }, [page, accountId, statusFilter, sortBy, sortDir]);

  const p = lang === 'fa' && settings.use_persian_digits;
  const j = lang === 'fa' && settings.use_jalali_dates;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">{t('servers.title')}</h1>
          <p className="text-xs text-slate-400 mt-1">{t('servers.foundCount', { count: formatNumber(total, p) })}</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={loadServers} className="btn-secondary text-xs">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            {t('common.refresh')}
          </button>
          {hasPermission('servers.create') && (
            <Link to="/create-vps" className="btn-primary text-xs">
              <PlusCircle className="w-4 h-4" />
              {t('nav.createVps')}
            </Link>
          )}
        </div>
      </div>

      <div className="card p-4 grid grid-cols-1 md:grid-cols-6 gap-3">
        <div className="md:col-span-2 relative">
          <Search className={`w-4 h-4 text-slate-500 absolute top-3 ${isRtl ? 'right-3' : 'left-3'}`} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (setPage(1), loadServers())}
            placeholder={t('servers.searchPlaceholder')}
            className={`input-field ${isRtl ? 'pr-9' : 'pl-9'}`}
          />
        </div>
        <select value={accountId} onChange={(e) => { setAccountId(e.target.value); setPage(1); }} className="input-field">
          <option value="">{t('servers.allAccounts')}</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </select>
        <input
          type="text"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          onBlur={() => { setPage(1); loadServers(); }}
          placeholder={t('servers.locationPlaceholder')}
          className="input-field ltr-tech"
        />
        <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="input-field">
          <option value="">{t('servers.allStatuses')}</option>
          <option value="running">{t('servers.statusRunning')}</option>
          <option value="off">{t('servers.statusOff')}</option>
        </select>
        <select
          value={`${sortBy}:${sortDir}`}
          onChange={(e) => {
            const [sb, sd] = e.target.value.split(':');
            setSortBy(sb);
            setSortDir(sd);
            setPage(1);
          }}
          className="input-field"
        >
          <option value="created:desc">{t('servers.sortNewest')}</option>
          <option value="created:asc">{t('servers.sortOldest')}</option>
          <option value="monthly_cost:desc">{t('servers.sortExpensive')}</option>
          <option value="monthly_cost:asc">{t('servers.sortCheapest')}</option>
          <option value="traffic:desc">{t('servers.sortTrafficHigh')}</option>
          <option value="traffic:asc">{t('servers.sortTrafficLow')}</option>
          <option value="name:asc">{t('servers.sortName')}</option>
        </select>
      </div>

      {errors.length > 0 && (
        <div className="card p-3 border-amber-500/30 text-xs text-amber-300 space-y-1">
          {errors.map((e, i) => <div key={i}>{t('dash.accountError', { name: e.account_name, message: e.message })}</div>)}
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-navy-800/70 text-slate-400">
              <tr>
                <th className="text-start p-4">{t('servers.colName')}</th>
                <th className="text-start p-4">{t('servers.colStatus')}</th>
                <th className="text-start p-4">{t('servers.colPlan')}</th>
                <th className="text-start p-4">{t('servers.colLocation')}</th>
                <th className="text-start p-4">{t('servers.colIp')}</th>
                <th className="text-start p-4">{t('servers.colTraffic')}</th>
                <th className="text-start p-4">{t('servers.colMonthly')}</th>
                <th className="text-start p-4">{t('servers.colCreated')}</th>
                <th className="text-end p-4">{t('servers.colActions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {servers.map((s) => (
                <tr key={`${s.account_id}-${s.id}`} className="hover:bg-navy-800/40 transition-colors">
                  <td className="p-4">
                    <Link to={`/servers/${s.account_id}/${s.id}`} className="font-semibold text-white hover:text-blue-400 ltr-tech block">
                      {s.name}
                    </Link>
                    <span className="text-[11px] text-slate-400">{s.account_name} • #{s.id}</span>
                  </td>
                  <td className="p-4"><StatusBadge status={s.status} /></td>
                  <td className="p-4">
                    <div className="ltr-tech text-slate-200 font-semibold uppercase">{s.server_type}</div>
                    <div className="text-[11px] text-slate-400 ltr-tech">{s.cores} vCPU · {s.memory_gb} GB · {s.disk_gb} GB</div>
                  </td>
                  <td className="p-4 ltr-tech text-slate-300">{s.datacenter || s.location}</td>
                  <td className="p-4">
                    <div className="ltr-tech text-slate-200">{s.ipv4 || '—'}</div>
                    {s.ipv6 && <div className="ltr-tech text-[10px] text-slate-500 truncate max-w-[150px]">{s.ipv6}</div>}
                  </td>
                  <td className="p-4 min-w-[160px]">
                    <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
                      <span className="ltr-tech text-slate-200 font-semibold">{formatBytes(s.outgoing_traffic, p)}</span>
                      <span className="ltr-tech text-slate-400">/ {s.included_traffic > 0 ? formatBytes(s.included_traffic, p) : '∞'}</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-navy-950 overflow-hidden mb-1">
                      <div
                        className={`h-full rounded-full ${
                          s.traffic_usage_percent >= 90
                            ? 'bg-rose-500'
                            : s.traffic_usage_percent >= 70
                            ? 'bg-amber-400'
                            : 'bg-blue-500'
                        }`}
                        style={{ width: `${Math.min(100, s.traffic_usage_percent)}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span>{t('servers.trafficInLabel')} <span className="ltr-tech">{formatBytes(s.ingoing_traffic, p)}</span></span>
                      {s.traffic_overage_bytes > 0 ? (
                        <span className="text-rose-400 font-semibold">{t('servers.trafficOver')}</span>
                      ) : (
                        <span className="ltr-tech">{formatNumber(s.traffic_usage_percent, p, 1)}%</span>
                      )}
                    </div>
                  </td>
                  <td className="p-4 ltr-tech text-emerald-400 font-semibold">
                    {formatEur(settings.show_gross_prices ? s.monthly_price_gross : s.monthly_price_net, p)}
                  </td>
                  <td className="p-4 text-slate-400">{formatDate(s.created, j, p, lang)}</td>
                  <td className="p-4 text-end">
                    <div className="inline-flex items-center gap-2">
                      <Link to={`/servers/${s.account_id}/${s.id}`} className="btn-secondary py-1.5 px-2.5 text-xs">
                        <Eye className="w-3.5 h-3.5" />
                        {t('servers.manage')}
                      </Link>
                      {hasPermission('servers.upgrade') && (
                        <Link to={`/servers/${s.account_id}/${s.id}/upgrade`} className="btn-primary py-1.5 px-2.5 text-xs">
                          <ArrowUpCircle className="w-3.5 h-3.5" />
                          {t('servers.upgrade')}
                        </Link>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {!loading && servers.length === 0 && (
                <tr><td colSpan={9} className="p-8 text-center text-slate-500">{t('servers.empty')}</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="p-4 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
            <span>{t('common.pageOf', { page: formatNumber(page, p), total: formatNumber(totalPages, p) })}</span>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => setPage((x) => x - 1)} className="btn-secondary py-1.5 px-3 text-xs">{t('common.prev')}</button>
              <button disabled={page >= totalPages} onClick={() => setPage((x) => x + 1)} className="btn-secondary py-1.5 px-3 text-xs">{t('common.next')}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
