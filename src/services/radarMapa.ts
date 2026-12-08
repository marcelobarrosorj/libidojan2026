import { supabase } from './supabase';

export type PerfilRadar = {
  peerId: string;
  nickname: string;
  foto: string | null;
  online: boolean;
  lastSeen?: string | null;
  faixa: string;
  ordem: number;
  anelM: number;
  angulo: number;
  latPin: number | null;
  lonPin: number | null;
  distanciaKm?: number | null;
};

const JANELA_ONLINE_MS = 10 * 60 * 1000;

function coordValida(lat: any, lng: any): boolean {
  const la = Number(lat);
  const ln = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(ln)) return false;
  if (la < -90 || la > 90 || ln < -180 || ln > 180) return false;
  if (la === 0 && ln === 0) return false;
  return true;
}

function anguloDeterministico(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) {
    h = (h * 31 + id.charCodeAt(i)) % 360;
  }
  return h;
}

function distanciaKmHaversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function faixaPorKm(km: number): { faixa: string; ordem: number; anelM: number } {
  const metros = km * 1000;
  if (metros < 1000) {
    const passo = Math.max(100, Math.round(metros / 100) * 100);
    return { faixa: `~${passo} m`, ordem: 1, anelM: 1000 };
  }
  const arred = Math.round(km * 10) / 10;
  return {
    faixa: `~${arred.toFixed(1).replace('.', ',')} km`,
    ordem: km <= 10 ? 5 : 20,
    anelM: 2000,
  };
}

export async function carregarRadarMapa(raioKm: number = 50): Promise<PerfilRadar[]> {
  const { data: sessao } = await supabase.auth.getSession();
  const meuId = sessao?.session?.user?.id;
  if (!meuId) return [];

  let minhaLat: number | null = null;
  let minhaLon: number | null = null;
  try {
    const { data: meuPerfil } = await supabase
      .from('users')
      .select('lat, lon')
      .eq('user_id', meuId)
      .maybeSingle();
    if (meuPerfil && coordValida((meuPerfil as any).lat, (meuPerfil as any).lon)) {
      minhaLat = Number((meuPerfil as any).lat);
      minhaLon = Number((meuPerfil as any).lon);
    }
  } catch (e) { console.error(e); }

  const mapa = new Map<string, PerfilRadar>();

  // 1) Busca principal na RPC radar_mapa (ja filtrada por raio e com last_seen real)
  try {
    const { data, error } = await supabase.rpc('radar_mapa', { p_raio_km: raioKm });
    if (!error && Array.isArray(data)) {
      data.forEach((r: any) => {
        const foto = r.photo_url ? String(r.photo_url).trim() : '';
        if (!r.peer_id || r.peer_id === meuId || !foto) return;
        const latPin = coordValida(r.lat_pin, r.lon_pin) ? Number(r.lat_pin) : null;
        const lonPin = coordValida(r.lat_pin, r.lon_pin) ? Number(r.lon_pin) : null;
        const dist =
          minhaLat !== null && minhaLon !== null && latPin !== null && lonPin !== null
            ? distanciaKmHaversine(minhaLat, minhaLon, latPin, lonPin)
            : null;
        mapa.set(r.peer_id, {
          peerId: r.peer_id,
          nickname: r.nickname || 'Usuário',
          foto,
          online: r.online === true,
          lastSeen: r.last_seen || r.updated_at || null,
          faixa: r.faixa || 'Perto de você',
          ordem: r.ordem === null || r.ordem === undefined ? (r.online ? 1 : 50) : r.ordem,
          anelM: r.anel_m === null || r.anel_m === undefined ? 1500 : r.anel_m,
          angulo: Number(r.angulo || anguloDeterministico(r.peer_id)),
          latPin,
          lonPin,
          distanciaKm: dist,
        });
      });
    }
  } catch (e) { console.error(e); }

  // 2) Fallback seguro em user_profiles: respeita obrigatoriamente o raioKm real
  try {
    const { data: perfisDiretos } = await supabase
      .from('user_profiles')
      .select('*')
      .neq('user_id', meuId);

    (perfisDiretos || []).forEach((u: any) => {
      const uid = u.user_id || u.id;
      if (!uid || uid === meuId) return;
      if (u.is_deleted === true || u.is_banned === true) return;
      const galeria =
        Array.isArray(u.photos) && u.photos.length > 0
          ? u.photos
          : Array.isArray(u.gallery)
          ? u.gallery
          : [];
      const foto = String(u.photo_url || galeria[0] || '').trim();
      if (!foto) return;

      const rawLat = u.lat != null ? u.lat : u.last_lat;
      const rawLon = u.lon != null ? u.lon : u.last_lng;
      if (!coordValida(rawLat, rawLon)) return;
      const lat = Number(rawLat);
      const lon = Number(rawLon);

      const distKm =
        minhaLat !== null && minhaLon !== null
          ? distanciaKmHaversine(minhaLat, minhaLon, lat, lon)
          : null;

      if (distKm !== null && distKm > raioKm) return;

      const lastSeenReal = u.last_seen || u.updated_at || u.online_at || null;
      const ms = lastSeenReal ? new Date(lastSeenReal).getTime() : NaN;
      const recente = !Number.isNaN(ms) && Date.now() - ms <= JANELA_ONLINE_MS;
      const estaOnline = (u.is_online === true || u.isOnline === true) && recente;

      const existente = mapa.get(uid);
      if (existente) {
        if (!existente.lastSeen && lastSeenReal) existente.lastSeen = lastSeenReal;
        if (distKm !== null && (existente.distanciaKm == null || distKm < existente.distanciaKm)) {
          existente.distanciaKm = distKm;
        }
        if (estaOnline && !existente.online) {
          existente.online = true;
          existente.ordem = Math.min(existente.ordem, 1);
        }
        if (existente.latPin === null) {
          existente.latPin = lat;
          existente.lonPin = lon;
        }
      } else {
        const fx = distKm !== null ? faixaPorKm(distKm) : { faixa: '', ordem: 20, anelM: 2000 };
        mapa.set(uid, {
          peerId: uid,
          nickname: u.nickname || u.name || 'Usuário',
          foto,
          online: estaOnline,
          lastSeen: lastSeenReal,
          faixa: fx.faixa,
          ordem: estaOnline ? Math.min(fx.ordem, 2) : fx.ordem,
          anelM: fx.anelM,
          angulo: anguloDeterministico(String(uid)),
          latPin: lat,
          lonPin: lon,
          distanciaKm: distKm,
        });
      }
    });
  } catch (e) { console.error(e); }

  return Array.from(mapa.values())
    .filter((p) => p.latPin !== null && p.lonPin !== null)
    .sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1;
      const da = a.distanciaKm ?? 999999;
      const db = b.distanciaKm ?? 999999;
      if (da !== db) return da - db;
      return a.ordem - b.ordem;
    });
}

export type PosicaoRadar =
  | { tipo: 'pino'; lat: number; lon: number }
  | { tipo: 'anel'; raioM: number; angulo: number };

export function posicaoNoRadar(p: PerfilRadar): PosicaoRadar {
  if (p.latPin !== null && p.lonPin !== null) {
    return { tipo: 'pino', lat: p.latPin, lon: p.lonPin };
  }
  return { tipo: 'anel', raioM: p.anelM > 0 ? p.anelM : 1500, angulo: p.angulo };
}

export function rotuloDistancia(p: PerfilRadar): string {
  if (p.online) return p.faixa || 'Online agora';
  return p.faixa ? `offline · ${p.faixa}` : 'offline';
}