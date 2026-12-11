import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpCircle, Eye, PlusCircle, RefreshCw, Search } from 'lucide-react';
import { apiRequest } from '../services/api';
import { HetznerAccount, ServerSummary } from '../types';
import { useSettings } from '../hooks/useSettings';
import { formatDate, formatEur, formatNumber } from '../utils/format';
import { StatusBadge } from '../components/StatusBadge';

export const ServersPage: React.FC = () => {
  const { settings } = useSettings();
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

  const p = settings.use_persian_digits;
  const j = settings.use_jalali_dates;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">مدیریت سرورها (VPS)</h1>
          <p className="text-xs text-slate-400 mt-1">مجموع {formatNumber(total, p)} سرور یافت شده در حساب‌های متصل</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={loadServers} className="btn-secondary text-xs">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            بروزرسانی
          </button>
          <Link to="/create-vps" className="btn-primary text-xs">
            <PlusCircle className="w-4 h-4" />
            ایجاد سرور جدید
          </Link>
        </div>
      </div>

      {/* Filters */}
      <div className="card p-4 grid grid-cols-1 md:grid-cols-6 gap-3">
        <div className="md:col-span-2 relative">
          <Search className="w-4 h-4 text-slate-500 absolute right-3 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (setPage(1), loadServers())}
            placeholder="جستجو بر اساس نام یا IP..."
            className="input-field pr-9"
          />
        </div>
        <select value={accountId} onChange={(e) => { setAccountId(e.target.value); setPage(1); }} className="input-field">
          <option value="">همه حساب‌ها</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </select>
        <input
          type="text"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          onBlur={() => { setPage(1); loadServers(); }}
          placeholder="لوکیشن (مثلاً nbg1)"
          className="input-field ltr-tech"
        />
        <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="input-field">
          <option value="">همه وضعیت‌ها</option>
          <option value="running">فعال (Running)</option>
          <option value="off">خاموش (Off)</option>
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
          <option value="created:desc">جدیدترین</option>
          <option value="created:asc">قدیمی‌ترین</option>
          <option value="monthly_cost:desc">گران‌ترین</option>
          <option value="monthly_cost:asc">ارزان‌ترین</option>
          <option value="name:asc">نام (A-Z)</option>
        </select>
      </div>

      {errors.length > 0 && (
        <div className="card p-3 border-amber-500/30 text-xs text-amber-300 space-y-1">
          {errors.map((e, i) => <div key={i}>خطای حساب {e.account_name}: {e.message}</div>)}
        </div>
      )}

      {/* Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-navy-800/70 text-slate-400">
              <tr>
                <th className="text-right p-4">نام سرور / حساب</th>
                <th className="text-right p-4">وضعیت</th>
                <th className="text-right p-4">پلن و سخت‌افزار</th>
                <th className="text-right p-4">لوکیشن</th>
                <th className="text-right p-4">آدرس IP</th>
                <th className="text-right p-4">برآورد ماهانه</th>
                <th className="text-right p-4">تاریخ ایجاد</th>
                <th className="text-left p-4">عملیات</th>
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
                  <td className="p-4 ltr-tech text-emerald-400 font-semibold">
                    {formatEur(settings.show_gross_prices ? s.monthly_price_gross : s.monthly_price_net, p)}
                  </td>
                  <td className="p-4 text-slate-400">{formatDate(s.created, j, p)}</td>
                  <td className="p-4 text-left">
                    <div className="inline-flex items-center gap-2">
                      <Link to={`/servers/${s.account_id}/${s.id}`} className="btn-secondary py-1.5 px-2.5 text-xs">
                        <Eye className="w-3.5 h-3.5" />
                        مدیریت
                      </Link>
                      <Link to={`/servers/${s.account_id}/${s.id}/upgrade`} className="btn-primary py-1.5 px-2.5 text-xs">
                        <ArrowUpCircle className="w-3.5 h-3.5" />
                        ارتقا
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
              {!loading && servers.length === 0 && (
                <tr><td colSpan={8} className="p-8 text-center text-slate-500">هیچ سروری با این فیلترها یافت نشد.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="p-4 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
            <span>صفحه {formatNumber(page, p)} از {formatNumber(totalPages, p)}</span>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => setPage((x) => x - 1)} className="btn-secondary py-1.5 px-3 text-xs">قبلی</button>
              <button disabled={page >= totalPages} onClick={() => setPage((x) => x + 1)} className="btn-secondary py-1.5 px-3 text-xs">بعدی</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
