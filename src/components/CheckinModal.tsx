import { useState, useEffect, useRef } from 'react';
import { X, MapPin, Search, Loader2, Navigation, Clock, Trash2, Check } from 'lucide-react';
import { supabase } from '../services/supabase';
import { User } from '../types';
import { obterCheckinAtivo } from '../services/checkin';
import {
  LugarProximo,
  obterCoordenadasAtuais,
  buscarLugaresProximos1Km,
  autocompletarLugares,
  formatarDistanciaLugar,
} from '../services/lugaresProximos';

interface CheckinModalProps {
  userId: string;
  currentUser?: User | null;
  onClose: () => void;
}

export function CheckinModal({ userId, currentUser, onClose }: CheckinModalProps) {
  const ativoAtual = obterCheckinAtivo(currentUser);
  const [place, setPlace] = useState(ativoAtual?.place || '');
  const [message, setMessage] = useState(ativoAtual?.message || '');
  const [duracaoHoras, setDuracaoHoras] = useState<number>(2);
  const [coords, setCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [lugares1Km, setLugares1Km] = useState<LugarProximo[]>([]);
  const [sugestoes, setSugestoes] = useState<LugarProximo[]>([]);
  const [carregandoLocais, setCarregandoLocais] = useState(true);
  const [buscandoAuto, setBuscandoAuto] = useState(false);
  const [localSelecionado, setLocalSelecionado] = useState<LugarProximo | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let vivo = true;
    const cu = currentUser as any;
    const fLat = cu?.lat != null ? Number(cu.lat) : null;
    const fLon = cu?.lon != null ? Number(cu.lon) : null;

    (async () => {
      setCarregandoLocais(true);
      const c = await obterCoordenadasAtuais(fLat, fLon);
      if (!vivo) return;
      setCoords(c);
      if (c) {
        const perto = await buscarLugaresProximos1Km(c.lat, c.lon, 1100);
        if (!vivo) return;
        setLugares1Km(perto);
        setSugestoes(perto);
      }
      setCarregandoLocais(false);
    })();

    return () => {
      vivo = false;
    };
  }, [currentUser]);

  useEffect(() => {
    const termo = place.trim();
    if (localSelecionado && localSelecionado.nome === termo) {
      setBuscandoAuto(false);
      return;
    }

    const qNorm = termo.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const filtroLocal = lugares1Km.filter(
      (l) =>
        !qNorm ||
        l.nome.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(qNorm) ||
        l.categoria.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(qNorm)
    );
    setSugestoes(filtroLocal);

    if (termo.length < 2) {
      setBuscandoAuto(false);
      return;
    }

    if (abortRef.current) abortRef.current.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setBuscandoAuto(true);

    const timer = window.setTimeout(async () => {
      try {
        const res = await autocompletarLugares(
          termo,
          coords?.lat ?? null,
          coords?.lon ?? null,
          lugares1Km,
          ctrl.signal
        );
        if (!ctrl.signal.aborted) {
          setSugestoes(res);
        }
      } finally {
        if (!ctrl.signal.aborted) setBuscandoAuto(false);
      }
    }, 280);

    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [place, coords, lugares1Km, localSelecionado]);

  const selecionarLugar = (item: LugarProximo) => {
    setPlace(item.nome);
    setLocalSelecionado(item);
    setErro('');
  };

  const salvarCheckin = async () => {
    const lugarLimpo = place.trim();
    if (!lugarLimpo) {
      setErro('Escolha um local na lista ou digite onde você está.');
      return;
    }
    setSalvando(true);
    setErro('');
    try {
      const agora = new Date();
      const expira = new Date(agora.getTime() + duracaoHoras * 3600000);
      const patch: Record<string, any> = {
        checkin_place: lugarLimpo,
        checkin_message: message.trim() || null,
        checkin_at: agora.toISOString(),
        checkin_expires_at: expira.toISOString(),
      };
      if (localSelecionado) {
        patch.lat = localSelecionado.lat;
        patch.lon = localSelecionado.lon;
      } else if (coords) {
        patch.lat = coords.lat;
        patch.lon = coords.lon;
      }

      const { error } = await (supabase as any)
        .from('users')
        .update(patch)
        .eq('user_id', userId);
      if (error) throw error;

      window.dispatchEvent(new Event('profileUpdated'));
      window.dispatchEvent(new Event('feedUpdated'));
      onClose();
    } catch (e: any) {
      console.error('Erro ao salvar check-in:', e);
      setErro(e?.message || 'Não foi possível salvar sua localização agora.');
    } finally {
      setSalvando(false);
    }
  };

  const removerCheckin = async () => {
    setSalvando(true);
    setErro('');
    try {
      const { error } = await (supabase as any)
        .from('users')
        .update({
          checkin_place: null,
          checkin_message: null,
          checkin_at: null,
          checkin_expires_at: null,
        })
        .eq('user_id', userId);
      if (error) throw error;
      window.dispatchEvent(new Event('profileUpdated'));
      window.dispatchEvent(new Event('feedUpdated'));
      onClose();
    } catch (e: any) {
      setErro(e?.message || 'Não foi possível remover o check-in.');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[950] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-3"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[88dvh] flex flex-col bg-[var(--libido-surface)] border border-[var(--libido-border)] rounded-3xl overflow-hidden shadow-2xl text-[var(--libido-text)]"
      >
        {/* Cabecalho */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--libido-border)]">
          <div className="flex items-center gap-2">
            <MapPin size={18} className="text-[var(--libido-accent)]" />
            <div>
              <h2 className="text-base font-fraunces font-medium leading-tight">Marcar onde estou</h2>
              <p className="text-[10px] text-[var(--libido-muted)]">
                Lugares próximos em ~1 km ou digite para buscar
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[var(--libido-surface-2)] text-[var(--libido-muted)] flex items-center justify-center hover:text-[var(--libido-text)]"
            aria-label="Fechar"
          >
            <X size={16} />
          </button>
        </div>

        {/* Corpo com rolagem */}
        <div className="flex-1 overflow-y-auto no-scrollbar p-4 space-y-4">
          {/* Campo de busca / autocomplete */}
          <div>
            <div className="relative flex items-center">
              <Search size={15} className="absolute left-3.5 text-[var(--libido-muted)] pointer-events-none" />
              <input
                type="text"
                value={place}
                onChange={(e) => {
                  setPlace(e.target.value);
                  setLocalSelecionado(null);
                  setErro('');
                }}
                placeholder="Ex.: BarraShopping, bar, restaurante, loja..."
                maxLength={100}
                className="w-full bg-[var(--libido-surface-2)] border border-[var(--libido-border)] rounded-2xl pl-10 pr-9 py-3 text-sm text-[var(--libido-text)] placeholder:text-[var(--libido-muted)]/60 focus:border-[var(--libido-accent)]"
              />
              {place && (
                <button
                  type="button"
                  onClick={() => {
                    setPlace('');
                    setLocalSelecionado(null);
                  }}
                  className="absolute right-3 text-[var(--libido-muted)] hover:text-[var(--libido-text)]"
                  aria-label="Limpar busca"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {localSelecionado && (
              <div className="mt-2 flex items-center gap-1.5 text-[11px] text-green-400 font-semibold">
                <Check size={13} />
                <span>
                  Local selecionado: {localSelecionado.nome}
                  {localSelecionado.distanciaM !== null ? ` (${formatarDistanciaLugar(localSelecionado.distanciaM)})` : ''}
                </span>
              </div>
            )}
          </div>

          {/* Lista de lugares proximos / sugestoes de autocomplete */}
          <div className="bg-[var(--libido-bg)] border border-[var(--libido-border)] rounded-2xl overflow-hidden">
            <div className="flex items-center justify-between px-3.5 py-2 border-b border-[var(--libido-border)]/70">
              <span className="text-[10px] font-black uppercase tracking-wider text-[var(--libido-muted)] flex items-center gap-1.5">
                <Navigation size={11} className="text-[var(--libido-accent)]" />
                {place.trim().length >= 2 ? 'Sugestões encontradas' : 'Lugares perto de você (~1 km)'}
              </span>
              {(carregandoLocais || buscandoAuto) && (
                <Loader2 size={13} className="animate-spin text-[var(--libido-accent)]" />
              )}
            </div>

            <div className="max-h-52 overflow-y-auto divide-y divide-[var(--libido-border)]/40">
              {carregandoLocais && sugestoes.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-[var(--libido-muted)]">
                  Buscando lojas, bares e lugares num raio de 1 km...
                </div>
              ) : sugestoes.length === 0 ? (
                <div className="px-4 py-4 text-center space-y-2">
                  <p className="text-xs text-[var(--libido-muted)]">
                    {place.trim()
                      ? `Nenhum local encontrado para "${place.trim()}".`
                      : 'Nenhum local listado pelo GPS neste ponto. Digite o nome acima.'}
                  </p>
                  {place.trim().length >= 2 && (
                    <button
                      type="button"
                      onClick={() => setLocalSelecionado(null)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--libido-accent)]/15 border border-[var(--libido-accent)]/40 text-[11px] font-bold text-[var(--libido-accent)]"
                    >
                      <MapPin size={12} /> Usar "{place.trim()}"
                    </button>
                  )}
                </div>
              ) : (
                sugestoes.map((item) => {
                  const selecionado = localSelecionado?.id === item.id || place.trim() === item.nome;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selecionarLugar(item)}
                      className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 transition-colors ${
                        selecionado
                          ? 'bg-[var(--libido-accent)]/15'
                          : 'hover:bg-white/[0.04]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-[var(--libido-text)] truncate">{item.nome}</p>
                        <p className="text-[10px] text-[var(--libido-muted)] truncate">
                          {item.categoria}
                          {item.endereco ? ` · ${item.endereco}` : ''}
                        </p>
                      </div>
                      {item.distanciaM !== null && (
                        <span className="text-[10px] font-black text-[var(--libido-accent)] shrink-0">
                          {formatarDistanciaLugar(item.distanciaM)}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Recado opcional */}
          <div>
            <label className="block text-[10px] font-black uppercase tracking-wider text-[var(--libido-muted)] mb-1.5">
              Recado rápido (opcional)
            </label>
            <input
              type="text"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Ex.: Tomando um drink, passando a noite por aqui..."
              maxLength={120}
              className="w-full bg-[var(--libido-surface-2)] border border-[var(--libido-border)] rounded-2xl px-3.5 py-2.5 text-xs text-[var(--libido-text)] placeholder:text-[var(--libido-muted)]/60"
            />
          </div>

          {/* Duracao do check-in (1h a 4h) */}
          <div>
            <label className="block text-[10px] font-black uppercase tracking-wider text-[var(--libido-muted)] mb-1.5 flex items-center gap-1">
              <Clock size={11} className="text-[var(--libido-accent)]" />
              Tempo visível no Feed e Radar
            </label>
            <div className="grid grid-cols-4 gap-2">
              {[1, 2, 3, 4].map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setDuracaoHoras(h)}
                  className={`py-2 rounded-xl border text-xs font-black transition-all ${
                    duracaoHoras === h
                      ? 'border-[var(--libido-accent)] bg-[var(--libido-accent)]/20 text-[var(--libido-text)]'
                      : 'border-[var(--libido-border)] bg-[var(--libido-surface-2)] text-[var(--libido-muted)]'
                  }`}
                >
                  {h}h
                </button>
              ))}
            </div>
          </div>

          {erro && (
            <p className="text-xs text-red-400 bg-red-950/30 border border-red-900/50 rounded-xl p-2.5">
              {erro}
            </p>
          )}
        </div>

        {/* Rodape */}
        <div className="p-4 border-t border-[var(--libido-border)] flex flex-col gap-2">
          <button
            type="button"
            onClick={salvarCheckin}
            disabled={salvando || !place.trim()}
            className="w-full py-3 rounded-2xl bg-gradient-to-r from-[var(--libido-accent)] to-[var(--libido-accent-hover)] text-[var(--libido-text)] font-black text-xs uppercase tracking-wider disabled:opacity-40 active:scale-[0.99] transition-all"
          >
            {salvando ? 'Salvando...' : 'Marcar localização'}
          </button>

          {ativoAtual && (
            <button
              type="button"
              onClick={removerCheckin}
              disabled={salvando}
              className="w-full py-2.5 rounded-2xl border border-red-500/30 bg-red-500/10 text-red-300 font-bold text-xs flex items-center justify-center gap-1.5 hover:bg-red-500/20"
            >
              <Trash2 size={13} /> Remover marcação atual ({ativoAtual.place})
            </button>
          )}
        </div>
      </div>
    </div>
  );
}