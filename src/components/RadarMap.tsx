import { isUserOnline, formatarTempoOffline } from '../utils/presenceText';
import { formatarCidadeBairro } from '../services/localizacao';
import { obterCheckinAtivo } from '../services/checkin';
import { useState, useEffect, useRef, useMemo } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { X, Globe, Crosshair, MapPin } from 'lucide-react';
import { User } from '../types';
import { ProtectedImage } from './ProtectedImage';
import { EstadoLocalizacao, estadoLocalizacaoSalvo, estadoSeguroRadar, podeCalcularDistancia, rotuloEstadoLocalizacao } from '../services/estadoLocalizacao';
import type { MinhaLocalizacao } from '../hooks/useMinhaLocalizacao';

interface RadarMapProps {
  users: User[];
  currentUser?: User | null;
  userId?: string;
  navigate?: (tab: string, params?: any) => void;
  minhaLocalizacao?: MinhaLocalizacao;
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

function jitterPorId(id: string): { dLat: number; dLon: number } {
  let h = 0;
  for (let i = 0; i < id.length; i++) {
    h = (h * 31 + id.charCodeAt(i)) % 1000000;
  }
  return {
    dLat: ((h % 200) - 100) / 100000,
    dLon: ((Math.floor(h / 7) % 200) - 100) / 100000
  };
}

export function RadarMap({ users, currentUser, navigate, minhaLocalizacao }: RadarMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const jaCentrouRef = useRef(false);
  const jaCentrouFrescoRef = useRef(false);
  const [tick, setTick] = useState(0);
  const [selecionado, setSelecionado] = useState<{ user: User; dist: number | null } | null>(null);
  // Sem watch proprio: leitura de qualquer precisao aqui era o bug.
  // Estado vem do Radar (GPS estrito); sem prop, so salvo provisorio.
  const estado: EstadoLocalizacao | null = estadoSeguroRadar(
    minhaLocalizacao?.estado ?? estadoLocalizacaoSalvo(currentUser)
  );
  const fresco = podeCalcularDistancia(estado);
  const meuPonto =
    estado && estado.lat !== null && estado.lon !== null
      ? { lat: estado.lat, lon: estado.lon }
      : null;
  const meuPontoRef = useRef(meuPonto);
  const frescoRef = useRef(fresco);
  useEffect(() => {
    meuPontoRef.current = meuPonto;
    frescoRef.current = fresco;
  }, [meuPonto?.lat, meuPonto?.lon, fresco]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let map: L.Map | null = null;

    const criarMapa = () => {
      if (map) return;
      if (el.clientWidth === 0 || el.clientHeight === 0) return;
      try {
        map = L.map(el, {
          center: frescoRef.current && meuPontoRef.current ? [meuPontoRef.current.lat, meuPontoRef.current.lon] : [-15.79, -47.88],
          zoom: frescoRef.current && meuPontoRef.current ? 11 : 4,
          zoomControl: false
        });
        L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
          attribution: '&copy; Esri',
          subdomains: 'abcd',
          maxZoom: 16
        }).addTo(map);
        const atualizar = () => setTick((t) => t + 1);
        map.on('move', atualizar);
        map.on('zoom', atualizar);
        mapRef.current = map;
        setTick((t) => t + 1);
      } catch {
        map = null;
      }
    };

    criarMapa();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        if (!map) criarMapa();
        else map.invalidateSize();
      });
      ro.observe(el);
    }

    return () => {
      if (ro) ro.disconnect();
      if (map) map.remove();
      mapRef.current = null;
    };
  }, []);

  const coordsPinos = useMemo(() => {
    return users
      .map((u: any) => {
        const lat = u?.lat != null ? Number(u.lat) : (u?.last_lat != null ? Number(u.last_lat) : null);
        const lon = u?.lon != null ? Number(u.lon) : (u?.last_lng != null ? Number(u.last_lng) : null);
        if (lat === null || lon === null || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
        if (lat === 0 && lon === 0) return null;
        const j = jitterPorId(String(u.id || u.user_id || ''));
        return { u: u as User, lat: lat + j.dLat, lon: lon + j.dLon };
      })
      .filter(Boolean) as { u: User; lat: number; lon: number }[];
  }, [users]);

  const enquadrarTodos = () => {
    const map = mapRef.current;
    if (!map) return;
    const pontos: [number, number][] = coordsPinos.map((p) => [p.lat, p.lon]);
    if (fresco && meuPonto) pontos.push([meuPonto.lat, meuPonto.lon]);
    if (pontos.length === 0) return;
    if (pontos.length === 1) {
      map.setView(pontos[0], 12);
    } else {
      map.fitBounds(L.latLngBounds(pontos), { padding: [45, 45], maxZoom: 13 });
    }
    setTick((t) => t + 1);
  };

  const centralizarEmMim = () => {
    // Apenas centra o mapa; aquisicao GPS e automatica no gpsGlobal.
    const map = mapRef.current;
    if (!map || !fresco || !meuPonto) return;
    map.setView([meuPonto.lat, meuPonto.lon], 13);
    setTick((t) => t + 1);
  };

  useEffect(() => {
    if (mapRef.current && !jaCentrouRef.current && (coordsPinos.length > 0 || meuPonto)) {
      if (coordsPinos.length > 0) {
        enquadrarTodos();
      } else if (fresco && meuPonto) {
        mapRef.current.setView([meuPonto.lat, meuPonto.lon], 13);
      }
      jaCentrouRef.current = true;
      setTick((t) => t + 1);
    }
  }, [meuPonto, coordsPinos.length, fresco]);

  useEffect(() => {
    // Viagem: quando GPS fresco confirma cidade nova, mapa recentra nela
    // automaticamente, mesmo se ja tinha enquadrado pinos/salvo antes.
    if (!fresco || !meuPonto || !mapRef.current || jaCentrouFrescoRef.current) return;
    jaCentrouFrescoRef.current = true;
    mapRef.current.setView([meuPonto.lat, meuPonto.lon], 12);
    setTick((t) => t + 1);
  }, [fresco, meuPonto?.lat, meuPonto?.lon]);

  const pins = useMemo(() => {
    const map = mapRef.current;
    if (!map) return [];
    return coordsPinos
      .map(({ u, lat, lon }) => {
        const ponto = map.latLngToContainerPoint([lat, lon]);
        const dist = fresco && meuPonto ? distanciaMetros(meuPonto.lat, meuPonto.lon, lat, lon) : null;
        return { user: u, x: ponto.x, y: ponto.y, dist };
      })
      .sort((a, b) => (a.dist ?? 999999999) - (b.dist ?? 999999999));
  }, [coordsPinos, meuPonto, fresco, tick]);

  return (
    <div className="flex-1 relative min-h-[300px] rounded-2xl overflow-hidden border border-[var(--libido-border)] bg-[var(--libido-surface)]">
      <div ref={containerRef} className="absolute inset-0 z-0" />

      {/* Controles rapidos do mapa: Ver todos vs Minha posicao */}
      <div className="absolute top-3 right-3 z-30 flex flex-col gap-1.5">
        <button
          type="button"
          onClick={enquadrarTodos}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[var(--libido-bg)]/90 border border-[var(--libido-border)] text-[10px] font-black uppercase tracking-wider text-[var(--libido-text)] hover:border-[var(--libido-accent)] shadow-lg"
        >
          <Globe size={12} className="text-[var(--libido-accent)]" />
          Ver todos
        </button>
        <button
          type="button"
          onClick={centralizarEmMim}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[var(--libido-bg)]/90 border border-[var(--libido-border)] text-[10px] font-black uppercase tracking-wider text-[var(--libido-text)] hover:border-[var(--libido-accent)] shadow-lg disabled:opacity-60"
          disabled={!fresco}
        >
          <Crosshair size={12} className="text-[var(--libido-accent)]" />
          {fresco ? 'Minha posição' : 'Buscando GPS…'}
        </button>
      </div>

      <div className="absolute left-3 top-3 z-30 max-w-[62%] rounded-xl bg-[var(--libido-bg)]/90 border border-[var(--libido-border)] px-2.5 py-1.5 shadow-lg">
        <p className="text-[9px] font-bold text-[var(--libido-muted)]" role="status">
          {minhaLocalizacao?.rotulo ?? rotuloEstadoLocalizacao(estado)}
          {!fresco ? ` Distâncias ocultas até confirmar o GPS. ${minhaLocalizacao?.diagnostico || ''}` : ''}
        </p>
      </div>

      {(() => {
        const map = mapRef.current;
        if (!meuPonto || !map) return null;
        const p = map.latLngToContainerPoint([meuPonto.lat, meuPonto.lon]);
        return (
          <div
            className="absolute z-30 flex flex-col items-center -translate-x-1/2 -translate-y-1/2 pointer-events-none"
            style={{ left: p.x, top: p.y }}
          >
            <div className={`relative w-11 h-11 rounded-full border-2 ${fresco ? 'border-green-400 shadow-[0_0_20px_rgba(34,197,94,0.45)]' : 'border-neutral-500 opacity-60 grayscale'}`}>
              <div className="w-full h-full rounded-full overflow-hidden">
                <ProtectedImage
                  currentUser={currentUser}
                  src={currentUser?.photo_url || ''}
                  alt="Você"
                  className="w-full h-full"
                  semMarca
                />
              </div>
              <span
                title="Você está online"
                style={{
                  position: 'absolute',
                  zIndex: 25,
                  bottom: '-1px',
                  right: '-1px',
                  width: '12px',
                  height: '12px',
                  borderRadius: '9999px',
                  border: '2px solid #0b0b0b',
                  backgroundColor: '#22c55e',
                  boxShadow: '0 0 8px #22c55e'
                }}
              />
            </div>
            <span className="mt-0.5 px-1.5 py-0.5 rounded-full bg-gradient-to-r from-[var(--libido-accent)] to-[var(--libido-accent-hover)] text-[7px] font-black uppercase tracking-wider text-[var(--libido-text)] whitespace-nowrap">
              {fresco ? 'Você' : 'Você (posição salva)'}
            </span>
          </div>
        );
      })()}

      {pins.map(({ user, x, y, dist }) => {
        const online = isUserOnline(user);
        return (
        <button
          key={String(user.id)}
          onClick={() => setSelecionado({ user, dist })}
          className={`absolute ${online ? 'z-30' : 'z-20'} flex flex-col items-center gap-0.5 -translate-x-1/2 -translate-y-1/2 hover:scale-110 active:scale-95 transition-transform`}
          style={{ left: x, top: y }}
        >
          <div className={`relative w-9 h-9 rounded-full border-2 shadow-lg ${online ? 'border-green-400 shadow-[0_0_12px_rgba(34,197,94,0.65)]' : 'border-[var(--libido-accent)]/60'}`}>
            <div className="w-full h-full rounded-full overflow-hidden">
              <ProtectedImage
                currentUser={currentUser}
                src={user.photo_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=32'}
                alt=""
                className="w-full h-full"
                semMarca
              />
            </div>
            <span
              title={online ? 'Online agora' : 'Offline'}
              style={{
                position: 'absolute',
                zIndex: 25,
                bottom: '-2px',
                right: '-2px',
                width: '12px',
                height: '12px',
                borderRadius: '9999px',
                border: '2px solid #0b0b0b',
                backgroundColor: online ? '#22c55e' : '#737373',
                boxShadow: online ? '0 0 8px #22c55e' : 'none'
              }}
            />
          </div>
          {online ? (
            <span className="px-1.5 py-0.5 rounded-full bg-green-500/90 text-black text-[7px] font-black uppercase tracking-wider whitespace-nowrap shadow">
              Online{dist !== null ? ' · ' + formatarDistancia(dist) : ''}
            </span>
          ) : dist !== null ? (
            <span className="px-1.5 py-0.5 rounded-full bg-[var(--libido-bg)]/90 border border-[var(--libido-border)] text-[8px] font-black text-[var(--libido-text)] whitespace-nowrap">
              {formatarDistancia(dist)}
            </span>
          ) : null}
        </button>
        );
      })}

      {selecionado && (
        <div className="absolute bottom-3 left-3 right-3 z-40 bg-[var(--libido-surface)] border border-[var(--libido-border)] rounded-2xl p-3 flex items-center gap-3 shadow-2xl">
          <div className="w-12 h-12 rounded-full overflow-hidden border border-[var(--libido-border)] shrink-0">
            <ProtectedImage
              currentUser={currentUser}
              src={selecionado.user.photo_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=64'}
              alt=""
              className="w-full h-full"
              semMarca
            />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-[var(--libido-text)] truncate flex items-center gap-1.5">
              {selecionado.user.name}
              <span className={`w-2.5 h-2.5 rounded-full inline-block shrink-0 ${isUserOnline(selecionado.user) ? 'bg-green-500 shadow-[0_0_6px_#22c55e]' : 'bg-neutral-500'}`} />
            </p>
            <p className={`text-[10px] font-black ${isUserOnline(selecionado.user) ? 'text-green-400' : 'text-[var(--libido-muted)]'}`}>
              {isUserOnline(selecionado.user) ? 'Online agora' : formatarTempoOffline(selecionado.user)}
              {selecionado.dist !== null ? ` · ${formatarDistancia(selecionado.dist)}` : ''}
            </p>
            {obterCheckinAtivo(selecionado.user) && (
              <p className="text-[10px] text-[var(--libido-accent)] font-bold truncate flex items-center gap-1 mt-0.5">
                <MapPin size={10} className="shrink-0" />
                {obterCheckinAtivo(selecionado.user)!.place}{obterCheckinAtivo(selecionado.user)!.message ? ' — ' + obterCheckinAtivo(selecionado.user)!.message : ''}
              </p>
            )}
            {formatarCidadeBairro(selecionado.user) && (
              <p className="text-[10px] text-[var(--libido-muted)] opacity-75 truncate flex items-center gap-1 mt-0.5">
                <MapPin size={10} className="text-[var(--libido-accent)] shrink-0" />
                {formatarCidadeBairro(selecionado.user)}
              </p>
            )}
          </div>
          <button
            onClick={() => navigate?.('viewprofile', { user: selecionado.user })}
            className="px-3 py-2 rounded-xl bg-gradient-to-r from-[var(--libido-accent)] to-[var(--libido-accent-hover)] text-[var(--libido-text)] text-xs font-black uppercase tracking-wide shrink-0"
          >
            Ver perfil
          </button>
          <button onClick={() => setSelecionado(null)} className="text-[var(--libido-muted)] p-1 shrink-0">
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}

