import { supabase } from './supabase';
import { obterLocalizacaoPorCoordenadas, obterLocalizacaoPorIP, completarBairroAnterior } from './localizacao';

const GEO_CACHE_KEY = 'libido_geo_cache_v5';
const DISTANCIA_MUDANCA_M = 100;
const INTERVALO_RECHECK_MS = 3 * 60 * 1000;
// Pede leitura nova antes do limite de 3 min: watchPosition sozinho pode
// ficar silencioso com o aparelho parado e a cidade de ontem persistia.
export const INTERVALO_PEDIDO_MS = 2 * 60 * 1000;
export const ESPERA_LEITURA_PRECISA_MS = 45 * 1000;
export const PRECISAO_FALLBACK_MAXIMA_M = 20000;
export const IDADE_MAXIMA_LEITURA_MS = 90 * 1000;
export const VALIDADE_LOCALIZACAO_MS = 3 * 60 * 1000;
export const MAX_LEITURAS_DESCARTADAS = 3;
export const LOCALIZACAO_DIAG_VERSAO = 'loc-2026-12-23b';

// Ultimo status fica guardado fora do evento: a Busca Avancada pode montar
// depois do evento disparar (dispatch antes do addEventListener) e ficava
// presa em "atualizando" sem saber o erro real.
let ultimoStatusLocalizacao: Record<string, any> | null = null;
export function obterUltimoStatusLocalizacao(): Record<string, any> | null {
  return ultimoStatusLocalizacao;
}
export function registrarStatusLocalizacao(detalhe: Record<string, any>): void {
  ultimoStatusLocalizacao = { ...detalhe, versao: LOCALIZACAO_DIAG_VERSAO };
}

// Relogio do aparelho adiantado/atrasado faz a RPC rejeitar p_captured_at
// (janela servidor: -10min/+1min) com data=false para sempre, mesmo com GPS
// perfeito. Retry com hora do servidor (omitir p_captured_at = default
// now()) so e seguro se nao houver captura mais nova gravada de outra sessao.
export function deveRetentarComHoraServidor(
  resultado: any,
  capturedAtGravadoMs: number | null,
  capturedAt: number
): boolean {
  if (resultado?.error || resultado?.data !== false) return false;
  if (capturedAtGravadoMs !== null && capturedAtGravadoMs > capturedAt) return false;
  return true;
}
// Leitura grossa nao grava de imediato; so entra como fallback apos espera
// por leitura precisa, para nao perpetuar cidade antiga.
// Mesmo limiar ja usado no RadarMap.
export const PRECISAO_MAXIMA_M = 500;
export function precisaoAceitavel(precisao: number): boolean {
  return Number.isFinite(precisao) && precisao > 0 && precisao <= PRECISAO_MAXIMA_M;
}

export function precisaoFallbackAceitavel(precisao: number): boolean {
  return Number.isFinite(precisao) && precisao > PRECISAO_MAXIMA_M && precisao <= PRECISAO_FALLBACK_MAXIMA_M;
}

export function leituraRecente(capturedAt: number, agora = Date.now()): boolean {
  return Number.isFinite(capturedAt) && capturedAt > 0 &&
    agora - capturedAt <= IDADE_MAXIMA_LEITURA_MS && capturedAt - agora <= 30000;
}

export function deveAceitarCaptura(capturedAt: number, ultimaCapturaAceita: number): boolean {
  return leituraRecente(capturedAt) && capturedAt > ultimaCapturaAceita;
}

export function localizacaoVencida(ultimaAtualizacaoMs: number, agora = Date.now()): boolean {
  return !ultimaAtualizacaoMs || agora - ultimaAtualizacaoMs > VALIDADE_LOCALIZACAO_MS;
}

// GPS confirmado uma vez nao bloqueia fallback para sempre: vencidos 3 min,
// permissao negada/timeout/indisponivel devem tentar IP para nao exibir a
// cidade antiga como atual.
export function deveUsarFallbackIp(ultimaAtualizacaoMs: number, agora = Date.now()): boolean {
  return localizacaoVencida(ultimaAtualizacaoMs, agora);
}

export function deveRecuperarLeituraDescartada(
  descartadasConsecutivas: number,
  ultimaAtualizacaoMs: number,
  agora = Date.now()
): boolean {
  return descartadasConsecutivas >= MAX_LEITURAS_DESCARTADAS || localizacaoVencida(ultimaAtualizacaoMs, agora);
}

export function candidatoGrossoDeveAceitar(
  candidatoEm: number,
  ultimaAtualizacaoMs: number
): boolean {
  // Sem sucesso anterior (0) aceita apos a espera; sucesso posterior ao
  // candidato o torna obsoleto e ele nao deve sobrescrever.
  return candidatoEm > 0 && ultimaAtualizacaoMs < candidatoEm;
}

export function statusErroGeolocalizacao(codigo: number): string {
  if (codigo === 1) return 'permissao-negada';
  if (codigo === 3) return 'gps-timeout';
  return 'gps-indisponivel';
}

// A RPC monotônica retorna false (sem error) quando rejeita uma captura.
// Isso é falha de gravação, nunca sucesso: tratar como sucesso foi o que
// manteve a cidade de ontem exibida como se tivesse atualizado.
export function resultadoRpcLocalizacaoAceito(resultado: any): boolean {
  return !resultado?.error && resultado?.data !== false;
}

export interface CapturaLocalizacao {
  lat: number;
  lon: number;
  precisao: number;
  capturedAt: number;
}

// Uma única escrita por captura, já com endereço geocodificado. A sequência
// antiga (coordenadas com capturedAt, depois endereço com o mesmo
// capturedAt) fazia o servidor rejeitar a segunda chamada por
// monotonicidade (p_captured_at <= location_captured_at) e a cidade nunca
// mudava. Se o geocode falhar, grava só coordenadas e o chamador agenda
// leitura fresca; nunca emite sucesso de endereço sem confirmação.
export async function persistirCapturaLocalizacao(
  captura: CapturaLocalizacao,
  deps: {
    geocodificar: (lat: number, lon: number) => Promise<any>;
    rpc: (payload: Record<string, any>, capturedAt: number) => Promise<any>;
  }
): Promise<{ aceita: boolean; endereco: any; resultado: any }> {
  let endereco: any = null;
  try {
    endereco = await deps.geocodificar(captura.lat, captura.lon);
  } catch {
    endereco = null;
  }
  const temEndereco = Boolean(endereco && (endereco.city || endereco.neighborhood));
  const resultado = await deps.rpc({
    p_lat: captura.lat,
    p_lon: captura.lon,
    p_city: temEndereco ? endereco.city || null : null,
    p_neighborhood: temEndereco ? endereco.neighborhood || null : null,
    p_state: temEndereco ? endereco.state || null : null,
    p_atualizar_endereco: temEndereco,
  }, captura.capturedAt);
  return { aceita: resultadoRpcLocalizacaoAceito(resultado), endereco: temEndereco ? endereco : null, resultado };
}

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
    localStorage.removeItem('libido_geo_cache_v3');
    localStorage.removeItem('libido_geo_cache_v4');
  } catch {}
}

// Singleton com contagem de referencias: remontagem/StrictMode nao cria
// dois watches concorrentes nem o cleanup de um mata o outro.
const gpsAtivoPorUsuario = new Map<string, { refs: number; parar: () => void }>();
export function iniciarGpsGlobal(userId: string): () => void {
  const existente = gpsAtivoPorUsuario.get(userId);
  if (existente) {
    existente.refs += 1;
    let liberado = false;
    return () => {
      if (liberado) return;
      liberado = true;
      existente.refs -= 1;
      if (existente.refs <= 0) { gpsAtivoPorUsuario.delete(userId); existente.parar(); }
    };
  }
  const parar = iniciarGpsGlobalInterno(userId);
  const registro = { refs: 1, parar };
  gpsAtivoPorUsuario.set(userId, registro);
  let liberado = false;
  return () => {
    if (liberado) return;
    liberado = true;
    registro.refs -= 1;
    if (registro.refs <= 0) { gpsAtivoPorUsuario.delete(userId); registro.parar(); }
  };
}

function iniciarGpsGlobalInterno(userId: string): () => void {
  limparCachesAntigos();

  let watchId: number | null = null;
  let encerrado = false;
  let ultimoFallbackIpMs = 0;
  let gpsConfirmado = false;
  let ultimaAtualizacaoMs = 0;
  let ultimaLat: number | null = null;
  let ultimaLon: number | null = null;
  let melhorPrecisao = Infinity;
  let seqGeo = 0;
  let candidatoGrosso: { lat: number; lon: number; precisao: number; em: number } | null = null;
  let timerCandidato: number | null = null;
  let timerRecheck: number | null = null;
  let gravando = false;
  let ultimaCapturaAceitaMs = 0;
  let pendente: { lat: number; lon: number; precisao: number; capturedAt: number } | null = null;
  let timerRetry: number | null = null;
  let descartadasConsecutivas = 0;
  let ultimaRecuperacaoMs = 0;
  const emitirStatus = (status: string, detalhe: Record<string, any> = {}) => {
    const completo = { status, at: Date.now(), ...detalhe };
    registrarStatusLocalizacao(completo);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('libido:localizacao-status', { detail: completo }));
    }
  };

  const agendarRecuperacao = (status: string) => {
    emitirStatus(status);
    const agora = Date.now();
    if (agora - ultimaRecuperacaoMs < 30000) return;
    ultimaRecuperacaoMs = agora;
    if (timerRetry !== null) window.clearTimeout(timerRetry);
    timerRetry = window.setTimeout(() => {
      timerRetry = null;
      if (!encerrado) pedirLeituraFresca(true, true);
    }, 30000);
  };

  const lerRegistroProprio = async () => {
    try {
      const { data } = await (supabase as any)
        .from('users')
        .select('city, neighborhood, state, last_location_at, location_captured_at')
        .eq('user_id', userId)
        .maybeSingle();
      return data || null;
    } catch { return null; }
  };

  const rpcLocalizacao = async (payload: Record<string, any>, capturedAt: number) => {
    // Sessao divergente gravaria no auth.uid() de outra conta e a tela
    // continuaria mostrando a cidade antiga deste perfil.
    try {
      const { data: sess } = await supabase.auth.getSession();
      const sessaoId = sess?.session?.user?.id || '';
      if (!sessaoId) return { data: false, error: { code: 'sem-sessao', message: 'Sessao nao encontrada para gravar localizacao' } };
      if (sessaoId !== userId) return { data: false, error: { code: 'sessao-divergente', message: 'Sessao ativa nao confere com o perfil aberto' } };
    } catch (e: any) {
      return { data: false, error: { code: 'sessao-erro', message: String(e?.message || e || 'erro de sessao') } };
    }
    // Sempre 7 argumentos: chamar com 6 era ambiguo quando existiam dois
    // overloads e clientes antigos ficavam sem gravar. A migracao remove o
    // overload antigo; nao reintroduzir fallback de 6 argumentos.
    const resultado = await (supabase as any).rpc('atualizar_localizacao_usuario', {
      ...payload,
      p_captured_at: new Date(capturedAt).toISOString(),
    });
    if (resultado?.error || resultado?.data !== false) return resultado;
    // data=false: ou captura mais nova de outra sessao (nao sobrescrever),
    // ou relogio do aparelho fora da janela do servidor. Confere o registro
    // e, sem captura mais nova, repete uma vez com a hora do servidor.
    const registro = await lerRegistroProprio();
    const gravadoMs = registro?.location_captured_at ? Date.parse(String(registro.location_captured_at)) : null;
    if (!deveRetentarComHoraServidor(resultado, Number.isFinite(gravadoMs as number) ? gravadoMs : null, capturedAt)) {
      return { ...resultado, error: { code: 'captura-mais-nova-no-servidor', message: 'Ja existe localizacao mais nova gravada' } };
    }
    const retry = await (supabase as any).rpc('atualizar_localizacao_usuario', { ...payload });
    if (!retry?.error && retry?.data !== false) return { ...retry, relogioAparelhoDivergente: true };
    return retry?.error ? retry : { ...retry, error: { code: 'rpc-rejeitou', message: 'Servidor rejeitou a gravacao da localizacao' } };
  };

  const gravarPosicao = async (lat: number, lon: number, precisao: number, capturedAt: number) => {
    if (encerrado) return;
    if (gravando) {
      // Nunca descarta a leitura mais nova porque uma antiga ainda esta
      // geocodificando: ela fica na fila e substitui qualquer pendente velha.
      if (!pendente || capturedAt > pendente.capturedAt) pendente = { lat, lon, precisao, capturedAt };
      return;
    }
    gravando = true;
    const meuSeq = ++seqGeo;
    try {
      emitirStatus('atualizando', { capturedAt });
      const geocodificarComBairro = async (la: number, lo: number) => {
        const end = await obterLocalizacaoPorCoordenadas(la, lo);
        if (!end) return end;
        // Leitura grossa (>500m) nao identifica bairro: descarta o bairro
        // geocodificado dela e so preserva o ja gravado se a cidade bater.
        const base = precisaoAceitavel(precisao) ? end : { ...end, neighborhood: '' };
        if (base.neighborhood) return base;
        const anterior = await lerRegistroProprio();
        return completarBairroAnterior(base, anterior?.city, anterior?.neighborhood);
      };
      const { aceita, endereco, resultado } = await persistirCapturaLocalizacao(
        { lat, lon, precisao, capturedAt },
        { geocodificar: geocodificarComBairro, rpc: rpcLocalizacao }
      );
      if (encerrado || meuSeq !== seqGeo) return;

      if (!aceita) {
        // Inclui data=false da RPC monotônica: status visível + retry com
        // leitura fresca, jamais "atualizada".
        console.error('GPS-GLOBAL RPC rejeitou captura:', resultado?.error || 'data=false');
        emitirStatus('erro-gravacao', {
          capturedAt, precisao: Math.round(precisao),
          erroCodigo: String(resultado?.error?.code || 'data-false'),
          erroMensagem: String(resultado?.error?.message || 'Servidor rejeitou a gravacao'),
        });
        if (!pendente) {
          if (timerRetry !== null) window.clearTimeout(timerRetry);
          timerRetry = window.setTimeout(() => {
            timerRetry = null;
            if (!encerrado) pedirLeituraFresca(true);
          }, 30000);
        }
        return;
      }

      ultimaAtualizacaoMs = Date.now();
      descartadasConsecutivas = 0;
      ultimaCapturaAceitaMs = Math.max(ultimaCapturaAceitaMs, capturedAt);
      ultimaLat = lat;
      ultimaLon = lon;
      if (Number.isFinite(precisao) && precisao > 0) {
        melhorPrecisao = Math.min(melhorPrecisao, precisao);
      }

      if (!endereco) {
        // Coordenadas gravadas, mas cidade/bairro não confirmados: não
        // declara sucesso completo e pede leitura fresca para geocodificar.
        emitirStatus('erro-gravacao', { capturedAt });
        if (!pendente) {
          if (timerRetry !== null) window.clearTimeout(timerRetry);
          timerRetry = window.setTimeout(() => {
            timerRetry = null;
            if (!encerrado) pedirLeituraFresca(true);
          }, 30000);
        }
        return;
      }

      try {
        localStorage.setItem(
          GEO_CACHE_KEY,
          JSON.stringify({
            userId,
            lat,
            lon,
            precisao,
            city: endereco.city || '',
            neighborhood: endereco.neighborhood || '',
            state: endereco.state || '',
            at: Date.now(),
          })
        );
      } catch {}
      // Prova de gravacao: reler o proprio registro. RPC aceita mas cidade
      // diferente no banco = trigger/outra sessao revertendo; nao declarar
      // sucesso sem conferir.
      const registro = await lerRegistroProprio();
      const cidadeGravada = String(registro?.city || '');
      if (endereco.city && cidadeGravada && norm(cidadeGravada) !== norm(endereco.city)) {
        emitirStatus('erro-gravacao', {
          capturedAt, precisao: Math.round(precisao),
          erroCodigo: 'cidade-nao-conferiu',
          erroMensagem: `Gravado no banco: ${cidadeGravada}; GPS indicou: ${endereco.city}`,
          cidadeGravada,
        });
        if (!pendente) agendarRecuperacao('erro-gravacao');
        return;
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('libido:gps', { detail: { lat, lon, capturedAt, ...endereco } }));
        emitirStatus('atualizada', {
          capturedAt, precisao: Math.round(precisao),
          cidadeGravada: cidadeGravada || endereco.city || '',
          bairroGravado: String(registro?.neighborhood || endereco.neighborhood || ''),
          gravadoEm: registro?.last_location_at || null,
        });
        window.dispatchEvent(new Event('profileUpdated'));
        window.dispatchEvent(new Event('feedUpdated'));
      }
    } catch (e) {
      console.error('GPS-GLOBAL falhou:', e);
      if (!encerrado) agendarRecuperacao('erro-gravacao');
    } finally {
      gravando = false;
      const proxima = pendente;
      pendente = null;
      if (proxima && !encerrado) void gravarPosicao(proxima.lat, proxima.lon, proxima.precisao, proxima.capturedAt);
    }
  };

  const aceitarPosicao = (lat: number, lon: number, precisao: number, capturedAt = Date.now()) => {
    gpsConfirmado = true;
    candidatoGrosso = null;
    if (timerCandidato !== null) {
      window.clearTimeout(timerCandidato);
      timerCandidato = null;
    }
    ultimaLat = lat;
    ultimaLon = lon;
    if (precisao > 0) melhorPrecisao = Math.min(melhorPrecisao, precisao);
    void gravarPosicao(lat, lon, precisao, capturedAt);
  };

  const processarPosicao = (pos: GeolocationPosition, forcar = false) => {
    if (encerrado) return;
    const lat = pos.coords.latitude;
    const lon = pos.coords.longitude;
    const precisao = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : 99999;
    const capturedAt = Number(pos.timestamp) || Date.now();
    if (!deveAceitarCaptura(capturedAt, ultimaCapturaAceitaMs)) {
      descartadasConsecutivas += 1;
      emitirStatus('leitura-antiga-descartada', { capturedAt, descartadasConsecutivas, precisao: Math.round(precisao), idadeCapturaMs: Date.now() - capturedAt, erroCodigo: 'leitura-antiga', erroMensagem: 'Aparelho entregou posicao antiga' });
      if (deveRecuperarLeituraDescartada(descartadasConsecutivas, ultimaAtualizacaoMs)) {
        void tentarIp('leitura-antiga-descartada');
        agendarRecuperacao('leitura-antiga-descartada');
      }
      return;
    }

    if (!Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0)) {
      void tentarIp('gps-indisponivel');
      agendarRecuperacao('gps-indisponivel');
      return;
    }
    descartadasConsecutivas = 0;

    if (!precisaoAceitavel(precisao)) {
      // Leitura grossa nao sobrescreve de imediato, mas tambem nao pode
      // deixar a localizacao de ontem para sempre. Guarda a melhor leitura
      // e, se nenhuma precisa chegar em 45s, usa essa melhor disponivel
      // (ate 5 km) para atualizar cidade/bairro dentro do limite pedido.
      if (!precisaoFallbackAceitavel(precisao)) {
        // Precisao pior que 20km nao identifica cidade com seguranca, mas
        // tambem nao pode ser retorno mudo perpetuando a cidade antiga.
        void tentarIp('precisao-insuficiente');
        agendarRecuperacao('precisao-insuficiente');
        return;
      }
      emitirStatus('atualizando', { capturedAt, precisao });
      if (!candidatoGrosso || precisao < candidatoGrosso.precisao) {
        candidatoGrosso = { lat, lon, precisao, em: capturedAt };
      }
      const idadeSucesso = ultimaAtualizacaoMs ? Date.now() - ultimaAtualizacaoMs : Infinity;
      if (idadeSucesso >= INTERVALO_PEDIDO_MS && candidatoGrosso && candidatoGrossoDeveAceitar(candidatoGrosso.em, ultimaAtualizacaoMs)) {
        aceitarPosicao(candidatoGrosso.lat, candidatoGrosso.lon, candidatoGrosso.precisao, candidatoGrosso.em);
        return;
      }
      if (timerCandidato === null) {
        timerCandidato = window.setTimeout(() => {
          timerCandidato = null;
          if (!encerrado && candidatoGrosso && candidatoGrossoDeveAceitar(candidatoGrosso.em, ultimaAtualizacaoMs)) {
            aceitarPosicao(candidatoGrosso.lat, candidatoGrosso.lon, candidatoGrosso.precisao, candidatoGrosso.em);
          } else if (!encerrado) {
            candidatoGrosso = null;
            // Candidato obsoleto descartado nao pode virar silencio:
            // pede leitura fresca para fechar o ciclo dentro do limite.
            if (localizacaoVencida(ultimaAtualizacaoMs)) agendarRecuperacao('atualizando');
          }
        }, ESPERA_LEITURA_PRECISA_MS);
      }
      return;
    }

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

    aceitarPosicao(lat, lon, precisao, capturedAt);
  };

  const tentarIp = async (motivo = 'sem-gps') => {
    if (encerrado) return;
    emitirStatus(motivo);
    // Sucesso recente nao precisa IP; sucesso vencido (>3min) nao bloqueia.
    if (!deveUsarFallbackIp(ultimaAtualizacaoMs)) return;
    if (Date.now() - ultimoFallbackIpMs < 60000) return;
    ultimoFallbackIpMs = Date.now();
    const inicio = Date.now();
    try {
      const end = await obterLocalizacaoPorIP();
      if (encerrado || ultimaAtualizacaoMs > inicio) return;
      if (!end || !end.city) {
        agendarRecuperacao(motivo === 'permissao-negada' ? motivo : 'gps-indisponivel');
        return;
      }
      // Nao consultar user_profiles.last_location_at: a view nao expoe essa
      // coluna. A validade local e a fonte para decidir o fallback.
      // IP nao sabe bairro, mas tambem nao pode apagar o bairro gravado
      // pelo GPS quando a cidade e a mesma (a RPC sobrescreve com null).
      const anteriorIp = await lerRegistroProprio();
      const endIp = completarBairroAnterior(
        { city: end.city, neighborhood: '' },
        anteriorIp?.city,
        anteriorIp?.neighborhood
      );
      const resultadoIp = await rpcLocalizacao({
        p_lat: null,
        p_lon: null,
        p_city: end.city,
        p_neighborhood: endIp.neighborhood || null,
        p_state: end.state || null,
        p_atualizar_endereco: true,
      }, Date.now());
      if (resultadoRpcLocalizacaoAceito(resultadoIp) && typeof window !== 'undefined') {
        ultimaAtualizacaoMs = Date.now();
        ultimaCapturaAceitaMs = Math.max(ultimaCapturaAceitaMs, Date.now());
        descartadasConsecutivas = 0;
        emitirStatus('atualizada-ip', { cidadeGravada: end.city, erroCodigo: '', erroMensagem: '' });
        window.dispatchEvent(new Event('profileUpdated'));
        window.dispatchEvent(new Event('feedUpdated'));
      } else {
        emitirStatus('erro-gravacao', {
          erroCodigo: String((resultadoIp as any)?.error?.code || 'data-false'),
          erroMensagem: String((resultadoIp as any)?.error?.message || 'Servidor rejeitou a gravacao por IP'),
        });
        agendarRecuperacao('erro-gravacao');
      }
    } catch {
      if (!encerrado) agendarRecuperacao(motivo === 'permissao-negada' ? motivo : 'gps-indisponivel');
    }
  };

  const pedirLeituraFresca = (forcar = false, preservarStatus = false) => {
    if (!preservarStatus) emitirStatus('atualizando');
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      void tentarIp('sem-suporte');
      agendarRecuperacao('sem-suporte');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos: GeolocationPosition) => processarPosicao(pos, forcar),
      (erro: GeolocationPositionError) => {
        const status = statusErroGeolocalizacao(erro.code);
        emitirStatus(status, { erroCodigo: `geo-${erro.code}`, erroMensagem: String(erro.message || status) });
        if (status === 'permissao-negada') {
          void tentarIp(status);
          agendarRecuperacao(status);
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (pos: GeolocationPosition) => processarPosicao(pos, forcar),
          (erro2: GeolocationPositionError) => {
            const status2 = statusErroGeolocalizacao(erro2.code);
            emitirStatus(status2, { erroCodigo: `geo-${erro2.code}`, erroMensagem: String(erro2.message || status2) });
            void tentarIp(status2);
            agendarRecuperacao(status2);
          },
          { enableHighAccuracy: false, maximumAge: 0, timeout: 15000 }
        );
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );
  };

  pedirLeituraFresca(true);

  if (typeof navigator !== 'undefined' && navigator.geolocation) {
    watchId = navigator.geolocation.watchPosition(
      (pos: GeolocationPosition) => processarPosicao(pos, false),
      (erro: GeolocationPositionError) => { const status = statusErroGeolocalizacao(erro.code); void tentarIp(status); agendarRecuperacao(status); },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }
    );
  }

  // Garantia de cadencia: mesmo sem watchPosition disparar, pede GPS novo
  // a cada 2 min com o app aberto. Assim a atualizacao fica <= 3 min.
  timerRecheck = window.setInterval(() => {
    if (!encerrado && document.visibilityState === 'visible') pedirLeituraFresca(true);
  }, INTERVALO_PEDIDO_MS);

  const aoVoltarVisivel = () => {
    if (document.visibilityState === 'visible' && Date.now() - ultimaAtualizacaoMs > 60000) {
      pedirLeituraFresca(true);
    }
  };
  const aoPedirAtualizacao = () => pedirLeituraFresca(true);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', aoVoltarVisivel);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('focus', aoVoltarVisivel);
    window.addEventListener('pageshow', aoVoltarVisivel);
    window.addEventListener('libido:atualizar-localizacao', aoPedirAtualizacao);
  }

  return () => {
    encerrado = true;
    if (watchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchId);
    }
    if (timerRecheck !== null) window.clearInterval(timerRecheck);
    if (timerCandidato !== null) window.clearTimeout(timerCandidato);
    if (timerRetry !== null) window.clearTimeout(timerRetry);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', aoVoltarVisivel);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', aoVoltarVisivel);
      window.removeEventListener('pageshow', aoVoltarVisivel);
      window.removeEventListener('libido:atualizar-localizacao', aoPedirAtualizacao);
    }
  };
}