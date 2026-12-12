import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { apiRequest } from '../services/api';
import { BackgroundTaskItem } from '../types';
import { useI18n } from '../i18n/useI18n';

export const TaskProgressBanner: React.FC<{
  taskId: string;
  onComplete?: (task: BackgroundTaskItem) => void;
}> = ({ taskId, onComplete }) => {
  const { t } = useI18n();
  const [task, setTask] = useState<BackgroundTaskItem | null>(null);

  useEffect(() => {
    let active = true;
    const poll = async () => {
      try {
        const data = await apiRequest<BackgroundTaskItem>(`/tasks/${taskId}`);
        if (!active) return;
        setTask(data);
        if (data.status === 'success' || data.status === 'error') {
          if (onComplete) onComplete(data);
          return;
        }
        setTimeout(poll, 2000);
      } catch {
        if (active) setTimeout(poll, 3000);
      }
    };
    poll();
    return () => {
      active = false;
    };
  }, [taskId]);

  if (!task) {
    return (
      <div className="card p-4 border-blue-500/30 flex items-center gap-3 text-sm text-blue-300">
        <Loader2 className="w-5 h-5 animate-spin" />
        {t('common.pollingTask')}
      </div>
    );
  }

  return (
    <div
      className={`card p-5 border ${
        task.status === 'success'
          ? 'border-emerald-500/40 bg-emerald-950/20'
          : task.status === 'error'
          ? 'border-rose-500/40 bg-rose-950/20'
          : 'border-blue-500/40 bg-blue-950/20'
      }`}
    >
      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2.5">
          {task.status === 'success' && <CheckCircle2 className="w-5 h-5 text-emerald-400" />}
          {task.status === 'error' && <XCircle className="w-5 h-5 text-rose-400" />}
          {(task.status === 'queued' || task.status === 'running') && <Loader2 className="w-5 h-5 text-blue-400 animate-spin" />}
          <span className="font-semibold text-sm text-white">{task.step_message}</span>
        </div>
        <span className="ltr-tech text-xs text-slate-300">{task.progress}%</span>
      </div>
      <div className="w-full h-2 rounded-full bg-navy-950 overflow-hidden">
        <div
          className={`h-full transition-all duration-300 ${
            task.status === 'success' ? 'bg-emerald-500' : task.status === 'error' ? 'bg-rose-500' : 'bg-blue-500'
          }`}
          style={{ width: `${task.progress}%` }}
        />
      </div>
      {task.error_message && <p className="mt-3 text-xs text-rose-300">{task.error_message}</p>}
    </div>
  );
};
