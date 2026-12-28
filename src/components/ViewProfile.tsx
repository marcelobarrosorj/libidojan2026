import { createReport } from '../services/admin';
import { useEffect, useState } from 'react';
import { ArrowLeft, Ban, Trash2, Lock, Users, Flag, MessageCircle, ShieldOff, MapPin } from 'lucide-react';
import { User } from '../types';
import { ProtectedImage } from './ProtectedImage';
import { PhotoGallery } from './PhotoGallery';
import { formatUserNumber } from '../utils/formatUserNumber';
import { isDemoId } from '../demo';
import { getUserById, updateUserProfile, deleteUserProfile } from '../services/users';
import { supabase } from '../services/supabase';
import { registrarVisita } from '../services/visits';
import { isUserOnline, formatarTempoOffline, formatarUsuarioDesde } from '../utils/presenceText';
import { formatarCidadeBairro } from '../services/localizacao';
import { obterCheckinAtivo } from '../services/checkin';

function extrairTextoBio(b: any): string {
  if (!b || typeof b !== 'string') return '';
  const t = b.trim();
  if (t.startsWith('{') && t.includes('isCouple')) {
    try { const p = JSON.parse(t); if (p && typeof p.text === 'string') return p.text; } catch (e) { console.error(e); }
  }
  return b;
}

interface ViewProfileProps {
  currentUser?: User | null;
  user: User;
  navigate?: (tab: string, params?: any) => void;
  isAdmin?: boolean;
  isPremium?: boolean;
  onShowPremiumModal?: () => void;
}

export function ViewProfile({ user, navigate, isPremium, currentUser }: ViewProfileProps) {
  const [showConfirmBan, setShowConfirmBan] = useState(false);
  const [showConfirmDelete, setShowConfirmDelete] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [galleryViewerIndex, setGalleryViewerIndex] = useState<number | null>(null);
  const [perfilHidratado, setPerfilHidratado] = useState<User | null>(null);

  const idPerfil = (user as any)?.user_id || (user as any)?.id || null;

  useEffect(() => {
    setPerfilHidratado(null);
    if (!idPerfil) return;
    let vivo = true;
    getUserById(String(idPerfil))
      .then((completo: any) => {
        if (!vivo || !completo) return;
        setPerfilHidratado(completo);
      })
      .catch(() => {});
    return () => { vivo = false; };
  }, [idPerfil]);

  const perfil = perfilHidratado ? { ...user, ...perfilHidratado } : user;

  const [reportReason, setReportReason] = useState('');
  const [isReporting, setIsReporting] = useState(false);
  const [isFollowing, setIsFollowing] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const [followersCount, setFollowersCount] = useState<number | null>(null);
  const [isBlocked, setIsBlocked] = useState(false);
  const [blockBusy, setBlockBusy] = useState(false);

  useEffect(() => { if (perfil?.user_id) void registrarVisita(perfil.user_id); }, [perfil?.user_id]);

  useEffect(() => {
    let ativo = true;
    const carregar = async () => {
      if (!perfil?.user_id) return;
      try {
        const { data: sess } = await supabase.auth.getSession();
        const meuId = sess?.session?.user?.id;

        const { data: rpcCount, error: errRpcCount } = await supabase.rpc('contar_seguidores', {
          p_user_id: perfil.user_id,
        });
        if (!errRpcCount && typeof rpcCount === 'number') {
          if (ativo) setFollowersCount(rpcCount);
        } else {
          const { count } = await supabase
            .from('follows')
            .select('*', { count: 'exact', head: true })
            .eq('following_id', perfil.user_id);
          if (ativo) setFollowersCount(count ?? 0);
        }

        if (!meuId) return;

        const { data: followRow } = await supabase
          .from('follows')
          .select('id')
          .eq('follower_id', meuId)
          .eq('following_id', perfil.user_id)
          .maybeSingle();
        if (ativo) setIsFollowing(!!followRow);

        const { data: blockRow } = await supabase
          .from('blocks')
          .select('id')
          .eq('blocker_id', meuId)
          .eq('blocked_id', perfil.user_id)
          .maybeSingle();
        if (ativo) setIsBlocked(!!blockRow);
      } catch (e) { console.error(e); }
    };
    void carregar();
    return () => { ativo = false; };
  }, [perfil?.user_id]);

  const alternarSeguir = async () => {
    if (!perfil?.user_id || followBusy) return;
    if (isDemoId(perfil.user_id)) { alert('Não é possível seguir perfis de demonstração.'); return; }
    setFollowBusy(true);
    try {
      const { data: sess } = await supabase.auth.getSession();
      const meuId = sess?.session?.user?.id;
      if (!meuId) { alert('Faça login para seguir.'); return; }
      if (meuId === perfil.user_id) { alert('Você não pode seguir o próprio perfil.'); return; }

      const { data: rpcRes, error: rpcErr } = await supabase.rpc('alternar_seguir', {
        p_target_id: perfil.user_id,
      });

      if (!rpcErr && rpcRes && typeof rpcRes === 'object') {
        const r = rpcRes as any;
        if (r.ok === false) {
          alert(r.erro || 'Não foi possível completar a ação.');
          return;
        }
        setIsFollowing(!!r.following);
        if (typeof r.count === 'number') setFollowersCount(r.count);
        return;
      }

      if (isFollowing) {
        const { error } = await supabase.from('follows').delete().eq('follower_id', meuId).eq('following_id', perfil.user_id);
        if (error) throw error;
        setIsFollowing(false);
        setFollowersCount((c) => Math.max(0, (c ?? 1) - 1));
      } else {
        const { error } = await supabase.from('follows').insert({ follower_id: meuId, following_id: perfil.user_id });
        if (error) throw error;
        setIsFollowing(true);
        setFollowersCount((c) => (c ?? 0) + 1);
      }
    } catch (err: any) {
      alert('Erro ao atualizar: ' + (err?.message || 'tente novamente'));
    } finally {
      setFollowBusy(false);
    }
  };

  const alternarBloqueio = async () => {
    if (!perfil?.user_id || blockBusy) return;
    if (isDemoId(perfil.user_id)) { alert('Não aplicável para perfil de demonstração.'); return; }
    const confirmar = isBlocked
      ? confirm(`Deseja desbloquear ${perfil.nickname || 'este perfil'}?`)
      : confirm(`Bloquear ${perfil.nickname || 'este perfil'}? Vocês deixarão de se seguir e não poderão trocar mensagens.`);
    if (!confirmar) return;

    setBlockBusy(true);
    try {
      const { data: rpcRes, error: rpcErr } = await supabase.rpc('alternar_bloqueio', {
        p_target_id: perfil.user_id,
      });
      if (!rpcErr && rpcRes && typeof rpcRes === 'object') {
        const r = rpcRes as any;
        setIsBlocked(!!r.blocked);
        if (r.blocked) {
          setIsFollowing(false);
          alert('Usuário bloqueado com sucesso.');
          navigate?.('radar');
        } else {
          alert('Usuário desbloqueado.');
        }
        return;
      }

      const { data: sess } = await supabase.auth.getSession();
      const meuId = sess?.session?.user?.id;
      if (!meuId) return;
      if (isBlocked) {
        await supabase.from('blocks').delete().eq('blocker_id', meuId).eq('blocked_id', perfil.user_id);
        setIsBlocked(false);
      } else {
        await supabase.from('blocks').insert({ blocker_id: meuId, blocked_id: perfil.user_id });
        setIsBlocked(true);
        setIsFollowing(false);
        navigate?.('radar');
      }
    } catch (err: any) {
      alert('Erro ao bloquear/desbloquear: ' + (err?.message || 'tente novamente'));
    } finally {
      setBlockBusy(false);
    }
  };

  if (!perfil) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[var(--libido-bg)] text-[var(--libido-muted)] opacity-50 text-xs">
        Perfil não encontrado.
      </div>
    );
  }

  const nickname = perfil.nickname || 'Usuário';
  const photoUrl = perfil.photo_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=256&auto=format&fit=crop';
  const userPhotos: string[] =
    Array.isArray(perfil.photos) && perfil.photos.length > 0
      ? perfil.photos.filter(Boolean).map(String)
      : perfil.photo_url
      ? [perfil.photo_url]
      : [];
  const displayBio = extrairTextoBio(perfil.bio) || '';
  const onlineAgora = isUserOnline(perfil);

  const isCouple = !!perfil.couple_profile;
  const coupleData = perfil.couple_profile || null;

  const handleBanUser = async () => {
    try {
      if (!perfil.user_id) return;
      await updateUserProfile(perfil.user_id, { status: 'banned', is_banned: true });
      alert('Usuário banido com sucesso.');
      navigate?.('feed');
    } catch (err: any) {
      alert('Erro: ' + err.message);
    }
  };

  const handleReport = async () => {
    if (isDemoId(perfil.id || perfil.user_id || '')) {
      alert('Ações de denúncia estão desabilitadas para perfis de demonstração.');
      setShowReportModal(false);
      return;
    }
    if (!reportReason.trim() || !currentUser?.id || !perfil?.user_id) return;
    setIsReporting(true);
    try {
      await createReport({
        reporterId: currentUser.id,
        targetUserId: perfil.user_id,
        reason: reportReason,
      });
      alert('Denúncia enviada com sucesso.');
      setShowReportModal(false);
      setReportReason('');
    } catch {
      alert('Erro ao enviar denúncia.');
    } finally {
      setIsReporting(false);
    }
  };

  const handleDeleteUser = async () => {
    if (currentUser?.plan !== 'owner' && currentUser?.role !== 'owner') {
      alert('Apenas owners podem excluir usuários.');
      return;
    }
    try {
      if (!perfil.user_id) return;
      await deleteUserProfile(perfil.user_id);
      alert('Usuário excluído.');
      navigate?.('feed');
    } catch (err: any) {
      alert('Erro: ' + err.message);
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-[var(--libido-bg)] text-[var(--libido-text)] overflow-y-auto no-scrollbar min-h-0">
      <div className="flex items-center gap-3 px-4 py-4 border-b border-[var(--libido-border)] flex-shrink-0 bg-[var(--libido-bg)]/95 backdrop-blur-xl sticky top-0 z-10">
        <button onClick={() => navigate?.('radar')} className="text-[var(--libido-muted)] opacity-70 hover:text-[var(--libido-text)]"><ArrowLeft size={20} /></button>
        <h2 className="text-sm font-black uppercase tracking-wider flex-1">
          {nickname} {perfil.userNumber ? <span className="text-[10px] text-[var(--libido-muted)] opacity-50 ml-1">#{formatUserNumber(perfil.userNumber)}</span> : null}
        </h2>
        {(
          (currentUser?.plan === 'owner' || currentUser?.role === 'owner') ||
          (currentUser?.plan === 'admin' && perfil.plan !== 'owner' && perfil.plan !== 'admin') ||
          (currentUser?.plan === 'moderator' && perfil.plan !== 'owner' && perfil.plan !== 'admin' && perfil.plan !== 'moderator')
        ) && (
          <div className="flex gap-2">
            <button onClick={() => setShowConfirmBan(true)} className="w-8 h-8 bg-orange-500/10 rounded-lg flex items-center justify-center hover:bg-orange-500/20"><Ban size={14} className="text-orange-400" /></button>
            {(currentUser?.plan === 'owner' || currentUser?.role === 'owner') && (
              <button onClick={() => setShowConfirmDelete(true)} className="w-8 h-8 bg-red-500/10 rounded-lg flex items-center justify-center hover:bg-red-500/20"><Trash2 size={14} className="text-red-400" /></button>
            )}
          </div>
        )}
      </div>

      <div className="p-5 space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="relative w-28 h-28 rounded-full p-0.5 border-2 border-[var(--libido-accent)]/30 shadow-[0_0_30px_rgba(255,179,0,0.1)] mb-4">
            <ProtectedImage currentUser={currentUser} src={photoUrl} alt="avatar" className="w-full h-full rounded-full" />
            <div className={`absolute bottom-1 right-1 w-4 h-4 rounded-full border-2 border-[var(--libido-bg)] ${onlineAgora ? 'bg-green-500' : 'bg-neutral-500'}`} />
          </div>
          <h2 className="text-lg font-black text-[var(--libido-text)] flex items-center justify-center gap-1">
            {nickname} {perfil.userNumber ? <span className="text-[12px] text-[var(--libido-muted)] opacity-50">#{formatUserNumber(perfil.userNumber)}</span> : null}
          </h2>
          <p className={`text-[11px] font-semibold mt-0.5 ${onlineAgora ? 'text-green-400' : 'text-[var(--libido-muted)] opacity-70'}`}>
            {onlineAgora ? 'Online agora' : formatarTempoOffline(perfil)}
          </p>
          {formatarCidadeBairro(perfil) && (
            <p className="text-[11px] font-semibold text-[var(--libido-muted)] mt-1 inline-flex items-center justify-center gap-1">
              <MapPin size={12} className="text-[var(--libido-accent)] shrink-0" />
              <span>{formatarCidadeBairro(perfil)}</span>
            </p>
          )}
          {obterCheckinAtivo(perfil) && (
            <p className="mt-1.5 inline-flex items-center justify-center gap-1 px-3 py-1 rounded-full bg-[var(--libido-accent)]/15 border border-[var(--libido-accent)]/40 text-[11px] font-bold text-[var(--libido-accent)]">
              <MapPin size={12} /> {obterCheckinAtivo(perfil)!.place}{obterCheckinAtivo(perfil)!.message ? ' — ' + obterCheckinAtivo(perfil)!.message : ''} ({obterCheckinAtivo(perfil)!.textoTempo})
            </p>
          )}
          <p className="text-[10px] text-[var(--libido-muted)] opacity-60 mt-0.5">
            {formatarUsuarioDesde(perfil)}
          </p>
          {followersCount !== null && (
            <p className="text-[10px] text-[var(--libido-muted)] opacity-70 font-bold mt-1">{followersCount} seguidores</p>
          )}

          <div className="flex flex-wrap justify-center gap-2.5 mt-4">
            {!isBlocked && (
              <button
                onClick={() => navigate?.('chat', { user: perfil })}
                className="flex items-center gap-2 bg-gradient-to-r from-[var(--libido-accent)] to-[var(--libido-accent-hover)] text-[var(--libido-text)] font-black py-3 px-5 rounded-2xl text-[10px] uppercase tracking-widest hover:opacity-90 shadow-lg shadow-[var(--libido-accent)]/15"
              >
                <MessageCircle size={12} />
                Enviar Mensagem
              </button>
            )}
            {!isBlocked && (
              <button
                onClick={alternarSeguir}
                disabled={followBusy}
                className={`flex items-center gap-2 font-black py-3 px-5 rounded-2xl text-[10px] uppercase tracking-widest transition-all ${isFollowing ? 'bg-white/5 border border-[var(--libido-border)] text-[var(--libido-muted)] opacity-80' : 'bg-[var(--libido-accent)]/15 border border-[var(--libido-accent)]/40 text-[var(--libido-accent)] hover:bg-[var(--libido-accent)]/25'}`}
              >
                <Users size={12} />
                {isFollowing ? 'Seguindo' : 'Seguir'}
              </button>
            )}
            <button onClick={() => setShowReportModal(true)} className="flex items-center gap-2 bg-white/5 border border-[var(--libido-border)] text-[var(--libido-muted)] opacity-80 font-black py-3 px-4 rounded-2xl text-[10px] uppercase tracking-widest hover:bg-white/10">
              <Flag size={12} />
              Denunciar
            </button>
            <button
              onClick={alternarBloqueio}
              disabled={blockBusy}
              className={`flex items-center gap-2 font-black py-3 px-4 rounded-2xl text-[10px] uppercase tracking-widest transition-all ${isBlocked ? 'bg-red-600/30 border border-red-500/40 text-red-300' : 'bg-white/5 border border-[var(--libido-border)] text-[var(--libido-muted)] opacity-80 hover:bg-red-500/10 hover:text-red-400'}`}
            >
              <ShieldOff size={12} />
              {isBlocked ? 'Desbloquear' : 'Bloquear'}
            </button>
          </div>
        </div>

        {isCouple && coupleData && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 px-1 border-b border-[var(--libido-border)] pb-2">
              <Users size={14} className="text-[var(--libido-accent)]" />
              <h3 className="text-[10px] font-black text-[var(--libido-muted)] opacity-70 uppercase tracking-widest">Dados do Casal</h3>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-[var(--libido-surface-2)]/60 border border-[var(--libido-accent)]/20 p-4 rounded-2xl">
                <p className="text-[8px] font-black text-[var(--libido-accent)] tracking-widest uppercase mb-1.5">Ele 👨</p>
                <h4 className="text-sm font-black truncate">{coupleData.maleNickname || 'Parceiro'}</h4>
                <p className="text-[10px] text-[var(--libido-muted)] opacity-70 font-semibold mt-1">{coupleData.maleAge ? `${coupleData.maleAge} anos` : ''}</p>
                <div className="mt-2 pt-2 border-t border-[var(--libido-border)] text-[8px] text-[var(--libido-muted)] opacity-60 font-bold space-y-0.5">
                  <p>Biotipo: <span className="text-[var(--libido-muted)] opacity-80">{coupleData.maleBiotype || 'n/d'}</span></p>
                  <p>Altura: <span className="text-[var(--libido-muted)] opacity-80">{coupleData.maleHeight || 'n/d'}</span></p>
                  <p>Peso: <span className="text-[var(--libido-muted)] opacity-80">{coupleData.maleWeight || 'n/d'}</span></p>
                </div>
              </div>
              <div className="bg-[var(--libido-surface-2)]/60 border border-[var(--libido-accent)]/20 p-4 rounded-2xl">
                <p className="text-[8px] font-black text-[var(--libido-accent)] tracking-widest uppercase mb-1.5">Ela 👩</p>
                <h4 className="text-sm font-black truncate">{coupleData.femaleNickname || 'Parceira'}</h4>
                <p className="text-[10px] text-[var(--libido-muted)] opacity-70 font-semibold mt-1">{coupleData.femaleAge ? `${coupleData.femaleAge} anos` : ''}</p>
                <div className="mt-2 pt-2 border-t border-[var(--libido-border)] text-[8px] text-[var(--libido-muted)] opacity-60 font-bold space-y-0.5">
                  <p>Biotipo: <span className="text-[var(--libido-muted)] opacity-80">{coupleData.femaleBiotype || 'n/d'}</span></p>
                  <p>Altura: <span className="text-[var(--libido-muted)] opacity-80">{coupleData.femaleHeight || 'n/d'}</span></p>
                  <p>Peso: <span className="text-[var(--libido-muted)] opacity-80">{coupleData.femaleWeight || 'n/d'}</span></p>
                </div>
              </div>
            </div>
          </div>
        )}

        {displayBio && (
          <div className="bg-[var(--libido-surface-2)]/60 border border-[var(--libido-border)] p-4 rounded-2xl">
            <p className="text-[8px] font-black text-[var(--libido-muted)] opacity-50 uppercase tracking-wider mb-1.5">Sobre</p>
            <p className="text-xs text-[var(--libido-muted)] opacity-90 font-medium leading-relaxed">{displayBio}</p>
          </div>
        )}

        {!isCouple && (
          <div className="bg-[var(--libido-surface-2)]/60 border border-[var(--libido-border)] p-4 rounded-2xl">
            <p className="text-[8px] font-black text-[var(--libido-muted)] opacity-50 uppercase tracking-wider mb-2">Informações</p>
            <div className="grid grid-cols-2 gap-3 text-[10px] font-bold text-[var(--libido-muted)] opacity-70">
              <p>Gênero: <span className="text-[var(--libido-muted)] opacity-90">{perfil.gender || 'n/d'}</span></p>
              <p>Idade: <span className="text-[var(--libido-muted)] opacity-90">{perfil.age ? `${perfil.age} anos` : 'n/d'}</span></p>
              <p>Biotipo: <span className="text-[var(--libido-muted)] opacity-90">{perfil.biotype || 'n/d'}</span></p>
              <p>Altura: <span className="text-[var(--libido-muted)] opacity-90">{perfil.height ? `${perfil.height} cm` : 'n/d'}</span></p>
            </div>
          </div>
        )}

        <div>
          <h3 className="text-[10px] font-black uppercase tracking-widest text-[var(--libido-muted)] opacity-70 mb-3">Galeria ({userPhotos.length})</h3>
          {userPhotos.length > 0 ? (
            <div className="grid grid-cols-3 gap-2">
              {userPhotos.map((imgUrl: string, idx: number) => (
                <div key={idx} className="aspect-square rounded-xl overflow-hidden border border-[var(--libido-border)] relative">
                  <ProtectedImage currentUser={currentUser} revelarAoSegurar={!!isPremium || idx === 0} src={imgUrl} alt="gallery" onClick={() => { if (isPremium || idx === 0) setGalleryViewerIndex(idx); }} className={`w-full h-full ${!isPremium && idx > 0 ? 'blur-lg' : ''}`} />
                  {!isPremium && idx > 0 && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                      <Lock size={14} className="text-[var(--libido-accent)]" />
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[10px] text-[var(--libido-text)]/20 text-center py-6 font-bold">Nenhuma foto na galeria</p>
          )}
        </div>
      </div>

      {galleryViewerIndex !== null && userPhotos[galleryViewerIndex] && (
        <PhotoGallery
          photos={(isPremium ? userPhotos : userPhotos.slice(0, 1)) as string[]}
          initialIndex={galleryViewerIndex}
          onClose={() => setGalleryViewerIndex(null)}
          currentUser={currentUser}
        />
      )}

      {showReportModal && (
        <div className="fixed inset-0 bg-black/90 z-50 flex items-center justify-center p-6 libido-lightbox">
          <div className="bg-[var(--libido-surface-2)] border border-[var(--libido-border)] rounded-3xl p-6 max-w-xs w-full space-y-4">
            <h3 className="text-sm font-black text-[var(--libido-text)] uppercase text-center">Denunciar Perfil</h3>
            <textarea
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Qual o motivo da denúncia?"
              className="w-full bg-[var(--libido-surface)] border border-[var(--libido-border)] rounded-xl px-4 py-3 text-xs text-[var(--libido-text)] focus:outline-none focus:border-[var(--libido-accent)] h-24 resize-none"
            />
            <div className="flex gap-3">
              <button onClick={() => setShowReportModal(false)} className="flex-1 py-3 bg-white/5 border border-[var(--libido-border)] rounded-xl text-[9px] font-black text-[var(--libido-text)] uppercase tracking-widest">Cancelar</button>
              <button onClick={handleReport} disabled={isReporting} className="flex-1 py-3 bg-red-600 rounded-xl text-[9px] font-black text-[var(--libido-text)] uppercase tracking-widest disabled:opacity-50">Enviar</button>
            </div>
          </div>
        </div>
      )}

      {showConfirmBan && (
        <div className="fixed inset-0 bg-black/90 z-50 flex items-center justify-center p-6 libido-lightbox">
          <div className="bg-[var(--libido-surface-2)] border border-[var(--libido-border)] rounded-3xl p-6 max-w-xs w-full text-center space-y-4">
            <Ban size={32} className="text-orange-400 mx-auto" />
            <h3 className="text-sm font-black text-[var(--libido-text)] uppercase">Banir {nickname}?</h3>
            <p className="text-[10px] text-[var(--libido-muted)] opacity-60 font-semibold">O usuário será impedido de acessar o app.</p>
            <div className="flex gap-3">
              <button onClick={() => setShowConfirmBan(false)} className="flex-1 py-3 bg-white/5 border border-[var(--libido-border)] rounded-xl text-[9px] font-black text-[var(--libido-text)] uppercase tracking-widest">Cancelar</button>
              <button onClick={handleBanUser} className="flex-1 py-3 bg-orange-500 rounded-xl text-[9px] font-black text-black uppercase tracking-widest">Confirmar Ban</button>
            </div>
          </div>
        </div>
      )}

      {showConfirmDelete && (
        <div className="fixed inset-0 bg-black/90 z-50 flex items-center justify-center p-6 libido-lightbox">
          <div className="bg-[var(--libido-surface-2)] border border-[var(--libido-border)] rounded-3xl p-6 max-w-xs w-full text-center space-y-4">
            <Trash2 size={32} className="text-red-400 mx-auto" />
            <h3 className="text-sm font-black text-[var(--libido-text)] uppercase">Excluir {nickname}?</h3>
            <p className="text-[10px] text-[var(--libido-muted)] opacity-60 font-semibold">O perfil será removido e bloqueado de acesso.</p>
            <div className="flex gap-3">
              <button onClick={() => setShowConfirmDelete(false)} className="flex-1 py-3 bg-white/5 border border-[var(--libido-border)] rounded-xl text-[9px] font-black text-[var(--libido-text)] uppercase tracking-widest">Cancelar</button>
              <button onClick={handleDeleteUser} className="flex-1 py-3 bg-red-600 rounded-xl text-[9px] font-black text-[var(--libido-text)] uppercase tracking-widest">Excluir</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
