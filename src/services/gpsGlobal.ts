import { supabase } from './supabase';
import { obterLocalizacaoPorCoordenadas, obterLocalizacaoPorIP } from './localizacao';

const GEO_CACHE_KEY = 'libido_geo_cache_v2';
const INTERVALO_GEO_MS = 10 * 60 * 1000;
const DISTANCIA_MIN_M = 150;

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

function norm(v: any): string {
  return String(v || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function iniciarGpsGlobal(userId: string): () => void {
  let ultimaSalva = 0;
  let watchId: number | null = null;
  let fallbackIpFeito = false;
  let primeiraLeituraSessao = true;
  let gpsConfirmado = false;

  const atualizarCidadeBairro = async (lat: number, lon: number, forcar = false) => {
    try {
      let cache: any = null;
      try { cache = JSON.parse(localStorage.getItem(GEO_CACHE_KEY) || 'null'); } catch {}

      const mesmoUsuario = cache && cache.userId === userId;
      const recente = mesmoUsuario && Date.now() - Number(cache.at || 0) < INTERVALO_GEO_MS;
      const dist =
        mesmoUsuario && typeof cache.lat === 'number' && typeof cache.lon === 'number'
          ? distanciaMetros(cache.lat, cache.lon, lat, lon)
          : Infinity;
      const perto = dist < DISTANCIA_MIN_M;

      if (!forcar && recente && perto && cache.city && cache.neighborhood) return;

      const end = await obterLocalizacaoPorCoordenadas(lat, lon);
      if (!end || (!end.city && !end.neighborhood)) return;

      // Sempre atualiza city/neighborhood/state conforme a coordenada real atual,
      // limpando o bairro antigo caso o usuario tenha mudado de local e o novo nao tenha bairro.
      const patch: Record<string, any> = {
        lat,
        lon,
        city: end.city || null,
        neighborhood: end.neighborhood || null,
        state: end.state || null,
      };

      const { error } = await (supabase as any).from('users').update(patch).eq('user_id', userId);
      if (!error) {
        try {
          localStorage.setItem(
            GEO_CACHE_KEY,
            JSON.stringify({
              userId,
              lat,
              lon,
              city: end.city || '',
              neighborhood: end.neighborhood || '',
              state: end.state || '',
              at: Date.now(),
            })
          );
        } catch {}
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('profileUpdated'));
          window.dispatchEvent(new Event('feedUpdated'));
        }
      }
    } catch (e) {
      console.error('GPS-GEO falhou:', e);
    }
  };

  const salvar = (lat: number, lon: number) => {
    gpsConfirmado = true;
    const agora = Date.now();
    const forcar = primeiraLeituraSessao;
    if (!forcar && agora - ultimaSalva < 30000) return;
    primeiraLeituraSessao = false;
    ultimaSalva = agora;

    (supabase as any)
      .from('users')
      .update({ lat, lon })
      .eq('user_id', userId)
      .then(({ error }: any) => {
        if (error) console.error('GPS-GLOBAL falhou', error);
      });

    void atualizarCidadeBairro(lat, lon, forcar);
  };

  const tentarIp = async () => {
    if (fallbackIpFeito || gpsConfirmado) return;
    fallbackIpFeito = true;
    try {
      const end = await obterLocalizacaoPorIP();
      if (!end || !end.city || gpsConfirmado) return;

      const { data: u } = await (supabase as any)
        .from('users')
        .select('city, neighborhood, state, lat, lon')
        .eq('user_id', userId)
        .maybeSingle();

      const cidadeAtual = String(u?.city || '').trim();
      const bairroAtual = String(u?.neighborhood || '').trim();
      const mudouCidade = !cidadeAtual || norm(cidadeAtual) !== norm(end.city);
      const faltavaBairro = !bairroAtual && !!end.neighborhood;

      if (!mudouCidade && !faltavaBairro) return;

      const patch: Record<string, any> = {
        city: end.city,
        state: end.state || u?.state || null,
      };

      if (mudouCidade) {
        patch.neighborhood = end.neighborhood || null;
        if (typeof end.lat === 'number' && typeof end.lon === 'number') {
          patch.lat = end.lat;
          patch.lon = end.lon;
        }
      } else if (faltavaBairro) {
        patch.neighborhood = end.neighborhood;
      }

      const { error } = await (supabase as any).from('users').update(patch).eq('user_id', userId);
      if (!error && typeof window !== 'undefined') {
        window.dispatchEvent(new Event('profileUpdated'));
        window.dispatchEvent(new Event('feedUpdated'));
      }
    } catch {}
  };

  if (typeof navigator !== 'undefined' && navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(
      (pos: GeolocationPosition) => salvar(pos.coords.latitude, pos.coords.longitude),
      () => { void tentarIp(); },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 }
    );

    watchId = navigator.geolocation.watchPosition(
      (pos: GeolocationPosition) => salvar(pos.coords.latitude, pos.coords.longitude),
      () => { void tentarIp(); },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }
    );
  } else {
    void tentarIp();
  }

  return () => {
    if (watchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchId);
    }
  };
}