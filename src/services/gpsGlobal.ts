import { supabase } from './supabase';
import { obterLocalizacaoPorCoordenadas, obterLocalizacaoPorIP } from './localizacao';

const GEO_CACHE_KEY = 'libido_geo_cache_v3';
const DISTANCIA_MUDANCA_M = 100;
const INTERVALO_RECHECK_MS = 3 * 60 * 1000;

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

function limparCachesAntigos() {
  try {
    localStorage.removeItem('libido_geo_cache_v1');
    localStorage.removeItem('libido_geo_cache_v2');
  } catch {}
}

export function iniciarGpsGlobal(userId: string): () => void {
  limparCachesAntigos();

  let watchId: number | null = null;
  let encerrado = false;
  let fallbackIpFeito = false;
  let gpsConfirmado = false;
  let ultimaAtualizacaoMs = 0;
  let ultimaLat: number | null = null;
  let ultimaLon: number | null = null;
  let melhorPrecisao = Infinity;
  let seqGeo = 0;

  const atualizarCidadeBairro = async (lat: number, lon: number, precisao: number, forcar = false) => {
    const meuSeq = ++seqGeo;
    try {
      const end = await obterLocalizacaoPorCoordenadas(lat, lon);
      if (encerrado || meuSeq !== seqGeo) return;
      if (!end || (!end.city && !end.neighborhood)) return;

      const patch: Record<string, any> = {
        lat,
        lon,
        city: end.city || null,
        neighborhood: end.neighborhood || null,
        state: end.state || null,
        updated_at: new Date().toISOString(),
      };

      const { error } = await (supabase as any).from('users').update(patch).eq('user_id', userId);
      if (encerrado || meuSeq !== seqGeo) return;

      if (!error) {
        ultimaAtualizacaoMs = Date.now();
        ultimaLat = lat;
        ultimaLon = lon;
        if (Number.isFinite(precisao) && precisao > 0) {
          melhorPrecisao = Math.min(melhorPrecisao, precisao);
        }
        try {
          localStorage.setItem(
            GEO_CACHE_KEY,
            JSON.stringify({
              userId,
              lat,
              lon,
              precisao,
              city: end.city || '',
              neighborhood: end.neighborhood || '',
              state: end.state || '',
              at: Date.now(),
            })
          );
        } catch {}
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('libido:gps', { detail: { lat, lon, ...end } }));
          window.dispatchEvent(new Event('profileUpdated'));
          window.dispatchEvent(new Event('feedUpdated'));
        }
      } else {
        console.error('GPS-GEO erro ao gravar users:', error);
      }
    } catch (e) {
      console.error('GPS-GEO falhou:', e);
    }
  };

  const processarPosicao = (pos: GeolocationPosition, forcar = false) => {
    if (encerrado) return;
    const lat = pos.coords.latitude;
    const lon = pos.coords.longitude;
    const precisao = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : 99999;

    if (!Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0)) return;

    // Se ja temos uma leitura precisa nesta sessao, ignora leituras grosseiras (> 1500m)
    if (gpsConfirmado && melhorPrecisao <= 200 && precisao > 1500 && !forcar) return;

    const agora = Date.now();
    const dist =
      ultimaLat !== null && ultimaLon !== null
        ? distanciaMetros(ultimaLat, ultimaLon, lat, lon)
        : Infinity;

    const primeiraLeitura = !gpsConfirmado;
    const moveuDeLocal = dist >= DISTANCIA_MUDANCA_M;
    const precisaoMelhorou =
      precisao > 0 && melhorPrecisao > 80 && precisao < melhorPrecisao * 0.7;
    const venceuTempo = agora - ultimaAtualizacaoMs >= INTERVALO_RECHECK_MS;

    if (!forcar && !primeiraLeitura && !moveuDeLocal && !precisaoMelhorou && !venceuTempo) {
      return;
    }

    gpsConfirmado = true;
    ultimaLat = lat;
    ultimaLon = lon;
    ultimaAtualizacaoMs = agora;
    if (precisao > 0) melhorPrecisao = Math.min(melhorPrecisao, precisao);

    // Atualiza lat/lon de imediato e dispara geocodificacao reversa sem bloquear
    (supabase as any)
      .from('users')
      .update({ lat, lon })
      .eq('user_id', userId)
      .then(({ error }: any) => {
        if (error) console.error('GPS-GLOBAL falhou:', error);
      });

    void atualizarCidadeBairro(lat, lon, precisao, forcar || primeiraLeitura || moveuDeLocal || precisaoMelhorou);
  };

  const tentarIp = async () => {
    if (encerrado || fallbackIpFeito || gpsConfirmado) return;
    fallbackIpFeito = true;
    try {
      const end = await obterLocalizacaoPorIP();
      if (encerrado || !end || !end.city || gpsConfirmado) return;

      const { data: u } = await (supabase as any)
        .from('users')
        .select('city, neighborhood, state, lat, lon')
        .eq('user_id', userId)
        .maybeSingle();

      if (encerrado || gpsConfirmado) return;

      const cidadeAtual = String(u?.city || '').trim();
      const bairroAtual = String(u?.neighborhood || '').trim();
      const mudouCidade = !cidadeAtual || norm(cidadeAtual) !== norm(end.city);
      const mudouBairroIp = !!end.neighborhood && norm(bairroAtual) !== norm(end.neighborhood);
      const distIp =
        typeof u?.lat === 'number' &&
        typeof u?.lon === 'number' &&
        typeof end.lat === 'number' &&
        typeof end.lon === 'number'
          ? distanciaMetros(u.lat, u.lon, end.lat, end.lon)
          : 0;
      const mudouLonge = distIp > 3000;

      if (!mudouCidade && !mudouBairroIp && !mudouLonge) return;

      const patch: Record<string, any> = {
        city: end.city,
        state: end.state || u?.state || null,
        updated_at: new Date().toISOString(),
      };

      if (end.neighborhood) {
        patch.neighborhood = end.neighborhood;
      } else if (mudouCidade || mudouLonge) {
        // Nunca manter bairro antigo quando o usuario mudou para outra regiao/cidade
        patch.neighborhood = null;
      }

      if (typeof end.lat === 'number' && typeof end.lon === 'number') {
        patch.lat = end.lat;
        patch.lon = end.lon;
      }

      const { error } = await (supabase as any).from('users').update(patch).eq('user_id', userId);
      if (!error && typeof window !== 'undefined') {
        window.dispatchEvent(new Event('profileUpdated'));
        window.dispatchEvent(new Event('feedUpdated'));
      }
    } catch {}
  };

  const pedirLeituraFresca = (forcar = false) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      void tentarIp();
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos: GeolocationPosition) => processarPosicao(pos, forcar),
      () => { void tentarIp(); },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );
  };

  // Leitura fresca obrigatoria ao abrir/logar
  pedirLeituraFresca(true);

  if (typeof navigator !== 'undefined' && navigator.geolocation) {
    watchId = navigator.geolocation.watchPosition(
      (pos: GeolocationPosition) => processarPosicao(pos, false),
      () => { void tentarIp(); },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }
    );
  }

  // Ao voltar para o app (troca de bairro com o app em segundo plano), força leitura nova
  const aoVoltarVisivel = () => {
    if (document.visibilityState === 'visible' && Date.now() - ultimaAtualizacaoMs > 60000) {
      pedirLeituraFresca(true);
    }
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', aoVoltarVisivel);
  }

  return () => {
    encerrado = true;
    if (watchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchId);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', aoVoltarVisivel);
    }
  };
}