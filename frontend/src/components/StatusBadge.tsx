import React from 'react';

const STATUS_MAP: Record<string, { label: string; cls: string }> = {
  running: { label: 'فعال', cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' },
  off: { label: 'خاموش', cls: 'bg-slate-500/15 text-slate-300 border-slate-500/30' },
  starting: { label: 'در حال روشن شدن', cls: 'bg-blue-500/15 text-blue-400 border-blue-500/30' },
  stopping: { label: 'در حال خاموش شدن', cls: 'bg-amber-500/15 text-amber-400 border-amber-500/30' },
  initializing: { label: 'راه‌اندازی اولیه', cls: 'bg-blue-500/15 text-blue-300 border-blue-500/30' },
  rebuilding: { label: 'نصب مجدد OS', cls: 'bg-amber-500/15 text-amber-400 border-amber-500/30' },
  migrating: { label: 'در حال انتقال', cls: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30' },
  success: { label: 'موفق', cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' },
  failure: { label: 'ناموفق', cls: 'bg-rose-500/15 text-rose-400 border-rose-500/30' },
  error: { label: 'خطا', cls: 'bg-rose-500/15 text-rose-400 border-rose-500/30' },
  queued: { label: 'در صف', cls: 'bg-slate-500/15 text-slate-300 border-slate-500/30' },
};

export const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const entry = STATUS_MAP[status?.toLowerCase()] || {
    label: status || 'نامشخص',
    cls: 'bg-slate-500/15 text-slate-300 border-slate-600/40',
  };
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${entry.cls}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      {entry.label}
    </span>
  );
};
