import { supabase } from './supabase';
import { obterLocalizacaoPorCoordenadas, obterLocalizacaoPorIP } from './localizacao';

const GEO_CACHE_KEY = 'libido_geo_cache_v1';
const INTERVALO_GEO_MS = 15 * 60 * 1000;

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

export function iniciarGpsGlobal(userId: string): () => void {
  let ultimaSalva = 0;
  let watchId: number | null = null;
  let fallbackIpFeito = false;

  const atualizarCidadeBairro = async (lat: number, lon: number) => {
    try {
      let cache: any = null;
      try { cache = JSON.parse(localStorage.getItem(GEO_CACHE_KEY) || 'null'); } catch {}
      const mesmo = cache && cache.userId === userId;
      const recente = mesmo && Date.now() - Number(cache.at || 0) < INTERVALO_GEO_MS;
      const perto = mesmo && typeof cache.lat === 'number' && typeof cache.lon === 'number' && distanciaMetros(cache.lat, cache.lon, lat, lon) < 500;
      if (recente && perto && cache.city) return;

      const end = await obterLocalizacaoPorCoordenadas(lat, lon);
      if (!end || (!end.city && !end.neighborhood)) return;
      const patch: Record<string, any> = {};
      if (end.city) patch.city = end.city;
      if (end.neighborhood) patch.neighborhood = end.neighborhood;
      if (end.state) patch.state = end.state;

      const { error } = await (supabase as any).from('users').update(patch).eq('user_id', userId);
      if (!error) {
        try { localStorage.setItem(GEO_CACHE_KEY, JSON.stringify({ userId, lat, lon, city: end.city, at: Date.now() })); } catch {}
        if (typeof window !== 'undefined') window.dispatchEvent(new Event('profileUpdated'));
      }
    } catch (e) { console.error('GPS-GEO falhou:', e); }
  };

  const salvar = (lat: number, lon: number) => {
    const agora = Date.now();
    if (agora - ultimaSalva < 30000) return;
    ultimaSalva = agora;
    (supabase as any).from('users').update({ lat, lon }).eq('user_id', userId)
      .then(({ error }: any) => { if (error) console.error('GPS-GLOBAL falhou', error); });
    void atualizarCidadeBairro(lat, lon);
  };

  const tentarIp = async () => {
    if (fallbackIpFeito) return;
    fallbackIpFeito = true;
    try {
      const { data: u } = await (supabase as any).from('users').select('city').eq('user_id', userId).maybeSingle();
      if (u && u.city) return;
      const end = await obterLocalizacaoPorIP();
      if (!end || !end.city) return;
      const patch: Record<string, any> = { city: end.city };
      if (end.neighborhood) patch.neighborhood = end.neighborhood;
      if (end.state) patch.state = end.state;
      await (supabase as any).from('users').update(patch).eq('user_id', userId);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('profileUpdated'));
    } catch {}
  };

  if (typeof navigator !== 'undefined' && navigator.geolocation) {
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