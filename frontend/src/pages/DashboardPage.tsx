import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity, ArrowUpCircle, Coins, Globe, PlusCircle, RefreshCw, Server, AlertTriangle, CheckCircle2, PauseCircle,
} from 'lucide-react';
import { apiRequest } from '../services/api';
import { useSettings } from '../hooks/useSettings';
import { formatDate, formatEur, formatNumber } from '../utils/format';
import { StatusBadge } from '../components/StatusBadge';

export const DashboardPage: React.FC = () => {
  const { settings } = useSettings();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest('/dashboard/summary');
      setData(res);
    } catch (e: any) {
      setError(e.message || 'خطا در بارگذاری داشبورد');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    if (settings.auto_refresh_seconds > 0) {
      const id = setInterval(load, settings.auto_refresh_seconds * 1000);
      return () => clearInterval(id);
    }
  }, [settings.auto_refresh_seconds]);

  const p = settings.use_persian_digits;
  const j = settings.use_jalali_dates;

  if (loading && !data) {
    return <div className="text-sm text-slate-400 py-12 text-center">در حال دریافت آمار لحظه‌ای از API هتزنر...</div>;
  }

  if (error) {
    return (
      <div className="card p-6 border-rose-500/30 text-rose-300 text-sm flex items-center justify-between">
        <span>{error}</span>
        <button onClick={load} className="btn-secondary text-xs">تلاش مجدد</button>
      </div>
    );
  }

  const monthlyCost = settings.show_gross_prices ? data.total_monthly_gross : data.total_monthly_net;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">داشبورد زیرساخت ابری</h1>
          <p className="text-xs text-slate-400 mt-1">نمای لحظه‌ای سرورها، هزینه‌ها و عملیات‌های Hetzner Cloud</p>
        </div>
        <button onClick={load} className="btn-secondary text-xs" disabled={loading}>
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          بروزرسانی
        </button>
      </div>

      {data.accounts_count === 0 && (
        <div className="card p-5 border-blue-500/30 bg-blue-950/20 flex flex-wrap items-center justify-between gap-4">
          <div className="text-sm text-blue-200">
            هنوز هیچ حساب Hetzner Cloud متصل نشده است. برای مشاهده و مدیریت سرورها ابتدا یک API Token اضافه کنید.
          </div>
          <Link to="/accounts" className="btn-primary text-xs">افزودن حساب هتزنر</Link>
        </div>
      )}

      {data.errors?.length > 0 && (
        <div className="card p-4 border-amber-500/30 bg-amber-950/20 space-y-1">
          {data.errors.map((e: any, idx: number) => (
            <div key={idx} className="text-xs text-amber-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>حساب {e.account_name}: {e.message}</span>
            </div>
          ))}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card p-5">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-2">
            <span>کل سرورها</span>
            <Server className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-3xl font-bold text-white">{formatNumber(data.total_servers, p)}</div>
          <div className="flex items-center gap-3 mt-3 text-xs">
            <span className="text-emerald-400 flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" />فعال: {formatNumber(data.running_servers, p)}</span>
            <span className="text-slate-400 flex items-center gap-1"><PauseCircle className="w-3.5 h-3.5" />خاموش: {formatNumber(data.stopped_servers, p)}</span>
          </div>
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-2">
            <span>برآورد هزینه ماهانه ({settings.show_gross_prices ? 'با مالیات' : 'خالص'})</span>
            <Coins className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-3xl font-bold text-white ltr-tech text-right">{formatEur(monthlyCost, p)}</div>
          <p className="text-[11px] text-slate-400 mt-2">برآورد بر اساس نرخ API هتزنر (متفاوت از فاکتور نهایی)</p>
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-2">
            <span>آدرس‌های IP فعال</span>
            <Globe className="w-4 h-4 text-indigo-400" />
          </div>
          <div className="text-2xl font-bold text-white flex items-baseline gap-3">
            <span>{formatNumber(data.total_ipv4, p)} <span className="text-xs font-normal text-slate-400 ltr-tech">IPv4</span></span>
            <span className="text-slate-600">/</span>
            <span>{formatNumber(data.total_ipv6, p)} <span className="text-xs font-normal text-slate-400 ltr-tech">IPv6</span></span>
          </div>
          <div className="text-xs text-slate-400 mt-3">تعداد حساب‌های فعال: {formatNumber(data.accounts_count, p)}</div>
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-2">
            <span>تسک‌های ساخت و ارتقا</span>
            <ArrowUpCircle className="w-4 h-4 text-amber-400" />
          </div>
          <div className="space-y-1.5 text-sm mt-1">
            <div className="flex justify-between">
              <span className="text-slate-400 text-xs">ایجاد سرور:</span>
              <span className="font-semibold text-white">{formatNumber(data.creation_tasks_total, p)} ({formatNumber(data.creation_tasks_active, p)} فعال)</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400 text-xs">ارتقای پلن:</span>
              <span className="font-semibold text-white">{formatNumber(data.upgrade_tasks_total, p)} ({formatNumber(data.upgrade_tasks_active, p)} فعال)</span>
            </div>
          </div>
        </div>
      </div>

      {/* Distribution & Account Costs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card p-6">
          <h2 className="text-sm font-semibold text-white mb-4">توزیع دیتاسنترها</h2>
          {data.datacenter_distribution.length === 0 ? (
            <p className="text-xs text-slate-500">سروری ثبت نشده است.</p>
          ) : (
            <div className="space-y-3">
              {data.datacenter_distribution.map((dc: any) => {
                const pct = data.total_servers ? Math.round((dc.count / data.total_servers) * 100) : 0;
                return (
                  <div key={dc.name}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="ltr-tech text-slate-200">{dc.name}</span>
                      <span className="text-slate-400">{formatNumber(dc.count, p)} سرور ({formatNumber(pct, p)}٪)</span>
                    </div>
                    <div className="h-2 rounded-full bg-navy-950 overflow-hidden">
                      <div className="h-full bg-blue-500 rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="card p-6">
          <h2 className="text-sm font-semibold text-white mb-4">تفکیک هزینه برآوردی به تفکیک حساب</h2>
          {data.account_cost_breakdown.length === 0 ? (
            <p className="text-xs text-slate-500">حسابی فعال نیست.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-slate-400 border-b border-slate-800">
                    <th className="text-right pb-2">نام حساب</th>
                    <th className="text-right pb-2">تعداد سرور</th>
                    <th className="text-left pb-2">برآورد ماهانه</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {data.account_cost_breakdown.map((ac: any) => (
                    <tr key={ac.account_id}>
                      <td className="py-2.5 text-slate-200 font-medium">{ac.account_name}</td>
                      <td className="py-2.5 text-slate-300">{formatNumber(ac.servers_count, p)}</td>
                      <td className="py-2.5 text-left ltr-tech text-emerald-400 font-semibold">
                        {formatEur(settings.show_gross_prices ? ac.monthly_gross : ac.monthly_net, p)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-[11px] text-slate-500 mt-4">{data.price_disclaimer}</p>
        </div>
      </div>

      {/* Recent Activity */}
      <div className="card p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-blue-400" />
            آخرین فعالیت‌ها و رویدادهای امنیتی
          </h2>
          <Link to="/audit-logs" className="text-xs text-blue-400 hover:underline">مشاهده همه</Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-slate-400 border-b border-slate-800">
                <th className="text-right pb-2.5">زمان</th>
                <th className="text-right pb-2.5">مدیر</th>
                <th className="text-right pb-2.5">عملیات</th>
                <th className="text-right pb-2.5">سرور / حساب</th>
                <th className="text-right pb-2.5">نتیجه</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {data.recent_activity.map((log: any) => (
                <tr key={log.id}>
                  <td className="py-2.5 text-slate-400">{formatDate(log.timestamp, j, p)}</td>
                  <td className="py-2.5 ltr-tech text-slate-200">{log.admin_username}</td>
                  <td className="py-2.5 ltr-tech text-blue-300">{log.operation}</td>
                  <td className="py-2.5 text-slate-300">{log.target_server_name || log.account_name || '—'}</td>
                  <td className="py-2.5"><StatusBadge status={log.result} /></td>
                </tr>
              ))}
              {data.recent_activity.length === 0 && (
                <tr><td colSpan={5} className="py-6 text-center text-slate-500">هنوز فعالیتی ثبت نشده است.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
