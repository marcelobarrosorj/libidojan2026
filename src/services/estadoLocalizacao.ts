export const PRECISAO_MAXIMA_RADAR_M = 500;
export const IDADE_MAXIMA_CAPTURA_RADAR_MS = 90 * 1000;
export const VALIDADE_POSICAO_FRESCA_MS = 3 * 60 * 1000;

export type FonteLocalizacao = 'gps' | 'salvo' | 'ip';

export interface EstadoLocalizacao {
  lat: number | null;
  lon: number | null;
  /** Metros; null quando a fonte nao informa precisao (salvo/IP). */
  precisaoM: number | null;
  /** Epoch ms da captura; null quando desconhecido. */
  capturedAt: number | null;
  fonte: FonteLocalizacao;
  /** Salvo/IP nunca e apresentado como posicao atual confirmada. */
  provisorio: boolean;
  city?: string;
  neighborhood?: string;
  state?: string;
}

export type MotivoRejeicaoLeitura =
  | 'coordenada-invalida'
  | 'precisao-insuficiente'
  | 'leitura-antiga'
  | 'fora-de-ordem';

export interface LeituraGpsBruta {
  lat: number;
  lon: number;
  precisaoM: number;
  capturedAt: number;
}

export function coordenadaValida(lat: unknown, lon: unknown): boolean {
  const la = Number(lat);
  const lo = Number(lon);
  return (
    Number.isFinite(la) &&
    Number.isFinite(lo) &&
    la >= -90 &&
    la <= 90 &&
    lo >= -180 &&
    lo <= 180 &&
    !(la === 0 && lo === 0)
  );
}

export function precisaoRadarAceitavel(precisaoM: unknown): boolean {
  const p = Number(precisaoM);
  return Number.isFinite(p) && p > 0 && p <= PRECISAO_MAXIMA_RADAR_M;
}

export function capturaRadarRecente(capturedAt: unknown, agora = Date.now()): boolean {
  const t = Number(capturedAt);
  return (
    Number.isFinite(t) &&
    t > 0 &&
    agora - t <= IDADE_MAXIMA_CAPTURA_RADAR_MS &&
    t - agora <= 30 * 1000
  );
}

/**
 * Porta unica de entrada de leitura GPS no radar/gravacao.
 * Leitura grossa (>500m), antiga (>90s) ou fora de ordem e rejeitada:
 * ela nao atualiza ponto, cidade, distancia nem timestamp.
 */
export function validarLeituraGps(
  leitura: LeituraGpsBruta,
  ultimaCapturaAceitaMs = 0,
  agora = Date.now()
): { ok: true; estado: EstadoLocalizacao } | { ok: false; motivo: MotivoRejeicaoLeitura } {
  if (!coordenadaValida(leitura?.lat, leitura?.lon)) {
    return { ok: false, motivo: 'coordenada-invalida' };
  }
  if (!precisaoRadarAceitavel(leitura.precisaoM)) {
    return { ok: false, motivo: 'precisao-insuficiente' };
  }
  if (!capturaRadarRecente(leitura.capturedAt, agora)) {
    return { ok: false, motivo: 'leitura-antiga' };
  }
  if (ultimaCapturaAceitaMs > 0 && leitura.capturedAt <= ultimaCapturaAceitaMs) {
    return { ok: false, motivo: 'fora-de-ordem' };
  }
  return {
    ok: true,
    estado: {
      lat: Number(leitura.lat),
      lon: Number(leitura.lon),
      precisaoM: Number(leitura.precisaoM),
      capturedAt: Number(leitura.capturedAt),
      fonte: 'gps',
      provisorio: false,
    },
  };
}

function parseEpochMs(valor: unknown): number | null {
  if (typeof valor === 'number' && Number.isFinite(valor) && valor > 0) return valor;
  if (typeof valor === 'string' && valor.trim()) {
    const t = Date.parse(valor);
    return Number.isFinite(t) && t > 0 ? t : null;
  }
  return null;
}

/** Ponto gravado no perfil/banco: exibivel de imediato, sempre provisorio. */
export function estadoLocalizacaoSalvo(registro: any): EstadoLocalizacao | null {
  if (!registro || !coordenadaValida(registro.lat, registro.lon)) return null;
  return {
    lat: Number(registro.lat),
    lon: Number(registro.lon),
    precisaoM:
      registro.precisaoM != null && Number.isFinite(Number(registro.precisaoM))
        ? Number(registro.precisaoM)
        : registro.precisao != null && Number.isFinite(Number(registro.precisao))
          ? Number(registro.precisao)
          : null,
    capturedAt:
      parseEpochMs(registro.capturedAt) ??
      parseEpochMs(registro.location_captured_at) ??
      parseEpochMs(registro.last_location_at),
    fonte: 'salvo',
    provisorio: true,
    city: String(registro.city || ''),
    neighborhood: String(registro.neighborhood || ''),
    state: String(registro.state || ''),
  };
}

/** IP so sugere cidade provisoria; sem coordenada utilizavel no radar. */
export function estadoLocalizacaoIp(endereco: any): EstadoLocalizacao | null {
  const city = String(endereco?.city || '').trim();
  if (!city) return null;
  return {
    lat: null,
    lon: null,
    precisaoM: null,
    capturedAt: null,
    fonte: 'ip',
    provisorio: true,
    city,
    neighborhood: '',
    state: String(endereco?.state || ''),
  };
}

/**
 * Fresco = GPS confirmado, preciso e dentro da validade.
 * Salvo e IP jamais habilitam distancia, mesmo com timestamp recente:
 * nao ha prova de que o aparelho continua naquele ponto.
 */
export function posicaoFresca(
  estado: EstadoLocalizacao | null | undefined,
  agora = Date.now()
): boolean {
  if (!estado || estado.fonte !== 'gps' || estado.provisorio) return false;
  if (!coordenadaValida(estado.lat, estado.lon)) return false;
  if (!precisaoRadarAceitavel(estado.precisaoM)) return false;
  if (!estado.capturedAt) return false;
  const idade = agora - estado.capturedAt;
  return idade >= -30 * 1000 && idade <= VALIDADE_POSICAO_FRESCA_MS;
}

export type ViolacaoInvarianteLocalizacao =
  | 'fonte-invalida'
  | 'nao-gps-marcado-atual'
  | 'gps-incompleto-marcado-atual'
  | 'ip-com-coordenada'
  | 'coordenada-invalida';

/**
 * Invariante permanente do radar (carro-chefe):
 * somente GPS fresco, preciso e com timestamp pode ser "atual" ou gerar
 * distancia. Qualquer estado inconsistente e rebaixado para provisorio;
 * nunca e promovido silenciosamente.
 */
export function verificarInvariantesLocalizacao(
  estado: EstadoLocalizacao | null | undefined,
  agora = Date.now()
): ViolacaoInvarianteLocalizacao[] {
  if (!estado) return [];
  const violacoes: ViolacaoInvarianteLocalizacao[] = [];
  if (!['gps', 'salvo', 'ip'].includes(estado.fonte)) violacoes.push('fonte-invalida');
  if (estado.fonte !== 'gps' && estado.provisorio === false) {
    violacoes.push('nao-gps-marcado-atual');
  }
  if (estado.fonte === 'ip' && (estado.lat !== null || estado.lon !== null)) {
    violacoes.push('ip-com-coordenada');
  }
  if ((estado.lat !== null || estado.lon !== null) && !coordenadaValida(estado.lat, estado.lon)) {
    violacoes.push('coordenada-invalida');
  }
  if (
    estado.fonte === 'gps' &&
    estado.provisorio === false &&
    (!coordenadaValida(estado.lat, estado.lon) ||
      !precisaoRadarAceitavel(estado.precisaoM) ||
      !estado.capturedAt ||
      estado.capturedAt - agora > 30 * 1000)
  ) {
    // Expirar apos 3min e normal: sanitizador rebaixa sem alerta.
    violacoes.push('gps-incompleto-marcado-atual');
  }
  return violacoes;
}

/** Sanitiza qualquer estado antes de exibicao/calculo. */
export function estadoSeguroRadar(
  estado: EstadoLocalizacao | null | undefined,
  agora = Date.now()
): EstadoLocalizacao | null {
  if (!estado) return null;
  if (!['gps', 'salvo', 'ip'].includes(estado.fonte)) return null;
  if (estado.fonte === 'ip') {
    return { ...estado, lat: null, lon: null, precisaoM: null, capturedAt: null, provisorio: true };
  }
  if (!coordenadaValida(estado.lat, estado.lon)) return null;
  if (estado.fonte === 'salvo') return { ...estado, provisorio: true };
  return { ...estado, provisorio: !posicaoFresca(estado, agora) };
}

export function podeCalcularDistancia(
  estado: EstadoLocalizacao | null | undefined,
  agora = Date.now()
): estado is EstadoLocalizacao & { lat: number; lon: number } {
  return posicaoFresca(estado, agora);
}

export function rotuloEstadoLocalizacao(
  estado: EstadoLocalizacao | null | undefined,
  agora = Date.now()
): string {
  if (!estado) return 'Buscando sua posição…';
  if (posicaoFresca(estado, agora)) {
    const precisao = estado.precisaoM ? ` · precisão ~${Math.round(estado.precisaoM)} m` : '';
    return `Posição atual confirmada${precisao}`;
  }
  if (estado.fonte === 'ip') {
    return estado.city
      ? `Cidade aproximada por IP: ${estado.city} (provisória, sem GPS)`
      : 'Posição provisória por IP, sem GPS';
  }
  if (estado.fonte === 'gps') {
    return 'Última posição GPS vencida (provisória) — buscando automaticamente';
  }
  const local = [estado.neighborhood, estado.city].filter(Boolean).join(', ');
  return local
    ? `Posição salva: ${local} (provisória, aguardando GPS)`
    : 'Posição salva (provisória, aguardando GPS)';
}
