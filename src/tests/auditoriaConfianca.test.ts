import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { sanitizarPerfil } from '../utils/profileParser';

describe('auditoria confiança Fernando', () => {
  it('mulher solteira Feminino não vira homem', () => {
    const p = sanitizarPerfil({ gender: 'Feminino', relationship_status: 'solteiro', bio: '' });
    expect(p.isMulher).toBe(true); expect(p.isHomem).toBe(false);
  });
  it('homem Masculino solteiro é homem', () => {
    const p = sanitizarPerfil({ gender: 'Masculino', relationship_status: 'solteiro', bio: '' });
    expect(p.isHomem).toBe(true); expect(p.isMulher).toBe(false);
  });
  it('galeria secreta não publica no feed', () => {
    const src = readFileSync('src/components/Profile.tsx', 'utf8');
    expect(src).not.toContain('garantirPostDaFoto');
    expect(src).toContain('não foi publicada no feed');
  });
  it('upload central valida foto', () => {
    const src = readFileSync('src/services/uploadPhoto.ts', 'utf8');
    expect(src).toContain('validarFoto(file)');
  });
  it('viewer não-premium só primeira foto', () => {
    const src = readFileSync('src/components/ViewProfile.tsx', 'utf8');
    expect(src).toContain('userPhotos.slice(0, 1)');
  });
});
