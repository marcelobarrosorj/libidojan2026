import { useState, useEffect, useRef, type MouseEvent } from 'react';
import { Heart, MessageSquare, Lock, Star, ImagePlus, Trash2, MapPin } from 'lucide-react';
import {
  getFeedPosts,
  toggleCurtida,
  getMinhasCurtidas,
  createPost,
  getComentarios,
  adicionarComentario,
  excluirComentario,
  excluirPost,
} from '../services/posts';
import { uploadPhoto } from '../services/uploadPhoto';
import { getUsersByIds, getUserById, updateUserProfile } from '../services/users';
import { Post, User } from '../types';
import { ProtectedImage } from './ProtectedImage';
import { formatUserNumber } from '../utils/formatUserNumber';
import { isDemoEnabled, isDemoId } from '../demo';
import { isUserOnline, formatarTempoOffline } from '../utils/presenceText';
import { formatarCidadeBairro } from '../services/localizacao';
import { obterCheckinAtivo } from '../services/checkin';
import { CheckinModal } from './CheckinModal';
import { saudacaoPorHorario } from '../utils/saudacao';

interface FeedProps {
  currentUser?: User | null;
  isPremium?: boolean;
  onShowPremiumModal?: () => void;
  navigate?: (tab: string, params?: any) => void;
}

const DEFAULT_AVATAR = 'https://api.dicebear.com/7.x/avataaars/svg?seed=fallback';
const DEFAULT_POST_IMAGE = 'https://images.unsplash.com/photo-1598156172159-242147bab38d?q=80&w=300';
const JANELA_24H_MS = 24 * 60 * 60 * 1000;

export function Feed({ isPremium, onShowPremiumModal, navigate, currentUser }: FeedProps) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [likes, setLikes] = useState<Record<string, number>>({});
  const [curtidos, setCurtidos] = useState<Record<string, boolean>>({});
  const [limit, setLimit] = useState(50);
  const [novoTexto, setNovoTexto] = useState('');
  const [novoArquivo, setNovoArquivo] = useState<File | null>(null);
  const [publicando, setPublicando] = useState(false);
  const [showCheckin, setShowCheckin] = useState(false);
  const inputArquivo = useRef<HTMLInputElement>(null);
  const [comentariosAbertos, setComentariosAbertos] = useState<Record<string, boolean>>({});
  const [comentarios, setComentarios] = useState<Record<string, any[]>>({});
  const [novoComentario, setNovoComentario] = useState<Record<string, string>>({});
  const [carregandoComentarios, setCarregandoComentarios] = useState<Record<string, boolean>>({});

  const meuUid = (currentUser as any)?.user_id || (currentUser as any)?.id || '';
  const userIdsRef = useRef<string[]>([]);

  useEffect(() => {
    const recarregarAutores = async () => {
      const ids = userIdsRef.current;
      if (!ids.length) return;
      try {
        const atualizados = await getUsersByIds(ids);
        setUsers(atualizados);
      } catch {}
    };
    window.addEventListener('profileUpdated', recarregarAutores);
    window.addEventListener('feedUpdated', recarregarAutores);
    return () => {
      window.removeEventListener('profileUpdated', recarregarAutores);
      window.removeEventListener('feedUpdated', recarregarAutores);
    };
  }, []);

  useEffect(() => {
    const unsubscribe = getFeedPosts(async (fetchedPosts) => {
      setPosts((prev) => {
        const chave = (p: any) => (p.userId || '') + '|' + (p.image || '') + '|' + (p.text || '');
        const reais = new Set(fetchedPosts.map(chave));
        const pendentes = prev.filter(
          (p: any) => String(p.id).startsWith('local-') && !reais.has(chave(p))
        );
        return [...pendentes, ...fetchedPosts];
      });

      const uniqueUserIds = new Set<string>();
      fetchedPosts.forEach((p) => {
        if (p.userId) uniqueUserIds.add(p.userId);
      });
      if (uniqueUserIds.size > 0) {
        const listaIds = Array.from(uniqueUserIds);
        userIdsRef.current = listaIds;
        const newUsers = await getUsersByIds(listaIds);
        setUsers(newUsers);
      }
    });
    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, [limit]);

  useEffect(() => {
    if (!meuUid) return;
    getMinhasCurtidas(meuUid)
      .then((ids: string[]) => {
        const mapa: Record<string, boolean> = {};
        (ids || []).forEach((pid) => { mapa[pid] = true; });
        setCurtidos(mapa);
      })
      .catch(() => {});
  }, [meuUid]);

  const handleLike = async (id: string) => {
    const post = posts.find((p) => p.id === id);
    const currentLikes = post?.likes || 0;
    const jaCurtido = !!curtidos[id];
    setCurtidos((prev) => ({ ...prev, [id]: !jaCurtido }));
    setLikes((prev) => ({ ...prev, [id]: Math.max(0, (prev[id] ?? currentLikes) + (jaCurtido ? -1 : 1)) }));
    await toggleCurtida(id);
  };

  const handleExcluirPost = async (e: MouseEvent, postId: string) => {
    e.preventDefault();
    e.stopPropagation();
    if (!confirm('Excluir este post do feed?')) return;
    const okDel = await excluirPost(postId);
    if (okDel) {
      setPosts((prev) => prev.filter((p) => p.id !== postId));
    } else {
      alert('Não foi possível excluir o post agora.');
    }
  };

  const toggleComentarios = async (postId: string) => {
    const aberto = !!comentariosAbertos[postId];
    setComentariosAbertos((prev) => ({ ...prev, [postId]: !aberto }));
    if (!aberto && !comentarios[postId]) {
      setCarregandoComentarios((prev) => ({ ...prev, [postId]: true }));
      try {
        const lista: any[] = await getComentarios(postId);
        const ids = Array.from(new Set((lista || []).map((cm: any) => cm.user_id).filter(Boolean)));
        const mapa: Record<string, string> = {};
        if (ids.length > 0) {
          try {
            const us = await getUsersByIds(ids);
            (us || []).forEach((u: any) => { mapa[u.user_id || u.id] = u.nickname || u.name || 'Usuário'; });
          } catch (e) { console.error(e); }
        }
        setComentarios((prev) => ({
          ...prev,
          [postId]: (lista || []).map((cm: any) => ({ ...cm, nickname: mapa[cm.user_id] || 'Usuário' })),
        }));
      } catch (e) { console.error(e); }
      setCarregandoComentarios((prev) => ({ ...prev, [postId]: false }));
    }
  };

  const enviarComentario = async (postId: string) => {
    if (!meuUid) { alert('Entre na sua conta para comentar.'); return; }
    const texto = (novoComentario[postId] || '').trim();
    if (!texto) return;
    try {
      const novo: any = await adicionarComentario(postId, meuUid, texto);
      if (novo) {
        const meuNome = (currentUser as any)?.nickname || (currentUser as any)?.name || 'Usuário';
        setComentarios((prev) => ({ ...prev, [postId]: [...(prev[postId] || []), { ...novo, nickname: meuNome }] }));
        setNovoComentario((prev) => ({ ...prev, [postId]: '' }));
      } else {
        alert('Não foi possível salvar o comentário. Tente novamente.');
      }
    } catch (e) {
      console.error('Erro ao comentar:', e);
      alert('Erro ao comentar. Tente novamente.');
    }
  };

  const enviandoRef = useRef(false);
  const handlePublicar = async () => {
    const texto = novoTexto.trim();
    if (!texto && !novoArquivo) return;
    if (!meuUid) {
      alert('Entre na sua conta para publicar.');
      return;
    }
    if (enviandoRef.current) return;
    enviandoRef.current = true;
    setPublicando(true);
    try {
      let imagem = '';
      if (novoArquivo) {
        const res: any = await uploadPhoto(novoArquivo, meuUid);
        imagem = typeof res === 'string' ? res : (res?.url || res?.publicUrl || res?.data?.publicUrl || '');
      }
      const novoPost: Post = {
        id: '',
        userId: meuUid,
        image: imagem,
        text: texto,
        likes: 0,
        createdAt: Date.now(),
      };
      await createPost(novoPost);

      if (imagem) {
        try {
          const uFresh: any = await getUserById(meuUid);
          const atuais: string[] = uFresh?.photos || (currentUser as any)?.photos || [];
          if (!atuais.includes(imagem)) {
            await updateUserProfile(meuUid, { photos: [...atuais, imagem] });
            window.dispatchEvent(new Event('profileUpdated'));
          }
        } catch (eG) { console.error('FEED-AUTOGALERIA falhou', eG); }
      }

      const meuAvatar =
        (currentUser as any)?.photo_url ||
        ((currentUser as any)?.photos && (currentUser as any).photos[0]) ||
        '';
      setPosts((prev) => [{ ...novoPost, id: 'local-' + Date.now(), avatar: meuAvatar } as any, ...prev]);
      setNovoTexto('');
      setNovoArquivo(null);
      if (inputArquivo.current) inputArquivo.current.value = '';
    } catch (e) {
      console.error('Erro ao publicar:', e);
      alert('Erro ao publicar. Tente novamente.');
    } finally {
      enviandoRef.current = false;
      setPublicando(false);
    }
  };

  const postsVisiveis = posts.slice(0, limit);

  return (
    <div className="flex-1 flex flex-col p-5 bg-[var(--libido-bg)] text-[var(--libido-text)] overflow-y-auto no-scrollbar min-h-0">
      <div className="flex flex-col mb-6 mt-2">
        <div className="text-[var(--libido-accent)] text-[10px] font-bold tracking-[0.2em] uppercase mb-1">{saudacaoPorHorario()}</div>
        <div className="flex justify-between items-center gap-2">
          <h1 className="text-3xl font-fraunces font-medium text-[var(--libido-text)]">Descobrir</h1>
          <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowCheckin(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[var(--libido-accent)]/15 border border-[var(--libido-accent)]/40 text-[var(--libido-accent)] text-[10px] font-black uppercase tracking-wider hover:bg-[var(--libido-accent)]/25 active:scale-95 transition-all"
          >
            <MapPin size={11} />
            Estou aqui
          </button>
          <button
            type="button"
            onClick={() => navigate?.('search', { onlyOnline: true })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-green-500/15 border border-green-500/40 text-green-300 text-[10px] font-black uppercase tracking-wider hover:bg-green-500/25 active:scale-95 transition-all shrink-0"
          >
            <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />
            Online
          </button>
          </div>
        </div>
      </div>

      {/* Criar publicacao */}
      <div className="bg-[var(--libido-surface-2)]/60 border border-[var(--libido-border)] rounded-[2rem] p-4 mb-6 shrink-0">
        <div className="flex items-center gap-3 mb-3">
          <ProtectedImage
            currentUser={currentUser}
            src={(currentUser as any)?.photo_url || DEFAULT_AVATAR}
            alt="avatar"
            className="w-9 h-9 rounded-full border border-[var(--libido-border)]"
          />
          <input
            value={novoTexto}
            onChange={(e) => setNovoTexto(e.target.value)}
            placeholder="Compartilhe algo..."
            maxLength={500}
            className="flex-1 bg-[var(--libido-bg)] border border-[var(--libido-border)] rounded-xl px-4 py-2.5 text-sm text-[var(--libido-text)] placeholder:text-[var(--libido-muted)] outline-none focus:border-[var(--libido-accent)]"
          />
        </div>
        {novoArquivo && (
          <div className="flex items-center justify-between bg-[var(--libido-bg)] border border-[var(--libido-border)] rounded-xl px-3 py-2 mb-3">
            <span className="text-xs text-[var(--libido-muted)] truncate">{novoArquivo.name}</span>
            <button
              onClick={() => { setNovoArquivo(null); if (inputArquivo.current) inputArquivo.current.value = ''; }}
              className="text-xs text-red-400 font-bold"
            >
              Remover
            </button>
          </div>
        )}
        <div className="flex items-center justify-between">
          <button
            onClick={() => inputArquivo.current?.click()}
            className="flex items-center gap-1.5 text-xs font-bold text-[var(--libido-muted)] hover:text-[var(--libido-accent)] transition-colors"
          >
            <ImagePlus size={16} /> Foto
          </button>
          <input
            ref={inputArquivo}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => setNovoArquivo(e.target.files?.[0] || null)}
          />
          <button
            onClick={handlePublicar}
            disabled={publicando || (!novoTexto.trim() && !novoArquivo)}
            className="bg-gradient-to-r from-[var(--libido-accent)] to-[var(--libido-accent-hover)] text-[var(--libido-text)] font-black text-[10px] px-6 py-2 rounded-xl uppercase tracking-widest disabled:opacity-40 active:scale-95 transition-all"
          >
            {publicando ? 'Publicando...' : 'Publicar'}
          </button>
        </div>
      </div>

      {/* Stories list (um por usuario ativo) */}
      <div className="flex gap-4 overflow-x-auto pb-4 no-scrollbar shrink-0">
        {posts.filter((p, i, arr) => arr.findIndex((x) => x.userId === p.userId) === i).slice(0, 12).map((f) => {
          const author = users.find((u) => u.user_id === f.userId || u.id === f.userId);
          return (
            <div
              key={f.id}
              className="flex flex-col items-center gap-1.5 shrink-0 cursor-pointer relative"
              onClick={() => author && navigate?.('viewprofile', { user: author })}
            >
              {f.userId === meuUid && (
                <button
                  type="button"
                  onClick={(e) => handleExcluirPost(e, f.id)}
                  className="absolute top-0 right-0 z-10 w-6 h-6 rounded-full bg-black/75 hover:bg-red-600 text-white flex items-center justify-center text-xs font-bold border border-white/20"
                  aria-label="Excluir post"
                  title="Excluir post"
                >
                  ✕
                </button>
              )}
              <div className="relative w-16 h-16 rounded-full p-0.5 border-2 border-[var(--libido-accent)] shadow-[0_0_15px_rgba(255,179,0,0.2)]">
                <ProtectedImage
                  currentUser={currentUser}
                  src={(f as any).avatar || author?.photo_url || DEFAULT_AVATAR}
                  alt="avatar"
                  className="w-full h-full rounded-full border border-black"
                />
                {author && (
                  <span
                    className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-[var(--libido-bg)] ${
                      isUserOnline(author) ? 'bg-green-500' : 'bg-neutral-500'
                    }`}
                  />
                )}
              </div>
              <span className="text-[10px] font-black text-[var(--libido-muted)] opacity-70 truncate max-w-[80px] tracking-wider uppercase">
                {(f as any).nickname || author?.nickname || author?.name || 'User'}{' '}
                {author?.userNumber ? `#${formatUserNumber(author.userNumber)}` : ''}
              </span>
            </div>
          );
        })}
      </div>

      <div className="h-[1px] bg-white/5 my-4"></div>

      {/* Lista de Posts */}
      <div className="space-y-6">
        {postsVisiveis.length === 0 && !isDemoEnabled && (
          <div className="text-center py-10 px-4 bg-white/5 rounded-2xl border border-[var(--libido-border)]">
            <p className="text-[var(--libido-muted)] opacity-80 text-sm">Ainda não há publicações no feed.</p>
            <p className="text-[var(--libido-text)] font-semibold mt-2 text-sm">Seja a primeira pessoa a compartilhar algo.</p>
          </div>
        )}
        {postsVisiveis.map((post) => {
          const authorRaw = users.find((u) => u.user_id === post.userId || u.id === post.userId);
          const author =
            post.userId === meuUid && currentUser
              ? ({ ...(authorRaw || {}), ...currentUser } as User)
              : authorRaw;
          const isDemo = isDemoId(post.id);
          const ehMeuPost = post.userId === meuUid && !isDemo;

          return (
            <div
              key={post.id}
              className="bg-[var(--libido-surface-2)]/60 backdrop-blur-xl border border-[var(--libido-border)] rounded-[2rem] p-5 shadow-2xl relative overflow-hidden"
            >
              {isDemo && (
                <div className="absolute top-0 left-0 w-full bg-[var(--libido-accent)]/20 text-center py-1">
                  <span className="text-[9px] font-black tracking-widest uppercase text-[var(--libido-accent)]">
                    Conteúdo de demonstração
                  </span>
                </div>
              )}
              <div className={`flex items-center justify-between mb-4 ${isDemo ? 'mt-4' : ''}`}>
                <div
                  className="flex items-center gap-3 cursor-pointer hover:opacity-80 transition-opacity"
                  onClick={() => author && navigate?.('viewprofile', { user: author })}
                >
                  <div className="relative shrink-0">
                    <ProtectedImage
                      currentUser={currentUser}
                      src={(post as any).avatar || author?.photo_url || DEFAULT_AVATAR}
                      alt="avatar"
                      className="w-9 h-9 rounded-full border border-[var(--libido-border)]"
                    />
                    {author && (
                      <span
                        className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-[var(--libido-bg)] ${
                          isUserOnline(author) ? 'bg-green-500' : 'bg-neutral-500'
                        }`}
                      />
                    )}
                  </div>
                  <div>
                    <h3 className="text-xs font-black uppercase text-[var(--libido-text)] tracking-widest flex items-center">
                      {(post as any).nickname || author?.nickname || author?.name || 'User'}
                      {author?.userNumber ? <span className="text-[9px] opacity-50 ml-1">#{formatUserNumber(author.userNumber)}</span> : null}
                      {author && typeof (author as any).createdAt === 'number' && (author as any).createdAt > 0 && (author as any).createdAt >= Date.now() - 604800000 && (
                        <span className="text-[8px] font-black uppercase tracking-wider bg-[var(--libido-accent)]/20 text-[var(--libido-accent)] px-1.5 py-0.5 rounded-full ml-1">
                          NOVO
                        </span>
                      )}
                    </h3>
                    <span className="text-[9px] text-[var(--libido-muted)] font-semibold flex items-center gap-1 flex-wrap">
                      <span>{author ? formatarTempoOffline(author) : 'Membro'}</span>
                      {author && formatarCidadeBairro(author) && (
                        <span className="inline-flex items-center gap-0.5">• <MapPin size={9} className="text-[var(--libido-accent)]" /> {formatarCidadeBairro(author)}</span>
                      )}
                    </span>
                    {author && obterCheckinAtivo(author) && (
                      <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-bold text-[var(--libido-accent)]">
                        <MapPin size={10} /> {obterCheckinAtivo(author)!.place}{obterCheckinAtivo(author)!.message ? ' — ' + obterCheckinAtivo(author)!.message : ''} ({obterCheckinAtivo(author)!.textoTempo})
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {ehMeuPost && (
                    <button
                      type="button"
                      onClick={(e) => handleExcluirPost(e, post.id)}
                      className="p-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 transition-colors"
                      aria-label="Excluir publicação"
                      title="Excluir publicação"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                  <Star size={14} className="text-[var(--libido-accent)] fill-[var(--libido-accent)]" />
                </div>
              </div>

              <div
                className={`relative w-full rounded-2xl overflow-hidden mb-4 border border-[var(--libido-border)] bg-black/50 flex items-center justify-center ${
                  !isPremium && post.id !== postsVisiveis[0]?.id ? 'min-h-[260px]' : ''
                }`}
              >
                <ProtectedImage
                  currentUser={currentUser}
                  src={post.image || DEFAULT_POST_IMAGE}
                  alt="post content"
                  ajuste="contain"
                  revelarAoSegurar={!!isPremium || post.id === postsVisiveis[0]?.id}
                  className={`w-full max-h-[75vh] transition-all duration-700 ${
                    !isPremium && post.id !== postsVisiveis[0]?.id ? 'blur-2xl scale-105 pointer-events-none' : ''
                  }`}
                />
                {!isPremium && post.id !== postsVisiveis[0]?.id && (
                  <div className="absolute inset-0 flex flex-col justify-center items-center p-6 bg-black/60 backdrop-blur-sm text-center">
                    <Lock size={20} className="text-[var(--libido-accent)] mb-2" />
                    <h4 className="text-xs font-black uppercase text-[var(--libido-text)] tracking-wider">Conteúdo Oculto</h4>
                    <p className="text-[var(--libido-muted)] opacity-60 text-[9px] mt-1 font-semibold leading-relaxed px-4">
                      Assine o plano Premium para liberar todas as galerias de posts secretos do Libido.
                    </p>
                    <button
                      onClick={onShowPremiumModal}
                      className="mt-4 bg-gradient-to-r from-[var(--libido-accent)] to-[var(--libido-accent-hover)] text-[var(--libido-text)] font-black text-[9px] px-6 py-2.5 rounded-xl uppercase tracking-widest hover:opacity-90 active:scale-95 transition-all shadow-md shadow-[var(--libido-accent)]/10"
                    >
                      Desbloquear
                    </button>
                  </div>
                )}
              </div>

              {post.text && (
                <p className="text-xs text-[var(--libido-muted)] opacity-90 leading-relaxed font-medium mb-4">{post.text}</p>
              )}

              <div className="flex gap-4 items-center border-t border-[var(--libido-border)] pt-4">
                <button
                  onClick={() => handleLike(post.id)}
                  className="flex items-center gap-1.5 text-xs font-bold text-[var(--libido-muted)] opacity-70 hover:text-red-500 transition-colors"
                >
                  <Heart size={16} className={curtidos[post.id] ? 'fill-red-500 text-red-500' : ''} />
                  <span>{likes[post.id] ?? post.likes}</span>
                </button>
                <button
                  onClick={() => toggleComentarios(post.id)}
                  className="flex items-center gap-1.5 text-xs font-bold text-[var(--libido-muted)] opacity-70 hover:text-blue-500 transition-colors"
                >
                  <MessageSquare size={16} />
                  <span>Comentar</span>
                </button>
              </div>

              {comentariosAbertos[post.id] && (
                <div className="mt-4 pt-4 border-t border-[var(--libido-border)]">
                  {carregandoComentarios[post.id] && (
                    <p className="text-[10px] text-[var(--libido-muted)] mb-2">Carregando comentários...</p>
                  )}
                  {(comentarios[post.id] || []).length === 0 && !carregandoComentarios[post.id] && (
                    <p className="text-[10px] text-[var(--libido-muted)] mb-2">Nenhum comentário ainda. Seja o primeiro!</p>
                  )}
                  {(comentarios[post.id] || []).map((cm: any) => (
                    <div key={cm.id} className="flex items-start justify-between gap-2 mb-2 bg-[var(--libido-bg)] border border-[var(--libido-border)] rounded-xl px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-[10px] font-black uppercase tracking-wider text-[var(--libido-accent)]">{(cm as any).nickname || 'Usuário'}</p>
                        <p className="text-xs text-[var(--libido-text)] break-words">{cm.texto}</p>
                      </div>
                      {cm.user_id === meuUid && (
                        <button
                          onClick={async () => {
                            const okDel = await excluirComentario(cm.id);
                            if (okDel) setComentarios((prev) => ({ ...prev, [post.id]: (prev[post.id] || []).filter((x: any) => x.id !== cm.id) }));
                          }}
                          className="text-[10px] text-red-400 font-bold shrink-0"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  ))}
                  <div className="flex items-center gap-2 mt-2">
                    <input
                      value={novoComentario[post.id] || ''}
                      onChange={(e) => setNovoComentario((prev) => ({ ...prev, [post.id]: e.target.value }))}
                      placeholder="Escreva um comentário..."
                      maxLength={300}
                      className="flex-1 bg-[var(--libido-bg)] border border-[var(--libido-border)] rounded-xl px-3 py-2 text-xs text-[var(--libido-text)] placeholder:text-[var(--libido-muted)] outline-none focus:border-[var(--libido-accent)]"
                    />
                    <button
                      onClick={() => enviarComentario(post.id)}
                      className="bg-gradient-to-r from-[var(--libido-accent)] to-[var(--libido-accent-hover)] text-[var(--libido-text)] font-black text-[10px] px-4 py-2 rounded-xl uppercase tracking-widest active:scale-95 transition-all"
                    >
                      Enviar
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {posts.length > limit && (
          <button
            onClick={() => setLimit((l) => l + 50)}
            className="w-full py-4 text-xs font-bold text-[var(--libido-muted)] opacity-70 bg-white/5 rounded-2xl hover:bg-white/10"
          >
            Carregar Mais ({posts.length - limit} restantes)
          </button>
        )}
      </div>
      {showCheckin && meuUid && (
        <CheckinModal userId={meuUid} currentUser={currentUser} onClose={() => setShowCheckin(false)} />
      )}
    </div>
  );
}