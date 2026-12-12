import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, FileCode2, Server, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../services/api';
import { BackgroundTaskItem, HetznerAccount } from '../types';
import { useSettings } from '../hooks/useSettings';
import { useI18n } from '../i18n/useI18n';
import { formatEur, generateIdempotencyKey } from '../utils/format';
import { TaskProgressBanner } from '../components/TaskProgressBanner';

export const CreateVpsPage: React.FC = () => {
  const { settings } = useSettings();
  const { t, lang } = useI18n();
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

  const [ciEnabled, setCiEnabled] = useState(false);
  const [ciUpdate, setCiUpdate] = useState(true);
  const [ciTimezone, setCiTimezone] = useState('UTC');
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

  // Never hide or block server types based on UI availability/location pricing lists;
  // allow selecting any server type and let Hetzner API make the final decision.
  const availableTypes = useMemo(() => {
    if (!catalog?.server_types) return [];
    return catalog.server_types;
  }, [catalog]);

  const selectedTypeObj = useMemo(() => availableTypes.find((st: any) => st.name === serverType), [availableTypes, serverType]);

  const compatibleImages = useMemo(() => {
    if (!catalog?.images) return [];
    const arch = selectedTypeObj?.architecture || 'x86';
    return catalog.images.filter((img: any) => img.architecture === arch);
  }, [catalog, selectedTypeObj]);

  useEffect(() => {
    if (availableTypes.length && !availableTypes.some((st: any) => st.name === serverType)) {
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
    for (const st of availableTypes) {
      map[st.group] = map[st.group] || [];
      map[st.group].push(st);
    }
    return Object.entries(map);
  }, [availableTypes]);

  const estimatedPrice = useMemo(() => {
    if (!selectedTypeObj) return 0;
    const byLoc = selectedTypeObj.prices_by_location || {};
    const pObj = (location && byLoc[location]) || Object.values(byLoc)[0] as any;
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
      setError(e.message);
      setShowConfirm(false);
    } finally {
      setSubmitting(false);
    }
  };

  const p = lang === 'fa' && settings.use_persian_digits;

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold text-white">{t('create.title')}</h1>
        <p className="text-xs text-slate-400 mt-1">{t('create.subtitle')}</p>
      </div>

      {error && <div className="card p-4 border-rose-500/40 bg-rose-950/20 text-xs text-rose-300">{error}</div>}

      {taskId && (
        <TaskProgressBanner
          taskId={taskId}
          onComplete={(taskItem: BackgroundTaskItem) => {
            if (taskItem.status === 'success' && taskItem.result_data?.server) {
              setCreatedServer(taskItem.result_data.server);
            }
          }}
        />
      )}

      {createdServer && (
        <div className="card p-6 border-emerald-500/40 bg-emerald-950/15 space-y-4">
          <div className="flex items-center gap-2 text-emerald-400 font-semibold">
            <CheckCircle2 className="w-5 h-5" />
            {t('create.successTitle')}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
            <div><span className="text-slate-400 block">{t('create.serverId')}</span><span className="ltr-tech text-white font-semibold">{createdServer.id}</span></div>
            <div><span className="text-slate-400 block">{t('create.serverName')}</span><span className="ltr-tech text-white font-semibold">{createdServer.name}</span></div>
            <div><span className="text-slate-400 block">{t('create.publicIpv4')}</span><span className="ltr-tech text-emerald-300 font-semibold">{createdServer.ipv4 || t('common.disabled')}</span></div>
            <div><span className="text-slate-400 block">{t('create.ipv6')}</span><span className="ltr-tech text-slate-200">{createdServer.ipv6 || t('common.disabled')}</span></div>
            <div><span className="text-slate-400 block">{t('create.datacenter')}</span><span className="ltr-tech text-slate-200">{createdServer.datacenter}</span></div>
            <div><span className="text-slate-400 block">{t('create.planOs')}</span><span className="ltr-tech text-slate-200">{createdServer.server_type} · {createdServer.image_name}</span></div>
          </div>
          <div className="pt-2">
            <Link to={`/servers/${createdServer.account_id}/${createdServer.id}`} className="btn-primary text-xs">
              {t('create.openServerBtn')}
            </Link>
          </div>
        </div>
      )}

      <div className="card p-6 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-slate-300 mb-1.5">{t('create.targetAccount')}</label>
            <select value={accountId || ''} onChange={(e) => setAccountId(Number(e.target.value))} className="input-field">
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
          </div>
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs text-slate-300">{t('create.hostname')}</label>
              <label className="inline-flex items-center gap-1.5 text-xs text-blue-400 cursor-pointer">
                <input type="checkbox" checked={autoGenerateName} onChange={(e) => setAutoGenerateName(e.target.checked)} />
                {t('create.autoName')}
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

        {loadingCat ? (
          <div className="text-xs text-slate-400 py-4">{t('create.loadingCatalog')}</div>
        ) : catalog && (
          <>
            <div>
              <label className="block text-xs text-slate-300 mb-2">{t('create.selectLocation')}</label>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                {catalog.locations.map((loc: any) => (
                  <button
                    key={loc.name}
                    type="button"
                    onClick={() => setLocation(loc.name)}
                    className={`p-3 rounded-xl border text-start transition-all ${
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

            <div className="space-y-4">
              <label className="block text-xs text-slate-300">{t('create.selectPlan')}</label>
              {groupedTypes.map(([groupName, types]) => (
                <div key={groupName} className="space-y-2">
                  <div className="text-xs font-semibold text-blue-300">{groupName}</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {types.map((st: any) => {
                      const byLoc = st.prices_by_location || {};
                      const pr = (location && byLoc[location]) || (Object.values(byLoc)[0] as any);
                      const mPrice = pr ? (settings.show_gross_prices ? pr.monthly_gross : pr.monthly_net) : 0;
                      const inSelectedLoc = !location || (st.available_locations || []).includes(location);
                      return (
                        <button
                          key={st.name}
                          type="button"
                          onClick={() => setServerType(st.name)}
                          className={`p-3.5 rounded-xl border text-start transition-all ${
                            serverType === st.name
                              ? 'bg-blue-600/20 border-blue-500'
                              : 'bg-navy-950/60 border-slate-800 hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="ltr-tech font-bold text-sm text-white uppercase flex items-center gap-1.5">
                              {st.name}
                              {st.deprecated && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[9px] font-normal">legacy</span>
                              )}
                              {!inSelectedLoc && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-700/60 text-slate-300 text-[9px] font-normal">try API</span>
                              )}
                            </span>
                            <span className="ltr-tech text-xs font-semibold text-emerald-400">{mPrice > 0 ? `${formatEur(mPrice, p)}/mo` : '—'}</span>
                          </div>
                          <div className="ltr-tech text-[11px] text-slate-400">
                            {st.cores} vCPU · {st.memory} GB RAM · {st.disk} GB NVMe · {st.architecture}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-2">
                {t('create.selectOs', { arch: selectedTypeObj?.architecture || 'x86' })}
              </label>
              <select value={image} onChange={(e) => setImage(e.target.value)} className="input-field ltr-tech">
                {compatibleImages.map((img: any) => (
                  <option key={img.id} value={img.name || String(img.id)}>
                    {img.description} ({img.name || img.id}) — {img.architecture}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-800/80">
              <div className="space-y-3">
                <div className="text-xs font-semibold text-slate-200">{t('create.netBackups')}</div>
                <div className="flex flex-wrap gap-4 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={enableIpv4} onChange={(e) => setEnableIpv4(e.target.checked)} />
                    {t('create.publicIpv4')}
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={enableIpv6} onChange={(e) => setEnableIpv6(e.target.checked)} />
                    {t('create.ipv6')}
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={backups} onChange={(e) => setBackups(e.target.checked)} />
                    {t('create.autoBackups')}
                  </label>
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">{t('create.sshKeys')}</label>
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
                    {catalog.ssh_keys.length === 0 && <span className="text-[11px] text-slate-500">{t('create.noSshKeys')}</span>}
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">{t('create.firewalls')}</label>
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
                    <label className="block text-xs text-slate-400 mb-1">{t('create.privateNet')}</label>
                    <select
                      value={selectedNetworks[0] || ''}
                      onChange={(e) => setSelectedNetworks(e.target.value ? [Number(e.target.value)] : [])}
                      className="input-field text-xs"
                    >
                      <option value="">{t('create.noPrivateNet')}</option>
                      {catalog.networks.map((n: any) => <option key={n.id} value={n.id}>{n.name} ({n.ip_range})</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">{t('create.placementGroup')}</label>
                    <select value={placementGroup} onChange={(e) => setPlacementGroup(e.target.value)} className="input-field text-xs">
                      <option value="">{t('common.none')}</option>
                      {catalog.placement_groups.map((pg: any) => <option key={pg.id} value={pg.id}>{pg.name}</option>)}
                    </select>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-800/80 space-y-4">
              <label className="flex items-center gap-2 text-sm font-semibold text-white cursor-pointer">
                <input type="checkbox" checked={ciEnabled} onChange={(e) => setCiEnabled(e.target.checked)} />
                <FileCode2 className="w-4 h-4 text-blue-400" />
                {t('create.cloudInitToggle')}
              </label>

              {ciEnabled && (
                <div className="p-4 rounded-xl bg-navy-950/70 border border-slate-800 space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs text-slate-300">
                    <label className="flex items-center gap-2"><input type="checkbox" checked={ciUpdate} onChange={(e) => setCiUpdate(e.target.checked)} />{t('create.ciUpdate')}</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={ciSshHardening} onChange={(e) => setCiSshHardening(e.target.checked)} />{t('create.ciSsh')}</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={ciUfw} onChange={(e) => setCiUfw(e.target.checked)} />{t('create.ciUfw')}</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={ciUtilities} onChange={(e) => setCiUtilities(e.target.checked)} />{t('create.ciUtils')}</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={ciAutoUpdates} onChange={(e) => setCiAutoUpdates(e.target.checked)} />{t('create.ciAutoUpdates')}</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={ciFail2ban} onChange={(e) => setCiFail2ban(e.target.checked)} />{t('create.ciFail2ban')}</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={ciDocker} onChange={(e) => setCiDocker(e.target.checked)} />{t('create.ciDocker')}</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={ciSwap} onChange={(e) => setCiSwap(e.target.checked)} />{t('create.ciSwap', { gb: ciSwapGb })}</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={ciCreateAdmin} onChange={(e) => setCiCreateAdmin(e.target.checked)} />{t('create.ciAdmin', { user: ciAdminUser })}</label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">{t('create.ciTimezone')}</label>
                      <input value={ciTimezone} onChange={(e) => setCiTimezone(e.target.value)} className="input-field ltr-tech text-xs" />
                    </div>
                    {ciSwap && (
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">{t('create.ciSwapGb')}</label>
                        <input type="number" min={1} max={32} value={ciSwapGb} onChange={(e) => setCiSwapGb(Number(e.target.value))} className="input-field ltr-tech text-xs" />
                      </div>
                    )}
                    {ciCreateAdmin && (
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">{t('create.ciAdminUser')}</label>
                        <input value={ciAdminUser} onChange={(e) => setCiAdminUser(e.target.value)} className="input-field ltr-tech text-xs" />
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] text-slate-400">{t('create.ciCustomLabel')}</label>
                      <button type="button" onClick={handleValidateYaml} className="text-xs text-blue-400 hover:underline">{t('create.ciValidateBtn')}</button>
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
                        {yamlValidation.valid ? t('create.ciValidOk') : yamlValidation.errors.join(' | ')}
                        {yamlValidation.warnings.length > 0 && <div className="text-amber-300 mt-1">{yamlValidation.warnings.join(' | ')}</div>}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        <div className="pt-4 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs text-slate-400">{t('create.estMonthly')}</div>
            <div className="text-xl font-bold text-emerald-400 ltr-tech">{formatEur(estimatedPrice, p)} / month</div>
          </div>
          <button
            type="button"
            disabled={!accountId || !serverType || !location || !image || (!autoGenerateName && !name.trim())}
            onClick={() => setShowConfirm(true)}
            className="btn-primary px-6 py-3"
          >
            <Server className="w-4 h-4" />
            {t('create.reviewBtn')}
          </button>
        </div>
      </div>

      {showConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="card w-full max-w-lg p-6 space-y-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-blue-400" />
              {t('create.confirmTitle')}
            </h3>
            <div className="p-4 rounded-xl bg-navy-950/80 border border-slate-800 space-y-2 text-xs">
              <div className="flex justify-between"><span className="text-slate-400">{t('create.serverName')}:</span><span className="ltr-tech text-white">{autoGenerateName ? t('create.autoNameTag') : name}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">{t('create.location')}</span><span className="ltr-tech text-white uppercase">{location}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">{t('create.plan')}</span><span className="ltr-tech text-white uppercase">{serverType} ({selectedTypeObj?.cores} vCPU / {selectedTypeObj?.memory} GB / {selectedTypeObj?.disk} GB)</span></div>
              <div className="flex justify-between"><span className="text-slate-400">{t('create.os')}</span><span className="ltr-tech text-white">{image}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">{t('create.network')}</span><span className="ltr-tech text-slate-200">{enableIpv4 ? 'IPv4' : ''} {enableIpv6 ? 'IPv6' : ''}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">{t('create.backups')}</span><span>{backups ? t('common.enabled') : t('common.disabled')}</span></div>
              <div className="flex justify-between pt-2 border-t border-slate-800"><span className="text-slate-300 font-semibold">{t('create.estMonthly')}:</span><span className="ltr-tech text-emerald-400 font-bold">{formatEur(estimatedPrice, p)}</span></div>
            </div>
            <div className="flex justify-end gap-3">
              <button type="button" onClick={() => setShowConfirm(false)} className="btn-secondary">{t('create.backEdit')}</button>
              <button type="button" onClick={handleSubmitCreate} disabled={submitting} className="btn-primary">
                {submitting ? t('create.sending') : t('create.confirmCreateBtn')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
