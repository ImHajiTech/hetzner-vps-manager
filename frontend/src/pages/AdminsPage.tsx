import React, { useEffect, useState } from 'react';
import { Edit3, KeyRound, Plus, ShieldCheck, Trash2, Users } from 'lucide-react';
import { apiRequest } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { useI18n } from '../i18n/useI18n';
import { AdminUserRecord, HetznerAccount } from '../types';
import { ConfirmModal } from '../components/ConfirmModal';

const ALL_PERMS = [
  'servers.view',
  'servers.create',
  'servers.power',
  'servers.rename',
  'servers.backups',
  'servers.reset_password',
  'servers.rebuild',
  'servers.upgrade',
  'servers.delete',
  'ssh_keys.manage',
  'firewalls.manage',
  'accounts.manage',
  'audit.view',
  'settings.manage',
];

const PRESETS: Record<string, string[]> = {
  read_only: ['servers.view', 'audit.view'],
  server_operator: [
    'servers.view',
    'servers.create',
    'servers.power',
    'servers.rename',
    'servers.backups',
    'servers.reset_password',
    'servers.upgrade',
    'ssh_keys.manage',
    'firewalls.manage',
  ],
  full_access: ALL_PERMS,
};

export const AdminsPage: React.FC = () => {
  const { admin: currentAdmin, isSuperuser } = useAuth();
  const { t } = useI18n();

  const [admins, setAdmins] = useState<AdminUserRecord[]>([]);
  const [accounts, setAccounts] = useState<HetznerAccount[]>([]);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Create form state
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [isSu, setIsSu] = useState(false);
  const [allAccounts, setAllAccounts] = useState(false);
  const [selectedAccounts, setSelectedAccounts] = useState<number[]>([]);
  const [selectedPerms, setSelectedPerms] = useState<string[]>(PRESETS.server_operator);

  // Edit modal state
  const [editTarget, setEditTarget] = useState<AdminUserRecord | null>(null);
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editActive, setEditActive] = useState(true);
  const [editSu, setEditSu] = useState(false);
  const [editAllAccounts, setEditAllAccounts] = useState(false);
  const [editAccounts, setEditAccounts] = useState<number[]>([]);
  const [editPerms, setEditPerms] = useState<string[]>([]);

  // Reset PW & Delete modals
  const [resetTarget, setResetTarget] = useState<AdminUserRecord | null>(null);
  const [resetNewPw, setResetNewPw] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<AdminUserRecord | null>(null);

  const load = async () => {
    try {
      const [admList, accList] = await Promise.all([
        apiRequest<AdminUserRecord[]>('/admins'),
        apiRequest<HetznerAccount[]>('/accounts'),
      ]);
      setAdmins(admList);
      setAccounts(accList);
    } catch (e: any) {
      setErr(e.message);
    }
  };

  useEffect(() => {
    if (isSuperuser) load();
  }, [isSuperuser]);

  if (!isSuperuser) {
    return <div className="card p-6 border-rose-500/30 text-rose-300 text-sm">{t('admins.superuserOnly')}</div>;
  }

  const toggleItem = <T,>(list: T[], item: T): T[] =>
    list.includes(item) ? list.filter((x) => x !== item) : [...list, item];

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErr(null);
    setMsg(null);
    try {
      await apiRequest('/admins', {
        method: 'POST',
        body: {
          username: username.trim(),
          display_name: displayName.trim(),
          password,
          is_superuser: isSu,
          all_accounts: isSu ? true : allAccounts,
          allowed_account_ids: isSu || allAccounts ? [] : selectedAccounts,
          permissions: isSu ? ALL_PERMS : selectedPerms,
        },
      });
      setUsername('');
      setDisplayName('');
      setPassword('');
      setIsSu(false);
      setAllAccounts(false);
      setSelectedAccounts([]);
      setSelectedPerms(PRESETS.server_operator);
      setMsg(t('admins.createdMsg'));
      await load();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  };

  const openEdit = (u: AdminUserRecord) => {
    setEditTarget(u);
    setEditDisplayName(u.display_name);
    setEditActive(u.is_active);
    setEditSu(u.is_superuser);
    setEditAllAccounts(u.all_accounts);
    setEditAccounts(u.allowed_account_ids || []);
    setEditPerms(u.permissions || []);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setLoading(true);
    setErr(null);
    setMsg(null);
    try {
      await apiRequest(`/admins/${editTarget.id}`, {
        method: 'PATCH',
        body: {
          display_name: editDisplayName.trim(),
          is_active: editActive,
          is_superuser: editSu,
          all_accounts: editSu ? true : editAllAccounts,
          allowed_account_ids: editSu || editAllAccounts ? [] : editAccounts,
          permissions: editSu ? ALL_PERMS : editPerms,
        },
      });
      setEditTarget(null);
      setMsg(t('admins.updatedMsg'));
      await load();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleResetPw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setLoading(true);
    setErr(null);
    try {
      await apiRequest(`/admins/${resetTarget.id}/reset-password`, {
        method: 'POST',
        body: { new_password: resetNewPw },
      });
      setResetTarget(null);
      setResetNewPw('');
      setMsg(t('admins.passwordResetMsg'));
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  };

  const accountNameById = (id: number) => accounts.find((a) => a.id === id)?.name || `#${id}`;

  return (
    <div className="space-y-6 max-w-6xl">
      <div>
        <h1 className="text-2xl font-bold text-white flex items-center gap-2.5">
          <Users className="w-6 h-6 text-blue-400" />
          {t('admins.title')}
        </h1>
        <p className="text-xs text-slate-400 mt-1">{t('admins.subtitle')}</p>
      </div>

      {msg && <div className="card p-3.5 border-emerald-500/40 bg-emerald-950/20 text-xs text-emerald-300">{msg}</div>}
      {err && <div className="card p-3.5 border-rose-500/40 bg-rose-950/20 text-xs text-rose-300">{err}</div>}

      {/* Create New Admin Form */}
      <form onSubmit={handleCreate} className="card p-6 space-y-5">
        <h2 className="text-sm font-semibold text-white">{t('admins.createTitle')}</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-slate-300 mb-1.5">{t('admins.username')}</label>
            <input required value={username} onChange={(e) => setUsername(e.target.value)} placeholder="operator1" className="input-field ltr-tech" />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1.5">{t('admins.displayName')}</label>
            <input required value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Support Operator" className="input-field" />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1.5">{t('admins.password')}</label>
            <input type="password" required minLength={12} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••••••" className="input-field ltr-tech" />
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs text-blue-300 font-medium cursor-pointer">
          <input type="checkbox" checked={isSu} onChange={(e) => setIsSu(e.target.checked)} />
          <ShieldCheck className="w-4 h-4" />
          {t('admins.roleSuperuser')}
        </label>

        {!isSu && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2 border-t border-slate-800/80">
            {/* Hetzner Accounts Scope */}
            <div className="space-y-3">
              <div className="text-xs font-semibold text-slate-200">{t('admins.accountScope')}</div>
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input type="checkbox" checked={allAccounts} onChange={(e) => setAllAccounts(e.target.checked)} />
                {t('admins.allAccounts')}
              </label>
              {!allAccounts && (
                <div className="p-3.5 rounded-xl bg-navy-950/70 border border-slate-800 space-y-2">
                  <div className="text-[11px] text-slate-400">{t('admins.specificAccounts')}</div>
                  {accounts.length === 0 ? (
                    <div className="text-xs text-slate-500">{t('admins.noAccountsHint')}</div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {accounts.map((acc) => {
                        const active = selectedAccounts.includes(acc.id);
                        return (
                          <button
                            key={acc.id}
                            type="button"
                            onClick={() => setSelectedAccounts((prev) => toggleItem(prev, acc.id))}
                            className={`px-3 py-1.5 rounded-lg text-xs border transition-all ${
                              active ? 'bg-blue-600/20 border-blue-500 text-blue-300' : 'bg-navy-900 border-slate-700 text-slate-400'
                            }`}
                          >
                            {acc.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Granular Permissions */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-200">{t('admins.permissionsTitle')}</span>
                <div className="flex gap-1.5 text-[11px]">
                  <button type="button" onClick={() => setSelectedPerms(PRESETS.read_only)} className="px-2 py-1 rounded bg-navy-800 hover:bg-navy-700 text-slate-300">{t('admins.presetReadOnly')}</button>
                  <button type="button" onClick={() => setSelectedPerms(PRESETS.server_operator)} className="px-2 py-1 rounded bg-navy-800 hover:bg-navy-700 text-blue-300">{t('admins.presetOperator')}</button>
                  <button type="button" onClick={() => setSelectedPerms(PRESETS.full_access)} className="px-2 py-1 rounded bg-navy-800 hover:bg-navy-700 text-emerald-300">{t('admins.presetFull')}</button>
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-navy-950/70 border border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {ALL_PERMS.map((perm) => (
                  <label key={perm} className="flex items-center gap-2 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedPerms.includes(perm)}
                      onChange={() => setSelectedPerms((prev) => toggleItem(prev, perm))}
                    />
                    <span className={perm === 'servers.delete' ? 'text-rose-300' : ''}>{t(`perm.${perm}`)}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <button type="submit" disabled={loading} className="btn-primary text-xs">
            <Plus className="w-4 h-4" />
            {t('admins.createBtn')}
          </button>
        </div>
      </form>

      {/* Existing Admins List */}
      <div className="space-y-3">
        {admins.map((u) => {
          const isMe = u.id === currentAdmin?.id;
          return (
            <div key={u.id} className="card p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-white">{u.display_name}</span>
                  <span className="ltr-tech text-xs text-slate-400">@{u.username}</span>
                  {isMe && <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 text-[10px]">{t('admins.youBadge')}</span>}
                  <span className={`px-2 py-0.5 rounded-full text-[11px] ${u.is_superuser ? 'bg-blue-500/20 text-blue-300' : 'bg-slate-700/60 text-slate-300'}`}>
                    {u.is_superuser ? t('admins.badgeSuperuser') : t('admins.badgeSubAdmin')}
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-[11px] ${u.is_active ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/15 text-rose-400'}`}>
                    {u.is_active ? t('common.active') : t('common.inactive')}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                  {u.is_superuser || u.all_accounts ? (
                    <span className="px-2 py-0.5 rounded bg-navy-950 border border-slate-800 text-emerald-300">{t('admins.badgeAllAccounts')}</span>
                  ) : (
                    <>
                      <span className="px-2 py-0.5 rounded bg-navy-950 border border-slate-800 text-amber-300">
                        {t('admins.badgeAccountsCount', { count: u.allowed_account_ids.length })}
                      </span>
                      {u.allowed_account_ids.map((aid) => (
                        <span key={aid} className="px-2 py-0.5 rounded bg-blue-500/10 text-blue-300">{accountNameById(aid)}</span>
                      ))}
                    </>
                  )}
                  <span className="px-2 py-0.5 rounded bg-navy-950 border border-slate-800 text-slate-300">
                    {t('admins.badgePermsCount', { count: u.permissions.length })}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button onClick={() => openEdit(u)} className="btn-secondary py-1.5 px-3 text-xs">
                  <Edit3 className="w-3.5 h-3.5" />
                  {t('common.edit')}
                </button>
                <button onClick={() => setResetTarget(u)} className="btn-secondary py-1.5 px-3 text-xs">
                  <KeyRound className="w-3.5 h-3.5" />
                  {t('admins.resetPwBtn')}
                </button>
                {!isMe && (
                  <button onClick={() => setDeleteTarget(u)} className="btn-danger py-1.5 px-2.5 text-xs">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Edit Modal */}
      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overflow-y-auto">
          <form onSubmit={handleSaveEdit} className="card w-full max-w-2xl p-6 space-y-4 my-8">
            <h3 className="text-base font-bold text-white">{t('admins.editModalTitle', { username: editTarget.username })}</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-slate-300 mb-1">{t('admins.displayName')}</label>
                <input required value={editDisplayName} onChange={(e) => setEditDisplayName(e.target.value)} className="input-field" />
              </div>
              <div className="flex flex-col justify-end gap-2 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={editTarget.id === currentAdmin?.id}
                    checked={editActive}
                    onChange={(e) => setEditActive(e.target.checked)}
                  />
                  {t('admins.activeToggle')}
                </label>
                <label className="flex items-center gap-2 text-blue-300 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={editTarget.id === currentAdmin?.id}
                    checked={editSu}
                    onChange={(e) => setEditSu(e.target.checked)}
                  />
                  {t('admins.badgeSuperuser')}
                </label>
              </div>
            </div>

            {!editSu && (
              <>
                <div className="space-y-2 pt-2 border-t border-slate-800">
                  <div className="text-xs font-semibold text-slate-200">{t('admins.accountScope')}</div>
                  <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                    <input type="checkbox" checked={editAllAccounts} onChange={(e) => setEditAllAccounts(e.target.checked)} />
                    {t('admins.allAccounts')}
                  </label>
                  {!editAllAccounts && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {accounts.map((acc) => {
                        const active = editAccounts.includes(acc.id);
                        return (
                          <button
                            key={acc.id}
                            type="button"
                            onClick={() => setEditAccounts((prev) => toggleItem(prev, acc.id))}
                            className={`px-3 py-1 rounded-lg text-xs border ${
                              active ? 'bg-blue-600/20 border-blue-500 text-blue-300' : 'bg-navy-950 border-slate-700 text-slate-400'
                            }`}
                          >
                            {acc.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-800">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-200">{t('admins.permissionsTitle')}</span>
                    <div className="flex gap-1.5 text-[11px]">
                      <button type="button" onClick={() => setEditPerms(PRESETS.read_only)} className="px-2 py-1 rounded bg-navy-800 text-slate-300">{t('admins.presetReadOnly')}</button>
                      <button type="button" onClick={() => setEditPerms(PRESETS.server_operator)} className="px-2 py-1 rounded bg-navy-800 text-blue-300">{t('admins.presetOperator')}</button>
                      <button type="button" onClick={() => setEditPerms(PRESETS.full_access)} className="px-2 py-1 rounded bg-navy-800 text-emerald-300">{t('admins.presetFull')}</button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs p-3 rounded-xl bg-navy-950/70 border border-slate-800">
                    {ALL_PERMS.map((perm) => (
                      <label key={perm} className="flex items-center gap-2 text-slate-300 cursor-pointer">
                        <input type="checkbox" checked={editPerms.includes(perm)} onChange={() => setEditPerms((prev) => toggleItem(prev, perm))} />
                        <span className={perm === 'servers.delete' ? 'text-rose-300' : ''}>{t(`perm.${perm}`)}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditTarget(null)} className="btn-secondary">{t('common.cancel')}</button>
              <button type="submit" disabled={loading} className="btn-primary">{t('common.save')}</button>
            </div>
          </form>
        </div>
      )}

      {/* Reset Admin Password Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form onSubmit={handleResetPw} className="card w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-semibold text-white">{t('admins.resetModalTitle', { username: resetTarget.username })}</h3>
            <input
              type="password"
              required
              minLength={12}
              value={resetNewPw}
              onChange={(e) => setResetNewPw(e.target.value)}
              placeholder={t('admins.newPasswordPlaceholder')}
              className="input-field ltr-tech"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setResetTarget(null)} className="btn-secondary">{t('common.cancel')}</button>
              <button type="submit" disabled={loading} className="btn-primary">{t('common.save')}</button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Admin Confirmation */}
      {deleteTarget && (
        <ConfirmModal
          open
          danger
          title={t('admins.deleteTitle')}
          description={t('admins.deleteDesc', { username: deleteTarget.username })}
          loading={loading}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={async () => {
            setLoading(true);
            try {
              await apiRequest(`/admins/${deleteTarget.id}`, { method: 'DELETE' });
              setDeleteTarget(null);
              setMsg(t('admins.deletedMsg'));
              await load();
            } catch (e: any) {
              setErr(e.message);
            } finally {
              setLoading(false);
            }
          }}
        />
      )}
    </div>
  );
};
