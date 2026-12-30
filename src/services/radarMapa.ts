import { supabase } from './supabase';
import { isUserOnline, parseTimestampUtcMs } from '../utils/presenceText';
import { EstadoLocalizacao, estadoSeguroRadar, podeCalcularDistancia } from './estadoLocalizacao';

export type PerfilRadar = {
  peerId: string;
  nickname: string;
  foto: string | null;
  online: boolean;
  lastSeen?: string | null;
  createdAt?: string | null;
  city?: string;
  neighborhood?: string;
  state?: string;
  checkinPlace?: string | null;
  checkinMessage?: string | null;
  checkinAt?: string | null;
  checkinExpiresAt?: string | null;
  faixa: string;
  ordem: number;
  anelM: number;
  angulo: number;
  latPin: number | null;
  lonPin: number | null;
  distanciaKm?: number | null;
};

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
    faixa: km >= 100 ? `~${Math.round(km)} km` : `~${arred.toFixed(1).replace('.', ',')} km`,
    ordem: km <= 10 ? 5 : km <= 50 ? 20 : 40,
    anelM: 2000,
  };
}

export async function carregarRadarMapa(
  raioKm: number | null = null,
  minhaLocalizacao?: EstadoLocalizacao | null
): Promise<PerfilRadar[]> {
  const { data: sessao } = await supabase.auth.getSession();
  const meuId = sessao?.session?.user?.id;
  if (!meuId) return [];

  // Distancia/faixa so com GPS fresco confirmado pelo chamador. Ponto
  // salvo no banco e provisorio e nunca gera distancia (era a cidade
  // antiga exibida como atual). Sem fresco: faixa vazia, sem ordenacao
  // por distancia.
  const estadoSeguro = estadoSeguroRadar(minhaLocalizacao);
  const minhaLat = podeCalcularDistancia(estadoSeguro) ? estadoSeguro.lat : null;
  const minhaLon = podeCalcularDistancia(estadoSeguro) ? estadoSeguro.lon : null;

  const mapa = new Map<string, PerfilRadar>();

  // 1) Busca todos os usuarios ativos em user_profiles (sem limite de distancia)
  try {
    const { data: perfisDiretos } = await supabase
      .from('user_profiles')
      .select('*')
      .neq('user_id', meuId);

    (perfisDiretos || []).forEach((u: any) => {
      const uid = String(u.user_id || u.id || '').trim();
      if (!uid || uid === meuId) return;
      if (u.is_deleted === true || u.is_banned === true || u.photo_moderation_pending === true) return;

      const galeria =
        Array.isArray(u.photos) && u.photos.length > 0
          ? u.photos
          : Array.isArray(u.gallery)
          ? u.gallery
          : [];
      const foto = String(u.photo_url || galeria[0] || '').trim() || null;
      if (!foto) return;

      const rawLat = u.lat != null ? u.lat : u.last_lat;
      const rawLon = u.lon != null ? u.lon : u.last_lng;
      const temCoord = coordValida(rawLat, rawLon);
      const lat = temCoord ? Number(rawLat) : null;
      const lon = temCoord ? Number(rawLon) : null;

      const distKm =
        minhaLat !== null && minhaLon !== null && lat !== null && lon !== null
          ? distanciaKmHaversine(minhaLat, minhaLon, lat, lon)
          : null;

      if (raioKm !== null && distKm !== null && distKm > raioKm) return;

      const lastSeenReal = u.last_seen || u.updated_at || u.online_at || null;
      const estaOnline = isUserOnline({
        is_online: u.is_online,
        isOnline: u.isOnline,
        last_seen: lastSeenReal,
      });

      const fx = distKm !== null ? faixaPorKm(distKm) : { faixa: '', ordem: 80, anelM: 0 };
      mapa.set(uid, {
        peerId: uid,
        nickname: u.nickname || u.name || 'Usuário',
        foto,
        online: estaOnline,
        lastSeen: lastSeenReal,
        createdAt: u.created_at || null,
        city: u.city || '',
        neighborhood: u.neighborhood || '',
        state: u.state || '',
        checkinPlace: u.checkin_place || null,
        checkinMessage: u.checkin_message || null,
        checkinAt: u.checkin_at || null,
        checkinExpiresAt: u.checkin_expires_at || null,
        faixa: fx.faixa,
        ordem: estaOnline ? Math.min(fx.ordem, 2) : fx.ordem,
        anelM: fx.anelM,
        angulo: anguloDeterministico(uid),
        latPin: lat,
        lonPin: lon,
        distanciaKm: distKm,
      });
    });
  } catch (e) { console.error(e); }

  // 2) Complementa pinos ofuscados com a RPC radar_mapa (raio global)
  try {
    const { data, error } = await supabase.rpc('radar_mapa', { p_raio_km: raioKm ?? 20000 });
    if (!error && Array.isArray(data)) {
      data.forEach((r: any) => {
        const uid = String(r.peer_id || '').trim();
        if (!uid || uid === meuId) return;
        const latPin = coordValida(r.lat_pin, r.lon_pin) ? Number(r.lat_pin) : null;
        const lonPin = coordValida(r.lat_pin, r.lon_pin) ? Number(r.lon_pin) : null;
        const dist =
          minhaLat !== null && minhaLon !== null && latPin !== null && lonPin !== null
            ? distanciaKmHaversine(minhaLat, minhaLon, latPin, lonPin)
            : null;
        const existente = mapa.get(uid);
        if (existente) {
          if (latPin !== null && lonPin !== null) {
            existente.latPin = latPin;
            existente.lonPin = lonPin;
          }
          if (dist !== null) {
            existente.distanciaKm = dist;
            existente.faixa = faixaPorKm(dist).faixa;
          }
          if (!existente.foto && r.photo_url) existente.foto = String(r.photo_url).trim();
        } else {
          if (!String(r.photo_url || '').trim()) return;
          const fx = dist !== null ? faixaPorKm(dist) : { faixa: '', ordem: 50, anelM: 0 };
          mapa.set(uid, {
            peerId: uid,
            nickname: r.nickname || 'Usuário',
            foto: r.photo_url ? String(r.photo_url).trim() : null,
            online: r.last_seen ? isUserOnline({ is_online: r.online, last_seen: r.last_seen }) : r.online === true,
            lastSeen: r.last_seen || null,
            faixa: fx.faixa,
            ordem: r.ordem ?? fx.ordem,
            anelM: fx.anelM,
            angulo: Number(r.angulo || anguloDeterministico(uid)),
            latPin,
            lonPin,
            distanciaKm: dist,
          });
        }
      });
    }
  } catch (e) { console.error(e); }

  return Array.from(mapa.values()).sort((a, b) => {
    if (a.online !== b.online) return a.online ? -1 : 1;
    const da = a.distanciaKm ?? 999999;
    const db = b.distanciaKm ?? 999999;
    if (da !== db) return da - db;
    const ta = parseTimestampUtcMs(a.lastSeen) ?? 0;
    const tb = parseTimestampUtcMs(b.lastSeen) ?? 0;
    if (ta !== tb) return tb - ta;
    return a.nickname.localeCompare(b.nickname);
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