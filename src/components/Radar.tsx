import { isUserOnline, formatarTempoOffline } from '../utils/presenceText';
import { formatarCidadeBairro } from '../services/localizacao';
import { obterCheckinAtivo } from '../services/checkin';
import { CheckinModal } from './CheckinModal';
import { IntencaoRadarBar } from './elite/IntencaoRadarBar';
import { filtrarEOrdenarVitrineCasais } from '../services/eliteFeatures';
import { carregarRadarMapa } from '../services/radarMapa';
import { useState, useEffect, useMemo, useRef } from 'react';
import { Users, Map as MapIcon, List as ListIcon, MapPin } from 'lucide-react';
import { User } from '../types';
import { ProtectedImage } from './ProtectedImage';
import { RadarMap } from './RadarMap';
import { supabase } from '../services/supabase';

interface RadarProps {
  userId?: string;
  navigate?: (tab: string, params?: any) => void;
  currentUser?: User | null;
}

function distanciaMetros(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatarDistancia(metros: number): string {
  if (metros < 1000) {
    const passo = Math.max(100, Math.round(metros / 100) * 100);
    return `~${passo} m`;
  }
  const km = Math.round((metros / 1000) * 10) / 10;
  return km >= 100 ? `~${Math.round(km)} km` : `~${km.toFixed(1).replace('.', ',')} km`;
}

function pontoSalvo(u: any): { lat: number; lon: number } | null {
  const lat = u?.lat != null ? Number(u.lat) : NaN;
  const lon = u?.lon != null ? Number(u.lon) : NaN;
  return Number.isFinite(lat) && Number.isFinite(lon) && !(lat === 0 && lon === 0) ? { lat, lon } : null;
}

export function Radar({ userId, navigate, currentUser }: RadarProps) {
  const [operators, setOperators] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [modo, setModo] = useState<'mapa' | 'lista'>('mapa');
  const [meuPonto, setMeuPonto] = useState<{ lat: number; lon: number } | null>(() => pontoSalvo(currentUser));
  const pontoFrescoRef = useRef(false);
  const [modoVitrine, setModoVitrine] = useState(false);
  const [showCheckin, setShowCheckin] = useState(false);
  const [soOnline, setSoOnline] = useState(false);
  const [mostrarListaOnline, setMostrarListaOnline] = useState(false);
  const [avisoOnline, setAvisoOnline] = useState<string | null>(null);

  const onlineOutros = useMemo(() => operators.filter((u) => isUserOnline(u)).length, [operators]);
  // Contagem = outros online, igual a Busca; proprio usuario nao entra
  // (antes +1 incondicional: Radar 1 x Busca 0 com ninguem online).
  const onlineCount = onlineOutros;
  const operatorsVisiveis = useMemo(
    () => (soOnline && onlineOutros > 0 ? operators.filter((u) => isUserOnline(u)) : operators),
    [operators, soOnline, onlineOutros]
  );

  const usuariosOnlineLista = useMemo(
    () => operators.filter((u) => isUserOnline(u)),
    [operators]
  );

  const handleToggleOnline = () => {
    setSoOnline(false);
    setAvisoOnline(null);
    setMostrarListaOnline(true);
  };

  useEffect(() => {
    let ativo = true;
    const usarBanco = () => {
      if (pontoFrescoRef.current) return;
      const salvo = pontoSalvo(currentUser);
      if (salvo) {
        setMeuPonto(salvo);
        return;
      }
      if (userId) {
        supabaseQuery(userId)
          .then((data: any) => {
            if (!ativo || pontoFrescoRef.current) return;
            const ponto = pontoSalvo(data);
            if (ponto) setMeuPonto(ponto);
          })
          .catch(() => {});
      }
    };
    usarBanco();
    const aoGps = (e: Event) => {
      const ponto = pontoSalvo((e as CustomEvent).detail);
      if (ativo && ponto) {
        pontoFrescoRef.current = true;
        setMeuPonto(ponto);
      }
    };
    window.addEventListener('libido:gps', aoGps);
    window.dispatchEvent(new Event('libido:atualizar-localizacao'));

    let watchIdGPS: number | null = null;
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      watchIdGPS = navigator.geolocation.watchPosition(
        (pos) => {
          if (!ativo) return;
          if (!(pos.coords.accuracy > 0 && pos.coords.accuracy <= 500)) return;
          pontoFrescoRef.current = true;
          setMeuPonto({ lat: pos.coords.latitude, lon: pos.coords.longitude });
        },
        () => usarBanco(),
        { timeout: 20000, enableHighAccuracy: true, maximumAge: 0 }
      );
    }
    return () => {
      ativo = false;
      window.removeEventListener('libido:gps', aoGps);
      if (watchIdGPS !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdGPS);
      }
    };
  }, [currentUser, userId]);

  const listaProximos = useMemo(() => {
    const base = modoVitrine ? filtrarEOrdenarVitrineCasais(operatorsVisiveis, currentUser) : operatorsVisiveis;
    return base
      .map((u: any) => {
        const distM =
          meuPonto && u?.lat != null && u?.lon != null
            ? distanciaMetros(meuPonto.lat, meuPonto.lon, Number(u.lat), Number(u.lon))
            : null;
        return {
          user: u,
          faixa: u?.faixa || (distM !== null ? formatarDistancia(distM) : ''),
          dist: distM ?? 999999999,
          ordem: typeof u?.ordem === 'number' ? u.ordem : 99,
        };
      })
      .sort((a: any, b: any) => {
        const aOn = isUserOnline(a.user) ? 0 : 1;
        const bOn = isUserOnline(b.user) ? 0 : 1;
        if (aOn !== bOn) return aOn - bOn;
        if (a.dist !== b.dist) return a.dist - b.dist;
        return a.ordem - b.ordem;
      });
  }, [operatorsVisiveis, meuPonto, modoVitrine, currentUser]);

  useEffect(() => {
    const fetchOperators = async () => {
      if (!userId) return;
      try {
        const perfis = await carregarRadarMapa(null);
        const mapeados = perfis.map((p) => ({
          id: p.peerId,
          user_id: p.peerId,
          name: p.nickname,
          nickname: p.nickname,
          photo_url: p.foto || '',
          isOnline: p.online,
          is_online: p.online,
          last_seen: p.lastSeen || null,
          updated_at: p.lastSeen || null,
          created_at: p.createdAt || null,
          city: p.city || '',
          neighborhood: p.neighborhood || '',
          state: p.state || '',
          checkin_place: p.checkinPlace || null,
          checkin_message: p.checkinMessage || null,
          checkin_at: p.checkinAt || null,
          checkin_expires_at: p.checkinExpiresAt || null,
          faixa: p.faixa,
          ordem: p.ordem,
          anelM: p.anelM,
          angulo: p.angulo,
          lat: p.latPin,
          lon: p.lonPin,
        }));
        setOperators(mapeados as any);
      } catch (err) {
        console.error('Falha ao buscar usuários no Radar:', err);
      } finally {
        setLoading(false);
      }
    };
    void fetchOperators();
    const aoAtualizar = () => { void fetchOperators(); };
    window.addEventListener('profileUpdated', aoAtualizar);
    window.addEventListener('feedUpdated', aoAtualizar);
    const t = setInterval(() => { void fetchOperators(); }, 15000);
    return () => {
      clearInterval(t);
      window.removeEventListener('profileUpdated', aoAtualizar);
      window.removeEventListener('feedUpdated', aoAtualizar);
    };
  }, [userId]);

  return (
    <div className="flex-1 flex flex-col bg-[var(--libido-bg)] text-[var(--libido-text)] overflow-hidden p-5 relative min-h-0">
      <div className="flex justify-between items-start mb-4">
        <div>
          <h1 className="text-xl font-black uppercase tracking-wider italic font-fraunces font-medium">Radar</h1>
          <p className="text-[9px] text-[var(--libido-muted)] opacity-50 font-bold uppercase tracking-widest mt-0.5">Todos os usuários ativos</p>
          <button type="button" onClick={() => setShowCheckin(true)} className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--libido-accent)]/15 border border-[var(--libido-accent)]/40 text-[var(--libido-accent)] text-[10px] font-black uppercase tracking-wider hover:bg-[var(--libido-accent)]/25">
            <MapPin size={11} /> {obterCheckinAtivo(currentUser) ? 'Alterar onde estou' : 'Marcar onde estou'}
          </button>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleToggleOnline}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border text-[10px] font-black uppercase tracking-wider transition-all ${
                soOnline
                  ? 'bg-green-500/25 border-green-400 text-green-300'
                  : 'bg-green-500/10 border-green-500/35 text-green-400 hover:bg-green-500/20'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${onlineCount > 0 ? 'bg-green-400 animate-pulse' : 'bg-neutral-500'}`} />
              <span>{onlineCount} online</span>
            </button>
            <div className="flex items-center gap-1 bg-[var(--libido-surface-2)] border border-[var(--libido-border)] px-2.5 py-1.5 rounded-full">
              <Users size={12} className="text-[var(--libido-accent)]" />
              <span className="text-[10px] font-black text-[var(--libido-muted)]">{operators.length} ativos</span>
            </div>
          </div>
          <div className="flex items-center bg-[var(--libido-surface-2)] border border-[var(--libido-border)] rounded-full p-0.5">
            <button
              onClick={() => setModo('mapa')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[9px] font-black uppercase tracking-wider transition-colors ${modo === 'mapa' ? 'bg-gradient-to-r from-[var(--libido-accent)] to-[var(--libido-accent-hover)] text-[var(--libido-text)]' : 'text-[var(--libido-muted)]'}`}
            >
              <MapIcon size={10} /> Mapa
            </button>
            <button
              onClick={() => setModo('lista')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[9px] font-black uppercase tracking-wider transition-colors ${modo === 'lista' ? 'bg-gradient-to-r from-[var(--libido-accent)] to-[var(--libido-accent-hover)] text-[var(--libido-text)]' : 'text-[var(--libido-muted)]'}`}
            >
              <ListIcon size={10} /> Lista
            </button>
          </div>
        </div>
      </div>

      {modo === 'mapa' ? (
        <RadarMap users={operatorsVisiveis} currentUser={currentUser} userId={userId} navigate={navigate} />
      ) : (
        <div className="flex-1 overflow-y-auto no-scrollbar min-h-0">
          <div className="pb-3">
            <IntencaoRadarBar userId={userId || ''} userObj={currentUser} />
            <button
              onClick={() => setModoVitrine(!modoVitrine)}
              className="w-full mt-2 py-2 bg-black/40 border border-[var(--libido-accent)]/50 rounded-xl text-[10px] text-[var(--libido-accent)] font-bold uppercase tracking-widest"
            >
              {modoVitrine ? 'Desativar Vitrine de Afinidade' : 'Ver Vitrine de Casais por Afinidade'}
            </button>
          </div>
          {loading && (
            <p className="text-[9px] uppercase tracking-widest font-black text-[var(--libido-muted)] text-center pt-8">Escaneando...</p>
          )}
          {!loading && listaProximos.length === 0 && (
            <p className="text-[9px] uppercase tracking-widest font-black text-[var(--libido-muted)] text-center pt-8">
              {soOnline ? 'Apenas você está online agora' : 'Nenhum usuário ativo no momento'}
            </p>
          )}
          <div className="space-y-2.5 pb-6">
            {listaProximos.map((p) => {
              const online = isUserOnline(p.user);
              const localTexto = formatarCidadeBairro(p.user);
              return (
                <div
                  key={p.user.id}
                  onClick={() => navigate?.('viewprofile', { user: p.user })}
                  className="bg-[var(--libido-surface-2)]/60 border border-[var(--libido-border)] rounded-2xl p-3 flex items-center gap-3 cursor-pointer active:opacity-80"
                >
                  <div className="relative w-11 h-11 rounded-full shrink-0">
                    <div className="w-full h-full rounded-full overflow-hidden border border-[var(--libido-border)]">
                      <ProtectedImage
                        currentUser={currentUser}
                        src={p.user.photo_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=64'}
                        alt=""
                        className="w-full h-full"
                        semMarca
                      />
                    </div>
                    <span
                      className={`absolute bottom-0 right-0 z-20 w-3.5 h-3.5 rounded-full border-2 border-[var(--libido-bg)] ${
                        online ? 'bg-green-500 shadow-[0_0_8px_#22c55e]' : 'bg-neutral-500'
                      }`}
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-[var(--libido-text)] truncate">{p.user.name}</p>
                    <p className={`text-[10px] font-black ${online ? 'text-green-400' : 'text-[var(--libido-muted)]'}`}>
                      {online
                        ? 'Online agora' + (p.faixa ? ' · ' + p.faixa : '')
                        : formatarTempoOffline(p.user) + (p.faixa ? ' · ' + p.faixa : '')}
                    </p>
                    {obterCheckinAtivo(p.user) && (
                      <p className="text-[10px] text-[var(--libido-accent)] font-bold truncate flex items-center gap-1 mt-0.5">
                        <MapPin size={10} className="shrink-0" />
                        {obterCheckinAtivo(p.user)!.place}{obterCheckinAtivo(p.user)!.message ? ' — ' + obterCheckinAtivo(p.user)!.message : ''}
                      </p>
                    )}
                    {localTexto && (
                      <p className="text-[10px] text-[var(--libido-muted)] opacity-75 truncate flex items-center gap-1 mt-0.5">
                        <MapPin size={10} className="text-[var(--libido-accent)] shrink-0" />
                        {localTexto}
                      </p>
                    )}
                  </div>
                  <span className="px-3 py-2 rounded-xl bg-gradient-to-r from-[var(--libido-accent)] to-[var(--libido-accent-hover)] text-[var(--libido-text)] text-xs font-black uppercase tracking-wide shrink-0">
                    Ver perfil
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {mostrarListaOnline && (
        <div
          className="fixed inset-0 z-[950] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-3"
          onClick={() => setMostrarListaOnline(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[80dvh] flex flex-col bg-[var(--libido-surface)] border border-[var(--libido-border)] rounded-3xl overflow-hidden shadow-2xl text-[var(--libido-text)]"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--libido-border)]">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-green-400 animate-pulse shadow-[0_0_8px_#22c55e]" />
                <h2 className="text-base font-fraunces font-medium">
                  Online agora ({onlineCount})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setMostrarListaOnline(false)}
                className="w-8 h-8 rounded-full bg-[var(--libido-surface-2)] text-[var(--libido-muted)] hover:text-[var(--libido-text)] flex items-center justify-center text-sm font-black"
                aria-label="Fechar"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto no-scrollbar p-4 space-y-2.5">
              {userId && (
                <div className="bg-green-500/10 border border-green-500/30 rounded-2xl p-3 flex items-center gap-3">
                  <div className="relative w-11 h-11 rounded-full shrink-0">
                    <div className="w-full h-full rounded-full overflow-hidden border border-green-400/60">
                      <ProtectedImage
                        currentUser={currentUser}
                        src={currentUser?.photo_url || 'https://api.dicebear.com/7.x/avataaars/svg?seed=fallback'}
                        alt="Você"
                        className="w-full h-full"
                        semMarca
                      />
                    </div>
                    <span className="absolute bottom-0 right-0 z-20 w-3.5 h-3.5 rounded-full border-2 border-[var(--libido-bg)] bg-green-500 shadow-[0_0_8px_#22c55e]" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-[var(--libido-text)] truncate">
                      {currentUser?.nickname || currentUser?.name || 'Você'} (Você)
                    </p>
                    <p className="text-[10px] font-black text-green-400">Online agora</p>
                    {formatarCidadeBairro(currentUser) && (
                      <p className="text-[10px] text-[var(--libido-muted)] opacity-80 truncate flex items-center gap-1 mt-0.5">
                        <MapPin size={10} className="text-[var(--libido-accent)] shrink-0" />
                        {formatarCidadeBairro(currentUser)}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {usuariosOnlineLista.length === 0 ? (
                <p className="text-xs text-[var(--libido-muted)] text-center py-6">
                  Nenhum outro usuário online no momento.
                </p>
              ) : (
                usuariosOnlineLista.map((u: any) => {
                  const localTexto = formatarCidadeBairro(u);
                  return (
                    <div
                      key={String(u.id || u.user_id)}
                      onClick={() => {
                        setMostrarListaOnline(false);
                        navigate?.('viewprofile', { user: u });
                      }}
                      className="bg-[var(--libido-surface-2)]/70 border border-[var(--libido-border)] rounded-2xl p-3 flex items-center gap-3 cursor-pointer active:opacity-80 hover:border-[var(--libido-accent)]/50 transition-colors"
                    >
                      <div className="relative w-11 h-11 rounded-full shrink-0">
                        <div className="w-full h-full rounded-full overflow-hidden border border-green-400/50">
                          <ProtectedImage
                            currentUser={currentUser}
                            src={u.photo_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=64'}
                            alt=""
                            className="w-full h-full"
                            semMarca
                          />
                        </div>
                        <span className="absolute bottom-0 right-0 z-20 w-3.5 h-3.5 rounded-full border-2 border-[var(--libido-bg)] bg-green-500 shadow-[0_0_8px_#22c55e]" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-[var(--libido-text)] truncate">{u.name || u.nickname}</p>
                        <p className="text-[10px] font-black text-green-400">
                          Online agora{u.faixa ? ' · ' + u.faixa : ''}
                        </p>
                        {localTexto && (
                          <p className="text-[10px] text-[var(--libido-muted)] opacity-75 truncate flex items-center gap-1 mt-0.5">
                            <MapPin size={10} className="text-[var(--libido-accent)] shrink-0" />
                            {localTexto}
                          </p>
                        )}
                      </div>
                      <span className="px-3 py-2 rounded-xl bg-gradient-to-r from-[var(--libido-accent)] to-[var(--libido-accent-hover)] text-[var(--libido-text)] text-xs font-black uppercase tracking-wide shrink-0">
                        Ver perfil
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {showCheckin && userId && (
        <CheckinModal userId={userId} currentUser={currentUser} onClose={() => setShowCheckin(false)} />
      )}
    </div>
  );
}

async function supabaseQuery(userId: string): Promise<any> {
  const { data } = await supabase
    .from('user_profiles')
    .select('lat, lon')
    .eq('user_id', userId)
    .maybeSingle();
  return data;
}