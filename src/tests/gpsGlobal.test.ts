import { describe, expect, it } from 'vitest';
import {
  ESPERA_LEITURA_PRECISA_MS,
  INTERVALO_PEDIDO_MS,
  precisaoAceitavel,
  precisaoFallbackAceitavel,
  leituraRecente,
  deveAceitarCaptura,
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
