import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, FileCode2, Server, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../services/api';
import { BackgroundTaskItem, HetznerAccount } from '../types';
import { useSettings } from '../hooks/useSettings';
import { formatEur, generateIdempotencyKey } from '../utils/format';
import { TaskProgressBanner } from '../components/TaskProgressBanner';

export const CreateVpsPage: React.FC = () => {
  const { settings } = useSettings();
  const [accounts, setAccounts] = useState<HetznerAccount[]>([]);
  const [accountId, setAccountId] = useState<number | null>(null);
  const [catalog, setCatalog] = useState<any>(null);
  const [loadingCat, setLoadingCat] = useState(false);

  const [name, setName] = useState('');
  const [autoGenerateName, setAutoGenerateName] = useState(false);
  const [location, setLocation] = useState('');
  const [serverType, setServerType] = useState('');
  const [image, setImage] = useState('');
  const [enableIpv4, setEnableIpv4] = useState(true);
  const [enableIpv6, setEnableIpv6] = useState(true);
  const [backups, setBackups] = useState(false);
  const [selectedSshKeys, setSelectedSshKeys] = useState<number[]>([]);
  const [selectedFirewalls, setSelectedFirewalls] = useState<number[]>([]);
  const [selectedNetworks, setSelectedNetworks] = useState<number[]>([]);
  const [placementGroup, setPlacementGroup] = useState<string>('');

  // Cloud-init
  const [ciEnabled, setCiEnabled] = useState(false);
  const [ciUpdate, setCiUpdate] = useState(true);
  const [ciTimezone, setCiTimezone] = useState('Asia/Tehran');
  const [ciSshHardening, setCiSshHardening] = useState(true);
  const [ciUfw, setCiUfw] = useState(true);
  const [ciFail2ban, setCiFail2ban] = useState(true);
  const [ciAutoUpdates, setCiAutoUpdates] = useState(true);
  const [ciUtilities, setCiUtilities] = useState(true);
  const [ciDocker, setCiDocker] = useState(false);
  const [ciSwap, setCiSwap] = useState(false);
  const [ciSwapGb, setCiSwapGb] = useState(2);
  const [ciCreateAdmin, setCiCreateAdmin] = useState(false);
  const [ciAdminUser, setCiAdminUser] = useState('sysadmin');
  const [ciCustomYaml, setCiCustomYaml] = useState('');
  const [yamlValidation, setYamlValidation] = useState<{ valid: boolean; errors: string[]; warnings: string[] } | null>(null);

  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [taskId, setTaskId] = useState<string | null>(null);
  const [createdServer, setCreatedServer] = useState<any>(null);

  useEffect(() => {
    apiRequest<HetznerAccount[]>('/accounts').then((list) => {
      const enabled = list.filter((a) => a.is_enabled);
      setAccounts(enabled);
      if (enabled.length > 0) setAccountId(enabled[0].id);
    });
  }, []);

  useEffect(() => {
    if (!accountId) return;
    setLoadingCat(true);
    setError(null);
    apiRequest(`/servers/catalog/${accountId}`)
      .then((cat) => {
        setCatalog(cat);
        if (cat.locations?.length) {
          const pref = cat.locations.find((l: any) => l.name === 'nbg1') || cat.locations[0];
          setLocation(pref.name);
        }
      })
      .catch((e: any) => setError(e.message))
      .finally(() => setLoadingCat(false));
  }, [accountId]);

  const availableTypes = useMemo(() => {
    if (!catalog?.server_types) return [];
    return catalog.server_types.filter((t: any) => !location || t.available_locations.includes(location));
  }, [catalog, location]);

  const selectedTypeObj = useMemo(() => availableTypes.find((t: any) => t.name === serverType), [availableTypes, serverType]);

  const compatibleImages = useMemo(() => {
    if (!catalog?.images) return [];
    const arch = selectedTypeObj?.architecture || 'x86';
    return catalog.images.filter((img: any) => img.architecture === arch);
  }, [catalog, selectedTypeObj]);

  useEffect(() => {
    if (availableTypes.length && !availableTypes.some((t: any) => t.name === serverType)) {
      setServerType(availableTypes[0].name);
    }
  }, [availableTypes]);

  useEffect(() => {
    if (compatibleImages.length && !compatibleImages.some((i: any) => String(i.name || i.id) === image)) {
      const u24 = compatibleImages.find((i: any) => i.name === 'ubuntu-24.04');
      setImage(u24 ? u24.name : String(compatibleImages[0].name || compatibleImages[0].id));
    }
  }, [compatibleImages]);

  const groupedTypes = useMemo(() => {
    const map: Record<string, any[]> = {};
    for (const t of availableTypes) {
      map[t.group] = map[t.group] || [];
      map[t.group].push(t);
    }
    return Object.entries(map);
  }, [availableTypes]);

  const estimatedPrice = useMemo(() => {
    if (!selectedTypeObj || !location) return 0;
    const pObj = selectedTypeObj.prices_by_location?.[location];
    if (!pObj) return 0;
    const base = settings.show_gross_prices ? pObj.monthly_gross : pObj.monthly_net;
    return backups ? Number((base * 1.2).toFixed(2)) : base;
  }, [selectedTypeObj, location, backups, settings.show_gross_prices]);

  const handleValidateYaml = async () => {
    if (!ciCustomYaml.trim()) return;
    const res = await apiRequest<{ valid: boolean; errors: string[]; warnings: string[] }>('/cloud-init/validate', {
      method: 'POST',
      body: { yaml_content: ciCustomYaml },
    });
    setYamlValidation(res);
  };

  const handleSubmitCreate = async () => {
    if (!accountId) return;
    setSubmitting(true);
    setError(null);
    try {
      const body: any = {
        account_id: accountId,
        name: autoGenerateName ? null : name.trim(),
        auto_generate_name: autoGenerateName,
        location,
        server_type: serverType,
        image,
        enable_ipv4: enableIpv4,
        enable_ipv6: enableIpv6,
        ssh_keys: selectedSshKeys,
        firewalls: selectedFirewalls,
        networks: selectedNetworks,
        backups,
        placement_group: placementGroup ? Number(placementGroup) : null,
        cloud_init: ciEnabled
          ? {
              enabled: true,
              update_packages: ciUpdate,
              timezone: ciTimezone,
              hostname: autoGenerateName ? null : name.trim() || null,
              configure_ssh_hardening: ciSshHardening,
              create_admin_user: ciCreateAdmin,
              admin_username: ciAdminUser,
              configure_ufw: ciUfw,
              ufw_allowed_ssh_cidrs: settings.default_ssh_allowed_cidr ? [settings.default_ssh_allowed_cidr] : [],
              install_basic_utilities: ciUtilities,
              configure_unattended_upgrades: ciAutoUpdates,
              configure_fail2ban: ciFail2ban,
              install_docker: ciDocker,
              configure_swap: ciSwap,
              swap_size_gb: ciSwapGb,
              custom_yaml: ciCustomYaml.trim() || null,
            }
          : null,
      };
      const res = await apiRequest<{ task_id: string }>('/servers', {
        method: 'POST',
        body,
        idempotencyKey: generateIdempotencyKey(),
      });
      setShowConfirm(false);
      setTaskId(res.task_id);
    } catch (e: any) {
      setError(e.message || 'خطا در ایجاد سرور');
      setShowConfirm(false);
    } finally {
      setSubmitting(false);
    }
  };

  const p = settings.use_persian_digits;

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold text-white">ایجاد سرور ابری جدید (Create VPS)</h1>
        <p className="text-xs text-slate-400 mt-1">تمامی پلن‌ها، لوکیشن‌ها و سیستم‌عامل‌ها به‌صورت زنده از API رسمی هتزنر دریافت می‌شوند.</p>
      </div>

      {error && <div className="card p-4 border-rose-500/40 bg-rose-950/20 text-xs text-rose-300">{error}</div>}

      {taskId && (
        <TaskProgressBanner
          taskId={taskId}
          onComplete={(t: BackgroundTaskItem) => {
            if (t.status === 'success' && t.result_data?.server) {
              setCreatedServer(t.result_data.server);
            }
          }}
        />
      )}

      {createdServer && (
        <div className="card p-6 border-emerald-500/40 bg-emerald-950/15 space-y-4">
          <div className="flex items-center gap-2 text-emerald-400 font-semibold">
            <CheckCircle2 className="w-5 h-5" />
            سرور جدید با موفقیت توسط هتزنر ایجاد و تایید شد
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
            <div><span className="text-slate-400 block">شناسه (ID)</span><span className="ltr-tech text-white font-semibold">{createdServer.id}</span></div>
            <div><span className="text-slate-400 block">نام سرور</span><span className="ltr-tech text-white font-semibold">{createdServer.name}</span></div>
            <div><span className="text-slate-400 block">IPv4 عمومی</span><span className="ltr-tech text-emerald-300 font-semibold">{createdServer.ipv4 || 'غیرفعال'}</span></div>
            <div><span className="text-slate-400 block">IPv6</span><span className="ltr-tech text-slate-200">{createdServer.ipv6 || 'غیرفعال'}</span></div>
            <div><span className="text-slate-400 block">دیتاسنتر</span><span className="ltr-tech text-slate-200">{createdServer.datacenter}</span></div>
            <div><span className="text-slate-400 block">پلن / سیستم‌عامل</span><span className="ltr-tech text-slate-200">{createdServer.server_type} · {createdServer.image_name}</span></div>
          </div>
          <div className="pt-2">
            <Link to={`/servers/${createdServer.account_id}/${createdServer.id}`} className="btn-primary text-xs">
              مشاهده صفحه مدیریت سرور
            </Link>
          </div>
        </div>
      )}

      {/* Account & Name */}
      <div className="card p-6 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-slate-300 mb-1.5">حساب هتزنر مقصد</label>
            <select
              value={accountId || ''}
              onChange={(e) => setAccountId(Number(e.target.value))}
              className="input-field"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
          </div>
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs text-slate-300">نام سرور (Hostname)</label>
              <label className="inline-flex items-center gap-1.5 text-xs text-blue-400 cursor-pointer">
                <input type="checkbox" checked={autoGenerateName} onChange={(e) => setAutoGenerateName(e.target.checked)} />
                تولید خودکار نام
              </label>
            </div>
            <input
              type="text"
              disabled={autoGenerateName}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="prod-edge-01"
              className="input-field ltr-tech disabled:opacity-50"
            />
          </div>
        </div>

        {/* Location */}
        {loadingCat ? (
          <div className="text-xs text-slate-400 py-4">در حال بارگذاری کاتالوگ زنده از API هتزنر...</div>
        ) : catalog && (
          <>
            <div>
              <label className="block text-xs text-slate-300 mb-2">انتخاب لوکیشن دیتاسنتر</label>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                {catalog.locations.map((loc: any) => (
                  <button
                    key={loc.name}
                    type="button"
                    onClick={() => setLocation(loc.name)}
                    className={`p-3 rounded-xl border text-right transition-all ${
                      location === loc.name
                        ? 'bg-blue-600/20 border-blue-500 text-white'
                        : 'bg-navy-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="ltr-tech font-bold text-sm uppercase">{loc.name}</div>
                    <div className="text-[11px] text-slate-400 truncate">{loc.city} ({loc.country})</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Grouped Server Types */}
            <div className="space-y-4">
              <label className="block text-xs text-slate-300">انتخاب پلن سرور (دسته‌بندی‌شده بر اساس معماری و قیمت)</label>
              {groupedTypes.map(([groupName, types]) => (
                <div key={groupName} className="space-y-2">
                  <div className="text-xs font-semibold text-blue-300">{groupName}</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {types.map((t: any) => {
                      const pr = t.prices_by_location?.[location];
                      const mPrice = pr ? (settings.show_gross_prices ? pr.monthly_gross : pr.monthly_net) : 0;
                      return (
                        <button
                          key={t.name}
                          type="button"
                          onClick={() => setServerType(t.name)}
                          className={`p-3.5 rounded-xl border text-right transition-all ${
                            serverType === t.name
                              ? 'bg-blue-600/20 border-blue-500'
                              : 'bg-navy-950/60 border-slate-800 hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className="ltr-tech font-bold text-sm text-white uppercase">{t.name}</span>
                            <span className="ltr-tech text-xs font-semibold text-emerald-400">{formatEur(mPrice, p)}/mo</span>
                          </div>
                          <div className="ltr-tech text-[11px] text-slate-400">
                            {t.cores} vCPU · {t.memory} GB RAM · {t.disk} GB NVMe · {t.architecture}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* Dynamic OS Images */}
            <div>
              <label className="block text-xs text-slate-300 mb-2">
                سیستم‌عامل (ایمیج‌های زنده متناسب با معماری <span className="ltr-tech text-blue-300">{selectedTypeObj?.architecture || 'x86'}</span>)
              </label>
              <select value={image} onChange={(e) => setImage(e.target.value)} className="input-field ltr-tech">
                {compatibleImages.map((img: any) => (
                  <option key={img.id} value={img.name || String(img.id)}>
                    {img.description} ({img.name || img.id}) — {img.architecture}
                  </option>
                ))}
              </select>
            </div>

            {/* Networking, Keys, Firewalls, Backups */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-800/80">
              <div className="space-y-3">
                <div className="text-xs font-semibold text-slate-200">شبکه و پشتیبان‌گیری</div>
                <div className="flex flex-wrap gap-4 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={enableIpv4} onChange={(e) => setEnableIpv4(e.target.checked)} />
                    IPv4 عمومی
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={enableIpv6} onChange={(e) => setEnableIpv6(e.target.checked)} />
                    IPv6 عمومی
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={backups} onChange={(e) => setBackups(e.target.checked)} />
                    بکاپ خودکار (+۲۰٪)
                  </label>
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">کلیدهای SSH</label>
                  <div className="flex flex-wrap gap-2">
                    {catalog.ssh_keys.map((k: any) => {
                      const active = selectedSshKeys.includes(k.id);
                      return (
                        <button
                          key={k.id}
                          type="button"
                          onClick={() => setSelectedSshKeys((prev) => active ? prev.filter((x) => x !== k.id) : [...prev, k.id])}
                          className={`px-2.5 py-1 rounded-lg text-xs border ${active ? 'bg-blue-600/20 border-blue-500 text-blue-300' : 'bg-navy-950 border-slate-800 text-slate-400'}`}
                        >
                          {k.name}
                        </button>
                      );
                    })}
                    {catalog.ssh_keys.length === 0 && <span className="text-[11px] text-slate-500">کلید SSH ثبت نشده است.</span>}
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">فایروال‌ها</label>
                  <div className="flex flex-wrap gap-2">
                    {catalog.firewalls.map((f: any) => {
                      const active = selectedFirewalls.includes(f.id);
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setSelectedFirewalls((prev) => active ? prev.filter((x) => x !== f.id) : [...prev, f.id])}
                          className={`px-2.5 py-1 rounded-lg text-xs border ${active ? 'bg-blue-600/20 border-blue-500 text-blue-300' : 'bg-navy-950 border-slate-800 text-slate-400'}`}
                        >
                          {f.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">شبکه خصوصی</label>
                    <select
                      value={selectedNetworks[0] || ''}
                      onChange={(e) => setSelectedNetworks(e.target.value ? [Number(e.target.value)] : [])}
                      className="input-field text-xs"
                    >
                      <option value="">بدون شبکه خصوصی</option>
                      {catalog.networks.map((n: any) => <option key={n.id} value={n.id}>{n.name} ({n.ip_range})</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Placement Group</label>
                    <select value={placementGroup} onChange={(e) => setPlacementGroup(e.target.value)} className="input-field text-xs">
                      <option value="">ندارد</option>
                      {catalog.placement_groups.map((pg: any) => <option key={pg.id} value={pg.id}>{pg.name}</option>)}
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* Cloud-Init Configuration */}
            <div className="pt-4 border-t border-slate-800/80 space-y-4">
              <label className="flex items-center gap-2 text-sm font-semibold text-white cursor-pointer">
                <input type="checkbox" checked={ciEnabled} onChange={(e) => setCiEnabled(e.target.checked)} />
                <FileCode2 className="w-4 h-4 text-blue-400" />
                تنظیمات اولیه اوبونتو (Cloud-Init)
              </label>

              {ciEnabled && (
                <div className="p-4 rounded-xl bg-navy-950/70 border border-slate-800 space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs text-slate-300">
                    <label className="flex items-center gap-2"><input type="checkbox" checked={ciUpdate} onChange={(e) => setCiUpdate(e.target.checked)} />آپدیت پکیج‌های اوبونتو</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={ciSshHardening} onChange={(e) => setCiSshHardening(e.target.checked)} />امن‌سازی SSH (بدون رمز)</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={ciUfw} onChange={(e) => setCiUfw(e.target.checked)} />فایروال UFW</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={ciUtilities} onChange={(e) => setCiUtilities(e.target.checked)} />ابزارهای پایه (curl, git...)</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={ciAutoUpdates} onChange={(e) => setCiAutoUpdates(e.target.checked)} />آپدیت امنیتی خودکار</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={ciFail2ban} onChange={(e) => setCiFail2ban(e.target.checked)} />نصب Fail2ban</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={ciDocker} onChange={(e) => setCiDocker(e.target.checked)} />نصب Docker</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={ciSwap} onChange={(e) => setCiSwap(e.target.checked)} />ایجاد Swap ({ciSwapGb} GB)</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={ciCreateAdmin} onChange={(e) => setCiCreateAdmin(e.target.checked)} />ساخت کاربر مدیر ({ciAdminUser})</label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">منطقه زمانی (Timezone)</label>
                      <input value={ciTimezone} onChange={(e) => setCiTimezone(e.target.value)} className="input-field ltr-tech text-xs" />
                    </div>
                    {ciSwap && (
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">حجم Swap (GB)</label>
                        <input type="number" min={1} max={32} value={ciSwapGb} onChange={(e) => setCiSwapGb(Number(e.target.value))} className="input-field ltr-tech text-xs" />
                      </div>
                    )}
                    {ciCreateAdmin && (
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">نام کاربری مدیر سیستم</label>
                        <input value={ciAdminUser} onChange={(e) => setCiAdminUser(e.target.value)} className="input-field ltr-tech text-xs" />
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] text-slate-400">Cloud-init YAML سفارشی (اختیاری — جایگزین گزینه‌های بالا می‌شود)</label>
                      <button type="button" onClick={handleValidateYaml} className="text-xs text-blue-400 hover:underline">اعتبارسنجی YAML</button>
                    </div>
                    <textarea
                      rows={5}
                      value={ciCustomYaml}
                      onChange={(e) => setCiCustomYaml(e.target.value)}
                      placeholder="#cloud-config&#10;package_update: true"
                      className="input-field ltr-tech text-xs font-mono"
                    />
                    {yamlValidation && (
                      <div className={`mt-2 text-xs p-2.5 rounded-lg ${yamlValidation.valid ? 'bg-emerald-500/10 text-emerald-300' : 'bg-rose-500/10 text-rose-300'}`}>
                        {yamlValidation.valid ? 'ساختار YAML معتبر است.' : yamlValidation.errors.join(' | ')}
                        {yamlValidation.warnings.length > 0 && <div className="text-amber-300 mt-1">{yamlValidation.warnings.join(' | ')}</div>}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {/* Footer action */}
        <div className="pt-4 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs text-slate-400">برآورد هزینه ماهانه</div>
            <div className="text-xl font-bold text-emerald-400 ltr-tech">{formatEur(estimatedPrice, p)} / month</div>
          </div>
          <button
            type="button"
            disabled={!accountId || !serverType || !location || !image || (!autoGenerateName && !name.trim())}
            onClick={() => setShowConfirm(true)}
            className="btn-primary px-6 py-3"
          >
            <Server className="w-4 h-4" />
            بررسی نهایی و تایید ایجاد سرور
          </button>
        </div>
      </div>

      {/* Confirmation Screen Modal */}
      {showConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="card w-full max-w-lg p-6 space-y-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-blue-400" />
              تایید نهایی پیکربندی سرور جدید
            </h3>
            <div className="p-4 rounded-xl bg-navy-950/80 border border-slate-800 space-y-2 text-xs">
              <div className="flex justify-between"><span className="text-slate-400">نام سرور:</span><span className="ltr-tech text-white">{autoGenerateName ? '(تولید خودکار)' : name}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">لوکیشن:</span><span className="ltr-tech text-white uppercase">{location}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">پلن:</span><span className="ltr-tech text-white uppercase">{serverType} ({selectedTypeObj?.cores} vCPU / {selectedTypeObj?.memory} GB / {selectedTypeObj?.disk} GB)</span></div>
              <div className="flex justify-between"><span className="text-slate-400">سیستم‌عامل:</span><span className="ltr-tech text-white">{image}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">شبکه:</span><span className="ltr-tech text-slate-200">{enableIpv4 ? 'IPv4' : ''} {enableIpv6 ? 'IPv6' : ''}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">بکاپ خودکار:</span><span>{backups ? 'فعال' : 'غیرفعال'}</span></div>
              <div className="flex justify-between pt-2 border-t border-slate-800"><span className="text-slate-300 font-semibold">برآورد هزینه ماهانه:</span><span className="ltr-tech text-emerald-400 font-bold">{formatEur(estimatedPrice, p)}</span></div>
            </div>
            <div className="flex justify-end gap-3">
              <button type="button" onClick={() => setShowConfirm(false)} className="btn-secondary">بازگشت و ویرایش</button>
              <button type="button" onClick={handleSubmitCreate} disabled={submitting} className="btn-primary">
                {submitting ? 'در حال ارسال...' : 'تایید و ساخت VPS در هتزنر'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
