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
} from '../services/gpsGlobal';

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
    expect(rpc.mock.calls[0][0]).toMatchObject({
      p_lat: captura.lat, p_lon: captura.lon,
      p_city: 'Cidade Atual', p_neighborhood: 'Centro', p_state: 'RJ',
      p_atualizar_endereco: true,
    });
    expect(rpc.mock.calls[0][1]).toBe(captura.capturedAt);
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
    expect(rpc.mock.calls[0][0]).toMatchObject({ p_atualizar_endereco: false, p_city: null });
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
