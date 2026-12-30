import { act, renderHook } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: null }) }),
      }),
    }),
  },
}));
vi.mock('../services/gpsGlobal', () => ({
  obterUltimoStatusLocalizacao: () => null,
}));

import { useMinhaLocalizacao } from '../hooks/useMinhaLocalizacao';
import {
  estadoSeguroRadar,
  podeCalcularDistancia,
  verificarInvariantesLocalizacao,
} from '../services/estadoLocalizacao';
import {
  DIAGNOSTICO_RADAR_KEY,
  obterDiagnosticoRadar,
  registrarEventoDiagnosticoRadar,
  resumoDiagnosticoRadar,
} from '../services/diagnosticoRadar';

const AGORA = Date.UTC(2026, 11, 30, 22, 30);
const VOLTA = { lat: -22.52, lon: -44.1, city: 'Volta Redonda', neighborhood: 'Centro', state: 'RJ' };
const RIO = { lat: -22.9068, lon: -43.1729, city: 'Rio de Janeiro', neighborhood: 'Centro', state: 'RJ' };

function gps(detail: Record<string, any>) {
  act(() => {
    window.dispatchEvent(new CustomEvent('libido:gps', { detail }));
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AGORA);
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('regressao viagem Volta Redonda -> Centro do Rio', () => {
  it('salvo e provisorio; grosso/stale/IP nao substituem; GPS fresco Rio vence e fora de ordem nao volta', () => {
    const { result } = renderHook(() => useMinhaLocalizacao('u1', VOLTA));
    expect(result.current.estado).toMatchObject({ fonte: 'salvo', provisorio: true, city: 'Volta Redonda' });
    expect(result.current.fresco).toBe(false);
    expect(podeCalcularDistancia(result.current.estado, AGORA)).toBe(false);
    expect(result.current.rotulo).toContain('provisória');

    gps({ ...VOLTA, precisaoM: 20000, capturedAt: AGORA });
    expect(result.current.estado?.fonte).toBe('salvo');

    gps({ ...VOLTA, precisaoM: 30, capturedAt: AGORA - 10 * 60 * 1000 });
    expect(result.current.estado?.fonte).toBe('salvo');

    act(() => window.dispatchEvent(new CustomEvent('libido:localizacao-status', {
      detail: { status: 'ip-provisorio', cidadeIp: 'São Paulo', fonte: 'ip', provisorio: true },
    })));
    expect(result.current.estado).toMatchObject({ fonte: 'salvo', city: 'Volta Redonda' });

    gps({ ...RIO, precisaoM: 35, capturedAt: AGORA });
    expect(result.current.estado).toMatchObject({ fonte: 'gps', provisorio: false, city: 'Rio de Janeiro', lat: RIO.lat });
    expect(result.current.fresco).toBe(true);
    expect(podeCalcularDistancia(result.current.estado, AGORA)).toBe(true);

    gps({ ...VOLTA, precisaoM: 20, capturedAt: AGORA - 1000 });
    expect(result.current.estado).toMatchObject({ fonte: 'gps', city: 'Rio de Janeiro', lat: RIO.lat });
  });

  it('IP sem salvo e so rotulo provisorio sem coordenada/distancia', () => {
    const { result } = renderHook(() => useMinhaLocalizacao('u1', null));
    act(() => window.dispatchEvent(new CustomEvent('libido:localizacao-status', {
      detail: { status: 'ip-provisorio', cidadeIp: 'Rio de Janeiro', state: 'RJ', fonte: 'ip', provisorio: true },
    })));
    expect(result.current.estado).toMatchObject({ fonte: 'ip', provisorio: true, lat: null, lon: null });
    expect(result.current.fresco).toBe(false);
    expect(podeCalcularDistancia(result.current.estado, AGORA)).toBe(false);
  });

  it('GPS fresco vence automaticamente e distancia some sem botao', () => {
    const { result } = renderHook(() => useMinhaLocalizacao('u1', VOLTA));
    gps({ ...RIO, precisaoM: 30, capturedAt: AGORA });
    expect(result.current.fresco).toBe(true);
    act(() => { vi.advanceTimersByTime(3 * 60 * 1000 + 16000); });
    expect(result.current.fresco).toBe(false);
    expect(result.current.estado?.provisorio).toBe(true);
    expect(podeCalcularDistancia(result.current.estado, Date.now())).toBe(false);
    expect(result.current.rotulo).toContain('vencida (provisória)');
  });

  it('foreground/focus/pageshow/online disparam aquisicao automatica', () => {
    const pedidos = vi.fn();
    window.addEventListener('libido:atualizar-localizacao', pedidos);
    renderHook(() => useMinhaLocalizacao('u1', VOLTA));
    const inicial = pedidos.mock.calls.length;
    expect(inicial).toBeGreaterThan(0);
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
      window.dispatchEvent(new Event('pageshow'));
      window.dispatchEvent(new Event('online'));
    });
    expect(pedidos.mock.calls.length).toBeGreaterThanOrEqual(inicial + 4);
    window.removeEventListener('libido:atualizar-localizacao', pedidos);
  });
});

describe('invariantes permanentes', () => {
  it('qualquer estado inconsistente e rebaixado, nunca promovido', () => {
    const salvoFalso = { ...VOLTA, precisaoM: 10, capturedAt: AGORA, fonte: 'salvo' as const, provisorio: false };
    expect(verificarInvariantesLocalizacao(salvoFalso, AGORA)).toContain('nao-gps-marcado-atual');
    expect(estadoSeguroRadar(salvoFalso, AGORA)?.provisorio).toBe(true);
    expect(podeCalcularDistancia(estadoSeguroRadar(salvoFalso, AGORA), AGORA)).toBe(false);

    const ipComPonto = { ...RIO, precisaoM: 10, capturedAt: AGORA, fonte: 'ip' as const, provisorio: false };
    expect(verificarInvariantesLocalizacao(ipComPonto, AGORA)).toEqual(
      expect.arrayContaining(['nao-gps-marcado-atual', 'ip-com-coordenada'])
    );
    expect(estadoSeguroRadar(ipComPonto, AGORA)).toMatchObject({ lat: null, lon: null, provisorio: true });

    const gpsGrosso = { ...RIO, precisaoM: 501, capturedAt: AGORA, fonte: 'gps' as const, provisorio: false };
    expect(verificarInvariantesLocalizacao(gpsGrosso, AGORA)).toContain('gps-incompleto-marcado-atual');
    expect(estadoSeguroRadar(gpsGrosso, AGORA)?.provisorio).toBe(true);
  });

  it('diagnostico/alerta nao grava coordenada, cidade nem usuario', () => {
    registrarEventoDiagnosticoRadar({ status: 'precisao-insuficiente', fonte: 'gps', precisaoM: 9000, capturedAt: AGORA - 999999, lat: RIO.lat, lon: RIO.lon, city: RIO.city, userId: 'segredo' }, AGORA);
    registrarEventoDiagnosticoRadar({ status: 'leitura-antiga-descartada', fonte: 'gps', precisaoM: 30, capturedAt: AGORA - 999999 }, AGORA + 1000);
    registrarEventoDiagnosticoRadar({ status: 'gps-timeout', fonte: 'gps' }, AGORA + 2000);
    const bruto = localStorage.getItem(DIAGNOSTICO_RADAR_KEY) || '';
    expect(bruto).not.toContain(String(RIO.lat));
    expect(bruto).not.toContain(RIO.city);
    expect(bruto).not.toContain('segredo');
    expect(obterDiagnosticoRadar()).toHaveLength(3);
    expect(resumoDiagnosticoRadar(AGORA + 3000)).toMatchObject({ alerta: true, rejeicoes10min: 3 });
  });

  it('superficies laterais nao reintroduzem falso atual', () => {
    const radar = readFileSync('src/components/Radar.tsx', 'utf8');
    const mapa = readFileSync('src/components/RadarMap.tsx', 'utf8');
    const busca = readFileSync('src/components/SearchScreen.tsx', 'utf8');
    const alertas = readFileSync('src/services/alertasSonoros.ts', 'utf8');
    const lugares = readFileSync('src/services/lugaresProximos.ts', 'utf8');
    expect(radar + mapa + busca).not.toContain('Atualizar GPS');
    expect(mapa).toContain('estadoSeguroRadar');
    expect(mapa).toContain('if (fresco && meuPonto) pontos.push');
    expect(mapa).toContain('disabled={!fresco}');
    expect(alertas).toContain('validarLeituraGps');
    expect(alertas).toContain('posicaoFresca(estadoSeguroRadar');
    expect(lugares).toContain('validarLeituraGps');
    expect(lugares).toContain('maximumAge: 0');
    expect(lugares).not.toContain('obterLocalizacaoPorIP');
    expect(lugares).not.toContain('fallbackLat ===');
  });

  it('CI obrigatorio do radar existe', () => {
    const workflow = readFileSync('.github/workflows/radar-invariantes.yml', 'utf8');
    expect(workflow).toContain('npm run test:radar');
    expect(workflow).toContain('npm run build');
    const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
    expect(pkg.scripts['test:radar']).toContain('radarInvariantes');
  });
});
