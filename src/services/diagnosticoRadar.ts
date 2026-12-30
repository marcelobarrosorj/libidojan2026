export const DIAGNOSTICO_RADAR_KEY = 'libido_radar_diag_v1';
export const DIAGNOSTICO_RADAR_MAX_EVENTOS = 50;
export const ALERTA_REJEICOES_JANELA_MS = 10 * 60 * 1000;
export const ALERTA_REJEICOES_MINIMO = 3;

export interface EventoDiagnosticoRadar {
  at: number;
  tipo: string;
  fonte?: string;
  precisaoFaixa?: string;
  idadeFaixa?: string;
  violacoes?: string[];
}

function faixaPrecisao(precisao: unknown): string | undefined {
  const p = Number(precisao);
  if (!Number.isFinite(p) || p <= 0) return undefined;
  if (p <= 50) return '<=50m';
  if (p <= 500) return '51-500m';
  if (p <= 2000) return '501-2000m';
  return '>2000m';
}

function faixaIdade(capturedAt: unknown, agora: number): string | undefined {
  const t = Number(capturedAt);
  if (!Number.isFinite(t) || t <= 0) return undefined;
  const idade = agora - t;
  if (idade < 0) return 'futura';
  if (idade <= 90 * 1000) return '<=90s';
  if (idade <= 3 * 60 * 1000) return '91s-3min';
  return '>3min';
}

/**
 * Diagnostico interno sem privacidade: nunca grava coordenada, cidade,
 * bairro, usuario ou endereco. So status/fonte/faixas e violacoes.
 */
export function registrarEventoDiagnosticoRadar(
  evento: Record<string, any>,
  agora = Date.now()
): EventoDiagnosticoRadar {
  const seguro: EventoDiagnosticoRadar = {
    at: agora,
    tipo: String(evento?.status || evento?.tipo || 'desconhecido').slice(0, 60),
    fonte: evento?.fonte ? String(evento.fonte).slice(0, 20) : undefined,
    precisaoFaixa: faixaPrecisao(evento?.precisaoM ?? evento?.precisao),
    idadeFaixa: faixaIdade(evento?.capturedAt, agora),
    violacoes: Array.isArray(evento?.violacoes)
      ? evento.violacoes.map((v: any) => String(v).slice(0, 60)).slice(0, 10)
      : undefined,
  };
  try {
    const anteriores = obterDiagnosticoRadar();
    const proximos = [...anteriores, seguro].slice(-DIAGNOSTICO_RADAR_MAX_EVENTOS);
    localStorage.setItem(DIAGNOSTICO_RADAR_KEY, JSON.stringify(proximos));
  } catch {}
  try {
    const w = window as any;
    w.__libidoRadarDiagnostico = () => resumoDiagnosticoRadar();
    const resumo = resumoDiagnosticoRadar(agora);
    if (resumo.alerta) {
      const ultimo = Number(w.__libidoRadarUltimoAlerta || 0);
      if (agora - ultimo >= ALERTA_REJEICOES_JANELA_MS) {
        w.__libidoRadarUltimoAlerta = agora;
        console.warn('[Libido Radar] alerta de localizacao', resumo);
        window.dispatchEvent(new CustomEvent('libido:radar-alerta', { detail: resumo }));
      }
    }
  } catch {}
  return seguro;
}

export function obterDiagnosticoRadar(): EventoDiagnosticoRadar[] {
  try {
    const bruto = localStorage.getItem(DIAGNOSTICO_RADAR_KEY);
    const lista = bruto ? JSON.parse(bruto) : [];
    return Array.isArray(lista) ? lista.slice(-DIAGNOSTICO_RADAR_MAX_EVENTOS) : [];
  } catch {
    return [];
  }
}

export function resumoDiagnosticoRadar(agora = Date.now()) {
  const eventos = obterDiagnosticoRadar();
  const recentes = eventos.filter((e) => agora - e.at <= ALERTA_REJEICOES_JANELA_MS);
  const rejeicoes = recentes.filter((e) =>
    ['precisao-insuficiente', 'leitura-antiga-descartada', 'permissao-negada', 'gps-timeout', 'gps-indisponivel', 'erro-gravacao'].includes(e.tipo)
  ).length;
  const violacoes = recentes.reduce((total, e) => total + (e.violacoes?.length || 0), 0);
  const ultimoSucesso = [...eventos].reverse().find((e) => e.tipo === 'atualizada');
  return {
    alerta: violacoes > 0 || rejeicoes >= ALERTA_REJEICOES_MINIMO,
    rejeicoes10min: rejeicoes,
    violacoes10min: violacoes,
    ultimoSucessoAt: ultimoSucesso?.at || null,
    eventos: eventos.slice(-10),
  };
}
