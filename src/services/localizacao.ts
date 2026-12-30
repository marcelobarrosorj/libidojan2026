export interface EnderecoLocal {
  city: string;
  neighborhood: string;
  state: string;
  lat?: number;
  lon?: number;
  origem?: 'gps' | 'ip';
  precisaoM?: number;
  capturedAt?: number;
  /** IP e sempre provisorio e nao deve ser gravado como posicao confirmada. */
  provisorio?: boolean;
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

function ehNomeRegiaoGenerica(v: string): boolean {
  const n = normalizarTextoComparacao(v);
  if (!n) return true;
  return /^(regiao|mesorregiao|microrregiao|area metropolitana)\b/.test(n);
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

function extrairCidadeBigDataCloud(d: any): string {
  const direta = String(d?.city || '').trim();
  if (direta && !ehNomeRegiaoGenerica(direta)) return direta;

  const admins = Array.isArray(d?.localityInfo?.administrative) ? d.localityInfo.administrative : [];
  const municipio = admins.find(
    (item: any) => item?.adminLevel === 8 && item?.name && !ehNomeRegiaoGenerica(String(item.name))
  );
  if (municipio) return String(municipio.name).trim();

  const loc = String(d?.locality || '').trim();
  if (loc && !ehNomeRegiaoGenerica(loc)) return loc;
  return '';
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
    if (!norm || ehNomeRegiaoGenerica(nome)) continue;
    if (norm === cityNorm || norm === stateNorm || norm === 'brasil' || norm === 'brazil') continue;
    return nome;
  }

  const loc = String(d?.locality || '').trim();
  if (loc && !ehNomeRegiaoGenerica(loc) && normalizarTextoComparacao(loc) !== cityNorm) {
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
  // Provedores em paralelo: a sequencia antiga somava ate ~22s de timeouts
  // antes da RPC, atrasando a gravacao e o retorno na tela.
  const [nom, d2, d3] = await Promise.all([
    fetchJsonComTimeout(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&zoom=18&addressdetails=1&accept-language=pt-BR`,
      6500
    ),
    fetchJsonComTimeout(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&localityLanguage=pt`,
      6000
    ),
    fetchJsonComTimeout(
      `https://photon.komoot.io/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&lang=pt`,
      5500
    ),
  ]);

  let city = '';
  let neighborhood = '';
  let state = '';
  let postcode = '';

  if (nom && nom.address) {
    const a = nom.address;
    const cNom = String(a.city || a.town || a.municipality || a.village || a.county || '').trim();
    if (!ehNomeRegiaoGenerica(cNom)) city = cNom;
    const bNom = String(
      a.suburb || a.quarter || a.neighbourhood || a.city_district || a.borough || a.residential || a.hamlet || ''
    ).trim();
    if (!ehNomeRegiaoGenerica(bNom)) neighborhood = bNom;
    state = normalizarUF(a['ISO3166-2-lvl4'] || a.state_code || a.state || '');
    postcode = String(a.postcode || '').trim();
  }

  if (postcode) {
    const cepInfo = await consultarViaCep(postcode);
    if (cepInfo) {
      if (cepInfo.neighborhood) neighborhood = cepInfo.neighborhood;
      if (cepInfo.city) city = cepInfo.city;
      if (cepInfo.state) state = cepInfo.state;
    }
  }

  if (d2) {
    if (!city) city = extrairCidadeBigDataCloud(d2);
    if (!state) state = normalizarUF(d2?.principalSubdivisionCode || d2?.principalSubdivision || '');
    if (!neighborhood) neighborhood = extrairBairroBigDataCloud(d2, city, state);
  }

  const p = d3?.features?.[0]?.properties || {};
  const cPh = String(p.city || p.county || '').trim();
  const bPh = String(p.district || p.locality || '').trim();
  if (!city && !ehNomeRegiaoGenerica(cPh)) city = cPh;
  if (!neighborhood && !ehNomeRegiaoGenerica(bPh)) neighborhood = bPh;
  if (!state && p.state) state = normalizarUF(String(p.state));

  if (!city && !neighborhood) return null;
  if (neighborhood && city && normalizarTextoComparacao(neighborhood) === normalizarTextoComparacao(city)) {
    neighborhood = '';
  }
  return { city, neighborhood, state, lat, lon, origem: 'gps' };
}

export async function obterLocalizacaoPorIP(): Promise<EnderecoLocal | null> {
  const d = await fetchJsonComTimeout('https://api.bigdatacloud.net/data/reverse-geocode-client?localityLanguage=pt', 5500);
  if (!d) return null;
  const city = extrairCidadeBigDataCloud(d);
  const state = normalizarUF(d?.principalSubdivisionCode || d?.principalSubdivision || '');
  if (!city) return null;
  // IP de operadora nao identifica bairro nem ponto: retorna apenas
  // cidade/UF provisorios, sem coordenada utilizavel no radar.
  return {
    city,
    neighborhood: '',
    state,
    origem: 'ip',
    provisorio: true,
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
      const precisaoM = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : 99999;
      const capturedAt = Number(pos.timestamp) || 0;
      const idadeMs = Date.now() - capturedAt;
      // Mesmo criterio do radar: >500m ou leitura antiga nao confirma cidade.
      if (precisaoM > 0 && precisaoM <= 500 && capturedAt > 0 && idadeMs <= 90 * 1000 && idadeMs >= -30 * 1000) {
        const porGps = await obterLocalizacaoPorCoordenadas(pos.coords.latitude, pos.coords.longitude);
        if (porGps) return { ...porGps, precisaoM, capturedAt, provisorio: false };
      }
    }
  }
  return await obterLocalizacaoPorIP();
}

// Geocode/IP sem bairro nao pode apagar o bairro ja gravado quando a
// cidade e a mesma: a RPC sobrescreve neighborhood com o valor enviado
// (null inclusive), e era isso que fazia a tela mostrar so "Rio de
// Janeiro" depois de um fallback. Cidade diferente nao herda bairro.
export function completarBairroAnterior<T extends { city?: string; neighborhood?: string }>(
  endereco: T,
  cidadeAnterior: string | null | undefined,
  bairroAnterior: string | null | undefined
): T {
  const bairro = String(endereco?.neighborhood || '').trim();
  if (bairro && !ehNomeRegiaoGenerica(bairro)) return endereco;
  const anterior = String(bairroAnterior || '').trim();
  if (!anterior || ehNomeRegiaoGenerica(anterior)) return endereco;
  const cidadeNova = normalizarTextoComparacao(String(endereco?.city || ''));
  if (!cidadeNova || cidadeNova !== normalizarTextoComparacao(String(cidadeAnterior || ''))) {
    return endereco;
  }
  if (normalizarTextoComparacao(anterior) === cidadeNova) return endereco;
  return { ...endereco, neighborhood: anterior };
}

export function formatarCidadeBairro(u: any): string {
  if (!u) return '';
  const bairroRaw = String(u.neighborhood || '').trim();
  const cidadeRaw = String(u.city || '').trim();
  const bairro = ehNomeRegiaoGenerica(bairroRaw) ? '' : bairroRaw;
  const cidade = ehNomeRegiaoGenerica(cidadeRaw) ? '' : cidadeRaw;
  const uf = String(u.state || '').trim().toUpperCase();
  const cidadeUf = cidade ? (uf ? `${cidade} - ${uf}` : cidade) : '';
  if (bairro && cidadeUf && normalizarTextoComparacao(bairro) !== normalizarTextoComparacao(cidade)) {
    return `${bairro}, ${cidadeUf}`;
  }
  if (cidadeUf) return cidadeUf;
  return bairro;
}