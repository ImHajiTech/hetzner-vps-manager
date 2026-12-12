import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, ArrowRight, ArrowUpCircle, CheckCircle2, ShieldAlert } from 'lucide-react';
import { apiRequest } from '../services/api';
import { BackgroundTaskItem, UpgradePreviewResponse, UpgradeTargetOption } from '../types';
import { useSettings } from '../hooks/useSettings';
import { useI18n } from '../i18n/useI18n';
import { formatEur, generateIdempotencyKey } from '../utils/format';
import { StatusBadge } from '../components/StatusBadge';
import { TaskProgressBanner } from '../components/TaskProgressBanner';

export const UpgradeServerPage: React.FC = () => {
  const { accountId, serverId } = useParams();
  const { settings } = useSettings();
  const { t, lang, isRtl } = useI18n();
  const [preview, setPreview] = useState<UpgradePreviewResponse | null>(null);
  const [selected, setSelected] = useState<UpgradeTargetOption | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [upgradeDisk, setUpgradeDisk] = useState(false);
  const [confirmDiskIrreversible, setConfirmDiskIrreversible] = useState(false);
  const [confirmPoweroff, setConfirmPoweroff] = useState(false);
  const [autoPoweronAfter, setAutoPoweronAfter] = useState(true);
  const [confirmDowngrade, setConfirmDowngrade] = useState(false);
  const [confirmUpgrade, setConfirmUpgrade] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [taskId, setTaskId] = useState<string | null>(null);
  const [upgradedServer, setUpgradedServer] = useState<any>(null);

  const loadPreview = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<UpgradePreviewResponse>(`/upgrades/${accountId}/${serverId}/preview`);
      setPreview(res);
      const firstCompat = res.targets.find((tg) => tg.compatible && tg.direction === 'upgrade') || res.targets.find((tg) => tg.compatible) || null;
      setSelected(firstCompat);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadPreview(); }, [accountId, serverId]);

  const handleSelectTarget = (tg: UpgradeTargetOption) => {
    setSelected(tg);
    setUpgradeDisk(false);
    setConfirmDiskIrreversible(false);
    setConfirmDowngrade(false);
    setConfirmUpgrade(false);
  };

  const canExecute = Boolean(
    selected &&
    selected.compatible &&
    confirmUpgrade &&
    (preview?.server_status === 'off' || confirmPoweroff) &&
    (!upgradeDisk || confirmDiskIrreversible) &&
    (selected.direction !== 'downgrade' || confirmDowngrade)
  );

  const handleExecute = async () => {
    if (!selected) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{ task_id: string }>(`/upgrades/${accountId}/${serverId}/execute`, {
        method: 'POST',
        idempotencyKey: generateIdempotencyKey(),
        body: {
          target_server_type: selected.spec.name,
          upgrade_disk: upgradeDisk,
          confirm_poweroff: preview?.server_status === 'off' ? true : confirmPoweroff,
          auto_poweron_after: autoPoweronAfter,
          confirm_disk_irreversible: confirmDiskIrreversible,
          confirm_downgrade: confirmDowngrade,
          confirm_upgrade: confirmUpgrade,
        },
      });
      setTaskId(res.task_id);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSubmitting(false);
    }
  };

  const p = lang === 'fa' && settings.use_persian_digits;

  if (loading && !preview) return <div className="text-sm text-slate-400 py-12 text-center">{t('upgrade.loading')}</div>;
  if (!preview) return <div className="card p-6 text-rose-300 text-sm">{error}</div>;

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <ArrowUpCircle className="w-6 h-6 text-blue-400" />
            {t('upgrade.title')} <span className="ltr-tech text-blue-300">{preview.server_name}</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">{t('upgrade.subtitle')}</p>
        </div>
        <Link to={`/servers/${accountId}/${serverId}`} className="btn-secondary text-xs">
          {!isRtl && <ArrowLeft className="w-4 h-4" />}
          {t('upgrade.backToServer')}
          {isRtl && <ArrowLeft className="w-4 h-4" />}
        </Link>
      </div>

      {error && <div className="card p-4 border-rose-500/40 bg-rose-950/20 text-xs text-rose-300">{error}</div>}

      {taskId && (
        <TaskProgressBanner
          taskId={taskId}
          onComplete={(taskItem: BackgroundTaskItem) => {
            if (taskItem.status === 'success' && taskItem.result_data?.server) {
              setUpgradedServer(taskItem.result_data.server);
              loadPreview();
            }
          }}
        />
      )}

      {upgradedServer && (
        <div className="card p-5 border-emerald-500/40 bg-emerald-950/20 space-y-2">
          <div className="flex items-center gap-2 text-emerald-400 font-semibold text-sm">
            <CheckCircle2 className="w-5 h-5" />
            {t('upgrade.doneTitle')}
          </div>
          <div className="text-xs text-slate-200 ltr-tech">
            {upgradedServer.server_type.toUpperCase()} — {upgradedServer.cores} vCPU · {upgradedServer.memory_gb} GB RAM · {upgradedServer.disk_gb} GB Disk · {upgradedServer.status}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card p-5 border-slate-700/80">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-400">{t('upgrade.currentSpecs')}</span>
            <StatusBadge status={preview.server_status} />
          </div>
          <div className="text-xl font-bold text-white ltr-tech uppercase mb-3">{preview.current_spec.name}</div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-navy-950/80"><span className="text-slate-400 block">vCPU</span><span className="ltr-tech text-white font-semibold">{preview.current_spec.cores} Core ({preview.current_spec.architecture})</span></div>
            <div className="p-3 rounded-xl bg-navy-950/80"><span className="text-slate-400 block">RAM</span><span className="ltr-tech text-white font-semibold">{preview.current_spec.memory_gb} GB</span></div>
            <div className="p-3 rounded-xl bg-navy-950/80"><span className="text-slate-400 block">{t('upgrade.currentDisk')}</span><span className="ltr-tech text-white font-semibold">{preview.current_disk_gb} GB</span></div>
            <div className="p-3 rounded-xl bg-navy-950/80"><span className="text-slate-400 block">{t('upgrade.monthlyCost')}</span><span className="ltr-tech text-emerald-400 font-semibold">{formatEur(settings.show_gross_prices ? preview.current_spec.monthly_price_gross : preview.current_spec.monthly_price_net, p)}</span></div>
          </div>
        </div>

        <div className="card p-5 border-blue-500/40 bg-blue-950/10">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-blue-300">{t('upgrade.targetSpecs')}</span>
            {selected && (
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${selected.direction === 'downgrade' ? 'bg-amber-500/20 text-amber-300' : 'bg-blue-500/20 text-blue-300'}`}>
                {selected.direction === 'upgrade' ? t('upgrade.dirUpgrade') : selected.direction === 'downgrade' ? t('upgrade.dirDowngrade') : t('upgrade.dirLateral')}
              </span>
            )}
          </div>
          {selected ? (
            <>
              <div className="text-xl font-bold text-white ltr-tech uppercase mb-3">{selected.spec.name}</div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-navy-950/80">
                  <span className="text-slate-400 block">vCPU</span>
                  <span className="ltr-tech text-white font-semibold">{selected.spec.cores} Core</span>
                  <span className={`ltr-tech text-[11px] ms-2 ${selected.cores_diff >= 0 ? 'text-emerald-400' : 'text-amber-400'}`}>({selected.cores_diff >= 0 ? '+' : ''}{selected.cores_diff})</span>
                </div>
                <div className="p-3 rounded-xl bg-navy-950/80">
                  <span className="text-slate-400 block">RAM</span>
                  <span className="ltr-tech text-white font-semibold">{selected.spec.memory_gb} GB</span>
                  <span className={`ltr-tech text-[11px] ms-2 ${selected.memory_gb_diff >= 0 ? 'text-emerald-400' : 'text-amber-400'}`}>({selected.memory_gb_diff >= 0 ? '+' : ''}{selected.memory_gb_diff} GB)</span>
                </div>
                <div className="p-3 rounded-xl bg-navy-950/80">
                  <span className="text-slate-400 block">{t('upgrade.planDisk')}</span>
                  <span className="ltr-tech text-white font-semibold">{selected.spec.disk_gb} GB</span>
                  <span className="text-[11px] ms-2 text-blue-300">({upgradeDisk ? t('upgrade.diskActive', { gb: selected.disk_gb_diff }) : t('upgrade.diskUnchanged')})</span>
                </div>
                <div className="p-3 rounded-xl bg-navy-950/80">
                  <span className="text-slate-400 block">{t('upgrade.priceDiff')}</span>
                  <span className={`ltr-tech font-bold ${selected.monthly_price_net_diff > 0 ? 'text-amber-300' : 'text-emerald-400'}`}>
                    {selected.monthly_price_net_diff >= 0 ? '+' : ''}
                    {formatEur(settings.show_gross_prices ? selected.monthly_price_gross_diff : selected.monthly_price_net_diff, p)}
                  </span>
                </div>
              </div>
            </>
          ) : (
            <p className="text-xs text-slate-400">{t('upgrade.selectPrompt')}</p>
          )}
        </div>
      </div>

      {selected && selected.compatible && (
        <div className="card p-6 space-y-4 border-amber-500/30">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-amber-400" />
            {t('upgrade.safetyTitle')}
          </h2>

          {selected.direction === 'downgrade' && (
            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/40 text-xs text-amber-200 space-y-2">
              <div className="font-bold flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" />{t('upgrade.downgradeWarnTitle')}</div>
              <p>{t('upgrade.downgradeWarnDesc')}</p>
              <label className="flex items-center gap-2 pt-1 cursor-pointer">
                <input type="checkbox" checked={confirmDowngrade} onChange={(e) => setConfirmDowngrade(e.target.checked)} />
                {t('upgrade.downgradeCheck')}
              </label>
            </div>
          )}

          {selected.disk_upgrade_possible && (
            <div className="p-4 rounded-xl bg-navy-950/80 border border-slate-700 space-y-2.5 text-xs">
              <label className="flex items-center gap-2 font-semibold text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={upgradeDisk}
                  onChange={(e) => { setUpgradeDisk(e.target.checked); if (!e.target.checked) setConfirmDiskIrreversible(false); }}
                />
                {t('upgrade.diskUpgradeCheck', { gb: selected.spec.disk_gb })}
              </label>
              <p className="text-slate-400 leading-relaxed">{t('upgrade.diskUpgradeDesc')}</p>
              {upgradeDisk && (
                <label className="flex items-center gap-2 text-rose-300 pt-1 cursor-pointer">
                  <input type="checkbox" checked={confirmDiskIrreversible} onChange={(e) => setConfirmDiskIrreversible(e.target.checked)} />
                  {t('upgrade.diskIrreversibleCheck')}
                </label>
              )}
            </div>
          )}

          {preview.server_status !== 'off' && (
            <div className="space-y-2 text-xs">
              <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                <input type="checkbox" checked={confirmPoweroff} onChange={(e) => setConfirmPoweroff(e.target.checked)} />
                {t('upgrade.poweroffCheck')}
              </label>
              <label className="flex items-center gap-2 text-slate-300 cursor-pointer ms-5">
                <input type="checkbox" checked={autoPoweronAfter} onChange={(e) => setAutoPoweronAfter(e.target.checked)} />
                {t('upgrade.autoPoweronCheck')}
              </label>
            </div>
          )}

          <label className="flex items-center gap-2 text-xs font-semibold text-blue-300 pt-2 border-t border-slate-800 cursor-pointer">
            <input type="checkbox" checked={confirmUpgrade} onChange={(e) => setConfirmUpgrade(e.target.checked)} />
            {t('upgrade.finalConfirmCheck', { from: preview.current_spec.name.toUpperCase(), to: selected.spec.name.toUpperCase() })}
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <span className="text-[11px] text-slate-400">{t('detail.priceDisclaimer')}</span>
            <button disabled={!canExecute || submitting} onClick={handleExecute} className="btn-primary px-6 py-2.5">
              <ArrowUpCircle className="w-4 h-4" />
              {submitting ? t('upgrade.startingBtn') : t('upgrade.executeBtn')}
            </button>
          </div>
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="p-4 border-b border-slate-800 text-sm font-semibold text-white">
          {t('upgrade.tableTitle', { loc: preview.location.toUpperCase() })}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-navy-800/70 text-slate-400">
              <tr>
                <th className="text-start p-3.5">{t('upgrade.colPlan')}</th>
                <th className="text-start p-3.5">{t('upgrade.colResources')}</th>
                <th className="text-start p-3.5">{t('upgrade.colMonthly')}</th>
                <th className="text-start p-3.5">{t('upgrade.colDiff')}</th>
                <th className="text-start p-3.5">{t('upgrade.colCompat')}</th>
                <th className="text-end p-3.5">{t('common.select')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {preview.targets.map((tg) => (
                <tr key={tg.spec.name} className={`${selected?.spec.name === tg.spec.name ? 'bg-blue-600/15' : ''} ${!tg.compatible ? 'opacity-55' : ''}`}>
                  <td className="p-3.5 ltr-tech font-bold text-white uppercase">{tg.spec.name}</td>
                  <td className="p-3.5 ltr-tech text-slate-300">{tg.spec.cores} vCPU · {tg.spec.memory_gb} GB · {tg.spec.disk_gb} GB ({tg.spec.architecture})</td>
                  <td className="p-3.5 ltr-tech text-slate-200">{tg.available_in_location ? formatEur(settings.show_gross_prices ? tg.spec.monthly_price_gross : tg.spec.monthly_price_net, p) : '—'}</td>
                  <td className="p-3.5 ltr-tech">
                    {tg.available_in_location ? (
                      <span className={tg.monthly_price_net_diff > 0 ? 'text-amber-300' : 'text-emerald-400'}>
                        {tg.monthly_price_net_diff >= 0 ? '+' : ''}{formatEur(settings.show_gross_prices ? tg.monthly_price_gross_diff : tg.monthly_price_net_diff, p)}
                      </span>
                    ) : '—'}
                  </td>
                  <td className="p-3.5">
                    {tg.compatible ? (
                      <span className="text-emerald-400">
                        {t('upgrade.compatible')} ({tg.direction === 'upgrade' ? t('upgrade.dirUpgrade') : tg.direction === 'downgrade' ? t('upgrade.dirDowngrade') : t('upgrade.dirLateral')})
                      </span>
                    ) : (
                      <span className="text-rose-400">{tg.incompatibility_reasons[0]}</span>
                    )}
                  </td>
                  <td className="p-3.5 text-end">
                    <button
                      type="button"
                      disabled={!tg.compatible}
                      onClick={() => handleSelectTarget(tg)}
                      className={selected?.spec.name === tg.spec.name ? 'btn-primary py-1 px-3 text-xs' : 'btn-secondary py-1 px-3 text-xs'}
                    >
                      {selected?.spec.name === tg.spec.name ? t('common.selected') : t('common.select')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
