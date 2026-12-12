import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Cloud, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useI18n } from '../i18n/useI18n';
import { LanguageSwitcher } from '../components/LanguageSwitcher';

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [requiresTotp, setRequiresTotp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await login(username.trim(), password, requiresTotp ? totpCode.trim() : undefined);
      if (res.requires_totp) {
        setRequiresTotp(true);
      } else {
        navigate('/', { replace: true });
      }
    } catch (err: any) {
      setError(err.message || t('login.error'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-navy-950 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md flex justify-end mb-3">
        <LanguageSwitcher />
      </div>

      <div className="card w-full max-w-md p-8 border-slate-800">
        <div className="flex flex-col items-center text-center mb-8">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-500/25 mb-4">
            <Cloud className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-xl font-bold text-white">{t('login.title')}</h1>
          <p className="text-xs text-slate-400 mt-1 ltr-tech">{t('app.subtitle')}</p>
        </div>

        {error && (
          <div className="mb-5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">{t('login.username')}</label>
            <input
              type="text"
              required
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="input-field ltr-tech"
              placeholder="admin"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">{t('login.password')}</label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input-field ltr-tech"
              placeholder="••••••••••••"
            />
          </div>

          {requiresTotp && (
            <div>
              <label className="block text-xs font-medium text-blue-300 mb-1.5 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" />
                {t('login.totpLabel')}
              </label>
              <input
                type="text"
                required
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                className="input-field ltr-tech text-center tracking-widest"
                placeholder="123456"
                autoFocus
              />
            </div>
          )}

          <button type="submit" disabled={loading} className="btn-primary w-full py-3 mt-2">
            <Lock className="w-4 h-4" />
            {loading ? t('login.checking') : requiresTotp ? t('login.verifyBtn') : t('login.submitBtn')}
          </button>
        </form>
      </div>
    </div>
  );
};
