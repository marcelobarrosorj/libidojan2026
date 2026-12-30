import { supabase } from '../services/supabase';
import { useState, useEffect, useCallback } from 'react';
import { Search, Filter, Users, Sparkles, MapPin, ShieldCheck, RotateCcw, ChevronDown } from 'lucide-react';
import { sanitizarPerfil } from '../utils/profileParser';
import { isUserOnline, formatarTempoOffline } from '../utils/presenceText';
import { formatarCidadeBairro } from '../services/localizacao';
import { obterUltimoStatusLocalizacao, LOCALIZACAO_DIAG_VERSAO } from '../services/gpsGlobal';

export function SearchScreen(props: any) {
  const [loading, setLoading] = useState(false);
  const [todosPerfis, setTodosPerfis] = useState<any[]>([]);
  const [termo, setTermo] = useState('');

  const [perfilFiltro, setPerfilFiltro] = useState('');
  const [orientacaoFiltro, setOrientacaoFiltro] = useState('');
  const [objetivoFiltro, setObjetivoFiltro] = useState('');
  const [apenasComFoto, setApenasComFoto] = useState(false);
  const [apenasOnline, setApenasOnline] = useState<boolean>(Boolean(props?.navParams?.onlyOnline));
  const [perfilSelecionado, setPerfilSelecionado] = useState<any | null>(null);
  const [fotosQuebradas, setFotosQuebradas] = useState<Record<string, boolean>>({});
  const [statusLocalizacao, setStatusLocalizacao] = useState('atualizando');
  const [localizacaoEm, setLocalizacaoEm] = useState<number | null>(null);
  const [diagLocalizacao, setDiagLocalizacao] = useState<any>(() => obterUltimoStatusLocalizacao());
  const [erroCarregarPerfis, setErroCarregarPerfis] = useState('');

  useEffect(() => {
    if (props?.navParams?.onlyOnline) {
      setApenasOnline(true);
    }
  }, [props?.navParams?.onlyOnline]);

  const carregarPerfis = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.from('user_profiles').select('*').limit(5000);
      if (error) setErroCarregarPerfis(String((error as any).message || error));
      else setErroCarregarPerfis('');
      if (data) {
        const limpos = data.filter((raw: any) => raw.photo_moderation_pending !== true && Boolean(String(raw.photo_url || (Array.isArray(raw.photos) ? raw.photos[0] : '') || '').trim())).map((raw: any) => {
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
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const recarregar = () => { void carregarPerfis(); };
    const aoStatus = (e: Event) => {
      const d: any = (e as CustomEvent).detail || {};
      if (d.status) setStatusLocalizacao(String(d.status));
      setDiagLocalizacao(d);
      if (d.status === 'atualizada') {
        setLocalizacaoEm(Number(d.at) || Date.now());
        void carregarPerfis();
      }
    };
    // Listeners ANTES de disparar: o dispatch antigo vinha primeiro e o
    // status/erro emitido nessa janela se perdia, deixando a tela presa em
    // "atualizando" sem diagnostico.
    window.addEventListener('profileUpdated', recarregar);
    window.addEventListener('feedUpdated', recarregar);
    window.addEventListener('libido:gps', recarregar);
    window.addEventListener('libido:localizacao-status', aoStatus);
    const ultimo = obterUltimoStatusLocalizacao();
    if (ultimo?.status) { setStatusLocalizacao(String(ultimo.status)); setDiagLocalizacao(ultimo); }
    // Abrir a busca/quem esta online forca leitura GPS nova do proprio
    // usuario, em vez de confiar so no watchPosition.
    window.dispatchEvent(new Event('libido:atualizar-localizacao'));
    void carregarPerfis();
    // Tela aberta tambem renova a lista; localizacao dos outros e a propria
    // nao ficam congeladas esperando sair e voltar.
    const timer = window.setInterval(recarregar, 60000);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('profileUpdated', recarregar);
      window.removeEventListener('feedUpdated', recarregar);
      window.removeEventListener('libido:gps', recarregar);
      window.removeEventListener('libido:localizacao-status', aoStatus);
    };
  }, [carregarPerfis]);

  const normalizar = (v: any) =>
    String(v || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  const meuIdBusca = String(props?.userId || props?.currentUser?.user_id || props?.currentUser?.id || '');
  // Mesma regra do Radar: conta outros online, nunca o proprio usuario.
  const totalOnlineAgora = todosPerfis.filter((u) =>
    isUserOnline(u) && String(u.user_id || u.id || '') !== meuIdBusca).length;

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

  const atualizarMinhaLocalizacaoAgora = () => {
    setStatusLocalizacao('atualizando');
    window.dispatchEvent(new Event('libido:atualizar-localizacao'));
    // Recarrega tambem apos a janela de GPS/geocode; sucesso recarrega antes
    // pelo evento de status.
    window.setTimeout(() => { void carregarPerfis(); }, 20000);
  };

  const alternarQuemEstaOnline = () => {
    const proximo = !apenasOnline;
    setApenasOnline(proximo);
    if (proximo) {
      window.dispatchEvent(new Event('libido:atualizar-localizacao'));
      void carregarPerfis();
    }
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
    <div id="libido-search-screen-root" className="flex-1 flex flex-col w-full h-full min-h-0 bg-[var(--libido-bg,#0b0b0e)] text-[var(--libido-text,#f5f5f7)] overflow-hidden">
      <div className="flex-1 flex flex-col w-full max-w-[430px] mx-auto min-h-0 border-x border-[var(--libido-border,rgba(255,255,255,0.08))]">
        {/* BARRA FIXA SUPERIOR - SEMPRE VISIVEL E ACIONAVEL */}
        <div className="flex-none px-3.5 pt-4 pb-3 bg-[var(--libido-bg,#0b0b0e)] border-b border-[var(--libido-border,rgba(255,255,255,0.08))] z-20 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Search className="text-[var(--libido-accent,#d86b3f)] shrink-0" size={18} />
              <div className="min-w-0">
                <h2 className="text-xs font-bold uppercase tracking-widest text-[var(--libido-accent,#d86b3f)] truncate">
                  Busca Avançada
                </h2>
                <p className="text-[9px] text-[var(--libido-muted,#9ca3af)]">Filtre perfis rapidamente</p>
              </div>
            </div>
            {temFiltroAtivo && (
              <div className="flex items-center gap-1.5 shrink-0">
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
            )}
          </div>

          {/* BOTAO PRINCIPAL SEMPRE VISIVEL E ACIONAVEL: QUEM ESTA ONLINE */}
          <button
            type="button"
            onClick={alternarQuemEstaOnline}
            className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-[11px] font-black uppercase tracking-wider transition-all active:scale-[0.99] cursor-pointer ${
              apenasOnline
                ? 'bg-green-500/20 border-green-500/60 text-green-300 shadow-[0_0_14px_rgba(34,197,94,0.2)]'
                : 'bg-[var(--libido-surface-2,#16161d)] border-[var(--libido-border,rgba(255,255,255,0.12))] text-[var(--libido-text,#f5f5f7)] hover:border-green-500/50'
            }`}
          >
            <span className="flex items-center gap-2">
              <span className={`w-2.5 h-2.5 rounded-full ${apenasOnline ? 'bg-green-400 animate-pulse' : 'bg-green-500'}`} />
              Quem está online
            </span>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${apenasOnline ? 'bg-green-500 text-black' : 'bg-white/10 text-green-400'}`}>
              {totalOnlineAgora} online
            </span>
          </button>
          <p className="text-[9px] text-[var(--libido-muted,#9ca3af)]" role="status">
            {statusLocalizacao === 'permissao-negada'
              ? 'Localização sem permissão neste aparelho — a cidade exibida no seu perfil pode estar antiga. Libere a localização do site/app.'
              : statusLocalizacao === 'precisao-insuficiente'
                ? 'GPS sem precisão suficiente para confirmar sua cidade — tentando novamente; a cidade do seu perfil pode estar antiga.'
                : statusLocalizacao === 'gps-timeout'
                  ? 'GPS demorou para responder — tentando novamente; a cidade do seu perfil pode estar antiga.'
                  : statusLocalizacao === 'gps-indisponivel' || statusLocalizacao === 'sem-suporte'
                    ? 'GPS indisponível neste aparelho — tentando alternativa; a cidade do seu perfil pode estar antiga.'
                    : statusLocalizacao === 'leitura-antiga-descartada'
                      ? 'O aparelho entregou uma localização antiga e ela foi descartada — buscando uma leitura atual.'
                      : statusLocalizacao === 'erro-gravacao'
                        ? 'Não foi possível confirmar sua localização agora — tentando novamente; a cidade do seu perfil pode estar antiga.'
                        : statusLocalizacao === 'ip-provisorio'
                          ? 'Cidade aproximada por IP (provisória, sem GPS) — ela não substitui sua posição salva nem confirma onde você está.'
                          : statusLocalizacao === 'atualizando'
                          ? 'Atualizando sua localização…'
                          : localizacaoEm
                            ? `Sua localização foi atualizada às ${new Date(localizacaoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.`
                            : 'Atualizando sua localização…'}
          </p>
          <p className="text-[8px] text-[var(--libido-muted,#9ca3af)] opacity-80" role="note">
            Diagnóstico {LOCALIZACAO_DIAG_VERSAO}: {statusLocalizacao}
            {diagLocalizacao?.precisao ? ` · precisão ~${diagLocalizacao.precisao}m` : ''}
            {diagLocalizacao?.erroCodigo ? ` · ${diagLocalizacao.erroCodigo}` : ''}
            {diagLocalizacao?.erroMensagem ? ` · ${diagLocalizacao.erroMensagem}` : ''}
            {diagLocalizacao?.cidadeGravada ? ` · gravado: ${diagLocalizacao.bairroGravado ? `${diagLocalizacao.bairroGravado}, ` : ''}${diagLocalizacao.cidadeGravada}` : ''}
            {erroCarregarPerfis ? ` · lista: ${erroCarregarPerfis}` : ''}
          </p>
          <button
            type="button"
            onClick={atualizarMinhaLocalizacaoAgora}
            className="w-full px-3.5 py-2 rounded-xl border border-[var(--libido-accent,#d86b3f)]/60 text-[10px] font-black uppercase tracking-wider text-[var(--libido-accent,#d86b3f)] bg-black/30 active:scale-[0.99]"
          >
            Atualizar minha localização agora
          </button>
        </div>

        {/* AREA ROLAVEL DE FILTROS E RESULTADOS */}
        <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-3.5 pt-3 pb-24">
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
              <p className="text-[10px] text-[var(--libido-muted,#9ca3af)]">
                Ou toque em <strong className="text-green-400">Quem está online</strong> acima para ver quem está ativo agora.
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
                  const meuId = String(props?.userId || props?.currentUser?.user_id || props?.currentUser?.id || '');
                  const ehMeuPerfil = Boolean(meuId && String(u.user_id || u.id || '') === meuId);
                  const localSemConfirmacao = ehMeuPerfil && [
                    'permissao-negada', 'precisao-insuficiente', 'gps-timeout',
                    'gps-indisponivel', 'sem-suporte', 'leitura-antiga-descartada', 'erro-gravacao',
                  ].includes(statusLocalizacao);
                  const localBase = formatarCidadeBairro(u);
                  const localTexto = localBase && localSemConfirmacao
                    ? `${localBase} (antiga, sem confirmação)`
                    : localBase;
                  return (
                    <div
                      key={u.user_id || u.id || idx}
                      onClick={() => {
                        const alvo: any = {
                          ...u,
                          user_id: u.user_id || u.id,
                          nickname: u.nickname || u.nome,
                          photo_url: u.foto || u.photo_url,
                        };
                        if (typeof props?.navigate === 'function') props.navigate('viewprofile', { user: alvo });
                        else setPerfilSelecionado(u);
                      }}
                      className="flex items-center justify-between bg-[var(--libido-surface-2,#16161d)] border border-[var(--libido-border,rgba(255,255,255,0.08))] hover:border-[var(--libido-accent,#d86b3f)]/50 p-2.5 rounded-xl cursor-pointer transition-all"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="relative w-10 h-10 shrink-0">
                          <div className="w-10 h-10 rounded-full bg-black/60 border border-[var(--libido-accent,#d86b3f)]/60 overflow-hidden flex items-center justify-center">
                            {u.foto && !fotosQuebradas[String(u.user_id || u.id || idx)] ? (
                              <img
                                src={u.foto}
                                alt={u.nome}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                onError={() =>
                                  setFotosQuebradas((atual) => ({
                                    ...atual,
                                    [String(u.user_id || u.id || idx)]: true,
                                  }))
                                }
                                className="w-full h-full object-cover"
                              />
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
                    {apenasOnline ? 'Nenhum perfil online encontrado no momento.' : 'Nenhum perfil encontrado para este filtro.'}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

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