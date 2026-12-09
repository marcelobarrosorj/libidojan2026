export interface EnderecoLocal {
  city: string;
  neighborhood: string;
  state: string;
  lat?: number;
  lon?: number;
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

function normalizarUF(valor: string): string {
  const limpo = String(valor || '').trim();
  if (!limpo) return '';
  if (/^BR-[A-Z]{2}$/i.test(limpo)) return limpo.slice(3).toUpperCase();
  if (/^[A-Z]{2}$/i.test(limpo)) return limpo.toUpperCase();
  return UFS_BR[limpo.toLowerCase()] || limpo.slice(0, 2).toUpperCase();
}

export async function obterLocalizacaoPorCoordenadas(lat: number, lon: number): Promise<EnderecoLocal | null> {
  let city = '';
  let neighborhood = '';
  let state = '';

  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&zoom=18&addressdetails=1&accept-language=pt-BR`
    );
    if (res.ok) {
      const data = await res.json();
      const a = data?.address || {};
      city = String(a.city || a.town || a.municipality || a.village || a.county || '').trim();
      neighborhood = String(a.suburb || a.neighbourhood || a.quarter || a.city_district || a.residential || '').trim();
      state = normalizarUF(a['ISO3166-2-lvl4'] || a.state_code || a.state || '');
    }
  } catch {}

  if (!city || !neighborhood) {
    try {
      const res2 = await fetch(
        `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&localityLanguage=pt`
      );
      if (res2.ok) {
        const d2 = await res2.json();
        if (!city) city = String(d2?.city || d2?.locality || '').trim();
        if (!neighborhood) {
          const loc = String(d2?.locality || '').trim();
          if (loc && loc.toLowerCase() !== city.toLowerCase()) neighborhood = loc;
        }
        if (!state) state = normalizarUF(d2?.principalSubdivisionCode || d2?.principalSubdivision || '');
      }
    } catch {}
  }

  if (!city && !neighborhood) return null;
  if (neighborhood && city && neighborhood.toLowerCase() === city.toLowerCase()) neighborhood = '';
  return { city, neighborhood, state, lat, lon };
}

export async function obterLocalizacaoPorIP(): Promise<EnderecoLocal | null> {
  try {
    const res = await fetch('https://api.bigdatacloud.net/data/reverse-geocode-client?localityLanguage=pt');
    if (!res.ok) return null;
    const d = await res.json();
    const city = String(d?.city || d?.locality || '').trim();
    const loc = String(d?.locality || '').trim();
    const neighborhood = loc && loc.toLowerCase() !== city.toLowerCase() ? loc : '';
    const state = normalizarUF(d?.principalSubdivisionCode || d?.principalSubdivision || '');
    if (!city && !neighborhood) return null;
    return {
      city,
      neighborhood,
      state,
      lat: typeof d?.latitude === 'number' ? d.latitude : undefined,
      lon: typeof d?.longitude === 'number' ? d.longitude : undefined,
    };
  } catch {
    return null;
  }
}

export async function detectarLocalizacaoAtual(): Promise<EnderecoLocal | null> {
  if (typeof navigator !== 'undefined' && navigator.geolocation) {
    const pos = await new Promise<GeolocationPosition | null>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (p) => resolve(p),
        () => resolve(null),
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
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