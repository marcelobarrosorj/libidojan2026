import { useState, useEffect } from 'react';
import { OwnerInvites } from './OwnerInvites';
import { Shield, Trash2, Ban, RotateCcw, ImageOff } from 'lucide-react';
import { User, Report, AdminLog } from '../types';
import { ProtectedImage } from './ProtectedImage';
import { getAllUsersAdmin, updateUserProfile } from '../services/users';
import { getReports, getAdminLogs, createAdminLog, removerFotoUsuarioAdmin } from '../services/admin';

interface AdminPanelProps {
  userId?: string;
  currentUser?: User | null;
}

export function AdminPanel({ userId, currentUser }: AdminPanelProps) {
  const [users, setUsers] = useState<User[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [adminLogs, setAdminLogs] = useState<AdminLog[]>([]);
  const [activeTab, setActiveTab] = useState<'users' | 'reports' | 'logs' | 'invites'>('users');
  const [removendoFoto, setRemovendoFoto] = useState<string>('');
  const [erroModeracao, setErroModeracao] = useState<string>('');

  const normPlan = String(currentUser?.plan || '').trim().toLowerCase();
  const normRole = String(currentUser?.role || '').trim().toLowerCase();
  const propCanManageInvites =
    normPlan === 'owner' || normPlan === 'admin' || normRole === 'owner' || normRole === 'admin';
  const [dbCanManageInvites, setDbCanManageInvites] = useState(false);

  useEffect(() => {
    if (propCanManageInvites) {
      setDbCanManageInvites(true);
      return;
    }
    let ativo = true;
    import('../services/supabase').then(({ supabase }) => {
      supabase.auth.getUser().then(async ({ data }) => {
        const uid = data?.user?.id || userId;
        if (!uid) return;
        const { data: u } = await supabase
          .from('users')
          .select('role, plan')
          .eq('user_id', String(uid))
          .maybeSingle();
        if (!ativo || !u) return;
        const r = String((u as any).role || '').trim().toLowerCase();
        const p = String((u as any).plan || '').trim().toLowerCase();
        if (r === 'owner' || r === 'admin' || p === 'owner' || p === 'admin') {
          setDbCanManageInvites(true);
        }
      }).catch(() => {});
    }).catch(() => {});
    return () => { ativo = false; };
  }, [propCanManageInvites, userId]);

  const canManageInvites = propCanManageInvites || dbCanManageInvites;

  useEffect(() => {
    fetchData();
  }, [userId]);

  const fetchData = async () => {
    const fetchedUsers = await getAllUsersAdmin();
    setUsers(fetchedUsers);
    const fetchedReports = await getReports();
    setReports(fetchedReports);
    const fetchedLogs = await getAdminLogs();
    setAdminLogs(fetchedLogs);
  };

  const handleBanUser = async (user: User) => {
    if (!userId) return;
    const targetUid = user.user_id || user.id;
    if (!targetUid) return;

    const newBanStatus = !user.isBanned;
    setUsers(prev => prev.map(u => (u.user_id === targetUid || u.id === targetUid) ? { ...u, isBanned: newBanStatus } : u));

    await updateUserProfile(targetUid, { is_banned: newBanStatus });
    await createAdminLog({
      adminId: userId,
      action: newBanStatus ? 'BAN_USER' : 'UNBAN_USER',
      targetId: targetUid
    });

    const newLogs = await getAdminLogs();
    setAdminLogs(newLogs);
  };

  const handleDeleteUser = async (user: User) => {
    if (!userId) return;
    const targetUid = user.user_id || user.id;
    if (!targetUid) return;

    const confirmDelete = window.confirm(`Atenção: Soft delete em ${user.nickname || user.name || 'User'}?`);
    if (confirmDelete) {
      setUsers(prev => prev.map(u => (u.user_id === targetUid || u.id === targetUid) ? { ...u, isDeleted: true } : u));

      await updateUserProfile(targetUid, { is_deleted: true });
      await createAdminLog({
        adminId: userId,
        action: 'DELETE_USER',
        targetId: targetUid
      });

      const newLogs = await getAdminLogs();
      setAdminLogs(newLogs);
    }
  };

  const handleRestoreUser = async (user: User) => {
    if (!userId) return;
    const targetUid = user.user_id || user.id;
    if (!targetUid) return;

    setUsers(prev => prev.map(u => (u.user_id === targetUid || u.id === targetUid) ? { ...u, isDeleted: false } : u));

    await updateUserProfile(targetUid, { is_deleted: false });
    await createAdminLog({
      adminId: userId,
      action: 'RESTORE_USER',
      targetId: targetUid
    });

    const newLogs = await getAdminLogs();
    setAdminLogs(newLogs);
  };

  const handleRemovePhoto = async (user: User, photoUrl: string) => {
    const targetUid = user.user_id || user.id;
    if (!targetUid || removendoFoto) return;
    const reason = window.prompt(
      `Motivo da remoção da foto de ${user.nickname || user.name || 'usuário'}:`,
      'Foto inadequada'
    );
    if (reason === null) return;
    const restantes = (Array.isArray(user.photos) ? user.photos.filter(Boolean) : [])
      .filter((foto) => foto !== photoUrl).length;
    const aviso = restantes === 0
      ? 'É a única foto: a galeria ficará vazia e o perfil oculto do Radar, busca e feed até enviar outra foto. O chat existente continua.'
      : `Restarão ${restantes} foto(s) na galeria.`;
    if (!window.confirm(`Excluir esta foto inadequada?\n\n${aviso}\n\nO usuário será avisado de que a reincidência poderá causar suspensão ou banimento.`)) return;

    setRemovendoFoto(`${targetUid}:${photoUrl}`);
    setErroModeracao('');
    try {
      const resultado = await removerFotoUsuarioAdmin(targetUid, photoUrl, reason.trim() || 'Foto inadequada');
      setUsers(prev => prev.map(u => {
        if ((u.user_id || u.id) !== targetUid) return u;
        const photos = (Array.isArray(u.photos) ? u.photos.filter(Boolean) : []).filter(foto => foto !== photoUrl);
        return {
          ...u,
          photos,
          gallery: photos,
          photo_url: resultado.photo_pending ? '' : (photos[0] || ''),
          photo_moderation_pending: resultado.photo_pending,
          photo_moderation_notice: resultado.notice,
          photo_moderation_at: new Date().toISOString(),
        };
      }));
      setAdminLogs(await getAdminLogs());
      if (resultado.storage_error) {
        setErroModeracao('Foto removida do perfil e do feed, mas o arquivo do Storage não foi apagado. Verifique a permissão do bucket photos.');
      }
    } catch (e: any) {
      setErroModeracao(e?.message || 'Não foi possível remover a foto.');
    } finally {
      setRemovendoFoto('');
    }
  };

  return (
    <div className="flex flex-col flex-1 bg-[var(--libido-bg)] text-[var(--libido-text)] overflow-y-auto pb-[40px] no-scrollbar">
      <div className="px-4 py-6 border-b border-[var(--libido-border)]">
        <h2 className="text-2xl font-fraunces font-medium text-[var(--libido-accent)] flex items-center gap-2">
          <Shield className="w-6 h-6" />
          MASTER ADMIN
        </h2>
        <p className="text-sm text-[var(--libido-muted)] mt-1">Controle total de governança do app.</p>
      </div>

      <div className="flex flex-wrap px-4 pt-4 mb-4 gap-2">
        <button onClick={() => setActiveTab('users')} className={`px-3 py-2 rounded-xl border font-bold text-xs ${activeTab === 'users' ? 'border-[var(--libido-accent)] bg-[var(--libido-accent)]/15 text-[var(--libido-text)]' : 'border-[var(--libido-border)] bg-[var(--libido-surface)] text-[var(--libido-muted)]'}`}>Usuários</button>
        <button onClick={() => setActiveTab('reports')} className={`px-3 py-2 rounded-xl border font-bold text-xs ${activeTab === 'reports' ? 'border-[var(--libido-accent)] bg-[var(--libido-accent)]/15 text-[var(--libido-text)]' : 'border-[var(--libido-border)] bg-[var(--libido-surface)] text-[var(--libido-muted)]'}`}>Reports ({reports.length})</button>
        <button onClick={() => setActiveTab('logs')} className={`px-3 py-2 rounded-xl border font-bold text-xs ${activeTab === 'logs' ? 'border-[var(--libido-accent)] bg-[var(--libido-accent)]/15 text-[var(--libido-text)]' : 'border-[var(--libido-border)] bg-[var(--libido-surface)] text-[var(--libido-muted)]'}`}>Auditoria</button>
        {canManageInvites && (
          <button onClick={() => setActiveTab('invites')} className={`px-3 py-2 rounded-xl border font-bold text-xs ${activeTab === 'invites' ? 'border-[var(--libido-accent)] bg-[var(--libido-accent)]/20 text-[var(--libido-text)]' : 'border-[var(--libido-accent)]/40 bg-[var(--libido-accent)]/10 text-[var(--libido-accent)]'}`}>Convites VIP</button>
        )}
      </div>

      {erroModeracao && <div className="mx-4 mb-3 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-bold text-red-300">{erroModeracao}</div>}

      {activeTab === 'invites' && canManageInvites && (
        <div className="px-4 space-y-3">
          <OwnerInvites currentUser={currentUser} />
        </div>
      )}

      {activeTab === 'users' && (
        <div className="px-4 flex flex-col gap-3">
          {users.map(u => {
            const id = u.user_id || u.id;
            return (
              <div key={id || Math.random()} className={`bg-[var(--libido-surface)] border rounded-xl p-4 flex flex-col gap-3 ${u.isDeleted ? 'border-red-500/30 opacity-50' : u.isBanned ? 'border-orange-500/50' : 'border-[var(--libido-border)]'}`}>
                <div className="flex items-center gap-3">
                  <ProtectedImage currentUser={currentUser} src={u.photo_url || "https://api.dicebear.com/7.x/avataaars/svg?seed=fallback"} className="w-12 h-12 rounded-full" />
                  <div className="flex-1 min-w-0">
                    <h3 className="font-bold text-[var(--libido-text)] truncate flex items-center gap-2">
                      {u.nickname || u.name || 'User'}
                      {(u.plan === 'admin' || u.plan === 'owner' || u.plan === 'moderator') && <span className="bg-gradient-to-r from-[var(--libido-accent)] to-[var(--libido-accent-hover)] text-[var(--libido-text)] text-[10px] font-black px-1.5 py-0.5 rounded">{u.plan.toUpperCase()}</span>}
                      {u.photo_moderation_pending && <span className="bg-amber-500 text-black text-[10px] font-black px-1.5 py-0.5 rounded">FOTO PENDENTE</span>}
                      {u.isBanned && <span className="bg-orange-500 text-[var(--libido-text)] text-[10px] font-black px-1.5 py-0.5 rounded">BANNED</span>}
                    </h3>
                    <p className="text-[var(--libido-muted)] text-xs truncate">Nº: {u.userNumber || '---'} | @{u.username || u.nickname}</p>
                  </div>
                </div>

                {canManageInvites && (() => {
                  const fotos = Array.from(new Set([
                    ...(Array.isArray(u.photos) ? u.photos.filter(Boolean) : []),
                    ...(u.photo_url ? [u.photo_url] : []),
                  ]));
                  if (!fotos.length) return <p className="text-xs text-[var(--libido-muted)]">Galeria vazia{u.photo_moderation_pending ? ' — aguardando nova foto' : ''}.</p>;
                  return (
                    <div>
                      <p className="mb-2 text-[10px] font-black uppercase tracking-widest text-[var(--libido-muted)]">Moderação de fotos ({fotos.length})</p>
                      <div className="grid grid-cols-3 gap-2">
                        {fotos.map((foto) => (
                          <div key={foto} className="overflow-hidden rounded-xl border border-[var(--libido-border)] bg-black/30">
                            <ProtectedImage currentUser={currentUser} src={foto} className="aspect-square w-full" />
                            <button
                              type="button"
                              disabled={Boolean(removendoFoto)}
                              onClick={() => void handleRemovePhoto(u, foto)}
                              className="flex w-full items-center justify-center gap-1 bg-red-500/15 px-2 py-2 text-[10px] font-black uppercase text-red-400 disabled:opacity-50"
                            >
                              <ImageOff className="h-3.5 w-3.5" />
                              {removendoFoto === `${id}:${foto}` ? 'Removendo…' : 'Excluir foto'}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {((currentUser?.plan === 'owner') || (currentUser?.plan === 'admin' && u.plan !== 'owner' && u.plan !== 'admin') || (currentUser?.plan === 'moderator' && u.plan !== 'owner' && u.plan !== 'admin' && u.plan !== 'moderator')) && (
                  <div className="flex gap-2">
                    <button onClick={() => handleBanUser(u)} className={`flex-1 py-2 text-xs font-bold rounded-lg ${u.isBanned ? 'bg-orange-500/20 text-orange-500 hover:bg-orange-500/30' : 'bg-red-500/10 text-red-500 hover:bg-red-500/20'}`}>
                      <Ban className="w-4 h-4 mx-auto mb-1" />
                      {u.isBanned ? 'DESBANIR' : 'BANIR'}
                    </button>
                    {u.isDeleted ? (
                      <button onClick={() => handleRestoreUser(u)} className="flex-1 bg-green-500/10 text-green-500 py-2 text-xs font-bold rounded-lg hover:bg-green-500/20">
                        <RotateCcw className="w-4 h-4 mx-auto mb-1" /> RESTAURAR
                      </button>
                    ) : (
                      <button onClick={() => handleDeleteUser(u)} className="flex-1 bg-red-500/10 text-red-500 py-2 text-xs font-bold rounded-lg hover:bg-red-500/20">
                        <Trash2 className="w-4 h-4 mx-auto mb-1" /> EXCLUIR
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {activeTab === 'reports' && (
        <div className="px-4 flex flex-col gap-3">
          {reports.length === 0 ? (
            <p className="text-[var(--libido-muted)] text-center mt-10">Nenhuma denúncia no momento.</p>
          ) : (
            reports.map(r => (
              <div key={r.id} className="bg-[var(--libido-surface)] border border-[var(--libido-border)] rounded-xl p-4">
                <p className="text-red-400 font-bold mb-1">Denúncia</p>
                <p className="text-[var(--libido-text)] text-sm mb-2">{r.reason}</p>
                <div className="text-xs text-[var(--libido-muted)]">
                  From: {r.reporterId} <br />
                  Target: {r.targetUserId} <br />
                  Status: {r.status}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'logs' && (
        <div className="px-4 flex flex-col gap-2">
          {adminLogs.slice().reverse().map(l => (
            <div key={l.id} className="bg-[var(--libido-surface)] px-3 py-2 rounded-lg flex items-center justify-between">
              <div>
                <span className="font-bold text-[var(--libido-text)] text-xs">{l.action}</span>
                <p className="text-[var(--libido-muted)] text-[10px]">Alvo: {l.targetId}{l.details?.reason ? ` · ${String(l.details.reason)}` : ''}{l.details?.photo_pending ? ' · foto pendente' : ''}</p>
              </div>
              <span className="text-[var(--libido-muted)] text-[10px]">{new Date(l.timestamp).toLocaleTimeString()}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}