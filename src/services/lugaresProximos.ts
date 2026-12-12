import { obterLocalizacaoPorIP } from './localizacao';

export interface LugarProximo {
  id: string;
  nome: string;
  categoria: string;
  endereco: string;
  lat: number;
  lon: number;
  distanciaM: number | null;
  fonte: 'overpass' | 'photon' | 'nominatim';
}

const CACHE_KEY = 'libido_pois_1km_v1';
const CACHE_TTL_MS = 5 * 60 * 1000;

function norm(v: string): string {
  return String(v || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function distanciaMetros(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatarDistanciaLugar(metros: number | null): string {
  if (metros === null || !Number.isFinite(metros)) return '';
  if (metros < 1000) {
    const passo = Math.max(20, Math.round(metros / 10) * 10);
    return `~${passo} m`;
  }
  const km = metros / 1000;
  return km >= 100 ? `~${Math.round(km)} km` : `~${km.toFixed(1).replace('.', ',')} km`;
}

const CATEGORIAS_PT: Record<string, string> = {
  mall: 'Shopping',
  department_store: 'Loja',
  supermarket: 'Supermercado',
  clothes: 'Loja',
  restaurant: 'Restaurante',
  bar: 'Bar',
  pub: 'Pub / Bar',
  cafe: 'Café',
  fast_food: 'Lanchonete',
  nightclub: 'Balada',
  cinema: 'Cinema',
  theatre: 'Teatro',
  marketplace: 'Mercado',
  food_court: 'Praça de Alimentação',
  ice_cream: 'Sorveteria',
  park: 'Parque',
  fitness_centre: 'Academia',
  sports_centre: 'Clube / Esporte',
  club: 'Clube',
  stadium: 'Estádio',
  hotel: 'Hotel',
  motel: 'Motel',
  hostel: 'Hostel',
  attraction: 'Ponto Turístico',
  museum: 'Museu',
  viewpoint: 'Mirante',
};

function traduzirCategoria(tags: Record<string, any>): string {
  const bruto = String(tags.shop || tags.amenity || tags.leisure || tags.tourism || tags.osm_value || '').toLowerCase();
  if (CATEGORIAS_PT[bruto]) return CATEGORIAS_PT[bruto];
  if (tags.shop) return 'Loja';
  if (tags.amenity) return 'Local';
  if (tags.leisure) return 'Lazer';
  if (tags.tourism) return 'Hospedagem / Turismo';
  return 'Local';
}

function dedupeLugares(lista: LugarProximo[]): LugarProximo[] {
  const mapa = new Map<string, LugarProximo>();
  for (const item of lista) {
    const chave = norm(item.nome);
    if (!chave || chave.length < 2) continue;
    const atual = mapa.get(chave);
    if (!atual) {
      mapa.set(chave, item);
    } else if ((item.distanciaM ?? 9e9) < (atual.distanciaM ?? 9e9)) {
      mapa.set(chave, item);
    }
  }
  return Array.from(mapa.values());
}

export async function obterCoordenadasAtuais(
  fallbackLat?: number | null,
  fallbackLon?: number | null
): Promise<{ lat: number; lon: number } | null> {
  if (typeof navigator !== 'undefined' && navigator.geolocation) {
    const pos = await new Promise<GeolocationPosition | null>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (p) => resolve(p),
        () => resolve(null),
        { enableHighAccuracy: true, timeout: 7000, maximumAge: 60000 }
      );
    });
    if (pos && Number.isFinite(pos.coords.latitude) && Number.isFinite(pos.coords.longitude)) {
      return { lat: pos.coords.latitude, lon: pos.coords.longitude };
    }
  }
  if (
    typeof fallbackLat === 'number' &&
    typeof fallbackLon === 'number' &&
    Number.isFinite(fallbackLat) &&
    Number.isFinite(fallbackLon) &&
    !(fallbackLat === 0 && fallbackLon === 0)
  ) {
    return { lat: fallbackLat, lon: fallbackLon };
  }
  const ip = await obterLocalizacaoPorIP();
  if (ip && typeof ip.lat === 'number' && typeof ip.lon === 'number') {
    return { lat: ip.lat, lon: ip.lon };
  }
  return null;
}

async function consultarOverpass(lat: number, lon: number, raioM: number): Promise<LugarProximo[]> {
  const query = `[out:json][timeout:7];(
    node["name"]["shop"](around:${raioM},${lat},${lon});
    way["name"]["shop"](around:${raioM},${lat},${lon});
    node["name"]["amenity"~"restaurant|bar|pub|cafe|fast_food|nightclub|cinema|theatre|marketplace|food_court|ice_cream"](around:${raioM},${lat},${lon});
    way["name"]["amenity"~"restaurant|bar|pub|cafe|fast_food|nightclub|cinema|theatre|marketplace|food_court|ice_cream"](around:${raioM},${lat},${lon});
    node["name"]["leisure"~"park|fitness_centre|sports_centre|club|stadium"](around:${raioM},${lat},${lon});
    way["name"]["leisure"~"park|fitness_centre|sports_centre|club|stadium"](around:${raioM},${lat},${lon});
    node["name"]["tourism"~"hotel|motel|hostel|attraction|museum|viewpoint"](around:${raioM},${lat},${lon});
    way["name"]["tourism"~"hotel|motel|hostel|attraction|museum|viewpoint"](around:${raioM},${lat},${lon});
  );out center 80;`;

  const endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
  ];

  for (const url of endpoints) {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 7500);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body: 'data=' + encodeURIComponent(query),
        signal: ctrl.signal,
      });
      if (!res.ok) continue;
      const json = await res.json();
      const els: any[] = Array.isArray(json?.elements) ? json.elements : [];
      const lista: LugarProximo[] = [];
      for (const el of els) {
        const tags = el?.tags || {};
        const nome = String(tags.name || '').trim();
        const pLat = typeof el.lat === 'number' ? el.lat : el?.center?.lat;
        const pLon = typeof el.lon === 'number' ? el.lon : el?.center?.lon;
        if (!nome || typeof pLat !== 'number' || typeof pLon !== 'number') continue;
        const rua = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(', ');
        const bairro = tags['addr:suburb'] || tags['addr:neighbourhood'] || '';
        const endereco = [rua, bairro].filter(Boolean).join(' · ');
        lista.push({
          id: `ov-${el.type}-${el.id}`,
          nome,
          categoria: traduzirCategoria(tags),
          endereco,
          lat: pLat,
          lon: pLon,
          distanciaM: distanciaMetros(lat, lon, pLat, pLon),
          fonte: 'overpass',
        });
      }
      if (lista.length > 0) return lista;
    } catch {
      // tenta proximo espelho gratuito
    } finally {
      window.clearTimeout(timer);
    }
  }
  return [];
}

async function consultarPhotonProximos(lat: number, lon: number): Promise<LugarProximo[]> {
  try {
    const res = await fetch(
      `https://photon.komoot.io/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&radius=1&limit=15`
    );
    if (!res.ok) return [];
    const data = await res.json();
    const feats: any[] = Array.isArray(data?.features) ? data.features : [];
    const lista: LugarProximo[] = [];
    for (const f of feats) {
      const p = f?.properties || {};
      const coords = f?.geometry?.coordinates;
      const nome = String(p.name || '').trim();
      if (!nome || !Array.isArray(coords) || coords.length < 2) continue;
      const pLon = Number(coords[0]);
      const pLat = Number(coords[1]);
      if (!Number.isFinite(pLat) || !Number.isFinite(pLon)) continue;
      const endereco = [p.street, p.district || p.city].filter(Boolean).join(' · ');
      lista.push({
        id: `ph-rev-${p.osm_id || nome}`,
        nome,
        categoria: traduzirCategoria(p),
        endereco,
        lat: pLat,
        lon: pLon,
        distanciaM: distanciaMetros(lat, lon, pLat, pLon),
        fonte: 'photon',
      });
    }
    return lista;
  } catch {
    return [];
  }
}

export async function buscarLugaresProximos1Km(
  lat: number,
  lon: number,
  raioM = 1100
): Promise<LugarProximo[]> {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (raw) {
      const c = JSON.parse(raw);
      if (
        c &&
        Array.isArray(c.itens) &&
        c.itens.length > 0 &&
        Date.now() - Number(c.at || 0) < CACHE_TTL_MS &&
        distanciaMetros(Number(c.lat), Number(c.lon), lat, lon) < 150
      ) {
        return c.itens;
      }
    }
  } catch {}

  let lista = await consultarOverpass(lat, lon, raioM);
  if (lista.length < 5) {
    const extra = await consultarPhotonProximos(lat, lon);
    lista = [...lista, ...extra];
  }

  const final = dedupeLugares(lista)
    .filter((l) => l.distanciaM === null || l.distanciaM <= raioM + 200)
    .sort((a, b) => (a.distanciaM ?? 9e9) - (b.distanciaM ?? 9e9))
    .slice(0, 40);

  if (final.length > 0) {
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify({ lat, lon, at: Date.now(), itens: final }));
    } catch {}
  }
  return final;
}

export async function autocompletarLugares(
  termo: string,
  lat: number | null,
  lon: number | null,
  locaisEmCache: LugarProximo[],
  signal?: AbortSignal
): Promise<LugarProximo[]> {
  const q = String(termo || '').trim();
  const qNorm = norm(q);
  const locaisFiltrados = locaisEmCache.filter(
    (l) => !qNorm || norm(l.nome).includes(qNorm) || norm(l.categoria).includes(qNorm) || norm(l.endereco).includes(qNorm)
  );
  if (q.length < 2) return locaisFiltrados.slice(0, 25);

  const remotos: LugarProximo[] = [];

  try {
    const bias =
      lat !== null && lon !== null
        ? `&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&location_bias_scale=0.25`
        : '';
    const res = await fetch(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=10${bias}`,
      { signal }
    );
    if (res.ok) {
      const data = await res.json();
      const feats: any[] = Array.isArray(data?.features) ? data.features : [];
      for (const f of feats) {
        const p = f?.properties || {};
        const coords = f?.geometry?.coordinates;
        const nome = String(p.name || '').trim();
        if (!nome || !Array.isArray(coords) || coords.length < 2) continue;
        if (p.countrycode && String(p.countrycode).toUpperCase() !== 'BR') continue;
        const pLon = Number(coords[0]);
        const pLat = Number(coords[1]);
        if (!Number.isFinite(pLat) || !Number.isFinite(pLon)) continue;
        const endereco = [p.district, p.city, p.state].filter(Boolean).join(', ');
        remotos.push({
          id: `ph-${p.osm_id || nome}-${pLat.toFixed(4)}`,
          nome,
          categoria: traduzirCategoria(p),
          endereco,
          lat: pLat,
          lon: pLon,
          distanciaM: lat !== null && lon !== null ? distanciaMetros(lat, lon, pLat, pLon) : null,
          fonte: 'photon',
        });
      }
    }
  } catch (e: any) {
    if (e?.name === 'AbortError') return locaisFiltrados;
  }

  if (remotos.length === 0) {
    try {
      const vb =
        lat !== null && lon !== null
          ? `&viewbox=${(lon - 0.03).toFixed(4)},${(lat + 0.03).toFixed(4)},${(lon + 0.03).toFixed(4)},${(lat - 0.03).toFixed(4)}`
          : '';
      const resN = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(q)}&countrycodes=br&addressdetails=1&limit=8&accept-language=pt-BR${vb}`,
        { signal }
      );
      if (resN.ok) {
        const arr: any[] = await resN.json();
        for (const it of arr || []) {
          const nome = String(it.name || String(it.display_name || '').split(',')[0] || '').trim();
          const pLat = Number(it.lat);
          const pLon = Number(it.lon);
          if (!nome || !Number.isFinite(pLat) || !Number.isFinite(pLon)) continue;
          const a = it.address || {};
          const endereco = [a.suburb || a.neighbourhood, a.city || a.town, a.state].filter(Boolean).join(', ');
          remotos.push({
            id: `nom-${it.place_id || nome}`,
            nome,
            categoria: traduzirCategoria({ osm_value: it.type || it.category }),
            endereco,
            lat: pLat,
            lon: pLon,
            distanciaM: lat !== null && lon !== null ? distanciaMetros(lat, lon, pLat, pLon) : null,
            fonte: 'nominatim',
          });
        }
      }
    } catch {}
  }

  return dedupeLugares([...locaisFiltrados, ...remotos])
    .sort((a, b) => {
      const aStarts = norm(a.nome).startsWith(qNorm) ? 0 : 1;
      const bStarts = norm(b.nome).startsWith(qNorm) ? 0 : 1;
      const aPerto = (a.distanciaM ?? 9e9) <= 2000 ? 0 : 1;
      const bPerto = (b.distanciaM ?? 9e9) <= 2000 ? 0 : 1;
      if (aPerto !== bPerto) return aPerto - bPerto;
      if (aStarts !== bStarts) return aStarts - bStarts;
      return (a.distanciaM ?? 9e9) - (b.distanciaM ?? 9e9);
    })
    .slice(0, 15);
}