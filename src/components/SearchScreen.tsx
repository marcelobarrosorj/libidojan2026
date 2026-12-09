import { supabase } from '../services/supabase';
import { useState, useEffect } from 'react';
import { Search, Filter, Users, Sparkles, MapPin, ShieldCheck, RotateCcw, ChevronDown } from 'lucide-react';
import { sanitizarPerfil } from '../utils/profileParser';
import { isUserOnline, formatarTempoOffline } from '../utils/presenceText';
import { formatarCidadeBairro } from '../services/localizacao';

export function SearchScreen(props: any) {
  const [loading, setLoading] = useState(false);
  const [todosPerfis, setTodosPerfis] = useState<any[]>([]);
  const [termo, setTermo] = useState('');

  const [perfilFiltro, setPerfilFiltro] = useState('');
  const [orientacaoFiltro, setOrientacaoFiltro] = useState('');
  const [objetivoFiltro, setObjetivoFiltro] = useState('');
  const [apenasComFoto, setApenasComFoto] = useState(false);
  const [apenasOnline, setApenasOnline] = useState(false);
  const [perfilSelecionado, setPerfilSelecionado] = useState<any | null>(null);

  useEffect(() => {
    let ativo = true;
    setLoading(true);
    supabase
      .from('user_profiles')
      .select('*')
      .limit(5000)
      .then(({ data }) => {
        if (ativo && data) {
          const limpos = data.map((raw: any) => {
            const s = sanitizarPerfil(raw);
            return {
              ...raw,
              ...s,
              is_online: raw.is_online,
              last_seen: raw.last_seen ?? raw.updated_at ?? null,
              updated_at: raw.updated_at ?? null,
              created_at: raw.created_at ?? null,
              city: raw.city ?? '',
              neighborhood: raw.neighborhood ?? '',
              state: raw.state ?? '',
            };
          });
          setTodosPerfis(limpos);
        }
        if (ativo) setLoading(false);
      })
      .then(undefined, () => {
        if (ativo) setLoading(false);
      });
    return () => {
      ativo = false;
    };
  }, []);

  const normalizar = (v: any) =>
    String(v || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  const temFiltroAtivo = Boolean(
    perfilFiltro !== '' ||
      orientacaoFiltro !== '' ||
      objetivoFiltro !== '' ||
      apenasComFoto ||
      apenasOnline ||
      termo.trim() !== ''
  );

  const limparFiltros = () => {
    setPerfilFiltro('');
    setOrientacaoFiltro('');
    setObjetivoFiltro('');
    setApenasComFoto(false);
    setApenasOnline(false);
    setTermo('');
  };

  const resultados = !temFiltroAtivo
    ? []
    : todosPerfis
        .filter((u) => {
          if (apenasOnline && !isUserOnline(u)) return false;
          if (apenasComFoto && !u.foto) return false;

          if (termo.trim() !== '') {
            const t = normalizar(termo);
            const nick = normalizar(u.nome);
            const cid = normalizar(`${u.city || ''} ${u.neighborhood || ''} ${u.state || ''} ${u.location || ''}`);
            const bio = normalizar(u.bioLimpa);
            if (!nick.includes(t) && !cid.includes(t) && !bio.includes(t)) return false;
          }

          if (perfilFiltro === 'casais' && !u.isCasal) return false;
          if (perfilFiltro === 'solteiros' && !u.isHomem) return false;
          if (perfilFiltro === 'solteiras' && !u.isMulher) return false;

          const ori = normalizar(u.orientacao);
          if (orientacaoFiltro === 'hetero' && !ori.includes('hetero')) return false;
          if (orientacaoFiltro === 'bissexual' && !ori.includes('bi')) return false;
          if (orientacaoFiltro === 'liberal' && !ori.includes('liberal') && !ori.includes('swing')) return false;

          if (
            objetivoFiltro === 'troca' &&
            !normalizar(u.bioLimpa).includes('troca') &&
            !normalizar(u.bioLimpa).includes('swing') &&
            !u.isCasal
          )
            return false;
          if (
            objetivoFiltro === 'menage' &&
            !normalizar(u.bioLimpa).includes('menage') &&
            !normalizar(u.bioLimpa).includes('tres') &&
            !ori.includes('bi')
          )
            return false;
          if (
            objetivoFiltro === 'festas' &&
            !normalizar(u.bioLimpa).includes('festa') &&
            !normalizar(u.bioLimpa).includes('club')
          )
            return false;

          return true;
        })
        .sort((a, b) => Number(isUserOnline(b)) - Number(isUserOnline(a)));

  return (
    <div id="libido-search-screen-root" className="w-full min-h-full overflow-y-auto no-scrollbar bg-[var(--libido-bg,#0b0b0e)] text-[var(--libido-text,#f5f5f7)]">
      <div className="w-full max-w-[430px] mx-auto min-h-[calc(100vh-64px)] border-x border-[var(--libido-border,rgba(255,255,255,0.08))] px-3.5 pt-4 pb-24">
        <div className="flex items-center justify-between mb-4 pb-2 border-b border-[var(--libido-border,rgba(255,255,255,0.08))]">
          <div className="flex items-center gap-2">
            <Search className="text-[var(--libido-accent,#d86b3f)]" size={18} />
            <div>
              <h2 className="text-xs font-bold uppercase tracking-widest text-[var(--libido-accent,#d86b3f)]">
                Busca Avançada
              </h2>
              <p className="text-[9px] text-[var(--libido-muted,#9ca3af)]">Filtre perfis rapidamente</p>
            </div>
          </div>
          {temFiltroAtivo && (
            <div className="flex flex-col items-end gap-1">
              <div className="flex items-center gap-1.5">
                <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-[var(--libido-surface-2,#16161d)] border border-[var(--libido-border,rgba(255,255,255,0.1))] text-[var(--libido-accent,#d86b3f)]">
                  {resultados.length} perfis
                </span>
                <button
                  type="button"
                  onClick={limparFiltros}
                  className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/40 border border-[var(--libido-border,rgba(255,255,255,0.1))] text-[9px] font-bold uppercase text-[var(--libido-muted,#9ca3af)] hover:text-white"
                >
                  <RotateCcw size={10} /> Limpar
                </button>
              </div>
              {apenasOnline && <span className="text-[8px] text-green-400 font-bold">(Somente online agora)</span>}
              {apenasComFoto && <span className="text-[8px] text-amber-500 font-bold">(Sem foto ocultos)</span>}
            </div>
          )}
        </div>

        <div className="relative mb-3">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--libido-muted,#9ca3af)]" />
          <input
            type="text"
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            placeholder="Buscar por apelido, cidade, bairro ou texto..."
            className="w-full bg-black/40 border border-[var(--libido-border,rgba(255,255,255,0.1))] rounded-xl pl-8 pr-3 py-2.5 text-[11px] text-[var(--libido-text,#f5f5f7)] focus:border-[var(--libido-accent,#d86b3f)] outline-none"
          />
        </div>

        <div className="bg-[var(--libido-surface-2,#16161d)] p-3 rounded-xl border border-[var(--libido-border,rgba(255,255,255,0.08))] mb-4 space-y-2.5">
          <div className="flex items-center gap-2">
            <Users size={14} className="text-[var(--libido-accent,#d86b3f)] w-5" />
            <div className="relative flex-1">
              <select
                value={perfilFiltro}
                onChange={(e) => setPerfilFiltro(e.target.value)}
                className="w-full bg-black/50 border border-[var(--libido-border,rgba(255,255,255,0.1))] rounded-lg px-2.5 py-2 text-[11px] text-[var(--libido-text,#f5f5f7)] font-medium appearance-none outline-none focus:border-[var(--libido-accent,#d86b3f)] uppercase tracking-wider"
              >
                <option value="">Todos os Perfis</option>
                <option value="casais">Apenas Casais</option>
                <option value="solteiros">Apenas Solteiros (Ele)</option>
                <option value="solteiras">Apenas Solteiras (Ela)</option>
              </select>
              <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--libido-muted,#9ca3af)] pointer-events-none" />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Filter size={14} className="text-[var(--libido-accent,#d86b3f)] w-5" />
            <div className="relative flex-1">
              <select
                value={orientacaoFiltro}
                onChange={(e) => setOrientacaoFiltro(e.target.value)}
                className="w-full bg-black/50 border border-[var(--libido-border,rgba(255,255,255,0.1))] rounded-lg px-2.5 py-2 text-[11px] text-[var(--libido-text,#f5f5f7)] font-medium appearance-none outline-none focus:border-[var(--libido-accent,#d86b3f)] uppercase tracking-wider"
              >
                <option value="">Qualquer Orientação</option>
                <option value="hetero">Hétero</option>
                <option value="bissexual">Bissexuais</option>
                <option value="liberal">Liberal / Swing</option>
              </select>
              <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--libido-muted,#9ca3af)] pointer-events-none" />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Sparkles size={14} className="text-[var(--libido-accent,#d86b3f)] w-5" />
            <div className="relative flex-1">
              <select
                value={objetivoFiltro}
                onChange={(e) => setObjetivoFiltro(e.target.value)}
                className="w-full bg-black/50 border border-[var(--libido-border,rgba(255,255,255,0.1))] rounded-lg px-2.5 py-2 text-[11px] text-[var(--libido-text,#f5f5f7)] font-medium appearance-none outline-none focus:border-[var(--libido-accent,#d86b3f)] uppercase tracking-wider"
              >
                <option value="">Qualquer Interesse</option>
                <option value="troca">Troca de Casais</option>
                <option value="menage">Ménage / A Três</option>
                <option value="festas">Festas & Clubes</option>
              </select>
              <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--libido-muted,#9ca3af)] pointer-events-none" />
            </div>
          </div>

          <div className="pt-2 flex items-center justify-between border-t border-[var(--libido-border,rgba(255,255,255,0.06))]">
            <label className="text-[10px] font-bold text-[var(--libido-muted,#9ca3af)] uppercase tracking-wider flex items-center gap-1.5">
              <span className={`w-2 h-2 rounded-full ${apenasOnline ? 'bg-green-500 shadow-[0_0_6px_rgba(34,197,94,0.8)]' : 'bg-zinc-500'}`} />
              Quem está online
            </label>
            <button
              type="button"
              onClick={() => setApenasOnline(!apenasOnline)}
              aria-label="Filtrar quem está online"
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${apenasOnline ? 'bg-green-500' : 'bg-zinc-700'}`}
            >
              <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${apenasOnline ? 'translate-x-4' : 'translate-x-1'}`} />
            </button>
          </div>

          <div className="pt-2 flex items-center justify-between border-t border-[var(--libido-border,rgba(255,255,255,0.06))]">
            <label className="text-[10px] font-bold text-[var(--libido-muted,#9ca3af)] uppercase tracking-wider">
              Exigir Foto no Perfil
            </label>
            <button
              type="button"
              onClick={() => setApenasComFoto(!apenasComFoto)}
              aria-label="Exigir foto no perfil"
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${apenasComFoto ? 'bg-[var(--libido-accent,#d86b3f)]' : 'bg-zinc-700'}`}
            >
              <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${apenasComFoto ? 'translate-x-4' : 'translate-x-1'}`} />
            </button>
          </div>
        </div>

        {!temFiltroAtivo ? (
          <div className="text-center py-8 px-3 bg-[var(--libido-surface-2,#16161d)]/50 rounded-xl border border-dashed border-[var(--libido-border,rgba(255,255,255,0.1))]">
            <Search size={22} className="mx-auto mb-2 text-[var(--libido-accent,#d86b3f)] opacity-60" />
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--libido-text,#f5f5f7)] mb-1">
              Selecione o que você procura
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {loading ? (
              <div className="py-6 text-center text-[11px] text-[var(--libido-muted,#9ca3af)] animate-pulse">
                Buscando perfis...
              </div>
            ) : resultados.length > 0 ? (
              resultados.map((u, idx) => {
                const online = isUserOnline(u);
                const localTexto = formatarCidadeBairro(u);
                return (
                  <div
                    key={u.user_id || u.id || idx}
                    onClick={() => {
                      const alvo: any = {
                        ...u,
                        user_id: u.user_id || u.id,
                        nickname: u.nickname || u.nome,
                        photo_url: u.photo_url || u.foto,
                      };
                      if (typeof props?.navigate === 'function') props.navigate('viewprofile', { user: alvo });
                      else setPerfilSelecionado(u);
                    }}
                    className="flex items-center justify-between bg-[var(--libido-surface-2,#16161d)] border border-[var(--libido-border,rgba(255,255,255,0.08))] hover:border-[var(--libido-accent,#d86b3f)]/50 p-2.5 rounded-xl cursor-pointer transition-all"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="relative w-10 h-10 shrink-0">
                        <div className="w-10 h-10 rounded-full bg-black/60 border border-[var(--libido-accent,#d86b3f)]/60 overflow-hidden flex items-center justify-center">
                          {u.foto ? (
                            <img src={u.foto} alt={u.nome} className="w-full h-full object-cover" />
                          ) : (
                            <span className="text-xs font-bold text-[var(--libido-accent,#d86b3f)]">
                              {String(u.nome).charAt(0).toUpperCase()}
                            </span>
                          )}
                        </div>
                        <span
                          className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-[#16161d] ${
                            online ? 'bg-green-500' : 'bg-neutral-500'
                          }`}
                        />
                      </div>
                      <div className="flex flex-col min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="text-xs font-bold text-[var(--libido-text,#f5f5f7)] truncate">{u.nome}</span>
                          {u.age && <span className="text-[10px] text-[var(--libido-muted,#9ca3af)] shrink-0">{u.age} anos</span>}
                          <ShieldCheck size={12} className="text-amber-500 shrink-0" />
                        </div>
                        <div className="flex flex-wrap items-center gap-1 mt-0.5">
                          <span className="text-[8px] uppercase font-bold px-1.5 py-0.5 rounded-full bg-[var(--libido-accent,#d86b3f)]/15 text-[var(--libido-accent,#d86b3f)]">
                            {u.statusLabel}
                          </span>
                          <span className="text-[8px] uppercase font-bold px-1.5 py-0.5 rounded-full bg-white/5 text-[var(--libido-muted,#9ca3af)]">
                            {u.orientacao}
                          </span>
                          <span className={`text-[9px] font-semibold ${online ? 'text-green-400' : 'text-[var(--libido-muted,#9ca3af)] opacity-75'}`}>
                            {online ? 'Online agora' : formatarTempoOffline(u)}
                          </span>
                          {localTexto && (
                            <span className="text-[9px] text-[var(--libido-muted,#9ca3af)] flex items-center gap-0.5">
                              <MapPin size={9} /> {localTexto}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <span className="text-[9px] font-bold uppercase text-[var(--libido-accent,#d86b3f)] px-2 py-1 rounded-lg bg-black/30 border border-[var(--libido-border,rgba(255,255,255,0.1))] shrink-0 ml-2">
                      Ver
                    </span>
                  </div>
                );
              })
            ) : (
              <div className="text-center py-6 bg-[var(--libido-surface-2,#16161d)] rounded-xl border border-[var(--libido-border,rgba(255,255,255,0.08))]">
                <p className="text-[11px] text-[var(--libido-muted,#9ca3af)] mb-1.5">
                  {apenasOnline ? 'Nenhum perfil online encontrado para este filtro.' : 'Nenhum perfil encontrado para este filtro.'}
                </p>
              </div>
            )}
          </div>
        )}

        {perfilSelecionado && (
          <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4" onClick={() => setPerfilSelecionado(null)}>
            <div
              className="bg-[var(--libido-surface-2,#16161d)] border border-[var(--libido-accent,#d86b3f)]/40 rounded-2xl p-4 max-w-[340px] w-full"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-sm font-bold text-[var(--libido-accent,#d86b3f)] mb-0.5">{perfilSelecionado.nome}</h3>
              <p className="text-[10px] text-[var(--libido-muted,#9ca3af)] uppercase mb-2.5">
                {perfilSelecionado.statusLabel} • {perfilSelecionado.orientacao}
              </p>

              <div className="bg-black/30 p-3 rounded-xl mb-4 border border-[var(--libido-border,rgba(255,255,255,0.05))]">
                <p className="text-xs text-[var(--libido-text,#f5f5f7)] leading-relaxed">
                  {perfilSelecionado.bioLimpa}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setPerfilSelecionado(null)}
                className="w-full py-2.5 bg-[var(--libido-accent,#d86b3f)] text-black font-bold text-[10px] uppercase rounded-xl tracking-wider"
              >
                Fechar
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default SearchScreen;