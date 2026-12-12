import React from 'react';
import { useI18n } from '../i18n/useI18n';

const STATUS_STYLE: Record<string, string> = {
  running: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  off: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
  starting: 'bg-blue-500/15 text-blue-400 border-blue-500/30',
  stopping: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
  initializing: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
  rebuilding: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
  migrating: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30',
  success: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  failure: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
  error: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
  queued: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
};

export const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const { t } = useI18n();
  const key = status?.toLowerCase() || 'unknown';
  const cls = STATUS_STYLE[key] || 'bg-slate-500/15 text-slate-300 border-slate-600/40';
  const label = STATUS_STYLE[key] ? t(`status.${key}`) : (status || t('status.unknown'));
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${cls}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
};
