import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  ESPERA_LEITURA_PRECISA_MS,
  INTERVALO_PEDIDO_MS,
  precisaoAceitavel,
  precisaoFallbackAceitavel,
  leituraRecente,
  deveAceitarCaptura,
  resultadoRpcLocalizacaoAceito,
  persistirCapturaLocalizacao,
  deveUsarFallbackIp,
  deveRecuperarLeituraDescartada,
  candidatoGrossoDeveAceitar,
  statusErroGeolocalizacao,
} from '../services/gpsGlobal';
import { completarBairroAnterior, formatarCidadeBairro } from '../services/localizacao';

describe('cadencia de localizacao', () => {
  it('pede GPS novo antes de 3 minutos', () => {
    expect(INTERVALO_PEDIDO_MS).toBeLessThan(3 * 60 * 1000);
    expect(INTERVALO_PEDIDO_MS + ESPERA_LEITURA_PRECISA_MS).toBeLessThanOrEqual(3 * 60 * 1000);
  });

  it('precisa ate 500m e fallback de cidade limitado a 20km', () => {
    expect(precisaoAceitavel(500)).toBe(true);
    expect(precisaoAceitavel(501)).toBe(false);
    expect(precisaoFallbackAceitavel(501)).toBe(true);
    expect(precisaoFallbackAceitavel(20000)).toBe(true);
    expect(precisaoFallbackAceitavel(20001)).toBe(false);
  });
});


describe('timestamp de captura', () => {
  it('descarta leitura de ontem e aceita leitura fresca', () => {
    const agora = Date.UTC(2026, 11, 23, 18, 33);
    expect(leituraRecente(agora - 24 * 60 * 60 * 1000, agora)).toBe(false);
    expect(leituraRecente(agora - 1000, agora)).toBe(true);
  });

  it('rejeita captura fora de ordem que sobrescreveria a nova', () => {
    const agora = Date.now();
    expect(deveAceitarCaptura(agora - 10000, agora - 5000)).toBe(false);
    expect(deveAceitarCaptura(agora - 1000, agora - 5000)).toBe(true);
  });
});


describe('escrita unica coords+endereco (bug cidade de ontem)', () => {
  const captura = { lat: -22.5, lon: -43.1, precisao: 30, capturedAt: Date.now() };

  it('geocodifica antes e faz UMA rpc com coordenadas e endereco da mesma captura', async () => {
    const rpc = vi.fn(async () => ({ data: true, error: null }));
    const geocodificar = vi.fn(async () => ({ city: 'Cidade Atual', neighborhood: 'Centro', state: 'RJ' }));
    const r = await persistirCapturaLocalizacao(captura, { geocodificar, rpc });
    expect(geocodificar).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect((rpc.mock.calls[0] as any)[0]).toMatchObject({
      p_lat: captura.lat, p_lon: captura.lon,
      p_city: 'Cidade Atual', p_neighborhood: 'Centro', p_state: 'RJ',
      p_atualizar_endereco: true,
    });
    expect((rpc.mock.calls[0] as any)[1]).toBe(captura.capturedAt);
    expect(r.aceita).toBe(true);
    expect(r.endereco.city).toBe('Cidade Atual');
  });

  it('data=false da RPC monotona e falha, nunca sucesso', async () => {
    expect(resultadoRpcLocalizacaoAceito({ data: false, error: null })).toBe(false);
    expect(resultadoRpcLocalizacaoAceito({ data: true, error: null })).toBe(true);
    expect(resultadoRpcLocalizacaoAceito({ data: null, error: { message: 'x' } })).toBe(false);
    const rpc = vi.fn(async () => ({ data: false, error: null }));
    const r = await persistirCapturaLocalizacao(captura, {
      geocodificar: async () => ({ city: 'Cidade Atual', neighborhood: '', state: 'RJ' }),
      rpc,
    });
    expect(r.aceita).toBe(false);
  });

  it('sem geocode grava so coordenadas e nao inventa endereco', async () => {
    const rpc = vi.fn(async () => ({ data: true, error: null }));
    const r = await persistirCapturaLocalizacao(captura, { geocodificar: async () => null, rpc });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect((rpc.mock.calls[0] as any)[0]).toMatchObject({ p_atualizar_endereco: false, p_city: null });
    expect(r.endereco).toBeNull();
  });

  it('migracao permite completar endereco da mesma captura sem aceitar stale', () => {
    const sql = readFileSync('supabase/migrations/20261223164600_localizacao_mesma_captura_endereco.sql', 'utf8');
    expect(sql).toContain('p_captured_at < v_atual');
    expect(sql).toContain('p_captured_at = v_atual');
    expect(sql).toContain('abs(p_lat - v_lat)');
    expect(sql).not.toContain('p_captured_at <= v_atual');
    expect(sql).toContain('to authenticated');
  });
});


describe('nenhum caminho silencioso perpetua cidade antiga', () => {
  const agora = Date.UTC(2026, 11, 23, 20, 35);

  it('precisao pior que 20km nao e aceita nem fallback de cidade', () => {
    expect(precisaoAceitavel(20001)).toBe(false);
    expect(precisaoFallbackAceitavel(20001)).toBe(false);
    const gps = readFileSync('src/services/gpsGlobal.ts', 'utf8');
    expect(gps).toContain("tentarIp('precisao-insuficiente')");
    expect(gps).toContain("agendarRecuperacao('precisao-insuficiente')");
  });

  it('stale repetida ou sucesso vencido dispara recuperacao/IP', () => {
    expect(deveRecuperarLeituraDescartada(3, agora - 1000, agora)).toBe(true);
    expect(deveRecuperarLeituraDescartada(1, agora - 4 * 60 * 1000, agora)).toBe(true);
    expect(deveRecuperarLeituraDescartada(1, agora - 1000, agora)).toBe(false);
  });

  it('permissao/timeout/indisponivel tem status especifico e IP apos 3min', () => {
    expect(statusErroGeolocalizacao(1)).toBe('permissao-negada');
    expect(statusErroGeolocalizacao(3)).toBe('gps-timeout');
    expect(statusErroGeolocalizacao(2)).toBe('gps-indisponivel');
    expect(deveUsarFallbackIp(0, agora)).toBe(true);
    expect(deveUsarFallbackIp(agora - 4 * 60 * 1000, agora)).toBe(true);
    expect(deveUsarFallbackIp(agora - 1000, agora)).toBe(false);
  });

  it('candidato grosso sem sucesso anterior aceita; sucesso posterior o invalida', () => {
    expect(candidatoGrossoDeveAceitar(agora, 0)).toBe(true);
    expect(candidatoGrossoDeveAceitar(agora, agora - 1000)).toBe(true);
    expect(candidatoGrossoDeveAceitar(agora, agora + 1000)).toBe(false);
  });

  it('RPC sempre 7 argumentos e migracao remove overload antigo', () => {
    const gps = readFileSync('src/services/gpsGlobal.ts', 'utf8');
    expect(gps).toContain('p_captured_at: new Date(capturedAt).toISOString()');
    expect(gps).not.toContain("rpc('atualizar_localizacao_usuario', payload)");
    const sql = readFileSync('supabase/migrations/20261223173500_localizacao_remover_overload_antigo.sql', 'utf8');
    expect(sql).toContain('drop function if exists public.atualizar_localizacao_usuario');
    expect(sql).toContain('double precision, double precision, text, text, text, boolean\n)');
    expect(sql).toContain('from public, anon');
    expect(sql).toContain('to authenticated');
  });

  it('busca tem botao explicito e rotula cidade propria sem confirmacao', () => {
    const busca = readFileSync('src/components/SearchScreen.tsx', 'utf8');
    expect(busca).toContain('Atualizar minha localização agora');
    expect(busca).toContain("new Event('libido:atualizar-localizacao')");
    expect(busca).toContain('(antiga, sem confirmação)');
    expect(busca).toContain('precisao-insuficiente');
    expect(busca).toContain('gps-timeout');
  });
});

describe('auditoria linha por linha 23/12 noite', () => {
  it('relogio do aparelho fora da janela: retry hora servidor so sem captura mais nova', async () => {
    const { deveRetentarComHoraServidor, registrarStatusLocalizacao, obterUltimoStatusLocalizacao } = await import('../services/gpsGlobal');
    const agora = Date.now();
    expect(deveRetentarComHoraServidor({ data: false, error: null }, null, agora)).toBe(true);
    expect(deveRetentarComHoraServidor({ data: false, error: null }, agora - 60000, agora)).toBe(true);
    expect(deveRetentarComHoraServidor({ data: false, error: null }, agora + 60000, agora)).toBe(false);
    expect(deveRetentarComHoraServidor({ data: true, error: null }, null, agora)).toBe(false);
    expect(deveRetentarComHoraServidor({ data: false, error: { message: 'x' } }, null, agora)).toBe(false);
    registrarStatusLocalizacao({ status: 'permissao-negada', erroCodigo: 'geo-1' });
    expect(obterUltimoStatusLocalizacao()?.status).toBe('permissao-negada');
  });

  it('busca registra listener antes de disparar e mostra diagnostico', () => {
    const busca = readFileSync('src/components/SearchScreen.tsx', 'utf8');
    expect(busca.indexOf("addEventListener('libido:localizacao-status'")).toBeLessThan(
      busca.indexOf("dispatchEvent(new Event('libido:atualizar-localizacao'))")
    );
    expect(busca).toContain('obterUltimoStatusLocalizacao');
    expect(busca).toContain('Diagnóstico');
    expect(busca).toContain('erroCarregarPerfis');
  });

  it('alertas sonoros nao abre watch proprio antes do login', () => {
    const alertas = readFileSync('src/services/alertasSonoros.ts', 'utf8');
    expect(alertas).not.toContain('navigator.geolocation.watchPosition');
    expect(alertas).toContain("addEventListener('libido:gps'");
    const gps = readFileSync('src/services/gpsGlobal.ts', 'utf8');
    expect(gps).toContain('sessao-divergente');
    expect(gps).toContain('cidade-nao-conferiu');
    expect(gps).toContain('gpsAtivoPorUsuario');
  });

  it('fallback sem bairro nao apaga bairro gravado na mesma cidade', () => {
    const end = completarBairroAnterior(
      { city: 'Rio de Janeiro', neighborhood: '' },
      'Rio de Janeiro',
      'Copacabana'
    );
    expect(end.neighborhood).toBe('Copacabana');
    expect(formatarCidadeBairro({ ...end, state: 'RJ' })).toBe('Copacabana, Rio de Janeiro - RJ');
  });

  it('cidade diferente nao herda bairro anterior', () => {
    const end = completarBairroAnterior(
      { city: 'Niterói', neighborhood: '' },
      'Rio de Janeiro',
      'Copacabana'
    );
    expect(end.neighborhood).toBe('');
  });

  it('bairro geocodificado presente nunca e substituido', () => {
    const end = completarBairroAnterior(
      { city: 'Rio de Janeiro', neighborhood: 'Botafogo' },
      'Rio de Janeiro',
      'Copacabana'
    );
    expect(end.neighborhood).toBe('Botafogo');
  });

  it('geocode em paralelo, sem soma de timeouts', () => {
    const loc = readFileSync('src/services/localizacao.ts', 'utf8');
    expect(loc).toContain('Promise.all');
  });
});
