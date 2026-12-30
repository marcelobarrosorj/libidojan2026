import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  estadoLocalizacaoIp,
  estadoLocalizacaoSalvo,
  podeCalcularDistancia,
  posicaoFresca,
  rotuloEstadoLocalizacao,
  validarLeituraGps,
} from '../services/estadoLocalizacao';

const agora = Date.UTC(2026, 11, 30, 21, 52);
const leitura = { lat: -22.9068, lon: -43.1729, precisaoM: 30, capturedAt: agora - 1000 };

describe('validacao estrita de leitura GPS', () => {
  it('aceita <=500m fresca com timestamp/precisao no estado', () => {
    const r = validarLeituraGps({ ...leitura, precisaoM: 500 }, 0, agora);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.estado).toMatchObject({ fonte: 'gps', provisorio: false, precisaoM: 500, capturedAt: leitura.capturedAt });
      expect(posicaoFresca(r.estado, agora)).toBe(true);
      expect(podeCalcularDistancia(r.estado, agora)).toBe(true);
    }
  });

  it('rejeita >500m mesmo fresca (Volta Redonda nao sobrescreve Rio)', () => {
    expect(validarLeituraGps({ ...leitura, precisaoM: 501 }, 0, agora)).toEqual({
      ok: false,
      motivo: 'precisao-insuficiente',
    });
    expect(validarLeituraGps({ ...leitura, precisaoM: 20000 }, 0, agora).ok).toBe(false);
  });

  it('rejeita stale >90s e fora de ordem', () => {
    expect(validarLeituraGps({ ...leitura, capturedAt: agora - 91000 }, 0, agora)).toEqual({
      ok: false,
      motivo: 'leitura-antiga',
    });
    expect(validarLeituraGps(leitura, leitura.capturedAt, agora)).toEqual({
      ok: false,
      motivo: 'fora-de-ordem',
    });
  });

  it('GPS fresco vence em 3min e distancia some', () => {
    const r = validarLeituraGps(leitura, 0, agora);
    if (!r.ok) throw new Error('leitura deveria aceitar');
    expect(posicaoFresca(r.estado, agora + 3 * 60 * 1000 - 1000)).toBe(true);
    expect(posicaoFresca(r.estado, agora + 3 * 60 * 1000 + 2000)).toBe(false);
    expect(rotuloEstadoLocalizacao(r.estado, agora + 4 * 60 * 1000)).toContain('vencida (provisória)');
  });
});

describe('salvo provisorio e IP', () => {
  it('salvo aparece rotulado, sem distancia mesmo com timestamp recente', () => {
    const salvo = estadoLocalizacaoSalvo({
      lat: -22.52,
      lon: -44.1,
      city: 'Volta Redonda',
      neighborhood: 'Centro',
      state: 'RJ',
      location_captured_at: new Date(agora - 1000).toISOString(),
    });
    expect(salvo).toMatchObject({ fonte: 'salvo', provisorio: true, capturedAt: agora - 1000 });
    expect(posicaoFresca(salvo, agora)).toBe(false);
    expect(podeCalcularDistancia(salvo, agora)).toBe(false);
    expect(rotuloEstadoLocalizacao(salvo, agora)).toContain('Posição salva: Centro, Volta Redonda (provisória');
  });

  it('IP so sugere cidade provisoria, sem coordenada/distancia', () => {
    const ip = estadoLocalizacaoIp({ city: 'Rio de Janeiro', state: 'RJ', lat: -22.9, lon: -43.2 });
    expect(ip).toMatchObject({ fonte: 'ip', provisorio: true, lat: null, lon: null, capturedAt: null });
    expect(podeCalcularDistancia(ip, agora)).toBe(false);
    expect(rotuloEstadoLocalizacao(ip, agora)).toContain('provisória, sem GPS');
  });
});

describe('caminhos fechados no codigo', () => {
  it('gpsGlobal nao aceita grosso nem grava IP', () => {
    const gps = readFileSync('src/services/gpsGlobal.ts', 'utf8');
    expect(gps).not.toContain('candidatoGrosso');
    expect(gps).not.toContain('atualizada-ip');
    expect(gps).toContain("emitirStatus('ip-provisorio'");
    expect(gps).toContain('precisaoM: precisao');
    const tentarIp = gps.slice(gps.indexOf('const tentarIp'), gps.indexOf('const pedirLeituraFresca'));
    expect(tentarIp).not.toContain('rpcLocalizacao');
    expect(tentarIp).not.toContain('ultimaAtualizacaoMs =');
    expect(tentarIp).not.toContain('ultimaCapturaAceitaMs =');
  });

  it('RadarMap sem watch proprio/qualquer precisao e distancia so fresco', () => {
    const mapa = readFileSync('src/components/RadarMap.tsx', 'utf8');
    expect(mapa).not.toContain('navigator.geolocation.watchPosition');
    expect(mapa).not.toContain('accuracy <=');
    expect(mapa).toContain('fresco && meuPonto ? distanciaMetros');
    expect(mapa).toContain('posição salva');
    expect(mapa).not.toContain('Atualizar GPS');
    expect(mapa).not.toContain('forcarGps');
  });

  it('Radar sem botao, automatico, rotulo provisorio e distancia so fresco', () => {
    const radar = readFileSync('src/components/Radar.tsx', 'utf8');
    expect(radar).toContain('useMinhaLocalizacao');
    expect(radar).not.toContain('Atualizar GPS');
    expect(radar).toContain('diagnostico');
    const hook = readFileSync('src/hooks/useMinhaLocalizacao.ts', 'utf8');
    expect(hook).not.toContain('navigator.geolocation.watchPosition');
    expect(hook).not.toContain('navigator.geolocation.getCurrentPosition');
    expect(hook).toContain('visibilitychange');
    expect(hook).toContain('pageshow');
    expect(hook).toContain('online');
    expect(radar).toContain('Distâncias ocultas até confirmar o GPS');
    expect(radar).toContain('podeCalcularDistancia(minhaLocalizacao.estado)');
    expect(radar).not.toContain('navigator.geolocation.watchPosition');
  });

  it('servico radar nao calcula faixa a partir de ponto salvo', () => {
    const servico = readFileSync('src/services/radarMapa.ts', 'utf8');
    expect(servico).toContain('estadoSeguroRadar(minhaLocalizacao)');
    expect(servico).toContain('podeCalcularDistancia(estadoSeguro)');
    expect(servico).not.toContain("select('lat, lon')");
    expect(servico).not.toContain('r.faixa ||');
  });
});
