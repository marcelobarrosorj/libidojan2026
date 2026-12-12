export interface EnderecoLocal {
  city: string;
  neighborhood: string;
  state: string;
  lat?: number;
  lon?: number;
  origem?: 'gps' | 'ip';
}

const UFS_BR: Record<string, string> = {
  'acre': 'AC', 'alagoas': 'AL', 'amapá': 'AP', 'amapa': 'AP', 'amazonas': 'AM',
  'bahia': 'BA', 'ceará': 'CE', 'ceara': 'CE', 'distrito federal': 'DF',
  'espírito santo': 'ES', 'espirito santo': 'ES', 'goiás': 'GO', 'goias': 'GO',
  'maranhão': 'MA', 'maranhao': 'MA', 'mato grosso': 'MT', 'mato grosso do sul': 'MS',
  'minas gerais': 'MG', 'pará': 'PA', 'para': 'PA', 'paraíba': 'PB', 'paraiba': 'PB',
  'paraná': 'PR', 'parana': 'PR', 'pernambuco': 'PE', 'piauí': 'PI', 'piaui': 'PI',
  'rio de janeiro': 'RJ', 'rio grande do norte': 'RN', 'rio grande do sul': 'RS',
  'rondônia': 'RO', 'rondonia': 'RO', 'roraima': 'RR', 'santa catarina': 'SC',
  'são paulo': 'SP', 'sao paulo': 'SP', 'sergipe': 'SE', 'tocantins': 'TO',
};

function normalizarTextoComparacao(v: string): string {
  return String(v || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function normalizarUF(valor: string): string {
  const limpo = String(valor || '').trim();
  if (!limpo) return '';
  if (/^BR-[A-Z]{2}$/i.test(limpo)) return limpo.slice(3).toUpperCase();
  if (/^[A-Z]{2}$/i.test(limpo)) return limpo.toUpperCase();
  return UFS_BR[limpo.toLowerCase()] || limpo.slice(0, 2).toUpperCase();
}

async function fetchJsonComTimeout(url: string, timeoutMs = 6000): Promise<any | null> {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? window.setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, {
      cache: 'no-store',
      signal: ctrl?.signal,
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    if (timer !== null) window.clearTimeout(timer);
  }
}

function extrairBairroBigDataCloud(d: any, city: string, state: string): string {
  const cityNorm = normalizarTextoComparacao(city);
  const stateNorm = normalizarTextoComparacao(state);
  const admins = Array.isArray(d?.localityInfo?.administrative) ? d.localityInfo.administrative : [];

  const candidatos = admins
    .filter((item: any) => typeof item?.adminLevel === 'number' && item.adminLevel >= 9 && item?.name)
    .sort((a: any, b: any) => (b.adminLevel || 0) - (a.adminLevel || 0));

  for (const item of candidatos) {
    const nome = String(item.name || '').trim();
    const norm = normalizarTextoComparacao(nome);
    if (!norm || norm === cityNorm || norm === stateNorm || norm === 'brasil' || norm === 'brazil') continue;
    if (/^regi[aã]o\s/i.test(nome)) continue;
    return nome;
  }

  const loc = String(d?.locality || '').trim();
  if (loc && normalizarTextoComparacao(loc) !== cityNorm) {
    return loc;
  }
  return '';
}

async function consultarViaCep(postcode: string): Promise<{ city: string; neighborhood: string; state: string } | null> {
  const cep = String(postcode || '').replace(/\D/g, '');
  if (cep.length !== 8) return null;
  const data = await fetchJsonComTimeout(`https://viacep.com.br/ws/${cep}/json/`, 4000);
  if (!data || data.erro) return null;
  return {
    city: String(data.localidade || '').trim(),
    neighborhood: String(data.bairro || '').trim(),
    state: normalizarUF(data.uf || ''),
  };
}

export async function obterLocalizacaoPorCoordenadas(lat: number, lon: number): Promise<EnderecoLocal | null> {
  let city = '';
  let neighborhood = '';
  let state = '';
  let postcode = '';

  const nom = await fetchJsonComTimeout(
    `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&zoom=18&addressdetails=1&accept-language=pt-BR`,
    6500
  );
  if (nom && nom.address) {
    const a = nom.address;
    city = String(a.city || a.town || a.municipality || a.village || a.county || '').trim();
    neighborhood = String(
      a.suburb || a.quarter || a.neighbourhood || a.city_district || a.borough || a.residential || a.hamlet || ''
    ).trim();
    state = normalizarUF(a['ISO3166-2-lvl4'] || a.state_code || a.state || '');
    postcode = String(a.postcode || '').trim();
  }

  // Se houver CEP brasileiro no ponto exato do GPS, valida o bairro oficial dos Correios via ViaCEP
  if (postcode) {
    const cepInfo = await consultarViaCep(postcode);
    if (cepInfo) {
      if (cepInfo.neighborhood) neighborhood = cepInfo.neighborhood;
      if (cepInfo.city) city = cepInfo.city;
      if (cepInfo.state) state = cepInfo.state;
    }
  }

  if (!city || !neighborhood || !state) {
    const d2 = await fetchJsonComTimeout(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&localityLanguage=pt`,
      6000
    );
    if (d2) {
      if (!city) city = String(d2?.city || d2?.locality || '').trim();
      if (!state) state = normalizarUF(d2?.principalSubdivisionCode || d2?.principalSubdivision || '');
      if (!neighborhood) neighborhood = extrairBairroBigDataCloud(d2, city, state);
    }
  }

  if (!city || !neighborhood) {
    const d3 = await fetchJsonComTimeout(
      `https://photon.komoot.io/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&lang=pt`,
      5500
    );
    const p = d3?.features?.[0]?.properties || {};
    if (!city) city = String(p.city || p.county || '').trim();
    if (!neighborhood) neighborhood = String(p.district || p.locality || '').trim();
    if (!state && p.state) state = normalizarUF(String(p.state));
  }

  if (!city && !neighborhood) return null;
  if (neighborhood && city && normalizarTextoComparacao(neighborhood) === normalizarTextoComparacao(city)) {
    neighborhood = '';
  }
  return { city, neighborhood, state, lat, lon, origem: 'gps' };
}

export async function obterLocalizacaoPorIP(): Promise<EnderecoLocal | null> {
  const d = await fetchJsonComTimeout('https://api.bigdatacloud.net/data/reverse-geocode-client?localityLanguage=pt', 5500);
  if (!d) return null;
  const city = String(d?.city || d?.locality || '').trim();
  const state = normalizarUF(d?.principalSubdivisionCode || d?.principalSubdivision || '');
  const neighborhood = extrairBairroBigDataCloud(d, city, state);
  if (!city && !neighborhood) return null;
  return {
    city,
    neighborhood,
    state,
    lat: typeof d?.latitude === 'number' ? d.latitude : undefined,
    lon: typeof d?.longitude === 'number' ? d.longitude : undefined,
    origem: 'ip',
  };
}

export async function detectarLocalizacaoAtual(): Promise<EnderecoLocal | null> {
  if (typeof navigator !== 'undefined' && navigator.geolocation) {
    const pos = await new Promise<GeolocationPosition | null>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (p) => resolve(p),
        () => resolve(null),
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
      );
    });
    if (pos) {
      const porGps = await obterLocalizacaoPorCoordenadas(pos.coords.latitude, pos.coords.longitude);
      if (porGps) return porGps;
    }
  }
  return await obterLocalizacaoPorIP();
}

export function formatarCidadeBairro(u: any): string {
  if (!u) return '';
  const bairro = String(u.neighborhood || '').trim();
  const cidade = String(u.city || '').trim();
  const uf = String(u.state || '').trim().toUpperCase();
  const cidadeUf = cidade ? (uf ? `${cidade} - ${uf}` : cidade) : '';
  if (bairro && cidadeUf) return `${bairro}, ${cidadeUf}`;
  if (cidadeUf) return cidadeUf;
  return bairro;
}