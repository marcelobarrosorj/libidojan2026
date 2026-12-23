import { describe, expect, it } from 'vitest';
import {
  ESPERA_LEITURA_PRECISA_MS,
  INTERVALO_PEDIDO_MS,
  precisaoAceitavel,
  precisaoFallbackAceitavel,
} from '../services/gpsGlobal';

describe('cadencia de localizacao', () => {
  it('pede GPS novo antes de 3 minutos', () => {
    expect(INTERVALO_PEDIDO_MS).toBeLessThan(3 * 60 * 1000);
    expect(INTERVALO_PEDIDO_MS + ESPERA_LEITURA_PRECISA_MS).toBeLessThanOrEqual(3 * 60 * 1000);
  });

  it('precisa ate 500m e fallback limitado a 5km', () => {
    expect(precisaoAceitavel(500)).toBe(true);
    expect(precisaoAceitavel(501)).toBe(false);
    expect(precisaoFallbackAceitavel(501)).toBe(true);
    expect(precisaoFallbackAceitavel(5000)).toBe(true);
    expect(precisaoFallbackAceitavel(5001)).toBe(false);
  });
});
