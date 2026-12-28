// Relogio ancorado no servidor.
//
// O clamp de timestamp futuro usava Date.now() do aparelho: se o relogio
// do navegador/celular esta adiantado (ex.: +30min), min(createdAt, agora)
// nao limita nada contra a hora real e a lista exibe hora futura (15:48 as
// 15:18 reais). A ancora e o header Date da propria origem (Vercel), medido
// com compensacao de ida/volta; sem sincronizar ainda, cai no relogio local.

let offsetMs = 0;
let ultimaSync = 0;
let syncEmCurso: Promise<number> | null = null;

export const agoraRealMs = (): number => Date.now() + offsetMs;

export const offsetRelogioMs = (): number => offsetMs;

// Somente para teste: fixa o offset como se a sincronizacao tivesse ocorrido.
export const __definirOffsetRelogioParaTeste = (ms: number): void => {
  offsetMs = Number.isFinite(ms) ? ms : 0;
  ultimaSync = Date.now();
};

export async function sincronizarRelogioServidor(
  fetchFn: typeof fetch = fetch,
  forcar = false,
): Promise<number> {
  const agoraLocal = Date.now();
  if (!forcar && ultimaSync > 0 && agoraLocal - ultimaSync < 60000) return offsetMs;
  if (syncEmCurso) return syncEmCurso;
  syncEmCurso = (async () => {
    try {
      const t0 = Date.now();
      const resp = await fetchFn('/', { method: 'HEAD', cache: 'no-store' });
      const t1 = Date.now();
      const dateHeader = resp.headers.get('date');
      const servidor = dateHeader ? Date.parse(dateHeader) : NaN;
      if (Number.isFinite(servidor)) {
        const estimado = servidor - (t0 + t1) / 2;
        // Offset absurdo (>24h) e header quebrado, nao relogio: ignora.
        if (Math.abs(estimado) <= 24 * 3600 * 1000) offsetMs = estimado;
      }
      ultimaSync = Date.now();
    } catch {
      // Sem rede/header: mantem offset anterior (ou 0) e tenta de novo depois.
      ultimaSync = Date.now();
    } finally {
      syncEmCurso = null;
    }
    return offsetMs;
  })();
  return syncEmCurso;
}

// Clamp universal de exibicao/ordenacao: nunca alem da hora real do servidor.
export const clampFuturoMs = (ms: number, agora: number = agoraRealMs()): number =>
  Number.isFinite(ms) && ms > 0 ? Math.min(ms, agora) : agora;

export const horaExibicaoMs = (ms: number, agora: number = agoraRealMs()): string =>
  new Date(clampFuturoMs(ms, agora)).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Sao_Paulo',
  });
