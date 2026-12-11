import React, { useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  requireExactText?: string;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  open,
  title,
  description,
  confirmLabel = 'تایید و اجرا',
  danger = false,
  requireExactText,
  loading = false,
  onConfirm,
  onCancel,
}) => {
  const [typed, setTyped] = useState('');

  if (!open) return null;

  const canConfirm = !requireExactText || typed.trim() === requireExactText.trim();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="card w-full max-w-md p-6 border-slate-700/80">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-3">
            <div className={`p-2.5 rounded-xl ${danger ? 'bg-rose-500/15 text-rose-400' : 'bg-blue-500/15 text-blue-400'}`}>
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h3 className="text-base font-semibold text-white">{title}</h3>
          </div>
          <button onClick={onCancel} className="text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-sm text-slate-300 leading-relaxed mb-4 whitespace-pre-line">{description}</p>

        {requireExactText && (
          <div className="mb-5">
            <label className="block text-xs text-slate-400 mb-2">
              برای تایید، عبارت <span className="ltr-tech text-rose-300 font-semibold px-1.5 py-0.5 rounded bg-rose-500/10">{requireExactText}</span> را دقیقاً تایپ کنید:
            </label>
            <input
              type="text"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              className="input-field ltr-tech"
              placeholder={requireExactText}
              autoFocus
            />
          </div>
        )}

        <div className="flex items-center justify-end gap-3">
          <button type="button" onClick={onCancel} className="btn-secondary" disabled={loading}>
            انصراف
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm();
              setTyped('');
            }}
            disabled={!canConfirm || loading}
            className={danger ? 'btn-danger' : 'btn-primary'}
          >
            {loading ? 'در حال اجرا...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
